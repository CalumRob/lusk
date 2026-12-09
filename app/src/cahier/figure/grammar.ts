/**
 * La grammaire d'une Figure (#1272) : rows × mark × encodings → un modèle
 * rendable. Fonction pure, testée depuis ses entrées.
 *
 * Elle possède la mise en forme visuelle (domaines d'axes depuis les valeurs
 * réellement tracées, titre engendré depuis ses variables, légende, comptes)
 * mais aucun fait : un point est une valeur de Cellule portée telle quelle,
 * les unités et intitulés viennent de la découverte producteur, et une valeur
 * absente ou masquée est comptée « non tracée », jamais tracée comme zéro.
 */

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import { readKey, territoryKey } from '@/atelier/celluleReadKey'
import { celluleCoordinateName, celluleEtapes, celluleTexte, celluleTitreAxe, celluleTitreFigure, celluleUnit } from '@/atelier/celluleLabels'
import { valeurAffichage } from '@/payload/selectors'
import { melangerOklab } from '@/carte/couleurs'
import { celluleStatusReason } from '@/payload/celluleStatus'
import type { ThemeMetadata, Territoire } from '@/payload/types'
import { declaredSourceFrom, sourceIdentity, uniqueSources } from '@/fiche/content/sourceRegister'

import {
  FIGURE_AUCUN_POINT_TEXT, FIGURE_ETAPES_AXE_INDECLARE_TEXT, FIGURE_ETAPES_SANS_TERRITOIRE_TEXT,
  FIGURE_REASON_ABSENT, FIGURE_REASON_MISSING_ROW,
  FIGURE_REASON_NOT_ACQUIRED, FIGURE_REASON_PUBLICATION, FIGURE_REASON_SHAPE,
  FIGURE_TITRE_VIDE, PLURIELS_NIVEAUX, figureSeuilChoisiLabel,
} from '../content'
import type { FigureDiscoveryResource } from './discovery'
import {
  couleursEchelle,
  ECHELLE_COULEUR_DEFAUT,
  echelleEffective,
  milieuEchelle,
  typeEchelle,
} from './echellesCouleur'
import type {
  FigureAlignment, FigureColourScale, FigureColourScaleKind, FigureColourScaleMode, FigureEncoding,
  FigureLevel, FigureMark, FigureRows, CahierFigureSpec,
} from './types'
import { FIGURE_ALIGNEMENT_DEFAUT } from './types'

export interface FigureTerritory {
  id: string
  type: string
  nom: string
}

export interface FigureAxis {
  encoding: 'x' | 'y'
  cell: CahierFigureSpec['encodings']['x']
  /** Le titre montré : la surcharge de l'auteur, ou le défaut. */
  title: string
  defaultTitle: string
  /** Vrai quand le titre vient encore des variables. */
  generated: boolean
  visible: boolean
  /** L'unité déclarée par le producteur, ou null. */
  unit: string | null
  minimum: number
  maximum: number
}

export interface FigurePoint {
  key: string
  territory: FigureTerritory
  x: number
  y: number
  isFocal: boolean
  /** Valeur numérique de Couleur (affichée) quand l'échelle numérique s'applique. */
  colourValue?: number
  fill?: string
}

export interface FigureNonTracee {
  territory: FigureTerritory
  reasons: readonly string[]
}

export interface FigureLegendEntry {
  key: string
  label: string
  marker: 'dot'
  color?: string
}

export interface FigureColourBand {
  key: string
  label: string
  color: string
  from: number
  to: number
}

export interface FigureColourLegend {
  kind: FigureColourScaleKind
  mode: FigureColourScaleMode
  title: string
  /** L'unité de la variable de Couleur, pour le seuil choisi. */
  unit?: string | null
  bands: readonly FigureColourBand[]
  colors: readonly string[]
  ticks: readonly number[]
  tickLabels: readonly string[]
  /** Where each tick sits along the ramp (0–1) when the ticks are not evenly spread. */
  tickPositions?: readonly number[]
  note?: string
}

/** Une catégorie d'une Figure à étapes, dans l'ordre producteur (#1368). */
export interface FigureCategory {
  /** La valeur producteur de l'étape. */
  key: string
  /** L'intitulé lecteur (celluleLabels). */
  label: string
}

