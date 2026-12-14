/**
 * La grille de couleurs unique (#1458) : une seule table plate sans texte —
 * union dédupliquée par hex (insensible à la casse) de TOUS les atomes
 * (`FAMILLES_ATOMES`, dans l'ordre des familles), des ensembles catégoriels
 * (`ENSEMBLES_CATEGORIELS`) puis des arrêts des préréglages d'échelle
 * (`PRESETS_ECHELLES`). Infobulle/aria = le `ariaLabel` de l'atome quand la
 * couleur en est un, le hex seul sinon.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PresetsCouleur from '@/atelier/PresetsCouleur.vue'
import { PRESETS_ECHELLES } from '@/cahier/figure/echellesCouleur'
import { ATOMES, ENSEMBLES_CATEGORIELS, FAMILLES_ATOMES, valeurAtome } from '@/couleurs/atomes'

/** L'union attendue, dans l'ordre du composant : atomes, catégoriels, échelles. */
function hexesAttendus(): string[] {
  const vus = new Set<string>()
  const out: string[] = []
  const ajoute = (hex: string) => {
    const cle = hex.toLowerCase()
    if (vus.has(cle)) return
    vus.add(cle)
    out.push(cle)
  }
  for (const famille of FAMILLES_ATOMES) for (const atome of famille.atomes) ajoute(atome.value)
  for (const ensemble of ENSEMBLES_CATEGORIELS) for (const hex of ensemble.colors) ajoute(hex)
  for (const preset of PRESETS_ECHELLES) for (const hex of preset.colors) ajoute(hex)
  return out
}

describe('PresetsCouleur — grille unique (#1458)', () => {
  it('une seule grille plate sans texte : union dédupliquée des trois sources, atomes d’abord', () => {
    const wrapper = mount(PresetsCouleur)
    // Aucun titre de famille, aucun libellé visible : la grille seule.
    expect(wrapper.text()).toBe('')
    expect(wrapper.classes()).toContain('presets-couleur')
    expect(wrapper.findAll('.ed-atomes__famille')).toHaveLength(0)
    const pastilles = wrapper.findAll('[data-preset-color]')
    const attendus = hexesAttendus()
    expect(pastilles).toHaveLength(attendus.length)
    // Ordre exact : atomes (ordre des familles) puis couleurs de preset absentes.
    expect(pastilles.map((b) => b.attributes('data-preset-color')!.toLowerCase())).toEqual(attendus)
    // Une couleur présente dans plusieurs sources n'apparaît qu'une fois.
    const hexes = pastilles.map((b) => b.attributes('data-preset-color')!.toLowerCase())
    expect(new Set(hexes).size).toBe(hexes.length)
    const partagee = '#8E85C4' // atome Démographie moyenne, aussi dans « Actuelle »
    expect(hexes.filter((h) => h === partagee.toLowerCase())).toHaveLength(1)
  })

  it('infobulle/aria : ariaLabel de l’atome si la couleur est un atome, hex seul sinon; clic émet le hex', async () => {
    const wrapper = mount(PresetsCouleur, { props: { selection: '#93bebd' } })
    const pastilles = wrapper.findAll('[data-preset-color]')

    // Couleur d'atome : name + hex via ariaLabel, sur title comme sur aria-label.
    const hexAtome = valeurAtome('mobilite', 'pale')!
    const atome = ATOMES.find((a) => a.id === 'mobilite-pale')!
    const pastilleAtome = pastilles.find((b) => b.attributes('data-preset-color')!.toLowerCase() === hexAtome.toLowerCase())!
    expect(pastilleAtome.attributes('data-atome')).toBe('mobilite-pale')
    expect(pastilleAtome.attributes('title')).toBe(atome.ariaLabel)
    expect(pastilleAtome.attributes('aria-label')).toBe(atome.ariaLabel)
    expect(atome.ariaLabel).toContain(hexAtome)

    // Preset seul (Pâle alterné) : le hex seul, sans nom d'atome.
    const cible = pastilles.find((b) => b.attributes('data-preset-color') === '#93bebd')!
    expect(cible.attributes('data-atome')).toBeUndefined()
    expect(cible.attributes('title')).toBe('#93bebd')
    expect(cible.attributes('aria-label')).toBe('#93bebd')
    // La sélection de l'hôte est soulignée (insensible à la casse).
    expect(cible.attributes('style')).toContain('outline-color: var(--accent-primary')
    expect(pastilleAtome.attributes('style')).not.toContain('outline-color: var(--accent-primary')

    await pastilleAtome.trigger('click')
    expect(wrapper.emitted('choisir')).toEqual([[pastilleAtome.attributes('data-preset-color')]])
  })

  it('la grille suit la largeur du panneau : 12 colonnes fluides, aucune largeur fixe qui déborderait sous ~297 px (#1452 revue)', () => {
    const source = readFileSync(join(process.cwd(), 'src/atelier/PresetsCouleur.vue'), 'utf8')
    // 12 pistes fluides sur toute la largeur disponible…
    expect(source).toContain('grid-template-columns: repeat(12, minmax(0, 1fr))')
    expect(source).not.toContain('repeat(12, 20px)')
    // …et des pastilles qui rétrécissent avec leur piste, carrées, 20 px à largeur de bureau.
    expect(source).toContain('.presets-couleur__pastille { width: min(20px, 100%); aspect-ratio: 1;')
  })
})
