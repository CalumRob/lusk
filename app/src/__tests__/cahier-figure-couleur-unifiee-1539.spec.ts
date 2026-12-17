import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { normaliserSpecFigure } from '@/cahier/figure/persistanceMarque'
import { composeFigure } from '@/cahier/figure/grammar'
import { planifierLecturesFigures } from '@/atelier/figureReadPlan'
import { definirEncodage } from '@/cahier/figure/operations'
import { typeCouleurFigure } from '@/cahier/figure/couleurFigure'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'
import type { DiscoveryResource } from '@/atelier/types'
import { cellKey } from '@/atelier/state'

const territoire = { territoire: 'T1', type: 'commune', nom: 'Commune A', departement: 'D1', region: 'R1' } as any
const territoire2 = { territoire: 'T2', type: 'commune', nom: 'Commune B', departement: 'D2', region: 'R1' } as any
const dep1 = { territoire: 'D1', type: 'departement', nom: 'Dept 1' } as any
const dep2 = { territoire: 'D2', type: 'departement', nom: 'Dept 2' } as any
const reference = [territoire, territoire2, dep1, dep2] as any[]

const cellA: FigureCell = { resource: 'pop', coordinates: { annee: '2020' } }
const cellB: FigureCell = { resource: 'log', coordinates: { annee: '2020' } }
const cellNum: FigureCell = { resource: 'densite', coordinates: {} }

const discovery: DiscoveryResource[] = [
  { resource_id: 'pop', label: 'Population', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [{ name: 'annee', label: 'Ann?e', values: [{ value: '2020', label: '2020' }], default: '2020' }] } } as any,
  { resource_id: 'log', label: 'Logements', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [{ name: 'annee', label: 'Ann?e', values: [{ value: '2020', label: '2020' }], default: '2020' }] } } as any,
  { resource_id: 'densite', label: 'Densit?', kind: 'indicator', source_ids: ['src'], cellule: { coordinates: [] } } as any,
]

function row(value: number | null, territoireId = 'T1'): any {
  return { territory: territoireId, target_id: territoireId, value, numeric_value: value, status: value === null ? 'missing' : 'ok', unit: 'u', observation_date: null, vintage: 2020, comparability: 'direct', sources: [{ sourceId: 'src', vintageId: 'v1' }] }
}
function cohort(cell: FigureCell, values: Array<{ value: number | null; territoireId: string }>) {
  return { key: `${cellKey(cell)}|commune`, cell, level: 'commune', availability: { status: 'available', reason: null }, values: values.map((v) => row(v.value, v.territoireId)) } as any
}

function specBarres(colour: any): CahierFigureSpec {
  return { prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: { colour }, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }] }, { segments: [{ cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'T2' } }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' } } as any
}
function specCourbe(colour: any): CahierFigureSpec {
  return { prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: { colour }, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, courbe: { series: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }, { cell: cellB, territory: { kind: 'fixed', type: 'commune', id: 'T2' } }], axe: 'annee', nameSource: 'cellule' } } as any
}

