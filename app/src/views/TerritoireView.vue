<script setup lang="ts">
/**
 * La page Territoire - depuis #1505, le Cahier Mobilité sur la couche v2.
 *
 * Les figures déclarent leurs Cellules et l'acquisition partagée (`@/cellules`)
 * lit la page visible d'abord ; les autres pages sont préchargées en arrière
 * plan (#1544). Le PDF attend que toutes les pages soient acquises. La
 * référence et le catalogue v2 restent les seules lectures de session.
 *
 * States: squelette pendant la lecture de la référence et du catalogue ;
 * erreur typée avec Réessayer ; état vide honnête quand le territoire ou son
 * type est absent de la référence.
 */
import { AlertCircle, SearchX } from 'lucide-vue-next'
import { computed, nextTick, provide, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AppIcon from '@/components/AppIcon.vue'
import EnTeteEditorial from '@/components/EnTeteEditorial.vue'
import type { FilArianeEntree } from '@/components/EnTeteEditorial.vue'
import { ACCUEIL_LABEL } from '@/components/enTeteContent'
import ProductionMobiliteV2 from '@/fiche/mobilite/ProductionMobiliteV2.vue'
import {
  construireTerritoireFactsV2, declarationsMobiliteV2, niveauOfficielDuGroupe, resoudreMobiliteV2,
  type ResolutionMobiliteV2,
} from '@/fiche/mobilite/donneesMobiliteV2'
import {
  appliquerSectionsAedarEnChargement, appliquerSectionsAedarV2, construireDonneesAedarV2,
  declarationsPage1AedarGroupes, type DeclarationsPage1Groupes, type DonneesAedarV2,
} from '@/fiche/mobilite/aedarMobiliteV2'
import { acquireCelluleRefs, prefetchCelluleRefs } from '@/cellules'
import type { AdmittedCohort, CelluleRefRead } from '@/cellules'
import { fetchAedarDiversityLossMapLegend } from '@/fiche/content/aedarDiversityLossMaps'
import type { AedarDiversityLossMapMetadata } from '@/fiche/content/aedarDiversityLossMaps'
import {
  catalogue as chargerCatalogueV2,
  cleTerritoire,
  ErreurReferencePerimee,
  etatSession,
  reference as chargerReferenceV2,
  type Catalogue,
  type MembreReference,
  type Reference,
  type TypeTerritoire,
} from '@/donnees'
import { MISE_A_JOUR_REQUISE_TEXT } from '@/contenu/etatSession'
import { TERRITOIRE_TEXTES } from '@/fiche/content/territoireContent'
import {
  CONTROLE_COMPARAISON_KEY,
  PARAM_COMPARAISON,
  comparaisonTerritorialeEligible,
  contextesDepuisReference,
  libelleSelectionComparaison,
  presetsDisponibles,
  resoudreSelectionComparaison,
  serialiserSelection,
  type ControleComparaison,
  type SelectionComparaison,
} from '@/fiche/comparisonContext'
import { resolveMobiliteThemeContent } from '@/fiche/content/themeContent'
import type { ContentSection, ThemeContent } from '@/fiche/content/themeContent'
import type { TerritoryFacts } from '@/fiche/content/territoryFacts'
import type { AedarEquipmentHorizon } from '@/fiche/content/aedarEquipmentBuckets'
import { echelleContexte } from '@/fiche/echelleContexte'
import { LIENS_LISTES, NOMS_TYPES } from '@/fiche/onglets'
import { cahierPaginationFor, resoudreSelectionPage } from '@/fiche/prototype/cahierPagination'
import type { Payload } from '@/payload/types'

const PAGE_ACCES = 'acces-aux-services'
const PAGE_PARTAGE = 'partage-de-lespace-public'
const PAGE_TRANSIT = 'offre-transports-commun'
type PageCahier = typeof PAGE_ACCES | typeof PAGE_PARTAGE | typeof PAGE_TRANSIT
const PAGES_CAHIER: readonly PageCahier[] = [PAGE_ACCES, PAGE_PARTAGE, PAGE_TRANSIT]
const HORIZON_AEDAR_DEFAUT: AedarEquipmentHorizon = 15

const route = useRoute()
const router = useRouter()

const session = etatSession()
const miseAJourRequise = computed(() => session.value.miseAJourRequise)

const typeRoute = computed(() => String(route.params.type ?? ''))
const idRoute = computed(() => String(route.params.id ?? ''))

const referenceV2 = shallowRef<Reference | null>(null)
const catalogueV2 = shallowRef<Catalogue | null>(null)
const chargementFiche = ref(true)
const erreurFiche = ref<string | null>(null)
let sequenceFiche = 0
const retryFiche = ref(0)

async function chargerReference(): Promise<void> {
  const sequence = ++sequenceFiche
  chargementFiche.value = true
  erreurFiche.value = null
  try {
    const [reference, catalogue] = await Promise.all([chargerReferenceV2(), chargerCatalogueV2()])
    if (sequence !== sequenceFiche) return
    referenceV2.value = reference
    catalogueV2.value = catalogue
    chargementFiche.value = false
  } catch (error) {
    if (sequence !== sequenceFiche) return
    referenceV2.value = null
    catalogueV2.value = null
    erreurFiche.value = TERRITOIRE_TEXTES.erreurChargement
    chargementFiche.value = false
  }
}
watch(retryFiche, () => { void chargerReference() }, { immediate: true })

const resolution = computed<ResolutionMobiliteV2 | null>(() =>
  referenceV2.value
    ? resoudreMobiliteV2(referenceV2.value, typeRoute.value, idRoute.value, route.query[PARAM_COMPARAISON])
    : null,
)
const cible = computed(() => resolution.value?.cible ?? null)
const territoires = computed(() => resolution.value?.territoires ?? [])
const typeValide = computed(() => cible.value !== null)
const cibleMembre = computed(() => {
  const reference = referenceV2.value
  const territoire = resolution.value?.cible
  if (!reference || !territoire) return null
  return reference.parCle.get(cleTerritoire(territoire.type as TypeTerritoire, territoire.territoire)) ?? null
})

const contextesComparaison = computed(() => {
  const territoire = cible.value
  return territoire ? contextesDepuisReference(territoire, territoires.value) : {}
})
const resolutionSelection = computed(() => resolution.value?.resolution ?? null)

const resolutionDefaut = computed(() => {
  const territoire = cible.value
  if (!territoire) return null
  return resoudreSelectionComparaison({
    territoire,
    demande: undefined,
    contextes: contextesComparaison.value,
    territoires: territoires.value,
  })
})
const presetsSelection = computed(() => presetsDisponibles({
  territoire: cible.value,
  contextes: contextesComparaison.value,
  territoires: territoires.value,
}))
const libelleActifSelection = computed(() => {
  const resolutionActive = resolutionSelection.value
  return resolutionActive ? libelleSelectionComparaison(resolutionActive) : null
})
const controleComparaison = computed<ControleComparaison | null>(() => {
  if (!cible.value || !comparaisonTerritorialeEligible(cible.value)) return null
  const resolutionActive = resolutionSelection.value
  const defaut = resolutionDefaut.value
  if (!resolutionActive || !defaut) return null
  return {
    focal: cible.value,
    territoires: territoires.value,
    selection: resolutionActive.selection,
    libelleActif: libelleActifSelection.value,
    presetDefaut: defaut.preset,
    presets: presetsSelection.value,
    choisir: choisirSelection,
  }
})
provide(CONTROLE_COMPARAISON_KEY, controleComparaison)

function choisirSelection(selectionChoisie: SelectionComparaison): void {
  const query = { ...route.query }
  const valeur = serialiserSelection(selectionChoisie)
  if (valeur === undefined) delete query[PARAM_COMPARAISON]
  else query[PARAM_COMPARAISON] = valeur
  void router.replace({ query, hash: route.hash })
}

watch(resolutionSelection, (resolutionActive) => {
  if (!resolutionActive?.canonicaliser) return
  const query = { ...route.query }
  const valeur = serialiserSelection(resolutionActive.selection)
  if (valeur === undefined) delete query[PARAM_COMPARAISON]
  else query[PARAM_COMPARAISON] = valeur
  void router.replace({ query, hash: route.hash })
}, { immediate: true })

/* ------------------------------------------- pages : déclarations et chargement */

const horizonAedar = ref<AedarEquipmentHorizon>(HORIZON_AEDAR_DEFAUT)
const cohortsParPage = shallowRef<Partial<Record<PageCahier, readonly AdmittedCohort[]>>>({})
/** Page 1 AEDAR : summaries/ramps and waffle shares arrive independently (#1561). */
const cohortesSyntheses = shallowRef<readonly AdmittedCohort[] | null>(null)
const cohortesPart = shallowRef<readonly AdmittedCohort[] | null>(null)
const horizonPart = ref<AedarEquipmentHorizon>(HORIZON_AEDAR_DEFAUT)
/** Pages dont le rechargement en arrière-plan a échoué : elles ne comptent pas comme chargées. */
const pagesEnEchec = new Set<PageCahier>()
const pagePrete = ref(false)
const statutFaits = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const erreurFaits = ref<string | null>(null)
const retryFaits = ref(0)
let sequenceContexte = 0
let sequenceVisible = 0
let sequenceHorizon = 0
let pageCourante: PageCahier = PAGE_ACCES
let identiteContexte = ''
let signatureDeclarationContexte = ''

/** Signature des entrées de déclaration : groupe actif, positions et niveau officiel. */
function signatureDeclarations(reference: Reference, res: ResolutionMobiliteV2): string {
  const groupe = res.comparaison?.groupe ?? []
  const groupeActif = res.comparaison !== null && groupe.length > 0
  const officiel = niveauOfficielDuGroupe(reference, res.comparaison) ?? ''
  return `${groupeActif ? 'groupe' : 'aucun'}|${groupe.join(',')}|${officiel}`
}

const faits = computed<TerritoryFacts | null>(() => {
  const reference = referenceV2.value
  const catalogue = catalogueV2.value
  const res = resolution.value
  if (!reference || !catalogue || !res?.cible) return null
  const cohorts = [
    ...(cohortsParPage.value[PAGE_PARTAGE] ?? []),
    ...(cohortsParPage.value[PAGE_TRANSIT] ?? []),
  ]
  return construireTerritoireFactsV2({ reference, catalogue, resolution: res, cohorts })
})

const donneesAedar = computed<DonneesAedarV2 | null>(() => {
  const reference = referenceV2.value
  const catalogue = catalogueV2.value
  const res = resolution.value
  const membre = cibleMembre.value
  const facts = faits.value
  if (!reference || !catalogue || !res || !membre || !facts) return null
  if (cohortesSyntheses.value === null && cohortesPart.value === null) return null
  const focalPos = reference.positionParCle.get(cleTerritoire(membre.type, membre.id))
  if (focalPos === undefined) return null
  return construireDonneesAedarV2({
    reference,
    catalogue,
    cible: membre,
    focalPos,
    comparaison: res.comparaison,
    territory: facts.territory,
    cohorts: [...(cohortesSyntheses.value ?? []), ...(cohortesPart.value ?? [])],
    cohortsSyntheses: cohortesSyntheses.value,
    cohortsPart: cohortesPart.value,
    horizon: horizonPart.value,
  })
})

const legendPerte = shallowRef<AedarDiversityLossMapMetadata>({ status: 'loading', legend: null })
let sequenceLegende = 0

/** Page 2/3 sections are drawn with the same anchors while their Cellules load. */
function sectionsEnChargementPage(sections: readonly ContentSection[]): readonly ContentSection[] {
  return sections.map((section) => ({
    ...section,
    availability: 'incomplete' as const,
    indicators: [],
    evidence: null,
    provenance: [],
    lecture: null,
  }))
}

const contenuMobilite = computed<ThemeContent | null>(() => {
  const reference = referenceV2.value
  const catalogue = catalogueV2.value
  const res = resolution.value
  const facts = faits.value
  if (!reference || !catalogue || !res?.cible || !facts) return null
  const aedar = donneesAedar.value
  const base = resolveMobiliteThemeContent(facts, { accesV2Indisponible: aedar === null })
  const avecAedar = aedar
    ? appliquerSectionsAedarV2(base, aedar, legendPerte.value)
    : appliquerSectionsAedarEnChargement(base, facts.territory, legendPerte.value)
  const units = avecAedar.units.map((unit) => {
    if (unit.key === PAGE_ACCES || pageChargee(unit.key)) return unit
    return { ...unit, sections: sectionsEnChargementPage(unit.sections) }
  }) as ThemeContent['units']
  return { ...avecAedar, units }
})
const paginationCahier = computed(() =>
  contenuMobilite.value
    ? cahierPaginationFor({} as Payload, contenuMobilite.value, true)
    : null,
)

/** Per-figure loading flags: a null evidence frame is loading, never « indisponible ». */
const sectionsChargement = computed<readonly string[]>(() => {
  const catalogue = catalogueV2.value
  const reference = referenceV2.value
  const res = resolution.value
  if (!reference || !catalogue || !res?.cible) return []
  const aedarPresent = ['aedar_diversite', 'aedar_volume', 'aedar_part'].some((id) => catalogue.parId.has(id))
  const list: string[] = []
  if (aedarPresent && !pagesEnEchec.has(PAGE_ACCES)) {
    if (cohortesSyntheses.value === null) list.push('aedar-car-overview', 'aedar-access')
    if (cohortesPart.value === null) list.push('aedar-equipment-profile', 'aedar-equipment-explorer')
  }
  // A failed page keeps its error presentation; only a page still loading is
  // marked « Chargement des données… » (never mask a failure as loading).
  if (!pagesEnEchec.has(PAGE_PARTAGE) && !pageChargee(PAGE_PARTAGE)) {
    list.push('reseaux', 'stationnement-ravitaillement')
  }
  if (!pagesEnEchec.has(PAGE_TRANSIT) && !pageChargee(PAGE_TRANSIT)) {
    list.push('couverture-du-territoire', 'visiter-la-bretagne')
  }
  return list
})

// Les légendes des cartes de perte AEDAR sont des actifs statiques (sidecars
// JSON des images publiées), chargées dès que le territoire est connu : la
// section des cartes les attend sans bloquer le reste de la page.
watch([() => faits.value?.territory ?? null, retryFaits], async ([territoire], _old, onCleanup) => {
  const sequence = ++sequenceLegende
  let cancelled = false
  onCleanup(() => { cancelled = true })
  if (!territoire) {
    legendPerte.value = { status: 'loading', legend: null }
    return
  }
  legendPerte.value = { status: 'loading', legend: null }
  try {
    const legend = await fetchAedarDiversityLossMapLegend(territoire)
    if (!cancelled && sequence === sequenceLegende) {
      legendPerte.value = { status: 'ready', legend }
    }
  } catch {
    if (!cancelled && sequence === sequenceLegende) {
      legendPerte.value = { status: 'unavailable', legend: null }
    }
  }
}, { immediate: true })

function contenuDeBase(
  reference: Reference,
  catalogue: Catalogue,
  res: ResolutionMobiliteV2,
): { content: ThemeContent; pagination: ReturnType<typeof cahierPaginationFor> } {
  const facts = construireTerritoireFactsV2({ reference, catalogue, resolution: res, cohorts: [] })
  const content = resolveMobiliteThemeContent(facts, { accesV2Indisponible: true })
  return { content, pagination: cahierPaginationFor({} as Payload, content, true) }
}

function pageDepuisUrl(reference: Reference, catalogue: Catalogue, res: ResolutionMobiliteV2): PageCahier {
  const { content, pagination } = contenuDeBase(reference, catalogue, res)
  const selection = resoudreSelectionPage(route.hash, pagination, content.units)
  if (selection.key === 'sources') return PAGES_CAHIER[0]!
  return PAGES_CAHIER.includes(selection.key as PageCahier)
    ? selection.key as PageCahier
    : PAGES_CAHIER[0]!
}

function membreDe(reference: Reference, res: ResolutionMobiliteV2): MembreReference | null {
  return res.cible
    ? reference.parCle.get(cleTerritoire(res.cible.type as TypeTerritoire, res.cible.territoire)) ?? null
    : null
}

function groupesDeclarationPage1(
  reference: Reference,
  catalogue: Catalogue,
  res: ResolutionMobiliteV2,
  horizon: AedarEquipmentHorizon = horizonAedar.value,
): DeclarationsPage1Groupes {
  const membre = membreDe(reference, res)
  if (!membre) return { syntheses: [], part: [], detail: [] }
  return declarationsPage1AedarGroupes({
    reference,
    catalogue,
    cible: membre,
    comparaison: res.comparaison,
    horizon,
  })
}

function declarationsPourPage(
  page: PageCahier,
  reference: Reference,
  catalogue: Catalogue,
  res: ResolutionMobiliteV2,
): CelluleRefRead[] {
  if (page === PAGE_ACCES) {
    const groupes = groupesDeclarationPage1(reference, catalogue, res)
    return [...groupes.syntheses, ...groupes.part, ...groupes.detail]
  }
  const declarations = declarationsMobiliteV2({ reference, catalogue, resolution: res })
  return page === PAGE_PARTAGE ? [...declarations.partage] : [...declarations.transit]
}

function pageChargee(page: PageCahier): boolean {
  if (pagesEnEchec.has(page)) return false
  if (page === PAGE_ACCES) return cohortesSyntheses.value !== null && cohortesPart.value !== null
  return cohortsParPage.value[page] !== undefined
}

function poserCohorts(page: PageCahier, cohorts: readonly AdmittedCohort[]): void {
  pagesEnEchec.delete(page)
  if (page !== PAGE_ACCES) cohortsParPage.value = { ...cohortsParPage.value, [page]: cohorts }
}

function prefetcherAutresPages(
  visible: PageCahier,
  reference: Reference,
  catalogue: Catalogue,
  res: ResolutionMobiliteV2,
  sequence: number,
): void {
  if (sequence !== sequenceContexte) return
  const lectures = PAGES_CAHIER
    .filter((page) => page !== visible && !pageChargee(page))
    .flatMap((page) => declarationsPourPage(page, reference, catalogue, res))
  if (lectures.length > 0) void prefetchCelluleRefs(lectures)
}

/** Lets the browser paint the closed menu / pressed choice / loading state first. */
function laisserPeindre(): Promise<void> {
  if (import.meta.env.MODE === 'test') return nextTick().then(() => undefined)
  return new Promise((resolve) => {
    const raf = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0)
    raf(() => setTimeout(resolve, 0))
  })
}

