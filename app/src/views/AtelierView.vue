<script setup lang="ts">
/**
 * L'Atelier (ADR-0046, ADR-0051/0052) - éditeur de Cahiers.
 * Une Page est un document Tiptap ; Aperçu le rend sans Tiptap.
 */
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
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
import PresentationPage from '@/cahier/PresentationPage.vue'
import BoutonTerritoire from '@/cahier/BoutonTerritoire.vue'

import { catalogue as chargerCatalogueV2, etatSession, reference as chargerReferenceV2 } from '@/donnees'
import { acquireCelluleRefs, prefetchCelluleRefs, type CelluleRefRead } from '@/cellules'
import { lecturesChoixPage, lecturesReglePage, planifierLecturesCritiques, planifierLecturesPage } from '@/atelier/acquisition'
import { decouverteDepuisCatalogue, territoiresDepuisReference } from '@/atelier/decouverteV2'
import { MISE_A_JOUR_REQUISE_TEXT } from '@/contenu/etatSession'

import { cohortKey } from '@/atelier/figureReadPlan'
import { cahierSources as sourcesDesFigures } from '@/cahier/figure/grammar'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FigureRepere, FigureRepereAxis } from '@/cahier/figure/repere/types'
import type { ChangementBarres } from '@/cahier/figure/barres/brouillon'
import type { ChangementCourbe } from '@/cahier/figure/courbe/brouillon'
import type { AdmittedCohort } from '@/atelier/types'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import DialoguePresentationFigure from '@/cahier/figure/DialoguePresentationFigure.vue'
import type { ChangementPresentationAxe } from '@/cahier/figure/operations'
import type { CleDimensionPresentation } from '@/cahier/figure/miseEnPageStyle'
import ChoixVariableRepere from '@/atelier/ChoixVariableRepere.vue'
import type { Territoire } from '@/payload/types'
import {
  CAHIER_TERRITOIRE_A_CHOISIR_TEXT,
  CAHIER_TERRITOIRE_CONTROLE_LABEL,
} from '@/cahier/content'

import { emptyCahier, emptyPage, type Cahier, type CahierPage } from '@/cahier/cahier'
import { CAHIER_SOURCES_ENTRY_ID } from '@/cahier/keys'
import type { Editor } from '@tiptap/core'
import type { CahierFigureSpec, FigureCell, FigureEncoding } from '@/cahier/figure/types'
import type { CahierNode } from '@/cahier/document'
import type { ElementTexteFigure } from '@/cahier/figure/elementsTexte'
import { repereDe, type ChangementCouleurs } from '@/cahier/figure/operations'
import { insererFigureDansDocument } from '@/atelier/insertionFigure'
import { cahierFragmentPage, cahierFragmentToken, decodeCahierFragment, encodeCahierFragment, withCahierPage } from '@/cahier/fragment'
import { createDeviceCahierStore, type CahierSummary } from '@/cahier/deviceStore'
import { construireSommaire, type EntreeSommaireBrute } from '@/cahier/sommaire'
import { deplacerElementParDelta, deplacerSurElement } from '@/cahier/deplacement'
import {
  AJOUTER_FIGURE_LABEL, ATELIER_LABEL, DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE,
  FIGURE_RECHERCHE_INDISPONIBLE_TEXT, FIGURE_SOURCES_CHARGEMENT_TEXT, FIGURE_VALEURS_INDISPONIBLES_TEXT, APERCU_LABEL, MODIFIER_LABEL,
  FIGURE_PRESENTATION_LABEL,
  FIGURE_REFERENCE_INDISPONIBLE_TEXT,
  FORMATS, FORMAT_BIENTOT_LABEL, FORMAT_LABEL,
  LIEN_COPIE_LABEL, MES_CAHIERS_LABEL, MES_CAHIERS_VIDE_TEXT, NOUVEAU_CAHIER_LABEL, PARTAGER_LABEL,
  REGLE_AUCUNE_PAGE_TEXT,
  SOMMAIRE_LABEL, SOURCES_LABEL, SOURCES_VIDE_TEXT, SUPPRIMER_LABEL, ANNULER_LABEL,
  detailSuppressionCahier, retirerPageLabel, supprimerCahierLabel, titreSuppressionCahier, titreSuppressionPage,
} from '@/cahier/content'
import { chargerCahierPublie, materialiserCopie, texteRaisonChargementPublie } from '@/cahier/publication'
import { composantEnregistrerDepot } from '@/cahier/chargerComposantDepot'
import ConditionsPage from '@/atelier/ConditionsPage.vue'
const ChoixOutils = import.meta.env.DEV ? defineAsyncComponent(() => import('@/atelier/ChoixOutils.vue')) : null
import { contexteEvaluationRegles } from '@/cahier/regles/visibilitePage'
import { useLecturesEnVol } from '@/atelier/useLecturesEnVol'
import { useReglesPages } from '@/cahier/regles/useReglesPages'
import type { RegleSpecData } from '@/cahier/regles/types'
import { cahierFigures, cahierMontreSources, pageFigures } from '@/cahier/cahier'
import LigneSource from '@/components/LigneSource.vue'

import SommairePages from '@/atelier/SommairePages.vue'
import SommaireTelephone from '@/atelier/SommaireTelephone.vue'
import PaginationPages from '@/atelier/PaginationPages.vue'
import IconButton from '@/atelier/IconButton.vue'
import EditableText from '@/atelier/EditableText.vue'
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
/**
 * La copie en référence (#1279) : le fichier publié relu, tant que la copie
 * n'a pas été éditée. `cahier` garde alors la forme de référence (sans
 * Pages) pour le fragment et l'appareil ; l'affichage lit le publié.
 */
const copieReference = ref<{ identite: string; cahier: Cahier } | null>(null)
const cahierAffiche = computed(() => copieReference.value?.cahier ?? cahier.value)
const pageSelectionnee = ref<string>(cahier.value.pages[0]!.id)
const mode = ref<'apercu' | 'modifier'>('modifier')
const notice = ref<string | undefined>()
const copie = ref(false)
const mesCahiers = ref<CahierSummary[]>([])
const panneauOuvert = ref(false)
const constructeurOuvert = ref(false)
const figureEditOuvert = ref(false)
const figureEditEncoding = ref<string | null>(null)
const presentationOuverte = ref(false)
const presentationDimension = ref<CleDimensionPresentation | null>(null)
const variableRepereOuvert = ref(false)
const variableRepereAxe = ref<'x' | 'y'>('y')
const suppression = ref<{ kind: 'page'; pageId: string; titre: string } | { kind: 'cahier'; id: string; titre: string; nombrePages: number } | null>(null)
const restauree = ref(false)
let cahierPropre = true
let minuteur: ReturnType<typeof setTimeout> | undefined
let minuteurCopie: ReturnType<typeof setTimeout> | undefined


