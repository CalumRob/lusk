import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { commettreFigure, definirFiltreFigure, definirPartieBarres, definirPartieCourbe } from '@/cahier/figure/operations'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { barresVides, ajouterBarre, segmentDe, assurerIdsBarres, appliquerFiltreSegments } from '@/cahier/figure/barres/brouillon'
import { idBarre, sousBarres, cleCibleSegment } from '@/cahier/figure/barres/types'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FiltreSpecData, FiltreConditionEntree } from '@/cahier/figure/core/filtre'

const mounted: Array<ReturnType<typeof mount>> = []

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  vi.unstubAllGlobals()
})

const cell: FigureCell = { resource: 'densite', coordinates: {} }
const cellB: FigureCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }
const discovery = [
  { resource_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km2', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} as Record<string, string> } },
  { resource_id: 'structure_age', theme_id: 'demographie', label: 'Structure par âge', unit: '%', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [{ name: 'detail', values: ['65-79', '80+'] }, { name: 'sex', values: ['F', 'M'] }], default_point: { detail: '65-79', sex: 'F' } } },
] as unknown as FigureDiscoveryResource[]
const territoire = { territoire: 'FR', type: 'pays', nom: 'France', departement: null, epci: null }

function filtreA(): FiltreSpecData {
  const node: FiltreConditionEntree = { source: { kind: 'cellule', cellule: cell, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } }
  return { conditions: { A: node }, expression: 'A', auto: true }
}

function filtreInvalide(): FiltreSpecData {
  const node: FiltreConditionEntree = { source: { kind: 'cellule', cellule: cell, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } }
  return { conditions: { A: node }, expression: '(A', auto: false }
}

function specBarres(): CahierFigureSpec {
  const bars = assurerIdsBarres(ajouterBarre(barresVides(), segmentDe(cell)))
  return { prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, bars }
}

function specCourbe(): CahierFigureSpec {
  return { prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true, points: false }, texts: {}, courbe: { series: [{ id: 's1', cell, territory: { kind: 'cahier' } }], nameSource: 'cellule', colourSource: 'cellule', axe: 'detail' } }
}

function mountChooser(props: Record<string, unknown> = {}) {
  const w = mount(DataChooser, {
    props: {
      open: true,
      discovery,
      loading: false,
      error: null,
      level: 'commune',
      prereglages: FIGURE_PREREGLAGES,
      reference: [],
      territoire: territoire as never,
      ...props,
    },
    attachTo: document.body,
  })
  mounted.push(w)
  return w
}

async function valider(wrapper: ReturnType<typeof mount>) {
  const btn = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')
  expect(btn, 'bouton Valider').toBeTruthy()
  await btn!.trigger('click')
}

async function cliquerPrereglage(wrapper: ReturnType<typeof mount>, label: string) {
  const byText = wrapper.findAll('button').find((b) => b.text().trim().includes(label))
  expect(byText, `préréglage ${label}`).toBeTruthy()
  await byText!.trigger('click')
}

function dernierSave(wrapper: ReturnType<typeof mount>): CahierFigureSpec {
  const events = wrapper.emitted('save')
  expect(events?.length).toBeTruthy()
  return (events![events!.length - 1] as [CahierFigureSpec])[0]
}

describe('DataChooser brouillon Barres/Courbe/filtres (#1538)', () => {
  it('équivalence (option Barres) : changement de part Barres via dialogue == opération sur le brouillon puis commit', async () => {
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    const barsAvecDeux = assurerIdsBarres(ajouterBarre(start.bars!, segmentDe(cellB)))
    // Chemin dialogue : la toile émet une spec Barres modifiée (routée par l'opération).
    const canvas = w.findComponent({ name: 'BarresCanvas' })
    expect(canvas.exists()).toBe(true)
    await canvas.vm.$emit('update:spec', barsAvecDeux)
    await w.vm.$nextTick()
    await valider(w)
    const viaDialogue = commettreFigure(start, dernierSave(w))
    const viaToolbox = commettreFigure(start, definirPartieBarres(start, barsAvecDeux))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it('équivalence (option Courbe) : changement de part Courbe via dialogue == opération sur le brouillon puis commit', async () => {
    const start = specCourbe()
    const w = mountChooser({ spec: start, level: 'commune' })
    const courbeModifiee = { ...start.courbe!, series: [...(start.courbe?.series ?? []), { id: 's2', cell: cellB, territory: { kind: 'cahier' as const } }] }
    const canvas = w.findComponent({ name: 'CourbeCanvas' })
    expect(canvas.exists()).toBe(true)
    await canvas.vm.$emit('update:spec', courbeModifiee)
    await w.vm.$nextTick()
    await valider(w)
    const viaDialogue = commettreFigure(start, dernierSave(w))
    const viaToolbox = commettreFigure(start, definirPartieCourbe(start, courbeModifiee))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it('équivalence (filtre de figure ajouté) : chemin dialogue == opération filtre puis commit', async () => {
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    const ongletFiltre = w.findAll('button').find((b) => b.text().includes('Filtre'))
    expect(ongletFiltre).toBeTruthy()
    await ongletFiltre!.trigger('click')
    const editor = w.findComponent({ name: 'FiltreEditor' })
    expect(editor.exists()).toBe(true)
    await editor.vm.$emit('update:modelValue', filtreA())
    await w.vm.$nextTick()
    await valider(w)
    const viaDialogue = commettreFigure(start, dernierSave(w))
    const viaToolbox = commettreFigure(start, definirFiltreFigure(start, filtreA()))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it('équivalence (filtre de segment posé) : brouillon porte le filtre segment, Valider émet le brouillon == opération puis commit', async () => {
    const start = specBarres()
    // Le filtre de segment est commis dans le brouillon (comme le fait appliquerFiltreSegmentsBarres / le chemin dialogue).
    const bars = start.bars!
    const plat = sousBarres(bars)[0]!
    const cle = cleCibleSegment(idBarre(plat.barre, plat.indexPlat), 0)
    const barsAvecFiltre = appliquerFiltreSegments(bars, [cle], filtreA())
    const avecFiltreSegment: CahierFigureSpec = { ...start, bars: barsAvecFiltre }
    const w = mountChooser({ spec: avecFiltreSegment, level: 'commune' })
    await valider(w)
    const saved = dernierSave(w)
    const viaDialogue = commettreFigure(avecFiltreSegment, saved)
    const viaToolbox = commettreFigure(avecFiltreSegment, avecFiltreSegment)
    expect(viaDialogue).toEqual(viaToolbox)
    const seg = sousBarres(saved.bars!)[0]!.barre.segments[0]!
    expect(seg.filtre?.expression).toBe('A')
  })

  it('Barres -> Courbe -> Barres garde la part Barres (brouillon par marque)', async () => {
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    await cliquerPrereglage(w, 'Courbe')
    await cliquerPrereglage(w, 'Barres')
    await valider(w)
    const saved = dernierSave(w)
    expect(saved.mark).toBe('bar')
    expect(saved.bars?.bars.length).toBe(1)
    expect(saved.bars).toEqual(start.bars)
  })

  it("un filtre de figure invalide bloque Valider et n'atteint jamais le brouillon", async () => {
    const start = specBarres()
    const invalide = { ...start, filtre: filtreInvalide() }
    const w = mountChooser({ spec: invalide, level: 'commune' })
    const btn = w.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(btn).toBeTruthy()
    // Valider doit être bloqué par l'erreur d'expression
    expect(btn!.attributes('disabled')).toBeDefined()
    expect(w.emitted('save')).toBeFalsy()
  })
})
