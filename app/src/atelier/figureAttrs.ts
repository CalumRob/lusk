/**
 * Écriture partagée des attributs d'une Figure (#1369, revue deux axes) :
 * l'unique chemin d'écriture des options de Figure — boîte à outils
 * (DocumentEditor) et édition dans le nœud (FigureNodeView) passent par ici.
 */
import type { Editor } from '@tiptap/core'
import { NodeSelection, type Transaction } from '@tiptap/pm/state'

/**
 * Pose les attributs du nœud racine (liste des Conditions, Règle de Page)
 * dans la transaction en cours (#1654 revue) : `setDocAttribute` de ProseMirror,
 * le changement voyage dans le pas d'annulation de la transaction.
 */
export function remplacerAttributsDoc(tr: Transaction, attrs: Record<string, unknown>): Transaction {
  for (const [cle, valeur] of Object.entries(attrs)) tr.setDocAttribute(cle, valeur)
  return tr
}

import { META_FIGURE_AUTO_SUPPRESS } from './editorSchema'

/**
 * Changes a figure's own attributes (spec, width, display…). `setNodeMarkup` spans the
 * whole figure, its text nodes included; without the marker, the auto-text extension
 * would read it as an author edit and freeze every text (`auto: false`).
 */
export function setFigureAttrs(
  ed: Editor,
  pos: number,
  attrs: Record<string, unknown>,
  docAttrs?: { conditions?: unknown; regle?: string | null },
): void {
  let tr = ed.state.tr.setNodeMarkup(pos, undefined, attrs)
  // Même transaction (#1654 revue) : la liste des Conditions portée par le
  // nœud racine change dans le même pas d'annulation que la Figure.
  if (docAttrs) {
    tr = remplacerAttributsDoc(tr, docAttrs)
  }
  tr.setMeta(META_FIGURE_AUTO_SUPPRESS, true)
  // `setNodeMarkup` replaces the node, so ProseMirror drops a NodeSelection of
  // it (the step deletes the position it pointed at). The Figure and its
  // toolbox group must stay selected after any option, wherever it sits.
  tr.setSelection(NodeSelection.create(tr.doc, pos))
  ed.view.dispatch(tr)
}
