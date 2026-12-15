import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  groupSemanticItems,
  invalidateSemanticItems,
  invalidateSemanticReads,
  lireRessourcesBatch,
  parseSemanticBatchOutcomes,
  readSemanticOutcomes,
  semanticItemKey,
  semanticReadState,
  SEMANTIC_READ_DEADLINE_MS,
  SemanticMemberError,
  SemanticPublicationUnavailableError,
  SemanticReadDeadlineError,
  SemanticReadSupersededError,
} from '../payload/semanticResourceClient'
import type { SemanticReadItem } from '../payload/semanticResourceClient'
import { PayloadError } from '../payload/validate'

const item = (resource: string, overrides: Partial<SemanticReadItem> = {}): SemanticReadItem => ({
  resource,
  target: { kind: 'territory', type: 'commune', id: '22001' },
  intent: { kind: 'facts' },
  ...overrides,
})

type WireItem = SemanticReadItem & { id: string }

const bodyOf = (call: unknown[]): { contract: string; items: WireItem[] } =>
  JSON.parse(String((call[1] as RequestInit).body)) as { contract: string; items: WireItem[] }

const availableWire = (entry: WireItem, version = 'v1', value = 1) => ({
  id: entry.id,
  resource: entry.resource,
  status: 'available' as const,
  data: { resource: entry.resource, target: entry.target, content_version: version,
    reference_content_version: 'ref-v1', value },
})

const unavailableWire = (entry: WireItem, family = 'scalar') => ({
  id: entry.id,
  resource: entry.resource,
  status: 'publication_unavailable' as const,
  reason: 'publication_absent' as const,
  family,
})

const respond = (make: (entry: WireItem, index: number) => unknown) =>
  vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
    return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
      results: body.items.map((entry, index) => make(entry, index)) }))
  })

beforeEach(() => { vi.restoreAllMocks() })

describe('shared semantic outcome client', () => {
  it('posts one v2 request and returns one correlated outcome per item, in request order', async () => {
    const fetcher = respond((entry) => entry.resource === 'structure_age'
      ? unavailableWire(entry, 'profile') : availableWire(entry))
    const outcomes = await readSemanticOutcomes([item('densite'), item('structure_age')], { fetcher })

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(bodyOf(fetcher.mock.calls[0]!).contract).toBe('semantic-read-batch-v2')
    expect(outcomes.map((outcome) => outcome.status)).toEqual(['available', 'publication_unavailable'])
    expect(outcomes[0]).toMatchObject({ resource: 'densite', status: 'available' })
    expect(outcomes[1]).toMatchObject({ resource: 'structure_age', status: 'publication_unavailable',
      reason: 'publication_absent', family: 'profile' })
    if (outcomes[1]!.status !== 'publication_unavailable') throw new Error('expected unavailable')
    expect('data' in outcomes[1]).toBe(false)
  })

  it('offers the unchanged data payload only for available items', async () => {
    const fetcher = respond((entry) => availableWire(entry, 'pub-1', 42))
    const [outcome] = await readSemanticOutcomes([item('densite')], { fetcher })
    if (outcome!.status !== 'available') throw new Error('expected available')
    expect(outcome.data).toEqual({ resource: 'densite', target: item('densite').target,
      content_version: 'pub-1', reference_content_version: 'ref-v1', value: 42 })
  })

  it('rejects a v1 envelope instead of falling back to the bridge contract', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      contract: 'semantic-read-batch-v1',
      results: [{ id: 'semantic-0-densite', data: { resource: 'densite',
        target: { kind: 'territory', type: 'commune', id: '22001' } } }],
    })))
    await expect(readSemanticOutcomes([item('densite')], { fetcher })).rejects.toMatchObject({
      kind: 'validation', file: '/api/resources/read-batch',
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('keeps a typed HTTP 503 a whole-request failure, never a publication outcome', async () => {
    const fetcher = vi.fn(async () => new Response('', { status: 503 }))
    const failure = await readSemanticOutcomes([item('densite')], { fetcher }).catch((cause: unknown) => cause)
    expect(failure).toBeInstanceOf(PayloadError)
    expect((failure as PayloadError).status).toBe(503)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('splits an HTTP 413 batch into halves until the API accepts each read (#1483)', async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      if (body.items.length > 3) {
        return new Response(JSON.stringify({ detail: 'Resource batch response exceeds the 8 MB limit' }), { status: 413 })
      }
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
        results: body.items.map((entry) => availableWire(entry)) }))
    })
    const requests = ['a', 'b', 'c', 'd', 'e'].map((resource) => item(resource))
    const outcomes = await readSemanticOutcomes(requests, { fetcher })

    expect(outcomes.map((outcome) => outcome.status)).toEqual(['available', 'available', 'available', 'available', 'available'])
    expect(outcomes.map((outcome) => outcome.resource)).toEqual(['a', 'b', 'c', 'd', 'e'])
    const sizes = fetcher.mock.calls.map((call) => bodyOf(call).items.length)
    expect(sizes[0]).toBe(5)
    expect(sizes.slice(1).every((size) => size <= 3)).toBe(true)
    expect(sizes.slice(1).reduce((total, size) => total + size, 0)).toBe(5)
  })

  it('keeps a 413 on a single-item batch as a whole-request failure (#1483)', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      detail: 'batch work limit exceeded',
    }), { status: 413 }))
    const failure = await readSemanticOutcomes([item('densite')], { fetcher }).catch((cause: unknown) => cause)
    expect(failure).toBeInstanceOf(PayloadError)
    expect((failure as PayloadError).status).toBe(413)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('keeps a named member 404/422 typed and hard', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      detail: 'selected comparison member commune/35238 is unknown',
    }), { status: 422 }))
    const failure = await readSemanticOutcomes([item('densite')], { fetcher }).catch((cause: unknown) => cause)
    expect(failure).toBeInstanceOf(SemanticMemberError)
    expect(failure).toMatchObject({ status: 422, member: { type: 'commune', id: '35238' } })
  })
})

