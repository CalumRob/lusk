<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Variante E — une Page sur une grille de 6 colonnes. Chaque Bloc et chaque
 * cadre est un rectangle indépendant ; les lignes sont implicites. Deux modes
 * parents : Aperçu (page finie) et Modifier (Rédiger / Mise en page). Tous les
 * gestes de la grille passent par Pointer Events, y compris au doigt.
 */
import {
  ArrowLeftRight, ArrowUpDown, Frame, GripVertical, Image as ImageIcon, Plus, Trash2,
  Type as TypeIcon, X,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'

import type { CahierBloc } from '@/cahier/cahier'

import BlocContenu from './BlocContenu.vue'
import {
  COLONNES_GRILLE, ajouterBlocGrille, blocEnCellule, blocsDansCadre, blocsDansRect, cadreDeBloc,
  copierPageGrille, creerCadrePourSelection, creerPageGrille, deplacerBlocGrille, deplacerCadreGrille,
  dessinerCadre, finColonne, finLigne, insererBlocGrille, modeleGrille, nbLignes, nouveauBlocFigure,
  nouveauBlocTexte, pageGrille, porteeLibre, redimensionnerBlocGrille, redimensionnerCadreGrille,
  remplacerBlocGrille, retirerCadreGrille, rectDe, rectDeCadre, unitesLecture,
  type BlocGrille, type CadreGrille, type PageGrille, type RectGrille, type ResultatGrille,
} from './grille'
import {
  brancherActionsModeE, modeParentE, peutAnnulerE, peutRetablirE, sousModeE,
} from './modeE'
import { premiersMots } from './operations'
import PrototypeStatePanel from './PrototypeStatePanel.vue'

type BordBloc = 'gauche' | 'droite' | 'bas'
type BordCadre = 'gauche' | 'droite' | 'haut' | 'bas'

type Interaction =
  | {
      type: 'deplacer-bloc'
      id: string
      startX: number
      startY: number
      offsetCol: number
      offsetRow: number
      rectInitial: RectGrille
    }
  | { type: 'redimensionner-bloc'; id: string; bord: BordBloc; rectInitial: RectGrille }
  | { type: 'redimensionner-cadre'; id: string; bord: BordCadre; rectInitial: RectGrille }
  | {
      type: 'deplacer-cadre'
      id: string
      startX: number
      startY: number
      offsetCol: number
      offsetRow: number
      rectInitial: RectGrille
    }
  | { type: 'dessiner-rectangle'; startX: number; startY: number; startCol: number; startRow: number }

type Appui =
  | { type: 'bloc'; blocId: string; startX: number; startY: number }
  | { type: 'grille'; startX: number; startY: number; col: number; row: number }

type MenuAjout =
  | { type: 'frontiere'; frontiere: number; x: number; y: number }
  | { type: 'rect'; rect: RectGrille; x: number; y: number }

interface Fantome {
  rect: RectGrille
  valide: boolean
  raison?: string
  page?: PageGrille
  cadre: boolean
}

const DELAI_APPUI = 330
const SEUIL_MOUVEMENT = 8
const MAX_HISTORIQUE = 50

const edition = computed(() => modeParentE.value === 'modifier')
const maquette = computed(() => edition.value && sousModeE.value === 'maquette')
const rediger = computed(() => edition.value && sousModeE.value === 'rediger')
const apercu = computed(() => modeParentE.value === 'apercu')

const editionId = ref<string | null>(null)
const blocMobileSelectionne = ref<string | null>(null)
const cadreSurvol = ref<string | null>(null)
const selection = ref<string[]>([])
const selectionMultiple = ref(false)
const cadreSelectionne = ref<string | null>(null)
const message = ref<string | undefined>()
const fantome = ref<Fantome | null>(null)
const interaction = ref<Interaction | null>(null)
const menu = ref<MenuAjout | null>(null)
const grilleRef = ref<HTMLElement | null>(null)
const curseurRef = ref<HTMLElement | null>(null)
const celluleFocus = ref({ col: 1, row: 1 })
const curseurVisible = ref(false)

const passe = ref<PageGrille[]>([])
const futur = ref<PageGrille[]>([])
const peutAnnuler = computed(() => passe.value.length > 0)
const peutRetablir = computed(() => futur.value.length > 0)

watch(modeParentE, () => viderTransitoire())
watch(sousModeE, () => viderTransitoire())
watchEffect(() => {
  peutAnnulerE.value = peutAnnuler.value
  peutRetablirE.value = peutRetablir.value
})

let appui: Appui | null = null
let minuterie: ReturnType<typeof setTimeout> | null = null

const lignesAffichees = computed(() => {
  const base = nbLignes(pageGrille.value)
  const finFantome = fantome.value ? finLigne(fantome.value.rect) : 0
  return Math.max(base, finFantome, maquette.value ? base + 1 : base, 1)
})

const unites = computed(() => unitesLecture(pageGrille.value))

const selectionEncadrable = computed(() => selection.value.length > 0
  && selection.value.every((id) => {
    const bloc = pageGrille.value.blocs.find((courant) => courant.id === id)
    return Boolean(bloc && !cadreDeBloc(pageGrille.value, bloc))
  }))

const fantomeLabel = computed(() => {
  const actif = fantome.value
  if (!actif) return ''
  const colonnes = `${actif.rect.span} colonne${actif.rect.span > 1 ? 's' : ''} sur ${COLONNES_GRILLE}`
  const lignes = actif.rect.rowSpan > 1
    ? ` · ${actif.rect.rowSpan} lignes`
    : ''
  return `${colonnes}${lignes}`
})

const raisonAffichee = computed(() => message.value ?? fantome.value?.raison ?? '')

const blocsEntrants = computed<BlocGrille[]>(() => {
  const actif = fantome.value
  if (!actif?.cadre) return []
  const cible = blocsDansRect(pageGrille.value, actif.rect)
  const geste = interaction.value
  if (geste?.type !== 'redimensionner-cadre' && geste?.type !== 'deplacer-cadre') return cible
  const source = pageGrille.value.cadres.find((courant) => courant.id === geste.id)
  if (!source) return cible
  const anciens = new Set(blocsDansCadre(pageGrille.value, source).map((bloc) => bloc.id))
  return cible.filter((bloc) => !anciens.has(bloc.id))
})

const blocsSortants = computed<BlocGrille[]>(() => {
  const actif = fantome.value
  const geste = interaction.value
  if (!actif?.cadre) return []
  if (geste?.type !== 'redimensionner-cadre' && geste?.type !== 'deplacer-cadre') return []
  const source = pageGrille.value.cadres.find((courant) => courant.id === geste.id)
  if (!source) return []
  const cible = new Set(blocsDansRect(pageGrille.value, actif.rect).map((bloc) => bloc.id))
  return blocsDansCadre(pageGrille.value, source).filter((bloc) => !cible.has(bloc.id))
})

const etiquetteCurseur = computed(() => {
  const { col, row } = celluleFocus.value
  const bloc = blocEnCellule(pageGrille.value, col, row)
  const contenu = bloc ? `Bloc ${genre(bloc.bloc)}` : 'cellule vide'
  return `Cellule colonne ${col}, ligne ${row}, ${contenu}. Flèches pour changer de cellule, Entrée pour ${bloc ? 'sélectionner le Bloc' : 'ajouter un Bloc'}.`
})

function mots(bloc: CahierBloc, max = 30): string {
  return premiersMots(bloc, max)
}

function premiersMotsCourts(bloc: CahierBloc): string {
  if (bloc.kind !== 'text') return 'Figure'
  const texte = bloc.markdown
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!texte) return 'Texte vide'
  return texte.split(' ').slice(0, 2).join(' ')
}