async function acquerirPage(
  page: PageCahier,
  reference: Reference,
  catalogue: Catalogue,
  res: ResolutionMobiliteV2,
  options: { readonly initiale?: boolean; readonly visible?: boolean; readonly horizon?: AedarEquipmentHorizon } = {},
): Promise<void> {
  const sequence = sequenceContexte
  let visibleSequence: number | null = null
  const marquerVisible = (): void => {
    pageCourante = page
    visibleSequence = ++sequenceVisible
  }
  const obsolete = (): boolean =>
    sequence !== sequenceContexte || (visibleSequence !== null && visibleSequence !== sequenceVisible)

  if (page === PAGE_ACCES) {
    if (!options.initiale && pageChargee(PAGE_ACCES)) {
      if (options.visible) {
        pageCourante = PAGE_ACCES
        pagePrete.value = true
        erreurFaits.value = null
        statutFaits.value = 'ready'
      }
      return
    }
    if (options.visible) marquerVisible()
    const horizonChoisi = options.horizon ?? horizonAedar.value
    const groupes = groupesDeclarationPage1(reference, catalogue, res, horizonChoisi)
    statutFaits.value = 'loading'
    erreurFaits.value = null
    // The explorer's own detail read uses the same session cache; warming it
    // here never delays the page structure or the summary frame.
    if (groupes.detail.length > 0) void prefetchCelluleRefs(groupes.detail)
    let echec: unknown = null
    const synthesesChargees = cohortesSyntheses.value
    const partChargee = cohortesPart.value !== null && horizonPart.value === horizonChoisi
      ? cohortesPart.value
      : null
    const pSyntheses = groupes.syntheses.length === 0
      ? Promise.resolve<readonly AdmittedCohort[]>([])
      : synthesesChargees !== null
        ? Promise.resolve(synthesesChargees)
        : acquireCelluleRefs(groupes.syntheses)
    const pPart = groupes.part.length === 0
      ? Promise.resolve<readonly AdmittedCohort[]>([])
      : partChargee !== null
        ? Promise.resolve(partChargee)
        : acquireCelluleRefs(groupes.part)
    const attendre = (promesse: Promise<readonly AdmittedCohort[]>, appliquer: (cohorts: readonly AdmittedCohort[]) => void): Promise<void> =>
      promesse.then(
        (cohorts) => { if (!obsolete()) appliquer(cohorts) },
        (error: unknown) => { if (!obsolete() && echec === null) echec = error },
      )
    await Promise.all([
      attendre(pSyntheses, (cohorts) => { cohortesSyntheses.value = cohorts }),
      attendre(pPart, (cohorts) => { cohortesPart.value = cohorts; horizonPart.value = horizonChoisi }),
    ])
    if (obsolete()) return
    if (echec !== null) {
      // La session est invalidée par la couche ; l'utilisateur voit la notice
      // partagée et l'état d'erreur typé, jamais un HTTP brut.
      cohortesSyntheses.value = null
      cohortesPart.value = null
      erreurFaits.value = TERRITOIRE_TEXTES.erreurDonnees
      statutFaits.value = 'error'
      return
    }
    if (options.visible || options.initiale) {
      pagePrete.value = true
      pageCourante = PAGE_ACCES
    }
    statutFaits.value = 'ready'
    await nextTick()
    if (obsolete()) return
    if (options.initiale || options.visible) prefetcherAutresPages(PAGE_ACCES, reference, catalogue, res, sequence)
    return
  }

  const lectures = declarationsPourPage(page, reference, catalogue, res)
  if (!options.initiale && pageChargee(page)) {
    if (options.visible) {
      pageCourante = page
      pagePrete.value = true
      erreurFaits.value = null
      statutFaits.value = 'ready'
    }
    return
  }
  if (options.visible) marquerVisible()
  statutFaits.value = 'loading'
  erreurFaits.value = null
  try {
    const cohorts = lectures.length > 0 ? await acquireCelluleRefs(lectures) : []
    if (obsolete()) return
    poserCohorts(page, cohorts)
    if (options.visible || options.initiale) {
      pagePrete.value = true
      pageCourante = page
    }
    statutFaits.value = 'ready'
    await nextTick()
    if (obsolete()) return
    if (options.initiale || options.visible) prefetcherAutresPages(page, reference, catalogue, res, sequence)
  } catch (error) {
    if (obsolete()) return
    if (error instanceof ErreurReferencePerimee) {
      // La session est invalidée par la couche ; l'utilisateur voit la notice
      // partagée et l'état d'erreur typé, jamais un HTTP brut.
    }
    erreurFaits.value = TERRITOIRE_TEXTES.erreurDonnees
    statutFaits.value = 'error'
  }
}

