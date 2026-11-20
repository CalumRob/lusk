import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import { buildHabitatAggregateSection, buildHabitatSruSection } from '@/fiche/prototype/hlm-snapshot/section'
import { HABITAT_SRU_COPY } from '@/fiche/content/habitatPresentationCopy'
import { formatServedRank } from '@/fiche/figureGrammaire'
import snapshot from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import type { HlmCommune } from '@/fiche/prototype/hlm-snapshot/model'

/**
 * #1039 — the SRU levy is one inline Cahier reading under « Face à la loi SRU »:
 * base amount · Groupe comparé median · shared served-rank chip. Its line itself
 * is the tooltip trigger for the two shortfall/ratio rows.
 */
const communes = snapshot as unknown as HlmCommune[]
const byCode = (code: string) => communes.find((commune) => commune.code === code)!
/** fr-FR groups thousands with a narrow no-break space; compare legibly. */
const spaces = (value: string) => value.replace(/\u202f/gu, ' ').replace(/\s+/gu, ' ').trim()

function communeEvidence(code: string, comparisonNone = false) {
  const focal = byCode(code)
  return buildHabitatSruSection({
    territory: { type: 'commune', code, name: focal.name },
    focal,
    group: communes.filter((commune) => commune.epciCode === focal.epciCode),
    comparisonLabel: 'EPCI',
    comparisonNone,
    partialEpci: false,
  }).evidence!
}

function aggregateEvidence(
  type: 'epci' | 'departement',
  code: string,
  members: readonly HlmCommune[],
  peers: { code: string; name: string; members: readonly HlmCommune[] }[] = [],
  comparisonNone = true,
) {
  return buildHabitatAggregateSection({
    territory: { type, code, name: code },
    members,
    peers,
    comparisonLabel: comparisonNone ? null : 'Bretagne',
    comparisonNone,
    partialEpci: false,
  }).evidence!
}

/** Same-level peers for the two aggregate routes used in the browser check. */
function epciPeers() {
  const groups = new Map<string, HlmCommune[]>()
  for (const commune of communes.filter((c) => c.dept === '35')) {
    const list = groups.get(commune.epciCode) ?? []
    list.push(commune)
    groups.set(commune.epciCode, list)
  }
  return [...groups].filter(([code]) => code !== '243500782')
    .map(([code, members]) => ({ code, name: code, members }))
}
function departementPeers() {
  return ['22', '29', '56'].map((code) => ({ code, name: code, members: communes.filter((c) => c.dept === code) }))
}

const row = (evidence: ReturnType<typeof communeEvidence>, label: string) => {
  const found = evidence.levy.rows.find((item) => item.label === label)
  if (!found) throw new Error(`missing levy row ${label}`)
  return found
}
const render = (evidence: ReturnType<typeof communeEvidence>) => mount(CahierHabitatSruSection, { props: { evidence } })
const reading = (wrapper: ReturnType<typeof mount>) => spaces(wrapper.get('.snapshot-levy-line').text())
function tooltipRows(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('.snapshot-levy-tooltip .cahier-figure-tooltip-row').map((row) => ({
    label: row.get('.cahier-figure-tooltip-label').text(),
    value: row.get('dd').text(),
  }))
}

describe('SRU levy fixture join (#1039)', () => {
  it('joins the 113 subject communes by code, 32 payers totalling 2 671 100 €', () => {
    const subject = communes.filter((commune) => commune.levy !== null && commune.levy !== undefined)
    expect(subject).toHaveLength(113)
    expect(communes.filter((commune) => commune.levy === null)).toHaveLength(1089)
    const payers = subject.filter((commune) => (commune.levy as number) > 0)
    expect(payers).toHaveLength(32)
    expect(Math.round(payers.reduce((sum, commune) => sum + (commune.levy as number), 0))).toBe(2_671_100)
  })

  it('keeps the publishable commune-level legal figures and leaves non-subjects null', () => {
    expect(byCode('56107')).toMatchObject({ levy: 220337, shortfall: 681 })
    expect(byCode('22093')).toMatchObject({ levy: 0, shortfall: 1234 })
    expect(byCode('35150')).toMatchObject({ levy: 0, shortfall: null })
    expect(byCode('22203')).toMatchObject({ exempt: true, levy: 0 })
    expect(byCode('22001')).toMatchObject({ levy: null, shortfall: null })
  })
})

