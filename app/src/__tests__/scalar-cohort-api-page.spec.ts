import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chargerCohorteScalaire, chargerCohortePageScalaire, chargerCohortesScalaires, chargerRangScalaire,
  chargerCohortePageScalaireNative, chargerComparaisonsScalaires, indicateursScalairesEnregistres,
  pagesScalairesEnregistrees, remplacerFaitsScalaires, validerEnregistrementScalaires } from '../payload/scalarCohort'
import { territoiresFixture, indicateursEconomieFixture } from '../payload/fixtures'
import { cohortLittoralPourFocal } from '../fiche/comparisonContext'
import type { ScalarComparisonRequest } from '../payload/scalarCohort'
import { validerCatalogueNavigateur } from '../payload/validate'
import type { SemanticReadItem, SemanticResourceDeclaration } from '../payload/semanticResourceClient'
import { asReadEnvelope, nativeResources } from './helpers/semanticApiFixtures'

const themeRaw = (theme: string) => JSON.parse(readFileSync(join(process.cwd(), '..', 'public', 'data', `theme_${theme}.json`), 'utf8'))
const producerThemeRaw = (theme: string) => JSON.parse(readFileSync(join(process.cwd(), '..', 'pipeline', 'inst', 'extdata',
  'theme-metadata', `theme_${theme}.json`), 'utf8'))
const economy = themeRaw('economie')
const habitat = themeRaw('habitat')
const producerEconomy = producerThemeRaw('economie')
const producerHabitat = producerThemeRaw('habitat')

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

function pageFor(theme: string, indicator: string) {
  return validerCatalogueNavigateur(themeRaw(theme), `theme_${theme}.json`).indicator_pages![indicator]!
}

function sourceFor(theme: string, indicator: string) {
  const source_id = declaration(theme, indicator).sources[0]
  return { source_id, name: 'Source API comparée', vintage_id: `${source_id}-2026`, version: '2026',
    reference_date: '2026-06-30', publication_date: '2026-07-01' }
}

function declaration(theme: string, indicator: string): SemanticResourceDeclaration {
  const resource = nativeResources().find((candidate) => candidate.theme_id === theme &&
    candidate.resource_id === indicator && candidate.shapes.includes('scalar'))
  if (!resource) throw new Error(`Missing API scalar declaration: ${theme}/${indicator}`)
  return { ...resource, label: 'Libellé API éditorialement distinct' } as unknown as SemanticResourceDeclaration
}

function membersFor(target: SemanticReadItem['target']) {
  if (target.kind === 'named_reference') return []
  return territoiresFixture.filter((territory) => territory.type === target.type &&
    (target.kind !== 'territory_cohort' || ((!target.department_id || territory.departement === target.department_id) &&
      (!target.epci_id || territory.epci === target.epci_id))))
}

function scalarData(theme: string, indicator: string, item: SemanticReadItem, options: {
  observations?: Array<{ territory: string; status: string; value: number | null }>
  contentVersion?: string
  referenceVersion?: string
  unit?: string
  direction?: string
  facet?: string
  completeness?: string
  mutate?: (value: Record<string, unknown>) => void
} = {}) {
  const resource = declaration(theme, indicator)
  if (item.target.kind === 'named_reference') throw new Error('Unexpected named-reference scalar fixture')
  const members = membersFor(item.target)
  const target = item.target.kind === 'territory_cohort'
    ? { ...item.target, kind: 'territory_cohort' }
    : item.target
  const result: Record<string, unknown> = {
    resource: indicator, target, shape: 'scalar',
    cohort: { territory_type: item.target.type,
      department_id: item.target.kind === 'territory_cohort' ? item.target.department_id ?? null : null,
      epci_id: item.target.kind === 'territory_cohort' ? item.target.epci_id ?? null : null,
      member_count: members.length,
      members: members.map((member) => ({ id: member.territoire, type: member.type, name: member.nom })),
      reference_content_version: options.referenceVersion ?? 'reference-v7' },
    content_version: options.contentVersion ?? 'scalar-publication-v4',
    reference_content_version: options.referenceVersion ?? 'reference-v7',
    descriptor: { indicator_id: indicator, theme_id: theme,
      label: resource.label, unit: options.unit ?? resource.unit,
      direction: options.direction ?? resource.direction,
      comparison_facet: options.facet ?? indicator,
      allowed_levels: resource.allowed_levels,
      denominator_semantics: 'Dénominateur produit, documenté dans la publication',
      completeness: options.completeness ?? 'sparse', descriptor_version: 'scalar-descriptor-v3' },
  observations: (options.observations ?? [{ territory: members[0]!.territoire, status: 'measured', value: 9 }])
      .map(({ territory, status, value }) => {
        const reference = territoiresFixture.find((candidate) => candidate.territoire === territory)!
        const fields = item.fields ?? ['value', 'support_count', 'denominator_count']
        return { territory: { id: territory, type: reference.type, name: reference.nom }, status, value,
          ...(fields.includes('support_count') ? { support_count: status === 'measured' ? 41 : 7 } : {}),
          ...(fields.includes('denominator_count') ? { denominator_count: 100 } : {}),
           sources: [{ source_id: resource.sources[0], name: 'Source API mesurée', vintage_id: 'source-vintage-2026',
            version: '2026', reference_date: '2026-06-30', publication_date: '2026-07-01' }] }
      }),
  }
  options.mutate?.(result)
  // The producer answers the cohort in rows (#1228); the double owns that layout.
  return asReadEnvelope(result, target as Record<string, any>)
}

