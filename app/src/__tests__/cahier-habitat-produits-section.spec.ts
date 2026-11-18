import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierStackedShareBars from '@/fiche/prototype/CahierStackedShareBars.vue'
import CahierGroupedVerticalBarChart from '@/fiche/prototype/CahierGroupedVerticalBarChart.vue'
import CahierHabitatProduitsSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatProduitsSection.vue'
import HlmStockTrajectory from '@/fiche/prototype/hlm-snapshot/HlmStockTrajectory.vue'
import { buildHabitatProduitsSection, PRODUIT_LABELS } from '@/fiche/prototype/hlm-snapshot/produitsSection'
import { PRODUIT_COLORS } from '@/fiche/prototype/hlm-snapshot/produitsColors'
import fixture from '@/fiche/prototype/hlm-snapshot/produits-data.json'
import communesFixture from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import type { HlmCommune } from '@/fiche/prototype/hlm-snapshot/model'
import { cahierSectionRendererFor } from '@/fiche/prototype/cahierSectionRenderers'
import { cahierCaptureFamily } from '@/fiche/prototype/cahierExportCapture'
import type { CahierGroupedVerticalBarFigureData } from '@/fiche/cahierFigureGrammaire'
import type { HabitatPeerInput } from '@/fiche/prototype/hlm-snapshot/produitsSection'

const communes = communesFixture as HlmCommune[]
const codes = (list: readonly HlmCommune[]) => list.map((commune) => commune.code)
const membersOf = (type: 'epci' | 'departement', code: string) =>
  communes.filter((commune) => (type === 'epci' ? commune.epciCode : commune.dept) === code)

function peersFor(codesList: readonly string[]): readonly HabitatPeerInput[] {
  return codesList.map((code) => ({ code, codes: [code] }))
}
function section(type: 'commune' | 'epci' | 'departement', code: string, comparisonNone = false) {
  const focalCodes = type === 'commune' ? [code] : codes(membersOf(type, code))
  return buildHabitatProduitsSection({
    territory: { type, code, name: `Territoire ${code}` },
    focalCodes,
    comparisonPeers: comparisonNone ? null : peersFor(['22002']),
    comparisonLabel: comparisonNone ? null : 'EPCI',
    comparisonNone,
  })
}

