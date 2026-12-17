import type { DirectionRang } from '@/methodes/indicateurs'
import type { ModeContexteComparaison } from '@/fiche/comparisonContext'
import type { Sexe, TerritoireType } from '@/payload/types'

/** The availability of a normalized fact, independent of how a surface lays it out. */
export type FactAvailability = 'complete' | 'incomplete' | 'absent'

/** The source clock carried by one fact. No payload row is exposed to callers. */
export interface FactProvenance {
  sourceId: string | null
  source: string
  version: string
  referenceDate: string | null
  publicationDate: string | null
  /** Original producer lineage, retained when the normalized consumer uses only source clocks. */
  lineage?: Record<string, unknown>
  /** v2 descriptor source facts served verbatim (never an id as a reader name). */
  licence?: string | null
  url?: string | null
}

export type ComparisonScopeKind =
  | 'selection'
  | 'communes-densite'
  | 'communes-littoral'
  | 'communes-epci'
  | 'communes-bretagne'
  | 'epcis-bretagne'
  | 'departements-bretagne'

/** The one peer universe used for both a fact's rank and its reference value. */
export interface ComparisonScope {
  kind: ComparisonScopeKind
  territoryIds?: readonly string[]
  mode?: ModeContexteComparaison
  label?: string
}

export interface ComparisonRank {
  position: number
  size: number
  /** Producer-served tie count at this position, itself included; absent when unknown. */
  ties?: number | null
}

export type StatistiqueReference = 'mean' | 'median'
  | 'moyenne_poolee' | 'somme' | 'minimum' | 'maximum' | 'moyenne_des_valeurs'

/** The app-owned wording of every comparison statistic (law's Combinaison or legacy mean/median). */
export const LIBELLES_STATISTIQUE_REFERENCE: Readonly<Record<StatistiqueReference, string>> = {
  mean: 'Moyenne',
  median: 'Médiane',
  moyenne_poolee: 'Moyenne poolée',
  somme: 'Somme',
  minimum: 'Minimum',
  maximum: 'Maximum',
  moyenne_des_valeurs: 'Moyenne des valeurs',
}

export function libelleStatistiqueReference(kind: StatistiqueReference | null | undefined): string {
  return kind ? LIBELLES_STATISTIQUE_REFERENCE[kind] : 'Médiane'
}

const PREFIXE_STATISTIQUE = new RegExp(
  `^(?:${Object.values(LIBELLES_STATISTIQUE_REFERENCE)
    .sort((left, right) => right.length - left.length)
    .map((label) => label.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))
    .join('|')}) des `,
  'u',
)

/** Retire le préfixe « <statistique> des » d'un libellé de comparaison, quel que soit son type. */
export function comparaisonSansStatistique(label: string | null): string | null {
  return label === null ? null : label.replace(PREFIXE_STATISTIQUE, '')
}

export interface ComparisonReference {
  kind: StatistiqueReference
  value: number
  /**
   * API-owned contributing commune identities of an explicit equal-weight mean
   * (#996/ADR-0045). Present only for a mean; a consumer compares this list
   * across a total and its partitions instead of comparing counts.
   */
  eligibleMembers?: readonly string[]
}

/** A named territory's own mean, distinct from a statistic over peer territories. */
export interface TerritorialScalarReference {
  kind: 'territory-mean'
  territory: { type: string; id: string; name: string }
  label: string
  value: number
  unit: string
}

export interface FactComparison {
  direction: DirectionRang
  scope: ComparisonScope
  rank: ComparisonRank | null
  reference: ComparisonReference | null
}

/** A numeric fact normalized away from the payload's row and rank columns. */
export interface NumericFact {
  key: string
  detail: string | null
  /** Producer-declared numeric position for an ordered series axis. */
  axisValue?: number
  sex?: Sexe | null
  /** Payload-owned label when this fact is a published indicator. */
  label?: string | null
  /** Producer/app display label for its declared category coordinate. */
  detailLabel?: string | null
  value: number | null
  unit: string
  availability: FactAvailability
  provenance: FactProvenance | null
  /** Full producer lineage where a publication names more than one source. */
  sourceLineage?: readonly FactProvenance[]
  comparison: FactComparison | null
  /** Published aggregation semantics, including when the reference is unavailable. */
  comparisonBasis: 'territory-median' | 'territory-mean' | 'building-weighted-mean' | 'pooled-building-mean'
    | 'groupe-moyenne-poolee' | 'groupe-somme' | 'groupe-minimum' | 'groupe-maximum' | 'groupe-moyenne-des-valeurs'
  reason: string | null
}

