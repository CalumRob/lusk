import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'

/**
 * #1682 — sur téléphone, une Figure sélectionnée au toucher ne doit pas piéger
 * l'auteur : toucher un paragraphe avant/après (ou une zone vide) doit poser un
 * curseur et quitter la sélection de la Figure. Le mécanisme #1589 ne doit plus
 * retirer le focus de l'éditeur (un blur programmatique empêche le toucher
 * suivant de poser un curseur sur mobile).
 */
import DocumentEditor from '../atelier/DocumentEditor.vue'
import { cellKey } from '../atelier/state'

const cell = { resource: 'ra', coordinates: {} }
const SPEC = {
  prereglage: 'barres', mark: 'bar',
  rows: { kind: 'level', level: 'commune' },
  encodings: { colour: { kind: 'source', par: 'territoire' } },
  display: { },
  texts: {},
  bars: {
    bars: [
      { segments: [{ cell, territory: { kind: 'fixed', type: 'region', id: '53' } }] },
      { segments: [{ cell, territory: { kind: 'fixed', type: 'commune', id: '35238' } }] },
    ],
    orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
  },
}
const textes = () => ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
  .map((type) => ({ type, attrs: { auto: true, textAlign: 'left' } }))
const figure = { type: 'figure', attrs: { spec: SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-t' }, content: textes() }
const avant = { type: 'paragraph', content: [{ type: 'text', text: 'Avant la figure' }] }
const apres = { type: 'paragraph', content: [{ type: 'text', text: 'Apres la figure' }] }

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 30))
}

async function monter(content: unknown[]) {
  const cohorte = {
    key: `${cellKey(cell)}|commune`, cell, level: 'commune',
    availability: { status: 'available' },
    values: [{ territory: '35238', type: 'commune', nom: 'Rennes', value: 10, status: 'measured', sources: [] }],
  }
  const cohorteRegion = {
    key: `${cellKey(cell)}|region`, cell, level: 'region',
    availability: { status: 'available' },
    values: [{ territory: '53', type: 'region', nom: 'Bretagne', value: 5, status: 'measured', sources: [] }],
  }
  const ctx = {
    reference: ref<any>([
      { territoire: '35238', nom: 'Rennes', type: 'commune', departement: '35', epci: '200000001', littoral_code: 'C', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville' },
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
  const wrapper = mount(Harness, { attachTo: document.body, global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor
  ed.view.focus()
  await settle()
  return { wrapper, vm, ed }
}

async function sansReentranceSelection(action: () => void) {
  const doc = document
  const original = doc.dispatchEvent
  const differe: Event[] = []
  doc.dispatchEvent = function (this: Document, event: Event) {
    if (event.type === 'selectionchange') { differe.push(event); return true }
    return original.call(this, event)
  } as typeof doc.dispatchEvent
  try { action() } finally { doc.dispatchEvent = original }
  await Promise.resolve()
  for (const evenement of differe) doc.dispatchEvent(evenement)
  await settle()
}

async function toucherTactile(locator: Element) {
  await sansReentranceSelection(() => {
    const init = { bubbles: true, cancelable: true, button: 0, pointerType: 'touch' }
    locator.dispatchEvent(new PointerEvent('pointerdown', init))
    locator.dispatchEvent(new PointerEvent('pointerup', init))
    locator.dispatchEvent(new PointerEvent('click', init))
  })
}

function selectionNative() {
  const sel = window.getSelection()
  return { rangeCount: sel?.rangeCount ?? 0, texte: sel?.toString() ?? '' }
}

async function toucherTexte(ed: any, noeud: Node, offset: number) {
  const dom = ed.view.dom as HTMLElement
  if (document.activeElement !== dom) dom.focus()
  const range = document.createRange()
  range.setStart(noeud, offset)
  range.collapse(true)
  const domSel = window.getSelection()!
  domSel.removeAllRanges()
  domSel.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
  await settle()
}

describe('une Figure sélectionnée au toucher ne bloque pas l\'édition autour (#1682)', () => {
  it("ne retire pas le focus de l'éditeur (un toucher hors Figure doit pouvoir poser un curseur)", async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)

    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect((ed.state.selection as NodeSelection).node.type.name).toBe('figure')
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })
    // #1682 : ne pas blur l'éditeur — sinon le toucher suivant sur mobile ne
    // place pas de curseur et la sélection ne se quitte pas.
    expect(document.activeElement).toBe(ed.view.dom)
    wrapper.unmount()
  })

  it('toucher un paragraphe après la Figure y pose un curseur (la sélection se quitte)', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    const para = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Apres la figure')!
    await toucherTexte(ed, para.element.firstChild as Text, 3)

    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.empty).toBe(true)
    expect(ed.state.selection.$from.parent.textContent).toBe('Apres la figure')
    expect(wrapper.find('[data-cahier-figure]').classes()).not.toContain('ProseMirror-selectednode')
    wrapper.unmount()
  })

  it('toucher un paragraphe avant la Figure y pose un curseur (la sélection se quitte)', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    const para = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Avant la figure')!
    await toucherTexte(ed, para.element.firstChild as Text, 2)

    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.empty).toBe(true)
    expect(ed.state.selection.$from.parent.textContent).toBe('Avant la figure')
    wrapper.unmount()
  })
})
