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

import { etatSession } from '@/donnees'
import { MISE_A_JOUR_REQUISE_TEXT } from '@/contenu/etatSession'
import { useEvaluationCahier } from '@/cahier/evaluation/useEvaluationCahier'
import { cahierSources as sourcesDesFigures } from '@/cahier/figure/grammar'
import type { FigureRepere, FigureRepereAxis } from '@/cahier/figure/repere/types'
import type { ChangementBarres } from '@/cahier/figure/barres/brouillon'
import type { ChangementCourbe } from '@/cahier/figure/courbe/brouillon'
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
import type { CahierFigureSpec, CahierFigureSpecResolu, FigureCell, FigureEncoding } from '@/cahier/figure/types'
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
  FIGURE_RETENTER_LABEL, FIGURE_SOURCES_CHARGEMENT_TEXT, APERCU_LABEL, MODIFIER_LABEL,
  FIGURE_PRESENTATION_LABEL,
  FORMATS, FORMAT_BIENTOT_LABEL, FORMAT_LABEL,
  LIEN_COPIE_LABEL, MES_CAHIERS_LABEL, MES_CAHIERS_VIDE_TEXT, NOUVEAU_CAHIER_LABEL, PARTAGER_LABEL,
  REGLE_AUCUNE_PAGE_TEXT,
  SOMMAIRE_LABEL, SOURCES_LABEL, SOURCES_VIDE_TEXT, SUPPRIMER_LABEL, ANNULER_LABEL,
  detailSuppressionCahier, retirerPageLabel, supprimerCahierLabel, titreSuppressionCahier, titreSuppressionPage,
} from '@/cahier/content'
import { chargerCahierPublie, materialiserCopie, texteRaisonChargementPublie } from '@/cahier/publication'
import { composantEnregistrerDepot } from '@/cahier/chargerComposantDepot'
import ConditionsPage from '@/atelier/ConditionsPage.vue'
import { contexteEvaluationRegles } from '@/cahier/regles/visibilitePage'
import { pagesProjeteesChoix } from '@/cahier/regles/projectionChoix'
import { useReglesPages } from '@/cahier/regles/useReglesPages'
import { useRegleModele } from '@/cahier/regles/useRegleModele'
import { REGLE_MODELE_BANDEAU_ATELIER_TEXT } from '@/cahier/content'
import type { ApplicationReglePage } from '@/cahier/regles/types'
import { cahierMontreSources, LISTE_CONDITIONS_VIDE, pageFigures, utilisationsConditionsDuCahier, type ListeConditionsCahier } from '@/cahier/cahier'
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

/**
 * L'Évaluation du Cahier (#1653, ADR-0060 §7–8) : une session par (Cahier,
 * territoire) tient chaque fait — Cellules des figures et des Règles,
 * référence, découverte — dans un état explicite, lu une fois. Cette vue ne
 * pilote plus aucun plan : elle consomme la session (contexte des figures,
 * bouton d'édition, et « en attente » unique des Règles ci-dessous).
 */
const evaluation = useEvaluationCahier({
  cahier: () => cahierAffiche.value,
  pageCritique: () => pageSelectionnee.value,
  territoire: () => {
    const t = cahierAffiche.value.territoire
    return t ? { territoire: t.id, type: t.type, nom: t.nom ?? t.id, departement: null, epci: null } : null
  },
})

/**
 * Règles de Page (#1631) : l'état de visibilité vit dans `useReglesPages`
 * (UNE évaluation `evaluerRegle` #1630, attente de lecture comprise) ; cette
 * vue ne fait que le consommer pour le sommaire, la pagination et l'Aperçu.
 * En « Modifier » les Pages masquées restent listées, marquées et estompées ;
 * en Aperçu elles disparaissent du sommaire (donc de la pagination, qui lit
 * le sommaire). Sans territoire : rien n'est masqué. En attente de
 * l'Évaluation, une Page garde sa place, marquée « Chargement… » (#1645).
 */
