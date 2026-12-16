import { describe, expect, it } from 'vitest'

import { compositionMarque, compositionMarqueOptionnelle } from '@/cahier/figure/core/registreCompositions'
import { FIGURE_PREREGLAGES, figurePourPrereglage } from '@/cahier/figure/prereglages'
import { composeFigure } from '@/cahier/figure/grammar'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import type { FigureBarsSpec } from '@/cahier/figure/barres/types'
import type { FigureCourbeSpec } from '@/cahier/figure/courbe/types'
import type { CahierFigureSpec } from '@/cahier/figure/types'

const reference: Territoire[] = [
  { territoire: '53', type: 'region', nom: 'Bretagne' } as Territoire,
]
const cell = { resource: 'r1', coordinates: { indicateur: 'x' } }
const discovery = [{ resource_id: 'r1', label: 'R1', unit: '', sources: [], shapes: [], target_kinds: [], fields: [], intents: [], direction: 'none', allowed_levels: ['region'], theme_id: '', indicator_id: 'r1' }] as any
const cohorts: AdmittedCohort[] = [{
  key: 'r1|indicateur=x|region', cell, level: 'region', availability: { status: 'available' },
  values: [{ territory: '53', type: 'region', nom: 'Bretagne', value: 1, status: 'measured', sources: [] }],
} as any]

function specNuage(): CahierFigureSpec {
  return { ...figurePourPrereglage('nuage', 'region')!, encodings: { x: cell, y: cell } }
}
function specBarres(): CahierFigureSpec {
  const base = figurePourPrereglage('barres', 'region')!
  const bars: FigureBarsSpec = {
    bars: [{ id: 'b1', segments: [{ cell, territory: { kind: 'cahier' } }] }],
  } as any
  return { ...base, bars }
}
function specCourbe(): CahierFigureSpec {
  const base = figurePourPrereglage('courbe', 'region')!
  const courbe: FigureCourbeSpec = {
    axis: { kind: 'category', categories: [{ key: '2020' }, { key: '2021' }] },
    series: [{ id: 's1', cell, territory: { kind: 'cahier' } }],
  } as any
  return { ...base, courbe }
}

describe('Facette de composition par marque', () => {
  it('registre : une facette pour chaque prereglage', () => {
    for (const p of FIGURE_PREREGLAGES) {
      expect(compositionMarqueOptionnelle(p.mark)).toBeDefined()
    }
  })

  it('nuage: cellulesBase / filtresUnits / lectures / membres filtre / legende / cle segment', () => {
    const spec = specNuage()
    const c = compositionMarque('point')
    expect(c.mark).toBe('point')
    expect(c.cellulesBase(spec).map((x) => x.coordinates.indicateur)).toEqual(['x'])
    expect(c.filtresUnits(spec)).toEqual([])
    expect(c.lectures(spec, 'region', [])).toEqual([{ cell, level: 'region' }])
    expect(c.effetPredicatHaut).toBe('inclusion')
    expect(c.exclutHorsFiltre).toBe(true)
    expect(c.verbaliserFiltresUnits(spec, { reference: [], cohorts: new Map(), discovery: [] })).toEqual([])
    expect(c.cleFiltreSegmentDialogue('x')).toBeNull()
  })

  it('barres: cellulesBase / filtresUnits / lectures / membres filtre / cle segment', () => {
    const spec = specBarres()
    const c = compositionMarque('bar')
    expect(c.mark).toBe('bar')
    expect(c.cellulesBase(spec)).toEqual([cell])
    expect(c.filtresUnits(spec)).toEqual([undefined])
    expect(c.lectures(spec, 'region', [])).toEqual([{ cell, level: 'region' }])
    expect(c.effetPredicatHaut).toBe('aucun')
    expect(c.exclutHorsFiltre).toBe(false)
    expect(c.verbaliserFiltresUnits(spec, { reference: [], cohorts: new Map(), discovery: [] })).toEqual([])
    expect(c.cleFiltreSegmentDialogue('g1:b1:0')).toBe('g1:b1:0')
  })

  it('courbe: cellulesBase / filtresUnits / lectures / membres filtre / cle segment', () => {
    const spec = specCourbe()
    const c = compositionMarque('line')
    expect(c.mark).toBe('line')
    expect(c.cellulesBase(spec)).toEqual([cell])
    expect(c.filtresUnits(spec)).toEqual([])
    // la spec minimale sans binding d'axe ne produit pas de lecture de serie
    expect(Array.isArray(c.lectures(spec, 'region', discovery))).toBe(true)
    expect(c.effetPredicatHaut).toBe('aucun')
    expect(c.exclutHorsFiltre).toBe(false)
    expect(c.cleFiltreSegmentDialogue('s1')).toBeNull()
  })

  it('composer produit un modele de la bonne marque (smoke par marque)', () => {
    const base = { cohorts, sources: [], discovery, levelLabel: 'Région', territoryLabel: 'Bretagne', territoire: { code: '53', level: 'region', name: 'Bretagne' } as any, reference }

    const nuage = compositionMarque('point').composer({ ...base, spec: specNuage() } as any)
    expect(nuage.mark).toBe('point')

    const barres = compositionMarque('bar').composer({ ...base, spec: specBarres() } as any)
    expect(barres.mark).toBe('bar')

    const courbe = compositionMarque('line').composer({ ...base, spec: specCourbe() } as any)
    expect(courbe.mark).toBe('line')
  })

  it('texteLegendeDefaut: vide pour barres/courbe, derive du modele pour nuage', () => {
    const base = { cohorts, sources: [], discovery, levelLabel: 'Région', territoryLabel: 'Bretagne', territoire: { code: '53', level: 'region', name: 'Bretagne' } as any, reference }
    const nuage = compositionMarque('point').composer({ ...base, spec: specNuage() } as any)
    expect(typeof compositionMarque('point').texteLegendeDefaut(nuage)).toBe('string')

    const barres = compositionMarque('bar').composer({ ...base, spec: specBarres() } as any)
    expect(compositionMarque('bar').texteLegendeDefaut(barres)).toBe('')

    const courbe = compositionMarque('line').composer({ ...base, spec: specCourbe() } as any)
    expect(compositionMarque('line').texteLegendeDefaut(courbe)).toBe('')
  })

  it('texteAppercuFiltre sans filtre actif (par marque, smoke)', () => {
    const base = { cohorts, sources: [], discovery, levelLabel: 'Région', territoryLabel: 'Bretagne', territoire: { code: '53', level: 'region', name: 'Bretagne' } as any, reference }
    for (const mark of ['point', 'bar', 'line'] as const) {
      const spec = mark === 'point' ? specNuage() : mark === 'bar' ? specBarres() : specCourbe()
      const model = composeFigure({ spec, cohorts, discovery, reference } as any)
      const out = compositionMarque(mark).texteAppercuFiltre(model)
      expect(out === null || typeof out === 'string').toBe(true)
    }
  })
})
