import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import { buildHabitatAggregateSection, buildHabitatSruSection } from '@/fiche/prototype/hlm-snapshot/section'
import { HABITAT_SRU_COPY } from '@/fiche/content/habitatPresentationCopy'
import snapshot from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import type { HlmCommune } from '@/fiche/prototype/hlm-snapshot/model'

/**
 * #1039 — the SRU levy line under « Face à la loi SRU » is commune-level legal
 * evidence projected once in section.ts, then merely rendered by the section.
 */
const communes = snapshot as unknown as HlmCommune[]
const byCode = (code: string) => communes.find((commune) => commune.code === code)!
/** fr-FR groups thousands with a narrow no-break space; compare legibly. */
const spaces = (value: string) => value.replace(/\u202f/gu, ' ')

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

function render(evidence: ReturnType<typeof communeEvidence>) {
  return mount(CahierHabitatSruSection, { props: { evidence } })
}

/** The tooltip is teleported to body so it can layer above the sticky tabs. */
function tooltipRows() {
  return [...document.querySelectorAll('.snapshot-levy-tooltip .cahier-figure-tooltip-row')].map((row) => ({
    label: row.querySelector('.cahier-figure-tooltip-label')!.textContent!.trim(),
    value: row.querySelector('dd')!.textContent!.trim(),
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

describe('SRU levy line under the status figure (#1039)', () => {
  it('shows the formatted amount for a payer commune', () => {
    const evidence = communeEvidence('56107')
    expect(spaces(evidence.levy.line!)).toBe('Prélèvement 2026 : 220 337 €')
    const wrapper = render(evidence)
    expect(spaces(wrapper.get('.snapshot-levy-line').text())).toBe('Prélèvement 2026 : 220 337 €')
    wrapper.unmount()
  })

  it('says « Aucun prélèvement » for a subject commune owing nothing', () => {
    const evidence = communeEvidence('22093')
    expect(evidence.levy.line).toBe('Aucun prélèvement')
    const wrapper = render(evidence)
    expect(wrapper.get('.snapshot-levy-line').text()).toContain('Aucun prélèvement')
    wrapper.unmount()
  })

  it('shows no line for an exempt commune and none for a non-subject commune', () => {
    const exempt = render(communeEvidence('22203'))
    expect(exempt.find('.snapshot-levy').exists()).toBe(false)
    exempt.unmount()
    const outside = render(communeEvidence('22001'))
    expect(outside.find('.snapshot-levy').exists()).toBe(false)
    expect(communeEvidence('22001').levy.line).toBeNull()
    outside.unmount()
  })

  it('carries the honest ratio caveat in the shared tooltip, never a price wording', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.note).toContain('base fiscale')
    expect(levy.note).toContain('ce déficit')
    expect(levy.note).toContain('Rapporté')
    expect(levy.note).not.toMatch(/prix|coût|tarif/iu)
    expect(levy.tooltipTitle).toBe(HABITAT_SRU_COPY.levy.tooltipTitle)
  })

  it('reveals the teleported tooltip from the trigger on hover and focus', async () => {
    const wrapper = render(communeEvidence('56107'))
    const trigger = wrapper.get('.snapshot-levy-trigger')
    const tooltip = document.querySelector('.snapshot-levy-tooltip')!
    expect(tooltip.classList.contains('is-open')).toBe(false)
    await trigger.trigger('mouseenter')
    expect(tooltip.classList.contains('is-open')).toBe(true)
    await trigger.trigger('mouseleave')
    expect(tooltip.classList.contains('is-open')).toBe(false)
    await trigger.trigger('focus')
    expect(tooltip.classList.contains('is-open')).toBe(true)
    wrapper.unmount()
  })

  it('exposes the shortfall and the per-missing-dwelling ratio as labelled tooltip rows', () => {
    const wrapper = render(communeEvidence('56107'))
    const rows = tooltipRows()
    expect(rows).toContainEqual({ label: 'Logements manquants', value: '681' })
    expect(rows).toContainEqual({ label: 'Prélèvement par logement manquant', value: '324 €' })
    wrapper.unmount()
  })
})

describe('SRU levy aggregation for EPCI and département (#1039)', () => {
  it('sums member levies and counts the paying communes', () => {
    const epci = aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'))
    expect(spaces(epci.levy.line!)).toBe('Prélèvement 2026 : 62 134 € · 1 commune')
    const departement = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'))
    expect(spaces(departement.levy.line!)).toBe('Prélèvement 2026 : 353 633 € · 3 communes')
    const all = aggregateEvidence('departement', 'bretagne', communes)
    expect(spaces(all.levy.line!)).toBe('Prélèvement 2026 : 2 671 100 € · 32 communes')
  })

  it('labels the aggregate shortfall as a plain sum of commune shortfalls', () => {
    const wrapper = render(aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782')))
    const rows = tooltipRows()
    expect(rows.map((item) => item.label)).toContain('Logements manquants (somme des communes)')
    expect(document.querySelector('.snapshot-levy-tooltip')!.textContent).toContain('base fiscale')
    wrapper.unmount()
  })
})

describe('SRU levy comparison values and served ranks (#1039)', () => {
  it('reuses the served-rank mechanism of the other SRU metrics, with rank 1 = largest', () => {
    const source = readFileSync(join(process.cwd(), 'src/fiche/prototype/hlm-snapshot/section.ts'), 'utf8')
    expect(source).toContain("from './snapshotProjection'")
    expect(source).toContain('compareSnapshotValues(')
    expect(source).toContain('formatServedRank(')
  })

  it('gives the commune levy a median-of-payers reference, the payer share and a rank counting non-payers as 0', () => {
    const evidence = communeEvidence('56107')
    const levy = row(evidence, HABITAT_SRU_COPY.levy.rows.levy)
    expect(spaces(levy.value)).toBe('220 337 €')
    expect(spaces(levy.comparison!.value)).toBe('67 249 €')
    expect(levy.comparison!.rank).toBe('1er/25')
    expect(levy.comparison!.rankAria).toBe('1er/25')
    expect(levy.comparison!.rankEvidence).toMatchObject({ position: 1, size: 25, ties: 1, direction: 'plus-est-mieux' })
    expect(levy.comparison!.ariaLabel).toContain(HABITAT_SRU_COPY.levy.rows.levyMedian)
    expect(levy.comparison!.ariaLabel).toContain('28 % de communes qui paient')
    expect(levy.comparison!.ariaLabel).toContain('comptées à 0 €')
    // The reference measure is named in its own row, never an invented group levy.
    expect(spaces(row(evidence, HABITAT_SRU_COPY.levy.rows.levyMedian).value)).toBe('67 249 €')
    expect(row(evidence, HABITAT_SRU_COPY.levy.rows.payerShare).value).toBe('28 %')
  })

  it('gives the shortfall and per-missing-dwelling rows a median reference and a rank each', () => {
    const evidence = communeEvidence('56107')
    const shortfall = row(evidence, HABITAT_SRU_COPY.levy.rows.shortfall)
    expect(shortfall.value).toBe('681')
    expect(shortfall.comparison!.value).toBe('0')
    expect(shortfall.comparison!.rank).toBe('3e/25')
    expect(shortfall.comparison!.ariaLabel).toContain('médiane')

    const ratio = row(evidence, HABITAT_SRU_COPY.levy.rows.perShortfall)
    expect(ratio.value).toBe('324 €')
    expect(ratio.comparison!.value).toBe('0 €')
    expect(ratio.comparison!.rank).toBe('1er/25')
    expect(ratio.comparison!.ariaLabel).toContain('médiane')
    expect(ratio.comparison!.ariaLabel).not.toMatch(/prix|coût|tarif/iu)
  })

  it('gives EPCI and département the peer median total, peer median payer count and ranks', () => {
    const epci = aggregateEvidence(
      'epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), false,
    )
    expect(spaces(row(epci, HABITAT_SRU_COPY.levy.rows.levy).comparison!.value)).toBe('0 €')
    expect(row(epci, HABITAT_SRU_COPY.levy.rows.levy).comparison!.rank).toBe('2e/18')
    const payers = row(epci, HABITAT_SRU_COPY.levy.rows.payers)
    expect(payers.value).toBe('1 commune')
    expect(payers.comparison!.value).toBe('0')
    expect(payers.comparison!.rank).toBe('2e/18')

    const dept = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'), departementPeers(), false)
    expect(spaces(row(dept, HABITAT_SRU_COPY.levy.rows.levy).comparison!.value)).toBe('511 227 €')
    expect(row(dept, HABITAT_SRU_COPY.levy.rows.levy).comparison!.rank).toBe('4e/4')
    expect(row(dept, HABITAT_SRU_COPY.levy.rows.payers).comparison!.value).toBe('9')
    expect(row(dept, HABITAT_SRU_COPY.levy.rows.payers).comparison!.rank).toBe('4e/4')
  })

  it('hides every comparison value and rank when comparison is off but keeps the one-line reading', () => {
    const evidence = communeEvidence('56107', true)
    expect(spaces(evidence.levy.line!)).toBe('Prélèvement 2026 : 220 337 €')
    for (const item of evidence.levy.rows) expect(item.comparison).toBeNull()
    const wrapper = render(evidence)
    expect(document.querySelectorAll('.cahier-figure-tooltip-row-comparison')).toHaveLength(0)
    wrapper.unmount()

    const aggregate = aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), true)
    for (const item of aggregate.levy.rows) expect(item.comparison).toBeNull()
    expect(aggregate.levy.line).not.toBeNull()
  })

  it('renders the shared comparison label, value and rank in the mounted tooltip', () => {
    const wrapper = render(communeEvidence('56107'))
    const comparisons = document.querySelectorAll('.cahier-figure-tooltip-row-comparison')
    expect(comparisons.length).toBeGreaterThanOrEqual(3)
    expect(comparisons[0]!.querySelector('.cahier-figure-tooltip-comparison-label')!.textContent).toBe('Groupe comparé')
    expect(spaces(comparisons[0]!.querySelector('.cahier-figure-tooltip-comparison-value')!.textContent!.trim())).toBe('67 249 €')
    expect(comparisons[0]!.querySelector('.cahier-figure-tooltip-comparison-rank')!.textContent).toBe('1er/25')
    wrapper.unmount()
  })
})
