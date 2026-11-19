import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import CahierHabitatProduitsSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatProduitsSection.vue'
import { buildHabitatAggregateSection, buildHabitatSruSection } from '@/fiche/prototype/hlm-snapshot/section'
import { buildHabitatProduitsSection } from '@/fiche/prototype/hlm-snapshot/produitsSection'
import { HABITAT_PRODUITS_COPY, HABITAT_SRU_COPY } from '@/fiche/content/habitatPresentationCopy'
import communesFixture from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import type { HlmCommune } from '@/fiche/prototype/hlm-snapshot/model'

/**
 * Fixed Habitat copy (#1039): the same section and figure titles for a commune,
 * an EPCI and a département, with comparison on or off, and in both cloud views.
 */
const communes = communesFixture as unknown as HlmCommune[]
const SAINT_MALO = '35288'
const EPCI = '243500782'
const DEPARTEMENT = '35'
const members = (type: 'epci' | 'departement', code: string) =>
  communes.filter((commune) => (type === 'epci' ? commune.epciCode : commune.dept) === code)

type Level = { name: string; type: 'commune' | 'epci' | 'departement'; code: string }
const LEVELS: readonly Level[] = [
  { name: 'commune', type: 'commune', code: SAINT_MALO },
  { name: 'epci', type: 'epci', code: EPCI },
  { name: 'département', type: 'departement', code: DEPARTEMENT },
]

function sruEvidence(level: Level, comparisonNone: boolean) {
  const comparison = { comparisonLabel: comparisonNone ? null : 'EPCI', comparisonNone, partialEpci: false }
  if (level.type === 'commune') {
    const focal = communes.find((commune) => commune.code === level.code)!
    const group = communes.filter((commune) => commune.epciCode === focal.epciCode).slice(0, 12)
    return buildHabitatSruSection({ ...comparison, territory: { type: 'commune', code: level.code, name: focal.name }, focal, group })
  }
  const peerDept = level.type === 'departement' ? '22' : '29'
  return buildHabitatAggregateSection({
    ...comparison,
    territory: { type: level.type, code: level.code, name: level.name },
    members: members(level.type, level.code),
    peers: [{ code: peerDept, name: `Dép. ${peerDept}`, members: communes.filter((commune) => commune.dept === peerDept) }],
  })
}

function produitsEvidence(level: Level, comparisonNone: boolean) {
  const focalCodes = level.type === 'commune' ? [level.code] : members(level.type, level.code).map((commune) => commune.code)
  return buildHabitatProduitsSection({
    territory: { type: level.type, code: level.code, name: level.name },
    focalCodes,
    comparisonPeers: comparisonNone ? null : [{ code: '22002', codes: ['22002'] }],
    comparisonLabel: comparisonNone ? null : 'EPCI',
    comparisonNone,
  })
}

describe('Habitat section titles are fixed across levels, cloud views and comparison (#1039)', () => {
  it('the copy lives in one content module with the owner wording', () => {
    expect(HABITAT_SRU_COPY).toEqual({
      sectionTitle: 'Vingt pour cent de quoi ?',
      figures: {
        status: 'Face à la loi SRU',
        bars: 'Deux bases, un même parc',
        cloud: 'Le parc social, territoire par territoire',
      },
    })
    expect(HABITAT_PRODUITS_COPY).toEqual({
      sectionTitle: 'Plus ou moins social',
      figures: {
        composition: 'Le parc par financement',
        stock: 'Le parc depuis 2012',
        firstLettings: 'Les nouveaux logements, plus ou moins sociaux',
      },
      firstLettingsAxisTitles: { x: 'Mis en location en 2015–2024', y: 'Part (%)' },
      prose: [
        'Un logement social n’est pas l’autre. Selon son financement (HLM d’avant 1977, PLAI, PLUS ou PLS), il se loue plus ou moins cher et vise des ménages plus ou moins modestes.',
        'Voici de quoi le parc est fait, comment il a évolué depuis 2012, et ce qui y est entré depuis 2015. Seuls comptent les logements encore au parc en 2025 : ce n’est pas la production de chaque année.',
      ],
    })
  })

  for (const level of LEVELS) {
    for (const comparisonNone of [false, true]) {
      const state = `${level.name}, ${comparisonNone ? 'sans comparaison' : 'avec comparaison'}`

      it(`section 1 (${state}): section label and the three figure titles are the fixed copy`, () => {
        const evidence = sruEvidence(level, comparisonNone)
        expect(evidence.label).toBe(HABITAT_SRU_COPY.sectionTitle)
        expect(evidence.evidence!.figureTitles).toEqual(HABITAT_SRU_COPY.figures)
        const wrapper = mount(CahierHabitatSruSection, { props: { evidence: evidence.evidence! } })
        expect(wrapper.get('.snapshot-status-col > figcaption').text()).toBe(HABITAT_SRU_COPY.figures.status)
        expect(wrapper.get('.snapshot-bars > figcaption').text()).toBe(HABITAT_SRU_COPY.figures.bars)
        expect(wrapper.get('.snapshot-cloud > figcaption').text()).toBe(HABITAT_SRU_COPY.figures.cloud)
        wrapper.unmount()
      })

      it(`section 2 (${state}): section label and the three figure titles are the fixed copy`, () => {
        const evidence = produitsEvidence(level, comparisonNone)
        expect(evidence.label).toBe(HABITAT_PRODUITS_COPY.sectionTitle)
        expect(evidence.evidence!.figureTitles).toEqual(HABITAT_PRODUITS_COPY.figures)
        const wrapper = mount(CahierHabitatProduitsSection, { props: { evidence: evidence.evidence! } })
        expect(wrapper.get('.produits-donut-cell > .cahier-figure-title').text()).toBe(HABITAT_PRODUITS_COPY.figures.composition)
        expect(wrapper.get('.produits-stock figcaption').text()).toBe(HABITAT_PRODUITS_COPY.figures.stock)
        expect(wrapper.get('.produits-flux-cell > .cahier-figure-title').text()).toBe(HABITAT_PRODUITS_COPY.figures.firstLettings)
        wrapper.unmount()
      })
    }
  }

  it('the cloud keeps its fixed title in both views of an aggregate (members and comparison group)', async () => {
    for (const level of LEVELS.slice(1)) {
      const wrapper = mount(CahierHabitatSruSection, { props: { evidence: sruEvidence(level, false).evidence! } })
      const views = wrapper.findAll('.snapshot-cloud-views button')
      expect(views.length).toBeGreaterThanOrEqual(2)
      for (const view of views) {
        if (view.attributes('disabled') === undefined) await view.trigger('click')
        expect(wrapper.get('.snapshot-cloud > figcaption').text()).toBe(HABITAT_SRU_COPY.figures.cloud)
      }
      wrapper.unmount()
    }
  })
})
