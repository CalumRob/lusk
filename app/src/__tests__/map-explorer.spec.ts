import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { flushPromises, mount } from '@vue/test-utils'

import { createMemoryHistory, createRouter } from 'vue-router'

import { afterEach, describe, expect, it, vi } from 'vitest'

import MapExplorer from '../components/carte/MapExplorer.vue'
import { COULEUR_NEUTRE, LARGEUR_CONTOUR } from '../carte/couleurs'
import type { Couche } from '../carte/coucheModel'
import {
  histoiresDemographieFixture,
  indicateursDemographieFixture,
  indicateursHabitatFixture,
  mapGrantFactsProgrammesFixture,
  mapMembershipsProgrammesFixture,
  territoiresFixture,
  vintagesFixture,
} from '../payload/fixtures'
import type { Payload } from '../payload/types'
import { chargerCohorteScalaire } from '../payload/scalarCohort'
import { asReadEnvelope } from './helpers/semanticApiFixtures'
import { routes } from '../router'
import { maplibreMock } from './setup'
import type { Masques } from '../geo/types'

/**
 * MapExplorer (ADR-0008 + layouts.md §3) — the ported shell, PMTiles swapped
 * for plain GeoJSON sources: Etalab positron vector basemap (ADR-0018, local
 * vendored style without labels, OSM attribution from the TileJSON), one
 * GeoJSON source + fill/line layers per present mask level, the ACTIVE LAYER
 * (the couche the view passes down — ADR-0019) driving the active fill
 * (Aperçu = neutral masks), and click popups (name + KPIs + « Voir la
 * fiche »). The specs assert the map contract against the structural maplibre
 * fake (setup.ts).
 */

function feature(territoire: string, nom: string) {
  return {
    type: 'Feature' as const,
    properties: { territoire, nom, type: 'commune' as const },
    geometry: { type: 'Polygon' as const, coordinates: [[[0, 0], [1, 0], [0, 0]]] },
  }
}

const masquesCommunes: Masques = {
  communes: {
    type: 'FeatureCollection',
    features: [feature('22001', 'Commune A1'), feature('22002', 'Commune D')],
  },
  epcis: null,
  departements: null,
}

const masquesDeuxNiveaux: Masques = {
  ...masquesCommunes,
  epcis: { type: 'FeatureCollection', features: [feature('200000001', 'EPCI X')] },
}

/** Deux EPCIs — les deux lignes densite du fixture (133,33 et 150) : le
 *  re-join au niveau EPCI recale ses seuils sur ces valeurs. */
const masquesDeuxEpcis: Masques = {
  ...masquesCommunes,
  epcis: {
    type: 'FeatureCollection',
    features: [feature('200000001', 'EPCI X'), feature('200000002', 'EPCI Y')],
  },
}

const payload: Payload = {
  territoires: territoiresFixture,
  indicateurs: indicateursDemographieFixture,
  histoires: histoiresDemographieFixture,
  runReport: null,
  vintages: vintagesFixture,
  programmes: null,
}

/** #892 : payload dont les lignes `densite` portent un rang de comparaison API
 *  (comparaisonApi, portée exacte déclarée) — la popup lit CE rang, jamais les
 *  colonnes statiques rang_* (qui restent présentes sur les lignes commises). */
function payloadAvecRangApi(
  rangs: Record<string, { rang: number; taille: number | null; portee: string }>,
): Payload {
  return {
    ...payload,
    indicateurs: indicateursDemographieFixture.map((row) =>
      row.key === 'densite' && rangs[row.territoire]
        ? { ...row, comparaisonApi: rangs[row.territoire] }
        : row,
    ),
  }
}

/** Le payload avec l'onglet programmes — le cohort NATIF de l'API (#893 :
 *  mapMemberships + mapGrantFacts, aucun repli statique) + un fait de
 *  subvention 22002 (12 000 €) pour que la choroplèthe ait des valeurs. */
const payloadProgrammes: Payload = {
  ...payload,
  programmes: { mapMemberships: mapMembershipsProgrammesFixture },
  mapGrantFacts: mapGrantFactsProgrammesFixture.map((fait) =>
    fait.territoire === '22002' ? { ...fait, value: 12000 } : fait),
}

/** The Démographie densité layer — the previous config's equivalent, as a Couche. */
const coucheDensite: Couche = {
  source: 'indicateur',
  clef: 'densite',
  detail: null,
  libelle: 'Densité de population',
  parDefaut: false,
  sousGroupe: 'trajectoire-demographique',
  storyKey: null,
}

/** The Démographie default layer — the first declared story scalar (ADR-0019 α rule). */
const coucheTauxSoldeNaturel: Couche = {
  source: 'histoire',
  clef: 'taux_solde_naturel',
  detail: null,
  libelle: 'taux_solde_naturel',
  parDefaut: true,
  sousGroupe: 'trajectoire-demographique',
  storyKey: 'trajectoire-demographique',
}

