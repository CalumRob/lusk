/**
 * THROWAWAY #1039 — factual projection for section 2. Counts come from the
 * compact commune fixtures; renderers never derive groups, shares or indices.
 */
import type {
  HabitatAnnualFlowEvidence,
  HabitatCompositionEvidence,
  HabitatFluxEvidence,
  HabitatGainLossEvidence,
  HabitatParcProduitsSection,
  HabitatPeriodShareEvidence,
  HabitatProduitKey,
  HabitatStockPointEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
import type { ContentSource, TextBlock } from '@/fiche/content/themeContent'
import { text } from '@/fiche/content/themeContent'
import fixture from './produits-data.json'
import annualFixture from './produits-annual.json'
import { PRODUIT_COLORS } from './produitsColors'

const GROUPS = fixture.meta.groups as readonly HabitatProduitKey[]
const ANNUAL_GROUPS = annualFixture.meta.groups as readonly HabitatProduitKey[]
const COMPOSITION_ORDER: readonly HabitatProduitKey[] = [
  'tres_social', 'plai', 'hlm_historiques', 'plus_pla_ordinaire', 'pls', 'pli', 'autres',
]
const YEARS = fixture.meta.years as readonly number[]
const COHORT_COUNT = fixture.meta.cohorts.length
const ANNUAL_YEARS = annualFixture.meta.years as readonly number[]
if (ANNUAL_GROUPS.join() !== GROUPS.join()) throw new Error('annual fixture groups differ from the stock fixture')

export const PRODUIT_LABELS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'PLAI',
  tres_social: 'Très social avant PLAI',
  plus_pla_ordinaire: 'PLUS & PLA ordinaire',
  pls: 'PLS',
  pli: 'PLI',
  hlm_historiques: 'HLM historiques',
  autres: 'Autres',
}
export const SHORT_PRODUIT_LABELS: Readonly<Record<HabitatProduitKey, string>> = {
  plai: 'PLAI',
  tres_social: 'Très social',
  plus_pla_ordinaire: 'PLUS/PLA',
  pls: 'PLS',
  pli: 'PLI',
  hlm_historiques: 'HLM anc.',
  autres: 'Autres',
}
/** Cohort periods in fixture order (h bins), by first-letting year. */
export const PERIOD_LABELS: readonly string[] = [
  'Avant 1977', '1977–1999', '2000–2007', '2008–2014', '2015–2019', '2020–2024',
]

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

const SURVIVOR_CAVEAT = 'Les parts de première mise en location ne mesurent que le stock encore présent en 2025, pas la production de chaque année.'
const ARGUMENT: readonly TextBlock[] = [
  [text('Le parc social se lit des produits les plus socialement ciblés aux plus abordables : le très social et les PLAI, puis les HLM historiques et le PLUS, le PLS et enfin le PLI. « Autres » est un solde sans rang dans cette gamme.')],
  [text(SURVIVOR_CAVEAT)],
]

interface CommuneRow { g: number[]; h: number[][]; s: number[] }
const ROWS = fixture.communes as unknown as Record<string, CommuneRow>
const ANNUAL_ROWS = annualFixture.communes as unknown as Record<string, readonly number[]>

interface Aggregation {
  /** Stock 2025 counts by product group (GROUPS order). */
  groups: number[]
  /** First lettings 2015–2024 (last two cohort bins) by product group. */
  recent: number[]
  /** Total social park by year, 2012–2025. */
  stock: number[]
  /** Cohort bins (COHORT_COUNT × GROUPS). */
  cohorts: number[][]
  /** First lettings by year × group, flat year-major (ANNUAL_YEARS × GROUPS). */
  annual: number[]
}

function aggregate(codes: readonly string[]): Aggregation {
  const groups = GROUPS.map(() => 0)
  const stock = YEARS.map(() => 0)
  const cohorts = Array.from({ length: COHORT_COUNT }, () => GROUPS.map(() => 0))
  const annual = ANNUAL_YEARS.flatMap(() => GROUPS.map(() => 0))
  for (const code of codes) {
    const row = ROWS[code]
    if (row) {
      row.g.forEach((value, i) => { groups[i]! += value })
      row.h.forEach((bin, b) => bin.forEach((value, i) => { cohorts[b]![i]! += value }))
      row.s.forEach((value, i) => { stock[i]! += value })
    }
    const flows = ANNUAL_ROWS[code]
    flows?.forEach((value, k) => { annual[k]! += value })
  }
  const recent = GROUPS.map((_, i) => cohorts.slice(-2).reduce((sum, bin) => sum + bin[i]!, 0))
  return { groups, recent, stock, cohorts, annual }
}
const share = (value: number, total: number): number => total > 0 ? 100 * value / total : 0
const ratio = (value: number, total: number): number | null => total > 0 ? 100 * value / total : null
const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)

