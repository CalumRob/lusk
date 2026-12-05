import { describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'

import { extensionsCahier } from '@/atelier/editorSchema'
import { sanitizePastedHtml } from '@/atelier/pasteSanitize'

describe('paste sanitisation', () => {
  it('strips disallowed tags/attributes but keeps allowed content', () => {
    const html = `<h1 style="color:red">Titre</h1><p>Bonjour <a href="https://evil.test">lien</a> <strong>gras</strong></p><script>alert(1)</script><img src="x" onerror="alert(1)">`
    const clean = sanitizePastedHtml(html)
    expect(clean).not.toContain('<a')
    expect(clean).not.toContain('href')
    expect(clean).not.toContain('<script')
    expect(clean).not.toContain('<img')
    expect(clean).not.toContain('onerror')
    expect(clean).not.toContain('style=')
    expect(clean).toContain('Titre')
    expect(clean).toContain('lien')
    expect(clean).toContain('<strong>gras</strong>')
  })

  it('pasted HTML produces schema-safe document JSON (no links/img/script/h1/style)', () => {
    const html = `<h1 style="color:red">Titre</h1><p>Bonjour <a href="https://evil.test">lien</a> <strong>gras</strong></p><script>alert(1)</script><img src="x" onerror="alert(1)">`
    const editor = new Editor({
      extensions: extensionsCahier(),
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
    })
    editor.commands.insertContent(sanitizePastedHtml(html))
    const json = editor.getJSON()

    const text = JSON.stringify(json)
    expect(text).not.toContain('"link"')
    expect(text).not.toContain('"image"')
    expect(text).not.toContain('script')
    expect(text).not.toContain('onerror')
    expect(text).not.toContain('style')
    expect(text).not.toContain('evil.test')
    // h1 is not in schema (only h2/h3) - should not appear as heading level 1
    expect(text).not.toContain('"level":1')

    // content kept
    expect(text).toContain('Titre')
    expect(text).toContain('lien')
    expect(text).toContain('gras')

    // marks are only allowed ones
    const marks = new Set<string>()
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return
      const n = node as Record<string, unknown>
      if (Array.isArray(n.marks)) for (const m of n.marks as Array<Record<string, unknown>>) marks.add(String(m.type))
      if (Array.isArray(n.content)) for (const c of n.content) walk(c)
    }
    walk(json)
    for (const m of marks) expect(['bold', 'italic', 'underline']).toContain(m)

    editor.destroy()
  })
})
