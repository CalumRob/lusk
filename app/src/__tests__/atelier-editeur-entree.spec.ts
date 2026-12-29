import { describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'

import { extensionsCahier } from '../atelier/editorSchema'

const FIGURE_SPEC = {
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: {},
  display: {},
  texts: {},
}

function documentTest() {
  return {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Alpha Beta' }] },
      {
        type: 'figure',
        attrs: { spec: FIGURE_SPEC, width: 'full', align: 'left', height: 'normal', id: 'fig-entree' },
        content: [
          {
            type: 'figureGroupNames',
            content: [
              {
                type: 'figureGroupName',
                attrs: { groupeId: 'g1', auto: false },
                content: [{ type: 'text', text: 'Nom du groupe' }],
              },
            ],
          },
        ],
      },
      { type: 'paragraph', content: [{ type: 'text', text: 'Gamma' }] },
    ],
  }
}

function typesRacine(editor: Editor): string[] {
  return (editor.getJSON().content as { type: string }[]).map((n) => n.type)
}

function texteParagraphe(editor: Editor, index: number): string {
  const paragraphe = (editor.getJSON().content as any[])[index]
  return (paragraphe.content ?? []).map((n: any) => n.text ?? '').join('')
}

function toucheEntree(editor: Editor): void {
  editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
}

describe('Entrée dans l’éditeur de l’Atelier (#1646)', () => {
  it('scinde un paragraphe ordinaire en deux paragraphes', () => {
    const editor = new Editor({ extensions: extensionsCahier(), content: documentTest() as any })
    try {
      // Curseur entre « Alpha » et « Beta » du premier paragraphe (pos 1 + 5).
      editor.commands.setTextSelection(6)
      toucheEntree(editor)
      expect(typesRacine(editor)).toEqual(['paragraph', 'paragraph', 'figure', 'paragraph'])
      expect(texteParagraphe(editor, 0)).toBe('Alpha')
      expect(texteParagraphe(editor, 1)).toBe(' Beta')
    } finally {
      editor.destroy()
    }
  })

  it('ne scinde pas un nom de groupe de figure : Entrée y est absorbée', () => {
    const editor = new Editor({ extensions: extensionsCahier(), content: documentTest() as any })
    try {
      const avant = JSON.stringify(editor.getJSON())
      let posNom = -1
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'figureGroupName') posNom = pos
      })
      expect(posNom).toBeGreaterThan(-1)
      editor.commands.setTextSelection(posNom + 4)
      toucheEntree(editor)
      expect(JSON.stringify(editor.getJSON())).toBe(avant)
      expect(typesRacine(editor)).toEqual(['paragraph', 'figure', 'paragraph'])
    } finally {
      editor.destroy()
    }
  })
})
