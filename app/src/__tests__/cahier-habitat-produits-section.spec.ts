import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import CahierHabitatProduitsSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatProduitsSection.vue'
import CahierDonutChart from '@/fiche/prototype/CahierDonutChart.vue'
import CahierLineChart from '@/fiche/prototype/CahierLineChart.vue'
import CahierGroupedVerticalBarChart from '@/fiche/prototype/CahierGroupedVerticalBarChart.vue'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'
import type { CahierGroupedVerticalBarFigureData } from '@/fiche/cahierFigureGrammaire'
import CahierEvidenceSource from '@/fiche/prototype/CahierEvidenceSource.vue'
import { buildHabitatProduitsSection, PRODUIT_LABELS, servedRank } from '@/fiche/prototype/hlm-snapshot/produitsSection'
import { PRODUIT_COLORS } from '@/fiche/prototype/hlm-snapshot/produitsColors'
import * as grammaire from '@/fiche/cahierFigureGrammaire'
import { cahierNiceDomain } from '@/fiche/cahierFigureGrammaire'
import { CAHIER_DONUT_DIM_OPACITY } from '@/fiche/prototype/cahierDonut'
import communesFixture from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import produitsFixture from '@/fiche/prototype/hlm-snapshot/produits-data.json'
import type { HlmCommune } from '@/fiche/prototype/hlm-snapshot/model'
import { HABITAT_SNAPSHOT_SOURCE_REGISTER } from '@/fiche/prototype/hlm-snapshot/section'
import { cahierSectionRendererFor } from '@/fiche/prototype/cahierSectionRenderers'
import { cahierCaptureFamily } from '@/fiche/prototype/cahierExportCapture'

const communes = communesFixture as HlmCommune[]
const membersOf = (type: 'epci' | 'departement', code: string) =>
  communes.filter((commune) => (type === 'epci' ? commune.epciCode : commune.dept) === code)
const RANK_TEXT = /=?(\d+)(er|e)\/\d+/

function section(type: 'commune' | 'epci' | 'departement', code: string, comparisonNone = false, peerCodes = ['22002']) {
  const peers = comparisonNone ? null : peerCodes.map((id) => ({ code: id, codes: [id] }))
  return buildHabitatProduitsSection({
    territory: { type, code, name: `Territoire ${code}` },
    focalCodes: type === 'commune' ? [code] : membersOf(type, code).map((c) => c.code),
    comparisonPeers: peers,
    comparisonLabel: comparisonNone ? null : 'EPCI',
    comparisonNone,
  })
}

/** Two same-level peers, 22002 and 29019 (fixture counts in the worked examples below). */
const TWO_PEERS = [{ code: '22002', codes: ['22002'] }, { code: '29019', codes: ['29019'] }]
function twoPeerSection(code = '35288') {
  return buildHabitatProduitsSection({
    territory: { type: 'commune', code, name: 'Saint-Malo' },
    focalCodes: [code], comparisonPeers: TWO_PEERS, comparisonLabel: 'EPCI', comparisonNone: false,
  }).evidence!
}

// The owner's order: by observed mean rent, lowest first.
const PRODUCT_KEYS = ['hlm_avant_1977', 'plai', 'plus_pla_ordinaire', 'pls', 'pli', 'autres']

describe('Habitat section 2 - six product groups and SDES counts (#1039)', () => {
  it('six groups; PLAI merged (10/11 in all years, 19 977); SDES counts for the pre-1977, PLI and other buckets', () => {
    expect(produitsFixture.meta.groups).toHaveLength(6)
    expect(produitsFixture.meta.groups).not.toContain('tres_social')
    expect(produitsFixture.meta.groups).toContain('hlm_avant_1977')
    const groups = produitsFixture.meta.groups
    const totals = Object.values(produitsFixture.communes).map((row) => row.g)
    const groupTotal = (key: string) => totals.reduce((sum, g) => sum + g[groups.indexOf(key)]!, 0)
    expect(groupTotal('plai')).toBe(19977)
    // SDES correspondence, Brittany 2025: PLUS avant 1977 = conventionné 50–55, 99 (64 308)
    // plus non-conventionné 50–53 (135) = 64 443, the published count exactly.
    expect(groupTotal('hlm_avant_1977')).toBe(64443)
    // PLI = code 16 (427) plus non-conventionné 54, 55, 99 (235) = 662.
    expect(groupTotal('pli')).toBe(662)
    expect(groupTotal('plus_pla_ordinaire')).toBe(98371)
    expect(groupTotal('pls')).toBe(9433)
    expect(groupTotal('autres')).toBe(2387)
    expect(totals.reduce((sum, g) => sum + g.reduce((a, b) => a + b, 0), 0)).toBe(195273)
    expect(PRODUIT_LABELS.hlm_avant_1977).toBe('HLM avant 1977')
    expect(Object.keys(PRODUIT_LABELS)).toHaveLength(6)
  })

  it('orders the six products by observed rent, lowest first, with no composition footnote', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence.composition.segments.map((s) => s.key)).toEqual(PRODUCT_KEYS)
    expect(evidence).not.toHaveProperty('compositionNote')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.find('.produits-composition-note').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('PLA-LM')
    expect(new Set(Object.values(PRODUIT_COLORS)).size).toBe(6)
    wrapper.unmount()
  })

  it('the four quadrants: stock top-left, prose top-right, donut bottom-left, first-letting gap bottom-right', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const quadrants = wrapper.get('.produits-opening').element.children
    expect([...quadrants].map((node) => node.className.split(' ')[0])).toEqual([
      'produits-stock-cell', 'argument-side', 'produits-donut-cell', 'produits-flux-cell',
    ])
    wrapper.unmount()
  })
})

