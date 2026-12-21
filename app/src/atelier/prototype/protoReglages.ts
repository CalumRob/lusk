/**
 * PROTOTYPE — modèle partagé des trois variantes : les 5 dimensions du dialogue
 * « Présentation » (l'organisation du dialogue Données), leurs résumés et leurs
 * lignes de réglage. Jetable.
 */
import { ANCRE_MARQUE } from '@/couleurs/atomes'
import {
  ECHELLE_COULEUR_DEFAUT,
  PRESETS_ECHELLES,
  PRESETS_PALETTES_CATEGORIELLES,
  paletteCategorielleParDefaut,
} from '@/cahier/figure/echellesCouleur'
import {
  PROTO_Y_DOMAIN,
  canvasKeysPourMarque,
  estNue,
  formatNaturel,
  parseRange,
  textKeysPourMarque,
  type ProtoElementKey,
  type ProtoMark,
  type ProtoState,
  type ProtoTextKey,
} from './presentationProtoState'

export type ProtoDimensionId = 'textes' | 'axes' | 'mise-en-page' | 'couleurs' | 'dessin'

export type ProtoRowToggle =
  | { kind: 'element'; key: ProtoElementKey; checked: boolean }
  | { kind: 'nue'; checked: boolean }

export interface ProtoRow {
  id: string
  label: string
  summary: string
  tag?: string
  toggle?: ProtoRowToggle
}

export interface ProtoGroupe {
  id: ProtoDimensionId
  label: string
  summary: string
  rows: ProtoRow[]
}

const PALETTE_DEFAUT_ID = paletteCategorielleParDefaut().id
const ECHELLE_SEQ_DEFAUT_ID =
  (PRESETS_ECHELLES.find((preset) => preset.kind === 'sequentielle') ?? PRESETS_ECHELLES[0])?.id ?? ''

const LARGEUR: Record<ProtoState['width'], string> = {
  full: '100 %',
  'two-thirds': '2/3',
  half: '1/2',
  third: '1/3',
}
const HAUTEUR: Record<ProtoState['height'], string> = {
  compact: 'Compacte',
  normal: 'Normale',
  tall: 'Haute',
}
const DENSITE: Record<ProtoState['density'], string> = {
  compact: 'Compact',
  normal: 'Normal',
  aere: 'Aéré',
}
const ALIGNEMENT: Record<ProtoState['align'], string> = {
  left: 'Gauche',
  center: 'Centrée',
  right: 'Droite',
}
const LARGEUR_BARRE: Record<ProtoState['barWidth'], string> = {
  fine: 'Fines',
  moyenne: 'Moyennes',
  large: 'Larges',
}
const SOURCE_NOM: Record<ProtoState['barNameSource'], string> = {
  cellule: 'Cellule',
  territoire: 'Territoire',
}
const ECHELLE_ANNEAU: Record<ProtoState['arcScale'], string> = {
  'chacun-le-sien': 'Chacun le sien',
  commun: 'Commune',
}

const LABELS_TEXTES: Record<ProtoTextKey, string> = {
  title: 'Titre',
  subtitle: 'Sous-titre',
  axisX: 'Titre de l’axe X',
  axisY: 'Titre de l’axe Y',
  legend: 'Légende',
  sources: 'Sources',
  groupNames: 'Noms de groupe',
}

const LABELS_CANVAS: Record<'points' | 'barNames', { label: string; tag: string }> = {
  points: { label: 'Points', tag: 'Courbe' },
  barNames: { label: 'Noms des barres', tag: 'Barres' },
}

export function resumeEtendue(state: ProtoState): string {
  const min = parseRange(state.yMin)
  const max = parseRange(state.yMax)
  if (min === null && max === null) return 'Étendue auto'
  const lo = min ?? PROTO_Y_DOMAIN.min
  const hi = max ?? PROTO_Y_DOMAIN.max
  return `${formatNaturel(lo)} – ${formatNaturel(hi)}`
}

export function resumeTextes(state: ProtoState, mark: ProtoMark): string {
  if (estNue(state, mark)) return 'Nue'
  const keys = [...textKeysPourMarque(mark), ...canvasKeysPourMarque(mark)]
  const actifs = keys.filter((key) => state[key]).length
  return `${actifs} / ${keys.length} affichés`
}

export function resumeAxes(state: ProtoState): string {
  return resumeEtendue(state)
}

export function resumeMiseEnPage(state: ProtoState): string {
  return `${LARGEUR[state.width]} · ${HAUTEUR[state.height]} · ${DENSITE[state.density]}`
}

export function resumeCouleurs(state: ProtoState): string {
  const parDefaut =
    state.markColor.toLowerCase() === ANCRE_MARQUE.toLowerCase()
    && state.scaleKind === (ECHELLE_COULEUR_DEFAUT.kind ?? 'sequentielle')
    && state.scalePresetId === ECHELLE_SEQ_DEFAUT_ID
    && state.categoryPaletteId === PALETTE_DEFAUT_ID
  if (parDefaut) return 'Défaut'
  return state.scaleKind === 'divergente' ? 'Divergente' : 'Séquentielle'
}

