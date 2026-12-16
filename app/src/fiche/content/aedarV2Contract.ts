/**
 * Contrat de lecture AEDAR côté app v2 (#1505).
 *
 * Types et helpers purs partagés par le Cahier Mobilité (couche v2 + loi) et
 * les lecteurs encore présents pour la v1 jusqu'à #1507. Ce module ne lit ni
 * n'écrit le réseau et n'importe aucun client sémantique v1 : il ne dépend que
 * des types de domaine et de la grammaire de présentation.
 */
import type { MembreSelection, PresetComparaison, SelectionComparaison } from '../comparisonContext'
import type { ComparisonRank, StatistiqueReference } from './territoryFacts'
import { RANK_DISPLAY_MIN_SIZE } from '../figureGrammaire'

export type AedarTerritoryType = 'commune' | 'epci' | 'departement' | 'region'

export interface AedarTerritoryIdentity {
  territory_type: AedarTerritoryType
  territory_id: string
}

export interface AedarFact {
  territory_id: string
  territory_type: AedarTerritoryType
  typequ: string
  typequ_label: string
  identity: Record<string, string | null>
  n_addresses: number
  n_observed: number
  coverage_status: string
  measures: Record<string, number | null>
  source_id: string
  vintage_id: string
  source_url: string
  licence: string
  attribution: string
  reference_date: string | null
  publication_date: string | null
}

export interface AedarApiResponse {
  territory: AedarTerritoryIdentity
  content_version: string
  reference_content_version: string
  limit: number
  offset: number
  facts: AedarFact[]
}

export interface AedarProvenance {
  contentVersion: string
  sources: Array<Pick<AedarFact, 'source_id' | 'vintage_id' | 'source_url' | 'licence' | 'attribution' | 'reference_date' | 'publication_date'>>
}

export type AedarFetchResult =
  | { status: 'ready'; facts: AedarFact[]; contentVersion: string; referenceContentVersion: string; provenance: AedarProvenance }
  | { status: 'error'; error: { code: 'unknown-territory' | 'publication-unavailable' | 'network' | 'invalid-response'; message: string } }

export interface AedarTerritorySummaryReading extends Pick<AedarFact, 'source_id' | 'vintage_id' | 'source_url' | 'licence' | 'attribution' | 'reference_date' | 'publication_date'> {
  measure: string
  value: number | null
  /** The reading's Statut de Cellule: a summary is either measured or not available. */
  status: 'measured' | 'not_available'
  n_typequ: number | null
  n_addresses: number | null
  n_observed: number | null
  coverage_status: string | null
  statistic: 'direct'
}

export interface AedarTerritorySummary {
  territory: AedarTerritoryIdentity
  summaryContentVersion: string
  aedarContentVersion: string
  referenceContentVersion: string
  readings: readonly AedarTerritorySummaryReading[]
  provenance: AedarProvenance
}

export type AedarSummaryFetchResult =
  | { status: 'ready'; summary: AedarTerritorySummary }
  | { status: 'error'; error: { code: 'unknown-territory' | 'publication-unavailable' | 'network' | 'invalid-response'; message: string } }

export interface AedarFetchOptions {
  typequ?: string[]
  measures?: string[]
  /** Local cache/compatibility guard; not an API request field. */
  expectedContentVersion?: string
  expectedReferenceContentVersion?: string
  /**
   * #1002 — caller-scoped demand lifetime. It never aborts the shared read, but
   * a queued batch nobody waits on any more is not started off-screen.
   */
  signal?: AbortSignal
}

export type AedarComparisonIntent =
  | { kind: 'selected_comparison'; members: readonly MembreSelection[] }
  | { kind: 'fixed_comparison'; context: 'density_class' | 'littoral' | 'epci' | 'bretagne' | 'same_level' }

/**
 * #1044 — exhaustive commune-preset → fixed-context map. The old ternary ended
 * in `: 'bretagne'`, so ANY unknown commune preset silently became Bretagne.
 * A Record keyed by the closed PresetComparaison union makes a future preset a
 * compile error until its real context is declared here.
 */
const PRESET_AEDAR_CONTEXT: Record<PresetComparaison, Extract<AedarComparisonIntent, { kind: 'fixed_comparison' }>['context']> = {
  densite: 'density_class',
  epci: 'epci',
  bretagne: 'bretagne',
  littoral: 'littoral',
}

/**
 * Resolve one typed AEDAR comparison intent from the resolved Sélection. The
 * API declares `epci` and `bretagne` for communes only; for an EPCI or a
 * département the direct Bretagne universe is the existing `same_level`
 * context (the published Région aggregate over peer populations of the focal
 * level). The Région has no comparison, and explicit typed members are always
 * preserved verbatim. No default group or new policy is invented here.
 */
