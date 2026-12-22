import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierScatterCloud from '@/cahier/figure/marks/CahierScatterCloud.vue'
import {
  nearestScatterPoint,
  scatterAxisTitleGeometry,
  scatterGeometry,
  scatterTooltipAnchor,
} from '@/cahier/figure/marks/cahierScatterGeometry'
import type { CahierScatterPoint } from '@/cahier/figure/marks/cahierScatterGeometry'
import { formaterNombreFR } from '@/payload/selectors'
import {
  axisTicks,
  CAHIER_SCATTER_ZOOM_MAX,
  CAHIER_SCATTER_ZOOM_MIN,
  clampScatterZoom,
  panOrigin,
  scatterMaximum,
  visibleSpan,
  wheelZoomFactor,
  zoomOrigin,
} from '@/cahier/figure/marks/cahierScatterViewport'
import { domRect } from './helpers/domRect'

class ResizeObserverMock {
  observe() { /* no-op */ }
  unobserve() { /* no-op */ }
  disconnect() { /* no-op */ }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
})

/** Pointer-like event: jsdom and happy-dom have no reliable PointerEvent, so coordinates are attached. */
function pointer(type: string, clientX: number, clientY: number): Event {
  return Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    clientX, clientY, pointerId: 1, pointerType: 'mouse', button: 0,
  })
}

/** happy-dom's WheelEvent drops `ctrlKey` from its init dictionary; attach it to the instance. */
function wheel(deltaY: number, ctrlKey = false, clientX = 0, clientY = 0): WheelEvent {
  const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
  Object.defineProperty(event, 'ctrlKey', { value: ctrlKey })
  Object.defineProperty(event, 'clientX', { value: clientX })
  Object.defineProperty(event, 'clientY', { value: clientY })
  return event
}

const POINTS: readonly CahierScatterPoint[] = [
  { key: 'a', x: 10, y: 10, isFocal: true, fill: 'var(--red)' },
  { key: 'b', x: 20, y: 15, isFocal: false, fill: 'var(--blue)', ring: 'var(--green)' },
  { key: 'c', x: 5, y: 30, isFocal: false, fill: 'var(--blue)', solid: true },
]

interface MountOptions {
  points?: readonly CahierScatterPoint[]
  references?: readonly { axis: 'x' | 'y'; value: number }[]
  reperes?: { x?: { axis: 'x' | 'y'; value: number; label?: string } | null; y?: { axis: 'x' | 'y'; value: number; label?: string } | null } | null
  focalText?: string | null
  domainValues?: readonly number[]
  xMaximum?: number
  yMaximum?: number
  domainKey?: unknown
  formatTick?: (value: number, digits: number) => string
  emptyText?: string
  loading?: boolean
  loadingText?: string
  errorText?: string
  yTitle?: string
  /** Boîte rendue du SVG (CSS px) ; par défaut 440 × 300, identique au viewBox. */
  box?: { left: number; top: number; width: number; height: number }
}

function mountCloud(options: MountOptions = {}) {
  const wrapper = mount(CahierScatterCloud, {
    props: {
      points: options.points ?? POINTS,
      title: 'Titre',
      xTitle: 'X',
      yTitle: options.yTitle ?? 'Y',
      describe: (point: CahierScatterPoint) => ({
        title: `Point ${point.key}`,
        subtitle: 'Sous-titre',
        rows: [{ label: 'Abscisse', value: String(point.x), tone: 'neutral' as const }],
      }),
      references: options.references ?? [],
      reperes: options.reperes ?? null,
      focalText: options.focalText ?? null,
      domainValues: options.domainValues ?? [0, 30],
      xMaximum: options.xMaximum,
      yMaximum: options.yMaximum,
      domainKey: options.domainKey,
      regionId: 'region-test',
      plotLabel: 'Nuage de test',
      emptyText: options.emptyText ?? 'Vide',
      loading: options.loading ?? false,
      loadingText: options.loadingText ?? 'Chargement…',
      errorText: options.errorText ?? '',
      controlsLabel: 'Commandes de test',
      formatTick: options.formatTick,
    },
    slots: {
      header: '<p class="test-header">En-tête</p>',
      footer: '<p class="test-footer">Pied</p>',
    },
  })
  const svg = wrapper.get('.cahier-scatter-svg')
  // Par défaut, échelle 1 : les pixels client valent les unités SVG (viewBox 440 × 300 à la largeur par défaut).
  const box = options.box ?? { left: 0, top: 0, width: 440, height: 300 }
  vi.spyOn(svg.element, 'getBoundingClientRect').mockReturnValue(domRect(box))
  return { wrapper, svg }
}

