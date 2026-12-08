import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { RouterLink } from 'vue-router'

import CahierFigureTerritoireValue from '@/cahier/figure/CahierFigureTerritoireValue.vue'
import { acquireFigureComparisons, comparisonFromOutcome, comparaisonPourFigure } from '@/atelier/figureComparison'
import { formatServedRank } from '@/fiche/figureGrammaire'
import { composeFigure } from '@/cahier/figure/grammar'
import type { AdmittedCohort } from '@/atelier/types'
import { cellKey } from '@/atelier/state'
import type { Territoire } from '@/payload/types'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { FIGURE_PREREGLAGES, PREREGLAGE_BARRES_COMPAREES, PREREGLAGE_NOMBRE } from '@/cahier/figure/prereglages'
import { figureComparisonKey, planifierComparaisonsFigures, planifierLecturesFigures } from '@/atelier/figureReadPlan'

const target = { type: 'commune' as const, id: '35238' }

function scalarComparison(resultPatch: Record<string, unknown> = {}) {
  return {
    resource: 'prix',
    shapes: ['scalar'],
    declaration: { resource_id: 'prix', direction: 'low' },
    data: {
      contract: 'indicator-comparison-v1',
      indicator_id: 'prix',
      target: { kind: 'territory', type: 'commune', id: '35238' },
      selection: null,
      scope: { kind: 'density_class', territory_type: 'commune', density_class_code: '1', member_count: 14 },
      result: {
        indicator_id: 'prix',
        source_facet: 'prix',
        status: 'available',
        direction: 'low',
        rank: 3,
        rank_size: 14,
        rank_ties: null,
        median: 42,
        ...resultPatch,
      },
    },
  }
}

