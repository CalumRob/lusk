/**
 * #1368 — les lignes d'une Figure par les étapes d'un axe de détail.
 *
 * Un axe déclaré par le producteur (ici `detail`) se décline en étapes, dans
 * l'ordre déclaré, pour le territoire du Cahier. Une étape sans valeur est
 * comptée « non tracée », jamais tracée comme zéro ; sans territoire, la
 * Figure dit honnêtement qu'il faut en choisir un.
 */
import { describe, expect, it } from 'vitest'

import { readKey, territoryKey } from '@/atelier/figureReadPlan'
import type { AdmittedCohort } from '@/atelier/types'
import {
  FIGURE_ETAPES_AXE_INDECLARE_TEXT, FIGURE_ETAPES_SANS_TERRITOIRE_TEXT,
} from '@/cahier/content'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { composeFigure, figureSources } from '@/cahier/figure/grammar'
import { acquireFigureCohorts } from '@/cahier/figure/read'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'

const structureAge: FigureDiscoveryResource = {
  resource_id: 'structure_age',
  label: 'Structure par âge',
  unit: '%',
  allowed_levels: ['commune'],
  sources: ['insee-rp'],
  cellule: {
    coordinates: [
      {
        name: 'detail',
        values: [
          { value: '0-14', label: '0 à 14 ans', unit: '%' },
          { value: '15-29', label: '15 à 29 ans', unit: '%' },
          { value: '30-44', label: '30 à 44 ans', unit: '%' },
        ],
      },
      { name: 'sex', values: [{ value: 'F', label: 'Femmes' }] },
    ],
  },
}
const discovery = [structureAge]
const commune: Territoire = {
  territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: '200000001',
}
const yCell = { resource: 'structure_age', coordinates: { sex: 'F' } }
const ETAPES = ['0-14', '15-29', '30-44']
const spec: CahierFigureSpec = {
  prereglage: 'barres',
  mark: 'bar',
  rows: { kind: 'steps', resource: 'structure_age', coordinate: 'detail' },
  encodings: { y: yCell },
  display: displayedByDefault(),
  texts: {},
}

/** La Cellule exacte d'une étape : l'axe des lignes remplacé par sa valeur. */
function etapeCell(detail: string) {
  return { resource: yCell.resource, coordinates: { ...yCell.coordinates, detail } }
}

const source = { sourceId: 'insee-rp', name: 'INSEE — Recensement', vintageId: '2023', version: '2023' }

/** Une cohorte exacte par étape servie, sous la clé que l'acquisition stocke. */
function cohorts(
  values: Array<[string, number | null, 'measured' | 'suppressed' | 'not_available']>,
): AdmittedCohort[] {
  return values.map(([detail, value, status]) => ({
    key: territoryKey(etapeCell(detail), 'commune', '22001'),
    cell: etapeCell(detail),
    level: 'commune',
    availability: { status: 'available' },
    values: [{
      territory: '22001', type: 'commune', nom: 'Commune A', value, status,
      sources: [source], coordinates: { detail, sex: 'F' },
    }],
  }))
}

describe('grammaire de Figure — lignes par étapes (#1368)', () => {
  it('compose une ligne par étape déclarée, dans l’ordre producteur, avec ses intitulés', () => {
    const model = composeFigure({
      spec,
      reference: [commune],
      cohorts: cohorts([['0-14', 0.18, 'measured'], ['15-29', 0.20, 'measured'], ['30-44', 0.25, 'measured']]),
      discovery,
      territory: commune,
    })
    expect(model.categories).toEqual([
      { key: '0-14', label: '0 à 14 ans' },
      { key: '15-29', label: '15 à 29 ans' },
      { key: '30-44', label: '30 à 44 ans' },
    ])
    expect(model.points.map((point) => [point.key, point.x, point.y])).toEqual([
      ['0-14', 0, 18],
      ['15-29', 1, 20],
      ['30-44', 2, 25],
    ])
    expect(model.level).toBe('commune')
    expect(model.stepsAxisLabel).toBe('Détail')
  })

  it('compte une étape masquée ou absente « non tracée », jamais zéro', () => {
    const sansLigne: AdmittedCohort = {
      key: territoryKey(etapeCell('30-44'), 'commune', '22001'),
      cell: etapeCell('30-44'),
      level: 'commune',
      availability: { status: 'available' },
      values: [],
    }
    const model = composeFigure({
      spec,
      reference: [commune],
      cohorts: [...cohorts([['0-14', 0.18, 'measured'], ['15-29', null, 'suppressed']]), sansLigne],
      discovery,
      territory: commune,
    })
    expect(model.points.map((point) => point.key)).toEqual(['0-14'])
    expect(model.nonTracees.count).toBe(2)
    const parEtape = Object.fromEntries(model.nonTracees.rows.map((row) => [row.territory.id, row.reasons.join(' ')]))
    expect(parEtape['15-29']).toContain('Valeur masquée')
    expect(parEtape['30-44']).toContain('Absence de donnée')
    expect(model.points.every((point) => point.y !== 0)).toBe(true)
  })

  it('sans territoire (Cahier ouvert), état honnête « choisir un territoire »', () => {
    const model = composeFigure({ spec, reference: [commune], cohorts: [], discovery })
    expect(model.points).toEqual([])
    expect(model.nonTracees.count).toBe(0)
    expect(model.emptyText).toBe(FIGURE_ETAPES_SANS_TERRITOIRE_TEXT)
    expect(model.level).toBeNull()
    // Les étapes restent connues et ordonnées par la découverte.
    expect(model.categories?.map((category) => category.key)).toEqual(ETAPES)
  })

  it('dit honnêtement qu’un axe n’est pas déclaré, au lieu de ne rien montrer', () => {
    const model = composeFigure({
      spec: { ...spec, rows: { kind: 'steps', resource: 'structure_age', coordinate: 'annee' } },
      reference: [commune],
      cohorts: [],
      discovery,
      territory: commune,
    })
    expect(model.categories).toEqual([])
    expect(model.emptyText).toBe(FIGURE_ETAPES_AXE_INDECLARE_TEXT)
  })

  it('n’applique pas le filtre de groupe aux lignes d’étapes', () => {
    const cohortes = cohorts([['0-14', 0.18, 'measured'], ['15-29', 0.20, 'measured']])
    const sansGroupe = composeFigure({ spec, reference: [commune], cohorts: cohortes, discovery, territory: commune })
    const avecGroupe = composeFigure({
      spec, reference: [commune], cohorts: cohortes, discovery, territory: commune,
      groupTerritoryIds: new Set<string>(),
    })
    expect(avecGroupe.points).toEqual(sansGroupe.points)
    expect(avecGroupe.nonTracees).toEqual(sansGroupe.nonTracees)
  })

  it('ne lit qu’une seule fois une Cellule partagée par deux encodages', () => {
    const model = composeFigure({
      spec: { ...spec, encodings: { x: yCell, y: yCell } },
      reference: [commune],
      cohorts: cohorts([['0-14', 0.18, 'measured'], ['15-29', 0.20, 'measured']]),
      discovery,
      territory: commune,
    })
    expect(model.points.map((point) => [point.x, point.y])).toEqual([[18, 18], [20, 20]])
  })

  it('source la cohorte des étapes, jamais une cohorte de niveau de la même Cellule', () => {
    const levelCohort: AdmittedCohort = {
      key: readKey({ cell: yCell, level: 'commune' }),
      cell: yCell,
      level: 'commune',
      availability: { status: 'available' },
      values: [{
        territory: '22002', type: 'commune', nom: 'Commune B', value: 0.99, status: 'measured',
        sources: [{ sourceId: 'piege', name: 'Source piège', vintageId: '1', version: '1' }],
        coordinates: { detail: '0-14', sex: 'F' },
      }],
    }
    expect(figureSources(spec, [levelCohort, ...cohorts([['0-14', 0.18, 'measured']])], { territory: commune, discovery })
      .map((entry) => entry.name)).toEqual(['INSEE — Recensement'])
  })
})