describe('Donut of the stock by product: rings, colours, dimming, hidden comparison (#1039)', () => {
  it('the inner ring is the territory and the outer ring the Groupe comparé, both in the owner rent order', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    const donut = wrapper.findComponent(CahierDonutChart)
    const rings = donut.props('rings') as readonly { key: string; dimmed?: boolean; segments: readonly { key: string }[] }[]
    expect(rings.map((ring) => ring.key)).toEqual(['focal', 'comparison'])
    expect(rings[0]!.dimmed).toBeFalsy()
    expect(rings[1]!.dimmed).toBe(true)
    expect(rings[0]!.segments.map((segment) => segment.key)).toEqual(PRODUCT_KEYS)
    // Six inner arcs, and five outer: the two peers hold no « Autres » dwelling, so that group has no arc.
    expect(wrapper.findAll('.cahier-donut__arc')).toHaveLength(11)
    wrapper.unmount()
  })

  it('arc focus ids are instance-unique: two donuts sharing a title do not collide', () => {
    const rings = [{
      key: 'focal', label: 'Territoire', segments: [{ key: 'plai', label: 'PLAI', value: 1, color: '#000000' }],
    }]
    const props = { title: 'Même titre', rings, describe: () => null, legendLabel: 'Produits', ringLegendLabel: 'Anneaux' }
    // Both donuts live in the same app, exactly as two same-titled figures on one page would.
    const TwoDonuts = defineComponent({
      render: () => h('div', [h(CahierDonutChart, props), h(CahierDonutChart, props)]),
    })
    const wrapper = mount(TwoDonuts)
    const ids = wrapper.findAll('.cahier-donut__arc').map((arc) => arc.attributes('id') ?? '')
    expect(ids).toHaveLength(2)
    expect(ids.every((id) => id.startsWith('cahier-donut-'))).toBe(true)
    expect(new Set(ids).size).toBe(2)
    wrapper.unmount()
  })

  it('the comparison ring at rest takes the same dim opacity as a de-emphasised focal segment (one shared constant)', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    const arcs = wrapper.findAll('.cahier-donut__arc')
    // Inner ring: the product colour at full opacity. Outer ring (same order): the product colour dimmed.
    expect(arcs[0]!.attributes('style')).toContain(`fill: ${PRODUIT_COLORS.hlm_avant_1977}`)
    expect(arcs[0]!.attributes('style')).toContain('opacity: 1')
    expect(arcs[6]!.attributes('style')).toContain(`fill: ${PRODUIT_COLORS.hlm_avant_1977}`)
    expect(arcs[6]!.attributes('style')).toContain(`opacity: ${CAHIER_DONUT_DIM_OPACITY}`)
    expect(arcs[6]!.attributes('style')).not.toContain('color-mix')
    expect(CAHIER_DONUT_DIM_OPACITY).toBe(0.55)
    wrapper.unmount()
  })

  it('a zero-share group leaves no arc (the single-peer outer ring keeps only the groups its peer holds)', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    // 22002 holds only PLAI and PLUS & PLA ordinaire: the outer ring has two arcs.
    expect(wrapper.findAll('.cahier-donut__arc')).toHaveLength(8)
    wrapper.unmount()
  })

  it('segments start at 12 o’clock and run clockwise: the first arc begins on the top of the outer band', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    expect(wrapper.findAll('.cahier-donut__arc')[0]!.attributes('d')).toMatch(/^M130\.00,42\.00 /)
    wrapper.unmount()
  })

  it('hidden comparison: one ring, six arcs, one legend, no comparison colours and no outer ring', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288', true).evidence! } })
    expect(wrapper.findAll('.cahier-donut__arc')).toHaveLength(6)
    expect(wrapper.findAll('.cahier-donut__arc').some((arc) => (arc.attributes('style') ?? '').includes('color-mix'))).toBe(false)
    expect(wrapper.findComponent(CahierDonutChart).props('rings')).toHaveLength(1)
    wrapper.unmount()
  })

  it('a product tooltip (keyboard focus) shows the shared rows: share and rent, each with the Groupe comparé value and rank', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    // Inner PLAI arc: index 1 of the inner ring.
    await wrapper.findAll('.cahier-donut__arc')[1]!.trigger('focus')
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.get('strong').text()).toBe('PLAI')
    const rows = tooltip.findAll('.cahier-figure-tooltip-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.get('dt').text()).toBe('Part du parc')
    expect(rows[0]!.get('.cahier-figure-tooltip-comparison-rank').text()).toMatch(RANK_TEXT)
    expect(rows[1]!.get('dt').text()).toBe('Loyer moyen')
    expect(rows[1]!.get('dd').text()).toBe('5,81 €/m²')
    expect(rows[1]!.get('.cahier-figure-tooltip-comparison-value').text()).toBe('6,23 €/m²')
    expect(rows[1]!.get('.cahier-figure-tooltip-comparison-rank').text()).toBe('2e/3')
    await wrapper.findAll('.cahier-donut__arc')[1]!.trigger('blur')
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    wrapper.unmount()
  })

  it('a product without a published rent shows its share row only', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    // Autres: index 5 of the inner ring.
    await wrapper.findAll('.cahier-donut__arc')[5]!.trigger('focus')
    const rows = wrapper.findAll('.cahier-figure-tooltip-row')
    expect(rows).toHaveLength(1)
    expect(wrapper.get('.cahier-figure-tooltip').text()).not.toContain('Loyer moyen')
    wrapper.unmount()
  })

  // jsdom has no CSS cascade, so pointer-events and the absence of bespoke hover/muted
  // markup can only be guarded at source level. The pointer-linked behaviour itself is
  // asserted by the mount tests below (focus and real pointermove).
  it('source contract: arcs carry pointer-events none, the overlay alone takes the pointer, no bespoke hover/muted markup', () => {
    const source = readFileSync(join(process.cwd(), 'src', 'fiche', 'prototype', 'CahierDonutChart.vue'), 'utf8')
    expect(source).toMatch(/\.cahier-donut__arc \{ stroke: none; pointer-events: none; \}/)
    expect(source).toMatch(/\.cahier-donut__hit \{ fill: transparent; pointer-events: all;/)
    expect(source).not.toMatch(/:hover/)
    expect(source).not.toMatch(/is-muted/)
  })

})

