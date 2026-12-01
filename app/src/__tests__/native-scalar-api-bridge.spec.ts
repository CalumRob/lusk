import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chargerComparaisonsScalaires, chargerCohortePageScalaire, chargerFaitFocalPageScalaire } from '@/payload/scalarCohort'
import { validerCatalogueNavigateur } from '@/payload/validate'
import type { ScalarComparisonRequest } from '@/payload/scalarCohort'
import type { Territoire, TerritoireType } from '@/payload/types'
import type { SemanticResourceDeclaration } from '@/payload/semanticResourceClient'
import { asReadEnvelope, nativeResources, replayCapturedBatchV2 } from './helpers/semanticApiFixtures'

type NativeCapture = {
  level: TerritoireType
  catalogue: { resources: SemanticResourceDeclaration[] }
  territories?: Territoire[]
  cohort: { request: Record<string, any>; response_status?: number; response: Record<string, any> }
  focal: { request: Record<string, any>; response_status?: number; response: Record<string, any> }
  comparison: { request: Record<string, any>; response_status?: number; response: Record<string, any> }
}

const captures = new Map<TerritoireType, NativeCapture>([
  ['commune', JSON.parse(readFileSync(join(__dirname, 'fixtures/native-scalar-commune-api.json'), 'utf8'))],
  ['epci', JSON.parse(readFileSync(join(__dirname, 'fixtures/native-scalar-epci-api.json'), 'utf8'))],
  ['departement', JSON.parse(readFileSync(join(__dirname, 'fixtures/native-scalar-departement-api.json'), 'utf8'))],
])
const oneEligible = JSON.parse(readFileSync(join(__dirname, 'fixtures/native-scalar-commune-one-api.json'), 'utf8')) as NativeCapture
const unavailable = JSON.parse(readFileSync(join(__dirname, 'fixtures/native-scalar-commune-unavailable-api.json'), 'utf8')) as NativeCapture
const outsideMissingFocal = JSON.parse(readFileSync(join(__dirname, 'fixtures/native-scalar-commune-outside-missing-focal-api.json'), 'utf8')) as NativeCapture
const rawMetadata = JSON.parse(readFileSync(join(process.cwd(), '..', 'public/data/theme_demographie.json'), 'utf8'))
const metadata = { ...validerCatalogueNavigateur(rawMetadata, 'theme_demographie.json'), scalar_contracts: rawMetadata.scalar_contracts }

afterEach(() => vi.unstubAllGlobals())

async function adaptNativeCapture(wire: NativeCapture, corruption?: 'descriptor' | 'facet') {
  // These wire captures predate the additive discovery capabilities. Keep the
  // captured facts, clocks and requests unchanged; supply only those new flags
  // from today's producer-derived, database-free catalogue.
  const catalogue = wire.catalogue.resources.map((captured) => {
    const current = nativeResources().find((candidate) => candidate.resource_id === captured.resource_id)
    if (!current) throw new Error(`Captured scalar resource is no longer declared: ${captured.resource_id}`)
    return { ...captured, map_eligible: current.map_eligible, counts_available: current.counts_available }
  })
  const cohortData = wire.cohort.response.results[0].data
  const territories: Territoire[] = wire.territories ?? cohortData.cohort.members.map((row: { id: string; type: TerritoireType; name: string }) => ({
    territoire: row.id, type: row.type, nom: row.name,
    departement: wire.level === 'commune' ? cohortData.cohort.department_id : null, epci: null,
  }))
  const focalId = wire.focal.request.items[0].target.id
  const focal = territories.find((row) => row.territoire === focalId)!
  const comparisonResponse = structuredClone(wire.comparison.response)
  const focalResponse = structuredClone(wire.focal.response)
  if (corruption === 'descriptor') comparisonResponse.results[0].data.result.descriptor_version = 'wrong-descriptor'
  if (corruption === 'facet') focalResponse.results[0].data.comparison_facet = 'wrong-facet'

  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe('/api/resources/read-batch')
    const request = JSON.parse(String(init?.body)) as { contract: string; items: Array<Record<string, any>> }
    const item = request.items[0] as Record<string, any>
    const captured = item.intent.kind === 'facts'
      ? item.target.kind === 'territory_cohort' ? wire.cohort : { ...wire.focal, response: focalResponse }
      : { ...wire.comparison, response: comparisonResponse }
    expect(request.contract).toBe('semantic-read-batch-v2')
    expect(request.items.map(({ id: _requestId, ...rest }) => rest))
      .toEqual(captured.request.items.map(({ id: _capturedId, ...rest }: Record<string, any>) => rest))
    // A captured hard failure keeps its status/body: it is a whole-request
    // failure, never a typed publication outcome.
    if ((captured.response_status ?? 200) >= 400) {
      return new Response(JSON.stringify(captured.response), { status: captured.response_status })
    }
    // The captured bodies predate the one read envelope; present each captured
    // data body in the API's row layout at the replay boundary (#1228).
    const replayed = replayCapturedBatchV2(captured.response, request.items) as {
      results: Array<Record<string, any>> }
    const results = replayed.results.map((result) => ({
      ...result,
      data: 'result' in (result.data as Record<string, any>)
        ? result.data : asReadEnvelope(result.data as Record<string, any>,
          (result.data as Record<string, any>).target),
    }))
    return new Response(JSON.stringify({ ...replayed, results }),
      { status: captured.response_status ?? 200 })
  })
  vi.stubGlobal('fetch', fetcher)

  const acquired = await chargerCohortePageScalaire('densite', 'demographie', metadata, focal, wire.level,
    territories, wire.level === 'commune' ? { department: cohortData.cohort.department_id } : {}, catalogue)
  const direction = acquired.contract.direction as 'high' | 'low'
  const page = { ...metadata.indicator_pages!.densite!, unit: acquired.contract.unit!, direction,
    comparison: { ...metadata.indicator_pages!.densite!.comparison!, indicator: 'densite', unit: acquired.contract.unit!,
      direction } }
  const cohortMembers = cohortData.cohort.members.map((row: { id: string; type: TerritoireType }) => ({ type: row.type, id: row.id }))
  const request: ScalarComparisonRequest = wire.level === 'commune'
    ? { kind: 'selected', members: cohortMembers,
      scope: { kind: 'explicit_selection', territoryType: wire.level, memberCount: cohortMembers.length, label: 'Selected communes' } }
    : { kind: 'fixed', scope: { kind: 'same_level', territoryType: wire.level, memberCount: territories.length, label: 'Same level' } }
  const comparisons = await chargerComparaisonsScalaires(['densite'], 'demographie', { densite: page }, focal,
    territories, request, acquired.identity, true, catalogue)
  const focalFact = await chargerFaitFocalPageScalaire(acquired.declaration, 'densite', 'demographie',
    focal, territories, acquired.identity, acquired.contract)
  return { acquired, comparisons: comparisons.densite, focalFact, fetcher, expected: wire.comparison.response.results[0].data.result }
}

