/**
 * THROWAWAY #1039 — pure geometry for the snapshot cloud's point inspection.
 * Kept outside the SFC so the tooltip clamp/flip and nearest-point touch rule are
 * testable without a browser; the component only converts client coordinates.
 */

export interface CloudPlotGeometry {
  readonly width: number
  readonly height: number
}

export interface CloudTooltipAnchor {
  readonly x: string
  readonly y: string
  readonly above: boolean
}

const TOOLTIP_MAX_WIDTH = 220
const TOOLTIP_EDGE_GAP = 12
const TOOLTIP_POINT_GAP = 10

/** Nearest plotted point in SVG user units, or null beyond the tolerance. */
export function nearestCloudPoint<T extends { x: number; y: number }>(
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
export function cloudTooltipAnchor(
  point: { x: number; y: number },
  geometry: CloudPlotGeometry,
  renderedWidth: number,
  scrollLeft = 0,
): CloudTooltipAnchor {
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
