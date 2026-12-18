import { flushPromises, mount } from '@vue/test-utils'

import { createMemoryHistory, createRouter } from 'vue-router'

import { describe, expect, it } from 'vitest'

import App from '../App.vue'
import {
  chargerAvec,
  runReportFraisFixture,
  territoiresFixture,
  vintagesFixture,
} from '../payload/fixtures'
import { PAYLOAD_CHARGER_KEY } from '../payload/usePayload'
import type { Payload } from '../payload/types'
import { routes } from '../router'

/**
 * Smoke test: the app shell renders header + footer around the router-view,
 * and the router-view resolves a real placeholder view. Kept deliberately
 * minimal — the shell is built, the features land in later tickets.
 */

const payloadFixture: Payload = {
  territoires: territoiresFixture,  runReport: runReportFraisFixture,
  vintages: vintagesFixture,}

async function mountApp(path: string) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, {
    global: {
      plugins: [router],
      provide: { [PAYLOAD_CHARGER_KEY]: chargerAvec(payloadFixture) },
    },
  })
  await flushPromises()
  return { router, wrapper }
}

describe('App shell', () => {
  it('renders the header, the router-view container and the footer', async () => {
    const { wrapper } = await mountApp('/')

    expect(wrapper.find('.en-tete').exists()).toBe(true)
    expect(wrapper.find('.app-shell > main').exists()).toBe(true)
    expect(wrapper.find('.pied').exists()).toBe(true)
  })

  it('offers a skip link to the main content', async () => {
    const { wrapper } = await mountApp('/')

    const lien = wrapper.find('.lien-evitement')
    expect(lien.attributes('href')).toBe('#contenu-principal')
    expect(wrapper.find('main').attributes('id')).toBe('contenu-principal')
  })

  it('renders the landing page at /', async () => {
    const { wrapper } = await mountApp('/')

    expect(wrapper.find('.accueil').exists()).toBe(true)
    expect(wrapper.text()).toContain('Lusk propose des données ouvertes et des analyses originales')
  })

  it('navigates to the spared /carte tool (ruling PO 2026-08-26 — routée, sans lien)', async () => {
    const { router, wrapper } = await mountApp('/')

    await router.push('/carte')
    await flushPromises()

    // La route reste enregistrée et sa vue (paresseuse) se monte — même si
    // plus aucun lien de navigation ne mène à elle (#410).
    expect(wrapper.find('.carte').exists()).toBe(true)
    expect(router.currentRoute.value.name).toBe('carte')
  })

  it('hides the footer on the carte route (full-bleed tool page)', async () => {
    const { wrapper } = await mountApp('/carte')

    expect(wrapper.find('.pied').exists()).toBe(false)
  })

  it('renders the fiche route inside the shell', async () => {
    const { wrapper } = await mountApp('/territoire/commune/29002')

    expect(wrapper.find('.fiche').exists()).toBe(true)
  })

  it('shows the ermine watermark on non-landing pages in the brand anchor, never a route theme', async () => {
    const { wrapper } = await mountApp('/sources')

    const filigrane = wrapper.find('.app-main > .filigrane-fiche')
    expect(filigrane.exists()).toBe(true)
    expect(filigrane.attributes('aria-hidden')).toBe('true')
    expect(filigrane.attributes('style')).toContain('--filigrane-accent: var(--brand-500)')
  })

  it('gives the territory page the landing brand gradient background, never a theme wash', async () => {
    const { wrapper } = await mountApp('/territoire/commune/29002')

    expect(wrapper.find('main').attributes('style')).toContain('background: var(--surface-hero)')
  })

  it('keeps the landing page without a watermark (named exclusion)', async () => {
    const { wrapper } = await mountApp('/')

    expect(wrapper.find('.filigrane-fiche').exists()).toBe(false)
  })

  it('re-keys the watermark on navigation so it is re-drawn per page', async () => {
    const { router, wrapper } = await mountApp('/a-propos')
    const avant = wrapper.find('.filigrane-fiche')

    await router.push('/sources')
    await flushPromises()
    const apres = wrapper.find('.filigrane-fiche')

    expect(avant.exists()).toBe(true)
    expect(apres.exists()).toBe(true)
    // Different route = different key = fresh mount (a new draw).
    expect(avant.element).not.toBe(apres.element)
  })

  it('keeps the same brand watermark when only the ?theme= query changes (no route-theme colouring)', async () => {
    const { router, wrapper } = await mountApp('/territoire/commune/29002?theme=demographie')
    const avant = wrapper.find('.filigrane-fiche')

    await router.push('/territoire/commune/29002?theme=habitat')
    await flushPromises()
    const apres = wrapper.find('.filigrane-fiche')

    expect(avant.exists()).toBe(true)
    expect(apres.exists()).toBe(true)
    expect(avant.element).toBe(apres.element)
    expect(apres.attributes('style')).toContain('--filigrane-accent: var(--brand-500)')
    expect(wrapper.find('main').attributes('style')).toContain('background: var(--surface-hero)')
  })

  it('accepts an unknown ?theme= value on the plain territory page', async () => {
    const { wrapper } = await mountApp('/territoire/commune/29002?theme=logement')

    expect(wrapper.find('.fiche').exists()).toBe(true)
    expect(wrapper.find('main').attributes('style')).toContain('background: var(--surface-hero)')
  })
})
