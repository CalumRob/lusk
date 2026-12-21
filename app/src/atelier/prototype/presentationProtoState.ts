/**
 * PROTOTYPE — état en mémoire du dialogue « Présentation » (jetable).
 * Trois variantes sur /atelier : ?presentation-proto=A|B|C.
 */
import { ANCRE_MARQUE } from '@/couleurs/atomes'
import {
  ECHELLE_COULEUR_DEFAUT,
  PRESETS_ECHELLES,
  paletteCategorielleParDefaut,
} from '@/cahier/figure/echellesCouleur'

export type ProtoMark = 'bar' | 'line' | 'arc'
export type ProtoVariant = 'A' | 'B' | 'C'

export const PROTO_MARKS = [
  { id: 'bar', label: 'Barres' },
  { id: 'line', label: 'Courbe' },
  { id: 'arc', label: 'Anneau' },
] as const satisfies ReadonlyArray<{ id: ProtoMark; label: string }>

export const PROTO_VARIANTS = [
  { id: 'A', name: 'Miroir' },
  { id: 'B', name: 'Aperçu d’abord' },
  { id: 'C', name: 'Liste groupée' },
] as const

export type ProtoTextKey = 'title' | 'subtitle' | 'axisX' | 'axisY' | 'legend' | 'sources' | 'groupNames'
export type ProtoCanvasKey = 'points' | 'barNames'
export type ProtoElementKey = ProtoTextKey | ProtoCanvasKey

export interface ProtoCategory {
  id: string
  label: string
}

export interface ProtoState {
  title: boolean
  subtitle: boolean
  axisX: boolean
  axisY: boolean
  legend: boolean
  sources: boolean
  groupNames: boolean
  points: boolean
  barNames: boolean
  // Axe des catégories
  catLabels: boolean
  inclineLabels: boolean
  // Axe des valeurs
  yTicks: boolean
  yLabels: boolean
  yFormat: string
  yMin: string
  yMax: string
  // Mise en page
  width: 'full' | 'two-thirds' | 'half' | 'third'
  align: 'left' | 'center' | 'right'
  height: 'compact' | 'normal' | 'tall'
  density: 'compact' | 'normal' | 'aere'
  // Couleurs
  markColor: string
  scaleKind: 'sequentielle' | 'divergente'
  scalePresetId: string
  categoryPaletteId: string
  categoryColors: string[]
  categories: ProtoCategory[]
  // Dessin (selon la marque)
  barWidth: 'fine' | 'moyenne' | 'large'
  barNameSource: 'cellule' | 'territoire'
  lineNameSource: 'cellule' | 'territoire'
  arcScale: 'chacun-le-sien' | 'commun'
}

/** Étendue naturelle factice de l'axe des valeurs. */
export const PROTO_Y_DOMAIN = { min: 0, max: 42_120 }
export const PROTO_Y_VALUES = [1240, 4200, 5120, 12_800, 17_540, 22_100, 31_200, 38_900, 42_120]
export const PROTO_CATEGORY_LABELS = ['Paris', 'Seine-Saint-Denis', 'Hauts-de-Seine', 'Val-de-Marne', 'Essonne']

export function createDefaultState(): ProtoState {
  const palette = paletteCategorielleParDefaut()
  const sequential = PRESETS_ECHELLES.find((p) => p.kind === 'sequentielle') ?? PRESETS_ECHELLES[0]!
  const categories: ProtoCategory[] = PROTO_CATEGORY_LABELS.map((label, index) => ({ id: `cat-${index}`, label }))
  return {
    title: true,
    subtitle: true,
    axisX: true,
    axisY: true,
    legend: true,
    sources: true,
    groupNames: true,
    points: false,
    barNames: true,
    catLabels: true,
    inclineLabels: false,
    yTicks: true,
    yLabels: true,
    yFormat: 'auto',
    yMin: '',
    yMax: '',
    width: 'full',
    align: 'left',
    height: 'normal',
    density: 'normal',
    markColor: ANCRE_MARQUE,
    scaleKind: ECHELLE_COULEUR_DEFAUT.kind ?? 'sequentielle',
    scalePresetId: sequential.id,
    categoryPaletteId: palette.id,
    categoryColors: categories.map((_, index) => palette.colors[index % palette.colors.length]!),
    categories,
    barWidth: 'moyenne',
    barNameSource: 'cellule',
    lineNameSource: 'cellule',
    arcScale: 'chacun-le-sien',
  }
}

export function textKeysPourMarque(mark: ProtoMark): ProtoTextKey[] {
  const base: ProtoTextKey[] = ['title', 'subtitle', 'axisX', 'axisY', 'legend', 'sources']
  if (mark === 'arc') return ['title', 'subtitle', 'legend', 'sources', 'groupNames']
  return base
}

export function canvasKeysPourMarque(mark: ProtoMark): ProtoCanvasKey[] {
  if (mark === 'line') return ['points']
  if (mark === 'bar') return ['barNames']
  return []
}

export function estNue(state: ProtoState, mark: ProtoMark): boolean {
  return textKeysPourMarque(mark).every((key) => !state[key])
}

export function passerNue(state: ProtoState, mark: ProtoMark): void {
  for (const key of textKeysPourMarque(mark)) state[key] = false
}

export function restaurerNue(state: ProtoState, mark: ProtoMark): void {
  for (const key of textKeysPourMarque(mark)) state[key] = true
}

export function basculerNue(state: ProtoState, mark: ProtoMark): void {
  if (estNue(state, mark)) restaurerNue(state, mark)
  else passerNue(state, mark)
}

/** Les teintes du préréglage d'échelle actif (repli sur le premier du type). */
export function teintesActuelles(state: ProtoState): readonly string[] {
  const current = PRESETS_ECHELLES.find((preset) => preset.id === state.scalePresetId)
  if (current && current.kind === state.scaleKind) return current.colors
  return PRESETS_ECHELLES.find((preset) => preset.kind === state.scaleKind)?.colors ?? []
}

export function parseRange(raw: string): number | null {
  const cleaned = raw.replace(/\s/g, '').replace(',', '.')
  if (cleaned === '') return null
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : null
}

/** Le nombre de valeurs factices tombant hors de l'étendue saisie. */
export function valeursHorsEtendue(state: ProtoState): number {
  const lo = parseRange(state.yMin) ?? PROTO_Y_DOMAIN.min
  const hi = parseRange(state.yMax) ?? PROTO_Y_DOMAIN.max
  return PROTO_Y_VALUES.filter((value) => value < lo || value > hi).length
}

export function formatNaturel(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}
