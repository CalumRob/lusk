/**
 * Le menu de recherche d'un territoire (#1369) : la même pièce que l'en-tête,
 * avec l'option « Territoire du Cahier » en tête pour un segment de Barres.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import MenuTerritoire from '@/cahier/MenuTerritoire.vue'
import type { Territoire } from '@/payload/types'

const territoires = [
  { territoire: '35238', type: 'commune', nom: 'Rennes', departement: '35', epci: null },
  { territoire: '29019', type: 'commune', nom: 'Brest', departement: '29', epci: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
] as Territoire[]

function monter(props: Record<string, unknown> = {}) {
  const hote = document.createElement('div')
  hote.innerHTML = '<button data-territoire-declencheur>territoire</button>'
  document.body.appendChild(hote)
  const wrapper = mount(MenuTerritoire, {
    props: {
      territoires,
      libelleCahier: 'Territoire du Cahier (Rennes)',
      cahierActif: true,
      ...props,
    },
    attachTo: hote,
  })
  return { wrapper, hote }
}

describe('MenuTerritoire (#1369)', () => {
  it('porte « Territoire du Cahier » en première option, cochée quand c’est le rattachement', async () => {
    const { wrapper, hote } = monter()
    const cahierOption = wrapper.find('[data-option-cahier]')
    expect(cahierOption.text()).toContain('Territoire du Cahier (Rennes)')
    expect(cahierOption.attributes('aria-checked')).toBe('true')
    const premier = wrapper.findAll('.bouton-comparaison__option')[0]!
    expect(premier.attributes('data-option-cahier')).toBeDefined()
    await wrapper.find('.bouton-comparaison__champ').trigger('keydown', { key: 'ArrowDown' })
    await wrapper.find('.bouton-comparaison__champ').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('choisirCahier')).toHaveLength(1)
    wrapper.unmount(); hote.remove()
  })

  it('filtre par la recherche et choisit au clavier, comme l’en-tête', async () => {
    const { wrapper, hote } = monter()
    const champ = wrapper.get('.bouton-comparaison__champ')
    await champ.setValue('Bretagne')
    await new Promise((resolve) => setTimeout(resolve, 250))
    await wrapper.vm.$nextTick()
    const options = wrapper.findAll('.bouton-territoire__resultats .bouton-comparaison__option')
    expect(options).toHaveLength(1)
    expect(options[0]!.text()).toContain('Bretagne')
    // Option 0 = Cahier ; la première région est l'option 1.
    await champ.trigger('keydown', { key: 'ArrowDown' })
    await champ.trigger('keydown', { key: 'ArrowDown' })
    await champ.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('choisir')?.[0]?.[0]).toMatchObject({ nom: 'Bretagne' })
    wrapper.unmount(); hote.remove()
  })

  it('avec la référence complète (1 655 territoires), taper « Bretagne » clavier par clavier filtre sans bloquer le champ', async () => {
    const complet: Territoire[] = [
      ...territoires,
      ...Array.from({ length: 1652 }, (_, i) => ({
        territoire: `9${String(i).padStart(4, '0')}`, type: 'commune', nom: `Commune ${i}`, departement: '56', epci: null,
      }) as Territoire),
    ]
    expect(complet).toHaveLength(1655)
    const hote = document.createElement('div')
    document.body.appendChild(hote)
    const wrapper = mount(MenuTerritoire, {
      props: { territoires: complet, libelleCahier: 'Territoire du Cahier (Rennes)', cahierActif: true },
      attachTo: hote,
    })
    const champ = wrapper.get('.bouton-comparaison__champ')
    for (const lettre of 'Bretagne') {
      await champ.setValue((champ.element as HTMLInputElement).value + lettre)
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
    await wrapper.vm.$nextTick()
    expect((champ.element as HTMLInputElement).value).toBe('Bretagne')
    const options = wrapper.findAll('.bouton-territoire__resultats .bouton-comparaison__option')
    expect(options).toHaveLength(1)
    expect(options[0]!.text()).toContain('Bretagne')
    wrapper.unmount(); hote.remove()
  })

  it('ferme sur Échap', async () => {
    const { wrapper, hote } = monter()
    await wrapper.get('.bouton-comparaison__champ').trigger('keydown', { key: 'Escape' })
    expect(wrapper.emitted('fermer')).toHaveLength(1)
    wrapper.unmount(); hote.remove()
  })
})
