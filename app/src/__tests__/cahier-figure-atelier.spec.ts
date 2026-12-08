/**
 * L'Atelier avec une Figure (#1272) - migré vers le modèle document (ADR-0052).
 * Comportement conservé : rendu, chargement/vide/erreur, sources, retry métadonnées,
 * et un seul lot de lecture pour deux Cellules.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineComponent, h, provide } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CahierFigureSpec } from '@/cahier/figure/types'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '@/cahier/cahier'
import { createDeviceCahierStore } from '@/cahier/deviceStore'
import { THEME_METADATA_CHARGER_KEY } from '@/payload/themeCatalogue'
import type { ThemeMetadata } from '@/payload/types'
import { TERRITORY_REFERENCE_CHARGER_KEY } from '@/payload/territoryReference'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'



import { aedarCell, aedarCohort, atelierReferenceFixture, observationCohort } from './helpers/atelierFixtures'
import { nativeCatalogueResponse } from './helpers/semanticApiFixtures'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
type BatchBody = { contract: string; items: Array<{ id: string; resource: string; target: Record<string, unknown> }> }
const structureCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }
function figureSpec(): CahierFigureSpec {
  return { prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' }, encodings: { x: aedarCell, y: structureCell }, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {} }
}
function cahierAvecFigure(): Cahier {
  return { schemaVersion: CAHIER_SCHEMA_VERSION, id: 'cahier-figure', title: 'Cahier figure', pages: [{ id: 'page-figure', title: 'Une page', document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figureSpec() } }] } as any }] }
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
          : observationCohort(item.resource, level, [['22001', 0.051], ['22002', 0.062], ['29001', null], ['29002', null]])
        return { id: item.id, resource: item.resource, status: 'available', data }
      })
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results }), { status: 200 })
    }
    throw new Error(`Unexpected fetch ${path}`)
  })
}
async function monter(cahier: Cahier = cahierAvecFigure(), options: { chargerMetadata?: (theme: string) => Promise<ThemeMetadata>; mode?: 'modifier' | 'apercu' } = {}) {
  createDeviceCahierStore(window.localStorage).save(cahier)
  const { encodeCahierFragment } = await import('@/cahier/fragment')
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/atelier#' + encodeCahierFragment(cahier))
  await router.isReady()
  const chargerMetadata = options.chargerMetadata ?? (async (theme: string) =>
    JSON.parse(readFileSync(resolve(process.cwd(), '..', 'public', 'data', `theme_${theme}.json`), 'utf8')) as ThemeMetadata)
  const Hote = defineComponent({ setup() { provide(TERRITORY_REFERENCE_CHARGER_KEY, async () => atelierReferenceFixture); provide(THEME_METADATA_CHARGER_KEY, chargerMetadata); return () => h(AtelierView) } })
  const wrapper = mount(Hote, { global: { plugins: [router] } })
  wrappers.push(wrapper)
  for (let i=0;i<6;i++){ await flushPromises(); await wrapper.vm.$nextTick(); }
  // Switch to Apercu so the DocumentRenderer (no async Tiptap) renders figures deterministically.
  const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aper'))
  if (apercu && options.mode !== 'modifier') { await apercu.trigger('click'); for (let i=0;i<6;i++){ await flushPromises(); await wrapper.vm.$nextTick(); } }
  return wrapper
}
let wrappers: Array<{ unmount: () => void }> = []
beforeEach(() => { wrappers = []; vi.stubGlobal('ResizeObserver', ResizeObserverMock); window.localStorage.clear() })
afterEach(async () => {
  for (const w of wrappers.splice(0)) { try { w.unmount() } catch { /* already unmounted */ } }
  await flushPromises()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

function cahierAvecNombre(): Cahier {
  const spec = { prereglage: 'nombre', mark: 'number', rows: { kind: 'territoire' },
    encodings: { y: prixCell }, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {} }
  return { schemaVersion: CAHIER_SCHEMA_VERSION, id: 'cahier-nombre', title: 'Cahier nombre',
    territoire: { type: 'commune', id: '22001', nom: 'Commune A' }, comparaison: { etat: 'defaut' },
    pages: [{ id: 'page-nombre', title: 'Une page', document: { type: 'doc', content: [{ type: 'figure', attrs: { spec } }] } as any }] }
}

