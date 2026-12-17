/**
 * The app's payload state (ADR-0003 — static payload fetched at runtime via
 * the charger seam).
 *
 * Since issue #298 (the T2 heart of PRD #296 « la page d'abord, le reste en
 * arrière-plan »), the payload loads as a STORE of per-file promises feeding
 * one reactive `Payload` object that GROWS as files land. Acquisition is
 * demand-driven per consumer (#873): each consumer's wait-set is its
 * rendering gate, and the default start request is exactly that wait-set —
 * or the complete retained non-numerical set for the no-argument form. A
 * standard territorial wait-set also warms the shared `territoires-metadata` registry
 * in the background (the published density classes gate); an explicit
 * `demarrer` is a deliberate narrower/wider seam. The production app shares
 * ONE store (one fetch per session, memory-cached); a test injecting a
 * charger gets a fresh store with the same demand-driven default (#873);
 * numerical fixture starts are explicit.
 *
 * `usePayload({ attendre: [...] })` starts and waits for that set, while the
 * no-argument form starts the retained references, metadata and run files. It
 * returns the same
 * `{ payload, erreur, chargement, recharger }` shape, but:
 * - `payload` is always the live growing object — initialized to valid
 *   empty/null sections, populated section by section as each file's promise
 *   resolves (the `Payload` type itself is unchanged).
 * - `chargement` is true until every file in the wait-set has settled
 *   (resolved or failed); anything already loaded is readable while it is
 *   still true.
 * - `erreur` is the wait-set's failure if any (kind preserved), else null.
 *
 * Failure semantics (option C): a wait-set file failing → the typed
 * `PayloadError` + Retry; a background file failing → its section stays at
 * the honest empty/null state (never a broken partial render), the error
 * recorded by `kind` — 'validation' drift stays LOUD in the console (a broken
 * theme can never masquerade as an absent one). `recharger` refetches ONLY
 * the failed files, never the whole payload.
 *
 * Tests inject their own per-file charger through PAYLOAD_CHARGER_KEY to
 * isolate the fetch seam — an injected charger is never shared between tests.
 */

import { computed, inject, isRef, reactive, ref, watch } from 'vue'
import type { InjectionKey, Ref } from 'vue'

import { chargerFichier } from './loader'
import type { Fichier } from './loader'
import { metadonneesThemeCanoniques } from './themeMetadata'
import type {
  Histoire,
  Indicateur,
  Payload,
  RunReport,
  Territoire,
  Theme,
  ThemeMetadata,
  TerritoryMetadata,
  Vintage,
} from './types'
import { THEMES_CANONIQUES } from './types'
import {
  PayloadError,
  verifierClassesDensite,
  verifierClassificationLittorale,
} from './validate'

/** The per-file payload charger — injectable so component tests stub the fetch seam. */
export type ChargerFichier = (fichier: Fichier) => Promise<unknown>

export const PAYLOAD_CHARGER_KEY: InjectionKey<ChargerFichier> = Symbol('payload-charger')

export interface EtatPayload {
  payload: Ref<Payload>
  erreur: Ref<PayloadError | null>
  chargement: Ref<boolean>
  recharger: () => void
}

export interface OptionsUsePayload {
  /** The wait-set — the files this consumer BLOCKS on. Default = retained files. */
  attendre?: Fichier[] | Ref<Fichier[]>
  /** Files to start for this store. Defaults to `attendre`, or retained files
   *  when no wait-set is given — for production and injected loaders alike. */
  demarrer?: Fichier[] | Ref<Fichier[]>
}

type FichiersOption = Fichier[] | Ref<Fichier[]>

function lireFichiers(option: FichiersOption | undefined, defaut: readonly Fichier[]): readonly Fichier[] {
  return option === undefined ? defaut : isRef(option) ? option.value : option
}

