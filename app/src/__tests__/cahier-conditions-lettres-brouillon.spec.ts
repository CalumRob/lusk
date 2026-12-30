import { describe, expect, it } from 'vitest'

import {
  ajouterCondition, LISTE_CONDITIONS_VIDE, prochaineLettre, retirerConditionDuBrouillon,
  type ListeConditionsCahier,
} from '@/cahier/conditions/listeCahier'
import type { ConditionValeur } from '@/cahier/regles/types'

const valeur: ConditionValeur = {
  kind: 'valeur',
  cellule: { resource: 'population', coordinates: { annee: '2023' } },
  niveauMesure: 'commune',
  condition: { kind: 'au-moins', valeur: 0 },
  libre: true,
}

function listeDe(n: number): ListeConditionsCahier {
  let liste = LISTE_CONDITIONS_VIDE
  for (let i = 0; i < n; i += 1) liste = ajouterCondition(liste, valeur).liste
  return liste
}

/**
 * Une lettre est permanente une fois COMMISE (Valider, ADR-0060) : un brouillon
 * abandonné ne consomme aucune lettre du Cahier. `commises` = le compteur de la
 * liste commise à l'ouverture du brouillon.
 */
describe('lettres du brouillon de la liste des Conditions (#1654, revue propriétaire)', () => {
  it('une Condition créée dans le brouillon puis retirée rend sa lettre : la suivante est A', () => {
    const { liste, lettre } = ajouterCondition(LISTE_CONDITIONS_VIDE, valeur)
    expect(lettre).toBe('A')
    const apres = retirerConditionDuBrouillon(liste, 'A', 0)
    expect(apres.entrees).toEqual({})
    expect(apres.allouees).toBe(0)
    expect(prochaineLettre(apres)).toBe('A')
  })

  it('trois tentatives abandonnées l\'une après l\'autre : la quatrième est encore A', () => {
    let liste = LISTE_CONDITIONS_VIDE
    for (let tentative = 0; tentative < 3; tentative += 1) {
      const ajout = ajouterCondition(liste, valeur)
      liste = retirerConditionDuBrouillon(ajout.liste, ajout.lettre, 0)
    }
    expect(prochaineLettre(liste)).toBe('A')
  })

  it('trois tentatives retirées dans le désordre rendent aussi toutes les lettres', () => {
    const trois = listeDe(3)
    const sansA = retirerConditionDuBrouillon(trois, 'A', 0)
    const sansAB = retirerConditionDuBrouillon(sansA, 'B', 0)
    expect(sansAB.allouees).toBe(3) // C est encore là : A et B restent des trous, jamais réattribués sous C
    const vide = retirerConditionDuBrouillon(sansAB, 'C', 0)
    expect(vide.allouees).toBe(0)
    expect(prochaineLettre(vide)).toBe('A')
  })

  it('une lettre déjà COMMISE ne revient jamais, même retirée dans le brouillon', () => {
    const deux = listeDe(2)
    const sansB = retirerConditionDuBrouillon(deux, 'B', 2)
    expect(sansB.entrees.B).toBeUndefined()
    expect(sansB.allouees).toBe(2)
    expect(prochaineLettre(sansB)).toBe('C')
  })

  it('mélange commis / non commis : seules les lettres au-delà du compteur commis sont rendues', () => {
    const quatre = listeDe(4) // A, B commises ; C, D créées dans le brouillon
    const sansD = retirerConditionDuBrouillon(quatre, 'D', 2)
    expect(sansD.allouees).toBe(3)
    const sansCD = retirerConditionDuBrouillon(sansD, 'C', 2)
    expect(sansCD.allouees).toBe(2)
    expect(prochaineLettre(sansCD)).toBe('C')
    // Retirer A (commise) ne rend rien.
    const sansA = retirerConditionDuBrouillon(sansCD, 'A', 2)
    expect(sansA.allouees).toBe(2)
  })

  it('une lettre absente ne change rien', () => {
    const liste = listeDe(1)
    expect(retirerConditionDuBrouillon(liste, 'Z', 0)).toBe(liste)
  })
})
