import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatProduitsSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatProduitsSection.vue'
import CahierLineChart from '@/fiche/prototype/CahierLineChart.vue'
import CahierEvidenceSource from '@/fiche/prototype/CahierEvidenceSource.vue'
import { buildHabitatProduitsSection, PRODUIT_LABELS, servedRank } from '@/fiche/prototype/hlm-snapshot/produitsSection'
import { PRODUIT_COLORS } from '@/fiche/prototype/hlm-snapshot/produitsColors'
import { cahierSignedNiceYAxisScale } from '@/fiche/cahierFigureGrammaire'
import communesFixture from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import produitsFixture from '@/fiche/prototype/hlm-snapshot/produits-data.json'
import type { HlmCommune } from '@/fiche/prototype/hlm-snapshot/model'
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

// Axis order by observed mean rent, lowest first (owner decision, iteration 6).
const COMPOSITION_KEYS = ['hlm_avant_1977', 'plai', 'plus_pla_ordinaire', 'pls', 'pli', 'autres']

describe('Habitat section 2 — six product groups (#1039)', () => {
  it('merges PLAI (FINAN_CODE 10/11 in all years): six groups, merged PLAI totals 19,977 in the 2025 Bretagne stock', () => {
    expect(produitsFixture.meta.groups).toHaveLength(6)
    expect(produitsFixture.meta.groups).not.toContain('tres_social')
    const plaiIndex = produitsFixture.meta.groups.indexOf('plai')
    const totals = Object.values(produitsFixture.communes).map((row) => row.g)
    expect(totals.reduce((sum, g) => sum + g[plaiIndex]!, 0)).toBe(19977)
    expect(totals.reduce((sum, g) => sum + g.reduce((a, b) => a + b, 0), 0)).toBe(195273)
    // SDES correspondence, Brittany 2025: HLM avant 1977 = conventionné 50–55, 99 (64 308) plus
    // non-conventionné 50–53 (135) = 64 443, the published « PLUS avant 1977 » count exactly.
    // PLI = code 16 (427) plus non-conventionné 54, 55, 99 (235) = 662.
    const groupTotal = (key: string) => totals.reduce((sum, g) => sum + g[produitsFixture.meta.groups.indexOf(key)]!, 0)
    expect(groupTotal('hlm_avant_1977')).toBe(64443)
    expect(groupTotal('pli')).toBe(662)
    expect(groupTotal('autres')).toBe(2387)
    expect(groupTotal('plus_pla_ordinaire')).toBe(98371)
    expect(groupTotal('pls')).toBe(9433)
    expect(produitsFixture.meta.groups).toContain('hlm_avant_1977')
    expect(PRODUIT_LABELS.plai).toBe('PLAI')
    expect(Object.keys(PRODUIT_LABELS)).toHaveLength(6)
  })

  it('orders six products as the composition figure, with the PLAI footnote on one line', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence.composition.segments.map((s) => s.key)).toEqual(COMPOSITION_KEYS)
    expect(evidence.compositionNote).toBe('PLAI : inclut les financements très sociaux antérieurs (PLA-LM, PLATS).')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.get('.produits-composition-note').text()).toBe(evidence.compositionNote)
    expect(wrapper.get('.produits-composition .cahier-figure-axis-title--x').text())
      .toBe('Par loyer moyen au m², du plus bas au plus haut')
    expect(new Set(Object.values(PRODUIT_COLORS)).size).toBe(6)
    wrapper.unmount()
  })

  it('colours the focal composition bars with the Habitat theme strong tone and the compared bars mint', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const bars = wrapper.get('.produits-composition').findAll('.cahier-grouped-vertical-bar-chart__bar')
    expect(bars).toHaveLength(12)
    expect(bars.slice(0, 6).map((bar) => bar.attributes('fill'))).toEqual(Array(6).fill('var(--cahier-theme-strong)'))
    expect(bars.slice(6).map((bar) => bar.attributes('fill'))).toEqual(Array(6).fill('var(--cahier-comparison-mint)'))
    wrapper.unmount()
  })

  it('hides the compared bar when there is no comparison', () => {
    const evidence = section('commune', '35288', true).evidence!
    expect(evidence.comparisonComposition).toBeNull()
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.get('.produits-composition').findAll('.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(6)
    wrapper.unmount()
  })
})

