import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatProduitsSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatProduitsSection.vue'
import CahierLineChart from '@/fiche/prototype/CahierLineChart.vue'
import CahierEvidenceSource from '@/fiche/prototype/CahierEvidenceSource.vue'
import { buildHabitatProduitsSection, PRODUIT_LABELS } from '@/fiche/prototype/hlm-snapshot/produitsSection'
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

function section(type: 'commune' | 'epci' | 'departement', code: string, comparisonNone = false) {
  const peers = comparisonNone ? null : ['22002'].map((id) => ({ code: id, codes: [id] }))
  return buildHabitatProduitsSection({
    territory: { type, code, name: `Territoire ${code}` },
    focalCodes: type === 'commune' ? [code] : membersOf(type, code).map((c) => c.code),
    comparisonPeers: peers,
    comparisonLabel: comparisonNone ? null : 'EPCI',
    comparisonNone,
  })
}

/** Select the flux variant through the real URL query the throwaway reads at setup. */
function setFlux(query: string) {
  window.history.replaceState({}, '', `/${query}`)
}
afterEach(() => setFlux(''))

const COMPOSITION_KEYS = ['plai', 'hlm_historiques', 'plus_pla_ordinaire', 'pls', 'pli', 'autres']

describe('Habitat section 2 — six product groups (#1039)', () => {
  it('merges PLAI (FINAN_CODE 10/11 in all years): six groups, merged PLAI totals 19,977 in the 2025 Bretagne stock', () => {
    expect(produitsFixture.meta.groups).toHaveLength(6)
    expect(produitsFixture.meta.groups).not.toContain('tres_social')
    const plaiIndex = produitsFixture.meta.groups.indexOf('plai')
    const totals = Object.values(produitsFixture.communes).map((row) => row.g)
    expect(totals.reduce((sum, g) => sum + g[plaiIndex]!, 0)).toBe(19977)
    expect(totals.reduce((sum, g) => sum + g.reduce((a, b) => a + b, 0), 0)).toBe(195273)
    expect(PRODUIT_LABELS.plai).toBe('PLAI')
    expect(Object.keys(PRODUIT_LABELS)).toHaveLength(6)
  })

  it('orders six products by rent ceiling as the composition figure, with the PLAI footnote on one line', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence.composition.segments.map((s) => s.key)).toEqual(COMPOSITION_KEYS)
    expect(evidence.compositionNote).toBe('PLAI : inclut les financements très sociaux antérieurs (PLA-LM, PLATS).')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.get('.produits-composition-note').text()).toBe(evidence.compositionNote)
    expect(wrapper.get('.produits-composition .cahier-figure-axis-title--x').text())
      .toBe('Par plafond de loyer, du plus bas au plus haut')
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

describe('Gain/loss variant c (#1039)', () => {
  it('is the default and draws one signed pair per product with a nice symmetric scale that includes 0', () => {
    const evidence = section('commune', '35288').evidence!
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.get('.habitat-flux').attributes('data-flux')).toBe('c')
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

  it('tooltip is the AEDAR-style reading: product title, territory and Groupe comparé rows with stock, 2015–2024 and points', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    // PLAI is the first category of the composition order (index 0).
    await wrapper.get('.produits-flux-cell .cahier-grouped-vertical-bar-chart__category-hitbox:nth-of-type(1)').trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.text()).toContain('PLAI')
    // Stock 2025 share 385 / 7 087 = 5,4 %; 2015–2024 share 237 / 1 019 = 23,3 %; gap +17,8 pt.
    expect(tooltip.text()).toContain('stock 5,4 % · 2015–2024 23,3 % · +17,8 pt')
    expect(tooltip.text()).toContain('Groupe comparé')
    wrapper.unmount()
  })

  it('gain/loss equals recent share minus stock share (worked example, PLAI of 35288)', () => {
    const plai = section('commune', '35288').evidence!.flux.gainLoss.find((gap) => gap.key === 'plai')!
    expect(plai.focalRecentShare).toBeCloseTo(23.2581, 3)
    expect(plai.focalStockShare).toBeCloseTo(5.43248, 4)
    expect(plai.focalGain).toBeCloseTo(17.8256, 3)
  })
})

