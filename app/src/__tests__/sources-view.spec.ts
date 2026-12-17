import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import SourcesView from '../views/SourcesView.vue'
import { MISE_A_JOUR_REQUISE_TEXT } from '../contenu/etatSession'
import { SOURCES_PAGE } from '../contenu/sources'
import { sourcesDuCatalogue } from '../contenu/sourcesCatalogue'
import type { Catalogue } from '../donnees'
import { routes } from '../router'
import { creerApiV2Fixture, REFERENCE_V2_FIXTURE } from './helpers/v2ApiFixture'

const SOURCE_A = {
  source_id: 'source_partagee',
  vintage_id: '2023',
  observation_date: '2023-01-01',
  publication_date: '2026-06-30',
  license: 'lov2',
  attribution: 'Attribution unique 1555',
  url: 'https://exemple.test/unique-1555',
}

const SOURCE_B = {
  source_id: 'source_seconde',
  vintage_id: '2026-11',
  observation_date: null,
  publication_date: '2026-05-15',
  license: 'odbl',
  attribution: 'Second éditeur 1555, © les contributeurs d’OpenStreetMap',
  url: 'https://exemple.test/second-1555',
}

const RESSOURCES = [
  {
    id: 'densite',
    sources: [SOURCE_A],
    valeurs: () => 12,
  },
  {
    id: 'evolution_population',
    sources: [SOURCE_A],
    valeurs: () => 3,
  },
  {
    id: 'prix_m2',
    sources: [SOURCE_B],
    valeurs: () => 3200,
  },
]

function fixtureFetch() {
  return creerApiV2Fixture({ reference: [], ressources: RESSOURCES })
}