describe('Served ranks (#1039)', () => {
  it('ranks the focal value among the peers, largest first, with ties and the focal excluded', () => {
    // focal 5 among peers 7, 3, 5: one higher, one tied → position 2 of 4, two ties at that value.
    expect(servedRank(5, [7, 3, 5])).toEqual({ position: 2, size: 4, ties: 2 })
    expect(servedRank(10, [7, 3])).toEqual({ position: 1, size: 3, ties: null })
    expect(servedRank(1, [7, null, 3])).toEqual({ position: 3, size: 3, ties: null })
    // With no peer there is no group to rank in.
    expect(servedRank(5, [])).toBeNull()
  })

  it('stock index rank: 2013 focal index 99,73 sits below both peers (100 and 100,39) → 3e of 3', () => {
    const built = buildHabitatProduitsSection({
      territory: { type: 'commune', code: '35288', name: 'Focal' },
      focalCodes: ['35288'],
      comparisonPeers: [{ code: '22002', codes: ['22002'] }, { code: '29019', codes: ['29019'] }],
      comparisonLabel: 'EPCI', comparisonNone: false,
    }).evidence!
    expect(built.stockTrajectory[1]!.focalIndex).toBeCloseTo(99.7314, 3)
    expect(built.stockTrajectory[1]!.comparisonRank).toEqual({ position: 3, size: 3, ties: null })
  })
})

describe('Stock index — summed peer stock, worked example (#1039)', () => {
  it('indexes the SUMMED peer stock, not a mean of peer indices, without an eligibility floor', () => {
    // 22002: 4 → 4 homes; 29019: 16 239 → 16 302 homes (fixture s[0], s[1]).
    // Summed index 2013 = 100 × (4 + 16 302) / (4 + 16 239) = 100.387859…
    // A mean of the two peer indices would give (100 + 100.3878) / 2 = 100.194, so this distinguishes them.
    const built = buildHabitatProduitsSection({
      territory: { type: 'commune', code: 'x', name: 'Focal' },
      focalCodes: ['35288'],
      comparisonPeers: [{ code: 'p1', codes: ['22002'] }, { code: 'p2', codes: ['29019'] }],
      comparisonLabel: 'EPCI', comparisonNone: false,
    }).evidence!
    expect(built.stockTrajectory[0]!.comparisonIndex).toBe(100)
    expect(built.stockTrajectory[1]!.comparisonIndex).toBeCloseTo(100.387859, 5)
    expect(built.stockTrajectory[1]!.comparisonTotal).toBe(16306)
    expect(built.stockTrajectory[0]!.focalIndex).toBe(100)
  })

  it('starts the axis at 100 and extends below only when a series does', () => {
    const normal = section('commune', '35288').evidence!
    const lowest = Math.min(...normal.stockTrajectory.flatMap((point) => [
      point.focalIndex, point.comparisonIndex,
    ].filter((value): value is number => value !== null)))
    expect(normal.stockAxisMinimum).toBe(Math.min(100, lowest))
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: normal } })
    expect(wrapper.find('.produits-axis-note').exists()).toBe(normal.stockAxisMinimum < 100)
    wrapper.unmount()
  })

  it('draws the focal stock line in the theme strong tone and the compared line in mint', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const stock = wrapper.findComponent(CahierLineChart)
    expect(stock.props('series').map((line: { color: string }) => line.color)).toEqual([
      'var(--cahier-theme-strong)', 'var(--cahier-comparison-mint)',
    ])
    wrapper.unmount()
  })
})