function genre(bloc: CahierBloc): string {
  return bloc.kind === 'text' ? 'Texte' : 'Figure'
}

function styleRect(rect: RectGrille): Record<string, string> {
  return {
    gridColumn: `${rect.col} / span ${rect.span}`,
    gridRow: `${rect.row} / span ${rect.rowSpan}`,
  }
}

function styleBloc(bloc: BlocGrille): Record<string, string> {
  return styleRect(rectDe(bloc))
}

function styleCadre(cadre: CadreGrille): Record<string, string> {
  return styleRect(rectDeCadre(cadre))
}

function estSelectionne(blocId: string): boolean {
  return selection.value.includes(blocId)
}

function estEntrant(blocId: string): boolean {
  return blocsEntrants.value.some((bloc) => bloc.id === blocId)
}

function estSortant(blocId: string): boolean {
  return blocsSortants.value.some((bloc) => bloc.id === blocId)
}

function etiquetteBloc(bloc: BlocGrille): string {
  const rect = rectDe(bloc)
  if (maquette.value) {
    return `Bloc ${genre(bloc.bloc)} « ${mots(bloc.bloc, 24)} ». Colonnes ${rect.col} à ${finColonne(rect)}, lignes ${rect.row} à ${finLigne(rect)}. Flèches pour déplacer, Maj+flèches pour redimensionner, Suppr pour supprimer.`
  }
  return `Bloc ${genre(bloc.bloc)} « ${mots(bloc.bloc, 24)} »`
}

function etiquetteCadre(cadre: CadreGrille, bord: BordCadre): string {
  const rect = rectDeCadre(cadre)
  return `Cadre — colonnes ${rect.col} à ${finColonne(rect)}, lignes ${rect.row} à ${finLigne(rect)}. Bord ${bord}. Flèches pour déplacer, Maj+flèches pour redimensionner.`
}

function titrePoigneeBloc(bord: BordBloc): string {
  return bord === 'gauche'
    ? 'Réduire ou élargir le Bloc par la gauche'
    : bord === 'droite'
      ? 'Réduire ou élargir le Bloc par la droite'
      : 'Agrandir ou réduire le Bloc vers le bas'
}

/* --------------------------------------------------------------- grille */

function celluleSousPoint(event: { clientX: number; clientY: number }): { col: number; row: number } {
  const grille = grilleRef.value
  if (!grille) return { col: 1, row: 1 }
  const rect = grille.getBoundingClientRect()
  if (rect.width <= 0) return { col: 1, row: 1 }
  const largeur = rect.width / COLONNES_GRILLE
  const col = Math.max(1, Math.min(COLONNES_GRILLE,
    Math.floor((event.clientX - rect.left) / largeur) + 1))
  const guides = Array.from(grille.querySelectorAll<HTMLElement>('[data-guide-ligne]'))
  let row = guides.length || 1
  for (let index = 0; index < guides.length; index += 1) {
    const bounds = guides[index]!.getBoundingClientRect()
    if (event.clientY < bounds.bottom) {
      row = index + 1
      break
    }
  }
  return { col, row: Math.max(1, row) }
}

function poserFantome(resultat: ResultatGrille, rect: RectGrille, cadre: boolean): void {
  if (resultat.ok) {
    fantome.value = { rect, valide: true, page: resultat.page, cadre }
  } else {
    fantome.value = { rect, valide: false, raison: resultat.raison, cadre }
  }
}

function memesRect(a: RectGrille, b: RectGrille): boolean {
  return a.col === b.col && a.span === b.span && a.row === b.row && a.rowSpan === b.rowSpan
}

/* -------------------------------------------------------------- historique */

function viderTransitoire(): void {
  editionId.value = null
  blocMobileSelectionne.value = null
  selection.value = []
  cadreSelectionne.value = null
  message.value = undefined
  menu.value = null
  annulerInteraction()
  annulerAppui()
  fantome.value = null
}

function commitPage(page: PageGrille): void {
  passe.value.push(copierPageGrille(pageGrille.value))
  if (passe.value.length > MAX_HISTORIQUE) passe.value.shift()
  futur.value = []
  pageGrille.value = page
}

function annuler(): void {
  if (!edition.value) return
  const precedent = passe.value.pop()
  if (!precedent) return
  futur.value.push(copierPageGrille(pageGrille.value))
  pageGrille.value = precedent
  viderTransitoire()
}

function retablir(): void {
  if (!edition.value) return
  const suivant = futur.value.pop()
  if (!suivant) return
  passe.value.push(copierPageGrille(pageGrille.value))
  pageGrille.value = suivant
  viderTransitoire()
}

function appliquer(resultat: ResultatGrille): void {
  if (resultat.ok) {
    commitPage(resultat.page)
    message.value = undefined
  } else {
    message.value = resultat.raison
  }
}

/* ------------------------------------------------------------ sélection */

function selectionnerBloc(blocId: string, multiple = selectionMultiple.value): void {
  const deja = selection.value.includes(blocId)
  if (multiple) {
    selection.value = deja
      ? selection.value.filter((id) => id !== blocId)
      : [...selection.value, blocId]
  } else {
    selection.value = [blocId]
  }
  cadreSelectionne.value = null
}

function preparerSelectionGeste(blocId: string): void {
  if (!selection.value.includes(blocId)) {
    selection.value = selectionMultiple.value ? [...selection.value, blocId] : [blocId]
  }
  cadreSelectionne.value = null
}

function selectionnerCadre(event: PointerEvent, cadre: CadreGrille): void {
  event.stopPropagation()
  event.preventDefault()
  cadreSelectionne.value = cadre.id
  selection.value = []
  menu.value = null
  message.value = undefined
}

function survolerBloc(bloc: BlocGrille): void {
  if (!edition.value) return
  cadreSurvol.value = cadreDeBloc(pageGrille.value, bloc)?.id ?? null
}

function quitterBloc(): void {
  cadreSurvol.value = null
}

function ouvrirEdition(bloc: BlocGrille): void {
  if (!rediger.value || bloc.bloc.kind !== 'text') return
  editionId.value = bloc.bloc.id
}

function toucherBlocMobile(bloc: BlocGrille): void {
  if (blocMobileSelectionne.value === bloc.id) {
    ouvrirEdition(bloc)
    return
  }
  blocMobileSelectionne.value = bloc.id
}

function classeCadreBloc(bloc: BlocGrille): Record<string, boolean> {
  const cadre = cadreDeBloc(pageGrille.value, bloc)
  if (!cadre) return {}
  const rect = rectDe(bloc)
  const cadreRect = rectDeCadre(cadre)
  return {
    'proto-e__tuile--dans-cadre': true,
    'proto-e__tuile--bord-gauche': rect.col === cadreRect.col,
    'proto-e__tuile--bord-droite': finColonne(rect) === finColonne(cadreRect),
    'proto-e__tuile--bord-haut': rect.row === cadreRect.row,
    'proto-e__tuile--bord-bas': finLigne(rect) === finLigne(cadreRect),
  }
}

/* -------------------------------------------------------------- pointeur */

function estPetitEcran(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches
}

function demarrerMinuterie(action: () => void): void {
  annulerMinuterie()
  minuterie = setTimeout(() => {
    minuterie = null
    action()
  }, DELAI_APPUI)
}

function annulerMinuterie(): void {
  if (minuterie !== null) {
    clearTimeout(minuterie)
    minuterie = null
  }
}

function annulerAppui(): void {
  annulerMinuterie()
  appui = null
}

