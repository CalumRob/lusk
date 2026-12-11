import { mount } from '@vue/test-utils'
import { CarFront } from 'lucide-vue-next'
import { describe, expect, it } from 'vitest'

import type { CahierGroupedVerticalBarFigureData } from '@/fiche/cahierFigureGrammaire'
import CahierGroupedVerticalBarChart from '@/fiche/prototype/CahierGroupedVerticalBarChart.vue'

const figure: CahierGroupedVerticalBarFigureData = {
  categories: [
    { key: 'early', label: 'Early period', axisLabel: 'Early' },
    { key: 'late', label: 'Late period', axisLabel: 'Late' },
  ],
  series: [
    { key: 'north', label: 'North group', color: '#356a83', values: [2, 5] },
    { key: 'south', label: 'South group', color: '#a94b65', values: [3, 4] },
  ],
  xAxisTitle: 'Period',
  yAxisTitle: 'Measured quantity',
  description: 'Grouped comparison of two independent series.',
}

describe('CahierGroupedVerticalBarChart', () => {
  it('renders grouped series by category with axis labels and a category comparison tooltip', async () => {
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure } })

    const chart = wrapper.get('svg[role="img"]')
    expect(chart.attributes('aria-label')).toContain('Grouped comparison of two independent series.')
    expect(wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(4)
    expect(wrapper.text()).toContain('Period')
    expect(wrapper.text()).toContain('Measured quantity')
    expect(wrapper.text()).toContain('Early')
    expect(wrapper.text()).toContain('Late')

    await wrapper.get('button[aria-label^="Late period"]').trigger('focus')
    const tooltip = wrapper.get('.cahier-grouped-vertical-bar-chart__tooltip')
    expect(tooltip.text()).toContain('North group')
    expect(tooltip.text()).toContain('5')
    expect(tooltip.text()).toContain('South group')
    expect(tooltip.text()).toContain('4')
  })

  it('attaches a compared series under its focal row with its served rank only', async () => {
    const comparedFigure: CahierGroupedVerticalBarFigureData = {
      ...figure,
      series: [
        { ...figure.series[0]!, icon: CarFront },
        {
          key: 'north-reference',
          label: 'Groupe comparé : North group',
          color: '#8aa6b5',
          values: [3, 6],
          comparisonFor: 'north',
          ranks: [{ position: 2, size: 3 }, null],
        },
      ],
    }
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: comparedFigure } })

    await wrapper.get('button[aria-label^="Early period"]').trigger('focus')
    const tooltip = wrapper.get('.cahier-grouped-vertical-bar-chart__tooltip')
    const focalRow = tooltip.get('.cahier-figure-tooltip-row')
    const comparison = focalRow.get('.cahier-figure-tooltip-row-comparison')

    expect(tooltip.findAll('.cahier-figure-tooltip-row')).toHaveLength(1)
    expect(focalRow.get('dt').text()).toBe('North group')
    expect(focalRow.find('svg.cahier-figure-tooltip-icon').exists()).toBe(true)
    expect(comparison.get('.cahier-figure-tooltip-comparison-label').text()).toBe('Groupe comparé')
    expect(comparison.get('.cahier-figure-tooltip-comparison-value').text()).toBe('3')
    expect(comparison.get('.cahier-figure-tooltip-comparison-rank').text()).toBe('2e/3')
    expect(focalRow.attributes('aria-label')).toContain('rang 2e/3')
    expect(tooltip.text()).not.toMatch(/plus est mieux|moins est mieux/u)
    expect(tooltip.text()).not.toContain('Groupe comparé : North group')

    // The late category serves no rank, so the comparison shows only its value.
    await wrapper.get('button[aria-label^="Late period"]').trigger('focus')
    expect(wrapper.find('.cahier-figure-tooltip-comparison-rank').exists()).toBe(false)
  })

  it('suppresses a hidden comparison series from the tooltip and both accessible readings', async () => {
    const comparedFigure: CahierGroupedVerticalBarFigureData = {
      ...figure,
      series: [
        { ...figure.series[0]! },
        {
          key: 'north-reference',
          label: 'Groupe comparé : North group',
          color: '#8aa6b5',
          values: [3, 6],
          comparisonFor: 'north',
          ranks: [{ position: 2, size: 3 }, null],
        },
      ],
    }
    const wrapper = mount(CahierGroupedVerticalBarChart, {
      props: { figure: comparedFigure, hiddenSeriesKeys: ['north-reference'] },
    })

    // The hidden comparison contributes neither its values nor its rank to the
    // chart's accessible reading.
    const label = wrapper.get('svg[role="img"]').attributes('aria-label')!
    expect(label).toContain('North group : 2, 5')
    expect(label).not.toContain('Groupe comparé : North group : 3, 6')
    expect(label).not.toContain('2e/3')

    const category = wrapper.get('button[aria-label^="Early period"]')
    expect(category.attributes('aria-label')).toContain('North group : 2')
    expect(category.attributes('aria-label')).not.toContain('Groupe comparé')
    expect(category.attributes('aria-label')).not.toContain('2e/3')

    await category.trigger('focus')
    const tooltip = wrapper.get('.cahier-grouped-vertical-bar-chart__tooltip')
    expect(tooltip.findAll('.cahier-figure-tooltip-row')).toHaveLength(1)
    expect(tooltip.find('.cahier-figure-tooltip-row-comparison').exists()).toBe(false)
    expect(tooltip.get('.cahier-figure-tooltip-row').attributes('aria-label')).not.toContain('Groupe comparé')
  })

  it('also suppresses a hidden focal series and the comparison attached to it', async () => {
    const comparedFigure: CahierGroupedVerticalBarFigureData = {
      ...figure,
      series: [
        { ...figure.series[0]! },
        {
          key: 'north-reference',
          label: 'Groupe comparé : North group',
          color: '#8aa6b5',
          values: [3, 6],
          comparisonFor: 'north',
          ranks: [{ position: 2, size: 3 }, null],
        },
        { ...figure.series[1]! },
      ],
    }
    const wrapper = mount(CahierGroupedVerticalBarChart, {
      props: { figure: comparedFigure, hiddenSeriesKeys: ['north'] },
    })

    const label = wrapper.get('svg[role="img"]').attributes('aria-label')!
    expect(label).toContain('South group : 3, 4')
    expect(label).not.toContain('North group : 2, 5')
    expect(label).not.toContain('Groupe comparé : North group')
    expect(label).not.toContain('2e/3')

    await wrapper.get('button[aria-label^="Early period"]').trigger('focus')
    const tooltip = wrapper.get('.cahier-grouped-vertical-bar-chart__tooltip')
    expect(tooltip.findAll('.cahier-figure-tooltip-row')).toHaveLength(1)
    expect(tooltip.get('dt').text()).toBe('South group')
    expect(tooltip.find('.cahier-figure-tooltip-row-comparison').exists()).toBe(false)
  })

  it('omits unavailable values while keeping them explicit in the category description', () => {
    const incompleteFigure: CahierGroupedVerticalBarFigureData = {
      ...figure,
      series: [{ ...figure.series[0]!, values: [null, 5] }],
    }
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: incompleteFigure } })

    expect(wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(1)
    expect(wrapper.get('button[aria-label^="Early period"]').attributes('aria-label')).toContain('Indisponible')
  })

  it('uses a zero baseline and integer y-axis ticks for fractional values', () => {
    const fractionalFigure: CahierGroupedVerticalBarFigureData = {
      ...figure,
      series: [{ ...figure.series[0]!, values: [1.2, 8.8] }],
    }
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: fractionalFigure } })

    expect(wrapper.findAll('.cahier-figure-tick-label--y').map((tick) => tick.text())).toEqual(['0', '5', '9'])
  })

  describe('opt-in stacked segments (#1039)', () => {
    const heightOf = (rect: { attributes: (name: string) => string | undefined }) =>
      Number(rect.attributes('height'))
    const yOf = (rect: { attributes: (name: string) => string | undefined }) =>
      Number(rect.attributes('y'))

    const stackedFigure: CahierGroupedVerticalBarFigureData = {
      ...figure,
      segmentLegendLabel: 'Modes',
      segmentOrder: ['b', 'a', 'c'],
      series: [
        {
          key: 'north', label: 'North group', color: '#356a83', values: [10, 0],
          segments: [
            [
              { key: 'a', label: 'A', value: 4, color: '#111111' },
              { key: 'b', label: 'B hatch', value: 6, color: '#eeeeee', pattern: 'hatch' },
              { key: 'zero', label: 'Zero', value: 0, color: '#222222' },
            ],
            [],
          ],
        },
        {
          key: 'south', label: 'South group', color: '#a94b65', values: [5, 5],
          segments: [
            [{ key: 'c', label: 'C only compared', value: 5, color: '#333333' }],
            [{ key: 'a', label: 'A', value: 5, color: '#444444' }],
          ],
        },
      ],
    }

    it('draws segments bottom→top summing to the total, omits zero segments and empty stacked bars', () => {
      const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: stackedFigure } })
      const segments = wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__segment')
      // North/Early: a+b (zero omitted); North/Late: [] draws nothing; South: one per category.
      expect(wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(0)
      expect(segments.map((s) => `${s.attributes('data-series-key')}/${s.attributes('data-category-key')}/${s.attributes('data-segment-key')}`))
        .toEqual(['north/early/a', 'north/early/b', 'south/early/c', 'south/late/a'])
      const [a, b] = segments
      // 640×300 base geometry, domain 0–10 over a 216-unit plot: a=4u under b=6u.
      expect(heightOf(a!)).toBeCloseTo(86.4, 3)
      expect(heightOf(b!)).toBeCloseTo(129.6, 3)
      expect(yOf(b!)).toBeCloseTo(yOf(a!) - heightOf(b!), 6)
      expect(heightOf(a!) + heightOf(b!)).toBeCloseTo(216, 3)
    })

    it('hatches the patterned segment from its own pattern definition', () => {
      const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: stackedFigure } })
      const b = wrapper.get('[data-segment-key="b"]')
      expect(b.attributes('fill')).toMatch(/^url\(#.+hatch-0\)$/)
      const pattern = wrapper.get('pattern')
      expect(pattern.attributes('width')).toBe('5')
      expect(pattern.html()).toContain('#eeeeee')
      expect(pattern.html()).toContain('#356a83')
    })

    it('a null segments entry falls back to the plain bar; an empty entry draws nothing', () => {
      const mixed: CahierGroupedVerticalBarFigureData = {
        ...figure,
        series: [{ ...figure.series[0]!, values: [2, 5], segments: [null, []] }],
      }
      const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: mixed } })
      expect(wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(1)
      expect(wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__segment')).toHaveLength(0)
    })

    it('the segment legend unions positive kinds over every visible series, honours segmentOrder, and renders the hatch from the chart pattern itself', () => {
      const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: stackedFigure } })
      const legend = wrapper.get('[aria-label="Modes"]')
      // Union over both series (c exists only on the south series), listed
      // kinds first in segmentOrder. The declared zero-valued 'zero' segment
      // is excluded by the primitive — from the legend as from the drawing.
      expect(legend.findAll('.cahier-figure-legend-item').map((item) => item.get('.cahier-figure-legend-label').text()))
        .toEqual(['B hatch', 'A', 'C only compared'])
      // Single hatch definition: the legend swatch is a mini rect filled with
      // the very <pattern> the bars use — no CSS gradient imitation anywhere.
      const hatchRect = [...legend.element.querySelectorAll('svg rect')].find((el) => (el.getAttribute('fill') ?? '').includes('hatch-'))
      expect(hatchRect).toBeDefined()
      expect(hatchRect!.getAttribute('fill')).toMatch(/^url\(#.+hatch-\d+\)$/)
      expect(legend.html()).not.toContain('repeating-linear-gradient')
      const patternId = hatchRect!.getAttribute('fill')!.slice(5, -1)
      expect(wrapper.get(`pattern[id="${patternId}"]`).html()).toContain('#356a83')
    })

    it('an all-zero or all-null segments array draws no bar and no legend kinds (stacked mode, no plain fallback)', () => {
      const allZero: CahierGroupedVerticalBarFigureData = {
        ...figure,
        segmentLegendLabel: 'Modes',
        series: [{
          ...figure.series[0]!, values: [5, 5],
          segments: [
            [{ key: 'a', label: 'A', value: 0, color: '#111111' }, { key: 'b', label: 'B', value: null, color: '#222222' }],
            [{ key: 'c', label: 'C', value: 0, color: '#333333', pattern: 'hatch' }],
          ],
        }],
      }
      const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: allZero } })
      expect(wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__segment')).toHaveLength(0)
      expect(wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(0)
      expect(wrapper.find('pattern').exists()).toBe(false)
      expect(wrapper.find('[aria-label="Modes"]').exists()).toBe(false)
    })

    it('negative segments are omitted like zeros; only positive kinds are drawn and legended', () => {
      const withNegative: CahierGroupedVerticalBarFigureData = {
        ...figure,
        segmentLegendLabel: 'Modes',
        series: [{
          ...figure.series[0]!, values: [5, 5],
          segments: [
            [{ key: 'neg', label: 'Negative', value: -3, color: '#111111' }, { key: 'pos', label: 'Positive', value: 5, color: '#222222' }],
            [{ key: 'pos', label: 'Positive', value: 5, color: '#222222' }],
          ],
        }],
      }
      const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: withNegative } })
      expect(wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__segment').map((rect) => rect.attributes('data-segment-key')))
        .toEqual(['pos', 'pos'])
      expect(wrapper.find('[aria-label="Modes"]').text()).toBe('Positive')
    })

    it('in stacked mode the drawn total is the sum of positive segments — the series value is ignored', () => {
      const mismatch: CahierGroupedVerticalBarFigureData = {
        ...figure,
        series: [{
          ...figure.series[0]!, values: [999, 999],
          segments: [
            [{ key: 'a', label: 'A', value: 6, color: '#111111' }, { key: 'b', label: 'B', value: 4, color: '#222222' }],
            [{ key: 'a', label: 'A', value: 10, color: '#111111' }],
          ],
        }],
      }
      const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: mismatch } })
      const heights = wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__segment')
        .map((rect) => Number(rect.attributes('height')))
      // Domain is built from segment sums (10), so the 6+4 stack fills the 216-unit plot.
      expect(heights[0]! + heights[1]!).toBeCloseTo(216, 3)
      expect(wrapper.findAll('.cahier-figure-tick-label--y').map((tick) => tick.text())).not.toContain('999')
    })

    it('no segment legend without the label, and none at all on the plain unstacked path', () => {
      const noLabel: CahierGroupedVerticalBarFigureData = { ...stackedFigure, segmentLegendLabel: undefined }
      const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: noLabel } })
      expect(wrapper.find('[aria-label="Modes"]').exists()).toBe(false)
      const plain = mount(CahierGroupedVerticalBarChart, { props: { figure: { ...stackedFigure, segmentLegendLabel: 'Modes', series: figure.series } } })
      expect(plain.find('[aria-label="Modes"]').exists()).toBe(false)
      expect(plain.findAll('rect.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(4)
    })
  })

  it('supports signed values as bars extending from the zero baseline', () => {
    const signedFigure: CahierGroupedVerticalBarFigureData = {
      ...figure,
      series: [{ ...figure.series[0]!, values: [-2, 3] }],
    }
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure: signedFigure } })

    expect(wrapper.findAll('rect.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(2)
    expect(wrapper.get('svg[role="img"]').attributes('aria-label')).toContain('-2')
  })
})
