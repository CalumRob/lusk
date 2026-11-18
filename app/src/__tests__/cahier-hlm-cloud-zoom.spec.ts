import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import HlmSnapshotCloud from '@/fiche/prototype/hlm-snapshot/HlmSnapshotCloud.vue'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import { buildHabitatAggregateSection } from '@/fiche/prototype/hlm-snapshot/section'
import {
  axisTicks,
  clampCloudZoom,
  CLOUD_ZOOM_MAX,
  CLOUD_ZOOM_MIN,
  panOrigin,
  visibleSpan,
  wheelZoomFactor,
  zoomOrigin,
} from '@/fiche/prototype/hlm-snapshot/cloudViewport'
import { habitatSection, SNAPSHOT_GROUP, snapshotCommune } from './helpers/habitatSectionFixture'

const hlmDirectory = join(process.cwd(), 'src', 'fiche', 'prototype', 'hlm-snapshot')

class ResizeObserverMock {
  observe() { /* no-op */ }
  unobserve() { /* no-op */ }
  disconnect() { /* no-op */ }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
})

/** Pointer-like event: jsdom has no PointerEvent, so the coordinates are attached to a plain Event. */
function pointer(type: string, clientX: number, clientY: number): Event {
  return Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    clientX, clientY, pointerId: 1, pointerType: 'mouse', button: 0,
  })
}

/**
 * happy-dom's WheelEvent drops `ctrlKey` from its init dictionary, so the modifier
 * is attached to the instance; browsers set it from the init as usual.
 */
function wheel(deltaY: number, ctrlKey = false): WheelEvent {
  const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
  Object.defineProperty(event, 'ctrlKey', { value: ctrlKey })
  return event
}

async function mountCloud(query = 'theme=habitat&prototype=hlm&comparaison=epci') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/territoire/:type/:id', name: 'territoire', component: { template: '<div />' } },
    ],
  })
  await router.push(`/territoire/commune/35288?${query}`)
  await router.isReady()
  const evidence = habitatSection().evidence!
  const wrapper = mount(HlmSnapshotCloud, { props: { evidence }, global: { plugins: [router] } })
  const svg = wrapper.get('.snapshot-cloud-svg')
  // Scale 1: client pixels equal SVG user units (viewBox 440 × 300 at renderedWidth 440).
  vi.spyOn(svg.element, 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, width: 440, height: 300, right: 440, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect)
  return { wrapper, svg, evidence }
}

function xLabels(wrapper: { findAll: (selector: string) => { text: () => string }[] }): string[] {
  return wrapper.findAll('.cahier-figure-tick-label--x').map((label) => label.text())
}

describe('cloud zoom domain (#1039 owner feedback)', () => {
  it('clamps zoom, snapping the full view back to exactly 1', () => {
    expect(clampCloudZoom(0.2)).toBe(CLOUD_ZOOM_MIN)
    expect(clampCloudZoom(99)).toBe(CLOUD_ZOOM_MAX)
    expect(clampCloudZoom(1.5 * (1 / 1.5))).toBe(CLOUD_ZOOM_MIN)
    expect(clampCloudZoom(Number.NaN)).toBe(CLOUD_ZOOM_MIN)
  })

  it('keeps the data value under the cursor fixed while zooming', () => {
    const origin = 10
    const maximum = 40
    const anchor = 0.25
    const before = origin + anchor * visibleSpan(maximum, 1)
    const nextOrigin = zoomOrigin(origin, maximum, 1, 4, anchor)
    const after = nextOrigin + anchor * visibleSpan(maximum, 4)
    expect(after).toBeCloseTo(before, 9)
  })

  it('never leaves the window outside [0, maximum] when zooming out', () => {
    expect(zoomOrigin(35, 40, 4, 1, 0.9)).toBe(0)
    expect(zoomOrigin(0, 40, 4, 2, 0)).toBe(0)
  })

  it('wheel delta sign zooms in when negative and out when positive', () => {
    expect(wheelZoomFactor(-100, 0)).toBeGreaterThan(1)
    expect(wheelZoomFactor(100, 0)).toBeLessThan(1)
    expect(wheelZoomFactor(3, 1)).toBeCloseTo(wheelZoomFactor(48, 0), 9)
  })

  it('keeps the original five full-view ticks, and narrows nice ticks inside the zoomed window', () => {
    expect(axisTicks(0, 20, 20).map((tick) => tick.value)).toEqual([0, 5, 10, 15, 20])
    const zoomed = axisTicks(5, 5, 20)
    const values = zoomed.map((tick) => tick.value)
    expect(values.length).toBeGreaterThanOrEqual(3)
    expect(values.every((value) => value >= 5 && value <= 10)).toBe(true)
    expect(values).not.toEqual([0, 5, 10, 15, 20])
  })

  it('pans by drag in the expected direction, with y inverted', () => {
    expect(panOrigin(10, 40, 10, 50, 100)).toBe(5)
    expect(panOrigin(10, 40, 10, 50, 100, true)).toBe(15)
    expect(panOrigin(0, 40, 10, 50, 100)).toBe(0)
  })
})

