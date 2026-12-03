import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import TerritoireView from '@/views/TerritoireView.vue'
import VarianteCahierLibre from '@/fiche/prototype/VarianteCahierLibre.vue'
import { chargerMetadonneesTheme, THEME_METADATA_CHARGER_KEY } from '@/payload/themeCatalogue'
import { routes } from '@/router'
import type {
  ContentFact, ContentSource, MobiliteContentSection, ThemeContent,
} from '@/fiche/content/themeContent'
import type { FactProvenance } from '@/fiche/content/territoryFacts'
import type { ThemeMetadata } from '@/payload/types'
import { nativeBatchResponse, nativeCatalogueResponse, nativeReadFixture } from './helpers/semanticApiFixtures'

/**
 * #1305 — the Sources page lists the declared sources, not the loaded ones.
 *
 * The production Mobilité Cahier declares its sources in the theme metadata
 * (`sources` + `source_records`); the page must show them cold, without a
 * `/api/resources/read-batch` read. The declared list is pinned against the
 * list the loaded facts produce (same sources, order and wording).
 */

function lireDonnee(relatif: string): string {
  return readFileSync(resolve(process.cwd(), '..', 'public', 'data', relatif), 'utf8')
}

const metadataMobilite = JSON.parse(
  lireDonnee('theme_mobilite.json'),
) as ThemeMetadata

/**
 * The list shown by today's loaded path for the production Mobilité Cahier,
 * i.e. the theme's declared sources in Page order. Frozen here as the
 * regression pin the declared register must reproduce.
 */
const SOURCES_ATTENDUES: readonly Pick<ContentSource, 'id' | 'source' | 'version' | 'referenceDate' | 'publicationDate'>[] = [
  { id: 'osm_reseaux', source: 'OpenStreetMap', version: '2026-08', referenceDate: '2026-08-05', publicationDate: '2026-08-06' },
  { id: 'amenagements_cyclables', source: 'Geovelo', version: '2026-08', referenceDate: '2026-08-07', publicationDate: '2026-08-07' },
  { id: 'stationnement-velo', source: 'Ecolab', version: '2022-2025', referenceDate: '2025-01-01', publicationDate: '2026-02-03' },
  { id: 'bornes-recharges', source: 'Etalab', version: '2026-07', referenceDate: '2026-07-28', publicationDate: '2026-08-04' },
  { id: 'bpe_b316', source: 'INSEE', version: '2025', referenceDate: '2025-01-01', publicationDate: '2026-08-04' },
  { id: 'korrigo', source: 'Bretagne Mobilité', version: '2026-02', referenceDate: '2026-02-28', publicationDate: '2026-08-06' },
  { id: 'raccordement_gtfs_national', source: 'Lusk', version: 'national-gtfs-outbound-v1', referenceDate: '2026-10-10', publicationDate: '2026-10-10' },
]

function createFakeClient() {
  const posts: Array<{ resources: string[] }> = []
  const state = { failTheme: null as string | null }
  const transport = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = init?.body ? JSON.parse(String(init.body)) as { items?: Array<Record<string, any>> } : {}
    const items = body.items ?? []
    if (url === '/data/territoires.json') return new Response(lireDonnee('territoires.json'), { status: 200 })
    if (url.startsWith('/data/theme_') && url.endsWith('.json')) {
      if (state.failTheme && url === `/data/theme_${state.failTheme}.json`) return new Response('', { status: 500 })
      return new Response(lireDonnee(url.slice('/data/'.length)), { status: 200 })
    }
    if (url === '/api/resources') return nativeCatalogueResponse()
    if (url === '/api/resources/read-batch') {
      posts.push({ resources: items.map((item) => String(item.resource)) })
      return nativeBatchResponse(items, (item, resource) => nativeReadFixture(item, resource, { syntheticProfileComparisons: true }))
    }
    return new Response('', { status: 404 })
  })
  return { transport, posts, state }
}

