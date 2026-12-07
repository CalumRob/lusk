import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

const composeFigureMock = vi.fn()
const cellulesLieesMock = vi.fn((spec: any) => Object.values(spec?.encodings ?? {}).filter(Boolean))

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: (...args: unknown[]) => (composeFigureMock as (...a: unknown[]) => unknown)(...args),
  cellulesLiees: (...args: unknown[]) => (cellulesLieesMock as (...a: unknown[]) => unknown)(...args),
}))

import DocumentEditor from '../atelier/DocumentEditor.vue'

const FIGURE_SPEC = {
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
  texts: {},
}

function docWithFigure() {
  return {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Avant' }] },
      {
        type: 'figure',
        attrs: { spec: FIGURE_SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-r' },
        content: [
          { type: 'figureTitle', attrs: { auto: true, textAlign: 'left' }, content: [{ type: 'text', text: 'Titre auto' }] },
          { type: 'figureSubtitle', attrs: { auto: false, textAlign: 'left' }, content: [{ type: 'text', text: 'Sous-titre auteur' }] },
          { type: 'figureAxisX', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureAxisY', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureLegend', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureSource', attrs: { auto: true, textAlign: 'left' }, content: [{ type: 'text', text: 'Sources : X' }] },
        ],
      },
    ],
  }
}

const MODEL = {
  level: 'commune',
  title: 'Titre calculé',
  subtitle: '',
  axes: { x: { title: 'X', unit: '%' }, y: { title: 'Y', unit: '%' } },
  legend: { title: '', entries: [] },
  points: Array.from({ length: 5 }, (_, i) => ({ key: `k${i}`, territory: { territoire: `k${i}`, nom: `T${i}`, type: 'commune' }, x: i, y: i })),
  sources: { visible: true, entries: [] },
}

describe('figure reload with empty context (#1325 r10)', () => {
  it('does not throw when context is empty then composes when context is ready', async () => {
    composeFigureMock.mockReset()
    composeFigureMock.mockReturnValue(MODEL)

    const reference = ref<any>(null)
    const discovery = ref<any>(null)
    const cohorts = ref<any[]>([])
    const loading = ref(false)
    const erreur = ref<string | null>(null)
    const editable = ref(true)

    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() {
        const doc = ref(docWithFigure() as any)
        return { doc, reference, cohorts, discovery, loading, erreur, editable }
      },
      template: `<DocumentEditor :model-value="doc" :editable="editable" @update:modelValue="doc = $event" />`,
    })

    const wrapper = mount(Harness, {
      global: {
        provide: {
          cahierFigureContext: { reference, cohorts, discovery, loading, erreur, editable },
        },
        stubs: { teleport: true },
      },
    })

    await nextTick()
    await nextTick()

    // No crash while context is empty. Figure node is present.
    expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)

    // Auto title was not wiped while context was empty (regression: syncFigureDefaults used to blank it).
    const titleBefore = wrapper.find('[data-figure-text="figureTitle"]')
    expect(titleBefore.exists()).toBe(true)
    expect(titleBefore.text()).toContain('Titre auto')
    expect(titleBefore.attributes('data-auto')).toBe('true')

    // Authored subtitle survives (auto:false).
    const subtitle = wrapper.find('[data-figure-text="figureSubtitle"]')
    expect(subtitle.exists()).toBe(true)
    expect(subtitle.text()).toContain('Sous-titre auteur')
    expect(subtitle.attributes('data-auto')).toBe('false')

    // composeFigure must not have been called with null/undefined reference or discovery.
    for (const call of composeFigureMock.mock.calls) {
      expect(call[0].reference).toBeTruthy()
      expect(call[0].discovery).toBeTruthy()
    }

    // Now context becomes ready.
    reference.value = [{ territoire: 'k1', nom: 'T1', type: 'commune' }]
    discovery.value = [{ resource_id: 'r1' }]
    await nextTick()
    await nextTick()
    await new Promise((r) => setTimeout(r, 0))

    // Model was composed after context ready.
    expect(composeFigureMock).toHaveBeenCalled()
    const last = composeFigureMock.mock.calls[composeFigureMock.mock.calls.length - 1]![0]
    expect(last.reference).toBeTruthy()
    expect(last.discovery).toBeTruthy()

    // Figure still rendered.
    expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)

    // Authored subtitle still authored.
    const subtitleAfter = wrapper.find('[data-figure-text="figureSubtitle"]')
    expect(subtitleAfter.text()).toContain('Sous-titre auteur')
    expect(subtitleAfter.attributes('data-auto')).toBe('false')

    wrapper.unmount()
  })
})
