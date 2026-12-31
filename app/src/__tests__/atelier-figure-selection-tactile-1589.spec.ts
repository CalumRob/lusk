import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'

/**
 * #1589 — sur un téléphone, toucher le graphique d'une Figure la sélectionne
 * pour la boîte à outils, mais ne doit laisser aucune sélection de texte
 * native sur ses textes (titre, légende, source). Sans cela, le navigateur
 * mobile garde une plage native sur la Figure et l'étend au toucher suivant.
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
const apres = { type: 'paragraph', content: [{ type: 'text', text: 'Après la figure' }] }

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
  const positions = () => {
    let figurePos = -1
    let paragrapheApres = -1
    ed.state.doc.descendants((n: any, p: number) => {
      if (n.type.name === 'figure') figurePos = p
      if (n.type.name === 'paragraph' && n.textContent === 'Après la figure') paragrapheApres = p
    })
    return { figurePos, paragrapheApres }
  }
  return { wrapper, vm, ed, positions }
}

/**
 * happy-dom diffuse `selectionchange` de façon SYNCHRONE dans
 * `Selection.addRange` / `setBaseAndExtent`, là où un navigateur le diffuse
 * dans une tâche ultérieure. Le DOMObserver de ProseMirror relirait donc la
 * plage qu'il vient d'écrire au milieu de la même transaction (réentrance que
 * Chromium n'a pas). On diffère l'évènement à la fin du tour, comme le
 * navigateur, puis on le rejoue.
 */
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

/** Tactile pointerdown (sans caret fabriqué à la main) — le plugin doit récupérer. */
function pointerDownTactile(target: Element) {
  target.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, cancelable: true, button: 0, pointerType: 'touch', clientX: 0, clientY: 0,
  }))
}

describe('toucher le graphique d’une Figure ne laisse aucune sélection de texte native (#1589)', () => {
  it('toucher le graphique sélectionne la Figure sans sélection native sur ses textes', async () => {
    const { wrapper, vm, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)

    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect((ed.state.selection as NodeSelection).node.type.name).toBe('figure')
    expect(vm.toolbarState.isFigure).toBe(true)
    expect(wrapper.find('[data-cahier-figure]').classes()).toContain('ProseMirror-selectednode')
    // Aucune plage native sur le titre / la légende / la source de la Figure.
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })
    // Garde #1589 : l'éditeur cède le focus pour qu'un toucher d'un bouton de
    // la boîte à outils ne recrée pas un caret dans le premier texte de la Figure.
    // (#1682 : le toucher hors Figure est récupéré par le plugin via posAtCoords.)
    expect(document.activeElement).not.toBe(ed.view.dom)

    // Une transaction suivante qui garde la Figure sélectionnée (option de la
    // boîte à outils) ne restaure pas la plage native sur ses textes.
    await sansReentranceSelection(() => vm.toolbarActions.setFigureTextElement('figureLegend', false))
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect((ed.state.selection as NodeSelection).node.type.name).toBe('figure')
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })
    // Même refocalisé, une option ne laisse pas revenir la plage native.
    ;(ed.view.dom as HTMLElement).focus()
    await sansReentranceSelection(() => vm.toolbarActions.setFigureTextElement('figureLegend', true))
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })
    wrapper.unmount()
  })

  it('toucher un paragraphe après le graphique y pose un curseur normal et quitte la Figure', async () => {
    const { wrapper, vm, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(vm.toolbarState.isFigure).toBe(true)
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })

    // Toucher hors Figure alors que l'éditeur est flouté (#1589) : le plugin
    // récupère le pointerdown et pose un curseur (#1682).
    const para = wrapper.findAll('.ProseMirror p').find((p) => p.text() === 'Après la figure')!
    pointerDownTactile(para.element)
    await settle()

    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.textContent).toBe('Après la figure')
    expect(vm.toolbarState.isFigure).toBe(false)
    wrapper.unmount()
  })

  it('toucher le titre de la Figure y pose le curseur (pas de plage étendue)', async () => {
    const { wrapper, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })

    const titre = wrapper.find('[data-figure-text="figureTitle"]').element
    pointerDownTactile(titre)
    await settle()

    expect(ed.state.selection).toBeInstanceOf(TextSelection)
    expect(ed.state.selection.$from.parent.type.name).toBe('figureTitle')
    wrapper.unmount()
  })

  it("un caret natif recréé dans la Figure (toucher d'un bouton de la boîte à outils) ne la désélectionne pas", async () => {
    const { wrapper, vm, ed } = await monter([avant, figure, apres])
    const barre = wrapper.find('[data-barre="0"]').element as HTMLElement
    await toucherTactile(barre)
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })

    // Le navigateur recrée un caret au début du premier texte de la Figure
    // (titre) quand l'utilisateur touche un bouton de la boîte à outils alors
    // que l'éditeur est focalisé sans plage native.
    const titre = wrapper.find('[data-figure-text="figureTitle"]').element
    const texteTitre = titre.firstChild as Text
    await sansReentranceSelection(() => {
      const range = document.createRange()
      range.setStart(texteTitre, 0)
      range.collapse(true)
      window.getSelection()!.removeAllRanges()
      window.getSelection()!.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
    })

    expect(ed.state.selection).toBeInstanceOf(NodeSelection)
    expect((ed.state.selection as NodeSelection).node.type.name).toBe('figure')
    expect(vm.toolbarState.isFigure).toBe(true)
    expect(selectionNative()).toEqual({ rangeCount: 0, texte: '' })
    wrapper.unmount()
  })
})
