import { getSchema } from '@tiptap/core'
import { DOMParser as PMDOMParser, DOMSerializer } from '@tiptap/pm/model'

import { extensionsCahier } from './editorSchema'

let schemaCache: ReturnType<typeof getSchema> | null = null
function schemaEditeur(): ReturnType<typeof getSchema> {
  schemaCache ??= getSchema(extensionsCahier())
  return schemaCache
}

/**
 * Sanitize pasted HTML before Tiptap parses it: drop obviously unsafe/foreign
 * nodes, unwrap anchors (no link creation from paste), then round-trip the
 * rest through the editor schema itself — parse with its DOMParser and
 * re-serialize. Only what the schema's own parse/render rules carry survives,
 * by construction: no second hand-kept attribute list to drift from the
 * schema (#1646 revue 6). PM parses the result again in the selection context.
 */
export function sanitizePastedHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  parsed.querySelectorAll('script, style, img, iframe, object, embed, meta, link').forEach((n) => n.remove())
  parsed.querySelectorAll('a').forEach((a) => a.replaceWith(...Array.from(a.childNodes)))
  const schema = schemaEditeur()
  const slice = PMDOMParser.fromSchema(schema).parseSlice(parsed.body)
  const frag = DOMSerializer.fromSchema(schema).serializeFragment(slice.content)
  const conteneur = document.createElement('div')
  conteneur.appendChild(frag)
  return conteneur.innerHTML
}
