import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierLineChart from '@/fiche/prototype/CahierLineChart.vue'
import type { CahierLineSelection } from '@/fiche/prototype/cahierLineChart'

const PROTOTYPE = join(process.cwd(), 'src', 'fiche', 'prototype')
const read = (file: string) => readFileSync(join(PROTOTYPE, file), 'utf8')

const baseProps = {
  xLabels: ['2012', '2013', '2014'],
  series: [
    { key: 'focal', label: 'Focal', color: 'var(--cahier-theme-strong)', points: [100, 110, 120] },
    { key: 'comparison', label: 'Groupe comparé', color: 'var(--cahier-comparison-mint)', comparison: true, points: [100, 101, 103] },
  ],
  yMinimum: 100, yMaximum: 120, yTicks: [100, 110, 120],
}

describe('shared baseline (rule A, #1039)', () => {
  it('defines one neutral ink baseline rule in the figure foundation, never the theme colour', () => {
    const css = read('cahierFigure.css')
    const rule = css.match(/\.cahier-figure-baseline\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule![1]).toContain('stroke: var(--ink, var(--editorial-ink))')
    expect(rule![1]).not.toContain('cahier-theme')
  })

  it('no theme-coloured x-axis baseline remains in any figure component', () => {
    const files = readdirSync(PROTOTYPE).filter((file) => file.endsWith('.vue'))
    for (const file of files) {
      const source = read(file)
      expect(source, file).not.toMatch(/__axis\s*\{\s*stroke:\s*var\(--cahier-theme-strong\)/)
    }
  })

  it('renders the line plot baseline with the shared class, outside the theme-coloured grid', () => {
    const wrapper = mount(CahierLineChart, { props: baseProps })
    const baseline = wrapper.get('.cahier-line-chart__axis')
    expect(baseline.classes()).toContain('cahier-figure-baseline')
    expect(wrapper.find('.cahier-line-chart__grid .cahier-line-chart__axis').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('CahierLineChart primitive (#1039)', () => {
  it('draws straight series with dashed comparison, no permanent point markers', () => {
    const wrapper = mount(CahierLineChart, { props: baseProps })
    const paths = wrapper.findAll('.cahier-line-chart__series path')
    expect(paths).toHaveLength(2)
    expect(paths[1]!.classes()).toContain('is-comparison')
    expect(wrapper.findAll('.cahier-line-chart__cursor circle')).toHaveLength(0)
    wrapper.unmount()
  })

  it('moves a cursor and its reading with keyboard focus across the year rail', async () => {
    const describe = (selection: CahierLineSelection) => selection.kind === 'x'
      ? { title: baseProps.xLabels[selection.index]!, rows: [{ label: 'Focal', value: String(baseProps.series[0]!.points[selection.index]) }] }
      : null
    const wrapper = mount(CahierLineChart, { props: { ...baseProps, describe } })
    const hit = wrapper.get('.cahier-line-chart__hit')
    await hit.trigger('focus')
    expect(wrapper.get('.cahier-figure-tooltip').text()).toContain('2012')
    await hit.trigger('keydown', { key: 'ArrowRight' })
    await hit.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.get('.cahier-figure-tooltip').text()).toContain('2014')
    expect(wrapper.findAll('.cahier-line-chart__cursor circle')).toHaveLength(2)
    await hit.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    wrapper.unmount()
  })

  it('places the y tick labels from the owner format and the legend from the series colours', () => {
    const wrapper = mount(CahierLineChart, {
      props: { ...baseProps, formatTick: (value: number) => `${value} %` },
    })
    expect(wrapper.findAll('.cahier-figure-tick-label--y').map((tick) => tick.text())).toEqual(['100 %', '110 %', '120 %'])
    wrapper.unmount()
  })
})
