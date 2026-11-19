/** Shared, domain-neutral contracts of the Cahier concentric donut. */
import type { CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'

/**
 * The one dimming value of the donut: the opacity of a de-emphasised segment (a product
 * not hovered or focused), and the resting opacity of the comparison ring. Both read this
 * constant, so the comparison ring at rest looks exactly like a de-emphasised focal segment.
 */
export const CAHIER_DONUT_DIM_OPACITY = 0.55

export interface CahierDonutSegment {
  key: string
  label: string
  /** Non-negative weight; the ring's segments are drawn proportionally to their sum. */
  value: number
  color: string
}

export interface CahierDonutRing {
  key: string
  /** Shown in the shared legend (for example the territory name or the Groupe comparé). */
  label: string
  segments: readonly CahierDonutSegment[]
  /**
   * The comparison ring: at rest its segments take the dim opacity (CAHIER_DONUT_DIM_OPACITY),
   * the same treatment as a de-emphasised focal segment, so it reads lighter than the focal ring.
   */
  dimmed?: boolean
}

export interface CahierDonutReading {
  title: string
  rows: readonly CahierTooltipRow[]
}
