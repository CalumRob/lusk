/**
 * La grammaire visuelle partagée des figures du Cahier. Le SVG de distribution
 * est la référence ; les adaptateurs SVG consomment cette interface
 * au lieu de recopier dimensions, marges, types et tooltips.
 */

import type { ComparisonRank } from '@/fiche/content/territoryFacts'

export type CahierFigureGeometry = {
  readonly width: number
  readonly height: number
  readonly margin: {
    readonly top: number
    readonly right: number
    readonly bottom: number
    readonly left: number
  }
}

/** Cadre de lecture commun aux figures du Cahier. */
export const CAHIER_FIGURE_GEOMETRY = {
  width: 820,
  height: 340,
  margin: { top: 38, right: 26, bottom: 58, left: 88 },
} as const

export const CAHIER_FIGURE_RAIL = {
  titleLane: 16,
  labelGap: 8,
  minimumPlotWidth: 120,
} as const

/** Derive the shared SVG/HTML y-axis rail from the browser-measured label width. */
export function deriveCahierFigureGeometry(
  geometry: CahierFigureGeometry,
  renderedWidth: number,
  longestLabelWidth: number,
): CahierFigureGeometry {
  if (!Number.isFinite(renderedWidth) || renderedWidth <= 0 || !Number.isFinite(longestLabelWidth)) return geometry

  const requiredRenderedRail = CAHIER_FIGURE_RAIL.titleLane + Math.max(0, longestLabelWidth) + CAHIER_FIGURE_RAIL.labelGap
  const requiredUserRail = requiredRenderedRail * (geometry.width / renderedWidth)
  const maximumRail = geometry.width - geometry.margin.right - CAHIER_FIGURE_RAIL.minimumPlotWidth
  const left = Math.max(geometry.margin.left, Math.min(maximumRail, requiredUserRail))

  return {
    ...geometry,
    margin: { ...geometry.margin, left },
  }
}

/** Summary plots reserve a wider left rail for readable group labels. */
export const CAHIER_SUMMARY_PLOT_FRAME = {
  width: CAHIER_FIGURE_GEOMETRY.width,
  margin: { top: 38, right: 26, bottom: 58, left: 220 },
} as const

function percent(value: number, total: number): string {
  return `${((value / total) * 100).toFixed(2)}%`
}

/** Grille ECharts équivalente au viewBox du Cahier. */
export const CAHIER_FIGURE_GRID = {
  left: percent(CAHIER_FIGURE_GEOMETRY.margin.left, CAHIER_FIGURE_GEOMETRY.width),
  right: percent(CAHIER_FIGURE_GEOMETRY.margin.right, CAHIER_FIGURE_GEOMETRY.width),
  top: percent(CAHIER_FIGURE_GEOMETRY.margin.top, CAHIER_FIGURE_GEOMETRY.height),
  bottom: percent(CAHIER_FIGURE_GEOMETRY.margin.bottom, CAHIER_FIGURE_GEOMETRY.height),
} as const

/** Build all frame CSS variables from the same geometry consumed by SVG marks. */
export function cahierFigureStyle(geometry: CahierFigureGeometry): Record<string, string> {
  const { width, height, margin } = geometry
  return {
    '--cahier-figure-width': `${width}px`,
    '--cahier-figure-height': `${height}px`,
    '--cahier-figure-aspect-ratio': `${width} / ${height}`,
    '--cahier-figure-grid-left': percent(margin.left, width),
    '--cahier-figure-grid-right': percent(margin.right, width),
    '--cahier-figure-grid-top': percent(margin.top, height),
    '--cahier-figure-grid-bottom': percent(margin.bottom, height),
    '--cahier-figure-axis-title-x-left': percent(
      margin.left + (width - margin.left - margin.right) / 2,
      width,
    ),
    '--cahier-figure-axis-title-y-left': percent(0, width),
    '--cahier-figure-axis-title-y-top': percent(
      (margin.top + height - margin.bottom) / 2,
      height,
    ),
  }
}

/** Variables CSS du cadre — les adaptateurs n'ont pas à recopier le viewBox. */
export const CAHIER_FIGURE_STYLE = cahierFigureStyle(CAHIER_FIGURE_GEOMETRY)

