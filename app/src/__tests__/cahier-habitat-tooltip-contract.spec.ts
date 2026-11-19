import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Source contract for the section 2 figures (#1039): every tooltip is the shared
 * CahierFigureTooltip fed by the shared row model, and ranks are computed in the
 * projection, never in the section component.
 */
const PROTOTYPE = join(process.cwd(), 'src', 'fiche', 'prototype')
const SECTION = join(PROTOTYPE, 'hlm-snapshot', 'CahierHabitatProduitsSection.vue')
const PROJECTION = join(PROTOTYPE, 'hlm-snapshot', 'produitsSection.ts')
const read = (file: string) => readFileSync(file, 'utf8')

describe('section 2 tooltip contract (#1039)', () => {
  it('the section draws no tooltip markup and mounts no tooltip component of its own', () => {
    const source = read(SECTION)
    expect(source).not.toMatch(/cahier-figure-tooltip/)
    expect(source).not.toMatch(/CahierFigureTooltip/)
    expect(source).not.toMatch(/role="tooltip"/)
    expect(source).not.toMatch(/describeCategory/)
  })

  it('the section reads only shared row types and the shared chart components', () => {
    const source = read(SECTION)
    expect(source).toMatch(/import type \{[^}]*CahierTooltipRow[^}]*\} from '@\/fiche\/cahierFigureGrammaire'/)
    expect(source).toMatch(/import type \{[^}]*CahierLineReading[^}]*\} from '\.\.\/cahierLineChart'/)
    expect(source).toMatch(/import CahierGroupedVerticalBarChart from '\.\.\/CahierGroupedVerticalBarChart\.vue'/)
    expect(source).toMatch(/import CahierLineChart from '\.\.\/CahierLineChart\.vue'/)
    expect(source).not.toMatch(/\bfrom '\.\.\/CahierFigure[A-Za-z]*\.vue'/)
  })

  it('both shared chart primitives render the shared CahierFigureTooltip', () => {
    for (const file of ['CahierGroupedVerticalBarChart.vue', 'CahierLineChart.vue']) {
      const source = read(join(PROTOTYPE, file))
      expect(source, file).toMatch(/import CahierFigureTooltip from '\.\/CahierFigureTooltip\.vue'/)
      expect(source, file).toMatch(/<CahierFigureTooltip/)
    }
  })

  it('ranks are computed in the projection, not in the section component', () => {
    expect(read(SECTION)).not.toMatch(/servedRank\(/)
    expect(read(PROJECTION)).toMatch(/servedRank\(/)
  })

  it('the section feeds ranks only through the shared series and row fields', () => {
    const source = read(SECTION)
    expect(source).toMatch(/ranks: props\.evidence\.firstLettings\.map\(\(row\) => row\.rank\)/)
    expect(source).toMatch(/comparisonReading\(percent\(peer\.share\), segment\.rank\)/)
    expect(source).toMatch(/comparisonReading\(euroPerM2\(rent\.comparison\), rent\.rank\)/)
    expect(source).toMatch(/comparisonReading\(percent\(peer\.share\), segment\.rank\)/)
    expect(source).toMatch(/comparison: hasComparison\.value/)
    expect(source).toMatch(/comparisonReading\(/)
  })
})
