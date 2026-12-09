/**
 * #1368 — les lignes d'une Figure par les étapes d'un axe de détail.
 *
 * Un axe déclaré par le producteur (ici `detail`) se décline en étapes, dans
 * l'ordre déclaré, pour le territoire du Cahier. Une étape sans valeur est
 * comptée « non tracée », jamais tracée comme zéro ; sans territoire, la
 * Figure dit honnêtement qu'il faut en choisir un.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import { FIGURE_ETAPES_SANS_TERRITOIRE_TEXT } from '@/cahier/content'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { composeFigure } from '@/cahier/figure/grammar'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'

const structureAge: FigureDiscoveryResource = {
  resource_id: 'structure_age',
  label: 'Structure par âge',
  unit: '%',
  allowed_levels: ['commune'],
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
const spec: CahierFigureSpec = {
  prereglage: 'barres',
  mark: 'bar',
  rows: { kind: 'steps', resource: 'structure_age', coordinate: 'detail' },
  encodings: { y: yCell },
  display: displayedByDefault(),
  texts: {},
}

function cohort(
  values: Array<[string, number | null, 'measured' | 'suppressed' | 'not_available']>,
): AdmittedCohort {
  return {
    key: cellKey(yCell) + '|commune',
    cell: yCell,
    level: 'commune',
    availability: { status: 'available' },
    values: values.map(([detail, value, status]) => ({
      territory: '22001',
      type: 'commune',
      nom: 'Commune A',
      value,
      status,
      sources: [],
      coordinates: { detail, sex: 'F' },
    })),
  }
}

describe('grammaire de Figure — lignes par étapes (#1368)', () => {
  it('compose une ligne par étape déclarée, dans l’ordre producteur, avec ses intitulés', () => {
    const model = composeFigure({
      spec,
      reference: [commune],
      cohorts: [cohort([['0-14', 0.18, 'measured'], ['15-29', 0.20, 'measured'], ['30-44', 0.25, 'measured']])],
      discovery,
      territory: commune,
    })
    expect(model.categories).toEqual([
      { key: '0-14', label: '0 à 14 ans', index: 0 },
      { key: '15-29', label: '15 à 29 ans', index: 1 },
      { key: '30-44', label: '30 à 44 ans', index: 2 },
    ])
    expect(model.points.map((point) => [point.key, point.x, point.y])).toEqual([
      ['0-14', 0, 18],
      ['15-29', 1, 20],
      ['30-44', 2, 25],
    ])
    expect(model.level).toBe('commune')
  })

  it('compte une étape masquée ou absente « non tracée », jamais zéro', () => {
    const model = composeFigure({
      spec,
      reference: [commune],
      cohorts: [cohort([['0-14', 0.18, 'measured'], ['15-29', null, 'suppressed']])],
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
    expect(model.categories?.map((category) => category.key)).toEqual(['0-14', '15-29', '30-44'])
  })

  it('n’applique pas le filtre de groupe aux lignes d’étapes', () => {
    const cohortes = [cohort([['0-14', 0.18, 'measured'], ['15-29', 0.20, 'measured']])]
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
      cohorts: [cohort([['0-14', 0.18, 'measured'], ['15-29', 0.20, 'measured']])],
      discovery,
      territory: commune,
    })
    expect(model.points.map((point) => [point.x, point.y])).toEqual([[18, 18], [20, 20]])
  })
})
