/**
 * THROWAWAY #1039 — typed Habitat evidence for the second Cahier section:
 * the 2025 social-housing stock by product group and its cohort trajectory.
 * This is a real `ContentEvidence` kind, not a unit-body escape hatch.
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
  color: string
}

export interface HabitatDonutEvidence {
  scopeName: string
  total: number
  segments: readonly HabitatProduitSegmentEvidence[]
}

export interface HabitatCohortBinEvidence {
  label: string
  /** One count per product group, in the section's group order. */
  counts: readonly number[]
}

export interface HabitatStockYearEvidence {
  year: number
  /** Null is a real gap: no verified vintage, never an interpolated number. */
  total: number | null
}

export interface HabitatParcProduitsEvidence {
  kind: 'habitat-parc-social-produits'
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalName: string
  comparisonLabel: string | null
  comparisonNone: boolean
  figureTitles: { donut: string; comparison: string; trajectory: string }
  focalDonut: HabitatDonutEvidence
  comparisonDonut: HabitatDonutEvidence | null
  cohortBins: readonly HabitatCohortBinEvidence[]
  stockLine: readonly HabitatStockYearEvidence[]
  prose: readonly TextBlock[]
  sources: readonly ContentSource[]
  survivorCaveat: string
  footerNote: string
}

export interface HabitatParcProduitsSection
  extends ContentSectionBase<'parc-social-produits', HabitatParcProduitsEvidence> {
  label: string
}