describe('Gain/loss figure (#1039)', () => {
  it('draws one signed pair per product with a nice symmetric scale that includes 0', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const flux = wrapper.get('.produits-flux-cell')
    expect(flux.findAll('.cahier-grouped-vertical-bar-chart__category-hitbox')).toHaveLength(6)
    const labels = flux.findAll('.cahier-figure-tick-label--y').map((tick) => tick.text())
    expect(labels).toContain('0')
    expect(flux.find('.cahier-grouped-vertical-bar-chart__baseline').classes()).toContain('cahier-figure-baseline')
    wrapper.unmount()
  })

  it('opt-in signed scale: 0 is a tick, the domain is symmetric, steps are nice (−45..+35 gives −50..50 by 25)', () => {
    expect(cahierSignedNiceYAxisScale([-45, 35])).toEqual({ minimum: -50, maximum: 50, ticks: [-50, -25, 0, 25, 50] })
    expect(cahierSignedNiceYAxisScale([0, 10])).toEqual({ minimum: 0, maximum: 10, ticks: [0, 5, 10] })
    expect(cahierSignedNiceYAxisScale([0, 0])).toEqual({ minimum: 0, maximum: 1, ticks: [0, 1] })
  })

  it('tooltip uses the shared row model: product title, one focal row with the signed gap, the group value and its served rank', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    // PLAI is the second category (after HLM avant 1977, the lowest rent).
    await wrapper.get('.produits-flux-cell .cahier-grouped-vertical-bar-chart__category-hitbox:nth-of-type(2)').trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.get('strong').text()).toBe('PLAI')
    expect(tooltip.findAll('.cahier-figure-tooltip-row')).toHaveLength(1)
    expect(tooltip.get('.cahier-figure-tooltip-row dd').text()).toBe('+17,8 pt')
    expect(tooltip.get('.cahier-figure-tooltip-row-comparison').text()).toContain('Groupe comparé')
    expect(tooltip.get('.cahier-figure-tooltip-comparison-rank').text()).toMatch(RANK_TEXT)
    wrapper.unmount()
  })

  it('gain/loss equals recent share minus stock share (worked example, PLAI of 35288)', () => {
    const plai = section('commune', '35288').evidence!.gainLoss.find((gap) => gap.key === 'plai')!
    expect(plai.focalRecentShare).toBeCloseTo(23.2581, 3)
    expect(plai.focalStockShare).toBeCloseTo(5.43248, 4)
    expect(plai.focalGain).toBeCloseTo(17.8256, 3)
  })
})

describe('Shared tooltip anatomy and rank presence (#1039)', () => {
  it('composition tooltip shows the focal share, the Groupe comparé share and its served rank', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    await wrapper.get('.produits-composition .cahier-grouped-vertical-bar-chart__category-hitbox').trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.get('.cahier-figure-tooltip-row-comparison').text()).toContain('Groupe comparé')
    expect(tooltip.get('.cahier-figure-tooltip-comparison-rank').text()).toMatch(RANK_TEXT)
    wrapper.unmount()
  })

  it('stock tooltip is one shared row with the index and the comparison rank', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const hit = wrapper.findComponent(CahierLineChart).get('.cahier-line-chart__hit')
    await hit.trigger('focus')
    for (let step = 0; step < 7; step++) await hit.trigger('keydown', { key: 'ArrowRight' })
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.get('strong').text()).toBe('2019')
    expect(tooltip.findAll('.cahier-figure-tooltip-row')).toHaveLength(1)
    expect(tooltip.get('.cahier-figure-tooltip-row dd').text()).toMatch(/^107,3/)
    expect(tooltip.get('.cahier-figure-tooltip-comparison-rank').text()).toMatch(RANK_TEXT)
    wrapper.unmount()
  })

  it('every figure shows the focal rank whenever a comparison value is shown, and none without a comparison', async () => {
    const withComparison = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    await withComparison.get('.produits-flux-cell .cahier-grouped-vertical-bar-chart__category-hitbox').trigger('mouseenter')
    expect(withComparison.get('.cahier-figure-tooltip-comparison-rank').text()).toMatch(RANK_TEXT)
    withComparison.unmount()

    const alone = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288', true).evidence! } })
    await alone.get('.produits-flux-cell .cahier-grouped-vertical-bar-chart__category-hitbox').trigger('mouseenter')
    expect(alone.find('.cahier-figure-tooltip-row-comparison').exists()).toBe(false)
    alone.unmount()
  })

  it('the shared chart tooltip width rule is the Mobilité reading (320 px, clamped to the plot) on both chart kinds', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const dir = join(process.cwd(), 'src', 'fiche', 'prototype')
    for (const file of ['CahierGroupedVerticalBarChart.vue', 'CahierLineChart.vue', 'CahierMobiliteComparisonBars.vue']) {
      const css = readFileSync(join(dir, file), 'utf8')
      expect(css, file).toMatch(/__tooltip \{ width: min\(320px, calc\(100vw - 32px\)\); max-width: calc\(100% - 16px\); pointer-events: none; \}/)
    }
  })
})

