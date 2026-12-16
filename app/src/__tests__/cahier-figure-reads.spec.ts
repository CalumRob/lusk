/**
 * Les lectures des Figures (#1272, #1504) : une Cellule déjà sur la page
 * n'est lue qu'une fois, et tout passe par la couche v2 et la loi.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CahierFigureSpec, FigureCell } from '../cahier/figure/types'
import { acquireFigureCohorts, planFigureReads } from '../cahier/figure/read'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import { creerApiV2Fixture, type RessourceV2Fixture } from './helpers/v2ApiFixture'

const aedar = {
  resource: 'aedar_part',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2' },
}
const age = { resource: 'structure_age', coordinates: { tranche: '65_79', sexe: 'F' } }

const ressources: RessourceV2Fixture[] = [
  {
    id: 'aedar_part',
    unit: '%',
    refuseEntier: true,
    composable: true,
    axes: {
      typequ: ['D265'],
      horizon: ['15'],
      mode: ['bike_lts2'],
    },
    parNiveau: {
      commune: [['22001', 0.12], ['22002', null]],
      epci: [['200000001', 0.1]],
    },
  },
  {
    id: 'structure_age',
    unit: '%',
    composable: true,
    axes: {
      tranche: ['65_79'],
      sexe: ['F'],
    },
    parNiveau: {
      commune: [['22001', 0.05], ['22002', null]],
      epci: [['200000001', 0.04]],
    },
  },
]

function figure(level: 'commune' | 'epci', x: FigureCell = aedar, y: FigureCell = age): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level },
    encodings: { x, y },
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
  }
}

function installer() {
  return creerApiV2Fixture({ reference: atelierReferenceFixture, ressources })
}

afterEach(() => { vi.unstubAllGlobals() })

describe('lectures de Figure - couche v2 partagée et déduplication', () => {
  it('demande chaque Cellule une fois par niveau, entre Figures et entre encodages', () => {
    const demand = planFigureReads([figure('commune'), figure('commune', age, aedar)])
    expect(demand).toHaveLength(2)
    expect(new Set(demand.map((entry) => entry.key)).size).toBe(2)
  })

  it('la même Cellule à un autre niveau est une autre cohorte', () => {
    const demand = planFigureReads([figure('commune'), figure('epci')])
    expect(demand).toHaveLength(4)
  })

  it('acquiert une seule requête par ressource pour deux Figures qui partagent leurs Cellules', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const cohorts = await acquireFigureCohorts([figure('commune'), figure('commune')], {})
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(urls.filter((url) => url.includes('/values/aedar_part?typequ='))).toEqual([
      `/api/v2/values/aedar_part?typequ=D265&version=${'aa'.repeat(32)}`,
    ])
    expect(urls.filter((url) => url.includes('/values/structure_age'))).toHaveLength(1)
    expect(cohorts).toHaveLength(2)
    expect(cohorts.every((cohort) => cohort.availability.status === 'available')).toBe(true)
  })

  it('ne relit pas une Cellule déjà acquise grâce au cache de la couche', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    await acquireFigureCohorts([figure('commune')], {})
    await acquireFigureCohorts([figure('commune')], {})
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(urls.filter((url) => url.includes('/values/aedar_part?typequ='))).toHaveLength(1)
    expect(urls.filter((url) => url.includes('/values/structure_age'))).toHaveLength(1)
  })

  it('planifie une Cellule sans axe avec des coordonnées vides, jamais un objet inventé', () => {
    const [demand] = planFigureReads([
      figure('commune', { resource: 'densite', coordinates: {} }, age),
    ])
    expect(demand!.cell.coordinates).toEqual({})
    expect(demand!.level).toBe('commune')
  })
})