describe('strict v2 outcome parsing', () => {
  const requests: SemanticReadItem[] = [item('densite'), item('structure_age')]
  const envelope = (results: unknown[]) => ({ contract: 'semantic-read-batch-v2', results })
  const availableResult = (request: SemanticReadItem, id: string) => ({
    id, resource: request.resource, status: 'available',
    data: { resource: request.resource, target: request.target, content_version: 'v1' },
  })
  const unavailableResult = (request: SemanticReadItem, id: string) => ({
    id, resource: request.resource, status: 'publication_unavailable',
    reason: 'publication_absent', family: 'profile',
  })
  const both = () => [
    availableResult(requests[0]!, 'semantic-0-densite'),
    unavailableResult(requests[1]!, 'semantic-1-structure_age'),
  ]

  const rejects = (raw: unknown, message: RegExp) =>
    expect(() => parseSemanticBatchOutcomes(raw, requests)).toThrow(message)

  it('accepts exactly one outcome per item with an exact ordered identity', () => {
    const parsed = parseSemanticBatchOutcomes(envelope(both()), requests)
    expect(parsed.map((outcome) => outcome.resource)).toEqual(['densite', 'structure_age'])
  })

  it('rejects a missing, extra or reordered result', () => {
    rejects(envelope(both().slice(0, 1)), /incompatible/)
    rejects(envelope([...both(), both()[0]]), /incompatible/)
    rejects(envelope([both()[1], both()[0]]), /corrélation/)
  })

  it('rejects a duplicated or foreign result identity', () => {
    const [first, second] = both()
    rejects(envelope([first, { ...second, resource: 'rzfe' }]), /corrélation/)
    rejects(envelope([{ ...first, id: 'someone-else' }, second]), /corrélation/)
  })

  it('rejects a resource or target that does not echo the request', () => {
    const [first, second] = both()
    const availableFirst = first as unknown as { data: Record<string, unknown> }
    rejects(envelope([{ ...first, resource: 'autre' }, second]), /corrélation/)
    rejects(envelope([{ ...first, data: { ...availableFirst.data,
      target: { kind: 'territory', type: 'commune', id: '99999' } } }, second]), /cible/)
    rejects(envelope([{ ...first, data: { ...availableFirst.data,
      target: { kind: 'territory_cohort', type: 'commune', department_id: null, epci_id: null } } }, second]), /cible/)
  })

  it('rejects an unknown status, family or reason', () => {
    const [first, second] = both()
    rejects(envelope([{ ...first, status: 'missing' }, second]), /état inconnu/)
    rejects(envelope([first, { ...second, family: 'mystery' }]), /hors contrat/)
    rejects(envelope([first, { ...second, reason: 'retry_later' }]), /hors contrat/)
  })

  it('rejects data or an invented version on an unavailable outcome', () => {
    const [first, second] = both()
    rejects(envelope([first, { ...second, data: { value: 0 } }]), /invente/)
    rejects(envelope([first, { ...second, content_version: 'v1' }]), /invente/)
    rejects(envelope([first, { ...second, reference_content_version: 'r1' }]), /invente/)
    rejects(envelope([first, { ...second, descriptor_version: 'd1' }]), /invente/)
    rejects(envelope([first, { ...second, version: 'v1' }]), /invente/)
  })

  it('rejects a publication state carried by an available outcome', () => {
    const [first, second] = both()
    rejects(envelope([{ ...first, reason: 'publication_absent' }, second]), /état de publication/)
    rejects(envelope([{ ...first, family: 'scalar' }, second]), /état de publication/)
  })
})

