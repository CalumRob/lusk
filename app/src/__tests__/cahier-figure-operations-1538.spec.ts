import { describe, expect, it } from 'vitest'

import { appliquerFiltreSegmentsBarres, definirPartieBarres, definirPartieCourbe } from '@/cahier/figure/operations'
import { barresVides, ajouterBarre, segmentDe, assurerIdsBarres } from '@/cahier/figure/barres/brouillon'
import { courbeVide, ajouterSerie, serieDe } from '@/cahier/figure/courbe/brouillon'
import { idBarre, sousBarres, cleCibleSegment } from '@/cahier/figure/barres/types'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'
import type { FiltreSpecData, FiltreConditionEntree } from '@/cahier/figure/core/filtre'

const cell: FigureCell = { resource: 'densite', coordinates: {} }

function specBarres(): CahierFigureSpec {
  return { prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, bars: barresVides() }
}
function specCourbe(): CahierFigureSpec {
  return { prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, courbe: courbeVide() }
}
function specNuage(): CahierFigureSpec {
  return { prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {} }
}
function filtreA(): FiltreSpecData {
  const node: FiltreConditionEntree = { source: { kind: 'cellule', cellule: cell, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } }
  return { conditions: { A: node }, expression: 'A', auto: true }
}

describe('opérations de part au niveau spec (#1538)', () => {
  it('definirPartieBarres remplace la part barres dans la spec', () => {
    const base = specBarres()
    const bars = ajouterBarre(barresVides(), segmentDe(cell))
    const r = definirPartieBarres(base, bars)
    expect(r.bars?.bars).toHaveLength(1)
    // immutabilité de la source
    expect(base.bars?.bars).toHaveLength(0)
  })

  it("definirPartieBarres est no-op si la marque n'est pas bar", () => {
    const base = specNuage()
    const r = definirPartieBarres(base, ajouterBarre(barresVides(), segmentDe(cell)))
    expect(r).toBe(base)
  })

  it('definirPartieBarres est no-op sur une spec Courbe (cross-mark)', () => {
    const base = specCourbe()
    const r = definirPartieBarres(base, ajouterBarre(barresVides(), segmentDe(cell)))
    expect(r).toBe(base)
  })

  it('definirPartieCourbe remplace la part courbe dans la spec', () => {
    const base = specCourbe()
    const courbe = ajouterSerie(courbeVide(), serieDe(cell), 'annee')
    const r = definirPartieCourbe(base, courbe)
    expect(r.courbe?.series).toHaveLength(1)
    expect(base.courbe?.series).toHaveLength(0)
  })

  it('definirPartieCourbe est no-op si la marque n\'est pas line', () => {
    const base = specNuage()
    const r = definirPartieCourbe(base, courbeVide())
    expect(r).toBe(base)
  })

  it('definirPartieCourbe est no-op sur une spec Barres (cross-mark)', () => {
    const base = specBarres()
    const r = definirPartieCourbe(base, courbeVide())
    expect(r).toBe(base)
  })

  it('appliquerFiltreSegmentsBarres applique le filtre aux segments ciblés (spec-level)', () => {
    const bars = assurerIdsBarres(ajouterBarre(barresVides(), segmentDe(cell)))
    const base: CahierFigureSpec = { ...specBarres(), bars }
    const plat = sousBarres(bars)[0]!
    const cle = cleCibleSegment(idBarre(plat.barre, plat.indexPlat), 0)
    const r = appliquerFiltreSegmentsBarres(base, [cle], filtreA())
    const seg = sousBarres(r.bars!)[0]!.barre.segments[0]!
    expect(seg.filtre?.expression).toBe('A')
    // la source reste intacte
    expect(sousBarres(base.bars!)[0]!.barre.segments[0]!.filtre).toBeUndefined()
  })

  it('appliquerFiltreSegmentsBarres est no-op sans part barres', () => {
    const base = specNuage()
    const r = appliquerFiltreSegmentsBarres(base, ['x::0'], filtreA())
    expect(r).toBe(base)
  })

  it('appliquerFiltreSegmentsBarres est no-op sur une spec Courbe (cross-mark)', () => {
    const base = { ...specCourbe(), courbe: courbeVide() } as CahierFigureSpec
    const r = appliquerFiltreSegmentsBarres(base, ['x::0'], filtreA())
    expect(r).toBe(base)
  })
})