/** The honest empty payload — every section valid against the `Payload` type. */
function payloadVide(): Payload {
  return {
    territoires: [],
    territoryMetadata: null,
    indicateurs: [],
    histoires: [],
    runReport: null,
    vintages: null,
    programmes: null,
    themeMetadata: {},
  }
}

/**
 * The files that validate WITHOUT the reference table — fired immediately.
 * `theme_<theme>` metadata is self-contained (validerThemeMetadata takes no
 * reference), so a consumer that only needs source metadata (Sources) never
 * has to load the territory table or any numeric theme table.
 */
const SANS_REFERENCE = new Set<Fichier>([
  'territoires',
  'territoires-metadata',
  'run-report',
  'vintages',
  ...THEMES_CANONIQUES.map((theme) => `theme_${theme}` as Fichier),
])

/** Default network start set: retained references, metadata and run files. */
const FICHIERS_PAR_DEFAUT: Fichier[] = [
  'territoires',
  'territoires-metadata',
  'run-report',
  'vintages',
  ...THEMES_CANONIQUES.map((theme) => `theme_${theme}` as Fichier),
]

type EtatFichier = 'en-cours' | 'succes' | 'echec'

interface EntreeFichier {
  promesse: Promise<unknown>
  etat: EtatFichier
  valeur: unknown
  erreur: PayloadError | null
}

interface Magasin {
  payload: Ref<Payload>
  etats: Map<Fichier, EntreeFichier>
  demarrer: (fichiers?: readonly Fichier[]) => void
  recharger: () => void
}
/**
 * One magasin = one store instance. The production app shares ONE module-level
 * magasin (one fetch per session); an injected charger gets a fresh magasin
 * per call so tests never share state.
 */
