/**
 * « Ajouter une figure » (#1272) : les Préréglages d'abord, puis la grammaire
 * ouverte ; deux recherches donnent deux Cellules entièrement adressées et
 * l'ajout est un Préréglage en données, pas un type codé.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import FigureBuilder from '@/cahier/figure/FigureBuilder.vue'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { atelierDiscoveryFixture } from './helpers/atelierFixtures'

function monte(discovery: readonly FigureDiscoveryResource[] = atelierDiscoveryFixture) {
  return mount(FigureBuilder, {
    props: { discovery, loading: false, error: null },
  })
}

describe('constructeur de figure — Préréglages puis grammaire', () => {
  it('offre le nuage en Préréglage, avec sa marque et ses encodages', () => {
    const wrapper = monte()
    expect(wrapper.text()).toContain('Préréglages')
    expect(wrapper.get('.prereglage__label').text()).toBe('Nuage de points')
    expect(wrapper.text()).toContain('Ouvrir la grammaire')
    wrapper.unmount()
  })

  it('ouvre la grammaire, choisit deux Cellules et ajoute une Figure', async () => {
    const wrapper = monte()
    await wrapper.get('.prereglage').trigger('click')

    expect(wrapper.text()).toContain('Grammaire de la figure')
    expect(wrapper.text()).toContain('Marque')
    expect(wrapper.get('.constructeur-figure__ajouter').attributes('disabled')).toBeDefined()

    const x = wrapper.get('#figure-x-q')
    await x.setValue('médecin vélo 15')
    expect(wrapper.findAll('#figure-x-list .resultat').length).toBeGreaterThan(0)
    await wrapper.findAll('#figure-x-list .resultat')[0]!.trigger('click')

    const y = wrapper.get('#figure-y-q')
    await y.setValue('65-79 femmes')
    expect(wrapper.findAll('#figure-y-list .resultat').length).toBeGreaterThan(0)
    await wrapper.findAll('#figure-y-list .resultat')[0]!.trigger('click')

    const ajouter = wrapper.get('.constructeur-figure__ajouter')
    expect(ajouter.attributes('disabled')).toBeUndefined()
    await ajouter.trigger('click')

    const figure = wrapper.emitted('save')![0]![0] as CahierFigureSpec
    expect(figure.prereglage).toBe('nuage')
    expect(figure.mark).toBe('point')
    expect(figure.rows).toEqual({ kind: 'level', level: 'commune' })
    expect(figure.encodings.x).toMatchObject({
      resource: 'aedar_territorial_aggregate',
      coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2' },
    })
    expect(figure.encodings.y).toEqual({ resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } })
    expect(figure.display).toEqual({ title: true, axisTitles: true, legend: true, sources: true })
    wrapper.unmount()
  })

  it('change de niveau et garde les deux Cellules quand les deux ressources y sont publiées', async () => {
    const wrapper = monte()
    await wrapper.get('.prereglage').trigger('click')
    await wrapper.get('.constructeur-figure__niveau select').setValue('epci')
    await wrapper.get('#figure-x-q').setValue('médecin vélo 15')
    await wrapper.findAll('#figure-x-list .resultat')[0]!.trigger('click')
    await wrapper.get('#figure-y-q').setValue('65-79 femmes')
    await wrapper.findAll('#figure-y-list .resultat')[0]!.trigger('click')
    await wrapper.get('.constructeur-figure__ajouter').trigger('click')

    const figure = wrapper.emitted('save')![0]![0] as CahierFigureSpec
    expect(figure.rows.level).toBe('epci')
    wrapper.unmount()
  })

  it('retire une Cellule que le nouveau niveau ne publie pas, et le dit', async () => {
    const discovery = atelierDiscoveryFixture.map((resource) =>
      resource.resource_id === 'structure_age'
        ? { ...resource, allowed_levels: ['commune'] }
        : resource)
    const wrapper = monte(discovery)
    await wrapper.get('.prereglage').trigger('click')
    await wrapper.get('#figure-x-q').setValue('médecin vélo 15')
    await wrapper.findAll('#figure-x-list .resultat')[0]!.trigger('click')
    await wrapper.get('#figure-y-q').setValue('65-79 femmes')
    await wrapper.findAll('#figure-y-list .resultat')[0]!.trigger('click')

    await wrapper.get('.constructeur-figure__niveau select').setValue('epci')

    expect(wrapper.get('.constructeur-figure__message').text()).toContain('pas publiée à ce niveau')
    expect(wrapper.find('#figure-y-q').exists()).toBe(true)
    expect(wrapper.get('.constructeur-figure__ajouter').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('suit les encodages déclarés par le Préréglage, pas seulement x et y', async () => {
    const prereglage = {
      id: 'taille',
      label: 'Nuage proportionnel',
      description: 'Deux Cellules et une taille.',
      mark: 'point' as const,
      encodings: ['x', 'size'] as const,
    }
    const wrapper = mount(FigureBuilder, {
      props: { discovery: atelierDiscoveryFixture, loading: false, error: null, prereglages: [prereglage] },
    })
    await wrapper.get('.prereglage').trigger('click')
    expect(wrapper.find('#figure-x-q').exists()).toBe(true)
    expect(wrapper.find('#figure-size-q').exists()).toBe(true)
    expect(wrapper.find('#figure-y-q').exists()).toBe(false)

    await wrapper.get('#figure-x-q').setValue('médecin vélo 15')
    await wrapper.findAll('#figure-x-list .resultat')[0]!.trigger('click')
    await wrapper.get('#figure-size-q').setValue('densité')
    await wrapper.findAll('#figure-size-list .resultat')[0]!.trigger('click')
    await wrapper.get('.constructeur-figure__ajouter').trigger('click')

    const figure = wrapper.emitted('save')![0]![0] as CahierFigureSpec
    expect(figure.prereglage).toBe('taille')
    expect(figure.encodings.x).toBeDefined()
    expect(figure.encodings.size).toBeDefined()
    expect(figure.encodings.y).toBeUndefined()
    wrapper.unmount()
  })

  it('revient aux Préréglages sans garder le brouillon', async () => {
    const wrapper = monte()
    await wrapper.get('.prereglage').trigger('click')
    await wrapper.get('#figure-x-q').setValue('médecin vélo 15')
    await wrapper.findAll('#figure-x-list .resultat')[0]!.trigger('click')
    await wrapper.get('.constructeur-figure__retour').trigger('click')
    expect(wrapper.text()).toContain('Préréglages')
    expect(wrapper.find('.prereglage').exists()).toBe(true)
    wrapper.unmount()
  })

  it('montre l’état de chargement puis l’erreur avec une nouvelle tentative', async () => {
    const chargement = mount(FigureBuilder, {
      props: { discovery: [], loading: true, error: null },
    })
    expect(chargement.text()).toContain('Chargement des variables publiées')
    chargement.unmount()

    const erreur = mount(FigureBuilder, {
      props: { discovery: [], loading: false, error: 'Indisponible.' },
    })
    expect(erreur.text()).toContain('Indisponible.')
    await erreur.get('.constructeur-figure__retry').trigger('click')
    expect(erreur.emitted('retry')).toHaveLength(1)
    erreur.unmount()
  })
})
