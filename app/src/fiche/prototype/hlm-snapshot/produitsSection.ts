/**
 * THROWAWAY #1039 — factual projection for section 2. Counts come from the
 * compact commune fixture; renderers never derive groups, shares, indices or
 * ranks. Ranks are the focal value's position among the same-level peers
 * (the focal excluded), largest value first, as the served rank of section 1.
 */
import type {
  HabitatCompositionEvidence,
  HabitatEntryKindEvidence,
  HabitatEntryKindKey,
  HabitatFirstLettingEvidence,
  HabitatParcProduitsSection,
  HabitatProduitKey,
  HabitatRentEvidence,
  HabitatStockPointEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import { HABITAT_PRODUITS_COPY } from '@/fiche/content/habitatPresentationCopy'
import type { ContentSource, TextBlock } from '@/fiche/content/themeContent'
import type { ComparisonRank } from '@/fiche/content/territoryFacts'
import { text } from '@/fiche/content/themeContent'
import fixture from './produits-data.json'
import rentsFixture from './produits-rents.json'
import { PRODUIT_COLORS } from './produitsColors'

const GROUPS = fixture.meta.groups as readonly HabitatProduitKey[]
const COMPOSITION_ORDER: readonly HabitatProduitKey[] = [
  'hlm_avant_1977', 'plai', 'plus_pla_ordinaire', 'pls', 'pli', 'autres',
]
const YEARS = fixture.meta.years as readonly number[]

export const PRODUIT_LABELS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'PLAI',
  hlm_avant_1977: 'HLM avant 1977',
  plus_pla_ordinaire: 'PLUS & PLA ordinaire',
  pls: 'PLS',
  pli: 'PLI',
  autres: 'Autres',
}
/** Composition's own short axis labels. */
export const AXIS_PRODUIT_LABELS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'PLAI',
  hlm_avant_1977: 'Avant 1977',
  plus_pla_ordinaire: 'PLUS',
  pls: 'PLS',
  pli: 'PLI',
  autres: 'Autres',
}

const VINTAGES: readonly { label: string; url: string }[] = [
  { label: '2012–2018', url: 'https://www.statistiques.developpement-durable.gouv.fr/media/2278/download?inline' },
  ...([
    [2019, '3404'], [2020, '4096'], [2021, '4997'], [2022, '6006'],
    [2023, '6897'], [2024, '7970'], [2025, '8938'],
  ] as const).map(([year, media]) => ({
    label: String(year),
    url: `https://www.statistiques.developpement-durable.gouv.fr/media/${media}/download?inline`,
  })),
]
const SOURCES: readonly ContentSource[] = [{
  id: 'rpls',
  source: 'SDES — RPLS',
  version: 'fichier détaillé, agrégats communaux et loyers moyens par financement (1er janvier 2025)',
  referenceDate: null,
  publicationDate: null,
  url: 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/f3c2f2cb-8fb1-40fd-8733-964247744c9a/csv',
  datedLinks: VINTAGES,
}]

const PROSE: readonly TextBlock[] = HABITAT_PRODUITS_COPY.prose.map((paragraph) => [text(paragraph)])

/** Entry-kind order everywhere: fixture `k` columns and chart stack bottom→top. */
export const ENTRY_KIND_ORDER: readonly HabitatEntryKindKey[] = ['neuve', 'acquisition', 'reentree', 'autre']

interface CommuneRow { g: number[]; h: number[][]; s: number[]; k?: number[][] }
const ROWS = fixture.communes as unknown as Record<string, CommuneRow>

interface Aggregation {
  /** Stock 2025 counts by product group (GROUPS order). */
  groups: number[]
  /** Entries into the social park 2015–2024 (LOCAT cohorts, last two bins) by product group. */
  recent: number[]
  /** Entries 2015–2024 by product group × entry kind (ENTRY_KIND_ORDER). */
  entryKinds: number[][]
  /** Total social park by year, 2012–2025. */
  stock: number[]
}

/**
 * Entry kinds of one commune, failing loudly on a fixture without them.
 * A commune with 2015–2024 entries (last two `h` cohort bins) must carry
 * `k`, and its kind sums must reconcile with those cohorts — silently
 * rendering empty segments would hide a broken fixture regeneration.
 */
