/**
 * Sélection tactile d'une Figure (#1589, #1682) : sur un téléphone, toucher le
 * graphique pose une NodeSelection sur la Figure (boîte à outils « Figure »),
 * mais ProseMirror traduit cette sélection en plage DOM native couvrant les
 * textes de la Figure (titre, légende, source). Le navigateur mobile garde
 * alors cette plage et l'étend au toucher suivant.
 *
 * Un seul mécanisme, possédé par l'éditeur : la transaction qui sélectionne la
 * Figure depuis un pointeur tactile porte ce marqueur ; tant que cette même
 * NodeSelection demeure, aucune plage DOM native tombant dans la Figure n'est
 * laissée (et une transaction ultérieure — une option qui re-sélectionne la
 * Figure — ne la restaure pas). Dès que la sélection quitte la Figure (curseur
 * dans un paragraphe ou dans le titre), le mécanisme se tait : le curseur natif
 * reste.
 *
 * #1682 / garde #1589 : l'éditeur est flouté (pas de caret fantôme dans la
 * Figure quand l'auteur touche un bouton de la boîte à outils), mais un
 * pointerdown tactile/pen hors Figure est récupéré explicitement (focus +
 * posAtCoords, repli posAtDOM) pour que le premier toucher pose un curseur.
 */
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import type { EditorState } from '@tiptap/pm/state'

export const META_SELECTION_FIGURE_TACTILE = 'cahierFigureSelectionTactile'

function estSelectionFigure(state: EditorState): boolean {
  const sel = state.selection
  return sel instanceof NodeSelection && sel.node.type.name === 'figure'
}

const figureSelectionTactileKey = new PluginKey<boolean>('cahierFigureSelectionTactile')

export function domSelectionInsideFigure(view: { state: EditorState; nodeDOM: (pos: number) => unknown; dom: HTMLElement }, selectionDom: Selection): boolean {
  const sel = view.state.selection
  if (!(sel instanceof NodeSelection)) return false
  const figureDom = view.nodeDOM(sel.from)
  const figureEl = figureDom instanceof Node
    ? figureDom
    : view.dom.querySelector('.ProseMirror-selectednode[data-cahier-figure]')
  if (!(figureEl instanceof Node)) return false
  const anchor = selectionDom.anchorNode
  const focus = selectionDom.focusNode
  if ((anchor && figureEl.contains(anchor)) || (focus && figureEl.contains(focus))) return true
  if (selectionDom.rangeCount === 0) return false
  const range = selectionDom.getRangeAt(0)
  try {
    if (typeof (range as Range & { intersectsNode?: (n: Node) => boolean }).intersectsNode === 'function') {
      return range.intersectsNode(figureEl)
    }
  } catch {
    // repli sur la comparaison de bornes
  }
  try {
    const figureRange = (view.dom.ownerDocument as Document).createRange()
    figureRange.selectNodeContents(figureEl)
    const END_TO_START = typeof Range !== 'undefined' ? Range.END_TO_START : 3
    const START_TO_END = typeof Range !== 'undefined' ? Range.START_TO_END : 1
    // END_TO_START compare le début du range à la fin de la figure (<= 0 => avant/au bord).
    // START_TO_END compare la fin du range au début de la figure (>= 0 => après/au bord).
    const rangeStartsBeforeFigureEnd = range.compareBoundaryPoints(END_TO_START, figureRange) <= 0
    const rangeEndsAfterFigureStart = range.compareBoundaryPoints(START_TO_END, figureRange) >= 0
    return rangeStartsBeforeFigureEnd && rangeEndsAfterFigureStart
  } catch {
    return false
  }
}

function tactileFigureActif(view: { state: EditorState }): boolean {
  return Boolean(figureSelectionTactileKey.getState(view.state)) && estSelectionFigure(view.state)
}

export function figureSelectionTactilePlugin(): Plugin<boolean> {
  return new Plugin<boolean>({
    key: figureSelectionTactileKey,
    state: {
      init: () => false,
      apply(tr, precedent, ancien, nouveau) {
        if (!estSelectionFigure(nouveau)) return false
        if (tr.getMeta(META_SELECTION_FIGURE_TACTILE)) return true
        // `setFigureAttrs` re-sélectionne la Figure sans changer la sélection :
        // le mode « sans plage native » qui la protège survit à l'option.
        return precedent && estSelectionFigure(ancien)
      },
    },
    view(view) {
      const retirerPlageNativeFigure = () => {
        if (!tactileFigureActif(view)) return
        const selectionDom = view.dom.ownerDocument.getSelection?.()
        if (!selectionDom || selectionDom.rangeCount === 0) return
        if (domSelectionInsideFigure(view, selectionDom)) selectionDom.removeAllRanges()
      }

      const onSelectionChange = () => {
        retirerPlageNativeFigure()
      }

      const onPointerDown = (event: PointerEvent) => {
        if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
        if (!tactileFigureActif(view)) return
        const target = event.target
        const el = target instanceof Element ? target : (target instanceof Node ? target.parentElement : null)
        const sel = view.state.selection
        if (!(sel instanceof NodeSelection)) return
        const figureDom = view.nodeDOM(sel.from)
        const inFigure = !!(el && figureDom instanceof Node && figureDom.contains(el))
        // Un toucher sur la zone graphique de la Figure la (re)sélectionne :
        // laisser FigureNodeView gérer. Un toucher sur le texte de la Figure
        // (titre/légende/source/axe) ou hors Figure doit placer un curseur.
        if (inFigure && !el?.closest('.cahier-figure-texts') && !el?.closest('[data-nom-barre], [data-nom-groupe], [data-edition-nom-boite]')) return
        // Toucher hors de la Figure (ou sur ses textes) pendant une sélection
        // tactile : le blur de protection (#1589) a retiré le focus ; on repose
        // un curseur au point touché (coords d'abord, repli DOM si coords nulles).
        const coords = { left: event.clientX, top: event.clientY }
        let pos: number | null = view.posAtCoords(coords)?.pos ?? null
        if (pos == null && el) {
          try { pos = view.posAtDOM(el, 0) } catch { pos = null }
        }
        if (pos == null) return
        event.preventDefault()
        view.focus()
        const $pos = view.state.doc.resolve(Math.min(pos, view.state.doc.content.size))
        const tr = view.state.tr.setSelection(TextSelection.near($pos)).scrollIntoView()
        view.dispatch(tr)
      }

      view.dom.ownerDocument.addEventListener('selectionchange', onSelectionChange)
      view.dom.addEventListener('pointerdown', onPointerDown)

      return {
        update() {
          if (!tactileFigureActif(view)) return
          retirerPlageNativeFigure()
          // Garde #1589 : sans blur, un toucher sur un bouton de la boîte à outils
          // peut recréer un caret au début du premier texte de la Figure.
          if (view.hasFocus?.()) view.dom.blur()
        },
        destroy() {
          view.dom.ownerDocument.removeEventListener('selectionchange', onSelectionChange)
          view.dom.removeEventListener('pointerdown', onPointerDown)
        },
      }
    },
  })
}
