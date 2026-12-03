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
import {
  AlignCenterVertical, AlignStartVertical, ArrowLeftRight, ChevronDown, ChevronUp,
  Frame, Plus, Trash2,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import {
  LINK_PARAM, decodeAtelierLink, type ProseBlock as ProseBlockState,
} from '@/atelier'
import BlockHandle from '@/atelier/BlockHandle.vue'
import { useGlisserDeposer } from '@/atelier/deplacement'
import PaginationPages from '@/atelier/PaginationPages.vue'
import SommairePages from '@/atelier/SommairePages.vue'
import SommaireTelephone from '@/atelier/SommaireTelephone.vue'
import type { EntreeSommaire } from '@/cahier/sommaire'
import { construireSommaire } from '@/cahier/sommaire'
import EnTeteEditorial from '@/components/EnTeteEditorial.vue'
import type { FilArianeEntree } from '@/components/EnTeteEditorial.vue'
import { ACCUEIL_LABEL } from '@/components/enTeteContent'
import {
  cahierMontreSources, emptyCahier, emptyPage, modifierBlocs, newCahierId, pageBlocCount, pageHasBlocs,
  type Cahier, type CahierPage, type CahierRangee, type TextBloc,
} from '@/cahier/cahier'
import {
  AJOUTER_COLONNE_LABEL, AJOUTER_FIGURE_LABEL, AJOUTER_RANGEE_LABEL, AJOUTER_TEXTE_LABEL,
  ALIGNER_HAUT_RANGEE_LABEL, ANNULER_LABEL, ATELIER_LABEL, CAHIER_FIGURES_ENABLED,
  CENTRER_RANGEE_LABEL, DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE, DESCENDRE_RANGEE_LABEL,
  EMPTY_PAGE_TEXT, ENCADRER_RANGEE_LABEL, FORMATS, FORMAT_BIENTOT_LABEL, FORMAT_LABEL,
  INVERSER_COLONNES_LABEL, LIEN_COPIE_LABEL, MES_CAHIERS_LABEL, MES_CAHIERS_VIDE_TEXT,
  MONTER_RANGEE_LABEL, NOUVEAU_CAHIER_LABEL, PARTAGER_LABEL, REPARTITION_LABEL,
  RETIRER_ENCADRE_LABEL, RETIRER_RANGEE_LABEL, SOMMAIRE_LABEL, SOURCES_LABEL, SOURCES_VIDE_TEXT,
  SUPPRIMER_LABEL, TITRE_CAHIER_LABEL, TITRE_PAGE_LABEL, TROIS_COLONNES_MAX_TEXT,
  annonceDeplacement, annonceExtremite, detailSuppressionCahier, detailSuppressionPage,
  libelleRepartition, poigneeRangeeLabel, retirerPageLabel, supprimerCahierLabel,
  titreSuppressionCahier, titreSuppressionPage,
} from '@/cahier/content'
import { createDeviceCahierStore, type CahierSummary } from '@/cahier/deviceStore'
import { deplacerElement, deplacerElementParDelta } from '@/cahier/deplacement'
import {
  RATIOS_COLONNES, ajouterColonne as ajouterColonneDansRangee, basculerEncadre,
  blocsEnLecture, changerAlignement, changerRepartition, deplacerBloc,
  deplacerBlocDelta, deplacerRangee as deplacerRangeeDansPage, deplacerRangeeVers,
  inverserColonnes, nouvelleRangee, positionBloc, positionRangee,
  retirerRangee as retirerRangeeDePage, type DestinationBloc,
} from '@/cahier/layout'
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
/** L'annonce polie du dernier déplacement (Page, Rangée ou Bloc). */
const annonce = ref('')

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

/** Annonce un déplacement, en repartant de zéro pour qu'un même texte soit relu. */
function annoncer(message: string): void {
  annonce.value = ''
  void nextTick(() => { annonce.value = message })
}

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
  const suivantes = deplacerElementParDelta(cahier.value.pages, index, delta)
  if (suivantes === cahier.value.pages) {
    annoncer(annonceExtremite('Page', delta < 0))
    return
  }
  definirPages([...suivantes])
  annoncer(annonceDeplacement('Page', index + delta + 1, suivantes.length))
  void ecrireFragment()
}

