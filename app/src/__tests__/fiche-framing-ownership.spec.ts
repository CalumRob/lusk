import { describe, expect, it } from 'vitest'

import { cadrageSousGroupeFiche, sousGroupeFiche } from '../fiche/content/ficheGrammar'
import type { ThemeMetadata } from '../payload/types'

/**
 * The shared fiche framing grammar carries app-owned editorial copy; a null
 * framing is a producer-bound clause resolved only from metadata when supplied,
 * never a hardcoded factual literal.
 */

function metadonnees(subgroups: Record<string, string>): ThemeMetadata {
  return {
    subgroups: Object.entries(subgroups).map(([key, framing]) => ({ key, framing })),
  } as unknown as ThemeMetadata
}

describe('cadrageSousGroupeFiche — editorial app copy vs retained factual clauses', () => {
  it('returns app-owned editorial framing without any metadata', () => {
    const editorial = sousGroupeFiche('habitat', 'composition-du-parc')!
    expect(editorial.framing).not.toBeNull()
    expect(cadrageSousGroupeFiche(editorial)).toBe(editorial.framing)
    expect(cadrageSousGroupeFiche(editorial, undefined)).toBe(editorial.framing)
  })

  it('withholds the transport clause when metadata is absent — never a hardcoded threshold', () => {
    const transport = sousGroupeFiche('mobilite', 'offre-transports-commun')!
    expect(transport.framing).toBeNull()
    expect(cadrageSousGroupeFiche(transport)).toBeNull()
    expect(cadrageSousGroupeFiche(transport, undefined)).toBeNull()
    const metadata = metadonnees({ 'offre-transports-commun': 'Seuil de transport porté par la source.' })
    expect(cadrageSousGroupeFiche(transport, metadata)).toBe('Seuil de transport porté par la source.')
  })

  it('withholds the grant clause when metadata is absent — never a hardcoded eligibility scope', () => {
    const grants = sousGroupeFiche('programmes', 'subventions')!
    expect(grants.framing).toBeNull()
    expect(cadrageSousGroupeFiche(grants)).toBeNull()
    const metadata = metadonnees({ subventions: 'Périmètre des aides porté par la source.' })
    expect(cadrageSousGroupeFiche(grants, metadata)).toBe('Périmètre des aides porté par la source.')
  })

  it('withholds the census start year when metadata is absent and follows its verified framing', () => {
    const trajectory = sousGroupeFiche('demographie', 'trajectoire-demographique')!
    expect(trajectory.framing).toBeNull()
    expect(cadrageSousGroupeFiche(trajectory)).toBeNull()

    const metadata = metadonnees({ 'trajectoire-demographique': 'Bornage de la série porté par la source.' })
    expect(cadrageSousGroupeFiche(trajectory, metadata)).toBe('Bornage de la série porté par la source.')
  })

  it('withholds the price-per-square-metre clause when metadata is absent and follows its verified framing', () => {
    const market = sousGroupeFiche('habitat', 'marche')!
    expect(market.framing).toBeNull()
    expect(cadrageSousGroupeFiche(market)).toBeNull()

    const metadata = metadonnees({ marche: 'Périmètre du marché porté par la source.' })
    expect(cadrageSousGroupeFiche(market, metadata)).toBe('Périmètre du marché porté par la source.')
  })

  it('withholds workplace and census-scope clauses when metadata is absent and follows its verified framing', () => {
    const economy = sousGroupeFiche('economie', 'sante-et-taille')!
    expect(economy.framing).toBeNull()
    expect(cadrageSousGroupeFiche(economy)).toBeNull()

    const metadata = metadonnees({ 'sante-et-taille': 'Périmètre de l’emploi porté par la source.' })
    expect(cadrageSousGroupeFiche(economy, metadata)).toBe('Périmètre de l’emploi porté par la source.')
  })

  it('follows a changed producer clause instead of freezing the previous wording', () => {
    const transport = sousGroupeFiche('mobilite', 'offre-transports-commun')!
    const changed = metadonnees({
      'offre-transports-commun': 'Cadrage factuel du réseau fourni par le producteur.',
    })
    expect(cadrageSousGroupeFiche(transport, changed)).toBe('Cadrage factuel du réseau fourni par le producteur.')
  })
})
