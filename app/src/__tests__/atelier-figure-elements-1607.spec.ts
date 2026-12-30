/**
 * #1607 — les éléments de texte d'une Figure sont des nœuds du document dont
 * la présence est la vérité ; « Nue » insère une Figure sans aucun nœud.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import DocumentEditor from '@/atelier/DocumentEditor.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import { documentInvalidPath, type CahierDocument } from '@/cahier/document'
import { figureTextContentFromSpec, upgradeV3FigureNodes } from '@/cahier/conversion'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { displayedByDefault, type CahierFigureSpec, type FigureBarsSpec } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { cellKey } from '@/atelier/state'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const cellX = { resource: 'rx', coordinates: {} }
const cellY = { resource: 'ry', coordinates: {} }

const reference: Territoire[] = atelierReferenceFixture

const discovery = [
  { resource_id: 'rx', label: 'Indicateur X', unit: 'u', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  { resource_id: 'ry', label: 'Indicateur Y', unit: 'u', allowed_levels: ['commune'], cellule: { coordinates: [] } },
] as unknown as FigureDiscoveryResource[]

const cohorts: AdmittedCohort[] = [
  {
    key: `${cellKey(cellX)}|commune`, cell: cellX, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 10, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 30, status: 'measured', sources: [] },
    ],
  },
  {
    key: `${cellKey(cellY)}|commune`, cell: cellY, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'Commune A', value: 20, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'Commune B', value: 40, status: 'measured', sources: [] },
    ],
  },
] as unknown as AdmittedCohort[]

function specNuage(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: cellX, y: cellY },
    display: displayedByDefault(),
    texts: {},
    ...overrides,
  }
}

const nodeFigure = (spec: CahierFigureSpec, content: unknown[] = [], extra: Record<string, unknown> = {}) => ({
  type: 'figure',
  attrs: { spec, id: 'fig-1', width: 'full', align: 'left', height: 'normal', ...extra },
  content,
})

const docAvec = (content: unknown[]): CahierDocument => ({ type: 'doc', content } as CahierDocument)

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
}

async function monterEditeur(doc: CahierDocument) {
  const ctx = {
    reference: ref(reference), cohorts: ref(cohorts), discovery: ref(discovery),
    loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
  }
  const docRef = ref(JSON.parse(JSON.stringify(doc)) as CahierDocument)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { docRef } },
    template: '<DocumentEditor ref="ed" :model-value="docRef" :editable="true" @update:modelValue="docRef = $event" />',
  })
  const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor
  let posFigure = -1
  ed.state.doc.descendants((node: any, pos: number) => {
    if (node.type.name === 'figure') posFigure = pos
    return true
  })
  const selectionner = () => {
    ed.chain().focus().setNodeSelection(posFigure).run()
  }
  const figureNode = (): any => {
    let trouvee: any = null
    ed.state.doc.descendants((node: any) => {
      if (node.type.name === 'figure') trouvee = node
      return true
    })
    return trouvee
  }
  const typesEnfants = (): string[] => {
    const types: string[] = []
    figureNode().forEach((child: any) => types.push(child.type.name))
    return types
  }
  const texteEnfant = (type: string): string => {
    const figure = figureNode()
    for (let i = 0; i < figure.childCount; i += 1) {
      const child = figure.child(i)
      if (child.type.name === type) return child.textContent
    }
    return ''
  }
  const autoEnfant = (type: string): boolean | undefined => {
    const figure = figureNode()
    for (let i = 0; i < figure.childCount; i += 1) {
      const child = figure.child(i)
      if (child.type.name === type) return (child.attrs as { auto?: boolean }).auto
    }
    return undefined
  }
  if (posFigure >= 0) {
    selectionner()
    await nextTick()
  }
  return { wrapper, vm, ed, docRef, selectionner, figureNode, typesEnfants, texteEnfant, autoEnfant }
}

const montages: Array<{ unmount: () => void }> = []
afterEach(() => { montages.splice(0).forEach((w) => w.unmount()) })

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

describe('Figure — présence des nœuds de texte (#1607)', () => {
  it('conversion : un sous-ensemble ordonné et une figure nue traversent l’upgrade sans nœud inventé', () => {
    const spec = specNuage()
    const partiel = docAvec([nodeFigure(spec, [
      { type: 'figureTitle', attrs: { auto: true } },
      { type: 'figureSource', attrs: { auto: true } },
    ])])
    const migre = upgradeV3FigureNodes(partiel) as any
    expect(migre.content[0].content.map((n: any) => n.type)).toEqual(['figureTitle', 'figureSource'])
    expect(documentInvalidPath(migre)).toBeNull()

    const nue = docAvec([nodeFigure(spec, [])])
    const migreNue = upgradeV3FigureNodes(nue) as any
    expect(migreNue.content[0].content).toEqual([])
    expect(documentInvalidPath(migreNue)).toBeNull()

    // Le contenu complet historique reste valide.
    const complet = docAvec([nodeFigure(spec, figureTextContentFromSpec(spec))])
    expect(documentInvalidPath(complet)).toBeNull()
  })

  it('migration d’un ancien display de texte : drapeau faux = nœud retiré, drapeau vrai = nœud gardé', () => {
    const legacy = {
      ...specNuage(),
      display: { title: false, subtitle: true, axisTitles: true, legend: false, sources: true, points: true },
    }
    const doc = docAvec([nodeFigure(legacy as any, figureTextContentFromSpec(legacy))])
    const migre = upgradeV3FigureNodes(doc) as any
    const figure = migre.content[0]
    expect(figure.attrs.spec.display).toEqual({ points: true })
    expect(figure.content.map((n: any) => n.type)).toEqual(['figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureSource'])
    expect(documentInvalidPath(migre)).toBeNull()

    // Les anciens drapeaux de texte ne sont plus acceptés dans une spec courante.
    const refusee = docAvec([nodeFigure(legacy as any, [])])
    expect(documentInvalidPath(refusee)).toContain('figure.display')
  })

  it('la synchro ignore les nœuds absents et n’en crée aucun ; une figure nue reste nue', async () => {
    const { typesEnfants, texteEnfant } = await monterEditeur(docAvec([
      nodeFigure(specNuage(), [{ type: 'figureSource', attrs: { auto: true } }]),
    ]))
    expect(typesEnfants()).toEqual(['figureSource'])
    expect(texteEnfant('figureSource')).toContain('Sources')
  })

  it('une figure nue ne reçoit aucun texte par la synchro', async () => {
    const { typesEnfants } = await monterEditeur(docAvec([nodeFigure(specNuage(), [])]))
    expect(typesEnfants()).toEqual([])
  })

  it('ajouter un élément l’insère à sa place ordonnée avec son défaut auto ; retirer supprime ; undo restaure (#1607)', async () => {
    const { vm, ed, typesEnfants, texteEnfant, autoEnfant } = await monterEditeur(docAvec([
      nodeFigure(specNuage(), [{ type: 'figureSource', attrs: { auto: true } }]),
    ]))
    const sourceOriginale = texteEnfant('figureSource')
    expect(sourceOriginale).toContain('Sources')

    vm.toolbarActions.addFigureTextElement('figureTitle')
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureSource'])
    expect(autoEnfant('figureTitle')).toBe(true)
    expect(texteEnfant('figureTitle').length).toBeGreaterThan(0)

    vm.toolbarActions.addFigureTextElement('figureLegend')
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureLegend', 'figureSource'])

    vm.toolbarActions.addFigureTextElement('figureSubtitle')
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureSubtitle', 'figureLegend', 'figureSource'])
    const sousTitre = texteEnfant('figureSubtitle')
    expect(autoEnfant('figureSubtitle')).toBe(true)

    // Annuler retire le dernier ajout avec son contenu.
    ed.chain().focus().undo().run()
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureLegend', 'figureSource'])
    // Rétablir le remet tel quel.
    ed.chain().focus().redo().run()
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureSubtitle', 'figureLegend', 'figureSource'])
    expect(texteEnfant('figureSubtitle')).toBe(sousTitre)

    // Retirer le titre : son nœud et son contenu partent ; undo restaure le texte et auto.
    const titre = texteEnfant('figureTitle')
    vm.toolbarActions.removeFigureTextElement('figureTitle')
    await settle()
    expect(typesEnfants()).not.toContain('figureTitle')
    expect(typesEnfants()).toEqual(['figureSubtitle', 'figureLegend', 'figureSource'])
    ed.chain().focus().undo().run()
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureSubtitle', 'figureLegend', 'figureSource'])
    expect(texteEnfant('figureTitle')).toBe(titre)
    expect(autoEnfant('figureTitle')).toBe(true)
  })

  it('dans une cellule de tableau : ajouter/retirer un texte passe par le même chemin annulable (#1607)', async () => {
    const tableau = docAvec([{
      type: 'table',
      content: [{
        type: 'tableRow',
        content: [{
          type: 'tableCell',
          attrs: {},
          content: [nodeFigure(specNuage(), [{ type: 'figureTitle', attrs: { auto: true } }])],
        }],
      }],
    }])
    const { vm, ed, typesEnfants, texteEnfant } = await monterEditeur(tableau)
    expect(typesEnfants()).toEqual(['figureTitle'])
    vm.toolbarActions.addFigureTextElement('figureSource')
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureSource'])
    expect(texteEnfant('figureSource')).toContain('Sources')
    vm.toolbarActions.removeFigureTextElement('figureTitle')
    await settle()
    expect(typesEnfants()).toEqual(['figureSource'])
    ed.chain().focus().undo().run()
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureSource'])
  })

  it('les éléments de texte pilotent la présence des nœuds (une transaction, annulable) ; Points/Noms gardent leur drapeau', async () => {
    const { vm, ed, docRef, typesEnfants, texteEnfant, figureNode } = await monterEditeur(docAvec([
      nodeFigure(specNuage(), [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: false }, content: [{ type: 'text', text: 'Légende écrite' }] },
        { type: 'figureSource', attrs: { auto: true } },
      ]),
    ]))
    expect(texteEnfant('figureLegend')).toBe('Légende écrite')
    expect(typesEnfants()).toEqual(['figureTitle', 'figureLegend', 'figureSource'])

    vm.toolbarActions.setFigureTextElement('figureLegend', false)
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureSource'])
    expect(typesEnfants()).not.toContain('figureLegend')

    // Undo restaure le nœud de légende et son contenu écrit.
    ed.chain().focus().undo().run()
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureLegend', 'figureSource'])
    expect(texteEnfant('figureLegend')).toBe('Légende écrite')

    // Les titres d'axes : deux nœuds ajoutés et retirés en une transaction (un undo).
    vm.toolbarActions.setFigureTextElement(['figureAxisX', 'figureAxisY'], true)
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource'])
    expect(texteEnfant('figureAxisX').length).toBeGreaterThan(0)
    expect(texteEnfant('figureAxisY').length).toBeGreaterThan(0)
    ed.chain().focus().undo().run()
    await settle()
    expect(typesEnfants()).toEqual(['figureTitle', 'figureLegend', 'figureSource'])

    // Points / Noms des barres restent des drapeaux de spec.
    vm.toolbarActions.setFigureDisplay('points', true)
    await settle()
    expect(figureNode().attrs.spec.display.points).toBe(true)
    vm.toolbarActions.setFigureDisplay('names', false)
    await settle()
    expect(figureNode().attrs.spec.display.names).toBe(false)
    expect(typesEnfants()).toEqual(['figureTitle', 'figureLegend', 'figureSource'])
    expect(docRef.value).toBeTruthy()
  })

  it('légende : ses entrées vivent et voyagent avec son conteneur ; retirée puis recréée elle reprend les entrées du modèle (#1607)', async () => {
    const bars: FigureBarsSpec = {
      bars: [{ barres: [{ segments: [{ cell: cellX, territory: { kind: 'fixed', type: 'region', id: '53' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const specBarres: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
      encodings: {}, display: displayedByDefault(), texts: {}, bars,
    }
    const { vm, ed, typesEnfants, figureNode } = await monterEditeur(docAvec([
      nodeFigure(specBarres, [{
        type: 'figureLegend', attrs: { auto: false },
        content: [
          { type: 'figureLegendEntry', attrs: { key: cellKey(cellX), auto: false }, content: [{ type: 'text', text: 'Entrée écrite' }] },
        ],
      }]),
    ]))
    const lireEntrees = () => {
      const figure = figureNode()
      for (let i = 0; i < figure.childCount; i += 1) {
        const child = figure.child(i)
        if (child.type.name === 'figureLegend') {
          const out: string[] = []
          child.forEach((entry: any) => { if (entry.type.name === 'figureLegendEntry') out.push(entry.textContent) })
          return out
        }
      }
      return []
    }
    expect(lireEntrees()).toEqual(['Entrée écrite'])

    vm.toolbarActions.removeFigureTextElement('figureLegend')
    await settle()
    expect(typesEnfants()).not.toContain('figureLegend')
    expect(lireEntrees()).toEqual([])

    // Réinitialiser (nouvelle lecture) puis ré-ajouter : les entrées viennent du modèle.
    ed.chain().focus().undo().run()
    await settle()
    expect(lireEntrees()).toEqual(['Entrée écrite'])

    vm.toolbarActions.removeFigureTextElement('figureLegend')
    await settle()
    vm.toolbarActions.addFigureTextElement('figureLegend')
    await settle()
    expect(typesEnfants()).toContain('figureLegend')
    const entreesRecreees = lireEntrees()
    expect(entreesRecreees.length).toBeGreaterThan(0)
    expect(entreesRecreees).not.toContain('Entrée écrite')
  })
})

describe('Figure nue — rendu Modifier et Aperçu sans rangée ni rail (#1607)', () => {
  it('Aperçu : aucune rangée de texte, aucune échelle de couleur, aucune marge de première rangée ; rail d’axe Y absent', async () => {
    const spec: CahierFigureSpec = specNuage()
    const doc = docAvec([nodeFigure(spec, [])])
    const ScatterStub = { name: 'CahierScatterCloud', props: ['points', 'yTitle'], template: '<div class="scatter-stub" />' }
    const wrapper = mount(DocumentRenderer, {
      props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: doc, reference, cohorts, discovery, loading: false, erreur: null },
      global: { stubs: { CahierScatterCloud: ScatterStub } },
    })
    montages.push(wrapper)
    await nextTick()
    const figure = wrapper.find('[data-cahier-figure]')
    expect(figure.exists()).toBe(true)
    expect(wrapper.findAll('[data-figure-text]')).toHaveLength(0)
    expect(wrapper.find('.cahier-figure__colour-scale').exists()).toBe(false)
    expect(figure.attributes('data-chart-first')).toBeDefined()
    expect(figure.attributes('data-hide-title')).toBeUndefined()
    expect(figure.attributes('data-hide-subtitle')).toBeUndefined()
    expect(figure.attributes('data-hide-axes')).toBeUndefined()
    expect(figure.attributes('data-hide-legend')).toBeUndefined()
    expect(figure.attributes('data-hide-sources')).toBeUndefined()
    // Sans nœud figureAxisY, le dessin ne reçoit aucun titre d'axe : pas de rail réservé.
    expect(wrapper.findComponent(ScatterStub).props('yTitle')).toBe('')
  })

  it('Aperçu : un contenu absent (legacy) garde le repli des textes, filtré par l’ancien display', async () => {
    const legacy = { ...specNuage(), display: { title: false, legend: false, points: true } as any }
    const doc = docAvec([{
      type: 'figure',
      attrs: { spec: legacy, id: 'fig-1', width: 'full', align: 'left', height: 'normal' },
    }])
    const ScatterStub = { name: 'CahierScatterCloud', props: ['points', 'yTitle'], template: '<div class="scatter-stub" />' }
    const wrapper = mount(DocumentRenderer, {
      props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: doc, reference, cohorts, discovery, loading: false, erreur: null },
      global: { stubs: { CahierScatterCloud: ScatterStub } },
    })
    montages.push(wrapper)
    await nextTick()
    expect(wrapper.find('[data-figure-text="figureTitle"]').exists()).toBe(false)
    expect(wrapper.find('[data-figure-text="figureLegend"]').exists()).toBe(false)
    expect(wrapper.find('[data-figure-text="figureSubtitle"]').exists()).toBe(true)
    expect(wrapper.find('[data-figure-text="figureSource"]').exists()).toBe(true)
  })

  it('Aperçu : avec le nœud figureAxisY seul, le rail reçoit son défaut auto', async () => {
    const doc = docAvec([nodeFigure(specNuage(), [{ type: 'figureAxisY', attrs: { auto: true } }])])
    const ScatterStub = { name: 'CahierScatterCloud', props: ['points', 'yTitle'], template: '<div class="scatter-stub" />' }
    const wrapper = mount(DocumentRenderer, {
      props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: doc, reference, cohorts, discovery, loading: false, erreur: null },
      global: { stubs: { CahierScatterCloud: ScatterStub } },
    })
    montages.push(wrapper)
    await nextTick()
    expect(wrapper.findComponent(ScatterStub).props('yTitle')).toContain('Indicateur Y')
  })

  it('Aperçu : la légende présente rend l’échelle de couleur ; absente, ni l’une ni l’autre (#1607)', async () => {
    const spec = specNuage({
      encodings: { x: cellX, y: cellY, colour: { resource: 'rx', coordinates: {} } },
      colours: { scale: { preset: 'personnalise', mode: 'classes', classes: 3, colors: ['#ffffff', '#000000'] } },
    })
    const avecLegende = mount(DocumentRenderer, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        document: docAvec([nodeFigure(spec, [{ type: 'figureLegend', attrs: { auto: true } }])]),
        reference, cohorts, discovery, loading: false, erreur: null,
      },
    })
    montages.push(avecLegende)
    await nextTick()
    expect(avecLegende.find('[data-figure-text="figureLegend"]').exists()).toBe(true)
    expect(avecLegende.find('.cahier-figure__colour-scale').exists()).toBe(true)

    const sansLegende = mount(DocumentRenderer, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        document: docAvec([nodeFigure(spec, [])]),
        reference, cohorts, discovery, loading: false, erreur: null,
      },
    })
    montages.push(sansLegende)
    await nextTick()
    expect(sansLegende.find('[data-figure-text="figureLegend"]').exists()).toBe(false)
    expect(sansLegende.find('.cahier-figure__colour-scale').exists()).toBe(false)
  })

  it('Modifier : une figure nue n’a aucune rangée de texte ; ajouter le titre la fait apparaître et retire la première-rangée', async () => {
    const { wrapper, vm } = await monterEditeur(docAvec([nodeFigure(specNuage(), [])]))
    expect(wrapper.find('.cahier-figure-node').exists()).toBe(true)
    expect(wrapper.findAll('[data-figure-text]')).toHaveLength(0)
    expect(wrapper.find('.cahier-figure-text--axis-y').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure-node').attributes('data-chart-first')).toBeDefined()
    expect(wrapper.find('.cahier-figure-node').attributes('data-hide-title')).toBeUndefined()

    vm.toolbarActions.addFigureTextElement('figureTitle')
    await settle()
    const titre = wrapper.find('[data-figure-text="figureTitle"]')
    expect(titre.exists()).toBe(true)
    expect(titre.text().length).toBeGreaterThan(0)
    expect(wrapper.find('.cahier-figure-node').attributes('data-chart-first')).toBeUndefined()

    vm.toolbarActions.removeFigureTextElement('figureTitle')
    await settle()
    expect(wrapper.findAll('[data-figure-text]')).toHaveLength(0)
    expect(wrapper.find('.cahier-figure-node').attributes('data-chart-first')).toBeDefined()
  })

  it('Modifier : l’échelle de couleur suit le nœud de légende (retirée, absente ; recréée, présente)', async () => {
    const specColore = specNuage({
      encodings: { x: cellX, y: cellY, colour: cellX },
      colours: { scale: { preset: 'personnalise', mode: 'classes', classes: 3, colors: ['#ffffff', '#000000'] } },
    })
    const { wrapper, vm } = await monterEditeur(docAvec([
      nodeFigure(specColore, [{ type: 'figureLegend', attrs: { auto: true } }]),
    ]))
    expect(wrapper.find('.cahier-figure__colour-scale').exists()).toBe(true)
    vm.toolbarActions.removeFigureTextElement('figureLegend')
    await settle()
    expect(wrapper.find('.cahier-figure__colour-scale').exists()).toBe(false)
    vm.toolbarActions.addFigureTextElement('figureLegend')
    await settle()
    expect(wrapper.find('.cahier-figure__colour-scale').exists()).toBe(true)
  })

  it('CSS : la marge de la première rangée tombe et les rangées vides se réduisent', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const css = readFileSync(join(process.cwd(), 'src/atelier/cahierDoc.css'), 'utf8')
    expect(css).toMatch(/\[data-cahier-figure\]\[data-chart-first\]\s+\.cahier-figure-chart-area\s*\{[^}]*margin-top:\s*0/s)
    expect(css).toContain('.cahier-figure-group-names:empty { display: none; }')
    expect(css).not.toContain('data-hide-title')
    expect(css).not.toContain('data-hide-subtitle')
    expect(css).not.toContain('data-hide-axes')
    expect(css).not.toContain('data-hide-legend')
    expect(css).not.toContain('data-hide-sources')
  })
})

describe('« Nue » dans Ajouter une figure et chemins d’insertion (#1607)', () => {
  it('DataChooser : la bascule « Nue » n’existe qu’à l’insertion et ne s’applique qu’à cette insertion', async () => {
    const discoveryChoix = [
      { resource_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km²', allowed_levels: ['commune'], cellule: { coordinates: [] } },
    ] as any
    const monter = (spec: CahierFigureSpec | null) => mount(DataChooser, {
      props: {
        open: true, discovery: discoveryChoix, loading: false, error: null, level: 'commune',
        spec, targetEncoding: 'x', prereglages: FIGURE_PREREGLAGES,
      },
    })
    const inserer = async () => {
      const w = monter(null)
      montages.push(w)
      await w.findAll('.choix-donnees__item').find((b) => b.text().includes('Densité'))!.trigger('click')
      await w.findAll('.choix-donnees__item').find((b) => b.text().includes('Densité'))!.trigger('click')
      return w
    }

    // Insertion normale : bouton présent, off ; save n'a pas d'options.
    const normal = await inserer()
    const boutonNormal = normal.find('[data-figure-nue]')
    expect(boutonNormal.exists()).toBe(true)
    expect(boutonNormal.attributes('aria-pressed')).toBe('false')
    await normal.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
    // (spec, options?, liste) : l'insertion normale porte la présentation du
    // brouillon (#1666), sans « Nue ».
    const argsNormal = normal.emitted('save')!.at(-1)!
    expect(argsNormal[0]).toEqual(expect.objectContaining({ mark: 'point' }))
    expect(argsNormal[1]).toEqual({
      presentation: expect.objectContaining({
        elements: expect.arrayContaining(['figureTitle', 'figureLegend']),
        largeur: 'full',
        hauteur: 'normal',
        alignement: 'left',
      }),
    })

    // Insertion « Nue » : bascule pressée, save porte { nue: true, presentation }.
    const nue = await inserer()
    const boutonNue = nue.find('[data-figure-nue]')
    await boutonNue.trigger('click')
    expect(nue.find('[data-figure-nue]').attributes('aria-pressed')).toBe('true')
    await nue.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
    const argsNue = nue.emitted('save')!.at(-1)!
    expect(argsNue[0]).toEqual(expect.objectContaining({ mark: 'point' }))
    expect(argsNue[1]).toEqual(expect.objectContaining({ nue: true, presentation: expect.anything() }))

    // L'insertion suivante repart normale : « Nue » n'appartient qu'à celle-là.
    const suivante = await inserer()
    expect(suivante.find('[data-figure-nue]').attributes('aria-pressed')).toBe('false')

    // Dialogue d'édition : aucune bascule « Nue ».
    const edition = monter(specNuage())
    montages.push(edition)
    expect(edition.find('[data-figure-nue]').exists()).toBe(false)

    // L'état pressé de « Nue » a un style visible (pas seulement aria-pressed).
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const css = readFileSync(join(process.cwd(), 'src/cahier/figure/dialogue/dialogueFigure.css'), 'utf8')
    expect(css).toMatch(/\.choix-donnees__btn--secondaire\[aria-pressed="true"\]\s*\{[^}]*background:\s*var\(--ink\)/s)
    expect(boutonNue.classes()).toContain('choix-donnees__btn--secondaire')
  })

  it('Modifier : insertFigure(spec, { nue: true }) insère une figure sans texte ; normal garde les six nœuds', async () => {
    const lireFigures = (ed: any): any[] => {
      const out: any[] = []
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figure') out.push(node)
        return true
      })
      return out
    }

    const nue = await monterEditeur(docAvec([{ type: 'paragraph' }]))
    nue.vm.insertFigure(specNuage(), { nue: true })
    await settle()
    expect(lireFigures(nue.ed)).toHaveLength(1)
    expect(lireFigures(nue.ed)[0].content.size).toBe(0)

    // Insertion normale : six nœuds de texte, comme aujourd'hui.
    const normale = await monterEditeur(docAvec([{ type: 'paragraph' }]))
    normale.vm.insertFigure(specNuage())
    await settle()
    const figures = lireFigures(normale.ed)
    expect(figures).toHaveLength(1)
    const types: string[] = []
    figures[0].forEach((child: any) => types.push(child.type.name))
    expect(types).toEqual([
      'figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource',
    ])
  })
})