function entryKindRowsOf(code: string, row: CommuneRow): readonly (readonly number[])[] {
  const recentBins = row.h.slice(-2)
  const hasRecentEntries = recentBins.flat().some((value) => value > 0)
  if (!row.k) {
    if (hasRecentEntries) {
      throw new Error(
        `produits-data.json: commune ${code} has 2015–2024 entries (h cohorts) but no entry-kind k arrays — ` +
        'regenerate with the builder --augment-entry step (see app/scripts/build-habitat-produits-fixture.py).',
      )
    }
    return GROUPS.map(() => ENTRY_KIND_ORDER.map(() => 0))
  }
  if (row.k.length !== GROUPS.length) {
    throw new Error(`produits-data.json: commune ${code} has ${row.k.length} entry-kind groups, expected ${GROUPS.length} (k).`)
  }
  row.k.forEach((perKind, gi) => {
    const expected = (recentBins[0]?.[gi] ?? 0) + (recentBins[1]?.[gi] ?? 0)
    const total = perKind.reduce((sum, value) => sum + value, 0)
    if (perKind.length !== ENTRY_KIND_ORDER.length || total !== expected) {
      throw new Error(
        `produits-data.json: commune ${code} group ${GROUPS[gi]} entry kinds sum to ${total}, ` +
        `but its 2015–2024 h cohorts total ${expected} (k does not reconcile with h).`,
      )
    }
  })
  return row.k
}

function aggregate(codes: readonly string[]): Aggregation {
  const groups = GROUPS.map(() => 0)
  const stock = YEARS.map(() => 0)
  const recent = GROUPS.map(() => 0)
  const entryKinds = GROUPS.map(() => ENTRY_KIND_ORDER.map(() => 0))
  for (const code of codes) {
    const row = ROWS[code]
    if (!row) continue
    row.g.forEach((value, i) => { groups[i]! += value })
    row.h.slice(-2).forEach((bin) => bin.forEach((value, i) => { recent[i]! += value }))
    entryKindRowsOf(code, row).forEach((perGroup, gi) => perGroup.forEach((value, ki) => { entryKinds[gi]![ki]! += value }))
    row.s.forEach((value, i) => { stock[i]! += value })
  }
  return { groups, recent, stock, entryKinds }
}
const share = (value: number, total: number): number => total > 0 ? 100 * value / total : 0
const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)

/** The served rank of a focal value among same-level peer values: 1 is the largest. */
export function servedRank(focal: number | null, others: readonly (number | null)[]): ComparisonRank | null {
  if (focal === null || !Number.isFinite(focal)) return null
  const values = others.filter((value): value is number => value !== null && Number.isFinite(value))
  const size = values.length + 1
  if (size < 2) return null
  const position = 1 + values.filter((value) => value > focal).length
  const equal = values.filter((value) => value === focal).length + 1
  return { position, size, ties: equal > 1 ? equal : null }
}

function composition(
  scopeName: string,
  groups: readonly number[],
  ranks: readonly (ComparisonRank | null)[] | null,
  rents: readonly (HabitatRentEvidence | null)[] | null,
): HabitatCompositionEvidence {
  const total = sum(groups)
  return {
    scopeName,
    total,
    segments: COMPOSITION_ORDER.map((key, index) => {
      const count = groups[GROUPS.indexOf(key)] ?? 0
      return {
        key,
        label: PRODUIT_LABELS[key],
        count,
        share: share(count, total),
        color: PRODUIT_COLORS[key],
        rank: ranks?.[index] ?? null,
        rent: rents?.[index] ?? null,
      }
    }),
  }
}

/**
 * Explicit mapping of our product groups to the SDES 2025 published rent buckets
 * (`loymoy_*`, the aggregate workbook's rent columns). A group gets a rent only
 * when one published bucket covers it:
 * - hlm_avant_1977 → PLUS avant 1977. SDES's rule: conventionné codes 50–55, 99 and non-conventionné
 *   50–53 (64 308 + 135 = 64 443, the published count exactly). Non-conventionné 54, 55, 99 go to PLI.
 * - plai → PLAI. Codes 10/11; the counts reconcile exactly (19 977).
 * - plus_pla_ordinaire → PLUS après 1977. Codes 12/13; SDES counts 98 941, ours 98 371 (−570, SDES's own rules).
 * - pls → PLS. Codes 14/15/17; SDES counts 9 333, ours 9 433 (+100, SDES's own rules).
 * No rent: pli (16 + non-conventionné 54, 55, 99 = 662; the SDES PLI bucket also holds code 49,
 * which is our autres, so the bucket is wider than the group) and autres (no bucket).
 */