const pages = computed(() => cahierAffiche.value.pages)
const pageCourante = computed(() => pages.value.find((p) => p.id === pageSelectionnee.value) ?? pages.value[0]!)
const sourcesAffichees = computed(() => pageSelectionnee.value === CAHIER_SOURCES_ENTRY_ID)
const figuresDuCahier = computed(() => cahierFigures(cahierAffiche.value))

/**
 * Règles de Page (#1631) : l'état de visibilité vit dans `useReglesPages`
 * (UNE évaluation `evaluerRegle` #1630, attente de lecture comprise) ; cette
 * vue ne fait que le consommer pour le sommaire, la pagination et l'Aperçu.
 * En « Modifier » les Pages masquées restent listées, marquées et estompées ;
 * en Aperçu elles disparaissent du sommaire (donc de la pagination, qui lit
 * le sommaire). Sans territoire : rien n'est masqué.
 */
const reglesPages = useReglesPages({
  pages: () => pages.value,
  territoire: () => territoire.value,
  contexte: () => contexteEvaluationRegles({
    reference: reference.value ?? [],
    cohorts: cohorts.value,
    discovery: discovery.value ?? [],
    territoire: territoire.value,
  }),
  lecturesEnVol: () => lecturesEnVol.cles.value,
})
const pagesMasquees = reglesPages.pagesMasquees
const pagesPourApercu = computed(() => (mode.value === 'apercu' ? reglesPages.pagesVisibles.value : pages.value))
const projectionLectureApercu = () => mode.value === 'apercu'
  ? {
      territoire: territoire.value,
      ctx: contexteEvaluationRegles({
        reference: reference.value ?? [],
        cohorts: cohorts.value,
        discovery: discovery.value ?? [],
        territoire: territoire.value,
      }),
      clesEnVol: lecturesEnVol.cles.value,
    }
  : undefined
const montreSources = computed(() => cahierMontreSources({ ...cahierAffiche.value, pages: pagesPourApercu.value }))

const entreesSommaire = computed<EntreeSommaireBrute[]>(() => {
  const base: EntreeSommaireBrute[] = pagesPourApercu.value.map((p, i) => ({
    id: p.id,
    label: p.title || DEFAULT_PAGE_TITLE,
    numero: i + 1,
    page: true,
    regleNonSatisfaite: mode.value === 'modifier' && pagesMasquees.value.has(p.id),
  }))
  if (montreSources.value) base.push({ id: CAHIER_SOURCES_ENTRY_ID, label: SOURCES_LABEL, numero: null, page: false })
  return base
})

/** La Page rendue : en Aperçu, la sélection masquée retombe sur la première Page du Format. */
const pageAffichee = computed(() => {
  if (mode.value === 'modifier') return pageCourante.value
  return pagesPourApercu.value.find((p) => p.id === pageSelectionnee.value) ?? pagesPourApercu.value[0] ?? pageCourante.value
})
const indexPageAffichee = computed(() => (mode.value === 'apercu'
  ? Math.max(1, pagesPourApercu.value.findIndex((p) => p.id === pageAffichee.value.id) + 1)
  : indexPageCourante.value))
const totalPagesAffichees = computed(() => (mode.value === 'apercu' ? pagesPourApercu.value.length : pages.value.length))
const regleTextePageAffichee = computed(() => (mode.value === 'modifier' ? reglesPages.regleTexte(pageAffichee.value) : null))

function appliquerReglePage(regle: RegleSpecData | undefined): void {
  const pageId = pageCourante.value.id
  modifierCahier((c) => ({
    ...c,
    pages: c.pages.map((p) => {
      if (p.id !== pageId) return p
      if (regle) return { ...p, regle }
      const copie = { ...p }
      delete copie.regle
      return copie
    }),
  }))
  void assurerDonneesFigures()
}
/** Le contexte du wrapper « Conditions de la Page » (`ConditionsPage.vue`, revue #1636). */
provide('reglePageCourante', pageCourante)
provide('appliquerReglePage', appliquerReglePage)
const sommaire = computed(() => construireSommaire(entreesSommaire.value, pageSelectionnee.value))
const entreePrecedente = computed(() => sommaire.value.precedente)
const entreeSuivante = computed(() => sommaire.value.suivante)

function choisirPage(id: string): void {
  pageSelectionnee.value = id
  void nextTick(() => {
    const el = document.getElementById(id === CAHIER_SOURCES_ENTRY_ID ? 'atelier-sources-titre' : `page-titre-${id}`)
    ;(el as HTMLElement | null)?.focus?.()
  })
}

/**
 * La première édition d'une copie en référence la matérialise (#1279) : le
 * contenu plein du fichier publié remplace la référence, sous un id propre.
 * Synchrone — le fichier est déjà relu, gardé dans `copieReference`.
 */
function materialiserSiReference(): void {
  const copie = copieReference.value
  if (!copie) return
  const materiel = materialiserCopie(cahier.value, copie.cahier)
  copieReference.value = null
  cahier.value = materiel
}

/**
 * L'unique porte de modification du Cahier courant (#1279, revue ronde 1) :
 * une copie en référence se matérialise avant toute édition, puis seulement
 * le mutateur s'applique — au Cahier concret. Tout mutateur de contenu
 * passe par ici ; l'oublier n'est plus possible par construction. Seuls les
 * chemins de vie (restauration, adoption, nouveau cahier, suppression du
 * fichier de l'appareil) affectent `cahier` hors de cette porte.
 */
function modifierCahier(mutateur: (cahier: Cahier) => Cahier): Cahier {
  materialiserSiReference()
  cahier.value = mutateur(cahier.value)
  return cahier.value
}

function premierePageAffichee(): string {
  return cahierAffiche.value.pages[0]?.id ?? ''
}

/**
 * Adopte un Cahier chargé (fragment, appareil) : plein, il devient le cahier
 * courant ; en référence, son fichier publié est relu et gardé à côté. Un
 * fichier illisible ou mensonger est nommé, jamais demi-adopté.
 */