describe('semantic item identity and grouping', () => {
  it('distinguishes intent, selection, coordinates, fields and role variants', () => {
    const base = item('densite')
    const keys = new Set([
      semanticItemKey(base),
      semanticItemKey({ ...base, intent: { kind: 'fixed_comparison', context: 'default' } }),
      semanticItemKey({ ...base, intent: { kind: 'selected_comparison',
        members: [{ type: 'commune', id: '35238' }] } }),
      semanticItemKey({ ...base, intent: { kind: 'selected_comparison',
        members: [{ type: 'commune', id: '35239' }] } }),
      semanticItemKey({ ...base, intent: { kind: 'selected_comparison',
        members: [{ type: 'commune', id: '35238' }], statistic: 'mean' } }),
      semanticItemKey({ ...base, intent: { kind: 'selected_comparison',
        members: [{ type: 'commune', id: '35238' }], statistic: 'median' } }),
      semanticItemKey({ ...base, coordinates: { detail: ['ancien'] } }),
      semanticItemKey({ ...base, coordinates: { detail: ['recent'] } }),
      semanticItemKey({ ...base, fields: ['value'] }),
      semanticItemKey({ ...base, fields: ['value', 'status'] }),
      semanticItemKey({ ...base, target: { kind: 'territory', type: 'epci', id: '22001' } }),
    ])
    expect(keys.size).toBe(10)
    // Field projection order is not semantic; the same set is one read.
    expect(semanticItemKey({ ...base, fields: ['status', 'value'] }))
      .toBe(semanticItemKey({ ...base, fields: ['value', 'status'] }))
    // An omitted statistic is the median default; an explicit mean is another read.
    expect(semanticItemKey({ ...base, intent: { kind: 'selected_comparison',
      members: [{ type: 'commune', id: '35238' }], statistic: 'median' } }))
      .toBe(semanticItemKey({ ...base, intent: { kind: 'selected_comparison',
        members: [{ type: 'commune', id: '35238' }] } }))
    expect(semanticItemKey({ ...base, intent: { kind: 'selected_comparison',
      members: [{ type: 'commune', id: '35238' }], statistic: 'mean' } }))
      .not.toBe(semanticItemKey({ ...base, intent: { kind: 'selected_comparison',
        members: [{ type: 'commune', id: '35238' }] } }))
  })

  it('never replays a settled median outcome for an explicit mean request', async () => {
    const sent: WireItem[] = []
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      sent.push(...body.items)
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
        results: body.items.map((entry) => ({
          id: entry.id, resource: entry.resource, status: 'available',
          data: { resource: entry.resource, target: entry.target,
            result: entry.intent.kind === 'selected_comparison' && entry.intent.statistic === 'mean'
              ? { statistic: 'mean', mean: 8 }
              : { statistic: 'median', median: 5 } },
        })) }))
    })
    const base: SemanticReadItem = item('reseaux_par_habitant', {
      intent: { kind: 'selected_comparison', members: [{ type: 'commune', id: '35238' }] },
    })
    const median = await readSemanticOutcomes([base], { fetcher, coherence: 'selection-v1' })
    const meanItem: SemanticReadItem = { ...base,
      intent: { ...base.intent, statistic: 'mean' } as SemanticReadItem['intent'] }
    const mean = await readSemanticOutcomes([meanItem], { fetcher, coherence: 'selection-v1' })
    if (median[0]!.status !== 'available' || mean[0]!.status !== 'available') {
      throw new Error('expected available outcomes')
    }
    expect((median[0]!.data.result as Record<string, unknown>).median).toBe(5)
    expect((mean[0]!.data.result as Record<string, unknown>).mean).toBe(8)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(sent[1]!.intent).toMatchObject({ statistic: 'mean' })
    expect(semanticReadState(meanItem, { fetcher })).toBe('available')
  })

  it('keeps resource groups together within the twelve-item budget', () => {
    const items = [...Array.from({ length: 13 }, (_, index) => item(`r${index % 5}x`)),
      ...Array.from({ length: 3 }, (_, index) => item('densite', {
        coordinates: { detail: [`d${index}`] } }))]
    const batches = groupSemanticItems(items)
    expect(batches.every((batch) => batch.length <= 12)).toBe(true)
    expect(batches.flat()).toHaveLength(items.length)
    expect(new Set(batches.flat().map(semanticItemKey)))
      .toEqual(new Set(items.map(semanticItemKey)))
  })

  it('splits one intent over many coordinate partitions instead of failing', () => {
    const oversized = Array.from({ length: 13 }, (_, index) =>
      item('densite', { coordinates: { detail: [`d${index}`] } }))
    const batches = groupSemanticItems(oversized)
    expect(batches.map((batch) => batch.length)).toEqual([12, 1])
    expect(batches.flat().map(semanticItemKey)).toEqual(oversized.map(semanticItemKey))
  })

  it('fails loudly when one atomic facts+comparison group exceeds the budget', () => {
    const oversized = [
      item('densite'),
      ...Array.from({ length: 12 }, (_, index) => item('densite', {
        intent: { kind: 'fixed_comparison', context: 'default' },
        coordinates: { detail: [`d${index}`] },
      })),
    ]
    expect(() => groupSemanticItems(oversized)).toThrow(/indivisible/)
  })
})

