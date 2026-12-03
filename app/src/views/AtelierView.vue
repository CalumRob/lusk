<script setup lang="ts">
/**
 * L'Atelier (#1271, #1285) — l'unique éditeur public d'un Cahier (ADR-0051).
 *
 * Le Cahier est Pages → Rangées → Blocs de texte. Une seule Page est affichée
 * à la fois ; le sommaire les liste toutes, choisit celle qui est ouverte et
 * porte les commandes de Page (réordonner, ajouter). La Page choisie est
 * explicite dans le fragment d'URL, à côté du Cahier : recharger, « Partager »
 * ou suivre un lien rouvre exactement cette Page.
 *
 * L'en-tête est celui des pages de Territoire, partagé (`EnTeteEditorial`) :
 * fil d'Ariane, titre du Cahier éditable en ligne et, dessous, « Partager » ·
 * « Mes cahiers ». La bande du Cahier prend la teinte de la fiche de
 * production.
 *
 * La page Sources ferme toujours le Cahier et n'a pas de bouton de retrait.
 * « Ajouter une figure » reste absent tant que le drapeau de contenu ne
 * l'active pas (#1272).
 *
 * Un `/atelier` nu ouvre le Cahier le plus récemment modifié de l'appareil ;
 * un fragment `#c=` gagne toujours. Le travail est gardé sur l'appareil
 * (« Mes cahiers ») et reflété dans le fragment d'URL ; l'ancien lien `?c=`
 * est importé avec une notice, jamais réécrit dans la requête. Le Cahier
 * lui-même est pur : il vient de `@/cahier/cahier`, pas d'ici.
 */
import { Trash2 } from 'lucide-vue-next'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import {
  LINK_PARAM, decodeAtelierLink, type ProseBlock as ProseBlockState,
} from '@/atelier'
import PaginationPages from '@/atelier/PaginationPages.vue'
import SommairePages from '@/atelier/SommairePages.vue'
import SommaireTelephone from '@/atelier/SommaireTelephone.vue'
import type { EntreeSommaire } from '@/cahier/sommaire'
import { construireSommaire } from '@/cahier/sommaire'
import type { AdmittedCohort } from '@/atelier/types'
import EnTeteEditorial from '@/components/EnTeteEditorial.vue'
import type { FilArianeEntree } from '@/components/EnTeteEditorial.vue'
import { ACCUEIL_LABEL } from '@/components/enTeteContent'
import {
  cahierFigures, cahierMontreSources, emptyCahier, emptyPage, modifierBlocs, newCahierId,
  pageBlocCount, pageFigures, pageHasBlocs,
  type Cahier, type CahierPage, type FigureBloc, type TextBloc,
} from '@/cahier/cahier'
import { cahierSources } from '@/cahier/figure/grammar'
import {
  FIGURE_REFERENCE_INDISPONIBLE_TEXT, FIGURE_RECHERCHE_INDISPONIBLE_TEXT,
  FIGURE_SOURCES_CHARGEMENT_TEXT, FIGURE_VALEURS_INDISPONIBLES_TEXT,
} from '@/cahier/figure/content'
import FigureBuilder from '@/cahier/figure/FigureBuilder.vue'
import CahierFigure from '@/cahier/figure/CahierFigure.vue'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { acquireFigureCohorts } from '@/cahier/figure/read'
import { sourceTexte } from '@/cahier/figure/sources'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { chargerCatalogueRessources } from '@/payload/semanticResourceClient'
import {
  chargerReferenceTerritoires, TERRITORY_REFERENCE_CHARGER_KEY,
} from '@/payload/territoryReference'
import type { Territoire } from '@/payload/types'
import {
  AJOUTER_FIGURE_LABEL, AJOUTER_TEXTE_LABEL, ANNULER_LABEL, ATELIER_LABEL, CAHIER_FIGURES_ENABLED,
  DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE, EMPTY_PAGE_TEXT, LIEN_COPIE_LABEL, MES_CAHIERS_LABEL,
  MES_CAHIERS_VIDE_TEXT, NOUVEAU_CAHIER_LABEL, PARTAGER_LABEL, SOMMAIRE_LABEL, SOURCES_LABEL, SOURCES_VIDE_TEXT,
  SUPPRIMER_LABEL, TITRE_CAHIER_LABEL, TITRE_PAGE_LABEL,
  detailSuppressionCahier, detailSuppressionPage, retirerPageLabel, supprimerCahierLabel,
  titreSuppressionCahier, titreSuppressionPage,
} from '@/cahier/content'
import { createDeviceCahierStore, type CahierSummary } from '@/cahier/deviceStore'
import {
  cahierFragmentPage, cahierFragmentToken, decodeCahierFragment, encodeCahierFragment, withCahierPage,
} from '@/cahier/fragment'
import { CAHIER_SOURCES_ENTRY_ID } from '@/cahier/keys'
import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import AppIcon from '@/components/AppIcon.vue'
// #1093 — le module TS est l'unique propriétaire des règles de couleur ; la
// coquille CSS ne fait que les consommer. Même carte liée que le Cahier.
import { EDITORIAL_PAGE_ROLES } from '@/styles/editorialPageRoles'
// Le style de prose de production est importé, jamais recopié (#1074/#1093).
import '@/fiche/prototype/cahierLayout.css'
// #1093 — la coquille éditoriale a un seul propriétaire, partagé avec le Cahier.
import '@/styles/editorialPage.css'
// #1271 — le spine + la grille de Pages + le sommaire ont un seul propriétaire,
// partagé avec le Cahier de production.
import '@/styles/cahierShell.css'