const RENT_BUCKET: Partial<Record<HabitatProduitKey, 'plai' | 'plus_ap' | 'plus_av' | 'pls'>> = {
  hlm_avant_1977: 'plus_av',
  plai: 'plai',
  plus_pla_ordinaire: 'plus_ap',
  pls: 'pls',
}
type RentBucket = 'plai' | 'plus_ap' | 'plus_av' | 'pls' | 'pli'
type RentPair = readonly [number | null, number | null]
interface RentFile {
  communes: Record<string, Record<RentBucket, RentPair>>
  epci: Record<string, Record<RentBucket, RentPair>>
  departement: Record<string, Record<RentBucket, RentPair>>
}
const RENTS = rentsFixture as unknown as RentFile
const RENT_LEVEL: Record<'commune' | 'epci' | 'departement', keyof RentFile> = {
  commune: 'communes',
  epci: 'epci',
  departement: 'departement',
}

/**
 * The focal rent is the territory's own published value (commune, EPCI or
 * département, never recomputed or averaged). The Groupe comparé rent is the
 * stock-weighted mean of the peers' published values, weighted by each peer's
 * published dwelling count in that same bucket (not a mean of the peer means).
 */
function groupRents(
  key: HabitatProduitKey,
  territory: { type: 'commune' | 'epci' | 'departement'; code: string },
  peers: readonly HabitatPeerInput[] | null,
): HabitatRentEvidence | null {
  const bucket = RENT_BUCKET[key]
  if (!bucket) return null
  const level = RENTS[RENT_LEVEL[territory.type]]
  const focal = level[territory.code]?.[bucket]?.[0] ?? null
  let weighted = 0
  let weight = 0
  const peerRents: (number | null)[] = []
  for (const peer of peers ?? []) {
    const [rent, count] = level[peer.code]?.[bucket] ?? [null, null]
    if (rent !== null && count !== null && count > 0) {
      weighted += rent * count
      weight += count
    }
    // The rank reads the same-level peers, never the territory itself.
    if (peer.code !== territory.code) peerRents.push(rent)
  }
  const comparison = peers && peers.length && weight > 0 ? weighted / weight : null
  // Served rank of the territory's rent among the peers with a published rent (1 = highest rent).
  const rank = servedRank(focal, peerRents)
  if (focal === null && comparison === null) return null
  return { focal, comparison, rank }
}

function groupShare(agg: Aggregation, key: HabitatProduitKey): number | null {
  const total = sum(agg.groups)
  return total > 0 ? 100 * (agg.groups[GROUPS.indexOf(key)] ?? 0) / total : null
}

function indexOf(agg: Aggregation, year: number): number | null {
  const base = agg.stock[0] ?? 0
  const i = YEARS.indexOf(year)
  return base > 0 && i >= 0 ? 100 * (agg.stock[i] ?? 0) / base : null
}

function trajectory(focal: Aggregation, peers: readonly Aggregation[], units: readonly Aggregation[]): readonly HabitatStockPointEvidence[] {
  const peerStocks = YEARS.map((_, i) => peers.reduce((total, peer) => total + (peer.stock[i] ?? 0), 0))
  const focalBase = focal.stock[0] ?? 0
  const peerBase = peerStocks[0] ?? 0
  const points = YEARS.map((year, i) => {
    const focalIndex = focalBase > 0 ? share(focal.stock[i] ?? 0, focalBase) : null
    return {
      year,
      focalTotal: focal.stock[i] ?? 0,
      focalIndex,
      comparisonTotal: peerStocks[i] ?? 0,
      comparisonIndex: peerBase > 0 ? share(peerStocks[i] ?? 0, peerBase) : null,
      // The origin year is 100 for everyone: no rank is meaningful there.
      comparisonRank: i === 0 ? null : servedRank(focalIndex, units.map((unit) => indexOf(unit, year))),
      totalRank: servedRank(focal.stock[i] ?? 0, units.map((unit) => unit.stock[i] ?? null)),
    }
  })
  return points
}

/** Share of a product among the dwellings entered into the social park in 2015–2024 (by LOCAT year) still in stock. */
function recentShareOf(agg: Aggregation, key: HabitatProduitKey): number | null {
  const total = sum(agg.recent)
  return total > 0 ? 100 * (agg.recent[GROUPS.indexOf(key)] ?? 0) / total : null
}

