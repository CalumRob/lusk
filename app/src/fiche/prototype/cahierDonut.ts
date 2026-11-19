/** Shared, domain-neutral contracts of the Cahier concentric donut. */
import type { CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'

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
   * The comparison ring: its colours are the segment colours mixed 45 % into transparent,
   * the rule the AEDAR decile comparison uses (aedarFigureReadings: `color-mix(… 45%, transparent)`).
   */
  dimmed?: boolean
}

export interface CahierDonutReading {
  title: string
  rows: readonly CahierTooltipRow[]
}
