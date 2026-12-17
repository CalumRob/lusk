import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { commettreFigure, definirEncodage, definirFiltreFigure, definirNiveau, retirerEncodage } from '@/cahier/figure/operations'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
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

const cellX: FigureCell = { resource: 'densite', coordinates: {} }
const cellY: FigureCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }
const cellColour: FigureCell = { resource: 'densite', coordinates: {} }
const cellColourB: FigureCell = { resource: 'sans_theme', coordinates: {} }

const discovery = [
  { resource_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km2', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} as Record<string, string> } },
  { resource_id: 'structure_age', theme_id: 'demographie', label: 'Structure par âge', unit: '%', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [ { name: 'detail', label: 'Tranche', values: [{ value: '0-14', label: '0 à 14 ans' }, { value: '65-79', label: '65 à 79 ans' }] }, { name: 'sex', values: [{ value: 'F', label: 'Femmes' }, { value: 'M', label: 'Hommes' }] } ], default_point: { detail: '65-79', sex: 'F' } } },
  { resource_id: 'sans_theme', theme_id: null, label: 'Indicateur hors thème', unit: 'nb', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} } },
] as unknown as FigureDiscoveryResource[]

const territoire = { territoire: 'FR', type: 'pays', nom: 'France', departement: null, epci: null }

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

async function cliquerPrereglage(wrapper: ReturnType<typeof mount>, id: string) {
  const btn = wrapper.find(`[data-prereglage-id="${id}"]`)
  if (btn.exists()) { await btn.trigger('click'); return }
  const labels: Record<string, string> = { barres: 'Barres', courbe: 'Courbe', nuage: 'Nuage de points' }
  const byText = wrapper.findAll('button').find((b) => b.text().trim() === labels[id])
  expect(byText, `préréglage ${id}`).toBeTruthy()
  await byText!.trigger('click')
}

