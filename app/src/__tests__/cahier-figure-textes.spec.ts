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
  display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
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
          { type: 'figureTitle', content: [{ type: 'text', text: 'Titre' }] },
          { type: 'figureSubtitle' },
          { type: 'figureAxisX' },
          { type: 'figureAxisY' },
          { type: 'figureLegend' },
          { type: 'figureSource', content: [{ type: 'text', text: 'Source' }] },
        ],
      }],
    }
    expect(documentInvalidPath(doc)).toBeNull()
  })

  it('refuse une figure dont le contenu texte est incomplet', () => {
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: FIGURE_SPEC, id: 'fig-1' },
        content: [{ type: 'figureTitle' }],
      }],
    }
    expect(documentInvalidPath(doc)).not.toBeNull()
  })

  it('convertit les textes du spec en noeuds de contenu', () => {
    const nodes = figureTextContentFromSpec({
      ...FIGURE_SPEC,
      texts: { title: 'Mon titre', subtitle: 'Sous', x: 'X', y: 'Y', legend: 'L', source: 'S' },
      alignments: { title: 'centre' },
    })
    expect(nodes.map((n) => n.type)).toEqual(['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource'])
    expect((nodes[0] as any).content[0].text).toBe('Mon titre')
    expect((nodes[0] as any).attrs?.textAlign).toBe('center')
    expect((nodes[5] as any).content[0].text).toBe('S')
  })

  it('upgrade une figure v3 sans contenu', () => {
    const doc = { type: 'doc', content: [{ type: 'figure', attrs: { spec: { ...FIGURE_SPEC, texts: { title: 'Ancien' } }, id: 'fig-1' } }] } as any
    const upgraded = upgradeV3FigureNodes(doc)
    const fig = (upgraded.content as any[])[0]
    expect(fig.content).toHaveLength(6)
    expect(fig.content[0].content[0].text).toBe('Ancien')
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
    // The 3 fonts named by the issue
    expect(POLICES_DECLAREES.map((p) => p.label)).toEqual(['Mozilla Text', 'Fira Code', 'Mozilla Headline'])
  })
})