describe('lecture réelle → composition (#1368)', () => {
  const VALEURS: Record<string, number> = { '0-14': 0.18, '15-29': 0.2, '30-44': 0.25 }

  /** Le client sémantique simulé : une lecture exacte par étape, une ligne servie. */
  function fetcher() {
    const appels: Array<{ items: Array<{ coordinates?: Record<string, string[]> }> }> = []
    const fake = async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const body = JSON.parse(String(init?.body)) as {
        items: Array<{ id: string; resource: string; target: Record<string, unknown>; coordinates?: Record<string, string[]> }>
      }
      appels.push(body)
      const results = body.items.map((item) => {
        const detail = item.coordinates?.detail?.[0] ?? ''
        return {
          id: item.id, resource: item.resource, status: 'available',
          data: {
            resource: item.resource,
            target: item.target,
            result: [{
              territory: { id: '22001', type: 'commune', name: 'Commune A' },
              cellule: item.coordinates,
              value: VALEURS[detail] ?? null,
              status: 'measured',
              sources: [{
                source_id: source.sourceId, name: source.name, vintage_id: source.vintageId,
                version: source.version,
              }],
            }],
          },
        }
      })
      return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results }), { status: 200 })
    }
    return { fake, appels }
  }

  it('l’acquisition réelle nourrit la grammaire : les valeurs des étapes sont celles servies', async () => {
    const { fake, appels } = fetcher()
    const cohorts = await acquireFigureCohorts([spec], {
      fetcher: fake, discovery, territory: { id: '22001', type: 'commune' },
    })
    // Une seule requête pour les trois étapes (≤ 12 lectures par lot).
    expect(appels).toHaveLength(1)
    expect(appels[0]!.items.map((item) => item.coordinates?.detail)).toEqual(ETAPES.map((detail) => [detail]))
    const model = composeFigure({ spec, reference: [commune], cohorts, discovery, territory: commune })
    expect(model.points.map((point) => [point.key, point.y])).toEqual([
      ['0-14', 18], ['15-29', 20], ['30-44', 25],
    ])
    expect(model.nonTracees.count).toBe(0)
  })

  it('une cohorte de niveau de la même Cellule ne se lit pas à la place des étapes', async () => {
    const { fake } = fetcher()
    const levelCohort: AdmittedCohort = {
      key: readKey({ cell: yCell, level: 'commune' }),
      cell: yCell,
      level: 'commune',
      availability: { status: 'available' },
      values: [{
        territory: '22002', type: 'commune', nom: 'Commune B', value: 9.99, status: 'measured',
        sources: [], coordinates: { detail: '0-14', sex: 'F' },
      }],
    }
    const cohorts = await acquireFigureCohorts([spec], {
      fetcher: fake, discovery, territory: { id: '22001', type: 'commune' },
    })
    const model = composeFigure({
      spec, reference: [commune], cohorts: [levelCohort, ...cohorts], discovery, territory: commune,
    })
    // La valeur de la commune 22001, jamais celle de la cohorte de niveau (22002 → 999).
    expect(model.points.find((point) => point.key === '0-14')!.y).toBe(18)
  })
})
