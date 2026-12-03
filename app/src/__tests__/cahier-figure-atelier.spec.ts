/**
 * L'Atelier avec une Figure (#1272) : elle se lit par le client partagé, se
 * trace avec ses parties communes, compte ses « non tracés » et verse ses
 * sources sur la page Sources du Cahier.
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
        alignement: 'haut',
        colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'figure-1', figure: figureSpec() }] }],
      }],
    }],
  }
}

/** A Figure whose only Cellule declares no source (AEDAR): the Sources page stays empty. */
function cahierAedarSeul(): Cahier {
  const cahier = cahierAvecFigure()
  const page = cahier.pages[0]!
  const rangee = page.rangees[0]!
  const colonne = rangee.colonnes[0]!
  const bloc = colonne.blocs[0] as { kind: 'figure'; id: string; figure: CahierFigureSpec }
  return {
    ...cahier,
    pages: [{
      ...page,
      rangees: [{
        ...rangee,
        colonnes: [{
          ...colonne,
          blocs: [{ ...bloc, figure: { ...bloc.figure, encodings: { x: aedarCell, y: aedarCell } } }],
        }],
      }],
    }],
  }
}

function cahierDeuxColonnes(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'cahier-colonnes',
    title: 'Cahier colonnes',
    pages: [{
      id: 'page-figure',
      title: 'Une page',
      rangees: [{
        id: 'rangee-1',
        alignement: 'haut',
        colonnes: [
          { poids: 1, blocs: [{ kind: 'text', id: 'texte-1', markdown: 'Un' }] },
          { poids: 1, blocs: [{ kind: 'text', id: 'texte-2', markdown: 'Deux' }] },
        ],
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
            ['22001', 0.051], ['22002', 0.062], ['29001', null], ['29002', null],
          ])
        return { id: item.id, resource: item.resource, status: 'available', data }
      })
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results }), { status: 200 })
    }
    throw new Error(`Unexpected fetch ${path}`)
  })
}

