/**
 * Boîte à outils du Cahier (#1400) : la police courante (ou rien), la taille
 * en panneau plutôt qu'en pas à pas, et l'interligne en attribut de paragraphe.
 */
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import EditorToolbar from '@/atelier/EditorToolbar.vue'

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: () => null,
  recolourFigure: () => null,
  cellulesLiees: () => [],
}))

import DocumentEditor from '@/atelier/DocumentEditor.vue'

const editorStub = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any

function monterToolbar(extra: Record<string, unknown> = {}) {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  return mount(EditorToolbar, {
    props: {
      editor: editorStub, inTable: false, canUndo: false, canRedo: false,
      isBold: false, isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
      ...extra,
    },
  })
}

async function settle() {
  for (let i = 0; i < 3; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 0))
}

const FIRA = 'var(--font-fira-code)'
const HEADLINE = 'var(--font-mozilla-headline)'

const docTexte = () => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Alpha', marks: [{ type: 'textStyle', attrs: { fontFamily: FIRA, fontSize: '20px' } }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Beta', marks: [{ type: 'textStyle', attrs: { fontFamily: HEADLINE, fontSize: '12px' } }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Gamma' }] },
  ],
})

async function monterEditeur(docInitial: unknown) {
  const doc = ref<any>(docInitial)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc } },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, { global: { stubs: { teleport: true } } })
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  return { wrapper, vm, ed: vm.editor as any, doc }
}

describe('Boîte à outils — police courante (#1400)', () => {
  it('sans police au curseur, la boîte est vide et ne dit jamais « Police »', () => {
    const w = monterToolbar({ fontFamily: null })
    const select = w.find('select.ed-font__select')
    expect(select.exists()).toBe(true)
    expect((select.element as HTMLSelectElement).value).toBe('')
    const affiche = (select.element as HTMLSelectElement).selectedOptions[0]
    expect(affiche?.textContent ?? '').toBe('')
    expect(w.find('.ed-font').text()).not.toContain('Police')
    expect(select.attributes('aria-label')).toBe('Police')
    expect(select.attributes('title')).toBe('Police')
  })

  it('avec une police au curseur, la boîte montre cette police', () => {
    const w = monterToolbar({ fontFamily: FIRA })
    const select = w.find('select.ed-font__select')
    expect((select.element as HTMLSelectElement).value).toBe(FIRA)
    expect((select.element as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Fira Code')
  })

  it('dans l’éditeur : une police sur la sélection, rien quand les polices se mélangent ou qu’aucune ne s’applique', async () => {
    const { wrapper, vm, ed } = await monterEditeur(docTexte())
    // Alpha seul (positions 1–6) : Fira Code.
    ed.commands.setTextSelection({ from: 1, to: 6 })
    await settle()
    expect(vm.toolbarState.fontFamily).toBe(FIRA)
    // Tout le document : Fira + Headline + aucune → vide.
    ed.commands.setTextSelection({ from: 1, to: 19 })
    await settle()
    expect(vm.toolbarState.fontFamily).toBeNull()
    // Curseur dans « Gamma », sans police : vide.
    ed.commands.setTextSelection({ from: 15, to: 15 })
    await settle()
    expect(vm.toolbarState.fontFamily).toBeNull()
    wrapper.unmount()
  })
})
