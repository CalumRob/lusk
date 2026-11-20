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

const render = (evidence: ReturnType<typeof communeEvidence>) => mount(CahierHabitatSruSection, { props: { evidence } })
const values = (scalars: readonly { value: string }[]) => scalars.map((scalar) => spaces(scalar.value))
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
})

describe('SRU levy focal paired scalars (#1039)', () => {
  it('shows amount and shortfall for an eligible payer, with ranks', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.eligible).toBe(true)
    expect(values(levy.focal)).toEqual(['220 337 €', '681'])
    expect(levy.focal.map((scalar) => scalar.label)).toEqual([
      HABITAT_SRU_COPY.levy.scalarLabels.levy, HABITAT_SRU_COPY.levy.scalarLabels.shortfall,
    ])
    expect(rankText(levy.focal[0])).toBe('1er/14')
    expect(rankText(levy.focal[1])).toBe('3e/14')
  })

  it('STATE: scope true + exempt false + levy 0 → 0 € with a legitimate levy rank', () => {
    const nil = communeEvidence('22093').levy
    expect(nil.eligible).toBe(true)
    expect(values(nil.focal)).toEqual(['0 €', '1 234'])
    expect(rankText(nil.focal[0])).toBe('3e/3')
    expect(rankText(nil.focal[1])).toBe('1er/3')
  })

  it('STATE: scope false → Non éligible / em dash and no rank (1 089 communes)', () => {
    const levy = communeEvidence('22001').levy
    expect(levy.eligible).toBe(false)
    expect(values(levy.focal)).toEqual(['Non éligible', '—'])
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    expect(communes.filter((commune) => commune.scope === false)).toHaveLength(1089)
  })

  it('STATE: scope true + exempt true → 0 € / em dash, consistent with the Exemptée badge, no rank', () => {
    const levy = communeEvidence('22203').levy
    expect(byCode('22203')).toMatchObject({ scope: true, exempt: true })
    expect(levy.eligible).toBe(false)
    expect(values(levy.focal)).toEqual(['0 €', '—'])
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    expect(communes.filter((commune) => commune.scope === true && commune.exempt === true)).toHaveLength(7)
  })

  it('an unknown shortfall is not ranked as zero; Lécousse keeps only its levy rank', () => {
    const focal = byCode('35150')
    expect(focal).toMatchObject({ scope: true, entry: 'new_2026', shortfall: null })
    const levy = communeEvidence('35150').levy
    expect(values(levy.focal)).toEqual(['0 €', '—'])
    expect(levy.focal[0]!.rank).toMatchObject({ position: 1, size: 2 })
    expect(levy.focal[1]!.rank).toBeNull()
  })

  it('uses the shared paired-scalar structure, stacked, with no button or tooltip', () => {
    const wrapper = render(communeEvidence('56107'))
    const pair = wrapper.get('.snapshot-levy-focal .summary-metrics--paired')
    const scalars = pair.findAll('.cahier-figure-scalar')
    expect(scalars).toHaveLength(2)
    for (const scalar of scalars) {
      expect(scalar.classes()).not.toContain('cahier-figure-scalar--inline')
      expect(scalar.get('.cahier-figure-scalar-label').classes()).toContain('type-figure-label')
    }
    expect(wrapper.get('.snapshot-levy-focal').find('button').exists()).toBe(false)
    expect(wrapper.get('.snapshot-levy-focal').find('[role="tooltip"]').exists()).toBe(false)
    expect(wrapper.find('.snapshot-levy-trigger').exists()).toBe(false)
    expect(wrapper.findAll('.snapshot-levy-focal .cahier-rank')).toHaveLength(2)
    wrapper.unmount()
  })

  it('places ranks with the shared CahierRank component in each scalar reference slot', () => {
    const source = readFileSync(join(process.cwd(), 'src/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'), 'utf8')
    expect(source).toContain('<CahierFigureScalar')
    expect(source).toContain('<CahierRank')
    expect(source).toContain('label-role="metric"')
    expect(source).toContain('#reference')
    expect(source).not.toContain('CahierFigureTooltip')
    expect(source).not.toContain('<Teleport')
    expect(source).not.toContain('médiane')
    const wrapper = render(communeEvidence('56107'))
    expect(wrapper.get('.snapshot-levy-focal .cahier-figure-scalar-reference').text()).toBe('1er/14')
    wrapper.unmount()
  })

  it('consumes the paired-metrics layout from the shared Cahier stylesheet, not a local copy', () => {
    const dir = join(process.cwd(), 'src/fiche/prototype')
    const shared = readFileSync(join(dir, 'cahierFigure.css'), 'utf8')
    expect(shared).toContain('.summary-metrics--paired')
    expect(shared).toContain('@container cahier-page (max-width: 620px)')
    for (const file of ['CahierAedarOverviewSection.vue', 'hlm-snapshot/CahierHabitatSruSection.vue']) {
      const scoped = readFileSync(join(dir, file), 'utf8')
        .match(/<style scoped>([\s\S]*?)<\/style>/u)?.[1] ?? ''
      expect(scoped, file).not.toContain('.summary-metrics')
    }
  })
})

