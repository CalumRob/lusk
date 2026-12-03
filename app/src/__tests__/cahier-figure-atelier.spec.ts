/**
 * L'Atelier avec une Figure (#1272) : elle se lit par le client partagé, se
 * trace avec ses parties communes, compte ses « non tracés » et verse ses
 * sources sur la page Sources du Cahier.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, provide } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CahierFigureSpec } from '@/cahier/figure/types'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '@/cahier/cahier'
import { createDeviceCahierStore } from '@/cahier/deviceStore'
import { TERRITORY_REFERENCE_CHARGER_KEY } from '@/payload/territoryReference'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'

import {
  aedarCell, aedarCohort, atelierReferenceFixture, observationCohort,
} from './helpers/atelierFixtures'
import { nativeCatalogueResponse } from './helpers/semanticApiFixtures'

class ResizeObserverMock {
  observe() { /* no-op */ }
  unobserve() { /* no-op */ }
  disconnect() { /* no-op */ }
}

type BatchBody = {
  contract: string
  items: Array<{ id: string; resource: string; target: Record<string, unknown> }>
}

const structureCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }

function figureSpec(): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: aedarCell, y: structureCell },
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
  }
}

function cahierAvecFigure(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'cahier-figure',
    title: 'Cahier figure',
    pages: [{
      id: 'page-figure',
      title: 'Une page',
      rangees: [{
        id: 'rangee-1',
        colonnes: [{ blocs: [{ kind: 'figure', id: 'figure-1', figure: figureSpec() }] }],
      }],
    }],
  }
}

function fakeApi() {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url)
    if (path === '/api/resources') return nativeCatalogueResponse()
    if (path === '/api/resources/read-batch') {
      const body = JSON.parse(String(init?.body)) as BatchBody
      const results = body.items.map((item) => {
        const level = item.target.type as 'commune'
        const data = item.resource === 'aedar_territorial_aggregate'
          ? aedarCohort(item.resource, level, [['22001', 12], ['22002', 21], ['29001', 7]])
          : observationCohort(item.resource, level, [
            ['22001', 5.1], ['22002', 6.2], ['29001', null], ['29002', null],
          ])
        return { id: item.id, resource: item.resource, status: 'available', data }
      })
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results }), { status: 200 })
    }
    throw new Error(`Unexpected fetch ${path}`)
  })
}

async function monter() {
  createDeviceCahierStore(window.localStorage).save(cahierAvecFigure())
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/atelier')
  await router.isReady()
  const Hote = defineComponent({
    setup() {
      provide(TERRITORY_REFERENCE_CHARGER_KEY, async () => atelierReferenceFixture)
      return () => h(AtelierView)
    },
  })
  const wrapper = mount(Hote, { global: { plugins: [router] } })
  await flushPromises()
  await wrapper.vm.$nextTick()
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
  window.localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('Atelier — une Figure dans le Cahier', () => {
  it('rend la Figure avec son titre, ses axes, sa légende et ses sources', async () => {
    const fetchMock = fakeApi()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()

    expect(wrapper.find('.cahier-figure').exists()).toBe(true)
    expect(wrapper.get('.cahier-figure__titre-texte').text()).toContain('Structure par âge')
    expect(wrapper.text()).toContain('65 à 79 ans · F (%)')
    expect(wrapper.get('.cahier-figure-legend').text()).toBe('Communes')
    expect(wrapper.get('.cahier-figure__sources').text()).toContain('INSEE — Recensement')
    expect(wrapper.findAll('.cahier-scatter-points circle')).toHaveLength(2)
    expect(wrapper.get('.cahier-figure__nontracees-bouton').text()).toBe('2 territoires non tracés')
    wrapper.unmount()
  })

  it('verse les sources de la Figure sur la page Sources du Cahier', async () => {
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = await monter()

    const entreeSources = wrapper.findAll('.cahier-spine a').find((lien) => lien.text().includes('Sources'))
    expect(entreeSources).toBeDefined()
    await entreeSources!.trigger('click')
    await flushPromises()

    const liste = wrapper.get('.atelier-sources__liste')
    expect(liste.text()).toContain('INSEE — Recensement (2023)')
    expect(liste.text()).toContain('Accès aux équipements depuis les adresses résidentielles — Bretagne')
    wrapper.unmount()
  })

  it('ne lit pas une Figure par un deuxième client : un seul lot pour deux Cellules', async () => {
    const fetchMock = fakeApi()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()

    const batches = fetchMock.mock.calls.filter(([url]) => String(url) === '/api/resources/read-batch')
    expect(batches).toHaveLength(1)
    const body = JSON.parse(String((batches[0]![1] as RequestInit).body)) as BatchBody
    expect(body.items).toHaveLength(2)
    wrapper.unmount()
  })
})