function creerMagasin(chargerInjecte: ChargerFichier | null): Magasin {
  const payload = ref<Payload>(payloadVide())
  const etats: Map<Fichier, EntreeFichier> = reactive(new Map())

  /** The theme behind an `indicateurs_<theme>` / `histoires_<theme>` name. */
  function themeDe(nom: Fichier): Theme {
    return nom.split('_').slice(1).join('_') as Theme
  }

  /** Populate the growing payload section as a file resolves. */
  function peupler(nom: Fichier, valeur: unknown): void {
    const p = payload.value
    switch (nom) {
      case 'territoires':
        p.territoires = valeur as Territoire[]
        break
      case 'territoires-metadata':
        p.territoryMetadata = valeur as TerritoryMetadata | null
        break
      case 'run-report':
        p.runReport = valeur as RunReport | null
        break
      case 'vintages':
        p.vintages = valeur as Vintage[] | null
        break
      default:
        // Un thème absent (null) ne contribue aucune ligne — l'état vide honnête.
        if (nom.startsWith('indicateurs_') && Array.isArray(valeur)) {
          // Ne passe pas le tableau entier comme arguments : les payloads de
          // trajectoires peuvent dépasser la limite d'arguments de la VM.
          for (const ligne of valeur as Indicateur[]) p.indicateurs.push(ligne)
        } else if (nom.startsWith('histoires_') && Array.isArray(valeur)) {
          for (const ligne of valeur as Histoire[]) p.histoires.push(ligne)
        } else if (nom.startsWith('theme_') && valeur !== null) {
          // Les métadonnées du thème (theme_<theme>.json, #313) — une entrée
          // par thème présent ; un thème absent ne contribue aucune entrée.
          p.themeMetadata ??= {}
          p.themeMetadata[themeDe(nom)] = valeur as ThemeMetadata
        }
    }
  }

  /** Cross-file validation runs when both territorial files have settled. */
  function verifierReferenceTerritoriale(): void {
    const reference = etats.get('territoires')
    const metadata = etats.get('territoires-metadata')
    if (!reference || reference.etat !== 'succes' || !metadata || metadata.etat !== 'succes') return
    try {
      verifierClassesDensite(
        reference.valeur as Territoire[],
        metadata.valeur as TerritoryMetadata | null,
      )
      // #1041 — même frontière atomique : une classification littorale
      // partielle ou une provenance manquante est une dérive de domaine, pas
      // une absence honnête.
      verifierClassificationLittorale(
        reference.valeur as Territoire[],
        metadata.valeur as TerritoryMetadata | null,
      )
    } catch (cause) {
      const validation = cause instanceof PayloadError
        ? cause
        : new PayloadError('validation', 'territoires-metadata.json', 'Le référentiel territorial est incohérent.')
      for (const entree of [reference, metadata]) {
        entree.etat = 'echec'
        entree.erreur = validation
      }
      // A broken shared registry is domain drift, not an honest optional absence.
      console.error(validation)
    }
  }

  /**
   * The promise for ONE file. Ordering constraint kept: files that validate
   * AGAINST the reference table chain off territoires' own entry (which is
   * always kicked first), so the reference settles before its dependents.
   * histoires_<theme> additionally chains off its indicateurs pair in an
   * injected in-memory store. Production no longer requests any retired
   * numerical export.
   */
  // Le nom générique Fichier (union) ne satisfait pas les surcharges typées
  // du loader — on appelle la signature d'implémentation, dont le contrat est
  // le même.
  const chargerFichierElargi = chargerFichier as (
    nom: Fichier,
    territoires?: Territoire[],
  ) => Promise<unknown>

  function construire(nom: Fichier): Promise<unknown> {
    // Every numerical export is retired from browser networking. Injected
    // in-memory stores can still exercise their legacy typed rows explicitly.
    if (!chargerInjecte && (nom.startsWith('indicateurs_') || nom.startsWith('histoires_'))) {
      return Promise.resolve(null)
    }

    // Les métadonnées (theme_<theme>, #313) sont autoportantes (le validateur
    // ne prend aucune référence). Depuis #1507, la production lit la copie
    // canonique app-owned (app/src/payload/theme-metadata) sans requête : les
    // fichiers servis public/data/theme_*.json sont retirés. Les stores
    // injectés gardent la cohérence de leurs lignes en mémoire.
    if (nom.startsWith('theme_')) {
      const theme = themeDe(nom)
      if (!chargerInjecte) return Promise.resolve(metadonneesThemeCanoniques(theme))
      const fetchMeta = () => chargerInjecte(nom)

      const indicateurs = etats.get(`indicateurs_${theme}`)
      // A theme's metadata is self-contained: it may be loaded on its own
      // (Sources) or after its indicators. Its own 404 is the honest absence
      // of that metadata (the source-records reader simply skips it) — never
      // a fabricated presence. A theme GENUINELY known present (its indicators
      // landed) without its metadata remains the typed, theme-scoped drift.
      const present = (meta: unknown) => {
        if (meta === null) {
          throw new PayloadError(
            'validation',
            `${nom}.json`,
            `Le thème « ${theme} » publie des indicateurs sans métadonnées (${nom}.json introuvable)`,
          )
        }
        return meta
      }
      // A theme known ABSENT (its indicators 404'd) contributes no orphan
      // metadata in either arrival order: the metadata is not even fetched.
      if (indicateurs && indicateurs.etat === 'succes' && indicateurs.valeur === null) return Promise.resolve(null)
      if (!indicateurs) return fetchMeta()
      return indicateurs.promesse.then((indicateursTheme) => {
        if (indicateursTheme === null) return null // thème absent → métadonnées absentes
        return fetchMeta().then(present)
      })
    }
    if (SANS_REFERENCE.has(nom)) {
      return chargerInjecte ? chargerInjecte(nom) : chargerFichierElargi(nom)
    }
    const territoires = etats.get('territoires')
    if (!territoires) {
      return Promise.reject(
        new PayloadError(
          'validation',
          `${nom}.json`,
          `« ${nom}.json » doit suivre la table de référence (l'ordre du loader).`,
        ),
      )
    }
    const fetchant = (reference: unknown) =>
      chargerInjecte ? chargerInjecte(nom) : chargerFichierElargi(nom, reference as Territoire[])

    if (nom.startsWith('histoires_')) {
      const theme = themeDe(nom)
      const indicateurs = etats.get(`indicateurs_${theme}`)
      if (!indicateurs) {
        return Promise.reject(
          new PayloadError('validation', `${nom}.json`, `« ${nom}.json » doit suivre ses indicateurs.`),
        )
      }
      return indicateurs.promesse.then((indicateursTheme) => {
        if (indicateursTheme === null) return null // thème absent → histoires absentes
        return territoires.promesse.then(fetchant).then((histoires) => {
          if (histoires === null) {
            throw new PayloadError(
              'validation',
              `${nom}.json`,
              `Le thème « ${theme} » publie des indicateurs sans histoires (${nom}.json introuvable)`,
            )
          }
          return histoires
        })
      })
    }
    return territoires.promesse.then(fetchant)
  }

  /**
   * Kick ONE file: create its entry, wire the settle handlers, and populate
   * the growing payload on success. Re-kicking an 'echec' file replaces its
   * entry (the file-scoped retry of `recharger`).
   */
  function lancer(nom: Fichier): void {
    const existant = etats.get(nom)
    if (existant && existant.etat !== 'echec') return

    const promesse = construire(nom)
    const entree: EntreeFichier = reactive({
      promesse,
      etat: 'en-cours' as const,
      valeur: null,
      erreur: null,
    })
    etats.set(nom, entree)

    promesse.then(
      (valeur) => {
        entree.etat = 'succes'
        entree.valeur = valeur
        peupler(nom, valeur)
        if (nom === 'territoires' || nom === 'territoires-metadata') verifierReferenceTerritoriale()
        // Reconcile injected legacy rows on EITHER settlement, regardless of
        // whether metadata or its in-memory indicators land first.
        if (chargerInjecte && (nom.startsWith('indicateurs_') || nom.startsWith('theme_'))) {
          verifierPresenceMetadonnees(themeDe(nom))
        }
      },
      (cause: unknown) => {
        entree.etat = 'echec'
        entree.erreur =
          cause instanceof PayloadError
            ? cause
            : new PayloadError('fetch', `${nom}.json`, 'Impossible de charger les données.')
        // La dérive de validation reste LOUD (canari) : un thème cassé ne peut
        // jamais se faire passer pour un thème absent.
        if (entree.erreur.kind === 'validation') {
          console.error(entree.erreur)
        }
        if (chargerInjecte && (nom.startsWith('indicateurs_') || nom.startsWith('theme_'))) {
          verifierPresenceMetadonnees(themeDe(nom))
        }
      },
    )
  }

  /**
   * Cross-file presence check for injected legacy in-memory rows only. The
   * production API owns numerical presence; retired JSON exports are no signal.
   */
  function verifierPresenceMetadonnees(theme: Theme): void {
    if (!chargerInjecte) return
    const indicateurs = etats.get(`indicateurs_${theme}`)
    if (!indicateurs || indicateurs.etat !== 'succes') return
    const nom = `theme_${theme}` as Fichier
    const meta = etats.get(nom)
    if (!meta) return
    if (indicateurs.valeur === null) {
      // Known-absent theme: its metadata is not a published fact.
      if (meta.valeur !== null) {
        meta.valeur = null
        delete payload.value.themeMetadata?.[theme]
      }
      return
    }
    if (meta.etat !== 'succes' || meta.valeur !== null) return
    const erreur = new PayloadError(
      'validation',
      `${nom}.json`,
      `Le thème « ${theme} » publie des indicateurs sans métadonnées (${nom}.json introuvable)`,
    )
    meta.etat = 'echec'
    meta.erreur = erreur
    meta.valeur = null
    console.error(erreur)
  }

  /** Start the requested files; no-argument starts use retained files only. */
  function demarrer(fichiers: readonly Fichier[] = FICHIERS_PAR_DEFAUT): void {
    // La table de référence d'abord (l'ordre du loader) ; les fichiers sans
    // référence partent en parallèle avec elle.
    for (const fichier of fichiers) lancer(fichier)
  }

  /** Refetch ONLY the failed files — never the full set. */
  function recharger(): void {
    const echoues = [...etats.entries()]
      .filter(([, entree]) => entree.etat === 'echec')
      .map(([nom]) => nom)
    for (const nom of echoues) {
      etats.delete(nom)
    }
    // L'ordre d'origine est gardé : la référence repart avant ses dépendants.
    for (const nom of echoues) {
      lancer(nom)
    }
    // A metadata-only retry re-checks the theme's presence once its metadata
    // settles: a theme whose indicators are genuinely present must not keep an
    // absent metadata entry, and a theme known absent must not surface one.
    for (const nom of echoues) {
      if (chargerInjecte && nom.startsWith('theme_')) verifierPresenceMetadonnees(themeDe(nom))
    }
  }

  return { payload, etats, demarrer, recharger }
}