describe('HLM cloud zoom and point opening (#1039 owner feedback)', () => {
  it('ctrl+wheel always zooms around the cursor and changes the visible axis, preventing page zoom', async () => {
    const { wrapper, svg } = await mountCloud()
    const before = xLabels(wrapper)
    const event = wheel(-200, true)
    svg.element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    await wrapper.vm.$nextTick()
    expect(xLabels(wrapper)).not.toEqual(before)
    expect(wrapper.get('.snapshot-cloud-svg').classes()).toContain('is-zoomed')
    wrapper.unmount()
  })

  it('plain wheel does not hijack page scroll at zoom 1, but zooms while the pointer is over the plot once zoomed', async () => {
    const { wrapper, svg } = await mountCloud()
    const plain = wheel(-200)
    svg.element.dispatchEvent(plain)
    expect(plain.defaultPrevented).toBe(false)
    expect(wrapper.get('.snapshot-cloud-svg').classes()).not.toContain('is-zoomed')

    svg.element.dispatchEvent(wheel(-200, true))
    await wrapper.vm.$nextTick()
    const zoomed = wheel(-200)
    svg.element.dispatchEvent(zoomed)
    expect(zoomed.defaultPrevented).toBe(true)
    wrapper.unmount()
  })

  it('zoom buttons change the visible domain and reset returns to the full view', async () => {
    const { wrapper } = await mountCloud()
    const full = xLabels(wrapper)
    await wrapper.get('button[aria-label="Zoomer"]').trigger('click')
    await wrapper.vm.$nextTick()
    const zoomedLabels = xLabels(wrapper)
    expect(zoomedLabels).not.toEqual(full)
    await wrapper.get('button[aria-label="Réinitialiser le zoom"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(xLabels(wrapper)).toEqual(full)
    expect(wrapper.get('.snapshot-cloud-svg').classes()).not.toContain('is-zoomed')
    wrapper.unmount()
  })

  it('clicking a point opens its commune in a new tab with theme, prototype and comparaison preserved', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { wrapper, svg, evidence } = await mountCloud()
    const target = evidence.points[1]!
    const circle = wrapper.findAll('.snapshot-cloud-points circle')[1]!.element as SVGCircleElement
    svg.element.dispatchEvent(pointer('pointerdown', Number(circle.getAttribute('cx')), Number(circle.getAttribute('cy'))))
    svg.element.dispatchEvent(pointer('pointerup', Number(circle.getAttribute('cx')), Number(circle.getAttribute('cy'))))
    expect(open).toHaveBeenCalledTimes(1)
    const [href, target_, features] = open.mock.calls[0]!
    const url = new URL(String(href), 'http://localhost')
    expect(url.pathname).toBe(`/territoire/commune/${target.code}`)
    expect(url.searchParams.get('theme')).toBe('habitat')
    expect(url.searchParams.get('prototype')).toBe('hlm')
    expect(url.searchParams.get('comparaison')).toBe('epci')
    expect(target_).toBe('_blank')
    expect(features).toBe('noopener')
    wrapper.unmount()
    open.mockRestore()
  })

  it('omits the comparaison param when the current route has none', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { wrapper, svg } = await mountCloud('theme=habitat&prototype=hlm')
    const circle = wrapper.findAll('.snapshot-cloud-points circle')[0]!.element as SVGCircleElement
    svg.element.dispatchEvent(pointer('pointerup', Number(circle.getAttribute('cx')), Number(circle.getAttribute('cy'))))
    const url = new URL(String(open.mock.calls[0]![0]), 'http://localhost')
    expect(url.searchParams.has('comparaison')).toBe(false)
    expect(url.searchParams.get('theme')).toBe('habitat')
    wrapper.unmount()
    open.mockRestore()
  })

  it('a drag past the tolerance pans or ends without opening a territory', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { wrapper, svg } = await mountCloud()
    const circle = wrapper.findAll('.snapshot-cloud-points circle')[0]!.element as SVGCircleElement
    const cx = Number(circle.getAttribute('cx'))
    const cy = Number(circle.getAttribute('cy'))
    svg.element.dispatchEvent(pointer('pointerdown', cx, cy))
    svg.element.dispatchEvent(pointer('pointermove', cx + 30, cy))
    svg.element.dispatchEvent(pointer('pointerup', cx + 30, cy))
    expect(open).not.toHaveBeenCalled()
    wrapper.unmount()
    open.mockRestore()
  })

  it('Enter opens the inspected point in a new tab', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { wrapper, svg, evidence } = await mountCloud()
    await svg.trigger('focus')
    await svg.trigger('keydown', { key: 'Enter' })
    const focal = evidence.points.find((point) => point.isFocal)!
    expect(open).toHaveBeenCalledTimes(1)
    expect(new URL(String(open.mock.calls[0]![0]), 'http://localhost').pathname).toBe(`/territoire/commune/${focal.code}`)
    wrapper.unmount()
    open.mockRestore()
  })

  it('keeps the hover tooltip working on pointer move', async () => {
    const { wrapper, svg, evidence } = await mountCloud()
    const other = evidence.points.find((point) => !point.isFocal)!
    const index = evidence.points.indexOf(other)
    const circle = wrapper.findAll('.snapshot-cloud-points circle')[index]!.element as SVGCircleElement
    svg.element.dispatchEvent(pointer('pointermove', Number(circle.getAttribute('cx')), Number(circle.getAttribute('cy'))))
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[role="tooltip"]').text()).toContain(other.name)
    wrapper.unmount()
  })
})

