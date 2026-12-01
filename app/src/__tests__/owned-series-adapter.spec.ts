import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { orderedSeriesAdapterFor, orderedSeriesFacts } from '../payload/orderedSeriesAdapter'
import { territoiresFixture } from '../payload/fixtures'
import { readFactRow } from './helpers/semanticApiFixtures'

const metadataMilieux = JSON.parse(readFileSync(join(process.cwd(), '..', 'pipeline', 'inst', 'extdata', 'theme-metadata', 'theme_milieux.json'), 'utf8'))
const metadataHabitat = JSON.parse(readFileSync(join(process.cwd(), '..', 'pipeline', 'inst', 'extdata', 'theme-metadata', 'theme_habitat.json'), 'utf8'))

describe('owned M2/M3 series adapter', () => {
  it('derives every ordered-series page identity from producer page and API declarations', () => {
    const themes = ['mobilite', 'demographie', 'habitat', 'economie', 'milieux', 'programmes']
    const declarations = themes.flatMap((theme) => {
      const metadata = JSON.parse(readFileSync(join(process.cwd(), '..', 'pipeline', 'inst', 'extdata',
        'theme-metadata', `theme_${theme}.json`), 'utf8'))
      return Object.entries(metadata.indicator_pages ?? {})
        .filter(([indicator, page]: [string, any]) => Boolean(page.series_dataset_id || metadata.owned_series_routes?.[indicator]))
        .map(([indicator]) => ({ theme, indicator }))
    })
    for (const { theme, indicator } of declarations) {
      expect(orderedSeriesAdapterFor(theme, indicator, { resource_id: indicator, indicator_id: indicator,
        theme_id: theme, shapes: ['ordered_series'], target_kinds: ['territory_cohort'] })).not.toBeNull()
    }
    expect(orderedSeriesAdapterFor('other', 'anything', { resource_id: 'anything', indicator_id: 'anything',
      theme_id: 'other', shapes: ['scalar'], target_kinds: ['territory_cohort'] })).toBeNull()
  })
  it('registers the metadata-owned prix_m2 dataset and preserves annual point lineage', () => {
    expect(orderedSeriesAdapterFor('habitat', 'prix_m2', {
      resource_id: 'prix_m2', indicator_id: 'prix_m2', theme_id: 'habitat',
      shapes: ['scalar', 'ordered_series'], target_kinds: ['territory_cohort'],
    })).toEqual({
      theme: 'habitat', indicator: 'prix_m2',
    })
    expect(metadataHabitat.indicator_pages.prix_m2.series_dataset_id).toBe('dvf_prix_m2')
    expect(metadataHabitat.indicator_pages.prix_m2.series_publication).toBe('owned')
    const fact = orderedSeriesFacts({
      dataset_id: 'dvf_prix_m2', indicator_id: 'prix_m2', axis_kind: 'year', unit: '€/m²',
      territory: { id: '22001', type: 'commune', name: 'Commune A1' },
      points: [{ axis: '2024', observation_period: '2024', value: null, status: 'not_available', provenance: [
        { revision_id: 'dvf-2025', source_id: 'dvf_2025_dep22', vintage_id: '2025', name: 'Etalab',
          dataset_name: 'DVF', version: '2025', reference_date: '2025-12-31', publication_date: '2026-05-18', revision_hash: 'hash' },
      ] }], comparison: { point: '2025' },
    }, 'habitat', territoiresFixture)
    expect(fact[0]).toMatchObject({ detail: '2024', value: null, observation_status: 'missing',
      vintage_id: '2025', observation_period: '2024' })
    expect(fact[0].provenance_revisions?.[0].revision_id).toBe('dvf-2025')
  })
  it('keeps the pooled prix_m2 cohort facts of the API row list (T1 `scalar_facet.cohort.result`)', () => {
    const source = { source_id: 'dvf_2025_dep22', name: 'Etalab DVF', vintage_id: '2025', version: '2025',
      reference_date: '2025-12-31', publication_date: '2026-05-18' }
    // Rows built with the API's one row schema (FACT_ROW_KEYS), never a hand-written layout.
    const result = [['22001', 'Commune A1', 987], ['22002', 'Commune A2', 987]].map(([id, name, value]) =>
      readFactRow({ territory: { id, type: 'commune', name }, value, status: 'measured', unit: '€/m²',
        sources: [source] }))
    const read = {
      dataset_id: 'dvf_prix_m2', indicator_id: 'prix_m2', axis_kind: 'year' as const, unit: '€/m²',
      territory: { id: '22001', type: 'commune' as const, name: 'Commune A1' }, points: [], comparison: null,
      scalar_facet: {
        cohort: { descriptor: { unit: '€/m²' }, result },
        comparison: { scope: {}, result: { status: 'available', statistic: 'median', median: 987,
          eligible_count: 2, missing_count: 0, direction: 'low', member_ranks: [
            { territory_id: '22001', rank: 1, rank_size: 2, rank_ties: 2 },
            { territory_id: '22002', rank: 1, rank_size: 2, rank_ties: 2 }] } },
      },
    }
    const facts = orderedSeriesFacts(read, 'habitat', territoiresFixture)
    const pooled = facts.filter((fact) => fact.detail === null)
    expect(pooled.map((fact) => [fact.territoire, fact.value])).toEqual([['22001', 987], ['22002', 987]])
    expect(pooled[0]).toMatchObject({ unit: '€/m²', fact_status: 'measured', native_scalar_comparison: {
      status: 'available', statistic: 'median', value: 987, eligible_count: 2, missing_count: 0,
      rank: 1, rank_size: 2, rank_ties: 2 } })
    expect(pooled[0].fact_sources?.[0]).toMatchObject({ sourceId: 'dvf_2025_dep22', version: '2025' })
    // A cohort facet without the API's row list is refused, never read as empty.
    expect(() => orderedSeriesFacts({ ...read, scalar_facet: { ...read.scalar_facet, cohort: { descriptor: {} } } },
      'habitat', territoiresFixture)).toThrow()
  })
  it('registers a dataset-qualified no-comparison adapter and preserves per-point revisions', () => {
    const adapter = orderedSeriesAdapterFor('milieux', 'artif_par_habitant', {
      resource_id: 'artif_par_habitant', indicator_id: 'artif_par_habitant', theme_id: 'milieux',
      shapes: ['ordered_series'], target_kinds: ['territory_cohort'],
    })
    expect(adapter).toEqual({ theme: 'milieux', indicator: 'artif_par_habitant' })
    expect(metadataMilieux.indicator_pages.artif_par_habitant.series_dataset_id).toBe('ocsge_artif_etats')
    expect(metadataMilieux.indicator_pages.artif_par_habitant.series_publication).toBe('owned')
    const response = {
      dataset_id: 'ocsge_artif_etats', indicator_id: 'artif_par_habitant', axis_kind: 'declared_detail' as const,
      unit: 'm²/hab', territory: { id: '22001', type: 'commune' as const, name: 'Commune A1' },
      points: [{ axis: 'M2', observation_period: '2021-2025', value: 0, status: 'measured' as const,
        provenance: [{ revision_id: 'rev-22-2021', source_id: 'ocsge_artificialisation_22_2021',
          vintage_id: '2021', name: 'IGN OCS-GE 22', dataset_name: 'OCS-GE', version: '2021',
          reference_date: '2021-01-01', publication_date: '2025-09-12', revision_hash: 'immutable-hash' }] },
      { axis: 'M3', observation_period: '2021-2025', value: null, status: 'not_available' as const, provenance: [] }],
      scope_series: [
        { territory: { id: '22001', type: 'commune' as const, name: 'Commune A1' }, points: [
          { axis: 'M2', observation_period: '2021-2025', value: 0, status: 'measured' as const,
            provenance: [{ revision_id: 'rev-22-2021', source_id: 'ocsge_artificialisation_22_2021',
              vintage_id: '2021', name: 'IGN OCS-GE 22', dataset_name: 'OCS-GE', version: '2021',
              reference_date: '2021-01-01', publication_date: '2025-09-12', revision_hash: 'immutable-hash' }] },
          { axis: 'M3', observation_period: '2021-2025', value: null, status: 'not_available' as const },
          { axis: '2025', observation_period: '2021-2025', value: 0, status: 'measured' as const, comparison_rank: 1, comparison_count: 2 },
        ] },
        { territory: { id: '22002', type: 'commune' as const, name: 'Commune A2' }, points: [
          { axis: 'M2', observation_period: '2021-2025', value: 12, status: 'measured' as const },
          { axis: 'M3', observation_period: '2021-2025', value: 15, status: 'measured' as const },
          { axis: '2025', observation_period: '2021-2025', value: 20, status: 'measured' as const, comparison_rank: 2, comparison_count: 2 },
        ] },
      ],
      comparison_point: '2025', comparison: { point: '2025', direction: 'low' as const,
        scope: { kind: 'level', territory_type: 'commune', epci_id: '243500139', rank_field: 'rang_epci' as const } },
    }
    const facts = orderedSeriesFacts(response, 'milieux', territoiresFixture)
    expect(facts.map((fact) => [fact.detail, fact.value])).toEqual([
      ['M2', 0], ['M3', null], ['2025', 0], ['M2', 12], ['M3', 15], ['2025', 20],
    ])
    expect(facts[0].provenance_revisions?.[0].revision_id).toBe('rev-22-2021')
    expect(facts[0].observation_period).toBe('2021-2025')
    expect(facts[0].rang_epci).toBeNull()
    expect(facts[1].observation_status).toBe('missing')
    expect(facts.find((fact) => fact.territoire === '22002' && fact.detail === '2025')?.rang_epci).toBe(2)
    expect(facts.find((fact) => fact.territoire === '22002' && fact.detail === 'M2')?.rang_epci).toBeNull()
  })
})