function composition(scopeName: string, groups: readonly number[]): HabitatCompositionEvidence {
  const total = sum(groups)
  return {
    scopeName,
    total,
    segments: COMPOSITION_ORDER.map((key) => {
      const count = groups[GROUPS.indexOf(key)] ?? 0
      return { key, label: PRODUIT_LABELS[key], count, share: share(count, total), color: PRODUIT_COLORS[key] }
    }),
  }
}

function trajectory(focal: Aggregation, peers: readonly Aggregation[]): {
  points: readonly HabitatStockPointEvidence[]
  axisMinimum: number
} {
  const peerStocks = YEARS.map((_, i) => peers.reduce((total, peer) => total + (peer.stock[i] ?? 0), 0))
  const focalBase = focal.stock[0] ?? 0
  const peerBase = peerStocks[0] ?? 0
  const points = YEARS.map((year, i) => ({
    year,
    focalTotal: focal.stock[i] ?? 0,
    focalIndex: focalBase > 0 ? share(focal.stock[i] ?? 0, focalBase) : null,
    comparisonTotal: peerStocks[i] ?? 0,
    comparisonIndex: peerBase > 0 ? share(peerStocks[i] ?? 0, peerBase) : null,
  }))
  const axisMinimum = Math.min(100, ...points.flatMap((point) => [
    point.focalIndex, point.comparisonIndex,
  ].filter((value): value is number => value !== null)))
  return { points, axisMinimum }
}

function annualFlows(focal: Aggregation, peer: Aggregation | null): readonly HabitatAnnualFlowEvidence[] {
  const G = GROUPS.length
  const plai = GROUPS.indexOf('plai')
  return ANNUAL_YEARS.map((year, y) => {
    const counts = COMPOSITION_ORDER.map((key) => focal.annual[y * G + GROUPS.indexOf(key)] ?? 0)
    const peerTotal = peer ? sum(GROUPS.map((_, g) => peer.annual[y * G + g] ?? 0)) : 0
    return {
      year,
      focalCounts: counts,
      focalTotal: sum(counts),
      comparisonPlaiShare: peer ? ratio(peer.annual[y * G + plai] ?? 0, peerTotal) : null,
    }
  })
}

function periodShares(focal: Aggregation, peer: Aggregation | null): readonly HabitatPeriodShareEvidence[] {
  const totalsOf = (agg: Aggregation) => agg.cohorts.map((bin) => sum(bin))
  const focalTotals = totalsOf(focal)
  const peerTotals = peer ? totalsOf(peer) : null
  return COMPOSITION_ORDER.map((key) => {
    const i = GROUPS.indexOf(key)
    return {
      key,
      label: SHORT_PRODUIT_LABELS[key],
      focalCounts: focal.cohorts.map((bin) => bin[i] ?? 0),
      focalTotals,
      focalShares: focal.cohorts.map((bin, b) => ratio(bin[i] ?? 0, focalTotals[b] ?? 0)),
      comparisonShares: peer && peerTotals
        ? peer.cohorts.map((bin, b) => ratio(bin[i] ?? 0, peerTotals[b] ?? 0))
        : focal.cohorts.map(() => null),
    }
  })
}

function gainLoss(focal: Aggregation, peer: Aggregation | null): readonly HabitatGainLossEvidence[] {
  const recentShare = (agg: Aggregation, i: number): number => share(agg.recent[i] ?? 0, sum(agg.recent))
  const stockShare = (agg: Aggregation, i: number): number => share(agg.groups[i] ?? 0, sum(agg.groups))
  return COMPOSITION_ORDER.map((key) => {
    const i = GROUPS.indexOf(key)
    const focalRecentShare = recentShare(focal, i)
    const focalStockShare = stockShare(focal, i)
    const comparisonRecentShare = peer ? recentShare(peer, i) : null
    const comparisonStockShare = peer ? stockShare(peer, i) : null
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
  const peerTotals = peers.length ? aggregate(peers.flatMap((peer) => peer.codes)) : null
  const stock = trajectory(focal, peerAggregates)
  const flux: HabitatFluxEvidence = {
    annual: annualFlows(focal, peerTotals),
    periods: PERIOD_LABELS,
    periodShares: periodShares(focal, peerTotals),
    gainLoss: gainLoss(focal, peerTotals),
  }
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
      },
      composition: composition(input.territory.name, focal.groups),
      comparisonComposition: peerTotals ? composition('Groupe comparé', peerTotals.groups) : null,
      stockTrajectory: stock.points,
      stockAxisMinimum: stock.axisMinimum,
      flux,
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