describe('focal territory SRU count table (#1039 owner feedback)', () => {
  it('marks only the focal table with the Habitat-coloured figure-value modifier', () => {
    const territory = { type: 'epci' as const, code: 'a', name: 'Focal' }
    const input = {
      territory,
      members: SNAPSHOT_GROUP,
      comparisonLabel: 'EPCI',
      comparisonNone: false,
      partialEpci: false,
      peers: [{ code: 'b', name: 'Peer', members: [snapshotCommune({ code: 'b1' })] }],
    }
    const wrapper = mount(CahierHabitatSruSection, { props: { evidence: buildHabitatAggregateSection(input).evidence! } })
    const tables = wrapper.findAll('.snapshot-categories')
    expect(tables[0]!.classes()).toContain('snapshot-categories--focal')
    expect(tables[1]!.classes()).not.toContain('snapshot-categories--focal')
    wrapper.unmount()
  })

  it('colours each focal count by its SRU status variable at the figure-value size, not raw sizes', () => {
    const source = readFileSync(join(hlmDirectory, 'CahierHabitatSruSection.vue'), 'utf8')
    const match = source.match(/\.snapshot-categories--focal td \{([^}]*)\}/u)
    expect(match).not.toBeNull()
    expect(match![1]).toContain('color: var(--snapshot-count-status)')
    expect(match![1]).toContain('font: var(--type-figure-value)')
    expect(match![1]).not.toMatch(/font-size|#[0-9a-fA-F]{3,8}\b|rgba?\(|cahier-theme-strong/u)
    const comparison = source.match(/\.snapshot-categories td \{([^}]*)\}/u)
    expect(comparison![1]).toContain('color: var(--cahier-comparison-mint)')
  })

  it('binds each focal count to the --hlm-status-<key> of its own column', () => {
    const territory = { type: 'epci' as const, code: 'a', name: 'Focal' }
    const wrapper = mount(CahierHabitatSruSection, { props: { evidence: buildHabitatAggregateSection({
      territory,
      members: SNAPSHOT_GROUP,
      comparisonLabel: 'EPCI',
      comparisonNone: false,
      partialEpci: false,
      peers: [{ code: 'b', name: 'Peer', members: [snapshotCommune({ code: 'b1' })] }],
    }).evidence! } })
    const [focal, comparison] = wrapper.findAll('.snapshot-categories')
    const focalCells = focal!.findAll('td')
    expect(focalCells.map((cell) => cell.attributes('data-category'))).toEqual(
      focal!.findAll('th').map((header) => header.attributes('data-category')),
    )
    for (const cell of focalCells) {
      const key = cell.attributes('data-category')
      expect(cell.attributes('style')).toContain(`--snapshot-count-status: var(--hlm-status-${key})`)
    }
    expect(comparison!.classes()).not.toContain('snapshot-categories--focal')
    wrapper.unmount()
  })
})

