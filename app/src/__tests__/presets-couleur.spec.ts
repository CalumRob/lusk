/**
 * La boîte de presets partagée (#1452 revue) : ensembles catégoriels et arrêts
 * des préréglages d'échelle, dédupliqués par hex entre les deux familles,
 * un seul composant pour la couleur de catégorie et pour les arrêts.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PresetsCouleur from '@/atelier/PresetsCouleur.vue'
import { PRESETS_ECHELLES, PRESETS_PALETTES_CATEGORIELLES } from '@/cahier/figure/echellesCouleur'

function hexesUnis(): Set<string> {
  const vus = new Set<string>()
  for (const preset of [...PRESETS_PALETTES_CATEGORIELLES, ...PRESETS_ECHELLES]) {
    for (const hex of preset.colors) vus.add(hex.toLowerCase())
  }
  return vus
}

describe('PresetsCouleur', () => {
  it('rend les deux rangées labellées, dédupliquées par hex entre les familles', () => {
    const wrapper = mount(PresetsCouleur)
    expect(wrapper.text()).toContain('Catégorielles')
    expect(wrapper.text()).toContain('Échelles')
    const pastilles = wrapper.findAll('[data-preset-color]')
    expect(pastilles).toHaveLength(hexesUnis().size)
    // Une couleur présente dans les deux familles n'apparaît qu'une fois, côté Catégorielles.
    const dansCategorie = new Set(PRESETS_PALETTES_CATEGORIELLES.flatMap((p) => p.colors.map((c) => c.toLowerCase())))
    const partagee = PRESETS_ECHELLES.flatMap((p) => p.colors).find((c) => dansCategorie.has(c.toLowerCase()))
    if (partagee) {
      const occurrences = pastilles.filter((b) => b.attributes('data-preset-color')!.toLowerCase() === partagee.toLowerCase())
      expect(occurrences).toHaveLength(1)
      expect(occurrences[0]!.element.closest('[aria-label="Catégorielles"]')).toBeTruthy()
    }
  })

  it('un clic émet le hex choisi; la sélection de l’hôte est soulignée', async () => {
    const wrapper = mount(PresetsCouleur, { props: { selection: '#93bebd' } })
    const choisies = wrapper.findAll('[data-preset-color]')
    const cible = choisies.find((b) => b.attributes('data-preset-color') === '#93bebd')!
    expect(cible.attributes('style')).toContain('outline-color: var(--accent-primary')
    const autre = choisies.find((b) => b.attributes('data-preset-color') !== '#93bebd')!
    expect(autre.attributes('style')).not.toContain('outline-color: var(--accent-primary')
    await autre.trigger('click')
    expect(wrapper.emitted('choisir')).toEqual([[autre.attributes('data-preset-color')]])
    // Infobulle : hex et nom de l'ensemble source.
    expect(autre.attributes('title')).toMatch(/^#[0-9a-fA-F]{6} — /)
  })
})
