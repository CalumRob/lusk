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

export interface HabitatSlopeEvidence {
  key: HabitatProduitKey
  label: string
  color: string
  focalStockShare: number
  focalRecentShare: number
  comparisonStockShare: number
  comparisonRecentShare: number
}

export interface HabitatParcProduitsEvidence {
  kind: 'habitat-parc-social-produits'
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalName: string
  comparisonLabel: string | null
  comparisonNone: boolean
  figureTitles: { composition: string; stock: string; slope: string }
  composition: HabitatCompositionEvidence
  comparisonComposition: HabitatCompositionEvidence | null
  stockTrajectory: readonly HabitatStockPointEvidence[]
  stockAxisMinimum: number
  slopes: readonly HabitatSlopeEvidence[]
  prose: readonly TextBlock[]
  sources: readonly ContentSource[]
  survivorCaveat: string
  footerNote: string
}

export interface HabitatParcProduitsSection
  extends ContentSectionBase<'parc-social-produits', HabitatParcProduitsEvidence> {
  label: string
}