export function aedarComparisonIntent(options: {
  territoryType: AedarTerritoryType
  selection: SelectionComparaison | null | undefined
  presetDefaut: PresetComparaison | null | undefined
}): AedarComparisonIntent | null {
  const { territoryType, selection, presetDefaut } = options
  if (!selection || selection.etat === 'vide') return null
  if (selection.etat === 'membres') {
    return selection.membres.length
      ? { kind: 'selected_comparison', members: selection.membres } : null
  }
  const preset = selection.etat === 'preset' ? selection.preset : presetDefaut
  if (!preset || territoryType === 'region') return null
  if (territoryType === 'commune') {
    return { kind: 'fixed_comparison', context: PRESET_AEDAR_CONTEXT[preset] }
  }
  return preset === 'bretagne' ? { kind: 'fixed_comparison', context: 'same_level' } : null
}

export interface AedarComparisonCell extends Omit<Pick<AedarFact, 'typequ' | 'source_id' | 'vintage_id' | 'reference_date' | 'publication_date'>, 'typequ'> {
  typequ: string | null
  measure: string
  group_value: number | null
  group_coverage_status: string | null
  group_n_addresses: number | null
  group_n_observed: number | null
  statistic: 'direct' | 'pooled' | StatistiqueReference
  rank?: number | null
  rank_size?: number | null
  rank_ties?: number | null
  direction?: 'high' | 'low'
}

export interface AedarComparisonEvidence {
  label: string
  contentVersion: string
  referenceContentVersion: string
  /** Present only for aggregate comparisons served from the summary publication. */
  summaryContentVersion?: string
  aedarContentVersion?: string
  cells: readonly AedarComparisonCell[]
}

export interface AedarComparisonRequest {
  intent: AedarComparisonIntent
  label: string
  /**
   * #1044 — the focal commune's SERVED littoral class (C/NC), required for a
   * fixed `littoral` read. The API serves `group_id` on every fixed comparison
   * row; binding it to this value fails closed on a wrong-class echo (a C group
   * answering an NC focal, or vice versa). No geography is inferred here.
   */
  expectedLittoralCode?: 'C' | 'NC' | null
}

export type AedarComparisonResult = { status: 'ready'; evidence: AedarComparisonEvidence }
  | { status: 'error'; message: string }
  /** #1002 — the read was intentionally not started: the chapter demand left. */
  | { status: 'deferred' }

/** A missing/unknown coverage or a mismatched source clock is not comparable evidence. */
const cellIndexes = new WeakMap<AedarComparisonEvidence, Map<string, AedarComparisonCell>>()

export function aedarComparisonCell(evidence: AedarComparisonEvidence | null | undefined, typequ: string | undefined,
  measure: string): AedarComparisonCell | undefined {
  if (!evidence) return undefined
  let index = cellIndexes.get(evidence)
  if (!index) {
    index = new Map(evidence.cells.map((cell) => [`${cell.typequ ?? ''}/${cell.measure}`, cell]))
    cellIndexes.set(evidence, index)
  }
  return index.get(`${typequ ?? ''}/${measure}`)
}

export function aedarGroupValue(evidence: AedarComparisonEvidence | null | undefined, fact: AedarFact | null | undefined,
  measure: string): number | null {
  const cell = aedarComparisonCell(evidence, fact?.typequ, measure)
  return cell && fact && cell.group_coverage_status === 'covered'
    && (['source_id', 'vintage_id', 'reference_date', 'publication_date'] as const).every((key) => cell[key] === fact[key])
    ? cell.group_value : null
}

/** Registry-wide aggregate evidence is returned by the producer without a TYPEQU coordinate. */
export function aedarAggregateComparisonCell(evidence: AedarComparisonEvidence | null | undefined,
  measure: string): AedarComparisonCell | undefined {
  return aedarComparisonCell(evidence, undefined, measure)
}

/** The producer-served ordinal of a comparison cell, or null when it is not
 *  renderable — a served 1/1 is valid evidence but has no peer to position
 *  against, so only `RANK_DISPLAY_MIN_SIZE` decides whether a chip renders. */
export function aedarComparisonRank(cell: AedarComparisonCell | null | undefined): ComparisonRank | null {
  return cell?.rank && cell.rank_size && cell.rank_size >= RANK_DISPLAY_MIN_SIZE
    ? { position: cell.rank, size: cell.rank_size, ties: cell.rank_ties ?? null }
    : null
}