async function adopterCahierOuReference(charge: Cahier): Promise<boolean> {
  if (!charge.reference) {
    copieReference.value = null
    cahier.value = charge
    return true
  }
  const lu = await chargerCahierPublie(charge.reference.identite)
  if (detruit) return false
  if (!lu.ok) {
    notice.value = texteRaisonChargementPublie(lu.raison)
    return false
  }
  copieReference.value = { identite: charge.reference.identite, cahier: lu.cahier }
  cahier.value = charge
  mode.value = 'apercu'
  return true
}

function choisirMode(nouveau: 'apercu' | 'modifier'): void {
  if (nouveau === 'modifier') modifierCahier((c) => c)
  mode.value = nouveau
}

/** Le Cahier concret à écrire dans le dépôt : la copie est d'abord matérialisée. */
function preparerEnregistrementDepot(): Cahier {
  return modifierCahier((c) => c)
}

function titrerCahier(titre: string) { modifierCahier((c) => ({ ...c, title: titre || DEFAULT_CAHIER_TITLE })) }
function titrerPage(id: string, titre: string) { modifierCahier((c) => ({ ...c, pages: c.pages.map((p) => p.id === id ? { ...p, title: titre || DEFAULT_PAGE_TITLE } : p) })) }

function ajouterPage() {
  const page = emptyPage()
  modifierCahier((c) => {
    const idx = Math.max(0, c.pages.findIndex((p) => p.id === pageSelectionnee.value))
    const next = [...c.pages]
    next.splice(idx + 1, 0, page)
    return { ...c, pages: next }
  })
  choisirPage(page.id)
}

function deplacerPage(pageId: string, delta: -1 | 1) {
  modifierCahier((c) => {
    const index = c.pages.findIndex((p) => p.id === pageId)
    if (index < 0) return c
    const next = deplacerElementParDelta(c.pages, index, delta)
    return next === c.pages ? c : { ...c, pages: [...next] }
  })
}
function deplacerVers(sourceId: string, cibleId: string) {
  modifierCahier((c) => {
    const source = c.pages.findIndex((p) => p.id === sourceId)
    const cible = c.pages.findIndex((p) => p.id === cibleId)
    if (source < 0 || cible < 0) return c
    const next = deplacerSurElement(c.pages, source, cible)
    return next === c.pages ? c : { ...c, pages: [...next] }
  })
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
    let selectionSuivante: string | null = null
    modifierCahier((c) => {
      const idx = c.pages.findIndex((p) => p.id === id)
      const next = c.pages.filter((p) => p.id !== id)
      selectionSuivante = next[Math.max(0, idx - 1)]!.id
      return { ...c, pages: next }
    })
    if (pageSelectionnee.value === id && selectionSuivante) pageSelectionnee.value = selectionSuivante
  } else {
    store.remove(suppression.value.id)
    rafraichirMesCahiers()
    if (cahier.value.id === suppression.value.id) { copieReference.value = null; cahier.value = emptyCahier(); pageSelectionnee.value = cahier.value.pages[0]!.id }
  }
  suppression.value = null
}

function surDocumentChange(doc: any) {
  const pageId = pageCourante.value.id
  modifierCahier((c) => ({ ...c, pages: c.pages.map((p) => p.id === pageId ? { ...p, document: doc } : p) }))
}

/* ----------------------------------------------------------- figure data */

const chargerReferenceInjete = async (): Promise<Territoire[]> =>
  territoiresDepuisReference(await chargerReferenceV2())
const sessionDonnees = etatSession()
const miseAJourRequise = computed(() => sessionDonnees.value.miseAJourRequise)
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
  modifierCahier((c) => ({ ...c, territoire: { type: t.type, id: t.territoire, nom: t.nom }, comparaison: { etat: 'defaut' } }))
}
function ouvrirTerritoireDialog() {
  void chargerLaReference()
}
function effacerTerritoire() {
  modifierCahier((c) => ({ ...c, territoire: null, comparaison: { etat: 'defaut' } }))
}

// Aucun groupe de comparaison de Page dans l'Atelier (#1465) : chaque Figure
// lit la cohorte entière à son niveau, restreinte par son propre Filtre de
// population. Le champ `comparaison` de l'enveloppe du Cahier reste lu et
// réinitialisé (compatibilité des Cahiers stockés), mais ne nourrit plus rien.
const indexPageCourante = computed(() => Math.max(0, pages.value.findIndex((page) => page.id === pageCourante.value.id) + 1))

const territoireNiveau = computed(() => territoire.value?.type ?? null)
const discovery = ref<FigureDiscoveryResource[] | null>(null)
const catalogueChargement = ref(false)
const catalogueErreur = ref<string | null>(null)
const cohorts = ref<AdmittedCohort[]>([])
/**
 * Le suivi des lectures critiques en vol (« en attente » ≠ absente, revue
 * r3/r4) : une Page dont la Règle lit une Cellule en vol n'est jamais
 * masquée ; lecture terminée — même en échec — elle est évaluée.
 */
const lecturesEnVol = useLecturesEnVol()
const lecturesEnChargement = ref(false)
const erreurLectures = ref<string | null>(null)
/**
 * L'état des lectures de brouillon (panneau des Conditions, revue round 10) :
 * PROPRE au panneau — jamais le chargement ni l'erreur de la Page, qu'une
 * lecture de brouillon ne doit ni poser, ni effacer, ni terminer.
 */
const lecturesBrouillonEnChargement = ref(false)
const erreurLecturesBrouillon = ref<string | null>(null)
/**
 * Une voie de l'orchestration de lecture partagée (`lancerLectures`) : son
 * contrôleur d'annulation et sa séquence de fraîcheur. La voie critique
 * (page visible + Règles stockées) et la voie brouillon ne se périment jamais
 * mutuellement.
 */
interface VoieLecture { controleur: AbortController | null; sequence: number }
const voieCritique: VoieLecture = { controleur: null, sequence: 0 }
const voieBrouillon: VoieLecture = { controleur: null, sequence: 0 }
let signatureFigureEnCours = ''
let signatureFigurePrete = ''
let detruit = false

const figureEditable = computed(() => mode.value === 'modifier')

provide('cahierTerritoire', territoire)


