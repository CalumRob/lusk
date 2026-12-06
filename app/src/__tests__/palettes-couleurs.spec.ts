import { describe, expect, it } from 'vitest'

import { GROUPES_COULEURS_PREDEFINIES, IDS_GROUPES_COULEURS_PREDEFINIES } from '@/cahier/palettesCouleurs'
import { COULEUR_CYCLE_PARTAGE } from '@/styles/editorialPageRoles'
import { THEMES_CANONIQUES } from '@/payload/types'

describe('palettes de couleurs prédéfinies', () => {
  it('contient chaque groupe déclaré', () => {
    expect(IDS_GROUPES_COULEURS_PREDEFINIES).toEqual(['texte', 'themes', 'modes-mobilite', 'figure'])
  })

  it('contient les accents des 6 thèmes depuis la source', () => {
    const themes = GROUPES_COULEURS_PREDEFINIES.find((g) => g.id === 'themes')
    expect(themes?.couleurs.map((c) => c.value)).toEqual(
      THEMES_CANONIQUES.map((t) => `var(--theme-${t}-line)`),
    )
  })

  it('contient les modes Mobilité (mode-*, cahier-mode-*) et la couleur cycle partagé', () => {
    const modes = GROUPES_COULEURS_PREDEFINIES.find((g) => g.id === 'modes-mobilite')
    const values = modes?.couleurs.map((c) => c.value) ?? []
    expect(values).toContain('var(--mode-transit)')
    expect(values).toContain('var(--mode-bike)')
    expect(values).toContain('var(--mode-car)')
    expect(values).toContain('var(--cahier-mode-foot)')
    expect(values).toContain('var(--cahier-mode-bike)')
    expect(values).toContain('var(--cahier-mode-car)')
    expect(values).toContain(COULEUR_CYCLE_PARTAGE)
  })

  it('contient les jetons de palette figure', () => {
    const figure = GROUPES_COULEURS_PREDEFINIES.find((g) => g.id === 'figure')
    const values = figure?.couleurs.map((c) => c.value) ?? []
    expect(values).toContain('var(--color-figure-mode-foot)')
    expect(values).toContain('var(--color-figure-mode-bike)')
    expect(values).toContain('var(--color-figure-mode-car)')
  })
})