export interface FigureModel {
  mark: FigureMark
  /** Le niveau lu ; null pour des étapes sans territoire (Cahier ouvert). */
  level: FigureLevel | null
  title: string
  titleGenerated: boolean
  titleVisible: boolean
  subtitle: string | null
  subtitleVisible: boolean
  titleAlign: FigureAlignment
  subtitleAlign: FigureAlignment
  axes: { x?: FigureAxis; y?: FigureAxis }
  points: readonly FigurePoint[]
  nonTracees: { count: number; rows: readonly FigureNonTracee[] }
  legend: { visible: boolean; entries: readonly FigureLegendEntry[] }
  colourLegend?: FigureColourLegend
  sources: { visible: boolean; entries: readonly CohortSource[] }
  emptyText: string | null
  /** Les étapes déclarées, dans l'ordre producteur ; absent pour des lignes de niveau. */
  categories?: readonly FigureCategory[]
  /** L'intitulé de l'axe des étapes ; absent pour des lignes de niveau. */
  stepsAxisLabel?: string
}

interface ColourResolution {
  value: number | null
  reason: string | null
}

function resolveColour(
  cell: NonNullable<CahierFigureSpec['encodings']['colour']>,
  level: FigureLevel,
  territory: { territoire: string },
  cohorts: CohortIndexMap,
): ColourResolution {
  return colourFrom(resolve(cell, level, territory, cohorts))
}

function resolveColourStep(
  cell: NonNullable<CahierFigureSpec['encodings']['colour']>,
  level: FigureLevel,
  territory: string,
  axis: string,
  step: string,
  cohorts: CohortIndexMap,
): ColourResolution {
  return colourFrom(resolveStep(cell, level, territory, axis, step, cohorts))
}

function colourFrom(resolution: Resolution): ColourResolution {
  return resolution.value === null
    ? { value: null, reason: resolution.reason }
    : { value: resolution.value, reason: null }
}

function clamp01(v: number): number { return Math.max(0, Math.min(1, v)) }

