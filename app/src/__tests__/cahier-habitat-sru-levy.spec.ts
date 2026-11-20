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

function communeEvidence(code: string) {
  const focal = byCode(code)
  return buildHabitatSruSection({
    territory: { type: 'commune', code, name: focal.name },
    focal,
    group: communes.filter((commune) => commune.epciCode === focal.epciCode).slice(0, 12),
    comparisonLabel: 'EPCI',
    comparisonNone: false,
    partialEpci: false,
  }).evidence!
}

function aggregateEvidence(type: 'epci' | 'departement', code: string, members: readonly HlmCommune[]) {
  return buildHabitatAggregateSection({
    territory: { type, code, name: code },
    members,
    peers: [],
    comparisonLabel: null,
    comparisonNone: true,
    partialEpci: false,
  }).evidence!
}

function render(evidence: ReturnType<typeof communeEvidence>) {
  return mount(CahierHabitatSruSection, { props: { evidence } })
}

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

describe('SRU levy line under the status figure (#1039)', () => {
  it('shows the formatted amount for a payer commune', () => {
    const evidence = communeEvidence('56107')
    expect(spaces(evidence.levy.line!)).toBe('Prélèvement 2026 : 220 337 €')
    const wrapper = render(evidence)
    expect(spaces(wrapper.get('.snapshot-levy-line').text())).toBe('Prélèvement 2026 : 220 337 €?')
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

  it('exposes the shortfall and the per-missing-dwelling ratio as labelled tooltip rows', () => {
    const wrapper = render(communeEvidence('56107'))
    expect(tooltipRows(wrapper)).toEqual([
      { label: 'Logements manquants', value: '681' },
      { label: 'Prélèvement par logement manquant', value: '324 €' },
    ])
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
    const rows = tooltipRows(wrapper)
    expect(rows[0]!.label).toContain('somme des communes')
    expect(wrapper.get('.snapshot-levy-tooltip').text()).toContain('base fiscale')
    wrapper.unmount()
  })
})
