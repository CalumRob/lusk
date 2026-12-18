import { describe, expect, it } from 'vitest'

import { formaterNombreFR } from '@/payload/selectors'

describe('formaterNombreFR — one cached Intl formatter (#1561)', () => {
  const values = [0, 5, 0.5, 0.075, 52.5, 75, 999.5, 1234.5, 27395, 0.00005]

  it.each([0, 1, 2, 4])('matches Intl fr-FR with maximumFractionDigits=%i', (maximumFractionDigits) => {
    const expected = new Intl.NumberFormat('fr-FR', { maximumFractionDigits })
    for (const value of values) {
      expect(formaterNombreFR(value, maximumFractionDigits), String(value)).toBe(expected.format(value))
    }
  })

  it('matches the fixed one-decimal reading used by mobilite shares', () => {
    const expected = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    for (const value of [0, 5, 0.5, 52.5, 75]) {
      expect(formaterNombreFR(value, 1, { minimumFractionDigits: 1 }), String(value)).toBe(expected.format(value))
    }
  })

  it('matches the integer reading used by address counts', () => {
    const expected = new Intl.NumberFormat('fr-FR')
    for (const value of [100, 1234, 27395]) {
      expect(formaterNombreFR(value, 0), String(value)).toBe(expected.format(value))
    }
  })
})
