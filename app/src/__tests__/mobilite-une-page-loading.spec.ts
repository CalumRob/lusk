import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import TerritoireView from '@/views/TerritoireView.vue'
import { chargerMetadonneesTheme, THEME_METADATA_CHARGER_KEY } from '@/payload/themeCatalogue'
import { routes } from '@/router'
import { nativeBatchResponse, nativeCatalogueResponse, nativeReadFixture } from './helpers/semanticApiFixtures'

/**
 * #1286 — Loading follows the selected Page through `useCahierLoading`
 * (#986/#1012 unchanged): requested Page critical first, at most the immediate
 * next Page warmed, unrelated Pages idle. Asserted end-to-end with a fake client.
 */

const PAGE_TWO_RESOURCES = [
  'reseaux', 'reseaux_par_habitant', 'surface_reseaux_routiers', 'places_stationnement_velo_1000',
  'places_stationnement_voiture_1000', 'stationnement_velo_par_voiture', 'offre_cyclable',
  'voitures_menage', 'bornes_recharge', 'bornes_ev_par_station_service', 'bornes_recharge_1000',
  'stations_service', 'stations_service_1000',
]
// Indicators only the page-3 chapter may request.
const PAGE_THREE_RESOURCES = ['offre_tc', 'raccordement_tc', 'raccordement_courbe', 'raccordement_reference']
// Indicators only page 1's AEDAR chapter reads.
const PAGE_ONE_ONLY = ['aedar_territorial_aggregate', 'aedar_territory_summary']

function lireDonnee(relatif: string): string { return readFileSync(resolve(process.cwd(), '..', 'public', 'data', relatif), 'utf8') }

function createFakeClient() {
  const posts: Array<{ resources: string[] }> = []
  const transport = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = init?.body ? JSON.parse(String(init.body)) as { items?: Array<Record<string, any>> } : {}
    const items = body.items ?? []
    if (url === '/data/territoires.json') return new Response(lireDonnee('territoires.json'), { status: 200 })
    if (url.startsWith('/data/theme_') && url.endsWith('.json')) return new Response(lireDonnee(url.slice('/data/'.length)), { status: 200 })
    if (url === '/api/resources') return nativeCatalogueResponse()
    if (url === '/api/resources/read-batch') {
      posts.push({ resources: items.map((item) => String(item.resource)) })
      return nativeBatchResponse(items, (item, resource) => nativeReadFixture(item, resource, { syntheticProfileComparisons: true }))
    }
    return new Response('', { status: 404 })
  })
  return { transport, posts }
}

async function monterFiche(chemin: string, transport: ReturnType<typeof createFakeClient>['transport']) {
  vi.stubGlobal('fetch', transport)
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(chemin)
  await router.isReady()
  const wrapper = mount(TerritoireView, {
    global: { plugins: [router], provide: { [THEME_METADATA_CHARGER_KEY]: chargerMetadonneesTheme } },
  })
  return { router, wrapper }
}

/** Poll renders; the fake client settles reads as microtasks, so flush between turns. */
async function attendre(wrapper: ReturnType<typeof mount>, selector: string): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    await flushPromises()
    if (wrapper.find(selector).exists()) return
  }
  throw new Error(`Rendu absent : ${selector}`)
}

afterEach(() => vi.unstubAllGlobals())

const allIn = (resources: string[], set: readonly string[]) => resources.every((resource) => set.includes(resource))

