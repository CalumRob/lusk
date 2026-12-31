import type { Editor } from '@tiptap/core'
import type { JSONContent } from '@tiptap/core'
import type { ResolvedPos, Slice } from '@tiptap/pm/model'

import { choixPeutVivreIci, type CahierNode } from '@/cahier/document'

/**
 * Méta de la transaction qui crée le paragraphe d'accueil d'une Branche
 * vide (#1657 revue r4) : hors historique côté ChoixNodeView, sans émission
 * côté DocumentEditor — un clic d'onglet sans frappe n'édite rien.
 */
export const META_BRANCHE_ACCUEIL_VIDE = 'cahierBrancheAccueilVide'

/** Slice ProseMirror -> JSON de fragments. */
export function fragmentJson(slice: Slice): CahierNode[] {
  return slice.content.toJSON()
}

/** Un nœud du document stocké en JSON d'éditeur (même forme, typée pour Tiptap). */
function enJsonContent(noeud: CahierNode): JSONContent {
  return JSON.parse(JSON.stringify(noeud))
}

/**
 * Les types des ancêtres d'une position, de la racine (`doc`) au parent du
 * point — la forme que consomme `choixPeutVivreIci` (`cahier/document.ts`),
 * l'UNIQUE prédicat de destination d'un Choix, partagé par le validateur,
 * la garde de schéma, la boîte à outils et le collage (#1657 revue).
 */
export function typesAncetres(pos: ResolvedPos): string[] {
  const types = ['doc']
  for (let d = 1; d <= pos.depth; d += 1) types.push(pos.node(d).type.name)
  return types
}

/**
 * La sélection touche-t-elle déjà un Choix — destination interdite (Branche,
 * cellule, item de liste, Figure… : `choixPeutVivreIci` sur les ancêtres des
 * deux extrémités) ou plage contenant un Choix à n’importe quelle
 * profondeur ? C’est LE garde d’imbrication des commandes ci-dessous
 * (#1657, reprise de #1632) : un seul endroit, que l’action vienne de la
 * boîte à outils ou d’un appel direct. Le plugin `cahierChoixGuard` du
 * schéma reste le filet pour paste/glisser/transactions programmées.
 */
export function selectionToucheChoix(editor: Editor): boolean {
  const { $from, $to, from, to, empty } = editor.state.selection
  if (!choixPeutVivreIci(typesAncetres($from)) || !choixPeutVivreIci(typesAncetres($to))) return true
  if (empty) return false
  let trouve = false
  editor.state.doc.slice(from, to).content.descendants((node) => {
    if (node.type.name === 'choix') { trouve = true; return false }
    return true
  })
  return trouve
}

/** Insère un Choix au curseur. No-op si la destination est interdite ou si la sélection contient un Choix. */
export function insererChoix(editor: Editor, noeud: CahierNode): void {
  if (selectionToucheChoix(editor)) return
  editor.chain().focus().insertContent(enJsonContent(noeud)).run()
}

/**
 * Remplace la sélection (ou insère au curseur) par un Choix dont la première
 * branche porte le contenu sélectionné. No-op si la destination est interdite
 * ou si la sélection contient un Choix — pas d’imbrication. Une sélection de
 * texte seul (fragment inline) est portée par un paragraphe neuf : une
 * Branche tient des blocs, jamais de l’inline.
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
  const noeud = enJsonContent(noeudPourContenu(contenu))
  if (empty) editor.chain().focus().insertContent(noeud).run()
  else editor.chain().focus().insertContentAt({ from, to }, noeud).run()
}