describe('Linked hover: one product emphasised in both rings (#1039)', () => {
  const arcOf = (wrapper: ReturnType<typeof mount>, ring: 'focal' | 'comparison', key: string) =>
    wrapper.get(`[id$="-${ring}-${key}"]`)
  const opacityOf = (arc: { attributes: (name: string) => string | undefined }) => {
    const match = /opacity: ([\d.]+)/.exec(arc.attributes('style') ?? '')
    return match ? Number(match[1]) : null
  }

  it('focusing a focal segment emphasises that product in both rings and de-emphasises the rest', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    await arcOf(wrapper, 'focal', 'plai').trigger('focus')
    for (const ring of ['focal', 'comparison'] as const) {
      expect(arcOf(wrapper, ring, 'plai').classes()).toContain('is-active')
      expect(opacityOf(arcOf(wrapper, ring, 'plai'))).toBe(1)
      expect(opacityOf(arcOf(wrapper, ring, 'pls'))).toBe(CAHIER_DONUT_DIM_OPACITY)
    }
    expect(wrapper.get('.cahier-figure-tooltip strong').text()).toBe('PLAI')
    wrapper.unmount()
  })

  it('focusing a comparison segment emphasises the focal and the comparison segment of the same product', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    await arcOf(wrapper, 'comparison', 'pls').trigger('focus')
    expect(arcOf(wrapper, 'focal', 'pls').classes()).toContain('is-active')
    expect(arcOf(wrapper, 'comparison', 'pls').classes()).toContain('is-active')
    expect(opacityOf(arcOf(wrapper, 'focal', 'pls'))).toBe(1)
    expect(opacityOf(arcOf(wrapper, 'comparison', 'pls'))).toBe(1)
    expect(opacityOf(arcOf(wrapper, 'focal', 'plai'))).toBe(CAHIER_DONUT_DIM_OPACITY)
    expect(opacityOf(arcOf(wrapper, 'comparison', 'plai'))).toBe(CAHIER_DONUT_DIM_OPACITY)
    expect(wrapper.get('.cahier-figure-tooltip strong').text()).toBe('PLS')
    wrapper.unmount()
  })

  it('blurring clears the emphasis: the focal ring is at full opacity, the comparison ring back at rest', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    await arcOf(wrapper, 'comparison', 'pls').trigger('focus')
    await arcOf(wrapper, 'comparison', 'pls').trigger('blur')
    expect(wrapper.findAll('.is-active')).toHaveLength(0)
    expect(opacityOf(arcOf(wrapper, 'focal', 'plai'))).toBe(1)
    expect(opacityOf(arcOf(wrapper, 'comparison', 'plai'))).toBe(CAHIER_DONUT_DIM_OPACITY)
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    wrapper.unmount()
  })

  it('a real pointer move over the ring (pointermove on the hit overlay) emphasises that product in both rings', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    const hit = wrapper.get('.cahier-donut__hit').element as SVGCircleElement
    // jsdom has no layout: give the overlay the 260 × 260 viewBox box, so client coordinates map onto the viewBox.
    hit.getBoundingClientRect = () => ({ left: 0, top: 0, width: 260, height: 260, right: 260, bottom: 260, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    let shown: string | null = null
    // Sweep the outer ring's mid-band (radius 107 of 260) until the pointer is over the PLAI segment.
    for (let degrees = 0; degrees < 360 && shown !== 'PLAI'; degrees += 2) {
      const angle = (degrees * Math.PI) / 180
      hit.dispatchEvent(new MouseEvent('pointermove', { clientX: 130 + Math.sin(angle) * 107, clientY: 130 - Math.cos(angle) * 107, bubbles: true }))
      await nextTick()
      shown = wrapper.find('.cahier-figure-tooltip strong').exists() ? wrapper.get('.cahier-figure-tooltip strong').text() : null
    }
    expect(shown).toBe('PLAI')
    expect(arcOf(wrapper, 'focal', 'plai').classes()).toContain('is-active')
    expect(arcOf(wrapper, 'comparison', 'plai').classes()).toContain('is-active')
    // Leaving the overlay clears the emphasis and the tooltip.
    hit.dispatchEvent(new MouseEvent('pointerleave', { bubbles: true }))
    await nextTick()
    expect(wrapper.findAll('.is-active')).toHaveLength(0)
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    wrapper.unmount()
  })

  it('single ring (« Aucune comparaison »): one ring, the focused product emphasised, the rest de-emphasised', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288', true).evidence! } })
    expect(wrapper.findAll('.cahier-donut__arc')).toHaveLength(6)
    expect(wrapper.findAll('[id*="-comparison-"]')).toHaveLength(0)
    await arcOf(wrapper, 'focal', 'pls').trigger('focus')
    expect(arcOf(wrapper, 'focal', 'pls').classes()).toContain('is-active')
    expect(opacityOf(arcOf(wrapper, 'focal', 'pls'))).toBe(1)
    expect(opacityOf(arcOf(wrapper, 'focal', 'plai'))).toBe(CAHIER_DONUT_DIM_OPACITY)
    await arcOf(wrapper, 'focal', 'pls').trigger('blur')
    expect(opacityOf(arcOf(wrapper, 'focal', 'plai'))).toBe(1)
    wrapper.unmount()
  })
})