describe('coalescing, cache and explicit retry', () => {
  it('coalesces identical in-flight items into one read for both callers', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      await gate
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
        results: body.items.map((entry) => availableWire(entry)) }))
    })
    const first = readSemanticOutcomes([item('densite')], { fetcher })
    const second = readSemanticOutcomes([item('densite')], { fetcher })
    expect(semanticReadState(item('densite'), { fetcher })).toBe('pending')
    expect(fetcher).toHaveBeenCalledTimes(1)
    release()
    const [a, b] = await Promise.all([first, second])
    expect(a).toEqual(b)
    expect(semanticReadState(item('densite'), { fetcher })).toBe('available')
  })

  it('never merges semantically different reads of the same resource', async () => {
    const sent: string[] = []
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      sent.push(...body.items.map((entry) => JSON.stringify(entry)))
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
        results: body.items.map((entry) => availableWire(entry)) }))
    })
    const outcomes = await readSemanticOutcomes([
      item('densite'),
      item('densite', { fields: ['value'] }),
      item('densite', { coordinates: { detail: ['ancien'] } }),
      item('densite', { intent: { kind: 'fixed_comparison', context: 'default' } }),
      item('densite', { target: { kind: 'territory', type: 'epci', id: '22001' } }),
    ], { fetcher })
    expect(outcomes).toHaveLength(5)
    expect(new Set(sent).size).toBe(5)
  })

  it('does not replay a settled outcome into a new acquisition without a coherence token', async () => {
    const fetcher = respond((entry) => availableWire(entry))
    await readSemanticOutcomes([item('densite')], { fetcher })
    await readSemanticOutcomes([item('densite')], { fetcher })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('reuses a settled outcome only within the same coherence identity', async () => {
    const fetcher = respond((entry) => availableWire(entry))
    await readSemanticOutcomes([item('densite')], { fetcher, coherence: 'publication-a' })
    await readSemanticOutcomes([item('densite')], { fetcher, coherence: 'publication-a' })
    expect(fetcher).toHaveBeenCalledTimes(1)
    await readSemanticOutcomes([item('densite')], { fetcher, coherence: 'publication-b' })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('re-probes a settled absence after an explicit invalidation of its semantic key', async () => {
    let published = false
    const fetcher = respond((entry) => published ? availableWire(entry) : unavailableWire(entry))
    await readSemanticOutcomes([item('densite')], { fetcher, coherence: 'publication-a' })
    const [replayed] = await readSemanticOutcomes([item('densite')], { fetcher,
      coherence: 'publication-a' })
    expect(replayed!.status).toBe('publication_unavailable')
    expect(fetcher).toHaveBeenCalledTimes(1)
    published = true
    // A structurally equal item object still matches the exact semantic key.
    expect(invalidateSemanticItems([{ ...item('densite') }], { fetcher })).toBe(1)
    const [retried] = await readSemanticOutcomes([item('densite')], { fetcher,
      coherence: 'publication-a' })
    expect(retried!.status).toBe('available')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('joins one in-flight read for concurrent fresh and regular callers', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      await gate
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
        results: body.items.map((entry) => availableWire(entry)) }))
    })
    const freshA = readSemanticOutcomes([item('densite')], { fetcher, fresh: true })
    const freshB = readSemanticOutcomes([item('densite')], { fetcher, fresh: true })
    const regular = readSemanticOutcomes([item('densite')], { fetcher })
    expect(fetcher).toHaveBeenCalledTimes(1)
    release()
    const [a, b, c] = await Promise.all([freshA, freshB, regular])
    expect(a).toEqual(b)
    expect(b).toEqual(c)
  })

  it('rejects a typed absence whose family disagrees with the declaration', async () => {
    const fetcher = respond((entry) => unavailableWire(entry, 'scalar'))
    await expect(readSemanticOutcomes([item('structure_age')], { fetcher,
      expectedFamilies: new Map([['structure_age', 'profile']]) }))
      .rejects.toThrow(/famille|déclarée/)
  })

  it('never applies a late reply whose generation was invalidated', async () => {
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve })
    let call = 0
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      call += 1
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      if (call === 1) {
        await firstGate
        return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
          results: body.items.map((entry) => availableWire(entry, 'stale')) }))
      }
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
        results: body.items.map((entry) => availableWire(entry, 'fresh')) }))
    })
    const inFlight = readSemanticOutcomes([item('densite')], { fetcher })
    invalidateSemanticReads(undefined, { fetcher })
    releaseFirst()
    await expect(inFlight).rejects.toBeInstanceOf(SemanticReadSupersededError)
    const [outcome] = await readSemanticOutcomes([item('densite')], { fetcher })
    if (outcome!.status !== 'available') throw new Error('expected available')
    expect(outcome.data.content_version).toBe('fresh')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('fences a late explicit-mean reply without disturbing a settled median item', async () => {
    const meanItem: SemanticReadItem = item('reseaux_par_habitant', {
      intent: { kind: 'selected_comparison', members: [{ type: 'commune', id: '35238' }],
        statistic: 'mean' },
    })
    let releaseMean!: () => void
    const meanGate = new Promise<void>((resolve) => { releaseMean = resolve })
    let meanCalls = 0
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      if (body.items.some((entry) => entry.intent.kind === 'selected_comparison' &&
          entry.intent.statistic === 'mean')) {
        meanCalls += 1
        if (meanCalls === 1) await meanGate
      }
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
        results: body.items.map((entry) => ({ id: entry.id, resource: entry.resource,
          status: 'available', data: { resource: entry.resource, target: entry.target,
            result: entry.intent.kind === 'selected_comparison' && entry.intent.statistic === 'mean'
              ? { statistic: 'mean', mean: meanCalls === 1 ? 99 : 8 }
              : { statistic: 'median', median: 5 } } })) }))
    })
    const inFlight = readSemanticOutcomes([meanItem], { fetcher })
    invalidateSemanticItems([meanItem], { fetcher })
    releaseMean()
    await expect(inFlight).rejects.toBeInstanceOf(SemanticReadSupersededError)
    const [fresh] = await readSemanticOutcomes([meanItem], { fetcher })
    if (fresh!.status !== 'available') throw new Error('expected available outcome')
    expect((fresh!.data.result as Record<string, unknown>).mean).toBe(8)
    expect(meanCalls).toBe(2)
  })

  it('lets one caller cancel without invalidating the shared data another caller needs', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      await gate
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
        results: body.items.map((entry) => availableWire(entry)) }))
    })
    const controller = new AbortController()
    const cancelled = readSemanticOutcomes([item('densite')], { fetcher, signal: controller.signal })
    const kept = readSemanticOutcomes([item('densite')], { fetcher })
    controller.abort()
    await expect(cancelled).rejects.toMatchObject({ kind: 'fetch' })
    release()
    const [outcomes] = await Promise.all([kept])
    expect(outcomes[0]!.status).toBe('available')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('exposes unrequested, error and unavailable states explicitly', async () => {
    const failing = vi.fn(async () => new Response('', { status: 422 }))
    expect(semanticReadState(item('densite'), { fetcher: failing })).toBe('unrequested')
    await readSemanticOutcomes([item('densite')], { fetcher: failing }).catch(() => undefined)
    expect(semanticReadState(item('densite'), { fetcher: failing })).toBe('error')

    const absent = respond((entry) => unavailableWire(entry))
    await readSemanticOutcomes([item('densite')], { fetcher: absent })
    expect(semanticReadState(item('densite'), { fetcher: absent })).toBe('unavailable')
  })
})

