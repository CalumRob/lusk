import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import { buildHabitatAggregateSection, buildHabitatSruSection } from '@/fiche/prototype/hlm-snapshot/section'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import { HABITAT_SRU_COPY } from '@/fiche/content/habitatPresentationCopy'
import { formatServedRank } from '@/fiche/figureGrammaire'
import snapshot from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import type { HlmCommune } from '@/fiche/prototype/hlm-snapshot/model'

/**
 * #1039 — the levy reading uses the Cahier's paired-scalar grammar: the focal
 * pair under the status badge, the comparison-group sums under the group table.
 */
const communes = snapshot as unknown as HlmCommune[]
const byCode = (code: string) => communes.find((commune) => commune.code === code)!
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
function departementPeersIncludingFocal() {
  return [...departementPeers(), { code: '35', name: '35', members: communes.filter((c) => c.dept === '35') }]
}
function realDepartementPeers() {
  return ['22', '29', '35', '56'].map((code) => ({ code, name: code, members: communes.filter((c) => c.dept === code) }))
}
function realEpciPeers() {
  const groups = new Map<string, HlmCommune[]>()
  for (const commune of communes) {
    const list = groups.get(commune.epciCode) ?? []
    list.push(commune)
    groups.set(commune.epciCode, list)
  }
  return [...groups].map(([code, members]) => ({ code, name: code, members }))
}

const render = (evidence: ReturnType<typeof communeEvidence>) => mount(CahierHabitatSruSection, { props: { evidence } })
const values = (scalars: readonly { value: string }[]) => scalars.map((scalar) => spaces(scalar.value))
const tooltipRows = (rows: readonly { label: string; value: string }[]) => rows.map((row) => ({ label: row.label, value: spaces(row.value) }))
const rankText = (scalar: { rank: { position: number; size: number; ties?: number | null } | null }) =>
  scalar.rank ? formatServedRank(scalar.rank) : null

describe('SRU levy fixture join (#1039)', () => {
  it('joins 113 subject communes, 32 payers totalling 2 671 100 €', () => {
    const subject = communes.filter((commune) => commune.levy !== null && commune.levy !== undefined)
    expect(subject).toHaveLength(113)
    expect(communes.filter((commune) => commune.levy === null)).toHaveLength(1089)
    const payers = subject.filter((commune) => (commune.levy as number) > 0)
    expect(payers).toHaveLength(32)
    expect(Math.round(payers.reduce((sum, commune) => sum + (commune.levy as number), 0))).toBe(2_671_100)
  })

  it('joins pfHab2025 (only) for exactly the 113 subjects; Cancale gross ≈ 26 236 € against a 0 € net', () => {
    const subject = communes.filter((commune) => commune.levy !== null && commune.levy !== undefined)
    const withPf = communes.filter((commune) => commune.pfHab2025 !== null && commune.pfHab2025 !== undefined)
    expect(withPf.map((commune) => commune.code).sort()).toEqual(subject.map((commune) => commune.code).sort())
    expect(communes.filter((commune) => commune.levy === null && commune.pfHab2025 === null)).toHaveLength(1089)
    expect('pfHab2024' in byCode('35049')).toBe(false)
    const cancale = byCode('35049')
    expect(cancale.pfHab2025).toBeCloseTo(954.040933, 6)
    expect(Math.round(0.25 * cancale.pfHab2025! * cancale.shortfall!)).toBe(26_236)
    expect(cancale.levy).toBe(0)
  })

  it('PF YEAR VERDICT: exercice 2025 puts 11 non-carencée payers exactly at 0.25 and none above', () => {
    // 2026 arrêtés: « potentiel fiscal par habitant … en 2025 » / « au 01/01/2025 »
    // (L. 302-7 CCH, PF year = levy year − 1). Empirically here: PF2025 gives the
    // no-deduction cluster at ratio 0.25; a wrong year would push them above it.
    const payers = communes.filter((commune) => (commune.levy ?? 0) > 0 && commune.shortfall)
      .filter((commune) => !commune.carence)
    expect(payers).toHaveLength(25)
    const ratios = payers.map((commune) => commune.levy! / (commune.pfHab2025! * commune.shortfall!))
    expect(Math.max(...ratios)).toBeLessThanOrEqual(0.2501)
    const exact = payers.filter((commune) => Math.abs(0.25 * commune.pfHab2025! * commune.shortfall! - commune.levy!) < 5)
    expect(exact.map((commune) => commune.code).sort()).toEqual(
      ['22168', '22186', '29011', '29069', '29170', '29241', '56090', '56107', '56118', '56193', '56247'].sort(),
    )
  })
})

