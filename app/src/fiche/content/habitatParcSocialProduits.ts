/**
 * THROWAWAY #1039 — typed Habitat evidence for the second Cahier section:
 * product composition, indexed stock and the stock/first-letting gap per product.
 */
import type { ContentSectionBase, ContentSource, TextBlock } from './themeContent'
import type { ComparisonRank } from './territoryFacts'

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
  /** The focal share's served rank among the same-level peers; null without a comparison. */
  rank: ComparisonRank | null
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