/** Shared map-panel geometry used by the map breakout and blank map slots. */
export const CAHIER_MAP_LAYOUT_STYLE = {
  '--cahier-map-columns': 'repeat(3, minmax(0, 1fr))',
  '--cahier-map-circle-border': '4px',
} as const

/** Mesures communes des axes SVG et ECharts. */
export const CAHIER_FIGURE_AXIS = {
  width: 1,
  tickLength: 7,
  xLabelOffset: 22,
  yLabelOffset: 0,
  yLabelBaseline: 4,
} as const

export interface CahierIntegerYAxisScale {
  readonly minimum: number
  readonly maximum: number
  readonly ticks: readonly number[]
}

/** Integer scale shared by Cahier time ramps and vertical bars. */
export function cahierIntegerYAxisScale(values: readonly (number | null | undefined)[]): CahierIntegerYAxisScale {
  const finiteValues = values.filter((value): value is number => value !== null && value !== undefined && Number.isFinite(value))
  let minimum = Math.floor(Math.min(0, ...finiteValues))
  let maximum = Math.max(0, Math.ceil(Math.max(0, ...finiteValues)))

  if (minimum === 0) maximum = Math.max(2, maximum)
  else if (maximum - minimum < 2) minimum = maximum - 2

  const span = maximum - minimum
  const middleTarget = (minimum + maximum) / 2
  const firstInterior = minimum + 1
  const lastInterior = maximum - 1
  let middle = Math.max(firstInterior, Math.min(lastInterior, Math.round(middleTarget)))

  const firstMultipleOfFive = Math.ceil(firstInterior / 5) * 5
  const lastMultipleOfFive = Math.floor(lastInterior / 5) * 5
  if (firstMultipleOfFive <= lastMultipleOfFive) {
    const nearestMultipleOfFive = Math.round(middleTarget / 5) * 5
    const candidate = Math.max(firstMultipleOfFive, Math.min(lastMultipleOfFive, nearestMultipleOfFive))
    if (Math.abs(candidate - middleTarget) <= Math.max(1, span * 0.2)) middle = candidate
  }

  const ticks = [...new Set([
    minimum,
    ...(minimum < 0 && maximum > 0 ? [0] : []),
    middle,
    maximum,
  ])].sort((left, right) => left - right)

  return { minimum, maximum, ticks }
}

/** The reference Cahier chart tooltip width (Mobilité and line readings), in px. */
export const CAHIER_CHART_TOOLTIP_MAX_WIDTH_PX = 320

/**
 * Horizontal anchor for a chart tooltip, as a share of the plot width: the
 * tooltip is centred on the hovered column and clamped so that its full width
 * stays inside the rendered plot (the Mobilité reading rule).
 */
export function cahierChartTooltipXShare(xShare: number, renderedPx: number, viewportPx: number): number {
  const tipWidth = renderedPx > 0
    ? Math.min(CAHIER_CHART_TOOLTIP_MAX_WIDTH_PX, Math.max(0, viewportPx - 32), Math.max(0, renderedPx - 16))
    : 0
  const half = renderedPx > 0 ? tipWidth / 2 / renderedPx : 0.5
  return Math.max(half, Math.min(1 - half, xShare))
}

/** A nice step (1, 2, 2.5, 5 or 10 × a power of ten) at least `rough`. */
function niceStep(rough: number): number {
  const exponent = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10].map((multiple) => multiple * exponent).find((step) => step >= rough) ?? 10 * exponent
}

/**
 * Nice bounds for a point axis that need not start at zero (a rent band, a share):
 * the step is 1, 2, 2.5 or 5 times a power of ten, giving about four intervals, and
 * the bounds are rounded out to whole steps. With `includeZero` the axis contains 0.
 * Non-finite values are ignored; an empty axis is [0, 1].
 */
