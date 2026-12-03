/**
 * Les lectures des Figures (#1272) : une Cellule déjà sur la page n'est lue
 * qu'une fois, et tout passe par le client sémantique partagé.
 */
import { describe, expect, it } from 'vitest'

import type { FigureCell, CahierFigureSpec } from '../cahier/figure/types'
import { acquireFigureCohorts, planFigureReads } from '../cahier/figure/read'
import { atelierDiscoveryFixture, observationCohort } from './helpers/atelierFixtures'

const aedar = {
  resource: 'aedar_territorial_aggregate',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' },
}
const age = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }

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

type BatchBody = {
  contract: string
  items: Array<{ id: string; resource: string; target: Record<string, unknown> }>
}

function fakeFetcher() {
  const appels: BatchBody[] = []
  const fetcher = async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body)) as BatchBody
    appels.push(body)
    const results = body.items.map((item) => ({
      id: item.id,
      resource: item.resource,
      status: 'available',
      data: observationCohort(item.resource, 'commune', [['22001', 12], ['22002', null]]),
    }))
    return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results }), { status: 200 })
  }
  return { fetcher, appels }
}

describe('lectures de Figure — client partagé et déduplication', () => {
  it('demande chaque Cellule une fois par niveau, entre Figures et entre encodages', () => {
    const demand = planFigureReads([figure('commune'), figure('commune', age, aedar)])
    expect(demand).toHaveLength(2)
    expect(new Set(demand.map((entry) => entry.key)).size).toBe(2)
  })

  it('la même Cellule à un autre niveau est une autre cohorte', () => {
    const demand = planFigureReads([figure('commune'), figure('epci')])
    expect(demand).toHaveLength(4)
  })

  it('acquiert une seule requête pour deux Figures qui partagent leurs Cellules', async () => {
    const { fetcher, appels } = fakeFetcher()
    const cohorts = await acquireFigureCohorts(
      [figure('commune'), figure('commune')],
      { fetcher, discovery: atelierDiscoveryFixture },
    )
    expect(appels).toHaveLength(1)
    expect(appels[0]!.items).toHaveLength(2)
    expect(cohorts).toHaveLength(2)
    expect(cohorts.every((cohort) => cohort.availability.status === 'available')).toBe(true)
  })

  it('ne relit pas une Cellule déjà acquise grâce au cache d’identité du client', async () => {
    const { fetcher, appels } = fakeFetcher()
    const options = { fetcher, discovery: atelierDiscoveryFixture }
    await acquireFigureCohorts([figure('commune')], options)
    await acquireFigureCohorts([figure('commune')], options)
    expect(appels).toHaveLength(1)
  })

  it('omet les coordonnées d’une Cellule sans axe, jamais un objet vide', () => {
    const [demand] = planFigureReads([
      figure('commune', { resource: 'densite', coordinates: {} }, age),
    ])
    expect(demand!.item.coordinates).toBeUndefined()
  })
})
