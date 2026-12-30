import type { Editor } from '@tiptap/core'
import type { JSONContent } from '@tiptap/core'
import type { Slice } from '@tiptap/pm/model'

import type { CahierNode } from '@/cahier/document'

/** Slice ProseMirror -> JSON de fragments. */
export function fragmentJson(slice: Slice): CahierNode[] {
  return slice.content.toJSON() as CahierNode[]
}

/**
 * La sélection touche-t-elle déjà un Choix — curseur DANS une Branche
 * (ancêtres des deux extrémités) ou plage contenant un Choix à n’importe
 * quelle profondeur ? C’est LE garde d’imbrication des commandes ci-dessous
 * (#1657, reprise de #1632) : un seul endroit, que l’action vienne de la
 * boîte à outils ou d’un appel direct. Le plugin `cahierChoixGuard` du
 * schéma reste le filet pour paste/glisser/transactions programmées.
 *
 * Parité validateur ⇔ schéma : une cellule de tableau vaut le même refus —
 * le validateur n’admet aucun Choix en cellule, un Choix inséré ou « mis
 * sous condition » curseur en cellule serait perdu à la sauvegarde.
 */
export function selectionToucheChoix(editor: Editor): boolean {
  const { $from, $to, from, to, empty } = editor.state.selection
  const ancetreInterdit = (pos: typeof $from): boolean => {
    for (let d = pos.depth; d > 0; d -= 1) {
      const nom = pos.node(d).type.name
      if (nom === 'choix' || nom === 'branche' || nom === 'tableCell' || nom === 'tableHeader') return true
    }
    return false
  }
  if (ancetreInterdit($from) || ancetreInterdit($to)) return true
  if (empty) return false
  let trouve = false
  editor.state.doc.slice(from, to).content.descendants((node) => {
    if (node.type.name === 'choix') { trouve = true; return false }
    return true
  })
  return trouve
}

/** Insère un Choix au curseur. No-op si la sélection est dans un Choix/une cellule, ou contient un Choix. */
export function insererChoix(editor: Editor, noeud: CahierNode): void {
  if (selectionToucheChoix(editor)) return
  editor.chain().focus().insertContent(noeud as JSONContent).run()
}

/**
 * Remplace la sélection (ou insère au curseur) par un Choix dont la première
 * branche porte le contenu sélectionné. No-op si la sélection est dans un
 * Choix/une cellule ou contient (à toute profondeur) un Choix — pas
 * d’imbrication. Une sélection de texte seul (fragment inline) est portée
 * par un paragraphe neuf : une Branche tient des blocs, jamais de l’inline.
 */
export function mettreSelectionSousCondition(
  editor: Editor,
  noeudPourContenu: (contenu: CahierNode[]) => CahierNode,
): void {
  if (selectionToucheChoix(editor)) return
  const { from, to, empty } = editor.state.selection
  let contenu: CahierNode[] = empty ? [{ type: 'paragraph' }] : fragmentJson(editor.state.doc.slice(from, to))
  if (!contenu.length) contenu = [{ type: 'paragraph' }]
  const INLINE = new Set(['text', 'hardBreak'])
  if (contenu.every((n) => INLINE.has(n.type))) {
    contenu = [{ type: 'paragraph', content: contenu }]
  }
  const noeud = noeudPourContenu(contenu) as JSONContent
  if (empty) editor.chain().focus().insertContent(noeud).run()
  else editor.chain().focus().insertContentAt({ from, to }, noeud).run()
}
