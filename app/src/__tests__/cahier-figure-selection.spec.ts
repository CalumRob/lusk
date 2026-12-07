import { describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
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
      attrs: { spec: FIGURE_SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-sel' },
      content: [
        { type: 'figureTitle', attrs: { auto: true, textAlign: 'left' }, content: [{ type: 'text', text: 'Titre' }] },
        { type: 'figureSubtitle', attrs: { auto: true, textAlign: 'left' } },
        { type: 'figureAxisX', attrs: { auto: true, textAlign: 'left' } },
        { type: 'figureAxisY', attrs: { auto: true, textAlign: 'left' } },
        { type: 'figureLegend', attrs: { auto: true, textAlign: 'left' } },
        { type: 'figureSource', attrs: { auto: true, textAlign: 'left' }, content: [{ type: 'text', text: 'Sources : x' }] },
      ],
    }],
  }
}

describe('figure selection context (#1325 r8)', () => {
  it('figure context is true for a NodeSelection on the figure', () => {
    const editor = new Editor({ extensions: extensionsCahier(), content: figureDoc() as any })
    try {
      let figurePos = -1
      editor.state.doc.descendants((node, pos) => { if (node.type.name === 'figure') { figurePos = pos; return false } })
      expect(figurePos).toBeGreaterThanOrEqual(0)
      editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, figurePos)))
      const sel = editor.state.selection as any
      expect(sel.node?.type.name).toBe('figure')
      // Same predicate used by editor figure context.
      const isFigure = sel.node?.type.name === 'figure'
      expect(isFigure).toBe(true)
    } finally {
      editor.destroy()
    }
  })

  it('figure context is also true when caret is inside a figure text node', () => {
    const editor = new Editor({ extensions: extensionsCahier(), content: figureDoc() as any })
    try {
      let titlePos = -1
      editor.state.doc.descendants((node, pos) => { if (node.type.name === 'figureTitle') { titlePos = pos; return false } })
      editor.commands.setTextSelection(titlePos + 1)
      const $from = editor.state.selection.$from
      let insideFigure = false
      for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'figure') insideFigure = true
      expect(insideFigure).toBe(true)
    } finally {
      editor.destroy()
    }
  })
})
