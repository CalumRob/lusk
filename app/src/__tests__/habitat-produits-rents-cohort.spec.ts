/**
 * Section 2 rents and cohort rules, at the three levels, against the published SDES values.
 * - Rents: each product group maps to its published bucket; the focal rent is the territory's own
 *   published value at its own level (never recomputed); the Groupe comparé rent is the published-count
 *   weighted mean of the peers, masked peers excluded; PLI and Autres have no rent row.
 * - Cohort: the focal is included in the comparison aggregate when it is a selected member (as in
 *   section 1), while ranks read the non-focal units only.
 */
import { describe, expect, it } from 'vitest'
import { buildHabitatProduitsSection, type HabitatPeerInput } from '@/fiche/prototype/hlm-snapshot/produitsSection'
import type { HabitatProduitKey } from '@/fiche/content/habitatParcSocialProduits'
import snapshot from '@/fiche/prototype/hlm-snapshot/snapshot-data.json'
import produits from '@/fiche/prototype/hlm-snapshot/produits-data.json'
import rents from '@/fiche/prototype/hlm-snapshot/produits-rents.json'

const SAINT_MALO_EPCI = '243500782'
const OTHER_EPCI = '200027027'
/** An EPCI whose PLS rent is masked (fewer than 11 dwellings): its count is 2, its rent null. */
const MASKED_EPCI = '200038990'
/** A second EPCI with a published PLS rent, to weight against. */
const THIRD_EPCI = '200039022'
const SAINT_MALO = '35288'
const COMMUNE_PEER = '22002'

type Bucket = 'plai' | 'plus_ap' | 'plus_av' | 'pls' | 'pli'
type RentRow = Record<Bucket, readonly [number | null, number]>
const RENTS = rents as unknown as { communes: Record<string, RentRow>; epci: Record<string, RentRow>; departement: Record<string, RentRow> }

interface Commune { code: string; epciCode: string; dept: string }
const communes = snapshot as unknown as Commune[]
const communesOfEpci = (epci: string) => communes.filter((commune) => commune.epciCode === epci).map((commune) => commune.code)
const communesOfDept = (dept: string) => communes.filter((commune) => commune.dept === dept).map((commune) => commune.code)
const groupsOf = (code: string): number[] => (produits.communes as Record<string, { g: number[] }>)[code]!.g
const totalOf = (codes: readonly string[]) => codes.reduce((sum, code) => sum + groupsOf(code).reduce((a, b) => a + b, 0), 0)

const peerOf = (code: string, codes: readonly string[]): HabitatPeerInput => ({ code, codes })

function epciSection(peers: readonly HabitatPeerInput[] | null, code = SAINT_MALO_EPCI) {
  return buildHabitatProduitsSection({
    territory: { type: 'epci', code, name: `EPCI ${code}` },
    focalCodes: communesOfEpci(code),
    comparisonPeers: peers,
    comparisonLabel: 'EPCI',
    comparisonNone: peers === null,
  }).evidence!
}

/** The rent of a product group, by its key, at the first section's composition. */
function rentOf(evidence: ReturnType<typeof epciSection>, key: HabitatProduitKey) {
  return evidence.composition.segments.find((segment) => segment.key === key)!.rent
}