import EditableText from '../atelier/EditableText.vue'
import IconButton from '../atelier/IconButton.vue'
import ProseBlock from '../atelier/ProseBlock.vue'
import '../atelier/atelierPage.css'

interface DemandeSuppression {
  cible: 'page' | 'cahier'
  titre: string
  detail: string | null
  pageId?: string
  cahierId?: string
}

const route = useRoute()
const router = useRouter()
const store = createDeviceCahierStore()
const chargerReferenceInjete = inject(TERRITORY_REFERENCE_CHARGER_KEY, chargerReferenceTerritoires)

/** Le fil d'Ariane de l'en-tête partagé (#1285). */
const filAriane: FilArianeEntree[] = [
  { label: ACCUEIL_LABEL, to: '/' },
  { label: ATELIER_LABEL, current: true },
]

const cahier = ref<Cahier>(emptyCahier())
const notice = ref<string | undefined>()
const mesCahiers = ref<CahierSummary[]>([])
const panneauOuvert = ref(false)
const nouveauBloc = ref<string | null>(null)
const copie = ref(false)
const suppression = ref<DemandeSuppression | null>(null)
const boutonAnnuler = ref<HTMLButtonElement | null>(null)
/** L'identité de la Page affichée, ou `sources` pour la partie finale. */
const pageSelectionnee = ref('')

/* ------------------------------------------------- Figures (#1272) */
const constructeurOuvert = ref(false)
const discovery = ref<readonly FigureDiscoveryResource[] | null>(null)
const catalogueChargement = ref(false)
const catalogueErreur = ref<string | null>(null)
const reference = ref<readonly Territoire[] | null>(null)
const referenceChargement = ref(false)
const referenceErreur = ref<string | null>(null)
const cohorts = ref<AdmittedCohort[]>([])
const figuresChargement = ref(false)
const figuresErreur = ref<string | null>(null)
let sequenceFigures = 0
let controleurFigures: AbortController | null = null

let declencheurSuppression: HTMLElement | null = null
let minuteur: ReturnType<typeof setTimeout> | undefined
let minuteurCopie: ReturnType<typeof setTimeout> | undefined
let restauree = false
/** Chargement programmatique : le watcher ne doit pas le compter comme édition. */
let chargementProgramme = false
/** Un Cahier propre (ouvert, jamais édité) n'est pas réécrit dans la liste. */
let cahierPropre = true

const pages = computed(() => cahier.value.pages)
const montreSources = computed(() => cahierMontreSources(cahier.value))
const titreSuppression = computed(() => suppression.value?.titre ?? '')
const detailSuppression = computed(() => suppression.value?.detail ?? null)

/** The Sommaire, its selection and neighbours: the one shared composition (#1286). */
const sommaire = computed(() => construireSommaire([
  ...pages.value.map((page, index) => ({
    id: page.id,
    label: page.title || DEFAULT_PAGE_TITLE,
    numero: index + 1,
    page: true,
  })),
  ...(montreSources.value ? [{
    id: CAHIER_SOURCES_ENTRY_ID,
    label: SOURCES_LABEL,
    numero: pages.value.length + 1,
    page: false,
  }] : []),
], pageSelectionnee.value))
const entreesSommaire = computed<readonly EntreeSommaire[]>(() => sommaire.value.entrees)
const pageCourante = computed(() =>
  pages.value.find((page) => page.id === pageSelectionnee.value) ?? pages.value[0]!)
const sourcesAffichees = computed(() =>
  montreSources.value && pageSelectionnee.value === CAHIER_SOURCES_ENTRY_ID)
