/**
 * Cahier scatter cloud — pure zoom/pan domain.
 *
 * The cloud keeps its SVG size. Zoom narrows the visible data domain: both axes
 * share one span (`maximum / zoom`), and an origin per axis says where that
 * window starts. Ticks follow the visible domain, so the axis really changes.
 */

export const CAHIER_SCATTER_ZOOM_MIN = 1
export const CAHIER_SCATTER_ZOOM_MAX = 8
export const CAHIER_SCATTER_ZOOM_STEP = 1.5
/** Pixels of pointer travel before a press becomes a drag (no click-open). */
export const CAHIER_SCATTER_DRAG_TOLERANCE = 4

const WHEEL_RATE = 0.01
const LINE_HEIGHT = 16
const PAGE_HEIGHT = 400

export interface CahierScatterTick {
  readonly value: number
  readonly digits: number
}

/** Full-view maximum: every value fits, rounded up to `step` and never below `floor`. */
export function scatterMaximum(values: readonly number[], step = 5, floor = 5): number {
  return Math.max(floor, Math.ceil(Math.max(...values) / step) * step)
}

export function clampScatterZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return CAHIER_SCATTER_ZOOM_MIN
  const bounded = Math.min(CAHIER_SCATTER_ZOOM_MAX, Math.max(CAHIER_SCATTER_ZOOM_MIN, zoom))
  // Stepping out with ÷1.5 leaves float residue; snap back to the exact full view.
  return bounded - CAHIER_SCATTER_ZOOM_MIN < 1e-9 ? CAHIER_SCATTER_ZOOM_MIN : bounded
}

/** Width of the visible window on either axis, in data units. */
export function visibleSpan(maximum: number, zoom: number): number {
  return maximum / clampScatterZoom(zoom)
}

/** Keep the window inside [0, maximum]. */
export function clampOrigin(origin: number, maximum: number, span: number): number {
  return Math.min(Math.max(0, origin), Math.max(0, maximum - span))
}

/**
 * New origin after changing zoom, keeping the data value under `anchor`
 * (0 = origin edge, 1 = far edge) fixed on screen.
 */
export function zoomOrigin(
  origin: number,
  maximum: number,
  zoom: number,
  nextZoom: number,
  anchor: number,
): number {
  const span = visibleSpan(maximum, zoom)
  const nextSpan = visibleSpan(maximum, nextZoom)
  const value = origin + anchor * span
  return clampOrigin(value - anchor * nextSpan, maximum, nextSpan)
}

/** Multiplicative zoom for a wheel delta; positive deltaY (scroll down) zooms out. */
export function wheelZoomFactor(deltaY: number, deltaMode: number): number {
  const pixels = deltaMode === 1 ? deltaY * LINE_HEIGHT : deltaMode === 2 ? deltaY * PAGE_HEIGHT : deltaY
  return Math.exp(-pixels * WHEEL_RATE)
}

/** Decimal places that represent a tick step exactly (0,075 → three; 2,5 → one). */
export function digitsForTickStep(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 0
  let digits = 0
  let scaled = step
  while (digits < 6 && Math.abs(scaled - Math.round(scaled)) > 1e-9) {
    scaled *= 10
    digits += 1
  }
  return digits
}

/**
 * Ticks for the visible window. At full view the five ticks 0…maximum are kept;
 * once zoomed, round steps (1, 2, 2.5, 5 × 10ⁿ) cover [origin, origin+span].
 */
export function axisTicks(origin: number, span: number, maximum: number): CahierScatterTick[] {
  if (span >= maximum) {
    const digits = digitsForTickStep(maximum / 4)
    return Array.from({ length: 5 }, (_, index) => {
      const value = maximum * index / 4
      return { value, digits }
    })
  }
  const raw = span / 4
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalised = raw / magnitude
  const step = (normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 2.5 ? 2.5 : normalised <= 5 ? 5 : 10) * magnitude
  const digits = digitsForTickStep(step)
  const end = origin + span + step * 1e-9
  const ticks: CahierScatterTick[] = []
  for (let index = Math.ceil(origin / step - 1e-9); index * step <= end; index += 1) {
    const value = Number((index * step).toFixed(digits))
    ticks.push({ value, digits })
  }
  return ticks
}

/**
 * Origin after a pixel drag of `pixels` across a plot of `plotSize` pixels.
 * Horizontal: dragging right moves content right, so the window moves to lower values.
 * Vertical (`invert`): values grow upward, so dragging down moves the window up in value.
 */
export function panOrigin(origin: number, maximum: number, span: number, pixels: number, plotSize: number, invert = false): number {
  if (plotSize <= 0) return clampOrigin(origin, maximum, span)
  const shift = pixels / plotSize * span
  return clampOrigin(invert ? origin + shift : origin - shift, maximum, span)
}