describe('Index of the stock — nice bounds, the 100 tick, no origin rank (#1039)', () => {
  it('the value axis is not forced to start at 100, but 100 always carries a tick and its grid line', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const stock = wrapper.findComponent(CahierLineChart)
    const ticks = stock.props('yTicks') as number[]
    expect(ticks).toContain(100)
    expect(stock.props('yMinimum') as number).toBeLessThanOrEqual(100)
    expect(wrapper.findAll('.cahier-figure-tick-label--y').map((tick) => tick.text())).toContain('100')
    // No explanatory note about the axis: the axis behaviour alone carries it.
    expect(wrapper.props('evidence')).not.toHaveProperty('stockAxisMinimum')
    expect(wrapper.text()).not.toContain('prolongé')
    wrapper.unmount()
  })

  it('the nice domain contains 100 even when every value sits above it, and it is a graded tick', () => {
    const domain = cahierNiceDomain([100, 104.2, 121.7])
    expect(domain.minimum).toBeLessThanOrEqual(100)
    expect(domain.ticks).toContain(100)
    expect(domain.minimum).toBeGreaterThanOrEqual(100 - 10)
  })

  it('no rank at the origin year (2012 = 100 for everyone), in the tooltip either: the year 2013 keeps its rank', async () => {
    const evidence = twoPeerSection()
    expect(evidence.stockTrajectory[0]!.comparisonRank).toBeNull()
    expect(evidence.stockTrajectory[1]!.comparisonRank).toEqual({ position: 3, size: 3, ties: null })
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    const hit = wrapper.findComponent(CahierLineChart).get('.cahier-line-chart__hit')
    await hit.trigger('focus')
    const first = wrapper.get('.cahier-figure-tooltip')
    expect(first.get('strong').text()).toBe('2012')
    expect(first.findAll('.cahier-figure-tooltip-row')[0]!.find('.cahier-figure-tooltip-comparison-rank').exists()).toBe(false)
    // The dwelling count keeps its rank at the origin year.
    expect(first.findAll('.cahier-figure-tooltip-row')[1]!.find('.cahier-figure-tooltip-comparison-rank').exists()).toBe(true)
    await hit.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.get('.cahier-figure-tooltip').findAll('.cahier-figure-tooltip-row')[0]!.get('.cahier-figure-tooltip-comparison-rank').text()).toBe('3e/3')
    wrapper.unmount()
  })

  it('stock index worked example: the SUMMED peer stock, not a mean of peer indices', () => {
    // 22002: 4 → 4 homes; 29019: 16 239 → 16 302 homes. Summed index 2013 = 100 × 16 306 / 16 243 = 100.387859…
    // A mean of the two peer indices would give 100.194.
    const built = twoPeerSection()
    expect(built.stockTrajectory[1]!.comparisonIndex).toBeCloseTo(100.387859, 5)
    expect(built.stockTrajectory[1]!.comparisonTotal).toBe(16306)
  })
})

describe('First lettings figure — share of 2015–2024 first lettings per product (#1039)', () => {
  it('the value is the product’s share of the dwellings first let in 2015–2024 (worked example, PLAI of 35288)', () => {
    const plai = section('commune', '35288').evidence!.firstLettings.find((row) => row.key === 'plai')!
    expect(plai.focalShare).toBeCloseTo(23.2581, 3)
    expect(plai.label).toBe('PLAI')
  })

  it('the six products in the owner rent order, all with the focal share', () => {
    const rows = section('commune', '35288').evidence!.firstLettings
    expect(rows.map((row) => row.key)).toEqual(PRODUCT_KEYS)
    expect(rows.reduce((total, row) => total + row.focalShare, 0)).toBeCloseTo(100, 6)
  })

  it('the entries bars: title « Entrées dans le parc locatif social, 2015–2024 », y title « Part des entrées (%) », no x title; 0 keeps its tick', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    expect(wrapper.get('.produits-flux-cell .produits-title').text()).toBe('Entrées dans le parc locatif social, 2015–2024')
    expect(wrapper.get('.produits-flux-cell .cahier-figure-axis-title--y').text()).toBe('Part des entrées (%)')
    expect(wrapper.find('.produits-flux-cell .cahier-figure-axis-title--x').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Par loyer moyen')
    // Same shared Cahier geometry as the Mobilité figures: 640 × 300.
    expect(wrapper.get('.produits-flux-cell .cahier-grouped-vertical-bar-chart__plot svg').attributes('viewBox')).toBe('0 0 640 300')
    expect(wrapper.get('.produits-stock svg').attributes('viewBox')).toBe('0 0 640 300')
    expect(wrapper.findAll('.produits-flux-cell .cahier-grouped-vertical-bar-chart__category-hitbox')).toHaveLength(6)
    expect(wrapper.findAll('.produits-flux-cell .cahier-figure-tick-label--y').map((tick) => tick.text())).toContain('0')
    wrapper.unmount()
  })

  it('the tooltip keeps the total row (with its rank) and adds one unranked row per focal entry kind: count · share of the product', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    await wrapper.findAll('.produits-flux-cell .cahier-grouped-vertical-bar-chart__category-hitbox')[1]!.trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.get('strong').text()).toBe('PLAI')
    const rows = tooltip.findAll('.cahier-figure-tooltip-row')
    // Total + neuve/acquisition/autre (Saint-Malo PLAI has no réentrée, so no such row).
    expect(rows).toHaveLength(4)
    expect(rows[0]!.get('dt').text()).toBe('Entrées 2015–2024')
    expect(rows[0]!.get('dd').text()).toBe('23,3 %')
    expect(rows[0]!.get('.cahier-figure-tooltip-row-comparison').text()).toContain('Groupe comparé')
    expect(rows[0]!.get('.cahier-figure-tooltip-comparison-rank').text()).toMatch(RANK_TEXT)
    // Per-kind rows: count · share of the product's own entries, Groupe comparé in the
    // same form, and no rank on a segment.
    const kindRows: readonly [string, string, string][] = [
      ['Construction neuve', '207 · 87,3 %', '257 · 87,4 %'],
      ['Acquisition', '20 · 8,4 %', '10 · 3,4 %'],
      ['Autre / ambigu', '10 · 4,2 %', '26 · 8,8 %'],
    ]
    kindRows.forEach(([label, value, comparison], index) => {
      const row = rows[index + 1]!
      expect(row.get('dt').text()).toBe(label)
      expect(row.get('dd').text()).toBe(value)
      expect(row.get('.cahier-figure-tooltip-comparison-value').text()).toBe(comparison)
      expect(row.find('.cahier-figure-tooltip-comparison-rank').exists()).toBe(false)
    })
    wrapper.unmount()
  })

  it('no comparison: no comparison segments, no plain bars, and no comparison readings in the tooltip', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288', true).evidence! } })
    // Focal stacked segments only: PLAI 3 + PLUS 2 + PLS 3 + Autres 1 = 9; PLI and
    // Avant 1977 have no entries, hence no segment and no sliver bar.
    expect(wrapper.findAll('.produits-flux-cell .cahier-grouped-vertical-bar-chart__segment'))
      .toHaveLength(9)
    expect(wrapper.findAll('.produits-flux-cell .cahier-grouped-vertical-bar-chart__segment')
      .every((rect) => rect.attributes('data-series-key') === 'focal')).toBe(true)
    expect(wrapper.findAll('.produits-flux-cell .cahier-grouped-vertical-bar-chart__bar')).toHaveLength(0)
    expect(section('commune', '35288', true).evidence!.firstLettings.every((row) => row.comparisonShare === null)).toBe(true)
    await wrapper.findAll('.produits-flux-cell .cahier-grouped-vertical-bar-chart__category-hitbox')[1]!.trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.findAll('.cahier-figure-tooltip-row')).toHaveLength(4)
    expect(tooltip.find('.cahier-figure-tooltip-row-comparison').exists()).toBe(false)
    wrapper.unmount()
  })

  it('the signed gain/loss helper and its gap figure are gone', () => {
    expect((grammaire as Record<string, unknown>).cahierSignedNiceYAxisScale).toBeUndefined()
    expect(section('commune', '35288').evidence).not.toHaveProperty('gainLoss')
  })
})

