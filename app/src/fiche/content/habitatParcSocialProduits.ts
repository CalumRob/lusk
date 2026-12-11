/**
 * THROWAWAY #1039 — typed Habitat evidence for the second Cahier section: product
 * composition with published rents (donut), indexed stock, and the share of
 * dwellings entered into the social park per product, split by entry kind.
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

/** Mode of entry into the social park (RPLS LOCAT cohort), stacked in the entries figure. */
export type HabitatEntryKindKey = 'neuve' | 'acquisition' | 'reentree' | 'autre'

export interface HabitatEntryKindEvidence {
  key: HabitatEntryKindKey
  label: string
  focalCount: number
  /** Share of this product's own 2015–2024 entries, in %. */
  focalShareOfProduct: number
  comparisonCount: number | null
  comparisonShareOfProduct: number | null
  /**
   * This kind's contribution to the product's share of ALL entries, in
   * percentage points — the stacked segment height. Computed by the
   * projection; a product's kind values sum to its share.
   */
  focalSharePoints: number
  comparisonSharePoints: number | null
}

/**
 * One product of the entries figure: its share of the territory's dwellings entered
 * in 2015–2024 (among those still in stock on 1 January 2025), the served rank of
 * that share among the same-level peers (1 = largest, the focal excluded), and the
 * entry-kind split of those entries (segments sum to the product's entries).
 */
export interface HabitatFirstLettingEvidence {
  key: HabitatProduitKey
  label: string
  focalShare: number
  comparisonShare: number | null
  rank: ComparisonRank | null
  entryKinds: readonly HabitatEntryKindEvidence[]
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
