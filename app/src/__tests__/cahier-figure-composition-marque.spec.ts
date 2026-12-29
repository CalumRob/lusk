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
import type { CahierFigureSpecResolu, FigureCell } from '@/cahier/figure/types'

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

function specNuage(): CahierFigureSpecResolu {
  return { ...figurePourPrereglage('nuage', 'region')!, encodings: { x: cell, y: cell } } as unknown as CahierFigureSpecResolu
}
function specBarres(): CahierFigureSpecResolu {
  const base = figurePourPrereglage('barres', 'region')! as unknown as CahierFigureSpecResolu & { bars: { bars: unknown[]; orientation: string; sort: string } }
  return {
    ...base,
    bars: { ...base.bars, bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell, territory: { kind: 'cahier' as const } }] }] }] },
  } as unknown as CahierFigureSpecResolu
}
function specCourbe(): CahierFigureSpecResolu {
  const base = figurePourPrereglage('courbe', 'region')! as unknown as CahierFigureSpecResolu & { courbe: unknown }
  return {
    ...base,
    courbe: {
      axis: { kind: 'category' as const, categories: [{ key: '2020' }, { key: '2021' }] },
      series: [{ id: 's1', cell, territory: { kind: 'cahier' as const } }],
    },
  } as unknown as CahierFigureSpecResolu
}

function composeBase(spec: CahierFigureSpecResolu, cohorts: readonly AdmittedCohort[]): FigureModel {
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
    const base = figurePourPrereglage('barres', 'region')! as unknown as CahierFigureSpecResolu & { bars: Record<string, unknown> }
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
    } as unknown as CahierFigureSpecResolu
    const verbalisation = verbaliserFiltre(filtreSegment, ctxVerbalisation)
    expect(verbalisation).toBeTruthy()
    const attendu = `Ma barre \u2014 Indicateur X : ${verbalisation}`
    const out = compositionMarque('bar').verbaliserFiltresUnits(spec, ctxVerbalisation, new Map([['b1', 'Ma barre']]))
    expect(out).toEqual([attendu])
  })

  it('sourcesServies inclut une Cellule de prédicat de filtre (Nuage) dans les deux cartes de lecture', () => {
    // Prédicat à un niveau différent des lignes (rows=region, prédicat=commune).
    const filtreCell: FigureCell = { resource: 'r2', coordinates: { indicateur: 'z' } }
    const filtre: FiltreSpecData = {
      conditions: {
        A: {
          source: { kind: 'cellule', cellule: filtreCell, niveau: 'commune' },
          condition: { kind: 'au-moins', valeur: 0 },
        },
      },
      expression: 'A',
      auto: true,
    }
    const spec: CahierFigureSpecResolu = { ...specNuage(), rows: { kind: 'level', level: 'region' }, filtre }
    const disc = [
      ...discovery,
      { ...discovery[0], resource_id: 'r2', indicator_id: 'r2', label: 'Indicateur Z' } as FigureDiscoveryResource,
    ]

    // Cas 1 (carte rows-level) : seule la cohorte rows-level (region) porte la source.
    // lecturesFiltre lit le prédicat au niveau commune ; la cohorte commune est sans source.
    const filtreCohortRegionOnly = {
      key: `${cellKey(filtreCell)}|region`,
      cell: filtreCell,
      level: 'region' as const,
      availability: { status: 'available' as const },
      values: [{ territory: '53', type: 'region' as const, nom: 'Bretagne', value: 2, status: 'measured' as const, sources: [{ sourceId: 'src-r2-rows', vintageId: 'v1' }] }],
    } as unknown as AdmittedCohort
    const filtreCohortCommuneNoSource = {
      key: `${cellKey(filtreCell)}|commune`,
      cell: filtreCell,
      level: 'commune' as const,
      availability: { status: 'available' as const },
      values: [{ territory: '35001', type: 'commune' as const, nom: 'Rennes', value: 2, status: 'measured' as const, sources: [] }],
    } as unknown as AdmittedCohort
    const sourcesRows = figureSources(spec, [cohort([{ territory: '53', type: 'region', value: 1 }]), filtreCohortRegionOnly, filtreCohortCommuneNoSource], disc)
    expect(sourcesRows.some((s) => JSON.stringify(s).includes('src-r2-rows'))).toBe(true)

    // Cas 2 (carte member-level) : le prédicat est au niveau commune (plus fin que rows=region),
    // donc niveauxMembresFiltre renvoie [commune] ; la source n'existe qu'en commune.
    // (lecturesFiltre lit aussi (r2, commune) : la mutation du seul map member-level vers base
    // ne peut pas être isolée de lecturesFiltre, car les deux lisent la même clé.)
    const filtreMembre: FiltreSpecData = {
      conditions: {
        A: {
          source: { kind: 'cellule', cellule: filtreCell, niveau: 'commune' },
          condition: { kind: 'au-moins', valeur: 0 },
        },
      },
      expression: 'A',
      auto: true,
    }
    const specMembre: CahierFigureSpecResolu = { ...specNuage(), rows: { kind: 'level', level: 'region' }, filtre: filtreMembre }
    const filtreCohortCommuneWithSource = {
      key: `${cellKey(filtreCell)}|commune`,
      cell: filtreCell,
      level: 'commune' as const,
      availability: { status: 'available' as const },
      values: [{ territory: '35001', type: 'commune' as const, nom: 'Rennes', value: 2, status: 'measured' as const, sources: [{ sourceId: 'src-r2-membre', vintageId: 'v1' }] }],
    } as unknown as AdmittedCohort
    const sourcesMembres = figureSources(specMembre, [cohort([{ territory: '53', type: 'region', value: 1 }]), filtreCohortCommuneWithSource], disc)
    expect(sourcesMembres.some((s) => JSON.stringify(s).includes('src-r2-membre'))).toBe(true)
  })

  it('repli sur Nuage quand la part de la marque est absente (spec mark:bar sans bars / mark:line sans courbe)', () => {
    const barSansBars = { ...figurePourPrereglage('barres', 'region')!, bars: undefined }
    const courbeSansCourbe = { ...figurePourPrereglage('courbe', 'region')!, courbe: undefined }
    expect(compositionMarquePourSpec(barSansBars as unknown as CahierFigureSpecResolu).mark).toBe('point')
    expect(compositionMarquePourSpec(courbeSansCourbe as unknown as CahierFigureSpecResolu).mark).toBe('point')
    const composed = composeFigure({ spec: barSansBars as unknown as CahierFigureSpecResolu, cohorts: [cohort([{ territory: '53', type: 'region', value: 1 }])], discovery, reference })
    // ne déréférence pas la part absente : compose via la facette nuage
    expect(composed.mark).toBe('bar')
    expect((composed as { bars?: unknown }).bars).toBeUndefined()
    expect(Array.isArray((composed as unknown as { points?: unknown[] }).points)).toBe(true)
  })
})