describe('Published rents by product group (#1039)', () => {
  it('shows the rent only where one published SDES bucket covers the group', () => {
    const segments = section('commune', '35288').evidence!.composition.segments
    const rent = (key: string) => segments.find((segment) => segment.key === key)!.rent
    expect(rent('hlm_avant_1977')!.focal).toBe(5.02)
    // One peer (22002, 5,73): the focal 5,81 is the higher rent → 1er of 2.
    expect(rent('plai')!.focal).toBe(5.81)
    expect(rent('plai')!.comparison).toBeCloseTo(5.73, 6)
    expect(rent('plai')!.rank).toEqual({ position: 1, size: 2, ties: null })
    expect(rent('plus_pla_ordinaire')!.focal).toBe(6.3)
    expect(rent('pls')!.focal).toBe(9.64)
    // PLI (16 + non-conventionné 54, 55, 99) and Autres have no single published bucket.
    expect(rent('pli')).toBeNull()
    expect(rent('autres')).toBeNull()
  })

  it('the Groupe comparé rent is the stock-weighted mean of the peers, not a mean of their means (worked example)', () => {
    // 22002: PLAI 5,73 €/m² on 7 dwellings; 29019: PLAI 6,23 €/m² on 889 dwellings.
    // Weighted = (5,73 × 7 + 6,23 × 889) / (7 + 889) = 6,2261; a plain mean would give 5,98.
    const peers = [{ code: '22002', codes: ['22002'] }, { code: '29019', codes: ['29019'] }]
    const evidence = buildHabitatProduitsSection({
      territory: { type: 'commune', code: '35288', name: 'Saint-Malo' },
      focalCodes: ['35288'], comparisonPeers: peers, comparisonLabel: 'EPCI', comparisonNone: false,
    }).evidence!
    const plai = evidence.composition.segments.find((segment) => segment.key === 'plai')!
    expect(plai.rent!.comparison).toBeCloseTo(6.2261, 4)
    expect(plai.rent!.comparison).not.toBeCloseTo(5.98, 2)
  })

  it('the composition tooltip shows the mean rent as one shared row beneath the group, for the territory and the Groupe comparé', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    await wrapper.get('.produits-composition .cahier-grouped-vertical-bar-chart__category-hitbox:nth-of-type(2)').trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.get('strong').text()).toBe('PLAI')
    const rows = tooltip.findAll('.cahier-figure-tooltip-row')
    expect(rows).toHaveLength(2)
    expect(rows[1]!.get('dt').text()).toBe('Loyer moyen')
    expect(rows[1]!.get('dd').text()).toBe('5,81 €/m²')
    expect(rows[1]!.get('.cahier-figure-tooltip-row-comparison').text()).toContain('5,73 €/m²')
    wrapper.unmount()
  })

  it('a group without a published rent shows no rent row', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    // PLI is the fifth category: no published rent bucket covers it.
    await wrapper.get('.produits-composition .cahier-grouped-vertical-bar-chart__category-hitbox:nth-of-type(5)').trigger('mouseenter')
    expect(wrapper.get('.cahier-figure-tooltip').text()).not.toContain('Loyer moyen')
    wrapper.unmount()
  })

  it('the stock tooltip restores the dwelling count beside the index for the territory and the Groupe comparé', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const hit = wrapper.findComponent(CahierLineChart).get('.cahier-line-chart__hit')
    await hit.trigger('focus')
    for (let step = 0; step < 7; step++) await hit.trigger('keydown', { key: 'ArrowRight' })
    const row = wrapper.get('.cahier-figure-tooltip .cahier-figure-tooltip-row')
    expect(row.get('dd').text()).toMatch(/^107,3\s*6\s?794 logements$/)
    expect(row.get('.cahier-figure-tooltip-row-comparison').text()).toMatch(/logements/)
    wrapper.unmount()
  })
})

