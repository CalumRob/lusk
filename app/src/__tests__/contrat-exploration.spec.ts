import { describe, expect, it } from 'vitest'

import { PARAM_THEME, lienFiche } from '../fiche/contratExploration'

/**
 * Le contrat de lien vers la fiche (#505). La passarelle fiche ↔ Page
 * d'indicateur (paramètres de query, niveaux comparables, route nommée de la
 * page) est retirée avec les Pages d'indicateur (#1507) ; seul le lien de
 * retour vers la fiche demeure.
 */

describe('contratExploration — le paramètre de thème du lien vers la fiche', () => {
  it('nomme le paramètre de query du thème actif', () => {
    expect(PARAM_THEME).toBe('theme')
  })
})

describe('lienFiche — le lien vers la fiche d’un territoire', () => {
  it('construit le chemin canonique de la fiche', () => {
    expect(lienFiche({ territoire: '22001', type: 'commune' })).toBe('/territoire/commune/22001')
  })

  it('préserve le thème actif dans la query — jamais un aller sans retour', () => {
    expect(lienFiche({ territoire: '200000001', type: 'epci' }, 'mobilite')).toBe(
      '/territoire/epci/200000001?theme=mobilite',
    )
    expect(lienFiche({ territoire: '29', type: 'departement' }, 'demographie')).toBe(
      '/territoire/departement/29?theme=demographie',
    )
  })
})
