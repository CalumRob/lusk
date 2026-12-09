import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import BoutonTerritoire from '@/cahier/BoutonTerritoire.vue'
import type { Territoire } from '@/payload/types'

const territoires = Array.from({ length: 10 }, (_, index) => ({
  territoire: `22${String(index).padStart(3, '0')}`,
  type: 'commune',
  nom: `Commune ${index}`,
})) as Territoire[]

async function ouvrir() {
  const wrapper = mount(BoutonTerritoire, {
    props: { nom: 'Rennes', libelleVide: 'Choisir un territoire', labelAccessible: 'Territoire : Rennes', territoires, actif: '35238' },
    attachTo: document.body,
  })
  await wrapper.get('.bouton-territoire__declencheur').trigger('click')
  return wrapper
}

describe('BoutonTerritoire - menu du territoire (#1274)', () => {
  it('liste dix résultats dans la colonne du menu, sans grille bornée qui écrase les lignes', async () => {
    const wrapper = await ouvrir()
    const champ = wrapper.get('.bouton-comparaison__champ')
    await champ.setValue('Commune')
    await new Promise((resolve) => setTimeout(resolve, 250))
    await wrapper.vm.$nextTick()
    const liste = wrapper.get('.bouton-territoire__resultats')
    // La liste est la colonne souple possédée par le style ; pas de max-height de grille.
    expect(liste.classes()).toContain('bouton-territoire__resultats')
    expect(liste.attributes('style') ?? '').not.toContain('max-height')
    const options = wrapper.findAll('.bouton-territoire__resultats .bouton-comparaison__option')
    expect(options).toHaveLength(10)
    expect(options.every((option) => option.classes().includes('bouton-comparaison__option'))).toBe(true)
    // Chaque option est un enfant direct de la liste (aucun wrapper qui écrase).
    expect(options.every((option) => option.element.parentElement === liste.element)).toBe(true)
    wrapper.unmount()
  })

  it('nomme les parties en français depuis le contenu partagé', async () => {
    const wrapper = await ouvrir()
    expect(wrapper.get('[role="menu"]').attributes('aria-label')).toBe('Territoire du Cahier')
    expect(wrapper.get('.bouton-comparaison__champ').attributes('aria-label')).toBe('Rechercher un territoire')
    expect(wrapper.get('.bouton-territoire__resultats').attributes('aria-label')).toBe('Résultats')
    wrapper.unmount()
  })

  it('résout aria-activedescendant sur l’action de retrait', async () => {
    const wrapper = await ouvrir()
    const champ = wrapper.get('.bouton-comparaison__champ')
    await champ.setValue('Commune')
    await new Promise((resolve) => setTimeout(resolve, 250))
    await wrapper.vm.$nextTick()
    const retirer = wrapper.get('.bouton-territoire__retirer')
    await retirer.trigger('mouseenter')
    const cible = champ.attributes('aria-activedescendant')
    expect(cible).toBeTruthy()
    expect(document.getElementById(cible!)).toBe(retirer.element)
    wrapper.unmount()
  })

  it('choisit au clavier et ferme sur Échap en rendant le focus au nom', async () => {
    const wrapper = await ouvrir()
    const champ = wrapper.get('.bouton-comparaison__champ')
    await champ.setValue('Commune')
    await new Promise((resolve) => setTimeout(resolve, 250))
    await wrapper.vm.$nextTick()
    await champ.trigger('keydown', { key: 'ArrowDown' })
    await champ.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('choisir')?.[0]?.[0]).toMatchObject({ nom: 'Commune 0' })
    wrapper.unmount()

    const autre = await ouvrir()
    await autre.get('.bouton-comparaison__champ').trigger('keydown', { key: 'Escape' })
    expect(autre.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(autre.get('.bouton-territoire__declencheur').element)
    autre.unmount()
  })
})