/** The one shared store for the production app — one fetch per session. */
let magasinPartage: Magasin | null = null

export interface MagasinPayload {
  payload: Ref<Payload>
  etats: Map<Fichier, EntreeFichier>
  demarrer: (fichiers?: readonly Fichier[]) => void
  recharger: () => void
}
/**
 * The shared store's actual seam (#827): one store instance whose staged
 * starts, entries and recovery a consumer (or a test) can drive directly —
 * the same object the production `usePayload` uses, never an injected
 * per-call store with its own fixed default order.
 */
export function creerMagasinPayload(charger: ChargerFichier | null = null): MagasinPayload {
  return creerMagasin(charger)
}

export function usePayload({ attendre, demarrer: fichiersADemarrer }: OptionsUsePayload = {}): EtatPayload {
  const chargerInjecte = inject(PAYLOAD_CHARGER_KEY, null)
  const magasin = chargerInjecte
    ? creerMagasin(chargerInjecte)
    : (magasinPartage ??= creerMagasin(null))
  // Demand-driven for every consumer, including injected tests: `attendre` is
  // the default start request. The no-argument default is retained files only;
  // fixture tests that need legacy numerical rows request them explicitly.
  const fichiersParDefaut: readonly Fichier[] = lireFichiers(attendre, FICHIERS_PAR_DEFAUT)
  const attendreEffectif = computed(() => lireFichiers(attendre, FICHIERS_PAR_DEFAUT))
  const demarrerEffectif = computed(() => {
    const fichiers = [...lireFichiers(fichiersADemarrer, fichiersParDefaut)]
    // Un wait-set territorial standard démarre aussi le registre partagé en
    // arrière-plan pour pouvoir contrôler les classes publiées. Un appelant
    // qui fournit explicitement `demarrer` demande une couture plus étroite
    // (par exemple le modèle de lecture d'un indicateur) et garde ce choix.
    if (fichiersADemarrer === undefined && fichiers.includes('territoires') && !fichiers.includes('territoires-metadata')) {
      fichiers.push('territoires-metadata')
    }
    return fichiers
  })
  watch(demarrerEffectif, (fichiers) => magasin.demarrer(fichiers), { immediate: true })

  /** true until every wait-set file has settled (resolved or failed). */
  const chargement = computed(() =>
    attendreEffectif.value.some((nom) => {
      const entree = magasin.etats.get(nom)
      return !entree || entree.etat === 'en-cours'
    }),
  )

  /** The wait-set's failure if any — else null (background failures never surface). */
  const erreur = computed(() => {
    for (const nom of attendreEffectif.value) {
      const entree = magasin.etats.get(nom)
      if (entree && entree.etat === 'echec' && entree.erreur) return entree.erreur
    }
    return null
  })

  return { payload: magasin.payload, erreur, chargement, recharger: magasin.recharger }
}
