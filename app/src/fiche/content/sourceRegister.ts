/**
 * #1305 — the declared sources of a Cahier.
 *
 * A Cahier's Sources page must list the sources its declared Cells cite as soon
 * as it opens, without waiting for any Page's values. The declarations are the
 * producer's theme metadata (`sources` maps an indicator to its source id,
 * `source_records` owns the reader-facing record) and the indicator keys each
 * section declares. The served facts' provenance is used only to verify the
 * declared register (`registerFromFacts`, pinned by the Mobilité equality test),
 * never to build the list the reader sees.
 */
import type { SourceRecord, ThemeMetadata } from '@/payload/types'
import type { FactProvenance } from './territoryFacts'
import type { ContentSource } from './themeContent'

/** The identity of one source observation: same record, same vintage, same dates. */
export function sourceIdentity(source: ContentSource): string {
  return [source.id, source.version, source.referenceDate, source.publicationDate].join('\u0000')
}

/** Keep the first occurrence of every source observation, in declaration order. */
export function uniqueSources(sources: readonly ContentSource[]): ContentSource[] {
  const seen = new Set<string>()
  const unique: ContentSource[] = []
  for (const source of sources) {
    const key = sourceIdentity(source)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(source)
  }
  return unique
}

/** The display record of one declared source id, exactly as the loaded path showed it. */
export function declaredSourceFrom(
  sourceId: string,
  metadata?: ThemeMetadata,
): ContentSource | null {
  const record = metadata?.source_records?.[sourceId]
  if (!record) return null
  const clock = firstVintage(record)
  return {
    id: sourceId,
    source: record.publisher ?? record.dataset,
    version: clock?.version ?? record.vintage,
    referenceDate: clock?.dateReference ?? null,
    publicationDate: clock?.datePublication ?? null,
    ...(record.url ? { url: record.url } : {}),
    ...(record.licence ? { licence: record.licence } : {}),
  }
}

function firstVintage(record: SourceRecord) {
  return record.vintages?.[0] ?? null
}

/**
 * Resolve the declared sources of one section from the indicator keys it
 * declares, in the order the section shows them.
 */
export function declaredSourcesFor(
  indicatorKeys: readonly string[],
  metadata?: ThemeMetadata,
): ContentSource[] {
  return uniqueSources(indicatorKeys.flatMap((key) => {
    const sourceId = metadata?.sources?.[key]
    if (!sourceId) return []
    const source = declaredSourceFrom(sourceId, metadata)
    return source ? [source] : []
  }))
}

/** The loaded path (kept for the equality guard): fact provenance → source record. */
export function sourceFromProvenance(
  provenance: FactProvenance | null,
  metadata?: ThemeMetadata,
): ContentSource | null {
  if (!provenance?.sourceId) return null
  const record = metadata?.source_records?.[provenance.sourceId]
  return {
    id: provenance.sourceId,
    source: record?.publisher ?? provenance.source,
    version: provenance.version,
    referenceDate: provenance.referenceDate,
    publicationDate: provenance.publicationDate,
    ...(record ? { url: record.url, licence: record.licence } : {}),
  }
}
