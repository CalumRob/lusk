import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Source contract for the section 2 figures (#1039). Only the two checks a mount cannot make
 * are kept here: the section draws no bespoke tooltip, and ranks are computed in the projection.
 * What each tooltip shows is asserted by behaviour in cahier-habitat-produits-section.spec.ts.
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

  it('ranks are computed in the projection, not in the section component', () => {
    expect(read(SECTION)).not.toMatch(/servedRank\(/)
    expect(read(PROJECTION)).toMatch(/servedRank\(/)
  })
})
