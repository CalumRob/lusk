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
    inclineLabels: false,
    barWidth: 'moyenne',
    repere: null,
    nameSource: 'cellule',
    colourSource: 'cellule',
    sharedName: '',
    unit: '%',
    minimum: 0,
    maximum: 100,
    ticks: [0, 50, 100],
    bars: [
      { id: 'b1', key: 'b1', name: 'Accès en voiture', territory: { id: '22001', type: 'commune', nom: 'Commune A' }, total: 50, missing: false, sourceIndex: 0,
        segments: [{ key: 's1', cellLabel: 'Accès en voiture', value: 50, reason: null, unit: '%', fill: '#111111', fraction: 1 }] },
      { id: 'b2', key: 'b2', name: 'Accès à vélo', territory: { id: '22001', type: 'commune', nom: 'Commune A' }, total: null, missing: true, sourceIndex: 1,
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

  it('le repère est dessiné APRès les barres (au-dessus des données), avant l’infobulle (#1369)', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ repere: { value: 42, label: 'Moyenne', axis: 'y' } }) } })
    const svg = wrapper.find('svg').element
    const enfants = [...svg.children]
    const rangRepere = enfants.findIndex((el) => el.querySelector('[data-repere]') ?? el.getAttribute?.('data-repere'))
    const rangsBarres = enfants
      .map((el, i) => (el.querySelector?.('[data-barre]') ? i : -1))
      .filter((i) => i >= 0)
    expect(rangRepere).toBeGreaterThan(Math.max(...rangsBarres))
    expect(wrapper.find('[data-repere]').exists()).toBe(true)
  })

  it('affiche le repère et la piste 0–100 % seulement quand ils existent', () => {
    const sans = mount(CahierBarChart, { props: { bars: modele() } })
    expect(sans.find('[data-repere]').exists()).toBe(false)
    expect(sans.find('[data-piste]').exists()).toBe(false)
    const avec = mount(CahierBarChart, { props: { bars: modele({ percentScale: true, repere: { value: 42, label: 'Moyenne', axis: 'y' } }) } })
    expect(avec.find('[data-repere]').text()).toContain('Moyenne')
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

  it('enroule les noms sur plusieurs lignes au lieu de les couper', () => {
    const barres = Array.from({ length: 8 }, (_, i) => ({
      ...modele().bars[0]!, id: `b${i}`, key: `b${i}`, sourceIndex: i,
      name: 'Longueur du réseau à pied ou en transports en commun',
    }))
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ bars: barres }) } })
    expect(wrapper.findAll('.cahier-barres__nom tspan').length).toBeGreaterThan(8)
  })

  it('en toile, une barre est un bouton : clic et clavier la sélectionnent par son id, + ajoute', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele(), interactive: true } })
    const barre = wrapper.find('[data-barre="0"]')
    expect(barre.attributes('role')).toBe('button')
    expect(barre.attributes('data-barre-id')).toBe('b1')
    await barre.trigger('click')
    expect(wrapper.emitted('selectBar')![0]).toEqual(['b1'])
    await barre.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('selectBar')![1]).toEqual(['b1'])
    await wrapper.find('[data-ajouter-axe]').trigger('click')
    expect(wrapper.emitted('addBar')).toHaveLength(1)
  })

  it('sous un tri, le glisser nomme les barres par leur id, jamais par leur place dessinée', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ sort: 'descendant' }), interactive: true } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => ({ width: 640, height: 340, left: 0, top: 0, right: 640, bottom: 340, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    await wrapper.find('[data-barre="0"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 600, clientY: 0 })
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.emitted('reorder')!.at(-1)).toEqual(['b1', 'b2'])
  })

  it('n\'imprime aucune valeur sur les barres : elle vit dans l\'infobulle partagée', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele() } })
    expect(wrapper.find('.cahier-barres__valeur').exists()).toBe(false)
    expect(wrapper.find('[data-barre="0"]').text()).not.toContain('50')
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    const infobulle = wrapper.find('.cahier-figure-tooltip')
    expect(infobulle.exists()).toBe(true)
    expect(infobulle.text()).toContain('Accès en voiture')
    expect(infobulle.text()).toContain('50 %')
    await wrapper.find('[data-barre="0"]').trigger('pointerleave', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
  })

  it('l\'infobulle d\'une pile liste ses segments et leur total ; une barre absente se dit non disponible', async () => {
    const pile = modele({ bars: [{
      key: 'p', id: 'p', name: 'Pile', territory: null, total: 70, missing: false, sourceIndex: 0,
      segments: [
        { key: 'a', cellLabel: 'Voiture', value: 50, reason: null, unit: '%', fill: '#111111', fraction: 0.7 },
        { key: 'b', cellLabel: 'Vélo', value: 20, reason: null, unit: '%', fill: '#222222', fraction: 0.3 },
      ],
    }, modele().bars[1]!] })
    const wrapper = mount(CahierBarChart, { props: { bars: pile } })
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').text()).toContain('Total')
    expect(wrapper.find('.cahier-figure-tooltip').text()).toContain('70 %')
    await wrapper.find('[data-barre="1"]').trigger('pointerenter', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').text()).toContain('non disponible')
  })

  it('en Lignes, les barres sont dessinées horizontalement avec le cadre partagé', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ orientation: 'lignes' }) } })
    const segment = wrapper.find('[data-segment]')
    expect(Number(segment.attributes('height'))).toBeGreaterThan(0)
    expect(Number(segment.attributes('width'))).toBeGreaterThan(Number(segment.attributes('height')) / 4)
    expect(wrapper.find('.cahier-figure-axes').exists()).toBe(true)
    expect(wrapper.find('.cahier-figure-axis-labels').exists()).toBe(true)
  })

  it('la légende n\'est plus dessinée ici : c\'est le texte de légende de la Figure', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele() } })
    expect(wrapper.find('.cahier-barres__legende').exists()).toBe(false)
  })

  it('une hauteur explicite dessine un aperçu moitié moindre que la figure normale', () => {
    const normale = mount(CahierBarChart, { props: { bars: modele(), height: 'normal' } })
    const apercu = mount(CahierBarChart, { props: { bars: modele(), height: 'normal', heightPx: 170 } })
    expect(normale.find('svg').attributes('viewBox')).toContain('0 0 640 340')
    expect(apercu.find('svg').attributes('viewBox')).toContain('0 0 640 170')
  })

  it('sur la figure de la page (Modifier), l’étiquette s’édite sans mode toile', async () => {
    for (const orientation of ['colonnes', 'lignes'] as const) {
      const wrapper = mount(CahierBarChart, { props: { bars: modele({ orientation }), editableLabels: true } })
      await wrapper.find('[data-nom-barre="b2"]').trigger('click')
      const champ = wrapper.find('[data-edition-nom]')
      expect(champ.exists()).toBe(true)
      await champ.setValue('Vélo renommé')
      await champ.trigger('keydown', { key: 'Enter' })
      expect(wrapper.emitted('editBarLabel')!.at(-1)).toEqual(['b2', 'Vélo renommé'])
      expect(wrapper.emitted('selectBar')).toBeUndefined()
    }
  })

  it('un appui sur l’étiquette ne démarre pas le glisser de la barre (le clic arrive à l’édition)', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele(), interactive: true } })
    const etiquette = wrapper.find('[data-nom-barre="b1"]')
    await etiquette.trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await etiquette.trigger('click')
    expect(wrapper.find('[data-edition-nom]').exists()).toBe(true)
    expect(wrapper.emitted('reorder')).toBeUndefined()
  })

  it('la largeur réglée change l’épaisseur des barres, en Colonnes comme en Lignes (#1369)', () => {
    const largeurDe = (barWidth: 'fine' | 'moyenne' | 'large', orientation: 'colonnes' | 'lignes') => {
      const w = mount(CahierBarChart, { props: { bars: modele({ barWidth, orientation }) } })
      const segment = w.find('[data-segment]')
      return Number(segment.attributes(orientation === 'colonnes' ? 'width' : 'height'))
    }
    for (const orientation of ['colonnes', 'lignes'] as const) {
      expect(largeurDe('fine', orientation)).toBeLessThan(largeurDe('moyenne', orientation))
      expect(largeurDe('moyenne', orientation)).toBeLessThan(largeurDe('large', orientation))
    }
  })

  it('annonce sa boîte de titre tourné, celle de la géométrie réelle', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele(), height: 'normal', yTitle: 'Unité' } })
    const boite = wrapper.emitted('geometry')!.at(-1)![0] as { plotHeight: number; bottomMargin: number }
    expect(boite.plotHeight).toBeGreaterThan(100)
    expect(boite.bottomMargin).toBeGreaterThanOrEqual(58)
  })

  it('« Étiquettes inclinées » tourne les noms à −45° en Colonnes seulement', () => {
    const incline = mount(CahierBarChart, { props: { bars: modele({ inclineLabels: true }) } })
    expect(incline.find('[data-nom-barre="b1"]').attributes('transform')).toContain('rotate(-45')
    const lignes = mount(CahierBarChart, { props: { bars: modele({ inclineLabels: true, orientation: 'lignes' }) } })
    expect(lignes.find('[data-nom-barre="b1"]').attributes('transform')).toBeUndefined()
  })

  it('inclinée, une étiquette longue se montre entière : la marge du bas grandit, jamais d’ellipse', () => {
    const long = 'Résidences principales dans la commune'
    const incline = mount(CahierBarChart, {
      props: {
        bars: modele({
          inclineLabels: true,
          bars: [{ ...modele().bars[0]!, name: long }, modele().bars[1]!],
        }),
      },
    })
    const etiquette = incline.find('[data-nom-barre="b1"]')
    expect(etiquette.text()).toContain(long)
    expect(etiquette.text()).not.toContain('…')
    const boite = incline.emitted('geometry')!.at(-1)![0] as { bottomMargin: number }
    expect(boite.bottomMargin).toBeGreaterThan(96)
  })

  it('en toile, cliquer le nom d’une barre l’édite sur place ; « auto » rend le nom automatique', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele(), interactive: true } })
    await wrapper.find('[data-nom-barre="b1"]').trigger('click')
    const champ = wrapper.find('[data-edition-nom]')
    expect(champ.exists()).toBe(true)
    await champ.setValue('Mon accès voiture')
    await champ.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('editBarLabel')!.at(-1)).toEqual(['b1', 'Mon accès voiture'])
    expect(wrapper.emitted('selectBar')!.at(-1)).toEqual(['b1'])

    const personnalisee = modele({
      bars: [{ ...modele().bars[0]!, name: 'Nom écrit', defaultName: 'Accès en voiture', customLabel: true }, modele().bars[1]!],
    })
    const vue = mount(CahierBarChart, { props: { bars: personnalisee, interactive: true } })
    await vue.find('[data-nom-barre="b1"]').trigger('click')
    expect(vue.find('[data-edition-auto]').text()).toBe('Automatique')
    await vue.find('[data-edition-auto]').trigger('click')
    expect(vue.emitted('editBarLabel')!.at(-1)).toEqual(['b1', null])
  })
})