describe('territoire figure comparison rendering', () => {
  it('maps only served comparison fields onto the figure model', () => {
    const state = comparisonFromOutcome({
      status: 'available',
      resource: 'prix',
      target: { kind: 'territory', type: 'commune', id: '35238' },
      data: scalarComparison().data,
    }, target, 'communes de sa classe de densité')

    expect(state.status).toBe('ready')
    expect(state.result).toEqual({
      reference: { kind: 'median', value: 42 },
      rank: { position: 3, size: 14, ties: null },
      direction: 'moins-est-mieux',
      scopeLabel: 'communes de sa classe de densité',
      status: 'ready',
    })
  })

  it('renders no rank when none was served and computes nothing', () => {
    const state = comparisonFromOutcome({
      status: 'available',
      resource: 'prix',
      target: { kind: 'territory', type: 'commune', id: '35238' },
      data: scalarComparison({ rank: null, rank_size: null, median: null }).data,
    }, target, null)

    expect(state.status).toBe('ready')
    expect(state.result?.rank).toBeNull()
    expect(state.result?.reference).toBeNull()
  })

  it('renders served rank including singleton suppression and tie formatting through formatServedRank', () => {
    expect(formatServedRank({ position: 1, size: 1 })).toBeNull()
    expect(formatServedRank({ position: 10, size: 14 })).toBe('10e/14')
    expect(formatServedRank({ position: 2, size: 41, ties: 2 })).toBe('=2e/41')

    const wrapper = mount(CahierFigureTerritoireValue, {
      props: {
        mode: 'number',
        title: 'Prix',
        value: 12,
        unit: '€/m²',
        comparison: {
          reference: { kind: 'median', value: 42 },
          rank: { position: 2, size: 41, ties: 2 },
          direction: 'moins-est-mieux',
          scopeLabel: 'communes bretonnes',
          status: 'ready',
        },
        comparisonState: 'ready',
      },
      global: { stubs: { RouterLink } },
    })
    expect(wrapper.text()).toContain('=2e/41')
    expect(wrapper.text()).toContain('12')
    expect(wrapper.text()).toContain('€/m²')
  })

  it('comparison failure leaves value visible and retry re-reads comparison', async () => {
    let retries = 0
    const wrapper = mount(CahierFigureTerritoireValue, {
      props: { mode: 'number', title: 'X', value: 12, unit: 'u', comparisonState: 'error', comparisonError: 'boom', retry: () => { retries += 1 } },
    })
    expect(wrapper.text()).toContain('12')
    expect(wrapper.text()).toContain('u')
    const retry = wrapper.find('.cahier-figure-primary__retry')
    expect(retry.exists()).toBe(true)
    await retry.trigger('click')
    expect(retries).toBe(1)
  })

  it('renders honest absence when value is not published', () => {
    const wrapper = mount(CahierFigureTerritoireValue, { props: { mode: 'number', title: 'X', value: null, unit: null } })
    expect(wrapper.text()).toContain('Valeur indisponible.')
    expect(wrapper.text()).not.toContain('0')
  })

  it('sets focal only for the selected territory', () => {
    const cell = { resource: 'a', coordinates: {} }
    const discovery = [{ resource_id: 'a', label: 'A', unit: '', sources: [], shapes: [], target_kinds: [], fields: [], intents: [], direction: 'none', allowed_levels: [], theme_id: '', indicator_id: 'a' }]
    const territories: Territoire[] = [
      { territoire: '35238', type: 'commune', nom: 'Saint-Jacques' } as Territoire,
      { territoire: '22001', type: 'commune', nom: 'Autre' } as Territoire,
    ]
    const cohorts: AdmittedCohort[] = [{
      key: cellKey(cell) + '|commune', cell, level: 'commune', availability: { status: 'available' },
      values: [
        { territory: '35238', type: 'commune', nom: 'Saint-Jacques', value: 1, status: 'measured', sources: [] },
        { territory: '22001', type: 'commune', nom: 'Autre', value: 2, status: 'measured', sources: [] },
      ],
    }]
    const spec: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: cell, y: cell }, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
    }
    const model = composeFigure({ spec, reference: territories, cohorts, discovery, focusTerritoryId: '35238' })
    expect(model.points.filter((point) => point.isFocal).map((point) => point.key)).toEqual(['35238'])
    expect(model.points.filter((point) => !point.isFocal).map((point) => point.key)).toEqual(['22001'])
  })

  it('plans comparison reads keyed by cellule and selection; changed selection reads only new comparisons', () => {
    const cell = { resource: 'prix', coordinates: { detail: 'principal' } }
    const spec: CahierFigureSpec = {
      prereglage: 'nombre', mark: 'number', rows: { kind: 'territoire' },
      encodings: { y: cell }, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
    }
    const selectionA = [{ territory_type: 'commune' as const, territory_id: '22001' }]
    const selectionB = [{ territory_type: 'commune' as const, territory_id: '22002' }]
    const keyA = figureComparisonKey(cell, 'commune', selectionA)
    const existing = new Map([[keyA, { status: 'ready' }]])

    expect(planifierComparaisonsFigures([spec], 'commune', selectionA, existing).missing).toEqual([])
    const changed = planifierComparaisonsFigures([spec], 'commune', selectionB, existing)
    expect(changed.missing).toEqual([{ cell, level: 'commune' }])
    expect(figureComparisonKey(cell, 'commune', selectionA)).not.toBe(figureComparisonKey(cell, 'commune', selectionB))
  })

  it('omits empty coordinates rather than sending an invalid axis selection', async () => {
    let capturedItems: unknown[] = []
    const cell = { resource: 'prix', coordinates: {} }
    const declaration = {
      resource_id: 'prix', theme_id: '', indicator_id: 'prix', label: 'Prix', unit: '€', direction: 'low',
      allowed_levels: ['commune'], sources: [], shapes: ['scalar'], target_kinds: ['territory'],
      fields: ['value', 'status'], intents: ['facts', 'fixed_comparison', 'selected_comparison'],
    }
    await acquireFigureComparisons([{ cell, level: 'commune' }], {
      target, selection: undefined, scopeLabel: null, discovery: [declaration as any],
      readOutcomes: async (items) => {
        capturedItems = [...items]
        return [{ status: 'publication_unavailable', resource: 'prix', target: { kind: 'territory', type: 'commune', id: '35238' }, reason: 'publication_absent', family: 'scalar' }]
      },
    })
    expect(capturedItems[0]).not.toHaveProperty('coordinates')
  })

  it('acquires one served comparison per cellule with coordinates and shared intent; hard failure keeps no invented value', async () => {
    const cell = { resource: 'prix', coordinates: { detail: 'principal' } }
    let capturedItems: unknown[] = []
    const declaration = {
      resource_id: 'prix', theme_id: '', indicator_id: 'prix', label: 'Prix', unit: '€', direction: 'low',
      allowed_levels: ['commune'], sources: [], shapes: ['scalar'], target_kinds: ['territory'],
      fields: ['value', 'status'], intents: ['facts', 'fixed_comparison', 'selected_comparison'],
    }
    const result = await acquireFigureComparisons([{ cell, level: 'commune' }], {
      target, selection: undefined, scopeLabel: null, discovery: [declaration as any],
      readOutcomes: async (items) => {
        capturedItems = [...items]
        return [{ status: 'available', resource: 'prix', target: { kind: 'territory', type: 'commune', id: '35238' }, data: scalarComparison().data }]
      },
    })
    expect(capturedItems[0]).toMatchObject({
      resource: 'prix',
      target: { kind: 'territory', type: 'commune', id: '35238' },
      coordinates: { detail: ['principal'] },
      intent: { kind: 'fixed_comparison', context: 'default' },
    })
    expect([...result.values()][0]?.result?.reference).toEqual({ kind: 'median', value: 42 })

    const failed = await acquireFigureComparisons([{ cell, level: 'commune' }], {
      target, selection: undefined, scopeLabel: null, discovery: [declaration as any],
      readOutcomes: async () => { throw new Error('boom') },
    })
    expect([...failed.values()][0]?.status).toBe('error')
    expect([...failed.values()][0]?.result?.reference ?? null).toBeNull()
  })

  it('shows nothing at a level the resource does not publish, and reads nothing there', () => {
    const cell = { resource: 'prix', coordinates: {} }
    const spec: CahierFigureSpec = {
      prereglage: 'nombre', mark: 'number', rows: { kind: 'territoire' },
      encodings: { y: cell }, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
    }
    const discovery = [{
      resource_id: 'prix', theme_id: '', indicator_id: 'prix', label: 'Prix', unit: '€', direction: 'low',
      allowed_levels: ['commune'], sources: [], shapes: ['scalar'], target_kinds: ['territory'],
      fields: ['value', 'status'], intents: ['facts', 'fixed_comparison', 'selected_comparison'],
    }]
    const region = { territoire: '53', type: 'region', nom: 'Bretagne' } as Territoire
    const model = composeFigure({ spec, reference: [region], cohorts: [], discovery: discovery as any,
      territory: region, focusTerritoryId: '53' })
    expect(model.primary).toBeNull()
    expect(model.primaryAbsent).toBe(true)

    expect(planifierComparaisonsFigures([spec], 'region', undefined, new Map(), discovery as any).missing).toEqual([])
    expect(planifierLecturesFigures([spec], [], 'region', discovery as any).missing).toEqual([])
  })

  it('never marks a point focal when the focal id is not in the cohort level', () => {
    const cell = { resource: 'a', coordinates: {} }
    const discovery = [{ resource_id: 'a', label: 'A', unit: '', sources: [], shapes: [], target_kinds: [], fields: [], intents: [], direction: 'none', allowed_levels: ['commune'], theme_id: '', indicator_id: 'a' }]
    const territories = [
      { territoire: '35238', type: 'commune', nom: 'Rennes' },
      { territoire: '22001', type: 'commune', nom: 'Autre' },
      { territoire: '53', type: 'region', nom: 'Bretagne' },
    ] as Territoire[]
    const cohorts: AdmittedCohort[] = [{
      key: cellKey(cell) + '|commune', cell, level: 'commune', availability: { status: 'available' },
      values: [
        { territory: '35238', type: 'commune', nom: 'Rennes', value: 1, status: 'measured', sources: [] },
        { territory: '22001', type: 'commune', nom: 'Autre', value: 2, status: 'measured', sources: [] },
      ],
    }]
    const spec: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: cell, y: cell }, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
    }
    // Rennes is focal at commune level…
    expect(composeFigure({ spec, reference: territories, cohorts, discovery, focusTerritoryId: '35238' })
      .points.filter((point) => point.isFocal).map((point) => point.key)).toEqual(['35238'])
    // …but a region focal id is not a member of the commune cohort: nothing is focal.
    expect(composeFigure({ spec, reference: territories, cohorts, discovery, focusTerritoryId: '53' })
      .points.filter((point) => point.isFocal)).toEqual([])
  })

  it('plans a region-level read only when the resource declares the region level', () => {
    const cell = { resource: 'a', coordinates: {} }
    const spec: CahierFigureSpec = {
      prereglage: 'nombre', mark: 'number', rows: { kind: 'territoire' },
      encodings: { y: cell }, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
    }
    const declared = [{ resource_id: 'a', allowed_levels: ['commune', 'region'] }] as any
    const notDeclared = [{ resource_id: 'a', allowed_levels: ['commune', 'epci', 'departement'] }] as any
    expect(planifierLecturesFigures([spec], [], 'region', declared).missing).toEqual([{ cell, level: 'region' }])
    expect(planifierLecturesFigures([spec], [], 'region', notDeclared).missing).toEqual([])
  })

  it('resolves the same comparison entry for both render paths when the selection changes', () => {
    const cell = { resource: 'prix', coordinates: {} }
    const selectionA = [{ territory_type: 'commune' as const, territory_id: '22001' }]
    const selectionB = [{ territory_type: 'region' as const, territory_id: '53' }]
    const comparisons = new Map([
      [figureComparisonKey(cell, 'commune', selectionA), { status: 'ready' as const, result: { reference: { kind: 'median' as const, value: 1 }, rank: { position: 2, size: 14 }, direction: 'moins-est-mieux' as const, scopeLabel: 'A', status: 'ready' as const } }],
      [figureComparisonKey(cell, 'commune', selectionB), { status: 'ready' as const, result: { reference: { kind: 'median' as const, value: 2 }, rank: { position: 5, size: 349 }, direction: 'moins-est-mieux' as const, scopeLabel: 'B', status: 'ready' as const } }],
    ])
    // One pure lookup feeds FigureNodeView (Modifier) and DocumentRenderer (Aperçu).
    expect(comparaisonPourFigure(cell, 'commune', selectionA, comparisons)?.result?.rank).toEqual({ position: 2, size: 14 })
    expect(comparaisonPourFigure(cell, 'commune', selectionB, comparisons)?.result?.rank).toEqual({ position: 5, size: 349 })
    expect(comparaisonPourFigure(cell, 'commune', selectionB, comparisons))
      .not.toBe(comparaisonPourFigure(cell, 'commune', selectionA, comparisons))
  })

  it('lists both new prereglages', () => {
    expect(FIGURE_PREREGLAGES.map((p) => p.id)).toContain(PREREGLAGE_NOMBRE)
    expect(FIGURE_PREREGLAGES.map((p) => p.id)).toContain(PREREGLAGE_BARRES_COMPAREES)
    expect(FIGURE_PREREGLAGES.find((p) => p.id === PREREGLAGE_NOMBRE)?.label).toBe('Nombre')
    expect(FIGURE_PREREGLAGES.find((p) => p.id === PREREGLAGE_BARRES_COMPAREES)?.label).toBe('Barres comparées')
  })
})
