/**
 * Écriture partagée des attributs d'une Figure (#1369, revue deux axes) :
 * l'unique chemin d'écriture des options de Figure — boîte à outils
 * (DocumentEditor) et édition dans le nœud (FigureNodeView) passent par ici.
 */
import type { Editor, JSONContent } from '@tiptap/core'
import { NodeSelection, type Transaction } from '@tiptap/pm/state'

import { verifierListeStockable, type ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import { META_FIGURE_AUTO_SUPPRESS } from './editorSchema'

/**
 * Pose les attributs du nœud racine (liste des Conditions, Règles de Page
 * et de Modèle) dans la transaction en cours (#1654 revue, #1655) :
 * `setDocAttribute` de ProseMirror, le changement voyage dans le pas
 * d'annulation de la transaction.
 */
export function remplacerAttributsDoc(
  tr: Transaction,
  attrs: { conditions?: ListeConditionsCahier | null; regle?: string | null; regleModele?: string | null },
): Transaction {
  // La couture d'écriture unique de la liste de session (insertion, édition, panneau) :
  // une Condition sans borne ne s'y écrit jamais (#1654, round 5).
  if (attrs.conditions) verifierListeStockable(attrs.conditions)
  for (const [cle, valeur] of Object.entries(attrs)) tr.setDocAttribute(cle, valeur)
  return tr
}

/**
 * Le JSON sous sa forme STOCKÉE : sans l'attribut de presse-papiers
 * `conditionsRef` (#1654), en copie. Les attributs d'un JSON d'éditeur sont
 * ceux, vivants, des nœuds ProseMirror — ils ne se mutent jamais.
 */
export function sansConditionsRef(noeud: JSONContent): JSONContent {
  const copie: JSONContent = { ...noeud }
  if (noeud.attrs && 'conditionsRef' in noeud.attrs) {
    const { conditionsRef: _retire, ...autres } = noeud.attrs
    void _retire
    copie.attrs = autres
  }
  if (noeud.content) copie.content = noeud.content.map(sansConditionsRef)
  return copie
}

/**
 * Changes a figure's own attributes (spec, width, display…). `setNodeMarkup` spans the
 * whole figure, its text nodes included; without the marker, the auto-text extension
 * would read it as an author edit and freeze every text (`auto: false`).
 */
export function setFigureAttrs(
  ed: Editor,
  pos: number,
  attrs: Record<string, unknown>,
  docAttrs?: { conditions?: ListeConditionsCahier | null; regle?: string | null; regleModele?: string | null },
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