function xLabels(wrapper: { findAll: (selector: string) => { text: () => string }[] }): string[] {
  return wrapper.findAll('.cahier-figure-tick-label--x').map((label) => label.text())
}

function yLabels(wrapper: { findAll: (selector: string) => { text: () => string }[] }): string[] {
  return wrapper.findAll('.cahier-figure-tick-label--y').map((label) => label.text())
}

function circleAt(wrapper: { findAll: (selector: string) => { element: Element }[] }, index: number) {
  const element = wrapper.findAll('.cahier-scatter-points circle')[index]!.element as SVGCircleElement
  return { x: Number(element.getAttribute('cx')), y: Number(element.getAttribute('cy')) }
}

describe('scatter viewport math (shared)', () => {
  it('clamps zoom, snapping the full view back to exactly 1', () => {
    expect(clampScatterZoom(0.2)).toBe(CAHIER_SCATTER_ZOOM_MIN)
    expect(clampScatterZoom(99)).toBe(CAHIER_SCATTER_ZOOM_MAX)
    expect(clampScatterZoom(1.5 * (1 / 1.5))).toBe(CAHIER_SCATTER_ZOOM_MIN)
    expect(clampScatterZoom(Number.NaN)).toBe(CAHIER_SCATTER_ZOOM_MIN)
  })

  it('keeps the data value under the anchor fixed while zooming, and never leaves [0, maximum]', () => {
    const origin = 10
    const maximum = 40
    const anchor = 0.25
    const before = origin + anchor * visibleSpan(maximum, 1)
    const after = zoomOrigin(origin, maximum, 1, 4, anchor) + anchor * visibleSpan(maximum, 4)
    expect(after).toBeCloseTo(before, 9)
    expect(zoomOrigin(35, 40, 4, 1, 0.9)).toBe(0)
    expect(zoomOrigin(0, 40, 4, 2, 0)).toBe(0)
  })

  it('takes wheel delta sign for direction and normalises line and page modes', () => {
    expect(wheelZoomFactor(-100, 0)).toBeGreaterThan(1)
    expect(wheelZoomFactor(100, 0)).toBeLessThan(1)
    expect(wheelZoomFactor(3, 1)).toBeCloseTo(wheelZoomFactor(48, 0), 9)
  })

  it('keeps five full-view ticks and narrows round ticks inside the zoomed window', () => {
    expect(axisTicks(0, 20, 20).map((tick) => tick.value)).toEqual([0, 5, 10, 15, 20])
    const values = axisTicks(5, 5, 20).map((tick) => tick.value)
    expect(values.length).toBeGreaterThanOrEqual(3)
    expect(values.every((value) => value >= 5 && value <= 10)).toBe(true)
    expect(values).not.toEqual([0, 5, 10, 15, 20])
  })

  it('pans by drag in the expected direction, with the y axis inverted', () => {
    expect(panOrigin(10, 40, 10, 50, 100)).toBe(5)
    expect(panOrigin(10, 40, 10, 50, 100, true)).toBe(15)
    expect(panOrigin(0, 40, 10, 50, 100)).toBe(0)
  })

  it('rounds the full-view maximum up to the step with a floor, and takes both as parameters', () => {
    expect(scatterMaximum([0, 12, 7])).toBe(15)
    expect(scatterMaximum([0, 2])).toBe(5)
    expect(scatterMaximum([0, 23], 10, 10)).toBe(30)
  })
})

