/**
 * Ordre de chargement d'un Cahier de l'Atelier (#1544) : la page visible
 * d'abord (ses lectures en parallele), puis les autres pages en precharge ;
 * changer de page ne relit rien ; l'export PDF attend toutes les pages.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { acquireDocumentCellules } from '@/atelier/acquisition'
import type { AdmittedCohort } from '@/atelier/types'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '@/cahier/cahier'
import { encodeCahierFragment } from '@/cahier/fragment'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { createDeviceCahierStore } from '@/cahier/deviceStore'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import { creerApiV2Fixture, type FakeFetchV2, type RessourceV2Fixture } from './helpers/v2ApiFixture'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

function ressource(id: string, valeur: number): RessourceV2Fixture {
  return {
    id,
    unit: '%',
    composable: true,
    parNiveau: {
      commune: [['22001', valeur], ['22002', valeur + 0.01], ['29001', valeur + 0.02], ['29002', null]],
    },
  }
}

const RESSOURCES: RessourceV2Fixture[] = [
  ressource('p1x', 0.1), ressource('p1y', 0.2),
  ressource('p2x', 0.3), ressource('p2y', 0.4),
  ressource('p3x', 0.5), ressource('p3y', 0.6),
]

function figureSpec(x: string, y: string): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: {
      x: { resource: x, coordinates: {} },
      y: { resource: y, coordinates: {} },
    },
    display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
    texts: {},
  }
}

function pageAvecFigure(id: string, titre: string, x: string, y: string) {
  return {
    id,
    title: titre,
    document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figureSpec(x, y) } }] },
  }
}

const CAHIER_TROIS_PAGES: Cahier = {
  schemaVersion: CAHIER_SCHEMA_VERSION,
  id: 'cahier-trois-pages',
  title: 'Trois pages',
  pages: [
    pageAvecFigure('p1', 'Page une', 'p1x', 'p1y'),
    pageAvecFigure('p2', 'Page deux', 'p2x', 'p2y'),
    pageAvecFigure('p3', 'Page trois', 'p3x', 'p3y'),
  ],
} as unknown as Cahier

let wrappers: Array<{ unmount: () => void }> = []

async function stabiliser(wrapper: { vm: { $nextTick: () => Promise<void> } }): Promise<void> {
  for (let i = 0; i < 8; i++) { await flushPromises(); await wrapper.vm.$nextTick() }
}

async function monter(cahier: Cahier) {
  createDeviceCahierStore(window.localStorage).save(cahier)
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/atelier#' + await encodeCahierFragment(cahier))
  await router.isReady()
  const Hote = defineComponent({ setup() { return () => h(AtelierView) } })
  const wrapper = mount(Hote, { global: { plugins: [router] } })
  wrappers.push(wrapper)
  await stabiliser(wrapper)
  const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aper'))
  if (apercu) {
    await apercu.trigger('click')
    await stabiliser(wrapper)
  }
  return wrapper
}

function apiDifferee(): {
  fetchMock: FakeFetchV2
  enAttente: Array<{ url: string; resoudre: (reponse: Response) => void }>
  base: FakeFetchV2
} {
  const base = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: RESSOURCES })
  const enAttente: Array<{ url: string; resoudre: (reponse: Response) => void }> = []
  const fetchMock = vi.fn((url: string | URL | Request) => {
    const texte = String(url)
    if (texte.startsWith('/api/v2/values/')) {
      return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
    }
    return base(texte)
  }) as unknown as FakeFetchV2
  return { fetchMock, enAttente, base }
}

const HASH_V2 = 'aa'.repeat(32)
const avecVersion = (chemin: string) =>
  `${chemin}${chemin.includes('?') ? '&' : '?'}version=${HASH_V2}`

const valeurs = (fetchMock: FakeFetchV2): string[] =>
  fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/v2/values/'))

beforeEach(() => { wrappers = []; vi.stubGlobal('ResizeObserver', ResizeObserverMock); window.localStorage.clear() })

afterEach(async () => {
  for (const w of wrappers.splice(0)) { try { w.unmount() } catch { /* deja demonte */ } }
  await flushPromises()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('Atelier - ordre de chargement des pages (#1544)', () => {
  it('dessine la page visible avant les lectures des autres pages, qui partent en precharge', async () => {
    const { fetchMock, enAttente, base } = apiDifferee()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter(CAHIER_TROIS_PAGES)

    // Seules les lectures de la page visible partent, en parallele.
    expect(enAttente.map(({ url }) => url).sort()).toEqual([
      avecVersion('/api/v2/values/p1x'), avecVersion('/api/v2/values/p1y'),
    ])
    expect(wrapper.find('[data-page="p1"] .cahier-figure').exists()).toBe(true)

    // Les autres pages ne partent pas avant que la page visible soit resolue.
    expect(valeurs(fetchMock).filter((url) => url.includes('/p2') || url.includes('/p3'))).toEqual([])

    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)

    // La page visible est dessinee, puis les autres pages sont prechargees.
    expect(wrapper.find('[data-page="p1"] .cahier-figure').exists()).toBe(true)
    expect(wrapper.find('[data-page="p1"] .cahier-scatter-points').findAll('circle').length).toBeGreaterThan(0)
    expect(enAttente.map(({ url }) => url).sort()).toEqual([
      avecVersion('/api/v2/values/p2x'), avecVersion('/api/v2/values/p2y'),
      avecVersion('/api/v2/values/p3x'), avecVersion('/api/v2/values/p3y'),
    ])
  })

  it('change de page apres la precharge sans aucune nouvelle requete', async () => {
    const { fetchMock, enAttente, base } = apiDifferee()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter(CAHIER_TROIS_PAGES)

    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)
    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)
    const avant = valeurs(fetchMock)

    const liens = wrapper.findAll('[data-sommaire-id="p2"] a')
    await liens[liens.length - 1]!.trigger('click')
    await stabiliser(wrapper)

    expect(wrapper.find('[data-page="p2"] .cahier-figure').exists()).toBe(true)
    expect(wrapper.find('[data-page="p2"] .cahier-scatter-points').findAll('circle').length).toBeGreaterThan(0)
    expect(valeurs(fetchMock)).toEqual(avant)
  })

  it("l'export PDF acquiert toutes les pages et attend qu'elles soient resolues", async () => {
    const { fetchMock, enAttente, base } = apiDifferee()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter(CAHIER_TROIS_PAGES)

    // Resout la page visible ; la precharge des deux autres pages reste en vol.
    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)
    expect(enAttente.map(({ url }) => url).sort()).toEqual([
      avecVersion('/api/v2/values/p2x'), avecVersion('/api/v2/values/p2y'),
      avecVersion('/api/v2/values/p3x'), avecVersion('/api/v2/values/p3y'),
    ])

    let exportResolu = false
    let exportCohorts: AdmittedCohort[] = []
    void acquireDocumentCellules(CAHIER_TROIS_PAGES).then((cohorts) => {
      exportResolu = true
      exportCohorts = cohorts
    })
    await stabiliser(wrapper)
    expect(exportResolu).toBe(false)

    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)
    expect(exportResolu).toBe(true)
    expect(exportCohorts).toHaveLength(6)
    expect([...new Set(exportCohorts.map((cohort) => cohort.cell.resource))].sort()).toEqual([
      'p1x', 'p1y', 'p2x', 'p2y', 'p3x', 'p3y',
    ])
  })

  it("ignore un resultat et une erreur perimes quand on quitte puis revient sur une page en cours de lecture (A->B->A)", async () => {
    const cahier: Cahier = {
      ...CAHIER_TROIS_PAGES,
      id: 'cahier-race',
      title: 'Race',
      pages: [
        pageAvecFigure('pb', 'Page B', 'p2x', 'p2y'),
        pageAvecFigure('pa', 'Page A', 'p1x', 'p1y'),
      ],
    } as unknown as Cahier

    const { fetchMock, enAttente, base } = apiDifferee()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter(cahier)

    // B (page visible) se charge, puis la precharge de A part.
    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)
    expect(wrapper.find('[data-page="pb"] .cahier-figure').exists()).toBe(true)
    expect(enAttente.map(({ url }) => url).sort()).toEqual([
      avecVersion('/api/v2/values/p1x'), avecVersion('/api/v2/values/p1y'),
    ])
    const lecturesPerimees = enAttente.splice(0)

    // B -> A : la lecture de A rejoint la precharge en vol.
    const versA = wrapper.findAll('[data-sommaire-id="pa"] a')
    await versA[versA.length - 1]!.trigger('click')
    await stabiliser(wrapper)

    // A -> B (donnees de B deja en cache, aucun besoin de lecture) : invalide la lecture de A.
    const versB = wrapper.findAll('[data-sommaire-id="pb"] a')
    await versB[versB.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    expect(enAttente).toHaveLength(0)

    // La lecture perimee echoue : erreur ignoree, pas d'etat bloque.
    for (const attente of lecturesPerimees) {
      attente.resoudre(new Response(JSON.stringify({ detail: { message: 'boom perime' } }), { status: 500 }))
    }
    await stabiliser(wrapper)
    expect(wrapper.text()).not.toContain('boom perime')

    // B -> A : A relance une lecture fraiche (le cache de la promesse echouee est vide).
    await versA[versA.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    expect(enAttente.map(({ url }) => url).sort()).toEqual([
      avecVersion('/api/v2/values/p1x'), avecVersion('/api/v2/values/p1y'),
    ])
    // Pendant la lecture fraiche, le resultat perime n'a rien dessine.
    expect(wrapper.find('[data-page="pa"] .cahier-scatter-points').findAll('circle').length).toBe(0)

    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)
    expect(wrapper.find('[data-page="pa"] .cahier-scatter-points').findAll('circle').length).toBeGreaterThan(0)
    expect(wrapper.text()).not.toContain('boom perime')
  })

  it("ignore un resultat perime resolu avec succes quand on revient d'une page en cache (A->B->A)", async () => {
    const cahier: Cahier = {
      ...CAHIER_TROIS_PAGES,
      id: 'cahier-race-succes',
      title: 'Race succes',
      pages: [
        pageAvecFigure('pb', 'Page B', 'p2x', 'p2y'),
        pageAvecFigure('pa', 'Page A', 'p1x', 'p1y'),
      ],
    } as unknown as Cahier

    const { fetchMock, enAttente, base } = apiDifferee()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await monter(cahier)

    // B chargee ; precharge de A en vol.
    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)
    expect(wrapper.find('[data-page="pb"] .cahier-scatter-points').findAll('circle').length).toBeGreaterThan(0)
    expect(enAttente.map(({ url }) => url).sort()).toEqual([
      avecVersion('/api/v2/values/p1x'), avecVersion('/api/v2/values/p1y'),
    ])
    const lecturesPerimees = enAttente.splice(0)

    // B -> A (rejoint la precharge en vol), puis A -> B (cache, pas de lecture).
    const versA = wrapper.findAll('[data-sommaire-id="pa"] a')
    await versA[versA.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    const versB = wrapper.findAll('[data-sommaire-id="pb"] a')
    await versB[versB.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    expect(enAttente).toHaveLength(0)

    // La lecture perimee de A aboutit avec succes : elle ne doit pas s'appliquer sur B.
    for (const attente of lecturesPerimees) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)
    expect(wrapper.find('[data-page="pb"] .cahier-scatter-points').findAll('circle').length).toBeGreaterThan(0)

    // Nouvelle session (cache vide) : sans l'invalidation du chemin sans lecture,
    // le handler perime aurait marque A "pret" et aucun nouveau read ne partirait.
    const { fetchMock: fetchMock2, enAttente: enAttente2, base: base2 } = apiDifferee()
    vi.stubGlobal('fetch', fetchMock2)

    await versA[versA.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    expect(enAttente2.map(({ url }) => url).sort()).toEqual([
      avecVersion('/api/v2/values/p1x'), avecVersion('/api/v2/values/p1y'),
    ])
    for (const attente of enAttente2.splice(0)) attente.resoudre(await base2(attente.url))
    await stabiliser(wrapper)
    expect(wrapper.find('[data-page="pa"] .cahier-scatter-points').findAll('circle').length).toBeGreaterThan(0)
  })
})