const entreePrecedente = computed(() => sommaire.value.precedente)
const entreeSuivante = computed(() => sommaire.value.suivante)

/** Les Figures dont la Page ouverte a besoin, ou toutes pour la page Sources. */
const figuresLues = computed<CahierFigureSpec[]>(() => sourcesAffichees.value
  ? cahierFigures(cahier.value)
  : pageFigures(pageCourante.value))
const signatureFigures = computed(() => JSON.stringify(figuresLues.value.map((figure) => ({
  level: figure.rows.level,
  encodings: figure.encodings,
}))))
const sourcesCahier = computed(() => cahierSources(cahierFigures(cahier.value), cohorts.value))

/** Les identités sélectionnables du Cahier courant, Pages puis Sources. */
function idsSelectionnables(candidate: Cahier = cahier.value): string[] {
  return [
    ...candidate.pages.map((page) => page.id),
    ...(cahierMontreSources(candidate) ? [CAHIER_SOURCES_ENTRY_ID] : []),
  ]
}

/** Une sélection qui ne désigne plus rien retombe sur la première Page. */
function normaliserSelection(): void {
  if (!idsSelectionnables().includes(pageSelectionnee.value)) {
    pageSelectionnee.value = cahier.value.pages[0]!.id
  }
}

function changerTitreCahier(titre: string): void {
  cahier.value = { ...cahier.value, title: titre.trim() || DEFAULT_CAHIER_TITLE }
}

function definirPages(nouvelles: CahierPage[]): void {
  cahier.value = { ...cahier.value, pages: nouvelles }
  normaliserSelection()
}

/** Charge un Cahier sans le marquer comme édité ni le réécrire sur l'appareil. */
function chargerCahier(nouveau: Cahier, page?: string | null): void {
  chargementProgramme = true
  cahier.value = nouveau
  const ids = idsSelectionnables(nouveau)
  pageSelectionnee.value = page && ids.includes(page) ? page : nouveau.pages[0]!.id
  cahierPropre = true
  void nextTick(() => { chargementProgramme = false })
}

/** Le focus suit le changement de Page : la tête de la Page ouverte, jamais le sommaire. */
function focusPage(id: string): void {
  if (id === CAHIER_SOURCES_ENTRY_ID) {
    document.getElementById('atelier-sources-titre')?.focus()
    return
  }
  const titre = document.getElementById(`page-titre-${id}`)
  titre?.querySelector<HTMLElement>('.atelier-titre-bouton')?.focus()
}

/* --------------------------------------------------------------- Pages */

async function choisirPage(id: string): Promise<void> {
  if (!entreesSommaire.value.some((entree) => entree.id === id)) return
  pageSelectionnee.value = id
  await nextTick()
  focusPage(id)
  await ecrireFragment()
}

async function ajouterPage(): Promise<void> {
  const page = emptyPage(undefined, DEFAULT_PAGE_TITLE)
  definirPages([...cahier.value.pages, page])
  await choisirPage(page.id)
}

function titrerPage(pageId: string, titre: string): void {
  definirPages(cahier.value.pages.map((page) =>
    page.id === pageId ? { ...page, title: titre.trim() || DEFAULT_PAGE_TITLE } : page))
}

function deplacerPage(pageId: string, delta: -1 | 1): void {
  const index = cahier.value.pages.findIndex((page) => page.id === pageId)
  const cible = index + delta
  if (index < 0 || cible < 0 || cible >= cahier.value.pages.length) return
  const suivantes = [...cahier.value.pages]
  const [deplacee] = suivantes.splice(index, 1)
  suivantes.splice(cible, 0, deplacee!)
  definirPages(suivantes)
  void ecrireFragment()
}

/** Dépose la Page glissée à la place de la Page cible, sans changer la sélection. */
function deplacerVers(pageId: string, cibleId: string): void {
  const depuis = cahier.value.pages.findIndex((page) => page.id === pageId)
  const vers = cahier.value.pages.findIndex((page) => page.id === cibleId)
  if (depuis < 0 || vers < 0 || depuis === vers) return
  const suivantes = [...cahier.value.pages]
  const [deplacee] = suivantes.splice(depuis, 1)
  suivantes.splice(vers, 0, deplacee!)
  definirPages(suivantes)
  void ecrireFragment()
}