export function resumeDessin(state: ProtoState, mark: ProtoMark): string {
  if (mark === 'bar') return `${LARGEUR_BARRE[state.barWidth]} · ${SOURCE_NOM[state.barNameSource]}`
  if (mark === 'line') return SOURCE_NOM[state.lineNameSource]
  return ECHELLE_ANNEAU[state.arcScale]
}

function libelleTeintes(state: ProtoState): string {
  return state.scaleKind === 'divergente' ? 'Divergente' : 'Séquentielle'
}

function libellePalette(state: ProtoState): string {
  const palette = PRESETS_PALETTES_CATEGORIELLES.find((item) => item.id === state.categoryPaletteId)
  return palette ? palette.label : 'Personnalisées'
}

export function construireGroupes(state: ProtoState, mark: ProtoMark): ProtoGroupe[] {
  const textRows: ProtoRow[] = textKeysPourMarque(mark).map((key) => ({
    id: `el:${key}`,
    label: LABELS_TEXTES[key],
    summary: state[key] ? 'Affiché' : 'Masqué',
    ...(key === 'groupNames' ? { tag: 'Anneau' } : {}),
    toggle: { kind: 'element', key, checked: state[key] },
  }))
  for (const key of canvasKeysPourMarque(mark)) {
    const info = LABELS_CANVAS[key as 'points' | 'barNames']
    textRows.push({
      id: `el:${key}`,
      label: info.label,
      summary: state[key] ? 'Affiché' : 'Masqué',
      tag: info.tag,
      toggle: { kind: 'element', key, checked: state[key] },
    })
  }
  const nue = estNue(state, mark)
  textRows.push({
    id: 'nue',
    label: 'Nue',
    summary: nue ? 'Figure nue' : 'Masquer tous les textes',
    toggle: { kind: 'nue', checked: nue },
  })

  const catSummary = !state.catLabels
    ? 'Sans étiquettes'
    : state.inclineLabels
      ? 'Étiquettes inclinées'
      : 'Étiquettes'
  const valeursSummary = [
    state.yTicks ? 'Graduations' : 'Sans graduations',
    ...(state.yLabels ? [] : ['sans étiquettes']),
    resumeEtendue(state),
  ].join(' · ')

  const axesRows: ProtoRow[] = [
    { id: 'axe-categories', label: 'Axe des catégories', summary: catSummary },
    { id: 'axe-valeurs', label: 'Axe des valeurs', summary: valeursSummary },
  ]

  const miseRows: ProtoRow[] = [
    { id: 'mise-largeur', label: 'Largeur', summary: LARGEUR[state.width] },
    { id: 'mise-hauteur', label: 'Hauteur', summary: HAUTEUR[state.height] },
    { id: 'mise-alignement', label: 'Alignement', summary: ALIGNEMENT[state.align] },
    { id: 'mise-espacement', label: 'Espacement', summary: DENSITE[state.density] },
  ]

  const couleursRows: ProtoRow[] = [
    { id: 'couleur-marque', label: 'Couleur de marque', summary: state.markColor.toUpperCase() },
    { id: 'couleur-teintes', label: 'Teintes', summary: libelleTeintes(state) },
    { id: 'couleur-categories', label: 'Couleurs de catégorie', summary: libellePalette(state) },
  ]

  const dessinRows: ProtoRow[] = []
  if (mark === 'bar') {
    dessinRows.push(
      { id: 'dessin-largeur', label: 'Largeur des barres', summary: LARGEUR_BARRE[state.barWidth] },
      { id: 'dessin-source', label: 'Nom source', summary: SOURCE_NOM[state.barNameSource] },
    )
  } else if (mark === 'line') {
    dessinRows.push(
      { id: 'dessin-source', label: 'Nom source', summary: SOURCE_NOM[state.lineNameSource] },
    )
  } else {
    dessinRows.push(
      { id: 'dessin-echelle', label: 'Échelle des anneaux', summary: ECHELLE_ANNEAU[state.arcScale] },
    )
  }

  return [
    { id: 'textes', label: 'Textes', summary: resumeTextes(state, mark), rows: textRows },
    { id: 'axes', label: 'Axes', summary: resumeAxes(state), rows: axesRows },
    { id: 'mise-en-page', label: 'Mise en page', summary: resumeMiseEnPage(state), rows: miseRows },
    { id: 'couleurs', label: 'Couleurs', summary: resumeCouleurs(state), rows: couleursRows },
    { id: 'dessin', label: 'Dessin', summary: resumeDessin(state, mark), rows: dessinRows },
  ]
}

export function toutesLesLignes(groupes: readonly ProtoGroupe[]): ProtoRow[] {
  return groupes.flatMap((groupe) => groupe.rows)
}

export function trouverLigne(groupes: readonly ProtoGroupe[], id: string): ProtoRow | null {
  return toutesLesLignes(groupes).find((row) => row.id === id) ?? null
}

export function trouverGroupe(groupes: readonly ProtoGroupe[], id: string): ProtoGroupe {
  return groupes.find((groupe) => groupe.id === id) ?? groupes[0]!
}

export function premiereLigne(groupe: ProtoGroupe): string {
  return groupe.rows[0]?.id ?? ''
}