provide('cahierFigureContext', { reference, cohorts, discovery, loading: lecturesEnChargement, erreur: erreurLectures, editable: figureEditable, demanderLectures: demanderLecturesComplementaires, loadingBrouillon: lecturesBrouillonEnChargement, erreurBrouillon: erreurLecturesBrouillon })

async function chargerLaReference(): Promise<void> {
  if (reference.value || referenceErreur.value) return
  try { const r = await chargerReferenceInjete(); if (detruit) return; reference.value = r } catch { if (!detruit) referenceErreur.value = FIGURE_REFERENCE_INDISPONIBLE_TEXT }
}

async function chargerCatalogue(): Promise<void> {
  if (catalogueChargement.value) return
  catalogueChargement.value = true
  catalogueErreur.value = null
  try { const d = decouverteDepuisCatalogue(await chargerCatalogueV2()); if (detruit) return; discovery.value = d }
  catch { if (detruit) return; catalogueErreur.value = FIGURE_RECHERCHE_INDISPONIBLE_TEXT }
  finally { if (!detruit) catalogueChargement.value = false }
  if (!detruit && discovery.value) void assurerDonneesFigures()
}


function fusionnerCohorts(nouveaux: readonly AdmittedCohort[]): void {
  const merged = [...cohorts.value]
  for (const c of nouveaux) {
    const k = cohortKey(c.cell, c.level)
    const idx = merged.findIndex((m) => cohortKey(m.cell, m.level) === k)
    if (idx >= 0) merged[idx] = c; else merged.push(c)
  }
  cohorts.value = merged
}

/**
 * L'orchestration UNIQUE des lectures acquises (revue round 10) : annulation
 * de la voie, garde de séquence, fusion des cohortes — et, pour la voie
 * critique seulement, le jeton du suivi en vol (`useLecturesEnVol`) dont la
 * clôture rend les Pages à l'évaluation. `lireFigures` et les lectures de
 * brouillon passent par ici ; aucun des deux ne garde sa propre copie.
 * Retourne l'issue pour que chaque appelant pose SON chargement/erreur.
 */
async function lancerLectures(
  voie: VoieLecture,
  manquantes: readonly CelluleRefRead[],
  suivreEnVol: boolean,
): Promise<'appliquee' | 'echec' | 'perimee'> {
  voie.controleur?.abort()
  const controleur = new AbortController()
  voie.controleur = controleur
  const sequence = ++voie.sequence
  const jetonVol = suivreEnVol ? lecturesEnVol.debuter(manquantes) : null
  try {
    const nouveaux = await acquireCelluleRefs(manquantes, { signal: controleur.signal })
    if (detruit || sequence !== voie.sequence) return 'perimee'
    fusionnerCohorts(nouveaux)
    return 'appliquee'
  } catch {
    if (detruit || sequence !== voie.sequence || controleur.signal.aborted) return 'perimee'
    return 'echec'
  } finally {
    if (!detruit && sequence === voie.sequence && jetonVol) {
      // Lecture terminée — réussie ou en échec : plus rien en attente, les
      // Pages sont évaluées sur les données (ou leur absence) désormais là.
      lecturesEnVol.terminer(jetonVol)
    }
  }
}

/**
 * Lectures complémentaires des brouillons (revues rounds 9–10) : les Cellules
 * des Conditions pas encore stockées (panneau des Conditions de la Page)
 * entrent dans le MÊME plan critique (`planifierLecturesCritiques`, lectures
 * supplémentaires dédupliquées contre les cohortes acquises) et la même
 * orchestration (`lancerLectures`, voie brouillon) — aucun second chemin.
 * Leur chargement/erreur sont ceux du panneau seulement
 * (`lecturesBrouillonEnChargement` / `erreurLecturesBrouillon`) : jamais
 * l'état de chargement ni d'erreur de la Page. Seuls les manques demandés
 * ici sont lus (les critiques de la page relèvent de `lireFigures`).
 */
async function demanderLecturesComplementaires(reads: readonly CelluleRefRead[]): Promise<void> {
  if (!reads.length || detruit) return
  // La référence ne charge à la demande que si rien d'autre ne l'a fait
  // (Cahier sans Figure ni Règle stockée) : même chargeur que la vue.
  if (!reference.value) await chargerLaReference()
  if (!discovery.value) await chargerCatalogue()
  if (detruit || !reference.value || !discovery.value) return
  const { missing } = planifierLecturesCritiques(
    pages.value, pageCourante.value?.id ?? null, cohorts.value,
    territoireNiveau.value, discovery.value, reads,
  )
  const clesDemandees = new Set(reads.map((r) => cohortKey(r.cell, r.level)))
  const aLire = missing.filter((r) => clesDemandees.has(cohortKey(r.cell, r.level)))
  if (!aLire.length) return
  lecturesBrouillonEnChargement.value = true
  erreurLecturesBrouillon.value = null
  const issue = await lancerLectures(voieBrouillon, aLire, false)
  if (issue === 'perimee') return
  lecturesBrouillonEnChargement.value = false
  if (issue === 'echec') erreurLecturesBrouillon.value = FIGURE_VALEURS_INDISPONIBLES_TEXT
}

/**
 * La page visible est dessinée ; les Cellules manquantes des autres pages
 * partent en précharge dans le cache de l'acquisition partagée (#1544).
 * Silencieuse par construction : un échec de précharge ne se voit que quand
 * une page réclame vraiment cette lecture.
 */
function prefetcherAutresPages(pageVisibleId: string): void {
  if (detruit || !discovery.value) return
  const niveau = territoireNiveau.value
  const discoveryCourante = discovery.value
  const projection = projectionLectureApercu()
  const autres = pages.value
    .filter((page) => page.id !== pageVisibleId)
    .flatMap((page) => planifierLecturesPage(page, cohorts.value, niveau, discoveryCourante, projection).missing)
  if (!autres.length) return
  void prefetchCelluleRefs(autres)
}