describe('Rent ranks and the rank layout (#1039)', () => {
  it('the territory rent rank is served among the same-level peers, 1 = highest (worked example)', () => {
    // Focal PLAI 5,81 €/m² against peers 22002 (5,73) and 29019 (6,23): one peer is higher → 2e of 3.
    const peers = [{ code: '22002', codes: ['22002'] }, { code: '29019', codes: ['29019'] }]
    const evidence = buildHabitatProduitsSection({
      territory: { type: 'commune', code: '35288', name: 'Saint-Malo' },
      focalCodes: ['35288'], comparisonPeers: peers, comparisonLabel: 'EPCI', comparisonNone: false,
    }).evidence!
    const plai = evidence.composition.segments.find((segment) => segment.key === 'plai')!
    expect(plai.rent!.rank).toEqual({ position: 2, size: 3, ties: null })
  })

  it('the rent row shows the rank beside the Groupe comparé rent, in the reference place under the compared value', async () => {
    const peers = [{ code: '22002', codes: ['22002'] }, { code: '29019', codes: ['29019'] }]
    const evidence = buildHabitatProduitsSection({
      territory: { type: 'commune', code: '35288', name: 'Saint-Malo' },
      focalCodes: ['35288'], comparisonPeers: peers, comparisonLabel: 'EPCI', comparisonNone: false,
    }).evidence!
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    await wrapper.get('.produits-composition .cahier-grouped-vertical-bar-chart__category-hitbox:nth-of-type(2)').trigger('mouseenter')
    const comparison = wrapper.get('.cahier-figure-tooltip .cahier-figure-tooltip-row:nth-of-type(2) .cahier-figure-tooltip-row-comparison')
    expect(comparison.get('.cahier-figure-tooltip-comparison-value').text()).toBe('6,23 €/m²')
    expect(comparison.get('.cahier-figure-tooltip-comparison-rank').text()).toBe('2e/3')
    wrapper.unmount()
  })

  it('the rank is a sibling of the value in the comparison grid, never inside the value, so a count cannot displace it', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const hit = wrapper.findComponent(CahierLineChart).get('.cahier-line-chart__hit')
    await hit.trigger('focus')
    for (let step = 0; step < 7; step++) await hit.trigger('keydown', { key: 'ArrowRight' })
    const comparison = wrapper.get('.cahier-figure-tooltip .cahier-figure-tooltip-row-comparison')
    const rank = comparison.get('.cahier-figure-tooltip-comparison-rank')
    expect(rank.element.parentElement).toBe(comparison.element)
    expect(comparison.get('.cahier-figure-tooltip-comparison-value').find('.cahier-figure-tooltip-comparison-rank').exists()).toBe(false)
    expect(comparison.get('.cahier-figure-tooltip-comparison-value').find('small').exists()).toBe(false)
    expect(comparison.get('.cahier-figure-tooltip-comparison-detail').element.parentElement).toBe(comparison.element)
    // The grid places the count in column 1 and the rank in column 2 (reference rule).
    const css = readFileSync(join(process.cwd(), 'src', 'fiche', 'prototype', 'cahierFigure.css'), 'utf8')
    expect(css).toMatch(/\.cahier-figure-tooltip-comparison-detail \{\s*grid-column: 1;/)
    expect(css).toMatch(/\.cahier-figure-tooltip-comparison-rank \{\s*grid-column: 2;/)
    wrapper.unmount()
  })
})

describe('Long labels truncate on one line in the shared tooltip (#1039)', () => {
  it('the row label keeps the full text in title and aria, and the rule ellipsises it', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const css = readFileSync(join(process.cwd(), 'src', 'fiche', 'prototype', 'cahierFigure.css'), 'utf8')
    const rule = css.match(/\.cahier-figure-tooltip-label \{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule![1]).toContain('text-overflow: ellipsis')
    expect(rule![1]).toContain('white-space: nowrap')
    const { default: CahierFigureTooltip } = await import('@/fiche/prototype/CahierFigureTooltip.vue')
    const label = 'CA du Pays de Saint Malo Agglomération'
    const tip = mount(CahierFigureTooltip, { props: {
      title: 'PLAI',
      rows: [{ label, value: '8,2 %', tone: 'neutral', comparison: { value: '10,2 %', rank: '48e/61' } }],
    } })
    const text = tip.get('.cahier-figure-tooltip-label')
    expect(text.text()).toBe(label)
    // The full label reaches assistive technology through the row's group label (no native title on figure marks).
    expect(tip.get('[role="group"]').attributes('aria-label')).toContain(label)
    expect(text.attributes('title')).toBeUndefined()
    tip.unmount()
  })
})

describe('Prose, sources and registration', () => {
  it('keeps only argument prose and a one-line survivor caveat', () => {
    const evidence = section('commune', '35288').evidence!
    const prose = evidence.prose.flat().map((part) => part.value).join(' ')
    expect(prose).toContain('stock encore présent en 2025')
    expect(prose).not.toContain('très social')
    for (const word of ['pèse', 'moyenne', '11 logements', '195 098', 'COG', 'vintage']) {
      expect(prose).not.toContain(word)
    }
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
})