describe('SRU levy comparison-group paired scalars (#1039)', () => {
  it('sums levies and shortfalls over eligible group members under the group table', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.group).not.toBeNull()
    expect(values(levy.group!.scalars)).toEqual(['805 420 €', '5 241'])
    const wrapper = render(communeEvidence('56107'))
    const group = wrapper.get('.snapshot-levy-group')
    // The single GROUPE COMPARÉ caption above the table covers the sums too.
    expect(group.find('.snapshot-compare-title').exists()).toBe(false)
    expect(wrapper.findAll('.snapshot-status-col .snapshot-compare-title')
      .filter((heading) => heading.text() === GROUPE_COMPARE_LABEL)).toHaveLength(1)
    expect(group.findAll('.cahier-figure-scalar')).toHaveLength(2)
    const table = wrapper.findAll('.snapshot-categories').at(-1)!
    expect(table.element.compareDocumentPosition(group.element) & 4).toBeTruthy()
    wrapper.unmount()
  })

  it('uses sums over member communes for an EPCI/département focal and its peers', () => {
    const epci = aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), false).levy
    expect(values(epci.focal)).toEqual(['62 134 €', '521'])
    expect(values(epci.group!.scalars)).toEqual(['291 499 €', '5 021'])
    expect(rankText(epci.focal[0])).toBe('2e/5')
    const wrapper = render(aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), false))
    expect(wrapper.findAll('.snapshot-status-col .snapshot-compare-title')
      .filter((heading) => heading.text() === GROUPE_COMPARE_LABEL)).toHaveLength(1)
    wrapper.unmount()

    const dept = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'), departementPeers(), false).levy
    expect(values(dept.focal)).toEqual(['353 633 €', '5 542'])
    expect(values(dept.group!.scalars)).toEqual(['2 317 467 €', '18 742'])
    expect(rankText(dept.focal[0])).toBe('4e/4')
  })

  it('counts only eligible peers in the rank denominator', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.focal[0]!.rank).toMatchObject({ position: 1, size: 14, direction: 'plus-est-mieux' })
    expect(levy.focal[1]!.rank).toMatchObject({ position: 3, size: 14 })
  })

  it('hides the group block and every rank under Aucune comparaison', () => {
    const levy = communeEvidence('56107', true).levy
    expect(levy.group).toBeNull()
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    const wrapper = render(communeEvidence('56107', true))
    expect(wrapper.find('.snapshot-levy-group').exists()).toBe(false)
    expect(wrapper.find('.snapshot-levy-focal .cahier-rank').exists()).toBe(false)
    expect(wrapper.findAll('.snapshot-levy-focal .cahier-figure-scalar')).toHaveLength(2)
    wrapper.unmount()
  })
})