describe('SRU levy inline reading (#1039)', () => {
  it('has no button and puts the group median and shared rank chip on the payer line', () => {
    const evidence = communeEvidence('56107')
    expect(spaces(evidence.levy.line!)).toBe('Prélèvement 2026 : 220 337 €')
    expect(evidence.levy.inline!.label).toBe(HABITAT_SRU_COPY.levy.inlineLabel)
    expect(spaces(evidence.levy.inline!.value)).toBe('67 249 €')
    expect(evidence.levy.inline!.rank).toMatchObject({
      position: 1, size: 25, ties: 1, direction: 'plus-est-mieux',
    })
    const wrapper = render(evidence)
    expect(wrapper.find('button.snapshot-levy-trigger').exists()).toBe(false)
    expect(wrapper.get('.snapshot-levy-line').classes()).toContain('cahier-tooltip-trigger')
    expect(wrapper.get('.snapshot-levy-line').attributes('tabindex')).toBe('0')
    expect(reading(wrapper)).toBe('Prélèvement 2026 : 220 337 € · médiane du groupe 67 249 € · 1er/25')
    expect(wrapper.get('.snapshot-levy-compare .type-figure-comparison').classes()).toContain('type-figure-comparison')
    expect(wrapper.get('.snapshot-levy-compare .cahier-rank').text()).toBe('1er/25')
    wrapper.unmount()
  })

  it('keeps « Aucun prélèvement » with the median and the rank counting non-payers as 0', () => {
    const evidence = communeEvidence('22093')
    expect(evidence.levy.line).toBe('Aucun prélèvement')
    expect(evidence.levy.inline!.ariaLabel).toContain('comptées à 0 €')
    const wrapper = render(evidence)
    expect(reading(wrapper)).toBe(
      `Aucun prélèvement · médiane du groupe ${spaces(evidence.levy.inline!.value)} · ${formatServedRank(evidence.levy.inline!.rank)}`,
    )
    wrapper.unmount()
  })

  it('shows no line, median or chip for exempt and non-subject communes', () => {
    for (const code of ['22203', '22001']) {
      const evidence = communeEvidence(code)
      expect(evidence.levy.line).toBeNull()
      expect(evidence.levy.inline).toBeNull()
      const wrapper = render(evidence)
      expect(wrapper.find('.snapshot-levy').exists()).toBe(false)
      wrapper.unmount()
    }
  })

  it('keeps the aggregate commune count and adds the peer median and rank on the same line', () => {
    const epci = aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), false)
    expect(spaces(epci.levy.line!)).toBe('Prélèvement 2026 : 62 134 € · 1 commune')
    const wrapper = render(epci)
    expect(reading(wrapper)).toContain('Prélèvement 2026 : 62 134 € · 1 commune · médiane du groupe 0 €')
    expect(reading(wrapper)).toContain('2e/18')
    // The group half is its own wrap-friendly span at 390.
    expect(wrapper.get('.snapshot-levy-compare').classes()).toContain('snapshot-levy-compare')
    wrapper.unmount()

    const dept = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'), departementPeers(), false)
    expect(spaces(dept.levy.line!)).toBe('Prélèvement 2026 : 353 633 € · 3 communes')
    expect(spaces(dept.levy.inline!.value)).toBe('511 227 €')
    expect(formatServedRank(dept.levy.inline!.rank)).toBe('4e/4')
  })

  it('hides the inline median and rank when comparison is off but keeps the line', () => {
    const evidence = communeEvidence('56107', true)
    expect(spaces(evidence.levy.line!)).toBe('Prélèvement 2026 : 220 337 €')
    expect(evidence.levy.inline).toBeNull()
    const wrapper = render(evidence)
    expect(reading(wrapper)).toBe('Prélèvement 2026 : 220 337 €')
    expect(wrapper.find('.snapshot-levy-compare').exists()).toBe(false)
    expect(wrapper.find('.snapshot-levy-line .cahier-rank').exists()).toBe(false)
    wrapper.unmount()

    const aggregate = aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), true)
    expect(aggregate.levy.inline).toBeNull()
    expect(aggregate.levy.line).not.toBeNull()
  })
})

