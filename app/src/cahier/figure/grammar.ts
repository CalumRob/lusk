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
import { celluleTexte, celluleTitreAxe, celluleTitreFigure, celluleUnit } from '@/atelier/celluleLabels'
import { valeurAffichage } from '@/payload/selectors'
import { celluleStatusReason } from '@/payload/celluleStatus'
import type { ThemeMetadata, Territoire } from '@/payload/types'
import { declaredSourceFrom, sourceIdentity, uniqueSources } from '@/fiche/content/sourceRegister'

import {
  FIGURE_AUCUN_POINT_TEXT, FIGURE_REASON_ABSENT, FIGURE_REASON_MISSING_ROW,
  FIGURE_REASON_NOT_ACQUIRED, FIGURE_REASON_PUBLICATION, FIGURE_REASON_SHAPE,
  FIGURE_TITRE_VIDE, PLURIELS_NIVEAUX, figureSeuilChoisiLabel,
} from '../content'
import type { FigureDiscoveryResource } from './discovery'
import type {
  FigureAlignment, FigureColourScale, FigureColourScaleKind, FigureColourScaleMode, FigureEncoding,
  FigureLevel, FigureMark, CahierFigureSpec,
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
  bands: readonly FigureColourBand[]
  colors: readonly string[]
  ticks: readonly number[]
  tickLabels: readonly string[]
  /** Where each tick sits along the ramp (0–1) when the ticks are not evenly spread. */
  tickPositions?: readonly number[]
  note?: string
}

export interface FigureModel {
  mark: FigureMark
  level: FigureLevel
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
}

interface ColourResolution {
  value: number | null
  reason: string | null
}