function hexToRgb(color: string): [number, number, number] | null {
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return null
  const h = m[1]
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mixColors(a: string, b: string, t: number): string {
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  if (!ca || !cb) return t < 0.5 ? a : b
  const p = clamp01(t)
  // Le mélange des jetons est en OKLab (DESIGN.md §2) : le même helper que la carte.
  return melangerOklab(normaliserHex(b), normaliserHex(a), p)
}

/** Un hex à 6 chiffres (le helper de la carte n'accepte que celui-là). */
function normaliserHex(color: string): string {
  const propre = color.trim().replace(/^#/, '')
  if (propre.length === 3) return '#' + propre.split('').map((c) => c + c).join('')
  return '#' + propre
}

function interpolateColors(colors: readonly string[], t: number): string {
  if (colors.length === 0) return '#888888'
  if (colors.length === 1) return colors[0]!
  const p = clamp01(t)
  const scaled = p * (colors.length - 1)
  const i = Math.min(colors.length - 2, Math.floor(scaled))
  const local = scaled - i
  const a = colors[i]!
  const b = colors[i + 1]!
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  if (!ca || !cb) {
    // Tokens/var() colors: keep as CSS color-mix for proportional interpolation.
    const pct = Math.round(local * 100)
    return `color-mix(in oklab, ${b} ${pct}%, ${a})`
  }
  return mixColors(a, b, local)
}

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

function formatBound(value: number): string {
  return nombre.format(value)
}

function equalIntervalBounds(min: number, max: number, classes: number): number[] {
  // Étendue nulle : une seule classe, à la valeur montrée (jamais des bornes inventées).
  if (max === min) return [min, min]
  if (classes <= 1) return [min, max]
  const step = (max - min) / classes
  return Array.from({ length: classes + 1 }, (_, i) => min + step * i)
}

/**
 * Class bounds. Sequential, or a diverging middle at/outside an end of the
 * shown range: equal intervals over min→max. A diverging middle strictly inside:
 * the middle is always a bound; the class count is split between the sides in
 * proportion to their extent (at least one class per side), equal intervals on
 * each side (owner decision 2026-12-08).
 */
export function classBounds(min: number, max: number, classes: number, center: number | null): number[] {
  if (center === null || center <= min || center >= max) return equalIntervalBounds(min, max, classes)
  const lo = center - min
  const hi = max - center
  const below = Math.max(1, Math.min(classes - 1, Math.round((classes * lo) / (lo + hi))))
  const lower = equalIntervalBounds(min, center, below)
  lower[below] = center
  return [...lower, ...equalIntervalBounds(center, max, classes - below).slice(1)]
}

export interface EchelleNumerique {
  kind: FigureColourScaleKind
  mode: FigureColourScaleMode
  min: number
  max: number
  /** Le milieu effectif d'une divergente, ou null. */
  center: number | null
  /** Position 0–1 du milieu sur la rampe, quand elle s'applique. */
  centerFraction: number | null
  bounds: number[]
  /** Une couleur par classe (classes), ou les arrêts de la rampe (continu). */
  colors: string[]
  /** La rampe complète, toujours : la barre continue la dessine. */
  ramp: string[]
  ticks: number[]
  tickLabels: string[]
  tickPositions?: number[]
  note?: string
}

/**
 * La couleur d'une valeur sur une rampe de 2 ou 3 teintes.
 * `fraction` est la place du milieu (0–1) ; `t` la place de la valeur.
 * Séquentielle : de la première à la dernière teinte. Divergente : bas → milieu
 * → haut, le milieu toujours à `fraction` (un seul côté quand il est en bout).
 */
export function couleurAuRang(palette: readonly string[], fraction: number, t: number): string {
  if (palette.length === 0) return '#888888'
  const p = clamp01(t)
  if (palette.length === 1) return palette[0]!
  if (palette.length === 2) return interpolateColors(palette, p)
  const f = clamp01(fraction)
  if (f <= 0) return interpolateColors([palette[1]!, palette[2]!], p)
  if (f >= 1) return interpolateColors([palette[0]!, palette[1]!], p)
  if (p <= f) return interpolateColors([palette[0]!, palette[1]!], p / f)
  return interpolateColors([palette[1]!, palette[2]!], (p - f) / (1 - f))
}

/** La rampe continu : 24 arrêts, le milieu exactement à sa place. */
function rampeContinu(palette: readonly string[], fraction: number | null): string[] {
  const total = 24
  if (fraction === null || palette.length < 3) {
    return Array.from({ length: total }, (_, i) => interpolateColors(palette, i / (total - 1)))
  }
  if (fraction <= 0) {
    return Array.from({ length: total }, (_, i) => interpolateColors([palette[1]!, palette[2]!], i / (total - 1)))
  }
  if (fraction >= 1) {
    return Array.from({ length: total }, (_, i) => interpolateColors([palette[0]!, palette[1]!], i / (total - 1)))
  }
  const below = Math.max(1, Math.min(total - 1, Math.round(total * fraction)))
  const above = total - below
  return [
    ...Array.from({ length: below }, (_, i) => interpolateColors([palette[0]!, palette[1]!], i / below)),
    ...Array.from({ length: above }, (_, i) => interpolateColors([palette[1]!, palette[2]!], above === 1 ? 0 : i / (above - 1))),
  ]
}

/**
 * L'échelle numérique d'une Figure, source UNIQUE des couleurs : la barre de la
 * boîte à outils, les cases de la légende et le remplissage des points lisent
 * ce résultat, jamais une copie locale.
 */
export function echelleNumerique(
  min: number,
  max: number,
  scaleIn: FigureColourScale | null | undefined,
): EchelleNumerique {
  const scale = echelleEffective(scaleIn)
  const kind = typeEchelle(scale)
  const palette = couleursEchelle(scale)
  const etendueNulle = max === min
  const center = etendueNulle ? null : milieuEchelle(scale, min, max)
  const centerFraction = center === null || max === min ? null : clamp01((center - min) / (max - min))
  const fraction = centerFraction ?? 0.5
  const classes = etendueNulle ? 1 : scale.classes
  const bounds = classBounds(min, max, classes, center)
  const ramp = rampeContinu(palette, centerFraction)
  const colors = scale.mode === 'continu'
    ? ramp
    : Array.from({ length: classes }, (_, i) => couleurAuRang(palette, fraction, (i + 0.5) / classes))
  const milieuInterieur = centerFraction !== null && centerFraction > 0 && centerFraction < 1
  const ticks = etendueNulle
    ? [min]
    : scale.mode === 'classes'
      ? bounds
      : milieuInterieur ? [min, center!, max] : [min, max]
  const tickPositions = etendueNulle
    ? [0.5]
    : scale.mode === 'classes'
      ? bounds.map((_, i) => i / classes)
      : milieuInterieur ? [0, centerFraction!, 1] : undefined
  const note = noteSeuil(scale)
  return {
    kind, mode: scale.mode, min, max, center, centerFraction, bounds, colors, ramp, ticks,
    tickLabels: ticks.map(formatBound),
    ...(tickPositions ? { tickPositions } : {}),
    ...(note ? { note } : {}),
  }
}

/** « Seuil choisi : … » pour un milieu saisi seulement (une seule formule). */
function noteSeuil(scale: FigureColourScale, unit?: string | null): string | undefined {
  if (scale.center?.kind !== 'value' || !Number.isFinite(scale.center.value)) return undefined
  const valeur = formatBound(scale.center.value)
  return figureSeuilChoisiLabel(unit ? `${valeur} ${unit}` : valeur)
}

export interface FigureColourScaleComputation {
  bounds: number[]
  colors: string[]
  pointColors: Map<string, string>
  legend: FigureColourLegend
}

export function computeNumericColourScale(
  valuesByKey: ReadonlyMap<string, number>,
  scale: FigureColourScale,
  title: string,
  unit?: string | null,
): FigureColourScaleComputation | null {
  const values = [...valuesByKey.values()].filter((v) => Number.isFinite(v))
  if (!values.length) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const echelle = echelleNumerique(min, max, scale)
  const palette = couleursEchelle(echelleEffective(scale))
  const colorFor = (value: number): string => couleurAuRang(
    palette, echelle.centerFraction ?? 0.5, max === min ? 0.5 : (value - min) / (max - min),
  )

  // Classes: a point wears the colour of its class (the legend's swatch);
  // continu: the colour of its own value along the ramp.
  const classOf = (value: number): number => {
    if (max === min) return 0
    for (let i = echelle.colors.length - 1; i > 0; i -= 1) if (value >= echelle.bounds[i]!) return i
    return 0
  }
  const pointColors = new Map<string, string>()
  for (const [key, value] of valuesByKey.entries()) {
    pointColors.set(key, echelle.mode === 'continu' ? colorFor(value) : echelle.colors[classOf(value)]!)
  }
  const bands: FigureColourBand[] = echelle.mode === 'continu' ? [] : Array.from({ length: echelle.colors.length }, (_, i) => ({
    key: `band-${i}`,
    label: echelle.bounds[i] === echelle.bounds[i + 1]
      ? formatBound(echelle.bounds[i]!)
      : `${formatBound(echelle.bounds[i]!)} → ${formatBound(echelle.bounds[i + 1]!)}`,
    color: echelle.colors[i]!,
    from: echelle.bounds[i]!,
    to: echelle.bounds[i + 1]!,
  }))

  const note = noteSeuil(scale, unit)
  return {
    bounds: echelle.bounds,
    colors: echelle.colors,
    pointColors,
    legend: {
      kind: echelle.kind,
      mode: echelle.mode,
      title,
      unit: unit ?? null,
      bands,
      colors: echelle.colors,
      ticks: echelle.ticks,
      tickLabels: echelle.tickLabels,
      ...(echelle.tickPositions ? { tickPositions: echelle.tickPositions } : {}),
      note,
    },
  }
}


export interface ComposeFigureInput {
  spec: CahierFigureSpec
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  focusTerritoryId?: string | null
  /** Identités du groupe de comparaison actif ; null garde la cohorte entière. */
  groupTerritoryIds?: ReadonlySet<string> | null
  /** Le territoire du Cahier : lu par les Figures dont les lignes sont des étapes (#1368). */
  territory?: Territoire | null
}

function resourceOf(
  discovery: readonly FigureDiscoveryResource[],
  resourceId: string,
): FigureDiscoveryResource | undefined {
  return discovery.find((resource) => resource.resource_id === resourceId)
}

function territoryIdentity(territory: Territoire): FigureTerritory {
  return { id: territory.territoire, type: territory.type, nom: territory.nom }
}

/** Un pas « rond » (1, 2, 2,5, 5 ou 10 × une puissance de dix). */
function pasRond(rough: number): number {
  const exponent = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10]
    .map((multiple) => multiple * exponent)
    .find((step) => step >= rough) ?? 10 * exponent
}

/**
 * Le domaine d'un axe depuis les valeurs réellement tracées, zéro compris.
 * Une valeur absente n'élargit jamais l'axe : elle n'est pas tracée.
 */
function domaineIncluantZero(values: readonly number[]): { minimum: number; maximum: number } {
  const finies = values.filter((value) => Number.isFinite(value))
  if (!finies.length) return { minimum: 0, maximum: 1 }
  const low = Math.min(0, ...finies)
  const high = Math.max(0, ...finies)
  if (high === low) return { minimum: low, maximum: low + 1 }
  const step = pasRond((high - low) / 4)
  const minimum = Math.floor(low / step) * step
  let maximum = Math.ceil(high / step) * step
  if (maximum <= minimum) maximum = minimum + step
  return { minimum: Number(minimum.toFixed(10)), maximum: Number(maximum.toFixed(10)) }
}

interface Resolution {
  value: number | null
  reason: string | null
}

/** Une cohorte indexée une fois : la résolution d'un point est O(1), pas O(n). */
interface CohortIndex {
  availability: AdmittedCohort['availability']
  rows: ReadonlyMap<string, AdmittedCohort['values'][number]>
  values: readonly AdmittedCohort['values'][number][]
}
export type CohortIndexMap = ReadonlyMap<string, CohortIndex>

export function indexCohorts(cohorts: readonly AdmittedCohort[]): CohortIndexMap {
  const index = new Map<string, CohortIndex>()
  for (const cohort of cohorts) {
    index.set(cohort.key, {
      availability: cohort.availability,
      rows: new Map(cohort.values.map((value) => [value.territory, value])),
      values: cohort.values,
    })
  }
  return index
}

function resolutionFrom(
  cohort: CohortIndex | undefined,
  row: AdmittedCohort['values'][number] | undefined,
): Resolution {
  if (!cohort) return { value: null, reason: FIGURE_REASON_NOT_ACQUIRED }
  if (cohort.availability.status === 'publication_unavailable') {
    return { value: null, reason: FIGURE_REASON_PUBLICATION }
  }
  if (cohort.availability.status === 'unsupported_shape') {
    return { value: null, reason: FIGURE_REASON_SHAPE }
  }
  if (!row) return { value: null, reason: FIGURE_REASON_MISSING_ROW }
  if (row.value === null) {
    return { value: null, reason: celluleStatusReason(row.status) ?? FIGURE_REASON_ABSENT }
  }
  return { value: row.value, reason: null }
}

function resolve(
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  level: FigureLevel,
  territory: { territoire: string },
  cohorts: CohortIndexMap,
): Resolution {
  const cohort = cohorts.get(readKey({ cell, level }))
  return resolutionFrom(cohort, cohort?.rows.get(territory.territoire))
}

/**
 * La Cellule exacte d'une étape (#1368) : les coordonnées de l'encodage, l'axe
 * des lignes remplacé par la valeur de l'étape.
 */
function etapeCell(
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  axis: string,
  step: string,
): NonNullable<CahierFigureSpec['encodings']['x']> {
  return { resource: cell.resource, coordinates: { ...cell.coordinates, [axis]: step } }
}

/**
 * La valeur d'une étape (#1368) : la ligne servie pour cette Cellule exacte,
 * lue sous l'UNIQUE clé de la lecture (celluleReadKey). Une étape sans ligne
 * est « non tracée », jamais zéro.
 */
function resolveStep(
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  level: FigureLevel,
  territory: string,
  axis: string,
  step: string,
  cohorts: CohortIndexMap,
): Resolution {
  const exacte = etapeCell(cell, axis, step)
  const cohort = cohorts.get(territoryKey(exacte, level, territory))
  const row = cohort?.values.find((value) =>
    Object.entries(exacte.coordinates).every(([name, bound]) => value.coordinates?.[name] === bound),
  ) ?? cohort?.values[0]
  return resolutionFrom(cohort, row)
}

export interface FigureSourcesContext {
  /** Le territoire du Cahier : nécessaire aux Figures à étapes. */
  territory?: Territoire | null
  discovery?: readonly FigureDiscoveryResource[]
}

/** Les cohortes exactes d'une ligne, sous la même clé que le stockage. */
function cohortsForRow(
  cell: NonNullable<CahierFigureSpec['encodings'][FigureEncoding]>,
  rows: FigureRows,
  cohorts: ReadonlyMap<string, AdmittedCohort>,
  context: FigureSourcesContext,
): AdmittedCohort[] {
  if (rows.kind === 'level') {
    const cohort = cohorts.get(readKey({ cell, level: rows.level }))
    return cohort ? [cohort] : []
  }
  const territory = context.territory
  const values = celluleEtapes(resourceOf(context.discovery ?? [], rows.resource), rows.coordinate)
    .map((etape) => etape.value)
  if (!territory || !values.length) return []
  const found: AdmittedCohort[] = []
  for (const value of values) {
    const cohort = cohorts.get(territoryKey(etapeCell(cell, rows.coordinate, value), territory.type, territory.territoire))
    if (cohort) found.push(cohort)
  }
  return found
}

function sourcesOfCells(
  cells: readonly NonNullable<CahierFigureSpec['encodings'][FigureEncoding]>[],
  rows: FigureRows,
  cohorts: ReadonlyMap<string, AdmittedCohort>,
  context: FigureSourcesContext = {},
): CohortSource[] {
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  for (const cell of cells) {
    for (const cohort of cohortsForRow(cell, rows, cohorts, context)) {
      if (cohort.availability.status !== 'available') continue
      for (const value of cohort.values) {
        for (const source of value.sources) {
          const key = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
          if (seen.has(key)) continue
          seen.add(key)
          sources.push(source)
        }
      }
    }
  }
  return sources
}

/** Toutes les Cellules liées, dans un ordre stable, sans doublon. */
export function cellulesLiees(spec: CahierFigureSpec): NonNullable<CahierFigureSpec['encodings']['x']>[] {
  const cells: NonNullable<CahierFigureSpec['encodings']['x']>[] = []
  const seen = new Set<string>()
  for (const encoding of ['x', 'y', 'size', 'colour'] as const) {
    const cell = spec.encodings[encoding]
    if (!cell) continue
    const key = cellKey(cell)
    if (seen.has(key)) continue
    seen.add(key)
    cells.push(cell)
  }
  return cells
}

function axis(
  encoding: 'x' | 'y',
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  spec: CahierFigureSpec,
  discovery: readonly FigureDiscoveryResource[],
  values: readonly number[],
): FigureAxis {
  const resource = resourceOf(discovery, cell.resource)
  const defaultTitle = celluleTitreAxe(resource, cell)
  const override = spec.texts[encoding]
  const domain = domaineIncluantZero(values)
  return {
    encoding,
    cell,
    title: override || defaultTitle,
    defaultTitle,
    generated: !override,
    visible: spec.display.axisTitles,
    unit: celluleUnit(resource, cell),
    minimum: domain.minimum,
    maximum: domain.maximum,
  }
}

/** Starts a generated title's second clause in lower case, unless it is an acronym. */
function minusculeInitiale(text: string): string {
  if (!text) return text
  const first = text.charAt(0)
  const second = text.charAt(1)
  if (second && second === second.toLocaleUpperCase('fr-FR') && second !== second.toLocaleLowerCase('fr-FR')) {
    return text
  }
  return first.toLocaleLowerCase('fr-FR') + text.slice(1)
}

/**
 * Compose le modèle d'une Figure. Le Préréglage n'est pas lu : seuls les
 * `mark` et `encodings` décident du rendu, ce qui garde les Préréglages en
 * données au-dessus de la grammaire.
 */
export function composeFigure(input: ComposeFigureInput): FigureModel {
  const { spec, reference, cohorts: admitted, discovery } = input
  const focusTerritoryId = input.focusTerritoryId ?? null
  const cahierTerritory = input.territory ?? null
  const rowsKind = spec.rows.kind
  const stepsRows = spec.rows.kind === 'steps' ? spec.rows : null
  // Une Figure à étapes lit le territoire du Cahier ; sans lui, aucun niveau
  // n'est supposé et rien n'est lu.
  const level: FigureLevel | null = spec.rows.kind === 'level'
    ? spec.rows.level
    : cahierTerritory?.type ?? null
  const etapesResource = stepsRows ? resourceOf(discovery, stepsRows.resource) : undefined
  const etapes = stepsRows ? celluleEtapes(etapesResource, stepsRows.coordinate) : []
  const stepsAxisLabel = stepsRows ? celluleCoordinateName(etapesResource, stepsRows.coordinate) : undefined
  const categories: FigureCategory[] | undefined = stepsRows
    ? etapes.map((etape) => ({ key: etape.value, label: etape.label }))
    : undefined
  const cohorts = new Map(admitted.map((cohort) => [cohort.key, cohort]))
  const index = indexCohorts(admitted)
  const xCell = spec.encodings.x
  const yCell = spec.encodings.y
  const colourCell = spec.encodings.colour
  const xResource = xCell ? resourceOf(discovery, xCell.resource) : undefined
  const yResource = yCell ? resourceOf(discovery, yCell.resource) : undefined
  const colourResource = colourCell ? resourceOf(discovery, colourCell.resource) : undefined
  const xUnit = xCell ? celluleUnit(xResource, xCell) : null
  const yUnit = yCell ? celluleUnit(yResource, yCell) : null
  const colourUnit = colourCell ? celluleUnit(colourResource, colourCell) : null
  const points: FigurePoint[] = []
  const nonTracees: FigureNonTracee[] = []
  const colourValuesByKey = new Map<string, number>()
  // Une échelle de couleur existe dès que Couleur est posée : l'échelle
  // enregistrée, sinon le défaut (une palette catégorielle choisie l'emporte).
  const categoriesCouleur = spec.colours?.categories
  const hasCategories = Boolean(categoriesCouleur && Object.keys(categoriesCouleur).length)
  const colourScale = colourCell
    ? (spec.colours?.scale ?? (hasCategories ? undefined : ECHELLE_COULEUR_DEFAUT))
    : undefined

  interface LigneFigure {
    identity: FigureTerritory
    /** La ligne d'un niveau est un territoire. */
    territory?: Territoire
    /** La ligne d'étapes est une valeur de l'axe. */
    step?: string
    index: number
  }
  const lignes: LigneFigure[] = rowsKind === 'level'
    ? reference
        .filter((territory) => territory.type === level)
        // Le filtre de groupe ne s'applique qu'aux lignes de niveau (#1274).
        .filter((territory) => !input.groupTerritoryIds || input.groupTerritoryIds.has(territory.territoire))
        .map((territory, index) => ({ identity: territoryIdentity(territory), territory, index }))
    // Sans territoire, une Figure à étapes n'a aucune ligne à tenter : l'état
    // honnête est « choisir un territoire », pas des étapes en échec.
    : cahierTerritory
      ? etapes.map((etape, index) => ({
          identity: { id: etape.value, type: stepsRows!.coordinate, nom: etape.label },
          step: etape.value,
          index,
        }))
      : []

  for (const ligne of lignes) {
    const identity = ligne.identity
    const reasons: string[] = []
    let x: number | null = null
    let y: number | null = null
    let colourValue: number | undefined
    const resolveCell = (cell: NonNullable<CahierFigureSpec['encodings']['x']>): Resolution => {
      if (level === null) return { value: null, reason: FIGURE_REASON_NOT_ACQUIRED }
      if (stepsRows && ligne.step !== undefined && cahierTerritory) {
        return resolveStep(cell, level, cahierTerritory.territoire, stepsRows.coordinate, ligne.step, index)
      }
      return resolve(cell, level, ligne.territory!, index)
    }
    if (xCell) {
      const resolved = resolveCell(xCell)
      x = resolved.value === null ? null : valeurAffichage(resolved.value, xUnit)
      if (resolved.reason) {
        reasons.push(`${celluleTexte(xResource, xCell)} : ${resolved.reason}`)
      }
    } else if (ligne.step !== undefined) {
      // Une Figure à étapes sans axe X range ses catégories dans l'ordre producteur.
      x = ligne.index
    }
    if (yCell) {
      const resolved = resolveCell(yCell)
      y = resolved.value === null ? null : valeurAffichage(resolved.value, yUnit)
      if (resolved.reason) {
        reasons.push(`${celluleTexte(yResource, yCell)} : ${resolved.reason}`)
      }
    }
    if (colourCell && colourScale && level !== null) {
      const resolved = stepsRows && ligne.step !== undefined && cahierTerritory
        ? resolveColourStep(colourCell, level, cahierTerritory.territoire, stepsRows.coordinate, ligne.step, index)
        : resolveColour(colourCell, level, ligne.territory!, index)
      if (resolved.value !== null && Number.isFinite(resolved.value)) {
        colourValue = valeurAffichage(resolved.value, colourUnit)
      }
      // Missing/non-numeric colour value must not exclude a plotted x/y point (#1336).
    }
    const key = ligne.step ?? ligne.territory!.territoire
    if (!reasons.length && x !== null && y !== null) {
      if (colourValue !== undefined && Number.isFinite(colourValue)) colourValuesByKey.set(key, colourValue)
      points.push({ key, territory: identity, x, y,
        isFocal: ligne.territory ? focusTerritoryId === ligne.territory.territoire : false,
        ...(colourValue !== undefined && Number.isFinite(colourValue) ? { colourValue } : {}) })
    } else {
      nonTracees.push({ territory: identity, reasons })
    }
  }

  const axes: FigureModel['axes'] = {}
  if (xCell) axes.x = axis('x', xCell, spec, discovery, points.map((point) => point.x))
  if (yCell) axes.y = axis('y', yCell, spec, discovery, points.map((point) => point.y))

  const xText = xCell ? celluleTitreFigure(xResource, xCell) : null
  const yText = yCell ? celluleTitreFigure(yResource, yCell) : null
  const generatedTitle = yText && xText
    ? `${yText} selon ${minusculeInitiale(xText)}`
    : yText ?? xText ?? FIGURE_TITRE_VIDE
  const titleOverride = spec.texts.title
  const subtitleTexte = spec.texts.subtitle?.trim() || null
  const legende = spec.texts.legend?.trim() || (stepsRows
    ? stepsAxisLabel ?? ''
    : level ? PLURIELS_NIVEAUX[level] : '')
  const sources = sourcesOfCells(cellulesLiees(spec), spec.rows, cohorts, {
    territory: cahierTerritory, discovery,
  })

  let colourLegend: FigureColourLegend | undefined
  const legendEntries: FigureLegendEntry[] = []
  if (colourScale && colourCell) {
    const scaleTitle = celluleTitreAxe(colourResource, colourCell)
    const computed = computeNumericColourScale(colourValuesByKey, colourScale, scaleTitle, colourUnit)
    if (computed) {
      for (const point of points) {
        const color = computed.pointColors.get(point.key)
        if (color) point.fill = color
      }
      colourLegend = computed.legend
      for (const band of computed.legend.bands) {
        legendEntries.push({ key: band.key, label: band.label, marker: 'dot', color: band.color })
      }
    }
  }
  if (!legendEntries.length) {
    legendEntries.push({ key: 'series', label: legende, marker: 'dot' })
  }

  return {
    mark: spec.mark,
    level,
    title: titleOverride || generatedTitle,
    titleGenerated: !titleOverride,
    titleVisible: spec.display.title,
    subtitle: subtitleTexte,
    subtitleVisible: spec.display.subtitle === true,
    titleAlign: spec.alignments?.title ?? FIGURE_ALIGNEMENT_DEFAUT,
    subtitleAlign: spec.alignments?.subtitle ?? FIGURE_ALIGNEMENT_DEFAUT,
    axes,
    points,
    nonTracees: { count: nonTracees.length, rows: nonTracees },
    legend: {
      visible: spec.display.legend,
      entries: legendEntries,
    },
    ...(colourLegend ? { colourLegend } : {}),
    ...(categories ? { categories } : {}),
    ...(stepsAxisLabel ? { stepsAxisLabel } : {}),
    sources: { visible: spec.display.sources, entries: sources },
    emptyText: points.length ? null
      : stepsRows && !cahierTerritory ? FIGURE_ETAPES_SANS_TERRITOIRE_TEXT
        : stepsRows && !etapes.length ? FIGURE_ETAPES_AXE_INDECLARE_TEXT
          : FIGURE_AUCUN_POINT_TEXT,
  }
}

/**
 * Recolore un modèle déjà composé (#1336) : une échelle change, pas les
 * données. Les valeurs de Couleur et la géométrie sont déjà sur les points ;
 * seule la couleur est recalculée. Null quand le chemin complet est requis
 * (plus d'échelle numérique, ou aucune valeur de Couleur).
 */
export function recolourFigure(model: FigureModel, spec: CahierFigureSpec): FigureModel | null {
  const scale = spec.colours?.scale
  const legend = model.colourLegend
  if (!scale || !legend) return null
  const values = new Map<string, number>()
  for (const point of model.points) {
    if (point.colourValue !== undefined && Number.isFinite(point.colourValue)) values.set(point.key, point.colourValue)
  }
  if (!values.size) return null
  const computed = computeNumericColourScale(values, scale, legend.title, legend.unit ?? null)
  if (!computed) return null
  const points = model.points.map((point) => {
    const fill = computed.pointColors.get(point.key)
    return fill ? { ...point, fill } : point
  })
  const entries = computed.legend.bands.map((band) => ({
    key: band.key, label: band.label, marker: 'dot' as const, color: band.color,
  }))
  return {
    ...model,
    points,
    legend: { ...model.legend, entries: entries.length ? entries : model.legend.entries },
    colourLegend: computed.legend,
  }
}

/** Les sources d'une Figure seule, pour la page Sources du Cahier. */
export function figureSources(
  spec: CahierFigureSpec,
  cohorts: readonly AdmittedCohort[],
  context: FigureSourcesContext = {},
): CohortSource[] {
  const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  return sourcesOfCells(cellulesLiees(spec), spec.rows, byKey, context)
}

/**
 * #1305 — les sources DÉCLARÉES d'une Figure : les sources que chacun de ses
 * Blocs de Cellules déclare dans la découverte producteur, résolues par le
 * même résolveur que la fiche. Elles existent avant toute valeur.
 */
export function declaredFigureSources(
  spec: CahierFigureSpec,
  discovery: readonly FigureDiscoveryResource[],
  metadata: Readonly<Record<string, ThemeMetadata | undefined>>,
): CohortSource[] {
  const resources = new Map(discovery.map((resource) => [resource.resource_id, resource]))
  const sources: CohortSource[] = []
  for (const cell of cellulesLiees(spec)) {
    const resource = resources.get(cell.resource)
    if (!resource) continue
    const themeMetadata = resource.theme_id ? metadata[resource.theme_id] : undefined
    for (const sourceId of resource.sources ?? []) {
      const declared = declaredSourceFrom(sourceId, themeMetadata)
      if (declared) sources.push(declared)
    }
  }
  return uniqueSources(sources)
}

/**
 * L'union des sources des Figures d'un Cahier, dans l'ordre des DÉCLARATIONS :
 * une source déclarée garde sa place et son libellé quand ses valeurs arrivent ;
 * une source servie qui n'est déclarée nulle part (AEDAR) vient après.
 */
export function cahierSources(
  specs: readonly CahierFigureSpec[],
  cohorts: readonly AdmittedCohort[],
  discovery: readonly FigureDiscoveryResource[],
  metadata: Readonly<Record<string, ThemeMetadata | undefined>>,
  territory: Territoire | null = null,
): CohortSource[] {
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  const add = (source: CohortSource): void => {
    const key = sourceIdentity(source)
    if (seen.has(key)) return
    seen.add(key)
    sources.push(source)
  }
  for (const spec of specs) {
    const declared = declaredFigureSources(spec, discovery, metadata)
    const declaredIds = new Set(declared.map((source) => source.sourceId))
    for (const source of declared) add(source)
    for (const source of figureSources(spec, cohorts, { territory, discovery })) {
      if (!declaredIds.has(source.sourceId)) add(source)
    }
  }
  return sources
}