/**
 * Recharge, en arrière-plan et après la page visible, toutes les pages sous
 * la nouvelle signature de déclaration (comparaison changée) : aucune page ne
 * garde les cohortes déclarées sous l'ancien groupe.
 */
function rechargerAutresPagesApresComparaison(
  visible: PageCahier,
  reference: Reference,
  catalogue: Catalogue,
  res: ResolutionMobiliteV2,
  sequence: number,
  signature: string,
): void {
  const autres = PAGES_CAHIER.filter((page) => page !== visible)
  type ResultatAutre =
    | { kind: 'acces'; syntheses: readonly AdmittedCohort[] | null; part: readonly AdmittedCohort[] | null }
    | { kind: 'page'; page: PageCahier; cohorts: readonly AdmittedCohort[] | null }
  void Promise.all(autres.map(async (page): Promise<ResultatAutre> => {
    if (page === PAGE_ACCES) {
      const groupes = groupesDeclarationPage1(reference, catalogue, res)
      const [syntheses, part] = await Promise.all([
        groupes.syntheses.length > 0 ? acquireCelluleRefs(groupes.syntheses).catch(() => null) : Promise.resolve([]),
        groupes.part.length > 0 ? acquireCelluleRefs(groupes.part).catch(() => null) : Promise.resolve([]),
      ])
      return { kind: 'acces', syntheses, part }
    }
    const lectures = declarationsPourPage(page, reference, catalogue, res)
    const cohorts = lectures.length > 0
      ? await acquireCelluleRefs(lectures).catch(() => null)
      : []
    return { kind: 'page', page, cohorts }
  })).then((resultats) => {
    if (sequence !== sequenceContexte || signature !== signatureDeclarationContexte) return
    let prochainesPages = { ...cohortsParPage.value }
    for (const resultat of resultats) {
      if (resultat.kind === 'acces') {
        if (resultat.syntheses === null || resultat.part === null) {
          cohortesSyntheses.value = null
          cohortesPart.value = null
          pagesEnEchec.add(PAGE_ACCES)
        } else {
          pagesEnEchec.delete(PAGE_ACCES)
          cohortesSyntheses.value = resultat.syntheses
          cohortesPart.value = resultat.part
          horizonPart.value = horizonAedar.value
        }
        continue
      }
      if (resultat.cohorts === null) {
        // Le rechargement en arrière-plan a échoué : la page n'est pas chargée
        // sous la nouvelle signature, la visiter la réacquiert et montre l'état
        // typé (Réessayer) au lieu de garder un silence définitif.
        delete prochainesPages[resultat.page]
        pagesEnEchec.add(resultat.page)
      } else {
        pagesEnEchec.delete(resultat.page)
        prochainesPages = { ...prochainesPages, [resultat.page]: resultat.cohorts }
      }
    }
    cohortsParPage.value = prochainesPages
  })
}

