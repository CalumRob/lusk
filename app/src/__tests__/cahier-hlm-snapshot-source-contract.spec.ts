import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import { habitatStatusBadge } from '@/fiche/prototype/hlm-snapshot/section'
import { habitatSection } from './helpers/habitatSectionFixture'

const hlmDirectory = join(process.cwd(), 'src', 'fiche', 'prototype', 'hlm-snapshot')
const sources = {
  section: readFileSync(join(hlmDirectory, 'CahierHabitatSruSection.vue'), 'utf8'),
  bars: readFileSync(join(hlmDirectory, 'HlmSnapshotBars.vue'), 'utf8'),
  cloud: readFileSync(join(hlmDirectory, 'HlmSnapshotCloud.vue'), 'utf8'),
}

/** Only the scoped blocks are the section's own presentation; shared CSS is imported. */
function scopedStyle(source: string): string {
  return [...source.matchAll(/<style scoped>([\s\S]*?)<\/style>/gu)].map((match) => match[1]).join('\n')
}

function cssRule(source: string, selector: string): string {
  const start = source.indexOf(`${selector} {`)
  if (start < 0) return ''
  const end = source.indexOf('}', start)
  return source.slice(start + selector.length + 2, end)
}

class ResizeObserverMock {
  observe() { /* no-op */ }
  unobserve() { /* no-op */ }
  disconnect() { /* no-op */ }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
})

function mountSection() {
  return mount(CahierHabitatSruSection, { props: { evidence: habitatSection().evidence! } })
}

describe('HLM snapshot strict Cahier source contract (#1039)', () => {
  it('introduces no raw typography, colour or duplicated source-stamp shorthand', () => {
    for (const [name, source] of Object.entries(sources)) {
      const style = scopedStyle(source)
      for (const declaration of style.matchAll(/\bfont\s*:\s*([^;]+);/gu)) {
        expect(declaration[1].trim(), `${name}: ${declaration[0]}`)
          .toMatch(/^(?:var\(--[\w-]+\)|inherit)$/u)
      }
      expect(style, `${name}: raw font-size`).not.toMatch(/\bfont-size\s*:/u)
      expect(style, `${name}: raw font-weight`).not.toMatch(/\bfont-weight\s*:/u)
      expect(style, `${name}: raw line-height`).not.toMatch(/\bline-height\s*:/u)
      expect(style, `${name}: manual hyphenation`).not.toMatch(/\bhyphens\s*:/u)
      expect(source, `${name}: soft hyphen`).not.toMatch(/\u00AD/u)
      expect(source, `${name}: duplicated source stamp`)
        .not.toContain('500 var(--text-source-stamp-size)/1.4 var(--font-metadata)')
      expect(style, `${name}: hex colour`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/u)
      expect(style, `${name}: rgb colour`).not.toMatch(/\brgba?\(/u)
    }
  })

  it('routes the focal label, headers and counts through figure roles', () => {
    expect(cssRule(scopedStyle(sources.cloud), '.snapshot-cloud-focal-label'))
      .toContain('font: var(--type-figure-label)')

    const sectionStyle = scopedStyle(sources.section)
    expect(cssRule(sectionStyle, '.snapshot-categories th'))
      .toContain('font: var(--type-figure-label)')
    const countRule = cssRule(sectionStyle, '.snapshot-categories td')
    expect(countRule).toContain('font: var(--type-figure-comparison)')
    expect(countRule).toContain('color: var(--brand-200)')
    expect(countRule).not.toContain('--type-figure-value')
    expect(countRule).not.toContain('--ink')
  })

  it('uses the shared comparison helper wording, never a hand-written copy', () => {
    expect(sources.bars).toContain(
      "import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'",
    )
    expect(sources.bars).not.toMatch(/Groupe comparé/u)
    expect(sources.section).toContain(
      "import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'",
    )
    expect(sources.section).not.toMatch(/Groupe comparé/u)
  })

  it('uses the shared Cahier section prose role for the tension copy', () => {
    const wrapper = mountSection()
    expect(wrapper.get('.snapshot-copy .cahier-prose').classes()).toContain('argument-copy')
    wrapper.unmount()
  })

  it('renders the combined objective/status as one shared single-item legend, not a chip', () => {
    const wrapper = mountSection()
    expect(wrapper.find('.snapshot-status-badge').exists()).toBe(false)
    const legend = wrapper.get('.snapshot-status-row .cahier-figure-legend')
    expect(legend.classes()).toContain('snapshot-status-legend')
    const items = legend.findAll('.cahier-figure-legend-item')
    expect(items).toHaveLength(1)
    expect(items[0]!.text()).toBe(habitatStatusBadge(habitatSection().evidence!))
    expect(items[0]!.find('.cahier-figure-legend-mark--dot').exists()).toBe(true)
    expect(items[0]!.get('.cahier-figure-legend-mark').attributes('style'))
      .toContain('var(--hlm-status-met)')
    wrapper.unmount()
  })

  it('renders the comparison helper through the legend primitive with comparison ink', () => {
    const wrapper = mountSection()
    const helper = wrapper.get('.snapshot-compare-helper')
    expect(helper.element.tagName).toBe('UL')
    expect(helper.classes()).toContain('cahier-figure-legend')
    expect(helper.find('.cahier-figure-legend-label').text()).toBe(GROUPE_COMPARE_LABEL)
    expect(helper.find('.cahier-figure-legend-mark--square').exists()).toBe(true)
    expect(helper.get('.cahier-figure-legend-mark').attributes('style'))
      .toContain('var(--brand-200)')
    wrapper.unmount()
  })

  it('places bars, status, table and notes in the left column, prose and sources right', () => {
    const wrapper = mountSection()
    const left = wrapper.get('.snapshot-figure-col')
    const right = wrapper.get('.snapshot-copy')
    const order = ['snapshot-bars', 'snapshot-status-row', 'snapshot-compare-helper', 'snapshot-categories', 'snapshot-notes']
    expect(order.map((name) => [...left.element.children]
      .findIndex((child) => String(child.className).includes(name)))).toEqual([0, 1, 2, 3, 4])
    expect(String(right.element.children[0]!.className)).toContain('cahier-prose')
    expect(String(right.element.children[1]!.className)).toContain('snapshot-sources')
    expect(right.findAll('.cahier-evidence-source a')).toHaveLength(3)
    expect(left.findAll('.cahier-evidence-source').length).toBeGreaterThan(0)
    expect(wrapper.get('.snapshot-opening').element.compareDocumentPosition(
      wrapper.get('.snapshot-cloud').element,
    ) & 4).toBeTruthy()
    wrapper.unmount()
  })
})
