import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import FiligraneFiche from '../components/fiche/FiligraneFiche.vue'
import { MARQUE_LUSK_ERMINE, REMPLISSAGES_MARQUE_LUSK } from '../components/luskBrandMark'
import { FILIGRANE_ALEA_KEY, RAPPORT_ERMINE } from '../fiche/filigrane'

/**
 * FiligraneFiche — the fiche watermark (DESIGN.md §7): the locked ermine
 * behind the tab content, ink kept, accents in the active theme's anchor,
 * whole-mark opacity from the token, size/position drawn once per mount
 * (re-renders never move it; a remount re-draws).
 */

function boite(zone: { largeur: number; hauteur: number }): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: zone.largeur,
    bottom: zone.hauteur,
    width: zone.largeur,
    height: zone.hauteur,
    toJSON: () => ({}),
  } as DOMRect)
}

function aleaAvec(valeurs: number[]): () => number {
  let i = 0
  return () => valeurs[i++ % valeurs.length]
}

function valeurStyle(style: string | undefined, propriete: string): string | null {
  if (!style) return null
  const m = style.match(new RegExp(`${propriete}:\\s*([^;]+)`))
  return m ? m[1].trim() : null
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('FiligraneFiche — rendu', () => {
  it('renders the locked ermine from the shared brand owner as a decorative background mark', async () => {
    boite({ largeur: 1000, hauteur: 800 })
    const wrapper = mount(FiligraneFiche, {
      props: { theme: null },
      global: { provide: { [FILIGRANE_ALEA_KEY]: aleaAvec([0.5, 0.5, 0.5]) } },
    })
    await flushPromises()

    expect(wrapper.attributes('aria-hidden')).toBe('true')
    expect(wrapper.classes()).toContain('filigrane-fiche')
    expect(wrapper.find('svg').attributes('focusable')).toBe('false')
    expect(wrapper.find('svg').attributes('viewBox')).toBe(MARQUE_LUSK_ERMINE.viewBox)
    expect(wrapper.findAll('svg path').map((path) => path.attributes('d')))
      .toEqual(MARQUE_LUSK_ERMINE.chemins.map((chemin) => chemin.d))
    expect(valeurStyle(wrapper.attributes('style'), 'opacity')).toBe(
      'var(--filigrane-opacity)',
    )
  })

  it('keeps the ink fills at the locked ink color', async () => {
    boite({ largeur: 1000, hauteur: 800 })
    const wrapper = mount(FiligraneFiche, {
      props: { theme: null },
      global: { provide: { [FILIGRANE_ALEA_KEY]: aleaAvec([0.5, 0.5, 0.5]) } },
    })
    await flushPromises()

    const remplissages = wrapper
      .findAll('svg path')
      .map((p) => p.attributes('fill'))
    const accents = MARQUE_LUSK_ERMINE.chemins.filter((chemin) => chemin.role === 'accent').length
    expect(remplissages.filter((f) => f === REMPLISSAGES_MARQUE_LUSK.ink))
      .toHaveLength(MARQUE_LUSK_ERMINE.chemins.length - accents)
    expect(remplissages.filter((f) => f === 'var(--filigrane-accent)')).toHaveLength(accents)
  })
})

describe('FiligraneFiche — couleur d’accent', () => {
  it('uses the brand anchor on Aperçu (theme null) — the canonical lockup colors', async () => {
    boite({ largeur: 1000, hauteur: 800 })
    const wrapper = mount(FiligraneFiche, {
      props: { theme: null },
      global: { provide: { [FILIGRANE_ALEA_KEY]: aleaAvec([0.5, 0.5, 0.5]) } },
    })
    await flushPromises()

    expect(valeurStyle(wrapper.attributes('style'), '--filigrane-accent')).toBe(
      'var(--brand-500)',
    )
  })

  it('uses the theme’s anchor on a theme tab', async () => {
    boite({ largeur: 1000, hauteur: 800 })
    const wrapper = mount(FiligraneFiche, {
      props: { theme: 'demographie' },
      global: { provide: { [FILIGRANE_ALEA_KEY]: aleaAvec([0.5, 0.5, 0.5]) } },
    })
    await flushPromises()

    expect(valeurStyle(wrapper.attributes('style'), '--filigrane-accent')).toBe(
      'var(--theme-demographie-line)',
    )
  })
})

describe('FiligraneFiche — le tirage', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    boite({ largeur: 1000, hauteur: 800 })
  })

  it('positions and sizes per the draw, inside the content area', async () => {
    const wrapper = mount(FiligraneFiche, {
      props: { theme: null },
      global: { provide: { [FILIGRANE_ALEA_KEY]: aleaAvec([0.5, 0.5, 0.5]) } },
    })
    await flushPromises()

    const style = wrapper.attributes('style')
    // viewport 1024 -> bornes [40.96, 655.36] -> alea 0.5 -> largeur 348.16
    // zone 800px <= viewport 900px: draw height is the zone height (no clamp).
    expect(parseFloat(valeurStyle(style, 'left')!)).toBeCloseTo(325.92, 1)
    expect(parseFloat(valeurStyle(style, 'width')!)).toBeCloseTo(348.16, 1)
    expect(parseFloat(valeurStyle(style, 'top')!)).toBeCloseTo(
      0.5 * (800 - 348.16 * RAPPORT_ERMINE),
      1,
    )
  })

  it('clamps draw height to the viewport so a tall host keeps the watermark on the first screen', async () => {
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    boite({ largeur: 1000, hauteur: 4746 })
    const wrapper = mount(FiligraneFiche, {
      props: { theme: null },
      global: { provide: { [FILIGRANE_ALEA_KEY]: aleaAvec([0.5, 0.5, 0.5]) } },
    })
    await flushPromises()

    const style = wrapper.attributes('style')
    const top = parseFloat(valeurStyle(style, 'top')!)
    const width = parseFloat(valeurStyle(style, 'width')!)
    const height = width * RAPPORT_ERMINE
    // Positioned against viewport height (900), not the 4746px host.
    expect(top).toBeCloseTo(0.5 * (900 - 348.16 * RAPPORT_ERMINE), 1)
    expect(top).toBeGreaterThanOrEqual(0)
    expect(top + height).toBeLessThanOrEqual(900)
  })

  it('waits for a zero-sized zone, then draws exactly once when it gains size', async () => {
    let observerCallback: ResizeObserverCallback | undefined
    let disconnect = vi.fn()
    class ResizeObserverMock {
      constructor(callback: ResizeObserverCallback) { observerCallback = callback }
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = disconnect
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock)
    const host = document.createElement('div')
    let bounds = { width: 0, height: 0 }
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
      x: 0, y: 0, top: 0, left: 0,
      right: bounds.width, bottom: bounds.height,
      width: bounds.width, height: bounds.height,
      toJSON: () => ({}),
    } as DOMRect))
    const alea = vi.fn(() => 0.5)
    const wrapper = mount(FiligraneFiche, {
      attachTo: host,
      props: { theme: null },
      global: { provide: { [FILIGRANE_ALEA_KEY]: alea } },
    })
    await flushPromises()

    expect(wrapper.find('svg').exists()).toBe(false)
    expect(alea).not.toHaveBeenCalled()
    expect(observerCallback).toBeDefined()

    bounds = { width: 1000, height: 800 }
    observerCallback!([], {} as ResizeObserver)
    await flushPromises()

    expect(wrapper.find('svg').exists()).toBe(true)
    expect(alea).toHaveBeenCalledTimes(3)
    expect(parseFloat(valeurStyle(wrapper.attributes('style'), 'width')!)).toBeCloseTo(348.16, 1)
    expect(disconnect).toHaveBeenCalledTimes(1)

    observerCallback!([], {} as ResizeObserver)
    expect(alea).toHaveBeenCalledTimes(3)
    expect(disconnect).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    host.remove()
  })

  it('stays put across re-renders within the same mount (draw-once)', async () => {
    const wrapper = mount(FiligraneFiche, {
      props: { theme: null },
      global: { provide: { [FILIGRANE_ALEA_KEY]: aleaAvec([0.5, 0.5, 0.5]) } },
    })
    await flushPromises()
    const avant = valeurStyle(wrapper.attributes('style'), 'left')

    await wrapper.setProps({ theme: 'habitat' })

    expect(valeurStyle(wrapper.attributes('style'), 'left')).toBe(avant)
    expect(valeurStyle(wrapper.attributes('style'), '--filigrane-accent')).toBe(
      'var(--theme-habitat-line)',
    )
  })

  it('re-draws on a fresh mount (new tab switch = new position)', async () => {
    const premiere = mount(FiligraneFiche, {
      props: { theme: null },
      global: { provide: { [FILIGRANE_ALEA_KEY]: aleaAvec([0.1, 0.1, 0.1]) } },
    })
    await flushPromises()
    const gauche1 = valeurStyle(premiere.attributes('style'), 'left')
    premiere.unmount()

    const seconde = mount(FiligraneFiche, {
      props: { theme: null },
      global: { provide: { [FILIGRANE_ALEA_KEY]: aleaAvec([0.9, 0.9, 0.9]) } },
    })
    await flushPromises()
    const gauche2 = valeurStyle(seconde.attributes('style'), 'left')

    expect(gauche1).not.toBe(gauche2)
  })
})