watch([
  referenceV2,
  catalogueV2,
  typeRoute,
  idRoute,
  () => route.query[PARAM_COMPARAISON],
  retryFaits,
], async ([reference, catalogue]) => {
  if (!reference || !catalogue || !resolution.value?.cible) {
    statutFaits.value = 'idle'
    pagePrete.value = false
    return
  }
  const res = resolution.value
  const identite = `${typeRoute.value}/${idRoute.value}`
  const identiteChangee = identite !== identiteContexte
  const dejaAffiche = statutFaits.value !== 'idle' || pagePrete.value
  if (identiteChangee) {
    identiteContexte = identite
    signatureDeclarationContexte = ''
    cohortsParPage.value = {}
    cohortesSyntheses.value = null
    cohortesPart.value = null
    pagesEnEchec.clear()
    pagePrete.value = false
    horizonAedar.value = HORIZON_AEDAR_DEFAUT
    horizonPart.value = HORIZON_AEDAR_DEFAUT
  }
  const signature = signatureDeclarations(reference, res)
  const comparaisonChangee = !identiteChangee && signatureDeclarationContexte !== ''
    && signature !== signatureDeclarationContexte
  if (comparaisonChangee) {
    // Invalide immédiatement les données dépendant de la comparaison : la
    // structure et les figures inchangées restent, les autres passent en
    // chargement. La page visible est relue d'abord.
    cohortsParPage.value = {}
    cohortesSyntheses.value = null
    pagesEnEchec.clear()
  }
  signatureDeclarationContexte = signature
  const sequence = ++sequenceContexte
  const pageInitiale = pageDepuisUrl(reference, catalogue, res)
  pageCourante = pageInitiale
  statutFaits.value = 'loading'
  erreurFaits.value = null
  // A comparison change or retry responds at once: paint the closed menu,
  // the chosen scope and the loading states before any heavy recompute.
  if (dejaAffiche || comparaisonChangee) await laisserPeindre()
  if (sequence !== sequenceContexte) return
  await acquerirPage(pageInitiale, reference, catalogue, res, { initiale: true, visible: true })
  if (sequence !== sequenceContexte) return
  if (comparaisonChangee) {
    rechargerAutresPagesApresComparaison(pageInitiale, reference, catalogue, res, sequence, signature)
  }
}, { immediate: true })