function retirerPage(pageId: string): void {
  if (cahier.value.pages.length <= 1) return
  const index = cahier.value.pages.findIndex((page) => page.id === pageId)
  if (index < 0) return
  const etaitSelectionnee = pageSelectionnee.value === pageId
  const suivantes = cahier.value.pages.filter((page) => page.id !== pageId)
  definirPages(suivantes)
  // La Page ouverte disparaît : ouvrir sa voisine et lui donner le focus.
  if (!etaitSelectionnee) return
  const prochaine = suivantes[Math.min(index, suivantes.length - 1)]!
  void choisirPage(prochaine.id)
}

function demanderSuppressionPage(page: CahierPage): void {
  declencheurSuppression = document.activeElement instanceof HTMLElement ? document.activeElement : null
  suppression.value = {
    cible: 'page',
    pageId: page.id,
    titre: titreSuppressionPage(page.title || DEFAULT_PAGE_TITLE),
    detail: detailSuppressionPage(pageBlocCount(page)),
  }
}

function demanderSuppressionCahier(entree: CahierSummary): void {
  const cible = entree.id === cahier.value.id ? cahier.value : store.load(entree.id)
  if (!cible) {
    notice.value = 'Ce cahier est introuvable sur cet appareil.'
    rafraichirMesCahiers()
    return
  }
  declencheurSuppression = document.activeElement instanceof HTMLElement ? document.activeElement : null
  suppression.value = {
    cible: 'cahier',
    cahierId: entree.id,
    titre: titreSuppressionCahier(cible.title),
    detail: detailSuppressionCahier(cible.pages.length),
  }
}

function annulerSuppression(): void {
  const declencheur = declencheurSuppression
  declencheurSuppression = null
  suppression.value = null
  void nextTick(() => declencheur?.focus())
}

function confirmerSuppression(): void {
  const demande = suppression.value
  declencheurSuppression = null
  suppression.value = null
  if (!demande) return
  if (demande.cible === 'page' && demande.pageId) {
    retirerPage(demande.pageId)
  } else if (demande.cible === 'cahier' && demande.cahierId) {
    void supprimerCahier(demande.cahierId)
  }
}

watch(suppression, async (demande) => {
  if (!demande) return
  await nextTick()
  boutonAnnuler.value?.focus()
})

/* --------------------------------------------------------------- Blocs */

function ajouterTexte(pageId: string): void {
  const bloc: TextBloc = { kind: 'text', id: newCahierId('bloc'), markdown: '' }
  cahier.value = modifierBlocs(cahier.value, pageId, { operation: 'ajouter', bloc })
  nouveauBloc.value = bloc.id
}

function enregistrerTexte(pageId: string, blocId: string, markdown: string): void {
  const bloc: TextBloc = { kind: 'text', id: blocId, markdown }
  cahier.value = modifierBlocs(cahier.value, pageId, { operation: 'remplacer', bloc })
  if (nouveauBloc.value === blocId) nouveauBloc.value = null
}

function retirerBloc(pageId: string, blocId: string): void {
  cahier.value = modifierBlocs(cahier.value, pageId, { operation: 'retirer', blocId })
  if (nouveauBloc.value === blocId) nouveauBloc.value = null
}

/* ------------------------------------------------- Figures (#1272) */

async function chargerCatalogue(): Promise<void> {
  if (catalogueChargement.value) return
  catalogueChargement.value = true
  catalogueErreur.value = null
  try {
    discovery.value = await chargerCatalogueRessources()
  } catch {
    catalogueErreur.value = FIGURE_RECHERCHE_INDISPONIBLE_TEXT
  } finally {
    catalogueChargement.value = false
  }
}

async function chargerLaReference(): Promise<void> {
  if (referenceChargement.value) return
  referenceChargement.value = true
  referenceErreur.value = null
  try {
    reference.value = await chargerReferenceInjete()
  } catch {
    referenceErreur.value = FIGURE_REFERENCE_INDISPONIBLE_TEXT
  } finally {
    referenceChargement.value = false
  }
}

/**
 * Les Figures passent par le client partagé : une seule demande dédupliquée
 * pour la Page affichée (ou tout le Cahier sur la page Sources). Changer de
 * Page annule l'attente précédente ; le client garde son propre cache.
 */
async function lireFigures(): Promise<void> {
  const specs = figuresLues.value
  if (!specs.length) {
    controleurFigures?.abort()
    controleurFigures = null
    cohorts.value = []
    figuresErreur.value = null
    figuresChargement.value = false
    return
  }
  if (!reference.value || !discovery.value) return
  controleurFigures?.abort()
  const controleur = new AbortController()
  controleurFigures = controleur
  const sequence = ++sequenceFigures
  figuresChargement.value = true
  figuresErreur.value = null
  try {
    const resultat = await acquireFigureCohorts(specs, {
      discovery: discovery.value,
      signal: controleur.signal,
    })
    if (sequence !== sequenceFigures) return
    cohorts.value = resultat
  } catch {
    if (sequence !== sequenceFigures || controleur.signal.aborted) return
    figuresErreur.value = FIGURE_VALEURS_INDISPONIBLES_TEXT
  } finally {
    if (sequence === sequenceFigures) figuresChargement.value = false
  }
}

