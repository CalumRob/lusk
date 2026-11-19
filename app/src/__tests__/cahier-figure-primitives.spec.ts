/**
 * Shared Cahier figure primitives, behaviour the section-2 and Mobilité/AEDAR figures rely on:
 * - the line chart's `inspect: 'series'` mode (a series hit reads its own reading, leaves clear it);
 * - the grouped bar chart's optional x title (no title element when omitted, the category labels stay,
 *   the AEDAR-style figure with a title still renders it);
 * - the tooltip clamp at the figure edge (the tooltip centre never leaves the figure).
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierLineChart from '@/fiche/prototype/CahierLineChart.vue'
import CahierGroupedVerticalBarChart from '@/fiche/prototype/CahierGroupedVerticalBarChart.vue'
import { cahierChartTooltipXShare } from '@/fiche/cahierFigureGrammaire'
import type { CahierGroupedVerticalBarFigureData } from '@/fiche/cahierFigureGrammaire'

const lineProps = {
  xLabels: ['2012', '2013', '2014'],
  series: [
    { key: 'focal', label: 'Focal', color: '#111', points: [100, 101, 103] },
    { key: 'comparison', label: 'Groupe comparé', color: '#222', points: [100, 100, 101], comparison: true },
  ],
  yMinimum: 99,
  yMaximum: 104,
  yTicks: [100, 102, 104],
}

const figure = (overrides: Partial<CahierGroupedVerticalBarFigureData> = {}): CahierGroupedVerticalBarFigureData => ({
  categories: [
    { key: 'a', label: 'Avant 1977', axisLabel: 'Avant 1977' },
    { key: 'b', label: 'PLAI', axisLabel: 'PLAI' },
  ],
  series: [{ key: 'focal', label: 'Focal', color: '#111', values: [3, 5] }],
  yAxisTitle: 'Part (%)',
  description: 'Part par produit.',
  ...overrides,
})

describe('Line chart, inspect: series (#1039)', () => {
  it('a series hit reads its own selection and the reading is a series reading, not an x reading', async () => {
    const describe = (selection: { kind: string; key?: string; index?: number }) => selection.kind === 'series'
      ? { title: `Série ${selection.key}`, rows: [] }
      : null
    const wrapper = mount(CahierLineChart, { props: { ...lineProps, inspect: 'series', describe } })
    expect(wrapper.find('.cahier-line-chart__series-hit').exists()).toBe(true)
    expect(wrapper.find('.cahier-line-chart__hit').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    const hits = wrapper.findAll('.cahier-line-chart__series-hit')
    await hits[1]!.trigger('mouseenter')
    expect(wrapper.get('.cahier-figure-tooltip strong').text()).toBe('Série comparison')
    await hits[1]!.trigger('mouseleave')
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    await hits[0]!.trigger('focus')
    expect(wrapper.get('.cahier-figure-tooltip strong').text()).toBe('Série focal')
    await hits[0]!.trigger('blur')
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    wrapper.unmount()
  })

  it('the x mode (default) has no series hits: a cursor over the plot, not a series', () => {
    const wrapper = mount(CahierLineChart, { props: lineProps })
    expect(wrapper.find('.cahier-line-chart__series-hit').exists()).toBe(false)
    expect(wrapper.find('.cahier-line-chart__hit').exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('Grouped bar chart, optional x title (#1039)', () => {
  it('without an x title: no x axis-title element, the category labels still render, the aria label falls back', () => {
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: figure() } })
    expect(wrapper.find('.cahier-figure-axis-title--x').exists()).toBe(false)
    expect(wrapper.get('.cahier-figure-axis-title--y').text()).toBe('Part (%)')
    expect(wrapper.findAll('.cahier-figure-tick-label--x').map((label) => label.text())).toEqual(['Avant 1977', 'PLAI'])
    expect(wrapper.get('.cahier-grouped-vertical-bar-chart__hitboxes').attributes('aria-label')).toBe('Détails par catégorie')
    wrapper.unmount()
  })

  it('with an x title (the AEDAR-style figure): the title renders and names the group', () => {
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: figure({ xAxisTitle: 'Décile' }) } })
    expect(wrapper.get('.cahier-figure-axis-title--x').text()).toBe('Décile')
    expect(wrapper.get('.cahier-grouped-vertical-bar-chart__hitboxes').attributes('aria-label')).toBe('Détails par décile')
    wrapper.unmount()
  })
})

describe('Tooltip clamp at the figure edge (#1039)', () => {
  it('the tooltip centre is held a half-tooltip inside the figure, on both edges, and free in the middle', () => {
    // 320 px tooltip, 400 px figure, 1000 px viewport: half = 160 / 400 = 0.4.
    expect(cahierChartTooltipXShare(0.02, 400, 1000)).toBeCloseTo(0.4, 10)
    expect(cahierChartTooltipXShare(0.98, 400, 1000)).toBeCloseTo(0.6, 10)
    expect(cahierChartTooltipXShare(0.5, 400, 1000)).toBeCloseTo(0.5, 10)
  })

  it('a bar at the left edge anchors its tooltip at the clamp, not at the bar', async () => {
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: figure() } })
    // Rendered plot 400 px wide: the first category sits at the edge.
    const plot = wrapper.get('.cahier-grouped-vertical-bar-chart__plot').element as HTMLElement
    plot.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 200, right: 400, bottom: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    await wrapper.findAll('.cahier-grouped-vertical-bar-chart__category-hitbox')[0]!.trigger('mouseenter')
    const style = wrapper.get('.cahier-figure-tooltip').attributes('style') ?? ''
    expect(style).toContain('--cahier-figure-tooltip-anchor-x: 40%')
    wrapper.unmount()
  })
})