/**
 * #1002 — a chapter that is no longer requested must not START its remaining
 * queued batches off-screen, while every already-started read keeps settling
 * and one off-screen consumer never cancels another active reader.
 */
describe('unstarted batches of a departed demand (#1002)', () => {
  const resources = (count: number) => Array.from({ length: count }, (_, index) => item(`d${index}`))

  function heldTransport() {
    const requests: Array<{ items: WireItem[]; settle: () => void }> = []
    const fetcher = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      return new Promise<Response>((resolve) => requests.push({
        items: body.items,
        settle: () => resolve(new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
          results: body.items.map((entry) => availableWire(entry)) }))),
      }))
    })
    return { fetcher, requests }
  }

  it('never starts a queued batch whose only caller is gone, and invents nothing', async () => {
    const { fetcher, requests } = heldTransport()
    const controller = new AbortController()
    const read = readSemanticOutcomes(resources(25), { fetcher, signal: controller.signal })
    await Promise.resolve()
    // Two bounded reads are active; the third batch is only queued.
    expect(requests).toHaveLength(2)
    controller.abort()
    await expect(read).rejects.toMatchObject({ kind: 'fetch' })

    requests[0]!.settle()
    await Promise.resolve()
    await Promise.resolve()
    requests[1]!.settle()
    // The queued third batch is reached only to be deferred: its item stays
    // genuinely unrequested — no value, no absence, no fake ready.
    await vi.waitFor(() => expect(semanticReadState(item('d24'), { fetcher })).toBe('unrequested'))
    expect(requests).toHaveLength(2)
    expect(semanticReadState(item('d0'), { fetcher })).toBe('available')
  })

  it('still starts the batch another active caller waits on', async () => {
    const { fetcher, requests } = heldTransport()
    const controller = new AbortController()
    const leaving = readSemanticOutcomes(resources(25), { fetcher, signal: controller.signal })
    const staying = readSemanticOutcomes(resources(25), { fetcher })
    await Promise.resolve()
    expect(requests).toHaveLength(2)
    controller.abort()
    await expect(leaving).rejects.toMatchObject({ kind: 'fetch' })

    requests[0]!.settle()
    await Promise.resolve()
    await Promise.resolve()
    requests[1]!.settle()
    await vi.waitFor(() => expect(requests).toHaveLength(3))
    requests[2]!.settle()
    const outcomes = await staying
    expect(outcomes).toHaveLength(25)
    expect(outcomes.every((outcome) => outcome.status === 'available')).toBe(true)
  })
})

