<script setup lang="ts">
/**
 * La page Territoire — depuis #1505, le Cahier Mobilité sur la couche v2,
 * plus « Ouvrir dans l'Atelier ».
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
  appliquerSectionsAedarV2, construireDonneesAedarV2, declarationsPage1Aedar,
  type DonneesAedarV2,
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
import type { ThemeContent } from '@/fiche/content/themeContent'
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
const aedarEtat = shallowRef<{ cohorts: readonly AdmittedCohort[]; horizon: AedarEquipmentHorizon } | null>(null)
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
  const etat = aedarEtat.value
  const facts = faits.value
  if (!reference || !catalogue || !res || !membre || !etat || !facts) return null
  const focalPos = reference.positionParCle.get(cleTerritoire(membre.type, membre.id))
  if (focalPos === undefined) return null
  return construireDonneesAedarV2({
    reference,
    catalogue,
    cible: membre,
    focalPos,
    comparaison: res.comparaison,
    territory: facts.territory,
    cohorts: etat.cohorts,
    horizon: etat.horizon,
  })
})

const legendPerte = ref<AedarDiversityLossMapMetadata>({ status: 'loading', legend: null })
let sequenceLegende = 0

const contenuMobilite = computed<ThemeContent | null>(() => {
  if (!pagePrete.value || !faits.value) return null
  const base = resolveMobiliteThemeContent(faits.value, undefined, { accesV2Indisponible: !donneesAedar.value })
  return donneesAedar.value
    ? appliquerSectionsAedarV2(base, donneesAedar.value, legendPerte.value)
    : base
})
const paginationCahier = computed(() =>
  contenuMobilite.value
    ? cahierPaginationFor({} as Payload, contenuMobilite.value, true)
    : null,
)

// Les légendes des cartes de perte AEDAR sont des actifs statiques (sidecars
// JSON des images publiées), chargés seulement quand la page 1 est construite.
watch([faits, donneesAedar, retryFaits], async ([territoire, aedar], _old, onCleanup) => {
  const sequence = ++sequenceLegende
  let cancelled = false
  onCleanup(() => { cancelled = true })
  if (!territoire || !aedar) {
    legendPerte.value = { status: 'loading', legend: null }
    return
  }
  legendPerte.value = { status: 'loading', legend: null }
  try {
    const legend = await fetchAedarDiversityLossMapLegend(territoire.territory)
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
  const content = resolveMobiliteThemeContent(facts, undefined, { accesV2Indisponible: true })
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

function declarationsPourPage(
  page: PageCahier,
  reference: Reference,
  catalogue: Catalogue,
  res: ResolutionMobiliteV2,
): CelluleRefRead[] {
  const membre = res.cible
    ? reference.parCle.get(cleTerritoire(res.cible.type as TypeTerritoire, res.cible.territoire))
    : null
  if (!membre) return []
  if (page === PAGE_ACCES) {
    return declarationsPage1Aedar({
      reference,
      catalogue,
      cible: membre,
      comparaison: res.comparaison,
      horizon: horizonAedar.value,
    })
  }
  const declarations = declarationsMobiliteV2({ reference, catalogue, resolution: res })
  return page === PAGE_PARTAGE ? [...declarations.partage] : [...declarations.transit]
}

function pageChargee(page: PageCahier): boolean {
  if (pagesEnEchec.has(page)) return false
  if (page === PAGE_ACCES) return aedarEtat.value !== null
  return cohortsParPage.value[page] !== undefined
}

function invaliderPage(page: PageCahier): void {
  if (page === PAGE_ACCES) {
    aedarEtat.value = null
    return
  }
  if (cohortsParPage.value[page] === undefined) return
  const suivant = { ...cohortsParPage.value }
  delete suivant[page]
  cohortsParPage.value = suivant
}

function poserCohorts(page: PageCahier, cohorts: readonly AdmittedCohort[], horizon = horizonAedar.value): void {
  pagesEnEchec.delete(page)
  if (page === PAGE_ACCES) {
    aedarEtat.value = { cohorts, horizon }
  } else {
    cohortsParPage.value = { ...cohortsParPage.value, [page]: cohorts }
  }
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

async function acquerirPage(
  page: PageCahier,
  reference: Reference,
  catalogue: Catalogue,
  res: ResolutionMobiliteV2,
  options: { readonly initiale?: boolean; readonly visible?: boolean; readonly horizon?: AedarEquipmentHorizon } = {},
): Promise<void> {
  const sequence = sequenceContexte
  const lectures = declarationsPourPage(page, reference, catalogue, res)
  if (!options.initiale && pageChargee(page)) {
    if (options.visible) {
      ++sequenceVisible
      pageCourante = page
      pagePrete.value = true
      erreurFaits.value = null
      statutFaits.value = 'ready'
    }
    return
  }
  let visibleSequence: number | null = null
  if (options.visible) {
    pageCourante = page
    visibleSequence = ++sequenceVisible
  }
  const obsolete = (): boolean =>
    sequence !== sequenceContexte || (visibleSequence !== null && visibleSequence !== sequenceVisible)
  statutFaits.value = 'loading'
  erreurFaits.value = null
  try {
    const cohorts = lectures.length > 0 ? await acquireCelluleRefs(lectures) : []
    if (obsolete()) return
    if (page === PAGE_ACCES && options.horizon !== undefined && horizonAedar.value !== options.horizon) return
    poserCohorts(page, cohorts, options.horizon ?? horizonAedar.value)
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
  void Promise.all(autres.map(async (page) => {
    const lectures = declarationsPourPage(page, reference, catalogue, res)
    const cohorts = lectures.length > 0
      ? await acquireCelluleRefs(lectures).catch(() => null)
      : []
    if (sequence !== sequenceContexte || signature !== signatureDeclarationContexte) return
    if (cohorts === null) {
      // Le rechargement en arrière-plan a échoué : la page n'est pas chargée
      // sous la nouvelle signature, la visiter la réacquiert et montre l'état
      // typé (Réessayer) au lieu de garder un silence définitif.
      invaliderPage(page)
      pagesEnEchec.add(page)
      return
    }
    poserCohorts(page, cohorts, horizonAedar.value)
  }))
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
  if (identiteChangee) {
    identiteContexte = identite
    signatureDeclarationContexte = ''
    cohortsParPage.value = {}
    aedarEtat.value = null
    pagesEnEchec.clear()
    pagePrete.value = false
    horizonAedar.value = HORIZON_AEDAR_DEFAUT
  }
  const signature = signatureDeclarations(reference, res)
  const comparaisonChangee = !identiteChangee && signatureDeclarationContexte !== ''
    && signature !== signatureDeclarationContexte
  if (comparaisonChangee) {
    // Invalide immédiatement les cohortes de l'ancienne comparaison : la page
    // visible est relue d'abord, les autres pages suivent hors du chemin critique.
    cohortsParPage.value = {}
    aedarEtat.value = null
    pagesEnEchec.clear()
  }
  signatureDeclarationContexte = signature
  const sequence = ++sequenceContexte
  const pageInitiale = pageDepuisUrl(reference, catalogue, res)
  pageCourante = pageInitiale
  statutFaits.value = 'loading'
  erreurFaits.value = null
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
  if (!reference || !catalogue || !res?.cible || !aedarEtat.value) return
  const sequence = sequenceContexte
  const horizonSequence = ++sequenceHorizon
  const lectures = declarationsPourPage(PAGE_ACCES, reference, catalogue, res)
  try {
    const cohorts = await acquireCelluleRefs(lectures)
    if (sequence !== sequenceContexte || horizonSequence !== sequenceHorizon || horizonAedar.value !== horizon) return
    poserCohorts(PAGE_ACCES, cohorts, horizon)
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
    const lectures = declarationsPourPage(page, reference, catalogue, res)
    if (lectures.length === 0) {
      if (page === PAGE_ACCES) poserCohorts(page, [], horizonAedar.value)
      continue
    }
    const cohorts = await acquireCelluleRefs(lectures)
    if (sequence !== sequenceContexte) return
    poserCohorts(page, cohorts, horizonAedar.value)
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
    >
      <template #actions>
        <RouterLink class="fiche-lien-atelier" to="/atelier">Ouvrir dans l’Atelier</RouterLink>
      </template>
    </EnTeteEditorial>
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

.fiche-lien-atelier {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-primary);
  color: var(--text-primary);
  font: var(--text-caption);
  text-decoration: none;
}

.fiche-lien-atelier:hover {
  background: var(--surface-tertiary);
}
</style>
