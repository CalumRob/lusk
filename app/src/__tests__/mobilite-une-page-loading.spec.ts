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

afterEach(() => vi.unstubAllGlobals())

describe('Mobilité Cahier — loading follows the selected Page (#1286)', () => {
  it('requested Page critical first, at most immediate next warmed, unrelated Pages idle', async () => {
    const { transport, posts } = createFakeClient()
    const { router, wrapper } = await monterFiche('/territoire/commune/35238?theme=mobilite', transport)
    const read = () => posts.map((post) => post.resources).flat()

    // page 1 settles + only its immediate next (page 2) is warmed; page 3 idle.
    for (let i = 0; i < 120; i++) { await flushPromises(); if (wrapper.find('[data-section="aedar-car-overview"]').exists()) break }
    await flushPromises(); await flushPromises()
    expect(wrapper.find('.mobilite-raccordement-curve__territory').exists()).toBe(false)
    for (const resource of PAGE_THREE_RESOURCES) expect(read().includes(resource), `page 3 idle on page 1: ${resource}`).toBe(false)

    // Select page 3 explicitly: its own critical demand first; unrelated pages idle.
    const before = posts.length
    await router.push({ path: '/territoire/commune/35238', query: { theme: 'mobilite' }, hash: '#p=offre-transports-commun' })
    for (let i = 0; i < 120; i++) { await flushPromises(); if (wrapper.find('.mobilite-raccordement-curve__territory').exists()) break }
    await flushPromises(); await flushPromises()

    const since = posts.slice(before).map((post) => post.resources).flat()
    expect(since.some((resource) => PAGE_THREE_RESOURCES.includes(resource)), 'page-3 chapter read').toBe(true)
    // unrelated page-1-only reads are not re-issued for page 3
    for (const resource of PAGE_ONE_ONLY) expect(since.includes(resource), `unrelated ${resource} idle`).toBe(false)
    // only the selected page-3 chapter renders
    expect(wrapper.findAll('.cahier-page')).toHaveLength(1)
    expect(wrapper.get('.cahier-page').attributes('id')).toBe('figure-offre-transports-commun')
    wrapper.unmount()
  }, 60000)
})
