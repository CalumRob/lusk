/**
 * Boîte rendue partagée des SVGs de Figure (#1482) : une seule mesure pour le
 * pointage et l'ancrage de l'infobulle, jamais un cache périmé qui prime sur
 * le rect live ; la mesure observée (`boiteRendue`) reste la dépendance
 * réactive des computed au redimensionnement.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'

import { useCahierRenderedBox, type CahierRenderedBox } from '@/cahier/figure/marks/useCahierRenderedBox'
import { domRect, type DomRectBox } from './helpers/domRect'

let rectActuel: DOMRect = domRect({ width: 440, height: 300 })
const observers: Array<{ cb: ResizeObserverCallback; elements: Element[] }> = []

class ResizeObserverMock {
  private readonly entry: { cb: ResizeObserverCallback; elements: Element[] }
  constructor(cb: ResizeObserverCallback) {
    this.entry = { cb, elements: [] }
    observers.push(this.entry)
  }
  observe(el: Element): void { this.entry.elements.push(el) }
  unobserve(): void { /* no-op */ }
  disconnect(): void { /* no-op */ }
}

function reglerBoite(box: DomRectBox): void {
  rectActuel = domRect(box)
}

function monterComposable(): { wrapper: ReturnType<typeof mount>; api: CahierRenderedBox } {
  const svg = ref<SVGSVGElement | null>(null)
  let api!: CahierRenderedBox
  const Comp = defineComponent({
    setup() {
      api = useCahierRenderedBox(svg)
      return () => h('svg', { ref: svg })
    },
  })
  const wrapper = mount(Comp)
  return { wrapper, api }
}

beforeEach(() => {
  observers.length = 0
  reglerBoite({ left: 0, top: 0, width: 440, height: 300 })
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => rectActuel)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useCahierRenderedBox (boîte rendue partagée #1482)', () => {
  it('mesure la boîte au montage, expose le rect live complet et observe le SVG', () => {
    reglerBoite({ left: 10, top: 20, width: 320, height: 200 })
    const { wrapper, api } = monterComposable()
    expect(api.boiteRendue.value).toEqual({ width: 320, height: 200 })
    expect(api.lireBoite()).toEqual({ left: 10, top: 20, width: 320, height: 200 })
    const observeur = observers.find((entry) => entry.elements.length > 0)
    expect(observeur?.elements).toContain(wrapper.get('svg').element)
    wrapper.unmount()
  })

  it('lit toujours le rect live : une mesure observée périmée ne prime jamais', () => {
    reglerBoite({ left: 10, top: 20, width: 320, height: 200 })
    const { wrapper, api } = monterComposable()
    // Le ResizeObserver n'a pas encore rejoué : la mesure observée reste 320 × 200.
    reglerBoite({ left: 30, top: 40, width: 640, height: 200 })
    expect(api.boiteRendue.value).toEqual({ width: 320, height: 200 })
    expect(api.lireBoite()).toEqual({ left: 30, top: 40, width: 640, height: 200 })
    wrapper.unmount()
  })

  it('met à jour la mesure observée quand le ResizeObserver signale un changement', () => {
    reglerBoite({ width: 320, height: 200 })
    const { wrapper, api } = monterComposable()
    const observeur = observers.find((entry) => entry.elements.length > 0)
    expect(observeur).toBeDefined()
    reglerBoite({ width: 640, height: 200 })
    observeur!.cb([], observeur as unknown as ResizeObserver)
    expect(api.boiteRendue.value).toEqual({ width: 640, height: 200 })
    wrapper.unmount()
  })

  it('lit preserveAspectRatio sur le SVG (défaut xMidYMid meet) et renvoie null sur boîte dégénérée', () => {
    const { wrapper, api } = monterComposable()
    expect(api.preserveAspectRatio()).toBe('xMidYMid meet')
    wrapper.get('svg').element.setAttribute('preserveAspectRatio', 'xMaxYMid slice')
    expect(api.preserveAspectRatio()).toBe('xMaxYMid slice')
    reglerBoite({ width: 0, height: 0 })
    expect(api.lireBoite()).toBeNull()
    wrapper.unmount()
  })
})
