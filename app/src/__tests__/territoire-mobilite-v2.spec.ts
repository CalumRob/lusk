/**
 * #1505 — la page Territoire = Cahier Mobilité v2 + « Ouvrir dans l'Atelier ».
 *
 * Le mock `fetch` ne sert que les trois routes v2 de la couche ; toute requête
 * `/api/resources`, `/api/theme` ou la référence statique retirée ferait échouer la
 * fixture et le test. La comparaison vient de `?comparaison=` résolu sur la
 * référence v2, et l'export PDF natif relit la capture gelée sans nouvelle
 * requête `/api/*`.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import TerritoireView from '@/views/TerritoireView.vue'
import VarianteCahierLibre from '@/fiche/prototype/VarianteCahierLibre.vue'
import {
  chargerAvec,
  runReportFraisFixture,
  territoiresFixture,
  vintagesFixture,
} from '@/payload/fixtures'
import { PAYLOAD_CHARGER_KEY } from '@/payload/usePayload'
import type { ThemeContent } from '@/fiche/content/themeContent'
import { AEDAR_SECTIONS_UNAVAILABLE_TEXT } from '@/fiche/content/themeContent'
import { MISE_A_JOUR_REQUISE_TEXT } from '@/contenu/etatSession'
import { TERRITOIRE_TEXTES } from '@/fiche/content/territoireContent'
import { CAHIER_NATIVE_RENDER } from '@/fiche/prototype/cahierNativeRenderContext'
import { routes } from '@/router'
import { projeterRequeteExport } from '@/fiche/prototype/cahierExportCapture'
import { ressourcesAedarFixture } from './helpers/aedarV2Fixture'
import {
  creerApiV2Fixture,
  type FakeFetchV2,
  type RessourceV2Fixture,
  type ValeurCelluleV2,
} from './helpers/v2ApiFixture'
import type { Payload, Territoire } from '@/payload/types'

const PAYLOAD_SHELL: Payload = {
  territoires: territoiresFixture,  runReport: runReportFraisFixture,
  vintages: vintagesFixture,}

const TERRITOIRES: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: '200000001', classe_densite_code: '3' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', departement: '22', epci: '200000001', classe_densite_code: '3' },
  { territoire: '22003', type: 'commune', nom: 'Commune C', departement: '22', epci: '200000001', classe_densite_code: '2' },
  { territoire: '22004', type: 'commune', nom: 'Commune D', departement: '22', epci: null, classe_densite_code: '4' },
  { territoire: '29001', type: 'commune', nom: 'Commune E', departement: '29', epci: null, classe_densite_code: '4' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', departement: '22', epci: null },
  { territoire: '22', type: 'departement', nom: 'Département 22', departement: '22', epci: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
]

const pct = (value: number): ValeurCelluleV2 => ({ numerateur: value, denominateur: 100, statut: 'measured' })
const par1000 = (value: number): ValeurCelluleV2 => ({ numerateur: value, denominateur: 1000, statut: 'measured' })

function ressources(): RessourceV2Fixture[] {
  return [
    ...ressourcesAedarFixture(),
    {
      id: 'reseaux_par_habitant', unit: 'km / 1 000 hab.', composable: true,
      axes: { mode: ['t', 'b', 'c'] },
      sources: [{ source_id: 'osm_reseaux', vintage_id: '2026-08', observation_date: '2026-08-05', publication_date: '2026-08-06', license: 'ODbL', attribution: 'OpenStreetMap' }],
      valeurs: (membre, coords) => par1000(coords.mode === 't'
        ? (membre.type === 'region' ? 500 : membre.type === 'epci' ? 100 : 12)
        : coords.mode === 'b' ? 8 : 80),
    },
    {
      id: 'reseaux', unit: 'km', composable: false, axes: { mode: ['t', 'b', 'c'] }, combinaison: 'somme',
      sources: [{ source_id: 'osm_reseaux', vintage_id: '2026-08', observation_date: '2026-08-05', publication_date: '2026-08-06', license: 'ODbL', attribution: 'OpenStreetMap' }],
      valeurs: (_membre, coords) => (coords.mode === 't' ? 10 : coords.mode === 'b' ? 6 : 30),
    },
    {
      id: 'offre_cyclable_par_habitant', unit: 'km / 1 000 hab', composable: true,
      axes: { mesure: ['protege', 'partage'] },
      sources: [{ source_id: 'amenagements_cyclables', vintage_id: '2026-08', observation_date: '2026-08-07', publication_date: '2026-08-07', license: 'ODbL', attribution: 'Geovelo' }],
      valeurs: (_membre, coords) => par1000(coords.mesure === 'protege' ? 5 : 3),
    },
    {
      id: 'offre_cyclable', unit: 'km', composable: false,
      axes: { mesure: ['protege', 'partage', 'total'] }, combinaison: 'somme',
      sources: [{ source_id: 'amenagements_cyclables', vintage_id: '2026-08', observation_date: '2026-08-07', publication_date: '2026-08-07', license: 'ODbL', attribution: 'Geovelo' }],
      valeurs: (_membre, coords) => (coords.mesure === 'protege' ? 4 : coords.mesure === 'partage' ? 2 : 6),
    },
    {
      id: 'offre_tc', unit: '%', composable: true,
      sources: [{ source_id: 'korrigo', vintage_id: '2026-02', observation_date: '2026-02-28', publication_date: '2026-08-06', license: 'ODbL', attribution: 'Bretagne Mobilité' }],
      valeurs: (membre) => pct(membre.type === 'region' ? 99 : membre.type === 'epci' ? 70
        : membre.id === '22001' ? 57.3 : membre.id === '22002' ? 40 : 50),
    },
    {
      id: 'raccordement_courbe', unit: '%', composable: false,
      axes: { duree: ['t0000', 't0090', 't0360'] }, combinaison: 'moyenne_des_valeurs',
      sources: [{ source_id: 'raccordement_gtfs', vintage_id: '2026-10', observation_date: '2026-10-10', publication_date: '2026-10-10', license: 'ODbL', attribution: 'Lusk' }],
      valeurs: (membre, coords) => {
        const base = membre.id === '22001' ? [0.05, 0.2, 0.6] : membre.id === '22002' ? [0.1, 0.4, 0.8] : [0.02, 0.15, 0.5]
        return base[coords.duree === 't0000' ? 0 : coords.duree === 't0090' ? 1 : 2]!
      },
    },
  ]
}

function installerFetch(): FakeFetchV2 {
  const fixture = creerApiV2Fixture({ reference: TERRITOIRES, ressources: ressources() })
  // Les sidecars statiques des cartes (légendes) sont hors API : 404 honnête,
  // jamais une requête API inattendue.
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.startsWith('/api/')) return fixture(input as string)
    return new Response('', { status: 404 })
  }) as unknown as FakeFetchV2
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function installerFetchAvecPanne(predicat: (url: string) => boolean): FakeFetchV2 {
  const fixture = creerApiV2Fixture({ reference: TERRITOIRES, ressources: ressources() })
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (predicat(url)) {
      return new Response(JSON.stringify({
        detail: { code: 'reference_perimee', message: 'Référence mise à jour.' },
      }), { status: 409, headers: { 'Content-Type': 'application/json' } })
    }
    if (url.startsWith('/api/')) return fixture(input as string)
    return new Response('', { status: 404 })
  }) as unknown as FakeFetchV2
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** Fixture whose selected URLs stay pending until the test releases them (#1561). */
function installerFetchAvecAttente(doitAttendre: (url: string) => boolean): {
  fetchMock: FakeFetchV2
  libererTout: () => void
} {
  const fixture = creerApiV2Fixture({ reference: TERRITOIRES, ressources: ressources() })
  const attentes: Array<() => void> = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.startsWith('/api/') && doitAttendre(url)) {
      await new Promise<void>((resolve) => { attentes.push(resolve) })
    }
    if (url.startsWith('/api/')) return fixture(input as string)
    return new Response('', { status: 404 })
  }) as unknown as FakeFetchV2
  vi.stubGlobal('fetch', fetchMock)
  return {
    fetchMock,
    libererTout: () => {
      while (attentes.length > 0) attentes.shift()!()
    },
  }
}

