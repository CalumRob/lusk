import { flushPromises, mount } from '@vue/test-utils'

import { createMemoryHistory, createRouter } from 'vue-router'

import { afterEach, describe, expect, it, vi } from 'vitest'

import CarteView from '../views/CarteView.vue'
import { CARTE_TEXTES } from '../carte/content/carteContent'
import { COULEUR_NEUTRE } from '../carte/couleurs'
import { GEOMETRIE_CHARGER_KEY } from '../geo/useGeometrie'
import type { Masques } from '../geo/types'
import { maplibreMock } from './setup'
import { routes } from '../router'
import {
  creerApiV2Fixture, REFERENCE_V2_FIXTURE, type FakeFetchV2, type RessourceV2Fixture,
} from './helpers/v2ApiFixture'
import { territoiresFixture } from '../payload/fixtures'

/**
 * /carte sur la couche v2 (#1506) : lecture réelle par la couche et la loi
 * sur des fixtures d'API v2 — ressource composable, ressource valeur, AEDAR
 * par type d'équipement, coordonnée multi-axes contrainte par les
 * combinaisons valides, statuts sans valeur affichés comme tels, jamais zéro.
 */

function feature(territoire: string, nom: string, type = 'commune') {
  return {
    type: 'Feature' as const,
    properties: { territoire, nom, type },
    geometry: { type: 'Polygon' as const, coordinates: [[[0, 0], [1, 0], [0, 0]]] },
  }
}

const masquesComplets: Masques = {
  communes: {
    type: 'FeatureCollection',
    features: [
      feature('22001', 'Commune A1'),
      feature('22002', 'Commune D'),
      feature('29001', 'Commune B'),
      feature('29002', 'Commune C'),
    ],
  },
  epcis: {
    type: 'FeatureCollection',
    features: [feature('200000001', 'EPCI X', 'epci'), feature('200000002', 'EPCI Y', 'epci')],
  },
  departements: {
    type: 'FeatureCollection',
    features: [feature('22', 'Département 22', 'departement'), feature('29', 'Département 29', 'departement')],
  },
}

const masquesAbsents: Masques = { communes: null, epcis: null, departements: null }

const SOURCE_INSEE = {
  source_id: 'insee_rp',
  vintage_id: '2023',
  observation_date: '2023-01-01',
  publication_date: '2026-06-30',
  license: null,
  attribution: 'INSEE - Recensement',
}
const SOURCE_SANS_ATTRIBUTION = {
  source_id: 'dpe_22',
  vintage_id: '2026-11',
  observation_date: null,
  publication_date: '2026-11-17',
  license: 'lov2',
  attribution: null,
}

const ressourcesFixture: RessourceV2Fixture[] = [
  {
    id: 'part_passoires',
    unit: '%',
    composable: true,
    sources: [SOURCE_INSEE],
    valeurs: (membre) => {
      if (membre.type === 'commune') {
        if (membre.id === '22001') return { numerateur: 30, denominateur: 100 }
        if (membre.id === '22002') return { numerateur: 10, denominateur: 50 }
        if (membre.id === '29001') return { statut: 'suppressed' }
        return { statut: 'not_available' }
      }
      if (membre.type === 'epci') {
        return membre.id === '200000001'
          ? { numerateur: 40, denominateur: 100 }
          : { numerateur: 20, denominateur: 100 }
      }
      if (membre.type === 'departement') {
        return membre.id === '22' ? { numerateur: 50, denominateur: 100 } : { numerateur: 25, denominateur: 100 }
      }
      return null
    },
  },
  {
    id: 'prix_m2',
    unit: '€/m²',
    composable: false,
    combinaison: 'moyenne_des_valeurs',
    axes: { annee: ['pool', '2023'] },
    sources: [SOURCE_SANS_ATTRIBUTION],
    valeurs: (membre, coordonnees) => {
      if (membre.type !== 'commune') return null
      if (coordonnees['annee'] !== '2023') return membre.id === '22001' ? 3000 : 2800
      if (membre.id === '22001') return 3200
      if (membre.id === '22002') return { statut: 'suppressed' }
      if (membre.id === '29001') return { statut: 'not_available' }
      return 2900
    },
  },
  {
    id: 'aedar_part',
    unit: '%',
    refuseEntier: true,
    composable: true,
    axes: {
      typequ: ['D108', 'A129', 'ensemble'],
      horizon: ['5', '10'],
      mode: ['walk', 'transit_gain'],
    },
    validCombinations: [
      { typequ: ['D108', 'A129'], horizon: ['5', '10'], mode: ['walk', 'transit_gain'] },
      { typequ: ['ensemble'], horizon: ['5', '10'], mode: ['walk'] },
    ],
    sources: [SOURCE_SANS_ATTRIBUTION],
    valeurs: (membre, coordonnees) => {
      if (membre.type !== 'commune') return null
      if (membre.id === '22001') {
        return coordonnees['typequ'] === 'D108' && coordonnees['horizon'] === '10'
          && coordonnees['mode'] === 'walk'
          ? { numerateur: 61, denominateur: 100 }
          : { numerateur: 35, denominateur: 100 }
      }
      return { numerateur: 20, denominateur: 100 }
    },
  },
]