/** Prépare ce qu'une Figure exige, sans lire le Pi pour un Cahier de textes. */
async function assurerDonneesFigures(): Promise<void> {
  if (!figuresLues.value.length) {
    await lireFigures()
    return
  }
  if (!reference.value) await chargerLaReference()
  if (!discovery.value) await chargerCatalogue()
  await lireFigures()
}

function ouvrirConstructeur(): void {
  constructeurOuvert.value = true
  if (!discovery.value) void chargerCatalogue()
}

function enregistrerFigure(figure: CahierFigureSpec): void {
  const bloc: FigureBloc = { kind: 'figure', id: newCahierId('bloc'), figure }
  cahier.value = modifierBlocs(cahier.value, pageCourante.value.id, { operation: 'ajouter', bloc })
  constructeurOuvert.value = false
}

function mettreAJourFigure(blocId: string, figure: CahierFigureSpec): void {
  cahier.value = modifierBlocs(cahier.value, pageCourante.value.id, {
    operation: 'remplacer',
    bloc: { kind: 'figure', id: blocId, figure },
  })
}

function retirerFigure(blocId: string): void {
  retirerBloc(pageCourante.value.id, blocId)
}

watch(signatureFigures, () => { void assurerDonneesFigures() })

watch(montreSources, (visible) => {
  if (!visible) cohorts.value = []
})

/* -------------------------------------------------------- Mes cahiers */

function rafraichirMesCahiers(): void {
  mesCahiers.value = store.list()
}

function basculerPanneau(): void {
  panneauOuvert.value = !panneauOuvert.value
  if (panneauOuvert.value) rafraichirMesCahiers()
}

async function nouveauCahier(): Promise<void> {
  // Ne jamais perdre l'édition en attente du Cahier qu'on quitte.
  await flush()
  chargerCahier(emptyCahier())
  nouveauBloc.value = null
  panneauOuvert.value = false
  notice.value = undefined
  await ecrireFragment()
}

async function ouvrirCahier(id: string): Promise<void> {
  await flush()
  const charge = store.load(id)
  if (!charge) {
    notice.value = 'Ce cahier est introuvable sur cet appareil.'
    rafraichirMesCahiers()
    return
  }
  chargerCahier(charge)
  nouveauBloc.value = null
  panneauOuvert.value = false
  notice.value = undefined
  await ecrireFragment()
}

async function supprimerCahier(id: string): Promise<void> {
  // Vider d'abord l'édition en attente : supprimer ne doit pas emporter un
  // dernier mot non enregistré, même si le Cahier visé est celui qu'on quitte.
  await flush()
  let supprime = true
  try {
    store.remove(id)
  } catch {
    supprime = false
    notice.value = 'Suppression impossible : le Cahier reste sur cet appareil.'
  }
  rafraichirMesCahiers()
  if (!supprime || id !== cahier.value.id) return
  // Le Cahier courant a disparu : ouvrir le suivant, ou un Cahier vide qui ne
  // sera enregistré qu'à la première édition (jamais un fantôme dans la liste).
  const suivant = mesCahiers.value[0]
  chargerCahier((suivant ? store.load(suivant.id) : null) ?? emptyCahier())
  nouveauBloc.value = null
  await ecrireFragment()
  void nextTick(() => focusPage(pageSelectionnee.value))
}

/* ----------------------------------------- travail local et fragment */

async function ecrireFragment(): Promise<void> {
  try {
    const hash = withCahierPage(
      await encodeCahierFragment(cahier.value), pageSelectionnee.value || null)
    // Le fragment, jamais la requête : un ancien `?c=` disparaît au passage.
    if (route.hash !== hash) await router.replace({ path: route.path, hash })
  } catch {
    // Un fragment impossible ne doit jamais empêcher l'enregistrement local.
  }
}

async function persister(): Promise<void> {
  if (!cahierPropre) {
    try {
      // Écriture synchrone : c'est elle qui survit à `pagehide`.
      store.save(cahier.value)
      cahierPropre = true
    } catch {
      notice.value = 'Enregistrement local impossible : le Cahier n’est pas gardé sur cet appareil.'
    }
    rafraichirMesCahiers()
  }
  await ecrireFragment()
}