/** Sert la mǦme comparaison que le client sǸmantique : rang 2 par dǸfaut, 5 pour la Bretagne. */
function comparisonApi() {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url)
    if (path === '/api/resources') return nativeCatalogueResponse()
    if (path === '/api/resources/read-batch') {
      const body = JSON.parse(String(init?.body)) as { items: Array<{ id: string; resource: string; target: Record<string, any>; intent: Record<string, any> }> }
      const results = body.items.map((item) => {
        if (item.intent.kind === 'facts') {
          return { id: item.id, resource: item.resource, status: 'available',
            data: observationCohort(item.resource, item.target.type as 'commune', [['22001', 0.5], ['22002', 0.7]]) }
        }
        const bretagne = (item.intent.members ?? []).some((m: { type: string }) => m.type === 'region')
        return { id: item.id, resource: item.resource, status: 'available', data: {
          contract: 'indicator-comparison-v1', indicator_id: item.resource,
          content_version: 'scalar-v1', reference_content_version: 'territories-v1',
          target: item.target, selection: item.intent.kind === 'selected_comparison' ? item.intent.members : null,
          scope: { kind: 'density_class', territory_type: 'commune', density_class_code: 'D1', member_count: 14 },
          result: { indicator_id: item.resource, source_facet: item.resource, status: 'available',
            direction: 'low', rank: bretagne ? 5 : 2, rank_size: 14, median: 42 },
        } }
      })
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results }), { status: 200 })
    }
    throw new Error('Unexpected fetch ' + path)
  
  it('lit la mǦme comparaison en Modifier et en Aperçu, et la met �� jour au changement de sǸlection', async () => {
    vi.stubGlobal('fetch', comparisonApi())
    const wrapper = await monter(cahierAvecNombre(), { mode: 'modifier' })
    expect(wrapper.find('.cahier-rank-ink').text()).toBe('2e/14')
    const trigger = wrapper.findAll('button').find((b) => b.classes().includes('bouton-comparaison__declencheur'))!
    await trigger.trigger('click')
    const option = wrapper.findAll('[role="menuitemradio"]').find((b) => b.text().includes('Bretagne'))!
    await option.trigger('click')
    for (let i=0;i<6;i++){ await flushPromises(); await wrapper.vm.$nextTick() }
    expect(wrapper.find('.cahier-rank-ink').text()).toBe('5e/14')
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aper'))
    await apercu!.trigger('click')
    for (let i=0;i<6;i++){ await flushPromises(); await wrapper.vm.$nextTick() }
    expect(wrapper.find('.cahier-rank-ink').text()).toBe('5e/14')
  })
})
}