/** Dépose la Page glissée à la place de la Page cible, sans changer la sélection. */
function deplacerVers(pageId: string, cibleId: string): void {
  const depuis = cahier.value.pages.findIndex((page) => page.id === pageId)
  const vers = cahier.value.pages.findIndex((page) => page.id === cibleId)
  if (depuis < 0 || vers < 0 || depuis === vers) return
  const suivantes = deplacerElement(cahier.value.pages, depuis, vers)
  if (suivantes === cahier.value.pages) return
  definirPages([...suivantes])
  annoncer(annonceDeplacement(
    'Page', suivantes.findIndex((page) => page.id === pageId) + 1, suivantes.length))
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

/* --------------------------------------------- Rangées et colonnes (#1273) */

function pageParId(pageId: string): CahierPage | undefined {
  return cahier.value.pages.find((page) => page.id === pageId)
}

function remplacerPage(page: CahierPage): void {
  cahier.value = {
    ...cahier.value,
    pages: cahier.value.pages.map((courante) => courante.id === page.id ? page : courante),
  }
}

function modifierRangee(
  pageId: string,
  rangeeId: string,
  transformation: (rangee: CahierRangee) => CahierRangee,
): void {
  const page = pageParId(pageId)
  const rangee = page?.rangees.find((courante) => courante.id === rangeeId)
  if (!page || !rangee) return
  const modifiee = transformation(rangee)
  if (modifiee === rangee) return
  remplacerPage({
    ...page,
    rangees: page.rangees.map((courante) => courante.id === rangeeId ? modifiee : courante),
  })
}

function ajouterRangeeOuverte(pageId: string): void {
  const page = pageParId(pageId)
  if (!page) return
  remplacerPage({ ...page, rangees: [...page.rangees, nouvelleRangee()] })
}

function ajouterColonneOuverte(pageId: string, rangeeId: string): void {
  const page = pageParId(pageId)
  const rangee = page?.rangees.find((courante) => courante.id === rangeeId)
  if (!page || !rangee) return
  const modifiee = ajouterColonneDansRangee(rangee)
  if (!modifiee) {
    annoncer(TROIS_COLONNES_MAX_TEXT)
    return
  }
  remplacerPage({
    ...page,
    rangees: page.rangees.map((courante) => courante.id === rangeeId ? modifiee : courante),
  })
}

function inverserRangee(pageId: string, rangeeId: string): void {
  modifierRangee(pageId, rangeeId, inverserColonnes)
}

function alignerRangee(pageId: string, rangeeId: string): void {
  modifierRangee(pageId, rangeeId, (rangee) =>
    changerAlignement(rangee, rangee.alignement === 'centre' ? 'haut' : 'centre'))
}

function repartirRangee(pageId: string, rangeeId: string, event: Event): void {
  const poids = (event.target as HTMLSelectElement).value.split(' ').map(Number)
  modifierRangee(pageId, rangeeId, (rangee) => changerRepartition(rangee, poids))
}

function encadrerRangee(pageId: string, rangeeId: string): void {
  const page = pageParId(pageId)
  if (!page) return
  remplacerPage(basculerEncadre(page, rangeeId))
}

function retirerRangeeOuverte(pageId: string, rangeeId: string): void {
  const page = pageParId(pageId)
  if (!page) return
  const modifiee = retirerRangeeDePage(page, rangeeId)
  if (modifiee !== page) remplacerPage(modifiee)
}

function poidsRangee(rangee: CahierRangee): number[] {
  return rangee.colonnes.map((colonne) => colonne.poids)
}

function ratiosRangee(rangee: CahierRangee): readonly (readonly number[])[] {
  return RATIOS_COLONNES[rangee.colonnes.length] ?? []
}

function styleRangee(rangee: CahierRangee): Record<string, string> {
  return { '--poids-colonnes': rangee.colonnes.map((colonne) => `${colonne.poids}fr`).join(' ') }
}

function estEncadreDebut(page: CahierPage, index: number): boolean {
  const encadre = page.rangees[index]?.encadre
  return Boolean(encadre) && page.rangees[index - 1]?.encadre !== encadre
}

function estEncadreFin(page: CahierPage, index: number): boolean {
  const encadre = page.rangees[index]?.encadre
  return Boolean(encadre) && page.rangees[index + 1]?.encadre !== encadre
}

function monterRangeeLabel(page: CahierPage, rangeeId: string): string {
  const position = positionRangee(page, rangeeId)
  return `${MONTER_RANGEE_LABEL}${position ? ` (${position})` : ''}`
}

function descendreRangeeLabel(page: CahierPage, rangeeId: string): string {
  const position = positionRangee(page, rangeeId)
  return `${DESCENDRE_RANGEE_LABEL}${position ? ` (${position})` : ''}`
}

/* ------------------------------------------------- déplacements de Blocs */

function deplacerBlocVers(pageId: string, blocId: string, destination: DestinationBloc): void {
  const page = pageParId(pageId)
  if (!page) return
  const modifiee = deplacerBloc(page, blocId, destination)
  if (modifiee === page) return
  remplacerPage(modifiee)
  annoncer(annonceDeplacement(
    'Bloc', positionBloc(modifiee, blocId) ?? 1, blocsEnLecture(modifiee).length))
}

function deplacerBlocDUnCran(pageId: string, blocId: string, delta: -1 | 1): void {
  const page = pageParId(pageId)
  if (!page) return
  const modifiee = deplacerBlocDelta(page, blocId, delta)
  if (modifiee === page) {
    annoncer(annonceExtremite('Bloc', delta < 0))
    return
  }
  remplacerPage(modifiee)
  annoncer(annonceDeplacement(
    'Bloc', positionBloc(modifiee, blocId) ?? 1, blocsEnLecture(modifiee).length))
}

function deplacerRangeeDUnCran(pageId: string, rangeeId: string, delta: -1 | 1): void {
  const page = pageParId(pageId)
  if (!page) return
  const modifiee = deplacerRangeeDansPage(page, rangeeId, delta)
  if (modifiee === page) {
    annoncer(annonceExtremite('Rangée', delta < 0))
    return
  }
  remplacerPage(modifiee)
  annoncer(annonceDeplacement(
    'Rangée', positionRangee(modifiee, rangeeId) ?? 1, modifiee.rangees.length))
}

function deplacerRangeeSur(pageId: string, rangeeId: string, cibleId: string): void {
  const page = pageParId(pageId)
  if (!page) return
  const depuis = page.rangees.findIndex((rangee) => rangee.id === rangeeId)
  const vers = page.rangees.findIndex((rangee) => rangee.id === cibleId)
  if (depuis < 0 || vers < 0 || depuis === vers) return
  // Déposer sur une Rangée plus bas la place après elle ; plus haut, avant.
  const avantIndex = depuis < vers ? vers + 1 : vers
  const modifiee = deplacerRangeeVers(page, rangeeId, avantIndex)
  if (modifiee === page) return
  remplacerPage(modifiee)
  annoncer(annonceDeplacement(
    'Rangée', positionRangee(modifiee, rangeeId) ?? 1, modifiee.rangees.length))
}

/* ------------------------------------------------------- glisser-déposer */

const glisserBloc = useGlisserDeposer()
const glisserRangee = useGlisserDeposer()
const blocGlisse = computed(() => glisserBloc.glissee.value)
const rangeeGlissee = computed(() => glisserRangee.glissee.value)
const depotBloc = ref<{ rangeeId: string; colonneIndex: number; index: number } | null>(null)
const depotBord = ref<{ rangeeId: string; colonneIndex: number; cote: 'gauche' | 'droite' } | null>(null)
const rangeeSurvolee = ref<string | null>(null)

function commencerGlisserBloc(blocId: string, event: Event): void {
  glisserRangee.terminer()
  rangeeSurvolee.value = null
  glisserBloc.commencer(blocId, event)
}

function commencerGlisserRangee(rangeeId: string, event: Event): void {
  glisserBloc.terminer()
  depotBloc.value = null
  depotBord.value = null
  glisserRangee.commencer(rangeeId, event)
}

function survolerBloc(rangeeId: string, colonneIndex: number, index: number): void {
  if (!blocGlisse.value) return
  depotBloc.value = { rangeeId, colonneIndex, index }
  depotBord.value = null
}

function survolerBord(rangeeId: string, colonneIndex: number, cote: 'gauche' | 'droite'): void {
  if (!blocGlisse.value) return
  depotBord.value = { rangeeId, colonneIndex, cote }
}

function survolerRangee(rangeeId: string): void {
  if (rangeeGlissee.value) rangeeSurvolee.value = rangeeId
}

function estDepot(rangeeId: string, colonneIndex: number, index: number): boolean {
  const depot = depotBloc.value
  return Boolean(depot) && depot!.rangeeId === rangeeId
    && depot!.colonneIndex === colonneIndex && depot!.index === index
}

function bordActif(rangeeId: string, colonneIndex: number, cote: 'gauche' | 'droite'): boolean {
  const depot = depotBord.value
  return Boolean(depot) && depot!.rangeeId === rangeeId
    && depot!.colonneIndex === colonneIndex && depot!.cote === cote
}

function finirGlisser(): void {
  glisserBloc.terminer()
  glisserRangee.terminer()
  depotBloc.value = null
  depotBord.value = null
  rangeeSurvolee.value = null
}

function emplacementBloc(blocId: string): { rangeeId: string; colonneIndex: number; index: number } | null {
  for (const rangee of pageCourante.value.rangees) {
    for (const [colonneIndex, colonne] of rangee.colonnes.entries()) {
      const index = colonne.blocs.findIndex((bloc) => bloc.id === blocId)
      if (index >= 0) return { rangeeId: rangee.id, colonneIndex, index }
    }
  }
  return null
}

function deposerSurBloc(
  rangeeId: string,
  colonneIndex: number,
  index: number,
  event: Event,
): void {
  event.preventDefault()
  if (rangeeGlissee.value) {
    deposerSurRangee(rangeeId, event)
    return
  }
  const blocId = glisserBloc.glissee.value
  if (!blocId) return

  // Déposer sur un Bloc plus bas place le Bloc glissé après lui ; plus haut,
  // avant. Le glissement garde ainsi le sens du geste sans géométrie.
  const source = emplacementBloc(blocId)
  const cible = source?.rangeeId === rangeeId && source.colonneIndex === colonneIndex
    && source.index < index ? index + 1 : index
  finirGlisser()
  deplacerBlocVers(pageCourante.value.id, blocId, {
    type: 'colonne', rangeeId, colonneIndex, index: cible,
  })
}

function deposerDansColonne(rangeeId: string, colonneIndex: number, event: Event): void {
  event.preventDefault()
  if (rangeeGlissee.value) {
    deposerSurRangee(rangeeId, event)
    return
  }
  const blocId = glisserBloc.glissee.value
  if (!blocId) return
  const rangee = pageCourante.value.rangees.find((courante) => courante.id === rangeeId)
  const index = rangee?.colonnes[colonneIndex]?.blocs.length ?? 0
  finirGlisser()
  deplacerBlocVers(pageCourante.value.id, blocId, {
    type: 'colonne', rangeeId, colonneIndex, index,
  })
}

function deposerABord(
  rangeeId: string,
  colonneIndex: number,
  cote: 'gauche' | 'droite',
  event: Event,
): void {
  event.preventDefault()
  const blocId = glisserBloc.glissee.value
  if (!blocId) return
  const rangee = pageCourante.value.rangees.find((courante) => courante.id === rangeeId)
  if (!rangee) return
  if (rangee.colonnes.length >= 3) {
    annoncer(TROIS_COLONNES_MAX_TEXT)
    finirGlisser()
    return
  }
  finirGlisser()
  deplacerBlocVers(pageCourante.value.id, blocId, {
    type: 'colonne-voisine', rangeeId, colonneIndex, cote,
  })
}

function deposerSurRangee(cibleId: string, event: Event): void {
  event.preventDefault()
  const rangeeId = glisserRangee.glissee.value
  if (!rangeeId) return
  const pageId = pageCourante.value.id
  finirGlisser()
  if (rangeeId === cibleId) return
  deplacerRangeeSur(pageId, rangeeId, cibleId)
}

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
      alignement: 'haut',
      colonnes: [{
        poids: 1,
        blocs: prose.map((bloc) => ({ kind: 'text', id: bloc.id, markdown: bloc.markdown })),
      }],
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
  window.addEventListener('pagehide', surPagehide)
  document.addEventListener('visibilitychange', surVisibilite)
})

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', surPagehide)
  document.removeEventListener('visibilitychange', surVisibilite)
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

        <!-- Le Format de rendu : Web aujourd'hui, A4 et Diapositives à venir. -->
        <div class="atelier-format" role="group" :aria-label="FORMAT_LABEL">
          <span class="atelier-format__label" aria-hidden="true">{{ FORMAT_LABEL }}</span>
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
            {{ format.label }}<span v-if="!format.disponible" class="atelier-format__bientot">{{ FORMAT_BIENTOT_LABEL }}</span>
          </button>
        </div>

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

                <div class="atelier-rangees" :class="{ 'atelier-rangees--glisse': blocGlisse }">
                  <div
                    v-for="(rangee, rangeeIndex) in pageCourante.rangees"
                    :key="rangee.id"
                    class="atelier-rangee"
                    :class="{
                      'atelier-rangee--encadree': rangee.encadre,
                      'atelier-rangee--encadre-debut': estEncadreDebut(pageCourante, rangeeIndex),
                      'atelier-rangee--encadre-fin': estEncadreFin(pageCourante, rangeeIndex),
                      'atelier-rangee--survolee': rangeeSurvolee === rangee.id,
                    }"
                    :style="styleRangee(rangee)"
                    :data-rangee="rangee.id"
                    :data-poids="poidsRangee(rangee).join(' ')"
                    @dragover.prevent="survolerRangee(rangee.id)"
                    @drop="deposerSurRangee(rangee.id, $event)"
                  >
                    <div class="atelier-rangee__commandes">
                      <BlockHandle
                        :label="poigneeRangeeLabel(positionRangee(pageCourante, rangee.id) ?? rangeeIndex + 1, pageCourante.rangees.length)"
                        @move="deplacerRangeeDUnCran(pageCourante.id, rangee.id, $event)"
                        @dragstart="commencerGlisserRangee(rangee.id, $event)"
                        @dragend="finirGlisser"
                      />
                      <IconButton
                        :icon="ChevronUp"
                        :label="monterRangeeLabel(pageCourante, rangee.id)"
                        :disabled="rangeeIndex === 0"
                        @click="deplacerRangeeDUnCran(pageCourante.id, rangee.id, -1)"
                      />
                      <IconButton
                        :icon="ChevronDown"
                        :label="descendreRangeeLabel(pageCourante, rangee.id)"
                        :disabled="rangeeIndex === pageCourante.rangees.length - 1"
                        @click="deplacerRangeeDUnCran(pageCourante.id, rangee.id, 1)"
                      />
                      <IconButton
                        :icon="Frame"
                        :label="rangee.encadre ? RETIRER_ENCADRE_LABEL : ENCADRER_RANGEE_LABEL"
                        :class="{ 'atelier-rangee__commande--active': rangee.encadre }"
                        @click="encadrerRangee(pageCourante.id, rangee.id)"
                      />
                      <IconButton
                        :icon="rangee.alignement === 'centre' ? AlignStartVertical : AlignCenterVertical"
                        :label="rangee.alignement === 'centre' ? ALIGNER_HAUT_RANGEE_LABEL : CENTRER_RANGEE_LABEL"
                        @click="alignerRangee(pageCourante.id, rangee.id)"
                      />
                      <IconButton
                        v-if="rangee.colonnes.length < 3"
                        :icon="Plus"
                        :label="AJOUTER_COLONNE_LABEL"
                        @click="ajouterColonneOuverte(pageCourante.id, rangee.id)"
                      />
                      <IconButton
                        v-if="rangee.colonnes.length > 1"
                        :icon="ArrowLeftRight"
                        :label="INVERSER_COLONNES_LABEL"
                        @click="inverserRangee(pageCourante.id, rangee.id)"
                      />
                      <select
                        v-if="rangee.colonnes.length > 1"
                        class="atelier-rangee__repartition"
                        :aria-label="REPARTITION_LABEL"
                        :value="poidsRangee(rangee).join(' ')"
                        @change="repartirRangee(pageCourante.id, rangee.id, $event)"
                      >
                        <option
                          v-for="ratio in ratiosRangee(rangee)"
                          :key="ratio.join('-')"
                          :value="ratio.join(' ')"
                        >
                          {{ libelleRepartition(ratio) }}
                        </option>
                      </select>
                      <IconButton
                        :icon="Trash2"
                        :label="RETIRER_RANGEE_LABEL"
                        @click="retirerRangeeOuverte(pageCourante.id, rangee.id)"
                      />
                    </div>

                    <div
                      class="atelier-rangee__colonnes"
                      :class="{ 'atelier-rangee__colonnes--centre': rangee.alignement === 'centre' }"
                    >
                      <div
                        v-for="(colonne, colonneIndex) in rangee.colonnes"
                        :key="colonneIndex"
                        class="atelier-colonne"
                        :data-colonne="colonneIndex"
                        @dragover.prevent
                        @drop.stop="deposerDansColonne(rangee.id, colonneIndex, $event)"
                      >
                        <div
                          class="atelier-colonne__bord atelier-colonne__bord--gauche"
                          :class="{ 'atelier-colonne__bord--actif': bordActif(rangee.id, colonneIndex, 'gauche') }"
                          @dragover.prevent.stop="survolerBord(rangee.id, colonneIndex, 'gauche')"
                          @drop.stop="deposerABord(rangee.id, colonneIndex, 'gauche', $event)"
                        />
                        <div
                          v-for="(bloc, blocIndex) in colonne.blocs"
                          :key="bloc.id"
                          class="atelier-bloc-zone"
                          :class="{ 'atelier-bloc-zone--depot': estDepot(rangee.id, colonneIndex, blocIndex) }"
                          @dragover.prevent="survolerBloc(rangee.id, colonneIndex, blocIndex)"
                          @drop.stop="deposerSurBloc(rangee.id, colonneIndex, blocIndex, $event)"
                        >
                          <ProseBlock
                            :uid="bloc.id"
                            :text="bloc.markdown"
                            :anchor-prefix="bloc.id"
                            :start-editing="nouveauBloc === bloc.id"
                            :position="blocIndex + 1"
                            :total="colonne.blocs.length"
                            @save="enregistrerTexte(pageCourante.id, bloc.id, $event)"
                            @remove="retirerBloc(pageCourante.id, bloc.id)"
                            @move="deplacerBlocDUnCran(pageCourante.id, bloc.id, $event)"
                            @dragstart="commencerGlisserBloc(bloc.id, $event)"
                            @dragend="finirGlisser"
                          />
                        </div>
                        <div
                          class="atelier-colonne__bord atelier-colonne__bord--droite"
                          :class="{ 'atelier-colonne__bord--actif': bordActif(rangee.id, colonneIndex, 'droite') }"
                          @dragover.prevent.stop="survolerBord(rangee.id, colonneIndex, 'droite')"
                          @drop.stop="deposerABord(rangee.id, colonneIndex, 'droite', $event)"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <p v-if="!pageHasBlocs(pageCourante)" class="atelier-page__vide">
                  {{ EMPTY_PAGE_TEXT }}
                </p>

                <div class="atelier-page__ajouts">
                  <button
                    v-if="CAHIER_FIGURES_ENABLED"
                    type="button"
                    class="atelier-ajouter atelier-ajouter-figure"
                    :title="AJOUTER_FIGURE_LABEL"
                  >
                    <span class="atelier-ajouter__plus" aria-hidden="true">+</span>{{ AJOUTER_FIGURE_LABEL }}
                  </button>
                  <button type="button" class="atelier-ajouter atelier-ajouter-texte" @click="ajouterTexte(pageCourante.id)">
                    <span class="atelier-ajouter__plus" aria-hidden="true">+</span>{{ AJOUTER_TEXTE_LABEL }}
                  </button>
                  <button type="button" class="atelier-ajouter atelier-ajouter-rangee" @click="ajouterRangeeOuverte(pageCourante.id)">
                    <span class="atelier-ajouter__plus" aria-hidden="true">+</span>{{ AJOUTER_RANGEE_LABEL }}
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
                <p class="atelier-sources__vide">
                  {{ SOURCES_VIDE_TEXT }}
                </p>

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

    <!-- L'annonce du dernier déplacement, sur toutes les surfaces du Cahier. -->
    <p class="atelier-annonce" role="status" aria-live="polite">{{ annonce }}</p>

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