async function monter(chemin: string, transport: ReturnType<typeof createFakeClient>['transport']) {
  vi.stubGlobal('fetch', transport)
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(chemin)
  await router.isReady()
  const wrapper = mount(TerritoireView, {
    global: { plugins: [router], provide: { [THEME_METADATA_CHARGER_KEY]: chargerMetadonneesTheme } },
  })
  return { router, wrapper }
}

async function attendre(wrapper: ReturnType<typeof mount>, selector: string): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    await flushPromises()
    if (wrapper.find(selector).exists()) return
  }
  throw new Error(`Rendu absent : ${selector}`)
}

async function stabiliser(tours = 100): Promise<void> {
  for (let i = 0; i < tours; i += 1) await flushPromises()
}

function sourcesAffichees(wrapper: VueWrapper) {
  return wrapper.findAll('.sources-page .sources-list > div').map((ligne) => ({
    source: ligne.find('dt').text(),
    detail: ligne.find('dd').text(),
  }))
}

function identites(sources: readonly ContentSource[]) {
  return sources.map(({ id, source, version, referenceDate, publicationDate }) =>
    ({ id, source, version, referenceDate, publicationDate }))
}

/** The same text the Sources page and the page margin render for a source. */
function texteSource(source: ContentSource): string {
  const separator = source.source.indexOf(' — ')
  const shortSource = separator < 0 ? source.source : source.source.slice(0, separator)
  return `${shortSource} · ${source.version}`
}

/**
 * The OLD loaded-facts path, kept only here as the equality oracle. It must not
 * exist in production (#1305 review H1): the app reads declarations only.
 */
function sourceFromProvenance(
  provenance: FactProvenance | null,
  metadata: ThemeMetadata,
): ContentSource | null {
  if (!provenance?.sourceId) return null
  const record = metadata.source_records?.[provenance.sourceId]
  return {
    id: provenance.sourceId,
    source: record?.publisher ?? provenance.source,
    version: provenance.version,
    referenceDate: provenance.referenceDate,
    publicationDate: provenance.publicationDate,
  }
}

function registerFromFacts(
  sections: readonly MobiliteContentSection[],
  metadata: ThemeMetadata,
): ContentSource[] {
  const sources = new Map<string, ContentSource>()
  const add = (value: ContentFact | null | undefined): void => {
    if (!value?.fact) return
    const source = sourceFromProvenance(value.fact.provenance, metadata)
    if (source) sources.set([source.id, source.version, source.referenceDate, source.publicationDate].join('\u0000'), source)
  }
  for (const section of sections) {
    for (const indicator of section.indicators) add(indicator)
    if (section.evidence?.kind === 'mobilite-networks') {
      for (const category of section.evidence.figure.categories) {
        add(category.value)
        if (category.rawValue) add(category.rawValue)
        for (const segment of category.segments) {
          add(segment.value)
          if (segment.rawValue) add(segment.rawValue)
        }
      }
    }
    if (section.evidence?.kind === 'mobilite-stationnement-ravitaillement') {
      for (const column of section.evidence.columns) {
        for (const category of column.bars.categories) {
          add(category.value)
          if (category.rawValue) add(category.rawValue)
          for (const segment of category.segments) {
            add(segment.value)
            if (segment.rawValue) add(segment.rawValue)
          }
        }
        add(column.ratio.value)
      }
    }
    if (section.evidence?.kind === 'mobilite-share') add(section.evidence.value)
    if (section.evidence?.kind === 'mobilite-raccordement') {
      for (const fact of section.evidence.points) add(fact)
      if (section.evidence.markerValue) add(section.evidence.markerValue)
      if (section.evidence.comparison) {
        for (const fact of section.evidence.comparison.points) add(fact)
      }
    }
  }
  return [...sources.values()]
}

afterEach(() => vi.unstubAllGlobals())