function demarrerDeplacement(bloc: BlocGrille, clientX: number, clientY: number): void {
  const point = celluleSousPoint({ clientX, clientY })
  interaction.value = {
    type: 'deplacer-bloc',
    id: bloc.id,
    startX: clientX,
    startY: clientY,
    offsetCol: Math.max(0, Math.min(bloc.span - 1, point.col - bloc.col)),
    offsetRow: Math.max(0, Math.min(bloc.rowSpan - 1, point.row - bloc.row)),
    rectInitial: rectDe(bloc),
  }
}

function demarrerRectangle(col: number, row: number, startX: number, startY: number): void {
  interaction.value = {
    type: 'dessiner-rectangle',
    startX,
    startY,
    startCol: col,
    startRow: row,
  }
}

function pointerDownBloc(event: PointerEvent, bloc: BlocGrille): void {
  if (!maquette.value || event.button !== 0) return
  event.stopPropagation()
  event.preventDefault()
  ;(event.currentTarget as HTMLElement).focus({ preventScroll: true })
  message.value = undefined
  menu.value = null
  if (event.pointerType === 'touch') {
    appui = { type: 'bloc', blocId: bloc.id, startX: event.clientX, startY: event.clientY }
    demarrerMinuterie(() => {
      const attente = appui
      if (!attente || attente.type !== 'bloc') return
      appui = null
      const courant = pageGrille.value.blocs.find((candidat) => candidat.id === attente.blocId)
      if (!courant) return
      preparerSelectionGeste(courant.id)
      demarrerDeplacement(courant, attente.startX, attente.startY)
    })
    ecouterPointeur()
    return
  }
  selectionnerBloc(bloc.id)
  demarrerDeplacement(bloc, event.clientX, event.clientY)
  ecouterPointeur()
}

function pointerDownPrise(event: PointerEvent, bloc: BlocGrille): void {
  if (event.button !== 0) return
  event.stopPropagation()
  event.preventDefault()
  message.value = undefined
  menu.value = null
  if (estPetitEcran()) {
    modeParentE.value = 'modifier'
    sousModeE.value = 'maquette'
    editionId.value = null
    selection.value = [bloc.id]
    selectionMultiple.value = false
    cadreSelectionne.value = null
    celluleFocus.value = { col: bloc.col, row: bloc.row }
    message.value = 'Déplacez le Bloc sur la grille.'
    return
  }
  selection.value = [bloc.id]
  cadreSelectionne.value = null
  interaction.value = {
    type: 'deplacer-bloc',
    id: bloc.id,
    startX: event.clientX,
    startY: event.clientY,
    offsetCol: 0,
    offsetRow: 0,
    rectInitial: rectDe(bloc),
  }
  ecouterPointeur()
}

function pointerDownPoigneeBloc(event: PointerEvent, bloc: BlocGrille, bord: BordBloc): void {
  if (event.button !== 0) return
  event.stopPropagation()
  event.preventDefault()
  message.value = undefined
  menu.value = null
  selection.value = [bloc.id]
  cadreSelectionne.value = null
  interaction.value = {
    type: 'redimensionner-bloc',
    id: bloc.id,
    bord,
    rectInitial: rectDe(bloc),
  }
  ecouterPointeur()
}

function pointerDownPoigneeCadre(event: PointerEvent, cadre: CadreGrille, bord: BordCadre): void {
  if (event.button !== 0) return
  event.stopPropagation()
  event.preventDefault()
  message.value = undefined
  menu.value = null
  cadreSelectionne.value = cadre.id
  selection.value = []
  interaction.value = {
    type: 'redimensionner-cadre',
    id: cadre.id,
    bord,
    rectInitial: rectDeCadre(cadre),
  }
  ecouterPointeur()
}

function pointerDownCadre(event: PointerEvent, cadre: CadreGrille): void {
  if (event.button !== 0) return
  event.stopPropagation()
  event.preventDefault()
  message.value = undefined
  menu.value = null
  cadreSelectionne.value = cadre.id
  selection.value = []
  const rect = rectDeCadre(cadre)
  const point = celluleSousPoint(event)
  interaction.value = {
    type: 'deplacer-cadre',
    id: cadre.id,
    startX: event.clientX,
    startY: event.clientY,
    offsetCol: Math.max(0, Math.min(rect.span - 1, point.col - rect.col)),
    offsetRow: Math.max(0, Math.min(rect.rowSpan - 1, point.row - rect.row)),
    rectInitial: rect,
  }
  ecouterPointeur()
}

function pointerDownGrille(event: PointerEvent): void {
  if (!maquette.value || event.button !== 0 || interaction.value) return
  const point = celluleSousPoint(event)
  celluleFocus.value = point
  const bloc = blocEnCellule(pageGrille.value, point.col, point.row)
  if (bloc) {
    if (event.pointerType === 'touch') {
      appui = { type: 'bloc', blocId: bloc.id, startX: event.clientX, startY: event.clientY }
      demarrerMinuterie(() => {
        const attente = appui
        if (!attente || attente.type !== 'bloc') return
        appui = null
        const courant = pageGrille.value.blocs.find((candidat) => candidat.id === attente.blocId)
        if (!courant) return
        preparerSelectionGeste(courant.id)
        demarrerDeplacement(courant, attente.startX, attente.startY)
      })
      ecouterPointeur()
    } else {
      selectionnerBloc(bloc.id)
    }
    return
  }
  event.preventDefault()
  selection.value = []
  cadreSelectionne.value = null
  message.value = undefined
  menu.value = null
  if (event.pointerType === 'touch') {
    appui = { type: 'grille', startX: event.clientX, startY: event.clientY, col: point.col, row: point.row }
    demarrerMinuterie(() => {
      const attente = appui
      if (!attente || attente.type !== 'grille') return
      appui = null
      demarrerRectangle(attente.col, attente.row, attente.startX, attente.startY)
    })
    ecouterPointeur()
  } else {
    demarrerRectangle(point.col, point.row, event.clientX, event.clientY)
    ecouterPointeur()
  }
}

function ecouterPointeur(): void {
  window.addEventListener('pointermove', pointerMove)
  window.addEventListener('pointerup', pointerUp, { once: true })
  window.addEventListener('pointercancel', pointerCancel, { once: true })
}

function retirerEcoute(): void {
  window.removeEventListener('pointermove', pointerMove)
  window.removeEventListener('pointerup', pointerUp)
  window.removeEventListener('pointercancel', pointerCancel)
}