describe('SRU levy tooltip hung off the line (#1039)', () => {
  it('uses the shared popover convention with no teleport, button or JS toggling', () => {
    const source = readFileSync(join(process.cwd(), 'src/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'), 'utf8')
    expect(source).not.toContain('<Teleport')
    expect(source).not.toContain('snapshot-levy-trigger')
    expect(source).not.toContain("addEventListener('scroll'")
    expect(source).not.toContain('levyOpen')
    expect(source).toContain('cahier-tooltip-trigger')
    expect(source).toContain('cahier-figure-tooltip--popover')

    const wrapper = render(communeEvidence('56107'))
    const line = wrapper.get('.snapshot-levy-line')
    const tooltip = wrapper.get('.snapshot-levy-tooltip')
    expect(line.element.nextElementSibling).toBe(tooltip.element)
    expect(tooltip.classes()).toContain('cahier-figure-tooltip--popover')
    expect(line.attributes('aria-describedby')).toBe(tooltip.attributes('id'))
    wrapper.unmount()
  })

  it('carries only the shortfall and ratio rows, each with a Groupe comparé value and rank', () => {
    const evidence = communeEvidence('56107')
    expect(evidence.levy.rows).toHaveLength(2)
    const shortfall = row(evidence, HABITAT_SRU_COPY.levy.rows.shortfall)
    expect(shortfall.value).toBe('681')
    expect(shortfall.comparison!.value).toBe('0')
    expect(shortfall.comparison!.rank).toBe('3e/25')
    const ratio = row(evidence, HABITAT_SRU_COPY.levy.rows.perShortfall)
    expect(ratio.value).toBe('324 €')
    expect(ratio.comparison!.value).toBe('0 €')
    expect(ratio.comparison!.rank).toBe('1er/25')
    expect(ratio.comparison!.ariaLabel).not.toMatch(/prix|coût|tarif/iu)
    const wrapper = render(evidence)
    expect(tooltipRows(wrapper)).toHaveLength(2)
    expect(tooltipRows(wrapper)).toContainEqual({ label: 'Logements manquants', value: '681' })
    expect(tooltipRows(wrapper)).toContainEqual({ label: 'Prélèvement par logement manquant', value: '324 €' })
    const comparisons = wrapper.findAll('.cahier-figure-tooltip-row-comparison')
    expect(comparisons).toHaveLength(2)
    expect(comparisons[0]!.get('.cahier-figure-tooltip-comparison-label').text()).toBe('Groupe comparé')
    expect(comparisons[0]!.get('.cahier-figure-tooltip-comparison-rank').text()).toBe('3e/25')
    wrapper.unmount()
  })

  it('labels the aggregate shortfall as a plain sum and hides comparisons when off', () => {
    const wrapper = render(aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782')))
    expect(tooltipRows(wrapper).map((item) => item.label)).toContain('Logements manquants (somme des communes)')
    expect(wrapper.get('.snapshot-levy-tooltip').text()).toContain('base fiscale')
    expect(wrapper.findAll('.cahier-figure-tooltip-row-comparison')).toHaveLength(0)
    wrapper.unmount()
  })

  it('reuses the served-rank mechanism of the other SRU metrics, with rank 1 = largest', () => {
    const source = readFileSync(join(process.cwd(), 'src/fiche/prototype/hlm-snapshot/section.ts'), 'utf8')
    expect(source).toContain("from './snapshotProjection'")
    expect(source).toContain('compareSnapshotValues(')
    expect(source).toContain('formatServedRank(')
  })
})
