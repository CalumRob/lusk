/**
 * #1587 — la boîte à outils mobile de l'Atelier reste au-dessus du clavier
 * virtuel. L'inset vient de `window.visualViewport` (hauteur visible + offset)
 * et décale le `bottom` de la barre fixe ; quand le navigateur redimensionne
 * déjà la vue (Android), l'inset vaut 0 et rien ne double.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: () => null,
  recolourFigure: () => null,
  cellulesLiees: () => [],
}))

import { insetClavierMobile } from '@/atelier/clavierMobile'
import DocumentEditor from '../atelier/DocumentEditor.vue'
import { cleContexteFigureCahier } from '@/atelier/contexteFigure'

const paragraphe = () => ({ type: 'paragraph' })

async function settle() {
  for (let i = 0; i < 3; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 0))
}

describe('insetClavierMobile — calcul pur de l\'inset clavier (#1587)', () => {
  it('clavier fermé : la vue visible remplit la fenêtre → 0', () => {
    expect(insetClavierMobile(800, { height: 800, offsetTop: 0 })).toBe(0)
  })

  it('clavier ouvert : la hauteur masquée est l\'inset', () => {
    expect(insetClavierMobile(800, { height: 480, offsetTop: 0 })).toBe(320)
  })

  it('clavier ouvert avec la vue décalée (scroll) : offsetTop entre dans le calcul', () => {
    expect(insetClavierMobile(800, { height: 480, offsetTop: 40 })).toBe(280)
  })

  it('Android qui a déjà redimensionné la vue (innerHeight = vue) → 0, pas de double décalage', () => {
    expect(insetClavierMobile(480, { height: 480, offsetTop: 0 })).toBe(0)
  })

  it('visualViewport absent → 0 sans lever', () => {
    expect(insetClavierMobile(800, null)).toBe(0)
    expect(insetClavierMobile(800, undefined)).toBe(0)
  })

  it('vue plus haute que la fenêtre (dépassement) → borné à 0', () => {
    expect(insetClavierMobile(800, { height: 830, offsetTop: 0 })).toBe(0)
  })

  it('valeurs non finies → 0', () => {
    expect(insetClavierMobile(Number.NaN, { height: 480, offsetTop: 0 })).toBe(0)
    expect(insetClavierMobile(800, { height: Number.POSITIVE_INFINITY, offsetTop: 0 })).toBe(0)
    expect(insetClavierMobile(800, { height: 480, offsetTop: Number.NaN })).toBe(0)
  })
})

class ViewportVisuelFactice extends EventTarget {
  height = 800
  offsetTop = 0
  addEventListener = vi.fn((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => {
    super.addEventListener(type, listener, options)
  })
  removeEventListener = vi.fn((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) => {
    super.removeEventListener(type, listener, options)
  })
  redimensionner(height: number, offsetTop = 0) {
    this.height = height
    this.offsetTop = offsetTop
    this.dispatchEvent(new Event('resize'))
  }
  defiler(offsetTop: number) {
    this.offsetTop = offsetTop
    this.dispatchEvent(new Event('scroll'))
  }
}

const montages: Array<{ unmount: () => void }> = []
const vuesModifiees: Array<() => void> = []

afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
  vuesModifiees.splice(0).forEach((restaurer) => restaurer())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function installerFenetreMobile({ innerHeight = 800, viewport = new ViewportVisuelFactice() } = {}) {
  const descVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  const descH = Object.getOwnPropertyDescriptor(window, 'innerHeight')
  const descMm = Object.getOwnPropertyDescriptor(window, 'matchMedia')
  Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true, writable: true })
  Object.defineProperty(window, 'innerHeight', { value: innerHeight, configurable: true, writable: true })
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  vuesModifiees.push(() => {
    if (descVv) Object.defineProperty(window, 'visualViewport', descVv)
    else delete (window as any).visualViewport
    if (descH) Object.defineProperty(window, 'innerHeight', descH)
    if (descMm) Object.defineProperty(window, 'matchMedia', descMm)
  })
  return {
    viewport,
    changerInnerHeight(v: number) { Object.defineProperty(window, 'innerHeight', { value: v, configurable: true, writable: true }) },
  }
}

async function monter({ editable = true } = {}) {
  const editableRef = ref(editable)
  const doc = ref({ type: 'doc', content: [paragraphe()] } as any)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc, editableRef } },
    template: '<DocumentEditor :model-value="doc" :editable="editableRef" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, { global: { provide: { [cleContexteFigureCahier]: { reference: ref([]), cohorts: ref([]), discovery: ref([]), loading: ref(false), erreur: ref(null), editable: ref(true) } }, stubs: { teleport: true } } })
  const wrapper2 = { wrapper, editableRef }
  montages.push(wrapper)
  await settle()
  return wrapper2
}

function barreMobile(wrapper: any) {
  return wrapper.find('.cahier-editor__mobile-bar')
}

describe('DocumentEditor — la barre mobile suit le clavier virtuel (#1587)', () => {
  it('applique l\'inset clavier ouvert, le retire clavier fermé, et suit scroll/offsetTop/resize fenêtre', async () => {
    const { viewport, changerInnerHeight } = installerFenetreMobile()
    const { wrapper } = await monter()
    const barre = barreMobile(wrapper)
    expect(barre.exists()).toBe(true)
    const fond = () => (barre.element as HTMLElement).style.getPropertyValue('--cahier-mobile-bar-bottom')
    expect(fond()).toBe('')

    // Clavier iOS ouvert : la vue visible rétrécit sous la fenêtre.
    viewport.redimensionner(480)
    await nextTick()
    expect(fond()).toBe('320px')

    // La vue défile sous le clavier : offsetTop compense.
    viewport.defiler(40)
    await nextTick()
    expect(fond()).toBe('280px')

    // Clavier fermé : la propriété est retirée, la barre revient au bas.
    viewport.redimensionner(800, 0)
    await nextTick()
    expect(fond()).toBe('')

    // Android : la fenêtre entière a déjà rétréci avec la vue → aucun décalage.
    changerInnerHeight(500)
    viewport.redimensionner(500, 0)
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(fond()).toBe('')

    // Retour au clavier iOS puis resize fenêtre : le calcul est refait.
    changerInnerHeight(800)
    viewport.height = 520
    viewport.offsetTop = 0
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(fond()).toBe('280px')
  })

  it('retire les écouteurs de visualViewport et de window au démontage', async () => {
    const { viewport } = installerFenetreMobile()
    const ajoutFenetre = vi.spyOn(window, 'addEventListener')
    const retraitFenetre = vi.spyOn(window, 'removeEventListener')
    const { wrapper } = await monter()
    await settle()

    const resizeFenetre = ajoutFenetre.mock.calls.find((c) => c[0] === 'resize')?.[1]
    expect(resizeFenetre, 'un écouteur resize fenêtre est posé').toBeTypeOf('function')
    expect(viewport.addEventListener).toHaveBeenCalledWith('resize', expect.any(Function))
    expect(viewport.addEventListener).toHaveBeenCalledWith('scroll', expect.any(Function))

    wrapper.unmount()
    montages.splice(0)

    expect(viewport.removeEventListener).toHaveBeenCalledWith('resize', expect.any(Function))
    expect(viewport.removeEventListener).toHaveBeenCalledWith('scroll', expect.any(Function))
    expect(retraitFenetre.mock.calls.some((c) => c[0] === 'resize' && c[1] === resizeFenetre)).toBe(true)

    // Plus aucun effet après le démontage.
    expect(() => { viewport.redimensionner(300); window.dispatchEvent(new Event('resize')) }).not.toThrow()
  })

  it('n\'écoute pas tant que l\'éditeur n\'est pas éditable, et rebranche quand il le devient', async () => {
    const { viewport } = installerFenetreMobile()
    const { wrapper, editableRef } = await monter({ editable: false })
    expect(barreMobile(wrapper).exists()).toBe(false)
    expect(viewport.addEventListener).not.toHaveBeenCalled()

    editableRef.value = true
    await settle()
    expect(barreMobile(wrapper).exists()).toBe(true)
    expect(viewport.addEventListener).toHaveBeenCalledWith('resize', expect.any(Function))
    viewport.redimensionner(480)
    await nextTick()
    expect((barreMobile(wrapper).element as HTMLElement).style.getPropertyValue('--cahier-mobile-bar-bottom')).toBe('320px')

    // La barre disparaît : les écouteurs sont retirés.
    editableRef.value = false
    await settle()
    expect(barreMobile(wrapper).exists()).toBe(false)
    expect(viewport.removeEventListener).toHaveBeenCalledWith('resize', expect.any(Function))
  })

  it('sans visualViewport (navigateur ancien), la barre reste au bas sans erreur', async () => {
    const descVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    const descMm = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true, writable: true })
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    vuesModifiees.push(() => {
      if (descVv) Object.defineProperty(window, 'visualViewport', descVv)
      else delete (window as any).visualViewport
      if (descMm) Object.defineProperty(window, 'matchMedia', descMm)
    })
    const { wrapper } = await monter()
    expect(barreMobile(wrapper).exists()).toBe(true)
    expect((barreMobile(wrapper).element as HTMLElement).style.getPropertyValue('--cahier-mobile-bar-bottom')).toBe('')
    expect(() => window.dispatchEvent(new Event('resize'))).not.toThrow()
  })
})
