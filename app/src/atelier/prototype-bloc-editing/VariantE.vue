<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Variante E — une Page sur une grille de 6 colonnes. Chaque Bloc et chaque
 * cadre est un rectangle indépendant ; les lignes sont implicites. Les gestes
 * de mise en page (déplacer, redimensionner, encadrer, dessiner un cadre)
 * refusent une place impossible avec une raison, au lieu de réorganiser les
 * autres lignes.
 */
import { ArrowLeftRight, ArrowUpDown, GripVertical, Pencil, Plus, Trash2, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import IconButton from '@/atelier/IconButton.vue'
import type { CahierBloc } from '@/cahier/cahier'

import BlocContenu from './BlocContenu.vue'
import {
  COLONNES_GRILLE, blocsDansCadre, blocsDansRect, cadreDeBloc, creerCadrePourSelection,
  dessinerCadre, deplacerBlocGrille, deplacerCadreGrille, finColonne, finLigne, insererBlocGrille,
  modeleGrille, nbLignes, nouveauBlocFigure, nouveauBlocTexte, pageGrille, reinitialiserPageGrille,
  redimensionnerBlocGrille, redimensionnerCadreGrille, remplacerBlocGrille, retirerBlocGrille,
  retirerCadreGrille, rectDe, rectDeCadre, unitesLecture,
  type BlocGrille, type CadreGrille, type PageGrille, type RectGrille, type ResultatGrille,
} from './grille'
import { premiersMots } from './operations'
import PrototypeStatePanel from './PrototypeStatePanel.vue'

type ModeE = 'rediger' | 'maquette'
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
  | { type: 'dessiner-cadre'; startX: number; startY: number; startCol: number; startRow: number }

interface Fantome {
  rect: RectGrille
  valide: boolean
  raison?: string
  page?: PageGrille
  cadre: boolean
}

const mode = ref<ModeE>('rediger')
const editionId = ref<string | null>(null)
const selection = ref<string[]>([])
const cadreSelectionne = ref<string | null>(null)
const message = ref<string | undefined>()
const fantome = ref<Fantome | null>(null)
const interaction = ref<Interaction | null>(null)
const ajout = ref<{ frontiere: number; x: number; y: number } | null>(null)
const grilleRef = ref<HTMLElement | null>(null)

const lignesAffichees = computed(() => {
  const base = nbLignes(pageGrille.value)
  const finFantome = fantome.value ? finLigne(fantome.value.rect) : 0
  return Math.max(base, finFantome, mode.value === 'maquette' ? base + 1 : base, 1)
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
  if (geste?.type !== 'redimensionner-cadre') return cible
  const source = pageGrille.value.cadres.find((courant) => courant.id === geste.id)
  if (!source) return cible
  const anciens = new Set(blocsDansCadre(pageGrille.value, source).map((bloc) => bloc.id))
  return cible.filter((bloc) => !anciens.has(bloc.id))
})

const blocsSortants = computed<BlocGrille[]>(() => {
  const actif = fantome.value
  const geste = interaction.value
  if (!actif?.cadre || geste?.type !== 'redimensionner-cadre') return []
  const source = pageGrille.value.cadres.find((courant) => courant.id === geste.id)
  if (!source) return []
  const cible = new Set(blocsDansRect(pageGrille.value, actif.rect).map((bloc) => bloc.id))
  return blocsDansCadre(pageGrille.value, source).filter((bloc) => !cible.has(bloc.id))
})

function mots(bloc: CahierBloc, max = 30): string {
  return premiersMots(bloc, max)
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
  if (mode.value === 'maquette') {
    return `Bloc ${genre(bloc.bloc)} « ${mots(bloc.bloc, 24)} ». Colonnes ${rect.col} à ${finColonne(rect)}, lignes ${rect.row} à ${finLigne(rect)}. Flèches pour déplacer, Maj+flèches pour redimensionner.`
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

/* ------------------------------------------------------------- grille */

function celluleSousPoint(event: { clientX: number; clientY: number }): { col: number; row: number } {
  const grille = grilleRef.value
  if (!grille) return { col: 1, row: 1 }
  const rect = grille.getBoundingClientRect()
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

function cadreAuPoint(col: number, row: number): CadreGrille | null {
  return pageGrille.value.cadres.find((cadre) => {
    const rect = rectDeCadre(cadre)
    return col >= rect.col && col <= finColonne(rect)
      && row >= rect.row && row <= finLigne(rect)
  }) ?? null
}

function poserFantome(resultat: ResultatGrille, rect: RectGrille, cadre: boolean): void {
  if (resultat.ok) {
    fantome.value = { rect, valide: true, page: resultat.page, cadre }
  } else {
    fantome.value = { rect, valide: false, raison: resultat.raison, cadre }
  }
}

function appliquer(resultat: ResultatGrille): void {
  if (resultat.ok) {
    pageGrille.value = resultat.page
    message.value = undefined
  } else {
    message.value = resultat.raison
  }
}

/* ------------------------------------------------------------ sélection */

function pointerDownBloc(event: PointerEvent, bloc: BlocGrille): void {
  if (mode.value !== 'maquette' || event.button !== 0) return
  event.stopPropagation()
  event.preventDefault()
  ;(event.currentTarget as HTMLElement).focus()
  message.value = undefined
  cadreSelectionne.value = null
  const deja = selection.value.includes(bloc.id)
  if (event.shiftKey || event.ctrlKey || event.metaKey) {
    selection.value = deja
      ? selection.value.filter((id) => id !== bloc.id)
      : [...selection.value, bloc.id]
  } else if (!deja) {
    selection.value = [bloc.id]
  }
  const point = celluleSousPoint(event)
  interaction.value = {
    type: 'deplacer-bloc',
    id: bloc.id,
    startX: event.clientX,
    startY: event.clientY,
    offsetCol: Math.max(0, Math.min(bloc.span - 1, point.col - bloc.col)),
    offsetRow: Math.max(0, Math.min(bloc.rowSpan - 1, point.row - bloc.row)),
    rectInitial: rectDe(bloc),
  }
  ecouterPointeur()
}

function pointerDownPrise(event: PointerEvent, bloc: BlocGrille): void {
  if (event.button !== 0) return
  event.stopPropagation()
  event.preventDefault()
  message.value = undefined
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
  message.value = undefined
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
  message.value = undefined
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

function pointerDownGrille(event: PointerEvent): void {
  if (mode.value !== 'maquette' || event.button !== 0 || interaction.value) return
  const point = celluleSousPoint(event)
  const cadre = cadreAuPoint(point.col, point.row)
  if (cadre) {
    cadreSelectionne.value = cadre.id
    selection.value = []
    message.value = undefined
    return
  }
  event.preventDefault()
  selection.value = []
  cadreSelectionne.value = null
  message.value = undefined
  interaction.value = {
    type: 'dessiner-cadre',
    startX: event.clientX,
    startY: event.clientY,
    startCol: point.col,
    startRow: point.row,
  }
  ecouterPointeur()
}

/* ------------------------------------------------------------- pointeur */

function ecouterPointeur(): void {
  window.addEventListener('pointermove', pointerMove)
  window.addEventListener('pointerup', pointerUp, { once: true })
  window.addEventListener('pointercancel', pointerUp, { once: true })
}

function retirerEcoute(): void {
  window.removeEventListener('pointermove', pointerMove)
  window.removeEventListener('pointerup', pointerUp)
  window.removeEventListener('pointercancel', pointerUp)
}

function pointerMove(event: PointerEvent): void {
  const actif = interaction.value
  if (!actif) return
  const point = celluleSousPoint(event)
  if (actif.type === 'deplacer-bloc') {
    const col = Math.max(1, Math.min(COLONNES_GRILLE - actif.rectInitial.span + 1,
      point.col - actif.offsetCol))
    const row = Math.max(1, point.row - actif.offsetRow)
    const rect = { ...actif.rectInitial, col, row }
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
    poserFantome(redimensionnerBlocGrille(pageGrille.value, actif.id, rect), rect, false)
    return
  }
  if (actif.type === 'redimensionner-cadre') {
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
    poserFantome(redimensionnerCadreGrille(pageGrille.value, actif.id, rect), rect, true)
    return
  }
  const colMin = Math.min(actif.startCol, point.col)
  const colMax = Math.max(actif.startCol, point.col)
  const rowMin = Math.min(actif.startRow, point.row)
  const rowMax = Math.max(actif.startRow, point.row)
  const rect: RectGrille = {
    col: colMin,
    span: colMax - colMin + 1,
    row: rowMin,
    rowSpan: rowMax - rowMin + 1,
  }
  poserFantome(dessinerCadre(pageGrille.value, rect), rect, true)
}

function pointerUp(event: PointerEvent): void {
  const actif = interaction.value
  const apercu = fantome.value
  if (apercu?.valide && apercu.page) {
    if (actif?.type === 'dessiner-cadre') {
      const distance = Math.hypot(event.clientX - actif.startX, event.clientY - actif.startY)
      if (distance < 6) {
        retirerEcoute()
        interaction.value = null
        fantome.value = null
        return
      }
    }
    const avant = pageGrille.value.cadres.map((cadre) => cadre.id)
    pageGrille.value = apercu.page
    if (actif?.type === 'dessiner-cadre') {
      const nouveau = pageGrille.value.cadres.find((cadre) => !avant.includes(cadre.id))
      cadreSelectionne.value = nouveau?.id ?? null
      selection.value = []
    }
    message.value = undefined
  } else if (apercu?.raison) {
    message.value = apercu.raison
  }
  retirerEcoute()
  interaction.value = null
  fantome.value = null
}

function annulerInteraction(): void {
  retirerEcoute()
  interaction.value = null
  fantome.value = null
}

/* --------------------------------------------------------------- clavier */

function toucheBloc(event: KeyboardEvent, bloc: BlocGrille): void {
  if (mode.value !== 'maquette') return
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

/* -------------------------------------------------------------- actions */

function changerMode(nouveau: ModeE): void {
  mode.value = nouveau
  editionId.value = null
  selection.value = []
  cadreSelectionne.value = null
  message.value = undefined
  ajout.value = null
  annulerInteraction()
}

function encadrerSelection(): void {
  const resultat = creerCadrePourSelection(pageGrille.value, selection.value)
  if (!resultat.ok) {
    message.value = resultat.raison
    return
  }
  pageGrille.value = resultat.page
  selection.value = []
  message.value = undefined
}

function retirerCadre(): void {
  if (!cadreSelectionne.value) return
  pageGrille.value = retirerCadreGrille(pageGrille.value, cadreSelectionne.value)
  cadreSelectionne.value = null
  message.value = undefined
}

function enregistrer(bloc: CahierBloc): void {
  if (bloc.kind === 'text' && !bloc.markdown.trim()) {
    supprimer(bloc)
    return
  }
  pageGrille.value = remplacerBlocGrille(pageGrille.value, bloc)
  editionId.value = null
}

function supprimer(bloc: CahierBloc): void {
  pageGrille.value = retirerBlocGrille(pageGrille.value, bloc.id)
  if (editionId.value === bloc.id) editionId.value = null
}

function reinitialiser(): void {
  reinitialiserPageGrille()
  editionId.value = null
  selection.value = []
  cadreSelectionne.value = null
  message.value = undefined
  ajout.value = null
  annulerInteraction()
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

function ouvrirAjout(frontiere: number, event: MouseEvent): void {
  if (!frontiereValide(frontiere)) {
    message.value = 'Cette ligne traverse déjà un Bloc ou un cadre.'
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  ajout.value = {
    frontiere,
    x: Math.max(8, Math.min(rect.left, window.innerWidth - 236)),
    y: Math.min(rect.bottom + 4, window.innerHeight - 60),
  }
}

function ajouter(kind: 'text' | 'figure'): void {
  const cible = ajout.value
  if (!cible) return
  const contenu = kind === 'text' ? nouveauBlocTexte() : nouveauBlocFigure()
  const resultat = insererBlocGrille(pageGrille.value, contenu, cible.frontiere)
  if (!resultat.ok) {
    message.value = resultat.raison
    ajout.value = null
    return
  }
  pageGrille.value = resultat.page
  ajout.value = null
  message.value = undefined
  if (kind === 'text' && mode.value === 'rediger') editionId.value = contenu.id
}

/* -------------------------------------------------------------- clavier global */

function surToucheGlobale(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  annulerInteraction()
  selection.value = []
  cadreSelectionne.value = null
  ajout.value = null
  message.value = undefined
}

onMounted(() => window.addEventListener('keydown', surToucheGlobale, true))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', surToucheGlobale, true)
  annulerInteraction()
})
</script>

<template>
  <div class="proto proto-e">
    <div class="proto-d__mode">
      <span class="proto-d__mode-label">Mode</span>
      <div class="proto-d__pill" role="group" aria-label="Mode d’édition">
        <button
          type="button"
          class="proto-d__pill-bouton"
          :aria-pressed="mode === 'rediger'"
          @click="changerMode('rediger')"
        >
          Rédiger
        </button>
        <button
          type="button"
          class="proto-d__pill-bouton"
          :aria-pressed="mode === 'maquette'"
          @click="changerMode('maquette')"
        >
          Mise en page
        </button>
      </div>
    </div>

    <div v-if="mode === 'maquette'" class="proto-d__band">
      <p>Mise en page — faites glisser les blocs et les cadres.</p>
      <button type="button" class="proto-bouton" @click="changerMode('rediger')">Terminer</button>
    </div>
    <p v-else class="proto-hint">
      Glissez un Bloc par sa poignée. Les « + » ajoutent une ligne de 6 colonnes.
      <strong>Mise en page</strong> ouvre la grille de 6 colonnes.
    </p>

    <div v-if="mode === 'maquette'" class="proto-e__outils">
      <span v-if="selection.length" class="proto-e__selection">
        {{ selection.length }} Bloc{{ selection.length > 1 ? 's' : '' }} sélectionné{{ selection.length > 1 ? 's' : '' }}
      </span>
      <button
        v-if="selection.length"
        type="button"
        class="proto-bouton"
        :disabled="!selectionEncadrable"
        :title="selectionEncadrable
          ? 'Créer le plus petit cadre couvrant les Blocs sélectionnés'
          : 'Un Bloc déjà encadré ne peut pas entrer dans un autre cadre.'"
        @click="encadrerSelection"
      >
        Encadrer
      </button>
      <button
        v-if="cadreSelectionne"
        type="button"
        class="proto-bouton proto-bouton--danger"
        @click="retirerCadre"
      >
        Retirer le cadre
      </button>
      <span v-if="raisonAffichee" class="proto-e__message" role="status">{{ raisonAffichee }}</span>
      <span v-else-if="!selection.length && !cadreSelectionne" class="proto-e__message">
        Cliquez un Bloc pour le sélectionner, ou dessinez un cadre dans le vide.
      </span>
    </div>

    <!-- Grille de 6 colonnes ; les lignes sont implicites. -->
    <div
      ref="grilleRef"
      class="proto-e__grille"
      :class="{ 'proto-e__grille--maquette': mode === 'maquette' }"
      @pointerdown="pointerDownGrille"
    >
      <template v-if="mode === 'maquette'">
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
        :class="{ 'proto-e__guide-ligne--maquette': mode === 'maquette' }"
        :style="{ gridRow: `${n} / span 1`, gridColumn: '1 / -1' }"
        data-guide-ligne
      >
        <button
          v-if="mode === 'rediger' && frontiereValide(n)"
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

      <!-- Les cadres sont dessinés derrière les Blocs ; aucun libellé. -->
      <div
        v-for="cadre in pageGrille.cadres"
        :key="cadre.id"
        class="proto-e__cadre"
        :class="{
          'proto-e__cadre--maquette': mode === 'maquette',
          'proto-e__cadre--selectionne': cadreSelectionne === cadre.id,
        }"
        :style="styleCadre(cadre)"
        :data-cadre="cadre.id"
      >
        <template v-if="mode === 'maquette'">
          <button
            type="button"
            class="proto-e__poignee-cadre proto-e__poignee-cadre--haut"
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
            class="proto-e__poignee-cadre proto-e__poignee-cadre--bas"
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
            class="proto-e__poignee-cadre proto-e__poignee-cadre--gauche"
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
            class="proto-e__poignee-cadre proto-e__poignee-cadre--droite"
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
        :class="{
          'proto-e__tuile--maquette': mode === 'maquette',
          'proto-e__tuile--rediger': mode === 'rediger',
          'proto-e__tuile--selectionnee': estSelectionne(bloc.id),
          'proto-e__tuile--entrant': estEntrant(bloc.id),
          'proto-e__tuile--sortant': estSortant(bloc.id),
        }"
        :style="styleBloc(bloc)"
        :tabindex="mode === 'maquette' ? 0 : -1"
        role="group"
        :aria-label="etiquetteBloc(bloc)"
        data-fleches-locales
        @pointerdown="pointerDownBloc($event, bloc)"
        @keydown="toucheBloc($event, bloc)"
      >
        <template v-if="mode === 'maquette'">
          <div class="proto-e__tuile-entete">
            <span class="proto-e__grip" aria-hidden="true"><GripVertical :size="14" /></span>
            <span class="proto-e__genre">{{ genre(bloc.bloc) }}</span>
            <span class="proto-e__portee">{{ bloc.span }} / 6</span>
          </div>
          <p class="proto-e__tuile-mots">{{ premiersMots(bloc.bloc, 64) }}</p>
          <button
            type="button"
            class="proto-e__poignee-tuile proto-e__poignee-tuile--gauche"
            :aria-label="titrePoigneeBloc('gauche')"
            :title="titrePoigneeBloc('gauche')"
            @pointerdown.stop="pointerDownPoigneeBloc($event, bloc, 'gauche')"
          >
            <ArrowLeftRight :size="12" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="proto-e__poignee-tuile proto-e__poignee-tuile--droite"
            :aria-label="titrePoigneeBloc('droite')"
            :title="titrePoigneeBloc('droite')"
            @pointerdown.stop="pointerDownPoigneeBloc($event, bloc, 'droite')"
          >
            <ArrowLeftRight :size="12" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="proto-e__poignee-tuile proto-e__poignee-tuile--bas"
            :aria-label="titrePoigneeBloc('bas')"
            :title="titrePoigneeBloc('bas')"
            @pointerdown.stop="pointerDownPoigneeBloc($event, bloc, 'bas')"
          >
            <ArrowUpDown :size="12" aria-hidden="true" />
          </button>
        </template>

        <template v-else>
          <button
            type="button"
            class="proto-handle proto-e__prise"
            :aria-label="`Déplacer « ${mots(bloc.bloc, 24)} »`"
            :title="`Déplacer « ${mots(bloc.bloc, 24)} »`"
            @pointerdown="pointerDownPrise($event, bloc)"
          >
            <GripVertical :size="16" aria-hidden="true" />
          </button>
          <BlocContenu
            :bloc="bloc.bloc"
            :editing="editionId === bloc.bloc.id"
            @enregistrer="enregistrer"
            @annuler="editionId = null"
          />
          <div class="proto-actions">
            <IconButton
              v-if="bloc.bloc.kind === 'text'"
              :icon="Pencil"
              :label="`Modifier « ${mots(bloc.bloc, 24)} »`"
              @click="editionId = editionId === bloc.bloc.id ? null : bloc.bloc.id"
            />
            <IconButton
              :icon="Trash2"
              :label="`Supprimer « ${mots(bloc.bloc, 24)} »`"
              @click="supprimer(bloc.bloc)"
            />
          </div>
        </template>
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
    </div>

    <div class="proto-e__bas">
      <button
        v-if="mode === 'rediger'"
        type="button"
        class="proto-bouton"
        @click="ouvrirAjout(nbLignes(pageGrille) + 1, $event)"
      >
        <Plus :size="14" aria-hidden="true" /> Ajouter un Bloc à la fin
      </button>
    </div>

    <!-- Repli téléphone : lecture empilée, cadres autour de leurs Blocs. -->
    <div class="proto-e__mobile">
      <template v-for="unite in unites" :key="unite.type === 'cadre' ? unite.cadre.id : unite.bloc.id">
        <div v-if="unite.type === 'cadre'" class="proto-e__mobile-cadre">
          <template v-for="bloc in unite.blocs" :key="bloc.id">
            <div v-if="mode === 'maquette'" class="proto-e__mobile-tuile">
              <span class="proto-e__genre">{{ genre(bloc.bloc) }}</span>
              <p>{{ premiersMots(bloc.bloc, 90) }}</p>
            </div>
            <div v-else class="proto-e__mobile-bloc">
              <BlocContenu :bloc="bloc.bloc" />
            </div>
          </template>
          <p v-if="unite.blocs.length === 0" class="proto-vide">Cadre vide.</p>
        </div>
        <div v-else class="proto-e__mobile-suite">
          <div v-if="mode === 'maquette'" class="proto-e__mobile-tuile">
            <span class="proto-e__genre">{{ genre(unite.bloc.bloc) }}</span>
            <p>{{ premiersMots(unite.bloc.bloc, 90) }}</p>
          </div>
          <div v-else class="proto-e__mobile-bloc">
            <BlocContenu :bloc="unite.bloc.bloc" />
          </div>
        </div>
      </template>
      <p v-if="mode === 'maquette'" class="proto-e__mobile-note">
        Mise en page sur ordinateur ; sur téléphone, la Page se lit empilée.
      </p>
    </div>

    <button
      v-if="ajout"
      type="button"
      class="proto-menu__fond"
      aria-label="Fermer le menu d’ajout"
      @click="ajout = null"
    />
    <div
      v-if="ajout"
      class="proto-menu proto-menu--flottant"
      role="group"
      aria-label="Ajouter un Bloc"
      :style="{ left: `${ajout.x}px`, top: `${ajout.y}px` }"
    >
      <span class="proto-menu__titre">Ajouter</span>
      <button type="button" class="proto-bouton" @click="ajouter('text')">Texte</button>
      <button type="button" class="proto-bouton" @click="ajouter('figure')">Figure</button>
      <button type="button" class="proto-bouton proto-bouton--icone" aria-label="Fermer" title="Fermer" @click="ajout = null">
        <X :size="14" aria-hidden="true" />
      </button>
    </div>

    <PrototypeStatePanel :model="modeleGrille(pageGrille)" @reinitialiser="reinitialiser" />
  </div>
</template>