function planifierPersistance(): void {
  clearTimeout(minuteur)
  minuteur = setTimeout(() => { void persister() }, 400)
}

/** Vide le différé : dernier filet avant fermeture, masquage ou démontage. */
async function flush(): Promise<void> {
  if (!restauree) return
  clearTimeout(minuteur)
  await persister()
}

function surPagehide(): void {
  void flush()
}

function surVisibilite(): void {
  if (document.visibilityState === 'hidden') void flush()
}

watch(cahier, () => {
  if (!restauree || chargementProgramme) return
  cahierPropre = false
  planifierPersistance()
}, { deep: true })

/** Le retour à une Page depuis l'historique suit le fragment, sans le réécrire. */
watch(() => route.hash, (hash) => {
  if (!restauree || !cahierFragmentToken(hash)) return
  const page = cahierFragmentPage(hash)
  if (!page || page === pageSelectionnee.value) return
  if (!entreesSommaire.value.some((entree) => entree.id === page)) return
  pageSelectionnee.value = page
  void nextTick(() => focusPage(page))
})

/* -------------------------------------------------------------- partage */

async function partager(): Promise<void> {
  const hash = withCahierPage(
    await encodeCahierFragment(cahier.value), pageSelectionnee.value || null)
  const href = router.resolve({ path: route.path, hash }).href
  const url = `${window.location.origin}${href}`
  try {
    await navigator.clipboard.writeText(url)
    copie.value = true
    clearTimeout(minuteurCopie)
    minuteurCopie = setTimeout(() => { copie.value = false }, 2200)
  } catch {
    notice.value = 'Copie impossible : le lien est dans la barre d’adresse.'
  }
}

/* ---------------------------------------------------------- restauration */

async function importerAncienLien(encode: string): Promise<{ cahier: Cahier; notice: string }> {
  const decode = await decodeAtelierLink(encode)
  if (decode.notice) {
    return { cahier: emptyCahier(), notice: `Ancien lien Atelier : ${decode.notice}` }
  }
  const prose = decode.state.blocks.filter((bloc): bloc is ProseBlockState => bloc.kind === 'prose')
  const titre = decode.state.title.trim() || DEFAULT_CAHIER_TITLE
  const page = emptyPage(newCahierId('page'), titre)
  if (prose.length > 0) {
    page.rangees = [{
      id: newCahierId('rangee'),
      colonnes: [{ blocs: prose.map((bloc) => ({ kind: 'text', id: bloc.id, markdown: bloc.markdown })) }],
    }]
  }
  const figures = decode.state.blocks.length - prose.length
  return {
    cahier: { ...emptyCahier(), title: titre, pages: [page] },
    notice: figures > 0
      ? 'Ancien lien Atelier importé : les figures ne sont pas encore reprises.'
      : 'Ancien lien Atelier importé dans un Cahier.',
  }
}

async function restaurer(): Promise<void> {
  const ancien = route.query[LINK_PARAM]
  if (typeof ancien === 'string' && ancien) {
    const importe = await importerAncienLien(ancien)
    chargerCahier(importe.cahier)
    notice.value = importe.notice
    return
  }
  if (cahierFragmentToken(route.hash)) {
    const decode = await decodeCahierFragment(route.hash)
    chargerCahier(decode.cahier, cahierFragmentPage(route.hash))
    notice.value = decode.notice
    return
  }
  // Un `/atelier` nu ouvre le Cahier le plus récemment modifié de l'appareil ;
  // à défaut, un Cahier vide qui n'entrera dans la liste qu'à la première édition.
  rafraichirMesCahiers()
  const recent = mesCahiers.value[0]
  chargerCahier((recent ? store.load(recent.id) : null) ?? emptyCahier())
}

onMounted(async () => {
  await restaurer()
  restauree = true
  rafraichirMesCahiers()
  await ecrireFragment()
  void assurerDonneesFigures()
  window.addEventListener('pagehide', surPagehide)
  document.addEventListener('visibilitychange', surVisibilite)
})

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', surPagehide)
  document.removeEventListener('visibilitychange', surVisibilite)
  controleurFigures?.abort()
  clearTimeout(minuteur)
  clearTimeout(minuteurCopie)
  // Le store est écrit de façon synchrone ; le fragment suit dans la mesure où
  // le navigateur laisse la promesse se terminer.
  void flush()
})
</script>