export function cahierNiceDomain(
  values: readonly (number | null | undefined)[],
  options: { includeZero?: boolean } = {},
): CahierIntegerYAxisScale {
  const finite = values.filter((value): value is number => value !== null && value !== undefined && Number.isFinite(value))
  if (!finite.length) return { minimum: 0, maximum: 1, ticks: [0, 1] }
  let low = Math.min(...finite)
  let high = Math.max(...finite)
  if (options.includeZero) {
    low = Math.min(0, low)
    high = Math.max(0, high)
  }
  if (high === low) high = low + 1
  const step = niceStep((high - low) / 4)
  const minimum = Math.floor(low / step) * step
  let maximum = Math.ceil(high / step) * step
  if (maximum <= minimum) maximum = minimum + step
  const ticks: number[] = []
  for (let tick = minimum; tick <= maximum + step / 2; tick += step) ticks.push(Number(tick.toFixed(10)))
  return { minimum: Number(minimum.toFixed(10)), maximum: Number(maximum.toFixed(10)), ticks }
}

export interface CahierFigureAxisTick {
  key: string | number
  position: number
  label: string | null
}

export interface CahierGroupedVerticalBarCategory {
  key: string
  label: string
  axisLabel: string
}

/**
 * One stacked segment of a grouped bar. Only finite values > 0 are drawn or
 * legended; 0, null and negative values are omitted by the chart itself.
 */
export interface CahierGroupedBarSegment {
  key: string
  label: string
  value: number | null
  color: string
  /** Diagonal hatch over the segment colour (e.g. a restructured-stock segment). */
  pattern?: 'hatch'
}

export interface CahierGroupedVerticalBarSeries {
  key: string
  label: string
  color: string
  /** One value per category, in the same order; null means unavailable. */
  values: readonly (number | null)[]
  /**
   * Opt-in stacked segments per category (same order as values), drawn
   * bottom→top in array order. Per-category contract:
   * - a null/undefined entry keeps the plain single-rect bar at `values[i]`;
   * - an array entry (even empty) puts that bar in stacked mode: only finite
   *   segment values > 0 are drawn, the drawn height is their SUM and the
   *   series value is ignored for drawing and for the value-axis domain in
   *   that mode; an empty or all-non-positive array draws no bar at all.
   * The shared readings (tooltip, accessible labels) keep reading `values`,
   * so a stacked caller must keep `values[i]` equal to the sum of its
   * positive segments.
   */
  segments?: readonly (readonly CahierGroupedBarSegment[] | null)[]
  /** A mode/category glyph the product already owns; otherwise the chart falls back to a colour dot. */
  icon?: Component
  /** This series is a compared layer drawn for a focal series key and attached under its tooltip row. */
  comparisonFor?: string
  /** Producer-served ordinal per category, in the same order; null means not ranked. */
  ranks?: readonly (ComparisonRank | null)[]
}

/** Data contract for the reusable vertical grouped-bar figure. */
export interface CahierGroupedVerticalBarFigureData {
  categories: readonly CahierGroupedVerticalBarCategory[]
  series: readonly CahierGroupedVerticalBarSeries[]
  /** Optional: a figure with no x title reserves no title lane below its category labels. */
  xAxisTitle?: string
  yAxisTitle: string
  description: string
  /** Optional localized value formatting for the visible tooltip rows. */
  formatValue?: (value: number) => string
  /** Optional accessible reading of a value (units, spoken form); visible rows stay bare. */
  formatAriaValue?: (value: number) => string
  /** Optional shorter format for numeric y-axis ticks. */
  formatAxisTick?: (value: number) => string
  /** Optional extra shared rows per category, appended after the series rows (e.g. a mean rent). */
  categoryRows?: readonly (readonly CahierTooltipRow[] | null)[]
  /** With `categoryRows`: the category's own rows replace the series rows instead of following them. */
  replaceRows?: boolean
  /**
   * Legend label for stacked segment kinds; rendered when a visible series
   * declares any segment. Legend kinds are the union of segment keys having
   * at least one finite value > 0 on a visible series.
   */
  segmentLegendLabel?: string
  /**
   * Canonical stack order (bottom→top) of segment keys for the legend. Keys
   * present in the data but unlisted keep encounter order after the listed
   * ones; listed keys with no segment anywhere are omitted.
   */
  segmentOrder?: readonly string[]
}

export interface CahierFigureTickOptions {
  grading?:
    | { kind: 'adaptive'; targetCount?: number }
    | { kind: 'fixed'; step: number; maximumGap?: number }
  labels?: {
    avoidValues?: readonly number[]
    minimumGap?: number
  }
}

