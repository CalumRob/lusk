/**
 * THROWAWAY #1039 — the only factual projection for section 2. Counts come
 * from the compact commune fixture; renderers never derive groups, shares or
 * stock indices in the browser.
 */
import type {
  HabitatCompositionEvidence,
  HabitatParcProduitsSection,
  HabitatPeriodEvidence,
  HabitatProduitKey,
  HabitatStockPointEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
import type { ContentSource, TextBlock } from '@/fiche/content/themeContent'
import { text } from '@/fiche/content/themeContent'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import fixture from './produits-data.json'
import { PRODUIT_COLORS } from './produitsColors'

const GROUPS = fixture.meta.groups as readonly HabitatProduitKey[]
const PERIODS = fixture.meta.cohorts as readonly string[]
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

const SOURCES: readonly ContentSource[] = [
  {
    id: 'rpls-2025-detail',
    source: 'SDES — RPLS 2025, fichier détaillé au logement',
    version: '2025-01 · 195 273 logements bretons',
    referenceDate: '2025-01-01',
    publicationDate: null,
    url: 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/f3c2f2cb-8fb1-40fd-8733-964247744c9a/csv',
  },
  {
    id: 'rpls-stock-2012-2018',
    source: 'SDES — stock social communal 2012–2018',
    version: 'feuilles « RPLS au 1er janvier 2012 » à 2018',
    referenceDate: null,
    publicationDate: null,
    url: 'https://www.statistiques.developpement-durable.gouv.fr/media/2278/download?inline',
  },
  ...[
    [2019, '3404', 'xls'],
    [2020, '4096', 'xlsx'],
    [2021, '4997', 'xlsx'],
    [2022, '6006', 'xlsx'],
    [2023, '6897', 'xlsx'],
    [2024, '7970', 'xlsx'],
    [2025, '8938', 'zip'],
  ].map(([year, media, ext]) => ({
    id: `rpls-stock-${year}`,
    source: `SDES — stock social national au 1er janvier ${year}`,
    version: `media/${media} · ${ext} · « Ensemble du parc social »`,
    referenceDate: `${year}-01-01`,
    publicationDate: null,
    url: `https://www.statistiques.developpement-durable.gouv.fr/media/${media}/download?inline`,
  })),
]

export const PRODUITS_SOURCE_REGISTER: readonly ContentSource[] = SOURCES

const MIN_INDEX_BASE = 11
const INDEX_BASIS = 'Chaque territoire pair pèse autant : le groupe comparé est la moyenne des indices de pairs de même niveau, comme la moyenne de la section 1. Les pairs dont le stock de 2012 est inférieur à 11 logements sont écartés, leur base étant trop instable.'
const SURVIVOR_CAVEAT = 'Les parts par période lisent le stock survivant au 1er janvier 2025, pas la production historique. Un logement démoli ou vendu sort de sa cohorte d’origine.'
const SCOPE_NOTE = 'Composition et périodes viennent du fichier détaillé (195 273 logements) ; l’indice vient des agrégats communaux publiés (195 098). Les 175 logements d’écart se concentrent dans cinq communes : c’est un écart de périmètre de publication, pas un rattachement COG.'

interface CommuneRow {
  g: number[]
  h: number[][]
  s: number[]
}
const ROWS = fixture.communes as unknown as Record<string, CommuneRow>

interface Aggregation {
  groups: number[]
  periods: number[][]
  stock: number[]
}
function aggregate(codes: readonly string[]): Aggregation {
  const groups = GROUPS.map(() => 0)
  const periods = PERIODS.map(() => GROUPS.map(() => 0))
  const stock = YEARS.map(() => 0)
  for (const code of codes) {
    const row = ROWS[code]
    if (!row) continue
    row.g.forEach((value, index) => { groups[index] += value })
    row.h.forEach((bin, index) => bin.forEach((value, j) => { periods[index][j] += value }))
    row.s.forEach((value, index) => { stock[index] += value })
  }
  return { groups, periods, stock }
}

function composition(scopeName: string, groups: readonly number[]): HabitatCompositionEvidence {
  const total = groups.reduce((sum, value) => sum + value, 0)
  return {
    scopeName,
    total,
    segments: GROUPS.map((key, index) => ({
      key,
      label: PRODUIT_LABELS[key],
      count: groups[index] ?? 0,
      share: total > 0 ? 100 * (groups[index] ?? 0) / total : 0,
      color: PRODUIT_COLORS[key],
    })),
  }
}

function periods(rows: readonly number[][]): readonly HabitatPeriodEvidence[] {
  return PERIODS.map((label, index) => {
    const counts = rows[index] ?? []
    const total = counts.reduce((sum, value) => sum + value, 0)
    return {
      label,
      counts,
      shares: counts.map((value) => total > 0 ? 100 * value / total : 0),
    }
  })
}

function indexOf(stock: readonly number[]): readonly (number | null)[] {
  const base = stock[0] ?? 0
  return stock.map((value) => base > 0 ? 100 * value / base : null)
}

function trajectory(
  focal: Aggregation,
  peers: readonly Aggregation[],
): readonly HabitatStockPointEvidence[] {
  const focalIndices = indexOf(focal.stock)
  const eligible = peers.filter((peer) => (peer.stock[0] ?? 0) >= MIN_INDEX_BASE)
  const peerIndices = eligible.map((peer) => indexOf(peer.stock))
  return YEARS.map((year, index) => {
    const available = peerIndices
      .map((indices) => indices[index])
      .filter((value): value is number => value !== null)
    const peerTotals = eligible
      .map((peer) => peer.stock[index] ?? 0)
      .filter((_, i) => peerIndices[i]?.[index] !== null)
    return {
      year,
      focalTotal: focal.stock[index] ?? 0,
      focalIndex: focalIndices[index] ?? null,
      comparisonIndex: available.length ? available.reduce((a, b) => a + b, 0) / available.length : null,
      comparisonTotal: peerTotals.length ? peerTotals.reduce((a, b) => a + b, 0) / peerTotals.length : null,
    }
  })
}

export interface HabitatPeerInput {
  code: string
  codes: readonly string[]
}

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
  const allPeerCodes = peers.flatMap((peer) => peer.codes)
  const peerTotals = aggregate(allPeerCodes)
  const label = input.territory.type === 'commune'
    ? 'Les produits du parc social'
    : input.territory.type === 'epci'
      ? 'Les produits du parc social intercommunal'
      : 'Les produits du parc social départemental'

  const prose: readonly TextBlock[] = [
    [text('Le parc se lit ici par produit. Les codes 10 et 11 suivent l’année de première mise en location : avant 2008 ils désignent le très social (PLA-I, PLA-LM, PLATS), ensuite le PLAI.')],
    [text(SURVIVOR_CAVEAT), text(' La répartition par produit et les parts par période décrivent donc le parc qui subsiste, pas ce qui a été construit.')],
    [text('L’indice vaut 100 pour 2012 pour chaque territoire. La courbe du groupe suit la moyenne des indices des pairs de même niveau : chaque territoire pèse autant, comme dans la moyenne de la section 1. Les pairs dont le stock de 2012 compte moins de 11 logements sont écartés d’un indice trop instable ; un vintage non renseigné interrompt le trait.')],
    [text(SCOPE_NOTE)],
  ]

  return {
    key: 'parc-social-produits',
    label,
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
        flow: 'Premières mises en location par période',
      },
      composition: composition(input.territory.name, focal.groups),
      comparisonComposition: peers.length ? composition(GROUPE_COMPARE_LABEL, peerTotals.groups) : null,
      periods: periods(focal.periods),
      comparisonPeriods: peers.length ? periods(peerTotals.periods) : null,
      stockTrajectory: trajectory(focal, peerAggregates),
      indexBasis: INDEX_BASIS,
      prose,
      sources: SOURCES,
      survivorCaveat: SURVIVOR_CAVEAT,
      scopeNote: SCOPE_NOTE,
      footerNote: 'Prototype #1039 · données d’exploration, hors publication. Comptes communaux, sans données au logement. Vintages vérifiés sur le contenu des fichiers ; aucun vintage manquant n’est interpolé.',
    },
    provenance: SOURCES.map((source) => `${source.source} ${source.version}`),
    lecture: null,
    explorationTargets: [],
  }
}