describe('Entries by entry kind — fixture k, hierarchy outcomes, stacked bars and legend (#1039)', () => {
  const GROUPS = produitsFixture.meta.groups as readonly string[]
  const kOf = (code: string, group: string) =>
    (produitsFixture.communes as unknown as Record<string, { k: number[][] }>)[code]!.k[GROUPS.indexOf(group)]!
  const entryKindCounts = (code: string, group: string) =>
    section('commune', code).evidence!.firstLettings.find((row) => row.key === group)!
      .entryKinds.map((kind) => kind.focalCount)
  const figureOf = (wrapper: ReturnType<typeof mount>) =>
    wrapper.findComponent(CahierGroupedVerticalBarChart).props('figure') as unknown as CahierGroupedVerticalBarFigureData
  const segmentRects = (wrapper: ReturnType<typeof mount>, seriesKey: string, categoryKey: string) =>
    wrapper.findAll(`.produits-flux-cell .cahier-grouped-vertical-bar-chart__segment[data-series-key="${seriesKey}"][data-category-key="${categoryKey}"]`)

  it('fixture reconciliation: every commune has k (6 groups × 4 kinds) summing to h 2015–2019 + 2020–2024, regional totals exact', () => {
    const rows = produitsFixture.communes as unknown as Record<string, { h: number[][]; k: number[][] }>
    const totals = [0, 0, 0, 0]
    for (const row of Object.values(rows)) {
      expect(row.k).toHaveLength(6)
      row.k.forEach((perKind, gi) => {
        expect(perKind).toHaveLength(4)
        expect(perKind.every((value) => Number.isInteger(value) && value >= 0)).toBe(true)
        expect(perKind.reduce((a, b) => a + b, 0)).toBe(row.h[4]![gi]! + row.h[5]![gi]!)
        perKind.forEach((value, ki) => { totals[ki]! += value })
      })
    }
    // Report hierarchy totals (new-supply §1.2): neuve / acquisition / réentrée stricte / autre.
    expect(totals).toEqual([30_909, 1_488, 478, 543])
    expect(totals.reduce((a, b) => a + b, 0)).toBe(33_418)
  })

  it('check communes in the fixture: Pont-Croix réentrée 32 (acquisition 1 sits in Autres), Rennes réentrée 122, Saint-Malo pré-77 empty, 56240 pure neuve', () => {
    // Pont-Croix 29218: the 32 restructured dwellings are pré-77; its single acquisition is
    // financed « Autres » in the fixture groups, and one pré-77 dwelling is broad neuve.
    expect(kOf('29218', 'hlm_avant_1977')).toEqual([1, 0, 32, 0])
    expect(kOf('29218', 'autres')).toEqual([0, 1, 0, 0])
    expect(entryKindCounts('29218', 'hlm_avant_1977')).toEqual([1, 0, 32, 0])
    expect(entryKindCounts('35238', 'hlm_avant_1977')).toEqual([0, 0, 122, 0])
    expect(entryKindCounts('35288', 'hlm_avant_1977')).toEqual([0, 0, 0, 0])
    const pure = section('commune', '56240').evidence!.firstLettings
    expect(pure.every((row) => row.entryKinds.slice(1).every((kind) => kind.focalCount === 0))).toBe(true)
    expect(pure.reduce((total, row) => total + row.entryKinds[0]!.focalCount, 0)).toBe(150)
  })

  it('Pont-Croix: the Avant 1977 focal bar stacks neuve (1) under réentrée (32) — réentrée dominant, no acquisition segment there', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '29218').evidence! } })
    const rects = segmentRects(wrapper, 'focal', 'hlm_avant_1977')
    expect(rects.map((rect) => rect.attributes('data-segment-key'))).toEqual(['neuve', 'reentree'])
    const heights = rects.map((rect) => Number(rect.attributes('height')))
    expect(heights[0]).toBeGreaterThan(0)
    expect(heights[1]! / heights[0]!).toBeCloseTo(32, 3)
    const figure = figureOf(wrapper)
    const focal = figure.series.find((series) => series.key === 'focal')!
    const segments = focal.segments![0]!
    // The projection supplies every kind's share-points (zeros included); the
    // primitive omits the zero rects when drawing (asserted above via DOM).
    expect(segments.map((segment) => segment.key)).toEqual(['neuve', 'acquisition', 'reentree', 'autre'])
    expect(segments.map((segment) => segment.value)).toEqual([expect.closeTo(2.5, 6), 0, expect.closeTo(80, 6), 0])
    expect(focal.values[0]).toBeCloseTo(82.5, 6)
    // Tooltip: total row first (ranked), then the two present kinds, unranked.
    await wrapper.findAll('.produits-flux-cell .cahier-grouped-vertical-bar-chart__category-hitbox')[0]!.trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.get('strong').text()).toBe('HLM avant 1977')
    const rows = tooltip.findAll('.cahier-figure-tooltip-row')
    expect(rows.map((row) => row.get('dt').text()))
      .toEqual(['Entrées 2015–2024', 'Construction neuve', 'Réentrée après restructuration'])
    expect(rows[0]!.get('dd').text()).toBe('82,5 %')
    expect(rows[1]!.get('dd').text()).toBe('1 · 3 %')
    expect(rows[2]!.get('dd').text()).toBe('32 · 97 %')
    expect(rows[0]!.find('.cahier-figure-tooltip-comparison-rank').exists()).toBe(true)
    expect(rows[1]!.find('.cahier-figure-tooltip-comparison-rank').exists()).toBe(false)
    expect(rows[2]!.find('.cahier-figure-tooltip-comparison-rank').exists()).toBe(false)
    wrapper.unmount()
  })

  it('Rennes: the pré-77 bar is a single réentrée segment; PLS stacks all four kinds bottom→top in order', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35238').evidence! } })
    const pre77 = segmentRects(wrapper, 'focal', 'hlm_avant_1977')
    expect(pre77.map((rect) => rect.attributes('data-segment-key'))).toEqual(['reentree'])
    expect(segmentRects(wrapper, 'focal', 'pls').map((rect) => rect.attributes('data-segment-key')))
      .toEqual(['neuve', 'acquisition', 'reentree', 'autre'])
    const figure = figureOf(wrapper)
    const focal = figure.series.find((series) => series.key === 'focal')!
    const pre77Index = PRODUCT_KEYS.indexOf('hlm_avant_1977')
    expect(focal.values[pre77Index]).toBeCloseTo(100 * 122 / 3749, 6)
    // Prop carries all four kinds (zeros included); the DOM drew exactly one rect above.
    expect(focal.segments![pre77Index]).toHaveLength(4)
    expect(focal.segments![pre77Index]!.map((segment) => segment.value))
      .toEqual([0, 0, expect.closeTo(focal.values[pre77Index]!, 6), 0])
    wrapper.unmount()
  })

  it('Saint-Malo: pré-77 has no segment in either family; focal PLAI omits réentrée while the compared PLAI carries it', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    expect(segmentRects(wrapper, 'focal', 'hlm_avant_1977')).toHaveLength(0)
    expect(segmentRects(wrapper, 'comparison', 'hlm_avant_1977')).toHaveLength(0)
    expect(segmentRects(wrapper, 'focal', 'plai').map((rect) => rect.attributes('data-segment-key')))
      .toEqual(['neuve', 'acquisition', 'autre'])
    expect(segmentRects(wrapper, 'comparison', 'plai').map((rect) => rect.attributes('data-segment-key')))
      .toEqual(['neuve', 'acquisition', 'reentree', 'autre'])
    wrapper.unmount()
  })

  it('segment colours derive from the existing family tokens with color-mix (no new hex, réentrée hatched)', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    for (const series of figureOf(wrapper).series) {
      for (const segments of series.segments ?? []) {
        for (const segment of segments ?? []) {
          expect(segment.color).not.toMatch(/#[0-9a-f]{3,8}\b/i)
          expect(segment.color.startsWith('var(--') || segment.color.startsWith('color-mix(')).toBe(true)
          if (segment.key === 'reentree') expect(segment.pattern).toBe('hatch')
          else expect(segment.pattern).toBeUndefined()
        }
      }
    }
    wrapper.unmount()
  })

  it('legend: one shared-grammar legend « Modes d’entrée » listing the four kinds in stack order, union over focal and compared, réentrée shown hatched', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    const legend = wrapper.findComponent(CahierGroupedVerticalBarChart).findComponent(CahierFigureLegend)
    expect(legend.exists()).toBe(true)
    const entries = legend.props('entries') as readonly { key: string; label: string; markBackground?: string; markPatternId?: string }[]
    expect(legend.props('label')).toBe('Modes d’entrée')
    expect(entries.map((entry) => entry.key)).toEqual(['neuve', 'acquisition', 'reentree', 'autre'])
    expect(entries.map((entry) => entry.label))
      .toEqual(['Construction neuve', 'Acquisition', 'Réentrée après restructuration', 'Autre / ambigu'])
    // Réentrée exists only on a compared bar for Saint-Malo, yet it is legended —
    // hatched with the chart's own SVG pattern (single definition), never a CSS gradient.
    const reentreeEntry = entries.find((entry) => entry.key === 'reentree')!
    expect(reentreeEntry.markPatternId).toBeDefined()
    expect(reentreeEntry.markBackground).toBeUndefined()
    const hatchRect = wrapper.findComponent(CahierGroupedVerticalBarChart).find('svg.cahier-figure-legend-mark--pattern rect')
    expect(hatchRect.attributes('fill')).toBe(`url(#${reentreeEntry.markPatternId})`)
    expect(wrapper.findComponent(CahierGroupedVerticalBarChart).html()).not.toContain('repeating-linear-gradient')
    const markColors = legend.props('markColors') as Record<string, string>
    expect(markColors.neuve).toBe('var(--cahier-theme-strong)')
    expect(markColors.acquisition).toContain('55%')
    expect(markColors.reentree).toContain('25%')
    expect(markColors.autre).toContain('var(--editorial-muted)')
    wrapper.unmount()
  })

  it('legend with comparison off lists only the kinds the focal bars carry', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288', true).evidence! } })
    const entries = wrapper.findComponent(CahierGroupedVerticalBarChart).findComponent(CahierFigureLegend).props('entries') as readonly { key: string }[]
    expect(entries.map((entry) => entry.key)).toEqual(['neuve', 'acquisition', 'autre'])
    wrapper.unmount()
  })

  it('the figure description enumerates all four entry kinds from the copy labels and qualifies the réentrée proxy', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    const description = figureOf(wrapper).description ?? ''
    for (const label of ['construction neuve', 'acquisition', 'réentrée après restructuration', 'autre / ambigu']) {
      expect(description).toContain(label)
    }
    expect(description).toContain('proxy : bâtiment d’avant 2015 réinscrit au moins 10 ans après achèvement')
    wrapper.unmount()
  })

  it('the projection supplies ready segment share-points: Pont-Croix pré-77 is [2.5, 0, 80, 0] and every product’s kinds sum to its share', () => {
    const pre77 = section('commune', '29218').evidence!.firstLettings.find((row) => row.key === 'hlm_avant_1977')!
    expect(pre77.entryKinds.map((kind) => kind.focalSharePoints))
      .toEqual([expect.closeTo(2.5, 6), 0, expect.closeTo(80, 6), 0])
    for (const row of section('commune', '35288').evidence!.firstLettings) {
      expect(row.entryKinds.reduce((total, kind) => total + kind.focalSharePoints, 0)).toBeCloseTo(row.focalShare, 6)
    }
  })

  it.each([
    ['epci', '200072452', [271, 85, 6, 17], 379],
    ['departement', '35', [14_865, 437, 249, 158], 15_709],
  ] as const)('aggregate stacked sums (%s %s): entry kinds sum to the recent totals of every product', (type, code, kindTotals, recentTotal) => {
    const evidence = section(type, code).evidence!
    const rows = evidence.firstLettings
    const summed = [0, 0, 0, 0]
    for (const row of rows) {
      row.entryKinds.forEach((kind, ki) => { summed[ki]! += kind.focalCount })
      expect(row.entryKinds.reduce((total, kind) => total + kind.focalSharePoints, 0)).toBeCloseTo(row.focalShare, 6)
      // Independent recomputation from the fixture members of this territory.
      const codes = membersOf(type, code).map((commune) => commune.code)
      const fixtureRows = produitsFixture.communes as unknown as Record<string, { h: number[][] }>
      const recent = codes.reduce((total, memberCode) => {
        const h = fixtureRows[memberCode]!.h
        const gi = GROUPS.indexOf(row.key)
        return total + h[4]![gi]! + h[5]![gi]!
      }, 0)
      expect(row.entryKinds.reduce((total, kind) => total + kind.focalCount, 0)).toBe(recent)
    }
    expect(summed).toEqual([...kindTotals])
    expect(summed.reduce((a, b) => a + b, 0)).toBe(recentTotal)
  })

  it('runtime guard: a commune with recent entries but no k — or an unreconciled k — throws instead of rendering empty bars', () => {
    const rows = produitsFixture.communes as unknown as Record<string, { k?: number[][] }>
    const row = rows['35288']!
    const saved = row.k
    try {
      delete row.k
      expect(() => section('commune', '35288')).toThrow(/35288.*no entry-kind k/)
      row.k = saved!.map((perKind, gi) => gi === 0 ? [0, 0, 0, 0] : perKind)
      expect(() => section('commune', '35288')).toThrow(/does not reconcile/)
    } finally {
      row.k = saved
    }
    expect(section('commune', '35288').evidence).toBeDefined()
  })

  it('390px: honest existence scan only (jsdom cannot prove layout) — the single-column media exists; rendered proof is in verify-hlm-snapshot.mjs', () => {
    const sectionSource = readFileSync(join(process.cwd(), 'src', 'fiche', 'prototype', 'hlm-snapshot', 'CahierHabitatProduitsSection.vue'), 'utf8')
    expect(sectionSource).toContain('@media (max-width: 760px)')
    expect(sectionSource).toContain('grid-template-columns: minmax(0, 1fr)')
  })
})