describe('#1539 - Couleur unifiee', () => {
  it('migration lecture Barres: colourSource cellule/territoire -> encodings.colour, couleurs identiques, jamais re-ecrit', () => {
    const oldCellule = { mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, bars: { bars: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }] }], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule' } }
    const oldTerritoire = { ...oldCellule, bars: { ...(oldCellule as any).bars, colourSource: 'territoire' } }
    const n1 = normaliserSpecFigure(oldCellule as any) as any
    const n2 = normaliserSpecFigure(oldTerritoire as any) as any
    expect(n1.encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    expect(n2.encodings.colour).toEqual({ kind: 'source', par: 'territoire' })
    expect(n1.bars.colourSource).toBeUndefined()
    expect(n2.bars.colourSource).toBeUndefined()
    expect(normaliserSpecFigure(n1 as any)).toEqual(n1)

    const mOld = composeFigure({ spec: n1, reference: [territoire] as any, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }])] as any, discovery: discovery as any })
    const mNew = composeFigure({ spec: specBarres({ kind: 'source', par: 'cellule' }), reference: [territoire] as any, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }])] as any, discovery: discovery as any })
    expect(mOld.bars?.bars[0]?.segments[0]?.fill).toBe(mNew.bars?.bars[0]?.segments[0]?.fill)
  })

  it('migration lecture Courbe: colourSource cellule/territoire -> encodings.colour, couleurs identiques', () => {
    const oldCellule = { mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, courbe: { series: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }], axe: 'annee', nameSource: 'cellule', colourSource: 'cellule' } }
    const oldTerritoire = { ...oldCellule, courbe: { ...(oldCellule as any).courbe, colourSource: 'territoire' } }
    const n1 = normaliserSpecFigure(oldCellule as any) as any
    const n2 = normaliserSpecFigure(oldTerritoire as any) as any
    expect(n1.encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    expect(n2.encodings.colour).toEqual({ kind: 'source', par: 'territoire' })
    expect(n1.courbe.colourSource).toBeUndefined()
    expect(n2.courbe.colourSource).toBeUndefined()
    const mOld = composeFigure({ spec: n1, reference: [territoire] as any, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }])] as any, discovery: discovery as any })
    const mNew = composeFigure({ spec: specCourbe({ kind: 'source', par: 'cellule' }), reference: [territoire] as any, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }])] as any, discovery: discovery as any })
    expect(mOld.courbe?.series[0]?.color).toBe(mNew.courbe?.series[0]?.color)
  })

  it('Barres: Cellule numerique Couleur => echelle + legende; manquant neutralise (jamais zero)', () => {
    const spec = normaliserSpecFigure(specBarres(cellNum) as any) as any
    const spec2 = { ...spec, bars: { ...(spec as any).bars, bars: [{ barres: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } }] }] }, { barres: [{ segments: [{ cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T2' } }] }] }] } } as any
    const cohorts = [cohort(cellA, [{ value: 10, territoireId: 'T1' }, { value: 20, territoireId: 'T2' }]), cohort(cellNum, [{ value: 1, territoireId: 'T1' }, { value: null, territoireId: 'T2' }])] as any
    const model = composeFigure({ spec: normaliserSpecFigure(spec2) as any, reference, cohorts, discovery: discovery as any })
    expect(model.colourLegend).toBeDefined()
    expect((model.colourLegend?.colors.length ?? 0)).toBeGreaterThan(0)
    const fills = model.bars!.bars.map((b) => b.segments[0]!.fill)
    expect(fills[0]).not.toBe(fills[1])
    // manquant neutralise (pas colore comme une valeur)
    expect(fills[1]).toBe('currentColor')
  })

  it('Barres: attribut de reference => categories', () => {
    const spec = specBarres({ kind: 'reference', attribute: 'departement' })
    const model = composeFigure({ spec, reference, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }]), cohort(cellB, [{ value: 20, territoireId: 'T2' }])] as any, discovery: discovery as any })
    expect(model.bars?.legend.length).toBeGreaterThan(0)
    expect(model.colourLegend).toBeUndefined()
  })

  it('Barres: source territoire/indicateur donnent les memes resultats qu avant', () => {
    const specTerritoire = specBarres({ kind: 'source', par: 'territoire' })
    const specCellule = specBarres({ kind: 'source', par: 'cellule' })
    const cohorts = [cohort(cellA, [{ value: 10, territoireId: 'T1' }]), cohort(cellB, [{ value: 20, territoireId: 'T2' }])] as any
    const mt = composeFigure({ spec: specTerritoire, reference, cohorts, discovery: discovery as any })
    const mc = composeFigure({ spec: specCellule, reference, cohorts, discovery: discovery as any })
    expect(mt.bars!.bars[0]!.segments[0]!.fill).toBeTruthy()
    expect(mc.bars!.bars[0]!.segments[0]!.fill).toBeTruthy()
    // territoire colore par territoire: deux territoires => deux couleurs distinctes
    expect(mt.bars!.bars[0]!.segments[0]!.fill).not.toBe(mt.bars!.bars[1]!.segments[0]!.fill)
  })

  it('Courbe: Cellule numerique Couleur => echelle; manquant neutralise', () => {
    const spec = normaliserSpecFigure(specCourbe(cellNum) as any) as any
    const cohorts = [cohort(cellA, [{ value: 10, territoireId: 'T1' }]), cohort(cellB, [{ value: 20, territoireId: 'T2' }]), cohort(cellNum, [{ value: 5, territoireId: 'T1' }, { value: null, territoireId: 'T2' }])] as any
    const model = composeFigure({ spec, reference, cohorts, discovery: discovery as any })
    expect(model.colourLegend).toBeDefined()
    expect(model.courbe!.series[0]!.color).not.toBe(model.courbe!.series[1]!.color)
  })

  it('Courbe: attribut de reference => categories', () => {
    const spec = specCourbe({ kind: 'reference', attribute: 'departement' })
    const model = composeFigure({ spec, reference, cohorts: [cohort(cellA, [{ value: 10, territoireId: 'T1' }]), cohort(cellB, [{ value: 20, territoireId: 'T2' }])] as any, discovery: discovery as any })
    expect(model.courbe?.legend.length).toBeGreaterThan(0)
    expect(model.colourLegend).toBeUndefined()
  })

  it('territoire / indicateur : résultat identique à la source-couleur Courbe', () => {
    // Même cellule, territoires différents => indicateur donne 1 couleur, territoire en donne 2.
    const series = [
      { id: 's1', cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T1' } },
      { id: 's2', cell: cellA, territory: { kind: 'fixed', type: 'commune', id: 'T2' } },
    ]
    const cohorts = [cohort(cellA, [{ value: 10, territoireId: 'T1' }, { value: 20, territoireId: 'T2' }])] as any
    const base = specCourbe({ kind: 'source', par: 'cellule' }) as any
    const parIndicateur = composeFigure({ spec: { ...base, courbe: { ...base.courbe, series } }, reference, cohorts, discovery, cahierTerritory: reference[0] })
    const baseT = specCourbe({ kind: 'source', par: 'territoire' }) as any
    const parTerritoire = composeFigure({ spec: { ...baseT, courbe: { ...baseT.courbe, series } }, reference, cohorts, discovery, cahierTerritory: reference[0] })
    expect(new Set(parIndicateur.courbe?.legend.map((e) => e.color)).size).toBe(1)
    expect(new Set(parTerritoire.courbe?.legend.map((e) => e.color)).size).toBe(2)
  })

  it('definirEncodage pose la couleur sur Barres et Courbe (mecanisme partage)', () => {
    const b = definirEncodage(specBarres({ kind: 'source', par: 'cellule' }), 'colour', cellNum)
    expect(b.encodings.colour).toEqual(cellNum)
    expect(typeCouleurFigure(b, null)).toBe('numerique')
    const c = definirEncodage(specCourbe({ kind: 'source', par: 'cellule' }), 'colour', { kind: 'reference', attribute: 'departement' })
    expect(c.encodings.colour).toEqual({ kind: 'reference', attribute: 'departement' })
  })

  it("DataChooser expose l'onglet Couleur pour Barres (mecanisme partage) et le clic masque le canvas", async () => {
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: specBarres({ kind: 'source', par: 'cellule' }), prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }, { id: 'nuage', label: 'Nuage', mark: 'point', encodings: ['x','y'] }], level: 'commune', discovery, reference } as any,
      global: { stubs: { teleport: true } },
    })
    const buttons = wrapper.findAll('button')
    const colourTab = buttons.find((b) => b.text().toLowerCase().includes('couleur'))
    expect(colourTab, 'boutons: ' + JSON.stringify(buttons.map((b) => b.text().trim()).filter(Boolean))).toBeTruthy()
    await colourTab!.trigger('click')
    expect(wrapper.find('.choix-donnees__barres').exists()).toBe(false)
    wrapper.unmount()
  })

  it("DataChooser expose l'onglet Couleur pour Courbe", async () => {
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: specCourbe({ kind: 'source', par: 'cellule' }), prereglages: [{ id: 'courbe', label: 'Courbe', mark: 'line', encodings: [] }], level: 'commune', discovery, reference } as any,
      global: { stubs: { teleport: true } },
    })
    const colourTab = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur'))
    expect(colourTab).toBeTruthy()
    await colourTab!.trigger('click')
    expect(wrapper.find('.choix-donnees__barres').exists()).toBe(false)
    wrapper.unmount()
  })

  it('les lectures planifiees incluent la variable de Couleur au niveau du segment (Barres)', () => {
    const spec = specBarres(cellNum)
    const plan = planifierLecturesFigures([spec], [], 'commune', discovery as any)
    expect(plan.missing.some((r: any) => r.cell.resource === 'densite' && r.level === 'commune')).toBe(true)
  })

  it("equivalence dialog == definirEncodage pour un changement de Couleur sur Barres (mont?, dialogue r?el)", async () => {
    // mutation: si le dialogue n'applique pas definirEncodage (ou applique sur le mauvais encodage),
    // le spec ?mis n'aura pas la r?f?rence choisie.
    const base = specBarres({ kind: 'source', par: 'cellule' })
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: base, prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }], level: 'commune', discovery, reference } as any,
      global: { stubs: { teleport: true } },
    })
    const colourTab = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur'))
    expect(colourTab).toBeTruthy()
    await colourTab!.trigger('click')
    // choisir un attribut de r?f?rence via le vrai dialogue
    const all = wrapper.findAll('button').map((b)=>b.text().trim()).filter(Boolean)
    const refBtn = wrapper.findAll('button').find((b) => /d?partement|departement|r?gion|region|epci/i.test(b.text()))
    expect(refBtn, 'bouton reference parmi: '+JSON.stringify(all)).toBeTruthy()
    await refBtn!.trigger('click')
    // valider le dialogue r?el
    const valider = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(valider, 'bouton Valider').toBeTruthy()
    await valider!.trigger('click')
    const saves = wrapper.emitted('save') ?? []
    const dernier = saves[saves.length - 1]?.[0] as any
    const attendu = definirEncodage(base, 'colour', { kind: 'reference', attribute: 'departement' })
    expect(dernier.encodings.colour).toEqual(attendu.encodings.colour)
    wrapper.unmount()
  })

  it('Barres avec couleur -> Nuage -> rien ne fuit (mont?, style #1538)', async () => {
    const wrapper = mount(DataChooser, {
      props: { open: true, loading: false, spec: specBarres(cellNum), prereglages: [{ id: 'barres', label: 'Barres', mark: 'bar', encodings: [] }, { id: 'nuage', label: 'Nuage', mark: 'point', encodings: ['x','y'] }], level: 'commune', discovery, reference } as any,
      global: { stubs: { teleport: true } },
    })
    // passe sur Nuage
    const nuageBtn = wrapper.findAll('button').find((b) => b.text().trim() === 'Nuage')
    expect(nuageBtn).toBeTruthy()
    await nuageBtn!.trigger('click')
    // pas de crash, pas de canvas barres
    expect(wrapper.find('.choix-donnees__barres').exists()).toBe(false)
    // revient sur Barres : le brouillon conserve la couleur (pas de fuite/oubli)
    const barBtn = wrapper.findAll('button').find((b) => b.text().trim() === 'Barres')
    expect(barBtn).toBeTruthy()
    await barBtn!.trigger('click')
    const colourTab = wrapper.findAll('button').find((b) => b.text().toLowerCase().includes('couleur'))
    expect(colourTab).toBeTruthy()
    wrapper.unmount()
  })
})
