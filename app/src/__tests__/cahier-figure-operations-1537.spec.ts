import { beforeEach, describe, expect, it } from 'vitest'

import { definirEncodage, definirFiltreFigure, definirNiveau, changerPrereglage, reporterVersMarque } from '@/cahier/figure/operations'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '@/cahier/figure/types'

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

const cellX: FigureCell = { resource: 'densite', coordinates: {} }
const cellY: FigureCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }
const cellColour: FigureCell = { resource: 'densite', coordinates: {} }
const cellColourB: FigureCell = { resource: 'sans_theme', coordinates: {} }

function specBase(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: cellX, y: cellY, colour: cellColour },
    display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false },
    texts: {},
    ...overrides,
  }
}

describe('operations nouvelles (#1537)', () => {
  it('definirEncodage pose un encodage', () => {
    const s = specBase({ encodings: { x: cellX, y: cellY } })
    expect(definirEncodage(s, 'colour', cellColourB).encodings.colour).toEqual(cellColourB)
    expect(s.encodings.colour).toBeUndefined()
  })

  it('definirNiveau change le niveau', () => {
    const s = specBase()
    expect(definirNiveau(s, 'epci').rows).toEqual({ kind: 'level', level: 'epci' })
    expect(s.rows.level).toBe('commune')
  })

  it('changerPrereglage change id et mark', () => {
    const s = specBase()
    const p = FIGURE_PREREGLAGES.find((x) => x.id === 'barres')!
    const n = changerPrereglage(s, p)
    expect(n.prereglage).toBe('barres')
    expect(n.mark).toBe('bar')
    // la spec d'origine est intacte
    expect(s.prereglage).toBe('nuage')
  })

  it('definirFiltreFigure pose puis retire', () => {
    const filtre = { conditions: { A: { source: { kind: 'cellule', cellule: cellX, niveau: 'commune' as FigureLevel }, condition: { kind: 'au-moins', valeur: 1 } } }, expression: 'A', auto: true } as any
    const avec = definirFiltreFigure(specBase(), filtre)
    expect(avec.filtre?.expression).toBe('A')
    expect(definirFiltreFigure(avec, null).filtre).toBeUndefined()
    expect(definirFiltreFigure(avec, { conditions: {}, expression: '', auto: true } as any).filtre).toBeUndefined()
  })

  it('reporterVersMarque copie level/filtre/textes/display/alignments/colours et garde cellules/reperes/part', () => {
    const source = specBase({
      rows: { kind: 'level', level: 'epci' },
      filtre: { conditions: { A: {} }, expression: 'A', auto: true } as any,
      texts: { title: 'T', subtitle: 'S' },
      display: { title: true, subtitle: true, axisTitles: false, legend: true, sources: false, points: false },
      alignments: { title: 'centre' },
      colours: { mark: '#111' },
      encodings: { x: cellX, y: cellY, colour: cellColour },
      reperes: { x: { value: 1, label: 'r' } as any },
    })
    const cible = { prereglage: 'barres', mark: 'bar' as const, rows: { kind: 'level' as const, level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, bars: { bars: [], orientation: 'colonnes' as const, sort: 'manuel' as const, percentScale: false, nameSource: 'cellule' as const, colourSource: 'cellule' as const } }
    const res = reporterVersMarque(cible as CahierFigureSpec, source)
    expect(res.rows.level).toBe('epci')
    expect(res.filtre?.expression).toBe('A')
    expect(res.texts.title).toBe('T')
    expect(res.display.subtitle).toBe(true)
    expect(res.alignments?.title).toBe('centre')
    expect(res.colours?.mark).toBe('#111')
    // gardés sur la cible
    expect(res.encodings).toEqual({})
    expect((res as any).reperes).toBeUndefined()
    expect(res.bars?.bars).toEqual([])
    expect(res.mark).toBe('bar')
    expect(res.prereglage).toBe('barres')
  })
})
