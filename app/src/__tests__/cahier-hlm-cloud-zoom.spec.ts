import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import HlmSnapshotCloud from '@/fiche/prototype/hlm-snapshot/HlmSnapshotCloud.vue'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import { buildHabitatAggregateSection } from '@/fiche/prototype/hlm-snapshot/section'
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

/** Pointer-like event: jsdom and happy-dom have no reliable PointerEvent, so coordinates are attached. */
function pointer(type: string, clientX: number, clientY: number): Event {
  return Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    clientX, clientY, pointerId: 1, pointerType: 'mouse', button: 0,
  })
}

/** happy-dom's WheelEvent drops `ctrlKey` from its init dictionary; attach it to the instance. */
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
  const svg = wrapper.get('.cahier-scatter-svg')
  // Scale 1: client pixels equal SVG user units (viewBox 440 × 300 at renderedWidth 440).
  vi.spyOn(svg.element, 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, width: 440, height: 300, right: 440, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect)
  return { wrapper, svg, evidence }
}

function xLabels(wrapper: { findAll: (selector: string) => { text: () => string }[] }): string[] {
  return wrapper.findAll('.cahier-figure-tick-label--x').map((label) => label.text())
}

function circleCentre(wrapper: { findAll: (selector: string) => { element: Element }[] }, index: number) {
  const element = wrapper.findAll('.cahier-scatter-points circle')[index]!.element as SVGCircleElement
  return { x: Number(element.getAttribute('cx')), y: Number(element.getAttribute('cy')) }
}

describe('HLM cloud on the shared scatter (#1039)', () => {
  it('ctrl+wheel and plain wheel (once zoomed) change the Habitat axis; page scroll is untouched at zoom 1', async () => {
    const { wrapper, svg } = await mountCloud()
    const before = xLabels(wrapper)
    const plain = wheel(-200)
    svg.element.dispatchEvent(plain)
    expect(plain.defaultPrevented).toBe(false)
    svg.element.dispatchEvent(wheel(-200, true))
    await wrapper.vm.$nextTick()
    expect(xLabels(wrapper)).not.toEqual(before)
    const zoomedPlain = wheel(-200)
    svg.element.dispatchEvent(zoomedPlain)
    expect(zoomedPlain.defaultPrevented).toBe(true)
    wrapper.unmount()
  })

  it('keeps the five-slot control row with French labels; zoom and reset reach the Habitat domain', async () => {
    const { wrapper } = await mountCloud()
    const rest = xLabels(wrapper)
    expect(wrapper.findAll('.cahier-scatter-tools button')).toHaveLength(5)
    await wrapper.get('button[aria-label="Zoomer"]').trigger('click')
    expect(xLabels(wrapper)).not.toEqual(rest)
    await wrapper.get('button[aria-label="Réinitialiser le zoom"]').trigger('click')
    expect(xLabels(wrapper)).toEqual(rest)
    wrapper.unmount()
  })

  it('clicking a point opens its commune in a new tab with theme, prototype and comparaison preserved', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { wrapper, svg, evidence } = await mountCloud()
    const target = evidence.points[1]!
    const centre = circleCentre(wrapper, 1)
    svg.element.dispatchEvent(pointer('pointerdown', centre.x, centre.y))
    svg.element.dispatchEvent(pointer('pointerup', centre.x, centre.y))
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
    const centre = circleCentre(wrapper, 0)
    svg.element.dispatchEvent(pointer('pointerup', centre.x, centre.y))
    const url = new URL(String(open.mock.calls[0]![0]), 'http://localhost')
    expect(url.searchParams.has('comparaison')).toBe(false)
    expect(url.searchParams.get('theme')).toBe('habitat')
    wrapper.unmount()
    open.mockRestore()
  })

  it('a drag past the tolerance opens no territory', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { wrapper, svg } = await mountCloud()
    const centre = circleCentre(wrapper, 0)
    svg.element.dispatchEvent(pointer('pointerdown', centre.x, centre.y))
    svg.element.dispatchEvent(pointer('pointermove', centre.x + 30, centre.y))
    svg.element.dispatchEvent(pointer('pointerup', centre.x + 30, centre.y))
    expect(open).not.toHaveBeenCalled()
    wrapper.unmount()
    open.mockRestore()
  })

  it('Enter opens the focal commune, which focus selects first', async () => {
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

  it('hover shows the Habitat tooltip: actual base, virtual base and the legal objective', async () => {
    const { wrapper, svg, evidence } = await mountCloud()
    const index = evidence.points.findIndex((point) => !point.isFocal)
    const centre = circleCentre(wrapper, index)
    svg.element.dispatchEvent(pointer('pointermove', centre.x, centre.y))
    await wrapper.vm.$nextTick()
    const tooltip = wrapper.get('[role="tooltip"]')
    expect(tooltip.text()).toContain(evidence.points[index]!.name)
    expect(tooltip.text()).toContain('Base virtuelle')
    wrapper.unmount()
  })
})

describe('CahierHabitatSruSection focal SRU count table (#1039)', () => {
  it('marks only the focal table with the modifier', () => {
    const territory = { type: 'epci' as const, code: 'a', name: 'Focal' }
    const wrapper = mount(CahierHabitatSruSection, { props: { evidence: buildHabitatAggregateSection({
      territory,
      members: SNAPSHOT_GROUP,
      comparisonLabel: 'EPCI',
      comparisonNone: false,
      partialEpci: false,
      peers: [{ code: 'b', name: 'Peer', members: [snapshotCommune({ code: 'b1' })] }],
    }).evidence! } })
    const tables = wrapper.findAll('.snapshot-categories')
    expect(tables[0]!.classes()).toContain('snapshot-categories--focal')
    expect(tables[1]!.classes()).not.toContain('snapshot-categories--focal')
    wrapper.unmount()
  })

  it('colours each focal count by its SRU status variable at the shared status-count size, not raw sizes', () => {
    const source = readFileSync(join(hlmDirectory, 'CahierHabitatSruSection.vue'), 'utf8')
    const match = source.match(/\.snapshot-categories--focal td \{([^}]*)\}/u)
    expect(match).not.toBeNull()
    expect(match![1]).toContain('color: var(--snapshot-count-status)')
    expect(match![1]).not.toMatch(/font:|font-size|#[0-9a-fA-F]{3,8}\b|rgba?\(|cahier-theme-strong/u)
    const comparison = source.match(/\.snapshot-categories td \{([^}]*)\}/u)
    expect(comparison![1]).toContain('color: var(--cahier-comparison-mint)')
    expect(comparison![1]).toContain('font: var(--type-figure-status-count)')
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
