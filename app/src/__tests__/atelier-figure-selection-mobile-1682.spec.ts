import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'

/**
 * #1682 â€” sur tÃ©lÃ©phone, une Figure sÃ©lectionnÃ©e au toucher ne doit pas piÃ©ger
 * l'auteur : toucher un paragraphe avant/aprÃ¨s (ou une zone vide) doit poser un
 * curseur et quitter la sÃ©lection de la Figure.
 *
 * SymptÃ´me rÃ©el (mobile) : le mÃ©canisme #1589 floute l'Ã©diteur pour empÃªcher
 * qu'un toucher de bouton de boÃ®te Ã  outils recrÃ©e un caret dans la Figure.
 * Sans rÃ©cupÃ©ration, le toucher suivant hors Figure ne pose pas de curseur
 * (Ã©diteur floutÃ©) et la NodeSelection reste. Le plugin doit rÃ©cupÃ©rer ce
 * pointerdown hors Figure (focus + posAtCoords) tout en conservant la garde
 * #1589 (pas de caret natif dans la Figure).
 */
import DocumentEditor from '../atelier/DocumentEditor.vue'
import { domSelectionInsideFigure } from '../atelier/figureSelection'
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
  // happy-dom: posAtCoords renvoie une position incohÃ©rente (0,0) ; forcer le
  // repli posAtDOM pour les tests qui ne vÃ©rifient pas l'offset.
  ed.view.posAtCoords = () => null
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

/** Simule le toucher mobile sur un Ã©lÃ©ment (sans focus/caret fabriquÃ© Ã  la main). */
function pointerDownTactile(target: Element) {
  target.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, cancelable: true, button: 0, pointerType: 'touch', clientX: 10, clientY: 10,
  }))
}

describe('une Figure sÃ©lectionnÃ©e au toucher ne bloque pas l\'Ã©dition autour (#1682)', () => {
  it("un pointerdown tactile hors Figure pose un curseur et quitte la Figure (Ã©diteur floutÃ© par #1589)", async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    // Garde #1589 toujours active : l'Ã©diteur est floutÃ© (pas de caret fantÃ´me).
    expect(document.activeElement).not.toBe(ed.view.dom)
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })

    // Toucher le paragraphe aprÃ¨s : le plugin doit rÃ©cupÃ©rer le pointerdown et
    // placer un curseur, mÃªme si le navigateur ne le fait pas (Ã©diteur floutÃ©).
    const para = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Apres la figure')!
    pointerDownTactile(para.element)
    await settle()

    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.textContent).toBe('Apres la figure')
    expect(wrapper.find('[data-cahier-figure]').classes()).not.toContain('ProseMirror-selectednode')
    wrapper.unmount()
  })

  it('un pointerdown tactile sur un paragraphe avant la Figure place aussi un curseur', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    const para = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Avant la figure')!
    pointerDownTactile(para.element)
    await settle()

    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.textContent).toBe('Avant la figure')
    wrapper.unmount()
  })

  it('un pointerdown tactile sur la zone vide de l\'Ã©diteur quitte la sÃ©lection de la Figure', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    // Clic/toucher dans la zone vide du ProseMirror (hors nÅ“uds de texte).
    pointerDownTactile(ed.view.dom as HTMLElement)
    await settle()

    expect(ed.state.selection).not.toBeInstanceOf(NodeSelection)
    wrapper.unmount()
  })

  it('un pointerdown souris ne dÃ©clenche pas le sauvetage tactile (glisser/drag intact)', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    const para = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Apres la figure')!
    const ev = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', clientX: 10, clientY: 10 })
    para.element.dispatchEvent(ev)
    await settle()

    // Pas de sauvetage pour la souris : sÃ©lection Figure inchangÃ©e, dÃ©faut non bloquÃ©.
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect(ev.defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  it('pose le curseur au point touchÃ© (coords), pas au dÃ©but du paragraphe', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    // Milieu du paragraphe "Apres la figure" (15 chars) => offset 8.
    let paraPos = -1
    ed.state.doc.descendants((n: any, p: number) => {
      if (n.type.name === 'paragraph' && n.textContent === 'Apres la figure') paraPos = p
    })
    const milieu = paraPos + 1 + 8
    const original = ed.view.posAtCoords.bind(ed.view)
    ed.view.posAtCoords = () => ({ pos: milieu, inside: -1 })

    const para = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Apres la figure')!
    pointerDownTactile(para.element)
    await settle()

    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.textContent).toBe('Apres la figure')
    expect(ed.state.selection.$from.parentOffset).toBe(8)

    ed.view.posAtCoords = original
    wrapper.unmount()
  })

  it('repli de bornes : range dans / traversant / hors Figure sans intersectsNode', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    const original = (Range.prototype as any).intersectsNode
    try {
      delete (Range.prototype as any).intersectsNode
      const titre = wrapper.find('[data-figure-text="figureTitle"]').element.firstChild as Text
      const paraAvant = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Avant la figure')!.element.firstChild as Text
      const paraApres = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Apres la figure')!.element.firstChild as Text

      const viewLike = { state: ed.state, nodeDOM: () => null, dom: ed.view.dom as HTMLElement }

      const r1 = document.createRange(); r1.setStart(titre, 0); r1.collapse(true)
      const sel1 = { rangeCount: 1, anchorNode: titre, focusNode: titre, getRangeAt: () => r1 } as unknown as Selection
      expect(domSelectionInsideFigure(viewLike as any, sel1)).toBe(true)

      const r2 = document.createRange(); r2.setStart(paraAvant, 0); r2.setEnd(paraApres, 1)
      const sel2 = { rangeCount: 1, anchorNode: paraAvant, focusNode: paraApres, getRangeAt: () => r2 } as unknown as Selection
      expect(domSelectionInsideFigure(viewLike as any, sel2)).toBe(true)

      const r3 = document.createRange(); r3.setStart(paraAvant, 0); r3.setEnd(paraAvant, 5)
      const sel3 = { rangeCount: 1, anchorNode: paraAvant, focusNode: paraAvant, getRangeAt: () => r3 } as unknown as Selection
      expect(domSelectionInsideFigure(viewLike as any, sel3)).toBe(false)
    } finally {
      if (original === undefined) delete (Range.prototype as any).intersectsNode
      else (Range.prototype as any).intersectsNode = original
      wrapper.unmount()
    }
  })
})