describe('Rent ranks (#1039)', () => {
  it('the rent rank is served among the same-level peers, 1 = highest (worked example: PLAI 2e of 3)', () => {
    const plai = twoPeerSection().composition.segments.find((segment) => segment.key === 'plai')!
    expect(plai.rent!.rank).toEqual({ position: 2, size: 3, ties: null })
    expect(plai.rent!.comparison).toBeCloseTo(6.2261, 4)
  })

  it('the Groupe comparé rent is the stock-weighted mean of the peers, not a mean of their means (worked example)', () => {
    // 22002: PLAI 5,73 €/m² on 7 dwellings; 29019: PLAI 6,23 €/m² on 889 dwellings.
    // Weighted = (5,73 × 7 + 6,23 × 889) / 896 = 6,2261; a plain mean would give 5,98.
    const plai = twoPeerSection().composition.segments.find((segment) => segment.key === 'plai')!
    expect(plai.rent!.comparison).toBeCloseTo(6.2261, 4)
    expect(plai.rent!.comparison).not.toBeCloseTo(5.98, 2)
  })

  it('the rank helper: ties and the focal excluded', () => {
    expect(servedRank(5, [7, 3, 5])).toEqual({ position: 2, size: 4, ties: 2 })
    expect(servedRank(5, [])).toBeNull()
  })
})