/** Named analytical series evidence has no territory identity and is never a focal observation. */
export interface NamedTrajectoryReference {
  indicatorId: string
  id: string
  label: string
  role: string
  statistic: string
  unit: string
  points: readonly NumericFact[]
}

/** API-owned aggregate curve for the resolved comparison scope (never member curves). */
export interface SelectedTrajectoryComparison {
  statistic: 'mean'
  scope: ComparisonScope
  selectedMemberCount: number
  eligibleCount: number
  modelZeroReasonCounts: Readonly<Record<string, number>>
  sourceLineage: readonly FactProvenance[]
  points: readonly NumericFact[]
}

export interface MobilityTrajectoryContract {
  axisKind: 'duration_minute'
  axisValues: readonly string[]
  axisNumericValues: readonly number[]
  comparisonPoint: string
  comparisonStatistic: 'mean'
  comparisonScope: 'selected_group'
}

export type MobiliteService =
  | 'administration'
  | 'alimentation'
  | 'sante'
  | 'banque'
  | 'ecole'

export type MobiliteAccessMode = 'car' | 'bike' | 'walkTransit'

/** Canonical labels for the three mobility modes used throughout the fiche. */
export const MOBILITE_MODE_LABELS: Readonly<Record<MobiliteAccessMode, string>> = {
  car: 'Voiture',
  bike: 'À vélo + TC',
  walkTransit: 'À pied + TC',
}

/** Network labels are narrower than access labels: the OSM t network is
 * pedestrian and the b network is cycling; neither carries transit data. */
export const MOBILITE_RESEAU_MODE_LABELS: Readonly<Record<MobiliteAccessMode, string>> = {
  car: 'Réseau automobile',
  bike: 'Réseau cyclable',
  walkTransit: 'Réseau piéton',
}

export const MOBILITE_INACCESSIBLE_LABEL = 'Inaccessible'
/** Generic time-indexed ramp data; null values represent unavailable observations. */
export interface TimeRampPoint {
  xValue: number
  xLabel: string
  value: number | null
  referenceValue: number | null
  /** Producer-served ordinal for the compared reading; never derived from the focal value. */
  referenceRank?: ComparisonRank | null
}

export interface TimeRampSeries {
  key: string
  label: string
  points: readonly TimeRampPoint[]
}

export interface TimeRampFigureData {
  availability: FactAvailability
  xAxis: { label: string; unit: string }
  yAxis: { label: string; unit: string }
  series: readonly TimeRampSeries[]
  provenance: FactProvenance | null
  comparisonLabel: string | null
  /** The figure supports a comparison layer even when its current values are unavailable. */
  comparisonLayerSupported?: boolean
}

export interface TerritoryIdentity {
  code: string
  type: TerritoireType
  name: string
  department: string | null
  epci: string | null
  /** The published EPCI name for a commune's comparison context, when available. */
  epciName?: string | null
  densityClassCode?: string | null
}

export type MobilityResourceFailureStage = 'facts' | 'comparison'

/** Explicit per-resource publication failure carried through the fact model. */
export interface MobilityResourceFailure {
  key: string
  label: string | null
  stage: MobilityResourceFailureStage
  message: string
}

export interface MobilityFacts {
  indicators: readonly NumericFact[]
  namedTrajectoryReferences: readonly NamedTrajectoryReference[]
  /** Isolated producer publications that failed while the rest of the theme stayed usable. */
  resourceFailures?: readonly MobilityResourceFailure[]
  selectedTrajectoryComparison?: SelectedTrajectoryComparison | null
  trajectoryContract?: MobilityTrajectoryContract | null
  /** The statistic the active comparison actually requested (#997). */
  comparisonStatistic?: StatistiqueReference
}

/**
 * The target-scoped, presentation-neutral Mobilité facts result. The public
 * shape contains normalized facts only: no payload row, story-selection field,
 * or Vue presentation type crosses this seam.
 */
export interface TerritoryFacts {
  territory: TerritoryIdentity
  theme: 'mobilite'
  mobility: MobilityFacts
}