describe('guarded native scalar HTTP → application adapter bridge', () => {
  it.each(['commune', 'epci', 'departement'] as TerritoireType[])('%s source responses cross the real page adapters unchanged', async (level) => {
    const wire = captures.get(level)!
    const result = await adaptNativeCapture(wire)
    expect(result.acquired.facts).toHaveLength(2)
    expect(result.acquired.contract.unit).toBe('hab/km²')
    expect(result.comparisons?.median).toBe(result.expected.median)
    expect(result.comparisons?.memberRanks).toEqual(result.expected.member_ranks.map((row: Record<string, unknown>) => ({
      territoryId: row.territory_id, rank: row.rank, rankSize: row.rank_size, rankTies: row.rank_ties,
    })))
    expect(result.focalFact?.value).toBe(100)
    expect(result.focalFact?.fact_sources?.[0]?.sourceId).toBe(result.acquired.facts[0]?.fact_sources?.[0]?.sourceId)
    expect(result.fetcher).toHaveBeenCalledTimes(3)
  })

  it('retains a native rank and median when exactly one selected value is eligible', async () => {
    const result = await adaptNativeCapture(oneEligible)
    expect(result.expected.eligible_count).toBe(1)
    expect(result.expected.median).toBe(100)
    expect(result.comparisons?.rank).toBe(1)
    expect(result.comparisons?.rankSize).toBe(1)
    expect(result.comparisons?.memberRanks.find((row) => row.territoryId === '29001')).toMatchObject({
      rank: 1, rankSize: 1, rankTies: 1,
    })
  })

  it('adapts a native zero-eligible comparison and keeps its suppressed focal status', async () => {
    const result = await adaptNativeCapture(unavailable)
    expect(result.comparisons).toMatchObject({ status: 'unavailable', eligibleCount: 0, missingCount: 2, median: null,
      focalInSelection: true, rank: null, rankSize: null })
    expect(result.comparisons?.memberRanks.every((row) => row.rank === null && row.rankSize === null)).toBe(true)
    expect(result.focalFact).toMatchObject({ fact_status: 'suppressed', value: null })
  })

  it('keeps a filtered-cohort focal outside the native selected comparison unranked', async () => {
    const result = await adaptNativeCapture(outsideMissingFocal)
    expect(result.comparisons).toMatchObject({ status: 'available', eligibleCount: 2, focalInSelection: false,
      rank: null, rankSize: null })
    expect(result.focalFact).toBeNull()
    expect(result.fetcher).toHaveBeenCalledTimes(3)
  })

  it('rejects a comparison whose producer descriptor changed after cohort acquisition', async () => {
    await expect(adaptNativeCapture(captures.get('commune')!, 'descriptor')).rejects.toThrow()
  })

  it('rejects focal facts whose comparison facet differs from the acquired descriptor', async () => {
    await expect(adaptNativeCapture(captures.get('commune')!, 'facet')).rejects.toThrow()
  })
})
