/**
 * Planification des lectures de figures (#1327).
 */
import { describe, expect, it } from 'vitest'

import { planifierLecturesFigures } from '@/atelier/figureReadPlan'
import type { AdmittedCohort } from '@/atelier/types'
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

  it('un repère variable se planifie au niveau du territoire focal, pas sans territoire (#1369 r16)', () => {
    const celluleRepere = { resource: 'rep', coordinates: { detail: 'median' } }
    const avecRepere: CahierFigureSpec = {
      ...spec({ x: { resource: 'a', coordinates: {} }, y: { resource: 'b', coordinates: {} } }),
      reperes: { y: { cellule: celluleRepere } },
    }
    const avecFocal = planifierLecturesFigures([avecRepere], [], 'epci')
    expect(avecFocal.missing).toContainEqual({ level: 'epci', cell: celluleRepere })
    const sansTerritoire = planifierLecturesFigures([avecRepere], [], null)
    expect(sansTerritoire.missing.some((r) => r.cell.resource === 'rep')).toBe(false)
    expect(sansTerritoire.wantedKeys.size).toBe(2)
  })

  it('le repère variable des Barres se planifie au niveau par défaut du Cahier (#1369 r16)', () => {
    const celluleRepere = { resource: 'rep', coordinates: {} }
    const barres: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
      bars: {
        bars: [{ barres: [{ segments: [{ cell: { resource: 'a', coordinates: {} }, territory: { kind: 'cahier' } }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule',
        reperes: { y: { cellule: celluleRepere } },
      },
    }
    const plan = planifierLecturesFigures([barres], [])
    expect(plan.missing).toContainEqual({ level: 'region', cell: celluleRepere })
  })
})
