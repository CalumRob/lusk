import { describe, expect, it } from 'vitest'

import { territoiresFixture } from '../payload/fixtures'
import { trouverTerritoire } from '../payload/selectors'
import type { Payload } from '../payload/types'

const payload: Payload = {
  territoires: territoiresFixture,
  runReport: null,
  vintages: null,
}

describe('trouverTerritoire — the reference lookup (names join)', () => {
  it('finds a territory by id with its real name', () => {
    const territoire = trouverTerritoire(payload, '22001')

    expect(territoire).toMatchObject({ territoire: '22001', nom: 'Commune A1', type: 'commune' })
  })

  it('returns null for an unknown id', () => {
    expect(trouverTerritoire(payload, '99999')).toBeNull()
  })

  it('joins the context-switcher ladder (commune → EPCI → département → région)', () => {
    const commune = trouverTerritoire(payload, '29002')
    expect(commune?.epci).toBe('200000002')

    const epci = trouverTerritoire(payload, '200000002')
    expect(epci?.nom).toBe('EPCI Y')

    const region = trouverTerritoire(payload, '53')
    expect(region?.nom).toBe('Bretagne')
  })
})
