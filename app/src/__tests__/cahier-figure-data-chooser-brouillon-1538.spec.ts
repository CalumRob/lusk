import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import OngletTerritoire from '@/cahier/figure/territoire/OngletTerritoire.vue'
import { commettreFigure, definirFiltreFigure, definirPartieBarres, definirPartieCourbe } from '@/cahier/figure/operations'
import { composeFigure } from '@/cahier/figure/grammar'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { barresVides, ajouterBarre, segmentDe, assurerIdsBarres, appliquerFiltreSegments } from '@/cahier/figure/barres/brouillon'
import { courbeVide } from '@/cahier/figure/courbe/brouillon'
import { idBarre, sousBarres, cleCibleSegment } from '@/cahier/figure/barres/types'
import type { CahierFigureSpec, FigureCell } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { FIGURE_BARRES_VIDE_TEXT, FIGURE_COURBE_VIDE_TEXT } from '@/cahier/content'
import {
  LISTE_CONDITIONS_VIDE, resoudreSpecFigure, type ListeConditionsCahier,
} from '@/cahier/conditions/listeCahier'

const mounted: Array<ReturnType<typeof mount>> = []

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  vi.unstubAllGlobals()
})

const cell: FigureCell = { resource: 'densite', coordinates: {} }
const cell2: FigureCell = { resource: 'population', coordinates: {} }
const cellB: FigureCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }
const discovery = [
  { resource_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km2', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} as Record<string, string> } },
  { resource_id: 'structure_age', theme_id: 'demographie', label: 'Structure par âge', unit: '%', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [{ name: 'detail', values: [{ value: '65-79' }, { value: '80+' }] }, { name: 'sex', values: [{ value: 'F' }, { value: 'M' }] }], default_point: { detail: '65-79', sex: 'F' } } },
] as unknown as FigureDiscoveryResource[]
const territoire = { territoire: 'FR', type: 'pays', nom: 'France', departement: null, epci: null }

const LISTE_A: ListeConditionsCahier = {
  entrees: { A: { condition: { kind: 'valeur', cellule: cell, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } } },
  allouees: 1,
}

function specBarres(): CahierFigureSpec {
  const bars = assurerIdsBarres(ajouterBarre(barresVides(), segmentDe(cell)))
  return { prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { points: false }, texts: {}, bars }
}

/** Une Figure de Barres à un créneau (g1) et une sous-barre nommable (b1). */
function specBarresUnCreneau(): CahierFigureSpec {
  const bars = {
    ...assurerIdsBarres(barresVides()),
    bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell, territory: { kind: 'cahier' as const } }] }] }],
  }
  return { ...specBarres(), bars }
}

function specCourbe(): CahierFigureSpec {
  // #1539: couleur portée par encodings.colour (plus courbe.colourSource).
  return { prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: { colour: { kind: 'source', par: 'cellule' } }, display: { points: false }, texts: {}, courbe: { series: [{ id: 's1', cell, territory: { kind: 'cahier' } }], nameSource: 'cellule', axe: 'detail' } }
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
  const emits = wrapper.emitted('save') as unknown[][] | undefined
  expect(emits?.length ?? 0, 'au moins un save').toBeGreaterThan(0)
  return emits![emits!.length - 1]![0] as CahierFigureSpec
}