const reglesPages = useReglesPages({
  pages: () => pages.value,
  territoire: () => territoire.value,
  contexte: () => contexteEvaluationRegles({
    reference: evaluation.reference.value ?? [],
    cohorts: evaluation.cohorts.value,
    discovery: evaluation.discovery.value ?? [],
    territoire: territoire.value,
  }),
  conditions: () => cahierAffiche.value.conditions ?? LISTE_CONDITIONS_VIDE,
  pageEnAttente: (page) => evaluation.pageEnAttente(page),
})
const pagesMasquees = reglesPages.pagesMasquees

/**
 * Règle de Modèle (#1655) : même Évaluation, même contexte que les Pages —
 * le bandeau de l’en-tête dit seulement « pas proposé ici » ; le Modèle
 * reste éditable, Pages comprises.
 */
const regleModele = useRegleModele({
  regle: () => cahierAffiche.value.regle,
  territoire: () => territoire.value,
  contexte: () => contexteEvaluationRegles({
    reference: evaluation.reference.value ?? [],
    cohorts: evaluation.cohorts.value,
    discovery: evaluation.discovery.value ?? [],
    territoire: territoire.value,
  }),
  conditions: () => cahierAffiche.value.conditions ?? LISTE_CONDITIONS_VIDE,
  enAttente: () => evaluation.regleModeleEnAttente(),
  enEchec: () => evaluation.regleModeleEnEchec.value,
})
const pagesPourApercu = computed(() => (mode.value === 'apercu' ? reglesPages.pagesVisibles.value : pages.value))
const montreSources = computed(() => cahierMontreSources({ ...cahierAffiche.value, pages: pagesPourApercu.value }))

