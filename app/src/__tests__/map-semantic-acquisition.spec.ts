import { afterEach, describe, expect, it, vi } from 'vitest'
import { acquireMapThemeFacts, factsCarteDepuisLectureCohorte } from '../payload/mapSemanticAcquisition'
import type { SemanticResourceDeclaration } from '../payload/semanticResourceClient'
import type { IndicatorPageMetadata, Territoire } from '../payload/types'

import { asReadEnvelope } from './helpers/semanticApiFixtures'

const declaration = (shape: string): SemanticResourceDeclaration => ({
  resource_id: 'densite', indicator_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km²',
  direction: 'high', allowed_levels: ['commune'], target_kinds: ['territory_cohort'], intents: ['facts'],
  shapes: [shape], sources: ['source-a'], fields: ['value'],
  map_eligible: true, counts_available: false,
})
const territories = [
  { territoire: '22001', type: 'commune' as const, nom: 'A', departement: null, epci: null },
  { territoire: '22002', type: 'commune' as const, nom: 'B', departement: null, epci: null },
] as Territoire[]
const scalarPage = { family: 'scalar', unit: 'hab/km²', direction: 'high', levels: ['commune'] } as unknown as IndicatorPageMetadata

function cohort(declaration: SemanticResourceDeclaration, observations: Record<string, unknown>[]) {
  return { resource: declaration.resource_id, target: { kind: 'territory_cohort', type: 'commune' },
    shape: declaration.shapes[0], content_version: 'facts-v1', reference_content_version: 'ref-v1',
    cohort: { territory_type: 'commune', department_id: null, epci_id: null, member_count: 2,
      reference_content_version: 'ref-v1', members: [
        { id: '22001', type: 'commune', name: 'A' }, { id: '22002', type: 'commune', name: 'B' },
      ] }, observations }
}

/** A hand-built map read body, presented in the API's one read envelope (#1228). */
function mapRead(data: Record<string, any>): Record<string, any> {
  return 'result' in data ? data : asReadEnvelope(data, data.target)
}

/** One member's collection entries as read rows, in the one read envelope. */
function collectionRows(body: Record<string, any>): Record<string, any>[] {
  return (body.territories ?? []).flatMap((member: Record<string, any>) => {
    const rows = asReadEnvelope({ unit: body.descriptor?.unit, completeness: member.completeness,
      availability: member.availability, entries: member.entries }, member.territory)
    return (rows.result ?? []) as Record<string, any>[]
  })
}

