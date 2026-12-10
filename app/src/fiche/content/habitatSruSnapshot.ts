/**
 * THROWAWAY #1039 — typed Habitat evidence for the local HLM snapshot prototype.
 *
 * This is the real Cahier section contract (`ContentEvidence` + `ContentSection`)
 * for the snapshot's single communal section, not a unit-body escape hatch. It
 * is not a producer contract, a production Habitat API or a published SRU
 * reading: the fixture and its projection live beside the prototype.
 */
import type { ContentSectionBase, ContentSource, TextBlock } from './themeContent'

export type HabitatSruStatus =
  | 'met'
  | 'deficit'
  | 'carence'
  | 'exempt'
  | 'entrant'
  | 'near'
  | 'outside'
  | 'unknown'
  | 'discordant'

export interface HabitatSruMetricEvidence {
  key: 'actual' | 'virtual'
  /** App-owned base label, resolved from whether a published legal rate exists. */
  title: string
  focalValue: number | null
  comparisonMean: number | null
  /** Local prototype ordinal with the producer-shaped identity/direction. */
  comparisonRank: {
    position: number
    size: number
    ties: number
    direction: 'plus-est-mieux'
    key: string
  } | null
  /** The dashed objective is drawn only where the base carries the legal target. */
  objectiveVisible: boolean
  /** Honest state when the comparison cannot draw a mean or a rank. */
  unavailableNote: string | null
}

export interface HabitatSruCloudPointEvidence {
  code: string
  name: string
  /** Null for same-level aggregate points: SRU status is communal only. */
  status: HabitatSruStatus | null
  statusLabel: string | null
  x: number
  y: number
  /** Published legal rate, or null when the point's actual base is RPLS / RP. */
  legalRate: number | null
  target: number | null
  /** App-owned accessible base label for the tooltip's actual row. */
  actualLabel: string
  /** Provenance of the numerator actually plotted (tooltip/footer only). */
  sourceLabel: string
  isFocal: boolean
}

export interface HabitatSruCategoryEvidence {
  key: 'met' | 'deficit' | 'carence' | 'exempt' | 'near' | 'outside'
  label: string
  count: number
  /** Accessible/visible-tooltip definition, never a new visible paragraph. */
  definition: string | null
}

/** One state drives both the value and the rank; a dash never coexists with a rank. */
export type HabitatSruLevyState = 'out-of-scope' | 'exempt' | 'subject'

/** Tooltip anatomy of the modelled gross scalar (shared CahierFigureTooltip rows). */
export interface HabitatSruLevyTooltipEvidence {
  title: string
  subtitle: string | null
  rows: readonly { label: string; value: string }[]
}

export interface HabitatSruLevyScalarEvidence {
  label: string
  value: string
  /** Served rank of the focal scalar among subject peers; null for a dash, when off, and always for the modelled gross. */
  rank: { position: number; size: number; ties?: number | null; direction: 'plus-est-mieux'; key: string } | null
  ariaLabel: string
  /** Only the modelled gross carries one; null/absent for the official scalars. */
  tooltip?: HabitatSruLevyTooltipEvidence | null
}

export interface HabitatSruLevyEvidence {
  /** SRU situation of the focal commune, or of an aggregate's member communes. */
  state: HabitatSruLevyState
  /** The triple of scalars under the status badge: official net levy, modelled gross, missing dwellings. */
  focal: readonly [HabitatSruLevyScalarEvidence, HabitatSruLevyScalarEvidence, HabitatSruLevyScalarEvidence]
  /** The triple of group sums under the comparison table; null under « Aucune comparaison ». */
  group: {
    scalars: readonly [HabitatSruLevyScalarEvidence, HabitatSruLevyScalarEvidence, HabitatSruLevyScalarEvidence]
  } | null
}

export interface HabitatSruEvidence {
  kind: 'habitat-sru-parc-social'
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalName: string
  status: HabitatSruStatus | null
  statusLabel: string | null
  /** The 2026 SRU levy reading for the focal commune or member communes. */
  levy: HabitatSruLevyEvidence
  /** Counts of member communes, never a status assigned to the territory itself. */
  memberStatuses?: readonly HabitatSruCategoryEvidence[]
  memberOmittedNote?: string | null
  target: number | null
  entry: string | null
  classificationNote: string | null
  prose: readonly TextBlock[]
  sources: readonly ContentSource[]
  figureTitles: { status: string; bars: string; cloud: string }
  metrics: readonly [HabitatSruMetricEvidence, HabitatSruMetricEvidence]
  comparisonLabel: string | null
  comparisonNone: boolean
  partialEpci: boolean
  /** One section-level caveat, e.g. a focal outside a custom comparison group. */
  comparisonNote: string | null
  categories: readonly HabitatSruCategoryEvidence[]
  categoryUnit: 'communes'
  /** Unclassified proximity counts, kept honest without extra columns. */
  omittedNote: string | null
  proximityNote: string
  partialEpciNote: string | null
  footerNote: string
  points: readonly HabitatSruCloudPointEvidence[]
  /** Aggregate pages can also inspect the focal territory's communal observations. */
  memberPoints?: readonly HabitatSruCloudPointEvidence[]
}

export interface HabitatSruSection
  extends ContentSectionBase<'parc-social-communal', HabitatSruEvidence> {
  label: string
}