function surChapitreVisible(anchor: string): void {
  const reference = referenceV2.value
  const catalogue = catalogueV2.value
  const res = resolution.value
  if (!reference || !catalogue || !res?.cible) return
  const pagination = paginationCahier.value
  const entree = pagination?.entries.find((candidate) => candidate.anchor === anchor)
  const key = entree?.key as PageCahier | undefined
  if (!key || !PAGES_CAHIER.includes(key)) return
  if (key === pageCourante && pagePrete.value) return
  void acquerirPage(key, reference, catalogue, res, { visible: true })
}

watch(horizonAedar, async (horizon) => {
  const reference = referenceV2.value
  const catalogue = catalogueV2.value
  const res = resolution.value
  // The waffle selector is live as soon as the share Cellules exist, even while
  // the page-1 syntheses are still resolving: guard on that readiness, not on
  // `pagePrete` (#1561).
  if (!reference || !catalogue || !res?.cible || cohortesPart.value === null) return
  const sequence = sequenceContexte
  const horizonSequence = ++sequenceHorizon
  const groupe = groupesDeclarationPage1(reference, catalogue, res, horizon)
  // Keep the previous share Cellules mounted while the new horizon loads: the
  // waffle and explorer recognise the horizon mismatch and show a loading
  // state with the chosen option still visible (#1561). Only this horizon's
  // Cellules are read.
  erreurFaits.value = null
  await laisserPeindre()
  if (sequence !== sequenceContexte || horizonSequence !== sequenceHorizon || horizonAedar.value !== horizon) return
  try {
    const cohorts = groupe.part.length > 0 ? await acquireCelluleRefs(groupe.part) : []
    if (sequence !== sequenceContexte || horizonSequence !== sequenceHorizon || horizonAedar.value !== horizon) return
    cohortesPart.value = cohorts
    horizonPart.value = horizon
    if (pageCourante === PAGE_ACCES) statutFaits.value = 'ready'
  } catch (error) {
    if (sequence !== sequenceContexte || horizonSequence !== sequenceHorizon) return
    if (error instanceof ErreurReferencePerimee) {
      // même chemin typé que les autres lectures
    }
    erreurFaits.value = TERRITOIRE_TEXTES.erreurDonnees
    statutFaits.value = 'error'
  }
})

