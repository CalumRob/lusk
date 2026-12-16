import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { commettreFigure, definirEncodage, definirFiltreFigure, definirNiveau, retirerEncodage } from '@/cahier/figure/operations'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

const cellX: FigureCell = { resource: 'densite', coordinates: {} }
const cellY: FigureCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }
const cellColour: FigureCell = { resource: 'densite', coordinates: {} }
const cellColourB: FigureCell = { resource: 'sans_theme', coordinates: {} }

const discovery = [
  { resource_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km2', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'structure_age', theme_id: 'demographie', label: 'Structure par âge', unit: '%', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [ { name: 'detail', label: 'Tranche', values: [{ value: '0-14', label: '0 à 14 ans' }, { value: '65-79', label: '65 à 79 ans' }] }, { name: 'sex', values: [{ value: 'F', label: 'Femmes' }, { value: 'M', label: 'Hommes' }] } ], default_point: { detail: '65-79', sex: 'F' } } },
  { resource_id: 'sans_theme', theme_id: null, label: 'Indicateur hors thème', unit: 'nb', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} } },
] as any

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

function mountChooser(props: Record<string, unknown> = {}) {
  return mount(DataChooser, {
    props: {
      open: true,
      discovery,
      loading: false,
      error: null,
      level: 'commune',
      prereglages: FIGURE_PREREGLAGES,
      reference: [],
      territoire: { territoire: 'FR', type: 'pays' as any, nom: 'France', departement: null, epci: null },
      ...props,
    },
    attachTo: document.body,
  })
}

async function valider(wrapper: any) {
  const btn = wrapper.findAll('button').find((b: any) => b.text().trim() === 'Valider')
  expect(btn, 'bouton Valider').toBeTruthy()
  await btn!.trigger('click')
}

async function cliquerPrereglage(wrapper: any, id: string) {
  const btn = wrapper.find(`[data-prereglage-id="${id}"]`)
  if (btn.exists()) { await btn.trigger('click'); return }
  const labels: Record<string, string> = { barres: 'Barres', courbe: 'Courbe', nuage: 'Nuage de points' }
  const byText = wrapper.findAll('button').find((b: any) => b.text().trim() === labels[id])
  expect(byText, `préréglage ${id}`).toBeTruthy()
  await byText!.trigger('click')
}

