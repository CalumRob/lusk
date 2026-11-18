/**
 * THROWAWAY #1039 — typed Habitat evidence for the second Cahier section:
 * product composition, indexed stock, and the gain/loss and first-letting
 * ramp readings of the bottom-right quadrant.
 */
import type { ContentSectionBase, ContentSource, TextBlock } from './themeContent'

/** Six product groups: PLAI merges FINAN_CODE 10/11 in every year. */
export type HabitatProduitKey =
  | 'plai'
  | 'hlm_historiques'
  | 'plus_pla_ordinaire'
  | 'pls'
  | 'pli'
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

/**
 * Survivor-based estimate at one first-letting year: the product's share of the
 * 2025 surviving stock whose first-letting year is ≤ that year, out of the whole
 * surviving stock first let by then.
 */
export interface HabitatRampPointEvidence {
  year: number
  focalShare: number | null
  comparisonShare: number | null
}

export interface HabitatRampSeriesEvidence {
  key: HabitatProduitKey
  label: string
  points: readonly HabitatRampPointEvidence[]
}

export interface HabitatFluxEvidence {
  gainLoss: readonly HabitatGainLossEvidence[]
  rampYears: readonly number[]
  ramp: readonly HabitatRampSeriesEvidence[]
}

export interface HabitatParcProduitsEvidence {
  kind: 'habitat-parc-social-produits'
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalName: string
  comparisonLabel: string | null
  comparisonNone: boolean
  figureTitles: { composition: string; stock: string }
  /** One-line footnote under the composition figure (PLAI merges pre-2008 très social codes). */
  compositionNote: string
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