async function monter(overrides: Record<string, unknown> = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/carte')
  await router.isReady()
  const wrapper = mount(MapExplorer, {
    props: {
      masques: masquesCommunes,
      payload,
      theme: null,
      couche: null,
      niveau: 'communes',
      ...overrides,
    },
    global: { plugins: [router] },
  })
  await flushPromises()
  const carte = maplibreMock.instancesCarteMaple.at(-1)
  carte?.fire('load')
  await flushPromises()
  return { wrapper, carte }
}

afterEach(() => {
  maplibreMock.instancesCarteMaple.length = 0
  maplibreMock.instancesPopups.length = 0
})

describe('MapExplorer — the basemap (ADR-0018)', () => {
  it('initializes with the vendored Etalab positron style (local, no remote CARTO)', async () => {
    const { carte } = await monter()

    // Le style est servi localement (app/public/positron-nolabels.json) — la
    // carte ne parle jamais au CDN CARTO ; les tuiles vecteur viennent d'Etalab.
    expect(carte?.options.style).toBe('/positron-nolabels.json')
  })

  it('vendored positron style: vector source from Etalab, zero symbol layers (labels dropped)', () => {
    const style = JSON.parse(
      readFileSync(join(process.cwd(), 'public', 'positron-nolabels.json'), 'utf-8'),
    ) as {
      version: number
      sources: Record<string, { type: string; url?: string }>
      layers: { type: string }[]
    }

    expect(style.version).toBe(8)
    // La source vecteur pointe sur les tuiles OpenMapTiles d'Etalab.
    const source = style.sources['openmaptiles']
    expect(source.type).toBe('vector')
    expect(source.url).toContain('openmaptiles.data.gouv.fr')
    // Les labels ont été retirés (look voyager_nolabels conservé) : aucune
    // couche symbol — MapLibre ne charge alors ni glyphs ni sprites.
    expect(style.layers.some((l) => l.type === 'symbol')).toBe(false)
  })

  it('adds a NavigationControl (keyboard-reachable map controls)', async () => {
    const { carte } = await monter()
    expect(carte?.controlesAjoutes).toHaveLength(1)
  })
})

describe('MapExplorer — the GeoJSON mask layers', () => {
  it('registers one geojson source + fill/line layers per present mask level', async () => {
    const { carte } = await monter()

    const source = carte?.sources['masques-communes'] as { type: string }
    expect(source?.type).toBe('geojson')
    const remplissage = carte?.couches['masques-communes-remplissage'] as { type?: string } | undefined
    const contour = carte?.couches['masques-communes-contour'] as { type?: string } | undefined
    expect(remplissage?.type).toBe('fill')
    expect(contour?.type).toBe('line')
    // les niveaux absents (404) ne créent ni source ni couche
    expect(carte?.sources['masques-epcis']).toBeUndefined()
    expect(carte?.couches['masques-epcis-remplissage']).toBeUndefined()
  })

  it('shows the active level and hides the others', async () => {
    const { carte } = await monter({ masques: masquesDeuxNiveaux })

    expect(carte?.misesEnPage['masques-communes-remplissage'].visibility).toBe('visible')
    expect(carte?.misesEnPage['masques-communes-contour'].visibility).toBe('visible')
    expect(carte?.misesEnPage['masques-epcis-remplissage'].visibility).toBe('none')
  })

  it('paints the mask contour as a hairline — the shared LARGEUR_CONTOUR (issue #68)', async () => {
    const { carte } = await monter()

    const contour = carte?.couches['masques-communes-contour'] as
      | { paint?: Record<string, unknown> }
      | undefined
    expect(contour?.paint?.['line-width']).toBe(LARGEUR_CONTOUR)
  })

  it('switches the visible level when the niveau prop changes', async () => {
    const { wrapper, carte } = await monter({ masques: masquesDeuxNiveaux })

    await wrapper.setProps({ niveau: 'epcis' })

    expect(carte?.misesEnPage['masques-epcis-remplissage'].visibility).toBe('visible')
    expect(carte?.misesEnPage['masques-communes-remplissage'].visibility).toBe('none')
  })
})