async function lireFigures(): Promise<void> {
  if (!figuresDuCahier.value.length && !pages.value.some((p) => p.regle || lecturesChoixPage(p).length > 0)) {
    voieCritique.controleur?.abort()
    voieCritique.controleur = null
    signatureFigureEnCours = ''
    signatureFigurePrete = ''
    voieCritique.sequence += 1
    cohorts.value = []
    lecturesEnVol.reinitialiser()
    erreurLectures.value = null
    lecturesEnChargement.value = false
    return
  }
  if (!reference.value || !discovery.value) return
  const page = pageCourante.value
  if (!page) return
  // Le niveau fait partie de l'identité de lecture : changer de territoire relit les Cellules à son niveau.
  // La signature couvre aussi les lectures des Règles de toutes les Pages :
  // elles partent en critique avec la page visible (un seul plan, revue r3).
  const niveau = territoireNiveau.value
  const lecturesRegles = pages.value.flatMap((p) => [...lecturesReglePage(p), ...lecturesChoixPage(p)])
  const signature = JSON.stringify([page.id, pageFiguresDuCahier(page.id), lecturesRegles, niveau, mode.value, Array.from(lecturesEnVol.cles.value).sort(), cohorts.value.map((c) => c.key).sort()])
  if (signature === signatureFigureEnCours) return
  // Un seul plan critique : Figures de la page visible + Conditions de toutes
  // les Pages (#1327, #1544, #1631 revue r3) — l'échec n'y marque rien comme
  // fait, la tentative suivante replanifie les mêmes manques.
  const projection = projectionLectureApercu()
  const { missing } = planifierLecturesCritiques(pages.value, page.id, cohorts.value, niveau, discovery.value, [], projection)
  if (signature === signatureFigurePrete && missing.length === 0 && !erreurLectures.value) {
    void prefetcherAutresPages(page.id)
    return
  }
  if (missing.length === 0) {
    voieCritique.controleur?.abort()
    voieCritique.controleur = null
    voieCritique.sequence += 1
    signatureFigureEnCours = ''
    signatureFigurePrete = signature
    lecturesEnVol.reinitialiser()
    erreurLectures.value = null
    lecturesEnChargement.value = false
    void prefetcherAutresPages(page.id)
    return
  }
  signatureFigureEnCours = signature
  signatureFigurePrete = ''
  lecturesEnChargement.value = true
  erreurLectures.value = null
  // Orchestration partagée (`lancerLectures`, voie critique) : jeton en vol,
  // garde de séquence et fusion y vivent une fois ; ici ne restent que la
  // signature du plan et l'état de chargement/erreur de la Page.
  const issue = await lancerLectures(voieCritique, missing, true)
  if (issue === 'perimee') return
  lecturesEnChargement.value = false
  if (issue === 'echec') {
    signatureFigureEnCours = ''
    signatureFigurePrete = ''
    // keep existing cohorts on partial failure
    erreurLectures.value = FIGURE_VALEURS_INDISPONIBLES_TEXT
    return
  }
  signatureFigureEnCours = ''
  signatureFigurePrete = signature
  // Dessine la page visible avant de commencer la précharge des autres pages.
  await nextTick()
  if (detruit || signatureFigurePrete !== signature) return
  prefetcherAutresPages(page.id)
}

function pageFiguresDuCahier(pageId: string): CahierFigureSpec[] {
  const page = pages.value.find((p) => p.id === pageId)
  return page ? (pageFigures(page) as CahierFigureSpec[]) : []
}

async function assurerDonneesFigures(): Promise<void> {
  if (detruit) return
  if (!figuresDuCahier.value.length && !pages.value.some((p) => p.regle || lecturesChoixPage(p).length > 0)) { await lireFigures(); return }
  if (!reference.value) await chargerLaReference()
  if (detruit) return
  if (!discovery.value) await chargerCatalogue()
  if (detruit) return
  await lireFigures()

}

const signatureFigures = computed(() => JSON.stringify([figuresDuCahier.value, pages.value.map((p) => p.regle ?? null)]))
watch([signatureFigures, pageSelectionnee, territoireNiveau, () => territoire.value?.territoire], () => { void assurerDonneesFigures() })

const sourcesCahier = computed(() => sourcesDesFigures(pagesPourApercu.value.flatMap(pageFigures), cohorts.value as any, (discovery.value ?? []) as any))

/* -------------------------------------------------------- figure builder */

