import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatProduitsSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatProduitsSection.vue'
import CahierLineChart from '@/fiche/prototype/CahierLineChart.vue'
import CahierEvidenceSource from '@/fiche/prototype/CahierEvidenceSource.vue'
import { buildHabitatProduitsSection, PRODUIT_LABELS } from '@/fiche/prototype/hlm-snapshot/produitsSection'
import { PRODUIT_COLORS } from '@/fiche/prototype/hlm-snapshot/produitsColors'
import communesFixture from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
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

describe('Habitat section 2 — composition (#1039)', () => {
  it('orders products by targeting and attaches the compared bar like AEDAR', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence.composition.segments.map((s) => s.key)).toEqual([
      'tres_social', 'plai', 'hlm_historiques', 'plus_pla_ordinaire', 'pls', 'pli', 'autres',
    ])
    expect(PRODUIT_LABELS.plus_pla_ordinaire).toBe('PLUS & PLA ordinaire')
    expect(new Set(Object.values(PRODUIT_COLORS)).size).toBe(7)
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    const composition = wrapper.get('.produits-composition')
    expect(composition.findAll('.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(14)
    expect(composition.findAll('.cahier-grouped-vertical-bar-chart__category-hitbox')).toHaveLength(7)
    wrapper.unmount()
  })

  it('colours the focal bars with the Habitat theme strong tone and the compared bars mint', () => {
    const wrapper = mount(CahierHabitatProduitsSection, {
      props: { evidence: section('commune', '35288').evidence! },
    })
    const bars = wrapper.get('.produits-composition').findAll('.cahier-grouped-vertical-bar-chart__bar')
    expect(bars.slice(0, 7).map((bar) => bar.attributes('fill'))).toEqual(Array(7).fill('var(--cahier-theme-strong)'))
    expect(bars.slice(7).map((bar) => bar.attributes('fill'))).toEqual(Array(7).fill('var(--cahier-comparison-mint)'))
    wrapper.unmount()
  })

  it('shows the compared share beneath the focal row in the tooltip', async () => {
    const wrapper = mount(CahierHabitatProduitsSection, {
      props: { evidence: section('commune', '35288').evidence! },
    })
    await wrapper.get('.cahier-grouped-vertical-bar-chart__category-hitbox').trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip').text()
    expect(tooltip).toContain('Groupe comparé')
    expect(tooltip).toContain('%')
    wrapper.unmount()
  })

  it('hides the compared bar when there is no comparison', () => {
    const evidence = section('commune', '35288', true).evidence!
    expect(evidence.comparisonComposition).toBeNull()
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.get('.produits-composition').findAll('.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(7)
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
    const wrapper = mount(CahierHabitatProduitsSection, {
      props: { evidence: section('commune', '35288').evidence! },
    })
    const stock = wrapper.findComponent(CahierLineChart)
    expect(stock.props('series').map((line: { color: string }) => line.color)).toEqual([
      'var(--cahier-theme-strong)', 'var(--cahier-comparison-mint)',
    ])
    wrapper.unmount()
  })
})

describe('Flux quadrant — three throwaway variants (#1039)', () => {
  it('defaults to variant a: annual first lettings stacked by product, with the PLAI comparison in the tooltip', async () => {
    const evidence = section('commune', '35288').evidence!
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.get('.habitat-flux').attributes('data-flux')).toBe('a')
    const flux = wrapper.get('.produits-flux-cell')
    expect(flux.findAll('.cahier-grouped-vertical-bar-chart__category-hitbox')).toHaveLength(25)
    expect(flux.findAll('.cahier-figure-legend-item')).toHaveLength(7)
    // 2015 is the 16th year (index 15) of 2000–2024.
    await flux.findAll('.cahier-grouped-vertical-bar-chart__category-hitbox')[15]!.trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip').text()
    expect(tooltip).toContain('Groupe comparé · PLAI')
    expect(tooltip).toContain('des mises en location')
    wrapper.unmount()
  })

  it('reconciles the annual first lettings with the 2015–2024 cohort bins (worked example)', () => {
    const evidence = section('commune', '35288').evidence!
    const recent = evidence.flux.annual
      .filter((flow) => flow.year >= 2015 && flow.year <= 2024)
      .reduce((total, flow) => total + flow.focalTotal, 0)
    // Cohort bins for 35288: 2015–2019 = 458 and 2020–2024 = 561 (fixture h[4], h[5]).
    expect(recent).toBe(1019)
    expect(evidence.flux.annual).toHaveLength(25)
  })

  it('variant b draws one small panel per product (Autres skipped) on a shared scale, focal and mint', () => {
    setFlux('?flux=b')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    expect(wrapper.get('.habitat-flux').attributes('data-flux')).toBe('b')
    const panels = wrapper.findAll('.flux-panel')
    expect(panels).toHaveLength(6)
    const ticks = panels.map((panel) => panel.findAll('.cahier-figure-tick-label--y').map((tick) => tick.text()).join('|'))
    expect(new Set(ticks).size).toBe(1)
    for (const panel of panels) {
      expect(panel.findAll('.cahier-line-chart__series path')).toHaveLength(2)
    }
    wrapper.unmount()
  })

  it('variant b tooltip gives the focal share with its count and the compared share for one period', async () => {
    setFlux('?flux=b')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    const panel = wrapper.findAll('.flux-panel')[1]!
    await panel.find('.cahier-line-chart__hit').trigger('focus')
    await panel.find('.cahier-line-chart__hit').trigger('keydown', { key: 'ArrowRight' })
    const tooltip = panel.get('.cahier-figure-tooltip').text()
    expect(tooltip).toContain('PLAI')
    expect(tooltip).toContain('Groupe comparé')
    wrapper.unmount()
  })

  it('variant c draws percentage-point gaps per product with a zero baseline and the compared gap in mint', async () => {
    setFlux('?flux=c')
    const evidence = section('commune', '35288').evidence!
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.get('.habitat-flux').attributes('data-flux')).toBe('c')
    const flux = wrapper.get('.produits-flux-cell')
    expect(flux.findAll('.cahier-grouped-vertical-bar-chart__category-hitbox')).toHaveLength(7)
    const labels = flux.findAll('.cahier-figure-tick-label--y').map((tick) => tick.text())
    expect(labels).toContain('0')
    expect(flux.find('.cahier-grouped-vertical-bar-chart__baseline').classes()).toContain('cahier-figure-baseline')
    // PLAI (second category): 237 of 1 019 recent lettings = 23.26 %; 317 of 7 087 stock = 4.47 %.
    await flux.findAll('.cahier-grouped-vertical-bar-chart__category-hitbox')[1]!.trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip').text()
    expect(tooltip).toContain('+18,8 pt')
    expect(tooltip).toContain('Groupe comparé')
    wrapper.unmount()
  })

  it('gain/loss equals recent share minus stock share (worked example, PLAI of 35288)', () => {
    const plai = section('commune', '35288').evidence!.flux.gainLoss.find((gap) => gap.key === 'plai')!
    expect(plai.focalRecentShare).toBeCloseTo(23.2581, 3)
    expect(plai.focalStockShare).toBeCloseTo(4.47298, 4)
    expect(plai.focalGain).toBeCloseTo(18.7851, 3)
  })

  it('falls back to variant a for an unknown flux value', () => {
    setFlux('?flux=z')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288').evidence! } })
    expect(wrapper.get('.habitat-flux').attributes('data-flux')).toBe('a')
    wrapper.unmount()
  })

  it('shows only the compared layers that exist when there is no comparison', () => {
    setFlux('?flux=b')
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: section('commune', '35288', true).evidence! } })
    for (const panel of wrapper.findAll('.flux-panel')) {
      expect(panel.findAll('.cahier-line-chart__series path')).toHaveLength(1)
    }
    wrapper.unmount()
  })
})

describe('Prose, sources and registration', () => {
  it('keeps only argument prose and a one-line survivor caveat', () => {
    const evidence = section('commune', '35288').evidence!
    const prose = evidence.prose.flat().map((part) => part.value).join(' ')
    expect(prose).toContain('stock encore présent en 2025')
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
