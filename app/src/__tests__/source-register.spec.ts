import { describe, expect, it } from 'vitest'

import { sourceIdentity, uniqueBy, uniqueSources } from '@/fiche/content/sourceRegister'

describe('sourceRegister — one source identity and deduplication', () => {
  it('identifies a source by its id, vintage, version and dates', () => {
    expect(sourceIdentity({ sourceId: 'insee', vintageId: '2023', version: 'v1', referenceDate: '2023-01-01', publicationDate: '2026-06-30' }))
      .toBe('insee\u00002023\u0000v1\u00002023-01-01\u00002026-06-30')
    expect(sourceIdentity({ id: 'insee', version: 'v1' })).toBe('insee\u0000\u0000v1\u0000\u0000')
    expect(sourceIdentity({
      sourceId: 'insee', vintageId: '2023', version: 'v1', referenceDate: '2023-01-01', publicationDate: '2026-06-30',
    })).not.toBe(sourceIdentity({
      sourceId: 'insee', vintageId: '2024', version: 'v1', referenceDate: '2023-01-01', publicationDate: '2026-06-30',
    }))
  })

  it('keeps the first occurrence under one identity, in declaration order', () => {
    const first = { sourceId: 'a', vintageId: '2023', version: 'v1', referenceDate: null, publicationDate: null, label: 'first' }
    const duplicate = { ...first, label: 'second' }
    const other = { ...first, sourceId: 'b', label: 'other' }
    expect(uniqueSources([first, duplicate, other])).toEqual([first, other])
    expect(uniqueBy([2, 1, 2, 3, 1], (value) => String(value))).toEqual([2, 1, 3])
  })
})