describe('MapExplorer — the active layer choropleth (ADR-0019)', () => {
  it('reads a scalar cohort row through the production GeoJSON join and keeps that value for hover and popup', async () => {
    const original = indicateursDemographieFixture.find((row) => row.territoire === '22001' && row.key === 'densite' && row.detail === null)!
    const page = { indicator: 'densite', label: 'Densité de population', unit: original.unit,
      direction: 'high', comparison: { indicator: 'densite' }, sources: ['src'], levels: ['commune'] } as never
    const resource = { resource_id: 'densite', theme_id: 'demographie', indicator_id: 'densite', label: 'Densité',
      unit: original.unit, direction: 'high', allowed_levels: ['commune'], sources: ['src'], shapes: ['scalar'],
      target_kinds: ['territory', 'territory_cohort'], fields: ['value', 'support_count', 'denominator_count'],
      intents: ['facts', 'fixed_comparison', 'selected_comparison'] }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/resources') return new Response(JSON.stringify({ contract: 'semantic-resource-catalogue-v1', resources: [resource] }))
      const item = JSON.parse(init?.body as string).items[0]
      const members = territoiresFixture.filter((territory) => territory.type === 'commune')
      const focal = territoiresFixture.find((territory) => territory.territoire === '22001')!
      const data = asReadEnvelope({ resource: 'densite', target: item.target,
        cohort: { territory_type: 'commune', department_id: null, epci_id: null, member_count: members.length,
          members: members.map((territory) => ({ id: territory.territoire, type: territory.type, name: territory.nom })),
          reference_content_version: 'ref-v1' }, content_version: 'scalar-v1', reference_content_version: 'ref-v1',
        descriptor: { indicator_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: original.unit,
          direction: 'high', comparison_facet: 'densite', allowed_levels: ['commune'], denominator_semantics: 'Population',
          completeness: 'sparse', descriptor_version: 'scalar-v1' },
        observations: [{ territory: { id: focal.territoire, type: focal.type, name: focal.nom }, status: 'measured', value: 9876,
          support_count: 41, denominator_count: 100,
          sources: [{ source_id: 'src', name: 'Source API', vintage_id: 'v1', version: '2026', reference_date: null, publication_date: null }] }] },
      item.target)
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2',
        results: [{ id: item.id, resource: 'densite', status: 'available', data }] }))
    }))
    const facts = await chargerCohorteScalaire('densite', 'demographie', page,
      territoiresFixture.find((territory) => territory.territoire === '22001')!, 'commune', territoiresFixture, {})
    const { carte } = await monter({
      theme: 'demographie',
      couche: coucheDensite,
      payload: { ...payload, indicateurs: facts },
    })
    const data = carte?.sourcesSetData['masques-communes']?.mock.calls.at(-1)?.[0] as {
      features: { properties: { territoire: string; valeur: number | null } }[]
    }
    expect(data.features.find((item) => item.properties.territoire === '22001')?.properties.valeur).toBe(9876)

    vi.spyOn(carte!, 'queryRenderedFeatures').mockReturnValue([{
      properties: { territoire: '22001', valeur: 9876 },
    }] as never)
    carte?.fire('mousemove', { point: {}, lngLat: { lng: 0, lat: 0 } })
    expect(maplibreMock.instancesPopups.at(-1)?.contenu).toContain('9 876')
    carte?.fire('click', { point: {}, lngLat: { lng: 0, lat: 0 } })
    expect(maplibreMock.instancesPopups.at(-1)?.contenu).toContain('9 876')
    expect(maplibreMock.instancesPopups.at(-1)?.contenu).not.toContain('1er/2')
  })

  it('paints the neutral mask fill in Aperçu (no theme, no layer)', async () => {
    const { carte } = await monter()

    expect(carte?.peintures['masques-communes-remplissage']['fill-color']).toBe(COULEUR_NEUTRE)
  })

  it('renders hostile tooltip name and value as text, not HTML', async () => {
    const hostileName = '<img src=x onerror=alert(1)>'
    const hostilePayload = {
      ...payload,
      territoires: payload.territoires.map((territoire) =>
        territoire.territoire === '22001' ? { ...territoire, nom: hostileName } : territoire,
      ),
    } as Payload
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite, payload: hostilePayload })
    vi.spyOn(carte!, 'queryRenderedFeatures').mockReturnValue([{
      properties: { territoire: '22001', valeur: 200 },
    }] as never)

    carte?.fire('mousemove', { point: {}, lngLat: { lng: 0, lat: 0 } })

    const tooltip = maplibreMock.instancesPopups.at(-1)?.contenu ?? ''
    expect(tooltip).not.toContain('<img')
    expect(tooltip).toContain('&lt;img')
    expect(tooltip).toContain('200')
  })

  it('paints the layer choropleth and joins the indicator onto the source data', async () => {
    const { wrapper, carte } = await monter()

    await wrapper.setProps({ theme: 'demographie', couche: coucheDensite })

    const peinture = carte?.peintures['masques-communes-remplissage']['fill-color'] as unknown[]
    expect(peinture[0]).toBe('case')
    const step = peinture[2] as unknown[]
    expect(step[0]).toBe('step')
    // la source active est rechargée avec les valeurs jointes
    const donnees = carte?.sourcesSetData['masques-communes']?.mock.calls.at(-1)?.[0] as {
      features: { properties: { territoire: string; valeur: number | null } }[]
    }
    const a1 = donnees.features.find((f) => f.properties.territoire === '22001')
    expect(a1?.properties.valeur).toBe(200)
    const d = donnees.features.find((f) => f.properties.territoire === '22002')
    expect(d?.properties.valeur).toBe(50)
  })

  it('joins a story-scalar layer (source histoire) onto the source data', async () => {
    const { wrapper, carte } = await monter()

    await wrapper.setProps({ theme: 'demographie', couche: coucheTauxSoldeNaturel })

    const peinture = carte?.peintures['masques-communes-remplissage']['fill-color'] as unknown[]
    expect(peinture[0]).toBe('case')
    const donnees = carte?.sourcesSetData['masques-communes']?.mock.calls.at(-1)?.[0] as {
      features: { properties: { territoire: string; valeur: number | null } }[]
    }
    const a1 = donnees.features.find((f) => f.properties.territoire === '22001')
    expect(a1?.properties.valeur).toBe(5.982905982905983)
    const d = donnees.features.find((f) => f.properties.territoire === '22002')
    expect(d?.properties.valeur).toBe(-8.080808080808081)
  })

  it('keeps neutral masks when no layer is active (a theme without a default — Économie)', async () => {
    const { wrapper, carte } = await monter()

    await wrapper.setProps({ theme: 'economie', couche: null })

    expect(carte?.peintures['masques-communes-remplissage']['fill-color']).toBe(COULEUR_NEUTRE)
  })
})

