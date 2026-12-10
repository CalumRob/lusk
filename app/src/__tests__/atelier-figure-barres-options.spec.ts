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
import { cellKey } from '../atelier/state'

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
  const cohorte = {
    key: `${cellKey({ resource: 'ra', coordinates: {} })}|commune`, cell: { resource: 'ra', coordinates: {} }, level: 'commune',
    availability: { status: 'available' },
    values: [{ territory: '35238', type: 'commune', nom: 'Rennes', value: 10, status: 'measured', sources: [] }],
  }
  const cohorteRegion = {
    key: `${cellKey({ resource: 'ra', coordinates: {} })}|region`, cell: { resource: 'ra', coordinates: {} }, level: 'region',
    availability: { status: 'available' },
    values: [{ territory: '53', type: 'region', nom: 'Bretagne', value: 10, status: 'measured', sources: [] }],
  }
  const ctx = {
    reference: ref<any>([
      { territoire: '35238', nom: 'Rennes', type: 'commune', departement: null, epci: null },
      { territoire: '53', nom: 'Bretagne', type: 'region', departement: null, epci: null },
    ]),
    cohorts: ref<any[]>([cohorte, cohorteRegion]), discovery: ref<any>([{ resource_id: 'ra', label: 'Indicateur A' }]),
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

  it('le nom d’une barre s’édite sur la figure de la page et s’écrit dans la spec (#1369 r7)', async () => {
    const { wrapper, vm } = await monter([figure])
    await wrapper.find('[data-nom-barre="barre-0"]').trigger('click')
    const champ = wrapper.find('[data-edition-nom]')
    expect(champ.exists()).toBe(true)
    await champ.setValue('Nom de la première barre')
    await champ.trigger('keydown', { key: 'Enter' })
    await settle()
    let labels: unknown
    vm.editor.state.doc.descendants((n: any) => {
      if (n.type.name === 'figure') labels = n.attrs.spec.bars.labels
    })
    expect(labels).toEqual({ 'barre-0': 'Nom de la première barre' })
    expect(wrapper.find('[data-nom-barre="barre-0"]').text()).toContain('Nom de la première barre')
    wrapper.unmount()
  })

  it('la légende de la page est rendue entrée par entrée, glyphe carré + libellé éditable (#1369 r7)', async () => {
    const { wrapper, vm } = await monter([figure])
    const legende = wrapper.find('[data-barres-legende]')
    expect(legende.exists()).toBe(true)
    expect(legende.findAll('.cahier-figure-legend-item')).toHaveLength(1)
    expect(legende.find('.cahier-figure-legend-mark--square').exists()).toBe(true)
    expect(legende.text()).toContain('Indicateur A')
    expect(legende.text()).not.toContain('·')

    await legende.find('button[aria-label*="Libellé de la légende"]').trigger('click')
    const champ = legende.find('.atelier-editable__input')
    expect(champ.exists()).toBe(true)
    await champ.setValue('Ma légende')
    await champ.trigger('keydown', { key: 'Enter' })
    await settle()
    let legendLabels: unknown
    vm.editor.state.doc.descendants((n: any) => {
      if (n.type.name === 'figure') legendLabels = n.attrs.spec.bars.legendLabels
    })
    expect(legendLabels).toEqual({ [cellKey({ resource: 'ra', coordinates: {} })]: 'Ma légende' })
    expect(wrapper.find('[data-barres-legende]').text()).toContain('Ma légende')
    wrapper.unmount()
  })
})
