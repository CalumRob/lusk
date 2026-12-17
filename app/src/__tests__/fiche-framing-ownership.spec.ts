import { describe, expect, it } from 'vitest'

import { cadrageSousGroupeFiche, sousGroupeFiche } from '../fiche/content/ficheGrammar'

/**
 * The shared fiche framing grammar carries app-owned editorial copy; a null
 * framing is a clause that would carry producer-owned facts and stays withheld.
 */
describe('cadrageSousGroupeFiche — app-owned framing, withheld factual clauses', () => {
  it('returns app-owned editorial framing', () => {
    const editorial = sousGroupeFiche('habitat', 'composition-du-parc')!
    expect(editorial.framing).not.toBeNull()
    expect(cadrageSousGroupeFiche(editorial)).toBe(editorial.framing)
  })

  it.each([
    ['mobilite', 'offre-transports-commun'],
    ['programmes', 'subventions'],
    ['demographie', 'trajectoire-demographique'],
    ['habitat', 'marche'],
    ['economie', 'sante-et-taille'],
  ] as const)('withholds the factual clause %s/%s instead of freezing a literal', (theme, key) => {
    const subgroup = sousGroupeFiche(theme, key)!
    expect(subgroup.framing).toBeNull()
    expect(cadrageSousGroupeFiche(subgroup)).toBeNull()
  })
})