describe('shared semantic scheduler', () => {
  it('never runs more than two semantic HTTP reads at once across independent calls', async () => {
    const pending: Array<{ items: WireItem[]; settle(): void }> = []
    let active = 0
    let maxActive = 0
    const fetcher = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      active += 1
      maxActive = Math.max(maxActive, active)
      return new Promise<Response>((resolve) => pending.push({
        items: body.items,
        settle: () => {
          active -= 1
          resolve(new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
            results: body.items.map((entry) => availableWire(entry)) })))
        },
      }))
    })
    const resources = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => item(`${prefix}${index}`))
    const first = readSemanticOutcomes(resources('a', 20), { fetcher })
    const second = readSemanticOutcomes(resources('b', 20), { fetcher })
    await Promise.resolve()
    expect(pending).toHaveLength(2)
    expect(maxActive).toBe(2)
    let drained = 0
    while (drained < 4) {
      await vi.waitFor(() => expect(pending.length).toBeGreaterThan(drained))
      pending[drained]!.settle()
      drained += 1
      await Promise.resolve()
      expect(active).toBeLessThanOrEqual(2)
    }
    const [a, b] = await Promise.all([first, second])
    expect(a.map((outcome) => outcome.resource)).toEqual(resources('a', 20).map((entry) => entry.resource))
    expect(b.map((outcome) => outcome.resource)).toEqual(resources('b', 20).map((entry) => entry.resource))
    expect(maxActive).toBe(2)
    expect(pending).toHaveLength(4)
  })

  it('preserves request order when batches answer out of order', async () => {
    const pending: Array<{ items: WireItem[]; settle(): void }> = []
    const fetcher = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      return new Promise<Response>((resolve) => pending.push({
        items: body.items,
        settle: () => resolve(new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
          results: body.items.map((entry) => availableWire(entry, `wave-${entry.resource}`)) }))),
      }))
    })
    const requests = [...Array.from({ length: 13 }, (_, index) => item(`r${index}`))]
    const acquisition = readSemanticOutcomes(requests, { fetcher })
    await Promise.resolve()
    expect(pending).toHaveLength(2)
    const [first, second] = pending
    second!.settle()
    await Promise.resolve()
    first!.settle()
    const outcomes = await acquisition
    expect(outcomes.map((outcome) => outcome.resource)).toEqual(requests.map((entry) => entry.resource))
    expect(outcomes.map((outcome) => outcome.status === 'available'
      ? outcome.data.content_version : null)).toEqual(requests.map((entry) => `wave-${entry.resource}`))
  })
})

