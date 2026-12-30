/**
 * L'Évaluation du Cahier (#1653, ADR-0060 décisions 7–8) : UNE session par
 * (Cahier, territoire, mode quand il compte), qui tient l'état de chaque fait
 * nécessaire — Cellules des figures (via l'interface `lectures()` des marques,
 * inchangée) et des Règles de Page, référence territoriale, découverte,
 * contours par niveau — avec un état explicite par fait : en cours, lu, échec.
 *
 * Les plans se dérivent de l'état : un fait demandé sans état est lu ; un fait
 * en cours ou lu n'est jamais relu ; un fait en échec ne repart qu'au
 * « Réessayer » de l'utilisateur. Aucun compteur de version, aucune signature
 * de plan dans les vues : la dérivation lit les sources réactives et l'état.
 * Un changement de Cahier, de territoire ou de mode ouvre une nouvelle
 * génération — les réponses tardives de l'ancienne sont ignorées, jamais
 * fusionnées. « En attente » a une seule définition (`pageEnAttente`, via
 * `pageRegleEnAttente`), consommée par le sommaire, la pagination, l'Aperçu,
 * Modifier et le Cahier publié : tant qu'un fait nécessaire n'est ni lu ni en
 * échec, rien de ce qui en dépend n'est décidé.
 */
import { computed, onUnmounted, ref, watch, watchEffect, type ComputedRef, type Ref } from 'vue'

import { lecturesRegleModele, lecturesReglePage, lecturesReglesChoix, planifierLecturesCritiques, type ProjectionChoixPlan } from '@/atelier/acquisition'
import { cohortKey, planifierLecturesFigures } from '@/atelier/figureReadPlan'
import { acquireCelluleRefs, planCelluleRefs, type CelluleRefRead } from '@/cellules'
import type { AdmittedCohort } from '@/cellules'
import { LISTE_CONDITIONS_VIDE, pageFigures, type Cahier, type CahierPage } from '@/cahier/cahier'
import {
  EVALUATION_CATALOGUE_ECHEC_TEXT, EVALUATION_CHOIX_ECHEC_TEXT, EVALUATION_REFERENCE_ECHEC_TEXT, EVALUATION_REGLE_ECHEC_TEXT, EVALUATION_REGLE_MODELE_ECHEC_TEXT,
  FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT, FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT,
  FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT, FIGURE_VALEURS_INDISPONIBLES_TEXT,
} from '@/cahier/content'
import { genreRefusFiltre, type GenreRefusFiltre } from '@/cahier/figure/core/filtreNotions'
import { decouverteDepuisCatalogue, territoiresDepuisReference } from '@/contenu/decouverteV2'
import { catalogue as chargerCatalogueV2, reference as chargerReferenceV2 } from '@/donnees'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { figureReads } from '@/cahier/figure/read'
import type { CahierFigureSpecResolu, ErreurFigure, FigureCell, FigureLevel } from '@/cahier/figure/types'
import { chargerContours, type NiveauContour } from '@/geo/chargerMasques'
import type { CollectionMasque } from '@/geo/types'
import type { Territoire } from '@/payload/types'
import { entreesReferenceesRegle } from '@/cahier/regles/evaluer'
import { documentChoixEnAttente, documentContientChoix, pagesProjeteesChoix } from '@/cahier/regles/projectionChoix'
import { conditionDependDeLaReference } from '@/cahier/regles/registreConditions'
import { contexteEvaluationRegles, pageRegleEnAttente, regleModeleEnAttente, type FaitsRegles } from '@/cahier/regles/visibilitePage'

export type { NiveauContour }

/** L'état explicite d'un fait de l'Évaluation (#1653). */
export type EtatFait = 'en-cours' | 'lu' | 'echec'

/** L'état d'un contour de niveau : lu avec sa collection (null = niveau absent). */
export interface EtatContour {
  etat: EtatFait
  valeur?: CollectionMasque | null
}

export interface SourcesEvaluationCahier {
  cahier: () => Cahier | null
  territoire: () => Territoire | null
  /** Le mode fait partie de l'identité quand il change le plan ; absent = inchangé. */
  mode?: () => string
  /**
   * La Page critique (#1544) : ses Figures partent d'emblée avec les Règles de
   * toutes les Pages ; les Figures des autres Pages suivent, une fois les
   * critiques réglées. Absent = toutes les Pages sont critiques (Cahier publié).
   */
  pageCritique?: () => string | null
  chargerReference?: () => Promise<Territoire[]>
  chargerCatalogue?: () => Promise<FigureDiscoveryResource[]>
  lireCellules?: (reads: readonly CelluleRefRead[], signal: AbortSignal) => Promise<AdmittedCohort[]>
  chargerContour?: (niveau: NiveauContour) => Promise<CollectionMasque | null>
}