describe('cloud control row is fixed and icon-only (#1039 owner feedback)', () => {
  const LABELS = ['Défiler vers la gauche', 'Dézoomer', 'Zoomer', 'Réinitialiser le zoom', 'Défiler vers la droite']

  it('always renders the same five icon-only buttons with French aria-label and title, and no visible group titles', async () => {
    const { wrapper } = await mountCloud()
    const row = wrapper.get('.snapshot-cloud-tools')
    expect(row.text()).toBe('')
    expect(wrapper.text()).not.toContain('Défilement horizontal')
    const buttons = row.findAll('button')
    expect(buttons.map((button) => button.attributes('aria-label'))).toEqual(LABELS)
    expect(buttons.map((button) => button.attributes('title'))).toEqual(LABELS)
    expect(buttons.every((button) => button.find('svg').exists())).toBe(true)
    wrapper.unmount()
  })

  it('keeps every slot in place across zoom, reset and edge states: unavailable things are disabled or hidden, never removed', async () => {
    const { wrapper } = await mountCloud()
    const snapshot = () => wrapper.findAll('.snapshot-cloud-tools button').map((button) => ({
      label: button.attributes('aria-label'),
      disabled: button.attributes('disabled') !== undefined,
      hidden: button.classes('is-unavailable'),
    }))
    const rest = snapshot()
    expect(rest.map((slot) => slot.label)).toEqual(LABELS)
    expect(rest.find((slot) => slot.label === 'Dézoomer')!.disabled).toBe(true)
    expect(rest.find((slot) => slot.label === 'Défiler vers la gauche')!.hidden).toBe(true)

    await wrapper.get('button[aria-label="Zoomer"]').trigger('click')
    const zoomed = snapshot()
    expect(zoomed.map((slot) => slot.label)).toEqual(LABELS)
    expect(zoomed.find((slot) => slot.label === 'Dézoomer')!.disabled).toBe(false)
    expect(zoomed.find((slot) => slot.label === 'Défiler vers la gauche')!.hidden).toBe(false)

    await wrapper.get('button[aria-label="Réinitialiser le zoom"]').trigger('click')
    expect(snapshot()).toEqual(rest)
    wrapper.unmount()
  })
})
