import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'

/**
 * #1682 — sur téléphone, une Figure sélectionnée au toucher ne doit pas piéger
 * l'auteur : toucher un paragraphe avant/après (ou une zone vide) doit poser un
 * curseur et quitter la sélection de la Figure.
 *
 * Symptôme réel (mobile) : le mécanisme #1589 floute l'éditeur pour empêcher
 * qu'un toucher de bouton de boîte à outils recrée un caret dans la Figure.
 * Sans récupération, le toucher suivant hors Figure ne pose pas de curseur
 * (éditeur flouté) et la NodeSelection reste. Le plugin doit récupérer ce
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
  // happy-dom: posAtCoords renvoie une position incohérente (0,0) ; forcer le
  // repli posAtDOM pour les tests qui ne vérifient pas l'offset.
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

/** Simule le toucher mobile sur un élément (sans focus/caret fabriqué à la main). */
function pointerDownTactile(target: Element) {
  target.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, cancelable: true, button: 0, pointerType: 'touch', clientX: 10, clientY: 10,
  }))
}

describe('une Figure sélectionnée au toucher ne bloque pas l\'édition autour (#1682)', () => {
  it("un pointerdown tactile hors Figure pose un curseur et quitte la Figure (éditeur flouté par #1589)", async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    // Garde #1589 toujours active : l'éditeur est flouté (pas de caret fantôme).
    expect(document.activeElement).not.toBe(ed.view.dom)
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })

    // Toucher le paragraphe après : le plugin doit récupérer le pointerdown et
    // placer un curseur, même si le navigateur ne le fait pas (éditeur flouté).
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

  it('un pointerdown tactile sur la zone vide de l\'éditeur quitte la sélection de la Figure', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    // Clic/toucher dans la zone vide du ProseMirror (hors nœuds de texte).
    pointerDownTactile(ed.view.dom as HTMLElement)
    await settle()

    expect(ed.state.selection).not.toBeInstanceOf(NodeSelection)
    wrapper.unmount()
  })

  it('un pointerdown souris ne déclenche pas le sauvetage tactile (glisser/drag intact)', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    const para = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Apres la figure')!
    const ev = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', clientX: 10, clientY: 10 })
    para.element.dispatchEvent(ev)
    await settle()

    // Pas de sauvetage pour la souris : sélection Figure inchangée, défaut non bloqué.
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect(ev.defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  it('pose le curseur au point touché (coords), pas au début du paragraphe', async () => {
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

  it('repli de bornes : range dans / traversant / avant / après / bord sans intersectsNode', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    const original = (Range.prototype as any).intersectsNode
    try {
      ;(Range.prototype as any).intersectsNode = undefined
      const figureEl = wrapper.find('[data-cahier-figure]').element
      const titre = wrapper.find('[data-figure-text="figureTitle"]').element.firstChild as Text
      const paraAvant = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Avant la figure')!.element.firstChild as Text
      const paraApres = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Apres la figure')!.element.firstChild as Text
      // Force le repli compareBoundaryPoints (pas de contains() sur le nodeDOM factice).
      const viewLike = { state: ed.state, nodeDOM: () => ({ nodeType: 1 }), dom: ed.view.dom as HTMLElement }
      const mk = (s: Node, so: number, e: Node, eo: number) => {
        const r = document.createRange(); r.setStart(s, so); r.setEnd(e, eo)
        return { rangeCount: 1, anchorNode: s, focusNode: e, getRangeAt: () => r } as unknown as Selection
      }

      // Range entièrement dans la Figure.
      expect(domSelectionInsideFigure(viewLike as any, mk(titre, 0, titre, 0))).toBe(true)
      // Range qui traverse la Figure.
      expect(domSelectionInsideFigure(viewLike as any, mk(paraAvant, 1, paraApres, 2))).toBe(true)
      // Range entièrement avant la Figure.
      expect(domSelectionInsideFigure(viewLike as any, mk(paraAvant, 0, paraAvant, 3))).toBe(false)
      // Range entièrement après la Figure.
      expect(domSelectionInsideFigure(viewLike as any, mk(paraApres, 0, paraApres, 3))).toBe(false)
      // Bord touchant (fin du range == début de la Figure) : overlap.
      const fr = document.createRange(); fr.selectNodeContents(figureEl)
      const touch = document.createRange(); touch.setStart(paraAvant, 0); touch.setEnd(fr.startContainer, fr.startOffset)
      expect(domSelectionInsideFigure(viewLike as any, { rangeCount: 1, anchorNode: paraAvant, focusNode: fr.startContainer, getRangeAt: () => touch } as unknown as Selection)).toBe(true)
    } finally {
      ;(Range.prototype as any).intersectsNode = original
      wrapper.unmount()
    }
  })
})