<template>
  <article
    class="atelier editorial-page cahier presentation-editorial cahier--sans-grille"
    :style="EDITORIAL_PAGE_ROLES"
  >
    <EnTeteEditorial :fil="filAriane">
      <template #titre>
        <EditableText
          id="atelier-titre"
          class="atelier-cahier-titre"
          tag="h1"
          :label="TITRE_CAHIER_LABEL"
          :model-value="cahier.title"
          @commit="changerTitreCahier"
        />
      </template>
      <template #actions>
        <button type="button" class="entete-lien atelier-partager" @click="partager">
          <span aria-live="polite">{{ copie ? LIEN_COPIE_LABEL : PARTAGER_LABEL }}</span>
        </button>
        <button type="button" class="entete-lien atelier-mes-cahiers-bouton" @click="basculerPanneau">
          {{ MES_CAHIERS_LABEL }}
        </button>
      </template>
    </EnTeteEditorial>

    <div class="atelier-corps">
      <div class="atelier-wrap">
        <p v-if="notice" class="atelier-notice" role="status">{{ notice }}</p>

        <section v-if="panneauOuvert" class="atelier-mes-cahiers" aria-labelledby="atelier-mes-cahiers-titre">
          <div class="atelier-mes-cahiers__entete">
            <h2 id="atelier-mes-cahiers-titre" class="atelier-mes-cahiers__titre">{{ MES_CAHIERS_LABEL }}</h2>
            <button type="button" class="atelier-nouveau-cahier" @click="nouveauCahier">
              {{ NOUVEAU_CAHIER_LABEL }}
            </button>
          </div>
          <p v-if="mesCahiers.length === 0" class="atelier-mes-cahiers__vide">
            {{ MES_CAHIERS_VIDE_TEXT }}
          </p>
          <ul v-else>
            <li v-for="entree in mesCahiers" :key="entree.id">
              <button type="button" class="atelier-ouvrir-cahier" @click="ouvrirCahier(entree.id)">
                {{ entree.title }}
              </button>
              <button
                type="button"
                class="atelier-supprimer-cahier"
                :aria-label="supprimerCahierLabel(entree.title)"
                @click="demanderSuppressionCahier(entree)"
              >
                <AppIcon :icone="Trash2" :taille="14" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </section>

        <div class="cahier-reader">
          <SommaireTelephone
            :entrees="entreesSommaire"
            :selection="pageSelectionnee"
            :label="SOMMAIRE_LABEL"
            @selectionner="choisirPage"
            @monter="deplacerPage($event, -1)"
            @descendre="deplacerPage($event, 1)"
            @ajouter="ajouterPage"
            @deplacer-vers="deplacerVers"
          />

          <aside class="cahier-spine">
            <p class="spine-title">{{ SOMMAIRE_LABEL }}</p>
            <SommairePages
              :entrees="entreesSommaire"
              :selection="pageSelectionnee"
              :label="SOMMAIRE_LABEL"
              @selectionner="choisirPage"
              @monter="deplacerPage($event, -1)"
              @descendre="deplacerPage($event, 1)"
              @ajouter="ajouterPage"
              @deplacer-vers="deplacerVers"
            />
          </aside>

          <div class="cahier-main">
            <div class="cahier-pages">
              <section
                v-if="!sourcesAffichees"
                :key="pageCourante.id"
                :id="pageCourante.id"
                :data-page="pageCourante.id"
                class="atelier-page editorial-sheet"
                :aria-labelledby="`page-titre-${pageCourante.id}`"
              >
                <header class="page-heading editorial-rule">
                  <EditableText
                    :id="`page-titre-${pageCourante.id}`"
                    class="atelier-page-titre editorial-page-title"
                    tag="h2"
                    :label="TITRE_PAGE_LABEL"
                    :model-value="pageCourante.title"
                    @commit="titrerPage(pageCourante.id, $event)"
                  />
                  <div class="atelier-page__actions">
                    <IconButton
                      :icon="Trash2"
                      :label="retirerPageLabel(pageCourante.title || DEFAULT_PAGE_TITLE)"
                      :disabled="pages.length === 1"
                      @click="demanderSuppressionPage(pageCourante)"
                    />
                  </div>
                </header>

                <div class="atelier-rangees">
                  <div v-for="rangee in pageCourante.rangees" :key="rangee.id" class="atelier-rangee">
                    <div v-for="(colonne, colonneIndex) in rangee.colonnes" :key="colonneIndex" class="atelier-colonne">
                      <template v-for="bloc in colonne.blocs" :key="bloc.id">
                        <ProseBlock
                          v-if="bloc.kind === 'text'"
                          :uid="bloc.id"
                          :text="bloc.markdown"
                          :anchor-prefix="bloc.id"
                          :start-editing="nouveauBloc === bloc.id"
                          @save="enregistrerTexte(pageCourante.id, bloc.id, $event)"
                          @remove="retirerBloc(pageCourante.id, bloc.id)"
                        />
                        <CahierFigure
                          v-else-if="bloc.kind === 'figure'"
                          :figure="bloc.figure"
                          :reference="reference ?? []"
                          :cohorts="cohorts"
                          :discovery="discovery ?? []"
                          @update="mettreAJourFigure(bloc.id, $event)"
                          @remove="retirerFigure(bloc.id)"
                        />
                      </template>
                    </div>
                  </div>
                </div>

                <p v-if="!pageHasBlocs(pageCourante)" class="atelier-page__vide">
                  {{ EMPTY_PAGE_TEXT }}
                </p>
                <p v-if="figuresErreur || referenceErreur || catalogueErreur" class="atelier-figure-erreur" role="alert">
                  {{ figuresErreur ?? referenceErreur ?? catalogueErreur }}
                </p>

                <div class="atelier-page__ajouts">
                  <button
                    v-if="CAHIER_FIGURES_ENABLED"
                    type="button"
                    class="atelier-ajouter atelier-ajouter-figure"
                    :title="AJOUTER_FIGURE_LABEL"
                    @click="ouvrirConstructeur"
                  >
                    <span class="atelier-ajouter__plus" aria-hidden="true">+</span>{{ AJOUTER_FIGURE_LABEL }}
                  </button>
                  <button type="button" class="atelier-ajouter atelier-ajouter-texte" @click="ajouterTexte(pageCourante.id)">
                    <span class="atelier-ajouter__plus" aria-hidden="true">+</span>{{ AJOUTER_TEXTE_LABEL }}
                  </button>
                </div>

                <PaginationPages
                  :precedente="entreePrecedente"
                  :suivante="entreeSuivante"
                  @selectionner="choisirPage"
                />
              </section>

              <!-- Les Sources n'existent qu'une fois une Figure ou une Image
                   présente : elles ferment alors le Cahier et ne peuvent plus
                   être retirées. #1272 ajoute le type de Bloc. -->
              <section
                v-if="sourcesAffichees"
                :id="CAHIER_SOURCES_ENTRY_ID"
                class="atelier-page atelier-sources editorial-sheet"
                aria-labelledby="atelier-sources-titre"
              >
                <header class="page-heading editorial-rule">
                  <h2 id="atelier-sources-titre" class="atelier-page-titre editorial-page-title" tabindex="-1">
                    {{ SOURCES_LABEL }}
                  </h2>
                </header>
                <p v-if="sourcesCahier.length === 0" class="atelier-sources__vide">
                  {{ figuresChargement ? FIGURE_SOURCES_CHARGEMENT_TEXT : SOURCES_VIDE_TEXT }}
                </p>
                <ul v-else class="atelier-sources__liste">
                  <li
                    v-for="(source, index) in sourcesCahier"
                    :key="`${source.sourceId}-${source.vintageId ?? ''}-${source.version ?? ''}-${index}`"
                  >
                    {{ sourceTexte(source) }}
                  </li>
                </ul>

                <PaginationPages
                  :precedente="entreePrecedente"
                  :suivante="entreeSuivante"
                  @selectionner="choisirPage"
                />
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>

    <CahierDialog
      v-if="constructeurOuvert"
      class="atelier-dialog-figure"
      :open="constructeurOuvert"
      :title="AJOUTER_FIGURE_LABEL"
      labelled-by="atelier-figure-titre"
      @close="constructeurOuvert = false"
    >
      <FigureBuilder
        :discovery="discovery ?? []"
        :loading="catalogueChargement"
        :error="catalogueErreur ?? referenceErreur"
        @retry="chargerCatalogue"
        @save="enregistrerFigure"
      />
    </CahierDialog>

    <CahierDialog
      class="atelier-dialog-suppression"
      :open="suppression !== null"
      :title="titreSuppression"
      labelled-by="atelier-supprimer-page-titre"
      @close="annulerSuppression"
    >
      <p v-if="detailSuppression" class="atelier-dialog__detail">{{ detailSuppression }}</p>
      <div class="atelier-dialog__actions">
        <button
          ref="boutonAnnuler"
          type="button"
          class="atelier-dialog__annuler"
          @click="annulerSuppression"
        >
          {{ ANNULER_LABEL }}
        </button>
        <button type="button" class="atelier-dialog__supprimer" @click="confirmerSuppression">
          {{ SUPPRIMER_LABEL }}
        </button>
      </div>
    </CahierDialog>
  </article>
</template>