describe('SRU levy focal paired scalars (#1039)', () => {
  it('shows net, modelled gross and shortfall for an eligible payer; ranks live on the compared net/shortfall only', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.state).toBe('subject')
    expect(values(levy.focal)).toEqual(['220 337 €', '≈ 220 342 €', '681'])
    expect(values(levy.group!.scalars)).toEqual(['805 420 €', '≈ 1 315 220 €', '5 241'])
    expect(levy.focal.map((scalar) => scalar.label)).toEqual([
      HABITAT_SRU_COPY.levy.scalarLabels.levy, HABITAT_SRU_COPY.levy.scalarLabels.gross, HABITAT_SRU_COPY.levy.scalarLabels.shortfall,
    ])
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    expect(rankText(levy.group!.scalars[0])).toBe('1er/14')
    expect(levy.group!.scalars[1]!.rank).toBeNull()
    expect(rankText(levy.group!.scalars[2])).toBe('3e/14')
    const wrapper = render(communeEvidence('56107'))
    expect(wrapper.findAll('.snapshot-levy-focal .cahier-rank')).toHaveLength(0)
    expect(wrapper.findAll('.snapshot-levy-group .cahier-rank')).toHaveLength(2)
    wrapper.unmount()
  })

  it('orders focal title, badge, focal scalars, one heading/table and compared scalars', () => {
    const wrapper = render(communeEvidence('56107'))
    const nodes = [...wrapper.get('.snapshot-status-col').element.children]
    const at = (selector: string) => nodes.findIndex((node) => (node as Element).matches(selector))
    expect(at('.snapshot-focal-title')).toBeLessThan(at('.snapshot-status-badge'))
    expect(at('.snapshot-status-badge')).toBeLessThan(at('.snapshot-levy-focal'))
    expect(at('.snapshot-levy-focal')).toBeLessThan(at('.snapshot-categories'))
    expect(at('.snapshot-categories')).toBeLessThan(at('.snapshot-levy-group'))
    const title = wrapper.get('.snapshot-focal-title')
    expect(title.classes()).toContain('snapshot-compare-title')
    expect(title.classes()).toContain('type-figure-label')
    expect(title.text()).toBe('Larmor-Plage')
    wrapper.unmount()
  })

  it('STATE: scope true + exempt false + levy 0 → 0 €, modelled gross, with a legitimate levy rank', () => {
    const nil = communeEvidence('22093').levy
    expect(nil.state).toBe('subject')
    expect(values(nil.focal)).toEqual(['0 €', '≈ 254 862 €', '1 234'])
    expect(rankText(nil.group!.scalars[0])).toBe('3e/3')
    expect(nil.group!.scalars[1]!.rank).toBeNull()
    expect(rankText(nil.group!.scalars[2])).toBe('1er/3')
  })

  it('STATE: scope false → dash / dash / dash and no rank (1 089 communes)', () => {
    const levy = communeEvidence('22001').levy
    expect(levy.state).toBe('out-of-scope')
    expect(values(levy.focal)).toEqual(['—', '—', '—'])
    expect(levy.focal[1]!.tooltip ?? null).toBeNull()
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    expect(communes.filter((commune) => commune.scope === false)).toHaveLength(1089)
  })

  it('STATE: scope true + exempt true → 0 € / dash / dash, consistent with the Exemptée badge, no rank', () => {
    const levy = communeEvidence('22203').levy
    expect(byCode('22203')).toMatchObject({ scope: true, exempt: true })
    expect(levy.state).toBe('exempt')
    expect(values(levy.focal)).toEqual(['0 €', '—', '—'])
    expect(levy.focal[1]!.tooltip ?? null).toBeNull()
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    expect(communes.filter((commune) => commune.scope === true && commune.exempt === true)).toHaveLength(7)
  })

  it('an unknown shortfall is not ranked as zero; Lécousse keeps only its levy rank', () => {
    const focal = byCode('35150')
    expect(focal).toMatchObject({ scope: true, entry: 'new_2026', shortfall: null })
    const levy = communeEvidence('35150').levy
    expect(values(levy.focal)).toEqual(['0 €', '—', '—'])
    expect(levy.focal[1]!.tooltip ?? null).toBeNull()
    expect(levy.group!.scalars[0]!.rank).toMatchObject({ position: 1, size: 2 })
    expect(levy.group!.scalars[1]!.rank).toBeNull()
    expect(levy.group!.scalars[2]!.rank).toBeNull()
  })

  it('uses the shared paired-scalar structure for the triple, stacked, tooltip only on hover/focus of the gross', async () => {
    const wrapper = render(communeEvidence('56107'))
    const pair = wrapper.get('.snapshot-levy-focal .summary-metrics--paired')
    const scalars = pair.findAll('.cahier-figure-scalar')
    expect(scalars).toHaveLength(3)
    for (const scalar of scalars) {
      expect(scalar.classes()).not.toContain('cahier-figure-scalar--inline')
      expect(scalar.get('.cahier-figure-scalar-label').classes()).toContain('type-figure-label')
    }
    expect(wrapper.get('.snapshot-levy-focal').find('button').exists()).toBe(false)
    // At rest nothing is pinned; the gross wrap is the only focusable trigger.
    expect(wrapper.get('.snapshot-levy-focal').find('[role="tooltip"]').exists()).toBe(false)
    const triggers = wrapper.findAll('.snapshot-levy-focal .snapshot-levy-brut-trigger')
    expect(triggers).toHaveLength(1)
    await triggers[0]!.trigger('focus')
    expect(wrapper.get('.snapshot-levy-focal').find('[role="tooltip"]').exists()).toBe(true)
    await triggers[0]!.trigger('blur')
    expect(wrapper.get('.snapshot-levy-focal').find('[role="tooltip"]').exists()).toBe(false)
    await triggers[0]!.trigger('mouseenter')
    expect(wrapper.get('.snapshot-levy-focal').find('[role="tooltip"]').exists()).toBe(true)
    await triggers[0]!.trigger('mouseleave')
    expect(wrapper.findAll('.snapshot-levy-focal .cahier-rank')).toHaveLength(0)
    expect(wrapper.findAll('.snapshot-levy-group .cahier-rank')).toHaveLength(2)
    wrapper.unmount()
  })

  it('brut presence by state: payer and zero-net subject carry a tooltip, exempt/out-of-scope/unknown do not', () => {
    for (const code of ['56107', '35049', '56240']) {
      const brut = communeEvidence(code).levy.focal[1]!
      expect(brut.value.startsWith('≈'), code).toBe(true)
      expect(brut.tooltip?.rows.map((row) => row.label)).toContain(HABITAT_SRU_COPY.levy.brut.rows.gross)
      expect(brut.ariaLabel).toContain('aucun rang')
    }
    for (const code of ['22203', '22001', '35150']) {
      const brut = communeEvidence(code).levy.focal[1]!
      expect(brut.value, code).toBe('—')
      expect(brut.tooltip ?? null, code).toBeNull()
    }
  })

  it('tooltip rows: partial payer shows the écart; zero net prefixes ≥ with the carryforward clause', () => {
    const sarzeau = communeEvidence('56240').levy.focal[1]!.tooltip!
    expect(tooltipRows(sarzeau.rows)).toEqual([
      { label: 'Prélèvement net', value: '129 169 €' },
      { label: 'Brut reconstitué (hors majoration)', value: '293 482 €' },
      { label: 'Écart brut − net', value: '164 313 €' },
    ])
    expect(sarzeau.subtitle).toContain('25 % du potentiel fiscal 2025 × logements manquants, reconstitué.')
    expect(sarzeau.subtitle).not.toContain('majoration')

    const cancale = communeEvidence('35049').levy.focal[1]!.tooltip!
    expect(tooltipRows(cancale.rows)[2]).toEqual({ label: 'Écart brut − net', value: '≥ 26 236 €' })
    expect(cancale.subtitle).toContain('dépenses déductibles reportées peuvent dépasser')
  })

  it('tooltip rows: carencée hides the écart and states that the net includes the majoration', () => {
    for (const [code, net, gross] of [['56251', '196 046 €', '113 984 €'], ['35299', '62 134 €', '32 752 €']] as const) {
      const tooltip = communeEvidence(code).levy.focal[1]!.tooltip!
      expect(tooltip.rows.map((row) => row.label)).toEqual(['Prélèvement net', 'Brut reconstitué (hors majoration)'])
      expect(spaces(tooltip.rows[0]!.value)).toBe(net)
      expect(spaces(tooltip.rows[1]!.value)).toBe(gross)
      expect(tooltip.subtitle).toContain('inclut la majoration')
    }
  })

  it('places ranks with the shared CahierRank component in each scalar reference slot', () => {
    const wrapper = render(communeEvidence('56107'))
    const reference = wrapper.get('.snapshot-levy-group .cahier-figure-scalar-reference')
    expect(reference.get('.cahier-rank').classes()).toContain('cahier-rank--comparison')
    expect(reference.text()).toBe('1er/14')
    expect(wrapper.find('.snapshot-status-col [role="tooltip"]').exists()).toBe(false)
    expect(wrapper.get('.snapshot-status-col').text()).not.toContain('médiane')
    wrapper.unmount()
  })

  it('uses focal theme and compared mint scalar colours plus a shared strong comparison token', () => {
    const section = readFileSync(join(process.cwd(), 'src/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'), 'utf8')
    expect(section).toContain('--color-figure-series-label: var(--cahier-theme-strong)')
    expect(section).toContain('--color-figure-series-label: var(--cahier-comparison-mint)')
    expect(section).toContain('color-value')
    expect(section).toContain('font: var(--type-figure-status-count)')
    const tokens = readFileSync(join(process.cwd(), 'src/styles/tokens.css'), 'utf8')
    // Exact values are locked in tokens.spec.ts; here only guard the dead token.
    expect(tokens).not.toContain('--type-figure-comparison-strong')
  })

  it('enlarges only the SRU status badge through the shared legend size opt-in', () => {
    const dir = join(process.cwd(), 'src/fiche/prototype')
    const wrapper = render(communeEvidence('56107'))
    expect(wrapper.get('.snapshot-status-badge').classes()).toContain('cahier-figure-legend--large')
    expect(wrapper.find('.snapshot-levy-focal .cahier-figure-legend--large').exists()).toBe(false)
    wrapper.unmount()
    const legend = readFileSync(join(dir, 'CahierFigureLegend.vue'), 'utf8')
    expect(legend).toContain("size?: 'default' | 'large'")
    const css = readFileSync(join(dir, 'cahierFigure.css'), 'utf8')
    expect(css).toContain('.cahier-figure-legend--large')
    expect(css).toContain('font: var(--type-figure-title)')
    for (const file of ['hlm-snapshot/CahierHabitatProduitsSection.vue', 'CahierAedarOverviewSection.vue', 'CahierMobiliteSection.vue']) {
      expect(readFileSync(join(dir, file), 'utf8'), file).not.toContain('size="large"')
    }
  })

  it('consumes the paired-metrics layout from the shared Cahier stylesheet, not a local copy', () => {
    const dir = join(process.cwd(), 'src/fiche/prototype')
    const shared = readFileSync(join(dir, 'cahierFigure.css'), 'utf8')
    expect(shared).toContain('.cahier--sans-grille .summary-metrics--paired')
    expect(shared).toContain('@container cahier-page (max-width: 620px)')
    expect(shared).toContain('.cahier--sans-grille .summary-metrics--paired { grid-template-columns: 1fr')
    for (const file of ['CahierAedarOverviewSection.vue', 'hlm-snapshot/CahierHabitatSruSection.vue']) {
      const scoped = readFileSync(join(dir, file), 'utf8')
        .match(/<style scoped>([\s\S]*?)<\/style>/u)?.[1] ?? ''
      expect(scoped, file).not.toContain('.summary-metrics')
    }
  })
})

