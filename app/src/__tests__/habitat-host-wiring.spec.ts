/**
 * Host wiring of the Habitat prototype: HlmSnapshotPrototype.vue injects the real
 * CONTROLE_COMPARAISON_KEY and builds both sections from it. The Cahier page is stubbed;
 * the test reads the `content` the host hands to it, so the real comparison wiring is
 * exercised without mounting the whole page.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import HlmSnapshotPrototype from '@/fiche/prototype/hlm-snapshot/HlmSnapshotPrototype.vue'
import VarianteCahierLibre from '@/fiche/prototype/VarianteCahierLibre.vue'
import { CONTROLE_COMPARAISON_KEY } from '@/fiche/comparisonContext'
import type { ControleComparaison, MembreSelection, SelectionComparaison } from '@/fiche/comparisonContext'
import type { Payload, Territoire } from '@/payload/types'
import snapshot from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import produits from '@/fiche/prototype/hlm-snapshot/produits-data.json'

const SAINT_MALO_EPCI = '243500782'
const OTHER_EPCI = '200027027'
const SAINT_MALO = '35288'
const COMMUNE_PEER = '22002'

interface Commune { code: string; name: string; epciCode: string; dept: string }
const communes = snapshot as unknown as Commune[]
const communeRow = (code: string): Commune => communes.find((commune) => commune.code === code)!
const communesOfEpci = (epci: string) => communes.filter((commune) => commune.epciCode === epci).map((commune) => commune.code)
const communesOfDept = (dept: string) => communes.filter((commune) => commune.dept === dept).map((commune) => commune.code)

/** Product totals of the fixture: the sum of the six group counts, per commune. */
const groupsOf = (code: string): number[] => (produits.communes as Record<string, { g: number[] }>)[code]!.g
const totalOf = (codes: readonly string[]) => codes.reduce((sum, code) =>
  sum + groupsOf(code).reduce((a, b) => a + b, 0), 0)

/** Every territory the control can offer: the cohort communes, one peer commune, two EPCIs, two départements. */
const TERRITOIRES = [
  ...communesOfEpci(SAINT_MALO_EPCI).map((code) => ({ type: 'commune', territoire: code, nom: communeRow(code).name, epci: SAINT_MALO_EPCI, departement: communeRow(code).dept })),
  { type: 'commune', territoire: COMMUNE_PEER, nom: communeRow(COMMUNE_PEER).name, epci: OTHER_EPCI, departement: communeRow(COMMUNE_PEER).dept },
  { type: 'epci', territoire: SAINT_MALO_EPCI, nom: 'Saint-Malo Agglomération' },
  { type: 'epci', territoire: OTHER_EPCI, nom: 'Autre EPCI' },
  { type: 'departement', territoire: '35', nom: 'Ille-et-Vilaine' },
  { type: 'departement', territoire: '22', nom: 'Côtes-d’Armor' },
] as unknown as Territoire[]

const SAINT_MALO_TERRITORY = TERRITOIRES.find((territoire) => territoire.type === 'commune' && territoire.territoire === SAINT_MALO)!
const EPCI_TERRITORY = { type: 'epci', territoire: SAINT_MALO_EPCI, nom: 'Saint-Malo Agglomération' } as unknown as Territoire
const DEPT_TERRITORY = { type: 'departement', territoire: '35', nom: 'Ille-et-Vilaine' } as unknown as Territoire

interface Evidence {
  kind: string
  comparisonNone: boolean
  composition: { total: number; segments: { key: string; rank: { position: number; size: number } | null }[] }
  comparisonComposition: { total: number; segments: { rank: unknown }[] } | null
  firstLettings: { key: string; comparisonShare: number | null; rank: unknown }[]
}

function mountHost(options: {
  territory: Territoire
  selection: SelectionComparaison
  comparisonMembers: readonly MembreSelection[] | null | undefined
}) {
  const control = ref({
    focal: options.territory,
    territoires: TERRITOIRES,
    selection: options.selection,
    libelleActif: 'Comparaison',
    presetDefaut: 'epci',
    presets: [],
    choisir: () => {},
  } as unknown as ControleComparaison)
  return mount(HlmSnapshotPrototype, {
    props: {
      territory: options.territory,
      payload: { territoires: TERRITOIRES } as unknown as Payload,
      comparisonMembers: options.comparisonMembers,
    },
    global: {
      stubs: { VarianteCahierLibre: true },
      provide: { [CONTROLE_COMPARAISON_KEY as symbol]: control },
    },
  })
}

/** The sections the host hands to the Cahier page (one unit). */
function sectionsOf(wrapper: ReturnType<typeof mountHost>) {
  const content = wrapper.findComponent(VarianteCahierLibre).props('content') as unknown as { units: { sections: { evidence?: Evidence }[] }[] }
  return content.units[0]!.sections
}
const produitsOf = (wrapper: ReturnType<typeof mountHost>): Evidence =>
  sectionsOf(wrapper).map((section) => section.evidence).find((evidence) => evidence?.kind === 'habitat-parc-social-produits')!