function pointerMove(event: PointerEvent): void {
  if (appui) {
    const distance = Math.hypot(event.clientX - appui.startX, event.clientY - appui.startY)
    if (distance > SEUIL_MOUVEMENT) {
      annulerAppui()
      retirerEcoute()
    }
    return
  }
  const actif = interaction.value
  if (!actif) return
  if (actif.type === 'dessiner-rectangle') {
    event.preventDefault()
    const point = celluleSousPoint(event)
    const colMin = Math.min(actif.startCol, point.col)
    const colMax = Math.max(actif.startCol, point.col)
    const rowMin = Math.min(actif.startRow, point.row)
    const rowMax = Math.max(actif.startRow, point.row)
    fantome.value = {
      rect: { col: colMin, span: colMax - colMin + 1, row: rowMin, rowSpan: rowMax - rowMin + 1 },
      valide: true,
      cadre: false,
    }
    return
  }
  const point = celluleSousPoint(event)
  if (actif.type === 'deplacer-bloc') {
    const col = Math.max(1, Math.min(COLONNES_GRILLE - actif.rectInitial.span + 1,
      point.col - actif.offsetCol))
    const row = Math.max(1, point.row - actif.offsetRow)
    const rect = { ...actif.rectInitial, col, row }
    if (memesRect(rect, actif.rectInitial)) {
      fantome.value = null
      return
    }
    poserFantome(deplacerBlocGrille(pageGrille.value, actif.id, col, row), rect, false)
    return
  }
  if (actif.type === 'redimensionner-bloc') {
    const rect = { ...actif.rectInitial }
    if (actif.bord === 'droite') {
      rect.span = Math.max(1, Math.min(COLONNES_GRILLE - rect.col + 1,
        point.col - rect.col + 1))
    } else if (actif.bord === 'gauche') {
      const droite = finColonne(actif.rectInitial)
      rect.col = Math.max(1, Math.min(droite, point.col))
      rect.span = droite - rect.col + 1
    } else {
      rect.rowSpan = Math.max(1, point.row - rect.row + 1)
    }
    if (memesRect(rect, actif.rectInitial)) {
      fantome.value = null
      return
    }
    poserFantome(redimensionnerBlocGrille(pageGrille.value, actif.id, rect), rect, false)
    return
  }
  if (actif.type === 'deplacer-cadre') {
    const col = Math.max(1, Math.min(COLONNES_GRILLE - actif.rectInitial.span + 1,
      point.col - actif.offsetCol))
    const row = Math.max(1, point.row - actif.offsetRow)
    const rect = { ...actif.rectInitial, col, row }
    if (memesRect(rect, actif.rectInitial)) {
      fantome.value = null
      return
    }
    poserFantome(deplacerCadreGrille(pageGrille.value, actif.id, col, row), rect, true)
    return
  }
  const rect = { ...actif.rectInitial }
  if (actif.bord === 'droite') {
    rect.span = Math.max(1, Math.min(COLONNES_GRILLE - rect.col + 1,
      point.col - rect.col + 1))
  } else if (actif.bord === 'gauche') {
    const droite = finColonne(actif.rectInitial)
    rect.col = Math.max(1, Math.min(droite, point.col))
    rect.span = droite - rect.col + 1
  } else if (actif.bord === 'bas') {
    rect.rowSpan = Math.max(1, point.row - rect.row + 1)
  } else {
    const bas = finLigne(actif.rectInitial)
    rect.row = Math.max(1, Math.min(bas, point.row))
    rect.rowSpan = bas - rect.row + 1
  }
  if (memesRect(rect, actif.rectInitial)) {
    fantome.value = null
    return
  }
  poserFantome(redimensionnerCadreGrille(pageGrille.value, actif.id, rect), rect, true)
}

function pointerUp(event: PointerEvent): void {
  const attente = appui
  const actif = interaction.value
  const apercuLocal = fantome.value
  appui = null
  annulerMinuterie()
  if (!actif) {
    if (attente?.type === 'bloc') {
      const bloc = pageGrille.value.blocs.find((candidat) => candidat.id === attente.blocId)
      if (bloc) selectionnerBloc(bloc.id)
    } else if (attente?.type === 'grille') {
      clicCellule({ col: attente.col, row: attente.row }, event)
    }
    retirerEcoute()
    return
  }
  if (actif.type === 'dessiner-rectangle') {
    const distance = Math.hypot(event.clientX - actif.startX, event.clientY - actif.startY)
    const rect = distance < 6
      ? rectPourCellule(actif.startCol, actif.startRow)
      : apercuLocal?.rect ?? rectPourCellule(actif.startCol, actif.startRow)
    if (rect) {
      ouvrirMenuRect(rect, positionDepuisPoint(event.clientX, event.clientY))
    }
    retirerEcoute()
    interaction.value = null
    fantome.value = null
    return
  }
  if (apercuLocal?.valide && apercuLocal.page) {
    commitPage(apercuLocal.page)
    message.value = undefined
  } else if (apercuLocal?.raison) {
    message.value = apercuLocal.raison
  }
  retirerEcoute()
  interaction.value = null
  fantome.value = null
}

function pointerCancel(): void {
  annulerAppui()
  retirerEcoute()
  interaction.value = null
  fantome.value = null
}

function annulerInteraction(): void {
  retirerEcoute()
  interaction.value = null
  fantome.value = null
}

/* ------------------------------------------------------------- cellules */

function rectPourCellule(col: number, row: number): RectGrille | null {
  const span = porteeLibre(pageGrille.value, col, row)
  if (span < 1) return null
  return { col, span, row, rowSpan: 1 }
}

function positionDepuisPoint(clientX: number, clientY: number): { x: number; y: number } {
  return {
    x: Math.max(8, Math.min(clientX, window.innerWidth - 236)),
    y: Math.max(8, Math.min(clientY + 8, window.innerHeight - 60)),
  }
}

function positionDepuisElement(element: HTMLElement | null): { x: number; y: number } {
  if (!element) return { x: 8, y: 80 }
  const rect = element.getBoundingClientRect()
  return {
    x: Math.max(8, Math.min(rect.left, window.innerWidth - 236)),
    y: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 60)),
  }
}

function ouvrirMenuRect(rect: RectGrille, position: { x: number; y: number }): void {
  menu.value = { type: 'rect', rect, ...position }
  message.value = undefined
}

function ouvrirMenuCellule(col: number, row: number, position: { x: number; y: number }): void {
  const rect = rectPourCellule(col, row)
  if (!rect) {
    const bloc = blocEnCellule(pageGrille.value, col, row)
    if (bloc) selectionnerBloc(bloc.id)
    return
  }
  ouvrirMenuRect(rect, position)
}

function clicCellule(point: { col: number; row: number }, event: PointerEvent | MouseEvent): void {
  const position = positionDepuisPoint(event.clientX, event.clientY)
  ouvrirMenuCellule(point.col, point.row, position)
}

function ouvrirMenuPourCurseur(): void {
  const { col, row } = celluleFocus.value
  const bloc = blocEnCellule(pageGrille.value, col, row)
  if (bloc) {
    selectionnerBloc(bloc.id)
    return
  }
  ouvrirMenuCellule(col, row, positionDepuisElement(curseurRef.value))
  if (menu.value) {
    void nextTick(() => {
      document.querySelector<HTMLElement>('.proto-menu--flottant .proto-bouton')?.focus()
    })
  }
}

function ouvrirMenuFin(event: MouseEvent): void {
  ouvrirMenuRect(
    { col: 1, span: 6, row: nbLignes(pageGrille.value) + 1, rowSpan: 1 },
    positionDepuisElement(event.currentTarget as HTMLElement),
  )
}

/* --------------------------------------------------------------- clavier */

function toucheBloc(event: KeyboardEvent, bloc: BlocGrille): void {
  if (!maquette.value) return
  if (event.key === 'Escape') {
    annulerInteraction()
    selection.value = []
    message.value = undefined
    return
  }
  if (!event.key.startsWith('Arrow')) return
  event.preventDefault()
  const rect = rectDe(bloc)
  if (event.shiftKey) {
    const suivant = { ...rect }
    if (event.key === 'ArrowRight') {
      if (rect.span + 1 > COLONNES_GRILLE - rect.col + 1) return
      suivant.span += 1
    } else if (event.key === 'ArrowLeft') {
      if (rect.span <= 1) return
      suivant.span -= 1
    } else if (event.key === 'ArrowDown') {
      suivant.rowSpan += 1
    } else if (event.key === 'ArrowUp') {
      if (rect.rowSpan <= 1) return
      suivant.rowSpan -= 1
    }
    appliquer(redimensionnerBlocGrille(pageGrille.value, bloc.id, suivant))
    return
  }
  let col = rect.col
  let row = rect.row
  if (event.key === 'ArrowLeft') col -= 1
  else if (event.key === 'ArrowRight') col += 1
  else if (event.key === 'ArrowUp') row -= 1
  else if (event.key === 'ArrowDown') row += 1
  if (col < 1 || col + rect.span - 1 > COLONNES_GRILLE || row < 1) return
  appliquer(deplacerBlocGrille(pageGrille.value, bloc.id, col, row))
}

