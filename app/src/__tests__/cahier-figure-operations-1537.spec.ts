import { beforeEach, describe, expect, it } from 'vitest'

import { commettreFigure, definirEncodage, definirFiltreFigure, definirNiveau, changerPrereglage, reporterVersMarque } from '@/cahier/figure/operations'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'
import type { FiltreSpecData, FiltreConditionEntree } from '@/cahier/figure/core/filtre'

beforeEach(() => {
  // no-op (no window dependency)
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

function filtreA(): FiltreSpecData {
  const node: FiltreConditionEntree = { source: { kind: 'cellule', cellule: cellX, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } }
  return { conditions: { A: node }, expression: 'A', auto: true }
}

describe('operations nouvelles (#1537)', () => {
  it('definirEncodage pose un encodage', () => {
    const s = specBase({ encodings: { x: cellX, y: cellY } })
    const r = definirEncodage(s, 'colour', cellColourB)
    expect(r.encodings.colour).toEqual(cellColourB)
    // immutabilité + autres encodages préservés
    expect(s.encodings.colour).toBeUndefined()
    expect(r.encodings.x).toEqual(cellX)
  })

  it('definirNiveau change le niveau', () => {
    const s = specBase()
    const r = definirNiveau(s, 'epci')
    expect(r.rows).toEqual({ kind: 'level', level: 'epci' })
    expect(s.rows.level).toBe('commune')
  })

  it('changerPrereglage change id et mark', () => {
    const s = specBase()
    const p = FIGURE_PREREGLAGES.find((x) => x.id === 'barres')!
    const n = changerPrereglage(s, p)
    expect(n.prereglage).toBe('barres')
    expect(n.mark).toBe('bar')
    // la spec d origine est intacte
    expect(s.prereglage).toBe('nuage')
    expect(s.mark).toBe('point')
  })

  it('definirFiltreFigure pose puis retire (vidage delegue a retirerFiltre; regle "vide" partagee)', () => {
    const avec = definirFiltreFigure(specBase(), filtreA())
    expect(avec.filtre?.expression).toBe('A')
    // null => retrait (delegue)
    expect(definirFiltreFigure(avec, null).filtre).toBeUndefined()
    // filtre sans conditions => retrait (meme predicat partage, pas de 2e implementation)
    const vide: FiltreSpecData = { conditions: {} as unknown as FiltreSpecData['conditions'], expression: '', auto: true }
    expect(definirFiltreFigure(avec, vide).filtre).toBeUndefined()
    // la loi de commit normalise aussi
    expect(commettreFigure(specBase(), { ...avec, filtre: vide }).filtre).toBeUndefined()
  })

  it('reporterVersMarque copie level/filtre/textes/display/alignments/colours et garde cellules/reperes/part', () => {
    const source = specBase({
      rows: { kind: 'level', level: 'epci' },
      filtre: filtreA(),
      texts: { title: 'T', subtitle: 'S' },
      display: { title: true, subtitle: true, axisTitles: false, legend: true, sources: false, points: false },
      alignments: { title: 'centre' },
      colours: { mark: '#111' },
      encodings: { x: cellX, y: cellY, colour: cellColour },
      reperes: { x: { value: 1, label: 'r' } as unknown as NonNullable<CahierFigureSpec['reperes']>['x'] },
    })
    const cible: CahierFigureSpec = { prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, bars: { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule' } }
    const res = reporterVersMarque(cible, source)
    expect(res.rows.level).toBe('epci')
    expect(res.filtre?.expression).toBe('A')
    expect(res.texts.title).toBe('T')
    expect(res.display.subtitle).toBe(true)
    expect(res.alignments?.title).toBe('centre')
    expect(res.colours?.mark).toBe('#111')
    // gardés sur la cible
    expect(res.encodings).toEqual({})
    expect(res.reperes).toBeUndefined()
    expect(res.bars?.bars).toEqual([])
    expect(res.mark).toBe('bar')
    expect(res.prereglage).toBe('barres')
  })
})