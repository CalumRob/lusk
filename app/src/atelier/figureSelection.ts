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
 * reste. On ne retire jamais le focus de l'éditeur : un blur programmatique
 * empêche le toucher suivant hors Figure de poser un curseur sur mobile (#1682).
 */
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorState } from '@tiptap/pm/state'

export const META_SELECTION_FIGURE_TACTILE = 'cahierFigureSelectionTactile'

function estSelectionFigure(state: EditorState): boolean {
  const sel = state.selection
  return sel instanceof NodeSelection && sel.node.type.name === 'figure'
}

const figureSelectionTactileKey = new PluginKey<boolean>('cahierFigureSelectionTactile')

function domSelectionInsideFigure(view: { state: EditorState; nodeDOM: (pos: number) => unknown; dom: HTMLElement }, selectionDom: Selection): boolean {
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
  try {
    const range = selectionDom.getRangeAt(0)
    return range.intersectsNode(figureEl as Node)
  } catch {
    // happy-dom peut ne pas exposer intersectsNode : le test d'ancrage suffit.
    return false
  }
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
        if (!figureSelectionTactileKey.getState(view.state) || !estSelectionFigure(view.state)) return
        const selectionDom = view.dom.ownerDocument.getSelection?.()
        if (!selectionDom || selectionDom.rangeCount === 0) return
        if (domSelectionInsideFigure(view, selectionDom)) selectionDom.removeAllRanges()
      }
      view.dom.ownerDocument.addEventListener('selectionchange', retirerPlageNativeFigure)
      return {
        update() {
          retirerPlageNativeFigure()
        },
        destroy() {
          view.dom.ownerDocument.removeEventListener('selectionchange', retirerPlageNativeFigure)
        },
      }
    },
  })
}