describe('compatibility payload adapter', () => {
  it('returns unchanged data for available items and a typed failure otherwise', async () => {
    const fetcher = respond((entry) => availableWire(entry, 'v9'))
    const [data] = await lireRessourcesBatch([item('densite')], { fetcher })
    expect(data).toEqual(expect.objectContaining({ resource: 'densite', content_version: 'v9' }))

    const absent = respond((entry) => unavailableWire(entry, 'ordered_series'))
    const failure = await lireRessourcesBatch([item('prix_m2')], { fetcher: absent })
      .catch((cause: unknown) => cause)
    expect(failure).toBeInstanceOf(SemanticPublicationUnavailableError)
    expect(failure).toMatchObject({ outcome: { resource: 'prix_m2', family: 'ordered_series',
      reason: 'publication_absent' } })
  })
})

/**
 * #1012 — a transport that never answers used to leave a requested read pending
 * forever. The shared client now owns one bounded dispatch deadline: every
 * coalesced waiter observes the same honest failure, an explicit retry re-reads
 * over HTTP, and the deadline starts when the batch is DISPATCHED, never while it
 * waits for one of the two shared slots.
 */
describe('bounded transport deadline', () => {
  /** A socket that stays open until the client aborts it, like a stalled API. */
  const stalledUntilAbort = () => vi.fn((_url: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort',
        () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    }))

  it('ends a hung dispatch as an honest retryable failure for every coalesced waiter', async () => {
    vi.useFakeTimers()
    try {
      const fetcher = stalledUntilAbort()
      const first = readSemanticOutcomes([item('densite')], { fetcher })
      const second = readSemanticOutcomes([item('densite')], { fetcher })
      const settled = Promise.allSettled([first, second])
      // Both callers share ONE dispatch; nothing settles before the deadline.
      expect(fetcher).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(SEMANTIC_READ_DEADLINE_MS - 1)
      let settledEarly = false
      void settled.then(() => { settledEarly = true })
      await Promise.resolve()
      expect(settledEarly).toBe(false)

      await vi.advanceTimersByTimeAsync(1)
      const results = await settled
      expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected'])
      for (const result of results) {
        expect(result.status === 'rejected' ? result.reason : null)
          .toBeInstanceOf(SemanticReadDeadlineError)
      }
      expect(fetcher).toHaveBeenCalledTimes(1)
      // A timed-out item is a failed request, not a settled absence: its state
      // is explicit and a later demand reads it again.
      expect(semanticReadState(item('densite'), { fetcher })).toBe('error')
    } finally { vi.useRealTimers() }
  })

  it('recovers on an explicit retry after the deadline released the hung read', async () => {
    vi.useFakeTimers()
    try {
      let hung = true
      const fetcher = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => hung
        ? new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort',
            () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
        : Promise.resolve(new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
          results: (JSON.parse(String(init?.body)) as { items: WireItem[] }).items
            .map((entry) => availableWire(entry, 'apres-retry')) }))))
      const timedOut = readSemanticOutcomes([item('densite')], { fetcher })
        .catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(SEMANTIC_READ_DEADLINE_MS)
      expect(await timedOut).toBeInstanceOf(SemanticReadDeadlineError)

      hung = false
      const [outcome] = await readSemanticOutcomes([item('densite')], { fetcher })
      if (outcome!.status !== 'available') throw new Error('expected available')
      expect(outcome.data.content_version).toBe('apres-retry')
      expect(fetcher).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })

  it('starts the deadline when the HTTP batch is dispatched, not while it queues', async () => {
    vi.useFakeTimers()
    try {
      const fetcher = stalledUntilAbort()
      const first = readSemanticOutcomes([item('a')], { fetcher }).catch((error: unknown) => error)
      const second = readSemanticOutcomes([item('b')], { fetcher }).catch((error: unknown) => error)
      const queued = readSemanticOutcomes([item('c')], { fetcher }).catch((error: unknown) => error)
      let queuedSettled = false
      void queued.then(() => { queuedSettled = true })
      // Both shared slots are taken; the third read waits without a deadline.
      await vi.advanceTimersByTimeAsync(SEMANTIC_READ_DEADLINE_MS - 1)
      expect(fetcher).toHaveBeenCalledTimes(2)
      expect(queuedSettled).toBe(false)

      await vi.advanceTimersByTimeAsync(1)
      expect(await first).toBeInstanceOf(SemanticReadDeadlineError)
      expect(await second).toBeInstanceOf(SemanticReadDeadlineError)
      // The queued batch dispatches only now, with a fresh full deadline.
      await vi.advanceTimersByTimeAsync(0)
      expect(fetcher).toHaveBeenCalledTimes(3)
      await vi.advanceTimersByTimeAsync(SEMANTIC_READ_DEADLINE_MS - 1)
      expect(queuedSettled).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(await queued).toBeInstanceOf(SemanticReadDeadlineError)
    } finally { vi.useRealTimers() }
  })
})

