/**
 * Sélection tactile d'une Figure (#1589) : sur un téléphone, toucher le
 * graphique pose une NodeSelection sur la Figure (boîte à outils « Figure »),
 * mais ProseMirror traduit cette sélection en plage DOM native couvrant les
 * textes de la Figure (titre, légende, source). Le navigateur mobile garde
 * alors cette plage et l'étend au toucher suivant.
 *
 * Un seul mécanisme, possédé par l'éditeur : la transaction qui sélectionne la
 * Figure depuis un pointeur tactile porte ce marqueur ; tant que cette même
 * NodeSelection demeure, aucune plage DOM native n'est laissée (et une
 * transaction ultérieure — une option qui re-sélectionne la Figure — ne la
 * restaure pas). Dès que la sélection quitte la Figure (curseur dans un
 * paragraphe ou dans le titre), le mécanisme se tait : le curseur natif reste.
 */
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorState } from '@tiptap/pm/state'

export const META_SELECTION_FIGURE_TACTILE = 'cahierFigureSelectionTactile'

function estSelectionFigure(state: EditorState): boolean {
  const sel = state.selection
  return sel instanceof NodeSelection && sel.node.type.name === 'figure'
}

const figureSelectionTactileKey = new PluginKey<boolean>('cahierFigureSelectionTactile')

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
      return {
        update() {
          if (!figureSelectionTactileKey.getState(view.state) || !estSelectionFigure(view.state)) return
          const selectionDom = view.dom.ownerDocument.getSelection?.()
          if (!selectionDom || selectionDom.rangeCount === 0) return
          selectionDom.removeAllRanges()
          // Un éditeur focalisé sans plage native : au toucher suivant d'un
          // bouton de la boîte à outils, le navigateur recréerait un caret au
          // début de son premier texte (le titre de la Figure). On rend donc
          // la main au navigateur ; toucher un texte redonne le focus.
          if (view.hasFocus?.()) view.dom.blur()
        },
      }
    },
  })
}