describe('MapExplorer — les couches de l’onglet « Programmes et subventions » (#282)', () => {
  it('peint le highlight catégoriel d’une couche d’adhésion (in/out — jamais une rampe)', async () => {
    const { wrapper, carte } = await monter()

    await wrapper.setProps({
      payload: payloadProgrammes,
      couche: { source: 'membre', sigle: 'ACV', libelle: 'ACV', niveau: 'communes' },
    })

    const peinture = carte?.peintures['masques-communes-remplissage']['fill-color'] as unknown[]
    expect(peinture[0]).toBe('case')
    expect(peinture[1]).toEqual(['==', ['get', 'membre'], true])
    // les données jointes portent le booléen membre — pas un nombre, pas une rampe
    const donnees = carte?.sourcesSetData['masques-communes']?.mock.calls.at(-1)?.[0] as {
      features: { properties: { territoire: string; membre: boolean } }[]
    }
    const a1 = donnees.features.find((f) => f.properties.territoire === '22001')
    const d = donnees.features.find((f) => f.properties.territoire === '22002')
    expect(a1?.properties.membre).toBe(true) // lauréate ACV
    expect(d?.properties.membre).toBeNull() // PVD, pas ACV : semé null (neutre), jamais false inventé
  })

  it('choroplèthe la couche subventions — le total € par territoire joint sur la source', async () => {
    const { wrapper, carte } = await monter()

    await wrapper.setProps({
      payload: payloadProgrammes,
      couche: { source: 'subvention', libelle: 'Subventions totales' },
    })

    const peinture = carte?.peintures['masques-communes-remplissage']['fill-color'] as unknown[]
    expect(peinture[0]).toBe('case')
    const step = peinture[2] as unknown[]
    expect(step[0]).toBe('step')
    const donnees = carte?.sourcesSetData['masques-communes']?.mock.calls.at(-1)?.[0] as {
      features: { properties: { territoire: string; valeur: number | null } }[]
    }
    const a1 = donnees.features.find((f) => f.properties.territoire === '22001')
    const d = donnees.features.find((f) => f.properties.territoire === '22002')
    expect(a1?.properties.valeur).toBe(45000) // la somme des deux domaines
    expect(d?.properties.valeur).toBe(12000)
  })

  it('garde le neutre en secours quand la couche subventions ne joint aucune ligne (payload absent)', async () => {
    const { wrapper, carte } = await monter()

    await wrapper.setProps({ couche: { source: 'subvention', libelle: 'Subventions totales' } })

    const peinture = carte?.peintures['masques-communes-remplissage']['fill-color'] as unknown[]
    expect(peinture[0]).toBe('case')
    expect(JSON.stringify(peinture)).toContain(COULEUR_NEUTRE)
  })

  it('garde les masques neutres quand la couche programme est inactive (aucune couche)', async () => {
    const { carte } = await monter()

    expect(carte?.peintures['masques-communes-remplissage']['fill-color']).toBe(COULEUR_NEUTRE)
  })

  it('ouvre le popup sans planter sur une couche programmes — le popup rejoint le thème seulement (#281)', async () => {
    const { wrapper, carte } = await monter({ payload: payloadProgrammes })

    await wrapper.setProps({
      couche: { source: 'membre', sigle: 'ACV', libelle: 'ACV', niveau: 'communes' },
    })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [{ properties: { territoire: '22001' } }] as never

    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })

    const popup = maplibreMock.instancesPopups.at(-1)
    expect(popup?.contenu).toContain('Commune A1')
    expect(popup?.contenu).toContain('Voir la fiche')
  })
})