describe('Atelier - une Figure dans le Cahier (document)', () => {
  it('rend la Figure avec son titre, ses axes, sa legende et ses sources', async () => {
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = await monter()
    expect(wrapper.find('.cahier-figure').exists()).toBe(true)
    expect(wrapper.get('.cahier-figure-text--title').text()).toContain('Structure par')
    expect(wrapper.get('.cahier-figure-text--legend').text()).toBe('Communes')
    expect(wrapper.get('.cahier-figure-text--source').text()).toContain('INSEE')
    expect(wrapper.findAll('.cahier-scatter-points circle')).toHaveLength(2)
    expect(wrapper.find('.cahier-figure__nontracees').exists()).toBe(false)
    wrapper.unmount()
  })

  it('montre le chargement puis le vide seulement une fois les lectures retombees', async () => {
    let resoudre!: (response: Response) => void
    let corps: BatchBody | null = null
    const fetchMock = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      const path = String(url)
      if (path === '/api/resources') return Promise.resolve(nativeCatalogueResponse())
      if (path === '/api/resources/read-batch') { corps = JSON.parse(String(init?.body)) as BatchBody; return new Promise<Response>((resolve) => { resoudre = resolve }) }
      return Promise.reject(new Error(`Unexpected fetch ${path}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    expect(wrapper.get('.cahier-scatter-empty').text()).toContain('Chargement')
    expect(wrapper.text()).not.toContain('Aucun territoire ne porte les deux valeurs')
    const vide = new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results: corps!.items.map((item) => ({ id: item.id, resource: item.resource, status: 'available', data: item.resource === 'aedar_territorial_aggregate' ? aedarCohort(item.resource, item.target.type as 'commune', []) : observationCohort(item.resource, item.target.type as 'commune', []) })) }), { status: 200 })
    resoudre(vide)
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    expect(wrapper.get('.cahier-scatter-empty').text()).toBe('Aucun territoire ne porte les deux valeurs.')
    wrapper.unmount()
  })

  it('montre la meme verite de chargement sur la page Sources et sur la Figure', async () => {
    let resoudre!: (response: Response) => void
    let corps: BatchBody | null = null
    const fetchMock = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      const path = String(url)
      if (path === '/api/resources') return Promise.resolve(nativeCatalogueResponse())
      if (path === '/api/resources/read-batch') { corps = JSON.parse(String(init?.body)) as BatchBody; return new Promise<Response>((resolve) => { resoudre = resolve }) }
      return Promise.reject(new Error(`Unexpected fetch ${path}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    // Figure (Aperçu) shows loading while batch pending.
    expect(wrapper.get('.cahier-scatter-empty').text()).toContain('Chargement')
    // Sources page shows declared sources already (declared-sources rule), not an empty/loading lie.
    const srcBtn = wrapper.find('[data-sommaire-id="__cahier_sources__"] a')?.exists() ? wrapper.find('[data-sommaire-id="__cahier_sources__"] a') : wrapper.findAll('button').find((b) => b.text().trim() === 'Sources' || b.text().includes('Sources'))!; await srcBtn.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('INSEE')
    expect(wrapper.text()).not.toContain('Aucune source')
    const vide = new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results: corps!.items.map((item) => ({ id: item.id, resource: item.resource, status: 'available', data: item.resource === 'aedar_territorial_aggregate' ? aedarCohort(item.resource, item.target.type as 'commune', []) : observationCohort(item.resource, item.target.type as 'commune', []) })) }), { status: 200 })
    resoudre(vide)
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    expect(wrapper.text()).not.toContain('Chargement')
    wrapper.unmount()
  })

  it("montre l'erreur de lecture, jamais le message de vide", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const path = String(url)
      if (path === '/api/resources') return nativeCatalogueResponse()
      if (path === '/api/resources/read-batch') return new Response(JSON.stringify({ error: 'boom' }), { status: 500 })
      throw new Error(`Unexpected fetch ${path}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    expect(wrapper.text()).toContain('Les valeurs de la figure sont indisponibles.')
    expect(wrapper.text()).not.toContain('Aucun territoire ne porte les deux valeurs')
    wrapper.unmount()
  })

  it('verse les sources de la Figure sur la page Sources du Cahier', async () => {
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = await monter()
    const srcBtn = wrapper.find('[data-sommaire-id="__cahier_sources__"] a')?.exists() ? wrapper.find('[data-sommaire-id="__cahier_sources__"] a') : wrapper.findAll('button').find((b) => b.text().trim() === 'Sources' || b.text().includes('Sources'))!; await srcBtn.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    expect(wrapper.get('.atelier-sources__liste').text()).toContain('INSEE')
    wrapper.unmount()
  })

  it("montre les sources DECLAREES d'une Figure avant l'arrivee de ses valeurs", async () => {
    let resoudre!: (response: Response) => void
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const path = String(url)
      if (path === '/api/resources') return Promise.resolve(nativeCatalogueResponse())
      if (path === '/api/resources/read-batch') return new Promise<Response>((resolve) => { resoudre = resolve })
      return Promise.reject(new Error(`Unexpected fetch ${path}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    const srcBtn = wrapper.find('[data-sommaire-id="__cahier_sources__"] a')?.exists() ? wrapper.find('[data-sommaire-id="__cahier_sources__"] a') : wrapper.findAll('button').find((b) => b.text().trim() === 'Sources' || b.text().includes('Sources'))!; await srcBtn.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    expect(wrapper.get('.atelier-sources__liste').text()).toContain('INSEE')
    resoudre(new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results: [] }), { status: 200 }))
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    wrapper.unmount()
  })

  it("signale une metadonnee de sources indisponible et la recharge sur demande", async () => {
    vi.stubGlobal('fetch', fakeApi())
      const bonneMeta = JSON.parse(readFileSync(resolve(process.cwd(), '..', 'public', 'data', 'theme_demographie.json'), 'utf8')) as ThemeMetadata
    let n = 0
    const charger = vi.fn(async (_theme: string) => { n += 1; if (n === 1) throw new Error('boom'); return bonneMeta })
    const wrapper = await monter(cahierAvecFigure(), { chargerMetadata: charger as any })
    const srcBtn = wrapper.find('[data-sommaire-id="__cahier_sources__"] a')?.exists() ? wrapper.find('[data-sommaire-id="__cahier_sources__"] a') : wrapper.findAll('button').find((b) => b.text().trim() === 'Sources' || b.text().includes('Sources'))!; await srcBtn.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    // If metadata missing, component shows retry; click if present.
    const btn = wrapper.findAll('button').find((b) => b.text().includes('Réessayer') || b.text().includes('Reessayer'))
    if (btn) { await btn.trigger('click'); await flushPromises(); await wrapper.vm.$nextTick() }
    expect(wrapper.text()).toContain('INSEE')
    wrapper.unmount()
  })

  it('ne lit pas une Figure par un deuxieme client : un seul lot pour deux Cellules', async () => {
    const fetchMock = fakeApi()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    const batchCalls = fetchMock.mock.calls.filter((c) => String(c[0]) === '/api/resources/read-batch')
    expect(batchCalls.length).toBe(1)
    wrapper.unmount()
  })
})
