/**
 * #1305 — the declared sources of a Cahier.
 *
 * A Cahier's Sources page must list the sources its declared Cells cite as soon
 * as it opens, without waiting for any Page's values. The declarations are the
 * producer's theme metadata (`sources` maps an indicator to its source id,
 * `source_records` owns the reader-facing record) and the indicator keys each
 * section declares.
 *
 * This module is the ONE place a declared source record becomes a reader-facing
 * source: the fiche's `ContentSource` and the Atelier's `CohortSource` both come
 * from `declaredSourceFrom`, so their wording cannot drift.
 */
import type { SourceRecord, SourceVintageRecord, ThemeMetadata } from '@/payload/types'
import type { ContentSource } from './themeContent'

/**
 * The canonical declared source. It is structurally the Atelier's
 * `CohortSource` (the fiche adapts it to `ContentSource`), but this module stays
 * outside the Atelier model so non-Atelier surfaces can import it (ADR-0046).
 */
export interface DeclaredSource {
  sourceId: string
  name: string
  vintageId?: string
  version?: string
  referenceDate?: string
  publicationDate?: string
  url?: string
  licence?: string
}

/**
 * The identity of one source observation. One key for every consumer: two
 * entries are the same source only when they name the same record, vintage and
 * dates (a source with a new vintage is a new observation).
 */
export function sourceIdentity(source: {
  sourceId?: string | null
  id?: string | null
  vintageId?: string | null
  version?: string | null
  referenceDate?: string | null
  publicationDate?: string | null
}): string {
  return [
    source.sourceId ?? source.id ?? '',
    source.vintageId ?? '',
    source.version ?? '',
    source.referenceDate ?? '',
    source.publicationDate ?? '',
  ].join('\u0000')
}

/** Keep the first occurrence of every item under one identity key, in declaration order. */
export function uniqueBy<T>(items: readonly T[], identity: (item: T) => string): T[] {
  const seen = new Set<string>()
  const unique: T[] = []
  for (const item of items) {
    const key = identity(item)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(item)
  }
  return unique
}

/** Keep the first occurrence of every source observation, in declaration order. */
export function uniqueSources<T extends Parameters<typeof sourceIdentity>[0]>(sources: readonly T[]): T[] {
  return uniqueBy(sources, sourceIdentity)
}

/** The reader-facing producer name: publisher, never an empty string. */
export function sourceDisplayName(record: SourceRecord): string {
  const publisher = record.publisher?.trim()
  return publisher || record.dataset
}

function vintageTime(vintage: SourceVintageRecord): number {
  const value = vintage.datePublication ?? vintage.dateReference
  const time = value ? Date.parse(value) : Number.NaN
  return Number.isFinite(time) ? time : Number.NEGATIVE_INFINITY
}

/**
 * The current vintage, selected from the contract's own fields: the latest
 * reference/publication date. The order of `vintages` is not a contract, so it
 * is never read as one; equal (or missing) dates keep declaration order.
 */
export function currentVintage(record: SourceRecord): SourceVintageRecord | null {
  let current: SourceVintageRecord | null = null
  for (const vintage of record.vintages ?? []) {
    if (!current || vintageTime(vintage) > vintageTime(current)) current = vintage
  }
  return current
}

/**
 * Resolve one declared source id through the theme's `source_records`. Returns
 * null only when the theme does not declare that source at all (e.g. an AEDAR
 * resource's source, owned by the AEDAR producer and served as evidence, #1304).
 */
export function declaredSourceFrom(sourceId: string, metadata?: ThemeMetadata): DeclaredSource | null {
  const record = metadata?.source_records?.[sourceId]
  if (!record) return null
  const vintage = currentVintage(record)
  return {
    sourceId,
    name: sourceDisplayName(record),
    ...(vintage?.id ? { vintageId: vintage.id } : {}),
    version: vintage?.version ?? record.vintage,
    ...(vintage?.dateReference ? { referenceDate: vintage.dateReference } : {}),
    ...(vintage?.datePublication ? { publicationDate: vintage.datePublication } : {}),
    ...(record.url ? { url: record.url } : {}),
    ...(record.licence ? { licence: record.licence } : {}),
  }
}

/** The fiche's shape of the one declared source. */
export function contentSourceOf(declared: DeclaredSource): ContentSource {
  return {
    id: declared.sourceId,
    source: declared.name,
    version: declared.version ?? declared.vintageId ?? '',
    referenceDate: declared.referenceDate ?? null,
    publicationDate: declared.publicationDate ?? null,
    ...(declared.url ? { url: declared.url } : {}),
    ...(declared.licence ? { licence: declared.licence } : {}),
  }
}

/**
 * Resolve the declared sources of one section from the indicator keys it
 * declares, in the order the section shows them.
 *
 * A declared indicator whose source id is absent from `source_records` is a
 * broken contract, never a silently shorter list: the caller fails loudly.
 */
export function declaredSourcesFor(
  indicatorKeys: readonly string[],
  metadata: ThemeMetadata,
): ContentSource[] {
  const seen = new Set<string>()
  const resolved: DeclaredSource[] = []
  for (const key of indicatorKeys) {
    const sourceId = metadata.sources?.[key]
    if (!sourceId) continue
    const source = declaredSourceFrom(sourceId, metadata)
    if (!source) throw new Error(`Source déclarée absente de source_records : ${sourceId} (${key})`)
    const identity = sourceIdentity(source)
    if (seen.has(identity)) continue
    seen.add(identity)
    resolved.push(source)
  }
  return resolved.map(contentSourceOf)
}