export interface EvaluationCahier {
  reference: Ref<Territoire[] | null>
  discovery: Ref<FigureDiscoveryResource[] | null>
  cohorts: ComputedRef<AdmittedCohort[]>
  catalogueEnChargement: ComputedRef<boolean>
  referenceEnChargement: ComputedRef<boolean>
  erreurCatalogue: ComputedRef<string | null>
  erreurReference: ComputedRef<string | null>
  /** Vrai tant qu'un fait du plan (hors brouillon) n'est ni lu ni en échec. */
  enAttente: ComputedRef<boolean>
  /**
   * Le message d'échec AU NIVEAU PAGE (catalogue, référence, Règle), nommé ;
   * null sans échec réglé de page. Les échecs de figure ne passent pas ici :
   * ils appartiennent à la figure (`erreurFigure`).
   */
  erreurLectures: ComputedRef<string | null>
  brouillonEnChargement: ComputedRef<boolean>
  brouillonErreur: ComputedRef<string | null>
  /** LA définition de « en attente » d'une Page à Règle (#1653, #1645). */
  pageEnAttente: (page: CahierPage) => boolean
  /** La même définition pour la Règle de Modèle (#1655) : ses faits réglés font foi. */
  regleModeleEnAttente: () => boolean
  /** Vrai quand une lecture nécessaire à la Règle de Modèle est en échec — ses Cellules, ou la référence territoriale quand la Règle la lit (#1655 revue round 2) : l’échec prime sur Non. */
  regleModeleEnEchec: ComputedRef<boolean>
  etatCellule: (cell: FigureCell, level: FigureLevel) => EtatFait | undefined
  /** Les faits réglés courants (#1657) : la même loi « en attente » pour les Choix, consommée par les vues. */
  faitsRegles: () => FaitsRegles
  /**
   * L'échec propre à une figure (#1653 revue) : texte des valeurs de figure si
   * une de ses Cellules (par `lectures()`, inchangée) est en échec, sinon null.
   */
  erreurFigure: (spec: CahierFigureSpecResolu) => ErreurFigure | null
  /** Lectures supplémentaires (brouillon du panneau) : même état, même génération. */
  demanderLectures: (reads: readonly CelluleRefRead[]) => Promise<void>
  demanderContour: (niveau: NiveauContour) => void
  etatContour: (niveau: NiveauContour) => EtatContour | undefined
  contours: Ref<ReadonlyMap<NiveauContour, EtatContour>>
  /**
   * LE seul réchauffement des métadonnées (référence territoriale + catalogue)
   * pour tout ouvreur externe — panneau de Règle comme dialogues de figure
   * (revue round 7) : idempotent, ne retente jamais un échec réglé (c'est
   * `reessayer`, sur action de l'utilisateur, qui le fait).
   */
  assurerMetadonnees: () => Promise<void>
  /** Le seul nouvel essai, sur action de l'utilisateur (« Réessayer »). */
  reessayer: () => void
}

type EtatPrerequis = 'absent' | EtatFait

interface EtatCelluleInterne {
  etat: EtatFait
  cohorte?: AdmittedCohort
}

