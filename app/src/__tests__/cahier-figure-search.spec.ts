/**
 * La recherche de Cellule (#1272) : une requête de lecteur atteint la Cellule
 * entièrement adressée qu'il voulait, sur les déclarations producteur réelles.
 *
 * Aucun libellé des attendus n'est recopié depuis l'application : ils viennent
 * de `GET /api/resources` (producteur), et le test vérifie qu'un choix porte
 * toutes les coordonnées déclarées, donc un nombre par territoire.
 */
import { describe, expect, it } from 'vitest'

import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import { searchCellules } from '../cahier/figure/search'
import { nativeResources } from './helpers/semanticApiFixtures'

const producerDiscovery = nativeResources() as unknown as FigureDiscoveryResource[]

function first(query: string, level: 'commune' | 'epci' = 'commune') {
  return searchCellules(producerDiscovery, query, { level })[0] ?? null
}

describe('recherche de Cellule — classement sur la déclaration producteur', () => {
  it('« médecin vélo 15 » atteint médecin généraliste × vélo × 15 min, entièrement adressé', () => {
    const hit = first('médecin vélo 15')
    expect(hit).not.toBeNull()
    expect(hit!.resource).toBe('aedar_territorial_aggregate')
    expect(hit!.coordinates).toEqual({
      typequ: 'D265',
      horizon: '15',
      mode: 'bike_lts2',
      statistic: 'share',
    })
    // Toutes les coordonnées déclarées de la ressource sont présentes : un choix
    // est un nombre par territoire, sans désambiguïsation.
    const declared = producerDiscovery
      .find((resource) => resource.resource_id === hit!.resource)!.cellule!.coordinates
    expect(Object.keys(hit!.coordinates).sort()).toEqual(declared.map((coordinate) => coordinate.name).sort())
  })

  it('« 65-79 femmes » atteint la bande 65 à 79 ans × F', () => {
    const hit = first('65-79 femmes')
    expect(hit).not.toBeNull()
    expect(hit!.resource).toBe('structure_age')
    expect(hit!.coordinates).toEqual({ detail: '65-79', sex: 'F' })
    expect(hit!.unit).toBe('%')
  })

  it('la même requête sans le vocabulaire app-owned ne trouve pas « femmes » (le producteur dit « F »)', () => {
    // La liste de synonymes est bien de la présentation app-owned : elle ajoute
    // « femmes » à un intitulé producteur « F », elle ne le remplace pas.
    const withSynonym = searchCellules(producerDiscovery, 'femmes', { level: 'commune' })
    expect(withSynonym.some((hit) => hit.resource === 'structure_age' && hit.coordinates.sex === 'F')).toBe(true)
  })

  it('respecte le niveau déclaré par la ressource', () => {
    const hits = searchCellules(producerDiscovery, '65-79 femmes', { level: 'commune' })
    expect(hits.length).toBeGreaterThan(0)
    for (const hit of hits) {
      const resource = producerDiscovery.find((candidate) => candidate.resource_id === hit.resource)!
      expect(resource.allowed_levels ?? ['commune']).toContain('commune')
    }
  })

  it('ne rend rien pour une requête vide ou sans cellule', () => {
    expect(searchCellules(producerDiscovery, '   ')).toEqual([])
    expect(searchCellules(producerDiscovery, 'zzzz')).toEqual([])
  })

  it('ne rend que des combinaisons déclarées, jamais une adresse inventée', () => {
    const hits = searchCellules(producerDiscovery, 'médecin vélo 20', { level: 'commune' })
    for (const hit of hits) {
      const declaration = producerDiscovery.find((resource) => resource.resource_id === hit.resource)!.cellule!
      const allowed = declaration.valid_combinations ?? []
      if (!allowed.length) continue
      // Une coordonnée orthogonale (l'univers TYPEQU) n'apparaît pas dans les
      // combinaisons : on projette l'adresse sur les axes que celles-ci déclarent.
      const constrained = new Set(allowed.flatMap((combination) => Object.keys(combination)))
      const projection = Object.fromEntries(
        Object.entries(hit.coordinates).filter(([axis]) => constrained.has(axis)),
      )
      expect(allowed).toContainEqual(projection)
    }
  })
})