async function monter(fetchImpl: typeof fetch) {
  vi.stubGlobal('fetch', fetchImpl)
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/sources')
  await router.isReady()
  const wrapper = mount(SourcesView, { global: { plugins: [router] } })
  await flushPromises()
  await flushPromises()
  return wrapper
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('SourcesView — la page Sources lit le catalogue v2 (#1555)', () => {
  it('dédoublonne les sources par source + millésime et rend chaque fait depuis le catalogue', async () => {
    const fetchImpl = fixtureFetch()
    const wrapper = await monter(fetchImpl as unknown as typeof fetch)

    const fiches = wrapper.findAll('article.source-record')
    expect(fiches).toHaveLength(2)

    const partagee = wrapper.find('[data-source-id="source_partagee"]')
    expect(partagee.exists()).toBe(true)
    expect(partagee.text()).toContain('Attribution unique 1555')
    expect(partagee.text()).toContain(`Licence : Licence Ouverte 2.0`)
    expect(partagee.text()).toContain('Millésime : 2023')
    expect(partagee.find('time[datetime="2023-01-01"]').text()).toBe('1 janvier 2023')
    expect(partagee.find('time[datetime="2026-06-30"]').text()).toBe('30 juin 2026')
    expect(partagee.find('a').attributes('href')).toBe('https://exemple.test/unique-1555')
    // Les libellés des ressources viennent de la table unique libelles-v2.json.
    expect(partagee.findAll('.source-record__resources li').map((li) => li.text())).toEqual([
      'Densité de population',
      'Évolution de la population depuis 1968',
    ])
    // L'identifiant technique de la source n'est jamais un libellé lecteur.
    expect(partagee.text()).not.toContain('source_partagee')

    const seconde = wrapper.find('[data-source-id="source_seconde"]')
    expect(seconde.exists()).toBe(true)
    expect(seconde.text()).toContain('Second éditeur 1555, © les contributeurs d’OpenStreetMap')
    expect(seconde.text()).toContain('Licence : ODbL — © les contributeurs d’OpenStreetMap')
    expect(seconde.text()).toContain('Millésime : 2026-11')
    expect(seconde.find('time[datetime="2026-05-15"]').text()).toBe('15 mai 2026')
    expect(seconde.find('a').attributes('href')).toBe('https://exemple.test/second-1555')
    expect(seconde.text()).toContain(SOURCES_PAGE.nonRenseigne)
    expect(seconde.findAll('.source-record__resources li').map((li) => li.text())).toEqual(['Prix médian au m²'])

    // La page ne lit que le catalogue : ni valeurs, ni référence.
    expect(fetchImpl.mock.calls.map((appel) => String(appel[0]))).toEqual(['/api/v2/catalogue'])
  })

  it('garde la règle de dédoublonnage pure sur un catalogue brut', () => {
    const catalogue: Catalogue = {
      referenceVersion: REFERENCE_V2_FIXTURE,
      ressources: [],
      parId: new Map(),
    }
    expect(sourcesDuCatalogue(catalogue)).toEqual([])
  })

  it('n’embarque aucun fait de source en littéral dans le code de la page', () => {
    const fichiers = [
      ['src', 'views', 'SourcesView.vue'],
      ['src', 'contenu', 'sources.ts'],
      ['src', 'contenu', 'sourcesCatalogue.ts'],
    ]
    for (const chemin of fichiers) {
      const source = readFileSync(join(process.cwd(), ...chemin), 'utf8')
      expect(source, `${chemin.join('/')} : URL littérale`).not.toMatch(/https?:\/\//)
      expect(source, `${chemin.join('/')} : attribution littérale`).not.toMatch(
        /\b(INSEE|IGN|DGFiP|ADEME|Cerema|OpenStreetMap|Région Bretagne|ANCT)\b/,
      )
    }
    const vue = readFileSync(join(process.cwd(), 'src', 'views', 'SourcesView.vue'), 'utf8')
    expect(vue).not.toContain('payload/selectors')
    expect(vue).not.toContain('theme-metadata')
    expect(Object.values(SOURCES_PAGE).join(' ')).not.toMatch(/catalogue|descripteur|\bv2\b|source_id/i)
  })

  it('signale un libellé de ressource absent sans exposer son identifiant technique', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchImpl = creerApiV2Fixture({
      reference: [],
      ressources: [{
        id: 'ressource_inconnue_1555',
        sources: [SOURCE_A],
        valeurs: () => 1,
      }],
    })
    const wrapper = await monter(fetchImpl as unknown as typeof fetch)
    expect(warn).toHaveBeenCalledWith('[libellé v2 manquant] ressource ressource_inconnue_1555')
    expect(wrapper.text()).not.toContain('ressource_inconnue_1555')
    expect(wrapper.find('[data-source-id="source_partagee"]').exists()).toBe(true)
  })

  it('signale une source sans attribution sans exposer son identifiant technique', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchImpl = creerApiV2Fixture({
      reference: [],
      ressources: [{
        id: 'prix_m2',
        sources: [{
          source_id: 'source_sans_attribution_1555',
          vintage_id: '2023',
          attribution: null,
        }],
        valeurs: () => 1,
      }],
    })
    const wrapper = await monter(fetchImpl as unknown as typeof fetch)
    expect(warn).toHaveBeenCalledWith(
      '[libellé v2 manquant] attribution source_sans_attribution_1555/2023',
    )
    expect(wrapper.text()).toContain(SOURCES_PAGE.attributionManquante)
    expect(wrapper.text()).not.toContain('source_sans_attribution_1555')
  })

  it('garde un état de chargement honnête', async () => {
    const wrapper = await monter(() => new Promise<Response>(() => {}))
    expect(wrapper.find('[role="status"]').text()).toContain(SOURCES_PAGE.chargement)
  })

  it('rend l’erreur typée avec Réessayer, et le retry relit le catalogue', async () => {
    const ok = fixtureFetch()
    let essais = 0
    const fetchImpl = (async (entree: string | URL | Request) => {
      essais += 1
      if (essais === 1) {
        return new Response(JSON.stringify({ detail: { message: 'boom' } }), { status: 500 })
      }
      return ok(entree)
    }) as unknown as typeof fetch

    const wrapper = await monter(fetchImpl)
    expect(wrapper.find('[role="alert"]').text()).toContain(SOURCES_PAGE.erreur)

    await wrapper.find('button').trigger('click')
    await flushPromises()
    await flushPromises()

    expect(wrapper.findAll('article.source-record')).toHaveLength(2)
    expect(essais).toBe(2)
  })

  it('affiche seulement le constat partagé de mise à jour sur un 409, sans Réessayer mort', async () => {
    const fetch409 = (async () => new Response(
      JSON.stringify({ detail: { code: 'stale_reference', message: 'Référence périmée.' } }),
      { status: 409, headers: { 'Content-Type': 'application/json' } },
    )) as unknown as typeof fetch

    const wrapper = await monter(fetch409)
    expect(wrapper.text().split(MISE_A_JOUR_REQUISE_TEXT).length - 1).toBe(1)
    expect(wrapper.find('.sources-page__notice').attributes('role')).toBe('status')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('.source-record').exists()).toBe(false)
  })
})
