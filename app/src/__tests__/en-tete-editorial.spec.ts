import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it } from 'vitest'

import EnTeteEditorial from '../components/EnTeteEditorial.vue'
import type { FilArianeEntree } from '../components/EnTeteEditorial.vue'
import { territoiresFixture } from '../payload/fixtures'
import { routes } from '../router'

/**
 * L'en-tête partagé (#1285) est celui des pages de Territoire ; l'Atelier n'en
 * garde que le fil, le titre (éditable) et une ligne d'actions. Chaque partie
 * est facultative : ce contrat empêche une seconde copie de l'en-tête.
 */
async function monter(props: Record<string, unknown>, slots: Record<string, string> = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/')
  await router.isReady()
  return mount(EnTeteEditorial, {
    props,
    slots,
    global: { plugins: [router] },
  })
}

const fil: FilArianeEntree[] = [
  { label: 'Accueil', to: '/' },
  { label: 'Les communes', to: '/communes', current: true },
]

describe('EnTeteEditorial — parties facultatives', () => {
  it('rend le fil, le titre, la puce, l’appartenance et les onglets quand la fiche les fournit', async () => {
    const wrapper = await monter({
      fil,
      titre: 'Commune C',
      typeLabel: 'Commune',
      echelons: [territoiresFixture[3]!, territoiresFixture[5]!],
      themes: ['mobilite'],
      selected: 'mobilite',
    })

    expect(wrapper.find('.fil-ariane').attributes('aria-label')).toBe('Fil d’ariane')
    expect(wrapper.find('.fil-ariane').text()).toContain('Accueil')
    expect(wrapper.find('.fil-ariane').text()).toContain('Les communes')
    expect(wrapper.find('.fiche-titre h1').text()).toBe('Commune C')
    expect(wrapper.find('.puce-type').text()).toBe('Commune')
    expect(wrapper.find('.fiche-actions .echelle-territoriale').exists()).toBe(true)
    // L'échelle et les actions de l'Atelier partagent le rôle de lien de l'en-tête.
    expect(wrapper.find('.echelle-territoriale-lien').classes()).toContain('entete-lien')
    expect(wrapper.find('.echelle-territoriale [aria-current="page"]').classes())
      .toEqual(expect.arrayContaining(['entete-lien', 'entete-lien--actuel']))
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(1)
    expect(wrapper.find('.theme-tabs').exists()).toBe(true)
    // Un seul libellé par défaut, porté par ThemeTabs.
    expect(wrapper.find('[role="tablist"]').attributes('aria-label')).toBe('Thèmes de la fiche')
  })

  it('n’ajoute aucune partie que l’appelant ne fournit pas', async () => {
    const wrapper = await monter({ fil: [{ label: 'Atelier', current: true }] })

    expect(wrapper.find('.fil-ariane').text()).toBe('Atelier')
    expect(wrapper.find('.puce-type').exists()).toBe(false)
    expect(wrapper.find('.echelle-territoriale').exists()).toBe(false)
    expect(wrapper.find('.fiche-actions').exists()).toBe(false)
    expect(wrapper.find('.theme-tabs').exists()).toBe(false)
  })

  it('laisse le titre et la ligne d’actions venir de l’appelant', async () => {
    const wrapper = await monter(
      { fil },
      {
        titre: '<button class="titre-editable">Cahier sans titre</button>',
        actions: '<button class="action-partage">Partager</button>',
      },
    )

    expect(wrapper.find('.fiche-titre .titre-editable').text()).toBe('Cahier sans titre')
    expect(wrapper.find('.fiche-actions .action-partage').text()).toBe('Partager')
    expect(wrapper.find('.fiche-titre h1').exists()).toBe(false)
  })

  it('remonte le thème choisi au propriétaire de l’URL', async () => {
    const wrapper = await monter({
      fil,
      titre: 'Commune C',
      themes: ['mobilite', 'demographie'],
      selected: 'mobilite',
    })

    await wrapper.findAll('[role="tab"]')[1]!.trigger('click')
    expect(wrapper.emitted('select-theme')?.[0]).toEqual(['demographie'])
  })

  it('porte le style de lien de l’en-tête une seule fois, pour l’échelle et l’Atelier', () => {
    const lire = (chemin: string) =>
      readFileSync(resolve(process.cwd(), 'src', chemin), 'utf8')
    const entete = lire('components/EnTeteEditorial.vue')
    const echelle = lire('components/fiche/EchelleTerritoriale.vue')
    const atelier = lire('views/AtelierView.vue')
    const atelierCss = lire('atelier/atelierPage.css')

    expect(entete.match(/\.entete-lien\s*\{/gu)).toHaveLength(1)
    expect(entete).toContain('font: var(--text-body-sm)')
    expect(entete).toContain('color: var(--accent-primary)')
    expect(entete).toContain('font-weight: 500')
    expect(entete).toContain('color: var(--accent-hover)')

    expect(echelle).toContain('entete-lien')
    expect(echelle).not.toContain('font: var(--text-body-sm)')
    expect(echelle).not.toContain('color: var(--accent-primary)')
    expect(echelle).not.toContain('font-weight: 500')

    expect(atelier).toContain('class="entete-lien atelier-partager"')
    expect(atelier).toContain('class="entete-lien atelier-mes-cahiers-bouton"')
    expect(atelier).not.toContain('atelier-lien')
    expect(atelierCss).not.toContain('.atelier-lien')
  })
})
