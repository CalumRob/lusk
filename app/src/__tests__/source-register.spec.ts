import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { currentVintage, declaredSourceFrom, declaredSourcesFor, sourceDisplayName } from '@/fiche/content/sourceRegister'
import type { SourceRecord, ThemeMetadata } from '@/payload/types'

/**
 * #1305 — the one declared-source resolver.
 *
 * Review round 1: the current vintage comes from the contract's dates, never
 * from the array order; an empty publisher falls back to the dataset; and a
 * declared source id that the metadata cannot resolve is a loud contract error.
 */

function record(overrides: Partial<SourceRecord> = {}): SourceRecord {
  return {
    dataset: 'Jeu de données',
    publisher: 'Producteur',
    url: 'https://example.test',
    licence: 'Licence Ouverte',
    vintage: '2024',
    freshness: '',
    ...overrides,
  }
}

describe('sourceRegister — declared sources (#1305)', () => {
  it('selects the current vintage by its dates, not by array order', () => {
    const source = record({
      vintages: [
        { id: 'v1', label: 'v1', version: '2024', licence: null, dateReference: '2024-01-01', datePublication: '2024-06-01' },
        { id: 'v3', label: 'v3', version: '2026', licence: null, dateReference: '2026-01-01', datePublication: '2026-03-01' },
        { id: 'v2', label: 'v2', version: '2025', licence: null, dateReference: '2025-01-01', datePublication: '2025-06-01' },
      ],
    })
    expect(currentVintage(source)?.id).toBe('v3')
    expect(declaredSourceFrom('source', { theme: 'mobilite', sources: {}, indicator_labels: {}, detail_labels: {}, param_labels: {}, source_records: { source } } as unknown as ThemeMetadata)?.version)
      .toBe('2026')
  })

  it('uses the publication date when the reference date is absent', () => {
    const source = record({
      vintages: [
        { id: 'a', label: 'a', version: '2024', licence: null, dateReference: null, datePublication: '2024-06-01' },
        { id: 'b', label: 'b', version: '2025', licence: null, dateReference: null, datePublication: '2025-06-01' },
      ],
    })
    expect(currentVintage(source)?.id).toBe('b')
  })

  it('falls back to the dataset when the publisher is empty', () => {
    expect(sourceDisplayName(record({ publisher: '   ', dataset: 'Jeu sans éditeur' })))
      .toBe('Jeu sans éditeur')
    expect(sourceDisplayName(record({ publisher: 'INSEE' }))).toBe('INSEE')
  })

  it('fails loudly when a declared source id is absent from source_records', () => {
    const metadata = {
      theme: 'mobilite', sources: { offre_tc: 'korrigo' }, indicator_labels: {}, detail_labels: {}, param_labels: {},
      source_records: {},
    } as unknown as ThemeMetadata
    expect(() => declaredSourcesFor(['offre_tc'], metadata))
      .toThrow(/Source déclarée absente de source_records : korrigo/)
  })

  it('every published Mobilité indicator source resolves in source_records', () => {
    const metadata = JSON.parse(
      readFileSync(resolve(process.cwd(), 'src', 'payload', 'theme-metadata', 'theme_mobilite.json'), 'utf8'),
    ) as ThemeMetadata
    for (const [indicator, sourceId] of Object.entries(metadata.sources)) {
      expect(metadata.source_records?.[sourceId], `${indicator} → ${sourceId}`).toBeDefined()
    }
  })
})