describe('MapExplorer — la popup par couche (ADR-0019, #281)', () => {
  it('neutral popup is territory identity + fiche link only, never overview KPIs', async () => {
    const { carte } = await monter({ theme: null, couche: null })
    const map = carte as unknown as { queryRenderedFeatures: () => { properties: { territoire: string } }[] }
    map.queryRenderedFeatures = () => [{ properties: { territoire: '22001' } }] as never
    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    const html = maplibreMock.instancesPopups.at(-1)?.contenu ?? ''
    expect(html).toContain('Commune A1')
    expect(html).toContain('Voir la fiche')
    expect(html).not.toContain('class="popup-carte-kpi"')
    expect(html).not.toContain('Population')
  })

  it('escapes producer-owned unit text before inserting it into popup HTML', async () => {
    const hostileUnit = '<img src=x onerror=alert(1)>'
    const hostilePayload = { ...payload, indicateurs: indicateursDemographieFixture.map((row) =>
      row.key === 'densite' && row.territoire === '22001' ? { ...row, unit: hostileUnit } : row) }
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite, payload: hostilePayload })
    const map = carte as unknown as { queryRenderedFeatures: () => { properties: { territoire: string } }[] }
    map.queryRenderedFeatures = () => [{ properties: { territoire: '22001' } }] as never
    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    const html = maplibreMock.instancesPopups.at(-1)?.contenu ?? ''
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).not.toContain(`<span class="popup-carte-unite">${hostileUnit}</span>`)
  })

  it('ouvre une popup qui mène par la valeur de la couche active + son rang API, puis « Voir la fiche » (#892)', async () => {
    const { carte } = await monter({
      theme: 'demographie',
      couche: coucheDensite,
      payload: payloadAvecRangApi({ '22001': { rang: 1, taille: 2, portee: "communes de l'EPCI X" } }),
    })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never

    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })

    const popup = maplibreMock.instancesPopups.at(-1)
    expect(popup?.contenu).toContain('Commune A1')
    expect(popup?.contenu).toContain('Voir la fiche')
    // #409 : le lien fiche préserve la lentille — le thème actif voyage en query.
    expect(popup?.contenu).toContain('theme=demographie')
    // la valeur de la couche active, formatée en français, avec le rang de la
    // comparaison API et sa portée exacte déclarée
    expect(popup?.contenu).toContain('Densité de population')
    expect(popup?.contenu).toContain('200')
    expect(popup?.contenu).toContain('1er/2 · communes de l&#39;EPCI X')
    expect(popup?.contenu).toContain('popup-carte-rang')
    // la popup répond « comment ce territoire se situe sur CETTE variable » —
    // pas le mur de KPI du thème (plus de ligne Population)
    expect(popup?.contenu).not.toContain('>Population<')
    expect(popup?.options.focusAfterOpen).toBe(true)
  })

  it('sans comparaisonApi, la popup n\'affiche AUCUN rang malgré les colonnes statiques présentes (#892)', async () => {
    // le payload par défaut porte rang_epci 1/2 sur la ligne 22001 : aucune puce
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never

    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })

    const popup = maplibreMock.instancesPopups.at(-1)
    expect(popup?.contenu).toContain('Densité de population')
    expect(popup?.contenu).toContain('200')
    expect(popup?.contenu).not.toContain('popup-carte-rang')
    expect(popup?.contenu).not.toContain('1er/2')
  })

  it('une couche story (source histoire) ouvre une popup valeur seule — aucun rang inventé', async () => {
    const { carte } = await monter({ theme: 'demographie', couche: coucheTauxSoldeNaturel })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never

    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })

    const popup = maplibreMock.instancesPopups.at(-1)
    expect(popup?.contenu).toContain('5,98')
    expect(popup?.contenu).toContain('Voir la fiche')
    expect(popup?.contenu).not.toContain('popup-carte-rang')
  })

  it('la popup reflète la ligne du niveau affiché — un EPCI cliqué montre la valeur ET le rang API de l’EPCI (#892)', async () => {
    const { wrapper, carte } = await monter({
      masques: masquesDeuxNiveaux,
      theme: 'demographie',
      couche: coucheDensite,
      payload: payloadAvecRangApi({ '200000001': { rang: 2, taille: 2, portee: 'EPCIs de Bretagne' } }),
    })
    await wrapper.setProps({ niveau: 'epcis' })

    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '200000001' } },
    ] as never
    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })

    const popup = maplibreMock.instancesPopups.at(-1)
    expect(popup?.contenu).toContain('133,33')
    expect(popup?.contenu).toContain('2e/2 · EPCIs de Bretagne')
    expect(popup?.contenu).toContain('Voir la fiche')
  })

  it('keeps the popup honest when the territory has no payload rows', async () => {
    const { carte } = await monter()
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '99999' } },
    ] as never

    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })

    const popup = maplibreMock.instancesPopups.at(-1)
    expect(popup?.contenu).toContain('99999')
    expect(popup?.contenu).not.toContain('Voir la fiche')
    // #409 : sans thème actif (l'état neutre), aucun paramètre de thème inventé.
    expect(popup?.contenu).not.toContain('theme=')
  })
})

