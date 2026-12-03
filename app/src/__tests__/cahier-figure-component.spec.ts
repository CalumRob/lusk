/**
 * Le Bloc Figure rendu dans l'Atelier (#1272) : titre, titres d'axes avec
 * unité, légende et ligne de Sources par défaut, chacun retirable ; les
 * territoires « non tracés » se comptent et se listent à la demande.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import CahierFigure from '@/cahier/figure/CahierFigure.vue'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

class ResizeObserverMock {
  observe() { /* no-op */ }
  unobserve() { /* no-op */ }
  disconnect() { /* no-op */ }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
})

const xCell = {
  resource: 'aedar_territorial_aggregate',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' },
}
const yCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'aedar_territorial_aggregate',
    label: 'Accès aux équipements',
    unit: '',
    cellule: {
      coordinates: [
        { name: 'typequ', values: [{ value: 'D265', label: 'Médecin généraliste' }] },
        { name: 'horizon', values: [{ value: '15', label: '15 min', unit: 'minutes' }] },
        { name: 'mode', values: [{ value: 'bike_lts2', label: 'Vélo LTS2' }] },
        { name: 'statistic', values: [{ value: 'share', label: 'Part' }] },
      ],
    },
  },
  {
    resource_id: 'structure_age',
    label: 'Structure par âge',
    unit: '%',
    cellule: {
      coordinates: [
        { name: 'detail', values: [{ value: '65-79', label: '65 à 79 ans', unit: '%' }] },
        { name: 'sex', values: [{ value: 'F', label: 'Femmes' }] },
      ],
    },
  },
]

const bpe = { sourceId: 'bpe', name: 'BPE — INSEE', version: '2026' }
const insee = { sourceId: 'insee-rp', name: 'INSEE — Recensement', version: '2023' }

