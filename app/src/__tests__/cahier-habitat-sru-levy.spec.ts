import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import { buildHabitatAggregateSection, buildHabitatSruSection, habitatStatusBadge } from '@/fiche/prototype/hlm-snapshot/section'
import { isNouvelEntrant, statusOf } from '@/fiche/prototype/hlm-snapshot/model'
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
    expect(communes.every((commune) => !('pfHab2024' in commune) && !('pfHab2023' in commune))).toBe(true)
    expect(communes.every((commune) => 'entryYear' in commune)).toBe(true)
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

  it('ENTRY YEAR assembly from stacked vintages: cohorts 2022–2026, Lécousse 2026, null elsewhere', () => {
    const cohorts: Record<number, string[]> = {}
    for (const commune of communes) {
      if (commune.entryYear !== null && commune.entryYear !== undefined) {
        ;(cohorts[commune.entryYear] ??= []).push(commune.code)
      }
    }
    expect(cohorts).toEqual({
      2022: ['35189'],
      2023: ['35088'],
      2024: ['35173', '35204'],
      2025: ['29151', '29199', '29207', '29254', '35266'],
      2026: ['29103', '29140', '35150'],
    })
    expect(byCode('35150').entryYear).toBe(2026)
    expect(byCode('35173').entryYear).toBe(2024)
    expect(byCode('22001').entryYear ?? null).toBeNull()
    expect(byCode('56107').entryYear ?? null).toBeNull()
    expect(communes.filter((commune) => (commune.levy ?? null) !== null && (commune.entryYear ?? null) === null)).toHaveLength(101)
    // Window at the 2026 reading (L. 302-7: first three levies exempt):
    // cohorts 2023–2026 in, 2022 out (first charged levy is 2026).
    expect(isNouvelEntrant(byCode('35088'))).toBe(true)
    expect(isNouvelEntrant(byCode('35189'))).toBe(false)
    expect(isNouvelEntrant(byCode('56107'))).toBe(false)
    expect(isNouvelEntrant(byCode('29140'))).toBe(false) // exemptée 2026-2028 wins
  })
})