describe('MapExplorer — le re-join au changement de niveau (ADR-0019, #281)', () => {
  it('garde la couche active et la re-joint aux lignes du nouveau niveau — couleurs recalculées', async () => {
    const { wrapper, carte } = await monter({
      masques: masquesDeuxEpcis,
      theme: 'demographie',
      couche: coucheDensite,
    })

    // au niveau communes, les seuils viennent des valeurs communales [200, 50]
    const peintureCommunes = carte?.peintures['masques-communes-remplissage']['fill-color'] as unknown[]
    const stepCommunes = peintureCommunes[2] as unknown[]
    expect(stepCommunes.slice(3)).toEqual([200, expect.any(String)])

    await wrapper.setProps({ niveau: 'epcis' })

    // même couche, re-jointe aux lignes EPCI : la source porte les valeurs EPCI
    const donnees = carte?.sourcesSetData['masques-epcis']?.mock.calls.at(-1)?.[0] as {
      features: { properties: { territoire: string; valeur: number | null } }[]
    }
    const epci = donnees.features.find((f) => f.properties.territoire === '200000001')
    expect(epci?.properties.valeur).toBe(133.33333333333334)
    // et les seuils/couleurs se recalculent des valeurs du niveau (150 EPCI ≠ 200 communes)
    const peintureEpcis = carte?.peintures['masques-epcis-remplissage']['fill-color'] as unknown[]
    const stepEpcis = peintureEpcis[2] as unknown[]
    expect(stepEpcis.slice(3)).toEqual([150, expect.any(String)])
    expect(peintureEpcis).not.toEqual(peintureCommunes)
  })

  it('une couche sans lignes au niveau affiché rend le remplissage neutre — jamais des valeurs inventées', async () => {
    const coucheHabitat: Couche = {
      source: 'indicateur',
      clef: 'part_passoires',
      detail: null,
      libelle: 'Part de passoires thermiques',
      parDefaut: false,
      sousGroupe: null,
      storyKey: null,
    }
    const payloadHabitat: Payload = {
      ...payload,
      indicateurs: indicateursHabitatFixture,
    }
    const { wrapper, carte } = await monter({
      masques: masquesDeuxNiveaux,
      payload: payloadHabitat,
      theme: 'habitat',
      couche: coucheHabitat,
    })

    await wrapper.setProps({ niveau: 'epcis' })

    // la couche n'a aucune ligne EPCI (le fixture habitat ne porte que 22001 + 53) :
    // la jointure laisse la valeur à null — l'honnête, jamais un chiffre inventé
    const donnees = carte?.sourcesSetData['masques-epcis']?.mock.calls.at(-1)?.[0] as {
      features: { properties: { territoire: string; valeur: number | null; valeur_formatee: string | null } }[]
    }
    const epci = donnees.features.find((f) => f.properties.territoire === '200000001')
    expect(epci?.properties.valeur).toBeNull()
    expect(epci?.properties.valeur_formatee).toBeNull()
    // l'échelle s'effondre (aucune valeur) et le garde-fou neutre couvre tout le niveau
    const peinture = carte?.peintures['masques-epcis-remplissage']['fill-color'] as unknown[]
    expect(peinture[0]).toBe('case')
    const step = peinture[2] as unknown[]
    expect(step[0]).toBe('step')
    expect(step.length).toBe(3)
    expect(peinture).toContain(COULEUR_NEUTRE)
  })
})

