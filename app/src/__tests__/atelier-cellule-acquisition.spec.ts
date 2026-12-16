import { afterEach, describe, expect, it, vi } from 'vitest'

import { acquireCellules, planCelluleDemand } from '@/atelier/acquisition'
import { sourcesTexte } from '@/cahier/figure/sources'
import { cellKey, emptyAtelierState, type AtelierState, type FigureSpec } from '@/atelier/state'
import type { MembreReference } from '@/donnees'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import {
  creerApiV2Fixture, membresDepuisReference, type RessourceV2Fixture,
} from './helpers/v2ApiFixture'

const HASH_V2 = 'aa'.repeat(32)
const avecVersion = (chemin: string) =>
  `${chemin}${chemin.includes('?') ? '&' : '?'}version=${HASH_V2}`

const densiteCell = { resource: 'densite', coordinates: {} }
const aedarCell = {
  resource: 'aedar_part',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2' },
}

const aedarSources = [{
  source_id: 'aedar_bretagne',
  vintage_id: '2026-v1',
  observation_date: null,
  publication_date: '2026-09-30',
  license: 'ODbL',
  attribution: 'Lusk, d’après la BPE (INSEE), © les contributeurs d’OpenStreetMap',
  url: 'https://example.test/aedar',
}]

const ressources: RessourceV2Fixture[] = [
  {
    id: 'densite',
    unit: 'hab/km²',
    composable: true,
    parNiveau: {
      commune: [['22001', 200], ['22002', 50], ['29001', 150], ['29002', null]],
      epci: [['200000001', 100], ['200000002', 80]],
      departement: [['22', 120], ['29', 90]],
      region: [['53', 110]],
    },
  },
  {
    id: 'aedar_part',
    unit: '%',
    composable: true,
    axes: {
      typequ: ['D265', 'A129', 'D108', 'B207'],
      horizon: ['5', '10', '15'],
      mode: ['bike_lts2', 'walk'],
    },
    refuseEntier: true,
    sources: aedarSources,
    valeurs: (membre, coordonnees) => {
      if (membre.type !== 'commune') return null
      if (coordonnees['typequ'] === 'D265') return membre.id === '22001' ? 0.61 : 0.42
      return membre.id === '22001' ? 0.35 : 0.2
    },
  },
  {
    id: 'raccordement_courbe',
    unit: '%',
    composable: false,
    combinaison: 'moyenne_des_valeurs',
    axes: { duree: ['t0090'] },
    parNiveau: {
      commune: [['22001', 0.25], ['22002', 0.5], ['29001', 0.75], ['29002', null]],
    },
  },
  {
    id: 'part_passoires',
    unit: '%',
    composable: true,
    valeurs: (membre) => {
      if (membre.type !== 'commune') return null
      if (membre.id === '22001') return { numerateur: 30, denominateur: 100, statut: 'measured' }
      if (membre.id === '22002') return { numerateur: 10, denominateur: 50, statut: 'measured' }
      if (membre.id === '29001') return { numerateur: 20, denominateur: 100, statut: 'measured' }
      return null
    },
  },
]

function figureState(bindings: FigureSpec['variables'], level: FigureSpec['level'] = 'commune'): AtelierState {
  return {
    v: 1, title: 'Atelier', blocks: [{
      kind: 'figure', id: 'f', figure: {
        type: 'nuage', level, population: { excluded: 'hide' },
        variables: bindings,
      },
    }],
  }
}

function installer(membres?: readonly MembreReference[]) {
  return creerApiV2Fixture({
    reference: atelierReferenceFixture,
    ...(membres ? { membres } : {}),
    ressources,
  })
}

afterEach(() => { vi.unstubAllGlobals() })