describe('Rents at EPCI level: each product group reads its published bucket (#1039)', () => {
  it('the focal rent of every mapped group is the EPCI’s own published value, never recomputed', () => {
    const evidence = epciSection([peerOf(OTHER_EPCI, communesOfEpci(OTHER_EPCI))])
    const published = RENTS.epci[SAINT_MALO_EPCI]!
    expect(rentOf(evidence, 'plai')!.focal).toBe(published.plai[0])
    expect(rentOf(evidence, 'plus_pla_ordinaire')!.focal).toBe(published.plus_ap[0])
    expect(rentOf(evidence, 'hlm_avant_1977')!.focal).toBe(published.plus_av[0])
    expect(rentOf(evidence, 'pls')!.focal).toBe(published.pls[0])
    expect(rentOf(evidence, 'pls')!.focal).toBe(9.51)
  })

  it('PLI and Autres have no published bucket of their own: no rent row, even where the EPCI publishes a PLI rent', () => {
    const evidence = epciSection([peerOf(OTHER_EPCI, communesOfEpci(OTHER_EPCI))])
    expect(RENTS.epci[SAINT_MALO_EPCI]!.pli[0]).toBe(9.01)
    expect(rentOf(evidence, 'pli')).toBeNull()
    expect(rentOf(evidence, 'autres')).toBeNull()
  })

  it('a masked peer rent is left out of the Groupe comparé mean and out of the rank, the published peer alone sets the mean', () => {
    const evidence = epciSection([
      peerOf(OTHER_EPCI, communesOfEpci(OTHER_EPCI)),
      peerOf(MASKED_EPCI, communesOfEpci(MASKED_EPCI)),
    ])
    const masked = RENTS.epci[MASKED_EPCI]!.pls
    expect(masked[0]).toBeNull()
    const published = RENTS.epci[OTHER_EPCI]!.pls
    const rent = rentOf(evidence, 'pls')!
    // Only the published peer weighs: its own rent, not a mean diluted by the masked count.
    expect(rent.comparison).toBe(published[0])
    expect(rent.rank).toEqual({ position: 1, size: 2, ties: null })
  })

  it('the Groupe comparé rent is the published-count weighted mean of the published peers', () => {
    const a = RENTS.epci[OTHER_EPCI]!.pls
    const b = RENTS.epci[THIRD_EPCI]!.pls
    const evidence = epciSection([
      peerOf(OTHER_EPCI, communesOfEpci(OTHER_EPCI)),
      peerOf(THIRD_EPCI, communesOfEpci(THIRD_EPCI)),
    ])
    const expected = (a[0]! * a[1] + b[0]! * b[1]) / (a[1] + b[1])
    expect(rentOf(evidence, 'pls')!.comparison).toBeCloseTo(expected, 10)
    // And not the plain mean of the two peer rents.
    expect(rentOf(evidence, 'pls')!.comparison).not.toBeCloseTo((a[0]! + b[0]!) / 2, 4)
  })
})

describe('Rents at département level: the département’s own published buckets (#1039)', () => {
  it('a département focal reads its own published rents, the PLI bucket excluded', () => {
    const dept35 = RENTS.departement['35']!
    const evidence = buildHabitatProduitsSection({
      territory: { type: 'departement', code: '35', name: 'Ille-et-Vilaine' },
      focalCodes: communesOfDept('35'),
      comparisonPeers: [peerOf('22', communesOfDept('22'))],
      comparisonLabel: 'Département',
      comparisonNone: false,
    }).evidence!
    expect(rentOf(evidence, 'plai')!.focal).toBe(dept35.plai[0])
    expect(rentOf(evidence, 'hlm_avant_1977')!.focal).toBe(dept35.plus_av[0])
    expect(rentOf(evidence, 'pls')!.focal).toBe(dept35.pls[0])
    expect(dept35.pli[0]).not.toBeNull()
    expect(rentOf(evidence, 'pli')).toBeNull()
    expect(rentOf(evidence, 'autres')).toBeNull()
  })
})

describe('Focal in the cohort (#1039): included in the aggregate, excluded from the ranks', () => {
  /**
   * The rule, as section 1 has it: the comparison group is the selected members, so a focal that is a
   * selected member is part of the Groupe comparé totals, the comparison ring and the weighted rents.
   * Ranks are computed over the other same-level units only (see produitsSection.ts, ranks read `units`).
   */
  it('a peer set containing the focal sums it into the aggregate, and ranks it against the non-focal peers only', () => {
    const evidence = buildHabitatProduitsSection({
      territory: { type: 'commune', code: SAINT_MALO, name: 'Saint-Malo' },
      focalCodes: [SAINT_MALO],
      comparisonPeers: [peerOf(SAINT_MALO, [SAINT_MALO]), peerOf(COMMUNE_PEER, [COMMUNE_PEER])],
      comparisonLabel: 'EPCI',
      comparisonNone: false,
    }).evidence!
    // Aggregate: the focal and the peer, summed.
    expect(evidence.comparisonComposition!.total).toBe(totalOf([SAINT_MALO]) + totalOf([COMMUNE_PEER]))
    // Rent mean: the focal's own published count weighs in with the peer's.
    const focal = RENTS.communes[SAINT_MALO]!.plai
    const peer = RENTS.communes[COMMUNE_PEER]!.plai
    const rent = rentOf(evidence, 'plai')!
    expect(rent.comparison).toBeCloseTo((focal[0]! * focal[1] + peer[0]! * peer[1]) / (focal[1] + peer[1]), 10)
    // Rank: the focal against the one non-focal unit, so size two, not three.
    expect(rent.rank!.size).toBe(2)
    expect(evidence.composition.segments.find((segment) => segment.key === 'plai')!.rank!.size).toBe(2)
  })
})
