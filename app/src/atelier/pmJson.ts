import type { Editor, JSONContent } from '@tiptap/core'
import type { Slice } from '@tiptap/pm/model'

/** Slice ProseMirror -> JSON de fragments. */
export function fragmentJson(slice: Slice): JSONContent[] {
  const json: JSONContent[] = slice.content.toJSON()
  return json
}

/** Noeud ProseMirror -> JSON. */
export function noeudJson(node: { toJSON(): JSONContent }): JSONContent {
  return node.toJSON()
}

/** Insere un Choix au curseur. */
export function insererChoix(editor: Editor, noeud: JSONContent): void {
  editor.chain().focus().insertContent(noeud).run()
}

/**
 * Remplace la selection (ou insere au curseur) par un Choix dont la premiere
 * branche porte le contenu selectionne. No-op si la selection contient deja
 * un Choix (pas d'imbrication).
 */
export function mettreSelectionSousCondition(
  editor: Editor,
  noeudPourContenu: (contenu: JSONContent[]) => JSONContent,
): void {
  const { from, to, empty } = editor.state.selection
  const json: JSONContent[] = empty ? [{ type: 'paragraph' }] : fragmentJson(editor.state.doc.slice(from, to))
  const contenu = json.length > 0 ? json : [{ type: 'paragraph' }]
  if (contenu.some((n) => n && n.type === 'choix')) return
  const noeud = noeudPourContenu(contenu)
  if (empty) editor.chain().focus().insertContent(noeud).run()
  else editor.chain().focus().insertContentAt({ from, to }, noeud).run()
}
