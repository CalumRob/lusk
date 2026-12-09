/**
 * Les lectures des Figures (#1272) : une Cellule déjà sur la page n'est lue
 * qu'une fois, et tout passe par le client sémantique partagé.
 */
import { describe, expect, it } from 'vitest'

import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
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

/* ---------------------------------------------------------------- #1368 */

const etapesDiscovery: FigureDiscoveryResource[] = [{
  resource_id: 'structure_age', label: 'Structure par âge', unit: '%', allowed_levels: ['commune'],
  cellule: { coordinates: [
    { name: 'detail', values: [
      { value: '0-14', label: '0 à 14 ans', unit: '%' },
      { value: '15-29', label: '15 à 29 ans', unit: '%' },
      { value: '30-44', label: '30 à 44 ans', unit: '%' },
    ] },
    { name: 'sex', values: [{ value: 'F', label: 'Femmes' }] },
  ] },
}]
const etapesSpec: CahierFigureSpec = {
  prereglage: 'barres', mark: 'bar',
  rows: { kind: 'steps', resource: 'structure_age', coordinate: 'detail' },
  encodings: { y: { resource: 'structure_age', coordinates: { sex: 'F' } } },
  display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
}
const commune = { id: '22001', type: 'commune' as const }

describe('lectures de Figure — étapes d’un axe (#1368)', () => {
  const VALEURS: Record<string, number> = { '0-14': 0.18, '15-29': 0.2, '30-44': 0.25 }
  type EtapesBody = {
    contract: string
    items: Array<{ id: string; resource: string; target: Record<string, unknown>; coordinates?: Record<string, string[]> }>
  }
  function etapesFetcher() {
    const appels: EtapesBody[] = []
    const fetcher = async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const body = JSON.parse(String(init?.body)) as EtapesBody
      appels.push(body)
      const results = body.items.map((item) => {
        const detail = item.coordinates?.detail?.[0] ?? ''
        const cellule = Object.fromEntries(
          Object.entries(item.coordinates ?? {}).map(([axis, values]) => [axis, values[0]]),
        )
        return {
          id: item.id, resource: item.resource, status: 'available',
          data: {
            resource: item.resource,
            target: item.target,
            result: [{
              territory: { id: '22001', type: 'commune', name: 'Commune A' },
              cellule, value: VALEURS[detail] ?? null, status: 'measured',
              sources: [],
            }],
          },
        }
      })
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results }), { status: 200 })
    }
    return { fetcher, appels }
  }

  it('lit une Cellule exacte par étape, le tout en une seule requête', async () => {
    const { fetcher, appels } = etapesFetcher()
    const deuxEncodages: CahierFigureSpec = {
      ...etapesSpec,
      encodings: {
        x: { resource: 'structure_age', coordinates: { sex: 'F' } },
        y: { resource: 'structure_age', coordinates: { sex: 'M' } },
      },
    }
    const cohorts = await acquireFigureCohorts([deuxEncodages], { fetcher, discovery: etapesDiscovery, territory: commune })
    // Un seul lot HTTP pour les deux encodages et les trois étapes.
    expect(appels).toHaveLength(1)
    expect(appels[0]!.items).toHaveLength(6)
    expect(appels[0]!.items.slice(0, 3).map((item) => item.coordinates)).toEqual([
      { sex: ['F'], detail: ['0-14'] },
      { sex: ['F'], detail: ['15-29'] },
      { sex: ['F'], detail: ['30-44'] },
    ])
    expect(cohorts.map((cohort) => cohort.values[0]!.coordinates?.detail)).toEqual([
      '0-14', '15-29', '30-44', '0-14', '15-29', '30-44',
    ])
    expect(cohorts.slice(0, 3).map((cohort) => cohort.values[0]!.value)).toEqual([0.18, 0.2, 0.25])
  })

  it('sans territoire, ne demande rien', async () => {
    const { fetcher, appels } = etapesFetcher()
    const cohorts = await acquireFigureCohorts([etapesSpec], { fetcher, discovery: etapesDiscovery })
    expect(cohorts).toEqual([])
    expect(appels).toHaveLength(0)
  })
})
