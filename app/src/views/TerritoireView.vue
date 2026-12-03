<script setup lang="ts">
import { SemanticMemberError } from '@/payload/semanticResourceClient'
/**
 * La fiche d'identité — the shell (site-map.md §Fiche + layouts.md §2).
 *
 * Since #408 the shell's payload-driven tab bar opens on « Programmes et
 * subventions » — the SIXTH theme, first and selected by default — then the
 * all five other canonical themes; there is NO Aperçu tab anymore (the
 * #400 verdict: its identity anchors disappear completely, the fiche goes
 * from its identity/title controls straight into the first theme block). The
 * ?theme= URL state selects a tab; absent or invalid falls back to the
 * programmes default. The page bg wears the selected theme's -wash. The breadcrumb + H1 with the
 * territory's real name (trouverTerritoire), the type chip and the context
 * switcher form the fiche header.
 *
 * #868 — bootstrap lean : l'identité validée et la navigation viennent de la
 * référence territoire compacte générée (`/data/territoires.json`, une seule
 * lecture atomique) — jamais du modèle de lecture par territoire. Tous les
 * numériques du thème actif viennent de l'API sémantique (acquisition par
 * thème, #627/#851) : aucun repli statique, aucun fan-out par indicateur.
 * Le runtime statique (`VITE_THEME_ACQUISITION_API='0'`) est retiré ; le
 * retour arrière est la release précédente / récupération manuelle.
 *
 * States: skeleton while the reference loads; typed PayloadError with a Retry
 * button (ui-elements.md §Loading/empty/error — never a raw error string);
 * honest empty state when the territory (or its type) is unknown.
 */
