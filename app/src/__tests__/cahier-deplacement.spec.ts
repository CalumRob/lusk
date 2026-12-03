import { describe, expect, it } from 'vitest'

import { annonceDeplacement, annonceExtremite, libelleRepartition } from '../cahier/content'
import { deplacerElement, deplacerElementParDelta } from '../cahier/deplacement'

/**
 * Le déplacement partagé (#1074, réutilisé en #1273) : Pages, Rangées et Blocs
 * passent tous par ce seul retrait/réinsertion, et l'annonce porte la même
 * position que le résultat. La liste reçue n'est jamais mutée.
 */
describe('déplacement — une seule opération de liste', () => {
  const liste = () => ['a', 'b', 'c', 'd']

  it('place l’élément avant l’index visé, sans muter la liste reçue', () => {
    const avant = liste()
    expect(deplacerElement(avant, 0, 2)).toEqual(['b', 'a', 'c', 'd'])
    expect(deplacerElement(avant, 3, 1)).toEqual(['a', 'd', 'b', 'c'])
    expect(avant).toEqual(liste())
  })

  it('ne change rien pour un dépôt sur soi-même ou hors des bornes', () => {
    const avant = liste()
    expect(deplacerElement(avant, 1, 1)).toBe(avant)
    expect(deplacerElement(avant, 1, 2)).toBe(avant)
    expect(deplacerElement(avant, -1, 0)).toBe(avant)
    expect(deplacerElement(avant, 0, 9)).toBe(avant)
  })

  it('déplace d’un cran et s’arrête aux extrémités', () => {
    const avant = liste()
    expect(deplacerElementParDelta(avant, 1, 1)).toEqual(['a', 'c', 'b', 'd'])
    expect(deplacerElementParDelta(avant, 1, -1)).toEqual(['b', 'a', 'c', 'd'])
    expect(deplacerElementParDelta(avant, 0, -1)).toBe(avant)
    expect(deplacerElementParDelta(avant, 3, 1)).toBe(avant)
  })
})

describe('déplacement — une seule annonce, quel que soit l’élément', () => {
  it('accorde le participe et nomme la position sur le total', () => {
    expect(annonceDeplacement('Page', 2, 3)).toBe('Page déplacée en position 2 sur 3')
    expect(annonceDeplacement('Rangée', 1, 2)).toBe('Rangée déplacée en position 1 sur 2')
    expect(annonceDeplacement('Bloc', 3, 4)).toBe('Bloc déplacé en position 3 sur 4')
  })

  it('annonce l’extrémité atteinte', () => {
    expect(annonceExtremite('Bloc', true)).toBe('Bloc déjà en première position')
    expect(annonceExtremite('Rangée', false)).toBe('Rangée déjà en dernière position')
  })

  it('décrit une répartition en parts du total', () => {
    expect(libelleRepartition([1, 1])).toBe('50 % · 50 %')
    expect(libelleRepartition([2, 1])).toBe('67 % · 33 %')
    expect(libelleRepartition([1, 1, 1])).toBe('33 % · 33 % · 33 %')
  })
})
