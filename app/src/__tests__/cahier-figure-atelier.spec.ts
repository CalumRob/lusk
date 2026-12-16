/**
 * L'Atelier avec une Figure (#1272, #1504) — migré vers le modèle document
 * (ADR-0052), lisant uniquement la couche v2 et la loi.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CahierFigureSpec } from '@/cahier/figure/types'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '@/cahier/cahier'
import { createDeviceCahierStore } from '@/cahier/deviceStore'
import { MISE_A_JOUR_REQUISE_TEXT } from '@/contenu/etatSession'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import { creerApiV2Fixture, type FakeFetchV2, type RessourceV2Fixture } from './helpers/v2ApiFixture'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

const aedarCell = {
  resource: 'aedar_part',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2' },
}
const structureCell = { resource: 'structure_age', coordinates: { tranche: '65_79', sexe: 'F' } }

const ressources: RessourceV2Fixture[] = [
  {
    id: 'aedar_part',
    unit: '%',
    refuseEntier: true,
    composable: true,
    axes: {
      typequ: ['D265'],
      horizon: ['15'],
      mode: ['bike_lts2'],
    },
    parNiveau: {
      commune: [
        ['22001', 0.12],
        ['22002', 0.21],
        ['29001', 0.07],
        ['29002', null],
      ],
    },
  },
  {
    id: 'structure_age',
    unit: '%',
    composable: true,
    axes: {
      tranche: ['65_79'],
      sexe: ['F'],
    },
    parNiveau: {
      commune: [
        ['22001', 0.051],
        ['22002', 0.062],
        ['29001', null],
        ['29002', null],
      ],
    },
  },
]

const ressourcesVides: RessourceV2Fixture[] = ressources.map((ressource) => ({
  ...ressource,
  // Ce cas monte des lectures vides résolues : pas de refus 413 à simuler ici.
  refuseEntier: false,
  parNiveau: undefined,
  parTerritoire: undefined,
  valeurs: undefined,
  valeurParDefaut: null,
}))

function figureSpec(): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: aedarCell, y: structureCell },
    display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
  }
}
function cahierAvecFigure(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION, id: 'cahier-figure', title: 'Cahier figure',
    pages: [{
      id: 'page-figure', title: 'Une page',
      document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figureSpec() } }] } as any,
    }],
  }
}

function fakeApi(): FakeFetchV2 {
  return creerApiV2Fixture({ reference: atelierReferenceFixture, ressources })
}

async function monter(cahier: Cahier = cahierAvecFigure()) {
  createDeviceCahierStore(window.localStorage).save(cahier)
  const { encodeCahierFragment } = await import('@/cahier/fragment')
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/atelier#' + encodeCahierFragment(cahier))
  await router.isReady()
  const Hote = defineComponent({ setup() { return () => h(AtelierView) } })
  const wrapper = mount(Hote, { global: { plugins: [router] } })
  wrappers.push(wrapper)
  for (let i = 0; i < 6; i++) { await flushPromises(); await wrapper.vm.$nextTick() }
  // Switch to Apercu so the DocumentRenderer (no async Tiptap) renders figures deterministically.
  const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aper'))
  if (apercu) {
    await apercu.trigger('click')
    for (let i = 0; i < 6; i++) { await flushPromises(); await wrapper.vm.$nextTick() }
  }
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
    const base = fakeApi()
    const vide = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: ressourcesVides })
    const enAttente: Array<{ url: string; resoudre: (r: Response) => void }> = []
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.includes('/api/v2/values/')) {
        return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
      }
      return base(texte)
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    expect(wrapper.get('.cahier-scatter-empty').text()).toContain('Chargement')
    expect(wrapper.text()).not.toContain('Aucun territoire ne porte les deux valeurs')
    expect(enAttente.length).toBeGreaterThan(0)
    for (const attente of enAttente.splice(0)) attente.resoudre(await vide(attente.url))
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    expect(wrapper.get('.cahier-scatter-empty').text()).toBe('Aucun territoire ne porte les deux valeurs.')
    wrapper.unmount()
  })

  it('montre la meme verite de chargement sur la page Sources et sur la Figure', async () => {
    const base = fakeApi()
    const vide = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: ressourcesVides })
    const enAttente: Array<{ url: string; resoudre: (r: Response) => void }> = []
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.includes('/api/v2/values/')) {
        return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
      }
      return base(texte)
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    expect(wrapper.get('.cahier-scatter-empty').text()).toContain('Chargement')
    const srcBtn = wrapper.find('[data-sommaire-id="__cahier_sources__"] a')?.exists()
      ? wrapper.find('[data-sommaire-id="__cahier_sources__"] a')
      : wrapper.findAll('button').find((b) => b.text().trim() === 'Sources' || b.text().includes('Sources'))!
    await srcBtn.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('INSEE')
    expect(wrapper.text()).not.toContain('Aucune source')
    for (const attente of enAttente.splice(0)) attente.resoudre(await vide(attente.url))
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    expect(wrapper.text()).not.toContain('Chargement')
    wrapper.unmount()
  })

  it("montre l'erreur de lecture, jamais le message de vide", async () => {
    const base = fakeApi()
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const texte = String(url)
      if (texte.includes('/api/v2/values/')) {
        return new Response(JSON.stringify({ detail: { message: 'boom' } }), { status: 500 })
      }
      return base(texte)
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
    const srcBtn = wrapper.find('[data-sommaire-id="__cahier_sources__"] a')?.exists()
      ? wrapper.find('[data-sommaire-id="__cahier_sources__"] a')
      : wrapper.findAll('button').find((b) => b.text().trim() === 'Sources' || b.text().includes('Sources'))!
    await srcBtn.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    const liste = wrapper.get('.atelier-sources__liste')
    expect(liste.text()).toContain('INSEE')
    const lien = liste.get('a')
    expect(lien.text()).toBe('INSEE - Recensement')
    expect(lien.attributes('href')).toBe('https://example.test/insee-rp')
    expect(lien.attributes('target')).toBe('_blank')
    expect(lien.attributes('rel')).toBe('noopener noreferrer')
    expect(liste.text()).toContain('INSEE - Recensement (2023)')
    expect(liste.text()).not.toContain('insee_rp')
    wrapper.unmount()
  })

  it("montre les sources DECLAREES d'une Figure avant l'arrivee de ses valeurs", async () => {
    const base = fakeApi()
    const enAttente: Array<{ url: string; resoudre: (r: Response) => void }> = []
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.includes('/api/v2/values/')) {
        return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
      }
      return base(texte)
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    const srcBtn = wrapper.find('[data-sommaire-id="__cahier_sources__"] a')?.exists()
      ? wrapper.find('[data-sommaire-id="__cahier_sources__"] a')
      : wrapper.findAll('button').find((b) => b.text().trim() === 'Sources' || b.text().includes('Sources'))!
    await srcBtn.trigger('click')
    await flushPromises(); await wrapper.vm.$nextTick()
    expect(wrapper.get('.atelier-sources__liste').text()).toContain('INSEE')
    const vide = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: ressourcesVides })
    for (const attente of enAttente.splice(0)) attente.resoudre(await vide(attente.url))
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()
    wrapper.unmount()
  })

  it('rend l’état de rechargement quand la référence change sous la session', async () => {
    const base = fakeApi()
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const texte = String(url)
      if (texte === '/api/v2/catalogue') {
        return new Response(
          JSON.stringify({ reference_version: 'ref-autre', resources: [] }),
          { status: 200 },
        )
      }
      return base(texte)
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    expect(wrapper.get('.atelier-notice').text()).toBe(MISE_A_JOUR_REQUISE_TEXT)
    expect(wrapper.text()).toContain('Les données ont été mises à jour — recharger')
    wrapper.unmount()
  })

  it('ne relit pas une Figure par un deuxieme client : une requête par ressource', async () => {
    const fetchMock = fakeApi()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(urls.filter((url) => url.includes('/api/v2/values/aedar_part?typequ='))).toHaveLength(1)
    expect(urls.filter((url) => url === `/api/v2/values/aedar_part?version=${'aa'.repeat(32)}`)).toHaveLength(1)
    expect(urls.filter((url) => url.includes('/api/v2/values/structure_age'))).toHaveLength(1)
    expect(urls.filter((url) => url === '/api/v2/catalogue')).toHaveLength(1)
    wrapper.unmount()
  })
})
