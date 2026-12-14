/**
 * Les lectures d'une Figure de Barres (#1369) : chaque Cellule au niveau du
 * territoire qu'elle déclare, une seule fois, et seulement ce qui a changé.
 */
import { describe, expect, it } from 'vitest'

import { planifierLecturesFigures } from '@/atelier/figureReadPlan'
import type { AdmittedCohort } from '@/atelier/types'
import { figureReads } from '@/cahier/figure/read'
import type { CahierFigureSpec } from '@/cahier/figure/types'

const voiture = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }
const velo = { resource: 'acces_velo', coordinates: { mode: 'velo' } }

function spec(bars: Array<Array<{ cell: typeof voiture; territory: { kind: 'cahier' } | { kind: 'fixed'; type: 'region' | 'commune'; id: string } }>>): CahierFigureSpec {
  return {
    prereglage: 'barres',
    mark: 'bar',
    rows: { kind: 'level', level: 'commune' },
    encodings: {},
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
    bars: {
      bars: bars.map((segments) => ({ barres: [{ segments }] })),
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule', colourSource: 'cellule',
    },
  }
}

function cohort(resource: string, coordinates: Record<string, string>, level: 'commune' | 'region'): AdmittedCohort {
  return { key: `${resource}|${JSON.stringify(coordinates)}|${level}`, cell: { resource, coordinates }, level, availability: { status: 'available' }, values: [] }
}

describe('lectures d’une Figure de Barres', () => {
  it('lit un segment lié au Cahier à son niveau, un fixe à son propre niveau, une Cellule une fois', () => {
    const s = spec([[
      { cell: voiture, territory: { kind: 'cahier' } },
      { cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' } },
      { cell: velo, territory: { kind: 'cahier' } },
    ]])
    expect(figureReads(s, 'departement')).toEqual([
      { cell: voiture, level: 'departement' },
      { cell: voiture, level: 'region' },
      { cell: velo, level: 'departement' },
    ])
  })

  it('sans territoire de Cahier, lit à la région (Bretagne par défaut)', () => {
    const s = spec([[{ cell: voiture, territory: { kind: 'cahier' } }]])
    expect(figureReads(s, null)).toEqual([{ cell: voiture, level: 'region' }])
  })

  it('ne relit rien quand le Cahier change de niveau si les cohortes le portent déjà, sinon relit', () => {
    const s = spec([[{ cell: voiture, territory: { kind: 'cahier' } }]])
    const existantes = [cohort('acces_voiture', { mode: 'voiture' }, 'commune')]
    const plan = planifierLecturesFigures([s], existantes, 'commune')
    expect(plan.missing).toEqual([])
    expect(plan.kept).toHaveLength(1)
    const apres = planifierLecturesFigures([s], existantes, 'departement')
    expect(apres.missing).toEqual([{ cell: voiture, level: 'departement' }])
    expect(apres.kept).toHaveLength(0)
  })

  it('retirer une Cellule de la toile retire sa lecture', () => {
    const s = spec([[{ cell: voiture, territory: { kind: 'cahier' } }]])
    const existantes = [
      cohort('acces_voiture', { mode: 'voiture' }, 'commune'),
      cohort('acces_velo', { mode: 'velo' }, 'commune'),
    ]
    const plan = planifierLecturesFigures([s], existantes, 'commune')
    expect(plan.kept.map((c) => c.cell.resource)).toEqual(['acces_voiture'])
  })
})
