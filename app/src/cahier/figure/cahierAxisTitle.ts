/**
 * Wrap a rotated y-axis title into lines that fit the plot height (#1272).
 *
 * A rotated title's text length runs vertically: a single long line is cut at
 * both ends. This pure layout greedily packs words into lines no wider than the
 * plot height; a word longer than the whole plot is split. The caller reserves
 * the left rail from `thickness`, so the wrapped block is never clipped.
 */

export const CAHIER_AXIS_TITLE_LINE_HEIGHT = 14.4
/** The title's left edge, in px, before its wrapped thickness. */
export const CAHIER_AXIS_TITLE_LEFT = 8
/** Gap between the title block and the axis tick labels. */
export const CAHIER_AXIS_TITLE_GAP = 8

export interface WrappedAxisTitle {
  readonly lines: readonly string[]
  readonly lineCount: number
  /** Longest line, in px — the vertical extent after rotation. */
  readonly titleWidth: number
  /** Wrapped block thickness, in px — the horizontal extent after rotation. */
  readonly thickness: number
}

const EMPTY: WrappedAxisTitle = { lines: [], lineCount: 0, titleWidth: 0, thickness: 0 }

/** Split one over-long word into chunks that each fit `maxWidth`. */
function splitWord(
  word: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] {
  const chunks: string[] = []
  let chunk = ''
  for (const character of word) {
    const candidate = chunk + character
    if (chunk && measure(candidate) > maxWidth) {
      chunks.push(chunk)
      chunk = character
    } else {
      chunk = candidate
    }
  }
  if (chunk) chunks.push(chunk)
  return chunks
}

/**
 * Pack `title` into lines that each measure at most `maxLineWidth`.
 * `measure` is injected so the SFC can use the real font and tests can stay
 * deterministic.
 */
export function wrapRotatedAxisTitle(
  title: string,
  maxLineWidth: number,
  measure: (text: string) => number,
  lineHeight = CAHIER_AXIS_TITLE_LINE_HEIGHT,
): WrappedAxisTitle {
  const text = title.replace(/\s+/gu, ' ').trim()
  if (!text) return EMPTY
  const limit = Math.max(1, maxLineWidth)
  const lines: string[] = []
  let current = ''

  for (const word of text.split(' ')) {
    const candidate = current ? `${current} ${word}` : word
    if (measure(candidate) <= limit) {
      current = candidate
      continue
    }
    if (current) {
      lines.push(current)
      current = ''
    }
    if (measure(word) <= limit) {
      current = word
    } else {
      const chunks = splitWord(word, limit, measure)
      lines.push(...chunks.slice(0, -1))
      current = chunks.at(-1) ?? ''
    }
  }
  if (current) lines.push(current)

  return {
    lines,
    lineCount: lines.length,
    titleWidth: Math.max(...lines.map(measure)),
    thickness: lines.length * lineHeight,
  }
}

/** The left rail a wrapped rotated title needs, keeping its left edge at 8px. */
export function rotatedAxisTitleRail(
  layout: WrappedAxisTitle,
  baseLeft: number,
): number {
  if (!layout.lineCount) return baseLeft
  return Math.max(baseLeft, CAHIER_AXIS_TITLE_LEFT + layout.thickness + CAHIER_AXIS_TITLE_GAP)
}