/** PDF export (#1544) : acquiert toutes les pages et attend avant la capture. */
async function assurerToutesPages(): Promise<void> {
  const reference = referenceV2.value
  const catalogue = catalogueV2.value
  const res = resolution.value
  if (!reference || !catalogue || !res?.cible) return
  const sequence = sequenceContexte
  for (const page of PAGES_CAHIER) {
    if (page === PAGE_ACCES) {
      const groupes = groupesDeclarationPage1(reference, catalogue, res, horizonAedar.value)
      const [syntheses, part] = await Promise.all([
        groupes.syntheses.length > 0 ? acquireCelluleRefs(groupes.syntheses) : Promise.resolve([]),
        groupes.part.length > 0 ? acquireCelluleRefs(groupes.part) : Promise.resolve([]),
        groupes.detail.length > 0 ? acquireCelluleRefs(groupes.detail) : Promise.resolve([]),
      ])
      if (sequence !== sequenceContexte) return
      pagesEnEchec.delete(PAGE_ACCES)
      cohortesSyntheses.value = syntheses
      cohortesPart.value = part
      horizonPart.value = horizonAedar.value
      continue
    }
    const lectures = declarationsPourPage(page, reference, catalogue, res)
    if (lectures.length === 0) continue
    const cohorts = await acquireCelluleRefs(lectures)
    if (sequence !== sequenceContexte) return
    poserCohorts(page, cohorts)
  }
  pagePrete.value = true
  statutFaits.value = 'ready'
  await nextTick()
}