describe('Habitat section 2 — stock composition and period flows (#1039)', () => {
  it('ships seven honest product groups with distinct token inks', () => {
    expect(Object.keys(PRODUIT_LABELS)).toEqual(fixture.meta.groups)
    expect(PRODUIT_LABELS.tres_social).toBe('Très social avant PLAI')
    expect(new Set(Object.values(PRODUIT_COLORS)).size).toBe(7)
    for (const color of Object.values(PRODUIT_COLORS)) expect(color).toMatch(/^var\(--/)
  })

  it('reconciles the two documented scopes and the COG-merger rule', () => {
    const total = (i: number) => Object.values(fixture.communes).reduce((sum, row) => sum + row.g[i], 0)
    expect(fixture.meta.groups.map((_, i) => total(i)).reduce((a, b) => a + b, 0)).toBe(195_273)
    const iPlai = fixture.meta.groups.indexOf('plai')
    const iTres = fixture.meta.groups.indexOf('tres_social')
    expect(total(iPlai) + total(iTres)).toBe(19_977)
    expect(Object.values(fixture.communes).reduce((sum, row) => sum + row.s.at(-1)!, 0)).toBe(195_098)
    // COG merger collisions are summed: 2024 Rennes-area codes add 16 dwellings.
    const row = fixture.communes['22241']!
    expect(row.s[fixture.meta.years.indexOf(2024)]).toBeGreaterThan(0)
  })

  it('uses the six first-letting bins and 100 % period shares', () => {
    expect(fixture.meta.cohorts).toEqual(['avant-1977', '1977-1999', '2000-2007', '2008-2014', '2015-2019', '2020-2024'])
    const evidence = section('commune', '35288').evidence!
    expect(evidence.periods).toHaveLength(6)
    for (const period of evidence.periods) {
      const sum = period.shares.reduce((a, b) => a + b, 0)
      expect(Math.abs(sum - 100)).toBeLessThan(0.001)
    }
    expect(evidence.survivorCaveat).toContain('pas la production historique')
  })

  it('aggregates the fixture identically at commune, EPCI and département level', () => {
    for (const [type, code] of [['commune', '35288'], ['epci', '243500782'], ['departement', '35']] as const) {
      const built = section(type, code).evidence!
      const memberCodes = new Set(type === 'commune' ? [code] : codes(membersOf(type, code)))
      const groups = fixture.meta.groups.map(() => 0)
      const bins = fixture.meta.cohorts.map(() => fixture.meta.groups.map(() => 0))
      for (const [key, row] of Object.entries(fixture.communes)) {
        if (!memberCodes.has(key)) continue
        row.g.forEach((v, i) => { groups[i] += v })
        row.h.forEach((bin, i) => bin.forEach((v, j) => { bins[i][j] += v }))
      }
      expect(built.composition.segments.map((s) => s.count)).toEqual(groups)
      expect(built.periods.map((p) => p.counts)).toEqual(bins)
      expect(built.stockTrajectory).toHaveLength(fixture.meta.years.length)
      expect(built.stockTrajectory[0]!.focalIndex).toBe(100)
    }
  })

  it('uses a mean of same-level peer indices and keeps gaps honest', () => {
    const built = buildHabitatProduitsSection({
      territory: { type: 'commune', code: 'x', name: 'Focal' },
      focalCodes: ['35288'],
      comparisonPeers: [{ code: 'p1', codes: ['35238'] }, { code: 'p2', codes: ['29019'] }],
      comparisonLabel: 'EPCI', comparisonNone: false,
    }).evidence!
    const p1 = fixture.communes['35238']!.s
    const p2 = fixture.communes['29019']!.s
    const expected = (100 * p1[1]! / p1[0]! + 100 * p2[1]! / p2[0]!) / 2
    expect(built.stockTrajectory[1]!.comparisonIndex).toBeCloseTo(expected)
    expect(built.indexBasis).toContain('moyenne des indices')
    expect(built.stockTrajectory.every((point) => point.focalIndex !== null)).toBe(true)
    // A peer with only 4 dwellings in 2012 cannot dominate the compared index.
    const withTiny = buildHabitatProduitsSection({
      territory: { type: 'commune', code: 'x', name: 'Focal' },
      focalCodes: ['35288'],
      comparisonPeers: [
        { code: 'p1', codes: ['35238'] }, { code: 'p2', codes: ['29019'] }, { code: 'tiny', codes: ['22002'] },
      ],
      comparisonLabel: 'EPCI', comparisonNone: false,
    }).evidence!
    expect(withTiny.stockTrajectory[1]!.comparisonIndex).toBeCloseTo(built.stockTrajectory[1]!.comparisonIndex!)
  })

  it('hides both comparison bar and peer lines under Aucune comparaison', () => {
    const withGroup = section('commune', '35288').evidence!
    const mounted = mount(CahierHabitatProduitsSection, { props: { evidence: withGroup } })
    expect(mounted.findAll('.cahier-stacked-share-bars__row')).toHaveLength(2)
    expect(mounted.findAll('.cahier-grouped-vertical-bar-chart__bar--stacked')).toHaveLength(84)
    mounted.unmount()
    const without = section('commune', '35288', true).evidence!
    expect(without.comparisonComposition).toBeNull()
    expect(without.comparisonPeriods).toBeNull()
    expect(without.stockTrajectory.every((p) => p.comparisonIndex === null)).toBe(true)
    const solo = mount(CahierHabitatProduitsSection, { props: { evidence: without } })
    expect(solo.findAll('.cahier-stacked-share-bars__row')).toHaveLength(1)
    expect(solo.findAll('.cahier-grouped-vertical-bar-chart__bar--stacked')).toHaveLength(42)
    solo.unmount()
  })

  it('registers a typed renderer body and an explicit unsupported capture family', () => {
    const built = section('commune', '35288')
    expect(built.evidence?.kind).toBe('habitat-parc-social-produits')
    expect(cahierSectionRendererFor(built.evidence, false).body).not.toBeNull()
    expect(cahierCaptureFamily('habitat-parc-social-produits')).toBeNull()
  })
})

describe('Shared Cahier stacked-share bars', () => {
  const rows = [
    { key: 'a', label: 'Territoire', total: 4, segments: [
      { key: 'p1', label: 'Produit 1', value: 3, color: 'var(--one)' },
      { key: 'p2', label: 'Produit 2', value: 1, color: 'var(--two)' },
    ] },
    { key: 'b', label: 'Groupe comparé', total: 2, segments: [
      { key: 'p1', label: 'Produit 1', value: 2, color: 'var(--one)' },
    ] },
  ]

  it('renders one full-width 100 % bar per row and a shared legend', () => {
    const wrapper = mount(CahierStackedShareBars, { props: { title: 'Composition', rows, valueUnit: 'logements' } })
    expect(wrapper.findAll('.cahier-stacked-share-bars__row')).toHaveLength(2)
    expect(wrapper.findAll('.cahier-stacked-share-bars__segment')).toHaveLength(3)
    const widths = wrapper.findAll('.cahier-stacked-share-bars__segment').map((s) => s.attributes('style'))
    expect(widths[0]).toContain('75%')
    expect(wrapper.get('.cahier-figure-legend').text()).toContain('Produit 2')
    wrapper.unmount()
  })

  it('follows hover without pinning and reports count and share', async () => {
    const wrapper = mount(CahierStackedShareBars, { props: { rows, valueUnit: 'logements' } })
    const segments = wrapper.findAll('.cahier-stacked-share-bars__segment')
    await segments[0]!.trigger('mouseenter')
    expect(wrapper.get('.cahier-figure-tooltip').text()).toContain('75 %')
    await wrapper.get('.cahier-stacked-share-bars__track').trigger('mouseleave')
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    await segments[1]!.trigger('focus')
    expect(wrapper.get('.cahier-figure-tooltip').text()).toContain('25 %')
    wrapper.unmount()
  })
})

describe('Segmented grouped bars and stock index tooltip', () => {
  const figure: CahierGroupedVerticalBarFigureData = {
    categories: [
      { key: 'p1', label: 'Période 1', axisLabel: 'p1' },
      { key: 'p2', label: 'Période 2', axisLabel: 'p2' },
    ],
    series: [{
      key: 'focal', label: 'Focal', color: 'var(--ink)',
      values: [100, 100],
      segments: [
        [{ key: 's1', label: 'Social', color: 'var(--a)', value: 60 }, { key: 's2', label: 'Autre', color: 'var(--b)', value: 40 }],
        [{ key: 's1', label: 'Social', color: 'var(--a)', value: 20 }, { key: 's2', label: 'Autre', color: 'var(--b)', value: 80 }],
      ],
    }],
    xAxisTitle: 'Année de première mise en location',
    yAxisTitle: 'Part du parc survivant (%)',
    description: 'test',
  }

  it('draws stacked product rects inside each grouped column', () => {
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure } })
    expect(wrapper.findAll('.cahier-grouped-vertical-bar-chart__bar--stacked')).toHaveLength(4)
    wrapper.unmount()
  })

  it('reads product, count and share from the segment tooltip', async () => {
    const wrapper = mount(CahierGroupedVerticalBarChart, { props: { figure } })
    await wrapper.get('.cahier-grouped-vertical-bar-chart__category-hitbox').trigger('mouseenter')
    const tooltip = wrapper.get('.cahier-figure-tooltip').text()
    expect(tooltip).toContain('Focal · Social')
    expect(tooltip).toContain('60 · 60 %')
    wrapper.unmount()
  })

  it('shows year, dwellings and index for both lines', async () => {
    const point = {
      year: 2020, focalTotal: 7000, focalIndex: 111.1,
      comparisonTotal: 6800, comparisonIndex: 108.2,
    }
    const wrapper = mount(HlmStockTrajectory, {
      props: {
        title: 'Indice', focalName: 'Focal', indexNote: 'moyenne des pairs',
        points: [{ year: 2012, focalTotal: 6300, focalIndex: 100, comparisonTotal: 6200, comparisonIndex: 100 }, point],
      },
    })
    const hitboxes = wrapper.findAll('.hlm-stock-trajectory__hitbox')
    await hitboxes[1]!.trigger('mouseenter')
    const text = wrapper.get('.cahier-figure-tooltip').text()
    expect(text).toContain('logements · indice 111,1')
    expect(text).toContain('111,1')
    expect(text).toContain('moyenne des pairs')
    expect(text).toContain('108,2')
    wrapper.unmount()
  })
})