describe('DataChooser brouillon nuage (#1537)', () => {
  it('equivalence : retrait encodage (UI) == operation toolbox puis commit', async () => {
    const start = specBase()
    const w = mountChooser({ spec: start, level: 'commune' })
    const ongletCouleur = w.findAll('button').find((b) => b.text().includes('Couleur'))
    expect(ongletCouleur).toBeTruthy()
    await ongletCouleur!.trigger('click')
    const retirer = w.findAll('button').find((b) => b.text().includes('Retirer'))
    expect(retirer).toBeTruthy()
    await retirer!.trigger('click')
    await valider(w)
    const emitted = (w.emitted('save')![0] as [CahierFigureSpec])[0]
    const viaDialogue = commettreFigure(start, emitted)
    const viaToolbox = commettreFigure(start, retirerEncodage(start, 'colour'))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it('equivalence : changement de niveau (UI) == operation toolbox puis commit', async () => {
    const start = specBase()
    const w = mountChooser({ spec: start, level: 'commune' })
    const select = w.find('select')
    expect(select.exists()).toBe(true)
    await select.setValue('epci')
    await valider(w)
    const emitted = (w.emitted('save')![0] as [CahierFigureSpec])[0]
    const viaDialogue = commettreFigure(start, emitted)
    const viaToolbox = commettreFigure(start, definirNiveau(start, 'epci'))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it('equivalence : changement de cellule couleur (UI) == operation toolbox puis commit', async () => {
    const start = specBase()
    const w = mountChooser({ spec: start, level: 'commune' })
    const ongletCouleur = w.findAll('button').find((b) => b.text().includes('Couleur'))
    await ongletCouleur!.trigger('click')
    const resBtn = w.findAll('button').find((b) => b.text().includes('Indicateur hors thème'))
    expect(resBtn, 'ressource sans_theme').toBeTruthy()
    await resBtn!.trigger('click')
    await valider(w)
    const emitted = (w.emitted('save')![0] as [CahierFigureSpec])[0]
    const viaDialogue = commettreFigure(start, emitted)
    const viaToolbox = commettreFigure(start, definirEncodage(start, 'colour', cellColourB))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it('equivalence : filtre ajouté (chemin filtre existant) == operation toolbox puis commit', async () => {
    const start = specBase()
    const w = mountChooser({ spec: start, level: 'commune' })
    const ongletFiltre = w.findAll('button').find((b) => b.text().includes('Filtre'))
    expect(ongletFiltre).toBeTruthy()
    await ongletFiltre!.trigger('click')
    const editor = w.findComponent({ name: 'FiltreEditor' })
    expect(editor.exists()).toBe(true)
    const filtre = { conditions: { A: { source: { kind: 'cellule', cellule: cellX, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } } }, expression: 'A', auto: true }
    await editor.vm.$emit('update:modelValue', filtre)
    await w.vm.$nextTick()
    await valider(w)
    const emitted = (w.emitted('save')![0] as [CahierFigureSpec])[0]
    const viaDialogue = commettreFigure(start, emitted)
    const viaToolbox = commettreFigure(start, definirFiltreFigure(start, filtre as any))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it('session : Nuage -> Barres -> Nuage restaure cellules et niveau ; Nuage -> Barres reporte les champs portes (ADR-0058 d8)', async () => {
    const start = specBase({
      rows: { kind: 'level', level: 'epci' },
      encodings: { x: cellX, y: cellY, colour: cellColour },
      texts: { title: 'Titre', subtitle: 'Sous' },
      display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true, points: false },
      alignments: { title: 'centre' },
      colours: { mark: '#ff00aa' },
      filtre: { conditions: { A: { source: { kind: 'cellule', cellule: cellX, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 1 } } }, expression: 'A', auto: true } as any,
    })
    const w = mountChooser({ spec: start, level: 'epci' })

    // Nuage -> Barres
    await cliquerPrereglage(w, 'barres')
    await w.vm.$nextTick()

    // Barres -> Nuage : restaure cellules et niveau du brouillon point de la session
    await cliquerPrereglage(w, 'nuage')
    await w.vm.$nextTick()
    await valider(w)
    const emittedRetour = (w.emitted('save')![0] as [CahierFigureSpec])[0]
    expect(emittedRetour.rows.level).toBe('epci')
    expect(emittedRetour.encodings.x).toEqual(cellX)
    expect(emittedRetour.encodings.y).toEqual(cellY)
    expect(emittedRetour.encodings.colour).toEqual(cellColour)

    // Nuage -> Barres : les champs portés suivent, les Cellules restent derrière.
    // Preuve montée : round-trip Nuage -> Barres -> Nuage garde les champs portés sur le point
    // (ils ont transité par le brouillon barres via reporterVersMarque) ET garde les Cellules du point.
    const w2 = mountChooser({ spec: start, level: 'epci' })
    await cliquerPrereglage(w2, 'barres')
    await w2.vm.$nextTick()
    await cliquerPrereglage(w2, 'nuage')
    await w2.vm.$nextTick()
    await valider(w2)
    const roundTrip = (w2.emitted('save')![0] as [CahierFigureSpec])[0]
    expect(roundTrip.rows.level).toBe('epci')
    expect(roundTrip.filtre).toEqual(start.filtre)
    expect(roundTrip.texts).toEqual(start.texts)
    expect(roundTrip.display).toEqual(start.display)
    expect(roundTrip.alignments).toEqual(start.alignments)
    expect(roundTrip.colours).toEqual(start.colours)
    // cellules/restent celles du point (pas portées côté barres)
    expect(roundTrip.encodings.x).toEqual(cellX)
    expect(roundTrip.encodings.y).toEqual(cellY)
    expect(roundTrip.encodings.colour).toEqual(cellColour)
  })
})