describe('Rank layout inside the comparison row (#1039)', () => {
  it('the rank is a sibling of the compared value, and the row carries no other small text', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    await wrapper.findAll('.cahier-donut__arc')[1]!.trigger('focus')
    const comparison = wrapper.get('.cahier-figure-tooltip .cahier-figure-tooltip-row-comparison')
    const rank = comparison.get('.cahier-figure-tooltip-comparison-rank')
    expect(rank.element.parentElement).toBe(comparison.element)
    expect(comparison.findAll('small')).toHaveLength(1)
    expect(comparison.get('.cahier-figure-tooltip-comparison-value').find('small').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure-tooltip-detail').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('Shared Cahier geometry: section 2 figures are the same 640 × 300 as the Mobilité figures (#1039)', () => {
  it('a line chart and a grouped bar chart keep the shared 640 × 300 Cahier base', () => {
    const line = mount(CahierLineChart, { props: {
      xLabels: ['2012', '2013'],
      series: [{ key: 'a', label: 'A', color: '#000', points: [100, 101] }],
      yMinimum: 99, yMaximum: 102, yTicks: [100, 101, 102],
    } })
    expect(line.get('.cahier-line-chart__svg').attributes('viewBox')).toBe('0 0 640 300')
    line.unmount()
    const bars = mount(CahierGroupedVerticalBarChart, { props: {
      figure: {
        categories: [{ key: 'a', label: 'A', axisLabel: 'A' }],
        series: [{ key: 's', label: 'S', color: '#000', values: [1] }],
        xAxisTitle: 'Catégorie',
        yAxisTitle: 'Valeur',
        description: 'd',
      },
    } })
    expect(bars.get('.cahier-grouped-vertical-bar-chart__svg').attributes('viewBox')).toBe('0 0 640 300')
    bars.unmount()
  })

  it('the donut keeps its own 260 × 260 geometry and no section-2 figure is taller than the shared base', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    expect(wrapper.get('.cahier-donut__svg').attributes('viewBox')).toBe('0 0 260 260')
    expect(wrapper.findAll('[viewBox="0 0 640 410"]')).toHaveLength(0)
    wrapper.unmount()
  })
})

describe('Prose, sources and registration', () => {
  it('carries the two-paragraph argument, survivor caveat folded in, and no separate caveat line', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence.prose.map((block) => block.map((part) => part.value).join(''))).toEqual([
      'Un logement social n’est pas l’autre. Selon son financement (HLM d’avant 1977, PLAI, PLUS ou PLS), il se loue plus ou moins cher et vise des ménages plus ou moins modestes.',
      'Voici de quoi le parc est fait, comment il a évolué depuis 2012, et ce qui y est entré depuis 2015. Seuls comptent les logements encore au parc en 2025 : ce n’est pas la production de chaque année.',
    ])
    expect(evidence).not.toHaveProperty('survivorCaveat')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.find('.produits-note').exists()).toBe(false)
    wrapper.unmount()
    const prose = evidence.prose.flat().map((part) => part.value).join(' ')
    expect(prose).not.toContain('très social')
    for (const word of ['pèse', 'moyenne', '11 logements', '195 098', 'COG', 'vintage']) {
      expect(prose).not.toContain(word)
    }
  })

  it('section 1 sources: the SRU line links to the data.gouv dataset, and the RPLS line carries one dated link to the same file', () => {
    const register = HABITAT_SNAPSHOT_SOURCE_REGISTER
    const sru = register.find((source) => source.id === 'sru-2026')!
    expect(sru.source).toBe('Ministère chargé du logement — Communes et inventaire SRU')
    expect(sru.version).toBe('2026 · inventaire 2025')
    expect(sru.url).toBe('https://www.data.gouv.fr/datasets/communes-et-inventaire-sru')
    const rpls = register.find((source) => source.id === 'rpls-2025')!
    expect(rpls.source).toBe('SDES — RPLS')
    expect(rpls.datedLinks).toEqual([{ label: '2025', url: rpls.url }])
  })

  it('renders one RPLS source with separate clickable vintages', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence.sources).toHaveLength(1)
    expect(evidence.sources[0]!.datedLinks).toHaveLength(8)
    const wrapper = mount(CahierEvidenceSource, { props: {
      source: {
        label: evidence.sources[0]!.source, version: evidence.sources[0]!.version,
        url: evidence.sources[0]!.url ?? '', credit: null,
        datedLinks: evidence.sources[0]!.datedLinks,
      },
    } })
    const links = wrapper.findAll('a')
    expect(links).toHaveLength(9)
    expect(links.map((link) => link.text())).toContain('2012–2018')
    expect(links.at(-1)!.attributes('href')).toContain('/8938/')
    wrapper.unmount()
  })

  it('registers the typed renderer and the unsupported capture family', () => {
    const built = section('commune', '35288')
    expect(built.evidence?.kind).toBe('habitat-parc-social-produits')
    expect(cahierSectionRendererFor(built.evidence, false).body).not.toBeNull()
    expect(cahierCaptureFamily('habitat-parc-social-produits')).toBeNull()
  })

  it('the price-vs-presence figure and its code are gone', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence).not.toHaveProperty('pricePresence')
    const dir = join(process.cwd(), 'src', 'fiche', 'prototype')
    expect(() => readFileSync(join(dir, 'CahierPointPlot.vue'), 'utf8')).toThrow()
    expect(() => readFileSync(join(dir, 'cahierPointPlot.ts'), 'utf8')).toThrow()
  })
})

