import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import { habitatStatusBadge } from '@/fiche/prototype/hlm-snapshot/section'
import { habitatSection } from './helpers/habitatSectionFixture'

const hlmDirectory = join(process.cwd(), 'src', 'fiche', 'prototype', 'hlm-snapshot')
const prototypeDirectory = join(process.cwd(), 'src', 'fiche', 'prototype')
const sources = {
  section: readFileSync(join(hlmDirectory, 'CahierHabitatSruSection.vue'), 'utf8'),
  bars: readFileSync(join(hlmDirectory, 'HlmSnapshotBars.vue'), 'utf8'),
  cloud: readFileSync(join(hlmDirectory, 'HlmSnapshotCloud.vue'), 'utf8'),
  scatter: readFileSync(join(prototypeDirectory, 'CahierScatterCloud.vue'), 'utf8'),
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
    expect(cssRule(scopedStyle(sources.scatter), '.cahier-scatter-focal-label'))
      .toContain('font: var(--type-figure-label)')

    const sectionStyle = scopedStyle(sources.section)
    expect(cssRule(sectionStyle, '.snapshot-categories th'))
      .toContain('font: var(--type-figure-label)')
    const countRule = cssRule(sectionStyle, '.snapshot-categories td')
    expect(countRule).toContain('font: var(--type-figure-status-count)')
    expect(countRule).toContain('color: var(--cahier-comparison-mint)')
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

  it('renders the combined objective/status as a badge', () => {
    const wrapper = mountSection()
    expect(wrapper.get('.snapshot-status-badge').text()).toBe(habitatStatusBadge(habitatSection().evidence!))
    wrapper.unmount()
  })

  it('uses a glyph-free axis label for the comparison table', () => {
    const wrapper = mountSection()
    const title = wrapper.get('.snapshot-categories .snapshot-compare-title')
    expect(title.classes()).toContain('type-figure-label')
    expect(title.text()).toBe(GROUPE_COMPARE_LABEL)
    expect(title.find('.cahier-figure-legend-mark').exists()).toBe(false)
    wrapper.unmount()
  })

  it('orders the quadrants as status, prose, bars, cloud', () => {
    const wrapper = mountSection()
    const left = wrapper.get('.snapshot-figure-col')
    const right = wrapper.get('.snapshot-status-col')
    expect(left.text()).not.toContain('Mixte SRU / RPLS')
    expect(right.find('.snapshot-status-badge').exists()).toBe(true)
    expect(right.find('.snapshot-categories').exists()).toBe(true)
    const prose = wrapper.get('.snapshot-copy')
    // SRU label, RPLS label, the RPLS « 2025 » dated link, INSEE label, PF label.
    expect(prose.findAll('.cahier-evidence-source a')).toHaveLength(5)
    expect(prose.findAll('.cahier-evidence-source a').map((link) => link.text())).toEqual([
      'Ministère chargé du logement — Communes et inventaire SRU', 'SDES — RPLS', '2025', 'INSEE — recensement de la population, logements', 'DGCL — fiches DGF / OFGL dotations-communes',
    ])
    expect(prose.element.compareDocumentPosition(left.element) & 4).toBeTruthy()
    expect([...wrapper.get('.snapshot-opening').element.children])
      .toEqual([right.element, prose.element, left.element, wrapper.get('.snapshot-cloud').element])
    wrapper.unmount()
  })
})