describe('atelier - acquisition des Cellules par la couche v2 et la loi', () => {
  it('une page vide ne demande aucune lecture', async () => {
    expect(planCelluleDemand(emptyAtelierState())).toEqual([])
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    expect(await acquireCellules(emptyAtelierState(), {})).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('planifie une cohorte de niveau entier, une clé par Cellule et niveau', () => {
    const demande = planCelluleDemand(figureState({ x: { cell: aedarCell } }, 'epci'))
    expect(demande).toHaveLength(1)
    expect(demande[0]).toEqual({
      key: `${cellKey(aedarCell)}|epci`,
      cell: aedarCell,
      level: 'epci',
      scope: { kind: 'niveau' },
    })
  })

  it('demande chaque Cellule une fois par niveau, y compris les opérandes de Formule et les seuils', () => {
    const page: AtelierState = {
      v: 1, title: 'Atelier', blocks: [
        {
          kind: 'figure', id: 'f1', figure: {
            type: 'nuage', level: 'commune',
            population: { excluded: 'grey', values: [{ variable: { cell: densiteCell }, min: 100 }] },
            variables: {
              x: { cell: densiteCell },
              y: { cell: densiteCell },
              taille: { formula: { expression: 'A / B', operands: { A: densiteCell, B: aedarCell } } },
            },
          },
        },
        {
          kind: 'figure', id: 'f2', figure: {
            type: 'nuage', level: 'epci', population: { excluded: 'hide' },
            variables: { x: { cell: densiteCell } },
          },
        },
      ],
    }
    const demande = planCelluleDemand(page)
    const cles = demande.map((d) => d.key)
    expect(new Set(cles).size).toBe(cles.length)
    expect(cles).toHaveLength(3)
    expect(cles).toContain(`${cellKey(densiteCell)}|commune`)
    expect(cles).toContain(`${cellKey(aedarCell)}|commune`)
    expect(cles).toContain(`${cellKey(densiteCell)}|epci`)
  })

  it('acquiert chaque Cellule une fois et la réutilise entre figures et variables', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const page = figureState({ x: { cell: densiteCell }, y: { cell: densiteCell }, taille: { cell: aedarCell } })
    const cohorts = await acquireCellules(page, {})
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(urls.filter((url) => url.includes('/values/densite'))).toHaveLength(1)
    const aedar = urls.filter((url) => url.includes('/values/aedar_part'))
    expect(aedar).toEqual([
      avecVersion('/api/v2/values/aedar_part'),
      avecVersion('/api/v2/values/aedar_part?typequ=D265'),
    ])
    expect(cohorts).toHaveLength(2)
    expect(cohorts.find((c) => c.cell.resource === 'densite')!.values).toEqual([
      expect.objectContaining({ territory: '22001', value: 200 }),
      expect.objectContaining({ territory: '22002', value: 50 }),
      expect.objectContaining({ territory: '29001', value: 150 }),
      expect.objectContaining({ territory: '29002', value: null }),
    ])
    expect(cohorts.find((c) => c.cell.resource === 'aedar_part')!.values)
      .toContainEqual(expect.objectContaining({ territory: '22001', value: 61 }))
  })

  it('réutilise le cache de la couche entre deux acquisitions de la même Cellule', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const page = figureState({ x: { cell: densiteCell } })
    await acquireCellules(page, {})
    await acquireCellules(page, {})
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(urls.filter((url) => url === avecVersion('/api/v2/values/densite'))).toHaveLength(1)
    expect(urls.filter((url) => url === '/api/v2/targets/tous_territoires?version=ref-v2-test')).toHaveLength(1)
    expect(urls.filter((url) => url === '/api/v2/catalogue')).toHaveLength(1)
  })

  it('lit une ressource valeur à l’échelle de son unité et porte sa Combinaison', async () => {
    vi.stubGlobal('fetch', installer())
    const cell = { resource: 'raccordement_courbe', coordinates: { duree: 't0090' } }
    const [cohort] = await acquireCellules(figureState({ x: { cell } }), {})
    expect(cohort!.availability).toEqual({ status: 'available' })
    expect(cohort!.combinaison).toBe('moyenne_des_valeurs')
    expect(cohort!.echelle).toBeUndefined()
    expect(cohort!.values[0]).toMatchObject({ territory: '22001', value: 25 })
  })

  it('filtre chaque type AEDAR demandé et normalise sa provenance', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const cell = { resource: 'aedar_part', coordinates: { typequ: 'A129', horizon: '10', mode: 'walk' } }
    const cohorts = await acquireCellules(figureState({ x: { cell: aedarCell }, y: { cell } }), {})
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    const aedar = urls.filter((url) => url.includes('/values/aedar_part'))
    expect(aedar.filter((url) => url.includes('?typequ='))).toEqual([
      avecVersion('/api/v2/values/aedar_part?typequ=D265'),
      avecVersion('/api/v2/values/aedar_part?typequ=A129'),
    ])
    // One whole read refused (413) is shared by both demands; memo keeps it singular.
    expect(aedar.filter((url) => url === avecVersion('/api/v2/values/aedar_part'))).toHaveLength(1)
    expect(cohorts).toHaveLength(2)
    expect(cohorts[0]!.values[0]).toMatchObject({
      territory: '22001',
      value: 61,
      sources: [{
        sourceId: 'aedar_bretagne',
        name: aedarSources[0].attribution,
        vintageId: '2026-v1',
        version: '2026-v1',
        publicationDate: '2026-09-30',
        licence: 'ODbL',
        attribution: aedarSources[0].attribution,
        url: 'https://example.test/aedar',
      }],
    })
    const source = cohorts[0]!.values[0]!.sources[0]!
    expect(source.name).toBe(aedarSources[0].attribution)
    expect(source.attribution).toBe(aedarSources[0].attribution)
    expect(source.url).toBe('https://example.test/aedar')
    expect(sourcesTexte([source])).toBe(`${aedarSources[0].attribution} (2026-v1)`)
    expect(sourcesTexte([source])).not.toContain('aedar_bretagne')
  })

  it('refuse une Cellule AEDAR sans typequ déclaré, sans lecture filtrée', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const cell = { resource: 'aedar_part', coordinates: { horizon: '15', mode: 'bike_lts2' } }
    const [cohort] = await acquireCellules(figureState({ x: { cell } }), {})
    expect(cohort!.availability).toEqual({ status: 'unsupported_shape', shape: 'coordonnee_absente' })
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
      .filter((url) => url.includes('/values/aedar_part'))
    expect(urls).toEqual([avecVersion('/api/v2/values/aedar_part')])
  })

  it('garde une publication absente du catalogue comme état typé, sans valeur inventée', async () => {
    vi.stubGlobal('fetch', installer())
    const [cohort] = await acquireCellules(
      figureState({ x: { cell: { resource: 'prix_m2', coordinates: { annee: '2022' } } } }),
      {},
    )
    expect(cohort!.availability).toEqual({
      status: 'publication_unavailable', reason: 'publication_absent', family: 'v2',
    })
    expect(cohort!.values).toEqual([])
  })

  it('compose une Cohorte AAV par la loi depuis les communes publiées', async () => {
    const communes = membresDepuisReference(atelierReferenceFixture)
    const membres: MembreReference[] = [
      ...communes.map((membre) => membre.type === 'commune' && membre.id === '22001'
        ? { ...membre, aavId: '042', aavCategorieCode: '20' }
        : membre.type === 'commune' && membre.id === '22002'
          ? {
              ...membre, aavId: '042', aavCategorieCode: '20',
              departementId: '29', epciId: '200000002',
            }
          : membre.type === 'commune' && membre.id === '29001'
            ? { ...membre, aavId: '056', aavCategorieCode: '30' }
            : membre),
      {
        type: 'aav', id: '042', nom: 'Aire 042', departementId: '22', epciId: null,
        classeDensiteCode: null, littoralCode: null, aavId: null, aavCategorieCode: null,
        uuId: null, uuCategorieCode: null, bvId: null, bvCategorieCode: null, zeId: null,
      },
      {
        type: 'aav', id: '056', nom: 'Aire 056', departementId: '29', epciId: null,
        classeDensiteCode: null, littoralCode: null, aavId: null, aavCategorieCode: null,
        uuId: null, uuCategorieCode: null, bvId: null, bvCategorieCode: null, zeId: null,
      },
    ]
    vi.stubGlobal('fetch', installer(membres))
    const cell = { resource: 'part_passoires', coordinates: {} }
    const state = figureState({ x: { cell } })
    state.blocks[0] = {
      kind: 'figure', id: 'f', figure: {
        ...(state.blocks[0] as any).figure,
        level: 'aav',
      },
    }
    const [cohort] = await acquireCellules(state, {})
    const aav042 = cohort!.values.find((row) => row.territory === '042')
    // (30 + 10) / (100 + 50) × 100 = 26,666… % (Moyenne poolée de la loi).
    expect(aav042?.value).toBeCloseTo((30 + 10) / (100 + 50) * 100)
    const aav056 = cohort!.values.find((row) => row.territory === '056')
    expect(aav056?.value).toBeCloseTo((20 / 100) * 100)
    expect(sourcesTexte(aav042!.sources)).toBe('INSEE - Recensement (2023)')
    expect(sourcesTexte(aav056!.sources)).toBe('INSEE - Recensement (2023)')
  })
})