const statutComparaisonNative = computed<'idle' | 'loading' | 'ready' | 'error' | 'unavailable'>(() => {
  if (statutFaits.value === 'error') return 'error'
  if (statutFaits.value !== 'ready') return 'loading'
  const resolutionActive = resolution.value
  if (!resolutionActive) return 'unavailable'
  if (resolutionActive.membresErreur) return 'unavailable'
  return 'ready'
})
const erreurComparaisonNative = computed(() =>
  resolution.value?.membresErreur ? 'La lecture de la comparaison a échoué.' : undefined,
)

const nomTerritoire = computed(() => cible.value?.nom ?? '')
const nomType = computed(() => (cible.value ? NOMS_TYPES[cible.value.type] : ''))

const echelons = computed(() => {
  const territoire = cible.value
  if (!territoire) return []
  return echelleContexte({ territoires: territoires.value } as Payload, territoire.territoire)
})

const listeLien = computed(() =>
  cible.value ? LIENS_LISTES[cible.value.type] ?? null : null,
)

const filAriane = computed<FilArianeEntree[]>(() => [
  { label: ACCUEIL_LABEL, to: '/' },
  listeLien.value
    ? { label: listeLien.value.nom, to: listeLien.value.chemin, current: true }
    : { label: 'Région', current: true },
])

