import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'

import { resolveMobiliteThemeContent } from '@/fiche/content/themeContent'
import { SOURCES_LABEL } from '@/cahier/content'
import { territoryFactsFor } from './helpers/territoryFactsFixture'
import type { ThemeContent } from '@/fiche/content/themeContent'
import { histoiresMobiliteFixture, indicateursMobiliteFixture, metadonneesThemesFixtures,
  territoiresFixture, vintagesFixture } from '@/payload/fixtures'
import type { PayloadFixture as Payload } from '@/payload/fixtures'
import VarianteCahierLibre from '@/fiche/prototype/VarianteCahierLibre.vue'
import { cahierPaginationFor } from '@/fiche/prototype/cahierPagination'
import { routes } from '@/router'

/**
 * #1286 — production Mobilité Cahier, one Page at a time chosen from the
 * Sommaire, explicit in the URL, with previous/next at the bottom of each Page.
 */

const payload: Payload = { territoires: territoiresFixture, indicateurs: indicateursMobiliteFixture,
  histoires: histoiresMobiliteFixture, runReport: null, vintages: vintagesFixture, programmes: null,
  themeMetadata: { mobilite: metadonneesThemesFixtures.mobilite } }

function productionContent(): ThemeContent {
  const facts = territoryFactsFor(payload, '22001')!
  return resolveMobiliteThemeContent(facts, metadonneesThemesFixtures.mobilite)
}

async function render(hash = '', content = productionContent()) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/territoire/commune/22001?theme=mobilite' + hash)
  await router.isReady()
  const wrapper = mount(VarianteCahierLibre, {
    props: {
      content,
      pagination: cahierPaginationFor(payload, content, true),
      showAllUnits: true, presentation: 'plain', layoutVariant: 'indexed-sections',
      pageUnique: true, aedarAccessEnabled: true, aedarStatus: 'ready', aedarChapterActive: false,
    },
    global: { plugins: [router] }, attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router }
}

