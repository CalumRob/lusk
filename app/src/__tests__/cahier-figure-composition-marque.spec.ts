import { describe, expect, it } from 'vitest'

import { compositionMarque, compositionMarqueOptionnelle, compositionMarquePourSpec } from '@/cahier/figure/core/registreCompositions'
import { FIGURE_PREREGLAGES, figurePourPrereglage } from '@/cahier/figure/prereglages'
import { composeFigure, figureSources } from '@/cahier/figure/grammar'
import { verbaliserFiltre, type ContexteVerbalisationFiltre, type FiltreSpecData } from '@/cahier/figure/core/filtreNotions'
import type { FigureModel } from '@/cahier/figure/core/types'
import type { AdmittedCohort } from '@/atelier/types'
import { cellKey } from '@/atelier/state'
import type { Territoire } from '@/payload/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'

const reference: Territoire[] = [
  { territoire: '53', type: 'region', nom: 'Bretagne' } as unknown as Territoire,
]
const cell: FigureCell = { resource: 'r1', coordinates: { indicateur: 'x' } }
const discovery: FigureDiscoveryResource[] = [{
  resource_id: 'r1',
  label: 'Indicateur X',
  unit: '%',
  sources: [],
  shapes: [],
  target_kinds: [],
  fields: [],
  intents: [],
  direction: 'none',
  allowed_levels: ['region'],
  theme_id: 't',
  indicator_id: 'r1',
} as unknown as FigureDiscoveryResource]

function cohort(values: Array<{ territory: string; type: Territoire['type']; value: number | null }>): AdmittedCohort {
  return {
    key: 'r1|indicateur=x|region',
    cell,
    level: 'region',
    availability: { status: 'available' },
    values: values.map((v) => ({
      territory: v.territory,
      type: v.type,
      nom: 'Bretagne',
      value: v.value,
      status: v.value == null ? 'missing' : 'measured',
      sources: [],
    })),
  } as unknown as AdmittedCohort
}

const ctxVerbalisation: ContexteVerbalisationFiltre = { discovery, reference }

function specNuage(): CahierFigureSpec {
  return { ...figurePourPrereglage('nuage', 'region')!, encodings: { x: cell, y: cell } }
}
function specBarres(): CahierFigureSpec {
  const base = figurePourPrereglage('barres', 'region')! as unknown as CahierFigureSpec & { bars: { bars: unknown[]; orientation: string; sort: string } }
  return {
    ...base,
    bars: { ...base.bars, bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell, territory: { kind: 'cahier' as const } }] }] }] },
  } as unknown as CahierFigureSpec
}
function specCourbe(): CahierFigureSpec {
  const base = figurePourPrereglage('courbe', 'region')! as unknown as CahierFigureSpec & { courbe: unknown }
  return {
    ...base,
    courbe: {
      axis: { kind: 'category' as const, categories: [{ key: '2020' }, { key: '2021' }] },
      series: [{ id: 's1', cell, territory: { kind: 'cahier' as const } }],
    },
  } as unknown as CahierFigureSpec
}

function composeBase(spec: CahierFigureSpec, cohorts: readonly AdmittedCohort[]): FigureModel {
  return composeFigure({ spec, cohorts, discovery, reference })
}

