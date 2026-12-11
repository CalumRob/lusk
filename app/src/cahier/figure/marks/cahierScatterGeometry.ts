/**
 * Cahier scatter cloud — pure, domain-neutral geometry and point types.
 *
 * The frame geometry and its margins are the shared Cahier figure geometry, so
 * the cloud cannot drift from the frame it is drawn in.
 */

import { CAHIER_FIGURE_GEOMETRY, type CahierFigureGeometry } from '@/fiche/cahierFigureGrammaire'

export type CahierScatterGeometry = CahierFigureGeometry

/** One plotted point. `fill` and `ring` are CSS colours chosen by the caller. */
export interface CahierScatterPoint {
  readonly key: string
  readonly x: number
  readonly y: number
  readonly isFocal: boolean
  readonly fill: string
  /** Stroke colour for a ringed point; null draws none. */
  readonly ring?: string | null
  /** Full opacity instead of the muted default. */
  readonly solid?: boolean
}

/** A vertical (`x`) or horizontal (`y`) reference line at a data value. */
export interface CahierScatterReference {
  readonly axis: 'x' | 'y'
  readonly value: number
}

export interface CahierScatterTooltipContent {
  readonly title: string
  readonly subtitle?: string
  readonly rows: readonly {
    readonly label: string
    readonly value: string
    readonly tone: 'neutral'
    readonly ariaLabel?: string
    readonly marker?: 'dot' | 'slash'
    readonly markerColor?: string
    readonly markerRing?: string
  }[]
}

export interface CahierScatterTooltipAnchor {
  readonly x: string
  readonly y: string
  readonly above: boolean
}

const TOOLTIP_MAX_WIDTH = 300
const TOOLTIP_EDGE_GAP = 12
const TOOLTIP_POINT_GAP = 10

/** Plot geometry for a rendered width: the height steps down on narrow plots. */
export const CAHIER_SCATTER_HEIGHTS = { compact: 240, normal: 340, tall: 480 } as const
export type CahierScatterHeight = keyof typeof CAHIER_SCATTER_HEIGHTS

export function scatterGeometry(renderedWidth: number, heightOverride?: number): CahierScatterGeometry {
  return {
    width: renderedWidth,
    height: heightOverride ?? (renderedWidth < 500 ? 300 : 340),
    margin: CAHIER_FIGURE_GEOMETRY.margin,
  }
}

/** La boîte du titre d'axe Y, issue de la géométrie du nuage (#1325). */
export interface ScatterTitleBox {
  plotHeight: number
  bottomMargin: number
  centreFromTop: number
}

export function scatterAxisTitleGeometry(height: number): ScatterTitleBox {
  const geometry = scatterGeometry(0, height)
  const plotHeight = geometry.height - geometry.margin.top - geometry.margin.bottom
  return {
    plotHeight,
    bottomMargin: geometry.margin.bottom,
    centreFromTop: geometry.margin.top + plotHeight / 2,
  }
}

/** Nearest point in SVG user units, or null beyond the tolerance. */
export function nearestScatterPoint<T extends { x: number; y: number }>(
  points: readonly T[],
  x: number,
  y: number,
  maximumDistance: number,
): T | null {
  let nearest: T | null = null
  let distance = maximumDistance
  for (const point of points) {
    const candidate = Math.hypot(point.x - x, point.y - y)
    if (candidate <= distance) {
      nearest = point
      distance = candidate
    }
  }
  return nearest
}

/**
 * Clamp the tooltip horizontally inside the rendered plot and flip it above or
 * below the point so it never covers the inspected point.
 */
export function scatterTooltipAnchor(
  point: { x: number; y: number },
  geometry: Pick<CahierScatterGeometry, 'width' | 'height'>,
  renderedWidth: number,
  scrollLeft = 0,
): CahierScatterTooltipAnchor {
  const tooltipWidth = Math.min(TOOLTIP_MAX_WIDTH, Math.max(0, renderedWidth - TOOLTIP_EDGE_GAP * 2))
  const inset = tooltipWidth / 2 + TOOLTIP_EDGE_GAP
  const clamped = renderedWidth > 0 && geometry.width > 0
    ? Math.max(scrollLeft + inset, Math.min(scrollLeft + renderedWidth - inset, point.x)) / geometry.width
    : 0.5
  const yPercent = geometry.height > 0 ? point.y / geometry.height : 0
  const above = yPercent > 0.45
  return {
    x: `${(clamped * 100).toFixed(3)}%`,
    y: `calc(${(yPercent * 100).toFixed(3)}% ${above ? '-' : '+'} ${TOOLTIP_POINT_GAP}px)`,
    above,
  }
}