function entryKindEvidenceFor(
  focal: Aggregation,
  peer: Aggregation | null,
  key: HabitatProduitKey,
): readonly HabitatEntryKindEvidence[] {
  const gi = GROUPS.indexOf(key)
  const focalTotal = focal.recent[gi] ?? 0
  const comparisonTotal = peer ? (peer.recent[gi] ?? 0) : 0
  const focalProductShare = recentShareOf(focal, key) ?? 0
  const comparisonProductShare = peer ? recentShareOf(peer, key) : null
  return ENTRY_KIND_ORDER.map((kindKey, ki) => {
    const focalCount = focal.entryKinds[gi]?.[ki] ?? 0
    const comparisonCount = peer ? (peer.entryKinds[gi]?.[ki] ?? 0) : null
    const focalShareOfProduct = share(focalCount, focalTotal)
    const comparisonShareOfProduct = peer ? share(comparisonCount ?? 0, comparisonTotal) : null
    return {
      key: kindKey,
      label: HABITAT_PRODUITS_COPY.entryKinds[kindKey],
      focalCount,
      focalShareOfProduct,
      comparisonCount,
      comparisonShareOfProduct,
      // Segment heights (share points of all entries) are computed here, in
      // the projection — renderers only paint ready values.
      focalSharePoints: focalProductShare * focalShareOfProduct / 100,
      comparisonSharePoints: comparisonProductShare !== null && comparisonShareOfProduct !== null
        ? comparisonProductShare * comparisonShareOfProduct / 100
        : null,
    }
  })
}

/**
 * The entries figure, per product: its share of the territory's dwellings entered in
 * 2015–2024, with the served rank of that share among the same-level peers
 * (1 = largest), split by entry kind (segments sum to the product's entries).
 */
function firstLettings(
  focal: Aggregation,
  peer: Aggregation | null,
  units: readonly Aggregation[],
): readonly HabitatFirstLettingEvidence[] {
  return COMPOSITION_ORDER.map((key) => ({
    key,
    label: PRODUIT_LABELS[key],
    focalShare: recentShareOf(focal, key) ?? 0,
    comparisonShare: peer ? recentShareOf(peer, key) : null,
    rank: servedRank(recentShareOf(focal, key), units.map((unit) => recentShareOf(unit, key))),
    entryKinds: entryKindEvidenceFor(focal, peer, key),
  }))
}

export interface HabitatPeerInput { code: string; codes: readonly string[] }
export interface HabitatProduitsSectionInput {
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalCodes: readonly string[]
  comparisonPeers: readonly HabitatPeerInput[] | null
  comparisonLabel: string | null
  comparisonNone: boolean
}

export function buildHabitatProduitsSection(input: HabitatProduitsSectionInput): HabitatParcProduitsSection {
  const focal = aggregate(input.focalCodes)
  const peers = input.comparisonNone || !input.comparisonPeers?.length ? [] : input.comparisonPeers
  const peerAggregates = peers.map((peer) => aggregate(peer.codes))
  // Ranks read the same-level peers, never the focal territory itself.
  const units = peers.filter((peer) => peer.code !== input.territory.code).map((peer) => aggregate(peer.codes))
  // Focal in the cohort (same rule as section 1): the comparison aggregate sums every selected member,
  // so a focal that is a selected member is part of the Groupe comparé totals, the comparison ring, the
  // comparison bars and the weighted rents. Ranks read `units` (the non-focal peers only), so the focal is
  // never ranked against itself. Under an EPCI preset the focal commune is in its own cohort, as in section 1.
  const peerTotals = peers.length ? aggregate(peers.flatMap((peer) => peer.codes)) : null
  const stock = trajectory(focal, peerAggregates, units)
  const compositionRanks = COMPOSITION_ORDER.map((key) => servedRank(groupShare(focal, key), units.map((unit) => groupShare(unit, key))))
  const focalComposition = composition(
    input.territory.name,
    focal.groups,
    compositionRanks,
    COMPOSITION_ORDER.map((key) => groupRents(key, input.territory, peers)),
  )
  const comparisonComposition = peerTotals ? composition(GROUPE_COMPARE_LABEL, peerTotals.groups, null, null) : null
  return {
    key: 'parc-social-produits',
    label: HABITAT_PRODUITS_COPY.sectionTitle,
    availability: 'complete',
    indicators: [],
    evidence: {
      kind: 'habitat-parc-social-produits',
      territory: input.territory,
      focalName: input.territory.name,
      comparisonLabel: input.comparisonLabel,
      comparisonNone: input.comparisonNone,
      figureTitles: HABITAT_PRODUITS_COPY.figures,
      composition: focalComposition,
      comparisonComposition,
      stockTrajectory: stock,
      firstLettings: firstLettings(focal, peerTotals, units),
      prose: PROSE,
      sources: SOURCES,
      footerNote: 'Prototype #1039 · données d’exploration, hors publication.',
    },
    provenance: SOURCES.map((source) => `${source.source} ${source.version}`),
    lecture: null,
    explorationTargets: [],
  }
}