describe('SRU levy comparison-group paired scalars (#1039)', () => {
  it('sums net levies, modelled grosses and shortfalls over subject group members under the group table', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.group).not.toBeNull()
    expect(values(levy.group!.scalars)).toEqual(['805 420 €', '≈ 1 315 220 €', '5 241'])
    expect(levy.group!.scalars.map((scalar) => scalar.label)).toEqual([
      HABITAT_SRU_COPY.levy.scalarLabels.levy, HABITAT_SRU_COPY.levy.scalarLabels.gross, HABITAT_SRU_COPY.levy.scalarLabels.shortfall,
    ])
    expect(tooltipRows(levy.group!.scalars[1]!.tooltip?.rows ?? [])[0]).toEqual({ label: 'Prélèvement net', value: '805 420 €' })
    const wrapper = render(communeEvidence('56107'))
    const group = wrapper.get('.snapshot-levy-group')
    // The single GROUPE COMPARÉ caption above the table covers the sums too.
    expect(group.find('.snapshot-compare-title').exists()).toBe(false)
    expect(wrapper.findAll('.snapshot-status-col .snapshot-compare-title')
      .filter((heading) => heading.text() === GROUPE_COMPARE_LABEL)).toHaveLength(1)
    expect(group.findAll('.cahier-figure-scalar')).toHaveLength(3)
    const table = wrapper.findAll('.snapshot-categories').at(-1)!
    expect(table.element.compareDocumentPosition(group.element) & 4).toBeTruthy()
    wrapper.unmount()
  })

  it('uses sums over member communes for an EPCI/département focal and its peers', () => {
    const epci = aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), false).levy
    expect(values(epci.focal)).toEqual(['62 134 €', '≈ 96 349 €', '521'])
    expect(values(epci.group!.scalars)).toEqual(['291 499 €', '≈ 1 383 127 €', '5 021'])
    // 35299 (carencée) is a member: the aggregate gross tooltip hides the écart.
    expect(epci.focal[1]!.tooltip?.subtitle).toContain('inclut la majoration')
    expect(epci.focal[1]!.tooltip?.rows.map((row) => row.label)).not.toContain('Écart brut − net')
    expect(rankText(epci.group!.scalars[0])).toBe('2e/5')
    const wrapper = render(aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), false))
    expect(wrapper.findAll('.snapshot-status-col .snapshot-compare-title')
      .filter((heading) => heading.text() === GROUPE_COMPARE_LABEL)).toHaveLength(1)
    wrapper.unmount()

    const dept = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'), departementPeers(), false).levy
    expect(values(dept.focal)).toEqual(['353 633 €', '≈ 1 479 476 €', '5 542'])
    expect(values(dept.group!.scalars)).toEqual(['2 317 467 €', '≈ 4 791 883 €', '18 742'])
    expect(rankText(dept.group!.scalars[0])).toBe('4e/4')
  })

  it('shows dashes for group sums when no compared commune is eligible, 0 € when eligible peers pay nothing', () => {
    // Allineuc 22001 and Aucaleuc 22003 have EPCI groups with no subject commune.
    for (const code of ['22001', '22003']) {
      const levy = communeEvidence(code).levy
      expect(values(levy.group!.scalars)).toEqual(['—', '—', '—'])
    }
    // Daoulas 29043 has one eligible peer with a shortfall but no payer.
    const noPayer = communeEvidence('29043').levy
    expect(values(noPayer.group!.scalars)).toEqual(['0 €', '≈ 80 990 €', '334'])
  })

  it('gates each compared sum on its own measure: known shortfalls, not just subject communes', () => {
    // Lécousse is subject but has no published shortfall: 0 € for the levy, dash for the gap.
    const onlyUnknown = [byCode('35150')]
    const levy = aggregateEvidence('epci', 'test', onlyUnknown,
      [{ code: 'test', name: 'test', members: onlyUnknown }], false).levy
    expect(values(levy.group!.scalars)).toEqual(['0 €', '—', '—'])
    expect(levy.group!.scalars[1]!.rank).toBeNull()
    expect(levy.group!.scalars[1]!.tooltip ?? null).toBeNull()
    expect(levy.group!.scalars[2]!.rank).toBeNull()
    expect(levy.group!.scalars[2]!.ariaLabel).not.toContain('Rang')
    // Daoulas's group has an eligible, measured peer that pays nothing: 0 € and a real sum.
    expect(values(communeEvidence('29043').levy.group!.scalars)).toEqual(['0 €', '≈ 80 990 €', '334'])
  })

  it('OWNER RANKS: exact strings from real fixture cohorts', () => {
    const dept = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'), realDepartementPeers(), false).levy
    const epci = aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), realEpciPeers(), false).levy
    const focal = byCode('35299')
    const commune = buildHabitatSruSection({
      territory: { type: 'commune', code: focal.code, name: focal.name }, focal,
      group: communes.filter((c) => c.epciCode === focal.epciCode),
      comparisonLabel: 'EPCI', comparisonNone: false, partialEpci: false,
    }).evidence!.levy
    const ranks = [dept, epci, commune].map((levy) => levy.group!.scalars.map((scalar) => formatServedRank(scalar.rank)))
    // Middle slot is always null: the modelled gross is never ranked.
    expect(ranks).toEqual([
      ['4e/4', null, '2e/4'],
      ['8e/15', null, '9e/15'],
      ['1er/4', null, '2e/4'],
    ])
    expect(ranks.flat().join(' ')).not.toContain('=')
  })

  it('uses the focal title instead of a redundant focal table caption on aggregates', () => {
    const wrapper = render(aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), false))
    const tables = wrapper.findAll('.snapshot-categories')
    expect(tables).toHaveLength(2)
    expect(tables[0]!.find('caption').exists()).toBe(false)
    expect(tables[1]!.get('caption').text()).toBe(GROUPE_COMPARE_LABEL)
    expect(wrapper.get('.snapshot-focal-title').text()).toBe('243500782')
    wrapper.unmount()
  })

  it('REGRESSION: a focal already in the peer group is not counted twice in the rank size', () => {
    const members = communes.filter((c) => c.dept === '35')
    const withFocal = aggregateEvidence('departement', '35', members, departementPeersIncludingFocal(), false).levy
    const withoutFocal = aggregateEvidence('departement', '35', members, departementPeers(), false).levy
    for (const levy of [withFocal, withoutFocal]) {
      expect(levy.group!.scalars[0]!.rank).toMatchObject({ size: 4, position: 4 })
      expect(levy.group!.scalars[1]!.rank).toBeNull()
      expect(levy.group!.scalars[2]!.rank).toMatchObject({ size: 4 })
      expect(formatServedRank(levy.group!.scalars[0]!.rank)).toBe('4e/4')
    }
  })

  it('REGRESSION: the commune rank denominator counts distinct communes even if the focal appears twice', () => {
    const focal = byCode('56107')
    const group = [...communes.filter((c) => c.epciCode === focal.epciCode), focal]
    const evidence = buildHabitatSruSection({
      territory: { type: 'commune', code: focal.code, name: focal.name },
      focal, group, comparisonLabel: 'EPCI', comparisonNone: false, partialEpci: false,
    }).evidence!
    expect(evidence.levy.group!.scalars[0]!.rank).toMatchObject({ position: 1, size: 14 })
    expect(evidence.levy.group!.scalars[1]!.rank).toBeNull()
    expect(evidence.levy.group!.scalars[2]!.rank).toMatchObject({ position: 3, size: 14 })
  })

  it('counts only eligible peers in the rank denominator', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.group!.scalars[0]!.rank).toMatchObject({ position: 1, size: 14, direction: 'plus-est-mieux' })
    expect(levy.group!.scalars[1]!.rank).toBeNull()
    expect(levy.group!.scalars[2]!.rank).toMatchObject({ position: 3, size: 14 })
  })

  it('hides the group block and every rank under Aucune comparaison', () => {
    const levy = communeEvidence('56107', true).levy
    expect(levy.group).toBeNull()
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    const wrapper = render(communeEvidence('56107', true))
    expect(wrapper.find('.snapshot-levy-group').exists()).toBe(false)
    expect(wrapper.find('.snapshot-levy-focal .cahier-rank').exists()).toBe(false)
    expect(wrapper.findAll('.snapshot-levy-focal .cahier-figure-scalar')).toHaveLength(3)
    wrapper.unmount()
  })
})