describe('Facette de composition par marque', () => {
  it('registre : une facette pour chaque prereglage', () => {
    for (const p of FIGURE_PREREGLAGES) {
      expect(compositionMarqueOptionnelle(p.mark)).toBeDefined()
    }
  })

  it('nuage: membres de la facette (petites entrées)', () => {
    const spec = specNuage()
    const c = compositionMarque('point')
    expect(c.mark).toBe('point')
    expect(c.cellulesBase(spec).map((x) => x.coordinates.indicateur)).toEqual(['x'])
    expect(c.filtresUnits(spec)).toEqual([])
    expect(c.effetPredicatHaut).toBe('inclusion')
    expect(c.exclutHorsFiltre).toBe(true)
  })

  it('barres: membres de la facette (petites entrées)', () => {
    const spec = specBarres()
    const c = compositionMarque('bar')
    expect(c.mark).toBe('bar')
    expect(c.cellulesBase(spec)).toEqual([cell])
    expect(c.filtresUnits(spec)).toEqual([undefined])
    expect(c.lectures(spec, 'region', discovery).length).toBeGreaterThan(0)
    expect(c.effetPredicatHaut).toBe('aucun')
    expect(c.exclutHorsFiltre).toBe(false)
    expect(c.verbaliserFiltresUnits(spec, ctxVerbalisation)).toEqual([])
    expect(c.cleFiltreSegmentDialogue('g1:b1:0')).toBe('g1:b1:0')
  })

  it('courbe: membres de la facette (petites entrées)', () => {
    const spec = specCourbe()
    const c = compositionMarque('line')
    expect(c.mark).toBe('line')
    expect(c.cellulesBase(spec)).toEqual([cell])
    expect(c.filtresUnits(spec)).toEqual([])
    expect(Array.isArray(c.lectures(spec, 'region', discovery))).toBe(true)
    expect(c.effetPredicatHaut).toBe('aucun')
    expect(c.exclutHorsFiltre).toBe(false)
  })

  it('texteAppercuFiltre non vide par marque quand le modèle porte des compteurs de filtre', () => {
    const baseNuage = composeBase(specNuage(), [cohort([{ territory: '53', type: 'region', value: 1 }])])
    const nuageFiltre: FigureModel = { ...baseNuage, filterInfo: { verbalisation: 'x', retenues: 1, total: 1, memberLevel: 'region' } }
    expect(compositionMarque('point').texteAppercuFiltre(nuageFiltre)).toContain('retenue')

    const baseBarres = composeBase(specBarres(), [cohort([{ territory: '53', type: 'region', value: 1 }])])
    const barresFiltre: FigureModel = {
      ...baseBarres,
      bars: baseBarres.bars ? { ...baseBarres.bars, bars: baseBarres.bars.bars.map((b) => ({ ...b, segments: b.segments.map((seg) => ({ ...seg, membresRetenus: 1, membresTotal: 2, memberLevel: 'region' as const })) })) } : baseBarres.bars,
      filterInfo: { verbalisation: 'x', retenues: 1, total: 2, memberLevel: 'region' },
    }
    expect(compositionMarque('bar').texteAppercuFiltre(barresFiltre)).toContain('retenue')

    const baseCourbe = composeBase(specCourbe(), [cohort([{ territory: '53', type: 'region', value: 1 }])])
    const courbeFiltre: FigureModel = {
      ...baseCourbe,
      courbe: baseCourbe.courbe ? { ...baseCourbe.courbe, series: baseCourbe.courbe.series.map((sr) => ({ ...sr, points: sr.points.map((p) => ({ ...p, membresRetenus: 1, membresTotal: 2, memberLevel: 'region' as const })) })) } : baseCourbe.courbe,
      filterInfo: { verbalisation: 'x', retenues: 1, total: 2, memberLevel: 'region' },
    }
    expect(compositionMarque('line').texteAppercuFiltre(courbeFiltre)).toContain('retenue')
  })

  it('verbaliserFiltresUnits (barres, multi-segment, segment filtré avec libellé Cellule) => chaîne exacte', () => {
    const filtreSegment: FiltreSpecData = {
      conditions: {
        A: {
          source: { kind: 'cellule', cellule: cell, niveau: 'region' },
          condition: { kind: 'au-moins', valeur: 10 },
        },
      },
      expression: 'A',
      auto: true,
    }
    const base = figurePourPrereglage('barres', 'region')! as unknown as CahierFigureSpec & { bars: Record<string, unknown> }
    const spec = {
      ...base,
      bars: {
        ...base.bars,
        bars: [{
          id: 'g1',
          barres: [{
            id: 'b1',
            segments: [
              { cell, territory: { kind: 'cahier' as const }, filtre: filtreSegment },
              { cell: { resource: 'r1', coordinates: { indicateur: 'y' } }, territory: { kind: 'cahier' as const } },
            ],
          }],
        }],
      },
    } as unknown as CahierFigureSpec
    const verbalisation = verbaliserFiltre(filtreSegment, ctxVerbalisation)
    expect(verbalisation).toBeTruthy()
    const attendu = `Ma barre \u2014 Indicateur X : ${verbalisation}`
    const out = compositionMarque('bar').verbaliserFiltresUnits(spec, ctxVerbalisation, new Map([['b1', 'Ma barre']]))
    expect(out).toEqual([attendu])
  })

  it('sourcesServies inclut une Cellule de prédicat de filtre (Nuage)', () => {
    const filtreCell: FigureCell = { resource: 'r2', coordinates: { indicateur: 'z' } }
    const filtre: FiltreSpecData = {
      conditions: {
        A: {
          source: { kind: 'cellule', cellule: filtreCell, niveau: 'region' },
          condition: { kind: 'au-moins', valeur: 0 },
        },
      },
      expression: 'A',
      auto: true,
    }
    const spec: CahierFigureSpec = { ...specNuage(), filtre }
    const filtreCohort = {
      ...cohort([{ territory: '53', type: 'region', value: 2 }]),
      key: `${cellKey(filtreCell)}|region`,
      cell: filtreCell,
      level: 'region' as const,
      availability: { status: 'available' as const },
      values: [{ territory: '53', type: 'region' as const, nom: 'Bretagne', value: 2, status: 'measured' as const, sources: [{ sourceId: 'src-r2', vintageId: 'v1' }] }],
    } as unknown as AdmittedCohort
    const cohorts: AdmittedCohort[] = [
      cohort([{ territory: '53', type: 'region', value: 1 }]),
      filtreCohort,
    ]
    const sources = figureSources(spec, cohorts, [
      ...discovery,
      { ...discovery[0], resource_id: 'r2', indicator_id: 'r2', label: 'Indicateur Z' } as FigureDiscoveryResource,
    ])
    expect(sources.some((s) => JSON.stringify(s).includes('r2'))).toBe(true)
  })

  it('repli sur Nuage quand la part de la marque est absente (spec mark:bar sans bars / mark:line sans courbe)', () => {
    const barSansBars = { ...figurePourPrereglage('barres', 'region')!, bars: undefined }
    const courbeSansCourbe = { ...figurePourPrereglage('courbe', 'region')!, courbe: undefined }
    expect(compositionMarquePourSpec(barSansBars as unknown as CahierFigureSpec).mark).toBe('point')
    expect(compositionMarquePourSpec(courbeSansCourbe as unknown as CahierFigureSpec).mark).toBe('point')
    const composed = composeFigure({ spec: barSansBars as unknown as CahierFigureSpec, cohorts: [cohort([{ territory: '53', type: 'region', value: 1 }])], discovery, reference })
    // ne déréférence pas la part absente : compose via la facette nuage
    expect(composed.mark).toBe('bar')
    expect((composed as { bars?: unknown }).bars).toBeUndefined()
    expect(Array.isArray((composed as unknown as { points?: unknown[] }).points)).toBe(true)
  })
})
