/** Shared, domain-neutral line-chart contracts. */
import type { CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'

export interface CahierLineSeries {
  key: string
  label: string
  color: string
  points: readonly (number | null)[]
  comparison?: boolean
}
export type CahierLineSelection = { kind: 'x'; index: number } | { kind: 'series'; key: string }
export interface CahierLineReading { title: string; rows: readonly CahierTooltipRow[] }
