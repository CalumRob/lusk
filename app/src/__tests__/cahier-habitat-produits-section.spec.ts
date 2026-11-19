import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatProduitsSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatProduitsSection.vue'
import CahierLineChart from '@/fiche/prototype/CahierLineChart.vue'
import CahierEvidenceSource from '@/fiche/prototype/CahierEvidenceSource.vue'
import { buildHabitatProduitsSection, PRODUIT_LABELS, servedRank } from '@/fiche/prototype/hlm-snapshot/produitsSection'
import { PRODUIT_COLORS } from '@/fiche/prototype/hlm-snapshot/produitsColors'
import { cahierNiceDomain } from '@/fiche/cahierFigureGrammaire'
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

/** Two same-level peers, 22002 and 29019 (fixture counts in the worked examples below). */
const TWO_PEERS = [{ code: '22002', codes: ['22002'] }, { code: '29019', codes: ['29019'] }]
function twoPeerSection(code = '35288') {
  return buildHabitatProduitsSection({
    territory: { type: 'commune', code, name: 'Saint-Malo' },
    focalCodes: [code], comparisonPeers: TWO_PEERS, comparisonLabel: 'EPCI', comparisonNone: false,
  }).evidence!
}

const COMPOSITION_KEYS = ['hlm_avant_1977', 'plai', 'plus_pla_ordinaire', 'pls', 'pli', 'autres']
// The owner's axis order: by observed mean rent, lowest first.
const PRICE_KEYS = ['hlm_avant_1977', 'plai', 'plus_pla_ordinaire', 'pls']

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

  it('orders the six products by observed rent, lowest first, with the PLAI footnote on one line', () => {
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

  it('colours the focal composition bars with the Habitat theme strong tone and the compared bars mint; no compared bar without comparison', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const bars = wrapper.get('.produits-composition').findAll('.cahier-grouped-vertical-bar-chart__bar')
    expect(bars).toHaveLength(12)
    expect(bars.slice(0, 6).map((bar) => bar.attributes('fill'))).toEqual(Array(6).fill('var(--cahier-theme-strong)'))
    expect(bars.slice(6).map((bar) => bar.attributes('fill'))).toEqual(Array(6).fill('var(--cahier-comparison-mint)'))
    wrapper.unmount()
    const alone = section('commune', '35288', true).evidence!
    expect(alone.comparisonComposition).toBeNull()
    const solo = mount(CahierHabitatProduitsSection, { props: { evidence: alone } })
    expect(solo.get('.produits-composition').findAll('.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(6)
    solo.unmount()
  })
})

describe('Served ranks (#1039)', () => {
  it('ranks the focal value among the peers, largest first, with ties and the focal excluded', () => {
    // focal 5 among peers 7, 3, 5: one higher, one tied → position 2 of 4, two ties at that value.
    expect(servedRank(5, [7, 3, 5])).toEqual({ position: 2, size: 4, ties: 2 })
    expect(servedRank(10, [7, 3])).toEqual({ position: 1, size: 3, ties: null })
    expect(servedRank(1, [7, null, 3])).toEqual({ position: 3, size: 3, ties: null })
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
    const built = twoPeerSection()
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

describe('Price vs presence — projection (#1039)', () => {
  it('worked example: presence = share of the social stock, price = published rent; four points in the owner order', () => {
    const { pricePresence } = twoPeerSection()
    expect(pricePresence.points.map((point) => point.key)).toEqual(PRICE_KEYS)
    expect(pricePresence.unpublishedRent).toEqual([])
    const [hlm, plai, plus, pls] = pricePresence.points
    // Saint-Malo, 7 087 social dwellings: HLM avant 1977 3 148 = 44,42 %; PLAI 385 = 5,43 %.
    expect(hlm!.focalShare).toBeCloseTo(44.4194, 3)
    expect(hlm!.focalRent).toBe(5.02)
    expect(plai!.focalShare).toBeCloseTo(5.4325, 3)
    expect(plai!.focalRent).toBe(5.81)
    expect(plus!.focalShare).toBeCloseTo(42.3734, 3)
    expect(plus!.focalRent).toBe(6.30)
    expect(pls!.focalShare).toBeCloseTo(6.5331, 3)
    expect(pls!.focalRent).toBe(9.64)
    // The Groupe comparé points: 16 400 peer dwellings (22002 + 29019); each rent is the stock-weighted mean of the peers.
    expect(plai!.comparisonShare).toBeCloseTo(5.4634, 3)
    expect(plai!.comparisonRent).toBeCloseTo(6.2261, 4)
    expect(hlm!.comparisonShare).toBeCloseTo(59.4756, 3)
    expect(hlm!.comparisonRent).toBeCloseTo(5.58, 6)
    expect(plus!.comparisonRent).toBeCloseTo(7.078, 4)
    expect(pls!.comparisonRent).toBeCloseTo(8.91, 6)
  })

  it('ranks the presence and the rent among the peers, 1 = largest (worked example)', () => {
    const [hlm, plai, plus, pls] = twoPeerSection().pricePresence.points
    // Rent: HLM 5,02 vs 5,58 → 2e/2; PLAI 5,81 vs 5,73 and 6,23 → 2e/3; PLUS 6,30 vs 6,28 and 7,08 → 2e/3; PLS 9,64 vs 8,91 → 1er/2.
    expect(hlm!.rentRank).toEqual({ position: 2, size: 2, ties: null })
    expect(plai!.rentRank).toEqual({ position: 2, size: 3, ties: null })
    expect(plus!.rentRank).toEqual({ position: 2, size: 3, ties: null })
    expect(pls!.rentRank).toEqual({ position: 1, size: 2, ties: null })
    // Presence: HLM 44,42 % against the two peers' 0 % (22002, no HLM) and 59,55 % (29019) → 2e of 3.
    expect(hlm!.shareRank).toEqual({ position: 2, size: 3, ties: null })
  })

  it('no comparison: no comparison values on any point', () => {
    const { pricePresence } = section('commune', '35288', true).evidence!
    expect(pricePresence.points).toHaveLength(4)
    for (const point of pricePresence.points) {
      expect(point.comparisonShare).toBeNull()
      expect(point.comparisonRent).toBeNull()
      expect(point.shareRank).toBeNull()
      expect(point.rentRank).toBeNull()
    }
  })

  it('a product whose rent is masked for the territory gets no point and is listed, never given a value', () => {
    // Commune 29081: PLAI (2 dwellings) and PLS (1 dwelling) rents are masked; HLM and PLUS are published.
    const evidence = section('commune', '29081').evidence!
    expect(evidence.pricePresence.unpublishedRent).toEqual(['plai', 'pls'])
    expect(evidence.pricePresence.points.map((point) => point.key)).toEqual(['hlm_avant_1977', 'plus_pla_ordinaire'])
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.get('.produits-price-note').text()).toBe('Loyer non publié pour PLAI, PLS : pas de point.')
    expect(wrapper.findAll('.cahier-point-plot__point--focal')).toHaveLength(2)
    wrapper.unmount()
  })

  it('nice bounds: presence from zero to a round maximum; rent need not start at zero', () => {
    expect(cahierNiceDomain([0, 44.42], { includeZero: true })).toEqual({ minimum: 0, maximum: 60, ticks: [0, 20, 40, 60] })
    expect(cahierNiceDomain([5.02, 9.64])).toEqual({ minimum: 4, maximum: 10, ticks: [4, 6, 8, 10] })
    expect(cahierNiceDomain([])).toEqual({ minimum: 0, maximum: 1, ticks: [0, 1] })
  })
})

describe('Price vs presence — mounted figure (#1039)', () => {
  it('draws a focal point per product in the theme colour and a mint comparison point; labels stay apart', () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    expect(wrapper.findAll('.cahier-point-plot__point--focal')).toHaveLength(4)
    expect(wrapper.findAll('.cahier-point-plot__point--comparison')).toHaveLength(4)
    const labelY = wrapper.findAll('.cahier-point-plot__labels text').map((text) => Number(text.attributes('y')))
    expect(labelY).toHaveLength(4)
    const sorted = [...labelY].sort((a, b) => a - b)
    for (let i = 1; i < sorted.length; i++) expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThanOrEqual(15)
    expect(wrapper.get('.cahier-point-plot .cahier-figure-axis-title--x').text()).toBe('Part du parc social (%)')
    expect(wrapper.get('.cahier-point-plot .cahier-figure-axis-title--y').text()).toBe('Loyer moyen (€/m²)')
    wrapper.unmount()
  })

  it('the point tooltip uses the shared row model: presence and rent rows, each with the Groupe comparé value and rank', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: twoPeerSection() } })
    await wrapper.get('.cahier-point-plot__hit').trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.get('strong').text()).toBe('HLM avant 1977')
    const rows = tooltip.findAll('.cahier-figure-tooltip-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.get('dt').text()).toBe('Part du parc')
    expect(rows[0]!.get('dd').text()).toBe('44,4 %')
    expect(rows[0]!.get('.cahier-figure-tooltip-comparison-value').text()).toBe('59,5 %')
    expect(rows[0]!.get('.cahier-figure-tooltip-comparison-rank').text()).toBe('2e/3')
    expect(rows[1]!.get('dt').text()).toBe('Loyer moyen')
    expect(rows[1]!.get('dd').text()).toBe('5,02 €/m²')
    expect(rows[1]!.get('.cahier-figure-tooltip-comparison-value').text()).toBe('5,58 €/m²')
    expect(rows[1]!.get('.cahier-figure-tooltip-comparison-rank').text()).toBe('2e/2')
    wrapper.unmount()
  })

  it('comparison off: no comparison points, no comparison values, no rank', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288', true).evidence! } })
    expect(wrapper.findAll('.cahier-point-plot__point--comparison')).toHaveLength(0)
    await wrapper.get('.cahier-point-plot__hit').trigger('mouseenter')
    expect(wrapper.findAll('.cahier-figure-tooltip-row-comparison')).toHaveLength(0)
    expect(wrapper.find('.cahier-figure-tooltip-comparison-rank').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('Rent rows and the rank layout (#1039)', () => {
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
    await wrapper.get('.produits-composition .cahier-grouped-vertical-bar-chart__category-hitbox:nth-of-type(5)').trigger('mouseenter')
    expect(wrapper.get('.cahier-figure-tooltip').text()).not.toContain('Loyer moyen')
    wrapper.unmount()
  })

  it('the rent rank is served among the same-level peers, 1 = highest (worked example: PLAI 2e of 3)', () => {
    const plai = twoPeerSection().composition.segments.find((segment) => segment.key === 'plai')!
    expect(plai.rent!.rank).toEqual({ position: 2, size: 3, ties: null })
    expect(plai.rent!.comparison).toBeCloseTo(6.2261, 4)
  })

  it('the stock tooltip is two ordinary rows, the index and the dwelling count, each with its comparison and rank', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const hit = wrapper.findComponent(CahierLineChart).get('.cahier-line-chart__hit')
    await hit.trigger('focus')
    for (let step = 0; step < 7; step++) await hit.trigger('keydown', { key: 'ArrowRight' })
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.get('strong').text()).toBe('2019')
    const rows = tooltip.findAll('.cahier-figure-tooltip-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.get('dd').text()).toBe('107,3')
    expect(rows[0]!.get('.cahier-figure-tooltip-comparison-rank').text()).toMatch(RANK_TEXT)
    expect(rows[1]!.get('dt').text()).toBe('Logements')
    expect(rows[1]!.get('dd').text()).toMatch(/^6\s794$/)
    expect(rows[1]!.get('.cahier-figure-tooltip-comparison-value').text()).toMatch(/^\d[\d\s ]*$/)
    expect(rows[1]!.get('.cahier-figure-tooltip-comparison-rank').text()).toMatch(RANK_TEXT)
    wrapper.unmount()
  })

  it('the rank is a sibling of the compared value in the comparison row: the row carries no secondary text', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    await wrapper.get('.produits-composition .cahier-grouped-vertical-bar-chart__category-hitbox:nth-of-type(2)').trigger('mouseenter')
    const comparison = wrapper.get('.cahier-figure-tooltip .cahier-figure-tooltip-row-comparison')
    const rank = comparison.get('.cahier-figure-tooltip-comparison-rank')
    expect(rank.element.parentElement).toBe(comparison.element)
    expect(comparison.findAll('small')).toHaveLength(1)
    expect(comparison.get('.cahier-figure-tooltip-comparison-value').find('small').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure-tooltip-detail').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('Shared tooltip anatomy has no count mechanism (#1039)', () => {
  it('the shared tooltip owns no detail slot and the comparison row keeps the reference markup', () => {
    const tooltip = readFileSync(join(process.cwd(), 'src', 'fiche', 'prototype', 'CahierFigureTooltip.vue'), 'utf8')
    expect(tooltip).not.toMatch(/detail/)
    expect(tooltip).toMatch(/<span class="cahier-figure-tooltip-comparison-value">\{\{ row\.comparison\.value \}\}<\/span>/)
    const css = readFileSync(join(process.cwd(), 'src', 'fiche', 'prototype', 'cahierFigure.css'), 'utf8')
    expect(css).not.toMatch(/comparison-detail|tooltip-detail/)
    expect(css).toMatch(/\.cahier-figure-tooltip-comparison-rank \{\s*grid-column: 2;/)
  })

  it('the shared chart tooltip width rule is the Mobilité reading (320 px, clamped to the plot) on the chart kinds', () => {
    for (const file of ['CahierGroupedVerticalBarChart.vue', 'CahierLineChart.vue', 'CahierMobiliteComparisonBars.vue', 'CahierPointPlot.vue']) {
      const css = readFileSync(join(process.cwd(), 'src', 'fiche', 'prototype', file), 'utf8')
      expect(css, file).toMatch(/__tooltip \{ width: min\(320px, calc\(100vw - 32px\)\); max-width: calc\(100% - 16px\); pointer-events: none; \}/)
    }
  })
})

describe('Long labels truncate on one line in the shared tooltip (#1039)', () => {
  it('the row label keeps the full text in the row aria label, and the rule ellipsises it', async () => {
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