describe('Ramp variant (#1039)', () => {
  it('is selected by ?flux=ramp, defaults PLAI, HLM historiques and PLUS & PLA ordinaire on, and toggles products and Groupe comparé', async () => {
    setFlux('?flux=ramp')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    expect(wrapper.get('.habitat-flux').attributes('data-flux')).toBe('ramp')
    const toggles = wrapper.get('.habitat-ramp-frame').findAll('.cahier-figure-legend-toggle')
    expect(toggles).toHaveLength(7)
    expect(toggles.slice(0, 6).map((toggle) => toggle.attributes('aria-pressed'))).toEqual(['true', 'true', 'true', 'false', 'false', 'false'])
    expect(wrapper.findAll('.habitat-ramp-line--territory')).toHaveLength(3)
    expect(wrapper.findAll('.habitat-ramp-line--comparison')).toHaveLength(3)
    // Toggle PLS on, then the reference off.
    await toggles[3]!.trigger('click')
    expect(wrapper.findAll('.habitat-ramp-line--territory')).toHaveLength(4)
    await toggles[6]!.trigger('click')
    expect(wrapper.findAll('.habitat-ramp-line--comparison')).toHaveLength(0)
    expect(wrapper.findAll('.habitat-ramp-line--territory')).toHaveLength(4)
    wrapper.unmount()
  })

  it('removes the Groupe comparé toggle and lines when there is no comparison', () => {
    setFlux('?flux=ramp')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288', true).evidence! } })
    expect(wrapper.get('.habitat-ramp-frame').findAll('.cahier-figure-legend-toggle')).toHaveLength(6)
    expect(wrapper.findAll('.habitat-ramp-line--comparison')).toHaveLength(0)
    wrapper.unmount()
  })

  it('cumulative survivor math: PLAI at 2007 is 68 of 5 578 surviving dwellings first let by then (1,2 %)', () => {
    // Pre-2000 base (bins 0–1) + 2000–2007 (bin 2): PLAI 8 + 51 + 9 = 68; all groups 2 633 + 2 771 + 174 = 5 578.
    const ramp = section('commune', '35288').evidence!.flux.ramp.find((series) => series.key === 'plai')!
    const at2007 = ramp.points.find((point) => point.year === 2007)!
    expect(at2007.focalShare).toBeCloseTo(100 * 68 / 5578, 6)
    expect(at2007.focalShare!.toFixed(1)).toBe('1.2')
  })

  it('the 2024 end of the ramp equals the 2025 stock share (every surviving dwelling is let by 2024)', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence.flux.rampYears[0]).toBe(2000)
    expect(evidence.flux.rampYears.at(-1)).toBe(2024)
    const plai = evidence.flux.ramp.find((series) => series.key === 'plai')!
    expect(plai.points.at(-1)!.focalShare).toBeCloseTo(100 * 385 / 7087, 6)
    for (const year of [2000, 2010, 2020, 2024]) {
      const total = evidence.flux.ramp.reduce((sum, series) => sum + (series.points.find((point) => point.year === year)!.focalShare ?? 0), 0)
      expect(total).toBeCloseTo(100, 6)
    }
  })

  it('tooltip follows the cursor by year and lists each selected product with territory and comparison shares', async () => {
    setFlux('?flux=ramp')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const hit = wrapper.get('.habitat-ramp-hit')
    await hit.trigger('focus')
    for (let step = 0; step < 7; step++) await hit.trigger('keydown', { key: 'ArrowRight' })
    const tooltip = wrapper.get('.cahier-figure-tooltip').text()
    expect(tooltip).toContain('Stock présent en 2007')
    expect(tooltip).toContain('PLAI')
    expect(tooltip).toContain('1,2 %')
    expect(tooltip).toContain('HLM historiques')
    expect(tooltip).toContain('PLUS & PLA ordinaire')
    expect(tooltip).not.toContain('PLS')
    wrapper.unmount()
  })

  it('falls back to variant c for an unknown flux value', () => {
    setFlux('?flux=z')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    expect(wrapper.get('.habitat-flux').attributes('data-flux')).toBe('c')
    wrapper.unmount()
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
