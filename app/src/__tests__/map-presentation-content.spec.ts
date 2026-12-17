import { describe, expect, it } from 'vitest'

import { groupesCouchesCarte } from '../fiche/content/ficheGrammar'
describe('groupement éditorial des couches carte', () => {
  it('projette l’ordre des lectures et indicateurs depuis la grammaire partagée', () => {
    expect(groupesCouchesCarte('mobilite')).toEqual([
      { key: 'acces-aux-services', label: 'L’accès aux services', storyFields: [], resourceKeys: [] },
      {
        key: 'partage-de-lespace-public',
        label: 'Le partage de l’espace public',
        storyFields: [],
        resourceKeys: [
          'reseaux', 'reseaux_par_habitant', 'surface_reseaux_routiers', 'places_stationnement_velo_1000',
          'places_stationnement_voiture_1000', 'stationnement_velo_par_voiture', 'offre_cyclable',
          'voitures_menage', 'bornes_recharge', 'bornes_ev_par_station_service',
        ],
      },
      {
        key: 'offre-transports-commun', label: 'L’offre de transports en commun', storyFields: [],
        resourceKeys: ['offre_tc', 'raccordement_tc', 'raccordement_courbe', 'raccordement_reference'],
      },
    ])
  })

  it('retains declared reading-field order and subgroup labels without resolving values', () => {
    expect(groupesCouchesCarte('demographie')).toEqual([
      {
        key: 'etat-de-la-population',
        label: 'État de la population',
        storyFields: [],
        resourceKeys: ['densite', 'structure_age', 'taille_menages'],
      },
      {
        key: 'trajectoire-demographique',
        label: 'Trajectoire démographique',
        storyFields: ['taux_solde_naturel', 'taux_solde_migratoire'],
        resourceKeys: ['evolution_1968'],
      },
    ])
  })

  it('declares no map eligibility, availability or status in its editorial projection', () => {
    const mobilityGroups = groupesCouchesCarte('mobilite')
    expect(JSON.stringify(mobilityGroups)).not.toMatch(/map_layers|availability|eligible|status/i)
    expect(mobilityGroups.flatMap((group) => group.resourceKeys)).toContain('raccordement_courbe')
  })
})
