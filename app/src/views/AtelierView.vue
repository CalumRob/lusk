<script setup lang="ts">
/**
 * L'Atelier (ADR-0046, ADR-0051/0052) - éditeur de Cahiers.
 * Une Page est un document Tiptap ; Aperçu le rend sans Tiptap.
 */
import { computed, defineAsyncComponent, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { Trash2 } from 'lucide-vue-next'

import '@/fiche/prototype/cahierLayout.css'
import '@/styles/editorialPage.css'
import '@/styles/cahierShell.css'
import '@/atelier/atelierPage.css'
import { EDITORIAL_PAGE_ROLES } from '@/styles/editorialPageRoles'

import AppIcon from '@/components/AppIcon.vue'
import EnTeteEditorial from '@/components/EnTeteEditorial.vue'
import type { FilArianeEntree } from '@/components/EnTeteEditorial.vue'
import { ACCUEIL_LABEL } from '@/components/enTeteContent'
import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import CahierPageHeader from '@/cahier/CahierPageHeader.vue'
import ConstructeurComparaison from '@/components/fiche/ConstructeurComparaison.vue'
import BoutonTerritoire from '@/cahier/BoutonTerritoire.vue'

import { chargerCatalogueRessources } from '@/payload/semanticResourceClient'
import { chargerMetadonneesTheme, THEME_METADATA_CHARGER_KEY } from '@/payload/themeCatalogue'
import { acquireCelluleRefs } from '@/atelier/acquisition'

import { planifierLecturesFigures, cohortKey } from '@/atelier/figureReadPlan'
import { cahierSources as sourcesDesFigures, cellulesLiees } from '@/cahier/figure/grammar'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/atelier/types'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import { chargerReferenceTerritoires, TERRITORY_REFERENCE_CHARGER_KEY } from '@/payload/territoryReference'
import type { Theme, ThemeMetadata, Territoire } from '@/payload/types'
import {
  contextesDepuisReference,
  comparaisonTerritorialeEligible,
  libelleSelectionComparaison,
  presetsDisponibles,
  resoudreSelectionComparaison,
  serialiserSelection,
  type ControleComparaison,
  type SelectionComparaison,
} from '@/fiche/comparisonContext'
import {
  CAHIER_TERRITOIRE_A_CHOISIR_TEXT,
  CAHIER_TERRITOIRE_AUCUN_TEXT,
  CAHIER_TERRITOIRE_CONTROLE_LABEL,
} from '@/cahier/content'

import { emptyCahier, emptyPage, type Cahier, type CahierPage } from '@/cahier/cahier'
import { CAHIER_SOURCES_ENTRY_ID } from '@/cahier/keys'
import type { Editor } from '@tiptap/core'
import type { CahierFigureSpec, FigureEncoding } from '@/cahier/figure/types'
import { nextFigureId } from '@/cahier/document'
import { cahierFragmentPage, cahierFragmentToken, decodeCahierFragment, encodeCahierFragment, withCahierPage } from '@/cahier/fragment'
import { createDeviceCahierStore, type CahierSummary } from '@/cahier/deviceStore'
import { construireSommaire, type EntreeSommaireBrute } from '@/cahier/sommaire'
import { deplacerElementParDelta, deplacerSurElement } from '@/cahier/deplacement'
import {
  AJOUTER_FIGURE_LABEL, ATELIER_LABEL, DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE, FIGURE_REPERE_CHOISIR_VARIABLE_LABEL,
  FIGURE_RECHERCHE_INDISPONIBLE_TEXT, FIGURE_SOURCES_CHARGEMENT_TEXT, FIGURE_VALEURS_INDISPONIBLES_TEXT, FIGURE_RETENTER_LABEL, APERCU_LABEL, MODIFIER_LABEL,
  FIGURE_REFERENCE_INDISPONIBLE_TEXT,
  FORMATS, FORMAT_BIENTOT_LABEL, FORMAT_LABEL,
  LIEN_COPIE_LABEL, MES_CAHIERS_LABEL, MES_CAHIERS_VIDE_TEXT, NOUVEAU_CAHIER_LABEL, PARTAGER_LABEL,
  SOMMAIRE_LABEL, SOURCES_LABEL, SOURCES_VIDE_TEXT, SUPPRIMER_LABEL, ANNULER_LABEL,
  detailSuppressionCahier, retirerPageLabel, supprimerCahierLabel, titreSuppressionCahier, titreSuppressionPage,
} from '@/cahier/content'
import { cahierFigures, cahierMontreSources } from '@/cahier/cahier'
import { sourceTexte } from '@/cahier/figure/sources'

import SommairePages from '@/atelier/SommairePages.vue'
import SommaireTelephone from '@/atelier/SommaireTelephone.vue'
import PaginationPages from '@/atelier/PaginationPages.vue'
import IconButton from '@/atelier/IconButton.vue'
import EditableText from '@/atelier/EditableText.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import EditorToolbar from '@/atelier/EditorToolbar.vue'

const DocumentEditor = defineAsyncComponent(() => import('@/atelier/DocumentEditor.vue'))

const filAriane: FilArianeEntree[] = [
  { label: ACCUEIL_LABEL, to: '/' },
  { label: ATELIER_LABEL, current: true },
]

const route = useRoute()
const router = useRouter()
const store = createDeviceCahierStore()

const cahier = ref<Cahier>(emptyCahier())
const pageSelectionnee = ref<string>(cahier.value.pages[0]!.id)
const mode = ref<'apercu' | 'modifier'>('modifier')
const notice = ref<string | undefined>()
const copie = ref(false)
const mesCahiers = ref<CahierSummary[]>([])
const panneauOuvert = ref(false)
const constructeurOuvert = ref(false)
const figureEditOuvert = ref(false)
const figureEditEncoding = ref<string | null>(null)
const variableRepereOuvert = ref(false)
const variableRepereAxe = ref<'x' | 'y'>('y')
const suppression = ref<{ kind: 'page'; pageId: string; titre: string } | { kind: 'cahier'; id: string; titre: string; nombrePages: number } | null>(null)
const restauree = ref(false)
let cahierPropre = true
let minuteur: ReturnType<typeof setTimeout> | undefined
let minuteurCopie: ReturnType<typeof setTimeout> | undefined


const pages = computed(() => cahier.value.pages)
const pageCourante = computed(() => pages.value.find((p) => p.id === pageSelectionnee.value) ?? pages.value[0]!)
const sourcesAffichees = computed(() => pageSelectionnee.value === CAHIER_SOURCES_ENTRY_ID)
const figuresDuCahier = computed(() => cahierFigures(cahier.value))
const montreSources = computed(() => cahierMontreSources(cahier.value))

const entreesSommaire = computed<EntreeSommaireBrute[]>(() => {
  const base: EntreeSommaireBrute[] = pages.value.map((p, i) => ({ id: p.id, label: p.title || DEFAULT_PAGE_TITLE, numero: i + 1, page: true }))
  if (montreSources.value) base.push({ id: CAHIER_SOURCES_ENTRY_ID, label: SOURCES_LABEL, numero: null, page: false })
  return base
})
const sommaire = computed(() => construireSommaire(entreesSommaire.value, pageSelectionnee.value))
const entreePrecedente = computed(() => sommaire.value.precedente)
const entreeSuivante = computed(() => sommaire.value.suivante)

function choisirPage(id: string): void {
  pageSelectionnee.value = id
  void ecrireFragment()
  void nextTick(() => {
    const el = document.getElementById(id === CAHIER_SOURCES_ENTRY_ID ? 'atelier-sources-titre' : `page-titre-${id}`)
    ;(el as HTMLElement | null)?.focus?.()
  })
}

function titrerCahier(titre: string) { cahier.value = { ...cahier.value, title: titre || DEFAULT_CAHIER_TITLE } }
function titrerPage(id: string, titre: string) { cahier.value = { ...cahier.value, pages: cahier.value.pages.map((p) => p.id === id ? { ...p, title: titre || DEFAULT_PAGE_TITLE } : p) } }

function ajouterPage() {
  const page = emptyPage()
  const idx = Math.max(0, pages.value.findIndex((p) => p.id === pageSelectionnee.value))
  const next = [...pages.value]
  next.splice(idx + 1, 0, page)
  cahier.value = { ...cahier.value, pages: next }
  choisirPage(page.id)
}

function deplacerPage(pageId: string, delta: -1 | 1) {
  const index = pages.value.findIndex((p) => p.id === pageId)
  if (index < 0) return
  const next = deplacerElementParDelta(pages.value, index, delta)
  if (next === pages.value) return
  cahier.value = { ...cahier.value, pages: [...next] }
}
function deplacerVers(sourceId: string, cibleId: string) {
  const source = pages.value.findIndex((p) => p.id === sourceId)
  const cible = pages.value.findIndex((p) => p.id === cibleId)
  if (source < 0 || cible < 0) return
  const next = deplacerSurElement(pages.value, source, cible)
  if (next === pages.value) return
  cahier.value = { ...cahier.value, pages: [...next] }
}

function demanderSuppressionPage(page: CahierPage) { suppression.value = { kind: 'page', pageId: page.id, titre: page.title || DEFAULT_PAGE_TITLE } }
function annulerSuppression() { suppression.value = null }
const titreSuppression = computed(() => {
  if (!suppression.value) return ''
  return suppression.value.kind === 'page' ? titreSuppressionPage(suppression.value.titre) : titreSuppressionCahier(suppression.value.titre)
})
const detailSuppression = computed(() => {
  if (!suppression.value) return null
  if (suppression.value.kind === 'page') return null
  return detailSuppressionCahier(suppression.value.nombrePages)
})
function confirmerSuppression() {
  if (!suppression.value) return
  if (suppression.value.kind === 'page') {
    const id = suppression.value.pageId
    if (pages.value.length <= 1) { suppression.value = null; return }
    const idx = pages.value.findIndex((p) => p.id === id)
    const next = pages.value.filter((p) => p.id !== id)
    cahier.value = { ...cahier.value, pages: next }
    if (pageSelectionnee.value === id) pageSelectionnee.value = next[Math.max(0, idx - 1)]!.id
  } else {
    store.remove(suppression.value.id)
    rafraichirMesCahiers()
    if (cahier.value.id === suppression.value.id) { cahier.value = emptyCahier(); pageSelectionnee.value = cahier.value.pages[0]!.id }
  }
  suppression.value = null
}

function surDocumentChange(doc: any) {
  const page = pageCourante.value
  if (!page) return
  cahier.value = { ...cahier.value, pages: cahier.value.pages.map((p) => p.id === page.id ? { ...p, document: doc } : p) }
}

/* ----------------------------------------------------------- figure data */

const chargerReferenceInjete = inject(TERRITORY_REFERENCE_CHARGER_KEY, chargerReferenceTerritoires)
const chargerThemeMetadata = inject(THEME_METADATA_CHARGER_KEY, chargerMetadonneesTheme)
const reference = ref<Territoire[] | null>(null)
const referenceErreur = ref<string | null>(null)

const territoire = computed<Territoire | null>(() => {
  const t = cahier.value.territoire
  if (!t) return null
  const refList = reference.value
  if (refList) {
    const found = refList.find((r) => r.type === t.type && r.territoire === t.id)
    if (found) return found
  }
  return { territoire: t.id, type: t.type, nom: t.nom ?? t.id, departement: null, epci: null }
})
function choisirTerritoire(t: Territoire) {
  cahier.value = { ...cahier.value, territoire: { type: t.type, id: t.territoire, nom: t.nom }, comparaison: { etat: 'defaut' } }
}
function ouvrirTerritoireDialog() {
  void chargerLaReference()
}
function effacerTerritoire() {
  cahier.value = { ...cahier.value, territoire: null, comparaison: { etat: 'defaut' } }
}

const comparaisonSelection = computed<SelectionComparaison>(() => cahier.value.comparaison ?? { etat: 'defaut' })
const contextesComparaison = computed(() =>
  (territoire.value && reference.value) ? contextesDepuisReference(territoire.value, reference.value) : {},
)
const entreeResolutionSelection = computed(() => {
  if (!territoire.value || !reference.value) return null
  return { territoire: territoire.value, contextes: contextesComparaison.value, territoires: reference.value }
})
const resolutionSelection = computed(() =>
  entreeResolutionSelection.value
    ? resoudreSelectionComparaison({ ...entreeResolutionSelection.value, demande: serialiserSelection(comparaisonSelection.value) })
    : null,
)
const resolutionDefaut = computed(() =>
  entreeResolutionSelection.value
    ? resoudreSelectionComparaison({ ...entreeResolutionSelection.value, demande: undefined })
    : null,
)
const presetsSelection = computed(() =>
  (territoire.value && reference.value)
    ? presetsDisponibles({ territoire: territoire.value, contextes: contextesComparaison.value, territoires: reference.value })
    : [],
)
const libelleActifSelection = computed(() =>
  resolutionSelection.value ? (libelleSelectionComparaison(resolutionSelection.value) ?? 'aucune portée active') : 'aucune portée active',
)
const comparaisonSelectionMembres = computed(() => {
  const r = resolutionSelection.value
  if (!r) return undefined
  if (r.selection.etat === 'vide') return null
  return r.membres ?? null
})
const comparaisonMembres = computed(() => {
  if (!territoire.value || !comparaisonTerritorialeEligible(territoire.value)) return null
  return resolutionSelection.value?.membres ?? null
})
// Chaque Figure décide d'appliquer le groupe : seulement si elle lit à la
// maille du territoire (#1274). La sélection descend donc telle quelle.
provide('cahierComparaisonMembres', comparaisonMembres)
const controleSelectionVisible = computed(() =>
  Boolean(comparaisonTerritorialeEligible(territoire.value) && reference.value),
)
function choisirComparaison(selection: SelectionComparaison) {
  cahier.value = { ...cahier.value, comparaison: selection }
}
const indexPageCourante = computed(() => Math.max(0, pages.value.findIndex((page) => page.id === pageCourante.value.id) + 1))
const demandeConstructeurAtelier = ref(0)
const focusRetourComparaison = ref<HTMLElement | null>(null)
const constructeurComparaisonOuvert = ref(false)
function ouvrirConstructeurComparaison(source: HTMLButtonElement | MouseEvent | null): void {
  if (!source) return
  const target = source instanceof MouseEvent ? source.currentTarget : source
  if (target instanceof HTMLElement) focusRetourComparaison.value = target
  demandeConstructeurAtelier.value += 1
}
const controleComparaisonAtelier = computed<ControleComparaison | null>(() => {
  if (!controleSelectionVisible.value || !territoire.value || !resolutionDefaut.value) return null
  return {
    focal: territoire.value,
    territoires: reference.value ?? [],
    selection: comparaisonSelection.value,
    libelleActif: libelleActifSelection.value,
    presetDefaut: resolutionDefaut.value.preset,
    presets: presetsSelection.value,
    choisir: choisirComparaison,
  }
})

const territoireNiveau = computed(() => territoire.value?.type ?? null)
const discovery = ref<FigureDiscoveryResource[] | null>(null)
const catalogueChargement = ref(false)
const catalogueErreur = ref<string | null>(null)
const cohorts = ref<AdmittedCohort[]>([])
const lecturesEnChargement = ref(false)
const erreurLectures = ref<string | null>(null)
let controleurFigures: AbortController | null = null
let sequenceFigures = 0
let lectureFiguresSignature = ''
let detruit = false

const figureEditable = computed(() => mode.value === 'modifier')

provide('cahierTerritoire', territoire)


provide('cahierFigureContext', { reference, cohorts, discovery, loading: lecturesEnChargement, erreur: erreurLectures, editable: figureEditable })

async function chargerLaReference(): Promise<void> {
  if (reference.value || referenceErreur.value) return
  try { const r = await chargerReferenceInjete(); if (detruit) return; reference.value = r } catch { if (!detruit) referenceErreur.value = FIGURE_REFERENCE_INDISPONIBLE_TEXT }
}

async function chargerCatalogue(): Promise<void> {
  if (catalogueChargement.value) return
  catalogueChargement.value = true
  catalogueErreur.value = null
  try { const d = await chargerCatalogueRessources() as unknown as FigureDiscoveryResource[]; if (detruit) return; discovery.value = d }
  catch { if (detruit) return; catalogueErreur.value = FIGURE_RECHERCHE_INDISPONIBLE_TEXT }
  finally { if (!detruit) catalogueChargement.value = false }
  if (!detruit && discovery.value) void assurerDonneesFigures()
}


async function lireFigures(): Promise<void> {
  const specs = figuresDuCahier.value
  if (!specs.length) { controleurFigures?.abort(); controleurFigures = null; lectureFiguresSignature = ''; cohorts.value = []; erreurLectures.value = null; lecturesEnChargement.value = false; return }
  if (!reference.value || !discovery.value) return
  // Le niveau fait partie de l'identité de lecture : changer de territoire relit les Cellules à son niveau.
  const signature = JSON.stringify([specs, territoireNiveau.value])
  if (signature === lectureFiguresSignature && controleurFigures && !controleurFigures.signal.aborted) return
  if (signature === lectureFiguresSignature && cohorts.value.length > 0 && !erreurLectures.value) return
  // Read only the Cellules missing from current cohorts (#1327).
  const { wantedKeys, missing, kept } = planifierLecturesFigures(specs as CahierFigureSpec[], cohorts.value, territoireNiveau.value)
  if (missing.length === 0) {
    cohorts.value = kept
    lectureFiguresSignature = signature
    return
  }
  controleurFigures?.abort()
  const controleur = new AbortController()
  controleurFigures = controleur
  const sequence = ++sequenceFigures
  lectureFiguresSignature = signature
  lecturesEnChargement.value = true
  erreurLectures.value = null
  try {
    const nouveaux = await acquireCelluleRefs(missing, { discovery: discovery.value as any, signal: controleur.signal })
    if (detruit || sequence !== sequenceFigures) return
    const merged = [...cohorts.value]
    for (const c of nouveaux) {
      const k = cohortKey(c.cell, c.level)
      const idx = merged.findIndex((m) => cohortKey(m.cell, m.level) === k)
      if (idx >= 0) merged[idx] = c; else merged.push(c)
    }
    cohorts.value = merged.filter((c) => wantedKeys.has(cohortKey(c.cell, c.level)))
  } catch {
    if (detruit || sequence !== sequenceFigures || controleur.signal.aborted) return
    lectureFiguresSignature = ''
    // keep existing cohorts on partial failure
    erreurLectures.value = FIGURE_VALEURS_INDISPONIBLES_TEXT
  } finally {
    if (!detruit && sequence === sequenceFigures) lecturesEnChargement.value = false
  }
}

async function assurerDonneesFigures(): Promise<void> {
  if (detruit) return
  if (!figuresDuCahier.value.length) { await lireFigures(); return }
  if (!reference.value) await chargerLaReference()
  if (detruit) return
  if (!discovery.value) await chargerCatalogue()
  if (detruit) return
  await lireFigures()

}

const signatureFigures = computed(() => JSON.stringify(figuresDuCahier.value))
watch([signatureFigures, territoireNiveau, () => territoire.value?.territoire, comparaisonSelectionMembres], () => { void assurerDonneesFigures() })

const metadataThemes = ref<Record<string, ThemeMetadata | undefined>>({})
const metadonneesThemesErreur = ref<Theme[]>([])
const metadonneesThemesChargement = ref(false)
const retryMetadonneesThemes = ref(0)
const metadonneesThemesEnCours = new Set<Theme>()

function themesDesFigures(resources: readonly FigureDiscoveryResource[]): Theme[] {
  const resourcesById = new Map(resources.map((resource) => [resource.resource_id, resource]))
  const themes = new Set<Theme>()
  for (const spec of figuresDuCahier.value) {
    for (const cell of cellulesLiees(spec as any) ?? []) {
      const theme = (resourcesById.get((cell as any).resource) as any)?.theme_id
      if (typeof theme === 'string' && theme.length > 0) themes.add(theme as Theme)
    }
  }
  return [...themes]
}

async function chargerMetadonneesDesThemes(themes: readonly Theme[]): Promise<void> {
  const manquants = themes.filter((theme) => !metadataThemes.value[theme] && !metadonneesThemesEnCours.has(theme))
  if (!manquants.length) return
  metadonneesThemesChargement.value = true
  await Promise.all(manquants.map(async (theme) => {
    metadonneesThemesEnCours.add(theme)
    try {
      const metadata = await chargerThemeMetadata(theme)
      if (detruit) return
      metadataThemes.value = { ...metadataThemes.value, [theme]: metadata }
      metadonneesThemesErreur.value = metadonneesThemesErreur.value.filter((item) => item !== theme)
    } catch {
      if (detruit) return
      if (!metadonneesThemesErreur.value.includes(theme)) metadonneesThemesErreur.value = [...metadonneesThemesErreur.value, theme]
    } finally {
      metadonneesThemesEnCours.delete(theme)
    }
  }))
  if (!detruit) metadonneesThemesChargement.value = false
}

watch([discovery, signatureFigures, retryMetadonneesThemes], () => {
  if (!discovery.value) return
  void chargerMetadonneesDesThemes(themesDesFigures(discovery.value as any))
}, { immediate: true })

const sourcesCahier = computed(() => sourcesDesFigures(figuresDuCahier.value, cohorts.value as any, (discovery.value ?? []) as any, metadataThemes.value as any))
const sourcesMetadonneesEnEchec = computed(() => metadonneesThemesErreur.value.length > 0)
const erreurSourcesMetadonnees = computed(() => sourcesMetadonneesEnEchec.value && !erreurLectures.value && !referenceErreur.value && !catalogueErreur.value)
function retrySourcesMetadonnees(): void { metadonneesThemesErreur.value = []; retryMetadonneesThemes.value += 1 }

/* -------------------------------------------------------- figure builder */

type EditorHandle = {
  insertFigure: (spec: CahierFigureSpec) => void
  editor: Editor | undefined
  isPhone: boolean
  toolbarState: any
  toolbarActions: Record<string, (...args: unknown[]) => void>
}
const editorRef = ref<EditorHandle | null>(null)
function ouvrirConstructeur() { constructeurOuvert.value = true; if (!discovery.value) void chargerCatalogue(); void chargerLaReference() }
function ouvrirEditeurFigure(encoding?: string) {
  figureEditEncoding.value = encoding ?? null
  figureEditOuvert.value = true
  if (!discovery.value) void chargerCatalogue()
  void chargerLaReference()
}
function enregistrerFigure(spec: CahierFigureSpec) {
  const page = pageCourante.value
  if (editorRef.value && mode.value === 'modifier') {
    editorRef.value.insertFigure(spec)
  } else {
    const doc = JSON.parse(JSON.stringify(page.document))
    doc.content = Array.isArray(doc.content) ? doc.content : []
    doc.content.push({ type: 'figure', attrs: { spec, id: nextFigureId() }, content: [
      { type: 'figureTitle' },
      { type: 'figureSubtitle' },
      { type: 'figureAxisX' },
      { type: 'figureAxisY' },
      { type: 'figureLegend' },
      { type: 'figureSource' },
    ] })
    surDocumentChange(doc)
  }
  constructeurOuvert.value = false
}
function appliquerFigure(spec: CahierFigureSpec) {
  editorRef.value?.toolbarActions.applyFigureSpec(spec)
  figureEditOuvert.value = false
  figureEditEncoding.value = null
}
/**
 * « Choisir une variable… » d'un repère (#1369 r16) : le dialogue de données
 * lui-même, sur une spec synthèse dont l'emplacement Couleur reçoit le choix —
 * aucune seconde recherche, aucun changement au dialogue.
 */
function ouvrirChoixVariableRepere(axe: 'x' | 'y') {
  variableRepereAxe.value = axe
  variableRepereOuvert.value = true
  if (!discovery.value) void chargerCatalogue()
  void chargerLaReference()
}
const specChoixVariable = computed<CahierFigureSpec | null>(() => {
  const spec = editorRef.value?.toolbarState?.figureSpec as CahierFigureSpec | undefined
  if (!spec) return null
  const slot = spec.reperes?.[variableRepereAxe.value]
  const cellulePreferee = slot && 'cellule' in slot ? slot.cellule : undefined
  if (spec.bars) {
    const premiere = spec.bars.bars[0]?.segments[0]?.cell
    return {
      prereglage: 'nuage', mark: 'point', rows: spec.rows,
      encodings: { ...(premiere ? { x: premiere, y: premiere } : {}), ...(cellulePreferee ? { colour: cellulePreferee } : {}) },
      display: spec.display, texts: {},
    }
  }
  return { ...spec, encodings: { ...spec.encodings, ...(cellulePreferee ? { colour: cellulePreferee } : {}) } }
})
function appliquerVariableRepere(spec: CahierFigureSpec) {
  const cellule = spec.encodings.colour
  const axe = variableRepereAxe.value
  variableRepereOuvert.value = false
  if (!cellule) return
  const courant = editorRef.value?.toolbarState?.figureSpec as CahierFigureSpec | undefined
  const slot = courant?.reperes?.[axe]
  editorRef.value?.toolbarActions.setFigureRepere(axe, {
    cellule,
    ...(slot?.label ? { label: slot.label } : {}),
    axis: axe,
  })
}

/* ----------------------------------------------------------- persistence */

async function ecrireFragment(): Promise<void> {
  try {
    const hash = withCahierPage(await encodeCahierFragment(cahier.value), pageSelectionnee.value || null)
    if (detruit) return
    if (route.hash !== hash) await router.replace({ path: route.path, hash })
  } catch { /* ignore */ }
}

async function persister(): Promise<void> {
  if (!cahierPropre) {
    try { store.save(cahier.value); cahierPropre = true } catch { if (!detruit) notice.value = 'Enregistrement local impossible.' }
    if (!detruit) rafraichirMesCahiers()
  }
  await ecrireFragment()
}

function planifierPersistance() { clearTimeout(minuteur); minuteur = setTimeout(() => { void persister() }, 400) }
async function flush() { if (!restauree.value) return; clearTimeout(minuteur); await persister() }
function surPagehide() { void flush() }
function surVisibilite() { if (document.visibilityState === 'hidden') void flush() }

watch(cahier, () => { if (!restauree.value) return; cahierPropre = false; planifierPersistance() }, { deep: true })
watch(pageSelectionnee, () => { if (!restauree.value) return; void ecrireFragment() })

watch(() => route.hash, (hash) => {
  if (!restauree.value || !cahierFragmentToken(hash)) return
  const page = cahierFragmentPage(hash)
  if (!page || page === pageSelectionnee.value) return
  if (!entreesSommaire.value.some((e) => e.id === page)) return
  pageSelectionnee.value = page
})

async function partager(): Promise<void> {
  const hash = withCahierPage(await encodeCahierFragment(cahier.value), pageSelectionnee.value || null)
  const href = router.resolve({ path: route.path, hash }).href
  const url = `${window.location.origin}${href}`
  try {
    await navigator.clipboard.writeText(url)
    copie.value = true; clearTimeout(minuteurCopie); minuteurCopie = setTimeout(() => { copie.value = false }, 2200)
  } catch { notice.value = "Copie impossible : le lien est dans la barre d'adresse." }
}

function rafraichirMesCahiers() { mesCahiers.value = store.list() }
function basculerPanneau() { panneauOuvert.value = !panneauOuvert.value; if (panneauOuvert.value) rafraichirMesCahiers() }
async function nouveauCahier() { await flush(); cahier.value = emptyCahier(); pageSelectionnee.value = cahier.value.pages[0]!.id; panneauOuvert.value = false; notice.value = undefined; await ecrireFragment() }
async function ouvrirCahier(id: string) {
  await flush()
  const charge = store.load(id)
  if (!charge) { notice.value = 'Ce cahier est introuvable sur cet appareil.'; rafraichirMesCahiers(); return }
  cahier.value = charge
  pageSelectionnee.value = charge.pages[0]?.id ?? ''
  panneauOuvert.value = false
  notice.value = undefined
  await ecrireFragment()
  void assurerDonneesFigures()
}
function demanderSuppressionCahier(entree: CahierSummary) { suppression.value = { kind: 'cahier', id: entree.id, titre: entree.title || DEFAULT_CAHIER_TITLE, nombrePages: (store.load(entree.id)?.pages.length ?? 0) } }

/* ----------------------------------------------------------- restoration */

async function restaurer() {
  const hash = route.hash
  const queryC = typeof route.query.c === 'string' ? route.query.c : null
  if (cahierFragmentToken(hash)) {
    const decoded = await decodeCahierFragment(hash)
    if (detruit) return
    cahier.value = decoded.cahier
    notice.value = decoded.notice
    const p = cahierFragmentPage(hash)
    if (p && (decoded.cahier.pages.some((pg) => pg.id === p) || (p === CAHIER_SOURCES_ENTRY_ID && cahierMontreSources(decoded.cahier)))) {
      pageSelectionnee.value = p
    } else {
      pageSelectionnee.value = decoded.cahier.pages[0]!.id
    }
  } else if (queryC) {
    const decoded = await decodeCahierFragment(`#c=${queryC}`)
    if (detruit) return
    cahier.value = decoded.cahier
    notice.value = (decoded.notice ? decoded.notice + ' ' : '') + "Chargé depuis un ancien lien."
    pageSelectionnee.value = decoded.cahier.pages[0]!.id
    await router.replace({ path: route.path, hash: route.hash, query: {} })
    if (detruit) return
  } else {
    rafraichirMesCahiers()
    const recent = mesCahiers.value[0]
    if (recent) {
      const charge = store.load(recent.id)
      if (charge) {
        cahier.value = charge
        pageSelectionnee.value = charge.pages[0]!.id
      } else {
        cahier.value = emptyCahier()
        pageSelectionnee.value = cahier.value.pages[0]!.id
      }
    } else {
      cahier.value = emptyCahier()
      pageSelectionnee.value = cahier.value.pages[0]!.id
    }
  }
  if (detruit) return
  restauree.value = true
  rafraichirMesCahiers()
  void chargerCatalogue()
  void assurerDonneesFigures()
}

onMounted(() => { void restaurer(); window.addEventListener('pagehide', surPagehide); document.addEventListener('visibilitychange', surVisibilite) })
onBeforeUnmount(() => { detruit = true; controleurFigures?.abort(); window.removeEventListener('pagehide', surPagehide); document.removeEventListener('visibilitychange', surVisibilite); clearTimeout(minuteur); clearTimeout(minuteurCopie) })
onBeforeRouteLeave(async () => { await flush() })
</script>

<template>
  <article class="atelier editorial-page cahier presentation-editorial cahier--sans-grille" :style="EDITORIAL_PAGE_ROLES">
    <EnTeteEditorial :fil="filAriane">
      <template #titre>
        <EditableText id="atelier-titre" class="atelier-cahier-titre" tag="h1" label="Titre du cahier" :model-value="cahier.title" @commit="titrerCahier" />
      </template>
      <template #actions>
        <button type="button" class="entete-lien atelier-partager" @click="partager"><span aria-live="polite">{{ copie ? LIEN_COPIE_LABEL : PARTAGER_LABEL }}</span></button>
        <button type="button" class="entete-lien atelier-mes-cahiers-bouton" @click="basculerPanneau">{{ MES_CAHIERS_LABEL }}</button>
      </template>
    </EnTeteEditorial>
    <div class="atelier-corps">
      <div class="atelier-wrap">
        <p v-if="notice" class="atelier-notice" role="status">{{ notice }}</p>

        <div class="atelier-format" role="group" :aria-label="FORMAT_LABEL">
          <span class="atelier-format__label" aria-hidden="true">{{ FORMAT_LABEL }}</span>
          <div class="atelier-format__groupe">
            <button
              v-for="format in FORMATS"
              :key="format.id"
              type="button"
              class="atelier-format__choix"
              :class="{ 'atelier-format__choix--actif': format.disponible }"
              :data-format="format.id"
              :aria-pressed="format.disponible"
              :disabled="!format.disponible"
            >
              <span class="atelier-format__texte">{{ format.label }}</span><span v-if="!format.disponible" class="atelier-format__bientot">{{ FORMAT_BIENTOT_LABEL }}</span>
            </button>
          </div>
          <div class="atelier-mode-switch" role="group" aria-label="Mode">
            <button type="button" class="atelier-format__choix" :class="{ 'atelier-format__choix--actif': mode === 'apercu' }" :aria-pressed="mode === 'apercu'" @click="mode = 'apercu'">{{ APERCU_LABEL }}</button>
            <button type="button" class="atelier-format__choix" :class="{ 'atelier-format__choix--actif': mode === 'modifier' }" :aria-pressed="mode === 'modifier'" @click="mode = 'modifier'">{{ MODIFIER_LABEL }}</button>
          </div>
        </div>

      <div class="layout layout--editorial">
        <section v-if="panneauOuvert" class="atelier-mes-cahiers" aria-labelledby="atelier-mes-cahiers-titre">
          <div class="atelier-mes-cahiers__entete">
            <h2 id="atelier-mes-cahiers-titre" class="atelier-mes-cahiers__titre">{{ MES_CAHIERS_LABEL }}</h2>
            <button type="button" class="atelier-nouveau-cahier" @click="nouveauCahier">{{ NOUVEAU_CAHIER_LABEL }}</button>
          </div>
          <p v-if="mesCahiers.length === 0" class="atelier-mes-cahiers__vide">{{ MES_CAHIERS_VIDE_TEXT }}</p>
          <ul v-else>
            <li v-for="entree in mesCahiers" :key="entree.id">
              <button type="button" class="atelier-ouvrir-cahier" @click="ouvrirCahier(entree.id)">{{ entree.title }}</button>
              <button type="button" class="atelier-supprimer-cahier" :aria-label="supprimerCahierLabel(entree.title)" @click="demanderSuppressionCahier(entree)">
                <AppIcon :icone="Trash2" :taille="14" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </section>

        <div class="cahier-reader">
          <SommaireTelephone :entrees="sommaire.entrees" :selection="pageSelectionnee" :label="SOMMAIRE_LABEL" @selectionner="choisirPage" @monter="deplacerPage($event, -1)" @descendre="deplacerPage($event, 1)" @ajouter="ajouterPage" @deplacer-vers="deplacerVers" />

          <aside class="cahier-spine atelier-spine">
            <p class="spine-title">{{ SOMMAIRE_LABEL }}</p>
            <SommairePages :entrees="sommaire.entrees" :selection="pageSelectionnee" :label="SOMMAIRE_LABEL" @selectionner="choisirPage" @monter="deplacerPage($event, -1)" @descendre="deplacerPage($event, 1)" @ajouter="ajouterPage" @deplacer-vers="deplacerVers" />
            <div v-if="mode === 'modifier' && editorRef?.toolbarState?.editor" class="atelier-toolbox-slot atelier-toolbox-slot--desktop">
              <EditorToolbar
                :editor="(editorRef!.toolbarState.editor as Editor)"
                :in-table="editorRef!.toolbarState.inTable"
                :can-undo="editorRef!.toolbarState.canUndo"
                :can-redo="editorRef!.toolbarState.canRedo"
                :is-bold="editorRef!.toolbarState.isBold"
                :is-italic="editorRef!.toolbarState.isItalic"
                :is-underline="editorRef!.toolbarState.isUnderline"
                :is-bullet="editorRef!.toolbarState.isBullet"
                :is-ordered="editorRef!.toolbarState.isOrdered"
                :text-color="editorRef!.toolbarState.textColor"
                :highlight-color="editorRef!.toolbarState.highlightColor"
                :font-size="editorRef!.toolbarState.fontSize"
                :font-family="editorRef!.toolbarState.fontFamily"
                :text-align="editorRef!.toolbarState.textAlign"
                :is-figure="editorRef!.toolbarState.isFigure"
                :figure-attrs="editorRef!.toolbarState.figureAttrs"
                :figure-mark-color="editorRef!.toolbarState.figureMarkColor"
                :figure-categories="editorRef!.toolbarState.figureCategories"
                :figure-colour-type="editorRef!.toolbarState.figureColourType"
                :figure-colour-domain="editorRef!.toolbarState.figureColourDomain"
:figure-bars-axis="editorRef!.toolbarState.figureBarsAxis"
                :figure-y-axis="editorRef!.toolbarState.figureYAxis"
                :figure-x-axis="editorRef!.toolbarState.figureXAxis"
                :figure-discovery="(discovery ?? []) as any"
                @bold="editorRef!.toolbarActions.bold()"
                @italic="editorRef!.toolbarActions.italic()"
                @underline="editorRef!.toolbarActions.underline()"
                @bullet="editorRef!.toolbarActions.bullet()"
                @ordered="editorRef!.toolbarActions.ordered()"
                @undo="editorRef!.toolbarActions.undo()"
                @redo="editorRef!.toolbarActions.redo()"
                @table="(r: number, c: number) => editorRef!.toolbarActions.table(r, c)"
                @add-row-before="editorRef!.toolbarActions.addRowBefore()"
                @add-row-after="editorRef!.toolbarActions.addRowAfter()"
                @delete-row="editorRef!.toolbarActions.deleteRow()"
                @add-column-before="editorRef!.toolbarActions.addColumnBefore()"
                @add-column-after="editorRef!.toolbarActions.addColumnAfter()"
                @delete-column="editorRef!.toolbarActions.deleteColumn()"
                @merge-cells="editorRef!.toolbarActions.mergeCells()"
                @split-cell="editorRef!.toolbarActions.splitCell()"
                @scinder-colonnes="editorRef!.toolbarActions.scinderColonnes()"
                @scinder-lignes="editorRef!.toolbarActions.scinderLignes()"
                @delete-table="editorRef!.toolbarActions.deleteTable()"
                @set-cell="(name: string, value: unknown) => editorRef!.toolbarActions.setCell(name, value)"
                @insert-figure="editorRef!.toolbarActions.insertFigure()"
                @insert-image="editorRef!.toolbarActions.insertImage()"
                @set-text-color="(v: string | null) => editorRef!.toolbarActions.setTextColor(v)"
                @set-highlight="(v: string | null) => editorRef!.toolbarActions.setHighlight(v)"
                @step-font-size="(d: number) => editorRef!.toolbarActions.stepFontSize(d)"
                @set-font-size="(v: number) => editorRef!.toolbarActions.setFontSize(v)"
                @set-font-family="(v: string | null) => editorRef!.toolbarActions.setFontFamily(v)"
                @set-text-align="(v: string) => editorRef!.toolbarActions.setTextAlign(v)"
                @set-figure-attr="(name: string, value: unknown) => editorRef!.toolbarActions.setFigureAttr(name, value)"
                @set-figure-mark-color="(v: string | null) => editorRef!.toolbarActions.setFigureMarkColor(v)"
                @set-figure-category-color="(key: string, v: string | null) => editorRef!.toolbarActions.setFigureCategoryColor(key, v)"
                @set-figure-colours="(v: { scale?: unknown | null; categories?: Record<string, string> | null }) => editorRef!.toolbarActions.setFigureColours(v)"
                @remove-figure-encoding="(enc: FigureEncoding) => editorRef!.toolbarActions.removeFigureEncoding(enc)"
                @edit-figure="(enc: any) => ouvrirEditeurFigure(enc)"
                @remove-figure="() => editorRef!.toolbarActions.removeFigure()"
                @set-figure-display="(k: string, v: boolean) => editorRef!.toolbarActions.setFigureDisplay(k, v)"
                @set-figure-bars="(change: any) => editorRef!.toolbarActions.setFigureBars(change)"
                @set-figure-repere="(axe: any, repere: any) => editorRef!.toolbarActions.setFigureRepere(axe, repere)"
                @choisir-variable-repere="(axe: any) => ouvrirChoixVariableRepere(axe)"
              />
            </div>
          </aside>

          <div class="cahier-main">
            <div class="cahier-pages">
              <section v-if="!sourcesAffichees" :key="pageCourante.id" :id="pageCourante.id" :data-page="pageCourante.id" class="atelier-page editorial-sheet" :aria-labelledby="`page-titre-${pageCourante.id}`">
                <CahierPageHeader
                  :index="indexPageCourante"
                  :total-pages="pages.length"
                  :title-id="`page-titre-${pageCourante.id}`"
                  :comparison="controleComparaisonAtelier"
                  :territory-name="territoire?.nom ?? null"
                  indexed
                  @construire="ouvrirConstructeurComparaison"
                >
                  <template #titre>
                    <EditableText :id="`page-titre-${pageCourante.id}`" class="atelier-page-titre editorial-page-title" tag="h2" :label="'Titre de la page'" :model-value="pageCourante.title" @commit="titrerPage(pageCourante.id, $event)" />
                  </template>
                  <template #territoire>
                    <BoutonTerritoire
                      v-if="mode === 'modifier'"
                      :nom="territoire?.nom ?? null"
                      :libelle-vide="CAHIER_TERRITOIRE_A_CHOISIR_TEXT"
                      :label-accessible="territoire ? `${CAHIER_TERRITOIRE_CONTROLE_LABEL} : ${territoire.nom}` : CAHIER_TERRITOIRE_A_CHOISIR_TEXT"
                      :territoires="reference ?? []"
                      :actif="territoire?.territoire ?? null"
                      @ouvrir="ouvrirTerritoireDialog"
                      @choisir="choisirTerritoire"
                      @retirer="effacerTerritoire"
                    />
                    <span v-else class="page-heading-territory">{{ territoire?.nom ?? CAHIER_TERRITOIRE_AUCUN_TEXT }}</span>
                  </template>
                </CahierPageHeader>
                <ConstructeurComparaison
                  v-if="controleComparaisonAtelier && territoire"
                  :selection="comparaisonSelection"
                  :focal="territoire"
                  :territoires="reference ?? []"
                  :presets="presetsSelection"
                  :preset-defaut="resolutionDefaut?.preset ?? null"
                  :demande-ouverture="demandeConstructeurAtelier"
                  :masquer-declencheur="true"
                  :focus-retour="focusRetourComparaison"
                  @ouverte="constructeurComparaisonOuvert = $event"
                  @choisir="choisirComparaison"
                />
                <div class="atelier-page__actions">
                  <IconButton :icon="Trash2" :label="retirerPageLabel(pageCourante.title || DEFAULT_PAGE_TITLE)" :disabled="pages.length === 1" @click="demanderSuppressionPage(pageCourante)" />
                </div>

                <div class="atelier-page-body" :class="`atelier-page-body--${mode}`">
                  <DocumentEditor
                    v-if="mode === 'modifier'"
                    ref="editorRef"
                    :model-value="pageCourante.document"
                    :editable="true"
                    @update:model-value="surDocumentChange"
                    @insert-figure-request="ouvrirConstructeur"
                    @edit-figure-request="(enc: any) => ouvrirEditeurFigure(enc)"
                    @choisir-variable-repere-request="(axe: any) => ouvrirChoixVariableRepere(axe)"
                  />
                  <DocumentRenderer
                    v-else
                    :document="pageCourante.document"
                    :reference="reference ?? []"
                    :cohorts="cohorts"
                    :discovery="discovery ?? []"
                    :loading="lecturesEnChargement"
                    :erreur="erreurLectures"
                    :territoire="territoire"
                    :comparaison-membres="comparaisonMembres"



                  />
                </div>



                <PaginationPages :precedente="entreePrecedente" :suivante="entreeSuivante" @selectionner="choisirPage" />
              </section>

              <section v-else :id="CAHIER_SOURCES_ENTRY_ID" class="atelier-page atelier-sources editorial-sheet" aria-labelledby="atelier-sources-titre">
                <header class="page-heading editorial-rule">
                  <h2 id="atelier-sources-titre" class="atelier-page-titre editorial-page-title" tabindex="-1">{{ SOURCES_LABEL }}</h2>
                </header>
                <p v-if="sourcesCahier.length === 0" class="atelier-sources__vide" :role="erreurLectures ? 'alert' : undefined">
                  {{ erreurLectures ?? (lecturesEnChargement ? FIGURE_SOURCES_CHARGEMENT_TEXT : SOURCES_VIDE_TEXT) }}
                  <button v-if="erreurSourcesMetadonnees" type="button" @click="retrySourcesMetadonnees">{{ FIGURE_RETENTER_LABEL }}</button>
                </p>
                <ul v-else class="atelier-sources__liste">
                  <li v-for="(source, index) in sourcesCahier" :key="`${source.sourceId}-${source.vintageId ?? ''}-${source.version ?? ''}-${index}`">{{ sourceTexte(source) }}</li>
                </ul>
                <PaginationPages :precedente="entreePrecedente" :suivante="entreeSuivante" @selectionner="choisirPage" />
              </section>
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>

    <CahierDialog v-if="constructeurOuvert" class="atelier-dialog-figure" :open="constructeurOuvert" :title="AJOUTER_FIGURE_LABEL" labelled-by="atelier-figure-titre" @close="constructeurOuvert = false">
      <DataChooser
        :open="constructeurOuvert"
        :discovery="(discovery ?? []) as any"
        :loading="catalogueChargement"
        :error="catalogueErreur ?? referenceErreur"
        :level="'commune'"
        :spec="null"
        :target-encoding="null"
        :reference="reference ?? []"
        :territoire="territoire"
        @retry="() => void chargerCatalogue()"
        @save="enregistrerFigure"
        @cancel="constructeurOuvert = false"
      />
    </CahierDialog>

    <CahierDialog v-if="figureEditOuvert" class="atelier-dialog-figure" :open="figureEditOuvert" :title="AJOUTER_FIGURE_LABEL" labelled-by="atelier-figure-titre" @close="figureEditOuvert = false; figureEditEncoding = null">
      <DataChooser
        :open="figureEditOuvert"
        :discovery="(discovery ?? []) as any"
        :loading="catalogueChargement"
        :error="catalogueErreur ?? referenceErreur"
        :level="((editorRef?.toolbarState?.figureSpec as any)?.rows?.level ?? 'commune')"
        :spec="(editorRef?.toolbarState?.figureSpec as any) ?? null"
        :target-encoding="(figureEditEncoding as any)"
        :reference="reference ?? []"
        :territoire="territoire"
        @retry="() => void chargerCatalogue()"
        @save="appliquerFigure"
        @cancel="figureEditOuvert = false; figureEditEncoding = null"
      />
    </CahierDialog>

    <CahierDialog v-if="variableRepereOuvert" class="atelier-dialog-figure" :open="variableRepereOuvert" :title="FIGURE_REPERE_CHOISIR_VARIABLE_LABEL" labelled-by="atelier-variable-repere-titre" @close="variableRepereOuvert = false">
      <DataChooser
        :open="variableRepereOuvert"
        :discovery="(discovery ?? []) as any"
        :loading="catalogueChargement"
        :error="catalogueErreur ?? referenceErreur"
        :level="(specChoixVariable?.rows.level ?? 'commune')"
        :spec="specChoixVariable"
        target-encoding="colour"
        :reference="reference ?? []"
        :territoire="territoire"
        @retry="() => void chargerCatalogue()"
        @save="appliquerVariableRepere"
        @cancel="variableRepereOuvert = false"
      />
    </CahierDialog>

    <CahierDialog class="atelier-dialog-suppression" :open="suppression !== null" :title="titreSuppression" labelled-by="atelier-supprimer-page-titre" @close="annulerSuppression">
      <p v-if="detailSuppression" class="atelier-dialog__detail">{{ detailSuppression }}</p>
      <div class="atelier-dialog__actions">
        <button type="button" class="atelier-dialog__annuler" @click="annulerSuppression">{{ ANNULER_LABEL }}</button>
        <button type="button" class="atelier-dialog__supprimer" @click="confirmerSuppression">{{ SUPPRIMER_LABEL }}</button>
      </div>
    </CahierDialog>
  </article>
</template>

<style scoped>
.atelier-toolbox-slot {
  margin-top: var(--space-5, 20px);
  padding-top: var(--space-4, 16px);
  border-top: 1px solid var(--rule-subtle, rgba(0,0,0,0.12));
  background: var(--editorial-paper, #f5f2eb);
  width: 100%;
}
/* La boîte à outils défile seule (#1369) : la colonne est bornée à la hauteur
   du viewport, le sommaire garde sa place, le slot absorbe le trop-plein —
   la Page et le document ne bougent pas quand la boîte défile. */
.atelier-spine {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 48px);
  min-height: 0;
}
.atelier-spine > :not(.atelier-toolbox-slot) { flex: 0 0 auto; }
.atelier-spine > .atelier-toolbox-slot {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
@media (max-width: 760px) {
  .atelier-toolbox-slot--desktop { display: none; }
}
.atelier-page-body { min-width: 0; }
.atelier-dialog-figure { max-width: min(760px, calc(100vw - 2rem)); width: min(760px, calc(100vw - 2rem)); }
/* Le dialogue de Figure borne sa hauteur : l'en-tête garde sa taille, la rangée
   du choix des données est `minmax(0, 1fr)` et peut donc rétrécir sous son
   contenu. Le pied reste hors du flux qui grandit (rangée auto du choix), et le
   corps seul défile. Rien ne dépend de la hauteur du contenu. */
.atelier-dialog-figure :deep(.cahier-dialog__content) {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  align-content: stretch;
  height: min(88dvh, 900px);
  min-height: 0;
  overflow: hidden;
}
.atelier-dialog-figure :deep(.cahier-dialog__header) { min-height: 0; }
.atelier-dialog-figure :deep(.choix-donnees) { height: 100%; min-height: 0; }
@media (max-width: 520px) {
  .atelier-dialog-figure :deep(.cahier-dialog__content) { height: 94dvh; }
}
@media (max-width: 760px) {
  .atelier-dialog-figure { max-width: 100vw; width: 100vw; height: 100dvh; max-height: 100dvh; margin: 0; padding: var(--space-3); box-sizing: border-box; }
}
.atelier-format { display: flex; align-items: center; gap: 8px; flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; }
.atelier-format__groupe { display: flex; flex-wrap: nowrap; gap: 8px; flex: 0 0 auto; }
.atelier-mode-switch { display: flex; flex-wrap: nowrap; gap: 8px; margin-left: auto; flex: 0 0 auto; }
.atelier-format__choix { white-space: nowrap; }
</style>