describe('MapExplorer — le zoom de recherche (#283)', () => {
  const communeA1 = { territoire: '22001', type: 'commune' as const, nom: 'Commune A1', departement: '22', epci: '200000001' }
  const epciX = { territoire: '200000001', type: 'epci' as const, nom: 'EPCI X', departement: '22', epci: null }

  it('zooms on the searched territory (fitBounds) and opens the layer-aware popup at its center — rang API (#892)', async () => {
    const { wrapper, carte } = await monter({
      theme: 'demographie',
      couche: coucheDensite,
      payload: payloadAvecRangApi({ '22001': { rang: 1, taille: 2, portee: "communes de l'EPCI X" } }),
    })

    await wrapper.setProps({ territoireCible: communeA1, requeteZoom: 1 })
    await flushPromises()

    expect(carte?.appelsFitBounds).toHaveLength(1)
    expect(carte?.appelsFitBounds[0].bornes).toEqual([
      [0, 0],
      [1, 0],
    ])
    expect(carte?.appelsFitBounds[0].options).toEqual({ padding: 80, maxZoom: 12 })
    const popup = maplibreMock.instancesPopups.at(-1)
    expect(popup?.position).toEqual({ lng: 0.5, lat: 0 })
    expect(popup?.contenu).toContain('Commune A1')
    expect(popup?.contenu).toContain('Densité de population')
    expect(popup?.contenu).toContain('200')
    expect(popup?.contenu).toContain('1er/2 · communes de l&#39;EPCI X')
    expect(popup?.contenu).toContain('Voir la fiche')
  })

  it('zooms on the searched territory at the ACTIVE level — le niveau basculé arrive avec la demande (rang API, #892)', async () => {
    const { wrapper, carte } = await monter({
      masques: masquesDeuxNiveaux,
      theme: 'demographie',
      couche: coucheDensite,
      payload: payloadAvecRangApi({ '200000001': { rang: 2, taille: 2, portee: 'EPCIs de Bretagne' } }),
    })

    await wrapper.setProps({ niveau: 'epcis', territoireCible: epciX, requeteZoom: 1 })
    await flushPromises()

    expect(carte?.appelsFitBounds).toHaveLength(1)
    const popup = maplibreMock.instancesPopups.at(-1)
    expect(popup?.contenu).toContain('EPCI X')
    expect(popup?.contenu).toContain('133,33')
    expect(popup?.contenu).toContain('2e/2 · EPCIs de Bretagne')
    expect(popup?.contenu).toContain('Voir la fiche')
  })

  it('re-sélectionner le même territoire re-zoome — la clé de demande croît', async () => {
    const { wrapper, carte } = await monter({ theme: 'demographie', couche: coucheDensite })

    await wrapper.setProps({ territoireCible: communeA1, requeteZoom: 1 })
    await wrapper.setProps({ territoireCible: communeA1, requeteZoom: 2 })
    await flushPromises()

    expect(carte?.appelsFitBounds).toHaveLength(2)
  })

  it('un territoire sans géométrie au niveau affiché → ni zoom ni popup inventé', async () => {
    const { wrapper, carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const inconnue = { territoire: '99999', type: 'commune' as const, nom: 'Inconnue', departement: null, epci: null }

    await wrapper.setProps({ territoireCible: inconnue, requeteZoom: 1 })
    await flushPromises()

    expect(carte?.appelsFitBounds).toHaveLength(0)
    expect(maplibreMock.instancesPopups).toHaveLength(0)
  })

  it("la région n'a pas de niveau de masque → ni zoom ni popup", async () => {
    const { wrapper, carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const region = { territoire: '53', type: 'region' as const, nom: 'Bretagne', departement: null, epci: null }

    await wrapper.setProps({ territoireCible: region, requeteZoom: 1 })
    await flushPromises()

    expect(carte?.appelsFitBounds).toHaveLength(0)
    expect(maplibreMock.instancesPopups).toHaveLength(0)
  })

  it('sans territoireCible (état initial), aucune demande de zoom', async () => {
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite })

    expect(carte?.appelsFitBounds).toHaveLength(0)
    expect(maplibreMock.instancesPopups).toHaveLength(0)
  })
})

describe('MapExplorer — the hover tooltip (audit #208 item 57)', () => {
  it('shows a lightweight tooltip with the territory name and its value on mousemove', async () => {
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never

    carte?.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })

    const tooltip = maplibreMock.instancesPopups.at(-1)
    expect(tooltip?.contenu).toContain('Commune A1')
    expect(tooltip?.contenu).toContain('200')
    // survol ≠ clic : pas de lien fiche, pas de focus (léger, non bloquant)
    expect(tooltip?.contenu).not.toContain('Voir la fiche')
    expect(tooltip?.options.focusAfterOpen).toBeFalsy()
  })

  it('follows the cursor: the tooltip moves with the mousemove', async () => {
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never

    carte?.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    carte?.fire('mousemove', { point: { x: 20, y: 20 }, lngLat: { lng: -3, lat: 49 } })

    const tooltip = maplibreMock.instancesPopups.at(-1)
    expect(tooltip?.position).toEqual({ lng: -3, lat: 49 })
  })

  it('removes the tooltip when the cursor leaves a territory', async () => {
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never
    carte?.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    expect(maplibreMock.instancesPopups.at(-1)?.enlevee).toBe(false)

    carteFake.queryRenderedFeatures = () => [] as never
    carte?.fire('mousemove', { point: { x: 99, y: 99 }, lngLat: { lng: -9, lat: 44 } })

    expect(maplibreMock.instancesPopups.at(-1)?.enlevee).toBe(true)
  })
})