describe('Mobilité Cahier — loading follows the selected Page (#1286)', () => {
  it('requested Page critical first, at most immediate next warmed, unrelated Pages idle', async () => {
    const { transport, posts } = createFakeClient()
    const { router, wrapper } = await monterFiche('/territoire/commune/35238?theme=mobilite', transport)
    const read = () => posts.map((post) => post.resources).flat()

    await attendre(wrapper, '[data-section="aedar-car-overview"]')
    await flushPromises()
    expect(wrapper.find('.mobilite-raccordement-curve__territory').exists()).toBe(false)
    for (const resource of PAGE_THREE_RESOURCES) expect(read().includes(resource), `page 3 idle on page 1: ${resource}`).toBe(false)

    // Select page 3 explicitly: its own critical demand first; unrelated pages idle.
    const before = posts.length
    await router.push({ path: '/territoire/commune/35238', query: { theme: 'mobilite' }, hash: '#p=offre-transports-commun' })
    await attendre(wrapper, '.mobilite-raccordement-curve__territory')
    await flushPromises()

    const since = posts.slice(before)
    expect(since[0]!.resources.some((resource) => PAGE_THREE_RESOURCES.includes(resource)), 'page-3 critical first').toBe(true)
    for (const resource of PAGE_ONE_ONLY) expect(since.flatMap((post) => post.resources).includes(resource), `unrelated ${resource} idle`).toBe(false)
    expect(wrapper.findAll('.cahier-page')).toHaveLength(1)
    expect(wrapper.get('.cahier-page').attributes('id')).toBe('figure-offre-transports-commun')
    wrapper.unmount()
  }, 60000)

  it('after a Page is selected, its critical read is first and the warm of the next comes after it (S4)', async () => {
    const { transport, posts } = createFakeClient()
    const { router, wrapper } = await monterFiche('/territoire/commune/35238?theme=mobilite#p=sources', transport)
    // Sources renders no chapter: nothing is demanded before the reader picks one.
    await flushPromises(); await flushPromises()
    expect(posts).toHaveLength(0)
    expect(wrapper.find('.sources-page').exists()).toBe(true)

    const before = posts.length
    await router.push({ path: '/territoire/commune/35238', query: { theme: 'mobilite' }, hash: '#p=partage-de-lespace-public' })
    await attendre(wrapper, '.mobilite-section--reseaux .mobilite-comparison-bars')
    // Let the immediate-next warm settle too.
    for (let i = 0; i < 200; i += 1) {
      await flushPromises()
      if (posts.slice(before).some((post) => post.resources.some((resource) => PAGE_THREE_RESOURCES.includes(resource)))) break
    }
    await flushPromises()

    const since = posts.slice(before)
    expect(since[0]!.resources.length).toBeGreaterThan(0)
    // The selected Page's critical demand is the first request, page-2 only.
    expect(allIn(since[0]!.resources, PAGE_TWO_RESOURCES), `first read: ${JSON.stringify(since[0]!.resources)}`).toBe(true)
    // The page-3 warm is issued only after the page-2 critical demand.
    const lastPageTwo = since.map((post) => allIn(post.resources, PAGE_TWO_RESOURCES)).lastIndexOf(true)
    const firstPageThree = since.findIndex((post) => post.resources.some((resource) => PAGE_THREE_RESOURCES.includes(resource)))
    expect(firstPageThree, 'page-3 warm issued').toBeGreaterThan(-1)
    expect(firstPageThree).toBeGreaterThan(lastPageTwo)
    // Nothing else runs before the warm: no AEDAR, no unrelated Page.
    expect(since.slice(0, firstPageThree).flatMap((post) => post.resources)
      .some((resource) => PAGE_ONE_ONLY.includes(resource))).toBe(false)
    expect(since.slice(0, firstPageThree).every((post) => allIn(post.resources, PAGE_TWO_RESOURCES))).toBe(true)
    wrapper.unmount()
  }, 60000)

  it('landing on a page-3 in-page anchor demands page 3 first, not page 1 (S1)', async () => {
    const { transport, posts } = createFakeClient()
    const { wrapper } = await monterFiche('/territoire/commune/35238?theme=mobilite#section-couverture-du-territoire', transport)
    await attendre(wrapper, '.mobilite-raccordement-curve__territory')
    await flushPromises()

    // Only page 3 renders, and its read is the very first one.
    expect(wrapper.findAll('.cahier-page')).toHaveLength(1)
    expect(wrapper.get('.cahier-page').attributes('id')).toBe('figure-offre-transports-commun')
    expect(posts.length).toBeGreaterThan(0)
    expect(allIn(posts[0]!.resources, PAGE_THREE_RESOURCES), `first read: ${JSON.stringify(posts[0]!.resources)}`).toBe(true)
    const read = posts.flatMap((post) => post.resources)
    expect(read.some((resource) => PAGE_ONE_ONLY.includes(resource)), 'no AEDAR read').toBe(false)
    expect(read.some((resource) => PAGE_TWO_RESOURCES.includes(resource)), 'no page-2 critical read').toBe(false)
    wrapper.unmount()
  }, 60000)

  it('landing on Sources demands no chapter and no AEDAR read, and a Page afterwards re-activates it (S1/S2)', async () => {
    const { transport, posts } = createFakeClient()
    const { router, wrapper } = await monterFiche('/territoire/commune/35238?theme=mobilite#p=sources', transport)
    await flushPromises(); await flushPromises()
    expect(wrapper.find('.sources-page').exists()).toBe(true)
    expect(wrapper.findAll('.cahier-page')).toHaveLength(0)
    expect(posts).toHaveLength(0)

    // Returning to page 1 re-activates the AEDAR chapter (its state was cleared,
    // not left stale on a Page that is not shown).
    await router.push({ path: '/territoire/commune/35238', query: { theme: 'mobilite' }, hash: '#p=acces-aux-services' })
    await attendre(wrapper, '[data-section="aedar-car-overview"]')
    await flushPromises()
    expect(posts.flatMap((post) => post.resources).some((resource) => PAGE_ONE_ONLY.includes(resource))).toBe(true)
    wrapper.unmount()
  }, 60000)

  it('selecting Sources from page 1 stops the AEDAR chapter instead of keeping it active (S2)', async () => {
    const { transport, posts } = createFakeClient()
    const { router, wrapper } = await monterFiche('/territoire/commune/35238?theme=mobilite', transport)
    await attendre(wrapper, '[data-section="aedar-car-overview"]')
    await flushPromises()
    const aedarBefore = posts.flatMap((post) => post.resources).filter((resource) => resource.startsWith('aedar_')).length
    expect(aedarBefore).toBeGreaterThan(0)

    await router.push({ path: '/territoire/commune/35238', query: { theme: 'mobilite' }, hash: '#p=sources' })
    await flushPromises(); await flushPromises()
    expect(wrapper.find('.sources-page').exists()).toBe(true)
    expect(wrapper.findAll('.cahier-page')).toHaveLength(0)
    // No chapter is displayed and no new AEDAR read is issued for Sources.
    const aedarAfter = posts.flatMap((post) => post.resources).filter((resource) => resource.startsWith('aedar_')).length
    expect(aedarAfter).toBe(aedarBefore)
    wrapper.unmount()
  }, 60000)
})
