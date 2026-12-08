import { describe, expect, it } from 'vitest'

import { fold, matchesText, words } from '@/cahier/figure/search'

describe('recherche figure — primitives partagées (#1327)', () => {
  it('plie accents et casse', () => {
    expect(fold('Médecin GÉNÉRALISTE')).toBe('medecin generaliste')
    expect(words("L'accès vélo 15")).toEqual(['l', 'acces', 'velo', '15'])
  })

  it("un jeton numérique ne matche qu'un mot numérique entier (2015 ≠ 15)", () => {
    expect(matchesText('15', 'Année 2015')).toBe(false)
    expect(matchesText('2015', 'Année 2015')).toBe(true)
  })

  it('matche par préfixe de mot', () => {
    expect(matchesText('med vel', 'Médecin généraliste vélo')).toBe(true)
    expect(matchesText('boulanger', 'Boulangerie')).toBe(true)
    expect(matchesText('boulangerie', 'Boulanger')).toBe(false)
  })
})