describe('scatter geometry (shared)', () => {
  const points = [{ x: 10, y: 10 }, { x: 100, y: 50 }, { x: 190, y: 90 }]

  it('selects the nearest point inside the touch tolerance only', () => {
    expect(nearestScatterPoint(points, 14, 12, 10)).toEqual(points[0])
    expect(nearestScatterPoint(points, 150, 12, 10)).toBeNull()
  })

  it('clamps the tooltip horizontally and flips it vertically near the edges', () => {
    const left = scatterTooltipAnchor({ x: 0, y: 50 }, { width: 760, height: 340 }, 760)
    const right = scatterTooltipAnchor({ x: 760, y: 250 }, { width: 760, height: 340 }, 760)
    expect(parseFloat(left.x)).toBeGreaterThan(0)
    expect(parseFloat(right.x)).toBeLessThan(100)
    expect(left.above).toBe(false)
    expect(right.above).toBe(true)
    expect(right.y).toContain('- 10px')
    expect(scatterTooltipAnchor({ x: 40, y: 40 }, { width: 760, height: 340 }, 0).x).toBe('50.000%')
    // Fenêtre visible défilée : le centre est borné dans la fenêtre, pas dans tout le contenu.
    const scrolled = scatterTooltipAnchor({ x: 440, y: 100 }, { width: 440, height: 300 }, 300, 140)
    expect(parseFloat(scrolled.x) * 4.4).toBeCloseTo(290, 1)
  })

  it('keeps the plot margins and steps the height down on narrow plots', () => {
    expect(scatterGeometry(440)).toEqual({ width: 440, height: 300, margin: { top: 38, right: 26, bottom: 36, left: 64 } })
    expect(scatterGeometry(760).height).toBe(340)
  })

  it('derives the rotated title box from the plot geometry for every Hauteur (#1328)', () => {
    for (const [height, plotHeight] of [[240, 166], [340, 266], [480, 406]] as const) {
      const box = scatterAxisTitleGeometry(height)
      expect(box).toEqual({
        plotHeight,
        bottomMargin: 36,
        centreFromTop: 38 + plotHeight / 2,
      })
    }
  })

  it('derives tick precision from the tick step, so labels stay distinct', () => {
    const ticks = axisTicks(0, 0.3, 0.3)
    const labels = ticks.map((tick) => formaterNombreFR(tick.value, tick.digits))
    expect(labels).toEqual(['0', '0,075', '0,15', '0,225', '0,3'])
    expect(new Set(labels).size).toBe(labels.length)
  })
})

