import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierDonutChart from '@/fiche/prototype/CahierDonutChart.vue'
import CahierHabitatProduitsSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatProduitsSection.vue'
import { buildHabitatProduitsSection, PRODUIT_LABELS } from '@/fiche/prototype/hlm-snapshot/produitsSection'
import { PRODUIT_COLORS } from '@/fiche/prototype/hlm-snapshot/produitsColors'
import fixture from '@/fiche/prototype/hlm-snapshot/produits-data.json'
import communesFixture from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import type { HlmCommune } from '@/fiche/prototype/hlm-snapshot/model'
import { cahierSectionRendererFor } from '@/fiche/prototype/cahierSectionRenderers'
import { cahierCaptureFamily } from '@/fiche/prototype/cahierExportCapture'

const communes = communesFixture as HlmCommune[]
const codes = (list: readonly HlmCommune[]) => list.map((commune) => commune.code)
const membersOf = (type: 'epci' | 'departement', code: string) =>
  communes.filter((commune) => (type === 'epci' ? commune.epciCode : commune.dept) === code)

function section(type: 'commune' | 'epci' | 'departement', code: string, comparisonNone = false, comparisonCodes: readonly string[] | null = ['22002']) {
  const focalCodes = type === 'commune' ? [code] : codes(membersOf(type, code))
  return buildHabitatProduitsSection({
    territory: { type, code, name: `Territoire ${code}` },
    focalCodes,
    comparisonCodes: comparisonNone ? null : comparisonCodes,
    comparisonLabel: comparisonNone ? null : 'Groupe comparé',
    comparisonNone,
  })
}

describe('Habitat section 2 — product stock and cohort trajectory (#1039)', () => {
  it('ships the seven honest product groups with distinct token inks', () => {
    expect(Object.keys(PRODUIT_LABELS)).toEqual(fixture.meta.groups)
    expect(PRODUIT_LABELS.plai).toBe('PLAI')
    expect(PRODUIT_LABELS.tres_social).toBe('Très social avant PLAI')
    expect(PRODUIT_LABELS.plus_pla_ordinaire).toBe('PLUS & PLA ordinaire')
    expect(new Set(Object.values(PRODUIT_COLORS)).size).toBe(7)
    for (const color of Object.values(PRODUIT_COLORS)) expect(color).toMatch(/^var\(--/)
  })

  it('reconciles the commune fixture to the authoritative RPLS 2025 totals', () => {
    const groups = fixture.meta.groups
    const total = (index: number) => Object.values(fixture.communes)
      .reduce((sum, row) => sum + row.g[index], 0)
    const byGroup = groups.map((_, index) => total(index))
    expect(byGroup.reduce((a, b) => a + b, 0)).toBe(195_273)
    expect(byGroup[groups.indexOf('plai')] + byGroup[groups.indexOf('tres_social')]).toBe(19_977)
    const stock2025 = Object.values(fixture.communes).reduce((sum, row) => sum + row.s.at(-1)!, 0)
    expect(stock2025).toBe(195_098)
  })

  it('aggregates the same fixture at commune, EPCI and département level', () => {
    for (const [type, code] of [['commune', '35288'], ['epci', '243500782'], ['departement', '35']] as const) {
      const built = section(type, code)
      const memberCodes = new Set(type === 'commune' ? [code] : codes(membersOf(type, code)))
      const groups = fixture.meta.groups.map(() => 0)
      const cohorts = fixture.meta.cohorts.map(() => fixture.meta.groups.map(() => 0))
      for (const [key, row] of Object.entries(fixture.communes)) {
        if (!memberCodes.has(key)) continue
        row.g.forEach((value, i) => { groups[i] += value })
        row.h.forEach((bin, i) => bin.forEach((value, j) => { cohorts[i][j] += value }))
      }
      expect(built.evidence!.focalDonut.segments.map((segment) => segment.count)).toEqual(groups)
      expect(built.evidence!.cohortBins.map((bin) => bin.counts)).toEqual(cohorts)
      expect(built.evidence!.stockLine).toHaveLength(fixture.meta.years.length)
    }
  })

  it('shows the comparison donut only when a comparison is selected', () => {
    const withComparison = section('commune', '35288', false).evidence!
    expect(withComparison.comparisonDonut?.total).toBeGreaterThan(0)
    const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: withComparison } })
    expect(wrapper.findAll('.cahier-donut')).toHaveLength(2)
    wrapper.unmount()

    const without = section('commune', '35288', true).evidence!
    expect(without.comparisonDonut).toBeNull()
    const solo = mount(CahierHabitatProduitsSection, { props: { evidence: without } })
    expect(solo.findAll('.cahier-donut')).toHaveLength(1)
    expect(solo.text()).toContain('Aucune comparaison sélectionnée.')
    solo.unmount()
  })

  it('states the survivor caveat and keeps the stock line gap-free where verified', () => {
    const evidence = section('commune', '35288').evidence!
    expect(evidence.survivorCaveat).toContain('stock survivant')
    expect(evidence.prose.flat().map((part) => part.value).join(' ')).toContain('pas la production historique')
    expect(evidence.stockLine.every((point) => point.total !== null)).toBe(true)
    expect(evidence.stockLine.find((point) => point.year === 2025)?.total).toBe(7_067)
  })

  it('registers a typed renderer body and an explicit unsupported capture family', () => {
    const built = section('commune', '35288')
    expect(built.key).toBe('parc-social-produits')
    expect(built.evidence?.kind).toBe('habitat-parc-social-produits')
    expect(cahierSectionRendererFor(built.evidence, false).body).not.toBeNull()
    expect(cahierCaptureFamily('habitat-parc-social-produits')).toBeNull()
  })
})

describe('Cahier donut primitive', () => {
  const segments = [
    { key: 'a', label: 'Produit A', value: 3, color: 'var(--one)' },
    { key: 'b', label: 'Produit B', value: 1, color: 'var(--two)' },
  ]

  it('draws a ring with one inspectable arc per segment and a centre label', () => {
    const wrapper = mount(CahierDonutChart, {
      props: { title: 'Répartition', segments, centerValue: '4', centerLabel: 'logements', valueUnit: 'logements' },
    })
    const arcs = wrapper.findAll('.cahier-donut-segment')
    expect(arcs).toHaveLength(2)
    expect(arcs[0]!.attributes('aria-label')).toContain('Produit A : 3 logements, 75 pour cent')
    expect(wrapper.get('.cahier-donut-center-value').text()).toBe('4')
    expect(wrapper.get('.cahier-figure-legend').text()).toContain('Produit B')
    expect(wrapper.get('svg[role="img"]').attributes('aria-label')).toContain('4 logements')
    wrapper.unmount()
  })

  it('exposes count and share on focus and moves inspection with arrow keys', async () => {
    const wrapper = mount(CahierDonutChart, { props: { title: 'Répartition', segments, valueUnit: 'logements' } })
    const arcs = wrapper.findAll('.cahier-donut-segment')
    await arcs[0]!.trigger('focus')
    let tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.text()).toContain('3 logements')
    expect(tooltip.text()).toContain('75 %')
    const focusSpy = vi.spyOn(arcs[1]!.element as unknown as HTMLElement, 'focus')
    await arcs[0]!.trigger('keydown.right')
    expect(focusSpy).toHaveBeenCalled()
    await arcs[1]!.trigger('focus')
    tooltip = wrapper.get('.cahier-figure-tooltip')
    expect(tooltip.text()).toContain('25 %')
    wrapper.unmount()
  })
})
