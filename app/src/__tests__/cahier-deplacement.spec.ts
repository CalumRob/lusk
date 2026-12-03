import { describe, expect, it } from 'vitest'

import {
  annonceDeplacement, annonceExtremite, libellePositionDeplacement, libelleRepartition,
  poigneeDeplacementLabel,
} from '../cahier/content'
import {
  coteSurElement, deplacerElement, deplacerElementParDelta, deplacerSurElement,
} from '../cahier/deplacement'

/**
 * Le déplacement partagé (#1074, réutilisé en #1273) : Pages, Rangées et Blocs
 * passent tous par ce seul retrait/réinsertion, et l'annonce porte le même
 * cadre de position que la poignée. La liste reçue n'est jamais mutée.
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

  it('dépose sur un élément : après en descendant, avant en montant', () => {
    const avant = ['a', 'b', 'c', 'd']
    expect(deplacerSurElement(avant, 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(deplacerSurElement(avant, 3, 1)).toEqual(['a', 'd', 'b', 'c'])
    expect(deplacerSurElement(avant, 1, 1)).toBe(avant)
    expect(coteSurElement(0, 2)).toBe('apres')
    expect(coteSurElement(3, 1)).toBe('avant')
  })
})

describe('déplacement — une seule annonce, quel que soit l’élément', () => {
  const bloc = {
    nom: 'Bloc' as const,
    position: 2,
    total: 3,
    colonne: { position: 1, total: 2 },
    rangee: { position: 3, total: 4 },
  }

  it('nomme la position dans le cadre de la colonne et de la Rangée', () => {
    expect(libellePositionDeplacement(bloc)).toBe('Bloc 2 sur 3, colonne 1 sur 2, rangée 3 sur 4')
    expect(poigneeDeplacementLabel(bloc)).toContain('Bloc 2 sur 3, colonne 1 sur 2, rangée 3 sur 4')
    expect(poigneeDeplacementLabel(bloc)).toContain('gauche et droite entre colonnes')
    expect(annonceDeplacement(bloc)).toBe('Bloc déplacé : 2 sur 3, colonne 1 sur 2, rangée 3 sur 4')
  })

  it('accorde le participe pour une Page ou une Rangée', () => {
    expect(annonceDeplacement({ nom: 'Page', position: 2, total: 3 }))
      .toBe('Page déplacée : 2 sur 3')
    expect(annonceDeplacement({ nom: 'Rangée', position: 1, total: 2 }))
      .toBe('Rangée déplacée : 1 sur 2')
  })

  it('annonce l’extrémité atteinte, et précise la colonne pour un Bloc', () => {
    expect(annonceExtremite(bloc, true)).toBe('Bloc déjà en première position dans sa colonne')
    expect(annonceExtremite({ nom: 'Rangée', position: 1, total: 2 }, false))
      .toBe('Rangée déjà en dernière position')
  })

  it('décrit une répartition en parts du total', () => {
    expect(libelleRepartition([1, 1])).toBe('50 % · 50 %')
    expect(libelleRepartition([2, 1])).toBe('67 % · 33 %')
    expect(libelleRepartition([1, 1, 1])).toBe('33 % · 33 % · 33 %')
  })
})
