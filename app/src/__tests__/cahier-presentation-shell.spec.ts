import { computed } from 'vue'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import VarianteCahierLibre from '@/fiche/prototype/VarianteCahierLibre.vue'
import { CONTROLE_COMPARAISON_KEY } from '@/fiche/comparisonContext'
import type { ControleComparaison } from '@/fiche/comparisonContext'
import { habitatContent, habitatPagination } from './helpers/habitatSectionFixture'

class ResizeObserverMock {
  observe() { /* no-op */ }
  unobserve() { /* no-op */ }
  disconnect() { /* no-op */ }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
})

const content = habitatContent()
const pagination = habitatPagination()
async function render(control: ControleComparaison | null = null) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div />' } }] })
  await router.push('/')
  await router.isReady()
  return mount(VarianteCahierLibre, {
    props: { content, pagination, presentation: 'plain', layoutVariant: 'indexed-sections' },
    global: { plugins: [router], provide: { [CONTROLE_COMPARAISON_KEY as symbol]: computed(() => control) } },
  })
}
describe('shared Cahier presentation shell', () => {
  it('admits another theme through a real ContentSection, not a unit-body slot', async () => {
    const wrapper = await render()
    expect(wrapper.get('.cahier').attributes('style')).toContain('--cahier-theme: var(--theme-habitat-line)')
    expect(wrapper.get('.page-heading-theme').text()).toBe('Habitat')
    expect(wrapper.get('.page-heading-territory').text()).toBe('Saint-Malo')
    expect(wrapper.find('[data-section="parc-social-communal"]').exists()).toBe(true)
    expect(wrapper.get('.concept-group-heading h3').text()).toBe('Vingt pour cent de quoi ?')
    expect(wrapper.find('.evidence-placeholder').exists()).toBe(false)
    expect(wrapper.get('.snapshot-bars figcaption').text()).toBe('Deux bases, un même parc')
    expect(wrapper.get('.snapshot-cloud figcaption').text()).toBe('Le parc social, territoire par territoire')
    expect(wrapper.get('.cahier-spine').text()).toContain('Le parc social')
    expect(wrapper.find('#figure-sources').exists()).toBe(true)
    wrapper.unmount()
  })
  it('uses the existing comparison control and forwards its preset selection unchanged', async () => {
    const choisir = vi.fn()
    const wrapper = await render({
      focal: { type: 'commune', territoire: '35288', nom: 'Saint-Malo', departement: '35', epci: '200070670' },
      territoires: [], selection: { etat: 'defaut' }, presetDefaut: 'epci', libelleActif: 'communes de son EPCI',
      presets: [{ preset: 'epci', label: 'communes de son EPCI', description: null },
        { preset: 'bretagne', label: 'communes de Bretagne', description: null },
        { preset: 'densite', label: 'communes de même densité', description: null }], choisir,
    })
    await wrapper.get('.bouton-comparaison__declencheur').trigger('click')
    const bretagne = wrapper.findAll('[role="menuitemradio"]').find(option => option.text().includes('Bretagne'))!
    await bretagne.trigger('click')
    expect(choisir).toHaveBeenCalledWith({ etat: 'preset', preset: 'bretagne' })
    expect(wrapper.find('.page-heading-builder-trigger').exists()).toBe(true)
    wrapper.unmount()
  })
})