function toucheCadre(event: KeyboardEvent, cadre: CadreGrille): void {
  if (event.key === 'Escape') {
    annulerInteraction()
    cadreSelectionne.value = null
    message.value = undefined
    return
  }
  if (!event.key.startsWith('Arrow')) return
  event.preventDefault()
  const rect = rectDeCadre(cadre)
  if (event.shiftKey) {
    const suivant = { ...rect }
    if (event.key === 'ArrowRight') {
      if (rect.span + 1 > COLONNES_GRILLE - rect.col + 1) return
      suivant.span += 1
    } else if (event.key === 'ArrowLeft') {
      if (rect.span <= 1) return
      suivant.span -= 1
    } else if (event.key === 'ArrowDown') {
      suivant.rowSpan += 1
    } else if (event.key === 'ArrowUp') {
      if (rect.rowSpan <= 1) return
      suivant.rowSpan -= 1
    }
    appliquer(redimensionnerCadreGrille(pageGrille.value, cadre.id, suivant))
    return
  }
  let col = rect.col
  let row = rect.row
  if (event.key === 'ArrowLeft') col -= 1
  else if (event.key === 'ArrowRight') col += 1
  else if (event.key === 'ArrowUp') row -= 1
  else if (event.key === 'ArrowDown') row += 1
  if (col < 1 || col + rect.span - 1 > COLONNES_GRILLE || row < 1) return
  appliquer(deplacerCadreGrille(pageGrille.value, cadre.id, col, row))
}

function toucheCurseur(event: KeyboardEvent): void {
  if (!maquette.value) return
  if (event.key.startsWith('Arrow')) {
    event.preventDefault()
    const maxRow = Math.max(1, lignesAffichees.value)
    const col = Math.max(1, Math.min(COLONNES_GRILLE, celluleFocus.value.col
      + (event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0)))
    const row = Math.max(1, Math.min(maxRow, celluleFocus.value.row
      + (event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0)))
    celluleFocus.value = { col, row }
    return
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    ouvrirMenuPourCurseur()
  }
}

/* -------------------------------------------------------------- actions */

function encadrerSelection(): void {
  const resultat = creerCadrePourSelection(pageGrille.value, selection.value)
  if (!resultat.ok) {
    message.value = resultat.raison
    return
  }
  commitPage(resultat.page)
  selection.value = []
  message.value = undefined
}

function encadrerBloc(bloc: BlocGrille): void {
  const resultat = creerCadrePourSelection(pageGrille.value, [bloc.id])
  if (!resultat.ok) {
    message.value = resultat.raison
    return
  }
  commitPage(resultat.page)
  selection.value = []
  message.value = undefined
}

function retirerCadre(id = cadreSelectionne.value): void {
  if (!id) return
  commitPage(retirerCadreGrille(pageGrille.value, id))
  if (cadreSelectionne.value === id) cadreSelectionne.value = null
  message.value = undefined
}

function enregistrer(bloc: CahierBloc): void {
  if (bloc.kind === 'text' && !bloc.markdown.trim()) {
    supprimer(bloc)
    return
  }
  const actuel = pageGrille.value.blocs.find((courant) => courant.id === bloc.id)
  if (actuel?.bloc.kind === 'text' && bloc.kind === 'text'
    && actuel.bloc.markdown === bloc.markdown) {
    editionId.value = null
    return
  }
  commitPage(remplacerBlocGrille(pageGrille.value, bloc))
  editionId.value = null
}

function supprimerBlocs(ids: readonly string[]): void {
  if (ids.length === 0) return
  const blocs = pageGrille.value.blocs.filter((bloc) => !ids.includes(bloc.id))
  if (blocs.length === pageGrille.value.blocs.length) return
  commitPage({ ...pageGrille.value, blocs })
  selection.value = selection.value.filter((id) => !ids.includes(id))
  if (editionId.value && ids.includes(editionId.value)) editionId.value = null
  message.value = undefined
}

function supprimer(bloc: CahierBloc): void {
  supprimerBlocs([bloc.id])
}

function supprimerSelection(): void {
  supprimerBlocs(selection.value)
}

function reinitialiser(): void {
  commitPage(creerPageGrille())
  viderTransitoire()
}

/* ------------------------------------------------------------ insertion */

function frontiereValide(frontiere: number): boolean {
  const limite = nbLignes(pageGrille.value) + 1
  if (frontiere < 1 || frontiere > limite) return false
  const traverseBloc = pageGrille.value.blocs.some((bloc) =>
    bloc.row < frontiere && frontiere < bloc.row + bloc.rowSpan)
  const traverseCadre = pageGrille.value.cadres.some((cadre) =>
    cadre.row < frontiere && frontiere < cadre.row + cadre.rowSpan)
  return !traverseBloc && !traverseCadre
}

function frontiereSurCadre(frontiere: number): boolean {
  return pageGrille.value.cadres.some((cadre) =>
    frontiere === cadre.row || frontiere === cadre.row + cadre.rowSpan)
}

function ouvrirAjout(frontiere: number, event: MouseEvent): void {
  if (!frontiereValide(frontiere)) {
    message.value = 'Cette ligne traverse déjà un Bloc ou un cadre.'
    return
  }
  const position = positionDepuisElement(event.currentTarget as HTMLElement)
  menu.value = { type: 'frontiere', frontiere, ...position }
}

function ajouter(kind: 'text' | 'figure'): void {
  const cible = menu.value
  if (!cible) return
  const contenu = kind === 'text' ? nouveauBlocTexte() : nouveauBlocFigure()
  const resultat = cible.type === 'frontiere'
    ? insererBlocGrille(pageGrille.value, contenu, cible.frontiere)
    : ajouterBlocGrille(pageGrille.value, contenu, cible.rect)
  if (!resultat.ok) {
    message.value = resultat.raison
    menu.value = null
    return
  }
  commitPage(resultat.page)
  if (maquette.value) selection.value = [contenu.id]
  menu.value = null
  message.value = undefined
  if (kind === 'text' && rediger.value) editionId.value = contenu.id
}

function encadrerIci(): void {
  const cible = menu.value
  if (!cible || cible.type !== 'rect') return
  const avant = pageGrille.value.cadres.map((cadre) => cadre.id)
  const resultat = dessinerCadre(pageGrille.value, cible.rect)
  if (!resultat.ok) {
    message.value = resultat.raison
    menu.value = null
    return
  }
  commitPage(resultat.page)
  const nouveau = resultat.page.cadres.find((cadre) => !avant.includes(cadre.id))
  cadreSelectionne.value = nouveau?.id ?? null
  selection.value = []
  menu.value = null
  message.value = undefined
}

/* ------------------------------------------------------- clavier global */

function estChampDeSaisie(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element) return false
  if (element.isContentEditable) return true
  const tag = element.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

function surToucheGlobale(event: KeyboardEvent): void {
  if (estChampDeSaisie(event.target)) return
  const commande = event.ctrlKey || event.metaKey
  if (commande && (event.key === 'z' || event.key === 'Z')) {
    if (!edition.value) return
    event.preventDefault()
    if (event.shiftKey) retablir()
    else annuler()
    return
  }
  if (commande && (event.key === 'y' || event.key === 'Y')) {
    if (!edition.value) return
    event.preventDefault()
    retablir()
    return
  }
  if (event.key === 'Escape') {
    annulerInteraction()
    selection.value = []
    cadreSelectionne.value = null
    menu.value = null
    message.value = undefined
    return
  }
  if (edition.value && (event.key === 'Delete' || event.key === 'Backspace')) {
    if (selection.value.length) {
      event.preventDefault()
      supprimerSelection()
      return
    }
    if (cadreSelectionne.value) {
      event.preventDefault()
      retirerCadre()
    }
  }
}