describe('CahierScatterCloud (shared, domain-neutral)', () => {
  it('draws one circle per point with the caller fill, ring and solid flags, and no Habitat wording', () => {
    const { wrapper } = mountCloud()
    const circles = wrapper.findAll('.cahier-scatter-points circle')
    expect(circles).toHaveLength(3)
    expect(circles[0]!.attributes('fill')).toBe('var(--red)')
    expect(circles[1]!.attributes('style')).toContain('stroke: var(--green)')
    expect(circles[1]!.classes()).toContain('is-ringed')
    expect(circles[2]!.classes()).toContain('is-solid')
    expect(wrapper.text()).not.toMatch(/SRU|Habitat|HLM/u)
    wrapper.unmount()
  })

  it('renders the caller header and footer slots around the plot', () => {
    const { wrapper } = mountCloud()
    expect(wrapper.find('figure > .test-header').exists()).toBe(true)
    expect(wrapper.find('figure > .test-footer').exists()).toBe(true)
    expect(wrapper.get('figcaption').text()).toBe('Titre')
    wrapper.unmount()
  })

  it('renders the zoom controls inside the plot area, plus any caller control', () => {
    const wrapper = mount(CahierScatterCloud, {
      props: {
        points: POINTS,
        title: '',
        xTitle: '',
        yTitle: '',
        describe: () => ({ title: '', rows: [] }),
        domainValues: [0, 30],
        regionId: 'region-test',
        plotLabel: 'Nuage de test',
        controlsLabel: 'Commandes de test',
      },
      slots: { controls: '<button class="test-settings" type="button">Réglages</button>' },
    })
    const row = wrapper.get('.cahier-scatter-plot .cahier-scatter-tools')
    expect(row.attributes('aria-label')).toBe('Commandes de test')
    expect(row.find('.test-settings').exists()).toBe(true)
    expect(row.findAll('button[aria-label]').map((button) => button.attributes('aria-label'))).toEqual([
      'Dézoomer', 'Zoomer', 'Réinitialiser le zoom',
    ])
    wrapper.unmount()
  })

  it('keeps every zoom control across zoom and reset: unavailable things are disabled, never removed', async () => {
    const { wrapper } = mountCloud()
    const snapshot = () => wrapper.findAll('.cahier-scatter-tools button[aria-label]').map((button) => ({
      label: button.attributes('aria-label'),
      disabled: button.attributes('disabled') !== undefined,
    }))
    const rest = snapshot()
    expect(rest).toHaveLength(3)
    expect(rest.find((slot) => slot.label === 'Dézoomer')!.disabled).toBe(true)
    await wrapper.get('button[aria-label="Zoomer"]').trigger('click')
    expect(snapshot()).toHaveLength(3)
    expect(snapshot().find((slot) => slot.label === 'Dézoomer')!.disabled).toBe(false)
    await wrapper.get('button[aria-label="Réinitialiser le zoom"]').trigger('click')
    expect(snapshot()).toEqual(rest)
    wrapper.unmount()
  })

  it('ctrl+wheel zooms around the cursor, changes the visible axis and prevents the browser zoom', async () => {
    const { wrapper, svg } = mountCloud({ domainValues: [0, 40] })
    const before = xLabels(wrapper)
    const event = wheel(-200, true)
    svg.element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    await wrapper.vm.$nextTick()
    expect(xLabels(wrapper)).not.toEqual(before)
    expect(wrapper.get('.cahier-scatter-svg').classes()).toContain('is-zoomed')
    wrapper.unmount()
  })

  it('plain wheel leaves page scroll alone at zoom 1 and zooms over the plot once zoomed', async () => {
    const { wrapper, svg } = mountCloud()
    const plain = wheel(-200)
    svg.element.dispatchEvent(plain)
    expect(plain.defaultPrevented).toBe(false)
    expect(wrapper.get('.cahier-scatter-svg').classes()).not.toContain('is-zoomed')
    svg.element.dispatchEvent(wheel(-200, true))
    await wrapper.vm.$nextTick()
    const zoomed = wheel(-200)
    svg.element.dispatchEvent(zoomed)
    expect(zoomed.defaultPrevented).toBe(true)
    wrapper.unmount()
  })

  it('emits open with the clicked point key, and a drag past the tolerance does not', async () => {
    const { wrapper, svg } = mountCloud()
    const b = circleAt(wrapper, 1)
    svg.element.dispatchEvent(pointer('pointerdown', b.x, b.y))
    svg.element.dispatchEvent(pointer('pointerup', b.x, b.y))
    expect(wrapper.emitted('open')).toEqual([['b']])

    const a = circleAt(wrapper, 0)
    svg.element.dispatchEvent(pointer('pointerdown', a.x, a.y))
    svg.element.dispatchEvent(pointer('pointermove', a.x + 30, a.y))
    svg.element.dispatchEvent(pointer('pointerup', a.x + 30, a.y))
    expect(wrapper.emitted('open')).toHaveLength(1)
    wrapper.unmount()
  })

  it('Enter emits open for the inspected point, which focus selects first', async () => {
    const { wrapper, svg } = mountCloud()
    await svg.trigger('focus')
    await svg.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('open')).toEqual([['a']])
    wrapper.unmount()
  })

  it('describes the inspected point through the caller callback in the shared tooltip', async () => {
    const { wrapper, svg } = mountCloud()
    const b = circleAt(wrapper, 1)
    svg.element.dispatchEvent(pointer('pointermove', b.x, b.y))
    await wrapper.vm.$nextTick()
    const tooltip = wrapper.get('[role="tooltip"]')
    expect(tooltip.text()).toContain('Point b')
    expect(tooltip.text()).toContain('Sous-titre')
    expect(tooltip.text()).toContain('Abscisse')
    expect(tooltip.attributes('style')).toContain('pointer-events: none')
    wrapper.unmount()
  })

  it('draws reference lines at the given values: x vertical, y horizontal', () => {
    const { wrapper } = mountCloud({ references: [{ axis: 'x', value: 10 }, { axis: 'y', value: 12 }] })
    const lines = wrapper.findAll('.cahier-scatter-references line')
    expect(lines).toHaveLength(2)
    expect(lines[0]!.attributes('x1')).toBe(lines[0]!.attributes('x2'))
    expect(lines[1]!.attributes('y1')).toBe(lines[1]!.attributes('y2'))
    wrapper.unmount()
  })

  it('draws no reference group when no references are given', () => {
    const { wrapper } = mountCloud()
    expect(wrapper.find('.cahier-scatter-references').exists()).toBe(false)
    wrapper.unmount()
  })

  it('draws the focal text beside the first focal point only when text is given', () => {
    const { wrapper } = mountCloud({ focalText: 'Repère' })
    expect(wrapper.get('.cahier-scatter-focal-label').text()).toBe('Repère')
    wrapper.unmount()
    const none = mountCloud()
    expect(none.wrapper.find('.cahier-scatter-focal-label').exists()).toBe(false)
    none.wrapper.unmount()
  })

  it('point focal : l’overlay prend le fill du point (échelle/catégorie), pas l’accent (#1369)', () => {
    const { wrapper } = mountCloud({ focalText: 'Repère' })
    const overlay = wrapper.find('.cahier-scatter-focal-overlay circle')
    expect(overlay.attributes('data-fill')).toBe('var(--red)')
    expect(overlay.attributes('style')).toContain('fill: var(--red)')
    expect(overlay.attributes('r')).toBe('6')
    wrapper.unmount()
    const sansFill = mountCloud({
      focalText: 'Repère',
      points: [{ key: 'z', x: 10, y: 10, isFocal: true, fill: '' }],
    })
    const overlayDefaut = sansFill.wrapper.find('.cahier-scatter-focal-overlay circle')
    expect(overlayDefaut.attributes('data-fill')).toBe('')
    expect(overlayDefaut.attributes('style') ?? '').not.toContain('fill:')
    sansFill.wrapper.unmount()
  })

  it('le repère partagé se dessine au-dessus des points (#1369)', () => {
    const { wrapper, svg } = mountCloud({ reperes: { y: { axis: 'y', value: 20, label: 'Seuil 20' } } })
    const repere = wrapper.find('[data-repere]')
    expect(repere.exists()).toBe(true)
    expect(repere.text()).toContain('Seuil 20')
    const html = svg.html()
    expect(html.indexOf('cahier-scatter-points')).toBeLessThan(html.indexOf('data-repere'))
    wrapper.unmount()
    const sans = mountCloud()
    expect(sans.wrapper.find('[data-repere]').exists()).toBe(false)
    sans.wrapper.unmount()
  })

  it('un repère sans libellé dessine la ligne seule, aucun texte (#1369)', () => {
    const { wrapper } = mountCloud({ reperes: { y: { axis: 'y', value: 20 } } })
    const repere = wrapper.find('[data-repere]')
    expect(repere.exists()).toBe(true)
    expect(repere.find('line').exists()).toBe(true)
    expect(repere.find('text').exists()).toBe(false)
    wrapper.unmount()
  })

  it('un repère sur l’axe X dessine une ligne verticale dans le tracé (#1369 r15)', () => {
    const { wrapper } = mountCloud({ reperes: { x: { axis: 'x', value: 15, label: 'Seuil X' } } })
    const ligne = wrapper.find('[data-repere] line')
    expect(ligne.attributes('x1')).toBe(ligne.attributes('x2'))
    expect(wrapper.find('[data-repere] text').text()).toBe('Seuil X')
    wrapper.unmount()
  })

  it('les deux repères se dessinent ensemble, un vertical et un horizontal (#1369 r15)', () => {
    const { wrapper } = mountCloud({
      reperes: {
        x: { axis: 'x', value: 15, label: 'Seuil X' },
        y: { axis: 'y', value: 20, label: 'Seuil Y' },
      },
    })
    const reperes = wrapper.findAll('[data-repere]')
    expect(reperes).toHaveLength(2)
    const lignes = reperes.map((r) => r.find('line'))
    expect(lignes.some((l) => l.attributes('x1') === l.attributes('x2'))).toBe(true)
    expect(lignes.some((l) => l.attributes('y1') === l.attributes('y2'))).toBe(true)
    expect(wrapper.text()).toContain('Seuil X')
    expect(wrapper.text()).toContain('Seuil Y')
    wrapper.unmount()
    const unSeul = mountCloud({ reperes: { x: { axis: 'x', value: 15 } } })
    expect(unSeul.wrapper.findAll('[data-repere]')).toHaveLength(1)
    unSeul.wrapper.unmount()
  })

  it('aux bornes du domaine, le marqueur entier (focal inclus) reste dans le viewBox (#1369 r16)', () => {
    const bord = [
      { key: 'max', x: 30, y: 30, isFocal: true, fill: '#888888' },
      { key: 'min', x: 0, y: 0, isFocal: false, fill: '#888888' },
    ]
    const { wrapper, svg } = mountCloud({ points: bord, focalText: 'Bord', domainValues: [0, 30], xMaximum: 30, yMaximum: 30 })
    const [vx, vy, vw, vh] = (svg.attributes('viewBox') ?? '0 0 440 300').split(/\s+/).map(Number)
    const cercles = wrapper.findAll('.cahier-scatter-points circle')
    expect(cercles).toHaveLength(2)
    for (const cercle of cercles) {
      const cx = Number(cercle.attributes('cx'))
      const cy = Number(cercle.attributes('cy'))
      const r = Number(cercle.attributes('r'))
      expect(cx - r).toBeGreaterThanOrEqual(vx)
      expect(cy - r).toBeGreaterThanOrEqual(vy)
      expect(cx + r).toBeLessThanOrEqual(vx + vw)
      expect(cy + r).toBeLessThanOrEqual(vy + vh)
    }
    // Le focal au bord droit : anneau r=6 + trait 3/2 aussi entier.
    const focal = wrapper.find('.cahier-scatter-focal-overlay circle')
    const fcx = Number(focal.attributes('cx'))
    const fcy = Number(focal.attributes('cy'))
    expect(fcx + 7.5).toBeLessThanOrEqual(vx + vw)
    expect(fcy - 7.5).toBeGreaterThanOrEqual(vy)
    // Le clip des marqueurs dépasse le tracé (marge du marqueur) sans sortir du viewBox.
    const rects = wrapper.findAll('clipPath rect')
    const markers = rects[rects.length - 1]
    expect(Number(markers.attributes('x')) + Number(markers.attributes('width'))).toBeLessThanOrEqual(vx + vw)
    wrapper.unmount()
  })

  it('un repère hors du domaine pleine vue n’est ni dessiné ni plaqué au bord (#1612 retour)', () => {
    const { wrapper } = mountCloud({ reperes: { y: { axis: 'y', value: 9999, label: 'Trop haut' } } })
    expect(wrapper.find('[data-repere]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('un repère dans le domaine mais hors de la fenêtre zoomée se plaque toujours au bord visible (#1369)', async () => {
    const { wrapper } = mountCloud({ reperes: { y: { axis: 'y', value: 29, label: 'Presque en haut' } } })
    await wrapper.get('button[aria-label="Zoomer"]').trigger('click')
    const repere = wrapper.find('[data-repere]')
    expect(repere.exists()).toBe(true)
    const y1 = Number(repere.find('line').attributes('y1'))
    expect(y1).toBeGreaterThanOrEqual(0)
    expect(y1).toBeLessThanOrEqual(300)
    wrapper.unmount()
  })

  it('resets zoom and the inspected point when the domain key changes', async () => {
    const { wrapper } = mountCloud({ domainKey: 'one' })
    await wrapper.get('button[aria-label="Zoomer"]').trigger('click')
    expect(wrapper.get('.cahier-scatter-svg').classes()).toContain('is-zoomed')
    await wrapper.setProps({ domainKey: 'two' })
    expect(wrapper.get('.cahier-scatter-svg').classes()).not.toContain('is-zoomed')
    wrapper.unmount()
  })

  it('formats ticks with the caller formatter and builds the full-view ticks from the domain values', () => {
    const { wrapper } = mountCloud({ domainValues: [0, 40], formatTick: (value) => `${value} u` })
    expect(xLabels(wrapper)).toEqual(['0 u', '10 u', '20 u', '30 u', '40 u'])
    wrapper.unmount()
  })

  it('accepts separate x and y maxima (two variables of different scale)', () => {
    const { wrapper } = mountCloud({
      domainValues: [0, 30],
      xMaximum: 100,
      yMaximum: 10,
      formatTick: (value) => String(value),
    })
    expect(xLabels(wrapper)).toEqual(['0', '25', '50', '75', '100'])
    expect(yLabels(wrapper)).toEqual(['0', '2.5', '5', '7.5', '10'])
    wrapper.unmount()
  })

  it('wraps a long rotated y title inside the plot and reserves its rail', () => {
    const yTitle = 'Distribution des étiquettes DPE (A à G) : A (%) — une très longue légende de variable qui doit se replier sans jamais être coupée en haut ni en bas du graphique'
    const { wrapper } = mountCloud({ yTitle })
    const title = wrapper.get('.cahier-figure-axis-title--y')
    const lines = title.findAll('.cahier-figure-axis-title__line')

    expect(lines.length).toBeGreaterThan(1)
    expect(title.attributes('data-line-count')).toBe(String(lines.length))
    // Le titre se replie dans la hauteur du tracé moins 12 : 300 (hauteur
    // par défaut à cette largeur) − 38 (haut) − 27 (bas #1613 round 3) − 12.
    expect(Number(title.attributes('data-title-width'))).toBeLessThanOrEqual(223)
    expect(lines.every((line) => line.text().length > 0)).toBe(true)

    const style = wrapper.get('.cahier-figure-frame').attributes('style') ?? ''
    const left = Number(/--cahier-figure-grid-left:\s*([\d.]+)%/u.exec(style)?.[1])
    expect(left).toBeGreaterThan(64 / 440 * 100)
    wrapper.unmount()
  })

  it('shows the empty text and draws no points when there is nothing to plot', () => {
    const { wrapper } = mountCloud({ points: [], emptyText: 'Aucun point.' })
    expect(wrapper.text()).toContain('Aucun point.')
    expect(wrapper.findAll('.cahier-scatter-points circle')).toHaveLength(0)
    wrapper.unmount()
  })

  it('shows the loading text instead of the empty message until the caller settles', () => {
    const { wrapper } = mountCloud({ points: [], loading: true, loadingText: 'Chargement des valeurs…', emptyText: 'Aucun point.' })
    const state = wrapper.get('.cahier-scatter-empty')
    expect(state.text()).toBe('Chargement des valeurs…')
    expect(state.attributes('role')).toBe('status')
    expect(wrapper.text()).not.toContain('Aucun point.')
    wrapper.unmount()
  })

  it('shows the read error instead of the empty message, because the result is unknown', () => {
    const { wrapper } = mountCloud({ points: [], errorText: 'Valeurs indisponibles.', emptyText: 'Aucun point.' })
    const state = wrapper.get('.cahier-scatter-empty')
    expect(state.text()).toBe('Valeurs indisponibles.')
    expect(state.attributes('role')).toBe('alert')
    expect(wrapper.text()).not.toContain('Aucun point.')
    wrapper.unmount()
  })
})

/**
 * Précision du pointeur (#1482) : la boîte rendue du SVG peut différer de
 * l'aspect du viewBox. Ici une boîte 880 × 300 pour un viewBox 440 × 300 :
 * `xMidYMid meet` garde l'échelle 1 et ajoute 220 px de marge à gauche. Un
 * repère visuel (position viewBox → pixels CSS) doit sélectionner le même
 * point, panoter à 1:1 et garder le point sous le curseur en zoomant.
 */
describe('CahierScatterCloud — pointeur → viewBox sous letterboxing (#1482)', () => {
  const BOITE = { left: 100, top: 50, width: 880, height: 300 }
  /** ViewBox 440 × 300 dans la boîte : échelle 1, marge horizontale 220 px, origines 100/50. */
  const versClient = (point: { x: number; y: number }) => ({ x: 100 + 220 + point.x, y: 50 + point.y })

  it('survole, tolère 24 px CSS et sélectionne le point sous le pointeur malgré la marge', async () => {
    const { wrapper, svg } = mountCloud({ box: BOITE })
    const b = circleAt(wrapper, 1)
    const client = versClient(b)
    const cercle = (index: number) => wrapper.findAll('.cahier-scatter-points circle')[index]!

    svg.element.dispatchEvent(pointer('pointermove', client.x, client.y))
    await wrapper.vm.$nextTick()
    expect(cercle(1).classes()).toContain('is-selected')

    // Tolérance de 24 px CSS : encore le point à 20 px, plus rien à 30 px.
    svg.element.dispatchEvent(pointer('pointermove', client.x + 20, client.y))
    await wrapper.vm.$nextTick()
    expect(cercle(1).classes()).toContain('is-selected')
    svg.element.dispatchEvent(pointer('pointermove', client.x + 30, client.y))
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('.cahier-scatter-points circle').some((c) => c.classes().includes('is-selected'))).toBe(false)

    svg.element.dispatchEvent(pointer('pointerdown', client.x, client.y))
    svg.element.dispatchEvent(pointer('pointerup', client.x, client.y))
    expect(wrapper.emitted('open')).toEqual([['b']])
    wrapper.unmount()
  })

  it('ctrl+roulette garde le point sous le curseur malgré la marge de letterboxing', async () => {
    const { wrapper, svg } = mountCloud({ box: BOITE })
    const b = circleAt(wrapper, 1)
    const client = versClient(b)
    svg.element.dispatchEvent(wheel(-200, true, client.x, client.y))
    await wrapper.vm.$nextTick()
    expect(wrapper.get('.cahier-scatter-svg').classes()).toContain('is-zoomed')
    const apres = circleAt(wrapper, 1)
    expect(apres.x).toBeCloseTo(b.x, 5)
    expect(apres.y).toBeCloseTo(b.y, 5)
    wrapper.unmount()
  })

  it('glisser-panoter déplace le contenu à 1:1 avec le pointeur en pixels CSS', async () => {
    const { wrapper, svg } = mountCloud({ box: BOITE })
    const b = circleAt(wrapper, 1)
    const client = versClient(b)
    svg.element.dispatchEvent(wheel(-200, true, client.x, client.y))
    await wrapper.vm.$nextTick()
    const avant = circleAt(wrapper, 1)
    const depart = { x: 470, y: 150 }
    svg.element.dispatchEvent(pointer('pointerdown', depart.x, depart.y))
    svg.element.dispatchEvent(pointer('pointermove', depart.x + 40, depart.y - 20))
    svg.element.dispatchEvent(pointer('pointerup', depart.x + 40, depart.y - 20))
    await wrapper.vm.$nextTick()
    const apres = circleAt(wrapper, 1)
    expect(apres.x - avant.x).toBeCloseTo(40, 2)
    expect(apres.y - avant.y).toBeCloseTo(-20, 2)
    wrapper.unmount()
  })

  it('survole, tolère 24 px CSS et sélectionne au clic sous une seconde boîte (échelle 1,25 + marge verticale)', async () => {
    // viewBox 440 × 300 dans une boîte 550 × 550 : meet → échelle 1,25, marge haute (550 − 300 × 1,25) / 2 = 87,5 px.
    const BOITE2 = { left: 30, top: 70, width: 550, height: 550 }
    const echelle = 550 / 440
    const margeY = (550 - 300 * echelle) / 2
    const { wrapper, svg } = mountCloud({ box: BOITE2 })
    const b = circleAt(wrapper, 1)
    const client = { x: 30 + b.x * echelle, y: 70 + margeY + b.y * echelle }
    const cercle = (index: number) => wrapper.findAll('.cahier-scatter-points circle')[index]!

    svg.element.dispatchEvent(pointer('pointermove', client.x, client.y))
    await wrapper.vm.$nextTick()
    expect(cercle(1).classes()).toContain('is-selected')

    // 20 px CSS = 16 unités viewBox ≤ tolérance 24 px (19,2 unités) ; 30 px = 24 unités > 19,2.
    svg.element.dispatchEvent(pointer('pointermove', client.x + 20, client.y))
    await wrapper.vm.$nextTick()
    expect(cercle(1).classes()).toContain('is-selected')
    svg.element.dispatchEvent(pointer('pointermove', client.x + 30, client.y))
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('.cahier-scatter-points circle').some((c) => c.classes().includes('is-selected'))).toBe(false)

    svg.element.dispatchEvent(pointer('pointerdown', client.x, client.y))
    svg.element.dispatchEvent(pointer('pointerup', client.x, client.y))
    expect(wrapper.emitted('open')).toEqual([['b']])
    wrapper.unmount()
  })
})
