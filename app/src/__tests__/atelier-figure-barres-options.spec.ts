import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

/**
 * #1369 — une option de Barres (orientation, échelle, tri, repère, nom,
 * couleur) ou une édition « Modifier » recompose la Figure déjà montée : la
 * clé de recomposition de la vue de la Figure lit la part Barres.
 */

import DocumentEditor from '../atelier/DocumentEditor.vue'

const cell = { resource: 'ra', coordinates: {} }
const SPEC = {
  prereglage: 'barres', mark: 'bar',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
  texts: {},
  bars: {
    bars: [{ segments: [{ cell, territory: { kind: 'cahier' } }] }, { segments: [{ cell, territory: { kind: 'cahier' } }] }],
    orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule',
  },
}
const textes = () => ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
  .map((type) => ({ type, attrs: { auto: true, textAlign: 'left' } }))
const figure = { type: 'figure', attrs: { spec: SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-o' }, content: textes() }
const dansTableau = { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: {}, content: [figure] }] }] }

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 30))
}

async function monter(content: unknown[]) {
  const ctx = {
    reference: ref<any>([{ territoire: '35238', nom: 'Rennes', type: 'commune', departement: null, epci: null }]),
    cohorts: ref<any[]>([]), discovery: ref<any>([{ resource_id: 'ra', label: 'Indicateur A' }]),
    loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
  }
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc: ref({ type: 'doc', content } as any) } },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor
  let pos = -1
  ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'figure' && pos < 0) pos = p })
  ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos)))
  return { wrapper, vm, ed }
}

describe('la Figure de Barres montée se recompose quand ses options changent (#1369)', () => {
  it('Lignes / Colonnes, échelle 0–100 % : le dessin suit l\'option', async () => {
    const { wrapper, vm } = await monter([figure])
    expect(wrapper.find('.cahier-barres').attributes('data-orientation')).toBe('colonnes')
    vm.toolbarActions.setFigureBars({ orientation: 'lignes' })
    await settle()
    expect(wrapper.find('.cahier-barres').attributes('data-orientation')).toBe('lignes')
    vm.toolbarActions.setFigureBars({ percentScale: true })
    await settle()
    expect(wrapper.find('.cahier-barres').attributes('data-echelle-pourcent')).toBe('')
    wrapper.unmount()
  })

  it('même dans une cellule de Tableau, un « Valider » de Modifier change le dessin', async () => {
    const { wrapper, vm } = await monter([dansTableau])
    expect(wrapper.find('td .cahier-barres').attributes('data-orientation')).toBe('colonnes')
    vm.toolbarActions.editFigure()
    vm.toolbarActions.applyFigureSpec({ ...SPEC, bars: { ...SPEC.bars, orientation: 'lignes' } })
    await settle()
    expect(wrapper.find('td .cahier-barres').attributes('data-orientation')).toBe('lignes')
    wrapper.unmount()
  })
})
