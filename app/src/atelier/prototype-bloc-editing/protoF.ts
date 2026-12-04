/**
 * PROTOTYPE — jetable. Variante F : modèle Tiptap JSON **par Page**.
 *
 * Correctif du bug « Ajouter une page annule les changements » :
 * la Page est remontée (`<section :key="pageCourante.id">`) au changement de
 * Page, et le modèle était réinitialisé à `pageDemoF()` + un `watch` remettait
 * un contenu périmé. Ici, `docsF` (module, hors composant) garde, **pour
 * chaque `pageId`, le JSON Tiptap** ; **toute mise à jour écrit `docsF[pageId]`** ;
 * au montage on lit `docsF[pageId]` (ou une Page vide / la démo initiale) ;
 * **jamais de rechargement d'un contenu périmé** ; `setContent` n'est jamais
 * appelé avec `emitUpdate` ; un `setContent(..., { emitUpdate: false })` sur
 * changement de Page n'écrit pas.
 */
import type { JSONContent } from '@tiptap/core'

import { pageDemoF } from './modeleF'

export function pageVideF(): JSONContent { return { type: 'doc', content: [{ type: 'paragraph' }] } }

/** Un document Tiptap par Page (clé = id de Page Cahier). Hors composant. */
export const docsF: Record<string, JSONContent> = {}

let seededDemo = false

/** Document d'une Page : conservé, sinon démo (1re vraie Page) ou Page vide. */
export function docPour(pageId: string): JSONContent {
  if (!pageId) return pageVideF()
  if (docsF[pageId]) return docsF[pageId]
  if (!seededDemo && pageId !== 'page') { seededDemo = true; docsF[pageId] = pageDemoF(); return docsF[pageId] }
  if (pageId === 'page' && !seededDemo) { seededDemo = true; docsF.page = pageDemoF(); return docsF.page }
  docsF[pageId] = pageVideF(); return docsF[pageId]
}

/** Enregistrer le JSON d'une Page à CHAQUE mise à jour. */
export function sauverPage(pageId: string, doc: JSONContent): void { docsF[pageId] = doc }