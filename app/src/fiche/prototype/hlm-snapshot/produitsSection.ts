/**
 * THROWAWAY #1039 — the only factual projection for section 2. Counts come
 * from the compact commune fixture; the renderer never derives product groups,
 * cohort partitions or stock gaps in the browser.
 */
import type {
  HabitatDonutEvidence,
  HabitatParcProduitsSection,
  HabitatProduitKey,
  HabitatStockYearEvidence,
} from '@/fiche/content/habitatParcSocialProduits'
import type { ContentSource, TextBlock } from '@/fiche/content/themeContent'
import { text } from '@/fiche/content/themeContent'
import fixture from './produits-data.json'
import { PRODUIT_COLORS } from './produitsColors'

const GROUPS = fixture.meta.groups as readonly HabitatProduitKey[]
const COHORTS = fixture.meta.cohorts as readonly string[]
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

const SURVIVOR_CAVEAT = 'Les cohortes lisent le stock survivant au 1er janvier 2025, pas la production historique. La courbe montre le parc total existant à chaque date.'

interface CommuneRow {
  g: number[]
  h: number[][]
  s: number[]
}
const ROWS = fixture.communes as unknown as Record<string, CommuneRow>

function aggregate(codes: readonly string[]) {
  const groups = GROUPS.map(() => 0)
  const cohorts = COHORTS.map(() => GROUPS.map(() => 0))
  const stock = YEARS.map(() => 0)
  let found = 0
  for (const code of codes) {
    const row = ROWS[code]
    if (!row) continue
    found += 1
    row.g.forEach((value, index) => { groups[index] += value })
    row.h.forEach((bin, index) => bin.forEach((value, j) => { cohorts[index][j] += value }))
    row.s.forEach((value, index) => { stock[index] += value })
  }
  return { groups, cohorts, stock, found }
}

function donut(scopeName: string, groups: readonly number[]): HabitatDonutEvidence {
  return {
    scopeName,
    total: groups.reduce((sum, value) => sum + value, 0),
    segments: GROUPS.map((key, index) => ({
      key,
      label: PRODUIT_LABELS[key],
      count: groups[index] ?? 0,
      color: PRODUIT_COLORS[key],
    })),
  }
}

function stockLine(stock: readonly number[]): readonly HabitatStockYearEvidence[] {
  // A year with no reporting commune is a gap, never zero and never interpolated.
  const reported = stock.some((value) => value > 0)
  return YEARS.map((year, index) => ({
    year,
    total: reported ? (stock[index] ?? 0) : null,
  }))
}

function proseFor(comparisonNone: boolean, cohortGap: boolean): readonly TextBlock[] {
  const blocks: readonly TextBlock[] = [
    [text('Le parc social se lit ici par produit. Les codes 10 et 11 suivent l’année de première mise en location : avant 2008 ils désignent le très social (PLA-I, PLA-LM, PLATS), ensuite le PLAI. Les autres produits suivent la classification du fichier détaillé.')],
    [text(SURVIVOR_CAVEAT), text(' Les deux mesures ne répondent donc pas à la même question : la répartition décrit le parc qui subsiste, la courbe décrit le parc en place à chaque date.')],
  ]
  return comparisonNone ? blocks : [
    ...blocks,
    [text(cohortGap
      ? 'Le groupe comparé n’apporte aucune observation pour une ou plusieurs années : le trait interrompu marque les vintages non renseignés.'
      : 'Le groupe comparé est additionné commune par commune, au même niveau que le territoire suivi.')],
  ]
}

export interface HabitatProduitsSectionInput {
  territory: { type: 'commune' | 'epci' | 'departement'; code: string; name: string }
  focalCodes: readonly string[]
  comparisonCodes: readonly string[] | null
  comparisonLabel: string | null
  comparisonNone: boolean
}

export function buildHabitatProduitsSection(input: HabitatProduitsSectionInput): HabitatParcProduitsSection {
  const focal = aggregate(input.focalCodes)
  const comparison = input.comparisonNone || input.comparisonCodes === null
    ? null
    : aggregate(input.comparisonCodes)
  const hasGap = (comparison?.stock ?? focal.stock).some((value) => value <= 0)
  const label = input.territory.type === 'commune'
    ? 'Les produits du parc social'
    : input.territory.type === 'epci'
      ? 'Les produits du parc social intercommunal'
      : 'Les produits du parc social départemental'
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
        donut: input.comparisonNone ? 'Les produits du parc social' : `Les produits du parc · ${input.territory.name}`,
        comparison: 'Les produits du groupe comparé',
        trajectory: 'Le parc social par cohorte et par produit',
      },
      focalDonut: donut(input.territory.name, focal.groups),
      comparisonDonut: comparison ? donut(input.comparisonLabel ?? 'Groupe comparé', comparison.groups) : null,
      cohortBins: COHORTS.map((label, index) => ({ label, counts: focal.cohorts[index] ?? [] })),
      stockLine: stockLine(focal.stock),
      prose: proseFor(input.comparisonNone, hasGap),
      sources: SOURCES,
      survivorCaveat: SURVIVOR_CAVEAT,
      footerNote: 'Prototype #1039 · données d’exploration, hors publication. Comptes communaux, sans données au logement. Vintages vérifiés sur le contenu des fichiers ; aucun vintage manquant n’est interpolé.',
    },
    provenance: SOURCES.map((source) => `${source.source} ${source.version}`),
    lecture: null,
    explorationTargets: [],
  }
}
