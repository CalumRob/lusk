/**
 * Écriture partagée des attributs d'une Figure (#1369, revue deux axes) :
 * l'unique chemin d'écriture des options de Figure — boîte à outils
 * (DocumentEditor) et édition dans le nœud (FigureNodeView) passent par ici.
 */
import type { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'

import { META_FIGURE_AUTO_SUPPRESS } from './editorSchema'

/**
 * Changes a figure's own attributes (spec, width, display…). `setNodeMarkup` spans the
 * whole figure, its text nodes included; without the marker, the auto-text extension
 * would read it as an author edit and freeze every text (`auto: false`).
 */
export function setFigureAttrs(ed: Editor, pos: number, attrs: Record<string, unknown>): void {
  const tr = ed.state.tr.setNodeMarkup(pos, undefined, attrs)
  tr.setMeta(META_FIGURE_AUTO_SUPPRESS, true)
  // `setNodeMarkup` replaces the node, so ProseMirror drops a NodeSelection of
  // it (the step deletes the position it pointed at). The Figure and its
  // toolbox group must stay selected after any option, wherever it sits.
  tr.setSelection(NodeSelection.create(tr.doc, pos))
  ed.view.dispatch(tr)
}
