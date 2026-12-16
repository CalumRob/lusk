import { mount } from '@vue/test-utils'

import { describe, expect, it } from 'vitest'

import MapLegend from '../components/carte/MapLegend.vue'
import { COULEUR_CONTOUR, COULEUR_NEUTRE } from '../carte/couleurs'
import { CARTE_TEXTES } from '../carte/content/carteContent'

/**
 * La légende de /carte sur les valeurs v2 (#1506) : les classes de l'échelle
 * (nombres déjà à l'échelle de l'unité par la loi, jamais multipliés une
 * seconde fois) et une ligne par Statut de Cellule sans valeur présent dans le
 * niveau.
 */

function montage(overrides: Record<string, unknown> = {}) {
  return mount(MapLegend, {
    props: {
      titre: 'Part de passoires thermiques',
      sousTitre: '',
      unite: '%',
      couleurs: ['#c1c1e9', '#a3a3df', '#8e85c4', '#6f67a8'],
      seuils: [20, 40, 60],
      estDivergente: false,
      statuts: [],
      ...overrides,
    },
  })
}

describe('MapLegend — la légende de la carte v2', () => {
  it('titre la légende avec le libellé de la ressource et son sous-titre de coordonnées', () => {
    const wrapper = montage({ sousTitre: 'CENTRE DE SANTÉ · 10 min' })
    expect(wrapper.find('.carte-legendes-titre').text()).toBe('Part de passoires thermiques')
    expect(wrapper.find('.carte-legendes-soustitre').text()).toBe('CENTRE DE SANTÉ · 10 min')
  })

  it('rend une classe par borne avec son intervalle et son unité, sans rescale', () => {
    const wrapper = montage()
    const gammes = wrapper.findAll('.carte-legendes-gamme')
    expect(gammes).toHaveLength(4)
    expect(gammes[0].text()).toContain('≤ 20')
    expect(gammes[1].text()).toContain('20 – 40')
    expect(gammes[2].text()).toContain('40 – 60')
    expect(gammes[3].text()).toContain('60 et +')
    expect(gammes[0].text()).toContain('%')
  })

  it('porte le signe explicite des bornes positives d’une rampe divergente', () => {
    const wrapper = montage({
      estDivergente: true,
      couleurs: ['#6b3745', '#f3ecee', '#f2f5f4', '#eff1f7', '#595a7d'],
      seuils: [-20, -5, 5, 15],
      unite: '€/an',
    })
    const gammes = wrapper.findAll('.carte-legendes-gamme')
    expect(gammes[0].text()).toContain('≤ -20')
    expect(gammes[1].text()).toContain('-20 – -5')
    expect(gammes[2].text()).toContain('-5 – +5')
    expect(gammes[3].text()).toContain('+5 – +15')
    expect(gammes[4].text()).toContain('+15 et +')
  })

  it('montre chaque statut sans valeur présent avec sa raison lecteur, jamais un zéro', () => {
    const wrapper = montage({ statuts: ['suppressed', 'not_available'] })
    const statuts = wrapper.findAll('.carte-legendes-statut')
    expect(statuts).toHaveLength(2)
    expect(statuts[0].text()).toContain('Valeur masquée selon les règles de diffusion.')
    expect(statuts[1].text()).toContain('Valeur non disponible.')
    expect(wrapper.find('.carte-legendes-statut .carte-legendes-swatch--vide').attributes('style'))
      .toContain(COULEUR_NEUTRE)
    expect(wrapper.find('.carte-legendes-statut .carte-legendes-swatch--vide').attributes('style'))
      .toContain(COULEUR_CONTOUR)
  })

  it('dit honnêtement qu’aucune valeur n’est publiée quand l’échelle est vide', () => {
    const wrapper = montage({ seuils: [], couleurs: [], valeurUnique: null, statuts: ['not_available'] })
    expect(wrapper.find('.carte-legendes-vide-texte').text()).toBe(CARTE_TEXTES.legendeSansValeur)
    expect(wrapper.findAll('.carte-legendes-gamme')).toHaveLength(0)
  })

  it('montre une classe unique quand toutes les valeurs mesurées sont égales, jamais « aucune valeur »', () => {
    const wrapper = montage({ seuils: [], couleurs: ['#a', '#b'], valeurUnique: 0, statuts: ['not_available'] })
    const gammes = wrapper.findAll('.carte-legendes-gamme')
    expect(gammes).toHaveLength(1)
    expect(gammes[0]!.text()).toContain('0')
    expect(gammes[0]!.text()).toContain('%')
    expect(wrapper.find('.carte-legendes-vide-texte').exists()).toBe(false)
  })

  it('en mode compact, montre la rampe, ses bornes et les statuts aux libellés courts', () => {
    const wrapper = montage({ compact: true, unite: '%', statuts: ['suppressed', 'not_available'] })
    expect(wrapper.find('.carte-legendes--compacte').exists()).toBe(true)
    expect(wrapper.find('.carte-legendes-barre').exists()).toBe(true)
    expect(wrapper.findAll('.carte-legendes-segment')).toHaveLength(4)
    expect(wrapper.find('.carte-legendes-bornes').text()).toContain('≤ 20')
    expect(wrapper.find('.carte-legendes-bornes').text()).toContain('60 et +')
    expect(wrapper.findAll('.carte-legendes-statut-compact').map((ligne) => ligne.text()))
      .toEqual(['Valeur masquée', 'Non disponible'])
    expect(wrapper.find('.carte-legendes-statut-compact span[title]').attributes('title'))
      .toContain('Valeur masquée selon les règles de diffusion.')
    expect(wrapper.find('.carte-legendes-entete').element.tagName).toBe('DIV')
  })

  it('se replie et se déplie au clic sur l’en-tête (aria-expanded)', async () => {
    const wrapper = montage()
    expect(wrapper.find('.carte-legendes-entete').attributes('aria-expanded')).toBe('true')
    await wrapper.find('.carte-legendes-entete').trigger('click')
    expect(wrapper.find('.carte-legendes-entete').attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('.carte-legendes-chevron').classes()).toContain('est-replie')
    await wrapper.find('.carte-legendes-entete').trigger('click')
    expect(wrapper.find('.carte-legendes-entete').attributes('aria-expanded')).toBe('true')
  })
})