const entreesSommaire = computed<EntreeSommaireBrute[]>(() => {
  const base: EntreeSommaireBrute[] = pagesPourApercu.value.map((p, i) => ({
    id: p.id,
    label: p.title || DEFAULT_PAGE_TITLE,
    numero: i + 1,
    page: true,
    regleNonSatisfaite: mode.value === 'modifier' && pagesMasquees.value.has(p.id),
    enAttente: reglesPages.estEnAttente(p.id),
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

function appliquerReglePage(application: ApplicationReglePage): void {
  // Une transaction de l'éditeur (#1654 revue) : liste et Règle changent dans
  // le même pas d'annulation que le document ; la synchronisation ci-dessous
  // reporte ensuite dans le Cahier, une seule source au repos.
  if (editorRef.value?.appliquerConditionsEtRegle) {
    editorRef.value.appliquerConditionsEtRegle(application.liste, application.expression ?? null)
    return
  }
  const pageId = pageCourante.value.id
  modifierCahier((c) => ({
    ...c,
    conditions: application.liste,
    pages: c.pages.map((p) => {
      if (p.id !== pageId) return p
      if (application.expression) return { ...p, regle: application.expression }
      const copie = { ...p }
      delete copie.regle
      return copie
    }),
  }))
  // L'Évaluation dérive le nouveau plan du Cahier modifié — rien à relancer ici.
}

/**
 * Applique liste + Règle de Modèle (#1655) : même transaction que la Page —
 * la Règle de la Page courante voyage inchangée, un Ctrl+Z de l’éditeur
 * annule liste et Règle de Modèle ensemble. Sans éditeur monté (Aperçu),
 * repli direct, comme la Page.
 */
function appliquerRegleModele(application: ApplicationReglePage): void {
  if (editorRef.value?.appliquerConditionsEtRegle) {
    editorRef.value.appliquerConditionsEtRegle(
      application.liste,
      pageCourante.value.regle ?? null,
      application.expression ?? null,
    )
    return
  }
  modifierCahier((c) => {
    const next: Cahier = { ...c, conditions: application.liste }
    if (application.expression) next.regle = application.expression
    else delete next.regle
    return next
  })
}

/**
 * La synchronisation liste/Règles depuis l'éditeur (#1654 revue, #1655) :
 * appelée par `DocumentEditor` à chaque transaction qui change les
 * attributs de session (Valider, panneau, collage, annuler/rétablir) — le
 * Cahier au repos suit, un seul commit, aucun second état. Le troisième
 * argument vient seulement des contextes qui portent la Règle de Modèle.
 */
function synchroniserConditionsDepuisEditeur(liste: ListeConditionsCahier, regle: string | null, regleModeleValeur?: string | null): void {
  const pageId = pageCourante.value.id
  const actuel = cahier.value
  const regleActuelle = actuel.pages.find((p) => p.id === pageId)?.regle ?? null
  const listeActuelle = actuel.conditions ?? LISTE_CONDITIONS_VIDE
  const regleModeleActuelle = actuel.regle ?? null
  const modeleChange = regleModeleValeur !== undefined && regleModeleValeur !== regleModeleActuelle
  if (JSON.stringify(listeActuelle) === JSON.stringify(liste) && regleActuelle === regle && !modeleChange) return
  modifierCahier((c) => {
    const next: Cahier = {
      ...c,
      conditions: liste,
      pages: c.pages.map((p) => {
        if (p.id !== pageId) return p
        if (regle) return { ...p, regle }
        const copie = { ...p }
        delete copie.regle
        return copie
      }),
    }
    if (regleModeleValeur !== undefined) {
      if (regleModeleValeur) next.regle = regleModeleValeur
      else delete next.regle
    }
    return next
  })
}
/** La liste des Conditions du Cahier et ses utilisations (#1654) : le panneau dev et les éditeurs de filtre la lisent ici, une seule source. */
const conditionsCahier = computed(() => cahierAffiche.value.conditions ?? LISTE_CONDITIONS_VIDE)
const utilisationsConditions = computed(() => utilisationsConditionsDuCahier(cahierAffiche.value))
provide('conditionsCahier', conditionsCahier)
provide('utilisationsConditions', utilisationsConditions)
/** Le contexte du wrapper « S’applique si » (`ConditionsPage.vue`, revue #1636, #1655). */
provide('reglePageCourante', pageCourante)
provide('appliquerReglePage', appliquerReglePage)
provide('regleModeleCourante', computed(() => cahierAffiche.value.regle ?? null))
provide('appliquerRegleModele', appliquerRegleModele)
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

const sessionDonnees = etatSession()
const miseAJourRequise = computed(() => sessionDonnees.value.miseAJourRequise)
// Référence, découverte et cohortes sont les faits de l'Évaluation (#1653) :
// cette vue les consomme, elle ne les charge plus.
const reference = evaluation.reference
const referenceErreur = evaluation.erreurReference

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
  void evaluation.assurerMetadonnees()
}
function effacerTerritoire() {
  modifierCahier((c) => ({ ...c, territoire: null, comparaison: { etat: 'defaut' } }))
}

// Aucun groupe de comparaison de Page dans l'Atelier (#1465) : chaque Figure
// lit la cohorte entière à son niveau, restreinte par son propre Filtre de
// population. Le champ `comparaison` de l'enveloppe du Cahier reste lu et
// réinitialisé (compatibilité des Cahiers stockés), mais ne nourrit plus rien.
const indexPageCourante = computed(() => Math.max(0, pages.value.findIndex((page) => page.id === pageCourante.value.id) + 1))

const discovery = evaluation.discovery
const catalogueChargement = evaluation.catalogueEnChargement
const catalogueErreur = evaluation.erreurCatalogue
const cohorts = evaluation.cohorts
/** « En attente » de l'Évaluation (#1653) — l'unique définition, pour les figures. */
const enAttente = evaluation.enAttente
const erreurLectures = evaluation.erreurLectures
/**
 * L’erreur hors encadré d’en-tête : tant que la Règle de Modèle est en
 * échec, l’encadré porte déjà le message (Cellules ou référence) — ni la
 * Page, ni l’Aperçu vide, ni les Sources ne le répètent (revue #1677, round 3).
 */
const erreurPageAffichee = computed(() =>
  regleModele.enEchec.value ? null : erreurLectures.value,
)
let detruit = false

const figureEditable = computed(() => mode.value === 'modifier')

provide('cahierTerritoire', territoire)

provide('cahierFigureContext', { reference, cohorts, discovery, loading: enAttente, editable: figureEditable, demanderLectures: evaluation.demanderLectures, conditionsDuCahier: computed(() => cahierAffiche.value.conditions ?? LISTE_CONDITIONS_VIDE), synchroniserConditions: synchroniserConditionsDepuisEditeur, cahierId: computed(() => cahierAffiche.value.id), territoire, faitsRegles: () => evaluation.faitsRegles(), erreurFigure: (spec: CahierFigureSpecResolu) => evaluation.erreurFigure(spec), reessayer: () => evaluation.reessayer(), loadingBrouillon: evaluation.brouillonEnChargement, erreurBrouillon: evaluation.brouillonErreur, assurerMetadonnees: evaluation.assurerMetadonnees, referenceEnChargement: evaluation.referenceEnChargement, catalogueEnChargement: evaluation.catalogueEnChargement, erreurReference: evaluation.erreurReference, erreurCatalogue: evaluation.erreurCatalogue })

const sourcesCahier = computed(() => sourcesDesFigures(pagesProjeteesChoix(
  pagesPourApercu.value,
  territoire.value,
  contexteEvaluationRegles({ reference: reference.value ?? [], cohorts: cohorts.value, discovery: discovery.value ?? [], territoire: territoire.value }),
  cahierAffiche.value.conditions ?? LISTE_CONDITIONS_VIDE,
  evaluation.faitsRegles(),
).flatMap((page) => pageFigures(page, cahierAffiche.value.conditions ?? LISTE_CONDITIONS_VIDE)), cohorts.value, discovery.value ?? []))

/* -------------------------------------------------------- figure builder */

type EditorHandle = {
  insertFigure: (spec: CahierFigureSpec, options?: { nue?: boolean }, liste?: ListeConditionsCahier) => void
  appliquerConditionsEtRegle?: (liste: ListeConditionsCahier, regle: string | null, regleModele?: string | null) => void
  editor: Editor | undefined
  isPhone: boolean
  toolbarState: any
  toolbarActions: Record<string, (...args: unknown[]) => void>
}
const editorRef = ref<EditorHandle | null>(null)
function ouvrirConstructeur() { constructeurOuvert.value = true; void evaluation.assurerMetadonnees() }
function ouvrirEditeurFigure(encoding?: string) {
  figureEditEncoding.value = encoding ?? null
  figureEditOuvert.value = true
  void evaluation.assurerMetadonnees()
}
function enregistrerFigure(spec: CahierFigureSpec, options?: { nue?: boolean }, liste?: ListeConditionsCahier) {
  const page = pageCourante.value
  if (editorRef.value && mode.value === 'modifier') {
    // La liste voyage dans la transaction de l'éditeur (#1654 revue) : un seul
    // pas d'annulation couvre la Figure insérée et la liste.
    editorRef.value.insertFigure(spec, options, liste)
  } else {
    if (liste) modifierCahier((c) => ({ ...c, conditions: liste }))
    surDocumentChange(insererFigureDansDocument(page.document, spec, options))
  }
  constructeurOuvert.value = false
}
/** La portée de la Figure en édition (`${pageId}:${figureId}`) pour les usages du brouillon (#1654 revue). */
const clefFigureEnEdition = computed(() => {
  const id = (editorRef.value?.toolbarState as { figureAttrs?: { id?: string } } | undefined)?.figureAttrs?.id
  return id ? `${pageCourante.value.id}:${id}` : undefined
})
function appliquerFigure(spec: CahierFigureSpec, _options?: unknown, liste?: ListeConditionsCahier) {
  if (editorRef.value) {
    // Même transaction que la Figure (#1654 revue) : la liste suit dans le même pas.
    editorRef.value.toolbarActions.applyFigureSpec(spec, liste)
  } else if (liste) {
    modifierCahier((c) => ({ ...c, conditions: liste }))
  }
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
  void evaluation.assurerMetadonnees()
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
  void evaluation.assurerMetadonnees()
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
  // L'Évaluation du nouveau Cahier se dérive de son adoption — rien à relancer.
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
  void evaluation.assurerMetadonnees()
}

onMounted(() => { void restaurer(); window.addEventListener('pagehide', surPagehide); document.addEventListener('visibilitychange', surVisibilite) })
onBeforeUnmount(() => { detruit = true; window.removeEventListener('pagehide', surPagehide); document.removeEventListener('visibilitychange', surVisibilite); clearTimeout(minuteur); clearTimeout(minuteurCopie) })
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
        <!-- Règle de Modèle (#1655) : l’étiquette « S’applique si… » dans
             l’en-tête du Modèle (dev seulement, via le wrapper) et, quand
             elle n’est pas Oui pour le territoire choisi, le bandeau qui le
             dit — le Modèle reste éditable. -->
        <div class="atelier-regle-modele">
          <ConditionsPage portee="modele" />
          <!-- Échec de lecture d'abord (#1655 revue, ADR-0060 §8) : jamais le
               bandeau Non sur une donnée en échec. -->
          <p v-if="regleModele.enEchec.value" class="atelier-regle-modele__bandeau atelier-rangee--encadree" role="alert">
            <span>{{ erreurLectures }}</span>
            <button type="button" class="bouton-reessayer" @click="evaluation.reessayer()">{{ FIGURE_RETENTER_LABEL }}</button>
          </p>
          <p v-else-if="regleModele.nonAppliquee.value" class="atelier-regle-modele__bandeau atelier-rangee--encadree" role="status">{{ REGLE_MODELE_BANDEAU_ATELIER_TEXT }}</p>
        </div>
        <p v-if="miseAJourRequise" class="atelier-notice" role="status">{{ MISE_A_JOUR_REQUISE_TEXT }}</p>
        <p v-if="notice" class="atelier-notice" role="status">{{ notice }}</p>

        <div class="atelier-format" role="group" :aria-label="FORMAT_LABEL">
          <span class="atelier-format__label" aria-hidden="true">{{ FORMAT_LABEL }}</span>
          <div class="atelier-format__groupe">
            <!-- Les Formats du Cahier seuls : Téléphone n'existe qu'en aperçu d'éditeur (#1667, `apercuSeul`). -->
            <button
              v-for="format in FORMATS.filter((f) => !f.apercuSeul)"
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
                :choix="editorRef?.toolbarState.choix"
                :choix-refus="editorRef?.toolbarState.choixRefus"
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
                @insert-choix="editorRef?.toolbarActions.insertChoix()"
                @mettre-sous-condition="editorRef?.toolbarActions.mettreSousCondition()"
                @add-branche="editorRef?.toolbarActions.ajouterBranche()"
                @remove-branche="editorRef?.toolbarActions.retirerBranche()"
                @move-branche="(delta: -1 | 1) => editorRef?.toolbarActions.deplacerBranche(delta)"
                @rename-branche="(nom: string) => editorRef?.toolbarActions.renommerBranche(nom)"
              />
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
                :loading="enAttente"
                :erreur="erreurPageAffichee"
                :conditions-du-cahier="cahierAffiche.conditions ?? LISTE_CONDITIONS_VIDE"
                :erreur-figure="(spec) => evaluation.erreurFigure(spec)"
                :en-attente="reglesPages.estEnAttente(pageAffichee.id)"
                :peut-reessayer="true"
                :territoire="territoire"
                :faits-regles="evaluation.faitsRegles()"
                :mode="mode"
                :regle-texte="regleTextePageAffichee"
                :estompee="mode === 'modifier' && pagesMasquees.has(pageAffichee.id)"
                @reessayer="evaluation.reessayer()"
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
                <!-- L’étiquette « S’applique si… » de la Page (#1655) : près du
                     titre, en « Modifier » seulement ; en production le wrapper
                     rend le texte verbalisé de repli. -->
                <template v-if="mode === 'modifier'" #regle>
                  <ConditionsPage portee="page" :texte-repli="regleTextePageAffichee" />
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
                  />
                </template>
                <template #pagination>
                  <PaginationPages :precedente="entreePrecedente" :suivante="entreeSuivante" @selectionner="choisirPage" />
                </template>
              </PresentationPage>

              <section v-else-if="mode === 'apercu' && pagesPourApercu.length === 0" class="atelier-page editorial-sheet">
                <div v-if="erreurPageAffichee" class="atelier-page__regle-vide" role="alert">
                  <p>{{ erreurPageAffichee }}</p>
                  <button type="button" class="bouton-reessayer" @click="evaluation.reessayer()">{{ FIGURE_RETENTER_LABEL }}</button>
                </div>
                <p v-else class="atelier-page__regle-vide">{{ REGLE_AUCUNE_PAGE_TEXT }}</p>
                <PaginationPages :precedente="entreePrecedente" :suivante="entreeSuivante" @selectionner="choisirPage" />
              </section>

              <section v-else :id="CAHIER_SOURCES_ENTRY_ID" class="atelier-page atelier-sources editorial-sheet" aria-labelledby="atelier-sources-titre">
                <header class="page-heading editorial-rule">
                  <h2 id="atelier-sources-titre" class="atelier-page-titre editorial-page-title" tabindex="-1">{{ SOURCES_LABEL }}</h2>
                </header>
                <p v-if="sourcesCahier.length === 0" class="atelier-sources__vide" :role="erreurPageAffichee ? 'alert' : undefined">
                  {{ erreurPageAffichee ?? (enAttente ? FIGURE_SOURCES_CHARGEMENT_TEXT : SOURCES_VIDE_TEXT) }}
                  <button v-if="erreurPageAffichee" type="button" class="bouton-reessayer" @click="evaluation.reessayer()">{{ FIGURE_RETENTER_LABEL }}</button>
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
        :conditions-du-cahier="conditionsCahier"
        :utilisations-conditions="utilisationsConditions"
        @retry="() => evaluation.reessayer()"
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
        :largeur-figure="((editorRef?.toolbarState?.figureAttrs as any)?.width as any)"
        :hauteur-figure="((editorRef?.toolbarState?.figureAttrs as any)?.height as any)"
        :target-encoding="(figureEditEncoding as any)"
        :reference="reference ?? []"
        :territoire="territoire"
        :conditions-du-cahier="conditionsCahier"
        :utilisations-conditions="utilisationsConditions"
        :clef-figure="clefFigureEnEdition"
        @retry="() => evaluation.reessayer()"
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
        :loading="enAttente"
        :conditions-du-cahier="cahierAffiche.conditions ?? LISTE_CONDITIONS_VIDE"
        :erreur-figure="(spec) => evaluation.erreurFigure(spec)"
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
        @reessayer="evaluation.reessayer()"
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
      @retry="() => evaluation.reessayer()"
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
/* Règle de Modèle (#1655) : l’étiquette vit dans l’en-tête du Cahier, au-dessus
   de la feuille ; le bandeau ne pousse rien sous un sticky — il tient sa
   place dans le flux, entre le titre et la barre de format. */
.atelier-regle-modele { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; min-width: 0; margin-bottom: var(--space-3, 12px); }
.atelier-regle-modele:empty { display: none; }
/* Le bandeau réutilise le registre Encadré de l’Atelier (classe partagée
   `atelier-rangee--encadree`, `atelierPage.css` : filet encre + papier
   profond) — le rouge n’est jamais un statut (DESIGN.md §1). Ici, seule la
   disposition du texte et du « Réessayer » est propre au bandeau. */
.atelier-regle-modele__bandeau {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px;
  margin: 0; padding-block: var(--space-2, 8px);
  font-size: 13px; font-weight: 600;
}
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
/* « Réessayer » des échecs d'Évaluation (#1653) : même registre que celui de
   PresentationPage, jamais un second style divergent. */
.bouton-reessayer {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--accent-primary);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.bouton-reessayer:hover { color: var(--accent-hover); }
.bouton-reessayer:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
/* La modale de l'Éditeur de figure porte la toile à gauche et les sections à
   droite (#1663) : quasi plein écran sur bureau ; sous 760px elle reste pleine
   largeur (palier plus bas). */
.atelier-dialog-figure { max-width: min(1440px, 96vw); width: min(1440px, 96vw); }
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
  /* Pleine largeur utile sur téléphone (#1663 revue round 2) : le retrait de
     marge de bureau du contenu du dialogue (padding gauche + ligne verticale)
     ne s'applique pas au palier téléphone, sinon l'éditeur rentre de ~44 px. */
  .atelier-dialog-figure :deep(.cahier-dialog__content) { padding-left: var(--space-3); background-image: none; }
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
