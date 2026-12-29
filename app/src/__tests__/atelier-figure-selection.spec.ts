import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

/**
 * #1369 — the Figure stays selected after ANY option changed from its toolbox
 * group (nuage included), and « Valider » reaches the very Figure that was
 * opened with « Modifier », wherever it sits (a Tableau cell included).
 */

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: () => null,
  recolourFigure: () => null,
  cellulesLiees: () => [],
}))

import DocumentEditor from '../atelier/DocumentEditor.vue'
import { cleContexteFigureCahier } from '@/atelier/contexteFigure'

const cell = (resource: string) => ({ resource, coordinates: {} })
const SPEC_BARRES = {
  prereglage: 'barres', mark: 'bar',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: { },
  texts: {},
  bars: {
    bars: [{ segments: [{ cell: cell('ra'), territory: { kind: 'cahier' } }] }],
    orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
  },
}
const SPEC_NUAGE = {
  prereglage: 'nuage', mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: { x: cell('rx'), y: cell('ry') },
  display: { },
  texts: {},
}
const textes = () => ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
  .map((type) => ({ type, attrs: { auto: true, textAlign: 'left' } }))
const figure = (spec: unknown, id: string) => ({
  type: 'figure', attrs: { spec, width: 'full', align: 'left', height: 'normal', id }, content: textes(),
})
const dansTableau = (fig: unknown) => ({
  type: 'table',
  content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: {}, content: [fig] }] }],
})

async function settle() {
  for (let i = 0; i < 3; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 0))
}

async function monter(content: unknown[]) {
  const ctx = { reference: ref<any>([]), cohorts: ref<any[]>([]), discovery: ref<any>([]), loading: ref(false), erreur: ref<string | null>(null), editable: ref(true) }
  const doc = ref({ type: 'doc', content } as any)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc } },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, { global: { provide: { [cleContexteFigureCahier]: ctx }, stubs: { teleport: true } } })
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor
  const figures = () => {
    const out: { node: any; pos: number }[] = []
    ed.state.doc.descendants((node: any, pos: number) => { if (node.type.name === 'figure') { out.push({ node, pos }); return false } return true })
    return out
  }
  const selectionner = (index: number) => ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, figures()[index]!.pos)))
  return { wrapper, vm, ed, figures, selectionner, doc }
}

describe('la Figure reste sélectionnée après une option (#1369)', () => {
  it('une option de Barres garde la Figure sélectionnée, le groupe « Figure » reste ouvert', async () => {
    const { wrapper, vm, ed, selectionner } = await monter([figure(SPEC_BARRES, 'fig-b')])
    selectionner(0)
    expect(vm.toolbarState.isFigure).toBe(true)
    vm.toolbarActions.setFigureBars({ nameSource: 'territoire' })
    await settle()
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect((ed.state.selection as NodeSelection).node.type.name).toBe('figure')
    expect(vm.toolbarState.isFigure).toBe(true)
    expect(vm.toolbarState.figureSpec.bars.nameSource).toBe('territoire')
    // #1539: couleur portée par encodings.colour (plus setFigureBars.colourSource).
    vm.toolbarActions.setFigureBars({ sort: 'descendant' })
    await settle()
    expect(vm.toolbarState.isFigure).toBe(true)
    expect(vm.toolbarState.figureSpec.bars.sort).toBe('descendant')
    wrapper.unmount()
  })

  it('toute option du nuage garde la Figure sélectionnée', async () => {
    const { wrapper, vm, ed, selectionner } = await monter([figure(SPEC_NUAGE, 'fig-n')])
    selectionner(0)
    vm.toolbarActions.setFigureTextElement('figureLegend', false)
    await settle()
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    vm.toolbarActions.setFigureAttr('width', 'half')
    await settle()
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    vm.toolbarActions.setFigureMarkColor('#112233')
    await settle()
    expect(vm.toolbarState.isFigure).toBe(true)
    expect(vm.toolbarState.figureMarkColor).toBe('#112233')
    wrapper.unmount()
  })

  it('l\'écho tardif d\'un document déjà émis ne rembobine pas l\'éditeur ni la sélection', async () => {
    const { wrapper, vm, ed, selectionner, doc } = await monter([figure(SPEC_BARRES, 'fig-b')])
    selectionner(0)
    vm.toolbarActions.setFigureBars({ nameSource: 'territoire' })
    await settle()
    const premier = JSON.parse(JSON.stringify(doc.value))
    vm.toolbarActions.setFigureTextElement('figureLegend', false)
    await settle()
    // Le parent renvoie le premier document émis, après que l'éditeur a avancé.
    doc.value = premier
    await settle()
    expect((ed.state.selection as NodeSelection).node.type.name).toBe('figure')
    const content = (vm.toolbarState.figureNode.content ?? []) as Array<{ type?: string }>
    expect(content.some((n) => n.type === 'figureLegend')).toBe(false)
    wrapper.unmount()
  })

  it('un document réellement différent venu du parent remplace toujours le contenu', async () => {
    const { wrapper, vm, doc } = await monter([figure(SPEC_BARRES, 'fig-b')])
    doc.value = { type: 'doc', content: [figure(SPEC_NUAGE, 'fig-autre')] }
    await settle()
    const figureSpec = (vm.editor.state.doc.firstChild as any).attrs.spec
    expect(figureSpec.prereglage).toBe('nuage')
    wrapper.unmount()
  })

  it('une Figure dans une cellule de Tableau reste sélectionnée', async () => {
    const { wrapper, vm, ed, selectionner } = await monter([dansTableau(figure(SPEC_BARRES, 'fig-cell'))])
    selectionner(0)
    vm.toolbarActions.setFigureBars({ orientation: 'lignes' })
    await settle()
    expect((ed.state.selection as NodeSelection).node.type.name).toBe('figure')
    expect(vm.toolbarState.figureSpec.bars.orientation).toBe('lignes')
    wrapper.unmount()
  })
})

describe('« Valider » atteint la Figure ouverte, où qu\'elle soit (#1369)', () => {
  it('applique la spec à la Figure d\'une cellule de Tableau, même si la sélection a bougé', async () => {
    const { wrapper, vm, ed, figures, selectionner } = await monter([
      figure(SPEC_NUAGE, 'fig-autre'),
      dansTableau(figure(SPEC_BARRES, 'fig-cell')),
    ])
    selectionner(1)
    vm.toolbarActions.editFigure()
    // La modale a vécu : la sélection est ailleurs quand l'auteur valide.
    selectionner(0)
    const modifiee = { ...SPEC_BARRES, bars: { ...SPEC_BARRES.bars, orientation: 'lignes' } }
    vm.toolbarActions.applyFigureSpec(modifiee)
    await settle()
    const dansCellule = figures()[1]!.node
    expect(dansCellule.attrs.id).toBe('fig-cell')
    expect(dansCellule.attrs.spec.bars.orientation).toBe('lignes')
    expect(figures()[0]!.node.attrs.spec.prereglage).toBe('nuage')
    expect((ed.state.selection as NodeSelection).node.attrs.id).toBe('fig-cell')
    wrapper.unmount()
  })

  it('sans modale ouverte, applique à la Figure sélectionnée', async () => {
    const { wrapper, vm, figures, selectionner } = await monter([dansTableau(figure(SPEC_BARRES, 'fig-cell'))])
    selectionner(0)
    vm.toolbarActions.applyFigureSpec({ ...SPEC_BARRES, bars: { ...SPEC_BARRES.bars, sort: 'ascendant' } })
    await settle()
    expect(figures()[0]!.node.attrs.spec.bars.sort).toBe('ascendant')
    wrapper.unmount()
  })
})
