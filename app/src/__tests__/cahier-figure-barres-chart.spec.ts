/**
 * Le dessin partagé d'une Figure de Barres (#1369) : rendu du modèle, jamais
 * une règle de composition. Modifier et Aperçu montent le même composant.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import type { FigureBarsModel } from '@/cahier/figure/barres/types'

function modele(override: Partial<FigureBarsModel> = {}): FigureBarsModel {
  return {
    orientation: 'colonnes',
    sort: 'manuel',
    percentScale: false,
    repere: null,
    nameSource: 'cellule',
    colourSource: 'cellule',
    unit: '%',
    minimum: 0,
    maximum: 100,
    ticks: [0, 50, 100],
    bars: [
      { key: 'b1', name: 'Accès en voiture', territory: { id: '22001', type: 'commune', nom: 'Commune A' }, total: 50, missing: false, sourceIndex: 0,
        segments: [{ key: 's1', cellLabel: 'Accès en voiture', value: 50, reason: null, unit: '%', fill: '#111111', fraction: 1 }] },
      { key: 'b2', name: 'Accès à vélo', territory: { id: '22001', type: 'commune', nom: 'Commune A' }, total: null, missing: true, sourceIndex: 1,
        segments: [{ key: 's2', cellLabel: 'Accès à vélo', value: null, reason: 'Valeur absente.', unit: '%', fill: '#222222', fraction: 0 }] },
    ],
    legend: [
      { key: 's1', label: 'Accès en voiture', color: '#111111', missing: false },
      { key: 's2', label: 'Accès à vélo', color: '#222222', missing: true },
    ],
    emptyText: null,
    toutesIndisponibles: false,
    ...override,
  }
}

describe('CahierBarChart', () => {
  it('dessine un segment par valeur et garde la barre absente avec son nom', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele() } })
    expect(wrapper.findAll('[data-segment]')).toHaveLength(1)
    expect(wrapper.find('[data-barre="1"]').attributes('data-indisponible')).toBe('')
    expect(wrapper.find('[data-barre="1"]').text()).toContain('Accès à vélo')
    expect(wrapper.find('[data-barre="1"]').text()).toContain('non disponible')
    expect(wrapper.find('[data-barre="0"]').attributes('data-total')).toBe('50')
  })

  it('affiche le repère et la piste 0–100 % seulement quand ils existent', () => {
    const sans = mount(CahierBarChart, { props: { bars: modele() } })
    expect(sans.find('.cahier-barres__repere').exists()).toBe(false)
    expect(sans.find('[data-piste]').exists()).toBe(false)
    const avec = mount(CahierBarChart, { props: { bars: modele({ percentScale: true, repere: { value: 42, label: 'Moyenne' } }) } })
    expect(avec.find('.cahier-barres__repere').text()).toContain('Moyenne')
    expect(avec.find('[data-piste="100"]').exists()).toBe(true)
  })

  it('en Lignes, les barres restent les mêmes', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ orientation: 'lignes' }) } })
    expect(wrapper.attributes('data-orientation')).toBe('lignes')
    expect(wrapper.findAll('[data-barre]')).toHaveLength(2)
  })

  it('absent dans un Modèle quand rien n’est disponible, honnête dans le Cahier', () => {
    const vide = modele({ bars: [], toutesIndisponibles: true, emptyText: 'Données non disponibles pour ce territoire.' })
    const modeleVue = mount(CahierBarChart, { props: { bars: vide, mode: 'modele' } })
    expect(modeleVue.find('.cahier-barres').exists()).toBe(false)
    const lecteur = mount(CahierBarChart, { props: { bars: vide, mode: 'lecteur' } })
    expect(lecteur.text()).toContain('Données non disponibles pour ce territoire.')
  })

  it('la légende signale « non disponible » et se cache quand Afficher la retire', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele() } })
    expect(wrapper.find('.cahier-barres__legende').text()).toContain('Accès à vélo · non disponible')
    const sansLegende = mount(CahierBarChart, { props: { bars: modele(), showLegend: false } })
    expect(sansLegende.find('.cahier-barres__legende').exists()).toBe(false)
  })
})