const HASH_V2 = 'aa'.repeat(32)
const avecVersion = (chemin: string) =>
  `${chemin}${chemin.includes('?') ? '&' : '?'}version=${HASH_V2}`

function fixtureFetch(): FakeFetchV2 {
  return creerApiV2Fixture({ reference: territoiresFixture, ressources: ressourcesFixture })
}

async function monter(options: {
  fetchImpl?: typeof fetch
  masques?: Masques
} = {}) {
  if (options.fetchImpl) vi.stubGlobal('fetch', options.fetchImpl)
  else vi.stubGlobal('fetch', fixtureFetch())
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/carte')
  await router.isReady()
  const masques = options.masques ?? masquesComplets
  const wrapper = mount(CarteView, {
    global: {
      plugins: [router],
      provide: { [GEOMETRIE_CHARGER_KEY]: async () => masques },
    },
  })
  await flushPromises()
  await flushPromises()
  const carte = maplibreMock.instancesCarteMaple.at(-1)
  carte?.fire('load')
  await flushPromises()
  return { wrapper, router, carte }
}

type CarteMock = (typeof maplibreMock.instancesCarteMaple)[number]

function donneesJointes(carte: CarteMock | undefined, niveau = 'communes') {
  return carte?.sourcesSetData[`masques-${niveau}`]?.mock.calls.at(-1)?.[0] as {
    features: { properties: { territoire: string; valeur: number | null; statut: string } }[]
  } | undefined
}

function propertiesFeature(carte: CarteMock | undefined, niveau: string, territoire: string) {
  return donneesJointes(carte, niveau)?.features.find((f) => f.properties.territoire === territoire)?.properties
}

afterEach(() => {
  vi.unstubAllGlobals()
  maplibreMock.instancesCarteMaple.length = 0
  maplibreMock.instancesPopups.length = 0
})