import { AlertCircle, SearchX } from 'lucide-vue-next'
import { computed, inject, onBeforeUnmount, onMounted, provide, ref, shallowRef, toRaw, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AppIcon from '@/components/AppIcon.vue'
import EnTeteEditorial from '@/components/EnTeteEditorial.vue'
import type { FilArianeEntree } from '@/components/EnTeteEditorial.vue'
import { ACCUEIL_LABEL } from '@/components/enTeteContent'
import BlocProgrammes from '@/components/fiche/BlocProgrammes.vue'
import FiligraneFiche from '@/components/fiche/FiligraneFiche.vue'
import OngletTheme from '@/components/fiche/OngletTheme.vue'
import ProductionMobilite from '@/fiche/mobilite/ProductionMobilite.vue'
import { fetchAedarAggregates, fetchAedarTerritorySummary, invalidateAedarTerritorySummary } from '@/fiche/content/aedarApiClient'
import { AEDAR_EQUIPMENT_EXPLORER_INITIAL_TYPEQU } from '@/fiche/content/aedarAccessSection'
import { AEDAR_CORE_MEASURE_KEYS, AEDAR_EXPLORER_DETAIL_MEASURE_KEYS } from '@/fiche/content/aedarTimeRampFacts'
import type { AedarFetchResult, AedarSummaryFetchResult, AedarTerritoryType } from '@/fiche/content/aedarApiClient'
import { cahierPaginationFor } from '@/fiche/prototype/cahierPagination'
import { lireFragmentCahier } from '@/cahier/pageFragment'
import { clePerimetreCahier } from '@/fiche/cahierScope'
import {
  CONTROLE_COMPARAISON_KEY,
  PARAM_COMPARAISON,
  modePourSelectionServie,
  contextesDepuisReference,
  comparaisonTerritorialeEligible,
  developperMembresCommunes,
  libelleSelectionComparaison,
  presetsDisponibles,
  resoudreSelectionComparaison,
  serialiserSelection,
  territoireReferencePourComparaison,
} from '@/fiche/comparisonContext'
import type {
  ControleComparaison,
  SelectionComparaison,
  TerritoryComparisonContext,
} from '@/fiche/comparisonContext'
import { resolveMobiliteThemeContent } from '@/fiche/content/themeContent'
import { applyThemeComparisonApiFacts, clearThemeComparisonApiFacts, MeanComparisonContractError, mobilityFactsFromThemeApi } from '@/fiche/content/mobilityThemeApiFacts'
import { acquireThemeComparison, acquireThemeFacts, cleSelectionComparaison, comparisonDemandState,
  producerCatalogue, ThemeAcquisitionCache, THEMES_ACQUISITION_API } from '@/payload/themeAcquisition'
import type { AcquiredTheme, ThemeFactsDemand, ThemeKey, ThemeResponse, ThemeSelectionMember } from '@/payload/themeAcquisition'
import { meanComparisonResources } from '@/payload/comparisonResources'
import { AcquisitionDemandScheduler } from '@/payload/acquisitionDemand'
import { chapitreDemande, chapitreDemandeDepuisAncre } from '@/fiche/content/demandInventory'
import { useCahierLoading } from '@/fiche/useCahierLoading'
import { sousGroupesFiche } from '@/fiche/content/ficheGrammar'
import type { SemanticResourceDeclaration } from '@/payload/semanticResourceClient'
import { lignesAvecComparaisonApi, semanticComparisonForTheme,
  themeFactsRowsFromSemantic, validerReponseComparaisonTheme } from '@/payload/themeFactsAdapter'
import type { ThemeContent } from '@/fiche/content/themeContent'
import type { SelectedTrajectoryComparison, TerritoryFacts } from '@/fiche/content/territoryFacts'
import { echelleContexte } from '@/fiche/echelleContexte'
import { LIENS_LISTES, NOMS_TYPES, idOnglet, idPanneau } from '@/fiche/onglets'
import type { SlugOnglet } from '@/fiche/onglets'
import { THEMES_CANONIQUES } from '@/payload/types'
import type { Histoire, Indicateur, Payload, Territoire, Theme, ThemeMetadata } from '@/payload/types'
import { chargerMetadonneesTheme, THEME_METADATA_CHARGER_KEY } from '@/payload/themeCatalogue'
import { useTerritoryReference } from '@/payload/territoryReference'

const route = useRoute()
const router = useRouter()

/** Le thème DÉFAUT de la fiche (#408) : « Programmes et subventions », le
 *  sixième thème du contrat canonique, présenté en premier et sélectionné par
 *  défaut — il remplace l'Aperçu retiré. */
const THEME_DEFAUT: Theme = 'programmes'

const typeRoute = computed(() => String(route.params.type))
const idRoute = computed(() => String(route.params.id))
/** The theme selection is independent of both identity and its optional catalogue. */
const selection = computed<Theme | null>(() => {
  const demande = route.query.theme
  if (typeof demande === 'string' && (THEMES_CANONIQUES as readonly string[]).includes(demande)) {
    return demande as Theme
  }
  return THEME_DEFAUT
})
/** #868 : bootstrap lean — la référence compacte générée fournit l'identité
 *  validée et les identités de navigation/jointure ; aucun modèle par territoire. */
const referenceTerritoire = useTerritoryReference(typeRoute, idRoute, computed(() => true))
const chargerCatalogueTheme = inject(THEME_METADATA_CHARGER_KEY, chargerMetadonneesTheme)
const catalogueThemeAcquis = ref<{ type: string; id: string; theme: Theme; metadata: ThemeMetadata } | null>(null)
const statutCatalogueTheme = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const retryCatalogueTheme = ref(0)
let sequenceCatalogueTheme = 0

/** Les contextes de comparaison dérivés de la référence validée — jamais
 *  d’une projection précalculée du modèle retiré. */
const contextesComparaison = computed(() =>
  contextesDepuisReference(referenceTerritoire.territory.value, referenceTerritoire.reference.value ?? []))

const payloadReference = computed<Payload | null>(() => {
  const reference = referenceTerritoire.reference.value
  if (!reference) return null
  const themeMetadata: Partial<Record<Theme, ThemeMetadata>> = {}
  const acquired = catalogueThemeAcquis.value
  if (acquired && acquired.type === typeRoute.value && acquired.id === idRoute.value &&
      acquired.theme === selection.value) {
    themeMetadata[acquired.theme] = acquired.metadata
  }
  return {
    territoires: [...reference],
    territoryMetadata: null,
    indicateurs: [],
    histoires: [],
    runReport: null,
    vintages: null,
    programmes: null,
    themeMetadata,
  }
})

/**
 * Acquisition par thème (#627/#851, seul mode depuis #868) : la référence
 * fournit l'identité ; le POST faits du thème actif fournit TOUS ses
 * numériques (aucune ligne statique ne rend), puis le registre entier se
 * réchauffe en arrière-plan (décision propriétaire 2026-10-07).
 */
const productionMobilite = computed(() => selection.value === 'mobilite')
/**
 * #986 — AEDAR owns the FIRST chapter of the Mobilite spine. Its reads start
 * only when that chapter is the one actually requested (no deeper anchor, or
 * the page-1 anchor), so a page-2/page-3 deep link never competes with page-1
 * work. The page-1 surface keeps its existing pending placeholder meanwhile.
 */
const chapitresMobilite = computed(() => sousGroupesFiche('mobilite'))
const chapitreAedar = computed(() => chapitresMobilite.value.find((chapter) =>
  chapter.key === 'acces-aux-services')?.key ?? null)
/**
 * #1008 — the visible chapter is the reader's actual chapter. The explicit
 * anchor is a NAVIGATION INTENT, not a permanent lock: it wins until its target
 * has actually entered the existing reading band, then the visible chapter
 * takes over even while the URL still carries that anchor. A user wheel/touch/
 * keyboard scroll before the target lands cancels the intent, and a bounded
 * timer covers an anchor that never lands. No history entry or route change is
 * written by passive scrolling.
 */
const chapitreVisible = ref<{ key: string; generation: string } | null>(null)
const chapitreIntent = ref<{ chapter: string; landed: boolean; epoch: number } | null>(null)
let chapitreIntentEpoch = 0
let chapitreIntentTimer: ReturnType<typeof setTimeout> | null = null
const chapitreGeneration = computed(() => `${selection.value}|${typeRoute.value}|${idRoute.value}`)

function clearChapitreIntentTimer(): void {
  if (chapitreIntentTimer !== null) {
    clearTimeout(chapitreIntentTimer)
    chapitreIntentTimer = null
  }
}

/** The rendered units, so an in-page anchor resolves to its Page/chapter (#1286). */
const unitesMobilite = shallowRef<ThemeContent['units'] | undefined>(undefined)
/** The Sources part is selected (`#p=sources`, `#figure-sources`, `#sources`). */
const sourcesSelectionnee = computed(() => productionMobilite.value && lireFragmentCahier(route.hash).sources)

/**
 * The shell reports the Page it shows: the IntersectionObserver in continuous
 * scroll, the selected Page in one-Page mode (#1286). Sources is not a chapter:
 * selecting it clears the chapter state instead of keeping the previous one.
 */
function onChapitreVisible(anchor: string): void {
  const key = chapitreDemandeDepuisAncre('mobilite', `#${anchor}`, unitesMobilite.value)
  if (!key) {
    if (lireFragmentCahier(`#${anchor}`).sources) {
      chapitreVisible.value = null
      chapitreIntent.value = null
      clearChapitreIntentTimer()
    }
    return
  }
  chapitreVisible.value = { key, generation: chapitreGeneration.value }
  const intent = chapitreIntent.value
  if (intent && !intent.landed && intent.chapter === key) {
    chapitreIntent.value = { ...intent, landed: true }
    clearChapitreIntentTimer()
  }
}

function armChapitreIntent(chapter: string): void {
  clearChapitreIntentTimer()
  const epoch = ++chapitreIntentEpoch
  const landed = chapitreVisible.value?.key === chapter &&
    chapitreVisible.value.generation === chapitreGeneration.value
  chapitreIntent.value = { chapter, landed, epoch }
  if (landed) return
  chapitreIntentTimer = setTimeout(() => {
    chapitreIntentTimer = null
    if (chapitreIntent.value?.epoch === epoch && !chapitreIntent.value.landed) {
      chapitreIntent.value = null
    }
  }, 1500)
}

function interrompreChapitreIntent(): void {
  if (!chapitreIntent.value || chapitreIntent.value.landed) return
  chapitreIntent.value = null
  clearChapitreIntentTimer()
}

function onUserScrollIntent(event: Event): void {
  if (event.type === 'keydown') {
    const key = (event as KeyboardEvent).key
    if (!['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(key)) return
  }
  interrompreChapitreIntent()
}

onMounted(() => {
  window.addEventListener('wheel', onUserScrollIntent, { passive: true })
  window.addEventListener('touchmove', onUserScrollIntent, { passive: true })
  window.addEventListener('keydown', onUserScrollIntent)
})
onBeforeUnmount(() => {
  window.removeEventListener('wheel', onUserScrollIntent)
  window.removeEventListener('touchmove', onUserScrollIntent)
  window.removeEventListener('keydown', onUserScrollIntent)
  clearChapitreIntentTimer()
})

watch([() => route.hash, unitesMobilite], ([hash]) => {
  // Sources is not a chapter: clear the previous Page's chapter explicitly
  // (#1286) instead of leaving a stale `aedarActive`.
  if (lireFragmentCahier(hash).sources) {
    chapitreVisible.value = null
    chapitreIntent.value = null
    clearChapitreIntentTimer()
    return
  }
  const anchored = chapitreDemandeDepuisAncre('mobilite', hash, unitesMobilite.value)
  if (anchored) armChapitreIntent(anchored)
  else {
    chapitreIntent.value = null
    clearChapitreIntentTimer()
  }
}, { immediate: true })

const chapitreAffiche = computed(() => {
  if (sourcesSelectionnee.value) return undefined
  // #1286 / S1 — before the rendered units exist, an in-page anchor cannot
  // resolve; never fall back to page 1 (and never fire AEDAR) while a section
  // anchor may still select another Page.
  if (!unitesMobilite.value) return undefined
  const intent = chapitreIntent.value
  if (intent && !intent.landed) return intent.chapter
  const visible = chapitreVisible.value
  if (visible && visible.generation === chapitreGeneration.value) return visible.key
  const anchored = chapitreDemandeDepuisAncre('mobilite', route.hash, unitesMobilite.value)
  if (anchored) return anchored
  // #1012 — no SUPPORTED chapter anchor is an ordinary page entry for LOADING:
  // the spine's first chapter is admitted even when the URL carries an obsolete
  // inner-section fragment (`#section-aedar-access`, `#figure-sources`). That
  // fragment is ignored for admission only — the URL/history is never rewritten,
  // nothing is revealed and no section owner is resolved. The reader's actual
  // chapter still takes over from the visibility owner once it lands.
  return chapitresMobilite.value[0]?.key
})
const demandeAedar = computed(() => productionMobilite.value && chapitreAedar.value !== null &&
  chapitreAffiche.value === chapitreAedar.value)

/** One token per theme activation: an AEDAR summary read observes the clocks again. */
const aedarActivation = ref(0)
watch(selection, () => { aedarActivation.value += 1 })
const aedarData = ref<AedarFetchResult | null>(null)
const aedarStatus = ref<'loading' | 'ready' | 'error'>('loading')
const aedarSummaryData = ref<AedarSummaryFetchResult | null>(null)
const aedarSummaryStatus = ref<'loading' | 'ready' | 'error'>('loading')
const aedarReferenceData = ref<AedarSummaryFetchResult | null>(null)
const aedarReferenceStatus = ref<'unavailable' | 'loading' | 'ready' | 'error'>('unavailable')
const retryAedarCount = ref(0)
const retryAedarSummaryCount = ref(0)
function retryAedar(): void { retryAedarCount.value++ }
/** Settled AEDAR reads are reused for the same territory; only an explicit
 *  refresh (its retry counter) or a territory change observes the API again. */
let aedarSummaryIdentity: string | null = null
let aedarSummaryActivation = -1
let aedarSummaryRetrySeen = 0
watch([productionMobilite, demandeAedar, typeRoute, idRoute, retryAedarSummaryCount],
  async ([active, demande, type, id], _old, onCleanup) => {
    if (!active || !demande || !['commune','epci','departement','region'].includes(type)) return
    const identity = `${type}/${id}`
    if (aedarSummaryIdentity !== null && aedarSummaryIdentity !== identity) {
      aedarSummaryData.value = null; aedarSummaryStatus.value = 'loading'
    }
    const forced = retryAedarSummaryCount.value !== aedarSummaryRetrySeen
    if (!forced && aedarSummaryIdentity === identity && aedarSummaryActivation === aedarActivation.value &&
        aedarSummaryStatus.value === 'ready') return
    aedarSummaryRetrySeen = retryAedarSummaryCount.value
    let cancelled = false; onCleanup(() => { cancelled = true })
    aedarSummaryStatus.value = 'loading'; aedarSummaryData.value = null
    const result = await fetchAedarTerritorySummary(type as AedarTerritoryType, id)
    if (!cancelled) {
      aedarSummaryData.value = result
      aedarSummaryStatus.value = result.status === 'ready' ? 'ready' : 'error'
      if (result.status === 'ready') {
        aedarSummaryIdentity = identity
        aedarSummaryActivation = aedarActivation.value
      }
    }
  }, { immediate: true })
let aedarAggregatesIdentity: string | null = null
let aedarAggregatesActivation = -1
let aedarAggregatesRetrySeen = 0
watch([productionMobilite, demandeAedar, typeRoute, idRoute, retryAedarCount],
  async ([active, demande, type, id], _old, onCleanup) => {
    if (!active || !demande || !['commune','epci','departement','region'].includes(type)) return
    const identityKey = `${type}/${id}`
    if (aedarAggregatesIdentity !== null && aedarAggregatesIdentity !== identityKey) {
      aedarData.value = null; aedarStatus.value = 'loading'
    }
    const forced = retryAedarCount.value !== aedarAggregatesRetrySeen
    if (!forced && aedarAggregatesIdentity === identityKey &&
        aedarAggregatesActivation === aedarActivation.value && aedarStatus.value === 'ready') return
    aedarAggregatesRetrySeen = retryAedarCount.value
  let cancelled = false; onCleanup(() => { cancelled = true }); aedarStatus.value = 'loading'; aedarData.value = null
  const identity = { type: type as AedarTerritoryType, id }
  const result = await fetchAedarAggregates(identity.type, id, { measures: AEDAR_CORE_MEASURE_KEYS })
  if (!cancelled) { aedarData.value = result; aedarStatus.value = result.status === 'ready' ? 'ready' : 'error' }
  if (result.status === 'ready') {
    const detail = await fetchAedarAggregates(identity.type, id,
      { typequ: [AEDAR_EQUIPMENT_EXPLORER_INITIAL_TYPEQU], measures: AEDAR_EXPLORER_DETAIL_MEASURE_KEYS,
        expectedContentVersion: result.contentVersion, expectedReferenceContentVersion: result.referenceContentVersion })
    if (!cancelled && detail.status === 'ready' && aedarData.value?.status === 'ready'
      && aedarData.value.contentVersion === detail.contentVersion
      && aedarData.value.referenceContentVersion === detail.referenceContentVersion) {
      const detailFact = detail.facts[0]
      aedarData.value = { ...aedarData.value, facts: aedarData.value.facts.map((fact) => fact.typequ === AEDAR_EQUIPMENT_EXPLORER_INITIAL_TYPEQU && detailFact
        ? { ...fact, measures: { ...fact.measures, ...detailFact.measures } } : fact) }
    }
  }
  if (!cancelled && aedarData.value?.status === 'ready') {
    aedarAggregatesIdentity = identityKey
    aedarAggregatesActivation = aedarActivation.value
  }
  }, { immediate: true })
/** Depuis #868 tous les thèmes canoniques sont acquis par l'API — il n'y a
 *  plus de garde de chemin migré : le catalogue du thème sélectionné n'est
 *  qu'un enrichissement d'explications, jamais une porte sur les faits API. */
const statutMetadataPourAffichage = computed<'loading' | 'ready' | 'error'>(() =>
  statutCatalogueTheme.value === 'error' ? 'error'
    : statutCatalogueTheme.value === 'ready' ? 'ready' : 'loading',
)
function retryExplicationTheme(): void { retryCatalogueTheme.value++ }

/** The selected theme's catalogue enriches explanations only; it never gates API facts. */
watch([() => referenceTerritoire.reference.value, selection, typeRoute, idRoute, retryCatalogueTheme],
  async ([reference, theme, type, id], _old, onCleanup) => {
    const request = ++sequenceCatalogueTheme
    let cancelled = false
    onCleanup(() => { cancelled = true })
    const cible = referenceTerritoire.territory.value
    if (theme === null || !reference || !cible || cible.type !== type || cible.territoire !== id) {
      statutCatalogueTheme.value = 'idle'
      return
    }
    statutCatalogueTheme.value = 'loading'
    try {
      const metadata = await chargerCatalogueTheme(theme)
      if (cancelled || request !== sequenceCatalogueTheme || reference !== referenceTerritoire.reference.value ||
          theme !== selection.value || type !== typeRoute.value || id !== idRoute.value) return
      if (metadata.theme !== theme) throw new Error(`Catalogue ${metadata.theme} inattendu pour ${theme}`)
      catalogueThemeAcquis.value = { type, id, theme, metadata }
      statutCatalogueTheme.value = 'ready'
    } catch {
      if (!cancelled && request === sequenceCatalogueTheme && reference === referenceTerritoire.reference.value &&
          theme === selection.value && type === typeRoute.value && id === idRoute.value) {
        statutCatalogueTheme.value = 'error'
      }
    }
  }, { immediate: true })
const cacheAcquisition = new ThemeAcquisitionCache(
  (theme, key, demand) => acquireThemeFacts(key!.type, key!.id, theme, demand),
  (selection, theme, key, coherence, indicators) =>
    acquireThemeComparison(key!.type, key!.id, theme, selection, coherence, indicators),
)

/**
 * #986 — the reader's requested chapter is critical, its sibling chapters are
 * deferred and unrelated themes idle. The shared client still owns outcome
 * validation, caching and the two-active-read bound; this gate only decides
 * which background work may start, and drops it when a critical demand appears.
 */
const demandeScheduler = new AcquisitionDemandScheduler()
let catalogueParNiveau: Promise<SemanticResourceDeclaration[]> | null = null
let catalogueParNiveauFetcher: typeof fetch | null = null
async function declarationsPourNiveau(type: string): Promise<SemanticResourceDeclaration[]> {
  // The producer catalogue is the only resource registry: the app never keeps a
  // second list of numerical resources.
  if (catalogueParNiveauFetcher !== fetch) {
    catalogueParNiveauFetcher = fetch
    catalogueParNiveau = null
  }
  if (!catalogueParNiveau) {
    const request = producerCatalogue()
    catalogueParNiveau = request
    // #1012 — a bounded discovery failure is retryable: the failed promise is
    // released, so the next explicit demand dispatches a fresh read instead of
    // replaying the same rejection forever.
    request.catch(() => { if (catalogueParNiveau === request) catalogueParNiveau = null })
  }
  return (await catalogueParNiveau).filter((declaration) =>
    (declaration.allowed_levels as string[]).includes(type))
}
async function demandeChapitreNiveau(type: string, theme: ThemeKey, chapterKey: string,
  selection: readonly ThemeSelectionMember[] | null | undefined): Promise<ThemeFactsDemand | undefined> {
  const declarations = await declarationsPourNiveau(type)
  const chapter = chapitreDemande(theme, chapterKey, declarations)
  if (!chapter) return undefined
  return { indicators: chapter.indicators, selection }
}
/**
 * Non-mobilite themes have no chapter split: their whole theme is the requested
 * chapter, and the comparison the header displays is read by the comparison pass
 * (`select`) exactly once — never a fixed default fetched then discarded.
 */
function demandeThemeActif(): ThemeFactsDemand {
  return { selection: null }
}

/**
 * Unrelated themes stay IDLE: facts only, one coalesced batch per theme, never
 * before the requested chapter is useful, and dropped when a new critical
 * demand appears. Counts as the documented idle budget of the scheduler.
 */
function planifierRechauffementThemes(type: string, code: string, themeActif: Theme): void {
  for (const autreTheme of THEMES_ACQUISITION_API) {
    if (autreTheme === themeActif) continue
    demandeScheduler.enqueue({ key: `theme:${autreTheme}`, priority: 'idle', run: async () => {
      await cacheAcquisition.get(type, code, autreTheme,
        { selection: null, auxiliary: false, priority: 'background' }).catch(() => undefined)
    } })
  }
}

const faitsThemeRows = ref<Indicateur[] | null>(null)
const histoiresThemeRows = ref<Histoire[] | null>(null)
const preuvesThemeIndisponibles = ref(false)
const statutAcquisition = ref<'loading' | 'ready' | 'error'>('loading')
const statutComparaison = ref<'idle' | 'loading' | 'ready' | 'error' | 'unavailable'>('idle')
const retryAcquisition = ref(0)
const retryThemeComparaison = ref(0)
let sequenceAcquisition = 0
let sequenceComparaison = 0
let cleFaitsPrets: string | null = null

const payloadPourRendu = computed<Payload | null>(() => {
  const payload = payloadReference.value
  if (!payload) return null
  const theme = selection.value
  if (!theme) return payload
  // #868 — chemin natif unique : les numériques du thème actif viennent de la
  // seule réponse de faits API. Pendant le chargement ou l'échec, AUCUNE ligne
  // numérique statique ne rend (pas de repli statique — le runtime statique est
  // retiré). La référence complète tient déjà les identités nécessaires aux
  // comparaisons, aucune fusion de cohorte n'est nécessaire.
  const indicateurs = faitsThemeRows.value ?? []
  return { ...payload, indicateurs, histoires: histoiresThemeRows.value ?? [] }
})
const erreurFiche = referenceTerritoire.erreur
const chargementFiche = referenceTerritoire.chargement
const rechargerFiche = referenceTerritoire.recharger


const territoire = computed(() => referenceTerritoire.territory.value)

const typeValide = computed(
  () => territoire.value !== null && String(route.params.type) === territoire.value.type,
)

/**
 * #860 — la Sélection de comparaison résolue depuis l'URL et la référence
 * validée : preset, membres tapés même niveau, vide explicite, ou absent (défaut
 * niveau-natif, jamais la densité). Le paramètre ne porte plus un mode figé :
 * la référence résolue décide quels membres tapés partent en acquisition.
 */
const entreeResolutionSelection = computed(() => {
  const reference = referenceTerritoire.reference.value
  if (!reference || !territoire.value) return null
  return {
    territoire: territoire.value,
    contextes: contextesComparaison.value,
    territoires: reference,
  }
})
const resolutionSelection = computed(() => entreeResolutionSelection.value
  ? resoudreSelectionComparaison({ ...entreeResolutionSelection.value, demande: route.query[PARAM_COMPARAISON] })
  : null)

/**
 * #981 — le contexte du groupe de membres tapés (custom), ou null pour un
 * preset/vide/défaut : les presets gardent leur libellé résolu par portée.
 */
const contexteSelectionTapee = computed<TerritoryComparisonContext | null>(() => {
  const resolution = resolutionSelection.value
  return resolution?.selection.etat === 'membres' ? resolution.contexte : null
})

/** Le contexte par défaut niveau-natif (preset coché quand l'URL est absente). */
const resolutionDefaut = computed(() => entreeResolutionSelection.value
  ? resoudreSelectionComparaison({ ...entreeResolutionSelection.value, demande: undefined })
  : null)

/**
 * #860 — les membres tapés envoyés à la passe selected_comparison : une
 * référence territoriale entière (EPCI/région) se développe en sa cohorte
 * communale triée (l'API résout la maille requise) ; les membres tapés même
 * niveau partent tels quels, dans l'ordre de l'URL.
 */
const membresAcquisition = computed<readonly ThemeSelectionMember[] | null | undefined>(() => {
  const membres = resolutionSelection.value?.membres
  if (membres === null || membres === undefined) return membres
  const target = territoire.value
  const reference = referenceTerritoire.reference.value ?? []
  if (target?.type === 'commune' && membres.some((membre) => membre.territory_type !== 'commune')) {
    return developperMembresCommunes(membres, reference)
  }
  return membres
})

const membreComparaisonIndisponible = ref<string | null>(null)
function nommerEchecMembre(error: unknown): void {
  membreComparaisonIndisponible.value = null
  if (!(error instanceof SemanticMemberError)) return
  // N'attribuer l'échec qu'à un membre effectivement demandé, nommé par la référence.
  const membre = membresAcquisition.value?.find((item) =>
    item.territory_type === error.member.type && item.territory_id === error.member.id)
  if (membre) membreComparaisonIndisponible.value = referenceTerritoire.reference.value?.find((item) =>
    item.type === membre.territory_type && item.territoire === membre.territory_id)?.nom ?? membre.territory_id
}

function libellePorteeSemantic(
  comparison: unknown,
  target: Territoire,
  contexteSelectionTapee: TerritoryComparisonContext | null = null,
): string | null {
  if (typeof comparison !== 'object' || comparison === null || Array.isArray(comparison)) return null
  const data = comparison as Record<string, unknown>
  if (typeof data.scope !== 'object' || data.scope === null || Array.isArray(data.scope)) return null
  const scope = data.scope as Record<string, unknown>
  const contexts = contextesComparaison.value
  if (scope.kind === 'density_class' && scope.territory_type === target.type &&
      scope.density_class_code === target.classe_densite_code) {
    return contexts.densite?.scope.label ?? null
  }
  if (scope.kind === 'same_level' && scope.territory_type === target.type) {
    return contexts.bretagne?.scope.label ?? null
  }
  if (scope.kind !== 'explicit_selection' || !Array.isArray(data.selection)) return null
  const selected = data.selection as unknown[]
  // #981 — un groupe de membres tapés est sa propre portée : l'API a répondu
  // exactement la sélection envoyée (écho validé en amont). Sans ce libellé,
  // une comparaison réellement servie était jetée faute de preset résoluble.
  if (contexteSelectionTapee) {
    const ids = contexteSelectionTapee.scope.territoryIds ?? []
    const echoed = ids.length === selected.length && selected.every((item, index) =>
      typeof item === 'object' && item !== null && !Array.isArray(item) &&
      (item as Record<string, unknown>).territory_type === target.type &&
      (item as Record<string, unknown>).territory_id === ids[index])
    return echoed ? contexteSelectionTapee.scope.label : null
  }
  const territories = referenceTerritoire.reference.value ?? []
  if (target.type === 'commune' && selected.length === 1) {
    const identity = selected[0]
    if (typeof identity === 'object' && identity !== null && !Array.isArray(identity)) {
      const actual = identity as Record<string, unknown>
      for (const mode of ['epci', 'bretagne'] as const) {
        const reference = territoireReferencePourComparaison({ territoire: target, mode, territoires: territories })
        if (reference && actual.territory_type === reference.type && actual.territory_id === reference.id) {
          return contexts[mode]?.scope.label ?? null
        }
      }
    }
  }
  // #1044 — the served explicit selection is admitted only when its exact
  // membership equals one of the focal's OWN cohorts (EPCI, served C/NC class,
  // Bretagne, density class). A wrong scope/class/member set cannot borrow the
  // littoral (or any preset) public name.
  const echo = selected.filter((item): item is { territory_type: string; territory_id: string } =>
    typeof item === 'object' && item !== null && !Array.isArray(item) &&
    typeof (item as Record<string, unknown>).territory_type === 'string' &&
    typeof (item as Record<string, unknown>).territory_id === 'string')
  if (echo.length !== selected.length) return null
  const mode = modePourSelectionServie(echo, target, territories)
  return mode ? contexts[mode]?.scope.label ?? null : null
}

/** Presets du menu rapide de la puce d'en-tête (la Région n'en a aucun ;
 *  un preset n'est proposé que s'il résout réellement pour ce territoire). */
const presetsSelection = computed(() => presetsDisponibles({
  territoire: territoire.value,
  contextes: contextesComparaison.value,
  territoires: referenceTerritoire.reference.value ?? [],
}))
const libelleActifSelection = computed(() => {
  const resolution = resolutionSelection.value
  return resolution ? libelleSelectionComparaison(resolution) : null
})
/** La Région n'a pas de contrôle de comparaison (#768). */
const controleSelectionVisible = computed(() =>
  Boolean(comparaisonTerritorialeEligible(territoire.value) && referenceTerritoire.reference.value))

/**
 * #860 (ruling 2026-11-03) — le contrôle de comparaison est fourni au Cahier
 * (page-heading collant), pas au chrome d'onglets : BoutonComparaison l'injecte.
 */
const controleComparaison = computed<ControleComparaison | null>(() => {
  if (!controleSelectionVisible.value) return null
  const resolution = resolutionSelection.value
  const defaut = resolutionDefaut.value
  if (!resolution || !defaut || !territoire.value) return null
  return {
    focal: territoire.value,
    territoires: referenceTerritoire.reference.value ?? [],
    selection: resolution.selection,
    libelleActif: libelleActifSelection.value,
    presetDefaut: defaut.preset,
    presets: presetsSelection.value,
    choisir: choisirSelection,
  }
})
provide(CONTROLE_COMPARAISON_KEY, controleComparaison)

/** Écrit la sélection choisie par la puce dans ?comparaison= (partageable) :
 *  absent (défaut) vs chaîne vide (vide explicite) sont préservés par la
 *  sérialisation canonique. */
function choisirSelection(selectionChoisie: SelectionComparaison): void {
  const query = { ...route.query }
  const valeur = serialiserSelection(selectionChoisie)
  if (valeur === undefined) delete query[PARAM_COMPARAISON]
  else query[PARAM_COMPARAISON] = valeur
  void router.replace({ query, hash: route.hash })
}

/**
 * The AEDAR comparison lines read the same aggregates on a single
 * published reference territory (EPCI or région Bretagne) — never a cohort.
 * A density-class cohort or a typed member selection has no single-territory
 * reference; its group values and ranks are acquired independently through the
 * published aggregate-comparison path.
 */
const aedarReferenceTerritoire = computed(() => territoireReferencePourComparaison({
  territoire: territoire.value,
  mode: resolutionSelection.value?.preset ?? null,
  territoires: referenceTerritoire.reference.value ?? [],
}))
const aedarReferenceKey = computed(() => {
  const reference = aedarReferenceTerritoire.value
  return reference ? `${reference.type}/${reference.id}` : ''
})
function retryAedarSummary(): void {
  invalidateAedarTerritorySummary(typeRoute.value as AedarTerritoryType, idRoute.value)
  retryAedarSummaryCount.value++
}
let aedarReferenceIdentity: string | null = null
let aedarReferenceActivation = -1
watch([productionMobilite, demandeAedar, aedarReferenceKey], async ([active, demande, key], _old, onCleanup) => {
  if (!active || !demande) return
  if (!key) {
    // This scope has no single reference territory (density class, empty or
    // custom group): release the settled reference so returning to a named
    // group observes its clocks again.
    aedarReferenceIdentity = null
    aedarReferenceActivation = -1
    aedarReferenceData.value = null
    aedarReferenceStatus.value = 'unavailable'
    return
  }
  if (aedarReferenceIdentity !== null && aedarReferenceIdentity !== key) {
    aedarReferenceData.value = null; aedarReferenceStatus.value = 'unavailable'
  }
  if (aedarReferenceIdentity === key && aedarReferenceActivation === aedarActivation.value &&
      aedarReferenceStatus.value === 'ready') return
  let cancelled = false; onCleanup(() => { cancelled = true })
  aedarReferenceStatus.value = 'loading'; aedarReferenceData.value = null
  const [type, id] = key.split('/')
  const result = await fetchAedarTerritorySummary(type as AedarTerritoryType, id)
  if (!cancelled) {
    aedarReferenceData.value = result
    aedarReferenceStatus.value = result.status === 'ready' ? 'ready' : 'error'
    if (result.status === 'ready') {
      aedarReferenceIdentity = key
      aedarReferenceActivation = aedarActivation.value
    }
  }
}, { immediate: true })

/**
 * L'identité franchit seule la frontière atomique de la référence validée
 * (#868) : une erreur compte comme « prête » afin de remplacer le squelette
 * par l'état d'erreur typé.
 */
const identitePret = computed(
  () => (payloadPourRendu.value?.territoires.length ?? 0) > 0 || erreurFiche.value !== null,
)

const nomTerritoire = computed(() => territoire.value?.nom ?? '')
const nomType = computed(() => (territoire.value ? NOMS_TYPES[territoire.value.type] : ''))
const listeLien = computed(() =>
  territoire.value ? LIENS_LISTES[territoire.value.type] ?? null : null,
)

/** Le fil d'Ariane de la fiche, rendu par l'en-tête partagé (#1285). */
const filAriane = computed<FilArianeEntree[]>(() => [
  { label: ACCUEIL_LABEL, to: '/' },
  listeLien.value
    ? { label: listeLien.value.nom, to: listeLien.value.chemin, current: true }
    : { label: 'Région', current: true },
])

/**
 * The territory endpoint is an all-theme contract. Tabs are therefore stable
 * and selectable immediately; the selected panel waits for the one atomic
 * response instead of appearing theme by theme.
 */
const ongletsFiche: readonly Theme[] = [
  THEME_DEFAUT,
  ...THEMES_CANONIQUES.filter((theme) => theme !== THEME_DEFAUT),
]


/** Le thème actif est prioritaire ; après sa première réponse utile — réussie
 * ou non — le chapitre demandé puis les autres thèmes du registre se
 * réchauffent en arrière-plan, sous la porte de demande #986. Le rendu ne lit
 * que l'actif. */
watch([() => referenceTerritoire.reference.value, selection, () => idRoute.value, retryAcquisition],
  async ([reference, theme, code], _old, onCleanup) => {
    if (!theme || !reference || !typeValide.value) {
      faitsThemeRows.value = null
      histoiresThemeRows.value = null
      preuvesThemeIndisponibles.value = false
          statutAcquisition.value = 'loading'
      statutComparaison.value = 'idle'
        cleFaitsPrets = null
      demandeScheduler.reset()
      return
    }
    // Mobilité shares the facts cache, but its production cahier owns its
    // rendered status and retries (and the chapter demand). The generic watcher
    // only resets the demand gate: the cahier's own watcher performs the read.
    if (theme === 'mobilite') {
      demandeScheduler.reset()
      demandeScheduler.critical()
      return
    }
    // Revisite déjà acquise (même territoire, même thème) : les faits restent,
    // aucune requête — le cache détient l'entrée, le rendu ne clignote pas.
    const themeActif = theme as Theme
    if (statutAcquisition.value === 'ready' && cleFaitsPrets === `${typeRoute.value}/${code}/${themeActif}`) return
    const request = ++sequenceAcquisition
    let cancelled = false
    onCleanup(() => { cancelled = true })
    demandeScheduler.reset()
    demandeScheduler.critical()
    faitsThemeRows.value = null
    histoiresThemeRows.value = null
    preuvesThemeIndisponibles.value = false
    statutAcquisition.value = 'loading'
    statutComparaison.value = 'idle'
    try {
      const acquired = await cacheAcquisition.get(typeRoute.value, code, themeActif,
        demandeThemeActif())
      if (cancelled || request !== sequenceAcquisition) return
      const target = reference.find((item) => item.territoire === code)
      if (!target || target.type !== typeRoute.value) throw new Error('Territoire focal absent')
      const rows = themeFactsRowsFromSemantic(themeActif, acquired.focal, { territoire: code, type: target.type }, {
        epci: target.epci, region: reference.find((item) => item.type === 'region')?.territoire ?? null,
      }, payloadReference.value?.themeMetadata?.[themeActif])
       // #986 — the comparison shown is the one the header resolved: the same
       // intent the focal facts were read with, never a discarded default.
      const membresActifs = membresAcquisition.value
      const comparison = membresActifs === null
        ? null
        : semanticComparisonForTheme(acquired.comparisons.get(cleSelectionComparaison(membresActifs)),
          undefined, acquired.focal.resource_reads, { type: target.type, id: code })
      const comparisonScopeLabel = comparison ? libellePorteeSemantic(comparison, target) : null
      faitsThemeRows.value = lignesAvecComparaisonApi(rows.indicateurs,
        comparisonScopeLabel === null ? null : comparison, comparisonScopeLabel)
      histoiresThemeRows.value = rows.histoires
      preuvesThemeIndisponibles.value = Boolean(rows.unavailableReadings?.length || acquired.focal.named_reference_error)
      statutAcquisition.value = 'ready'
      // Only this focal comparison-read failure owns the page's comparison state.
      statutComparaison.value = acquired.focal.comparison_error ? 'error' : 'ready'
      cleFaitsPrets = `${typeRoute.value}/${code}/${themeActif}`
    } catch {
      if (!cancelled && request === sequenceAcquisition) {
        faitsThemeRows.value = null
        histoiresThemeRows.value = null
        statutAcquisition.value = 'error'
      }
    }
    // #986 — background work only starts once the requested theme is useful,
    // and never competes with it: one coalesced idle batch per unrelated theme,
    // facts only (its comparison is read when that tab is actually requested).
    if (!cancelled && request === sequenceAcquisition) {
      demandeScheduler.unlockIdle()
      planifierRechauffementThemes(typeRoute.value, code, themeActif)
    }
  }, { immediate: true })

/** #860 — Comparison-only reads retain focal facts: one selected_comparison
 * pass per active theme on selection change, with the resolved typed members
 * (cache keyed (territory, theme, selection); late responses rejected and
 * publication-token mismatch fails closed inside the cache). `undefined`
 * members read the producer's declared default nested in the facts response. */
watch([() => referenceTerritoire.reference.value, selection, () => idRoute.value,
  () => membresAcquisition.value, statutAcquisition, retryThemeComparaison],
  async ([reference, theme, code, selectionMembres], _old, onCleanup) => {
    if (theme === 'mobilite' || statutAcquisition.value !== 'ready' || !reference || !typeValide.value || !theme) {
      statutComparaison.value = 'idle'
        return
    }
    const target = reference.find((item) => item.territoire === code)
    if (!target || target.type !== typeRoute.value) { statutComparaison.value = 'unavailable'; return }
    const themeActif = theme as Theme
    const request = ++sequenceComparaison
    let cancelled = false
    onCleanup(() => { cancelled = true })
    statutComparaison.value = 'loading'
    membreComparaisonIndisponible.value = null
    faitsThemeRows.value = faitsThemeRows.value
      ? lignesAvecComparaisonApi(faitsThemeRows.value, null, null) : null
    if (selectionMembres === null) {
      // Une sélection nommée sans identité résoluble est indisponible,
      // jamais une sélection vide ni le contexte fixe par défaut.
      statutComparaison.value = 'unavailable'
      return
    }
    try {
      const acquired = await cacheAcquisition.select(typeRoute.value, code, themeActif, selectionMembres ?? undefined)
      if (cancelled || request !== sequenceComparaison) return
      const nativeComparison = acquired.comparisons.get(cleSelectionComparaison(selectionMembres ?? undefined))
      validerReponseComparaisonTheme(themeActif, nativeComparison, selectionMembres ?? undefined,
        { type: target.type, id: target.territoire }, meanComparisonResources(themeActif))
      const comparison = semanticComparisonForTheme(nativeComparison,
        undefined, acquired.focal.resource_reads, { type: target.type, id: code })
        const comparisonScopeLabel = libellePorteeSemantic(comparison, target, contexteSelectionTapee.value)
        faitsThemeRows.value = lignesAvecComparaisonApi(faitsThemeRows.value ?? [],
          comparisonScopeLabel === null ? null : comparison, comparisonScopeLabel)
        statutComparaison.value = 'ready'
    } catch (error) {
      if (!cancelled && request === sequenceComparaison) {
        nommerEchecMembre(error)
        faitsThemeRows.value = faitsThemeRows.value?.map(({ comparaisonApi: _rank, ...row }) => row) ?? null
        statutComparaison.value = 'error'
      }
    }
  }, { immediate: true })

function retryAcquisitionTheme(): void {
  if (selection.value) cacheAcquisition.invalidate(typeRoute.value, idRoute.value, selection.value)
  cleFaitsPrets = null
  retryAcquisition.value++
}
/**
 * #986 — explicit retry of the requested chapter's comparison. It re-probes the
 * API for THAT chapter's scope (never replays another chapter's settled reads and
 * never re-reads focal facts), then applies the demand's own state.
 */
let comparaisonMobiliteEnReessai = false
async function relancerComparaisonMobilite(): Promise<void> {
  comparaisonMobiliteEnReessai = true
  try {
    const type = typeRoute.value
    const code = idRoute.value
    const selectionActive = membresAcquisition.value
    if (selectionActive === null) return
    const critique = chapitreDemandeMobilite()
    const demand = critique
      ? await demandeChapitreNiveau(type, 'mobilite', critique, selectionActive)
      : undefined
    if (!demand?.indicators?.length) return
    const acquired = await cacheAcquisition.retryComparison(type, code, 'mobilite', selectionActive,
      [...demand.indicators])
    if (!productionMobilite.value || !payloadPourRendu.value) return
    appliquerAcquisitionMobilite(acquired, selectionActive, demand)
  } finally {
    comparaisonMobiliteEnReessai = false
  }
}

function retryThemeComparison(): void {
  const theme = selection.value
  if (theme === 'mobilite') {
    // Fence any in-flight watcher run: its late failure must not overwrite the
    // explicit retry's settled result.
    comparisonRequestSequence += 1
    void relancerComparaisonMobilite().catch(() => { mobilityComparisonStatus.value = 'error' })
    return
  }
  // Relance la SEULE acquisition de comparaison propriétaire : une réponse
  // tomber sans invalider les faits focaux ni les sélections voisines.
  if (theme !== null && membresAcquisition.value !== null) {
    cacheAcquisition.invalidateComparison(typeRoute.value, idRoute.value, theme as Theme,
      membresAcquisition.value ?? undefined)
  }
  retryThemeComparaison.value++
}


const echelons = computed(() =>
  payloadPourRendu.value ? echelleContexte(payloadPourRendu.value, idRoute.value) : [],
)

/** The active theme's block needs the payload — narrowed together (both are
 *  non-null exactly when a published theme is selected). */
const ongletTheme = computed<{ theme: Theme; payload: Payload } | null>(() =>
  selection.value !== null && payloadPourRendu.value
    ? { theme: selection.value, payload: payloadPourRendu.value }
    : null,
)

const classesFond = computed(() =>
  selection.value ? `fiche--theme-${selection.value}` : '',
)

/**
 * Mobilité's production cahier owns the editorial body whenever its theme is selected.
 */
const mobiliteEditorialeActive = productionMobilite
const mobilityFocal = ref<TerritoryFacts | null>(null)
const mobilityComparisonFacts = ref<TerritoryFacts | null>(null)
const mobilityCurveComparison = ref<SelectedTrajectoryComparison | null>(null)
const mobilityComparisonStatus = ref<'loading' | 'ready' | 'error' | 'unavailable'>('loading')
/**
 * #627 correction — retained Mobilité semantic facts keep their own scoped
 * status/retry, independent of AEDAR (which has its own status/retry) and of
 * the retired accessibility body. The cahier's retained units read these
 * facts through the production focal acquisition below; an initial failure
 * must stay visibly retryable even while AEDAR renders normally.
 */
const retryFaitsMobilite = ref(0)
let comparisonRequestSequence = 0
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
let lastComparisonKey: string | null = null
let lastComparisonModel: object | null = null

/**
 * #986 — apply one Mobilite acquisition to the cahier model. The focal facts
 * may arrive chapter by chapter (critical page-2 demand, then the deferred
 * page-3 chapter); the comparison always comes from the entry's own key, which
 * is the header's resolved selection — never the producer default when the
 * header carries a custom/preset group.
 */
function appliquerAcquisitionMobilite(acquired: AcquiredTheme<ThemeResponse>,
  selection: readonly ThemeSelectionMember[] | null | undefined,
  demand?: ThemeFactsDemand): void {
  const data = acquired.focal
  if (!payloadPourRendu.value || !isRecord(data)) return
  const code = idRoute.value
  const presentation = toRaw(payloadPourRendu.value)
  const context = resolutionSelection.value?.contexte ?? undefined
  let combined = mobilityFactsFromThemeApi(presentation, code, data)
  const comparison = selection === null
    ? undefined : acquired.comparisons.get(cleSelectionComparaison(selection))
  let meanContractError = false
  if (comparison) {
    try {
      combined = applyThemeComparisonApiFacts(combined, comparison, context, selection ?? undefined)
    } catch (error) {
      // A chapter-scoped comparison does not cover a sibling chapter the reader
      // has not requested: the curve simply has no reference here, it is not an
      // error of the requested chapter. The requested demand's own state decides
      // the comparison status below. A broken mean contract is different: the
      // requested figure cannot silently render a median or a partial stack.
      meanContractError = error instanceof MeanComparisonContractError
      combined = clearThemeComparisonApiFacts(combined)
    }
  } else {
    combined = clearThemeComparisonApiFacts(combined)
  }
  mobilityFocal.value = combined
  mobilityComparisonFacts.value = combined
  mobilityCurveComparison.value = combined.mobility.selectedTrajectoryComparison ?? null
  // The requested chapter's own comparison demand decides ready/error: an
  // earlier chapter's cached reads must not make a missing one look ready.
  const demandState = demand?.indicators && selection !== null
    ? comparisonDemandState(acquired, selection ?? undefined, demand.indicators)
    : undefined
  mobilityComparisonStatus.value = meanContractError
    ? 'error'
    : demandState
      ? (demandState.status === 'error' ? 'error' : 'ready')
      : (data.comparison_error ? 'error' : 'ready')
}

/** Mobilité projects registered demands; navigation remains independently owned. */
function chapitreDemandeMobilite(): string | undefined {
  // Sources has no chapter: a comparison must not demand a Page the reader
  // is not reading (#1286).
  if (sourcesSelectionnee.value) return undefined
  return chargementCahier.requested.value
}
interface PerimetreCahier {
  type: string
  code: string
  reference: unknown
  selection: readonly ThemeSelectionMember[] | null | undefined
  retry: number
}
let lastPerimetreCahierKey: string | null = null
let lastPerimetreCahier: PerimetreCahier | null = null
const perimetreCahier = computed<PerimetreCahier | null>(() => {
  // Reference object + exact selection are part of the fence, not just route text.
  const reference = referenceTerritoire.reference.value
  const retry = retryFaitsMobilite.value
  if (!productionMobilite.value || !typeValide.value || !reference) {
    lastPerimetreCahierKey = null
    lastPerimetreCahier = null
    return null
  }
  const next: PerimetreCahier = { type: typeRoute.value, code: idRoute.value, reference,
    selection: membresAcquisition.value, retry }
  // #1286/#S7 — the memo keys on the actual scope inputs (theme, territory,
  // comparison group, publication reference, retry), never the URL hash: a
  // Page change keeps the SAME scope object (no chapter reset), while any real
  // scope change builds a new one and resets the loading owner.
  const key = clePerimetreCahier({
    theme: selection.value,
    type: typeRoute.value,
    code: idRoute.value,
    selection: membresAcquisition.value,
    reference,
    retry,
  })
  if (key === lastPerimetreCahierKey && lastPerimetreCahier) return lastPerimetreCahier
  lastPerimetreCahierKey = key
  lastPerimetreCahier = next
  return next
})
/** Sources renders no chapter: the loading owner gets a null scope, so it reads nothing. */
const perimetreChargement = computed(() => {
  if (sourcesSelectionnee.value) return null
  // #1286 / S1 — do not admit a chapter before the rendered units exist: a
  // `#section-…` anchor on first load must select its Page BEFORE any read, not
  // fall back to page 1 while the units are still loading.
  if (!unitesMobilite.value) return null
  return perimetreCahier.value
})
const chargementCahier = useCahierLoading({
  chapters: computed(() => chapitresMobilite.value.map((chapter) => ({ key: chapter.key, ...chapter.cahier }))),
  current: chapitreAffiche,
  scope: perimetreChargement,
  scheduler: demandeScheduler,
  read: async (scope, chapter, priority) => {
    const demand = await demandeChapitreNiveau(scope.type, 'mobilite', chapter, scope.selection)
    if (!demand) throw new Error(`Chapitre non enregistré : ${chapter}`)
    const acquired = await cacheAcquisition.get(scope.type, scope.code, 'mobilite', { ...demand, priority })
    return { acquired, demand }
  },
  apply: ({ acquired, demand }, scope) => appliquerAcquisitionMobilite(acquired, scope.selection, demand),
  reset: (scope, previous) => {
    // A comparison change retains valid focal facts; never retain wrong-territory facts.
    if (!scope || scope.type !== previous?.type || scope.code !== previous?.code ||
        scope.reference !== previous?.reference || scope.retry !== previous?.retry) {
      mobilityFocal.value = null
      mobilityComparisonFacts.value = null
      mobilityCurveComparison.value = null
      mobilityComparisonStatus.value = 'loading'
      lastComparisonKey = null
      lastComparisonModel = null
    }
  },
  useful: (scope) => planifierRechauffementThemes(scope.type, scope.code, 'mobilite'),
})
const chapitresStatut = chargementCahier.statuses
const statutFaitsMobilite = chargementCahier.status
const reessayerChapitreMobilite = chargementCahier.retry

watch([productionMobilite, typeRoute, idRoute, () => membresAcquisition.value,
  mobilityFocal, () => referenceTerritoire.reference.value, retryThemeComparaison],
  (_values, _oldValues, onCleanup) => {
    if (!productionMobilite.value || !mobilityFocal.value || !payloadPourRendu.value) return
    const reference = referenceTerritoire.reference.value
    const resolution = resolutionSelection.value
    const membres = membresAcquisition.value
    const requestKey = `${typeRoute.value}/${idRoute.value}/${serialiserSelection(resolution?.selection ?? { etat: 'defaut' }) ?? 'defaut'}/${retryThemeComparaison.value}`
    if (lastComparisonKey === requestKey && lastComparisonModel === reference) return
    const request = ++comparisonRequestSequence
    const controller = new AbortController()
    let settled = false
    onCleanup(() => {
      controller.abort()
      if (!settled) lastComparisonKey = null
    })
    const target = payloadPourRendu.value.territoires.find((territory) => territory.territoire === idRoute.value)
    const cohort = reference ?? undefined
    if (!target || !cohort) {
      mobilityComparisonStatus.value = 'error'
      mobilityComparisonFacts.value = clearThemeComparisonApiFacts(mobilityFocal.value)
      mobilityCurveComparison.value = null
      lastComparisonKey = requestKey
      lastComparisonModel = reference
      return
    }
    if (membres === null) {
      mobilityComparisonStatus.value = 'unavailable'
      mobilityComparisonFacts.value = clearThemeComparisonApiFacts(mobilityFocal.value)
      mobilityCurveComparison.value = null
      lastComparisonKey = requestKey
      lastComparisonModel = reference
      return
    }
    // #860 — les membres tapés de l'acquisition (déjà développés en cohorte
    // communale quand une référence territoriale entière est sélectionnée).
    const explicitSelection: readonly ThemeSelectionMember[] | undefined = membres ?? undefined
    lastComparisonKey = requestKey
    lastComparisonModel = reference
    mobilityComparisonFacts.value = clearThemeComparisonApiFacts(mobilityFocal.value)
    mobilityCurveComparison.value = null
    mobilityComparisonStatus.value = 'loading'
    membreComparaisonIndisponible.value = null
    void (async () => {
      const critique = chapitreDemandeMobilite()
      const demand = critique
        ? await demandeChapitreNiveau(typeRoute.value, 'mobilite', critique, explicitSelection)
        : undefined
      if (request !== comparisonRequestSequence || controller.signal.aborted) return undefined
      const acquired = await cacheAcquisition.select(typeRoute.value, idRoute.value, 'mobilite', explicitSelection,
        demand?.indicators ? { indicators: [...demand.indicators] } : undefined)
      return { acquired, demand }
    })().then((outcome) => {
      if (!outcome || request !== comparisonRequestSequence || controller.signal.aborted || !mobilityFocal.value) return
      const { acquired, demand } = outcome
      const data = acquired.comparisons.get(cleSelectionComparaison(explicitSelection))
      validerReponseComparaisonTheme('mobilite', data, explicitSelection,
        { type: target.type, id: target.territoire }, meanComparisonResources('mobilite'))
      appliquerAcquisitionMobilite(acquired, explicitSelection, demand)
      settled = true
    }).catch((error: unknown) => {
      settled = true
      if (request === comparisonRequestSequence && !controller.signal.aborted &&
          !comparaisonMobiliteEnReessai) {
        nommerEchecMembre(error)
        lastComparisonKey = null
        mobilityComparisonFacts.value = clearThemeComparisonApiFacts(mobilityFocal.value!)
        mobilityCurveComparison.value = null
        mobilityComparisonStatus.value = 'error'
      }
    })
  }, { immediate: true })

/**
 * #627 correction — retry the retained Mobilité semantic facts themselves.
 * Invalidating the (territory, mobilite) cache entry and bumping the focal
 * counter re-runs the production focal watcher below, which re-acquires the
 * semantic batch through the shared cache (request deduplication and the
 * route/theme generation fences stay intact). AEDAR keeps its own separate
 * status/retry and is never re-read by this action; the facts/comparison
 * errors and their retries stay distinct.
 */
function rechargerFaitsMobilite(): void {
  cacheAcquisition.invalidate(typeRoute.value, idRoute.value, 'mobilite')
  retryFaitsMobilite.value += 1
  // Mobilité facts are consumed by both the shared theme acquisition state
  // and the production cahier; retry both consumers through the same cache.
  retryAcquisition.value += 1
}

const contenuMobilite = computed<ThemeContent | null>(() => {
  if (
    !productionMobilite.value ||
    chargementFiche.value ||
    !payloadPourRendu.value ||
    !typeValide.value
  ) return null
  const baseFacts = mobilityFocal.value
    ? mobilityComparisonFacts.value ?? clearThemeComparisonApiFacts(mobilityFocal.value)
    : mobilityFactsFromThemeApi(
      toRaw(payloadPourRendu.value), idRoute.value, null, resolutionSelection.value?.contexte ?? undefined,
    )
  if (!baseFacts) return null
  // #1305 — the declared source register comes from the validated theme
  // catalogue. Without it the Cahier has no honest Sources page: fail loudly in
  // the view (metadata error + retry) instead of rendering a silent second path.
  const metadata = payloadPourRendu.value.themeMetadata?.mobilite
  if (!metadata) return null
  const facts = { ...baseFacts, mobility: { ...baseFacts.mobility, selectedTrajectoryComparison: mobilityCurveComparison.value } }
  return resolveMobiliteThemeContent(facts, metadata)
})
// The anchor parser reads the rendered units once they exist (#1286); a route
// watcher alone would ignore an in-page anchor on first load.
watch(contenuMobilite, (content) => { unitesMobilite.value = content?.units }, { immediate: true })
const paginationCahier = computed(() =>
  payloadPourRendu.value && contenuMobilite.value
    ? cahierPaginationFor(payloadPourRendu.value, contenuMobilite.value, mobiliteEditorialeActive.value)
    : null,
)
function choisirOnglet(slug: SlugOnglet): void {
  // La fiche n'émet que des slugs de thème (pas de pseudo-onglet depuis
  // #408) — la garde garde la jointure de type pour les autres shells.
  if (slug === null || !(THEMES_CANONIQUES as readonly string[]).includes(slug)) return
  // Preserve the comparison context and unrelated query state.
  router.replace({ query: { ...route.query, theme: slug }, hash: route.hash })
}

watch(
  () => route.query.variant,
  (variant) => {
    if (variant === undefined) return
    const query = { ...route.query }
    delete query.variant
    router.replace({ query, hash: route.hash })
  },
  { immediate: true },
)

watch(
  () => route.query.theme,
  (theme) => {
    if (theme !== undefined &&
        (typeof theme !== 'string' || !(THEMES_CANONIQUES as readonly string[]).includes(theme))) {
      const query = { ...route.query }
      delete query.theme
      router.replace({ query, hash: route.hash })
    }
  },
  { immediate: true },
)

watch(
  resolutionSelection,
  (resolution) => {
    if (!resolution?.canonicaliser) return
    // #860 — réécrit ?comparaison= vers la sérialisation canonique de la
    // sélection résolue (preset, membres tapés dédupliqués, vide explicite,
    // ou absent pour le défaut).
    const query = { ...route.query }
    const valeur = serialiserSelection(resolution.selection)
    if (valeur === undefined) delete query[PARAM_COMPARAISON]
    else query[PARAM_COMPARAISON] = valeur
    delete query.variant
    router.replace({ query, hash: route.hash })
  },
  { immediate: true },
)

</script>

<template>
  <section
    class="fiche"
    :class="[classesFond, { 'fiche--mobilite-editoriale': productionMobilite, 'presentation-editorial': mobiliteEditorialeActive }]"
    :aria-busy="chargementFiche ? 'true' : 'false'"
  >
    <!-- #860 (ruling 2026-11-03) — le contrôle de comparaison ne vit PAS dans
         le chrome d'onglets : il est fourni au page-heading collant du Cahier
         (voir provide CONTROLE_COMPARAISON_KEY) et la barre d'onglets garde son
         comportement collant hérité. #1285 — l'en-tête complet (fil, identité,
         puce, appartenance, onglets) est un seul composant partagé avec
         l'Atelier ; les états de chargement, d'erreur et de territoire inconnu
         fournissent son contenu par slot. -->
    <EnTeteEditorial
      v-if="identitePret && typeValide && !erreurFiche"
      :fil="filAriane"
      :titre="nomTerritoire"
      :type-label="nomType"
      :echelons="echelons"
      :themes="ongletsFiche"
      :selected="selection"
      @select-theme="choisirOnglet"
    />
    <EnTeteEditorial
      v-else
      :themes="ongletsFiche"
      :selected="selection"
      @select-theme="choisirOnglet"
    >
      <div
        v-if="!identitePret"
        class="fiche-chargement"
        role="status"
        aria-label="Chargement de la fiche"
      >
        <div class="squelette squelette--fil" />
        <div class="squelette squelette--titre" />
        <div class="squelette squelette--ligne" />
      </div>

      <div v-else-if="erreurFiche" class="etat-erreur">
        <AppIcon :icone="AlertCircle" :taille="28" class="etat-icone" />
        <p class="etat-texte">Impossible de charger les données de la fiche.</p>
        <button type="button" class="bouton-reessayer" @click="rechargerFiche">Réessayer</button>
      </div>

      <div v-else class="etat-vide">
        <AppIcon :icone="SearchX" :taille="28" class="etat-icone" />
        <p class="etat-texte">Territoire introuvable.</p>
        <RouterLink class="etat-action" to="/communes">Explorer les fiches</RouterLink>
      </div>
    </EnTeteEditorial>

    <template v-if="typeValide && !erreurFiche">
      <!-- #627/#868 : le thème actif échoue fermé — jamais de repli sur les
           numériques statiques (runtime retiré) ; chaque échec reste réessayable. -->
      <div
        v-if="selection !== 'mobilite' && statutAcquisition === 'error'"
        class="etat-erreur"
        role="alert"
      >
        <p>Les indicateurs de ce thème ne sont pas disponibles.</p>
        <button type="button" @click="retryAcquisitionTheme">Réessayer</button>
      </div>
      <!-- #627 correction : les faits sémantiques Mobilité retenus gardent
           leur propre échec réessayable, visible même sans focal — AEDAR
           (réussi ou réessayé séparément) reste affiché en dessous. -->
      <div
        v-else-if="productionMobilite && statutFaitsMobilite === 'error'"
        class="etat-erreur"
        role="alert"
      >
        <p>Les indicateurs de ce thème ne sont pas disponibles.</p>
        <button type="button" @click="rechargerFaitsMobilite">Réessayer</button>
      </div>
      <div v-if="selection !== 'mobilite' && statutAcquisition === 'ready' && preuvesThemeIndisponibles"
        class="etat-erreur" role="alert">
        <p>Les lectures de ce thème ne sont pas disponibles.</p>
        <button type="button" @click="retryAcquisitionTheme">Réessayer</button>
      </div>
      <div class="fiche-corps">
        <!-- Le contenu attend la référence validée de la fiche (#868) : aucun
             panneau ne prétend avoir ses données pendant que la réponse pend. -->
        <div
          v-if="chargementFiche"
          class="fiche-chargement-contenu"
          role="status"
          aria-label="Chargement du contenu de la fiche"
        >
          <div class="squelette squelette--ligne" />
          <div class="squelette squelette--ligne" />
          <div class="squelette squelette--ligne" />
          <div class="squelette squelette--ligne" />
        </div>
        <!-- Le filigrane (DESIGN.md §7) : dessinable n'importe où dans la zone
             d'onglet (entre le sous-en-tête et le pied de page), re-tiré à
             chaque changement d'onglet (remount via :key), figé pour la durée
             du montage. -->
        <template v-else>
          <FiligraneFiche v-if="selection" :key="selection" :theme="selection" />
          <div
            v-if="selection"
            class="fiche-contenu"
            role="tabpanel"
            :id="idPanneau(selection)"
            :aria-labelledby="idOnglet(selection)"
          >
            <!-- The production cahier owns Mobilité's editorial body and AEDAR evidence. -->
            <ProductionMobilite v-if="productionMobilite && contenuMobilite && paginationCahier"
              :content="contenuMobilite" :pagination="paginationCahier"
              :aedar-data="aedarData" :aedar-status="aedarStatus" :retry-aedar="retryAedar"
              :aedar-summary-data="aedarSummaryData" :aedar-summary-status="aedarSummaryStatus"
              :retry-aedar-summary="retryAedarSummary"
              :aedar-reference-territoire="aedarReferenceTerritoire" :aedar-reference-data="aedarReferenceData"
              :aedar-reference-status="aedarReferenceStatus"
              :native-comparison-status="mobilityComparisonStatus"
              :native-comparison-error="membreComparaisonIndisponible ? `Données indisponibles pour ${membreComparaisonIndisponible}` : 'La lecture de la comparaison a échoué.'"
              :retry-native-comparison="retryThemeComparison"
              :aedar-active="demandeAedar"
              :chapitres-statut="chapitresStatut"
              :erreur-page="statutFaitsMobilite === 'error'"
              @chapitre-visible="onChapitreVisible"
              @chapitre-reessayer="reessayerChapitreMobilite" />
            <!-- #1305 — the declared Sources page needs the validated theme
                 catalogue. A missing/failed catalogue is a scoped error with its
                 own retry, never a silent second source path. -->
            <div v-else-if="productionMobilite && statutMetadataPourAffichage !== 'ready'"
              class="etat-erreur" :role="statutMetadataPourAffichage === 'error' ? 'alert' : 'status'">
              <p>{{ statutMetadataPourAffichage === 'error'
                ? 'Le catalogue Mobilité n’est pas disponible.'
                : 'Chargement du catalogue Mobilité…' }}</p>
              <button v-if="statutMetadataPourAffichage === 'error'" type="button"
                @click="retryExplicationTheme">Réessayer</button>
            </div>
            <!-- #408 : le premier onglet (et le défaut) est le sixième thème —
                 sa présentation propre (badges à trois voix, ventilation
                 pliée) lit SA paire hermétique ; les autres thèmes passent
                 par la boucle partagée des sous-groupes. -->
            <BlocProgrammes
              v-else-if="selection === 'programmes' && payloadPourRendu"
              :payload="payloadPourRendu"
              :territoire="idRoute"
              :metadata-status="statutMetadataPourAffichage"
              :retry-metadata="retryExplicationTheme"
              :comparison-status="statutComparaison"
              :retry-comparison="retryThemeComparison"
            />
            <OngletTheme
              v-else-if="ongletTheme"
              :theme="ongletTheme.theme"
              :payload="ongletTheme.payload"
              :territoire="idRoute"
              :metadata-status="statutMetadataPourAffichage"
              :retry-metadata="retryExplicationTheme"
              :comparison-status="statutComparaison"
              :comparison-error="membreComparaisonIndisponible ? `Données indisponibles pour ${membreComparaisonIndisponible}` : 'La lecture de la comparaison a échoué.'"
              :retry-comparison="retryThemeComparison"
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
  background: var(--surface-secondary);
  transition: background-color 300ms ease-in-out;
}

.fiche--theme-mobilite {
  background: var(--theme-mobilite-wash);
}

.fiche--theme-demographie {
  background: var(--theme-demographie-wash);
}

.fiche--theme-habitat {
  background: var(--theme-habitat-wash);
}

.fiche--theme-economie {
  background: var(--theme-economie-wash);
}

/* #408 : le sixième thème — l'onglet premier et par défaut de la fiche. */
.fiche--theme-programmes {
  background: var(--theme-programmes-wash);
}

.fiche-chargement {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-8) 0;
}

.fiche-chargement-contenu {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  max-width: var(--content-max-width);
  margin-inline: auto;
  padding: var(--space-8) var(--grid-margin-mobile) var(--space-12);
}

.squelette--fil {
  width: 40%;
  height: 0.875rem;
}

.squelette--titre {
  width: 60%;
  height: 2.25rem;
}

.squelette--ligne {
  width: 100%;
  height: 1rem;
}

.etat-erreur,
.etat-vide {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-16) var(--space-6);
  text-align: center;
}

.etat-icone {
  color: var(--text-tertiary);
}

.etat-texte {
  margin: 0;
  color: var(--text-secondary);
  font: var(--text-body-lg);
}

.etat-action {
  font: var(--text-body-sm);
  font-weight: 600;
}

.bouton-reessayer {
  height: 36px;
  padding: 0 var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-primary);
  color: var(--text-primary);
  font: var(--text-body-sm);
  font-weight: 600;
  box-shadow: var(--shadow-subtle);
  cursor: pointer;
}

.bouton-reessayer:hover {
  background: var(--surface-tertiary);
  border-color: var(--brand-500);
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