type EditorHandle = {
  insertFigure: (spec: CahierFigureSpec, options?: { nue?: boolean }) => void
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
function enregistrerFigure(spec: CahierFigureSpec, options?: { nue?: boolean }) {
  const page = pageCourante.value
  if (editorRef.value && mode.value === 'modifier') {
    editorRef.value.insertFigure(spec, options)
  } else {
    surDocumentChange(insererFigureDansDocument(page.document, spec, options))
  }
  constructeurOuvert.value = false
}
function appliquerFigure(spec: CahierFigureSpec) {
  editorRef.value?.toolbarActions.applyFigureSpec(spec)
  figureEditOuvert.value = false
  figureEditEncoding.value = null
}

/** Le nœud vivant de la Figure sélectionnée : l'aperçu et les éléments du dialogue Présentation (#1608). */
const figurePresentationNode = computed<CahierNode | null>(() => {
  const state = editorRef.value?.toolbarState as { figureNode?: CahierNode | null } | undefined
  return state?.figureNode ?? null
})
function ouvrirPresentation(dimension?: CleDimensionPresentation | null) {
  if (!figurePresentationNode.value) return
  presentationDimension.value = dimension ?? null
  presentationOuverte.value = true
  if (!discovery.value) void chargerCatalogue()
  void chargerLaReference()
}
watch(figurePresentationNode, (node) => {
  if (presentationOuverte.value && !node) presentationOuverte.value = false
})
/**
 * « Choisir une variable… » d'un repère (#1369 r18) : le dialogue dédié à une
 * seule Cellule (mode variable du dialogue de données) — la Couleur de la
 * figure n'est jamais touchée, seul le repère reçoit la Cellule.
 */
function ouvrirChoixVariableRepere(axe: 'x' | 'y') {
  variableRepereAxe.value = axe
  variableRepereOuvert.value = true
  if (!discovery.value) void chargerCatalogue()
  void chargerLaReference()
}
const initialeVariableRepere = computed<FigureCell | null>(() => {
  const spec = editorRef.value?.toolbarState?.figureSpec as CahierFigureSpec | undefined
  if (!spec) return null
  const slot = repereDe(spec, variableRepereAxe.value)
  return slot && 'cellule' in slot ? slot.cellule : null
})
function appliquerVariableRepere(cellule: FigureCell) {
  const axe = variableRepereAxe.value
  variableRepereOuvert.value = false
  const courant = editorRef.value?.toolbarState?.figureSpec as CahierFigureSpec | undefined
  const slot = courant ? repereDe(courant, axe) : undefined
  editorRef.value?.toolbarActions.setFigureRepere(axe, {
    cellule,
    ...(slot?.label ? { label: slot.label } : {}),
    axis: axe,
  })
}

/* ----------------------------------------------------------- persistence */

/**
 * Un seul écrivain du fragment, et le plus récent l'emporte (#1548) : une
 * écriture dépassée pendant sa compression ne remplace jamais le fragment.
 */
let sequenceFragment = 0

async function ecrireFragment(): Promise<void> {
  const sequence = ++sequenceFragment
  try {
    const hash = withCahierPage(await encodeCahierFragment(cahier.value), pageSelectionnee.value || null)
    if (detruit || sequence !== sequenceFragment) return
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
async function nouveauCahier() { await flush(); copieReference.value = null; cahier.value = emptyCahier(); pageSelectionnee.value = cahier.value.pages[0]!.id; panneauOuvert.value = false; notice.value = undefined; await ecrireFragment() }
async function ouvrirCahier(id: string) {
  await flush()
  const charge = store.load(id)
  if (!charge) { notice.value = 'Ce cahier est introuvable sur cet appareil.'; rafraichirMesCahiers(); return }
  // Une copie en référence relit son fichier publié avant de s'afficher (#1279).
  notice.value = undefined
  if (!(await adopterCahierOuReference(charge))) { rafraichirMesCahiers(); return }
  pageSelectionnee.value = premierePageAffichee()
  panneauOuvert.value = false
  await ecrireFragment()
  void assurerDonneesFigures()
}
function demanderSuppressionCahier(entree: CahierSummary) {
  const charge = store.load(entree.id)
  const nombrePages = charge?.id === cahier.value.id && copieReference.value
    ? copieReference.value.cahier.pages.length
    : charge?.pages.length ?? 0
  suppression.value = { kind: 'cahier', id: entree.id, titre: entree.title || DEFAULT_CAHIER_TITLE, nombrePages }
}

/* ----------------------------------------------------------- restoration */

async function restaurer() {
  const hash = route.hash
  const queryC = typeof route.query.c === 'string' ? route.query.c : null
  let charge: Cahier
  let pageDemandee: string | null = null
  if (cahierFragmentToken(hash)) {
    const decoded = await decodeCahierFragment(hash)
    if (detruit) return
    charge = decoded.cahier
    notice.value = decoded.notice
    pageDemandee = cahierFragmentPage(hash)
  } else if (queryC) {
    const decoded = await decodeCahierFragment(`#c=${queryC}`)
    if (detruit) return
    charge = decoded.cahier
    notice.value = (decoded.notice ? decoded.notice + ' ' : '') + "Chargé depuis un ancien lien."
    await router.replace({ path: route.path, hash: route.hash, query: {} })
    if (detruit) return
  } else {
    rafraichirMesCahiers()
    const recent = mesCahiers.value[0]
    charge = (recent ? store.load(recent.id) : null) ?? emptyCahier()
  }
  // Une copie en référence relit son fichier publié avant tout affichage (#1279) ;
  // s'il est illisible, l'erreur est nommée et un cahier neuf s'ouvre.
  // Le cas plain s'adopte dans le même tick que le drapeau `restauree` (plus
  // bas) : un `await` ici laisserait le watcher de persistance passer avant.
  let adopte: boolean
  if (!charge.reference) {
    copieReference.value = null
    cahier.value = charge
    adopte = true
  } else {
    adopte = await adopterCahierOuReference(charge)
  }
  if (!adopte) {
    if (detruit) return
    copieReference.value = null
    cahier.value = emptyCahier()
    pageSelectionnee.value = cahier.value.pages[0]!.id
  } else {
    const affiche = cahierAffiche.value
    if (pageDemandee && (affiche.pages.some((pg) => pg.id === pageDemandee) || (pageDemandee === CAHIER_SOURCES_ENTRY_ID && cahierMontreSources(affiche)))) {
      pageSelectionnee.value = pageDemandee
    } else {
      pageSelectionnee.value = premierePageAffichee()
    }
  }
  if (detruit) return
  restauree.value = true
  rafraichirMesCahiers()
  void chargerCatalogue()
  void assurerDonneesFigures()
}

onMounted(() => { void restaurer(); window.addEventListener('pagehide', surPagehide); document.addEventListener('visibilitychange', surVisibilite) })
onBeforeUnmount(() => { detruit = true; voieCritique.controleur?.abort(); voieBrouillon.controleur?.abort(); window.removeEventListener('pagehide', surPagehide); document.removeEventListener('visibilitychange', surVisibilite); clearTimeout(minuteur); clearTimeout(minuteurCopie) })
onBeforeRouteLeave(async () => { await flush() })
</script>

<template>
  <article class="atelier editorial-page cahier presentation-editorial cahier--sans-grille" :style="EDITORIAL_PAGE_ROLES">
    <EnTeteEditorial :fil="filAriane">
      <template #titre>
        <EditableText id="atelier-titre" class="atelier-cahier-titre" tag="h1" label="Titre du cahier" :model-value="cahier.title" @commit="titrerCahier" />
      </template>
      <template #actions>
        <component :is="composantEnregistrerDepot" v-if="composantEnregistrerDepot" :preparer="preparerEnregistrementDepot" @notice="(texte: string) => (notice = texte)" />
        <button type="button" class="entete-lien atelier-partager" @click="partager"><span aria-live="polite">{{ copie ? LIEN_COPIE_LABEL : PARTAGER_LABEL }}</span></button>
        <button type="button" class="entete-lien atelier-mes-cahiers-bouton" @click="basculerPanneau">{{ MES_CAHIERS_LABEL }}</button>
      </template>
    </EnTeteEditorial>
    <div class="atelier-corps">
      <div class="atelier-wrap">
        <p v-if="miseAJourRequise" class="atelier-notice" role="status">{{ MISE_A_JOUR_REQUISE_TEXT }}</p>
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
            <button type="button" class="atelier-format__choix" :class="{ 'atelier-format__choix--actif': mode === 'apercu' }" :aria-pressed="mode === 'apercu'" @click="choisirMode('apercu')">{{ APERCU_LABEL }}</button>
            <button type="button" class="atelier-format__choix" :class="{ 'atelier-format__choix--actif': mode === 'modifier' }" :aria-pressed="mode === 'modifier'" @click="choisirMode('modifier')">{{ MODIFIER_LABEL }}</button>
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
                :line-height="editorRef!.toolbarState.lineHeight"
                :line-height-mixed="editorRef!.toolbarState.lineHeightMixed"
                :text-align="editorRef!.toolbarState.textAlign"
                :is-figure="editorRef!.toolbarState.isFigure"
                :figure-attrs="editorRef!.toolbarState.figureAttrs"
                :figure-mark-color="editorRef!.toolbarState.figureMarkColor"
                :figure-categories="editorRef!.toolbarState.figureCategories"
                :figure-colour-type="editorRef!.toolbarState.figureColourType"
                :figure-bars-axis="editorRef!.toolbarState.figureBarsAxis"
                :figure-courbe-axis="editorRef!.toolbarState.figureCourbeAxis"
                :figure-y-axis="editorRef!.toolbarState.figureYAxis"
                :figure-x-axis="editorRef!.toolbarState.figureXAxis"
                :figure-discovery="discovery ?? []"
                :figure-reference="editorRef!.toolbarState.figureReference ?? []"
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
                @set-font-size="(v: number) => editorRef!.toolbarActions.setFontSize(v)"
                @set-font-family="(v: string | null) => editorRef!.toolbarActions.setFontFamily(v)"
                @set-line-height="(v: string | null) => editorRef!.toolbarActions.setLineHeight(v)"
                @set-text-align="(v: string) => editorRef!.toolbarActions.setTextAlign(v)"
                @remove-figure-encoding="(enc: FigureEncoding) => editorRef!.toolbarActions.removeFigureEncoding(enc)"
                @remove-figure-filter="() => editorRef!.toolbarActions.removeFigureFilter()"
                @edit-figure="(enc: any) => ouvrirEditeurFigure(enc)"
                @remove-figure="() => editorRef!.toolbarActions.removeFigure()"
                @duplicate-figure="() => editorRef!.toolbarActions.duplicateFigure()"
                @open-presentation="(dimension?: CleDimensionPresentation) => ouvrirPresentation(dimension)"
                @set-figure-mark-color="(v: string | null) => editorRef!.toolbarActions.setFigureMarkColor(v)"
                @set-figure-colours="(v: ChangementCouleurs) => editorRef!.toolbarActions.setFigureColours(v)"
                @set-figure-bars="(change: ChangementBarres) => editorRef!.toolbarActions.setFigureBars(change)"
                @set-figure-courbe="(change: ChangementCourbe) => editorRef!.toolbarActions.setFigureCourbe(change)"
                @set-figure-repere="(axe: FigureRepereAxis, repere: FigureRepere | null) => editorRef!.toolbarActions.setFigureRepere(axe, repere)"
                @choisir-variable-repere="(axe: FigureRepereAxis) => ouvrirChoixVariableRepere(axe)"
              >
                <template #conditions-page>
                  <ConditionsPage />
                  <component
                    :is="ChoixOutils"
                    v-if="ChoixOutils"
                    :editor="editorRef?.editor"
                    :territoire="territoire"
                    :reference="reference ?? []"
                    :cohorts="cohorts"
                    :discovery="discovery ?? []"
                    :demander-lectures="demanderLecturesComplementaires"
                    :erreur-lecture="erreurLecturesBrouillon"
                  />
                </template>
              </EditorToolbar>
            </div>
          </aside>

          <div class="cahier-main">
            <div class="cahier-pages">
              <PresentationPage
                v-if="!sourcesAffichees && !(mode === 'apercu' && pagesPourApercu.length === 0)"
                :key="pageAffichee.id"
                :page="pageAffichee"
                :index="indexPageAffichee"
                :total-pages="totalPagesAffichees"
                :reference="reference ?? []"
                :cohorts="cohorts"
                :discovery="discovery ?? []"
                :loading="lecturesEnChargement"
                :erreur="erreurLectures"
                :territoire="territoire"
                :mode="mode"
                :regle-texte="regleTextePageAffichee"
                :estompee="mode === 'modifier' && pagesMasquees.has(pageAffichee.id)"
                :cles-en-vol="lecturesEnVol.cles.value"
              >
                <template #titre>
                  <EditableText :id="`page-titre-${pageAffichee.id}`" class="atelier-page-titre editorial-page-title" tag="h2" :label="'Titre de la page'" :model-value="pageAffichee.title" @commit="titrerPage(pageAffichee.id, $event)" />
                </template>
                <template v-if="mode === 'modifier'" #territoire>
                  <BoutonTerritoire
                    :nom="territoire?.nom ?? null"
                    :libelle-vide="CAHIER_TERRITOIRE_A_CHOISIR_TEXT"
                    :label-accessible="territoire ? `${CAHIER_TERRITOIRE_CONTROLE_LABEL} : ${territoire.nom}` : CAHIER_TERRITOIRE_A_CHOISIR_TEXT"
                    :territoires="reference ?? []"
                    :actif="territoire?.territoire ?? null"
                    @ouvrir="ouvrirTerritoireDialog"
                    @choisir="choisirTerritoire"
                    @retirer="effacerTerritoire"
                  />
                </template>
                <template #actions>
                  <div class="atelier-page__actions">
                    <IconButton :icon="Trash2" :label="retirerPageLabel(pageAffichee.title || DEFAULT_PAGE_TITLE)" :disabled="pages.length === 1" @click="demanderSuppressionPage(pageAffichee)" />
                  </div>
                </template>
                <template v-if="mode === 'modifier'" #corps>
                  <DocumentEditor
                    ref="editorRef"
                    :model-value="pageCourante.document"
                    :editable="true"
                    @update:model-value="surDocumentChange"
                    @insert-figure-request="ouvrirConstructeur"
                    @edit-figure-request="(enc: any) => ouvrirEditeurFigure(enc)"
                    @choisir-variable-repere-request="(axe: FigureRepereAxis) => ouvrirChoixVariableRepere(axe)"
                    @presentation-request="ouvrirPresentation"
                  >
                    <template #conditions-page>
                      <ConditionsPage />
                    </template>
                  </DocumentEditor>
                </template>
                <template #pagination>
                  <PaginationPages :precedente="entreePrecedente" :suivante="entreeSuivante" @selectionner="choisirPage" />
                </template>
              </PresentationPage>

              <section v-else-if="mode === 'apercu' && pagesPourApercu.length === 0" class="atelier-page editorial-sheet">
                <p class="atelier-page__regle-vide">{{ REGLE_AUCUNE_PAGE_TEXT }}</p>
                <PaginationPages :precedente="entreePrecedente" :suivante="entreeSuivante" @selectionner="choisirPage" />
              </section>

              <section v-else :id="CAHIER_SOURCES_ENTRY_ID" class="atelier-page atelier-sources editorial-sheet" aria-labelledby="atelier-sources-titre">
                <header class="page-heading editorial-rule">
                  <h2 id="atelier-sources-titre" class="atelier-page-titre editorial-page-title" tabindex="-1">{{ SOURCES_LABEL }}</h2>
                </header>
                <p v-if="sourcesCahier.length === 0" class="atelier-sources__vide" :role="erreurLectures ? 'alert' : undefined">
                  {{ erreurLectures ?? (lecturesEnChargement ? FIGURE_SOURCES_CHARGEMENT_TEXT : SOURCES_VIDE_TEXT) }}
                </p>
                <ul v-else class="atelier-sources__liste">
                  <li v-for="(source, index) in sourcesCahier" :key="`${source.sourceId}-${source.vintageId ?? ''}-${source.version ?? ''}-${index}`">
                    <LigneSource :source="source" />
                  </li>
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

    <CahierDialog
      v-if="presentationOuverte && figurePresentationNode"
      class="atelier-dialog-figure"
      :open="presentationOuverte"
      :title="FIGURE_PRESENTATION_LABEL"
      labelled-by="atelier-presentation-titre"
      @close="presentationOuverte = false"
    >
      <DialoguePresentationFigure
        :open="presentationOuverte"
        :figure-node="figurePresentationNode"
        :reference="reference ?? []"
        :cohorts="cohorts"
        :discovery="discovery ?? []"
        :loading="lecturesEnChargement"
        :erreur="erreurLectures"
        :territoire="territoire"
        :figure-mark-color="editorRef?.toolbarState?.figureMarkColor"
        :figure-categories="editorRef?.toolbarState?.figureCategories"
        :figure-colour-type="editorRef?.toolbarState?.figureColourType"
        :figure-colour-domain="editorRef?.toolbarState?.figureColourDomain"
        :dimension-initiale="presentationDimension"
        @set-figure-mark-color="(v: string | null) => editorRef?.toolbarActions.setFigureMarkColor(v)"
        @set-figure-category-color="(key: string, v: string | null) => editorRef?.toolbarActions.setFigureCategoryColor(key, v)"
        @set-figure-colours="(v: ChangementCouleurs) => editorRef?.toolbarActions.setFigureColours(v)"
        @set-text-element="(elements: readonly ElementTexteFigure[], present: boolean) => editorRef?.toolbarActions.setFigureTextElement(elements, present)"
        @set-display="(key: 'points' | 'names', value: boolean) => editorRef?.toolbarActions.setFigureDisplay(key, value)"
        @set-figure-attr="(name: string, value: unknown) => editorRef?.toolbarActions.setFigureAttr(name, value)"
        @set-figure-spacing="(value: unknown) => editorRef?.toolbarActions.setFigureSpacing(value)"
        @set-figure-bars="(change: ChangementBarres) => editorRef?.toolbarActions.setFigureBars(change)"
        @set-figure-courbe="(change: ChangementCourbe) => editorRef?.toolbarActions.setFigureCourbe(change)"
        @set-axis-presentation="(axe: 'x' | 'y', change: ChangementPresentationAxe) => editorRef?.toolbarActions.setFigureAxisPresentation(axe, change)"
        @set-category-label="(axe: 'x' | 'y', cle: string, libelle: string | null) => editorRef?.toolbarActions.setFigureCategoryLabel(axe, cle, libelle)"
        @reset="() => editorRef?.toolbarActions.reinitialiserPresentation()"
        @close="presentationOuverte = false"
      />
    </CahierDialog>

    <ChoixVariableRepere
      v-if="variableRepereOuvert"
      :open="variableRepereOuvert"
      :discovery="discovery ?? []"
      :loading="catalogueChargement"
      :error="catalogueErreur ?? referenceErreur"
      :level="((editorRef?.toolbarState?.figureSpec as CahierFigureSpec | undefined)?.rows?.level ?? 'commune')"
      :initiale="initialeVariableRepere"
      :reference="reference ?? []"
      :territoire="territoire"
      @retry="() => void chargerCatalogue()"
      @choisir="appliquerVariableRepere"
      @cancel="variableRepereOuvert = false"
    />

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
/* #1626 : la colonne flex du spine est un choix de bureau. La confiner
   au palier bureau (complémentaire exact du palier téléphone partagé de
   `cahierShell.css`, qui masque le spine sous 760 px) pour qu'aucune
   déclaration scopée ne batte le palier téléphone — c'est lui qui définit
   la mise en page téléphone, ici comme dans le Cahier de production. */
@media (min-width: 761px) {
  .atelier-spine {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 48px);
    min-height: 0;
  }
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
.atelier-page__regle-vide { margin: 0; color: var(--editorial-muted, var(--muted, #666)); }
/* La modale du choix de données porte la toile, le panneau Territoire(s) et
   l'éditeur de filtre côte à côte : elle prend la largeur bureau disponible
   (#1489 ronde 2) ; sous 760px elle reste pleine largeur (palier plus bas). */
.atelier-dialog-figure { max-width: min(1120px, 96vw); width: min(1120px, 96vw); }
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
/* L'alignement de la rangée Format vient de la feuille partagée
   `atelierPage.css` (centré sur bureau, au départ sous 760 px) : ne pas le
   redéclarer ici, un scopé battrait le palier téléphone (#1626). */
.atelier-format { display: flex; gap: 8px; flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; }
.atelier-format__groupe { display: flex; flex-wrap: nowrap; gap: 8px; flex: 0 0 auto; }
.atelier-mode-switch { display: flex; flex-wrap: nowrap; gap: 8px; flex: 0 0 auto; }
.atelier-format__choix { white-space: nowrap; }
/* #1626 : la marge à gauche du commutateur de mode pousse la rangée vers
   la droite sur bureau seulement — confinée au palier bureau, elle ne
   peut plus battre l'empilement téléphone de la feuille partagée. */
@media (min-width: 761px) {
  .atelier-mode-switch { margin-left: auto; }
}
</style>