const sruOf = (wrapper: ReturnType<typeof mountHost>): Evidence =>
  sectionsOf(wrapper).map((section) => section.evidence).find((evidence) => evidence?.kind !== 'habitat-parc-social-produits')!

describe('Host wiring: section 2 beside section 1 at commune, EPCI and département (#1039)', () => {
  it('a commune focal under the EPCI preset: both sections, the cohort includes the focal commune', () => {
    const wrapper = mountHost({
      territory: SAINT_MALO_TERRITORY,
      selection: { etat: 'preset', preset: 'epci' },
      comparisonMembers: [{ territory_type: 'epci', territory_id: SAINT_MALO_EPCI }],
    })
    expect(sectionsOf(wrapper)).toHaveLength(2)
    expect(sruOf(wrapper).comparisonNone).toBe(false)
    const evidence = produitsOf(wrapper)
    expect(evidence.comparisonNone).toBe(false)
    // The focal's own aggregate is the commune alone; the cohort is the EPCI's communes, the focal among them.
    expect(evidence.composition.total).toBe(totalOf([SAINT_MALO]))
    expect(evidence.comparisonComposition!.total).toBe(totalOf(communesOfEpci(SAINT_MALO_EPCI)))
    wrapper.unmount()
  })

  it('an EPCI focal with the default peers: same-level EPCIs only, the focal EPCI’s own members are its aggregate', () => {
    const wrapper = mountHost({ territory: EPCI_TERRITORY, selection: { etat: 'defaut' }, comparisonMembers: undefined })
    expect(sectionsOf(wrapper)).toHaveLength(2)
    const evidence = produitsOf(wrapper)
    // The focal aggregate: every commune of the focal EPCI, and no commune peer.
    expect(evidence.composition.total).toBe(totalOf(communesOfEpci(SAINT_MALO_EPCI)))
    // Peers: the two EPCIs (the focal EPCI included as a same-level peer). The commune COMMUNE_PEER must not enter.
    expect(evidence.comparisonComposition!.total).toBe(
      totalOf(communesOfEpci(SAINT_MALO_EPCI)) + totalOf(communesOfEpci(OTHER_EPCI)),
    )
    // Ranks read the non-focal EPCI only: focal plus one peer.
    expect(evidence.composition.segments.find((segment) => segment.key === 'plai')!.rank).toEqual({ position: expect.any(Number), size: 2, ties: null })
    wrapper.unmount()
  })

  it('« Aucune comparaison » at EPCI level hides the comparison ring, the comparison rows and every rank', () => {
    const wrapper = mountHost({ territory: EPCI_TERRITORY, selection: { etat: 'vide' }, comparisonMembers: [] })
    expect(sectionsOf(wrapper)).toHaveLength(2)
    expect(sruOf(wrapper).comparisonNone).toBe(true)
    const evidence = produitsOf(wrapper)
    expect(evidence.comparisonNone).toBe(true)
    expect(evidence.comparisonComposition).toBeNull()
    expect(evidence.composition.segments.every((segment) => segment.rank === null)).toBe(true)
    // No comparison bars and no per-bar ranks either.
    expect(evidence.firstLettings.every((row) => row.comparisonShare === null && row.rank === null)).toBe(true)
    wrapper.unmount()
  })

  it('a département focal with a département peer selection: the peer is that département only, the focal keeps its own communes', () => {
    const wrapper = mountHost({
      territory: DEPT_TERRITORY,
      selection: { etat: 'membres', membres: [{ territory_type: 'departement', territory_id: '22' }] },
      comparisonMembers: [{ territory_type: 'departement', territory_id: '22' }],
    })
    expect(sectionsOf(wrapper)).toHaveLength(2)
    const evidence = produitsOf(wrapper)
    expect(evidence.composition.total).toBe(totalOf(communesOfDept('35')))
    // Only the selected département 22 enters: the focal 35 (also in the list) and the commune peer are excluded.
    expect(evidence.comparisonComposition!.total).toBe(totalOf(communesOfDept('22')))
    wrapper.unmount()
  })

  it('« Aucune comparaison » at département level hides the comparison and the ranks in both sections', () => {
    const wrapper = mountHost({ territory: DEPT_TERRITORY, selection: { etat: 'vide' }, comparisonMembers: [] })
    expect(sectionsOf(wrapper)).toHaveLength(2)
    expect(sruOf(wrapper).comparisonNone).toBe(true)
    const evidence = produitsOf(wrapper)
    expect(evidence.comparisonNone).toBe(true)
    expect(evidence.comparisonComposition).toBeNull()
    expect(evidence.composition.segments.every((segment) => segment.rank === null)).toBe(true)
    expect(evidence.firstLettings.every((row) => row.comparisonShare === null && row.rank === null)).toBe(true)
    wrapper.unmount()
  })
})