function installCatalogueAndReads(resources: SemanticResourceDeclaration[], respond: (item: SemanticReadItem) => Record<string, unknown>) {
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/api/resources') return new Response(JSON.stringify({ contract: 'semantic-resource-catalogue-v1', resources }))
    if (url === '/api/resources/read-batch') {
      const body = JSON.parse(init?.body as string) as { items: Array<SemanticReadItem & { id: string }> }
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results: body.items.map((item) =>
        ({ id: item.id, resource: item.resource, status: 'available', data: respond(item) })) }))
    }
    throw new Error(`Unexpected semantic request: ${url}`)
  })
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

function comparisonFixture(theme: string, indicator: string, item: SemanticReadItem,
  values: Map<string, { status: string; value: number | null }>) {
  const members = item.intent.kind === 'selected_comparison'
    ? item.intent.members.map((member) => ({ id: member.id, type: member.type }))
    : membersFor(item.target).map((territory) => ({ id: territory.territoire, type: territory.type }))
  const eligible = members.flatMap(({ id }) => {
    const row = values.get(id)
    return row?.status === 'measured' && row.value !== null ? [{ id, value: row.value }] : []
  })
  const resource = declaration(theme, indicator)
  const direction = resource.direction
  const sorted = eligible.map((row) => row.value).sort((a, b) => a - b)
  const median = sorted.length === 0 ? null : sorted.length % 2
    ? sorted[(sorted.length - 1) / 2]!
    : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2
  const rank = (id: string) => {
    const value = values.get(id)
    if (eligible.length < 1 || value?.status !== 'measured' || value.value === null) return null
    const better = eligible.filter((row) => direction === 'high' ? row.value > value.value! : row.value < value.value!).length
    return { territory_id: id, rank: better + 1, rank_size: eligible.length,
      rank_ties: eligible.filter((row) => row.value === value.value).length }
  }
  const focalId = item.target.kind === 'territory' ? item.target.id! : ''
  const targetType = item.target.kind === 'named_reference' ? 'commune' : item.target.type
  const focalInSelection = members.some((member) => member.id === focalId)
  const isSelected = item.intent.kind === 'selected_comparison'
  return {
    resource: indicator, target: item.target, contract: 'indicator-comparison-v1', indicator_id: indicator,
    shape: 'scalar', content_version: 'scalar-publication-v4', reference_content_version: 'reference-v7',
    selection: item.intent.kind === 'selected_comparison'
      ? item.intent.members.map((member) => ({ territory_type: member.type, territory_id: member.id })) : null,
    scope: isSelected ? { kind: 'explicit_selection', member_count: members.length }
      : { kind: 'same_level', territory_type: targetType, member_count: members.length },
    result: { indicator_id: indicator, status: eligible.length ? 'available' : 'unavailable',
      reason: eligible.length ? null : 'no_selected_comparable_values', unit: resource.unit, direction,
      source_facet: indicator, descriptor_version: 'scalar-descriptor-v3',
      selected_member_count: members.length, eligible_count: eligible.length,
      missing_count: members.length - eligible.length,
      focal_in_selection: focalInSelection,
      median, rank: focalInSelection ? rank(focalId)?.rank ?? null : null,
      rank_size: focalInSelection ? rank(focalId)?.rank_size ?? null : null,
      member_ranks: members.map(({ id }) => rank(id) ?? { territory_id: id, rank: null, rank_size: null, rank_ties: null }),
      comparison_sources: eligible.length ? [sourceFor(theme, indicator)] : [],
    },
  }
}