describe('MapExplorer — le tooltip se pose SOUS le popup ouvert (ADR-0019, #279)', () => {
  it('ancre le tooltip au popup ouvert au lieu de suivre le curseur dans son empreinte', async () => {
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never

    // ouvre un popup au clic…
    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    const popup = maplibreMock.instancesPopups.at(-1)

    // …puis survole un territoire (le curseur peut passer au-dessus du popup)
    carte?.fire('mousemove', { point: { x: 50, y: 60 }, lngLat: { lng: -4, lat: 47 } })

    const tooltip = maplibreMock.instancesPopups.at(-1)
    expect(tooltip).not.toBe(popup)
    // le tooltip reste ancré au point du popup — pas sous le curseur
    expect(tooltip?.position).toEqual(popup?.position)
    // le survol renseigne toujours le territoire sous le curseur
    expect(tooltip?.contenu).toContain('Commune A1')
    // et il s'étend vers le bas : ancre en haut + décalage positif en pixels
    expect(tooltip?.options.anchor).toBe('top')
    const decalage = tooltip?.options.offset as [number, number]
    expect(decalage[0]).toBe(0)
    expect(decalage[1]).toBeGreaterThan(0)
  })

  it('sans popup ouvert, le tooltip suit le curseur sans ancre ni décalage imposés', async () => {
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never

    carte?.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })

    const tooltip = maplibreMock.instancesPopups.at(-1)
    expect(tooltip?.options.anchor).toBeUndefined()
    expect(tooltip?.options.offset).toBeUndefined()
  })

  it('revient sous le curseur quand le popup se ferme au clic sur le vide', async () => {
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never

    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    carte?.fire('mousemove', { point: { x: 50, y: 60 }, lngLat: { lng: -4, lat: 47 } })
    const tooltipSousPopup = maplibreMock.instancesPopups.at(-1)

    // le popup se ferme (clic sur le vide)…
    carteFake.queryRenderedFeatures = () => [] as never
    carte?.fire('click', { point: { x: 99, y: 99 }, lngLat: { lng: -9, lat: 44 } })
    expect(maplibreMock.instancesPopups.at(-2)?.enlevee).toBe(true)

    // …le prochain survol retrouve un tooltip suiveur de curseur (recréé)
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never
    carte?.fire('mousemove', { point: { x: 20, y: 20 }, lngLat: { lng: -3, lat: 49 } })

    const tooltip = maplibreMock.instancesPopups.at(-1)
    expect(tooltip).not.toBe(tooltipSousPopup)
    expect(tooltip?.position).toEqual({ lng: -3, lat: 49 })
    expect(tooltip?.options.anchor).toBeUndefined()
  })

  it('revient sous le curseur quand le popup se ferme par l’événement close (bouton × / closeOnClick)', async () => {
    const { carte } = await monter({ theme: 'demographie', couche: coucheDensite })
    const carteFake = carte as unknown as {
      queryRenderedFeatures: () => { properties: { territoire: string } }[]
    }
    carteFake.queryRenderedFeatures = () => [
      { properties: { territoire: '22001' } },
    ] as never

    carte?.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: -2, lat: 48 } })
    carte?.fire('mousemove', { point: { x: 50, y: 60 }, lngLat: { lng: -4, lat: 47 } })

    const popup = maplibreMock.instancesPopups[0]
    ;(popup as unknown as { fire: (e: string) => void }).fire('close')

    carte?.fire('mousemove', { point: { x: 20, y: 20 }, lngLat: { lng: -3, lat: 49 } })

    const tooltip = maplibreMock.instancesPopups.at(-1)
    expect(tooltip?.position).toEqual({ lng: -3, lat: 49 })
    expect(tooltip?.options.anchor).toBeUndefined()
  })
})

describe('MapExplorer — les noms EPCI passent à la ligne dans le tooltip (ADR-0019, #279)', () => {
  const source = readFileSync(
    join(process.cwd(), 'src', 'components', 'carte', 'MapExplorer.vue'),
    'utf-8',
  )

  function regle(selecteur: string): string {
    const reg = new RegExp(`${selecteur}\\s*\\{([\\s\\S]*?)\\}`)
    const match = source.match(reg)
    if (!match) throw new Error(`règle introuvable : ${selecteur}`)
    return match[1]
  }

  it('laisse le nom du territoire passer à la ligne (white-space: normal) au lieu de déborder', () => {
    expect(regle('\\.tooltip-carte-nom')).toContain('white-space: normal')
  })

  it('permet la coupure des très longs mots dans la boîte (overflow-wrap: anywhere)', () => {
    expect(regle('\\.tooltip-carte-nom')).toContain('overflow-wrap: anywhere')
  })

  it('garde la valeur sur une seule ligne — seul le nom long se replie', () => {
    expect(regle('\\.tooltip-carte-valeur')).toContain('white-space: nowrap')
  })

  it('ne force plus le nowrap sur le conteneur du tooltip', () => {
    expect(regle('\\.tooltip-carte')).not.toContain('white-space: nowrap')
  })
})