describe('map cohort adapter', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('returns empty facts for an empty matching catalogue without requesting a batch', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      contract: 'semantic-resource-catalogue-v1', resources: [],
    })))
    vi.stubGlobal('fetch', fetcher)
    const discovered = vi.fn()
    const result = await acquireMapThemeFacts('demographie', 'commune', territories, ['not-declared'], discovered)
    expect(discovered).toHaveBeenCalledWith([])
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(result.facts).toEqual([])
  })

  it('does not request a producer-excluded map resource even when presentation includes its identity', async () => {
    const excluded = { ...declaration('scalar'), map_eligible: false }
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      contract: 'semantic-resource-catalogue-v1', resources: [excluded],
    })))
    vi.stubGlobal('fetch', fetcher)

    const result = await acquireMapThemeFacts('demographie', 'commune', territories, ['densite'])
    expect(result.declarations).toEqual([])
    expect(result.facts).toEqual([])
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/resources',
      expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })

  it('fails before requesting map facts when discovery omits indicator map policy', async () => {
    const undeclared = declaration('scalar')
    delete undeclared.map_eligible
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      contract: 'semantic-resource-catalogue-v1', resources: [undeclared],
    })))
    vi.stubGlobal('fetch', fetcher)

    await expect(acquireMapThemeFacts('demographie', 'commune', territories, ['densite']))
      .rejects.toMatchObject({ kind: 'validation', file: '/api/resources' })
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/resources',
      expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })

  it('sends thirteen resources in bounded batches and admits each response by request position', async () => {
    const declarations = Array.from({ length: 13 }, (_, index) => ({
      ...declaration('scalar'), resource_id: `indicator_${index}`, indicator_id: `indicator_${index}`,
      label: `Resource ${index}`, fields: ['value', 'support_count', 'denominator_count'],
    }))
    const sent: Array<{ id: string; resource: string }> = []
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/resources') return new Response(JSON.stringify({
        contract: 'semantic-resource-catalogue-v1', resources: declarations,
      }))
      const request = JSON.parse(init?.body as string) as { items: Array<{ id: string; resource: string }> }
      expect(request.items.length).toBeLessThanOrEqual(12)
      sent.push(...request.items)
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results: request.items.map((item) => {
        const resource = declarations.find((candidate) => candidate.resource_id === item.resource)!
        const data = mapRead({ ...cohort(resource, []), observations: [], descriptor: { indicator_id: resource.indicator_id,
          theme_id: 'demographie', label: resource.label, unit: resource.unit, direction: 'high',
          comparison_facet: resource.indicator_id, allowed_levels: ['commune'], completeness: 'sparse',
          denominator_semantics: 'population', descriptor_version: 'descriptor-v1' } })
        return { id: item.id, resource: item.resource, status: 'available', data }
      }) }))
    })
    vi.stubGlobal('fetch', fetcher)
    const pages = Object.fromEntries(declarations.map((item) => [item.indicator_id, scalarPage]))
    const result = await acquireMapThemeFacts('demographie', 'commune', territories,
      declarations.map((item) => item.indicator_id), undefined, pages)
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(sent).toHaveLength(13)
    expect(result.declarations.map((item) => item.resource_id)).toEqual(declarations.map((item) => item.resource_id))
    expect(result.identities).toHaveProperty('indicator_12')
  })

  it('adapts API scalar evidence without a page catalogue, including zero, status and source clocks', () => {
    const resource = declaration('scalar')
    const data = mapRead({ ...cohort(resource, [{ territory: { id: '22001', type: 'commune', name: 'A' },
      status: 'measured', value: 0, sources: [{ source_id: 'source-a', name: 'Source', vintage_id: 'v1',
        version: '2025', reference_date: '2025-01-01', publication_date: '2025-02-01' }] }]),
      descriptor: { indicator_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km²',
        direction: 'high', comparison_facet: 'densite', allowed_levels: ['commune'], completeness: 'sparse',
        descriptor_version: 'descriptor-v1' } })
    const result = factsCarteDepuisLectureCohorte(resource, data, territories)
    expect(result.facts).toHaveLength(1)
    expect(result.facts[0]).toMatchObject({ territoire: '22001', value: 0, unit: 'hab/km²',
      fact_status: 'measured', vintage_version: '2025', source_id: 'source-a' })
    expect(result.identity).toMatchObject({ contentVersion: 'facts-v1', referenceContentVersion: 'ref-v1' })
  })

  it.each([
    ['wrong resource', (d: SemanticResourceDeclaration) => ({ ...cohort(d, []), resource: 'other' })],
    ['wrong reference identity', (d: SemanticResourceDeclaration) => ({ ...cohort(d, []), reference_content_version: 'stale' })],
    ['duplicate member', (d: SemanticResourceDeclaration) => ({ ...cohort(d, []), cohort: { ...cohort(d, []).cohort,
      member_count: 2, members: [{ id: '22001', type: 'commune', name: 'A' }, { id: '22001', type: 'commune', name: 'A' }] } })],
  ])('rejects %s before map admission', (_name, response) => {
    const resource = declaration('scalar')
    const data = mapRead(response(resource))
    expect(() => factsCarteDepuisLectureCohorte(resource, data, territories)).toThrow()
  })





  it('projects only the native annual grant comparison point, independent of point order', () => {
    const resource = { ...declaration('ordered_series'), resource_id: 'subventions_annuelles',
      indicator_id: 'subventions_annuelles', theme_id: 'programmes', unit: '€' }
    const points = (reverse = false) => {
      const rows = [
        { axis: '2023', observation_period: '2023', value: 20, status: 'measured', provenance: [] },
        { axis: '2025', observation_period: '2025', value: 50, status: 'measured', provenance: [] },
      ]
      return reverse ? rows.reverse() : rows
    }
    const makeData = (series: ReturnType<typeof points>) => mapRead({ ...cohort(resource, []),
      descriptor: { axis_kind: 'year', axis_values: ['2023', '2025'], comparison_point: '2023', unit: '€',
        completeness: 'sparse' },
      series: [{ territory: { id: '22001', type: 'commune', name: 'A' }, availability: 'complete', points: series },
        { territory: { id: '22002', type: 'commune', name: 'B' }, availability: 'complete', points: series }] })
    const first = factsCarteDepuisLectureCohorte(resource, makeData(points()), territories)
    const reordered = factsCarteDepuisLectureCohorte(resource, makeData(points(true)), territories)
    expect(first.grants.map((fact) => [fact.territoire, fact.detail, fact.value]))
      .toEqual([['22001', '2023', 20], ['22002', '2023', 20]])
    expect(reordered.grants.map((fact) => [fact.territoire, fact.detail, fact.value]))
      .toEqual(first.grants.map((fact) => [fact.territoire, fact.detail, fact.value]))
  })

  it.each([
    ['declared profile', 'declared_profile', { descriptor: { indicator: 'densite', label: 'Profile', unit: '%',
      allowed_levels: ['commune'], completeness: 'sparse', descriptor_version: 'profile-v1',
      comparison_scalar: null, required_scalar_version: null, denominator_semantics: 'population',
      comparison_point: { detail: 'age-1', sex: 'F', direction: 'high', unit: '%' },
      axes: [{ name: 'detail', key: 'age-1', label: 'Ages', order: 0, unit: '%' },
        { name: 'sex', key: 'F', label: 'Femmes', order: 0, unit: null }] },
      profiles: [{ territory: { id: '22001', type: 'commune', name: 'A' }, cells: [
        { detail: 'age-1', sex: 'F', unit: '%', denominator_semantics: 'population', status: 'measured', value: 0,
          sources: [{ source_id: 'source-a', name: 'Source', vintage_id: 'v1', version: '2025',
            reference_date: null, publication_date: null }] }] },
        { territory: { id: '22002', type: 'commune', name: 'B' }, cells: [
          { detail: 'age-1', sex: 'F', unit: '%', denominator_semantics: 'population', status: 'measured', value: 1,
            sources: [{ source_id: 'source-a', name: 'Source', vintage_id: 'v1', version: '2025',
              reference_date: null, publication_date: null }] }] }] }],
    ['sparse collection', 'period_detail', { territories: [{ territory: { id: '22001', type: 'commune', name: 'A' },
      completeness: 'observed_sparse', availability: 'observed', entries: [{ detail: 'Agriculture',
        observation_period: '2025', status: 'measured', value: 0,
        sources: [{ source_id: 'source-a', name: 'Source', vintage_id: 'v1', version: '2025',
          reference_date: null, publication_date: null }] }] },
      { territory: { id: '22002', type: 'commune', name: 'B' }, completeness: 'observed_sparse',
        availability: 'no_record', entries: [] }], descriptor: { kind: 'period_detail', unit: 'hab/km²' } }],
  ])('maps the declared %s shape without zero/missing conflation', (_name, shape, payload) => {
    const resource = { ...declaration(shape), ...(shape === 'declared_profile'
      ? { axes: ['detail', 'sex'], axis_values: [['detail', ['age-1']], ['sex', ['F']]] as Array<[string, string[]]> }
      : {}) }
    const base = { ...cohort(resource, []), ...payload }
    const raw = shape === 'period_detail'
      ? { ...base, result: collectionRows(base) }
      : mapRead(base)
    const result = factsCarteDepuisLectureCohorte(resource, raw, territories)
    expect(result.facts[0]).toMatchObject({ value: 0, unit: shape === 'declared_profile' ? '%' : 'hab/km²',
      ...(shape === 'declared_profile' ? { fact_status: 'measured' } : {}) })
    expect(result.facts[0]?.dimension).toBe(shape === 'period_detail' ? '2025' : undefined)
  })

  it('reads a dual scalar/series resource as the series its cohort answers', () => {
    const dual = { ...declaration('ordered_series'), resource_id: 'prix_m2', indicator_id: 'prix_m2',
      theme_id: 'habitat', label: 'Prix', unit: '€/m²', direction: 'low',
      shapes: ['scalar', 'ordered_series'], sources: ['dvf'], fields: ['value'] }
    const member = (id: string, name: string) => ({ id, type: 'commune', name })
    const source = { source_id: 'dvf', name: 'DVF', vintage_id: '2025', version: '2025',
      reference_date: '2025-01-01', publication_date: '2026-01-01' }
    const raw = mapRead({ resource: 'prix_m2', target: { kind: 'territory_cohort', type: 'commune' },
      content_version: 'v1', reference_content_version: 'ref-v1',
      descriptor: { axis_kind: 'year', axis_values: ['2024', '2025'], axis_numeric_values: [2024, 2025],
        unit: '€/m²', completeness: 'may_be_missing', comparison_point: '2025' },
      cohort: { territory_type: 'commune', department_id: null, epci_id: null, member_count: 2,
        reference_content_version: 'ref-v1', members: [member('22001', 'A'), member('22002', 'B')] },
      series: [
        { territory: member('22001', 'A'), availability: 'complete', points: [
          { axis: '2024', observation_period: '2024', status: 'measured', value: 1, provenance: [source] },
          { axis: '2025', observation_period: '2025', status: 'measured', value: 2, provenance: [source] }] },
        { territory: member('22002', 'B'), availability: 'complete', points: [
          { axis: '2024', observation_period: '2024', status: 'measured', value: 3, provenance: [source] },
          { axis: '2025', observation_period: '2025', status: 'measured', value: 4, provenance: [source] }] },
      ] })
    const facts = factsCarteDepuisLectureCohorte(dual, raw, territories).facts
    // The API's own cohort dispatch answers the series facet for a dual
    // resource (as the pre-T1 body's `shape` did): one fact per vintage, never
    // one pooled `detail: null` scalar.
    expect(facts.map((fact) => [fact.territoire, fact.detail, fact.value])).toEqual([
      ['22001', '2024', 1], ['22001', '2025', 2], ['22002', '2024', 3], ['22002', '2025', 4]])
    expect(facts.some((fact) => fact.detail === null)).toBe(false)
  })

  it.each([
    ['missing', null],
    ['no', false],
  ] as const)('reads a member with no membership row per the declared Règle d\'absence (%s)', (rule, absent) => {
    // 22001 is listed in ACV; 22002 has no row at all. What 22002 reads as is the
    // resource's own declaration (descriptor.absence_rule), never an app default.
    const resource = declaration('anchored_membership')
    const source = { source_id: 'source-a', name: 'Source', vintage_id: 'v1', version: '2025',
      reference_date: null, publication_date: null }
    const raw = {
      ...cohort(resource, []), descriptor: { absence_rule: rule },
      result: [{ territory: { id: '22001', type: 'commune', name: 'A' }, cellule: { detail: 'ACV' },
        value: null, status: 'measured', label: 'ACV', availability: 'observed', anchor_count: 1, anchor: null,
        relation: null, rider: null, sources: [source] }],
    }
    const { memberships } = factsCarteDepuisLectureCohorte(resource, raw, territories)
    const of = (territory: string, sigle: string) => memberships.find((entry) =>
      entry.territoire === territory && entry.sigle === sigle)!
    expect(of('22001', 'ACV')).toMatchObject({ member: true, availability: 'observed' })
    expect(of('22001', 'PVD')).toMatchObject({ member: absent })
    expect(of('22002', 'ACV')).toMatchObject({ member: absent, availability: 'no_record' })
  })
})
