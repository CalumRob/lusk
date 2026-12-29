import type { Editor, JSONContent } from '@tiptap/core'
import type { Slice } from '@tiptap/pm/model'

/** Slice ProseMirror -> JSON de fragments. */
export function fragmentJson(slice: Slice): JSONContent[] {
  const json: JSONContent[] = slice.content.toJSON()
  return json
}

/**
 * La sélection touche-t-elle déjà un Choix — curseur DANS une Branche (ancêtres
 * des deux extrémités) ou plage contenant un Choix à n’importe quelle
 * profondeur ? C’est LE garde d’imbrication des commandes ci-dessous (#1632
 * revue item 4) : un seul endroit, que l’action vienne de la boîte à outils ou
 * d’un appel direct. Le plugin `cahierChoixGuard` du schéma reste le filet
 * pour paste/glisser/transactions programmées.
 *
 * Parité validateur ⇔ schéma (H1b) : une cellule de tableau vaut le même
 * refus — le validateur n’admet aucun Choix en cellule, un Choix inséré ou
 * « mis sous condition » curseur en cellule serait perdu à la sauvegarde.
 */
function selectionToucheChoix(editor: Editor): boolean {
  const { $from, $to, from, to, empty } = editor.state.selection
  const ancetreInterdit = (pos: typeof $from): boolean => {
    for (let d = pos.depth; d > 0; d -= 1) {
      const nom = pos.node(d).type.name
      if (nom === 'choix' || nom === 'tableCell' || nom === 'tableHeader') return true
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

/** Insere un Choix au curseur. No-op si la sélection est dans un Choix/une cellule, ou contient un Choix. */
export function insererChoix(editor: Editor, noeud: JSONContent): void {
  if (selectionToucheChoix(editor)) return
  editor.chain().focus().insertContent(noeud).run()
}

/**
 * Remplace la selection (ou insere au curseur) par un Choix dont la premiere
 * branche porte le contenu selectionne. No-op si la selection est dans un
 * Choix/une cellule ou contient (à toute profondeur) un Choix — pas d’imbrication.
 */
export function mettreSelectionSousCondition(
  editor: Editor,
  noeudPourContenu: (contenu: JSONContent[]) => JSONContent,
): void {
  if (selectionToucheChoix(editor)) return
  const { from, to, empty } = editor.state.selection
  const json: JSONContent[] = empty ? [{ type: 'paragraph' }] : fragmentJson(editor.state.doc.slice(from, to))
  const contenu = json.length > 0 ? json : [{ type: 'paragraph' }]
  const noeud = noeudPourContenu(contenu)
  if (empty) editor.chain().focus().insertContent(noeud).run()
  else editor.chain().focus().insertContentAt({ from, to }, noeud).run()
}