describe('Mobilité Cahier — one Page at a time (#1286)', () => {
  it('renders ONLY the selected Page', async () => {
    const { wrapper } = await render()
    expect(wrapper.findAll('.cahier-page')).toHaveLength(1)
    expect(wrapper.get('.cahier-page').attributes('id')).toBe('figure-lecture')
    expect(wrapper.find('.sources-page').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Offre de transports en commun')
  })

  it('renders only the selected Page from a `#p=` URL and survives reload', async () => {
    const content = productionContent()
    const { wrapper, router } = await render('#p=partage-de-lespace-public', content)
    expect(wrapper.findAll('.cahier-page')).toHaveLength(1)
    expect(wrapper.get('.cahier-page').attributes('id')).toBe('figure-partage-de-lespace-public')
    expect(wrapper.get('.cahier-page h2').text()).toBe('Le partage de l’espace public')
    // Reload: a fresh mount on the same URL restores the same Page.
    const reloaded = await render(router.currentRoute.value.hash, content)
    expect(reloaded.wrapper.get('.cahier-page').attributes('id')).toBe('figure-partage-de-lespace-public')
  })

  it('selects a Page from the Sommaire (desktop spine + phone disclosure), writing `#p=`', async () => {
    const { wrapper, router } = await render()
    const links = wrapper.findAll('aside.cahier-spine .atelier-sommaire__entree a')
    // every Page + Sources listed; no page-manager controls in read-only production
    expect(links.length).toBe(4)
    expect(wrapper.findAll('.atelier-sommaire__deplacer')).toHaveLength(0)
    expect(wrapper.find('.atelier-sommaire-ajouter').exists()).toBe(false)
    // desktop + phone both render the shared list
    expect(wrapper.find('aside.cahier-spine').exists()).toBe(true)
    expect(wrapper.find('details.mobile-index').exists()).toBe(true)
    // current Page marked
    expect(wrapper.get('aside.cahier-spine a[aria-current="page"]').text()).toContain('accès aux services')

    await links[1]!.trigger('click')
    await nextTick(); await flushPromises()
    expect(router.currentRoute.value.hash).toBe('#p=partage-de-lespace-public')
    expect(wrapper.findAll('.cahier-page')).toHaveLength(1)
    expect(wrapper.get('.cahier-page').attributes('id')).toBe('figure-partage-de-lespace-public')
    expect(wrapper.get('aside.cahier-spine a[aria-current="page"]').text()).toContain('partage de l’espace public')
  })

  it('previous/next at the bottom of each Page select the neighbouring Page', async () => {
    const { wrapper, router } = await render('#p=partage-de-lespace-public')
    const nav = wrapper.get('.cahier-pagination')
    const prev = nav.findAll('button')[0]!
    expect(prev.attributes('aria-label')).toContain('Page précédente')
    expect(nav.text()).toContain('transports en commun')
    // La production ne rend que la destination et son sens, comme l'Atelier (#1311).
    expect(nav.text()).not.toMatch(/Page (?:précédente|suivante)/u)

    await prev.trigger('click')
    await nextTick(); await flushPromises()
    expect(router.currentRoute.value.hash).toBe('#p=acces-aux-services')
    expect(wrapper.get('.cahier-page').attributes('id')).toBe('figure-lecture')

    // next from page 1 -> page 2
    await wrapper.findAll('.cahier-pagination button').at(-1)!.trigger('click')
    await nextTick(); await flushPromises()
    expect(router.currentRoute.value.hash).toBe('#p=partage-de-lespace-public')
  })

  it('opens in-page anchors on the right Page and scrolls to the target', async () => {
    const scrolled: string[] = []
    const spy = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement) {
      scrolled.push(this.id)
    })
    try {
      // `#section-aedar-access` is on page 1
      const a = await render('#section-aedar-access')
      expect(a.wrapper.findAll('.cahier-page')).toHaveLength(1)
      expect(a.wrapper.get('.cahier-page').attributes('id')).toBe('figure-lecture')
      // `#section-reseaux` is on page 2
      const b = await render('#section-reseaux')
      expect(b.wrapper.get('.cahier-page').attributes('id')).toBe('figure-partage-de-lespace-public')
      expect(b.wrapper.find('#section-reseaux').exists()).toBe(true)
      // `#figure-sources` opens the Sources part
      const c = await render('#figure-sources')
      expect(c.wrapper.find('.sources-page').exists()).toBe(true)
      expect(c.wrapper.findAll('.cahier-page')).toHaveLength(0)
      await flushPromises(); await nextTick()
      expect(scrolled.some((id) => id === 'section-reseaux' || id === 'figure-sources')).toBe(true)
    } finally { spy.mockRestore() }
  })

  it('keeps the sticky Page header + page-heading index intact', async () => {
    const { wrapper } = await render('#p=partage-de-lespace-public')
    const heading = wrapper.get('.cahier-page .page-heading')
    expect(heading.find('.page-heading-index').text()).toContain('02')
    expect(heading.find('.page-heading-index').text()).toContain('13')
    expect(heading.classes()).toContain('editorial-rule')
  })

  it('names the final part « Sources » in the Sommaire and on its page (#1288)', async () => {
    const pagination = cahierPaginationFor(payload, productionContent(), true)
    expect(pagination.entries.at(-1)?.label).toBe(SOURCES_LABEL)

    const { wrapper } = await render('#p=sources')
    const entries = wrapper.findAll('aside.cahier-spine .atelier-sommaire__entree')
    expect(entries.at(-1)?.text()).toContain(SOURCES_LABEL)
    expect(wrapper.get('#sources-title').text()).toBe(SOURCES_LABEL)
    expect(wrapper.text()).not.toContain('Carnet des sources')
  })

  it('emits `chapitre-visible` for the selected Page only', async () => {
    const { wrapper } = await render()
    const emissions = wrapper.emitted('chapitre-visible') ?? []
    expect(emissions.at(-1)?.[0]).toBe('figure-lecture')
    expect(emissions.some(([anchor]) => anchor === 'figure-offre-transports-commun')).toBe(false)
  })
})
