import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatProduitsSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatProduitsSection.vue'
import CahierLineChart from '@/fiche/prototype/CahierLineChart.vue'
import CahierEvidenceSource from '@/fiche/prototype/CahierEvidenceSource.vue'
import { buildHabitatProduitsSection, PRODUIT_LABELS } from '@/fiche/prototype/hlm-snapshot/produitsSection'
import { PRODUIT_COLORS } from '@/fiche/prototype/hlm-snapshot/produitsColors'
import fixture from '@/fiche/prototype/hlm-snapshot/produits-data.json'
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

describe('Habitat section 2 — AEDAR-shaped composition (#1039)', () => {
  it('orders products by targeting and attaches the compared bar like AEDAR', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence.composition.segments.map((s) => s.key)).toEqual([
      'tres_social', 'plai', 'hlm_historiques', 'plus_pla_ordinaire', 'pls', 'pli', 'autres',
    ])
    expect(PRODUIT_LABELS.plus_pla_ordinaire).toBe('PLUS & PLA ordinaire')
    expect(new Set(Object.values(PRODUIT_COLORS)).size).toBe(7)
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence } })
    expect(wrapper.findAll('.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(14)
    const hitboxes = wrapper.findAll('.cahier-grouped-vertical-bar-chart__category-hitbox')
    expect(hitboxes).toHaveLength(7)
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
    expect(wrapper.findAll('.cahier-grouped-vertical-bar-chart__bar')).toHaveLength(7)
    wrapper.unmount()
  })
})

describe('Stock index — park-size weighted comparison', () => {
  it('indexes the SUMMED peer stock, not a mean of peer indices, without an eligibility floor', () => {
    const built = buildHabitatProduitsSection({
      territory: { type: 'commune', code: 'x', name: 'Focal' },
      focalCodes: ['35288'],
      comparisonPeers: [{ code: 'p1', codes: ['22002'] }, { code: 'p2', codes: ['29019'] }],
      comparisonLabel: 'EPCI', comparisonNone: false,
    }).evidence!
    const p1 = fixture.communes['22002']!.s
    const p2 = fixture.communes['29019']!.s
    const expected = 100 * (p1[1]! + p2[1]!) / (p1[0]! + p2[0]!)
    expect(built.stockTrajectory[1]!.comparisonIndex).toBeCloseTo(expected)
    expect(built.stockTrajectory[0]!.comparisonIndex).toBe(100)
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
})

describe('Stock-to-flow slope', () => {
  it('uses the 2015–2024 first-letting cohorts and one line per product and scope', async () => {
    const built = section('commune', '35288').evidence!
    expect(built.slopes).toHaveLength(7)
    for (const slope of built.slopes) {
      expect(slope.focalStockShare).toBeGreaterThanOrEqual(0)
      expect(slope.focalRecentShare).toBeGreaterThanOrEqual(0)
      expect(slope.comparisonStockShare).toBeGreaterThanOrEqual(0)
    }
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: built } })
    expect(wrapper.findAll('.cahier-line-chart')).toHaveLength(2)
    // No permanent point markers: inspection circles appear only under hover/focus.
    expect(wrapper.findAll('.cahier-line-chart__cursor circle')).toHaveLength(0)
    const hits = wrapper.findAll('.cahier-line-chart__series-hit')
    expect(hits).toHaveLength(14)
    await hits[0]!.trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip').text()
    expect(tooltip).toContain('→')
    expect(tooltip).toContain('Groupe comparé')
    wrapper.unmount()
  })

  it('keeps labels at both ends without collision', () => {
    const wrapper = mount(CahierLineChart, {
      props: {
        xLabels: ['A', 'B'],
        series: [
          { key: 'a', label: 'Produit A', color: 'var(--a)', points: [40, 25] },
          { key: 'b', label: 'Produit B', color: 'var(--b)', points: [40, 25] },
        ],
        yMinimum: 0, yMaximum: 40, yTicks: [0, 20, 40], inspect: 'series', endLabels: true,
      },
    })
    const labels = wrapper.findAll('.cahier-line-chart__end-labels text')
    expect(labels).toHaveLength(2)
    expect(Number(labels[1]!.attributes('y')) - Number(labels[0]!.attributes('y'))).toBeGreaterThanOrEqual(14)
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
