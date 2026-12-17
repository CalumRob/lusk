import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '../App.vue'
import AppHeader from '../components/AppHeader.vue'
import { routes } from '../router'
import { PAYLOAD_CHARGER_KEY } from '../payload/usePayload'
import { chargerAvec, histoiresDemographieFixture, indicateursDemographieFixture,
  runReportFraisFixture, territoiresFixture, vintagesFixture } from '../payload/fixtures'
import type { Payload } from '../payload/types'

const payload: Payload = {
  territoires: territoiresFixture,
  indicateurs: indicateursDemographieFixture,
  histoires: histoiresDemographieFixture,
  runReport: runReportFraisFixture,
  vintages: vintagesFixture,
  programmes: null,
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('découverte native des indicateurs retirée avec l’API v1 (#1507)', () => {
  it('la coquille ne demande jamais /api/resources et la recherche reste territoire-only', async () => {
    const fetcher = vi.fn(async () => {
      throw new Error('aucune requête /api/* attendue')
    })
    vi.stubGlobal('fetch', fetcher)

    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/indicateurs')
    await router.isReady()
    const wrapper = mount(App, { global: {
      plugins: [router],
      provide: { [PAYLOAD_CHARGER_KEY]: chargerAvec(payload) },
    } })
    try {
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('introuvable')
      expect(wrapper.text()).toContain('Page introuvable')
      expect(fetcher).not.toHaveBeenCalled()

      const header = wrapper.findComponent(AppHeader)
      await header.find('.bouton-recherche').trigger('click')
      const champ = header.find('.recherche-superposee input[role="combobox"]')
      await champ.trigger('focus')
      await champ.setValue('epci')
      await new Promise((resolve) => setTimeout(resolve, 300))
      await flushPromises()

      expect(header.find('[role="listbox"]').exists()).toBe(true)
      expect(header.findAll('[role="option"]').some((option) => option.text().includes('EPCI'))).toBe(true)
      expect(header.find('[data-testid="search-indicators-error"]').exists()).toBe(false)
      expect(header.find('[data-testid="search-indicators-retry"]').exists()).toBe(false)
      expect(fetcher).not.toHaveBeenCalled()

      await champ.setValue('densite')
      await new Promise((resolve) => setTimeout(resolve, 300))
      await flushPromises()
      expect(header.find('[role="group"][aria-label="Indicateurs"]').exists()).toBe(false)
      expect(header.findAll('[role="group"]')).toHaveLength(0)
      expect(fetcher).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
    }
  })
})
