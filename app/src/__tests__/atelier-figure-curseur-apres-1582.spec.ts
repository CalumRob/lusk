/**
 * #1582 — après l'insertion d'une Figure, le curseur va dans un paragraphe
 * juste APRÈS elle (créé dans la même transaction s'il est absent) : la boîte
 * à outils propose de nouveau « Insérer une figure » et l'auteur peut écrire
 * ou insérer une autre Figure dessous. Une page dont le dernier bloc est une
 * Figure garde un paragraphe de suite atteignable, y compris au chargement.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: () => null,
  recolourFigure: () => null,
  cellulesLiees: () => [],
}))

import DocumentEditor from '../atelier/DocumentEditor.vue'

const cell = (resource: string) => ({ resource, coordinates: {} })
const SPEC_BARRES = {
  prereglage: 'barres', mark: 'bar',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
  texts: {},
  bars: {
    bars: [{ segments: [{ cell: cell('ra'), territory: { kind: 'cahier' } }] }],
    orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
  },
}
const textes = () => ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
  .map((type) => ({ type, attrs: { auto: true, textAlign: 'left' } }))
const figure = (id: string) => ({
  type: 'figure', attrs: { spec: SPEC_BARRES, width: 'full', align: 'left', height: 'normal', id }, content: textes(),
})
const paragraphe = (texte?: string) => texte === undefined
  ? { type: 'paragraph' }
  : { type: 'paragraph', content: [{ type: 'text', text: texte }] }

async function settle() {
  for (let i = 0; i < 3; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 0))
}

const montages: Array<{ unmount: () => void }> = []
afterEach(() => { montages.splice(0).forEach((w) => w.unmount()) })

async function monter(content: unknown[]) {
  const ctx = { reference: ref<any>([]), cohorts: ref<any[]>([]), discovery: ref<any>([]), loading: ref(false), erreur: ref<string | null>(null), editable: ref(true) }
  const doc = ref({ type: 'doc', content } as any)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc } },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
  montages.push(wrapper)
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor
  const types = () => (ed.state.doc.content.toJSON() as any[]).map((n) => n.type)
  const figures = () => {
    const out: { node: any; pos: number }[] = []
    ed.state.doc.descendants((node: any, pos: number) => { if (node.type.name === 'figure') { out.push({ node, pos }); return false } return true })
    return out
  }
  return { wrapper, vm, ed, doc, types, figures }
}

describe('le curseur suit la Figure insérée (#1582)', () => {
  it('sur une page vide, insère la Figure puis pose le curseur dans un paragraphe après elle', async () => {
    const { vm, ed, types } = await monter([paragraphe()])
    vm.insertFigure(SPEC_BARRES)
    await settle()

    expect(types()).toEqual(['figure', 'paragraph'])
    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.empty).toBe(true)
    expect(ed.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(vm.toolbarState.isFigure).toBe(false)
    expect(vm.toolbarState.figureSpec).toBeNull()

    // L'auteur peut écrire sous la Figure : le texte va dans ce paragraphe.
    ed.commands.insertContent('Après la figure')
    await settle()
    const dernier = ed.state.doc.lastChild
    expect(dernier?.type.name).toBe('paragraph')
    expect(dernier?.textContent).toBe('Après la figure')
    expect(types()).toEqual(['figure', 'paragraph'])
  })

  it('une deuxième Figure s\'insère aussitôt en dessous de la première', async () => {
    const { vm, ed, types, figures } = await monter([paragraphe()])
    vm.insertFigure(SPEC_BARRES)
    await settle()
    vm.insertFigure(SPEC_BARRES)
    await settle()

    expect(types()).toEqual(['figure', 'figure', 'paragraph'])
    expect(figures()).toHaveLength(2)
    expect(figures()[0]!.node.attrs.id).not.toBe(figures()[1]!.node.attrs.id)
    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(ed.state.selection.$from.start()).toBe(figures()[1]!.pos + figures()[1]!.node.nodeSize + 1)
    expect(vm.toolbarState.isFigure).toBe(false)
  })

  it('avec du texte avant, la Figure s\'insère au curseur et le curseur suit dans un paragraphe', async () => {
    const { vm, ed, types } = await monter([paragraphe('Avant')])
    ed.commands.setTextSelection(6)
    vm.insertFigure(SPEC_BARRES)
    await settle()

    expect(types()).toEqual(['paragraph', 'figure', 'paragraph'])
    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(vm.toolbarState.isFigure).toBe(false)
  })

  it('réutilise le paragraphe déjà présent juste après la Figure', async () => {
    const { vm, ed, types } = await monter([paragraphe(), paragraphe('Suite')])
    ed.commands.setTextSelection(1)
    vm.insertFigure(SPEC_BARRES)
    await settle()

    expect(types()).toEqual(['figure', 'paragraph'])
    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.textContent).toBe('Suite')
    expect(ed.state.selection.$from.start()).toBe(ed.state.selection.from)
    expect(vm.toolbarState.isFigure).toBe(false)
  })

  it('un seul annuler retire la Figure et le paragraphe créé pour elle', async () => {
    const { vm, ed, types, figures } = await monter([paragraphe('Avant')])
    ed.commands.setTextSelection(6)
    vm.insertFigure(SPEC_BARRES)
    await settle()
    expect(figures()).toHaveLength(1)

    ed.commands.undo()
    await settle()
    expect(figures()).toHaveLength(0)
    expect(types()).toEqual(['paragraph'])
    expect(ed.state.doc.firstChild?.textContent).toBe('Avant')
    expect(ed.can().undo()).toBe(false)
  })
})

describe('une page qui finit par une Figure garde une suite atteignable (#1582)', () => {
  it('au chargement, ajoute un paragraphe après la Figure et y met le curseur', async () => {
    const { vm, ed, types } = await monter([figure('fig-a')])

    expect(types()).toEqual(['figure', 'paragraph'])
    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(vm.toolbarState.isFigure).toBe(false)
  })

  it('quand le parent remplace le document par un qui finit par une Figure, la suite est là aussi', async () => {
    const { vm, ed, doc, types } = await monter([paragraphe('Autre page')])
    doc.value = { type: 'doc', content: [figure('fig-z')] }
    await settle()

    expect(types()).toEqual(['figure', 'paragraph'])
    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(vm.toolbarState.isFigure).toBe(false)
  })

  it('une Figure sélectionnée garde son option sélectionnée (règle existante)', async () => {
    const { vm, ed, figures } = await monter([figure('fig-a'), paragraphe()])
    ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, figures()[0]!.pos)))
    vm.toolbarActions.setFigureBars({ nameSource: 'territoire' })
    await settle()

    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect((ed.state.selection as NodeSelection).node.type.name).toBe('figure')
    expect(vm.toolbarState.figureSpec.bars.nameSource).toBe('territoire')
  })
})
