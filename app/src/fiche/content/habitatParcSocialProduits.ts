/**
 * THROWAWAY #1039 — typed Habitat evidence for the second Cahier section:
 * product composition, indexed stock and the stock/first-letting gap per product.
 */
import type { ContentSectionBase, ContentSource, TextBlock } from './themeContent'
import type { ComparisonRank } from './territoryFacts'

/** Six product groups: PLAI merges FINAN_CODE 10/11 in every year. */
export type HabitatProduitKey =
  | 'plai'
  | 'hlm_avant_1977'
  | 'plus_pla_ordinaire'
  | 'pls'
  | 'pli'
  | 'autres'

/** Published SDES 2025 mean rent (€/m² of surface habitable, monthly) of one product group. */
export interface HabitatRentEvidence {
  /** The territory's own published value; null when not published (masked or absent). */
  focal: number | null
  /** Stock-weighted mean of the peers' published values; null without a comparison. */
  comparison: number | null
  /** The territory's rent served rank among the same-level peers with a published value (1 = highest). */
  rank: ComparisonRank | null
}

export interface HabitatProduitSegmentEvidence {
  key: HabitatProduitKey
  label: string
  count: number
  share: number
  color: string
  /** The focal share's served rank among the same-level peers; null without a comparison. */
  rank: ComparisonRank | null
  /** Null when no single published SDES rent bucket covers this group (see RENT_BUCKET). */
  rent: HabitatRentEvidence | null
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
  /** The focal index's served rank among the same-level peers' indices that year. */
  comparisonRank: ComparisonRank | null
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
  /** The focal gap's served rank among the same-level peers' gaps for this product. */
  rank: ComparisonRank | null
}

export interface HabitatParcProduitsEvidence {
  kind: 'habitat-parc-social-produits'
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalName: string
  comparisonLabel: string | null
  comparisonNone: boolean
  figureTitles: { composition: string; stock: string; gainLoss: string }
  /** One-line footnote under the composition figure (PLAI merges pre-2008 très social codes). */
  compositionNote: string
  composition: HabitatCompositionEvidence
  comparisonComposition: HabitatCompositionEvidence | null
  stockTrajectory: readonly HabitatStockPointEvidence[]
  stockAxisMinimum: number
  gainLoss: readonly HabitatGainLossEvidence[]
  prose: readonly TextBlock[]
  sources: readonly ContentSource[]
  survivorCaveat: string
  footerNote: string
}

export interface HabitatParcProduitsSection
  extends ContentSectionBase<'parc-social-produits', HabitatParcProduitsEvidence> {
  label: string
}