function toucheBlocOuEdition(event: KeyboardEvent, bloc: BlocGrille): void {
  if (maquette.value) {
    toucheBloc(event, bloc)
    return
  }
  if (!rediger.value) return
  if (event.key === 'Enter' || event.key === ' ') {
    if (bloc.bloc.kind !== 'text') return
    event.preventDefault()
    ouvrirEdition(bloc)
  }
}

function surContextMenu(event: MouseEvent): void {
  if (maquette.value) event.preventDefault()
}

onMounted(() => {
  brancherActionsModeE({ annuler, retablir })
  window.addEventListener('keydown', surToucheGlobale, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', surToucheGlobale, true)
  brancherActionsModeE({ annuler: () => {}, retablir: () => {} })
  annulerInteraction()
  annulerAppui()
})
</script>

<template>
  <div class="proto proto-e">
    <div v-if="maquette" class="proto-e__outils">
        <button
          type="button"
          class="proto-e-act"
          :aria-pressed="selectionMultiple"
          title="Sélectionner plusieurs Blocs en tapant dessus"
          @click="selectionMultiple = !selectionMultiple"
        >
          <span>Sélection multiple</span>
        </button>
        <span v-if="selection.length" class="proto-e__selection">
          {{ selection.length }} Bloc{{ selection.length > 1 ? 's' : '' }} sélectionné{{ selection.length > 1 ? 's' : '' }}
        </span>
        <button
          v-if="selection.length"
          type="button"
          class="proto-e-act"
          :disabled="!selectionEncadrable"
          :title="selectionEncadrable
            ? 'Créer le plus petit cadre couvrant les Blocs sélectionnés'
            : 'Un Bloc déjà encadré ne peut pas entrer dans un autre cadre.'"
          @click="encadrerSelection"
        >
          <Frame :size="12" aria-hidden="true" /> <span>Encadrer</span>
        </button>
        <span v-if="raisonAffichee" class="proto-e__message" role="status">{{ raisonAffichee }}</span>
        <span v-else-if="!selection.length && !cadreSelectionne" class="proto-e__message">
          Touchez une cellule vide pour ajouter, un Bloc pour le sélectionner.
        </span>
      </div>

    <!-- Grille de 6 colonnes ; les lignes sont implicites. -->
    <div
      ref="grilleRef"
      class="proto-e__grille"
      :class="{
        'proto-e__grille--maquette': maquette,
        'proto-e__grille--rediger': rediger,
        'proto-e__grille--apercu': apercu,
        'proto-e__grille--geste': interaction !== null,
      }"
      @pointerdown="maquette ? pointerDownGrille($event) : undefined"
      @contextmenu="surContextMenu"
    >
      <template v-if="maquette">
        <div
          v-for="n in 5"
          :key="`guide-col-${n}`"
          class="proto-e__guide-col"
          :style="{ left: `${(n / 6) * 100}%` }"
          aria-hidden="true"
        />
      </template>

      <div
        v-for="n in lignesAffichees"
        :key="`guide-ligne-${n}`"
        class="proto-e__guide-ligne"
        :class="{ 'proto-e__guide-ligne--maquette': maquette }"
        :style="{ gridRow: `${n} / span 1`, gridColumn: '1 / -1' }"
        data-guide-ligne
      >
        <button
          v-if="(rediger || maquette) && frontiereValide(n) && !frontiereSurCadre(n)"
          type="button"
          class="proto-e__insertion"
          :aria-label="`Insérer un Bloc avant la ligne ${n}`"
          :title="`Insérer un Bloc avant la ligne ${n}`"
          @pointerdown.stop
          @click="ouvrirAjout(n, $event)"
        >
          <Plus :size="12" aria-hidden="true" />
        </button>
      </div>

      <button
        v-if="maquette"
        ref="curseurRef"
        type="button"
        class="proto-e__curseur"
        :class="{ 'proto-e__curseur--visible': curseurVisible }"
        :style="styleRect({ col: celluleFocus.col, span: 1, row: celluleFocus.row, rowSpan: 1 })"
        :aria-label="etiquetteCurseur"
        @focus="curseurVisible = true"
        @blur="curseurVisible = false"
        @keydown="toucheCurseur"
      />

      <!-- Les cadres sont dessinés derrière les Blocs ; aucun libellé. -->
      <div
        v-for="cadre in pageGrille.cadres"
        :key="cadre.id"
        class="proto-e__cadre"
        :class="{
          'proto-e__cadre--maquette': maquette,
          'proto-e__cadre--survol': cadreSurvol === cadre.id,
          'proto-e__cadre--selectionne': cadreSelectionne === cadre.id,
        }"
        :style="styleCadre(cadre)"
        :data-cadre="cadre.id"
      >
        <template v-if="edition">
          <span
            class="proto-e__cadre-hit proto-e__cadre-hit--haut"
            aria-hidden="true"
            @pointerdown.stop="selectionnerCadre($event, cadre)"
          />
          <span
            class="proto-e__cadre-hit proto-e__cadre-hit--bas"
            aria-hidden="true"
            @pointerdown.stop="selectionnerCadre($event, cadre)"
          />
          <span
            class="proto-e__cadre-hit proto-e__cadre-hit--gauche"
            aria-hidden="true"
            @pointerdown.stop="selectionnerCadre($event, cadre)"
          />
          <span
            class="proto-e__cadre-hit proto-e__cadre-hit--droite"
            aria-hidden="true"
            @pointerdown.stop="selectionnerCadre($event, cadre)"
          />
          <button
            type="button"
            class="proto-e-act proto-e-act--danger proto-e__retirer-cadre"
            aria-label="Retirer le cadre"
            title="Retirer le cadre"
            @pointerdown.stop
            @click.stop="retirerCadre(cadre.id)"
          >
            <Frame :size="13" aria-hidden="true" />
            <span>Retirer le cadre</span>
          </button>
        </template>
        <template v-if="maquette">
          <button
            type="button"
            class="proto-e-handle proto-e__prise-cadre"
            :aria-label="`Déplacer le cadre — colonnes ${cadre.col} à ${finColonne(rectDeCadre(cadre))}, lignes ${cadre.row} à ${finLigne(rectDeCadre(cadre))}`"
            :title="`Déplacer le cadre (sans ses Blocs)`"
            @pointerdown="pointerDownCadre($event, cadre)"
            @keydown="toucheCadre($event, cadre)"
          >
            <GripVertical :size="14" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="proto-e-handle proto-e__poignee-cadre proto-e__poignee-cadre--haut"
            :aria-label="etiquetteCadre(cadre, 'haut')"
            :title="etiquetteCadre(cadre, 'haut')"
            data-fleches-locales
            @pointerdown="pointerDownPoigneeCadre($event, cadre, 'haut')"
            @keydown="toucheCadre($event, cadre)"
          >
            <ArrowUpDown :size="14" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="proto-e-handle proto-e__poignee-cadre proto-e__poignee-cadre--bas"
            :aria-label="etiquetteCadre(cadre, 'bas')"
            :title="etiquetteCadre(cadre, 'bas')"
            data-fleches-locales
            @pointerdown="pointerDownPoigneeCadre($event, cadre, 'bas')"
            @keydown="toucheCadre($event, cadre)"
          >
            <ArrowUpDown :size="14" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="proto-e-handle proto-e__poignee-cadre proto-e__poignee-cadre--gauche"
            :aria-label="etiquetteCadre(cadre, 'gauche')"
            :title="etiquetteCadre(cadre, 'gauche')"
            data-fleches-locales
            @pointerdown="pointerDownPoigneeCadre($event, cadre, 'gauche')"
            @keydown="toucheCadre($event, cadre)"
          >
            <ArrowLeftRight :size="14" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="proto-e-handle proto-e__poignee-cadre proto-e__poignee-cadre--droite"
            :aria-label="etiquetteCadre(cadre, 'droite')"
            :title="etiquetteCadre(cadre, 'droite')"
            data-fleches-locales
            @pointerdown="pointerDownPoigneeCadre($event, cadre, 'droite')"
            @keydown="toucheCadre($event, cadre)"
          >
            <ArrowLeftRight :size="14" aria-hidden="true" />
          </button>
        </template>
      </div>

      <!-- Les Blocs. -->
      <article
        v-for="bloc in pageGrille.blocs"
        :key="bloc.id"
        class="proto-e__tuile"
        :class="[classeCadreBloc(bloc), {
          'proto-e__tuile--maquette': maquette,
          'proto-e__tuile--rediger': rediger,
          'proto-e__tuile--apercu': apercu,
          'proto-e__tuile--selectionnee': estSelectionne(bloc.id),
          'proto-e__tuile--entrant': estEntrant(bloc.id),
          'proto-e__tuile--sortant': estSortant(bloc.id),
        }]"
        :style="styleBloc(bloc)"
        :tabindex="apercu ? -1 : 0"
        :data-bloc-id="bloc.id"
        role="group"
        :aria-label="etiquetteBloc(bloc)"
        data-fleches-locales
        @pointerenter="survolerBloc(bloc)"
        @pointerleave="quitterBloc()"
        @pointerdown="maquette ? pointerDownBloc($event, bloc) : undefined"
        @keydown="toucheBlocOuEdition($event, bloc)"
        @click="rediger ? ouvrirEdition(bloc) : undefined"
        @contextmenu="surContextMenu"
      >
        <template v-if="maquette">
          <div class="proto-e__tuile-entete">
            <span class="proto-e__tuile-icone" aria-hidden="true">
              <TypeIcon v-if="bloc.bloc.kind === 'text'" :size="12" />
              <ImageIcon v-else :size="12" />
            </span>
            <span class="proto-e__genre">{{ genre(bloc.bloc) }}</span>
            <span class="proto-e__portee">{{ bloc.span }} / 6</span>
          </div>
          <p class="proto-e__tuile-mots proto-e__tuile-mots--long">{{ premiersMots(bloc.bloc, 64) }}</p>
          <p class="proto-e__tuile-mots proto-e__tuile-mots--court">{{ premiersMotsCourts(bloc.bloc) }}</p>

          <div class="proto-e__chrome-bloc">
            <button
              type="button"
              class="proto-e-handle proto-e__prise"
              :aria-label="`Déplacer « ${mots(bloc.bloc, 24)} »`"
              :title="`Déplacer « ${mots(bloc.bloc, 24)} »`"
              @pointerdown.stop="pointerDownBloc($event, bloc)"
              @click.stop
            >
              <GripVertical :size="12" aria-hidden="true" />
            </button>
            <div class="proto-e-actgroupe proto-e__actions-bloc" @pointerdown.stop>
              <button
                type="button"
                class="proto-e-act"
                :aria-label="cadreDeBloc(pageGrille, bloc)
                  ? 'Ce Bloc est déjà dans un cadre.'
                  : `Encadrer « ${mots(bloc.bloc, 24)} »`"
                :disabled="!!cadreDeBloc(pageGrille, bloc)"
                :title="cadreDeBloc(pageGrille, bloc)
                  ? 'Ce Bloc est déjà dans un cadre.'
                  : `Encadrer « ${mots(bloc.bloc, 24)} »`"
                @click.stop="encadrerBloc(bloc)"
              >
                <Frame :size="12" aria-hidden="true" /> <span>Encadrer</span>
              </button>
              <button
                type="button"
                class="proto-e-act proto-e-act--danger"
                :aria-label="`Supprimer « ${mots(bloc.bloc, 24)} »`"
                :title="`Supprimer « ${mots(bloc.bloc, 24)} »`"
                @click.stop="supprimer(bloc.bloc)"
              >
                <Trash2 :size="12" aria-hidden="true" /> <span>Supprimer</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            class="proto-e-handle proto-e__poignee-tuile proto-e__poignee-tuile--gauche"
            :aria-label="titrePoigneeBloc('gauche')"
            :title="titrePoigneeBloc('gauche')"
            @pointerdown.stop="pointerDownPoigneeBloc($event, bloc, 'gauche')"
          >
            <ArrowLeftRight :size="12" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="proto-e-handle proto-e__poignee-tuile proto-e__poignee-tuile--droite"
            :aria-label="titrePoigneeBloc('droite')"
            :title="titrePoigneeBloc('droite')"
            @pointerdown.stop="pointerDownPoigneeBloc($event, bloc, 'droite')"
          >
            <ArrowLeftRight :size="12" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="proto-e-handle proto-e__poignee-tuile proto-e__poignee-tuile--bas"
            :aria-label="titrePoigneeBloc('bas')"
            :title="titrePoigneeBloc('bas')"
            @pointerdown.stop="pointerDownPoigneeBloc($event, bloc, 'bas')"
          >
            <ArrowUpDown :size="12" aria-hidden="true" />
          </button>
        </template>

        <template v-else-if="rediger">
          <BlocContenu
            :bloc="bloc.bloc"
            :editing="editionId === bloc.bloc.id"
            @enregistrer="enregistrer"
            @annuler="editionId = null"
          />
          <div class="proto-e__chrome-bloc">
            <button
              type="button"
              class="proto-e-handle proto-e__prise"
              :aria-label="`Déplacer « ${mots(bloc.bloc, 24)} »`"
              :title="`Déplacer « ${mots(bloc.bloc, 24)} »`"
              @pointerdown="pointerDownPrise($event, bloc)"
              @click.stop
            >
              <GripVertical :size="12" aria-hidden="true" />
            </button>
            <div class="proto-e-actgroupe proto-e__actions-bloc" @pointerdown.stop>
              <button
                type="button"
                class="proto-e-act"
                :aria-label="cadreDeBloc(pageGrille, bloc)
                  ? 'Ce Bloc est déjà dans un cadre.'
                  : `Encadrer « ${mots(bloc.bloc, 24)} »`"
                :disabled="!!cadreDeBloc(pageGrille, bloc)"
                :title="cadreDeBloc(pageGrille, bloc)
                  ? 'Ce Bloc est déjà dans un cadre.'
                  : `Encadrer « ${mots(bloc.bloc, 24)} »`"
                @click.stop="encadrerBloc(bloc)"
              >
                <Frame :size="12" aria-hidden="true" /> <span>Encadrer</span>
              </button>
              <button
                type="button"
                class="proto-e-act proto-e-act--danger"
                :aria-label="`Supprimer « ${mots(bloc.bloc, 24)} »`"
                :title="`Supprimer « ${mots(bloc.bloc, 24)} »`"
                @click.stop="supprimer(bloc.bloc)"
              >
                <Trash2 :size="12" aria-hidden="true" /> <span>Supprimer</span>
              </button>
            </div>
          </div>
        </template>

        <BlocContenu v-else :bloc="bloc.bloc" />
      </article>

      <div
        v-if="fantome"
        class="proto-e__fantome"
        :class="{
          'proto-e__fantome--refus': !fantome.valide,
          'proto-e__fantome--cadre': fantome.cadre,
        }"
        :style="styleRect(fantome.rect)"
        aria-hidden="true"
      >
        <span class="proto-e__fantome-label">{{ fantomeLabel }}</span>
      </div>

      <button
        v-if="maquette"
        type="button"
        class="proto-e__ajout-fin"
        :style="{ gridColumn: '1 / -1', gridRow: `${nbLignes(pageGrille) + 1} / span 1` }"
        :aria-label="`Ajouter un Bloc après la ligne ${nbLignes(pageGrille)}`"
        title="Ajouter un Bloc de 6 colonnes à la fin"
        @click="ouvrirMenuFin"
      >
        <Plus :size="14" aria-hidden="true" /> <span>Ajouter un Bloc</span>
      </button>
    </div>

    <!-- Téléphone : lecture empilée ; en Rédiger, les actions apparaissent au toucher. -->
    <div v-if="!maquette" class="proto-e__mobile" :class="{ 'proto-e__mobile--apercu': apercu }">
      <template v-for="unite in unites" :key="unite.type === 'cadre' ? unite.cadre.id : unite.bloc.id">
        <div v-if="unite.type === 'cadre'" class="proto-e__mobile-cadre" :data-cadre="unite.cadre.id">
          <template v-for="bloc in unite.blocs" :key="bloc.id">
            <div v-if="rediger" class="proto-e__mobile-bloc" :class="{ 'proto-e__mobile-bloc--actif': blocMobileSelectionne === bloc.id }" :data-bloc-id="bloc.id" @pointerdown.stop="toucherBlocMobile(bloc)">
              <button
                type="button"
                class="proto-e-handle proto-e__prise proto-e__prise--mobile"
                :aria-label="`Déplacer « ${mots(bloc.bloc, 24)} »`"
                :title="`Déplacer « ${mots(bloc.bloc, 24)} »`"
                @pointerdown.stop="pointerDownPrise($event, bloc)"
                @click.stop
              >
                <GripVertical :size="12" aria-hidden="true" />
              </button>
              <BlocContenu
                :bloc="bloc.bloc"
                :editing="editionId === bloc.bloc.id"
                @enregistrer="enregistrer"
                @annuler="editionId = null"
              />
              <div class="proto-e-actgroupe proto-e__actions-bloc" @pointerdown.stop>
                <button
                  type="button"
                  class="proto-e-act"
                  :aria-label="cadreDeBloc(pageGrille, bloc)
                    ? 'Ce Bloc est déjà dans un cadre.'
                    : `Encadrer « ${mots(bloc.bloc, 24)} »`"
                  :disabled="!!cadreDeBloc(pageGrille, bloc)"
                  :title="cadreDeBloc(pageGrille, bloc)
                    ? 'Ce Bloc est déjà dans un cadre.'
                    : `Encadrer « ${mots(bloc.bloc, 24)} »`"
                  @click.stop="encadrerBloc(bloc)"
                >
                  <Frame :size="12" aria-hidden="true" /> <span>Encadrer</span>
                </button>
                <button
                  type="button"
                  class="proto-e-act proto-e-act--danger"
                  :aria-label="`Supprimer « ${mots(bloc.bloc, 24)} »`"
                  :title="`Supprimer « ${mots(bloc.bloc, 24)} »`"
                  @click.stop="supprimer(bloc.bloc)"
                >
                  <Trash2 :size="12" aria-hidden="true" /> <span>Supprimer</span>
                </button>
              </div>
            </div>
            <div v-else class="proto-e__mobile-bloc" :data-bloc-id="bloc.id">
              <BlocContenu :bloc="bloc.bloc" />
            </div>
          </template>
          <p v-if="rediger && unite.blocs.length === 0" class="proto-vide">Cadre vide.</p>
        </div>
        <div v-else class="proto-e__mobile-suite">
          <div v-if="rediger" class="proto-e__mobile-bloc" :class="{ 'proto-e__mobile-bloc--actif': blocMobileSelectionne === unite.bloc.id }" :data-bloc-id="unite.bloc.id" @pointerdown.stop="toucherBlocMobile(unite.bloc)">
            <button
              type="button"
              class="proto-e-handle proto-e__prise proto-e__prise--mobile"
              :aria-label="`Déplacer « ${mots(unite.bloc.bloc, 24)} »`"
              :title="`Déplacer « ${mots(unite.bloc.bloc, 24)} »`"
              @pointerdown.stop="pointerDownPrise($event, unite.bloc)"
              @click.stop
            >
              <GripVertical :size="12" aria-hidden="true" />
            </button>
            <BlocContenu
              :bloc="unite.bloc.bloc"
              :editing="editionId === unite.bloc.bloc.id"
              @enregistrer="enregistrer"
              @annuler="editionId = null"
            />
            <div class="proto-e-actgroupe proto-e__actions-bloc" @pointerdown.stop>
              <button
                type="button"
                class="proto-e-act"
                :aria-label="cadreDeBloc(pageGrille, unite.bloc)
                  ? 'Ce Bloc est déjà dans un cadre.'
                  : `Encadrer « ${mots(unite.bloc.bloc, 24)} »`"
                :disabled="!!cadreDeBloc(pageGrille, unite.bloc)"
                :title="cadreDeBloc(pageGrille, unite.bloc)
                  ? 'Ce Bloc est déjà dans un cadre.'
                  : `Encadrer « ${mots(unite.bloc.bloc, 24)} »`"
                @click.stop="encadrerBloc(unite.bloc)"
              >
                <Frame :size="12" aria-hidden="true" /> <span>Encadrer</span>
              </button>
              <button
                type="button"
                class="proto-e-act proto-e-act--danger"
                :aria-label="`Supprimer « ${mots(unite.bloc.bloc, 24)} »`"
                :title="`Supprimer « ${mots(unite.bloc.bloc, 24)} »`"
                @click.stop="supprimer(unite.bloc.bloc)"
              >
                <Trash2 :size="12" aria-hidden="true" /> <span>Supprimer</span>
              </button>
            </div>
          </div>
          <div v-else class="proto-e__mobile-bloc" :data-bloc-id="unite.bloc.id">
            <BlocContenu :bloc="unite.bloc.bloc" />
          </div>
        </div>
      </template>
    </div>

    <div v-if="rediger" class="proto-e__bas">
      <button
        type="button"
        class="proto-e-act"
        @click="ouvrirAjout(nbLignes(pageGrille) + 1, $event)"
      >
        <Plus :size="14" aria-hidden="true" /> <span>Ajouter un Bloc à la fin</span>
      </button>
    </div>

    <button
      v-if="menu"
      type="button"
      class="proto-menu__fond"
      aria-label="Fermer le menu d’ajout"
      @click="menu = null"
    />
    <div
      v-if="menu"
      class="proto-menu proto-menu--flottant"
      role="group"
      aria-label="Ajouter un Bloc"
      :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
    >
      <span class="proto-menu__titre">{{ menu.type === 'rect' ? 'Ajouter' : 'Insérer' }}</span>
      <button type="button" class="proto-e-act" @click="ajouter('text')">Texte</button>
      <button type="button" class="proto-e-act" @click="ajouter('figure')">Figure</button>
      <button
        v-if="menu.type === 'rect'"
        type="button"
        class="proto-e-act"
        title="Créer un cadre exactement sur cette zone"
        @click="encadrerIci"
      >
        <Frame :size="12" aria-hidden="true" /> <span>Encadrer ici</span>
      </button>
      <button type="button" class="proto-e-act" aria-label="Fermer" title="Fermer" @click="menu = null">
        <X :size="14" aria-hidden="true" />
      </button>
    </div>

    <PrototypeStatePanel v-if="edition" :model="modeleGrille(pageGrille)" @reinitialiser="reinitialiser" />
  </div>
</template>