function graduationStep(maximum: number, count: number): number {
  const roughStep = maximum / Math.max(1, count - 1)
  const magnitude = 10 ** Math.floor(Math.log10(roughStep))
  const normalized = roughStep / magnitude
  const factor = [1, 2, 2.5, 5, 10].reduce((nearest, candidate) =>
    Math.abs(candidate - normalized) < Math.abs(nearest - normalized) ? candidate : nearest,
  )
  return factor * magnitude
}

/** Return numeric tick values without extending a data-derived domain. */
export function valeursGraduationPourDomaine(
  maximum: number,
  options: CahierFigureTickOptions = {},
): readonly number[] {
  const safeMaximum = Math.max(0, maximum)
  if (safeMaximum === 0) {
    return [0]
  }

  const grading = options.grading ?? { kind: 'adaptive' as const, targetCount: 6 }
  if (grading.kind === 'fixed' && grading.step > 0) {
    const values: number[] = [0]
    const lastInteriorValue = Math.max(0, safeMaximum - (grading.maximumGap ?? 0))
    for (let value = grading.step; value < lastInteriorValue; value += grading.step) values.push(value)
    values.push(safeMaximum)
    return values
  }

  const count = Math.max(2, Math.round(grading.kind === 'adaptive' ? grading.targetCount ?? 6 : 6))
  const step = graduationStep(safeMaximum, count)
  const values: number[] = [0]
  for (let value = step; value < safeMaximum; value += step) values.push(value)
  values.push(safeMaximum)
  return values
}

function approximateLabelWidth(label: string): number {
  return Math.max(24, label.length * 7)
}

/** Suppress only labels whose occupied box collides with protected positions. */
export function etiquettesGraduationSansChevauchement(
  ticks: readonly CahierFigureAxisTick[],
  protectedPositions: readonly number[],
  minimumGap = 8,
): readonly CahierFigureAxisTick[] {
  const preserved = ticks.filter((_, index) => index === 0 || index === ticks.length - 1)
  const isTooClose = (tick: CahierFigureAxisTick, otherPosition: number): boolean =>
    Math.abs(tick.position - otherPosition) < approximateLabelWidth(tick.label ?? '') / 2 + minimumGap
  const isTooCloseToTick = (tick: CahierFigureAxisTick, other: CahierFigureAxisTick): boolean =>
    Math.abs(tick.position - other.position) <
      (approximateLabelWidth(tick.label ?? '') + approximateLabelWidth(other.label ?? '')) / 2 + minimumGap

  const visible = [...preserved]
  return ticks.map((tick, index) => {
    if (tick.label === null || index === 0 || index === ticks.length - 1) return tick
    const collidesWithProtected = protectedPositions.some((position) => isTooClose(tick, position))
    const collidesWithPreserved = preserved.some((other) => other !== tick && isTooCloseToTick(tick, other))
    const collidesWithVisible = visible.some((other) => other !== tick && isTooCloseToTick(tick, other))
    if (collidesWithProtected || collidesWithPreserved || collidesWithVisible) {
      return { ...tick, label: null }
    }
    visible.push(tick)
    return tick
  })
}

/** Build positioned, formatted ticks for a figure geometry. */
export function graduationsPourDomaine(
  maximum: number,
  geometry: CahierFigureGeometry = CAHIER_FIGURE_GEOMETRY,
  options?: CahierFigureTickOptions,
): readonly CahierFigureAxisTick[] {
  const safeMaximum = Math.max(0, maximum)
  const values = valeursGraduationPourDomaine(safeMaximum, options)
  if (safeMaximum === 0) {
    return [{ key: 0, position: geometry.margin.left, label: '0' }]
  }

  const plotWidth = geometry.width - geometry.margin.left - geometry.margin.right
  const formatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
  const ticks = values.map((value, index) => ({
    key: index === values.length - 1 ? 'maximum' : value,
    position: geometry.margin.left + (value / safeMaximum) * plotWidth,
    label: formatter.format(value),
  }))
  const protectedPositions = options?.labels?.avoidValues?.map((value) =>
    geometry.margin.left + (Math.max(0, Math.min(value, safeMaximum)) / safeMaximum) * plotWidth,
  ) ?? []
  return etiquettesGraduationSansChevauchement(ticks, protectedPositions, options?.labels?.minimumGap)
}

