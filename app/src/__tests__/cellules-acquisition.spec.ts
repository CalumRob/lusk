/**
 * Acquisition partagée des Cellules (#1366 Q6 amendé, #1540) : une seule
 * lecture par la couche v2 et la loi, pour le niveau entier comme pour des
 * cibles nommées ; le filtre d'un axe vient des faits du catalogue et des
 * coordonnées de la demande, jamais d'un nom d'axe.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { acquireCelluleRefs, cellKey, planCelluleRefs, prefetchCelluleRefs } from '@/cellules'
import { ErreurHttp, ErreurReferencePerimee, etatSession, type MembreReference } from '@/donnees'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import { creerApiV2Fixture, membresDepuisReference, type FakeFetchV2, type RessourceV2Fixture } from './helpers/v2ApiFixture'

const SOURCE_INSEE = {
  source_id: 'insee_rp',
  vintage_id: '2023',
  observation_date: '2023-01-01',
  publication_date: '2026-06-30',
  license: 'lov2',
  attribution: 'INSEE - Recensement',
  url: 'https://example.test/insee-rp',
}

const communes = membresDepuisReference(atelierReferenceFixture)

const membresAvecAav: MembreReference[] = [
  ...communes.map((membre) => {
    if (membre.type !== 'commune') return membre
    if (membre.id === '22001') return { ...membre, aavId: '042', aavCategorieCode: '20' }
    if (membre.id === '22002') {
      return {
        ...membre, aavId: '042', aavCategorieCode: '20',
        departementId: '29', epciId: '200000002',
      }
    }
    if (membre.id === '29001') return { ...membre, aavId: '056', aavCategorieCode: '30' }
    return membre
  }),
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

const ressources: RessourceV2Fixture[] = [
  {
    id: 'part_passoires',
    unit: '%',
    composable: true,
    sources: [SOURCE_INSEE],
    valeurs: (membre) => {
      if (membre.type !== 'commune') return null
      if (membre.id === '22001') return { numerateur: 30, denominateur: 100 }
      if (membre.id === '22002') return { numerateur: 10, denominateur: 50 }
      if (membre.id === '29001') return { statut: 'suppressed' }
      return { statut: 'not_available' }
    },
  },
  {
    id: 'prix_m2',
    unit: '€/m²',
    composable: false,
    combinaison: 'moyenne_des_valeurs',
    axes: { annee: ['2022', '2023'] },
    sources: [SOURCE_INSEE],
    valeurs: (membre, coordonnees) => {
      if (membre.type !== 'commune') return null
      if (coordonnees['annee'] !== '2023') return 3000
      if (membre.id === '22001') return 3200
      if (membre.id === '22002') return { statut: 'suppressed' }
      if (membre.id === '29001') return 2800
      return 2900
    },
  },
  {
    id: 'grande_mesure',
    unit: 'stations',
    composable: false,
    combinaison: 'somme',
    axes: { zone: ['a', 'b', 'c'], periode: ['2020', '2021'] },
    refuseEntier: true,
    valeurs: (membre, coordonnees) => {
      if (membre.type !== 'commune') return null
      if (coordonnees['zone'] === 'b' && coordonnees['periode'] === '2020') {
        if (membre.id === '22001') return 7
        if (membre.id === '22002') return { statut: 'suppressed' }
        return 3
      }
      return 1
    },
  },
  {
    id: 'mesure_refusee',
    unit: 'stations',
    composable: false,
    combinaison: 'somme',
    axes: { zone: ['a', 'b', 'c'], periode: ['2020', '2021'] },
    refuseEntier: true,
    refuseFiltre: true,
    valeurs: (membre) => (membre.type === 'commune' ? 1 : null),
  },
  {
    id: 'mesure_cible_absente',
    unit: 'stations',
    composable: false,
    combinaison: 'somme',
    ciblesAbsentes: ['commune:22002'],
    valeurs: (membre) => (membre.type === 'commune' ? 4 : null),
  },
  {
    id: 'petite_mesure',
    unit: 'stations',
    composable: false,
    combinaison: 'somme',
    axes: { zone: ['a', 'b', 'c'], periode: ['2020', '2021'] },
    valeurs: (membre, coordonnees) => {
      if (membre.type !== 'commune') return null
      return coordonnees['zone'] === 'b' ? 5 : 2
    },
  },
]

function installer(membres: readonly MembreReference[] = communes) {
  return creerApiV2Fixture({ membres, ressources })
}

const HASH_V2 = 'aa'.repeat(32)
const avecVersion = (chemin: string) =>
  `${chemin}${chemin.includes('?') ? '&' : '?'}version=${HASH_V2}`

const urls = (fetchMock: FakeFetchV2) =>
  fetchMock.mock.calls.map(([url]) => String(url))

afterEach(() => { vi.unstubAllGlobals() })

describe('acquisition partagée des Cellules — niveau entier', () => {
  it('planifie une demande par Cellule, niveau et portée (cibles ordonnées dans la clé)', () => {
    const cell = { resource: 'part_passoires', coordinates: {} }
    const cibles = ['commune:29001', 'commune:22001']
    const demandes = planCelluleRefs([
      { cell, level: 'commune' },
      { cell, level: 'commune', scope: { kind: 'cibles', cibles } },
      { cell, level: 'commune', scope: { kind: 'niveau' } },
      { cell, level: 'epci' },
    ])
    expect(demandes).toHaveLength(3)
    expect(demandes.map((demande) => demande.key)).toEqual([
      `${cellKey(cell)}|commune`,
      `${cellKey(cell)}|commune|cibles=commune:29001,commune:22001`,
      `${cellKey(cell)}|epci`,
    ])
    expect(demandes[0]!.scope).toEqual({ kind: 'niveau' })
    expect(demandes[1]!.scope).toEqual({ kind: 'cibles', cibles })
  })

  it('lit une ressource composable à l’échelle de l’unité, avec statuts sans valeur jamais zéro', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      { cell: { resource: 'part_passoires', coordinates: {} }, level: 'commune' },
    ])
    expect(cohort!.availability).toEqual({ status: 'available' })
    expect(cohort!.echelle).toBe(100)
    expect(cohort!.combinaison).toBeUndefined()
    expect(cohort!.values.map((valeur) => ({
      territory: valeur.territory, value: valeur.value, status: valeur.status,
      numerateur: valeur.numerateur, denominateur: valeur.denominateur,
    }))).toEqual([
      { territory: '22001', value: 30, status: 'measured', numerateur: 30, denominateur: 100 },
      { territory: '22002', value: 20, status: 'measured', numerateur: 10, denominateur: 50 },
      { territory: '29001', value: null, status: 'suppressed', numerateur: undefined, denominateur: undefined },
      { territory: '29002', value: null, status: 'not_available', numerateur: undefined, denominateur: undefined },
    ])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/part_passoires'),
    ])
  })

  it('normalise la provenance des positions contributrices (jamais l’identifiant technique comme nom)', async () => {
    vi.stubGlobal('fetch', installer())
    const [cohort] = await acquireCelluleRefs([
      { cell: { resource: 'part_passoires', coordinates: {} }, level: 'commune' },
    ])
    expect(cohort!.values[0]!.sources).toEqual([{
      sourceId: 'insee_rp',
      name: 'INSEE - Recensement',
      vintageId: '2023',
      version: '2023',
      referenceDate: '2023-01-01',
      publicationDate: '2026-06-30',
      licence: 'lov2',
      attribution: 'INSEE - Recensement',
      url: 'https://example.test/insee-rp',
    }])
    expect(cohort!.values[2]!.sources).toHaveLength(1)
  })

  it('porte la Combinaison déclarée et la valeur d’une ressource valeur', async () => {
    vi.stubGlobal('fetch', installer())
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'prix_m2', coordinates: { annee: '2023' } },
        level: 'commune',
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'available' })
    expect(cohort!.combinaison).toBe('moyenne_des_valeurs')
    expect(cohort!.echelle).toBeUndefined()
    expect(cohort!.values).toEqual([
      expect.objectContaining({ territory: '22001', value: 3200, status: 'measured' }),
      expect.objectContaining({ territory: '22002', value: null, status: 'suppressed' }),
      expect.objectContaining({ territory: '29001', value: 2800, status: 'measured' }),
      expect.objectContaining({ territory: '29002', value: 2900, status: 'measured' }),
    ])
  })

  it('compose une Cohorte AAV par la loi (Moyenne poolée) et cite les communes contributrices', async () => {
    vi.stubGlobal('fetch', installer(membresAvecAav))
    const [cohort] = await acquireCelluleRefs([
      { cell: { resource: 'part_passoires', coordinates: {} }, level: 'aav' },
    ])
    expect(cohort!.availability).toEqual({ status: 'available' })
    expect(cohort!.echelle).toBe(100)
    const aire042 = cohort!.values.find((valeur) => valeur.territory === '042')
    const aire056 = cohort!.values.find((valeur) => valeur.territory === '056')
    expect(aire042).toMatchObject({ type: 'aav', status: 'measured' })
    expect(aire042!.value).toBeCloseTo((30 + 10) / (100 + 50) * 100)
    expect(aire042!.sources).toEqual([expect.objectContaining({ sourceId: 'insee_rp' })])
    // 056 ne contient qu'une commune supprimée : aucun nombre, aucune source contributrice.
    expect(aire056).toMatchObject({ type: 'aav', status: 'not_available', value: null, sources: [] })
  })
})

describe('acquisition partagée des Cellules — cibles nommées', () => {
  it('lit les seules cibles demandées par ressourcePourCibles, dans leur ordre, avec la loi', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const cell = { resource: 'part_passoires', coordinates: {} }
    const cibles = ['commune:29001', 'commune:22001']
    const [cohort] = await acquireCelluleRefs([
      { cell, level: 'commune', scope: { kind: 'cibles', cibles } },
    ])
    expect(cohort!.key).toBe(`${cellKey(cell)}|commune|cibles=commune:29001,commune:22001`)
    expect(cohort!.availability).toEqual({ status: 'available' })
    expect(cohort!.values.map((valeur) => ({
      territory: valeur.territory, type: valeur.type, nom: valeur.nom,
      value: valeur.value, status: valeur.status,
      numerateur: valeur.numerateur, denominateur: valeur.denominateur,
    }))).toEqual([
      {
        territory: '29001', type: 'commune', nom: 'Commune C',
        value: null, status: 'suppressed', numerateur: undefined, denominateur: undefined,
      },
      {
        territory: '22001', type: 'commune', nom: 'Commune A',
        value: 30, status: 'measured', numerateur: 30, denominateur: 100,
      },
    ])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/part_passoires?cibles=commune%3A29001&cibles=commune%3A22001'),
    ])
  })

  it('porte la Combinaison d’une ressource valeur pour une cible unique', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'prix_m2', coordinates: { annee: '2023' } },
        level: 'commune',
        scope: { kind: 'cibles', cibles: ['commune:22001'] },
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'available' })
    expect(cohort!.combinaison).toBe('moyenne_des_valeurs')
    expect(cohort!.values).toEqual([
      expect.objectContaining({ territory: '22001', value: 3200, status: 'measured' }),
    ])
    // Une demande seule ne filtre aucun axe : la clé de cache reste celle de
    // la ressource entière, jamais une forme par lot.
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/prix_m2?cibles=commune%3A22001'),
    ])
  })

  it('ne filtre aucun axe pour une demande cibles unique', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'petite_mesure', coordinates: { zone: 'b', periode: '2020' } },
        level: 'commune', scope: { kind: 'cibles', cibles: ['commune:22001'] },
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'available' })
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/petite_mesure?cibles=commune%3A22001'),
    ])
  })

  it('filtre une lecture cibles sur les seuls axes communs à tout le lot, jamais un nom d’axe', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const cibles = ['commune:22001']
    const cohorts = await acquireCelluleRefs([
      {
        cell: { resource: 'petite_mesure', coordinates: { zone: 'b', periode: '2020' } },
        level: 'commune', scope: { kind: 'cibles', cibles },
      },
      {
        cell: { resource: 'petite_mesure', coordinates: { zone: 'b', periode: '2021' } },
        level: 'commune', scope: { kind: 'cibles', cibles },
      },
    ])
    expect(cohorts.map((cohort) => cohort.values[0]!.value)).toEqual([5, 5])
    // `zone` est identique dans tout le lot, `periode` varie : un seul filtre.
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/petite_mesure?cibles=commune%3A22001&zone=b'),
    ])
  })

  it('ne filtre aucun axe cibles quand toutes les demandes du lot diffèrent partout', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const cibles = ['commune:22001']
    await acquireCelluleRefs([
      {
        cell: { resource: 'petite_mesure', coordinates: { zone: 'a', periode: '2020' } },
        level: 'commune', scope: { kind: 'cibles', cibles },
      },
      {
        cell: { resource: 'petite_mesure', coordinates: { zone: 'b', periode: '2021' } },
        level: 'commune', scope: { kind: 'cibles', cibles },
      },
    ])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/petite_mesure?cibles=commune%3A22001'),
    ])
  })

  it('laisse la lecture niveau entier inchangée (aucun filtre préalable)', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    await acquireCelluleRefs([
      {
        cell: { resource: 'petite_mesure', coordinates: { zone: 'b', periode: '2020' } },
        level: 'commune',
      },
      {
        cell: { resource: 'petite_mesure', coordinates: { zone: 'b', periode: '2021' } },
        level: 'commune',
      },
    ])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/petite_mesure'),
    ])
  })

  it('rend une forme non prise en charge sans requête pour une cible inconnue de la référence', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'part_passoires', coordinates: {} },
        level: 'commune',
        scope: { kind: 'cibles', cibles: ['commune:99999'] },
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'unsupported_shape', shape: 'cible_absente' })
    expect(cohort!.values).toEqual([])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([])
  })

  it('refuse une cible dont le type diffère du niveau demandé, sans requête de valeurs', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'part_passoires', coordinates: {} },
        level: 'commune',
        scope: { kind: 'cibles', cibles: ['epci:200000001'] },
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'unsupported_shape', shape: 'cible_hors_niveau' })
    expect(cohort!.values).toEqual([])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([])
  })

  it('type une cible absente de l’ensemble de cibles comme cible absente, jamais publication_absent', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'mesure_cible_absente', coordinates: {} },
        level: 'commune',
        scope: { kind: 'cibles', cibles: ['commune:22002'] },
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'unsupported_shape', shape: 'cible_absente' })
    expect(cohort!.availability.status).not.toBe('publication_unavailable')
    expect(cohort!.values).toEqual([])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/mesure_cible_absente?cibles=commune%3A22002'),
    ])
  })

  it('compose une Cohorte de zonage nommée par cibles depuis les communes publiées', async () => {
    const fetchMock = installer(membresAvecAav)
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'part_passoires', coordinates: {} },
        level: 'aav',
        scope: { kind: 'cibles', cibles: ['aav:042'] },
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'available' })
    expect(cohort!.values).toHaveLength(1)
    expect(cohort!.values[0]).toMatchObject({ territory: '042', type: 'aav', status: 'measured' })
    expect(cohort!.values[0]!.value).toBeCloseTo((30 + 10) / (100 + 50) * 100)
    expect(cohort!.values[0]!.sources).toEqual([expect.objectContaining({ sourceId: 'insee_rp' })])
    // A zoning Cohorte composes from the whole published reference, never a cible slice.
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/part_passoires'),
    ])
  })
})

describe('acquisition partagée des Cellules — filtre dérivé des faits du catalogue', () => {
  it('lit la ressource entière quand l’estimation du catalogue tient sous la limite de l’API', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'petite_mesure', coordinates: { zone: 'b', periode: '2020' } },
        level: 'commune',
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'available' })
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/petite_mesure'),
    ])
  })

  it('essaie la lecture entière puis 413 → retry filtré sur l’axe déclaré le plus discriminant, jamais sur un nom d’axe', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'grande_mesure', coordinates: { zone: 'b', periode: '2020' } },
        level: 'commune',
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'available' })
    // `zone` declares three keys against `periode`'s two: the contract facts
    // choose the axis; no `typequ` axis exists on this resource.
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/grande_mesure'),
      avecVersion('/api/v2/values/grande_mesure?zone=b'),
    ])
    expect(cohort!.values).toEqual([
      expect.objectContaining({ territory: '22001', value: 7, status: 'measured' }),
      expect.objectContaining({ territory: '22002', value: null, status: 'suppressed' }),
      expect.objectContaining({ territory: '29001', value: 3, status: 'measured' }),
      expect.objectContaining({ territory: '29002', value: 3, status: 'measured' }),
    ])
  })

  it('mémorise pour la session qu’une ressource refusée en entier se lit filtrée (un seul 413)', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [premiere] = await acquireCelluleRefs([
      {
        cell: { resource: 'grande_mesure', coordinates: { zone: 'b', periode: '2020' } },
        level: 'commune',
      },
    ])
    expect(premiere!.availability).toEqual({ status: 'available' })
    const [seconde] = await acquireCelluleRefs([
      {
        cell: { resource: 'grande_mesure', coordinates: { zone: 'c', periode: '2021' } },
        level: 'commune',
      },
    ])
    expect(seconde!.availability).toEqual({ status: 'available' })
    const valeurs = urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))
    expect(valeurs).toEqual([
      avecVersion('/api/v2/values/grande_mesure'),
      avecVersion('/api/v2/values/grande_mesure?zone=b'),
      avecVersion('/api/v2/values/grande_mesure?zone=c'),
    ])
    expect(valeurs.filter((url) => url === avecVersion('/api/v2/values/grande_mesure'))).toHaveLength(1)
  })

  it('rend un refus typé quand la lecture filtrée est elle-même refusée 413', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'mesure_refusee', coordinates: { zone: 'b', periode: '2020' } },
        level: 'commune',
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'unsupported_shape', shape: 'lecture_trop_grande' })
    expect(cohort!.values).toEqual([])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/mesure_refusee'),
      avecVersion('/api/v2/values/mesure_refusee?zone=b'),
    ])
  })

  it('fusionne le filtre commun du lot cibles avec le filtre décidé au retry 413', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const cibles = ['commune:22001']
    const cohorts = await acquireCelluleRefs([
      {
        cell: { resource: 'mesure_refusee', coordinates: { zone: 'b', periode: '2020' } },
        level: 'commune', scope: { kind: 'cibles', cibles },
      },
      {
        cell: { resource: 'mesure_refusee', coordinates: { zone: 'c', periode: '2020' } },
        level: 'commune', scope: { kind: 'cibles', cibles },
      },
    ])
    expect(cohorts.map((cohort) => cohort.availability))
      .toEqual([
        { status: 'unsupported_shape', shape: 'lecture_trop_grande' },
        { status: 'unsupported_shape', shape: 'lecture_trop_grande' },
      ])
    const valeurs = urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/mesure_refusee'))
    // Lecture commune filtrée sur `periode` (une fois pour le lot), puis un
    // retry par demande fusionnant periode avec l'axe le plus discriminant
    // choisi par les faits du descripteur (zone).
    expect(valeurs).toHaveLength(3)
    const communes = valeurs.filter((url) => !url.includes('zone='))
    expect(communes).toEqual([avecVersion('/api/v2/values/mesure_refusee?cibles=commune%3A22001&periode=2020')])
    const fusionnes = valeurs.filter((url) => url.includes('zone='))
    expect(fusionnes).toHaveLength(2)
    expect(fusionnes.every((url) => url.includes('periode=2020'))).toBe(true)
    expect(fusionnes.some((url) => url.includes('zone=b'))).toBe(true)
    expect(fusionnes.some((url) => url.includes('zone=c'))).toBe(true)
  })

  it('refuse sans lecture filtrée une lecture refusée 413 dont la demande ne nomme pas tous les axes déclarés', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      {
        cell: { resource: 'grande_mesure', coordinates: { zone: 'b' } },
        level: 'commune',
      },
    ])
    expect(cohort!.availability).toEqual({ status: 'unsupported_shape', shape: 'coordonnee_absente' })
    expect(cohort!.values).toEqual([])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/grande_mesure'),
    ])
  })

  it('garde une ressource absente du catalogue comme état typé, sans requête de valeurs', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [cohort] = await acquireCelluleRefs([
      { cell: { resource: 'inconnue', coordinates: {} }, level: 'commune' },
    ])
    expect(cohort!.availability).toEqual({
      status: 'publication_unavailable', reason: 'publication_absent', family: 'v2',
    })
    expect(cohort!.values).toEqual([])
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([])
  })
})

const attendre = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 0)) }

describe('acquisition partagee des Cellules - prechargement (#1544)', () => {
  const cell = { resource: 'part_passoires', coordinates: {} }
  const reads = [{ cell, level: 'commune' as const }]

  it('deduplique une precharge avec l acquisition ulterieure : une seule requete de valeur', async () => {
    const base = installer()
    const enAttente: Array<{ url: string; resoudre: (reponse: Response) => void }> = []
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.startsWith('/api/v2/values/')) {
        return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
      }
      return base(texte)
    })
    vi.stubGlobal('fetch', fetchMock)
    const precharge = prefetchCelluleRefs(reads)
    await attendre()
    expect(enAttente.map(({ url }) => url)).toEqual([avecVersion('/api/v2/values/part_passoires')])
    // L acquisition qui a besoin de la meme lecture rejoint la promesse en vol.
    const acquisition = acquireCelluleRefs(reads)
    await attendre()
    expect(enAttente).toHaveLength(1)
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/part_passoires'),
    ])
    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await precharge
    const cohorts = await acquisition
    expect(cohorts).toHaveLength(1)
    expect(cohorts[0]!.availability).toEqual({ status: 'available' })
    expect(cohorts[0]!.values[0]).toMatchObject({ territory: '22001', value: 30, status: 'measured' })
  })

  it('garde un echec de precharge silencieux ; la lecture necessaire rend l erreur typee', async () => {
    const base = installer()
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const texte = String(url)
      if (texte.startsWith('/api/v2/values/')) {
        return new Response(JSON.stringify({ detail: { message: 'boom' } }), { status: 500 })
      }
      return base(texte)
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(prefetchCelluleRefs(reads)).resolves.toBeUndefined()
    await expect(acquireCelluleRefs(reads)).rejects.toBeInstanceOf(ErreurHttp)
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/'))).toEqual([
      avecVersion('/api/v2/values/part_passoires'),
      avecVersion('/api/v2/values/part_passoires'),
    ])
  })

  it('laisse l epinglage de session inchange : un 409 en precharge leve le rechargement et reste type', async () => {
    const base = installer()
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const texte = String(url)
      if (texte.startsWith('/api/v2/values/')) {
        return new Response(JSON.stringify({ detail: { message: 'reference changee' } }), { status: 409 })
      }
      return base(texte)
    })
    vi.stubGlobal('fetch', fetchMock)
    expect(etatSession().value.miseAJourRequise).toBe(false)
    await expect(prefetchCelluleRefs(reads)).resolves.toBeUndefined()
    expect(etatSession().value.miseAJourRequise).toBe(true)
    await expect(acquireCelluleRefs(reads)).rejects.toBeInstanceOf(ErreurReferencePerimee)
  })

  it('passe par le retry 413 en precharge : la lecture suivante reutilise la lecture filtree memorisee', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const lectureGrande = {
      cell: { resource: 'grande_mesure', coordinates: { zone: 'b', periode: '2020' } },
      level: 'commune' as const,
    }
    await expect(prefetchCelluleRefs([lectureGrande])).resolves.toBeUndefined()
    const [cohort] = await acquireCelluleRefs([lectureGrande])
    expect(cohort!.availability).toEqual({ status: 'available' })
    // Prefetch a fait le 413 puis le retry filtre ; l'acquisition suivante
    // reutilise le cache (memo 413 + promesse filtree) : aucun 413 de plus.
    expect(urls(fetchMock).filter((url) => url.startsWith('/api/v2/values/grande_mesure'))).toEqual([
      avecVersion('/api/v2/values/grande_mesure'),
      avecVersion('/api/v2/values/grande_mesure?zone=b'),
    ])
  })
})