/**
 * THROWAWAY #1039 — factual projection for section 2. Counts come from the
 * compact commune fixture; renderers never derive groups, shares, indices or
 * ranks. Ranks are the focal value's position among the same-level peers
 * (the focal excluded), largest value first, as the served rank of section 1.
 */
import type {
  HabitatCompositionEvidence,
  HabitatGainLossEvidence,
  HabitatParcProduitsSection,
  HabitatProduitKey,
  HabitatStockPointEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
import type { ContentSource, TextBlock } from '@/fiche/content/themeContent'
import type { ComparisonRank } from '@/fiche/content/territoryFacts'
import { text } from '@/fiche/content/themeContent'
import fixture from './produits-data.json'
import { PRODUIT_COLORS } from './produitsColors'

const GROUPS = fixture.meta.groups as readonly HabitatProduitKey[]
const COMPOSITION_ORDER: readonly HabitatProduitKey[] = [
  'plai', 'hlm_historiques', 'plus_pla_ordinaire', 'pls', 'pli', 'autres',
]
const YEARS = fixture.meta.years as readonly number[]

export const PRODUIT_LABELS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'PLAI',
  hlm_historiques: 'HLM historiques',
  plus_pla_ordinaire: 'PLUS & PLA ordinaire',
  pls: 'PLS',
  pli: 'PLI',
  autres: 'Autres',
}
export const SHORT_PRODUIT_LABELS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'PLAI',
  hlm_historiques: 'HLM anc.',
  plus_pla_ordinaire: 'PLUS/PLA',
  pls: 'PLS',
  pli: 'PLI',
  autres: 'Autres',
}
/** Composition's own axis labels, shared by the composition and the gain/loss figures. */
export const AXIS_PRODUIT_LABELS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'PLAI',
  hlm_historiques: 'HLM',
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
  version: 'fichier détaillé et agrégats communaux',
  referenceDate: null,
  publicationDate: null,
  url: 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/f3c2f2cb-8fb1-40fd-8733-964247744c9a/csv',
  datedLinks: VINTAGES,
}]
export const PRODUITS_SOURCE_REGISTER: readonly ContentSource[] = SOURCES

const COMPOSITION_NOTE = 'PLAI : inclut les financements très sociaux antérieurs (PLA-LM, PLATS).'
const SURVIVOR_CAVEAT = 'Les parts de première mise en location ne mesurent que le stock encore présent en 2025, pas la production de chaque année.'
const ARGUMENT: readonly TextBlock[] = [
  [text('Le parc social se lit des plafonds de loyer les plus bas aux plus hauts : le PLAI, puis les HLM historiques et le PLUS, le PLS et enfin le PLI. « Autres » est un solde sans rang dans cette gamme.')],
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
      }
    }),
  }
}

function groupShare(agg: Aggregation, key: HabitatProduitKey): number | null {
  const total = sum(agg.groups)
  return total > 0 ? 100 * (agg.groups[GROUPS.indexOf(key)] ?? 0) / total : null
}

function gapOf(agg: Aggregation, key: HabitatProduitKey): number | null {
  const recentTotal = sum(agg.recent)
  const stockTotal = sum(agg.groups)
  if (recentTotal <= 0 || stockTotal <= 0) return null
  const i = GROUPS.indexOf(key)
  return share(agg.recent[i] ?? 0, recentTotal) - share(agg.groups[i] ?? 0, stockTotal)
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
    }
  })
  const axisMinimum = Math.min(100, ...points.flatMap((point) => [
    point.focalIndex, point.comparisonIndex,
  ].filter((value): value is number => value !== null)))
  return { points, axisMinimum }
}

function gainLoss(
  focal: Aggregation,
  peer: Aggregation | null,
  units: readonly Aggregation[],
): readonly HabitatGainLossEvidence[] {
  const recentTotal = sum(focal.recent)
  const stockTotal = sum(focal.groups)
  return COMPOSITION_ORDER.map((key) => {
    const i = GROUPS.indexOf(key)
    const focalRecentShare = share(focal.recent[i] ?? 0, recentTotal)
    const focalStockShare = share(focal.groups[i] ?? 0, stockTotal)
    const comparisonRecentShare = peer ? share(peer.recent[i] ?? 0, sum(peer.recent)) : null
    const comparisonStockShare = peer ? share(peer.groups[i] ?? 0, sum(peer.groups)) : null
    return {
      key,
      label: SHORT_PRODUIT_LABELS[key],
      focalRecentShare,
      focalStockShare,
      focalGain: focalRecentShare - focalStockShare,
      comparisonRecentShare,
      comparisonStockShare,
      comparisonGain: comparisonRecentShare !== null && comparisonStockShare !== null
        ? comparisonRecentShare - comparisonStockShare
        : null,
      rank: servedRank(gapOf(focal, key), units.map((unit) => gapOf(unit, key))),
    }
  })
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
  return {
    key: 'parc-social-produits',
    label: input.territory.type === 'commune'
      ? 'Les produits du parc social'
      : input.territory.type === 'epci'
        ? 'Les produits du parc social intercommunal'
        : 'Les produits du parc social départemental',
    availability: 'complete',
    indicators: [],
    evidence: {
      kind: 'habitat-parc-social-produits',
      territory: input.territory,
      focalName: input.territory.name,
      comparisonLabel: input.comparisonLabel,
      comparisonNone: input.comparisonNone,
      figureTitles: {
        composition: 'La composition du parc social',
        stock: 'Stock social : indice 2012 = 100',
        gainLoss: 'Mises en location 2015–2024 moins stock 2025',
      },
      compositionNote: COMPOSITION_NOTE,
      composition: composition(input.territory.name, focal.groups, compositionRanks),
      comparisonComposition: peerTotals ? composition('Groupe comparé', peerTotals.groups, null) : null,
      stockTrajectory: stock.points,
      stockAxisMinimum: stock.axisMinimum,
      gainLoss: gainLoss(focal, peerTotals, units),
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
