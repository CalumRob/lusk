import { describe, expect, it } from 'vitest'

import {
  CAHIER_AXIS_TITLE_LINE_HEIGHT,
  rotatedAxisTitleRail,
  wrapRotatedAxisTitle,
} from '@/cahier/figure/cahierAxisTitle'

/**
 * The rotated y title is a vertical text run: one long line is cut at both
 * ends of the plot. The wrapper packs words into lines that fit the plot
 * height, and the rail grows from the measured line count (#1272).
 */
const measure = (text: string): number => text.length * 5

describe('rotated axis title', () => {
  it('wraps a long title into lines that each fit the plot height', () => {
    const title = 'Distribution des étiquettes DPE (A à G) : A (%)'
    const layout = wrapRotatedAxisTitle(title, 100, measure)

    expect(layout.lineCount).toBeGreaterThan(1)
    expect(layout.lines.join(' ')).toBe(title)
    expect(Math.max(...layout.lines.map(measure))).toBeLessThanOrEqual(100)
    expect(layout.titleWidth).toBeLessThanOrEqual(100)
    expect(layout.thickness).toBe(layout.lineCount * CAHIER_AXIS_TITLE_LINE_HEIGHT)
  })

  it('splits a word longer than the whole plot instead of clipping it', () => {
    const layout = wrapRotatedAxisTitle('Supercalifragilisticexpialidocious', 60, measure)

    expect(layout.lineCount).toBeGreaterThan(1)
    expect(layout.lines.join('')).toBe('Supercalifragilisticexpialidocious')
    expect(Math.max(...layout.lines.map(measure))).toBeLessThanOrEqual(60)
  })

  it('reserves a wider rail only when the wrapped block needs it', () => {
    expect(rotatedAxisTitleRail(wrapRotatedAxisTitle('Court', 200, measure), 88)).toBe(88)

    const long = wrapRotatedAxisTitle('Un titre de variable très long '.repeat(6), 80, measure)
    expect(rotatedAxisTitleRail(long, 88)).toBeGreaterThan(88)
  })
})