function dernierSave(wrapper: ReturnType<typeof mount>): CahierFigureSpec {
  const events = wrapper.emitted('save')
  expect(events?.length).toBeTruthy()
  return (events![events!.length - 1] as [CahierFigureSpec])[0]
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
    const viaDialogue = commettreFigure(start, dernierSave(w))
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
    const viaDialogue = commettreFigure(start, dernierSave(w))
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
    const viaDialogue = commettreFigure(start, dernierSave(w))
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
    await editor.vm.$emit('update:modelValue', filtreA())
    await w.vm.$nextTick()
    await valider(w)
    const viaDialogue = commettreFigure(start, dernierSave(w))
    const viaToolbox = commettreFigure(start, definirFiltreFigure(start, filtreA()))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it('session : Nuage -> Barres -> Nuage restaure cellules et niveau ; report porte champs et pas les Cellules (ADR-0058 d8)', async () => {
    const start = specBase({
      rows: { kind: 'level', level: 'epci' },
      encodings: { x: cellX, y: cellY, colour: cellColour },
      texts: { title: 'Titre', subtitle: 'Sous' },
      display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true, points: false },
      alignments: { title: 'centre' },
      colours: { mark: '#ff00aa' },
      filtre: filtreA(),
    })
    const w = mountChooser({ spec: start, level: 'epci' })

    await cliquerPrereglage(w, 'barres')
    await w.vm.$nextTick()
    await cliquerPrereglage(w, 'nuage')
    await w.vm.$nextTick()
    await valider(w)
    const roundTrip = commettreFigure(start, dernierSave(w))
    expect(roundTrip.rows.level).toBe('epci')
    expect(roundTrip.filtre).toEqual(start.filtre)
    expect(roundTrip.texts).toEqual(start.texts)
    expect(roundTrip.display).toEqual(start.display)
    expect(roundTrip.alignments).toEqual(start.alignments)
    expect(roundTrip.colours).toEqual(start.colours)
    expect(roundTrip.encodings.x).toEqual(cellX)
    expect(roundTrip.encodings.y).toEqual(cellY)
    expect(roundTrip.encodings.colour).toEqual(cellColour)
  })

  it('B2/B3 : Nuage -> Barres + ajout barre + Valider = champs reportés du brouillon, filtre conservé, sans Cellules nuage (commit)', async () => {
    const start = specBase({
      rows: { kind: 'level', level: 'epci' },
      encodings: { x: cellX, y: cellY, colour: cellColour },
      texts: { title: 'Titre', subtitle: 'Sous' },
      display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true, points: false },
      alignments: { title: 'centre' },
      colours: { mark: '#ff00aa' },
    })
    const w = mountChooser({ spec: start, level: 'epci' })

    // Ajoute un filtre via le dialogue (B3)
    const ongletFiltre = w.findAll('button').find((b) => b.text().includes('Filtre'))
    expect(ongletFiltre).toBeTruthy()
    await ongletFiltre!.trigger('click')
    const editor = w.findComponent({ name: 'FiltreEditor' })
    expect(editor.exists()).toBe(true)
    const filtre = filtreA()
    await editor.vm.$emit('update:modelValue', filtre)
    await w.vm.$nextTick()

    // Nuage -> Barres
    await cliquerPrereglage(w, 'barres')
    await w.vm.$nextTick()

    // Revenir sur l'onglet Barres (données) pour ajouter une barre.
    const ongletBarres = w.findAll('button').find((b) => b.text().includes('Barres') && b.text().includes('barre'))
    if (ongletBarres) {
      await ongletBarres.trigger('click')
      await w.vm.$nextTick()
    }

    // Ajoute une barre (ressource sans coordonnées => auto-commit au clic)
    const resBtn = w.findAll('button').find((b) => b.text().trim() === 'Densité')
    expect(resBtn, 'ressource densité').toBeTruthy()
    await resBtn!.trigger('click')
    await w.vm.$nextTick()
    // Si l'ajout n'a pas été auto-commis, clic sur Ajouter.
    const ajouter = w.findAll('button').find((b) => {
      const t = b.text().trim()
      return t === 'Ajouter' || t.includes('Empiler') || t.includes('groupe')
    })
    if (ajouter) {
      await ajouter.trigger('click')
      await w.vm.$nextTick()
    }

    await valider(w)
    const emitted = dernierSave(w)
    const committed = commettreFigure(start, emitted)

    expect(committed.rows.level).toBe('epci')
    expect(committed.filtre).toEqual(filtre)
    expect(committed.texts).toEqual(start.texts)
    expect(committed.display).toEqual(start.display)
    expect(committed.alignments).toEqual(start.alignments)
    expect(committed.colours).toEqual(start.colours)
    // Pas de Cellules/repères du Nuage, part barres présente
    expect(committed.encodings.x).toBeUndefined()
    expect(committed.encodings.y).toBeUndefined()
    // #1539: Couleur unifiée — la barre reçoit son défaut (source cellule), jamais la cellule Couleur du Nuage.
    expect(committed.encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    expect(committed.reperes).toBeUndefined()
    expect(committed.bars?.bars.length).toBeGreaterThan(0)
    expect(committed.mark).toBe('bar')
  })

  it('B4 : une Cellule requise présente mais invalide (ressource absente du discovery) laisse Valider désactivé', async () => {
    const invalide = specBase({ encodings: { x: cellX, y: { resource: 'inconnue', coordinates: {} }, colour: cellColour } })
    const w = mountChooser({ spec: invalide, level: 'commune' })
    const btn = w.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(btn, 'bouton Valider').toBeTruthy()
    expect((btn!.element as HTMLButtonElement).disabled).toBe(true)
  })

  it('B3 (porteur unique UI) : filtre ajoute en dialogue survit Nuage -> Barres -> Nuage puis Valider', async () => {
    const start = specBase()
    const w = mountChooser({ spec: start, level: 'commune' })
    const ongletFiltre = w.findAll('button').find((b) => b.text().includes('Filtre'))
    expect(ongletFiltre).toBeTruthy()
    await ongletFiltre!.trigger('click')
    const editor = w.findComponent({ name: 'FiltreEditor' })
    expect(editor.exists()).toBe(true)
    const filtre = filtreA()
    await editor.vm.$emit('update:modelValue', filtre)
    await w.vm.$nextTick()

    await cliquerPrereglage(w, 'barres')
    await w.vm.$nextTick()
    await cliquerPrereglage(w, 'nuage')
    await w.vm.$nextTick()
    await valider(w)
    const committed = commettreFigure(start, dernierSave(w))
    expect(committed.filtre).toEqual(filtre)
  })
})