function resolveColour(
  cell: NonNullable<CahierFigureSpec['encodings']['colour']>,
  level: FigureLevel,
  territory: { territoire: string },
  cohorts: ReadonlyMap<string, AdmittedCohort>,
): ColourResolution {
  const cohort = cohorts.get(`${cellKey(cell)}|${level}`)
  if (!cohort) return { value: null, reason: FIGURE_REASON_NOT_ACQUIRED }
  if (cohort.availability.status === 'publication_unavailable') return { value: null, reason: FIGURE_REASON_PUBLICATION }
  if (cohort.availability.status === 'unsupported_shape') return { value: null, reason: FIGURE_REASON_SHAPE }
  const row = cohort.values.find((value) => value.territory === territory.territoire)
  if (!row) return { value: null, reason: FIGURE_REASON_MISSING_ROW }
  if (row.value === null) return { value: null, reason: celluleStatusReason(row.status) ?? FIGURE_REASON_ABSENT }
  return { value: row.value, reason: null }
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

function rgbToHex([r, g, b]: [number, number, number]): string {
  const h = (n: number) => Math.round(n).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

function mixColors(a: string, b: string, t: number): string {
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  if (!ca || !cb) return t < 0.5 ? a : b
  const p = clamp01(t)
  return rgbToHex([
    ca[0] + (cb[0] - ca[0]) * p,
    ca[1] + (cb[1] - ca[1]) * p,
    ca[2] + (cb[2] - ca[2]) * p,
  ])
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
  if (classes <= 1) return [min, max]
  if (max === min) {
    return Array.from({ length: classes + 1 }, (_, i) => min + i)
  }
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

function colorForValue(
  value: number,
  min: number,
  max: number,
  colors: readonly string[],
  center: number | null,
): string {
  if (max === min) return interpolateColors(colors, 0.5)
  if (center === null) {
    return interpolateColors(colors, (value - min) / (max - min))
  }
  if (value <= center) {
    const span = center - min
    return interpolateColors([colors[0]!, colors[1]!], span === 0 ? 0.5 : (value - min) / span)
  }
  const span = max - center
  return interpolateColors([colors[1]!, colors[2]!], span === 0 ? 0.5 : (value - center) / span)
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
  const classes = Math.max(2, Math.min(9, Math.round(scale.classes || 5)))
  const center = scale.kind === 'divergente'
    ? (scale.center?.kind === 'value' && Number.isFinite(scale.center.value) ? scale.center.value : 0)
    : null
  const bounds = classBounds(min, max, classes, center)
  // The middle splits the range only when it lies strictly inside it.
  const splitAt = center !== null && center > min && center < max ? center : null
  const palette = scale.colors.length ? scale.colors : (scale.kind === 'divergente' ? ['#2166ac', '#f7f7f7', '#b2182b'] : ['#f2efe9', '#b35a1f'])
  const colorFor = (value: number) => colorForValue(value, min, max, palette, center)

  // Continu: « Bas » at min, « Milieu » at the middle, « Haut » at max; the
  // swatches of each side are proportional to that side's extent.
  const continuRamp = (): string[] => {
    const total = 24
    if (splitAt === null) return Array.from({ length: total }, (_, i) => (
      center === null ? interpolateColors(palette, i / (total - 1)) : colorFor(min + ((max - min) * i) / (total - 1))
    ))
    const below = Math.max(1, Math.min(total - 1, Math.round((total * (splitAt - min)) / (max - min))))
    const above = total - below
    return [
      ...Array.from({ length: below }, (_, i) => interpolateColors([palette[0]!, palette[1]!], i / below)),
      ...Array.from({ length: above }, (_, i) => interpolateColors([palette[1]!, palette[2]!], above === 1 ? 0 : i / (above - 1))),
    ]
  }
  const bandColors = scale.mode === 'continu'
    ? continuRamp()
    : Array.from({ length: classes }, (_, i) => {
        const mid = (bounds[i]! + bounds[i + 1]!) / 2
        return colorFor(mid)
      })

  // Classes: a point wears the colour of its class (the legend's swatch);
  // continu: the colour of its own value along the ramp.
  const classOf = (value: number): number => {
    if (max === min) return 0
    for (let i = classes - 1; i > 0; i -= 1) if (value >= bounds[i]!) return i
    return 0
  }
  const pointColors = new Map<string, string>()
  for (const [key, value] of valuesByKey.entries()) {
    pointColors.set(key, scale.mode === 'continu' ? colorFor(value) : bandColors[classOf(value)]!)
  }
  const bands: FigureColourBand[] = scale.mode === 'continu' ? [] : Array.from({ length: classes }, (_, i) => ({
    key: `band-${i}`,
    label: `${formatBound(bounds[i]!)} → ${formatBound(bounds[i + 1]!)}`,
    color: bandColors[i]!,
    from: bounds[i]!,
    to: bounds[i + 1]!,
  }))

  const ticks = splitAt === null ? [min, max] : [min, splitAt, max]
  const tickPositions = splitAt === null ? undefined : [0, (splitAt - min) / (max - min), 1]
  const note = scale.kind === 'divergente' && scale.center?.kind === 'value' && Number.isFinite(scale.center.value)
    ? figureSeuilChoisiLabel(unit ? `${formatBound(scale.center.value)} ${unit}` : formatBound(scale.center.value))
    : undefined
  return {
    bounds,
    colors: bandColors,
    pointColors,
    legend: {
      kind: scale.kind,
      mode: scale.mode,
      title,
      bands,
      colors: bandColors,
      ticks,
      tickLabels: ticks.map(formatBound),
      ...(tickPositions ? { tickPositions } : {}),
      note,
    },
  }
}


export interface ComposeFigureInput {
  spec: CahierFigureSpec
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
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

function resolve(
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  level: FigureLevel,
  territory: Territoire,
  cohorts: ReadonlyMap<string, AdmittedCohort>,
): Resolution {
  const cohort = cohorts.get(`${cellKey(cell)}|${level}`)
  if (!cohort) return { value: null, reason: FIGURE_REASON_NOT_ACQUIRED }
  if (cohort.availability.status === 'publication_unavailable') {
    return { value: null, reason: FIGURE_REASON_PUBLICATION }
  }
  if (cohort.availability.status === 'unsupported_shape') {
    return { value: null, reason: FIGURE_REASON_SHAPE }
  }
  const row = cohort.values.find((value) => value.territory === territory.territoire)
  if (!row) return { value: null, reason: FIGURE_REASON_MISSING_ROW }
  if (row.value === null) {
    return { value: null, reason: celluleStatusReason(row.status) ?? FIGURE_REASON_ABSENT }
  }
  return { value: row.value, reason: null }
}

function sourcesOfCells(
  cells: readonly NonNullable<CahierFigureSpec['encodings'][FigureEncoding]>[],
  level: FigureLevel,
  cohorts: ReadonlyMap<string, AdmittedCohort>,
): CohortSource[] {
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  for (const cell of cells) {
    const cohort = cohorts.get(`${cellKey(cell)}|${level}`)
    if (!cohort || cohort.availability.status !== 'available') continue
    for (const value of cohort.values) {
      for (const source of value.sources) {
        const key = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)
        sources.push(source)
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
  const level = spec.rows.level
  const cohorts = new Map(admitted.map((cohort) => [cohort.key, cohort]))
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
  const colourScale = spec.colours?.scale

  for (const territory of reference) {
    if (territory.type !== level) continue
    const identity = territoryIdentity(territory)
    const reasons: string[] = []
    let x: number | null = null
    let y: number | null = null
    let colourValue: number | undefined
    if (xCell) {
      const resolved = resolve(xCell, level, territory, cohorts)
      x = resolved.value === null ? null : valeurAffichage(resolved.value, xUnit)
      if (resolved.reason) {
        reasons.push(`${celluleTexte(xResource, xCell)} : ${resolved.reason}`)
      }
    }
    if (yCell) {
      const resolved = resolve(yCell, level, territory, cohorts)
      y = resolved.value === null ? null : valeurAffichage(resolved.value, yUnit)
      if (resolved.reason) {
        reasons.push(`${celluleTexte(yResource, yCell)} : ${resolved.reason}`)
      }
    }
    if (colourCell && colourScale) {
      const resolved = resolveColour(colourCell, level, territory, cohorts)
      if (resolved.value !== null && Number.isFinite(resolved.value)) {
        colourValue = valeurAffichage(resolved.value, colourUnit)
      }
      // Missing/non-numeric colour value must not exclude a plotted x/y point (#1336).
    }
    if (!reasons.length && x !== null && y !== null) {
      if (colourValue !== undefined && Number.isFinite(colourValue)) colourValuesByKey.set(territory.territoire, colourValue)
      points.push({ key: territory.territoire, territory: identity, x, y, ...(colourValue !== undefined && Number.isFinite(colourValue) ? { colourValue } : {}) })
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
  const legende = spec.texts.legend?.trim() || PLURIELS_NIVEAUX[level]
  const sources = sourcesOfCells(cellulesLiees(spec), level, cohorts)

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
    sources: { visible: spec.display.sources, entries: sources },
    emptyText: points.length ? null : FIGURE_AUCUN_POINT_TEXT,
  }
}

/** Les sources d'une Figure seule, pour la page Sources du Cahier. */
export function figureSources(
  spec: CahierFigureSpec,
  cohorts: readonly AdmittedCohort[],
): CohortSource[] {
  const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  return sourcesOfCells(cellulesLiees(spec), spec.rows.level, byKey)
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
    for (const source of figureSources(spec, cohorts)) {
      if (!declaredIds.has(source.sourceId)) add(source)
    }
  }
  return sources
}