function cohort(
  cell: typeof xCell | typeof yCell,
  rows: Array<[string, number | null, 'measured' | 'suppressed' | 'not_available']>,
  source: typeof bpe,
): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|commune`,
    cell,
    level: 'commune',
    availability: { status: 'available' },
    values: rows.map(([territory, value, status]) => ({
      territory,
      type: 'commune',
      nom: territory,
      value,
      status,
      sources: [source],
    })),
  }
}

const cohorts: AdmittedCohort[] = [
  cohort(xCell, [['22001', 12, 'measured'], ['22002', 21, 'measured'], ['29001', null, 'suppressed']], bpe),
  cohort(yCell, [['22001', 0.051, 'measured'], ['22002', 0.062, 'measured'], ['29001', 0.044, 'measured'], ['29002', null, 'not_available']], insee),
]

function spec(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: xCell, y: yCell },
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
    ...overrides,
  }
}

function monte(figure: CahierFigureSpec = spec(), uid = 'figure-test') {
  return mount(CahierFigure, {
    props: {
      figure,
      uid,
      reference: atelierReferenceFixture,
      cohorts,
      discovery,
      editable: true,
    },
  })
}

describe('Bloc Figure — parties communes', () => {
  it('montre le titre engendré, les axes avec unité, la légende et la ligne de Sources', () => {
    const wrapper = monte()
    expect(wrapper.get('.cahier-figure__titre-texte').text()).toContain('Structure par âge · 65 à 79 ans · Femmes selon')
    const yTitle = wrapper.get('.cahier-figure-axis-title--y')
    expect(yTitle.findAll('.cahier-figure-axis-title__line').map((line) => line.text()).join(' '))
      .toContain('65 à 79 ans · Femmes (%)')
    expect(wrapper.get('.cahier-figure-legend').text()).toBe('Communes')
    expect(wrapper.get('.cahier-figure__sources').text()).toContain('BPE — INSEE 2026')
    expect(wrapper.get('.cahier-figure__sources').text()).toContain('INSEE — Recensement 2023')
    expect(wrapper.findAll('.cahier-scatter-points circle')).toHaveLength(2)
    wrapper.unmount()
  })

  it('compte les territoires non tracés et ne les trace pas à zéro', () => {
    const wrapper = monte()
    const bouton = wrapper.get('.cahier-figure__nontracees-bouton')
    expect(bouton.text()).toBe('2 territoires non tracés')
    expect(wrapper.find('.cahier-figure__nontracees-liste').exists()).toBe(false)
    bouton.trigger('click')
    return wrapper.vm.$nextTick().then(() => {
      const liste = wrapper.get('.cahier-figure__nontracees-liste')
      expect(liste.text()).toContain('Commune C')
      expect(liste.text()).toContain('Valeur masquée')
      expect(liste.text()).toContain('Commune D (sans donnée)')
      expect(liste.text()).toContain('Valeur non disponible')
      wrapper.unmount()
    })
  })

  it('masque chaque partie commune quand le Cahier le dit', () => {
    const wrapper = monte(spec({ display: { title: false, axisTitles: false, legend: false, sources: false } }))
    expect(wrapper.find('.cahier-figure__titre-texte').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure-axis-title').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure-legend').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure__sources').exists()).toBe(false)
    wrapper.unmount()
  })

  it('retire et remet chaque partie commune depuis ses réglages', async () => {
    const wrapper = monte()
    await wrapper.get('.cahier-figure__reglages-bouton').trigger('click')
    const cases = wrapper.findAll('.cahier-figure__reglage input')
    expect(cases.map((caze) => (caze.element as HTMLInputElement).checked)).toEqual([
      true, true, true, true,
    ])
    await cases[0]!.trigger('change')
    expect(wrapper.emitted('update')![0]![0]).toMatchObject({ display: { title: false } })
    await cases[1]!.trigger('change')
    expect(wrapper.emitted('update')![1]![0]).toMatchObject({ display: { axisTitles: false } })
    await cases[2]!.trigger('change')
    expect(wrapper.emitted('update')![2]![0]).toMatchObject({ display: { legend: false } })
    await cases[3]!.trigger('change')
    expect(wrapper.emitted('update')![3]![0]).toMatchObject({ display: { sources: false } })
    wrapper.unmount()
  })

  it('édite le titre et le réinitialise en le vidant', async () => {
    const wrapper = monte()
    await wrapper.get('.cahier-figure__titre .atelier-editable__bouton').trigger('click')
    await wrapper.get('.cahier-figure__titre input').setValue('Mon titre')
    await wrapper.get('.cahier-figure__titre input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update')![0]![0]).toMatchObject({ texts: { title: 'Mon titre' } })

    await wrapper.get('.cahier-figure__titre .atelier-editable__bouton').trigger('click')
    await wrapper.get('.cahier-figure__titre input').setValue('')
    await wrapper.get('.cahier-figure__titre input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update')![1]![0]).toMatchObject({ texts: {} })
    wrapper.unmount()
  })

  it('édite un titre d’axe et le réinitialise', async () => {
    const wrapper = monte()
    await wrapper.get('.cahier-figure__reglages-bouton').trigger('click')
    await wrapper.get('.cahier-figure__reglage-lien').trigger('click')
    const champX = wrapper.get('#figure-test-axe-x')
    expect((champX.element as HTMLInputElement).value).toContain('Accès aux équipements')
    await champX.setValue('Part des adresses')
    await champX.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update')![0]![0]).toMatchObject({ texts: { x: 'Part des adresses' } })

    await wrapper.findAll('.cahier-figure__axe-reset')[0]!.trigger('click')
    const dernier = wrapper.emitted('update')!.at(-1)![0] as { texts: Record<string, string> }
    expect(dernier.texts.x).toBeUndefined()

    await wrapper.get('.cahier-figure__axes-reset').trigger('click')
    const reset = wrapper.emitted('update')!.at(-1)![0] as { texts: Record<string, string> }
    expect(reset.texts).toEqual({})
    wrapper.unmount()
  })

  it('laisse les titres d’axes se replier, jamais se tronquer', () => {
    const source = readFileSync(resolve(process.cwd(), 'src', 'cahier', 'figure', 'CahierFigure.vue'), 'utf8')
    expect(source).toMatch(/\.cahier-figure-axis-title\)\s*\{\s*white-space:\s*normal/su)
    expect(source).toMatch(/\.cahier-figure__axe-titre-x\s*\{[^}]*white-space:\s*normal/su)
    expect(source).toContain('overflow-wrap: anywhere')
    expect(source).not.toContain('text-overflow: ellipsis')
  })

  it('donne des identifiants DOM uniques à deux Figures de la même page', async () => {
    const a = monte(spec(), 'figure-a')
    const b = monte(spec(), 'figure-b')

    expect(a.get('.cahier-scatter-scroll').attributes('id')).toBe('figure-a-nuage')
    expect(b.get('.cahier-scatter-scroll').attributes('id')).toBe('figure-b-nuage')

    for (const wrapper of [a, b]) {
      await wrapper.get('.cahier-figure__reglages-bouton').trigger('click')
      await wrapper.get('.cahier-figure__reglage-lien').trigger('click')
    }
    const ids = [...a.findAll('input'), ...b.findAll('input')]
      .map((input) => input.attributes('id'))
      .filter((id): id is string => Boolean(id))
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('figure-a-axe-x')
    expect(ids).toContain('figure-b-axe-x')
    a.unmount()
    b.unmount()
  })

  it('nomme la commande de retrait et émet le Bloc à retirer', async () => {
    const wrapper = monte()
    const retirer = wrapper.get('button[aria-label="Retirer la figure"]')
    await retirer.trigger('click')
    expect(wrapper.emitted('remove')).toHaveLength(1)
    wrapper.unmount()
  })
})
