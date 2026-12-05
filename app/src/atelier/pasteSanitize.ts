import { ATTRS_CELLULE } from '@/cahier/document'

const ALLOWED_ATTRS: Record<string, ReadonlySet<string>> = {
  td: new Set<string>(ATTRS_CELLULE),
  th: new Set<string>(ATTRS_CELLULE),
  ol: new Set<string>(['start']),
  col: new Set<string>(['span']),
  colgroup: new Set<string>(),
}

/**
 * Sanitize pasted HTML before Tiptap parses it: keep only attributes the schema
 * parses and drop obviously unsafe/foreign nodes. Schema still enforces the
 * final structure.
 */
export function sanitizePastedHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  parsed.querySelectorAll('script, style, img, iframe, object, embed, meta, link').forEach((n) => n.remove())
  // Schema has no link mark; unwrap anchors but keep their text/content.
  parsed.querySelectorAll('a').forEach((a) => a.replaceWith(...Array.from(a.childNodes)))
  parsed.querySelectorAll('*').forEach((el) => {
    const tag = el.tagName.toLowerCase()
    const allowed = ALLOWED_ATTRS[tag] ?? new Set<string>()
    for (const attr of Array.from(el.attributes)) {
      if (!allowed.has(attr.name.toLowerCase())) el.removeAttribute(attr.name)
    }
  })
  return parsed.body.innerHTML
}
