/** Shared, domain-neutral contracts of the Cahier point plot. */
import type { CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'

export interface CahierPointPlotPoint { x: number; y: number }

export interface CahierPointPlotProduct {
  key: string
  label: string
  focal: CahierPointPlotPoint | null
  comparison: CahierPointPlotPoint | null
  /** The shared tooltip rows for this product (built with the shared row model by the caller). */
  rows: readonly CahierTooltipRow[]
}
