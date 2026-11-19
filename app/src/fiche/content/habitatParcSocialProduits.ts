/**
 * THROWAWAY #1039 — typed Habitat evidence for the second Cahier section: product
 * composition with published rents (donut), indexed stock, and the first-letting
 * gap per product (gain/loss).
 */
import type { ContentSectionBase, ContentSource, TextBlock } from './themeContent'
import type { ComparisonRank } from './territoryFacts'

/** Six product groups: PLAI merges FINAN_CODE 10/11 in every year. */
export type HabitatProduitKey =
  | 'hlm_avant_1977'
  | 'plai'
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
  /** The focal index's served rank among the same-level peers' indices; null at the origin year. */
  comparisonRank: ComparisonRank | null
  /** The focal dwelling count's served rank among the same-level peers' counts that year. */
  totalRank: ComparisonRank | null
}

/**
 * One product of the first-letting figure: its share of the territory's dwellings first let
 * in 2015–2024 (among those still in stock on 1 January 2025), and the served rank of that
 * share among the same-level peers (1 = largest, the focal excluded).
 */
export interface HabitatFirstLettingEvidence {
  key: HabitatProduitKey
  label: string
  focalShare: number
  comparisonShare: number | null
  rank: ComparisonRank | null
}

export interface HabitatParcProduitsEvidence {
  kind: 'habitat-parc-social-produits'
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalName: string
  comparisonLabel: string | null
  comparisonNone: boolean
  figureTitles: { composition: string; stock: string; firstLettings: string }
  composition: HabitatCompositionEvidence
  comparisonComposition: HabitatCompositionEvidence | null
  stockTrajectory: readonly HabitatStockPointEvidence[]
  firstLettings: readonly HabitatFirstLettingEvidence[]
  prose: readonly TextBlock[]
  sources: readonly ContentSource[]
  footerNote: string
}

export interface HabitatParcProduitsSection
  extends ContentSectionBase<'parc-social-produits', HabitatParcProduitsEvidence> {
  label: string
}