/**
 * #1012 — the next-page prefetch reads at BACKGROUND priority, so a reader who
 * requests that same chapter must not join a batch still queued behind unrelated
 * warming. A critical caller promotes its identical pending batch; an already
 * running read still settles into the cache (nothing is aborted).
 */
describe('critical caller promotion of an identical background batch', () => {
  it('dispatches the joined background batch before later warmers', async () => {
    const order: string[] = []
    const releases: Array<() => void> = []
    const fetcher = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { items: WireItem[] }
      order.push(body.items.map((entry) => entry.resource).join(','))
      return new Promise<Response>((resolve) => {
        releases.push(() => resolve(new Response(JSON.stringify({
          contract: 'semantic-read-batch-v2',
          results: body.items.map((entry) => availableWire(entry)),
        }))))
      })
    })
    const background = (resource: string) =>
      readSemanticOutcomes([item(resource)], { fetcher, priority: 'background' })
    const first = background('a')
    const second = background('b')
    // The unrelated warmer is queued BEFORE the prefetch, so only promotion can
    // keep the reader's joined batch ahead of it.
    const later = background('d')
    const prefetched = background('c')
    await Promise.resolve()
    expect(order).toEqual(['a', 'b'])

    // The reader requests chapter 'c' while its warm batch is still queued.
    const requested = readSemanticOutcomes([item('c')], { fetcher })
    releases[0]!()
    await vi.waitFor(() => expect(order).toEqual(['a', 'b', 'c']))
    releases[1]!()
    await vi.waitFor(() => expect(order).toEqual(['a', 'b', 'c', 'd']))
    releases[2]!()
    releases[3]!()
    const [warm, requestedOutcome] = await Promise.all([prefetched, requested])
    expect(warm).toEqual(requestedOutcome)
    await Promise.all([first, second, later])
    // The promoted batch is one shared dispatch: neither the warm nor the
    // reader issued a second read for the same item.
    expect(order).toEqual(['a', 'b', 'c', 'd'])
  })
})
