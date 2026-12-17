/**
 * Source identity and deduplication shared by the Atelier, the Cahier and the
 * fiche. A source's identity is (sourceId, vintage, reference/date); labels and
 * wording come from the source itself, never from a second declaration table.
 */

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