describe('ordinary scalar producer declarations and semantic acquisition', () => {
  it('preserves producer registration boundaries without an environment switch (#871)', () => {
    const registered = indicateursScalairesEnregistres(producerHabitat)
    expect(registered).toContain('prix_m2')
    const metadata = validerCatalogueNavigateur(habitat, 'theme_habitat.json')
    const scalarPages = pagesScalairesEnregistrees(metadata, registered)
    expect(scalarPages).not.toContain('prix_m2')
    expect(() => validerEnregistrementScalaires(metadata, scalarPages)).not.toThrow()
  })

  it('acquires an ordinary scalar page from native discovery and descriptor without theme page metadata', async () => {
    const indicator = 'densite'
    const resource = { ...declaration('demographie', indicator), unit: 'API unit' }
    const fetcher = installCatalogueAndReads([resource], (item) => scalarData('demographie', indicator, item,
      { unit: 'API unit', observations: [
        { territory: '22001', status: 'measured', value: 87 },
        { territory: '22002', status: 'measured', value: 91 },
      ] }))

    const acquired = await chargerCohortePageScalaireNative(indicator, 'demographie', 'commune',
      territoiresFixture, { department: '22' }, [resource])
    const request = JSON.parse((fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')?.[1] as RequestInit).body as string)
    expect(request.items[0]).toMatchObject({ resource: indicator,
      target: { kind: 'territory_cohort', type: 'commune', department_id: '22' },
      intent: { kind: 'facts' } })
    expect(acquired.contract).toMatchObject({ label: 'Libellé API éditorialement distinct', unit: 'API unit',
      direction: 'high', contentVersion: 'scalar-publication-v4', referenceContentVersion: 'reference-v7' })
    expect(acquired.facts.map(({ territoire, value }) => [territoire, value])).toEqual([
      ['22001', 87], ['22002', 91],
    ])
  })

  it('reads native values, missing status, support, denominator, and complete provenance for a filtered page cohort', async () => {
    const indicator = 'effectifs_salaries'
    const page = pageFor('economie', indicator)
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    const resource = declaration('economie', indicator)
    const fetcher = installCatalogueAndReads([resource], (item) => scalarData('economie', indicator, item, {
      observations: [
        { territory: '22001', status: 'measured', value: 9999 },
        { territory: '22002', status: 'suppressed', value: null },
      ],
    }))
    const identity: { contentVersion?: string; referenceContentVersion?: string } = {}
    const facts = await chargerCohorteScalaire(indicator, 'economie', page, focal, 'commune', territoiresFixture,
      { department: '22', epci: '200000001' }, identity)
    const request = JSON.parse((fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')?.[1] as RequestInit).body as string)
    expect(request.items).toHaveLength(1)
    expect(request.items[0]).toMatchObject({ resource: indicator,
      target: { kind: 'territory_cohort', type: 'commune', department_id: '22', epci_id: '200000001' },
      fields: ['value', 'support_count', 'denominator_count'], intent: { kind: 'facts' } })
    expect(facts.find((fact) => fact.territoire === '22001')).toMatchObject({ value: 9999,
      fact_status: 'measured', support_count: 41, denominator_count: 100,
      source_id: page.sources[0], vintage_id: 'source-vintage-2026', vintage_source: 'Source API mesurée',
      fact_sources: [{ sourceId: page.sources[0], version: '2026', referenceDate: '2026-06-30', publicationDate: '2026-07-01' }],
      rang_epci: null, rang_epci_n: null, rang_dep: null, rang_reg: null })
    expect(facts.find((fact) => fact.territoire === '22002')).toMatchObject({ value: null,
      fact_status: 'suppressed', observation_status: 'missing', support_count: 7, denominator_count: 100,
      rider: 'Valeur masquée selon les règles de diffusion.' })
    expect(facts.find((fact) => fact.territoire === '22002')?.rider).not.toBe('suppressed')
    expect(identity).toEqual({ contentVersion: 'scalar-publication-v4', referenceContentVersion: 'reference-v7' })
  })

  it('uses discovery count capability without browser scalar contracts and accepts a focal outside the cohort', async () => {
    const indicator = 'densite'
    const metadata = validerCatalogueNavigateur(themeRaw('demographie'), 'theme_demographie.json')
    delete metadata.scalar_contracts
    const page = pageFor('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.territoire === '29001')!
    const fetcher = installCatalogueAndReads([declaration('demographie', indicator)], (item) => scalarData(
      'demographie', indicator, item, { observations: [
        { territory: '22001', status: 'measured', value: 10 },
        { territory: '22002', status: 'measured', value: 5 },
      ] }))

    const acquired = await chargerCohortePageScalaire(indicator, 'demographie', metadata, focal,
      'commune', territoiresFixture, { epci: '200000001' })
    const read = fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')!
    const request = JSON.parse((read[1] as RequestInit).body as string)
    expect(request.items[0].fields).toEqual(['value'])
    expect(acquired.facts.map((fact) => fact.territoire)).toEqual(['22001', '22002'])
    expect(acquired.facts.every((fact) => !('support_count' in fact) && !('denominator_count' in fact))).toBe(true)
    expect(acquired.identity).toEqual({ contentVersion: 'scalar-publication-v4', referenceContentVersion: 'reference-v7',
      descriptorVersion: 'scalar-descriptor-v3', comparisonFacet: 'densite' })
    expect(page.levels).toContain('commune')
  })

  it('keeps a sparse scalar cohort with no observation rows explicitly empty', async () => {
    const indicator = 'bornes_ev_par_station_service'
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    const metadata = validerCatalogueNavigateur(themeRaw('mobilite'), 'theme_mobilite.json')
    const fetcher = installCatalogueAndReads([declaration('mobilite', indicator)], (item) =>
      scalarData('mobilite', indicator, item, { completeness: 'sparse', observations: [] }))

    const result = await chargerCohortePageScalaire(indicator, 'mobilite', metadata, focal, 'commune',
      territoiresFixture, { department: '22', epci: '200000001' }, [declaration('mobilite', indicator)])
    expect(result.facts).toEqual([])
    expect(result.identity).toEqual({ contentVersion: 'scalar-publication-v4', referenceContentVersion: 'reference-v7',
      descriptorVersion: 'scalar-descriptor-v3', comparisonFacet: indicator })
    expect(result.contract.completeness).toBe('sparse')
    const request = JSON.parse((fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')?.[1] as RequestInit).body as string)
    expect(request.items[0]).toMatchObject({ resource: indicator, fields: ['value'],
      target: { kind: 'territory_cohort', type: 'commune', department_id: '22', epci_id: '200000001' },
      intent: { kind: 'facts' } })
  })

  it.each([
    ['demographie', 'densite', false],
    ['habitat', 'part_passoires', true],
  ] as const)('requests %s/%s counts from discovery, not conflicting browser metadata', async (theme, indicator, available) => {
    const raw = themeRaw(theme)
    raw.scalar_contracts = { [indicator]: { counts_available: !available } }
    const metadata = validerCatalogueNavigateur(raw, `theme_${theme}.json`)
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    const fetcher = installCatalogueAndReads([declaration(theme, indicator)], (item) => scalarData(theme, indicator, item))

    const result = await chargerCohortePageScalaire(indicator, theme, metadata, focal, 'commune', territoiresFixture,
      { department: '22', epci: '200000001' })
    const read = fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')!
    const request = JSON.parse((read[1] as RequestInit).body as string)
    expect(request.items[0].fields).toEqual(available ? ['value', 'support_count', 'denominator_count'] : ['value'])
    expect(result.facts[0]?.support_count).toBe(available ? 41 : undefined)
  })

  it('fails before reading facts when discovery omits count capability instead of using browser metadata', async () => {
    const indicator = 'densite'
    const metadata = validerCatalogueNavigateur(themeRaw('demographie'), 'theme_demographie.json')
    const missingCapability = declaration('demographie', indicator)
    delete missingCapability.counts_available
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    const fetcher = installCatalogueAndReads([missingCapability], (item) => scalarData('demographie', indicator, item))

    await expect(chargerCohortePageScalaire(indicator, 'demographie', metadata, focal, 'commune', territoiresFixture,
      { department: '22', epci: '200000001' })).rejects.toMatchObject({ kind: 'validation', file: '/api/resources' })
    expect(fetcher.mock.calls.some(([url]) => String(url) === '/api/resources/read-batch')).toBe(false)
  })

  it('adapts selected peer ranks without changing typed selection or losing focal-outside evidence', async () => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.territoire === '29001')!
    const members = [{ type: 'commune' as const, id: '22001' }, { type: 'commune' as const, id: '22002' }]
    const request = { kind: 'selected' as const, members, scope: {
      kind: 'explicit_selection' as const, territoryType: 'commune' as const, memberCount: 2, label: 'EPCI 200000001',
    } }
    const values = new Map([
      ['22001', { status: 'measured', value: 100 }],
      ['22002', { status: 'measured', value: 100 }],
      ['29001', { status: 'measured', value: 42 }],
    ])
    const fetcher = installCatalogueAndReads([declaration('demographie', indicator)],
      (item) => comparisonFixture('demographie', indicator, item, values))

    const result = await chargerComparaisonsScalaires([indicator], 'demographie', { [indicator]: page },
      focal, territoiresFixture, request,
      { contentVersion: 'scalar-publication-v4', referenceContentVersion: 'reference-v7' }, true)
    const call = fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')!
    const item = JSON.parse((call[1] as RequestInit).body as string).items[0]
    expect(item).toMatchObject({ target: { kind: 'territory', type: 'commune', id: '29001' },
      fields: ['median', 'rank', 'rank_size', 'eligible_count',
        'selected_member_count', 'missing_count', 'member_ranks'],
      intent: { kind: 'selected_comparison', members } })
    expect(result[indicator]).toMatchObject({ focalInSelection: false,
      selectedMemberCount: 2, eligibleCount: 2, missingCount: 0, median: 100,
      rank: null, rankSize: null, rankTies: null,
      memberRanks: [
        { territoryId: '22001', rank: 1, rankSize: 2, rankTies: 2 },
        { territoryId: '22002', rank: 1, rankSize: 2, rankTies: 2 },
      ],
      comparisonSources: [{ sourceId: page.sources[0], vintageId: `${page.sources[0]}-2026`, version: '2026' }],
    })
  })

  it('adapts fixed non-commune peer ranks through the published same-level scope', async () => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.type === 'epci')!
    const request = { kind: 'fixed' as const, scope: {
      kind: 'same_level' as const, territoryType: 'epci' as const, memberCount: 2, label: 'en Bretagne',
    } }
    const values = new Map([
      ['200000001', { status: 'measured', value: 10 }],
      ['200000002', { status: 'measured', value: 5 }],
    ])
    const fetcher = installCatalogueAndReads([declaration('demographie', indicator)],
      (item) => comparisonFixture('demographie', indicator, item, values))
    const result = await chargerComparaisonsScalaires([indicator], 'demographie', { [indicator]: page },
      focal, territoiresFixture, request,
      { contentVersion: 'scalar-publication-v4', referenceContentVersion: 'reference-v7' }, true)
    const call = fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')!
    const item = JSON.parse((call[1] as RequestInit).body as string).items[0]
    expect(item.intent).toEqual({ kind: 'fixed_comparison', context: 'default' })
    expect(result[indicator]).toMatchObject({ selectedMemberCount: 2, eligibleCount: 2,
      focalInSelection: true, rank: 1, rankSize: 2,
      memberRanks: [
        { territoryId: '200000001', rank: 1, rankSize: 2, rankTies: 1 },
        { territoryId: '200000002', rank: 2, rankSize: 2, rankTies: 1 },
      ],
    })
  })

  it('keeps scalar resource theme binding strict when discovery contains other unthemed resources', async () => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    const wrongThemeResource = { ...declaration('demographie', indicator), theme_id: 'habitat' }
    installCatalogueAndReads([wrongThemeResource], (item) => scalarData('demographie', indicator, item))

    await expect(chargerCohorteScalaire(indicator, 'demographie', page, focal, 'commune', territoiresFixture, {}))
      .rejects.toThrow('n’est pas compatible')
  })

  it('acquires all registered ordinary scalars in one bounded semantic batch and rejects mixed publication identities', async () => {
    const metadata = validerCatalogueNavigateur(economy, 'theme_economie.json')
    const registered = indicateursScalairesEnregistres(producerEconomy)
      .filter((indicator) => metadata.indicator_pages?.[indicator]?.family === 'scalar')
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    const resources = registered.map((indicator) => declaration('economie', indicator))
    const fetcher = installCatalogueAndReads(resources, (item) => scalarData('economie', item.resource, item, {
      contentVersion: item.resource === 'chomage' ? 'another-publication' : 'scalar-publication-v4',
    }))
    await expect(chargerCohortesScalaires(registered, 'economie', metadata, focal, 'commune', territoiresFixture, {}))
      .rejects.toThrow('même version de publication')
    const calls = fetcher.mock.calls.filter(([url]) => String(url) === '/api/resources/read-batch')
    expect(calls).toHaveLength(1)
    const request = JSON.parse((calls[0]![1] as RequestInit).body as string)
    expect(request.items.length).toBe(registered.length)
    expect(request.items.length).toBeLessThanOrEqual(12)
  })

  it.each([
    ['resource identity', (value: Record<string, unknown>) => { value.resource = 'other' }],
    ['unit', (value: Record<string, unknown>) => { (value.descriptor as Record<string, unknown>).unit = 'wrong' }],
    ['direction', (value: Record<string, unknown>) => { (value.descriptor as Record<string, unknown>).direction = 'sideways' }],
    ['comparison facet', (value: Record<string, unknown>) => { (value.descriptor as Record<string, unknown>).comparison_facet = 'other' }],
    ['source identity', (value: Record<string, unknown>) => { ((value.observations as Array<Record<string, unknown>>)[0]!.sources as Array<Record<string, unknown>>)[0]!.source_id = 'other' }],
    ['support count', (value: Record<string, unknown>) => { ((value.observations as Array<Record<string, unknown>>)[0]!).support_count = -1 }],
    ['denominator count', (value: Record<string, unknown>) => { ((value.observations as Array<Record<string, unknown>>)[0]!).denominator_count = -1 }],
    ['echoed scope', (value: Record<string, unknown>) => { (value.target as Record<string, unknown>).department_id = '29' }],
  ])('rejects a scalar semantic response with invalid %s evidence', async (_label, mutate) => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    installCatalogueAndReads([declaration('demographie', indicator)], (item) => scalarData('demographie', indicator, item, { mutate }))
    await expect(chargerCohorteScalaire(indicator, 'demographie', page, focal, 'commune', territoiresFixture,
      { department: '22' })).rejects.toThrow()
  })

  it('uses an explicit ADR-0021 commune peer set for the map rank and never reuses static rank columns', async () => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    const resource = declaration('demographie', indicator)
    const expectedMembers = ['22001', '22002']
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/resources') return new Response(JSON.stringify({ contract: 'semantic-resource-catalogue-v1', resources: [resource] }))
      if (url === '/api/resources/read-batch') {
        const request = JSON.parse(init?.body as string) as { items: Array<SemanticReadItem & { id: string }> }
        const item = request.items[0]!
        return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results: [{ id: item.id, resource: indicator, status: 'available', data: {
          resource: indicator, target: item.target, contract: 'indicator-comparison-v1', indicator_id: indicator,
          shape: 'scalar', content_version: 'scalar-publication-v4',
           reference_content_version: 'reference-v7', selection: expectedMembers.map((id) => ({ territory_type: 'commune', territory_id: id })),
           scope: { kind: 'explicit_selection', member_count: 2 }, result: { indicator_id: indicator, status: 'available',
             unit: page.unit, direction: page.direction, source_facet: indicator, descriptor_version: 'scalar-descriptor-v3',
             selected_member_count: 2, eligible_count: 2, missing_count: 0, rank: 2, rank_size: 2 },
        } }] }))
      }
      throw new Error(`Unexpected request: ${url}`)
    })
    vi.stubGlobal('fetch', fetcher)
    const rank = await chargerRangScalaire(indicator, 'demographie', page, focal, territoiresFixture,
      { contentVersion: 'scalar-publication-v4', referenceContentVersion: 'reference-v7' })
    const call = fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')!
    const request = JSON.parse((call[1] as RequestInit).body as string)
    expect(request.items).toHaveLength(1)
    expect(request.items[0]).toMatchObject({ target: { kind: 'territory', type: 'commune', id: '22001' },
      intent: { kind: 'selected_comparison', members: [{ type: 'commune', id: '22001' }, { type: 'commune', id: '22002' }] } })
    expect(rank).toEqual({ rank: 2, rankSize: 2, rankTies: null, scope: "dans l'EPCI", direction: 'high' })
  })

  it('uses the producer same-level comparison for EPCI ranks and does not request a regional rank', async () => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const resource = declaration('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.type === 'epci')!
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/resources') return new Response(JSON.stringify({ contract: 'semantic-resource-catalogue-v1', resources: [resource] }))
      const request = JSON.parse(init?.body as string) as { items: Array<SemanticReadItem & { id: string }> }
      const item = request.items[0]!
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results: [{ id: item.id, resource: indicator, status: 'available', data: {
        resource: indicator, target: item.target, contract: 'indicator-comparison-v1', indicator_id: indicator,
        shape: 'scalar', content_version: 'scalar-publication-v4',
         reference_content_version: 'reference-v7', selection: null, scope: { kind: 'same_level', territory_type: 'epci', member_count: 2 },
         result: { indicator_id: indicator, status: 'available', unit: page.unit, direction: page.direction,
           source_facet: indicator, descriptor_version: 'scalar-descriptor-v3', selected_member_count: 2,
           eligible_count: 2, missing_count: 0, rank: 1, rank_size: 2 },
      } }] }))
    })
    vi.stubGlobal('fetch', fetcher)
    expect(await chargerRangScalaire(indicator, 'demographie', page, focal, territoiresFixture)).toEqual({
      rank: 1, rankSize: 2, rankTies: null, scope: 'en Bretagne', direction: 'high',
    })
    const request = JSON.parse((fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')![1] as RequestInit).body as string)
    expect(request.items[0].intent).toEqual({ kind: 'fixed_comparison', context: 'default' })
    const callsBeforeRegion = fetcher.mock.calls.length
    const region = territoiresFixture.find((territory) => territory.type === 'region')!
    expect(await chargerRangScalaire(indicator, 'demographie', page, region, territoiresFixture)).toBeNull()
    expect(fetcher.mock.calls).toHaveLength(callsBeforeRegion)
  })

  it('keeps a French unavailable explanation and never carries a stale source-state rider onto a new measurement', () => {
    const registered = ['bornes_ev_par_station_service']
    const source = indicateursEconomieFixture.find((fact) => fact.key === 'effectifs_salaries')!
    const stale = { ...source, key: registered[0]!, rider: 'Aucune station-service sur le territoire', value: null }
    const acquired = { ...stale, value: 999, rider: null, fact_status: 'measured' as const }
    const merged = remplacerFaitsScalaires([stale], [acquired], registered)
    expect(merged[0]).toMatchObject({ value: 999, fact_status: 'measured', rider: null })
    expect(merged[0]?.rider).not.toBe('Aucune station-service sur le territoire')
  })

  it('uses an app-owned French explanation for an unavailable scalar without leaking the API enum', async () => {
    const indicator = 'effectifs_salaries'
    const page = pageFor('economie', indicator)
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    installCatalogueAndReads([declaration('economie', indicator)], (item) => scalarData('economie', indicator, item, {
      observations: [{ territory: '22001', status: 'not_available', value: null }],
    }))
    const facts = await chargerCohorteScalaire(indicator, 'economie', page, focal, 'commune', territoiresFixture, {})
    expect(facts[0]).toMatchObject({ value: null, fact_status: 'not_available', rider: 'Valeur non disponible.' })
    expect(facts[0]?.rider).not.toBe('not_available')
  })

  it('rejects a same-level rank whose returned level disagrees with the focal territory', async () => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const resource = declaration('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.type === 'epci')!
    installCatalogueAndReads([resource], (item) => ({
      resource: indicator, target: item.target, contract: 'indicator-comparison-v1', indicator_id: indicator,
      shape: 'scalar', content_version: 'scalar-publication-v4', reference_content_version: 'reference-v7',
      selection: null, scope: { kind: 'same_level', territory_type: 'departement', member_count: 2 },
      result: { indicator_id: indicator, status: 'available', unit: page.unit, direction: page.direction,
        source_facet: indicator, descriptor_version: 'scalar-descriptor-v3', selected_member_count: 2,
        eligible_count: 2, missing_count: 0, rank: 1, rank_size: 2 },
    }))
    await expect(chargerRangScalaire(indicator, 'demographie', page, focal, territoiresFixture))
      .rejects.toThrow('groupe demandé')
  })

  it.each([
    ['negative eligible count', (result: Record<string, unknown>) => { result.eligible_count = -1 }],
    ['rank on unavailable result', (result: Record<string, unknown>) => { result.status = 'unavailable' }],
  ])('rejects a comparison with %s', async (_label, mutate) => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const resource = declaration('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.type === 'epci')!
    installCatalogueAndReads([resource], (item) => {
      const result: Record<string, unknown> = { indicator_id: indicator, status: 'available', unit: page.unit,
        direction: page.direction, source_facet: indicator, descriptor_version: 'scalar-descriptor-v3',
        selected_member_count: 2, eligible_count: 2, missing_count: 0, rank: 1, rank_size: 2 }
      mutate(result)
      return { resource: indicator, target: item.target, contract: 'indicator-comparison-v1', indicator_id: indicator,
        shape: 'scalar', content_version: 'scalar-publication-v4', reference_content_version: 'reference-v7',
        selection: null, scope: { kind: 'same_level', territory_type: 'epci', member_count: 2 }, result }
    })
    await expect(chargerRangScalaire(indicator, 'demographie', page, focal, territoiresFixture)).rejects.toThrow()
  })

  it('keeps an explicitly empty fiche comparison honest and does not attach a rank', async () => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    const fetcher = installCatalogueAndReads([declaration('demographie', indicator)], (item) => ({
      resource: indicator, target: item.target, contract: 'indicator-comparison-v1', indicator_id: indicator,
      shape: 'scalar', content_version: 'scalar-publication-v4', reference_content_version: 'reference-v7',
      selection: [], scope: { kind: 'explicit_selection', member_count: 0 },
      result: { indicator_id: indicator, status: 'unavailable', unit: page.unit, direction: page.direction,
        source_facet: indicator, descriptor_version: 'scalar-descriptor-v3', selected_member_count: 0,
        eligible_count: 0, missing_count: 0, rank: null, rank_size: null },
    }))
    await expect(chargerComparaisonsScalaires([indicator], 'demographie', { [indicator]: page }, focal,
      territoiresFixture, { kind: 'selected', members: [], scope: {
        kind: 'explicit_selection', territoryType: 'commune', memberCount: 0, label: null,
      } })).resolves.toEqual({ [indicator]: null })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('keeps a singleton comparison without a rank or unnecessary API read', async () => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
    const fetcher = installCatalogueAndReads([declaration('demographie', indicator)], () => {
      throw new Error('A singleton comparison must not acquire a rank')
    })
    await expect(chargerComparaisonsScalaires([indicator], 'demographie', { [indicator]: page }, focal,
      territoiresFixture, { kind: 'selected', members: [{ type: 'commune', id: focal.territoire }], scope: {
        kind: 'explicit_selection', territoryType: 'commune', memberCount: 1, label: 'commune seule',
      } })).resolves.toEqual({ [indicator]: null })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('#1044 a littoral cohort serves its own reference AND direction-aware rank/ties through the scalar adapter', async () => {
    const indicator = 'densite'
    const page = pageFor('demographie', indicator)
    const resource = declaration('demographie', indicator)
    // Only the focal's served C/NC class decides the cohort.
    const reference = territoiresFixture.map((t) => ({ ...t,
      littoral_code: (t.type === 'commune' && (t.territoire === '22001' || t.territoire === '22002') ? 'C'
        : t.type === 'commune' ? 'NC' : null) as 'C' | 'NC' | null,
    }))
    const focal = reference.find((t) => t.territoire === '22001')!
    const cohort = cohortLittoralPourFocal(focal, reference)!
    const members = cohort.map((m) => ({ type: 'commune' as const, id: m.territory_id }))
    const request: ScalarComparisonRequest = { kind: 'selected', members,
      scope: { kind: 'explicit_selection', territoryType: 'commune', memberCount: members.length,
        label: 'communes littorales bretonnes' } }

    const echo = (echoIds: string[]) => (item: Record<string, any>) => ({
      resource: indicator, target: item.target, contract: 'indicator-comparison-v1', indicator_id: indicator,
      shape: 'scalar', content_version: 'scalar-publication-v4', reference_content_version: 'reference-v7',
      selection: echoIds.map((id) => ({ territory_type: 'commune', territory_id: id })),
      scope: { kind: 'explicit_selection', member_count: echoIds.length },
      result: { indicator_id: indicator, status: 'available', unit: page.unit, direction: page.direction,
        source_facet: indicator, descriptor_version: 'scalar-descriptor-v3',
        selected_member_count: echoIds.length, eligible_count: echoIds.length, missing_count: 0,
        median: 12, rank: 1, rank_size: echoIds.length, rank_ties: echoIds.length,
        focal_in_selection: echoIds.includes('22001'),
        member_ranks: echoIds.map((id) => ({ territory_id: id, rank: 1,
          rank_size: echoIds.length, rank_ties: echoIds.length })),
        comparison_sources: [{ source_id: resource.sources[0], name: 'Source API comparée',
          vintage_id: 'v2026', version: '2026', reference_date: '2026-06-30', publication_date: '2026-07-01' }] },
    })

    const fetcher = installCatalogueAndReads([resource], echo(members.map((m) => m.id)))
    const served = await chargerComparaisonsScalaires([indicator], 'demographie', { [indicator]: page }, focal,
      reference, request, { contentVersion: 'scalar-publication-v4', referenceContentVersion: 'reference-v7' }, true)
    const requestBody = JSON.parse((fetcher.mock.calls.find(([url]) => String(url) === '/api/resources/read-batch')?.[1] as RequestInit).body as string)
    // The read asked for EXACTLY the focal's C peers, not EPCI/Bretagne.
    expect(requestBody.items[0].intent).toEqual({ kind: 'selected_comparison',
      members: [{ type: 'commune', id: '22001' }, { type: 'commune', id: '22002' }] })
    expect(served[indicator]).toMatchObject({ status: 'available', median: 12, rank: 1,
      rankSize: 2, rankTies: 2, direction: page.direction, selectedMemberCount: 2,
      scope: 'communes littorales bretonnes' })

    // A response echoing the WRONG cohort fails closed in the real adapter —
    // no borrowed reference or rank. Use the other focal so the semantic item
    // identity differs and the first settled read is never reused.
    const focalNC = reference.find((t) => t.territoire === '29001')!
    const ncMembers = cohortLittoralPourFocal(focalNC, reference)!.map((m) => ({ type: 'commune' as const, id: m.territory_id }))
    const ncRequest: ScalarComparisonRequest = { kind: 'selected', members: ncMembers,
      scope: { kind: 'explicit_selection', territoryType: 'commune', memberCount: ncMembers.length,
        label: 'communes non littorales bretonnes' } }
    installCatalogueAndReads([resource], echo(['22001', '22002'])) // C echo into an NC request
    await expect(chargerComparaisonsScalaires([indicator], 'demographie', { [indicator]: page }, focalNC,
      reference, ncRequest, undefined, true)).rejects.toThrow()
  })
})