function rechargerFiche(): void {
  retryFiche.value += 1
}
function rechargerFaitsMobilite(): void {
  retryFaits.value += 1
}

function retryAcquisitionTheme(): void {
  rechargerFaitsMobilite()
}
</script>

<template>
  <section
    class="fiche fiche--theme-mobilite fiche--mobilite-editoriale presentation-editorial"
    :aria-busy="chargementFiche ? 'true' : 'false'"
  >
    <EnTeteEditorial
      v-if="!chargementFiche && cible && !erreurFiche"
      :fil="filAriane"
      :titre="nomTerritoire"
      :type-label="nomType"
      :echelons="echelons"
    />
    <EnTeteEditorial v-else :fil="filAriane">
      <div
        v-if="chargementFiche"
        class="fiche-chargement"
        role="status"
        :aria-label="TERRITOIRE_TEXTES.chargement"
      >
        <div class="squelette squelette--fil" />
        <div class="squelette squelette--titre" />
        <div class="squelette squelette--ligne" />
      </div>

      <div v-else-if="erreurFiche" class="etat-erreur">
        <AppIcon :icone="AlertCircle" :taille="28" class="etat-icone" />
        <p class="etat-texte">{{ erreurFiche }}</p>
        <button
          v-if="!miseAJourRequise"
          type="button"
          class="bouton-reessayer"
          @click="rechargerFiche"
        >
          {{ TERRITOIRE_TEXTES.reessayer }}
        </button>
      </div>

      <div v-else class="etat-vide">
        <AppIcon :icone="SearchX" :taille="28" class="etat-icone" />
        <p class="etat-texte">{{ TERRITOIRE_TEXTES.introuvable }}</p>
        <RouterLink class="etat-action" to="/communes">
          {{ TERRITOIRE_TEXTES.explorerCommunes }}
        </RouterLink>
      </div>
    </EnTeteEditorial>

    <p v-if="miseAJourRequise" class="fiche-notice" role="status">{{ MISE_A_JOUR_REQUISE_TEXT }}</p>

    <template v-if="typeValide && !erreurFiche">
      <div
        v-if="statutFaits === 'error'"
        class="etat-erreur"
        role="alert"
      >
        <p>{{ erreurFaits }}</p>
        <button
          v-if="!miseAJourRequise"
          type="button"
          @click="retryAcquisitionTheme"
        >
          {{ TERRITOIRE_TEXTES.reessayer }}
        </button>
      </div>
      <div class="fiche-corps">
        <div
          v-if="chargementFiche || (statutFaits === 'loading' && !contenuMobilite)"
          class="fiche-chargement-contenu"
          role="status"
          :aria-label="TERRITOIRE_TEXTES.chargementContenu"
        >
          <div class="squelette squelette--ligne" />
          <div class="squelette squelette--ligne" />
          <div class="squelette squelette--ligne" />
          <div class="squelette squelette--ligne" />
        </div>
        <template v-else-if="contenuMobilite && paginationCahier">
          <div
            id="panneau-mobilite"
            class="fiche-contenu"
            role="tabpanel"
            aria-labelledby="onglet-mobilite"
          >
            <ProductionMobiliteV2
              :content="contenuMobilite"
              :pagination="paginationCahier"
              :native-comparison-status="statutComparaisonNative"
              :native-comparison-error="erreurComparaisonNative"
              :retry-native-comparison="rechargerFaitsMobilite"
              :ensure-document-ready="assurerToutesPages"
              :horizon-minutes="horizonAedar"
              :sections-chargement="sectionsChargement"
              @update:horizon-minutes="horizonAedar = $event"
              @chapitre-visible="surChapitreVisible"
            />
          </div>
        </template>
      </div>
    </template>
  </section>
</template>

<style scoped>
.fiche {
  flex: 1;
  background: transparent;
}

.fiche-notice {
  width: fit-content;
  margin: var(--space-3) auto 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  color: var(--text-primary);
  font: var(--text-caption);
}

.fiche-corps {
  position: relative;
  isolation: isolate;
  width: 100%;
}

.fiche-contenu {
  width: 100%;
  max-width: var(--content-max-width);
  margin-inline: auto;
  padding: var(--space-6) var(--grid-margin-mobile) var(--space-12);
}

.fiche--mobilite-editoriale .fiche-contenu {
  max-width: 1640px;
}

</style>
