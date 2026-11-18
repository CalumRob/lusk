/**
 * THROWAWAY #1039 — typed Habitat evidence for the second Cahier section:
 * product composition, indexed stock trajectory and first-letting period flows.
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

export interface HabitatPeriodEvidence {
  label: string
  /** One count per product group, in the section's group order. */
  counts: readonly number[]
  /** 100 % shares of the period's surviving stock, same order. */
  shares: readonly number[]
}

export interface HabitatStockPointEvidence {
  year: number
  focalTotal: number | null
  focalIndex: number | null
  comparisonTotal: number | null
  comparisonIndex: number | null
}

export interface HabitatParcProduitsEvidence {
  kind: 'habitat-parc-social-produits'
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalName: string
  comparisonLabel: string | null
  comparisonNone: boolean
  figureTitles: { composition: string; stock: string; flow: string }
  composition: HabitatCompositionEvidence
  comparisonComposition: HabitatCompositionEvidence | null
  periods: readonly HabitatPeriodEvidence[]
  comparisonPeriods: readonly HabitatPeriodEvidence[] | null
  stockTrajectory: readonly HabitatStockPointEvidence[]
  /** Which same-level peer rule the compared index follows. */
  indexBasis: string
  prose: readonly TextBlock[]
  sources: readonly ContentSource[]
  survivorCaveat: string
  scopeNote: string
  footerNote: string
}

export interface HabitatParcProduitsSection
  extends ContentSectionBase<'parc-social-produits', HabitatParcProduitsEvidence> {
  label: string
}
