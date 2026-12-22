import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

import { documentInvalidPath } from '../cahier/document'
import { figureTextContentFromSpec, upgradeV3FigureNodes } from '../cahier/conversion'
import { POLICES_DECLAREES } from '../cahier/fonts'

const FIGURE_SPEC = {
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: { },
  texts: {},
}

describe('figure textes dans le document (#1325)', () => {
  it('accepte une figure avec les 6 noeuds de texte', () => {
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: FIGURE_SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-1' },
        content: [
          { type: 'figureTitle', attrs: { auto: true }, content: [{ type: 'text', text: 'Titre' }] },
          { type: 'figureSubtitle', attrs: { auto: true } },
          { type: 'figureAxisX', attrs: { auto: false } },
          { type: 'figureAxisY', attrs: { auto: true } },
          { type: 'figureLegend', attrs: { auto: true } },
          { type: 'figureSource', attrs: { auto: true }, content: [{ type: 'text', text: 'Source' }] },
        ],
      }],
    }
    expect(documentInvalidPath(doc)).toBeNull()
  })

  it('accepte tout sous-ensemble ordonné (même vide) et refuse désordre, doublon ou inconnu (#1607)', () => {
    const docFigure = (content: unknown[]) => ({
      type: 'doc',
      content: [{ type: 'figure', attrs: { spec: FIGURE_SPEC, id: 'fig-1' }, content }],
    })
    // Sous-ensembles ordonnés : valides.
    expect(documentInvalidPath(docFigure([{ type: 'figureTitle' }]))).toBeNull()
    expect(documentInvalidPath(docFigure([
      { type: 'figureSubtitle' }, { type: 'figureAxisY' }, { type: 'figureLegend' },
    ]))).toBeNull()
    expect(documentInvalidPath(docFigure([
      { type: 'figureTitle', attrs: { auto: true } },
      { type: 'figureAxisY', attrs: { auto: true } },
      { type: 'figureSource', attrs: { auto: true } },
    ]))).toBeNull()
    // Figure nue : aucun nœud de texte.
    expect(documentInvalidPath(docFigure([]))).toBeNull()
    // Désordre : refusé.
    expect(documentInvalidPath(docFigure([
      { type: 'figureSubtitle' }, { type: 'figureTitle' },
    ]))).not.toBeNull()
    // Doublon : refusé.
    expect(documentInvalidPath(docFigure([
      { type: 'figureTitle' }, { type: 'figureTitle' },
    ]))).not.toBeNull()
    // Type inconnu : refusé.
    expect(documentInvalidPath(docFigure([{ type: 'figureInconnu' }]))).not.toBeNull()
    const badAuto = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: FIGURE_SPEC, id: 'fig-1' },
        content: [
          { type: 'figureTitle', attrs: { auto: 'yes' } },
          { type: 'figureSubtitle' },
          { type: 'figureAxisX' },
          { type: 'figureAxisY' },
          { type: 'figureLegend' },
          { type: 'figureSource' },
        ],
      }],
    }
    expect(documentInvalidPath(badAuto)).toBe('document.content[0].content[0].attrs.auto')
  })

  it('convertit les textes du spec en noeuds avec auto selon la présence', () => {
    const nodes = figureTextContentFromSpec({
      ...FIGURE_SPEC,
      texts: { title: 'Mon titre', subtitle: 'Sous', x: 'X', y: 'Y', legend: 'L', source: 'S' },
      alignments: { title: 'centre' },
    })
    expect(nodes.map((n) => n.type)).toEqual(['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource'])
    expect((nodes[0] as any).content[0].text).toBe('Mon titre')
    expect((nodes[0] as any).attrs?.textAlign).toBe('center')
    expect((nodes[0] as any).attrs?.auto).toBe(false)
    expect((nodes[5] as any).content[0].text).toBe('Sources : S')
    expect((nodes[5] as any).attrs?.auto).toBe(false)

    const absent = figureTextContentFromSpec({ ...FIGURE_SPEC, texts: {} })
    for (const node of absent) {
      expect((node as any).attrs?.auto).toBe(true)
      expect((node as any).content ?? []).toEqual([])
    }
  })

  it('auto passe à false lors d une édition utilisateur, pas lors d une synchro data', async () => {
    const { Editor } = await import('@tiptap/core')
    const { extensionsCahier } = await import('../atelier/editorSchema')

    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: FIGURE_SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-auto' },
        content: [
          { type: 'figureTitle', attrs: { auto: true, textAlign: 'left' }, content: [{ type: 'text', text: 'Titre auto' }] },
          { type: 'figureSubtitle', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureAxisX', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureAxisY', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureLegend', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureSource', attrs: { auto: true, textAlign: 'left' } },
        ],
      }],
    }

    const editor = new Editor({ extensions: extensionsCahier(), content: doc as any })
    try {
      // Simulate a data-sync style transaction: must NOT flip auto.
      let posTitle = -1
      editor.state.doc.descendants((node, pos) => { if (node.type.name === 'figureTitle') posTitle = pos })
      expect(posTitle).toBeGreaterThan(-1)
      const tr = editor.state.tr.insertText('!', posTitle + 1 + (editor.state.doc.nodeAt(posTitle)?.content.size ?? 0))
      tr.setMeta('cahierFigureAutoSync', true)
      editor.view.dispatch(tr)
      const afterSync = (editor.getJSON().content as any[])[0].content[0]
      expect(afterSync.attrs.auto).toBe(true)

      // User edit: typing inside title flips auto to false.
      editor.commands.focus('end')
      // place cursor inside title
      let titlePos = -1
      editor.state.doc.descendants((node, pos) => { if (node.type.name === 'figureTitle') titlePos = pos })
      editor.commands.setTextSelection(titlePos + 2)
      editor.commands.insertContent('X')
      const afterUser = (editor.getJSON().content as any[])[0].content[0]
      expect(afterUser.attrs.auto).toBe(false)
      expect(afterUser.content[0].text).toContain('X')
    } finally {
      editor.destroy()
    }
  })

  it('annuler restaure l’état auto d’un texte de Figure (titre), pas seulement son texte (#1600)', async () => {
    const { Editor } = await import('@tiptap/core')
    const { extensionsCahier } = await import('../atelier/editorSchema')
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: FIGURE_SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-undo-auto' },
        content: [
          { type: 'figureTitle', attrs: { auto: true, textAlign: 'left' }, content: [{ type: 'text', text: 'Titre auto' }] },
          { type: 'figureSubtitle', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureAxisX', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureAxisY', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureLegend', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureSource', attrs: { auto: true, textAlign: 'left' } },
        ],
      }],
    }
    const editor = new Editor({ extensions: extensionsCahier(), content: doc as any })
    try {
      let pos = -1
      editor.state.doc.descendants((node, p) => { if (node.type.name === 'figureTitle') pos = p })
      const node = editor.state.doc.nodeAt(pos)!
      editor.view.dispatch(editor.state.tr.insertText('Modifié', pos + 1, pos + 1 + node.content.size))
      let titre = (editor.getJSON().content as any[])[0].content[0]
      expect(titre.attrs.auto).toBe(false)
      expect(titre.content[0].text).toBe('Modifié')

      editor.commands.undo()
      titre = (editor.getJSON().content as any[])[0].content[0]
      expect(titre.attrs.auto).toBe(true)
      expect(titre.content[0].text).toBe('Titre auto')

      editor.commands.redo()
      titre = (editor.getJSON().content as any[])[0].content[0]
      expect(titre.attrs.auto).toBe(false)
      expect(titre.content[0].text).toBe('Modifié')
    } finally {
      editor.destroy()
    }
  })

  it('data change rewrites only auto nodes and is a no-op when unchanged', async () => {
    const { Editor } = await import('@tiptap/core')
    const { extensionsCahier } = await import('../atelier/editorSchema')

    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: {
          spec: { ...FIGURE_SPEC, texts: {} },
          width: 'full', align: 'left', height: 'normal', id: 'fig-data',
        },
        content: [
          { type: 'figureTitle', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureSubtitle', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureAxisX', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureAxisY', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureLegend', attrs: { auto: true, textAlign: 'left' } },
          { type: 'figureSource', attrs: { auto: true, textAlign: 'left' } },
        ],
      }],
    }

    const editor = new Editor({ extensions: extensionsCahier(), content: doc as any })
    try {
      // Apply defaults manually like syncFigureDefaults would.
      function applyDefaults(texts: Record<string, string>) {
        const { state } = editor
        const replacements: { from: number; to: number; text: string }[] = []
        state.doc.descendants((node, pos) => {
          if (node.type.name !== 'figure') return
          node.forEach((child, offset) => {
            const wanted = texts[child.type.name] ?? ''
            if ((child.attrs as any).auto === false) return
            const current = child.textContent
            if (current === wanted) return
            const from = pos + 1 + offset + 1
            const to = from + child.content.size
            replacements.push({ from, to, text: wanted })
          })
        })
        if (!replacements.length) return 0
        let tr = state.tr
        for (let i = replacements.length - 1; i >= 0; i--) {
          const r = replacements[i]!
          if (r.text) tr = tr.insertText(r.text, r.from, r.to)
          else if (r.from !== r.to) tr = tr.delete(r.from, r.to)
        }
        if (!tr.docChanged) return 0
        tr.setMeta('cahierFigureAutoSync', true)
        tr.setMeta('addToHistory', false)
        editor.view.dispatch(tr)
        return 1
      }

      const first = applyDefaults({ figureTitle: 'A', figureSubtitle: '', figureAxisX: 'X1', figureAxisY: 'Y1', figureLegend: 'L', figureSource: 'S' })
      expect(first).toBe(1)
      let fig = (editor.getJSON().content as any[])[0]
      expect(fig.content[0].content[0].text).toBe('A')
      expect(fig.content[2].content[0].text).toBe('X1')

      // Make title manual.
      let titlePos = -1
      editor.state.doc.descendants((node, pos) => { if (node.type.name === 'figureTitle') titlePos = pos })
      editor.commands.setTextSelection(titlePos + 1)
      editor.commands.insertContent('Z')
      fig = (editor.getJSON().content as any[])[0]
      expect(fig.content[0].attrs.auto).toBe(false)
      const manualTitle = fig.content[0].content[0].text

      // Data change: updates auto nodes but not the manual title.
      const second = applyDefaults({ figureTitle: 'B', figureSubtitle: '', figureAxisX: 'X2', figureAxisY: 'Y2', figureLegend: 'L2', figureSource: 'S2' })
      expect(second).toBe(1)
      fig = (editor.getJSON().content as any[])[0]
      expect(fig.content[0].content[0].text).toBe(manualTitle) // manual preserved
      expect(fig.content[2].content[0].text).toBe('X2')
      expect(fig.content[3].content[0].text).toBe('Y2')

      // No-op when unchanged.
      const third = applyDefaults({ figureTitle: 'B', figureSubtitle: '', figureAxisX: 'X2', figureAxisY: 'Y2', figureLegend: 'L2', figureSource: 'S2' })
      expect(third).toBe(0)
    } finally {
      editor.destroy()
    }
  })

  it('upgrade une figure v3 sans contenu', () => {
    const doc = { type: 'doc', content: [{ type: 'figure', attrs: { spec: { ...FIGURE_SPEC, texts: { title: 'Ancien' } }, id: 'fig-1' } }] } as any
    const upgraded = upgradeV3FigureNodes(doc)
    const fig = (upgraded.content as any[])[0]
    expect(fig.content).toHaveLength(6)
    expect(fig.content[0].content[0].text).toBe('Ancien')
    expect(fig.content[0].attrs.auto).toBe(false)
    expect(fig.content[1].attrs.auto).toBe(true)
  })
})

describe('polices declarees (#1325)', () => {
  it('derive la liste des polices des tokens declares', () => {
    const tokens = fs.readFileSync(path.resolve(__dirname, '../styles/tokens.css'), 'utf8')
    expect(POLICES_DECLAREES.length).toBeGreaterThanOrEqual(3)
    for (const p of POLICES_DECLAREES) {
      expect(tokens).toContain(p.token)
      expect(p.cssValue).toContain(p.token)
      expect(p.label.length).toBeGreaterThan(0)
    }
    expect(POLICES_DECLAREES.map((p) => p.label)).toEqual(['Mozilla Text', 'Fira Code', 'Mozilla Headline'])
  })
})
