import { describe, expect, it } from 'vitest'

import { expressionCouleurs } from '../carte/fusion'
import { COULEUR_NEUTRE } from '../carte/couleurs'

/**
 * The choropleth fill expression (#1506). The v1 joins onto the masks
 * (indicator rows, story scalars, collection values, popups) retired with the
 * v1 map and indicator pages (#1507); only the MapLibre paint expression stays.
 */

describe('expressionCouleurs — the MapLibre fill expression', () => {
  it('builds a step expression over the valeur property', () => {
    const expr = expressionCouleurs([20, 40, 60], ['#c1c1e9', '#a3a3df', '#8e85c4', '#6f67a8'])

    expect(expr[0]).toBe('case')
    const step = expr[2] as unknown[]
    expect(step[0]).toBe('step')
    expect(step[2]).toBe('#c1c1e9')
    // seuils puis couleurs, en alternance
    expect(step.slice(3)).toEqual([20, '#a3a3df', 40, '#8e85c4', 60, '#6f67a8'])
  })

  it('guards null/missing values to the neutral color', () => {
    const expr = expressionCouleurs([10], ['#e8e8f5', '#8e85c4'])
    expect(expr).toContain(COULEUR_NEUTRE)
  })

  it('collapses to the neutral fill when there are no breaks (no data at all)', () => {
    const expr = expressionCouleurs([], ['#e8e8f5', '#8e85c4'])
    const step = expr[2] as unknown[]
    expect(step[0]).toBe('step')
    expect(step[2]).toBe('#e8e8f5')
    expect(step.length).toBe(3)
  })

  it('throws when fewer than 2 colors are given', () => {
    expect(() => expressionCouleurs([10], ['#8e85c4'])).toThrow(RangeError)
  })
})