describe('SRU levy focal triple scalars (#1039)', () => {
  it('ORDER: logements, net, brut — for an eligible payer; ranks live on the compared logements/net only', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.state).toBe('subject')
    expect(levy.focal.map((scalar) => scalar.label)).toEqual([
      HABITAT_SRU_COPY.levy.scalarLabels.shortfall, HABITAT_SRU_COPY.levy.scalarLabels.levy, HABITAT_SRU_COPY.levy.scalarLabels.gross,
    ])
    expect(HABITAT_SRU_COPY.levy.scalarLabels.gross).toBe('Brut 2026 reconstitué')
    expect(values(levy.focal)).toEqual(['681', '220 337 €', '≈ 220 342 €'])
    expect(values(levy.group!.scalars)).toEqual(['5 241', '805 420 €', '≈ 1 315 220 €'])
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    expect(rankText(levy.group!.scalars[0])).toBe('3e/14')
    expect(rankText(levy.group!.scalars[1])).toBe('1er/14')
    expect(levy.group!.scalars[2]!.rank).toBeNull()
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
    expect(values(nil.focal)).toEqual(['1 234', '0 €', '≈ 254 862 €'])
    expect(rankText(nil.group!.scalars[0])).toBe('1er/3')
    expect(rankText(nil.group!.scalars[1])).toBe('3e/3')
    expect(nil.group!.scalars[2]!.rank).toBeNull()
  })

  it('STATE: scope false → dash / dash / dash and no rank (1 089 communes)', () => {
    const levy = communeEvidence('22001').levy
    expect(levy.state).toBe('out-of-scope')
    expect(values(levy.focal)).toEqual(['—', '—', '—'])
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    expect(communes.filter((commune) => commune.scope === false)).toHaveLength(1089)
  })

  it('STATE: scope true + exempt true → 0 € / dash / dash, consistent with the Exemptée badge, no rank', () => {
    const levy = communeEvidence('22203').levy
    expect(byCode('22203')).toMatchObject({ scope: true, exempt: true })
    expect(levy.state).toBe('exempt')
    expect(values(levy.focal)).toEqual(['—', '0 €', '—'])
    expect(levy.focal.every((scalar) => scalar.rank === null)).toBe(true)
    expect(communes.filter((commune) => commune.scope === true && commune.exempt === true)).toHaveLength(7)
  })

  it('an unknown shortfall is not ranked as zero; Lécousse (2026 entrant) carries no levy rank either', () => {
    const focal = byCode('35150')
    expect(focal).toMatchObject({ scope: true, entry: 'new_2026', shortfall: null })
    const levy = communeEvidence('35150').levy
    expect(values(levy.focal)).toEqual(['—', '0 €', '—'])
    // Nouvel entrant: excluded from the levy rank (L. 302-7 window), and its
    // shortfall is unknown, so neither compared scalar is ranked.
    expect(levy.group!.scalars[0]!.rank).toBeNull()
    expect(levy.group!.scalars[1]!.rank).toBeNull()
    expect(levy.group!.scalars[2]!.rank).toBeNull()
  })

  it('uses the shared triple grid side by side, with NO tooltip or trigger on any levy scalar', async () => {
    const wrapper = render(communeEvidence('56107'))
    for (const select of ['.snapshot-levy-focal .summary-metrics--triple', '.snapshot-levy-group .summary-metrics--triple']) {
      expect(wrapper.get(select).classes()).toContain('summary-metrics--paired')
    }
    const pair = wrapper.get('.snapshot-levy-focal .summary-metrics--triple')
    const scalars = pair.findAll('.cahier-figure-scalar')
    expect(scalars).toHaveLength(3)
    for (const scalar of scalars) {
      expect(scalar.classes()).not.toContain('cahier-figure-scalar--inline')
      expect(scalar.get('.cahier-figure-scalar-label').classes()).toContain('type-figure-label')
    }
    expect(wrapper.get('.snapshot-levy-focal').find('button').exists()).toBe(false)
    expect(wrapper.findAll('.snapshot-levy-focal [tabindex], .snapshot-levy-group [tabindex]')).toHaveLength(0)
    expect(wrapper.find('.snapshot-levy-brut-trigger').exists()).toBe(false)
    const brut = scalars[2]!
    await brut.trigger('mouseenter')
    await brut.trigger('focus')
    expect(wrapper.findAll('[role="tooltip"]')).toHaveLength(0)
    expect(wrapper.findAll('.snapshot-levy-focal .cahier-rank')).toHaveLength(0)
    expect(wrapper.findAll('.snapshot-levy-group .cahier-rank')).toHaveLength(2)
    wrapper.unmount()
    const section = readFileSync(join(process.cwd(), 'src/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'), 'utf8')
    expect(section).not.toContain('CahierFigureTooltip')
    expect(section).not.toContain('snapshot-levy-brut')
  })

  // Source scan only: happy-dom cannot lay out the container grid, so the
  // rendered three-abreast/stacked behaviour is measured by
  // scripts/verify-hlm-snapshot.mjs (390px cols + boxes) and browser checks.
  // Here we only pin the rule's existence and its cascade order after --paired.
  it('shared triple grid (source scan): three columns declared after paired, stacked fallback at 620px', () => {
    const shared = readFileSync(join(process.cwd(), 'src/fiche/prototype/cahierFigure.css'), 'utf8')
    expect(shared).toContain('.cahier--sans-grille .summary-metrics--triple')
    expect(shared).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))')
    expect(shared).toContain('.cahier--sans-grille .summary-metrics--triple { grid-template-columns: 1fr; gap: var(--space-6); }')
    expect(shared.indexOf('.summary-metrics--triple {')).toBeGreaterThan(shared.indexOf('.summary-metrics--paired {'))
  })

  it('brut presence by state: subject payer and zero-net subject carry ≈, exempt/out-of-scope/unknown carry a dash', () => {
    for (const code of ['56107', '35049', '56240']) {
      const brut = communeEvidence(code).levy.focal[2]!
      expect(brut.value.startsWith('≈'), code).toBe(true)
      expect(brut.value).not.toContain('–')
      expect(brut.ariaLabel).toContain('25 % du potentiel fiscal 2025 × logements manquants')
      expect(brut.ariaLabel).toContain('aucun rang')
      expect('tooltip' in brut).toBe(false)
    }
    for (const code of ['22203', '22001', '35150']) {
      const brut = communeEvidence(code).levy.focal[2]!
      expect(brut.value, code).toBe('—')
    }
    expect(values(communeEvidence('35049').levy.focal)).toEqual(['110', '0 €', '≈ 26 236 €'])
    expect(values(communeEvidence('56240').levy.focal)).toEqual(['982', '129 169 €', '≈ 293 482 €'])
  })

  it('CARENCÉE RANGE: lower = max(base, net) member-wise, upper = 5 × base (L. 302-9-1), aria explains', () => {
    // 35299: base ≈ 32 753 € < net 62 134 € → lower bound is the net; upper 5 × base.
    const meloir = communeEvidence('35299').levy
    expect(values(meloir.focal)).toEqual(['183', '62 134 €', '≈ 62 134 – 163 759 €'])
    expect(meloir.focal[2]!.ariaLabel).toContain('majoration de carence comprise')
    expect(meloir.focal[2]!.ariaLabel).toContain('cinq fois le brut de base')
    expect(meloir.focal[2]!.ariaLabel).toContain('dépenses réelles de fonctionnement n’est pas appliqué')
    expect(meloir.focal[2]!.ariaLabel).toContain('25 % du potentiel fiscal 2025')
    // Compared block of the same commune: same member-wise range over its EPCI.
    expect(values(meloir.group!.scalars)).toEqual(['521', '62 134 €', '≈ 125 732 – 227 356 €'])

    const theix = communeEvidence('56251').levy
    expect(values(theix.focal)).toEqual(['425', '196 046 €', '≈ 196 046 – 569 920 €'])
  })

  it('NOUVEL ENTRANT badge: window cohorts read « Nouvel entrant » with objectif, others unchanged', () => {
    const lecousse = communeEvidence('35150')
    expect(lecousse.status).toBe('entrant')
    expect(lecousse.statusLabel).toBe('Nouvel entrant')
    expect(habitatStatusBadge(lecousse)).toBe('Objectif : 20 % — Nouvel entrant')

    const melesse = communeEvidence('35173')
    expect(melesse.status).toBe('entrant')
    expect(habitatStatusBadge(melesse)).toBe('Objectif : 25 % — Nouvel entrant')
    const wrapper = render(melesse)
    expect(wrapper.get('.snapshot-status-badge').text()).toContain('Nouvel entrant')
    wrapper.unmount()

    // 2022 cohort: window closed (first charged levy is 2026) → Déficitaire as before.
    expect(byCode('35189')).toMatchObject({ deficit: true })
    expect(communeEvidence('35189').status).toBe('deficit')
    // Exemptée wins over entrant: Loperhet entered in 2026 but is exemptée 2026-2028.
    expect(communeEvidence('29140').status).toBe('exempt')
    // Out-of-scope and existing subjects unchanged.
    expect(communeEvidence('22001').status).toBe('outside')
    expect(communeEvidence('56107').status).toBe('deficit')
    expect(communeEvidence('22203').status).toBe('exempt')
  })

  it('NOUVEL ENTRANT scalars/ranks: net 0 € with exemption aria, no levy rank, shortfall rank kept', () => {
    const melesse = communeEvidence('35173').levy
    expect(values(melesse.focal)).toEqual(['264', '0 €', '≈ 51 241 €'])
    expect(melesse.focal[1]!.ariaLabel).toContain('1er janvier 2024')
    expect(melesse.focal[1]!.ariaLabel).toContain('exonération du prélèvement pendant les trois premiers exercices')
    expect(melesse.focal[1]!.ariaLabel).toContain('reste soumise au rattrapage triennal')
    expect(melesse.group!.scalars[1]!.rank).toBeNull()
    // Shortfall rank is kept in principle, but Melesse is its EPCI's only
    // subject commune, so no rank exists (needs ≥ 2 values).
    expect(melesse.group!.scalars[0]!.rank).toBeNull()

    const landerneau = communeEvidence('29103').levy
    expect(values(landerneau.focal)).toEqual(['334', '0 €', '≈ 80 990 €'])
    expect(landerneau.group!.scalars[1]!.rank).toBeNull()
    expect(landerneau.group!.scalars[0]!.rank).toBeNull() // sole non-exempt subject with Landerneau

    // Anomaly kept honest: Plouigneau (cohort 2025) is charged 12 882 € in the
    // published 2026 file despite the window — the scalar shows the charged
    // amount, the badge/aria state the exemption, and it still leaves the levy rank.
    const plouigneau = communeEvidence('29199').levy
    expect(communeEvidence('29199').statusLabel).toBe('Nouvel entrant')
    expect(values(plouigneau.focal)).toEqual(['149', '12 882 €', '≈ 29 598 €'])
    expect(plouigneau.group!.scalars[1]!.rank).toBeNull()
    expect(plouigneau.group!.scalars[0]!.rank).not.toBeNull()
    // Its aria must not assert exemption over the published charge.
    expect(spaces(plouigneau.focal[1]!.ariaLabel)).toContain('un prélèvement de 12 882 € est publié pour 2026 malgré la fenêtre d’exonération')
    expect(plouigneau.focal[1]!.ariaLabel).not.toContain('exonération du prélèvement pendant les trois premiers exercices (art. L. 302-7 CCH) ;')
  })

  it('PARTIAL AGGREGATES: excluded unknown-shortfall members are disclosed, never a silent total or ≈ 0 €', () => {
    const dept = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'), departementPeers(), false).levy
    // 40 of 41 subject members computable; Lécousse (unknown shortfall) excluded.
    expect(dept.focal[2]!.ariaLabel).toContain('Brut calculé sur 40 commune(s) soumise(s), 1 sans inventaire exclue(s)')
    expect(dept.focal[0]!.ariaLabel).toContain('Logements manquants calculés sur 40 commune(s) soumise(s), 1 sans inventaire exclue(s)')
    expect(values(dept.focal)).toEqual(['5 542', '353 633 €', '≈ 1 611 576 – 3 097 007 €'])

    // Fougères agglo: one computable gross of 0 € + Lécousse excluded → dash, not ≈ 0 €.
    const fougeres = aggregateEvidence('epci', '200072452', communes.filter((c) => c.epciCode === '200072452'), [], true).levy
    expect(fougeres.focal[2]!.value).toBe('—')
    // Entrant-members aria note (all entrant members at 0 € here).
    expect(fougeres.focal[1]!.ariaLabel).toContain('Au moins une commune membre est nouvellement soumise au dispositif SRU et exonérée du prélèvement')
  })

  it('RANGE CLAMP: a net above the legal cap clamps the lower bound to the upper bound', () => {
    const synthetic = { ...byCode('35299'), levy: 999_999 }
    const evidence = buildHabitatAggregateSection({
      territory: { type: 'epci', code: 'test', name: 'Test' },
      members: [synthetic], peers: [], comparisonLabel: null, comparisonNone: true, partialEpci: false,
    }).evidence!
    expect(values(evidence.levy.focal)).toEqual(['183', '999 999 €', '≈ 163 759 – 163 759 €'])
  })

  it('RANK BASIS = DISPLAYED: dept 29 ranks on its full displayed 511 227 € (incl. Plouigneau charged)', () => {
    const dept29 = aggregateEvidence('departement', '29', communes.filter((c) => c.dept === '29'),
      ['22', '35', '56'].map((code) => ({ code, name: code, members: communes.filter((c) => c.dept === code) })), false).levy
    expect(values(dept29.focal)).toEqual(['3 587', '511 227 €', '≈ 1 014 337 €'])
    expect(rankText(dept29.group!.scalars[1])).toBe('2e/4')
  })

  it('statusOf precedence: exempt and carence win, then entrant over deficit/met (no window carencée in fixture)', () => {
    expect(statusOf(byCode('35173'))).toBe('entrant') // deficit underneath
    expect(statusOf(byCode('29151'))).toBe('entrant') // met underneath (Morlaix)
    expect(statusOf(byCode('35150'))).toBe('entrant')
    expect(statusOf(byCode('29140'))).toBe('exempt') // exemptée wins over entrant
    expect(statusOf({ ...byCode('35173'), carence: true })).toBe('carence')
    expect(statusOf(byCode('22001'))).toBe('outside')
    expect(statusOf(byCode('35189'))).toBe('deficit') // 2022 cohort: window closed
    expect(communes.some((commune) => isNouvelEntrant(commune) && commune.carence === true)).toBe(false)
  })

  it('tables: Nouveaux entrants is its own 7th category in compared and focal member tables', () => {
    const melesse = communeEvidence('35173')
    expect(melesse.categories.map((category) => category.key)).toEqual([
      'met', 'deficit', 'carence', 'exempt', 'entrant', 'near', 'outside',
    ])
    expect(melesse.categories.find((category) => category.key === 'entrant')!.count).toBe(1)
    expect(melesse.categories.find((category) => category.key === 'deficit')!.count).toBe(0)

    // Aggregate focal table (member communes): Fougères agglo holds Lécousse.
    const epci = aggregateEvidence('epci', '200072452', communes.filter((c) => c.epciCode === '200072452'), [], true)
    expect(epci.memberStatuses?.find((category) => category.key === 'entrant')!.count).toBe(1)
    // Compared table for département 35: the five Finistère window entrants.
    const dept = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'), departementPeers(), false)
    expect(dept.categories.find((category) => category.key === 'entrant')!.count).toBe(5)
    // Bretagne-wide compared construction (focal département included): all 10.
    const bretagne = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'), realDepartementPeers(), false)
    expect(bretagne.categories.find((category) => category.key === 'entrant')!.count).toBe(10)
    const wrapper = render(communeEvidence('35173'))
    expect(wrapper.findAll('.snapshot-categories th').map((header) => header.attributes('data-category')))
      .toContain('entrant')
    expect(wrapper.get('.snapshot-categories').text()).toContain('Nouveaux entrants')
    wrapper.unmount()
  })

  it('cloud: entrant points render with the entrant fill, legend names « Nouvel entrant »', () => {
    const evidence = communeEvidence('35173')
    const focalPoint = evidence.points.find((point) => point.isFocal)!
    expect(focalPoint).toMatchObject({ status: 'entrant', statusLabel: 'Nouvel entrant' })
    const wrapper = render(evidence)
    expect(wrapper.get('.snapshot-cloud .cahier-figure-legend').text()).toContain('Nouvel entrant')
    // Rendered fill on an actual scatter point (not merely the token defined
    // in the section stylesheet), and the token is distinct from outside.
    const fills = wrapper.findAll('.cahier-scatter-points circle')
      .map((circle) => `${circle.attributes('fill') ?? ''} ${circle.attributes('style') ?? ''}`)
    expect(fills.some((fill) => fill.includes('var(--hlm-status-entrant)'))).toBe(true)
    const section = readFileSync(join(process.cwd(), 'src/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'), 'utf8')
    expect(section).toContain('--hlm-status-entrant: var(--theme-habitat-strong)')
    expect(section).toContain('--hlm-status-outside: var(--editorial-muted)')
    wrapper.unmount()
  })

  it('RESIDUAL FALLBACK: inventory-missing subject outside the window is hidden, never « Nouvel entrant »', () => {
    const synthetic = {
      ...byCode('56107'), inventory: null, legalRate: null, deficit: false, entryYear: null, shortfall: null,
    }
    expect(statusOf(synthetic)).toBe('no-inventory')
    const evidence = buildHabitatSruSection({
      territory: { type: 'commune', code: synthetic.code, name: synthetic.name },
      focal: synthetic, group: [synthetic], comparisonLabel: 'EPCI', comparisonNone: false, partialEpci: false,
    }).evidence!
    expect(evidence.status).toBe('no-inventory')
    expect(evidence.categories.find((category) => category.key === 'entrant')!.count).toBe(0)
    const wrapper = render(evidence)
    expect(wrapper.find('.snapshot-status-badge').exists()).toBe(false)
    expect(wrapper.get('.snapshot-cloud').text()).not.toContain('Nouvel entrant')
    wrapper.unmount()
    // No current fixture commune lands on the residual fallback.
    expect(communes.some((commune) => statusOf(commune) === 'no-inventory')).toBe(false)
  })

  it('OBJECTIF pointer: drawn on BOTH bases whenever a legal target exists, absent without one', () => {
    const lecousse = communeEvidence('35150')
    // Résidences-principales (actual, RPLS fallback) AND virtual bases.
    expect(lecousse.metrics.map((metric) => metric.objectiveVisible)).toEqual([true, true])
    const wrapper = render(lecousse)
    expect(wrapper.get('.snapshot-bars').text()).toContain('Objectif 20,0 %')
    // Exact: 2 bases × (focal + reference tracks), each dashed at 20 %.
    const markers = wrapper.findAll('.snapshot-bars .snapshot-objective')
    expect(markers).toHaveLength(4)
    for (const marker of markers) expect(marker.attributes('style')).toContain('left: 20%')
    wrapper.unmount()

    const horsChamp = communeEvidence('22001')
    expect(horsChamp.metrics.map((metric) => metric.objectiveVisible)).toEqual([false, false])
    const wrapper2 = render(horsChamp)
    expect(wrapper2.get('.snapshot-bars').text()).not.toContain('Objectif')
    wrapper2.unmount()
  })

  it('places ranks with the shared CahierRank component in each scalar reference slot', () => {
    const wrapper = render(communeEvidence('56107'))
    const references = wrapper.findAll('.snapshot-levy-group .cahier-figure-scalar-reference')
    expect(references).toHaveLength(2)
    expect(references[0]!.get('.cahier-rank').classes()).toContain('cahier-rank--comparison')
    expect(references[0]!.text()).toBe('3e/14')
    expect(references[1]!.text()).toBe('1er/14')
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

describe('SRU levy comparison-group triple scalars (#1039)', () => {
  it('sums shortfalls, net levies and modelled grosses over subject group members under the group table', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.group).not.toBeNull()
    expect(values(levy.group!.scalars)).toEqual(['5 241', '805 420 €', '≈ 1 315 220 €'])
    expect(levy.group!.scalars.map((scalar) => scalar.label)).toEqual(levy.focal.map((scalar) => scalar.label))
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
    // Carencée member 35299 drives the member-wise range (lower Σ max(base, net)).
    expect(values(epci.focal)).toEqual(['521', '62 134 €', '≈ 125 732 – 227 356 €'])
    expect(values(epci.group!.scalars)).toEqual(['5 021', '291 499 €', '≈ 1 485 845 – 2 869 651 €'])
    expect(epci.focal[2]!.ariaLabel).toContain('majoration de carence comprise')
    // One dept-35 peer EPCI (243500667) has only a nouvel entrant as subject:
    // it leaves the levy-rank denominator (5 → 4), position unchanged.
    expect(rankText(epci.group!.scalars[1])).toBe('2e/4')
    const wrapper = render(aggregateEvidence('epci', '243500782', communes.filter((c) => c.epciCode === '243500782'), epciPeers(), false))
    expect(wrapper.findAll('.snapshot-status-col .snapshot-compare-title')
      .filter((heading) => heading.text() === GROUPE_COMPARE_LABEL)).toHaveLength(1)
    wrapper.unmount()

    const dept = aggregateEvidence('departement', '35', communes.filter((c) => c.dept === '35'), departementPeers(), false).levy
    expect(values(dept.focal)).toEqual(['5 542', '353 633 €', '≈ 1 611 576 – 3 097 007 €'])
    expect(values(dept.group!.scalars)).toEqual(['18 742', '2 317 467 €', '≈ 4 974 368 – 6 176 046 €'])
    expect(rankText(dept.group!.scalars[1])).toBe('4e/4')
  })

  it('shows dashes for group sums when no compared commune is eligible, 0 € when eligible peers pay nothing', () => {
    // Allineuc 22001 and Aucaleuc 22003 have EPCI groups with no subject commune.
    for (const code of ['22001', '22003']) {
      const levy = communeEvidence(code).levy
      expect(values(levy.group!.scalars)).toEqual(['—', '—', '—'])
    }
    // Daoulas 29043 has one eligible peer with a shortfall but no payer.
    const noPayer = communeEvidence('29043').levy
    expect(values(noPayer.group!.scalars)).toEqual(['334', '0 €', '≈ 80 990 €'])
  })

  it('gates each compared sum on its own measure: known shortfalls, not just subject communes', () => {
    // Lécousse is subject but has no published shortfall: 0 € for the levy, dash for the gap.
    const onlyUnknown = [byCode('35150')]
    const levy = aggregateEvidence('epci', 'test', onlyUnknown,
      [{ code: 'test', name: 'test', members: onlyUnknown }], false).levy
    expect(values(levy.group!.scalars)).toEqual(['—', '0 €', '—'])
    expect(levy.group!.scalars[0]!.rank).toBeNull()
    expect(levy.group!.scalars[2]!.rank).toBeNull()
    expect(levy.group!.scalars[0]!.ariaLabel).not.toContain('Rang')
    // Daoulas's group has an eligible, measured peer that pays nothing: 0 € and a real sum.
    expect(values(communeEvidence('29043').levy.group!.scalars)).toEqual(['334', '0 €', '≈ 80 990 €'])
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
    // Order is [logements, net, brut]; the brut slot is always null (never ranked).
    // EPCI levy-rank size drops 15 → 12: three all-entrant EPCIs leave the
    // denominator (242900801, 242900835, 243500667); positions unchanged.
    expect(ranks).toEqual([
      ['2e/4', '4e/4', null],
      ['9e/15', '8e/12', null],
      ['2e/4', '1er/4', null],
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
      expect(levy.group!.scalars[0]!.rank).toMatchObject({ size: 4 })
      expect(levy.group!.scalars[1]!.rank).toMatchObject({ size: 4, position: 4 })
      expect(levy.group!.scalars[2]!.rank).toBeNull()
      expect(formatServedRank(levy.group!.scalars[1]!.rank)).toBe('4e/4')
    }
  })

  it('REGRESSION: the commune rank denominator counts distinct communes even if the focal appears twice', () => {
    const focal = byCode('56107')
    const group = [...communes.filter((c) => c.epciCode === focal.epciCode), focal]
    const evidence = buildHabitatSruSection({
      territory: { type: 'commune', code: focal.code, name: focal.name },
      focal, group, comparisonLabel: 'EPCI', comparisonNone: false, partialEpci: false,
    }).evidence!
    expect(evidence.levy.group!.scalars[0]!.rank).toMatchObject({ position: 3, size: 14 })
    expect(evidence.levy.group!.scalars[1]!.rank).toMatchObject({ position: 1, size: 14 })
    expect(evidence.levy.group!.scalars[2]!.rank).toBeNull()
  })

  it('counts only eligible peers in the rank denominator', () => {
    const levy = communeEvidence('56107').levy
    expect(levy.group!.scalars[0]!.rank).toMatchObject({ position: 3, size: 14 })
    expect(levy.group!.scalars[1]!.rank).toMatchObject({ position: 1, size: 14, direction: 'plus-est-mieux' })
    expect(levy.group!.scalars[2]!.rank).toBeNull()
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