async function monter(
  cahier: Cahier = cahierAvecFigure(),
  options: { chargerMetadata?: (theme: string) => Promise<ThemeMetadata> } = {},
) {
  createDeviceCahierStore(window.localStorage).save(cahier)
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/atelier')
  await router.isReady()
  const chargerMetadata = options.chargerMetadata ?? (async (theme: string) =>
    JSON.parse(readFileSync(resolve(process.cwd(), '..', 'public', 'data', `theme_${theme}.json`), 'utf8')) as ThemeMetadata)
  const Hote = defineComponent({
    setup() {
      provide(TERRITORY_REFERENCE_CHARGER_KEY, async () => atelierReferenceFixture)
      provide(THEME_METADATA_CHARGER_KEY, chargerMetadata)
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
    const yTitle = wrapper.get('.cahier-figure-axis-title--y')
    expect(yTitle.findAll('.cahier-figure-axis-title__line').map((line) => line.text()).join(' '))
      .toContain('65 à 79 ans · Femmes (%)')
    expect(wrapper.get('.cahier-figure-legend').text()).toBe('Communes')
    expect(wrapper.get('.cahier-figure__sources').text()).toContain('INSEE — Recensement')
    expect(wrapper.findAll('.cahier-scatter-points circle')).toHaveLength(2)
    expect(wrapper.find('.cahier-figure__nontracees').exists()).toBe(false)
    expect(wrapper.find('.cahier-scatter-plot .cahier-scatter-tools .cahier-figure__reglages-bouton').exists()).toBe(true)
    wrapper.unmount()
  })

  it('montre le chargement puis le vide seulement une fois les lectures retombées', async () => {
    let resoudre!: (response: Response) => void
    let corps: BatchBody | null = null
    const fetchMock = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      const path = String(url)
      if (path === '/api/resources') return Promise.resolve(nativeCatalogueResponse())
      if (path === '/api/resources/read-batch') {
        corps = JSON.parse(String(init?.body)) as BatchBody
        return new Promise<Response>((resolve) => { resoudre = resolve })
      }
      return Promise.reject(new Error(`Unexpected fetch ${path}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()

    // Le tracé n'a encore rien reçu : aucun message de vide, seulement l'attente.
    expect(wrapper.get('.cahier-scatter-empty').text()).toBe('Chargement des valeurs…')
    expect(wrapper.text()).not.toContain('Aucun territoire ne porte les deux valeurs')

    // Les lectures reviennent, vides : le message honnête apparaît alors.
    const vide = new Response(JSON.stringify({
      contract: 'semantic-read-batch-v2',
      results: corps!.items.map((item) => ({
        id: item.id,
        resource: item.resource,
        status: 'available',
        data: item.resource === 'aedar_territorial_aggregate'
          ? aedarCohort(item.resource, item.target.type as 'commune', [])
          : observationCohort(item.resource, item.target.type as 'commune', []),
      })),
    }), { status: 200 })
    resoudre(vide)
    await flushPromises()
    await wrapper.vm.$nextTick()
    await flushPromises()

    expect(wrapper.get('.cahier-scatter-empty').text()).toBe('Aucun territoire ne porte les deux valeurs.')
    wrapper.unmount()
  })

  it('montre la même vérité de chargement sur la page Sources et sur la Figure', async () => {
    let resoudre!: (response: Response) => void
    let corps: BatchBody | null = null
    const fetchMock = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      const path = String(url)
      if (path === '/api/resources') return Promise.resolve(nativeCatalogueResponse())
      if (path === '/api/resources/read-batch') {
        corps = JSON.parse(String(init?.body)) as BatchBody
        return new Promise<Response>((resolve) => { resoudre = resolve })
      }
      return Promise.reject(new Error(`Unexpected fetch ${path}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter(cahierAedarSeul())

    expect(wrapper.get('.cahier-scatter-empty').text()).toBe('Chargement des valeurs…')
    const entreeSources = wrapper.findAll('.cahier-spine a').find((lien) => lien.text().includes('Sources'))
    await entreeSources!.trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
    expect(wrapper.get('.atelier-sources__vide').text()).toBe('Chargement des sources…')

    resoudre(new Response(JSON.stringify({
      contract: 'semantic-read-batch-v2',
      results: corps!.items.map((item) => ({
        id: item.id,
        resource: item.resource,
        status: 'available',
        data: item.resource === 'aedar_territorial_aggregate'
          ? aedarCohort(item.resource, item.target.type as 'commune', [])
          : observationCohort(item.resource, item.target.type as 'commune', []),
      })),
    }), { status: 200 }))
    await flushPromises()
    await wrapper.vm.$nextTick()
    await flushPromises()
    expect(wrapper.get('.atelier-sources__vide').text()).toContain('Les sources apparaîtront')
    wrapper.unmount()
  })

  it('montre l’erreur de lecture, jamais le message de vide', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const path = String(url)
      if (path === '/api/resources') return nativeCatalogueResponse()
      if (path === '/api/resources/read-batch') return new Response('indisponible', { status: 503 })
      throw new Error(`Unexpected fetch ${path}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()

    const etat = wrapper.get('.cahier-scatter-empty')
    expect(etat.attributes('role')).toBe('alert')
    expect(etat.text()).toContain('Les valeurs publiées sont indisponibles')
    expect(wrapper.text()).not.toContain('Aucun territoire ne porte les deux valeurs')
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

  it('montre les sources DÉCLARÉES d’une Figure avant l’arrivée de ses valeurs', async () => {
    // The Cellule read never settles: only the declarations can feed the list.
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const path = String(url)
      if (path === '/api/resources') return nativeCatalogueResponse()
      if (path === '/api/resources/read-batch') return new Promise<Response>(() => {})
      throw new Error(`Unexpected fetch ${path}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter()

    const entreeSources = wrapper.findAll('.cahier-spine a').find((lien) => lien.text().includes('Sources'))
    await entreeSources!.trigger('click')
    await flushPromises()

    const liste = wrapper.get('.atelier-sources__liste')
    expect(liste.text()).toContain('INSEE (2023)')
    wrapper.unmount()
  })

  it('signale une métadonnée de sources indisponible et la recharge sur demande', async () => {
    let indisponible = true
    const chargerMetadata = async (theme: string): Promise<ThemeMetadata> => {
      if (theme === 'demographie' && indisponible) throw new Error('metadata indisponible')
      return JSON.parse(readFileSync(resolve(process.cwd(), '..', 'public', 'data', `theme_${theme}.json`), 'utf8')) as ThemeMetadata
    }
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = await monter(cahierAvecFigure(), { chargerMetadata })

    const entreeSources = wrapper.findAll('.cahier-spine a').find((lien) => lien.text().includes('Sources'))
    await entreeSources!.trigger('click')
    await flushPromises()

    const alerte = wrapper.get('.atelier-sources [role="alert"]')
    expect(alerte.text()).toContain('Les sources déclarées de ce cahier ne sont pas disponibles.')
    indisponible = false
    await alerte.get('button').trigger('click')
    await flushPromises()
    await flushPromises()

    expect(wrapper.get('.atelier-sources__liste').text()).toContain('INSEE (2023)')
    wrapper.unmount()
  })

  it('ajoute un texte puis une figure dans la dernière colonne, avec les mêmes actions de Bloc', async () => {
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = await monter(cahierDeuxColonnes())

    await wrapper.get('.atelier-ajouter-texte').trigger('click')
    await wrapper.get('.atelier-ajouter-figure').trigger('click')
    await flushPromises()
    await wrapper.get('.prereglage').trigger('click')
    await wrapper.get('#figure-x-q').setValue('médecin vélo 15')
    await wrapper.findAll('#figure-x-list .resultat')[0]!.trigger('click')
    await wrapper.get('#figure-y-q').setValue('65-79 femmes')
    await wrapper.findAll('#figure-y-list .resultat')[0]!.trigger('click')
    await wrapper.get('.constructeur-figure__ajouter').trigger('click')
    await flushPromises()

    const colonnes = wrapper.findAll('.atelier-page .atelier-colonne')
    expect(colonnes).toHaveLength(2)
    expect(colonnes[0]!.findAll('.cahier-figure')).toHaveLength(0)
    expect(colonnes[1]!.findAll('.cahier-figure')).toHaveLength(1)
    expect(colonnes[1]!.findAll('.cahier-figure .atelier-bloc__actions')).toHaveLength(1)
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
