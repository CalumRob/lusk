import { describe, expect, it } from 'vitest'

import { LIENS_LISTES, NOMS_THEMES, NOMS_TYPES, THEME_DEFAUT } from '../fiche/onglets'

/**
 * The fiche's shared theme/type vocabulary. The theme tabs and their a11y
 * ids retired with the v1 theme pages (#1507); the theme labels remain
 * app-owned presentation for the Cahier/Atelier groupings.
 */

describe('onglets — the shared theme/type vocabulary', () => {
  it('labels every canonical theme in French', () => {
    expect(NOMS_THEMES).toEqual({
      mobilite: 'Mobilité',
      demographie: 'Démographie',
      habitat: 'Habitat',
      economie: 'Économie',
      milieux: 'Milieux',
      // le libellé officiel du jeu de données — jamais « Programmes & financements »
      programmes: 'Programmes et subventions',
    })
  })

  it('defaults the fiche to Programmes without a theme parameter', () => {
    expect(THEME_DEFAUT).toBe('programmes')
  })

  it('labels every territory type in French', () => {
    expect(NOMS_TYPES).toEqual({
      commune: 'Commune',
      epci: 'EPCI',
      departement: 'Département',
      region: 'Région',
    })
  })

  it('links each list page and gives the région no list page', () => {
    expect(LIENS_LISTES.commune).toEqual({ nom: 'Les communes', chemin: '/communes' })
    expect(LIENS_LISTES.epci).toEqual({ nom: 'Les EPCI', chemin: '/epcis' })
    expect(LIENS_LISTES.departement).toEqual({ nom: 'Les départements', chemin: '/departements' })
    expect(LIENS_LISTES.region).toBeNull()
  })
})