describe('CarteView v2 — la ressource par défaut et ses valeurs', () => {
  it('charge la référence et le catalogue v2, ouvre la ressource par défaut et peint les valeurs à l’échelle de la loi', async () => {
    const fetchMock = fixtureFetch()
    const { wrapper, carte } = await monter({ fetchImpl: fetchMock })

    expect(wrapper.findComponent({ name: 'CartePlan' }).exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'MapSidebar' }).exists()).toBe(true)
    const titre = wrapper.find('.carte-legendes-titre').text()
    expect(titre).toBe('Part de passoires thermiques')
    expect(titre).not.toContain('part_passoires')
    expect(wrapper.find('.carte-sidebar-source').text()).toContain('INSEE - Recensement')

    const a1 = propertiesFeature(carte, 'communes', '22001')
    expect(a1).toMatchObject({ valeur: 30, statut: 'measured' })
    const d = propertiesFeature(carte, 'communes', '22002')
    expect(d).toMatchObject({ valeur: 20, statut: 'measured' })
    const b = propertiesFeature(carte, 'communes', '29001')
    expect(b).toMatchObject({ valeur: null, statut: 'suppressed' })
    const c = propertiesFeature(carte, 'communes', '29002')
    expect(c).toMatchObject({ valeur: null, statut: 'not_available' })

    const peinture = carte?.peintures['masques-communes-remplissage']?.['fill-color'] as unknown[]
    expect(peinture[0]).toBe('case')
    expect(peinture).not.toEqual(COULEUR_NEUTRE)

    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(urls).toContain(`/api/v2/targets/tous_territoires?version=${REFERENCE_V2_FIXTURE}`)
    expect(urls).toContain('/api/v2/catalogue')
    expect(urls.some((url) => url.startsWith('/api/v2/values/part_passoires'))).toBe(true)
    // Aucune ancienne acquisition : ni thème ni lot sémantique v1.
    expect(urls.some((url) => url.startsWith('/data/theme_'))).toBe(false)
    expect(urls.some((url) => url.startsWith('/api/resources'))).toBe(false)
  })

  it('offre les trois niveaux remplis par la ressource et bascule le niveau affiché', async () => {
    const { wrapper, carte } = await monter()
    const boutons = wrapper.findAll('[role="radio"]')
    expect(boutons.map((bouton) => bouton.text())).toEqual(['Communes', 'EPCI', 'Départements'])

    await boutons[1]!.trigger('click')
    await flushPromises()
    expect(propertiesFeature(carte, 'epcis', '200000001')).toMatchObject({ valeur: 40, statut: 'measured' })
    expect(wrapper.find('[role="radio"][aria-checked="true"]').text()).toBe('EPCI')
  })

  it('affiche les statuts sans valeur dans le popup, le survol et la légende — jamais zéro', async () => {
    const { wrapper, carte } = await monter()
    const fake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string; nom: string } }[]
    }

    fake.queryRenderedFeatures = () => [{ properties: { territoire: '29001', nom: 'Commune B' } }] as never
    carte?.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    const tooltip = maplibreMock.instancesPopups.at(-1)?.contenu ?? ''
    expect(tooltip).toContain('Commune B')
    expect(tooltip).toContain('Valeur masquée')
    expect(tooltip).not.toContain('>0<')

    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    const popup = maplibreMock.instancesPopups.at(-1)?.contenu ?? ''
    expect(popup).toContain('Commune B')
    expect(popup).toContain('Valeur masquée selon les règles de diffusion.')
    expect(popup).not.toContain('popup-carte-rang')

    const legende = wrapper.find('.carte-legendes-corps').text()
    expect(legende).toContain('Valeur masquée selon les règles de diffusion.')
    expect(legende).toContain('Valeur non disponible.')

    const autres = wrapper.findAll('.carte-legendes-statut').map((ligne) => ligne.text())
    expect(autres.join(' ')).not.toContain('measured')
  })

  it('donne le rang de la loi au territoire focal, au clic comme dans le panneau', async () => {
    const { wrapper, carte } = await monter()
    const fake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string; nom: string } }[]
    }
    fake.queryRenderedFeatures = () => [{ properties: { territoire: '22001', nom: 'Commune A1' } }] as never
    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    await flushPromises()

    const popup = maplibreMock.instancesPopups.at(-1)?.contenu ?? ''
    expect(popup).toContain('30 %')
    expect(popup).toContain('1er/2')
    expect(popup).toContain('Voir la fiche')
    expect(popup).not.toContain('theme=')

    expect(wrapper.find('.carte-sidebar-focal-nom').text()).toBe('Commune A1')
    expect(wrapper.find('.carte-sidebar-focal-valeur').text()).toBe('30 %')
    expect(wrapper.find('.carte-sidebar-focal-rang').text()).toBe('Rang : 1er/2')
  })
})

