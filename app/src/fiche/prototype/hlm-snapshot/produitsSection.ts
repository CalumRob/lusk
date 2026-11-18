/**
 * THROWAWAY #1039 — factual projection for section 2. Counts come from the
 * compact commune fixture; renderers never derive groups, shares or indices.
 */
import type {
  HabitatCompositionEvidence,
  HabitatParcProduitsSection,
  HabitatProduitKey,
  HabitatSlopeEvidence,
  HabitatStockPointEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
import type { ContentSource, TextBlock } from '@/fiche/content/themeContent'
import { text } from '@/fiche/content/themeContent'
import fixture from './produits-data.json'
import { PRODUIT_COLORS } from './produitsColors'

const GROUPS = fixture.meta.groups as readonly HabitatProduitKey[]
const COMPOSITION_ORDER: readonly HabitatProduitKey[] = [
  'tres_social', 'plai', 'hlm_historiques', 'plus_pla_ordinaire', 'pls', 'pli', 'autres',
]
const YEARS = fixture.meta.years as readonly number[]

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

interface Aggregation { groups: number[]; recent: number[]; stock: number[] }
function aggregate(codes: readonly string[]): Aggregation {
  const groups = GROUPS.map(() => 0)
  const recent = GROUPS.map(() => 0)
  const stock = YEARS.map(() => 0)
  for (const code of codes) {
    const row = ROWS[code]
    if (!row) continue
    row.g.forEach((value, i) => { groups[i] += value })
    // The last two fixture bins are the 2015–2019 and 2020–2024 first-letting cohorts.
    row.h.slice(-2).forEach((bin) => bin.forEach((value, i) => { recent[i] += value }))
    row.s.forEach((value, i) => { stock[i] += value })
  }
  return { groups, recent, stock }
}
const share = (value: number, total: number): number => total > 0 ? 100 * value / total : 0

function composition(scopeName: string, groups: readonly number[]): HabitatCompositionEvidence {
  const total = groups.reduce((sum, value) => sum + value, 0)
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
  const peerStocks = YEARS.map((_, i) => peers.reduce((sum, peer) => sum + (peer.stock[i] ?? 0), 0))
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

function slopes(focal: Aggregation, peers: readonly Aggregation[]): readonly HabitatSlopeEvidence[] {
  const peerGroups = GROUPS.map((_, i) => peers.reduce((sum, peer) => sum + peer.groups[i], 0))
  const peerRecent = GROUPS.map((_, i) => peers.reduce((sum, peer) => sum + peer.recent[i], 0))
  const focalStock = focal.groups.reduce((a, b) => a + b, 0)
  const focalRecentTotal = focal.recent.reduce((a, b) => a + b, 0)
  const peerStock = peerGroups.reduce((a, b) => a + b, 0)
  const peerRecentTotal = peerRecent.reduce((a, b) => a + b, 0)
  return COMPOSITION_ORDER.map((key) => {
    const i = GROUPS.indexOf(key)
    return {
      key,
      label: SHORT_PRODUIT_LABELS[key],
      color: PRODUIT_COLORS[key],
      focalStockShare: share(focal.groups[i] ?? 0, focalStock),
      focalRecentShare: share(focal.recent[i] ?? 0, focalRecentTotal),
      comparisonStockShare: share(peerGroups[i] ?? 0, peerStock),
      comparisonRecentShare: share(peerRecent[i] ?? 0, peerRecentTotal),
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
  const peerTotals = aggregate(peers.flatMap((peer) => peer.codes))
  const stock = trajectory(focal, peerAggregates)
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
        slope: 'Du stock aux mises en location récentes',
      },
      composition: composition(input.territory.name, focal.groups),
      comparisonComposition: peers.length ? composition('Groupe comparé', peerTotals.groups) : null,
      stockTrajectory: stock.points,
      stockAxisMinimum: stock.axisMinimum,
      slopes: slopes(focal, peerAggregates),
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
