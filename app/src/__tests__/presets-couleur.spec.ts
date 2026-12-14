/**
 * La boîte de presets partagée (#1452 revue) : une seule grille plate sans
 * texte — union dédupliquée par hex des ensembles catégoriels et des arrêts
 * des préréglages d'échelle, infobulle = le hex seul.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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
  it('une grille plate sans texte : union dédupliquée des deux familles', () => {
    const wrapper = mount(PresetsCouleur)
    // Aucun titre de rangée, aucun libellé de famille : la grille seule.
    expect(wrapper.text()).toBe('')
    const pastilles = wrapper.findAll('[data-preset-color]')
    expect(pastilles).toHaveLength(hexesUnis().size)
    // Une couleur présente dans les deux familles n'apparaît qu'une fois.
    const dansCategorie = new Set(PRESETS_PALETTES_CATEGORIELLES.flatMap((p) => p.colors.map((c) => c.toLowerCase())))
    const partagee = PRESETS_ECHELLES.flatMap((p) => p.colors).find((c) => dansCategorie.has(c.toLowerCase()))
    if (partagee) {
      const occurrences = pastilles.filter((b) => b.attributes('data-preset-color')!.toLowerCase() === partagee.toLowerCase())
      expect(occurrences).toHaveLength(1)
    }
  })

  it('un clic émet le hex choisi; infobulle = hex seul; la sélection de l’hôte est soulignée', async () => {
    const wrapper = mount(PresetsCouleur, { props: { selection: '#93bebd' } })
    const choisies = wrapper.findAll('[data-preset-color]')
    const cible = choisies.find((b) => b.attributes('data-preset-color') === '#93bebd')!
    expect(cible.attributes('style')).toContain('outline-color: var(--accent-primary')
    expect(cible.attributes('title')).toBe('#93bebd')
    const autre = choisies.find((b) => b.attributes('data-preset-color') !== '#93bebd')!
    expect(autre.attributes('style')).not.toContain('outline-color: var(--accent-primary')
    expect(autre.attributes('title')).toBe(autre.attributes('data-preset-color'))
    await autre.trigger('click')
    expect(wrapper.emitted('choisir')).toEqual([[autre.attributes('data-preset-color')]])
  })

  it('la grille suit la largeur du panneau : aucune largeur fixe qui déborderait sous ~297 px (#1452 revue)', () => {
    const source = readFileSync(join(process.cwd(), 'src/atelier/PresetsCouleur.vue'), 'utf8')
    // 12 pistes fluides sur toute la largeur disponible…
    expect(source).toContain('grid-template-columns: repeat(12, minmax(0, 1fr))')
    expect(source).not.toContain('repeat(12, 20px)')
    // …et des pastilles qui rétrécissent avec leur piste, carrées, 20 px à largeur de bureau.
    expect(source).toContain('.presets-couleur__pastille { width: min(20px, 100%); aspect-ratio: 1;')
  })
})
