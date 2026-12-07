import { describe, expect, it } from 'vitest'

import { figureTextContentFromSpec } from '../cahier/conversion'
import { textesParDefautDeFigure } from '../cahier/figure/defaultTexts'
import { SOURCES_LABEL, FIGURE_SANS_SOURCE_TEXT } from '../cahier/content'

describe('figure source label is part of editable text (#1325 r7)', () => {
  it('default source text starts with the label', () => {
    const defaults = textesParDefautDeFigure(null, [], { loading: false })
    expect(defaults.figureSource).toBe(`${SOURCES_LABEL} : ${FIGURE_SANS_SOURCE_TEXT}`)
  })

  it('authored source from legacy spec.texts gets label prefixed at conversion', () => {
    const nodes = figureTextContentFromSpec({
      texts: { source: 'BPE 2024 — INSEE' },
    })
    const source = nodes.find((n) => n.type === 'figureSource') as any
    expect(source.attrs.auto).toBe(false)
    expect(source.content[0].text).toBe(`${SOURCES_LABEL} : BPE 2024 — INSEE`)
  })

  it('does not double-prefix when label already present', () => {
    const nodes = figureTextContentFromSpec({
      texts: { source: `${SOURCES_LABEL} : BPE 2024 — INSEE` },
    })
    const source = nodes.find((n) => n.type === 'figureSource') as any
    expect(source.content[0].text).toBe(`${SOURCES_LABEL} : BPE 2024 — INSEE`)
  })
})
