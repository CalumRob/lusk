/**
 * Planification des lectures de figures (#1327, #1368).
 */
import { describe, expect, it } from 'vitest'

import { planifierLecturesFigures } from '@/atelier/figureReadPlan'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { planFigureReads } from '@/cahier/figure/read'
import type { CahierFigureSpec } from '@/cahier/figure/types'

function spec(enc: Partial<CahierFigureSpec['encodings']>): CahierFigureSpec {
  return { prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' }, encodings: enc, display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {} }
}
function cohort(resource: string, coordinates: Record<string, string>, level: 'commune' | 'epci' = 'commune'): AdmittedCohort {
  return { key: 'k', cell: { resource, coordinates }, level, availability: { status: 'available' }, values: [] }
}

describe('planifierLecturesFigures', () => {
  it("relit seulement la nouvelle Cellule quand le Y d'une figure change", () => {
    const x = { resource: 'a', coordinates: { x: '1' } }
    const y2 = { resource: 'b', coordinates: { y: '2' } }
    const other = spec({ x: { resource: 'c', coordinates: { k: '1' } }, y: { resource: 'd', coordinates: { k: '2' } } })
    const after = [spec({ x, y: y2 }), other]
    const existing = [cohort('a', { x: '1' }), cohort('b', { y: '1' }), cohort('c', { k: '1' }), cohort('d', { k: '2' })]
    const plan = planifierLecturesFigures(after, existing)
    expect(plan.missing).toEqual([{ level: 'commune', cell: y2 }])
    expect(plan.kept.map((c) => c.cell)).toEqual([x, { resource: 'c', coordinates: { k: '1' } }, { resource: 'd', coordinates: { k: '2' } }])
    expect(plan.wantedKeys.size).toBe(4)
  })

  it('ne relit rien et retire la cohorte obsolete quand un encodage est retire', () => {
    const existing = [cohort('a', { x: '1' }), cohort('b', { y: '1' })]
    const plan = planifierLecturesFigures([spec({ x: { resource: 'a', coordinates: { x: '1' } } })], existing)
    expect(plan.missing).toEqual([])
    expect(plan.kept.map((c) => c.cell.resource)).toEqual(['a'])
  })

  it("garde les cohortes existantes en cas d'echec (lecture partielle): rien de manquant", () => {
    const existing = [cohort('a', { x: '1' })]
    const plan = planifierLecturesFigures([spec({ x: { resource: 'a', coordinates: { x: '1' } } })], existing)
    expect(plan.missing).toEqual([])
    expect(plan.kept).toHaveLength(1)
  })
})

/* ---------------------------------------------------------------- #1368 */

const structureAge: FigureDiscoveryResource = {
  resource_id: 'structure_age',
  label: 'Structure par âge',
  unit: '%',
  allowed_levels: ['commune', 'epci'],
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
const commune = { id: '22001', type: 'commune' as const }
const autreCommune = { id: '22002', type: 'commune' as const }
const stepsSpec: CahierFigureSpec = {
  prereglage: 'barres', mark: 'bar',
  rows: { kind: 'steps', resource: 'structure_age', coordinate: 'detail' },
  encodings: { y: { resource: 'structure_age', coordinates: { sex: 'F' } } },
  display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
}

function admitted(key: string, cell: { resource: string; coordinates: Record<string, string> }): AdmittedCohort {
  return { key, cell, level: 'commune', availability: { status: 'available' }, values: [] }
}

describe('planifierLecturesFigures — lignes par étapes (#1368)', () => {
  it('développe l’axe des étapes en une lecture du territoire, dans l’ordre producteur', () => {
    const demand = planFigureReads([stepsSpec], { territory: commune, discovery })
    expect(demand).toHaveLength(1)
    expect(demand[0]!.item.target).toEqual({ kind: 'territory', type: 'commune', id: '22001' })
    expect(demand[0]!.item.coordinates).toEqual({ sex: ['F'], detail: ['0-14', '15-29', '30-44'] })
  })

  it('sans territoire, une figure d’étapes ne lit rien', () => {
    expect(planFigureReads([stepsSpec], { territory: null, discovery })).toEqual([])
    const plan = planifierLecturesFigures([stepsSpec], [], { territory: null, discovery })
    expect(plan.missing).toEqual([])
    expect(plan.wantedKeys.size).toBe(0)
  })

  it('changer de territoire change la clé de lecture : l’ancienne cohorte part, la nouvelle est relue', () => {
    const [first] = planFigureReads([stepsSpec], { territory: commune, discovery })
    const plan = planifierLecturesFigures([stepsSpec], [admitted(first!.key, first!.cell)], { territory: autreCommune, discovery })
    expect(plan.missing).toHaveLength(1)
    expect(plan.missing[0]!.steps?.territory).toBe('22002')
    expect(plan.kept).toEqual([])
  })

  it('recharger la même figure ne relit rien', () => {
    const [first] = planFigureReads([stepsSpec], { territory: commune, discovery })
    const plan = planifierLecturesFigures([stepsSpec], [admitted(first!.key, first!.cell)], { territory: commune, discovery })
    expect(plan.missing).toEqual([])
    expect(plan.kept).toHaveLength(1)
    expect(plan.kept[0]!.key).toBe(first!.key)
  })

  it('ne relit que l’encodage ajouté', () => {
    const [first] = planFigureReads([stepsSpec], { territory: commune, discovery })
    const avecX: CahierFigureSpec = { ...stepsSpec, encodings: { ...stepsSpec.encodings, x: { resource: 'structure_age', coordinates: { sex: 'M' } } } }
    const plan = planifierLecturesFigures([avecX], [admitted(first!.key, first!.cell)], { territory: commune, discovery })
    expect(plan.missing).toHaveLength(1)
    expect(plan.kept).toHaveLength(1)
  })
})