describe('Donut size and weight — opt-in token and lighter bands on the shared primitive (#1039)', () => {
  const primitiveProps = {
    title: 'Composition du parc',
    rings: [{ key: 'focal', label: 'Territoire', segments: [
      { key: 'a', label: 'A', value: 1, color: '#000' },
      { key: 'b', label: 'B', value: 1, color: '#111' },
    ] }],
    describe: () => null,
    legendLabel: 'Produits',
    ringLegendLabel: 'Anneaux',
  }

  it('the primitive owns a 19rem max-size token by default, not a one-off scoped width', () => {
    const source = readFileSync(join(process.cwd(), 'src', 'fiche', 'prototype', 'CahierDonutChart.vue'), 'utf8')
    expect(source).toMatch(/width: min\(var\(--cahier-donut-max-size, 19rem\), 100%\)/)
    const wrapper = mount(CahierDonutChart, { props: primitiveProps })
    expect(wrapper.get('.cahier-donut').attributes('style') ?? '').not.toContain('cahier-donut-max-size')
    wrapper.unmount()
  })

  it('an opt-in size prop feeds the max-size token so a caller can shrink its donut', () => {
    const wrapper = mount(CahierDonutChart, { props: { ...primitiveProps, size: '14.5rem' } })
    expect(wrapper.get('.cahier-donut').attributes('style') ?? '').toContain('--cahier-donut-max-size: 14.5rem')
    wrapper.unmount()
  })

  it('the habitat figure opts into the smaller 14.5rem donut (272px → 232px, ≈15 %)', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    expect(wrapper.findComponent(CahierDonutChart).props('size')).toBe('14.5rem')
    wrapper.unmount()
  })

  it('lighter rings: both bands thinner, a wider gap, the outer edge and the dim ratio unchanged', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const arcs = wrapper.findAll('.cahier-donut__arc')
    // Radii are read back from the rendered annular-sector paths, not copied from the source.
    const radiiOf = (d: string) => {
      const n = d.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
      return { outer: n[3], inner: n[11] }
    }
    const focal = radiiOf(arcs[0]!.attributes('d')!)
    const comparison = radiiOf(arcs[6]!.attributes('d')!)
    expect(focal).toEqual({ outer: 88, inner: 58 })
    expect(comparison).toEqual({ outer: 124, inner: 98 })
    expect(focal.outer - focal.inner).toBe(30) // was 40 viewBox units
    expect(comparison.outer - comparison.inner).toBe(26) // was 34
    expect(comparison.inner - focal.outer).toBe(10) // gap was 6
    expect(comparison.outer).toBe(124) // outer edge, hit circle and viewBox stay put
    expect(CAHIER_DONUT_DIM_OPACITY).toBe(0.55)
    wrapper.unmount()
  })
})