export type CahierSummaryPlotLayout = {
  readonly geometry: CahierFigureGeometry
  readonly groupCenters: readonly number[]
  readonly rowPitch: number
  readonly barHeight: number
}

const SUMMARY_PLOT_BAR_HEIGHT = 22
const SUMMARY_PLOT_ROW_PITCH = 30
const SUMMARY_PLOT_GROUP_GAP = 32
const SUMMARY_PLOT_OUTER_PADDING = 24

/** Build an intrinsic summary-plot geometry from its group and row counts. */
export function layoutCahierSummaryPlot(groupCount: number, rowCount: number): CahierSummaryPlotLayout {
  const safeGroupCount = Math.max(1, Math.floor(groupCount))
  const safeRowCount = Math.max(1, Math.floor(rowCount))
  const { margin, width } = CAHIER_SUMMARY_PLOT_FRAME
  const groupHeight = SUMMARY_PLOT_BAR_HEIGHT + (safeRowCount - 1) * SUMMARY_PLOT_ROW_PITCH
  const contentHeight = SUMMARY_PLOT_OUTER_PADDING * 2 +
    safeGroupCount * groupHeight + (safeGroupCount - 1) * SUMMARY_PLOT_GROUP_GAP
  const height = margin.top + contentHeight + margin.bottom
  const firstGroupTop = margin.top + SUMMARY_PLOT_OUTER_PADDING
  const groupCenters = Array.from({ length: safeGroupCount }, (_, index) =>
    firstGroupTop + groupHeight / 2 + index * (groupHeight + SUMMARY_PLOT_GROUP_GAP),
  )

  return {
    geometry: { width, height, margin },
    groupCenters,
    rowPitch: SUMMARY_PLOT_ROW_PITCH,
    barHeight: SUMMARY_PLOT_BAR_HEIGHT,
  }
}

/** A semantic legend entry declared by evidence and rendered by a figure. */
export type FigureLegendMarker = 'icon' | 'line' | 'dot' | 'dash' | 'square' | 'slash' | 'tick'

export interface FigureLegendEntry {
  key: string
  label: string
  /** Nom complet réservé aux technologies d’assistance (portée de comparaison). */
  ariaLabel?: string
  marker: FigureLegendMarker
  iconKey?: string
  tone?: string
  /** Optional composite mark fill (e.g. the bike protected+shared gradient). */
  markBackground?: string
  /**
   * Id of an SVG `<pattern>` defined in the same document (e.g. a chart's
   * hatch `<defs>`): the legend mark renders a mini rect filled with that very
   * pattern — the single pattern definition — instead of a CSS imitation.
   */
  markPatternId?: string
  /** A supported layer keeps its toggle even when its observations are unavailable. */
  persistentToggle?: boolean
}

/** Les tons des lignes de détail partagées par tous les tooltips du Cahier. */
export type CahierTooltipTone = 't' | 'b' | 'c' | 'neutral'

/** The compared reading rendered directly beneath its focal row. */
export interface CahierTooltipComparison {
  value: string
  /** Producer-served ordinal, already formatted (`1er/3`); never derived from local facts. */
  rank?: string | null
  /** The structured producer ordinal behind `rank`: the shared extreme-rank
   *  outline reads it instead of parsing the formatted text (#1004). */
  rankEvidence?: { position: number; size: number; ties?: number | null } | null
  /** The same ordinal for assistive technology, spelled out (`1er/3 (ex æquo)`). */
  rankAria?: string | null
  /** Complete accessible reading, including the resolved scope; the visible label stays « Groupe comparé ». */
  ariaLabel?: string
}

export interface CahierTooltipRow {
  label: string
  ariaLabel?: string
  value: string
  tone?: CahierTooltipTone
  icon?: Component
  markerColor?: string
  marker?: 'dot' | 'slash'
  /** Attached below this focal row, one type step smaller, with no glyph of its own. */
  comparison?: CahierTooltipComparison | null
}

/** A shared HTML tooltip anchor, expressed in its containing figure's space. */
export interface CahierFigureTooltipAnchor {
  x: string
  y?: string
}
import type { Component } from 'vue'