describe('Mobilité Cahier — Sources declared, not loaded (#1305)', () => {
  it('opened cold, Sources shows every declared source and reads no Page data', async () => {
    const { transport, posts } = createFakeClient()
    const { wrapper } = await monter('/territoire/commune/35238?theme=mobilite#p=sources', transport)
    await attendre(wrapper, '.sources-page')
    await stabiliser()

    // Sources demands no chapter: the whole list is declared, so no read runs.
    expect(posts).toHaveLength(0)
    expect(wrapper.findAll('.cahier-page')).toHaveLength(0)

    const listes = sourcesAffichees(wrapper as unknown as VueWrapper)
    expect(listes).toHaveLength(SOURCES_ATTENDUES.length)
    // Same order and wording as the loaded path.
    SOURCES_ATTENDUES.forEach((expected, index) => {
      expect(listes[index]!.source).toBe(expected.source)
      expect(listes[index]!.detail).toContain(`Version ${expected.version}`)
    })
    wrapper.unmount()
  }, 60000)

  it('the declared list equals the list the loaded facts produce (same sources, order, wording)', async () => {
    const { transport } = createFakeClient()
    const { router, wrapper } = await monter('/territoire/commune/35238?theme=mobilite#p=partage-de-lespace-public', transport)
    await attendre(wrapper, '.mobilite-comparison-bars')
    await stabiliser()
    await router.push({ path: '/territoire/commune/35238', query: { theme: 'mobilite' }, hash: '#p=offre-transports-commun' })
    await attendre(wrapper, '.mobilite-raccordement-curve__territory')
    await stabiliser()

    const content = wrapper.findComponent(VarianteCahierLibre).props('content') as ThemeContent
    const sections = content.units.flatMap((unit) => unit.sections)
    const chargees = registerFromFacts(sections, metadataMobilite)

    // The loaded path (today's list) is exactly the frozen declaration.
    expect(identites(chargees)).toEqual(SOURCES_ATTENDUES)
    expect(identites(content.sourceRegister)).toEqual(SOURCES_ATTENDUES)
    expect(content.sourceRegister.map(texteSource)).toEqual(chargees.map(texteSource))

    // Opening Sources afterwards shows the same list, now without any Page data.
    await router.push({ path: '/territoire/commune/35238', query: { theme: 'mobilite' }, hash: '#p=sources' })
    await attendre(wrapper, '.sources-page')
    await stabiliser()
    const listes = sourcesAffichees(wrapper as unknown as VueWrapper)
    expect(listes.map((entry) => entry.source)).toEqual(SOURCES_ATTENDUES.map((source) => source.source))
    expect(listes.map((entry) => entry.detail))
      .toEqual(SOURCES_ATTENDUES.map((source) => detailSource(source)))
    wrapper.unmount()
  }, 60000)

  it('shows a scoped catalogue error (not a second source path) and retries it', async () => {
    const { transport, state } = createFakeClient()
    state.failTheme = 'mobilite'
    const { wrapper } = await monter('/territoire/commune/35238?theme=mobilite#p=sources', transport)
    await stabiliser()

    const alerte = wrapper.get('[role="alert"]')
    expect(alerte.text()).toContain('Le catalogue Mobilité n’est pas disponible.')
    expect(wrapper.find('.sources-page').exists()).toBe(false)

    state.failTheme = null
    await alerte.get('button').trigger('click')
    await attendre(wrapper, '.sources-page')
    await stabiliser()
    expect(wrapper.findAll('.sources-page .sources-list > div')).toHaveLength(SOURCES_ATTENDUES.length)
    wrapper.unmount()
  }, 60000)
})

function detailSource(source: ContentSource): string {
  const reference = source.referenceDate ? ` · Référence ${formater(source.referenceDate)}` : ''
  const publication = source.publicationDate ? ` · Publication ${formater(source.publicationDate)}` : ''
  return `Version ${source.version}${reference}${publication}`
}

function formater(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(new Date(`${value}T00:00:00`))
}