export function useEvaluationCahier(sources: SourcesEvaluationCahier): EvaluationCahier {
  const chargerReference = sources.chargerReference
    ?? (async () => territoiresDepuisReference(await chargerReferenceV2()))
  const chargerCatalogue = sources.chargerCatalogue
    ?? (async () => decouverteDepuisCatalogue(await chargerCatalogueV2()))
  const lireCellules = sources.lireCellules
    ?? ((reads: readonly CelluleRefRead[], signal: AbortSignal) => acquireCelluleRefs(reads, { signal }))
  const chargerContour = sources.chargerContour ?? ((niveau: NiveauContour) => chargerContours(niveau))

  const reference = ref<Territoire[] | null>(null)
  const discovery = ref<FigureDiscoveryResource[] | null>(null)
  const etatReference = ref<EtatPrerequis>('absent')
  const etatCatalogue = ref<EtatPrerequis>('absent')
  const cellules = ref<Map<string, EtatCelluleInterne>>(new Map())
  /** Les lectures de brouillon demandées (`demanderLectures`), par clé de cohorte. */
  const brouillon = ref<Map<string, CelluleRefRead>>(new Map())
  const contours = ref<ReadonlyMap<NiveauContour, EtatContour>>(new Map())

  let generation = 0
  let detruit = false
  let promesseReference: Promise<void> | null = null
  let promesseCatalogue: Promise<void> | null = null
  const controleurs = new Set<AbortController>()

  /* ---------------------------------------------------------- génération */

  const cleTerritoireCourante = (): string => {
    const territoire = sources.territoire()
    return territoire ? `${territoire.type}:${territoire.territoire}` : 'sans-territoire'
  }

  const identite = computed(() => {
    const cahier = sources.cahier()
    if (!cahier) return 'aucun-cahier'
    return `${cahier.id}|${cleTerritoireCourante()}|${sources.mode?.() ?? ''}`
  })

  /**
   * L'empreinte de la dernière identité acceptée : la matérialisation d'une
   * copie en référence donne un nouvel id au même contenu (`materialiserCopie`)
   * — mêmes Pages, même territoire, même mode ⇒ les faits lus sont portés,
   * jamais jetés à la première édition. Amorçée à la création : le watch ne
   * voit pas la valeur initiale.
   */
  const empreinteCourante = (): { cleTerritoire: string; mode: string; empreintePages: string } => {
    const cahier = sources.cahier()
    return {
      cleTerritoire: cleTerritoireCourante(),
      mode: sources.mode?.() ?? '',
      empreintePages: cahier ? JSON.stringify(cahier.pages) : '',
    }
  }
  let empreintePrecedente = empreinteCourante()

  watch(identite, () => {
    const courante = empreinteCourante()
    const memeDocument = empreintePrecedente.cleTerritoire === courante.cleTerritoire
      && empreintePrecedente.mode === courante.mode
      && empreintePrecedente.empreintePages === courante.empreintePages
      && courante.empreintePages !== ''
    empreintePrecedente = courante
    if (memeDocument) return
    generation += 1
    for (const controleur of controleurs) controleur.abort()
    controleurs.clear()
    cellules.value = new Map()
    brouillon.value = new Map()
  })

  onUnmounted(() => {
    detruit = true
    for (const controleur of controleurs) controleur.abort()
    controleurs.clear()
  })

  /* ---------------------------------------------------------- prérequis */

  function assurerReference(): Promise<void> {
    if (etatReference.value === 'lu' || etatReference.value === 'echec') return Promise.resolve()
    if (promesseReference) return promesseReference
    etatReference.value = 'en-cours'
    promesseReference = chargerReference()
      .then((lue) => { if (!detruit) { reference.value = lue; etatReference.value = 'lu' } })
      .catch(() => { if (!detruit) etatReference.value = 'echec' })
      .finally(() => { promesseReference = null })
    return promesseReference
  }

  function assurerCatalogue(): Promise<void> {
    if (etatCatalogue.value === 'lu' || etatCatalogue.value === 'echec') return Promise.resolve()
    if (promesseCatalogue) return promesseCatalogue
    etatCatalogue.value = 'en-cours'
    promesseCatalogue = chargerCatalogue()
      .then((lu) => { if (!detruit) { discovery.value = lu; etatCatalogue.value = 'lu' } })
      .catch(() => { if (!detruit) etatCatalogue.value = 'echec' })
      .finally(() => { promesseCatalogue = null })
    return promesseCatalogue
  }

  /** Le seul réchauffement externe des métadonnées (voir l'interface). */
  function assurerMetadonnees(): Promise<void> {
    return Promise.all([assurerReference(), assurerCatalogue()]).then(() => undefined)
  }

  /* ---------------------------------------------------------- plan dérivé */

  /**
   * Le plan critique dérivé (#1544 conservé dans la session) : Figures de la
   * Page critique (toutes sans `pageCritique`) + Règles de toutes les Pages,
   * par l'unique planificateur (`planifierLecturesCritiques`). Les Figures des
   * autres Pages sont le plan suivant, lancé quand les critiques sont réglées.
   */
  /** Les cohortes lues à l'instant — la même source que le computed `cohorts` ci-dessous, lisible dès le plan. */
  const cohortsLues = (): AdmittedCohort[] =>
    [...cellules.value.values()]
      .filter((etat) => etat.etat === 'lu' && etat.cohorte)
      .map((etat) => etat.cohorte!)

  /** Les faits réglés à l'instant (#1657) : référence lue/échec, Cellules lues/échec — la loi `FaitsRegles` des Règles et des Choix. */
  function faitsRegles(): FaitsRegles {
    return {
      referenceReglee: etatReference.value === 'lu' || etatReference.value === 'echec',
      celluleReglee,
    }
  }

  /**
   * La projection des Choix pour le plan (#1657) : territoire et référence
   * courants, faits de la session. Les Figures planifiées sont celles de la
   * Branche appliquée ; les Conditions de toutes les Branches sont lues
   * pour la connaître (elles entrent au plan comme les Règles de Page).
   */
  function projectionChoix(): ProjectionChoixPlan {
    return {
      territoire: sources.territoire() ?? null,
      reference: reference.value ?? [],
      faits: faitsRegles(),
    }
  }

  const demandesCritiques = (avecBrouillon: readonly CelluleRefRead[]): CelluleRefRead[] => {
    const cahier = sources.cahier()
    if (!cahier) return []
    const niveau = sources.territoire()?.type ?? null
    const { missing } = planifierLecturesCritiques(
      cahier.pages, sources.pageCritique?.() ?? null, cohortsLues(), niveau, discovery.value ?? undefined, avecBrouillon,
      cahier.conditions ?? LISTE_CONDITIONS_VIDE, projectionChoix(),
    )
    // La Règle de Modèle (#1655) est critique comme celles des Pages : ses
    // Cellules entrent dans le même plan dédupliqué.
    missing.push(...lecturesRegleModele(cahier, cahier.conditions ?? LISTE_CONDITIONS_VIDE))
    return planCelluleRefs(missing).map((demande) => ({
      cell: demande.cell, level: demande.level, scope: demande.scope,
    }))
  }

  const demandesCritiquesHorsBrouillon = computed<CelluleRefRead[]>(() => demandesCritiques([]))

  const demandesAutresPages = computed<CelluleRefRead[]>(() => {
    const cahier = sources.cahier()
    const critiqueId = sources.pageCritique?.() ?? null
    if (!cahier || critiqueId === null || !discovery.value) return []
    const niveau = sources.territoire()?.type ?? null
    const liste = cahier.conditions ?? LISTE_CONDITIONS_VIDE
    const territoire = sources.territoire() ?? null
    const ctx = contexteEvaluationRegles({ reference: reference.value ?? [], cohorts: cohortsLues(), discovery: discovery.value, territoire })
    const autres = pagesProjeteesChoix(
      cahier.pages.filter((page) => page.id !== critiqueId), territoire, ctx, liste, faitsRegles(),
    ).flatMap((page) => pageFigures(page, liste))
    return planifierLecturesFigures(autres, [], niveau, discovery.value).missing
  })

  const cleDe = (read: CelluleRefRead): string => cohortKey(read.cell, read.level)

  function fixerCellules(entrees: Array<readonly [string, EtatCelluleInterne]>): void {
    const suivant = new Map(cellules.value)
    for (const [cle, etat] of entrees) suivant.set(cle, etat)
    cellules.value = suivant
  }

  /**
   * Les faits qui ne dépendent pas de la découverte : Cellules des Règles de
   * toutes les Pages + brouillon du panneau. Ils se lisent même catalogue en
   * échec — une Page à Règle ne reste jamais en attente d'un fait qui ne
   * viendra pas (#1653 revue item 1).
   */
  const demandesReglesEtBrouillon = (): CelluleRefRead[] => {
    const cahier = sources.cahier()
    if (!cahier) return []
    const liste = cahier.conditions ?? LISTE_CONDITIONS_VIDE
    const regles = cahier.pages.flatMap((page) => [
      ...lecturesReglePage(page, liste),
      ...lecturesReglesChoix(page, liste),
    ])
    regles.push(...lecturesRegleModele(cahier, liste))
    return planCelluleRefs([...regles, ...brouillon.value.values()]).map((demande) => ({
      cell: demande.cell, level: demande.level, scope: demande.scope,
    }))
  }

  /** Toutes les Cellules des figures projetées du Cahier, planifiées sans découverte (#1657 : Branche appliquée seule). */
  const demandesFiguresToutes = (): CelluleRefRead[] => {
    const cahier = sources.cahier()
    if (!cahier) return []
    const liste = cahier.conditions ?? LISTE_CONDITIONS_VIDE
    const niveau = sources.territoire()?.type ?? null
    const territoire = sources.territoire() ?? null
    const ctx = contexteEvaluationRegles({ reference: reference.value ?? [], cohorts: cohortsLues(), discovery: discovery.value ?? [], territoire })
    return planifierLecturesFigures(
      pagesProjeteesChoix(cahier.pages, territoire, ctx, liste, faitsRegles()).flatMap((page) => pageFigures(page, liste)), [], niveau, discovery.value ?? undefined,
    ).missing
  }

  /**
   * Catalogue en échec : les faits qui en dépendent (les lectures de figures,
   * bornées par la découverte) se règlent en échec-dépendance — jamais en
   * attente bloqué. `reessayer` les rend et le plan repart normalement.
   */
  function marquerEchecDependance(demandes: readonly CelluleRefRead[]): void {
    const entrees = demandes
      .filter((demande) => !cellules.value.has(cleDe(demande)))
      .map((demande) => [cleDe(demande), { etat: 'echec' }] as const)
    if (entrees.length) fixerCellules(entrees)
  }

  /**
   * Lance les lectures manquantes par ressource (#1653 revue figure) : un
   * échec réseau sur une ressource ne condamne que ses propres faits — la
   * Règle lue sur une autre ressource se règle normalement. La couche
   * Cellules déduplique déjà les requêtes par ressource en dessous.
   */
  function lancerManquantes(demandes: readonly CelluleRefRead[]): void {
    if (detruit || !demandes.length) return
    const manquantes = demandes.filter((demande) => !cellules.value.has(cleDe(demande)))
    if (!manquantes.length) return
    fixerCellules(manquantes.map((demande) => [cleDe(demande), { etat: 'en-cours' }] as const))
    const groupes = new Map<string, CelluleRefRead[]>()
    for (const demande of manquantes) {
      const groupe = groupes.get(demande.cell.resource) ?? []
      groupe.push(demande)
      groupes.set(demande.cell.resource, groupe)
    }
    for (const groupe of groupes.values()) {
      const controleur = new AbortController()
      controleurs.add(controleur)
      const generationAuLancement = generation
      void lireCellules(groupe, controleur.signal)
        .then((lues) => {
          if (detruit || generationAuLancement !== generation) return
          const parCle = new Map(lues.map((cohorte) => [cohortKey(cohorte.cell, cohorte.level), cohorte]))
          fixerCellules(groupe.map((demande) => {
            const cle = cleDe(demande)
            const cohorte = parCle.get(cle)
            return [cle, cohorte ? { etat: 'lu', cohorte } : { etat: 'lu' }] as const
          }))
        })
        .catch(() => {
          if (detruit || generationAuLancement !== generation) return
          fixerCellules(groupe.map((demande) => [cleDe(demande), { etat: 'echec' }] as const))
        })
        .finally(() => {
          controleurs.delete(controleur)
        })
    }
  }

  /**
   * La dérivation du plan : prérequis lancés quand le Cahier a des Figures ou
   * des Règles ; lectures lancées — une fois, dédupliquées contre l'état —
   * quand la découverte (qui borne les lectures des marques) est lue.
   * Catalogue en échec : les Règles (et le brouillon) se lisent quand même,
   * les faits de figure se règlent en échec-dépendance — rien ne reste en
   * attente d'un fait impossible. Un fait en échec n'est jamais relancé :
   * seul `reessayer` l'y rend.
   */
  watchEffect(() => {
    if (detruit) return
    const cahier = sources.cahier()
    if (!cahier) return
    const aFigures = cahier.pages.some((page) => pageFigures(page).length > 0)
    const aChoix = cahier.pages.some((page) => documentContientChoix(page.document))
    const aRegles = cahier.pages.some((page) => page.regle) || Boolean(cahier.regle) || aChoix
    if (aFigures || aRegles || brouillon.value.size > 0) {
      void assurerReference()
      void assurerCatalogue()
    }
    if (etatCatalogue.value === 'echec') {
      lancerManquantes(demandesReglesEtBrouillon())
      marquerEchecDependance(demandesFiguresToutes())
      return
    }
    if (etatCatalogue.value !== 'lu') return
    const critiques = demandesCritiques([...brouillon.value.values()])
    lancerManquantes(critiques)
    // Les autres Pages suivent quand les critiques sont réglées (lu ou échec) :
    // dérivé de l'état des faits, jamais d'un compteur ni d'un délai.
    const critiquesReglees = critiques.every((demande) => {
      const etat = cellules.value.get(cleDe(demande))?.etat
      return etat === 'lu' || etat === 'echec'
    })
    if (critiquesReglees) lancerManquantes(demandesAutresPages.value)
  })

  /* ---------------------------------------------------------- états lus */

  const cohorts = computed<AdmittedCohort[]>(cohortsLues)

  const enAttente = computed<boolean>(() => {
    const cahier = sources.cahier()
    if (!cahier) return false
    const aFigures = cahier.pages.some((page) => pageFigures(page).length > 0)
    const aRegles = cahier.pages.some((page) => page.regle) || Boolean(cahier.regle)
      || cahier.pages.some((page) => documentContientChoix(page.document))
    if (aFigures || aRegles) {
      if (etatReference.value === 'en-cours' || etatCatalogue.value === 'en-cours') return true
      if (etatCatalogue.value === 'absent' || etatReference.value === 'absent') return true
    }
    return demandesCritiquesHorsBrouillon.value.some((demande) => {
      const etat = cellules.value.get(cleDe(demande))
      return !etat || etat.etat === 'en-cours'
    })
  })

  const erreurCatalogue = computed(() => (etatCatalogue.value === 'echec' ? EVALUATION_CATALOGUE_ECHEC_TEXT : null))
  const erreurReference = computed(() => (etatReference.value === 'echec' ? EVALUATION_REFERENCE_ECHEC_TEXT : null))

  /** Les clés des Cellules lues par les Règles de toutes les Pages du Cahier. */
  const clesRegles = computed<ReadonlySet<string>>(() => {
    const cahier = sources.cahier()
    return new Set(cahier ? cahier.pages.flatMap((page) => lecturesReglePage(page, cahier.conditions ?? LISTE_CONDITIONS_VIDE)).map(cleDe) : [])
  })

  /** Les clés des Cellules lues par les expressions des Choix (#1657), nommées à part comme celles des Règles. */
  const clesChoix = computed<ReadonlySet<string>>(() => {
    const cahier = sources.cahier()
    return new Set(cahier ? cahier.pages.flatMap((page) => lecturesReglesChoix(page, cahier.conditions ?? LISTE_CONDITIONS_VIDE)).map(cleDe) : [])
  })

  /** Les clés des Cellules lues par la Règle de Modèle (#1655), nommées à part. */
  const clesRegleModele = computed<ReadonlySet<string>>(() => {
    const cahier = sources.cahier()
    return new Set(cahier ? lecturesRegleModele(cahier, cahier.conditions ?? LISTE_CONDITIONS_VIDE).map(cleDe) : [])
  })

  /**
   * L’échec propre à la Règle de Modèle (#1655 revue round 2) : lu par les
   * vues avant tout verdict Non. Toute lecture dont le verdict dépend en
   * échec prime sur Non — les Cellules de la Règle ET la référence
   * territoriale quand une Condition référencée la lit (Attribut/Valeur
   * résolvent le territoire mesuré dans la référence ; sans elle, Inconnu
   * deviendrait Non en silence). Une Règle Niveau seule ne dépend pas de
   * la référence : son verdict reste calculable.
   */
  const regleModeleEnEchec = computed<boolean>(() => {
    const cahier = sources.cahier()
    if (!cahier?.regle?.trim() || !sources.territoire()) return false
    if (demandesCritiquesHorsBrouillon.value.some(
      (demande) => clesRegleModele.value.has(cleDe(demande)) && cellules.value.get(cleDe(demande))?.etat === 'echec',
    )) return true
    if (etatReference.value !== 'echec') return false
    const liste = cahier.conditions ?? LISTE_CONDITIONS_VIDE
    return Object.values(entreesReferenceesRegle(cahier.regle, liste))
      .some((entree) => conditionDependDeLaReference(entree.condition))
  })

  /**
   * Le message d'échec AU NIVEAU PAGE (#1653 revue round 4), nommé par genre :
   * catalogue, référence, Cellules de Règle — jamais les Cellules de figure,
   * dont l'échec appartient à la figure elle-même (`erreurFigure`). Deux
   * propriétaires, deux messages : la bannière de page ne redouble jamais
   * une alerte de marque.
   */
  const erreurLectures = computed<string | null>(() => {
    // Catalogue d'abord : la lecture de la référence passe par lui — quand les
    // deux sont en échec, le catalogue est la cause à nommer.
    if (etatCatalogue.value === 'echec') return EVALUATION_CATALOGUE_ECHEC_TEXT
    if (etatReference.value === 'echec') return EVALUATION_REFERENCE_ECHEC_TEXT
    const regleEnEchec = demandesCritiquesHorsBrouillon.value.some(
      (demande) => clesRegles.value.has(cleDe(demande)) && cellules.value.get(cleDe(demande))?.etat === 'echec',
    )
    if (regleEnEchec) return EVALUATION_REGLE_ECHEC_TEXT
    const choixEnEchec = demandesCritiquesHorsBrouillon.value.some(
      (demande) => clesChoix.value.has(cleDe(demande)) && cellules.value.get(cleDe(demande))?.etat === 'echec',
    )
    if (choixEnEchec) return EVALUATION_CHOIX_ECHEC_TEXT
    return regleModeleEnEchec.value ? EVALUATION_REGLE_MODELE_ECHEC_TEXT : null
  })

  const brouillonEnChargement = computed(() =>
    [...brouillon.value.keys()].some((cle) => {
      const etat = cellules.value.get(cle)
      return !etat || etat.etat === 'en-cours'
    }),
  )

  const brouillonErreur = computed<string | null>(() =>
    [...brouillon.value.keys()].some((cle) => cellules.value.get(cle)?.etat === 'echec')
      ? EVALUATION_REGLE_ECHEC_TEXT
      : null,
  )

  function etatCellule(cell: FigureCell, level: FigureLevel): EtatFait | undefined {
    return cellules.value.get(cohortKey(cell, level))?.etat
  }

  /** La cause du premier filtre de la figure (figure, segment ou part) qui ne se résout pas, ou null. */
  function refusFiltreFigure(spec: CahierFigureSpecResolu): GenreRefusFiltre | null {
    const refus = genreRefusFiltre
    const figure = refus(spec.filtre)
    if (figure) return figure
    for (const groupe of spec.bars?.bars ?? []) {
      for (const barre of groupe.barres) {
        for (const segment of barre.segments) {
          const genre = refus(segment.filtre)
          if (genre) return genre
        }
      }
    }
    for (const groupe of spec.anneau?.groupes ?? []) {
      for (const ring of groupe.rings) {
        for (const part of ring.parts) {
          const genre = refus(part.filtre)
          if (genre) return genre
        }
      }
    }
    return null
  }

  /** Le message d'une erreur de DÉFINITION du filtre : chacun renvoie à l'ouverture du filtre. */
  const MESSAGE_REFUS_FILTRE: Record<GenreRefusFiltre, string> = {
    'lettre-absente': FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT,
    niveau: FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT,
    illisible: FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT,
  }

  function erreurFigure(spec: CahierFigureSpecResolu): ErreurFigure | null {
    // Un filtre qui ne se résout pas (lettre absente de la liste, Condition de
    // niveau dans un filtre de population, expression illisible) est l'erreur
    // de DÉFINITION de la figure (#1654 revue 2) : elle prime sur les échecs de
    // lecture — déterministe, elle ne se répare pas en relisant (donc jamais
    // « Réessayer »), et la figure ne dessine rien plutôt que la population entière.
    const refus = refusFiltreFigure(spec)
    if (refus) return { message: MESSAGE_REFUS_FILTRE[refus], reessayable: false }
    const niveau = sources.territoire()?.type ?? null
    const reads = figureReads(spec, niveau, discovery.value ?? undefined)
    // Une lecture en échec, elle, se répare en relisant.
    return reads.some((read) => cellules.value.get(cleDe(read))?.etat === 'echec')
      ? { message: FIGURE_VALEURS_INDISPONIBLES_TEXT, reessayable: true }
      : null
  }

  function celluleReglee(cell: FigureCell, level: FigureLevel): boolean {
    const etat = etatCellule(cell, level)
    return etat === 'lu' || etat === 'echec'
  }

  function pageEnAttente(page: CahierPage): boolean {
    if (!sources.territoire()) return false
    const liste = sources.cahier()?.conditions ?? LISTE_CONDITIONS_VIDE
    const faits = faitsRegles()
    // La même loi « en attente » pour la Règle de la Page et pour les
    // expressions des Choix qu'elle porte (#1657) : tant qu'un fait n'est
    // ni lu ni en échec, la Page garde sa place et rien n'est décidé.
    return pageRegleEnAttente(page, faits, liste)
      || documentChoixEnAttente(page.document, sources.territoire(), liste, faits)
  }

  function regleModeleEnAttenteEvaluation(): boolean {
    if (!sources.territoire()) return false
    return regleModeleEnAttente(sources.cahier()?.regle, {
      referenceReglee: etatReference.value === 'lu' || etatReference.value === 'echec',
      celluleReglee,
    }, sources.cahier()?.conditions ?? LISTE_CONDITIONS_VIDE)
  }

  /* ---------------------------------------------------------- demandes */

  function attendreReglement(cles: readonly string[]): Promise<void> {
    const reglees = () => cles.every((cle) => {
      const etat = cellules.value.get(cle)?.etat
      return etat === 'lu' || etat === 'echec'
    })
    if (reglees()) return Promise.resolve()
    const generationAuLancement = generation
    return new Promise<void>((resolve) => {
      const stop = watch(cellules, () => {
        if (generationAuLancement !== generation || reglees()) { stop(); resolve() }
      })
    })
  }

  function demanderLectures(reads: readonly CelluleRefRead[]): Promise<void> {
    // Une demande vide ne signifie rien (revue round 7) : le réchauffement des
    // métadonnées a son seul seam, `assurerMetadonnees`.
    if (detruit || !reads.length) return Promise.resolve()
    void assurerReference()
    void assurerCatalogue()
    const suivant = new Map(brouillon.value)
    for (const read of reads) suivant.set(cleDe(read), read)
    brouillon.value = suivant
    // Les lectures du brouillon ne dépendent pas de la découverte : elles
    // partent catalogue lu ou en échec (l'effet les relance au règlement).
    if (etatCatalogue.value === 'lu' || etatCatalogue.value === 'echec') lancerManquantes(reads)
    return attendreReglement(reads.map(cleDe))
  }

  function demanderContour(niveau: NiveauContour): void {
    if (detruit || contours.value.has(niveau)) return
    const suivant = new Map(contours.value)
    suivant.set(niveau, { etat: 'en-cours' })
    contours.value = suivant
    chargerContour(niveau)
      .then((valeur) => {
        if (detruit) return
        const apres = new Map(contours.value)
        apres.set(niveau, { etat: 'lu', valeur })
        contours.value = apres
      })
      .catch(() => {
        if (detruit) return
        const apres = new Map(contours.value)
        apres.set(niveau, { etat: 'echec' })
        contours.value = apres
      })
  }

  function etatContour(niveau: NiveauContour): EtatContour | undefined {
    return contours.value.get(niveau)
  }

  function reessayer(): void {
    if (detruit) return
    if (etatReference.value === 'echec') etatReference.value = 'absent'
    if (etatCatalogue.value === 'echec') etatCatalogue.value = 'absent'
    const suivant = new Map(cellules.value)
    for (const [cle, etat] of suivant) {
      if (etat.etat === 'echec') suivant.delete(cle)
    }
    cellules.value = suivant
    const contoursEnEchec = [...contours.value.entries()]
      .filter(([, etat]) => etat.etat === 'echec')
      .map(([niveau]) => niveau)
    const contoursSuivants = new Map(contours.value)
    for (const niveau of contoursEnEchec) contoursSuivants.delete(niveau)
    contours.value = contoursSuivants
    void assurerReference()
    void assurerCatalogue()
    // Les contours en échec demandés repartent, eux aussi, seulement ici.
    for (const niveau of contoursEnEchec) demanderContour(niveau)
  }

  return {
    reference,
    discovery,
    cohorts,
    catalogueEnChargement: computed(() => etatCatalogue.value === 'en-cours'),
    referenceEnChargement: computed(() => etatReference.value === 'en-cours'),
    erreurCatalogue,
    erreurReference,
    enAttente,
    erreurLectures,
    brouillonEnChargement,
    brouillonErreur,
    pageEnAttente,
    regleModeleEnAttente: regleModeleEnAttenteEvaluation,
    regleModeleEnEchec,
    etatCellule,
    faitsRegles,
    erreurFigure,
    demanderLectures,
    demanderContour,
    etatContour,
    contours,
    assurerMetadonnees,
    reessayer,
  }
}