describe('DataChooser brouillon Barres/Courbe/filtres (#1538)', () => {
  it("équivalence (option Barres) : changement de part Barres via dialogue == opération puis commit", async () => {
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    const barChart = w.findComponent({ name: 'BarresCanvas' })
    expect(barChart.exists()).toBe(true)
    const bars2 = ajouterBarre(start.bars!, segmentDe(cellB))
    await barChart.vm.$emit('update:spec', bars2)
    await w.vm.$nextTick()
    await valider(w)
    const saved = dernierSave(w)
    const viaDialogue = commettreFigure(start, saved)
    const viaToolbox = commettreFigure(start, definirPartieBarres(start, bars2))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it("renommer une catégorie au dialogue Barres écrit la source partagée (après un renommage partagé) et efface l'ancien libellé", async () => {
    const bars = {
      ...assurerIdsBarres(barresVides()),
      bars: [{
        id: 'g1', libelle: 'Ancien créneau',
        barres: [{ id: 'b1', segments: [{ cell, territory: { kind: 'cahier' as const } }] }],
      }],
      labels: { b1: 'Ancien nom' },
    }
    const start: CahierFigureSpec = {
      ...specBarres(),
      bars,
      axes: { x: { labelOverrides: { b1: 'Nom partagé' } } },
    }
    const w = mountChooser({ spec: start, level: 'commune' })
    const barChart = w.findComponent({ name: 'BarresCanvas' })
    await barChart.vm.$emit('renameCategory', 'b1', '  Nom du dialogue  ')
    await w.vm.$nextTick()
    await valider(w)
    const saved = dernierSave(w)
    expect(saved.axes?.x?.labelOverrides).toEqual({ b1: 'Nom du dialogue' })
    expect(saved.bars?.labels).toBeUndefined()
    const modele = composeFigure({ spec: resoudreSpecFigure(saved, LISTE_CONDITIONS_VIDE), reference: [], cohorts: [], discovery, cahierTerritory: territoire as never })
    expect(modele.bars?.bars[0]?.name).toBe('Nom du dialogue')
  })

  it("renommer puis basculer l'orientation au dialogue garde le renommage (champ + aperçu) et le commit le rend", async () => {
    const start = specBarresUnCreneau()
    const w = mountChooser({ spec: start, level: 'commune' })
    const canvas = () => w.findComponent({ name: 'BarresCanvas' })
    await canvas().vm.$emit('renameCategory', 'b1', 'Nom du dialogue')
    await w.vm.$nextTick()
    await canvas().find('[data-orientation-barres="lignes"]').trigger('click')
    await w.vm.$nextTick()
    await canvas().find('[data-barre-id="b1"]').trigger('click')
    await w.vm.$nextTick()
    const champ = canvas().find('[data-libelle-barre]')
    expect(champ.exists()).toBe(true)
    expect((champ.element as HTMLInputElement).value).toBe('Nom du dialogue')
    expect(canvas().find('[data-barre-id="b1"]').attributes('data-nom')).toBe('Nom du dialogue')
    expect(canvas().findAll('.cahier-barres__nom').map((n) => n.text()).join(' ')).toContain('Nom du dialogue')
    await valider(w)
    const saved = dernierSave(w)
    expect(saved.bars?.orientation).toBe('lignes')
    const committed = commettreFigure(start, saved)
    expect(committed.bars?.orientation).toBe('lignes')
    expect(committed.axes?.y?.labelOverrides).toEqual({ b1: 'Nom du dialogue' })
    const modele = composeFigure({ spec: resoudreSpecFigure(committed, LISTE_CONDITIONS_VIDE), reference: [], cohorts: [], discovery, cahierTerritory: territoire as never })
    expect(modele.bars?.bars[0]?.name).toBe('Nom du dialogue')
  })

  it("basculer l'orientation puis renommer au dialogue garde le renommage (champ + aperçu) et le commit le rend", async () => {
    const start = specBarresUnCreneau()
    const w = mountChooser({ spec: start, level: 'commune' })
    const canvas = () => w.findComponent({ name: 'BarresCanvas' })
    await canvas().find('[data-orientation-barres="lignes"]').trigger('click')
    await w.vm.$nextTick()
    await canvas().find('[data-barre-id="b1"]').trigger('click')
    await w.vm.$nextTick()
    const champ = canvas().find('[data-libelle-barre]')
    expect(champ.exists()).toBe(true)
    ;(champ.element as HTMLInputElement).value = 'Renommé après bascule'
    await champ.trigger('change')
    await w.vm.$nextTick()
    expect((canvas().find('[data-libelle-barre]').element as HTMLInputElement).value).toBe('Renommé après bascule')
    expect(canvas().find('[data-barre-id="b1"]').attributes('data-nom')).toBe('Renommé après bascule')
    expect(canvas().findAll('.cahier-barres__nom').map((n) => n.text()).join(' ')).toContain('Renommé après bascule')
    await valider(w)
    const saved = dernierSave(w)
    expect(saved.bars?.orientation).toBe('lignes')
    const committed = commettreFigure(start, saved)
    expect(committed.bars?.orientation).toBe('lignes')
    expect(committed.axes?.y?.labelOverrides).toEqual({ b1: 'Renommé après bascule' })
    const modele = composeFigure({ spec: resoudreSpecFigure(committed, LISTE_CONDITIONS_VIDE), reference: [], cohorts: [], discovery, cahierTerritory: territoire as never })
    expect(modele.bars?.bars[0]?.name).toBe('Renommé après bascule')
  })

  it("équivalence (option Courbe) : changement de part Courbe via dialogue == opération puis commit", async () => {
    const start = specCourbe()
    const w = mountChooser({ spec: start, level: 'commune' })
    const courbeChart = w.findComponent({ name: 'CourbeCanvas' })
    expect(courbeChart.exists()).toBe(true)
    const courbe2 = {
      ...start.courbe!,
      series: [...(start.courbe?.series ?? []), { id: 's2', cell: cellB, territory: { kind: 'cahier' as const } }],
    }
    await courbeChart.vm.$emit('update:spec', courbe2)
    await w.vm.$nextTick()
    await valider(w)
    const saved = dernierSave(w)
    const viaDialogue = commettreFigure(start, saved)
    const viaToolbox = commettreFigure(start, definirPartieCourbe(start, courbe2))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it("équivalence (filtre de figure ajouté) : chemin dialogue == opération filtre figure puis commit", async () => {
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    const ongletFiltre = w.findAll('button').find((b) => b.text().includes('Filtre'))
    expect(ongletFiltre).toBeTruthy()
    await ongletFiltre!.trigger('click')
    await w.vm.$nextTick()
    const editor = w.findComponent({ name: 'FiltreEditor' })
    expect(editor.exists()).toBe(true)
    await editor.vm.$emit('update:modelValue', 'A')
    await editor.vm.$emit('update:conditions', LISTE_A)
    await w.vm.$nextTick()
    await valider(w)
    const saved = dernierSave(w)
    const viaDialogue = commettreFigure(start, saved)
    const viaToolbox = commettreFigure(start, definirFiltreFigure(start, 'A'))
    expect(viaDialogue).toEqual(viaToolbox)
  })

  it("équivalence (filtre de segment posé) : sélection d'un segment via Territoire, saisie filtre, Valider == opération puis commit", async () => {
    // 2 segments pour prouver que seul le segment ciblé reçoit le filtre.
    const bars = assurerIdsBarres(ajouterBarre(ajouterBarre(barresVides(), segmentDe(cell)), segmentDe(cell2)))
    const start: CahierFigureSpec = { ...specBarres(), bars }
    const w = mountChooser({ spec: start, level: 'commune' })
    // Sélectionner UN segment (portée segments) via l'onglet Territoire (chemin dialogue).
    const ongletTerritoire = w.findAll('button').find((b) => b.text().includes('Territoire'))
    expect(ongletTerritoire, 'onglet Territoire').toBeTruthy()
    await ongletTerritoire!.trigger('click')
    await w.vm.$nextTick()
    const territoireTab = w.findComponent(OngletTerritoire)
    expect(territoireTab.exists()).toBe(true)
    // clé réelle du premier segment (depuis le brouillon rendu)
    const barsRendus = territoireTab.props('bars') as Parameters<typeof sousBarres>[0]
    const sous = sousBarres(barsRendus)
    const barId = idBarre(sous[0]!.barre, sous[0]!.indexPlat)
    const cle = cleCibleSegment(barId, 0)
    // chemin dialogue : sélection d'un segment via l'onglet Territoire
    await territoireTab.vm.$emit('maj-portee-filtre', [cle])
    await w.vm.$nextTick()
    // Saisir le filtre via le FiltreEditor.
    const ongletFiltre = w.findAll('button').find((b) => b.text().includes('Filtre'))
    await ongletFiltre!.trigger('click')
    await w.vm.$nextTick()
    const editor = w.findComponent({ name: 'FiltreEditor' })
    expect(editor.exists()).toBe(true)
    await editor.vm.$emit('update:modelValue', 'A')
    await editor.vm.$emit('update:conditions', LISTE_A)
    await w.vm.$nextTick()
    await valider(w)
    const saved = dernierSave(w)
    const viaDialogue = commettreFigure(start, saved)
    const barsAttendu = appliquerFiltreSegments(start.bars!, [cle], 'A')
    const viaToolbox = commettreFigure(start, { ...start, bars: barsAttendu })
    expect(viaDialogue).toEqual(viaToolbox)
    const segs = sousBarres(saved.bars!)
    expect(segs[0]!.barre.segments[0]!.filtre).toBe('A')
    // l'autre segment n'a pas reçu le filtre
    expect(segs[1]!.barre.segments[0]!.filtre).toBeUndefined()
  })

  it('Barres -> Courbe -> Barres conserve la part Barres (brouillon par marque)', async () => {
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    const bars2 = ajouterBarre(start.bars!, segmentDe(cellB))
    const barChart = w.findComponent({ name: 'BarresCanvas' })
    await barChart.vm.$emit('update:spec', bars2)
    await w.vm.$nextTick()

    await cliquerPrereglage(w, 'Courbe')
    await w.vm.$nextTick()
    await cliquerPrereglage(w, 'Barres')
    await w.vm.$nextTick()

    await valider(w)
    const saved = dernierSave(w)
    expect(saved.mark).toBe('bar')
    expect((saved.bars?.bars ?? []).length).toBe(2)
  })

  it('filtre de segment conservé lors du round-trip portée segment -> figure -> segment', async () => {
    const bars = assurerIdsBarres(ajouterBarre(ajouterBarre(barresVides(), segmentDe(cell)), segmentDe(cell2)))
    const start: CahierFigureSpec = { ...specBarres(), bars }
    const w = mountChooser({ spec: start, level: 'commune' })
    // Sélectionner UN segment via Territoire.
    await w.findAll('button').find((b) => b.text().includes('Territoire'))!.trigger('click')
    await w.vm.$nextTick()
    const territoireTab = w.findComponent(OngletTerritoire)
    const barsRendus = territoireTab.props('bars') as Parameters<typeof sousBarres>[0]
    const sous = sousBarres(barsRendus)
    const barId = idBarre(sous[0]!.barre, sous[0]!.indexPlat)
    const cle = cleCibleSegment(barId, 0)
    await territoireTab.vm.$emit('maj-portee-filtre', [cle])
    await w.vm.$nextTick()
    // Saisir le filtre de segment.
    await w.findAll('button').find((b) => b.text().includes('Filtre'))!.trigger('click')
    await w.vm.$nextTick()
    const editor = w.findComponent({ name: 'FiltreEditor' })
    await editor.vm.$emit('update:modelValue', 'A')
    await editor.vm.$emit('update:conditions', LISTE_A)
    await w.vm.$nextTick()
    // Revenir à la portée figure (commit le buffer segment dans le brouillon).
    await w.findAll('button').find((b) => b.text().includes('Figure enti'))!.trigger('click')
    await w.vm.$nextTick()
    // Re-sélectionner le segment : le brouillon doit avoir conservé le filtre.
    await w.findAll('button').find((b) => b.text().includes('Territoire'))!.trigger('click')
    await w.vm.$nextTick()
    const territoireTab2 = w.findComponent(OngletTerritoire)
    await territoireTab2.vm.$emit('maj-portee-filtre', [cle])
    await w.vm.$nextTick()
    await w.findAll('button').find((b) => b.text().includes('Filtre'))!.trigger('click')
    await w.vm.$nextTick()
    await valider(w)
    const saved = dernierSave(w)
    const segs = sousBarres(saved.bars!)
    expect(segs[0]!.barre.segments[0]!.filtre).toBe('A')
    expect(segs[1]!.barre.segments[0]!.filtre).toBeUndefined()
  })

  it('filtre conservé lors du changement de marque Barres -> Courbe -> Barres', async () => {
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    await w.findAll('button').find((b) => b.text().includes('Filtre'))!.trigger('click')
    await w.vm.$nextTick()
    const editor = w.findComponent({ name: 'FiltreEditor' })
    await editor.vm.$emit('update:modelValue', 'A')
    await editor.vm.$emit('update:conditions', LISTE_A)
    await w.vm.$nextTick()
    // Changer de marque vers Courbe (doit commettre le buffer dans le brouillon Barres).
    const btnCourbe = w.findAll('button').find((b) => b.text().includes('Courbe'))
    expect(btnCourbe, 'bouton Courbe').toBeTruthy()
    await btnCourbe!.trigger('click')
    await w.vm.$nextTick()
    // Revenir sur Barres.
    const btnBarres = w.findAll('button').find((b) => b.text().includes('Barres'))
    expect(btnBarres, 'bouton Barres').toBeTruthy()
    await btnBarres!.trigger('click')
    await w.vm.$nextTick()
    await valider(w)
    const saved = dernierSave(w)
    expect(saved.mark).toBe('bar')
    expect(saved.filtre).toBe('A')
  })

  it('filtre de figure conservé lors du passage Filtre -> Données puis round-trip portée', async () => {
    const bars = assurerIdsBarres(ajouterBarre(ajouterBarre(barresVides(), segmentDe(cell)), segmentDe(cell2)))
    const start: CahierFigureSpec = { ...specBarres(), bars }
    const w = mountChooser({ spec: start, level: 'commune' })
    await w.findAll('button').find((b) => b.text().includes('Filtre'))!.trigger('click')
    await w.vm.$nextTick()
    const editor = w.findComponent({ name: 'FiltreEditor' })
    await editor.vm.$emit('update:modelValue', 'A')
    await editor.vm.$emit('update:conditions', LISTE_A)
    await w.vm.$nextTick()
    // Passer à Données (surOngletToile doit commettre le buffer).
    const ongletsComp = w.findComponent({ name: 'OngletsDonnees' })
    expect(ongletsComp.exists(), 'onglets').toBeTruthy()
    await ongletsComp.vm.$emit('select', 'donnees')
    await w.vm.$nextTick()
    // Round-trip portée : sélectionne un segment puis revient figure (lit le brouillon).
    await ongletsComp.vm.$emit('select', 'territoire')
    await w.vm.$nextTick()
    const territoireTab = w.findComponent(OngletTerritoire)
    const barsRendus = territoireTab.props('bars') as Parameters<typeof sousBarres>[0]
    const sous = sousBarres(barsRendus)
    const barId = idBarre(sous[0]!.barre, sous[0]!.indexPlat)
    const cle = cleCibleSegment(barId, 0)
    await territoireTab.vm.$emit('maj-portee-filtre', [cle])
    await w.vm.$nextTick()
    // revenir sur Filtre puis repasser en portée figure
    await ongletsComp.vm.$emit('select', 'filtre')
    await w.vm.$nextTick()
    await w.findAll('button').find((b) => b.text().includes('Figure enti'))!.trigger('click')
    await w.vm.$nextTick()
    await valider(w)
    const saved = dernierSave(w)
    expect(saved.filtre).toBe('A')
  })

  it("filtre invalide saisi : Valider désactivé, switch tab+marque ne commet jamais l'invalide, le buffer garde le texte", async () => {
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    await w.findAll('button').find((b) => b.text().includes('Filtre'))!.trigger('click')
    await w.vm.$nextTick()
    const editor = () => w.findComponent({ name: 'FiltreEditor' })
    expect(editor().exists()).toBe(true)
    // Saisir un filtre invalide via le FiltreEditor.
    await editor().vm.$emit('update:modelValue', '(A')
    await editor().vm.$emit('update:conditions', LISTE_A)
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    // Valider est désactivé / commit bloqué.
    const validerBtn = () => w.findAll('button').find((b) => b.text().includes('Valider'))
    expect(validerBtn()!.attributes('disabled')).toBeDefined()
    await validerBtn()!.trigger('click')
    await w.vm.$nextTick()
    expect(w.emitted('save')).toBeFalsy()

    // Switch onglet puis marque pendant que le filtre est invalide (buffer UI, pas commis).
    const ongletsComp = w.findComponent({ name: 'OngletsDonnees' })
    expect(ongletsComp.exists(), 'onglets').toBeTruthy()
    await ongletsComp.vm.$emit('select', 'donnees')
    await w.vm.$nextTick()
    await w.findAll('button').find((b) => b.text().includes('Courbe'))!.trigger('click')
    await w.vm.$nextTick()
    await w.findAll('button').find((b) => b.text().includes('Barres'))!.trigger('click')
    await w.vm.$nextTick()

    // Revenir sur Filtre : le buffer garde le texte invalide.
    await w.findAll('button').find((b) => b.text().includes('Filtre'))!.trigger('click')
    await w.vm.$nextTick()
    const ed2 = w.findComponent({ name: 'FiltreEditor' })
    expect(ed2.exists()).toBe(true)
    expect(ed2.props('modelValue')).toBe('(A')

    // Tenter la validation directement (handler interne) : refusée, aucun emit, rien d'invalide.
    expect(w.emitted('save')).toBeFalsy()
    const vmAny = w.vm as unknown as { $: { setupState: Record<string, unknown> } }
    const validateFn = vmAny.$.setupState.validate as () => void
    validateFn()
    await w.vm.$nextTick()
    expect(w.emitted('save')).toBeFalsy()

    // Corriger le filtre, puis Valider : le brouillon émis porte le filtre valide, jamais l'invalide.
    await ed2.vm.$emit('update:modelValue', 'A')
    await ed2.vm.$emit('update:conditions', LISTE_A)
    await w.vm.$nextTick()
    const validateFn2 = (w.vm as unknown as { $: { setupState: Record<string, () => void> } }).$.setupState.validate
    validateFn2()
    await w.vm.$nextTick()
    const saved = dernierSave(w)
    expect(saved.filtre).toBe('A')
    const emissions = (w.emitted('save') ?? []) as unknown[][]
    for (const args of emissions) {
      expect((args[0] as CahierFigureSpec).filtre).not.toBe('(A')
    }
  })

  it("un filtre de figure invalide bloque Valider et n'atteint jamais le brouillon", async () => {
    const start = specBarres()
    const invalide: CahierFigureSpec = { ...start, filtre: '(A' }
    const w = mountChooser({ spec: invalide, conditionsDuCahier: LISTE_A, level: 'commune' })
    const validerBtn = w.findAll('button').find((b) => b.text().includes('Valider'))
    expect(validerBtn).toBeTruthy()
    expect(validerBtn!.attributes('disabled')).toBeDefined()
    await validerBtn!.trigger('click')
    await w.vm.$nextTick()
    expect(w.emitted('save')).toBeFalsy()
  })


  it('raisonVide: Barres vide affiche le message vide', async () => {
    const vide: CahierFigureSpec = { prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { points: false }, texts: {}, bars: barresVides() }
    const w = mountChooser({ spec: vide, level: 'commune' })
    expect(w.find('.choix-donnees__raison').text()).toContain(FIGURE_BARRES_VIDE_TEXT)
  })

  it('raisonVide: Courbe vide affiche le message vide', async () => {
    const vide: CahierFigureSpec = { prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { points: false }, texts: {}, courbe: courbeVide() }
    const w = mountChooser({ spec: vide, level: 'commune' })
    expect(w.find('.choix-donnees__raison').text()).toContain(FIGURE_COURBE_VIDE_TEXT)
  })

  it('raisonVide: sélection complète en attente sur Barres vide ne montre pas le message vide et Valider émet la barre', async () => {
    const vide: CahierFigureSpec = { prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { points: false }, texts: {}, bars: barresVides() }
    const w = mountChooser({ spec: vide, level: 'commune' })
    expect(w.find('.choix-donnees__raison').text()).toContain(FIGURE_BARRES_VIDE_TEXT)
    // Sélection complète en attente : ressource + coordonnées complètes.
    const vm = w.vm as unknown as { $: { setupState: Record<string, unknown> } }
    const state = vm.$.setupState
    state['selectedResourceId'] = 'structure_age'
    state['draftCoords'] = { detail: '65-79', sex: 'F' }
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    expect(w.find('.choix-donnees__raison').exists()).toBe(false)
    const validerBtn = w.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(validerBtn, 'bouton Valider').toBeTruthy()
    expect(validerBtn!.attributes('disabled')).toBeUndefined()
    await validerBtn!.trigger('click')
    await w.vm.$nextTick()
    const saved = dernierSave(w)
    expect((saved.bars?.bars.length ?? 0)).toBeGreaterThan(0)
  })

  it('raisonVide: sélection complète en attente sur Courbe vide ne montre pas le message vide et Valider émet la série', async () => {
    const vide: CahierFigureSpec = { prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {}, display: { points: false }, texts: {}, courbe: courbeVide() }
    const w = mountChooser({ spec: vide, level: 'commune' })
    expect(w.find('.choix-donnees__raison').text()).toContain(FIGURE_COURBE_VIDE_TEXT)
    // Sélection complète en attente : ressource + axe + coordonnées non-axe complètes.
    const vm = w.vm as unknown as { $: { setupState: Record<string, any> } }
    const state = vm.$.setupState
    state.chooseResource({ resource: discovery[1] })
    await w.vm.$nextTick()
    state.choisirAxeCourbe('detail')
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    expect(w.find('.choix-donnees__raison').exists()).toBe(false)
    const validerBtn = w.findAll('button').find((b) => b.text().trim() === 'Valider')
    expect(validerBtn, 'bouton Valider').toBeTruthy()
    expect(validerBtn!.attributes('disabled')).toBeUndefined()
    await validerBtn!.trigger('click')
    await w.vm.$nextTick()
    const saved = dernierSave(w)
    expect((saved.courbe?.series.length ?? 0)).toBeGreaterThan(0)
  })

  it('verrou unite Barres ne fuit pas vers Nuage (regression #1538)', async () => {
    // Barres avec une barre de ressource densite (unite hab/km2).
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    // Passer sur Nuage.
    const nuage = FIGURE_PREREGLAGES.find((p) => p.mark === 'point')!
    await cliquerPrereglage(w, nuage.label)
    await w.vm.$nextTick()
    // structure_age a une unite differente (%) : ne doit PAS etre grisee/verrouillee sur Nuage.
    const btnStructure = w.findAll('button').find((b) => b.text().includes('Structure'))
    expect(btnStructure, 'bouton structure_age').toBeTruthy()
    expect(btnStructure!.attributes('disabled')).toBeUndefined()
    expect(btnStructure!.classes()).not.toContain('choix-donnees__item--grise')
  })

  it('verrous axe/unite Courbe ne fuient pas vers Nuage (regression #1538)', async () => {
    const start = specCourbe()
    const w = mountChooser({ spec: start, level: 'commune' })
    const nuage = FIGURE_PREREGLAGES.find((p) => p.mark === 'point')!
    await cliquerPrereglage(w, nuage.label)
    await w.vm.$nextTick()
    const btnStructure = w.findAll('button').find((b) => b.text().includes('Structure'))
    expect(btnStructure, 'bouton structure_age').toBeTruthy()
    expect(btnStructure!.attributes('disabled')).toBeUndefined()
    expect(btnStructure!.classes()).not.toContain('choix-donnees__item--grise')
  })

  it("verrou unite Barres ne fuit pas vers Courbe vide, et revient sur Barres (#1538)", async () => {
    // Barres avec une barre densite (hab/km2).
    const start = specBarres()
    const w = mountChooser({ spec: start, level: 'commune' })
    const courbe = FIGURE_PREREGLAGES.find((p) => p.mark === 'line')!
    const barres = FIGURE_PREREGLAGES.find((p) => p.mark === 'bar')!
    // -> Courbe vide : pas de verrou unite Barres.
    await cliquerPrereglage(w, courbe.label)
    await w.vm.$nextTick()
    const btnStructureCourbe = w.findAll('button').find((b) => b.text().includes('Structure'))
    expect(btnStructureCourbe, 'bouton structure_age sur Courbe').toBeTruthy()
    expect(btnStructureCourbe!.attributes('disabled')).toBeUndefined()
    expect(btnStructureCourbe!.classes()).not.toContain('choix-donnees__item--grise')
    // -> retour Barres : la part Barres est conservee, le verrou unite revient.
    await cliquerPrereglage(w, barres.label)
    await w.vm.$nextTick()
    const btnStructureBarres = w.findAll('button').find((b) => b.text().includes('Structure'))
    expect(btnStructureBarres, 'bouton structure_age sur Barres').toBeTruthy()
    expect(btnStructureBarres!.attributes('disabled')).toBeDefined()
    expect(btnStructureBarres!.classes()).toContain('choix-donnees__item--grise')
  })
})