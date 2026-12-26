import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import CahierPageHeader from '@/cahier/CahierPageHeader.vue'
import BoutonComparaison from '@/components/fiche/BoutonComparaison.vue'
import type { ControleComparaison } from '@/fiche/comparisonContext'
import type { Territoire } from '@/payload/types'

const focal = {
  territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: '200000001',
} as Territoire

const comparison: ControleComparaison = {
  focal,
  territoires: [focal],
  selection: { etat: 'defaut' },
  libelleActif: 'EPCI X',
  presetDefaut: 'epci',
  presets: [{ preset: 'epci', label: 'EPCI X', description: null }],
  choisir: vi.fn(),
}

describe('CahierPageHeader — contrôle de comparaison par surface (#1465)', () => {
  it('production : le contrôle de comparaison et son déclencheur s’affichent par défaut', () => {
    const wrapper = mount(CahierPageHeader, {
      props: {
        titre: 'Page une',
        territoryName: 'Commune A',
        comparison,
        showBuilderTrigger: true,
      },
    })
    expect(wrapper.findAllComponents(BoutonComparaison)).toHaveLength(1)
    expect(wrapper.find('.page-heading-comparaison-controls').exists()).toBe(true)
    expect(wrapper.find('.page-heading-builder-trigger').exists()).toBe(true)
    expect(wrapper.get('.page-heading-territory').text()).toContain('Commune A')
    wrapper.unmount()
  })

  it('Atelier : showComparison=false masque le contrôle, le territoire reste affiché', () => {
    const wrapper = mount(CahierPageHeader, {
      props: {
        titre: 'Page une',
        territoryName: 'Commune A',
        comparison,
        showBuilderTrigger: true,
        showComparison: false,
      },
    })
    expect(wrapper.findAllComponents(BoutonComparaison)).toHaveLength(0)
    expect(wrapper.find('.page-heading-comparaison-controls').exists()).toBe(false)
    expect(wrapper.get('.page-heading-territory').text()).toContain('Commune A')
    wrapper.unmount()
  })

  it('le site d’appel Atelier ne passe plus aucun contrôle de comparaison', () => {
    // La presentation de Page est extraite dans PresentationPage (#1279 ronde 2) :
    // c'est elle qui monte l'en-tete, toujours sans comparaison pour l'Atelier.
    const atelier = readFileSync(join(process.cwd(), 'src/views/AtelierView.vue'), 'utf8')
    expect(atelier).toContain('<PresentationPage')
    const presentation = readFileSync(join(process.cwd(), 'src/cahier/PresentationPage.vue'), 'utf8')
    expect(presentation).toContain(':show-comparison="false"')
    expect(presentation).not.toContain(':comparison=')
    expect(presentation).not.toContain('controleComparaisonAtelier')
    expect(atelier).not.toContain('controleComparaisonAtelier')
  })
})