async function monter(chemin: string) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(chemin)
  await router.isReady()
  const wrapper = mount(TerritoireView, { global: { plugins: [router] } })
  for (let tour = 0; tour < 40; tour += 1) {
    await flushPromises()
    if (wrapper.find('.cahier-page').exists()
      || wrapper.find('.etat-erreur').exists()
      || wrapper.text().includes('Territoire introuvable')) break
  }
  return { router, wrapper }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('TerritoireView — Cahier Mobilité v2 + lien Atelier (#1505)', () => {
  it('lit le Cahier v2 et aucun onglet de thème v1', async () => {
    const fetchMock = installerFetch()
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite#p=partage-de-lespace-public')

    expect(wrapper.get('.fiche-en-tete h1').text()).toBe('Commune A')
    expect(wrapper.find('.theme-tabs').exists()).toBe(false)
    expect(wrapper.find('.fiche-lien-atelier').exists()).toBe(false)
    expect(wrapper.get('.echelle-territoriale').text()).toContain('EPCI X')
    expect(wrapper.find('.mobilite-comparison-bars').exists()).toBe(true)

    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    const apiUrls = urls.filter((url) => url.startsWith('/api/') || url.includes('/data/'))
    expect(apiUrls.length).toBeGreaterThan(0)
    for (const url of apiUrls) expect(url.startsWith('/api/v2/'), url).toBe(true)
    expect(apiUrls.some((url) => url.includes('/api/resources') || url.includes('/api/theme'))).toBe(false)
    expect(apiUrls.some((url) => url.includes('/data/'))).toBe(false)
    // Une seule lecture par ressource pour toute la page (couche partagée).
    const values = apiUrls.filter((url) => url.startsWith('/api/v2/values/'))
    expect(new Set(values).size).toBe(values.length)
    wrapper.unmount()
  })

  it('résout ?comparaison=densite sur la référence v2 et transmet la référence par la loi', async () => {
    installerFetch()
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite&comparaison=densite#p=partage-de-lespace-public')
    const content = wrapper.findComponent(VarianteCahierLibre).props('content') as ThemeContent
    const networks = content.units[1]!.sections[0]!
    if (networks.evidence?.kind !== 'mobilite-networks') throw new Error('Réseaux attendus')
    expect(networks.evidence.figure.comparisonLabel).toBe('Moyenne poolée des petites villes bretonnes')
    const bike = networks.evidence.figure.categories.find((category) => category.key === 'bike')!
    expect(bike.value.fact.comparison?.reference?.kind).toBe('moyenne_poolee')
    expect(bike.value.fact.comparison?.rank).toMatchObject({ position: 1, size: 2 })
    wrapper.unmount()
  })

  it('garde le Cahier monté quand la comparaison change (constructeur ouvert)', async () => {
    installerFetch()
    const { router, wrapper } = await monter('/territoire/commune/22001?theme=mobilite#p=partage-de-lespace-public')
    expect(wrapper.find('.cahier-page').exists()).toBe(true)
    await router.replace({ query: { theme: 'mobilite', comparaison: 'densite' }, hash: '#p=partage-de-lespace-public' })
    await Promise.resolve()
    // Aucun squelette de chargement ne remplace le Cahier : le dialogue du
    // constructeur et la page restent montés pendant la nouvelle acquisition.
    expect(wrapper.find('.fiche-chargement-contenu').exists()).toBe(false)
    expect(wrapper.find('.cahier-page').exists()).toBe(true)
    for (let tour = 0; tour < 40; tour += 1) await flushPromises()
    const content = wrapper.findComponent(VarianteCahierLibre).props('content') as ThemeContent
    const networks = content.units[1]!.sections[0]!
    if (networks.evidence?.kind !== 'mobilite-networks') throw new Error('Réseaux attendus')
    expect(networks.evidence.figure.comparisonLabel).toBe('Moyenne poolée des petites villes bretonnes')
    wrapper.unmount()
  })

  it('réacquiert toutes les pages quand la comparaison change (EPCI → Bretagne → aucun groupe)', async () => {
    const fetchMock = installerFetch()
    const { router, wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    const content = () => wrapper.findComponent(VarianteCahierLibre).props('content') as ThemeContent
    const attendre = async (
      predicat: (valeur: ThemeContent) => boolean,
      message: string,
    ): Promise<ThemeContent> => {
      for (let tour = 0; tour < 100; tour += 1) {
        await flushPromises()
        const valeur = content()
        if (predicat(valeur)) return valeur
      }
      const dernier = content()
      throw new Error(`${message} — reseau=${JSON.stringify(reseau(dernier)?.comparison)} couverture=${JSON.stringify(couverture(dernier)?.comparison)}`)
    }
    const reseau = (valeur: ThemeContent) => {
      const section = valeur.units[1]?.sections.find((candidat) => candidat.evidence?.kind === 'mobilite-networks')
      if (section?.evidence?.kind !== 'mobilite-networks') return null
      return section.evidence.figure.categories.find((candidat) => candidat.key === 'walkTransit')?.value.fact ?? null
    }
    const couverture = (valeur: ThemeContent) => {
      const section = valeur.units[2]?.sections.find((candidat) => candidat.evidence?.kind === 'mobilite-share')
      return section?.evidence?.kind === 'mobilite-share' ? section.evidence.value.fact : null
    }

    // Charge la page 1 puis la page 2 (page visible).
    await router.replace({ query: { theme: 'mobilite' }, hash: '#p=partage-de-lespace-public' })
    const initial = await attendre((valeur) => reseau(valeur)?.comparison?.reference?.value === 100,
      'Référence officielle EPCI attendue sur la page 2')
    expect(reseau(initial)?.value).toBeCloseTo(12, 9)

    await router.replace({
      query: { theme: 'mobilite', comparaison: 'bretagne' },
      hash: '#p=partage-de-lespace-public',
    })
    const bretagne = await attendre(
      (valeur) => reseau(valeur)?.comparison?.reference?.value === 500
        && couverture(valeur)?.comparison?.reference?.value === 99,
      'Références officielles région attendues sur les pages 2 et 3 après Bretagne',
    )
    expect(reseau(bretagne)?.value).toBeCloseTo(12, 9)
    expect(couverture(bretagne)?.value).toBeCloseTo(57.3, 9)

    await router.replace({
      query: { theme: 'mobilite', comparaison: '' },
      hash: '#p=partage-de-lespace-public',
    })
    const sansGroupe = await attendre(
      (valeur) => reseau(valeur)?.comparison === null && couverture(valeur)?.comparison === null,
      'Aucune comparaison ne doit subsister sur les pages 2 et 3 sans groupe',
    )
    expect(reseau(sansGroupe)?.value).toBeCloseTo(12, 9)
    expect(couverture(sansGroupe)?.value).toBeCloseTo(57.3, 9)
    // La page 1 garde aussi ses lectures sous la nouvelle signature.
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls.some((url) => url.includes('/api/v2/values/aedar_diversite'))).toBe(true)
    wrapper.unmount()
  })

  it('recharge une page en échec en arrière-plan : la visiter la réacquiert et montre l’erreur typée (jamais un silence chargé)', async () => {
    const fixture = creerApiV2Fixture({ reference: TERRITOIRES, ressources: ressources() })
    let panneOffreTc = true
    let appelsOffreTc = 0
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/v2/values/offre_tc')) {
        appelsOffreTc += 1
        if (panneOffreTc) {
          return new Response(JSON.stringify({ detail: { message: 'boom' } }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          })
        }
      }
      if (url.startsWith('/api/')) return fixture(url)
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { router, wrapper } = await monter('/territoire/commune/22001?theme=mobilite#p=partage-de-lespace-public')
    await flushPromises()
    const content = () => wrapper.findComponent(VarianteCahierLibre).props('content') as ThemeContent
    // Le préchargement de la page 3 échoue déjà silencieusement.
    const reseau = (valeur: ThemeContent) => {
      const section = valeur.units[1]?.sections.find((candidat) => candidat.evidence?.kind === 'mobilite-networks')
      if (section?.evidence?.kind !== 'mobilite-networks') return null
      return section.evidence.figure.categories.find((candidat) => candidat.key === 'walkTransit')?.value.fact ?? null
    }
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (reseau(content())?.comparison?.reference?.value === 100) break
    }
    expect(reseau(content())?.comparison?.reference?.value).toBe(100)

    await router.replace({
      query: { theme: 'mobilite', comparaison: 'bretagne' },
      hash: '#p=partage-de-lespace-public',
    })
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (reseau(content())?.comparison?.reference?.value === 500) break
    }
    expect(reseau(content())?.comparison?.reference?.value).toBe(500)
    for (let tour = 0; tour < 20; tour += 1) await flushPromises()

    const avantVisite = appelsOffreTc
    await router.replace({
      query: { theme: 'mobilite', comparaison: 'bretagne' },
      hash: '#p=offre-transports-commun',
    })
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (wrapper.find('.etat-erreur').exists() && appelsOffreTc > avantVisite) break
    }
    expect(appelsOffreTc).toBeGreaterThan(avantVisite)
    expect(wrapper.find('.etat-erreur').text()).toContain(TERRITOIRE_TEXTES.erreurDonnees)
    expect(wrapper.find('.etat-erreur button').exists()).toBe(true)
    expect(wrapper.find('.mobilite-raccordement-curve').exists()).toBe(false)
    // #1561 — une page en échec montre son erreur, jamais « Chargement des données… ».
    expect(wrapper.text()).not.toContain('Chargement des données')

    panneOffreTc = false
    await wrapper.get('.etat-erreur button').trigger('click')
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (wrapper.find('.mobilite-raccordement-curve').exists()) break
    }
    expect(wrapper.find('.etat-erreur').exists()).toBe(false)
    expect(wrapper.find('.mobilite-raccordement-curve').exists()).toBe(true)
    wrapper.unmount()
  })

  it('ignore une acquisition visible périmée qui échoue après la page suivante', async () => {
    const fixture = creerApiV2Fixture({ reference: TERRITOIRES, ressources: ressources() })
    let liberer: (() => void) | undefined
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/v2/values/reseaux_par_habitant')) {
        await new Promise<void>((resolve) => { liberer = resolve })
        return new Response(JSON.stringify({ detail: { code: 'validation_error', message: 'boom' } }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url.startsWith('/api/')) return fixture(url)
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { router, wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    expect(wrapper.find('.cahier-page').exists()).toBe(true)
    await router.replace({ query: { theme: 'mobilite' }, hash: '#p=partage-de-lespace-public' })
    await flushPromises()
    await router.replace({ query: { theme: 'mobilite' }, hash: '#p=offre-transports-commun' })
    for (let tour = 0; tour < 100; tour += 1) {
      await flushPromises()
      if (wrapper.find('.mobilite-raccordement-curve').exists()) break
    }
    expect(wrapper.find('.mobilite-raccordement-curve').exists()).toBe(true)
    liberer?.()
    for (let tour = 0; tour < 20; tour += 1) await flushPromises()
    expect(wrapper.find('.etat-erreur').exists()).toBe(false)
    expect(wrapper.find('.fiche-chargement-contenu').exists()).toBe(false)
    expect(wrapper.get('.cahier-page').attributes('id')).toBe('figure-offre-transports-commun')
    wrapper.unmount()
  })

  it('rend la page 1 AEDAR depuis la couche v2 sans la note d’indisponibilité', async () => {
    installerFetch()
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    const content = wrapper.findComponent(VarianteCahierLibre).props('content') as ThemeContent
    const sections = content.units[0]!.sections
    expect(sections.map((section) => section.key)).toEqual([
      'aedar-car-overview', 'aedar-diversity-loss', 'aedar-access',
      'aedar-equipment-profile', 'aedar-equipment-explorer',
    ])
    const access = sections.find((section) => section.key === 'aedar-access')!
    if (access.evidence?.kind !== 'aedar-access') throw new Error('Rampes AEDAR attendues')
    expect(access.evidence.ramps.map((ramp) => ramp.rampKey)).toEqual(['diversity', 'volume'])
    expect(access.evidence.ramps[0]!.territory.car[2]).toBeCloseTo((50 + 2 * 10 + 5) * 1, 9)
    expect(access.evidence.ramps[0]!.reference).not.toBeNull()
    expect(access.evidence.comparisonLabel).toContain('Moyenne poolée')
    expect(wrapper.get('.cahier-page').text()).not.toContain(AEDAR_SECTIONS_UNAVAILABLE_TEXT)
    expect(wrapper.find('.aedar-waffle-tile').exists()).toBe(true)
    wrapper.unmount()
  })

  it('affiche l’état vide honnête pour un territoire ou un type absent de la référence v2', async () => {
    const fetchMock = installerFetch()
    const { wrapper } = await monter('/territoire/commune/99999')
    expect(wrapper.text()).toContain('Territoire introuvable.')
    // Seuls la référence et le catalogue sont lus ; aucune valeur de ressource.
    expect(fetchMock.mock.calls.some((call) => String(call[0]).startsWith('/api/v2/values/'))).toBe(false)
    wrapper.unmount()
  })

  it('affiche l’état de rechargement sur 409 d’une lecture de faits', async () => {
    installerFetchAvecPanne((url) => url.startsWith('/api/v2/values/reseaux_par_habitant'))
    // La page visible lit ses Cellules d'abord : on ouvre la page 2, qui porte
    // `reseaux_par_habitant` (le préchargement des autres pages reste muet).
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite#p=partage-de-lespace-public')
    expect(wrapper.get('.fiche-notice').text()).toBe(MISE_A_JOUR_REQUISE_TEXT)
    expect(wrapper.get('.etat-erreur').text()).toContain(TERRITOIRE_TEXTES.erreurDonnees)
    expect(wrapper.get('.etat-erreur').text()).not.toContain('HTTP 409')
    expect(wrapper.find('.etat-erreur button').exists()).toBe(false)
    wrapper.unmount()
  })

  it('affiche l’état de rechargement sur 409 d’une lecture AEDAR', async () => {
    installerFetchAvecPanne((url) => url.startsWith('/api/v2/values/aedar_diversite'))
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    expect(wrapper.get('.fiche-notice').text()).toBe(MISE_A_JOUR_REQUISE_TEXT)
    expect(wrapper.get('.etat-erreur').text()).toContain(TERRITOIRE_TEXTES.erreurDonnees)
    expect(wrapper.find('.etat-erreur button').exists()).toBe(false)
    wrapper.unmount()
  })

  it('affiche l’état de rechargement sur 409 d’une lecture optionnelle (aedar_part)', async () => {
    installerFetchAvecPanne((url) => url.startsWith('/api/v2/values/aedar_part'))
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    expect(wrapper.get('.fiche-notice').text()).toBe(MISE_A_JOUR_REQUISE_TEXT)
    expect(wrapper.get('.etat-erreur').text()).toContain(TERRITOIRE_TEXTES.erreurDonnees)
    expect(wrapper.find('.etat-erreur button').exists()).toBe(false)
    wrapper.unmount()
  })

  it('re-rend le corps natif PDF depuis la capture gelée sans aucune requête /api/*', async () => {
    const fetchMock = installerFetch()
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite#p=offre-transports-commun')
    const shell = wrapper.findComponent(VarianteCahierLibre)
    const exposed = ((shell.vm as unknown as { $?: { exposed?: unknown } }).$?.exposed ?? shell.vm) as {
      captureSection: (key: string) => unknown
    }
    const capture = exposed.captureSection('visiter-la-bretagne')
    expect(capture).toBeTruthy()
    const projected = projeterRequeteExport(capture as never, [])
    expect(projected.status).toBe('ready')
    if (projected.status !== 'ready') return
    const snapshot = projected.request.capture.nativeRender
    expect(snapshot).toBeTruthy()
    if (!snapshot) return
    wrapper.unmount()

    // L'interface est démontée ; toute nouvelle requête /api/* serait une
    // acquisition déclenchée par le rendu natif, jamais par la capture gelée.
    const fetches: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      fetches.push(String(input))
      return new Response('', { status: 404 })
    }))
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/')
    const frozen = mount(VarianteCahierLibre, {
      props: {
        content: snapshot.content,
        pagination: { currentPage: 1, totalPages: 1, entries: [] },
        layoutVariant: snapshot.layoutVariant,
        presentation: snapshot.presentation,
        aedarAccessEnabled: true,
        aedarChapterActive: false,
        aedarStatus: 'ready',
        comparisonStatus: 'ready',
        nativeComparisonStatus: 'ready',
      },
      global: {
        plugins: [router],
        provide: {
          [CAHIER_NATIVE_RENDER as symbol]: {
            modes: [],
            typequ: projected.request.capture.nativeSelection?.typequ ?? null,
            horizonMinutes: projected.request.capture.nativeSelection?.horizonMinutes ?? null,
            comparisonVisible: projected.request.capture.aedar?.comparisonVisible ?? false,
            comparisonEligible: projected.request.capture.comparison.eligible,
            sectionIndex: snapshot.sectionIndex,
            carMap: null,
            assets: {},
            comparisonNone: projected.request.capture.comparison.none ?? false,
            barToggles: {},
          },
        },
      },
    })
    await flushPromises()
    expect(frozen.find('.mobilite-raccordement-curve').exists()).toBe(true)
    expect(fetches.filter((url) => url.includes('/api/'))).toEqual([])
    expect(fetchMock.mock.calls.some((call) => String(call[0]).startsWith('/api/')))
      .toBe(true) // la session partagée avait déjà lu les valeurs avant l'export
    frozen.unmount()
  })

  it('lit la page visible d’abord puis précharge les autres pages', async () => {
    const fetchMock = installerFetch()
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      const urls = fetchMock.mock.calls.map((call) => String(call[0]))
      if (urls.some((url) => url.startsWith('/api/v2/values/reseaux?'))) break
    }
    const values = fetchMock.mock.calls.map((call) => String(call[0]))
      .filter((url) => url.startsWith('/api/v2/values/'))
    const indexPage1 = values.findIndex((url) => url.includes('/aedar_diversite?'))
    const indexPage2 = values.findIndex((url) => url.includes('/reseaux_par_habitant?'))
    expect(indexPage1).toBeGreaterThanOrEqual(0)
    expect(indexPage2).toBeGreaterThan(indexPage1)
    // Aucune Cellule des pages 2/3 n'est demandée avant que la page 1 n'ait
    // rendu ses propres lectures.
    const premiereAutre = values.findIndex((url) => !/\/aedar_(?:diversite|volume|part|moyenne|distribution)\?/.test(url))
    expect(premiereAutre).toBeGreaterThan(values.findIndex((url) => url.includes('/aedar_diversite?')))
    wrapper.unmount()
  })

  it('relit la gaufre à l’horizon choisi quand l’horizon change', async () => {
    const fetchMock = installerFetch()
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    const avant = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(avant.some((url) => url.includes('/api/v2/values/aedar_part?')
      && url.includes('horizon=15'))).toBe(true)
    await wrapper.get('.aedar-travel-time-selector button[aria-label="20 minutes"]').trigger('click')
    for (let tour = 0; tour < 40; tour += 1) {
      await flushPromises()
      const urls = fetchMock.mock.calls.map((call) => String(call[0]))
      if (urls.some((url) => url.startsWith('/api/v2/values/aedar_part?')
        && url.includes('horizon=20'))) break
    }
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    const parts = urls.filter((url) => url.startsWith('/api/v2/values/aedar_part?'))
    expect(parts).toHaveLength(2)
    expect(parts.every((url) => url.includes('&horizon='))).toBe(true)
    expect(parts.some((url) => url.includes('horizon=15'))).toBe(true)
    expect(parts.some((url) => url.includes('horizon=20'))).toBe(true)
    const content = wrapper.findComponent(VarianteCahierLibre).props('content') as ThemeContent
    const profile = content.units[0]!.sections.find((section) => section.key === 'aedar-equipment-profile')
    if (profile?.evidence?.kind !== 'aedar-equipment-profile') throw new Error('Profil AEDAR attendu')
    const boulangerie = profile.evidence.facts.find((fact) => fact.typequ === 'B207')
    expect(boulangerie?.measures['count_20_walk_share']).toBeCloseTo(0.38, 9)
    expect(boulangerie?.measures['count_15_walk_share']).toBeNull()
    wrapper.unmount()
  })

  it('affiche l’erreur typée et réessaie la lecture référence/catalogue', async () => {
    const fixture = creerApiV2Fixture({ reference: TERRITOIRES, ressources: ressources() })
    let echecsCatalogue = 1
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/v2/catalogue' && echecsCatalogue > 0) {
        echecsCatalogue -= 1
        return new Response('{}', { status: 503 })
      }
      if (url.startsWith('/api/')) return fixture(url)
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    expect(wrapper.find('.fiche-en-tete .etat-erreur').exists()).toBe(true)
    expect(wrapper.text()).toContain(TERRITOIRE_TEXTES.erreurChargement)
    expect(wrapper.text()).not.toContain('HTTP 503')
    await wrapper.get('.bouton-reessayer').trigger('click')
    for (let tour = 0; tour < 40; tour += 1) {
      await flushPromises()
      if (wrapper.find('.cahier-page').exists()) break
    }
    expect(wrapper.find('.fiche-en-tete .etat-erreur').exists()).toBe(false)
    expect(wrapper.get('.fiche-en-tete h1').text()).toBe('Commune A')
    expect(fetchMock.mock.calls.filter(([url]) => String(url) === '/api/v2/catalogue')).toHaveLength(2)
    wrapper.unmount()
  })

  it('la fiche Région n’a aucun contrôle de comparaison', async () => {
    installerFetch()
    const { router, wrapper } = await monter(
      '/territoire/region/53?theme=mobilite&comparaison=bretagne',
    )
    expect(wrapper.find('.bouton-comparaison').exists()).toBe(false)
    // Le paramètre est retiré : la Région n'a pas de comparaison.
    expect(router.currentRoute.value.query.comparaison).toBeUndefined()
    wrapper.unmount()
  })

  it('dessine la structure et les chargements AEDAR avant les Cellules, sans « indisponible » (#1561)', async () => {
    const { libererTout } = installerFetchAvecAttente((url) =>
      url.startsWith('/api/v2/values/aedar_diversite?') || url.startsWith('/api/v2/values/aedar_part?'))
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    expect(wrapper.find('.cahier-page').exists()).toBe(true)
    expect(wrapper.find('.fiche-chargement-contenu').exists()).toBe(false)
    const placeholders = wrapper.findAll('.evidence-placeholder')
    expect(placeholders.length).toBeGreaterThan(0)
    expect(placeholders.every((placeholder) => /Chargement des données/i.test(placeholder.text()))).toBe(true)
    expect(placeholders.some((placeholder) => /indisponible/i.test(placeholder.text()))).toBe(false)
    expect(wrapper.find('.aedar-waffle-grid').exists()).toBe(false)

    libererTout()
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (wrapper.find('.aedar-waffle-grid').exists() && wrapper.find('.summary-metrics').exists()) break
    }
    expect(wrapper.find('.aedar-waffle-grid').exists()).toBe(true)
    expect(wrapper.find('.summary-metrics').exists()).toBe(true)
    expect(wrapper.get('.cahier-page').text()).not.toContain(AEDAR_SECTIONS_UNAVAILABLE_TEXT)
    wrapper.unmount()
  })

  it('marque la gaufre en chargement au changement d’horizon, jamais « indisponible » (#1561)', async () => {
    const { libererTout } = installerFetchAvecAttente((url) =>
      url.startsWith('/api/v2/values/aedar_part?') && url.includes('horizon=20'))
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (wrapper.find('.aedar-waffle-grid').exists()) break
    }
    expect(wrapper.find('.aedar-waffle-grid').exists()).toBe(true)
    await wrapper.get('.aedar-travel-time-selector button[aria-label="20 minutes"]').trigger('click')
    for (let tour = 0; tour < 10; tour += 1) await flushPromises()
    const choix = wrapper.get('.aedar-travel-time-selector button[aria-label="20 minutes"]')
    expect(choix.attributes('aria-pressed')).toBe('true')
    const etat = wrapper.find('.aedar-waffle-state')
    expect(etat.exists()).toBe(true)
    expect(etat.text()).toMatch(/Chargement de la répartition pour 20 minutes/i)
    expect(etat.text()).not.toMatch(/indisponible/i)
    expect(wrapper.find('.aedar-waffle-grid').exists()).toBe(false)

    libererTout()
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (wrapper.find('.aedar-waffle-grid').exists()) break
    }
    expect(wrapper.find('.aedar-waffle-state').exists()).toBe(false)
    const grille = wrapper.get('.aedar-waffle-grid')
    expect(grille.attributes('aria-label')).toMatch(/20 minutes/i)
    wrapper.unmount()
  })

  it('honore un changement d’horizon fait avant la fin des synthèses (#1561)', async () => {
    const { fetchMock, libererTout } = installerFetchAvecAttente((url) =>
      url.startsWith('/api/v2/values/aedar_diversite?'))
    const { wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (wrapper.find('.aedar-waffle-grid').exists()) break
    }
    expect(wrapper.find('.aedar-waffle-grid').exists()).toBe(true)
    expect(wrapper.find('[data-section="aedar-access"] .evidence-placeholder').exists()).toBe(true)
    await wrapper.get('.aedar-travel-time-selector button[aria-label="20 minutes"]').trigger('click')
    for (let tour = 0; tour < 40; tour += 1) {
      await flushPromises()
      if (wrapper.find('.aedar-waffle-grid').exists()) break
    }
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls.some((url) => url.startsWith('/api/v2/values/aedar_part?') && url.includes('horizon=20'))).toBe(true)
    const grille = wrapper.get('.aedar-waffle-grid')
    expect(grille.attributes('aria-label')).toMatch(/20 minutes/i)

    libererTout()
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (wrapper.find('.summary-metrics').exists()) break
    }
    expect(wrapper.find('.summary-metrics').exists()).toBe(true)
    wrapper.unmount()
  })

  it('passe la comparaison en chargement sans bloquer la structure ni afficher « indisponible » (#1561)', async () => {
    installerFetch()
    const { router, wrapper } = await monter('/territoire/commune/22001?theme=mobilite')
    for (let tour = 0; tour < 80; tour += 1) {
      await flushPromises()
      if (wrapper.find('.summary-metrics').exists() && wrapper.find('.aedar-waffle-grid').exists()) break
    }
    expect(wrapper.find('.summary-metrics').exists()).toBe(true)
    await router.replace({ query: { theme: 'mobilite', comparaison: 'densite' } })
    // The watcher marks the comparison figures loading and yields a paint
    // before recomputing: the Cahier structure stays, with a loading state.
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.cahier-page').exists()).toBe(true)
    const etats = wrapper.findAll('.evidence-placeholder, .cahier-section-state')
    expect(etats.some((etat) => /Chargement des données/i.test(etat.text()))).toBe(true)
    expect(etats.some((etat) => /indisponible/i.test(etat.text()))).toBe(false)

    for (let tour = 0; tour < 100; tour += 1) {
      await flushPromises()
      if (wrapper.find('.summary-metrics').exists()
        && wrapper.findAll('.evidence-placeholder').length === 0) break
    }
    expect(wrapper.find('.summary-metrics').exists()).toBe(true)
    expect(wrapper.findAll('.evidence-placeholder').length).toBe(0)
    expect(wrapper.get('.cahier-page').text()).not.toContain(AEDAR_SECTIONS_UNAVAILABLE_TEXT)
    wrapper.unmount()
  })

  it('garde l’en-tête et le pied global autour du Cahier', async () => {
    installerFetch()
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/territoire/commune/22001?theme=mobilite')
    await router.isReady()
    const wrapper = mount(App, {
      global: {
        plugins: [router],
        provide: { [PAYLOAD_CHARGER_KEY]: chargerAvec(PAYLOAD_SHELL) },
      },
    })
    for (let tour = 0; tour < 60; tour += 1) {
      await flushPromises()
      if (wrapper.find('.cahier-page').exists()) break
    }
    expect(wrapper.find('header.en-tete').exists()).toBe(true)
    expect(wrapper.find('footer.pied').exists()).toBe(true)
    expect(wrapper.find('.cahier-page').exists()).toBe(true)
    wrapper.unmount()
  })
})