describe('CarteView v2 — ressource valeur, ressource AEDAR et coordonnées contraintes', () => {
  it('passe à une ressource valeur avec son axe et n’offre que les niveaux remplis', async () => {
    const fetchMock = fixtureFetch()
    const { wrapper, carte } = await monter({ fetchImpl: fetchMock })

    await wrapper.find('[data-ressource="prix_m2"]').trigger('click')
    await flushPromises()
    await flushPromises()

    expect(wrapper.find('#carte-axe-annee').exists()).toBe(true)
    const options = wrapper.findAll('#carte-axe-annee option')
    expect(options.map((option) => option.text())).not.toContain('annee')
    expect(options[0]!.text()).not.toBe('pool')
    expect((wrapper.find('#carte-axe-annee').element as HTMLSelectElement).value).toBe('2023')

    expect(wrapper.findAll('[role="radio"]').map((bouton) => bouton.text())).toEqual(['Communes'])
    expect(wrapper.text()).not.toContain('Niveau non publié')
    expect(propertiesFeature(carte, 'communes', '22001')).toMatchObject({ valeur: 3200, statut: 'measured' })
    expect(propertiesFeature(carte, 'communes', '22002')).toMatchObject({ valeur: null, statut: 'suppressed' })
    expect(wrapper.find('.carte-sidebar-source').text()).toBe('Source : 2026-11')
    expect(wrapper.find('.carte-legendes-titre').text()).toBe('Prix médian au m²')

    await wrapper.find('#carte-axe-annee').setValue('pool')
    await flushPromises()
    await flushPromises()
    expect(propertiesFeature(carte, 'communes', '22001')).toMatchObject({ valeur: 3000 })
    expect(fetchMock.mock.calls.map(([url]) => String(url)))
      .toContain(avecVersion('/api/v2/values/prix_m2'))
  })

  it('demande l’AEDAR par le seul type d’équipement choisi et respecte les combinaisons valides', async () => {
    const fetchMock = fixtureFetch()
    const { wrapper, carte } = await monter({ fetchImpl: fetchMock })

    await wrapper.find('[data-ressource="aedar_part"]').trigger('click')
    await flushPromises()
    await flushPromises()

    expect((wrapper.find('#carte-axe-typequ').element as HTMLSelectElement).value).toBe('D108')
    expect((wrapper.find('#carte-axe-horizon').element as HTMLSelectElement).value).toBe('10')
    expect((wrapper.find('#carte-axe-mode').element as HTMLSelectElement).value).toBe('walk')
    expect(propertiesFeature(carte, 'communes', '22001')).toMatchObject({ valeur: 61, statut: 'measured' })

    const requetesAedar = () => fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes('/api/v2/values/aedar_part?typequ='))
    const requetesEntieresAedar = () => fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url === avecVersion('/api/v2/values/aedar_part'))
    expect(requetesAedar()).toEqual([avecVersion('/api/v2/values/aedar_part?typequ=D108')])
    expect(requetesEntieresAedar()).toHaveLength(1)

    // Choisir « ensemble » : seules les combinaisons valides restent offertes,
    // le mode transit_gain n'est plus proposé pour ce type d'équipement.
    await wrapper.find('#carte-axe-typequ').setValue('ensemble')
    await flushPromises()
    await flushPromises()
    expect((wrapper.find('#carte-axe-mode').element as HTMLSelectElement).value).toBe('walk')
    const modesEnsemble = wrapper.findAll('#carte-axe-mode option')
    expect(modesEnsemble.map((option) => option.text())).toEqual(['À pied'])
    expect(requetesAedar()).toEqual([
      avecVersion('/api/v2/values/aedar_part?typequ=D108'),
      avecVersion('/api/v2/values/aedar_part?typequ=ensemble'),
    ])

    // Revenir à D108 : la couche partage son cache (une promesse par typequ).
    await wrapper.find('#carte-axe-typequ').setValue('D108')
    await flushPromises()
    await flushPromises()
    expect(requetesAedar()).toEqual([
      avecVersion('/api/v2/values/aedar_part?typequ=D108'),
      avecVersion('/api/v2/values/aedar_part?typequ=ensemble'),
    ])
    // Les libellés seuls sont lecteur, en casse de phrase : jamais la clé technique.
    expect(wrapper.find('#carte-axe-typequ').text()).toContain('Centre de santé')
    expect(wrapper.find('#carte-axe-typequ').text()).not.toContain('D108')
  })

  it('affiche une erreur typée des valeurs et réessaie sans recharger la page', async () => {
    const base = fixtureFetch()
    let echec = true
    const fetchAvecPanne: typeof fetch = async (input, init) => {
      const url = String(input)
      if (echec && url.startsWith('/api/v2/values/part_passoires')) {
        echec = false
        return new Response('', { status: 503 })
      }
      return (base as unknown as (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>)(input, init)
    }
    const { wrapper } = await monter({ fetchImpl: fetchAvecPanne })
    expect(wrapper.find('[role="alert"]').text()).toContain(CARTE_TEXTES.erreurValeurs)
    await wrapper.find('[role="alert"] button').trigger('click')
    await flushPromises()
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('.carte-legendes-titre').text()).toBe('Part de passoires thermiques')
  })

  it('dit honnêtement quand aucune géométrie n’est publiée', async () => {
    const { wrapper } = await monter({ masques: masquesAbsents })
    expect(wrapper.text()).toContain(CARTE_TEXTES.fondIndisponible)
  })
})
