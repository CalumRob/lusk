import { describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { extensionsCahier } from '../atelier/editorSchema'

const FIGURE_SPEC = {
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
  texts: {},
}

function figureDoc() {
  return {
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
        { type: 'figureSource', attrs: { auto: true, textAlign: 'left' }, content: [{ type: 'text', text: 'Source auto' }] },
      ],
    }],
  }
}

describe('figure text auto flips on formatting (#1325 r7)', () => {
  it('mark-only step (bold) sets auto false', () => {
    const editor = new Editor({ extensions: extensionsCahier(), content: figureDoc() as any })
    try {
      let sourcePos = -1
      editor.state.doc.descendants((node, pos) => { if (node.type.name === 'figureSource') sourcePos = pos })
      const sourceNode = editor.state.doc.nodeAt(sourcePos)!
      const from = sourcePos + 1
      const to = sourcePos + 1 + sourceNode.content.size
      editor.commands.setTextSelection({ from, to })
      editor.commands.toggleBold()
      const fig = (editor.getJSON().content as any[])[0]
      const source = fig.content.find((n: any) => n.type === 'figureSource')
      expect(source.attrs.auto).toBe(false)
      // other nodes untouched
      expect(fig.content.find((n: any) => n.type === 'figureTitle').attrs.auto).toBe(true)
    } finally {
      editor.destroy()
    }
  })

  it('text alignment change sets auto false', () => {
    const editor = new Editor({ extensions: extensionsCahier(), content: figureDoc() as any })
    try {
      let titlePos = -1
      editor.state.doc.descendants((node, pos) => { if (node.type.name === 'figureTitle') titlePos = pos })
      editor.commands.setTextSelection(titlePos + 1)
      ;(editor.commands as any).setTextAlign('center')
      const fig = (editor.getJSON().content as any[])[0]
      const title = fig.content.find((n: any) => n.type === 'figureTitle')
      expect(title.attrs.auto).toBe(false)
      expect(title.attrs.textAlign).toBe('center')
    } finally {
      editor.destroy()
    }
  })
})
