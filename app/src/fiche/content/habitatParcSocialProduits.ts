/**
 * THROWAWAY #1039 — typed Habitat evidence for the second Cahier section:
 * product composition, indexed stock and the stock-to-recent-flow slope.
 */
import type { ContentSectionBase, ContentSource, TextBlock } from './themeContent'

export type HabitatProduitKey =
  | 'plai'
  | 'tres_social'
  | 'plus_pla_ordinaire'
  | 'pls'
  | 'pli'
  | 'hlm_historiques'
  | 'autres'

export interface HabitatProduitSegmentEvidence {
  key: HabitatProduitKey
  label: string
  count: number
  share: number
  color: string
}

export interface HabitatCompositionEvidence {
  scopeName: string
  total: number
  segments: readonly HabitatProduitSegmentEvidence[]
}

export interface HabitatStockPointEvidence {
  year: number
  focalTotal: number | null
  focalIndex: number | null
  /** Summed stock of the same-level peers (park-size weighted). */
  comparisonTotal: number | null
  comparisonIndex: number | null
}

/** One year of first lettings (LOCAT 2000–2024), focal counts by product in composition order. */
export interface HabitatAnnualFlowEvidence {
  year: number
  focalCounts: readonly number[]
  focalTotal: number
  /** PLAI share of the Groupe comparé's first lettings that year; null when no comparison. */
  comparisonPlaiShare: number | null
}

/** Share of one product among first lettings in one cohort period (surviving 2025 stock). */
export interface HabitatPeriodShareEvidence {
  key: HabitatProduitKey
  label: string
  focalCounts: readonly number[]
  focalTotals: readonly number[]
  focalShares: readonly (number | null)[]
  comparisonShares: readonly (number | null)[]
}

/** Percentage-point gap: share of 2015–2024 first lettings minus share of the 2025 stock. */
export interface HabitatGainLossEvidence {
  key: HabitatProduitKey
  label: string
  focalRecentShare: number
  focalStockShare: number
  focalGain: number
  comparisonRecentShare: number | null
  comparisonStockShare: number | null
  comparisonGain: number | null
}

export interface HabitatFluxEvidence {
  annual: readonly HabitatAnnualFlowEvidence[]
  periods: readonly string[]
  periodShares: readonly HabitatPeriodShareEvidence[]
  gainLoss: readonly HabitatGainLossEvidence[]
}

export interface HabitatParcProduitsEvidence {
  kind: 'habitat-parc-social-produits'
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalName: string
  comparisonLabel: string | null
  comparisonNone: boolean
  figureTitles: { composition: string; stock: string }
  composition: HabitatCompositionEvidence
  comparisonComposition: HabitatCompositionEvidence | null
  stockTrajectory: readonly HabitatStockPointEvidence[]
  stockAxisMinimum: number
  flux: HabitatFluxEvidence
  prose: readonly TextBlock[]
  sources: readonly ContentSource[]
  survivorCaveat: string
  footerNote: string
}

export interface HabitatParcProduitsSection
  extends ContentSectionBase<'parc-social-produits', HabitatParcProduitsEvidence> {
  label: string
}
