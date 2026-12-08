import { describe, expect, it, vi } from 'vitest'
import { Editor } from '@tiptap/core'
import { extensionsCahier } from '../atelier/editorSchema'
import * as grammar from '../cahier/figure/grammar'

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
      attrs: { spec: FIGURE_SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-perf' },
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

describe('figure display toggle perf (#1325 r7)', () => {
  it('display toggle does not call composeFigure (no plot/data recompute)', async () => {
    const spy = vi.spyOn(grammar, 'composeFigure')
    const editor = new Editor({ extensions: extensionsCahier(), content: figureDoc() as any })
    try {
      spy.mockClear()
      // Select figure and toggle display through the real editor command path.
      let figurePos = -1
      editor.state.doc.descendants((node, pos) => { if (node.type.name === 'figure') { figurePos = pos; return false } })
      expect(figurePos).toBeGreaterThanOrEqual(0)
      editor.commands.setNodeSelection(figurePos)
      const node = editor.state.doc.nodeAt(figurePos) as any
      const spec = { ...(node.attrs.spec ?? {}), display: { ...(node.attrs.spec?.display ?? {}), title: false } }
      // Mirrors toolbarActions.setFigureDisplay -> setFigureAttrs path.
      editor.view.dispatch(editor.state.tr.setNodeMarkup(figurePos, undefined, { ...node.attrs, spec }).scrollIntoView())
      // Toggling display should not recompose figure data/model.
      expect(spy).not.toHaveBeenCalled()
    } finally {
      editor.destroy()
      spy.mockRestore()
    }
  })
})
