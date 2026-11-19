/**
 * THROWAWAY #1039 — factual projection for section 2. Counts come from the
 * compact commune fixture; renderers never derive groups, shares, indices or
 * ranks. Ranks are the focal value's position among the same-level peers
 * (the focal excluded), largest value first, as the served rank of section 1.
 */
import type {
  HabitatCompositionEvidence,
  HabitatPricePresence,
  HabitatPricePresencePoint,
  HabitatParcProduitsSection,
  HabitatProduitKey,
  HabitatRentEvidence,
  HabitatStockPointEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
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
export const SHORT_PRODUIT_LABELS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'PLAI',
  hlm_avant_1977: 'Avant 1977',
  plus_pla_ordinaire: 'PLUS/PLA',
  pls: 'PLS',
  pli: 'PLI',
  autres: 'Autres',
}
/** Composition's own axis labels, shared by the composition and the gain/loss figures. */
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
export const PRODUITS_SOURCE_REGISTER: readonly ContentSource[] = SOURCES

const COMPOSITION_NOTE = 'PLAI : inclut les financements très sociaux antérieurs (PLA-LM, PLATS).'
const SURVIVOR_CAVEAT = 'Les parts de première mise en location ne mesurent que le stock encore présent en 2025, pas la production de chaque année.'
const ARGUMENT: readonly TextBlock[] = [
  [text('Le parc social se lit des loyers moyens les plus bas aux plus hauts : les HLM avant 1977, puis le PLAI, le PLUS, le PLS et enfin le PLI. « Autres » est un solde sans rang dans cette gamme.')],
  [text(SURVIVOR_CAVEAT)],
]

interface CommuneRow { g: number[]; h: number[][]; s: number[] }
const ROWS = fixture.communes as unknown as Record<string, CommuneRow>

interface Aggregation {
  /** Stock 2025 counts by product group (GROUPS order). */
  groups: number[]
  /** First lettings 2015–2024 (last two cohort bins) by product group. */
  recent: number[]
  /** Total social park by year, 2012–2025. */
  stock: number[]
}

function aggregate(codes: readonly string[]): Aggregation {
  const groups = GROUPS.map(() => 0)
  const stock = YEARS.map(() => 0)
  const recent = GROUPS.map(() => 0)
  for (const code of codes) {
    const row = ROWS[code]
    if (!row) continue
    row.g.forEach((value, i) => { groups[i]! += value })
    row.h.slice(-2).forEach((bin) => bin.forEach((value, i) => { recent[i]! += value }))
    row.s.forEach((value, i) => { stock[i]! += value })
  }
  return { groups, recent, stock }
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

function trajectory(focal: Aggregation, peers: readonly Aggregation[], units: readonly Aggregation[]): {
  points: readonly HabitatStockPointEvidence[]
  axisMinimum: number
} {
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
      comparisonRank: servedRank(focalIndex, units.map((unit) => indexOf(unit, year))),
      totalRank: servedRank(focal.stock[i] ?? 0, units.map((unit) => unit.stock[i] ?? null)),
    }
  })
  const axisMinimum = Math.min(100, ...points.flatMap((point) => [
    point.focalIndex, point.comparisonIndex,
  ].filter((value): value is number => value !== null)))
  return { points, axisMinimum }
}

/** The product keys of the price-vs-presence figure: the four with a clean published rent. */
const PRICE_PRESENCE_KEYS: readonly HabitatProduitKey[] = ['hlm_avant_1977', 'plai', 'plus_pla_ordinaire', 'pls']

/**
 * Price vs presence: x is the product's share of the territory's social stock, y its
 * published mean rent. The Groupe comparé point uses the group's share and its
 * stock-weighted rent (see groupRents). A product without a published rent is listed in
 * `unpublishedRent` and gets no point; its value is never invented.
 */
function pricePresenceOf(
  composition: HabitatCompositionEvidence,
  comparison: HabitatCompositionEvidence | null,
): HabitatPricePresence {
  const points: HabitatPricePresencePoint[] = []
  const unpublishedRent: HabitatProduitKey[] = []
  for (const key of PRICE_PRESENCE_KEYS) {
    const segment = composition.segments.find((item) => item.key === key)!
    const peer = comparison?.segments.find((item) => item.key === key) ?? null
    const rent = segment.rent
    if (!rent || rent.focal === null) {
      unpublishedRent.push(key)
      continue
    }
    points.push({
      key,
      label: PRODUIT_LABELS[key],
      focalShare: segment.share,
      focalRent: rent.focal,
      comparisonShare: peer ? peer.share : null,
      comparisonRent: rent.comparison,
      shareRank: segment.rank,
      rentRank: rent.rank,
    })
  }
  return { points, unpublishedRent }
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
  const peerTotals = peers.length ? aggregate(peers.flatMap((peer) => peer.codes)) : null
  const stock = trajectory(focal, peerAggregates, units)
  const compositionRanks = COMPOSITION_ORDER.map((key) => servedRank(groupShare(focal, key), units.map((unit) => groupShare(unit, key))))
  const focalComposition = composition(
    input.territory.name,
    focal.groups,
    compositionRanks,
    COMPOSITION_ORDER.map((key) => groupRents(key, input.territory, peers)),
  )
  const comparisonComposition = peerTotals ? composition('Groupe comparé', peerTotals.groups, null, null) : null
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
      compositionNote: COMPOSITION_NOTE,
      composition: focalComposition,
      comparisonComposition,
      stockTrajectory: stock.points,
      stockAxisMinimum: stock.axisMinimum,
      pricePresence: pricePresenceOf(focalComposition, comparisonComposition),
      prose: ARGUMENT,
      sources: SOURCES,
      survivorCaveat: SURVIVOR_CAVEAT,
      footerNote: 'Prototype #1039 · données d’exploration, hors publication.',
    },
    provenance: SOURCES.map((source) => `${source.source} ${source.version}`),
    lecture: null,
    explorationTargets: [],
  }
}
