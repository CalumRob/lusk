import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

/**
 * #1327 — changing a figure's own attributes (its data, « Afficher », colours, layout) is
 * not an author edit of its texts. Automatic texts keep `auto: true` and follow the new
 * data; texts the author wrote stay theirs.
 */

const composeFigureMock = vi.fn()

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: (...args: unknown[]) => (composeFigureMock as (...a: unknown[]) => unknown)(...args),
  cellulesLiees: (spec: any) => Object.values(spec?.encodings ?? {}).filter(Boolean),
}))

import DocumentEditor from '../atelier/DocumentEditor.vue'
import { cleContexteFigureCahier } from '@/atelier/contexteFigure'

const SPEC_A = {
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: { x: { resource: 'rx', coordinates: {} }, y: { resource: 'ra', coordinates: {} } },
  display: { },
  texts: {},
}
const SPEC_B = { ...SPEC_A, encodings: { ...SPEC_A.encodings, y: { resource: 'rb', coordinates: {} } } }

function model(y: string) {
  return {
    level: 'commune',
    title: `Titre ${y}`,
    subtitle: '',
    axes: { x: { title: 'X', unit: '%' }, y: { title: y, unit: '%' } },
    legend: { title: '', entries: [] },
    points: Array.from({ length: 3 }, (_, i) => ({ key: `k${i}`, territory: { territoire: `k${i}`, nom: `T${i}`, type: 'commune' }, x: i, y: i })),
    sources: { visible: true, entries: [] },
  }
}

function doc() {
  return {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: { spec: SPEC_A, width: 'full', align: 'left', height: 'normal', id: 'fig-s' },
      content: [
        { type: 'figureTitle', attrs: { auto: true, textAlign: 'left' } },
        { type: 'figureSubtitle', attrs: { auto: false, textAlign: 'left' }, content: [{ type: 'text', text: 'Sous-titre auteur' }] },
        { type: 'figureAxisX', attrs: { auto: true, textAlign: 'left' } },
        { type: 'figureAxisY', attrs: { auto: true, textAlign: 'left' } },
        { type: 'figureLegend', attrs: { auto: true, textAlign: 'left' } },
        { type: 'figureSource', attrs: { auto: true, textAlign: 'left' } },
      ],
    }],
  }
}

async function settle() {
  for (let i = 0; i < 3; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 0))
}

describe('figure attribute changes keep automatic texts automatic (#1327)', () => {
  it('a data change updates auto texts and keeps authored ones; Afficher freezes nothing', async () => {
    composeFigureMock.mockReset()
    composeFigureMock.mockImplementation(({ spec }: any) => model(spec.encodings.y.resource === 'rb' ? 'B' : 'A'))

    const reference = ref<any>([{ territoire: 'k1', nom: 'T1', type: 'commune' }])
    const discovery = ref<any>([{ resource_id: 'rx' }, { resource_id: 'ra' }, { resource_id: 'rb' }])
    // Une cohorte réelle : la Figure planifie ses lectures par cellule + niveau.
    const cohortAt = (resource: string) => ({
      key: `${resource}|commune`, cell: { resource, coordinates: {} }, level: 'commune',
      availability: { status: 'available' }, values: [],
    })
    const cohorts = ref<any[]>([cohortAt('rx')])
    const loading = ref(false)
    const erreur = ref<string | null>(null)
    const editable = ref(true)

    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { doc: ref(doc() as any), editable } },
      template: `<DocumentEditor ref="ed" :model-value="doc" :editable="editable" @update:modelValue="doc = $event" />`,
    })
    const wrapper = mount(Harness, {
      global: { provide: { [cleContexteFigureCahier]: { reference, cohorts, discovery, loading, erreur, editable } }, stubs: { teleport: true } },
    })
    await settle()

    const editorVm = wrapper.findComponent(DocumentEditor).vm as any
    const ed = editorVm.editor
    const figureAttr = (name: string) => {
      let out: any = null
      ed.state.doc.descendants((n: any) => { if (n.type.name === name) out = { auto: n.attrs.auto, text: n.textContent } })
      return out
    }
    const selectFigure = () => {
      let pos = -1
      ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'figure') pos = p })
      ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos)))
    }

    expect(figureAttr('figureTitle')).toEqual({ auto: true, text: 'Titre A' })

    // « Afficher » pilote la présence d'un nœud (#1607) sans figer les autres textes.
    selectFigure()
    editorVm.toolbarActions.setFigureTextElement('figureLegend', false)
    await settle()
    expect(figureAttr('figureTitle').auto).toBe(true)
    expect(figureAttr('figureAxisY').auto).toBe(true)

    // A data change through the chooser: then the new data arrives.
    selectFigure()
    editorVm.toolbarActions.applyFigureSpec(SPEC_B)
    loading.value = true
    await settle()
    cohorts.value = [cohortAt('rb')]
    loading.value = false
    await settle()

    expect(figureAttr('figureTitle')).toEqual({ auto: true, text: 'Titre B' })
    expect(figureAttr('figureAxisY').auto).toBe(true)
    expect(figureAttr('figureAxisY').text).toContain('B')
    expect(figureAttr('figureSubtitle')).toEqual({ auto: false, text: 'Sous-titre auteur' })

    wrapper.unmount()
  })
})
