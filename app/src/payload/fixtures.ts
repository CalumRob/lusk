/**
 * Synthetic fixture JSONs for the payload layer — the app's mirror of the R
 * fixture (pipeline/tests/testthat/helper-fixture.R + test-contract-payload.R).
 *
 * Same fixture in both languages (docs/architecture.md §Testing): 4 communes
 * across 2 EPCIs in 2 départements + la région (9 territoires), covering the
 * four Story quadrants, a rank tie, NA ranks, a missing theme and the
 * run-report variants. The values locked by the R contract test are
 * mirrored exactly (territoire codes, noms, populations, densités, ranks).
 * #894: no apercu fixture anymore — the apercu.json browser projection is
 * retired (the R-side apercu table/parquet contract is mirrored R-side only).
 *
 * These are producer-shaped rows. They feed the validators (app's half of
 * validate_payload()) and explicitly injected in-memory store tests; they do
 * not exercise or recreate numerical JSON networking.
 */

import type { Fichier } from './loader'
import type {
  RaisonSaillance,
  RunReport,
  Sexe,
  Territoire,
  TerritoireType,
  Theme,
  Vintage,
} from './types'
import type { CelluleStatus } from './celluleStatus'

// --- Test-only v1 payload fixture shapes (removed from payload/types.ts) ---

/** Narrow factual descriptor copied from the validated native theme API read.
 * It is deliberately not a second metadata projection: only the producer's
 * resource label/shape/axes needed to bind already-validated rows are retained. */
interface NativeThemeFactAxis {
  name: string
  key: string
  label?: string
  order?: number
  unit?: string | null
}

export interface NativeThemeFactContract {
  label?: string
  unit?: string
  direction?: string
  comparisonFacet?: string
  allowedLevels?: string[]
  shapes?: string[]
  axes?: NativeThemeFactAxis[]
  axisKind?: string
  axisValues?: string[]
  axisNumericValues?: Array<number | null>
  completeness?: string
  denominatorSemantics?: string
  descriptorVersion?: string
  contentVersion?: string
  referenceContentVersion?: string
  comparisonPoint?: { detail: string; sex: string | null; direction: string; unit: string } | null
}

/**
 * The four vintage columns every dated row of the payload carries (indicateurs
 * AND the Économie Stories — issue #120): source · version · the two ISO dates
 * (the reference null for a rolling base, ADR-0009). A no-record ordered-series
 * axis keeps descriptor identity but has no observation clock. The stamp
 * pattern the fiche's freshness promise reads (formaterVintage, selectors.ts).
 */
export interface VintageStamp {
  vintage_source: string
  vintage_version: string
  /**
   * The reference date — null for a rolling base (DPE: ADR-0009, spec #12).
   * #408: publication can be null too (the ORT rows' continuous-follow
   * contract #175); both are null only when an ordered-series axis has no row.
   */
  vintage_date_reference: string | null
  /** The publication date — null for a continuous-follow source (ORT, #175). */
  vintage_date_publication: string | null
  /** Complete source lineage for SQL-backed read-model facts. */
  fact_sources?: Array<{ sourceId: string; source: string; version: string; vintageId?: string;
    referenceDate: string | null; publicationDate: string | null; lineage?: Record<string, unknown> }>
}

/** One facts row per (territoire × key × detail × sex × dimension). */
export interface Indicateur extends Omit<VintageStamp, 'vintage_version'> {
  /** Null only for a legacy ordered-series axis with no observation row. */
  vintage_version: string | null
  territoire: string
  type: TerritoireType
  theme: Theme
  key: string
  detail: string | null
  /** The sex dimension (issue #390) — carried by the sex-split indicators (structure_age). */
  sex?: Sexe | null
  /** Optional analytical dimension for multi-axis indicator facts. */
  dimension?: string | null
  /** The exact native API descriptor for this fact's resource, when acquired. */
  nativeContract?: NativeThemeFactContract
  /** Producer-declared numeric coordinate for an ordered-series observation. */
  numericAxisValue?: number | null
  value: number | null
  unit: string
  /** Contextual explanation for an unavailable value (pipeline-owned fact). */
  rider?: string | null
  /** Optional typed lineage carried by the ordered-series API adapter. */
  observation_status?: 'measured' | 'missing'
  /** Producer-owned availability state for semantic scalar observations. */
  fact_status?: CelluleStatus
  /** Producer-declared profile denominator semantics, when supplied by the API. */
  denominator_semantics?: string | null
  /** Producer-owned evidence counts for scalar facts; null means not declared. */
  support_count?: number | null
  denominator_count?: number | null
  observation_period?: string | null
  source_id?: string | null
  vintage_id?: string | null
  /** Raw flattened clocks for a legacy ordered-series point, including no-record axes. */
  source_version?: string | null
  source_reference_date?: string | null
  source_publication_date?: string | null
  /** Observation-specific immutable provenance components from the owned series API. */
  provenance_revisions?: Array<{ revision_id: string; source_id: string; vintage_id: string;
    name?: string; dataset_name: string; version: string; reference_date: string;
    publication_date: string; revision_hash: string }>
  native_series_comparison?: { statistic: 'median' | 'mean'; status: 'available' | 'unavailable';
    value: number | null; min: number | null; max: number | null; eligible_count: number; missing_count: number }
  /** Marks a factual point from the owned ordered-series adapter, even when its axis is not comparable. */
  native_ordered_series_fact?: true
  native_scalar_comparison?: { status: 'available' | 'unavailable'; statistic: 'median' | 'mean';
    value: number | null; eligible_count: number; missing_count: number; rank: number | null;
    rank_size: number | null; rank_ties: number | null }
  /**
   * The direction-aware ordinal position (ADR-0015): 1 = best, an integer ≥ 1,
   * ties share the rank and the next rank skips (1, 1, 3). null = no
   * comparison group at that level. Each rank carries its group size in the
   * matching `rang_*_n` column.
   *
   * #892 — legacy fixed-scope columns: retained on the type because committed
   * JSON still carries them (validation accepts both forms) and the
   * ordered-series adapter still populates the producer-declared `rank_field`
   * at its comparison coordinate only. They are NO LONGER a browser fallback:
   * no chip is rendered from them, and future static JSON projections omit all
   * six columns.
   */
  rang_epci: number | null
  rang_dep: number | null
  rang_reg: number | null
  /** The group size of each rank column — the non-NA members of the group. */
  rang_epci_n: number | null
  rang_dep_n: number | null
  rang_reg_n: number | null
  /** Rank returned by the acquired comparison API with its declared exact scope. The ONLY rank the UI renders a chip from (#892). */
  comparaisonApi?: { rang: number | null; taille: number | null; portee: string | null; direction?: 'high' | 'low';
    /** Producer-served tie count at this rank, itself included; > 1 renders the « = » marker. */
    ties?: number | null
    reference?: { kind: 'median' | 'mean'; value: number; eligibleMembers?: readonly string[] } }
}

/**
 * The Story row per territoire (schema name kept: histoires) — the RESOLVED
 * reading per (territoire, groupe) (issue #312, parent #308): the pipeline
 * selects the story and the salience; the payload carries ONE reading per
 * fiche subgroup, never the candidate pool. Discriminated by `theme`.
 */

/**
 * The identity columns every resolved reading carries (issue #312): the
 * territory, its fiche subgroup (`groupe` — the explicit join the app never
 * infers, US10), the SELECTED story key and the salience reason (`defaut` for
 * the always-on reading, the declared reason when a salience candidate fired).
 */
interface LectureResolueBase {
  territoire: string
  type: TerritoireType
  theme: Theme
  /** The fiche subgroup this reading belongs to — the (territoire, groupe) identity. */
  groupe: string
  story_key: string
  /** Pourquoi cette lecture est choisie — « defaut » ou la raison de saillance déclarée. */
  salience_reason: RaisonSaillance
}

interface HistoireDemographie extends LectureResolueBase {
  theme: 'demographie'
  story_key: 'trajectoire-demographique'
  solde_naturel: number
  solde_migratoire: number
  /** Annualized per-mille rates (ADR-0011) — the two forces the reading crosses. */
  taux_solde_naturel: number
  taux_solde_migratoire: number
  classification: string
  /**
   * The inter-censal window the rates annualize ("2017-2023") — dates the
   * story title. Null until the pipeline publishes it (issue #113): the
   * undated title is the honest fallback, never an invented period.
   */
  periode: string | null
}

interface HistoireHabitat extends LectureResolueBase {
  theme: 'habitat'
  story_key: 'etat-energetique-du-parc'
  /** Classification + parts de justification null sous le seuil n < 30 (suppression, R contract). */
  classification: string | null
  part_passoires: number | null
  part_abc: number | null
  n_dpe: number
}

/**
 * The Économie Story row (issue #120, RESOLVED by #312) — ONE row per
 * (territoire, groupe), the top-5 folded into flat params (top1_*..top5_*:
 * the reading content — the LQ for the specialisation reading; the rank is the
 * index, never a column).
 * A territory with fewer than five activities carries only its real ones (no
 * padding — the columns beyond stay null). Discriminated by `story_key` :
 * « ce que la commune abrite » (communes/EPCIs/départements, groupe
 * sante-et-taille). The activity label comes ALWAYS from the payload, never
 * hard-coded. Each row wears its vintage stamp (issue #74).
 */
interface HistoireEconomie extends LectureResolueBase, VintageStamp {
  theme: 'economie'
  story_key: 'ce-que-la-commune-abrite'
  /** La matière de la lecture — le top-5 replié (le rang est l'index). */
  top1_activity_code: string | null
  top1_activity_label: string | null
  /** La spécialisation (LQ). */
  top1_lq: number | null
  top1_n: number | null
  /** La part du parc breton — null pour la lecture de spécialisation. */
  top1_part_parc: number | null
  top2_activity_code: string | null
  top2_activity_label: string | null
  top2_lq: number | null
  top2_n: number | null
  top2_part_parc: number | null
  top3_activity_code: string | null
  top3_activity_label: string | null
  top3_lq: number | null
  top3_n: number | null
  top3_part_parc: number | null
  top4_activity_code: string | null
  top4_activity_label: string | null
  top4_lq: number | null
  top4_n: number | null
  top4_part_parc: number | null
  top5_activity_code: string | null
  top5_activity_label: string | null
  top5_lq: number | null
  top5_n: number | null
  top5_part_parc: number | null
}

/**
 * #1048 slice 3 — the Mobilité snapshot reading is RETIRED. There is no
 * `HistoireMobilite` shape any more: the theme stays canonical but owns no
 * resolved reading, so `Histoire` admits no Mobilité member. The retired
 * fields (the two snapshot losses, the delta, the isolation depth and the 20-bin
 * distribution signature, and the salience classification) and both retired story keys are gone from the
 * app contract. A legacy row still served before the republish is ignored by
 * the validator, never read as a figure (CONTEXT.md §Story — retired product
 * concept; §Lecture).
 */

/**
 * The Milieux Story row (issue #174, ADR-0014, re-keyed by spec #225) —
 * « Se densifier, s'étaler, ou s'en aller », the single Story of the fifth
 * theme: ONE row per territory, the reading by the SIGNS alone (threshold 0).
 * The pivot (spec #225) replaces the CONSOENAF flow columns with the OCS-GE
 * STATES (the stock of artificialized land at each millésime, IGN
 * OCS-GE Artificialisation NG v2.0) — renaturation becomes measurable
 * (artif_m3 < artif_m2) and the per-capita figure exists for every territory
 * (no NA hole). The two forces: Δpopulation (from the Démographie série
 * historique — the population-sourcing rule of ADR-0014) and the per-capita
 * state trajectory `trajectoire_artif_par_habitant` (M3/M2 per-capita ratio).
 * The two windows are named separately (the two-clocks discipline):
 * `periode_pop` (the shared population window, the RP bracketing rule —
 * 2017 initial, 2023 final) and `periode_artif` (the per-département OCS-GE
 * state window; a span with per-dépt dates for cross-département EPCIs and
 * the région). Invariant locked by the contract:
 * sign(ratio − 1) = sign(delta) with delta = artif_m3_par_habitant −
 * artif_m2_par_habitant — the classification and the graph can never
 * disagree. The states and the trajectory are nullable in two honest cases
 * (the pipeline's discovery #243): M2 = 0 (102 real communes, ~8 % — the
 * ratio M3/0 is UNDEFINED, the trajectory and the classification are null,
 * never an invented infinite ratio) and the absent-state hole (a territory
 * whose data is missing — all states null, classification null). When the
 * states are present and M2 per-capita > 0, everything is a number and the
 * invariant holds. Classification null = incomplete window (never an
 * invented reading).
 */
interface HistoireMilieux extends LectureResolueBase {
  theme: 'milieux'
  story_key: 'se-densifier-setaler-ou-sen-aller'
  /** La fenêtre partagée de la population (le bracket RP — "2017-2023"). */
  periode_pop: string
  /**
   * La fenêtre des états OCS-GE (le span par département pour les agrégats
   * multi-dépt). Null quand le territoire n'a AUCUNE donnée OCS-GE (le trou
   * NA honnête — pas de fenêtre sans états) ; la fenêtre de population, elle,
   * existe toujours.
   */
  periode_artif: string | null
  delta_population: number
  /**
   * Le taux annuel de variation de la population (‰/an) — la force population
   * du quadrant, annualisée et normalisée par la population moyenne du bracket
   * INSEE ((pop_debut + pop_fin) / 2, la même convention que Démographie,
   * ADR-0011). Null quand la population moyenne est nulle (le 0 réel des
   * villages détruits — jamais une division par zéro, jamais un taux inventé).
   * Le delta brut reste publié à côté (le prose le cite) ; la classification
   * lit le signe seul du delta — identique pour le compte et pour le taux.
   */
  taux_variation_population: number | null
  /** La surface artificialisée à l'état initial (M2), en ha — null si la donnée manque. */
  artif_m2: number | null
  /** La surface artificialisée à l'état final (M3), en ha — null si la donnée manque. */
  artif_m3: number | null
  /** La surface artificialisée par habitant à M2, en m²/hab — null si la donnée manque. */
  artif_m2_par_habitant: number | null
  /** La surface artificialisée par habitant à M3, en m²/hab — null si la donnée manque. */
  artif_m3_par_habitant: number | null
  /**
   * Le ratio M3/M2 par habitant — la trajectoire, la seconde force de la
   * lecture. Null quand M2 par habitant est nul (le ratio est indéfini —
   * découverte #243) ou quand les états manquent ; non négatif sinon (0 = la
   * renaturation complète, M3 nul).
   */
  trajectoire_artif_par_habitant: number | null
  classification: string | null
}

export type Histoire = HistoireDemographie | HistoireHabitat | HistoireEconomie | HistoireMilieux

/**
 * The programme sigles of the payload contract (ADR-0013, the ANCT/DGALN
 * sources declared in the source registry): the two commune labels (ACV,
 * PVD), the two EPCI contracts (CRTE, Territoires d'industrie) and the ORT
 * tool-badge (commune + EPCI rows). « Territoires d'industrie » is the sigle
 * provisional — the programme is officially named without an acronym (PRD
 * #162). The app's badge vocabulary (sigle → French nom) lives in the display
 * layer (fiche/apercu.ts), never here.
 */
const SIGLES_PROGRAMMES = [
  'ACV',
  'PVD',
  'CRTE',
  "Territoires d'industrie",
  'ORT',
] as const

type SigleProgramme = (typeof SIGLES_PROGRAMMES)[number]

/**
 * One membership row (ADR-0013) — a territoire × programme at the programme's
 * ANCHOR level: ACV/PVD commune rows, CRTE/TI EPCI rows, ORT commune + EPCI
 * rows. Since #893 this shape is only RE-DERIVED app-side by the fiche
 * (programmesPourTerritoire) from the theme's `couverture_programmes` fact
 * rows — it is no longer read from the retired programmes.json file. A
 * labelled ACV/PVD commune carries the « convention valant ORT » rider on
 * ITS label row (never a second ORT row). The ORT exception: freshness is the
 * per-row « Dernière actualisation » (vintage_date_reference never null)
 * while the publication source is null by contract (the stale page metadata
 * is never cited — manifest #175).
 */

/**
 * One subvention aggregate row (ADR-0013, issue #176, contrat révisé #305) —
 * precomputed by the pipeline and persisted as programmes_subventions.parquet
 * (the canonical serving-recovery input). Since #893 the browser no longer
 * reads the programmes.json projection of this table: the fiche/map consume
 * the theme's API-admitted `subventions_*` fact rows. The shape remains as
 * the in-memory mirror used to derive those fact rows in tests.
 * Commune rows carry the annual FULL per-policy-area split (programme_libl +
 * montant — every domaine, never a « autres » line), EPCI / département /
 * région rows the single annual total (programme_libl null). Every row wears
 * the SCDL weekly vintage stamp.
 */

/**
 * One native map membership entry (ADR-0013, #282) — acquired through the
 * API's producer-declared `anchored_membership` read (mapSemanticAcquisition),
 * never from a static file. `availability: 'no_record'` keeps a missing
 * record distinct from `member: false` (the neutral no-data state, never a
 * non-member invented).
 */
interface MapMembershipProgramme {
  territoire: string
  type: 'commune' | 'epci'
  sigle: SigleProgramme
  availability: 'observed' | 'no_record'
  member: boolean | null
  rider: string | null
  relationships?: Array<Record<string, unknown>>
  summaries?: Array<Record<string, unknown>>
}

/**
 * The programmes section of the assembled payload — the NATIVE API map cohort
 * only (`mapMemberships`, plus `mapGrantFacts` on the payload root). The
 * static programmes.json file contract (the { membres, subventions } object,
 * issue #178/#179) is RETIRED (#893): no loader, validator or map fallback
 * reads it anymore, and no fallback from API failure to the old JSON exists.
 */
export interface ProgrammesPayload {
  mapMemberships?: MapMembershipProgramme[]
}

export interface PayloadFixture {
  territoires: Territoire[]
  territoryMetadata?: import('./types').TerritoryMetadata | null
  indicateurs: Indicateur[]
  histoires: Histoire[]
  runReport: RunReport | null
  vintages: Vintage[] | null
  programmes: ProgrammesPayload | null
  mapGrantFacts?: Indicateur[]
}


/** 9 territoires — codes, noms and EPCI/département ladder from the R fixture. */
export const territoiresFixture: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A1', departement: '22', epci: '200000001' },
  { territoire: '22002', type: 'commune', nom: 'Commune D', departement: '22', epci: '200000001' },
  { territoire: '29001', type: 'commune', nom: 'Commune B', departement: '29', epci: '200000002' },
  { territoire: '29002', type: 'commune', nom: 'Commune C', departement: '29', epci: '200000002' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', departement: '22', epci: null },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', departement: '29', epci: null },
  { territoire: '22', type: 'departement', nom: 'Département 22', departement: '22', epci: null },
  { territoire: '29', type: 'departement', nom: 'Département 29', departement: '29', epci: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
]

/**
 * Démographie indicateurs. Values mirror the committed payload (the R
 * fixture's output): the densite rows carry the rank tie (29001 = 29002,
 * both 0.25 dans l'EPCI) and the NA-rank ladder (EPCI: rang_epci null;
 * département: rang_dep null; région: all null). structure_age for 22001
 * exercises the multi-value key (detail = tranche d'âge).
 */

/** The ménages source — its own vintage (the reference source of taille_menages). */


/**
 * Histoires — the rate-quadrant story (ADR-0011): the two annualized
 * per-mille rates (taux_solde_*) cross at 0; classification is their signs.
 * Rates mirror the R fixture output (solde / 6 ans / population moyenne
 * × 1000, population moyenne = (pop_prec + pop) / 2).
 */

/** Run report all-frais (the committed shape, CONTEXT.md §Run report). */
export const runReportFraisFixture: RunReport = {
  mode: 'full',
  timestamp: '2026-08-03T22:03:28Z',
  statuts: [
    { id: 'serie_historique', mode: 'cron', status: 'frais' },
    { id: 'menages', mode: 'cron', status: 'frais' },
    { id: 'age_detail', mode: 'cron', status: 'frais' },
    { id: 'epci', mode: 'cron', status: 'frais' },
  ],
}

/** Run report variant with one failed source (the freshness line's échec branch). */

/** Run report variant with a manual source (the freshness line's « à traiter » branch). */

/**
 * The shared vintage table (vintages.json) — one row per dataset of the run.
 * The Démographie story cites ITS two datasets from here: the série
 * historique (rates) and the base des EPCI (the nuage's comparison groups).
 */
export const vintagesFixture: Vintage[] = [
  {
    id: 'serie_historique',
    source: 'INSEE — Série historique du recensement',
    version: '2023',
    licence: 'lov2',
    date_reference: '2023-01-01',
    date_publication: '2026-06-30',
  },
  {
    id: 'menages',
    source: 'INSEE — Ménages (dossier complet)',
    version: '2023',
    licence: 'lov2',
    date_reference: '2023-01-01',
    date_publication: '2026-06-30',
  },
  {
    id: 'age_detail',
    source: 'INSEE — Population par sexe et âge (PRINC)',
    version: '2023',
    licence: 'lov2',
    date_reference: '2023-01-01',
    date_publication: '2026-06-30',
  },
  {
    id: 'epci',
    source: 'INSEE — Base des EPCI à fiscalité propre au 01/01/2025',
    version: '2025',
    licence: 'lov2',
    date_reference: '2025-01-01',
    date_publication: null,
  },
  {
    id: 'consoenaf',
    source:
      "Cerema — Consommation d'espaces naturels, agricoles et forestiers (CONSOENAF) 2011-2025 : indicateurs communaux (Fichiers Fonciers)",
    version: '2025',
    licence: 'lov2',
    date_reference: '2025-01-01',
    date_publication: '2026-07-24',
  },
]

/** A second theme (habitat) — for the payload-driven tab bar (ADR-0007).
 *  Keyed on the real habitat payload (fixture contract scenario):
 *  the seven registered keys, the 22001 commune carrying the full detail set
 *  (mix_logements 3, statut 4 — HLM comprise —, age_du_bati 6, type 2,
 *  prix_m2 pooled + 5 vintages, part_passoires, distribution_dpe A–G — every
 *  detail the app labels), the région 53 its scalars. DPE rows wear the
 *  rolling-base reference (null —
 *  ADR-0009), like the committed payload. */

/** DVF — la médiane prix au m² (la référence du millésime le plus récent). */

/** DPE — la base roulante (ADR-0009) : la référence est null, jamais inventée. */







/**
 * Économie fixture — the three indicator keys and the two Story keys, VALUES
 * extracted from the real reshaped payload (fixture contract scenario,
 * run 2026-08-06, issue #131): one commune (22001), one
 * EPCI (the real 200027027 rows, remapped to the fixture's 200000001), the
 * département 22 and the région 53. Nothing invented — every label, value and
 * vintage is copied from the committed payload.
 */

/** Flores A88 — the reference source of effectifs_salaires. */

/** RP emploi — the reference source of chomage. */

/** SIRENE régional — the reference source of eco_activites AND the two Stories. */

/**
 * The three Économie indicators (issue #131): « Taille » (effectifs_salaries,
 * Flores A88), « santé » (chomage, RP) and « verdure » (eco_activites, SIRENE ×
 * EGSS) — FIXED multiplicity: one line per territory, the contract order
 * effectifs_salaries → chomage → eco_activites (INDICATEURS_ECONOMIE, theme_economie.R).
 */

/**
 * The two Économie Stories (issue #120, RÉSOLUES par #312) — UNE lecture par
 * (territoire, groupe) : « ce que la commune abrite » (la spécialisation LQ,
 * communes/EPCIs/départements — groupe sante-et-taille). La structure verte est
 * un sous-groupe indicateur silencieux, sans lecture. Le top-5 est replié dans la ligne (top1_*..top5_* — le
 * rang est l'index). Labels et nombres réels du payload reshapé — jamais codés
 * en dur.
 */

/**
 * Mobilité fixture (issue #142) — VALUES extracted from the REAL committed payload
 * (fixture contract scenario, run 2026-08-06,
 * issues #139/#140/#141) : la commune 22001, l'EPCI 200027027 (remappé sur le
 * 200000001 du fixture), le département 22 et la région 53 — plus la commune 22002
 * (les lignes réelles de la commune saillante 22055, remappées) pour exercer la
 * saillance vélo. Rien d'inventé — chaque valeur et estampille est copiée du payload.
 */

/** L'étage demande — le cube RP exploitation principale (LOG T12). */
const vintageVoituresMobilite = {
  vintage_source:
    "INSEE — Recensement de la population, exploitations principales (Logements) — tableau LOG T12 « Équipement automobile des ménages » (le jeu DS_RP_LOGEMENT_PRINC, la dimension CARS)",
  vintage_version: '2023',
  vintage_date_reference: '2023-01-01',
  vintage_date_publication: '2026-07-29',
}

/** L'étage réseaux — l'extrait OSM Geofabrik (ODbL, ADR-0001). */
const vintageReseauxMobilite = {
  vintage_source:
    "OpenStreetMap — réseaux routier/cyclable/piéton (extrait Geofabrik Bretagne) — © OpenStreetMap contributors, licence ODbL 1.0 (ADR-0001)",
  vintage_version: '2026-08',
  vintage_date_reference: '2026-08-05',
  vintage_date_publication: '2026-08-06',
}

const vintageSurfaceReseauxMobilite = {
  vintage_source:
    'IGN — OCS GE v2.0 (Nouvelle Génération) — occupation du sol et usage des réseaux routiers en Bretagne',
  vintage_version: '2023–2025',
  vintage_date_reference: '2023-01-01',
  vintage_date_publication: '2026-07-03',
}

/** Le sous-bloc — la base GTFS Korrigo (ODbL). */
const vintageOffreTcMobilite = {
  vintage_source:
    "Bretagne Mobilité — Korrigo : base multimodale GTFS des transports publics en Bretagne (les 24+ réseaux : BreizhGo TER/car/maritime + les réseaux urbains STAR, Bibus, QUB, TUB, MAT, Izilo, TBK, Kicéo…)",
  vintage_version: '2026-02',
  vintage_date_reference: '2026-02-03',
  vintage_date_publication: '2026-02-03',
}

/** Le sous-bloc — le fichier consolidé IRVE (Licence Ouverte). */
const vintageBornesMobilite = {
  vintage_source:
    "Etalab / data.bretagne.bzh — Fichier consolidé des Bornes de Recharge pour Véhicules Électriques (IRVE), schéma 2.2.0",
  vintage_version: '2026-07',
  vintage_date_reference: '2026-07-28',
  vintage_date_publication: '2026-08-04',
}

/** Le sous-bloc — le hub Ecolab (ODbL, producteur OSM) pris tel quel. */
const vintageStationnementVeloMobilite = {
  vintage_source:
    "Ecolab — Nombre de places de stationnement vélo pour 1 000 hab. (hub d'indicateurs territoriaux de transition écologique ; source OSM : Base Nationale du Stationnement Cyclable)",
  vintage_version: '2022-2025',
  vintage_date_reference: '2025-01-01',
  vintage_date_publication: '2026-02-03',
}

/**
 * La figure « L'offre cyclable » (issue #232, PRD #226) — la clé multi-mesures
 * du sous-bloc : les longueurs protégé/partagé/total (km, GÉOMÉTRIE UNIQUE —
 * la convention du ratio, ADR-0016) et les km / 1 000 hab précomputés. Les
 * valeurs : la région porte les chiffres verrouillés par l'e2e de #231
 * (protégé 3 290,5 + partagé 1 622,7 = total 4 913,2 km ; 0,961333 /
 * 0,474091 km / 1 000 hab), l'EPCI et le département des valeurs réalistes
 * (total = protégé + partagé, la somme exacte du pipeline), et la commune
 * 22001 porte le ZÉRO — le fait de la commune sans aménagement, jamais une
 * ligne manquante, jamais supprimée. L'estampille est celle de la source de
 * référence osm_reseaux (l'horloge lente du ratio, #226 US6). Le ratio
 * « X % de l'infrastructure routière » n'est PAS dans le payload : l'app le
 * dérive des lignes existantes (total_longueur ÷ reseaux.c_longueur — la
 * règle du « dans l'EPCI : X % » d'ADR-0015, jamais une seconde mesure).
 */
const indicateursOffreCyclableFixture: Indicateur[] = [
  // ---- 22001 — la commune SANS aménagement : le zéro porté (un fait)
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'offre_cyclable', detail: 'protege_longueur', value: 0, unit: 'km', rang_epci: 21, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'offre_cyclable', detail: 'protege_km_1000', value: 0, unit: 'km / 1 000 hab', rang_epci: 20, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'offre_cyclable', detail: 'partage_longueur', value: 0, unit: 'km', rang_epci: 10, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'offre_cyclable', detail: 'partage_km_1000', value: 0, unit: 'km / 1 000 hab', rang_epci: 10, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'offre_cyclable', detail: 'total_longueur', value: 0, unit: 'km', rang_epci: 23, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  // ---- l'EPCI X — des valeurs réalistes (total = protégé + partagé)
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'offre_cyclable', detail: 'protege_longueur', value: 21.4, unit: 'km', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 26, rang_reg_n: 61, ...vintageReseauxMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'offre_cyclable', detail: 'protege_km_1000', value: 0.764, unit: 'km / 1 000 hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 18, rang_reg_n: 61, ...vintageReseauxMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'offre_cyclable', detail: 'partage_longueur', value: 12.8, unit: 'km', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 30, rang_reg_n: 61, ...vintageReseauxMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'offre_cyclable', detail: 'partage_km_1000', value: 0.457, unit: 'km / 1 000 hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 28, rang_reg_n: 61, ...vintageReseauxMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'offre_cyclable', detail: 'total_longueur', value: 34.2, unit: 'km', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 28, rang_reg_n: 61, ...vintageReseauxMobilite },
  // ---- le département 22
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'offre_cyclable', detail: 'protege_longueur', value: 412.3, unit: 'km', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageReseauxMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'offre_cyclable', detail: 'protege_km_1000', value: 0.681, unit: 'km / 1 000 hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 4, ...vintageReseauxMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'offre_cyclable', detail: 'partage_longueur', value: 187.9, unit: 'km', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageReseauxMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'offre_cyclable', detail: 'partage_km_1000', value: 0.311, unit: 'km / 1 000 hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageReseauxMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'offre_cyclable', detail: 'total_longueur', value: 600.2, unit: 'km', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageReseauxMobilite },
  // ---- la région 53 — les valeurs verrouillées de l'e2e #231
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'offre_cyclable', detail: 'protege_longueur', value: 3290.494, unit: 'km', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'offre_cyclable', detail: 'protege_km_1000', value: 0.961333, unit: 'km / 1 000 hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'offre_cyclable', detail: 'partage_longueur', value: 1622.739, unit: 'km', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'offre_cyclable', detail: 'partage_km_1000', value: 0.474091, unit: 'km / 1 000 hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'offre_cyclable', detail: 'total_longueur', value: 4913.233, unit: 'km', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
]

const indicateursReseauxParHabitantFixture: Indicateur[] = ([
  ['22001', 'commune', [10.93466, 0.009688638, 134.8049]],
  ['22002', 'commune', [12.15354, 0, 34.35351]],
  ['200000001', 'epci', [11.5, 0.01, 80]],
  ['22', 'departement', [14.41002, 1.319009, 39.4495]],
  ['53', 'region', [13.50930, 1.443334, 27.37154]],
] as const).flatMap(([territoire, type, values]) =>
  ['t_km_1000', 'b_km_1000', 'c_km_1000'].map((detail, index) => ({
    territoire,
    type,
    theme: 'mobilite' as const,
    key: 'reseaux_par_habitant',
    detail,
    value: values[index] ?? null,
    unit: 'km / 1 000 hab.',
    rang_epci: null,
    rang_epci_n: null,
    rang_dep: null,
    rang_dep_n: null,
    rang_reg: null,
    rang_reg_n: null,
    ...vintageReseauxMobilite,
  })),
)

export const indicateursMobiliteFixture: Indicateur[] = [
  // 22001 — la commune réelle : ses rangs ordinaux dans SON EPCI (ADR-0021),
  // tailles portées (le « / Y »), plus aucun rang départemental ou régional.
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'offre_tc', detail: null, value: 0, unit: "%", rang_epci: 16, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOffreTcMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'bornes_recharge', detail: null, value: 0, unit: "bornes", rang_epci: 18, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageBornesMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'places_stationnement_velo_1000', detail: null, value: 0, unit: "places / 1 000 hab", rang_epci: 7, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageStationnementVeloMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'voitures_menage', detail: 'deux_plus', value: 0.482473250797723, unit: "%", rang_epci: 15, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageVoituresMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'voitures_menage', detail: 'sans_voiture', value: 0.0552161313870770, unit: "%", rang_epci: 27, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageVoituresMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'voitures_menage', detail: 'une_voiture', value: 0.4623106178152, unit: "%", rang_epci: 21, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageVoituresMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'reseaux', detail: 'b_longueur', value: 0, unit: "km", rang_epci: 23, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'reseaux', detail: 'c_longueur', value: 80.7826445294167, unit: "km", rang_epci: 16, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'reseaux', detail: 't_longueur', value: 0.742091680549188, unit: "km", rang_epci: 22, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'surface_reseaux_routiers', detail: null, value: 0.02050281367328652, unit: "%", rang_epci: 14, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSurfaceReseauxMobilite },
  // l'EPCI (les lignes réelles de 200027027, remappées) — un EPCI se classe
  // parmi TOUS les EPCIs bretons (rang_reg — ADR-0021)
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'offre_tc', detail: null, value: 0.327643092813083, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 41, rang_reg_n: 61, ...vintageOffreTcMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'bornes_recharge', detail: null, value: 17, unit: "bornes", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 32, rang_reg_n: 61, ...vintageBornesMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'places_stationnement_velo_1000', detail: null, value: 3.91577645725277, unit: "places / 1 000 hab", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 38, rang_reg_n: 61, ...vintageStationnementVeloMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'voitures_menage', detail: 'deux_plus', value: 0.471139230368514, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 27, rang_reg_n: 61, ...vintageVoituresMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'voitures_menage', detail: 'sans_voiture', value: 0.0599463471318512, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 48, rang_reg_n: 61, ...vintageVoituresMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'voitures_menage', detail: 'une_voiture', value: 0.468914422499635, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 28, rang_reg_n: 61, ...vintageVoituresMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'reseaux', detail: 'b_longueur', value: 18.8991188731007, unit: "km", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 28, rang_reg_n: 61, ...vintageReseauxMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'reseaux', detail: 'c_longueur', value: 1140.33803522539, unit: "km", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 38, rang_reg_n: 61, ...vintageReseauxMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'reseaux', detail: 't_longueur', value: 101.151799518313, unit: "km", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 15, rang_reg_n: 61, ...vintageReseauxMobilite },
  { territoire: '200000001', type: 'epci', theme: 'mobilite', key: 'surface_reseaux_routiers', detail: null, value: 0.02500971780818235, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 22, rang_reg_n: 61, ...vintageSurfaceReseauxMobilite },
  // le département 22 — parmi les départements (rang_reg, ADR-0021)
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'offre_tc', detail: null, value: 0.446562999011482, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageOffreTcMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'bornes_recharge', detail: null, value: 407, unit: "bornes", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageBornesMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'places_stationnement_velo_1000', detail: null, value: 8.82384784726984, unit: "places / 1 000 hab", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageStationnementVeloMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'voitures_menage', detail: 'deux_plus', value: 0.422902086572718, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 4, ...vintageVoituresMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'voitures_menage', detail: 'sans_voiture', value: 0.0946997418501721, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageVoituresMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'voitures_menage', detail: 'une_voiture', value: 0.48239817157711, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 3, rang_reg_n: 4, ...vintageVoituresMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'reseaux', detail: 'b_longueur', value: 69.2726674073839, unit: "km", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageReseauxMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'reseaux', detail: 'c_longueur', value: 25235.9917574462, unit: "km", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 3, rang_reg_n: 4, ...vintageReseauxMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'reseaux', detail: 't_longueur', value: 983.717420719418, unit: "km", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageReseauxMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'surface_reseaux_routiers', detail: null, value: 0.026814110149600914, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 4, ...vintageSurfaceReseauxMobilite },
  // la région 53 — aucun rang
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'offre_tc', detail: null, value: 0.572896439016138, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOffreTcMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'bornes_recharge', detail: null, value: 1918, unit: "bornes", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageBornesMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'places_stationnement_velo_1000', detail: null, value: 18.4989387483219, unit: "places / 1 000 hab", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageStationnementVeloMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'voitures_menage', detail: 'deux_plus', value: 0.402229632062882, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageVoituresMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'voitures_menage', detail: 'sans_voiture', value: 0.118268000112935, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageVoituresMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'voitures_menage', detail: 'une_voiture', value: 0.479502367824183, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageVoituresMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'reseaux', detail: 'b_longueur', value: 950.720513830103, unit: "km", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'reseaux', detail: 'c_longueur', value: 101353.736321719, unit: "km", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'reseaux', detail: 't_longueur', value: 6732.87001274969, unit: "km", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageReseauxMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'surface_reseaux_routiers', detail: null, value: 0.015630621893133537, unit: "%", rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSurfaceReseauxMobilite },
  ...indicateursReseauxParHabitantFixture,
  ...indicateursOffreCyclableFixture,
]

/** The exact incumbent static raccordement grid (11 points, in canonical order). */
const DETAILS_COURBE_RACCORDEMENT_FIXTURE = [
  't0000', 't0015', 't0030', 't0045', 't0060', 't0090',
  't0120', 't0180', 't0240', 't0300', 't0360',
] as const

/** A literal raccordement fixture slice copied after artefact promotion (#487). */

/** Synthetic fixture identity derived from the current producer source record; not a new data publication. */
const RACCORDEMENT_GTFS_FIXTURE_SOURCE = 'Lusk — matrice nationale de trajets GTFS planifiés entre arrêts communaux'
const RACCORDEMENT_GTFS_FIXTURE_VINTAGE = {
  id: 'raccordement_gtfs_national',
  label: 'Routage national GTFS',
  version: 'national-gtfs-outbound-v1',
  licence: 'ODbL et licences des flux sources',
  dateReference: '2026-10-10',
  datePublication: '2026-10-10',
} as const

const vintageRaccordementMobilite = {
  vintage_source: RACCORDEMENT_GTFS_FIXTURE_SOURCE,
  vintage_version: RACCORDEMENT_GTFS_FIXTURE_VINTAGE.version,
  vintage_date_reference: RACCORDEMENT_GTFS_FIXTURE_VINTAGE.dateReference,
  vintage_date_publication: RACCORDEMENT_GTFS_FIXTURE_VINTAGE.datePublication,
}

function pointRaccordementFixture(
  territoire: string,
  type: Indicateur['type'],
  detail: string,
  value: number | null,
  key: 'raccordement_courbe' | 'raccordement_reference' = 'raccordement_courbe',
): Indicateur {
  return {
    territoire,
    type,
    theme: 'mobilite',
    key,
    detail,
    value,
    unit: '%',
    rider: null,
    rang_epci: null,
    rang_epci_n: null,
    rang_dep: null,
    rang_dep_n: null,
    rang_reg: null,
    rang_reg_n: null,
    ...vintageRaccordementMobilite,
  }
}

function pointsRaccordementFixture(
  territoire: string,
  type: Indicateur['type'],
  values: readonly (number | null)[],
  key: 'raccordement_courbe' | 'raccordement_reference' = 'raccordement_courbe',
): Indicateur[] {
  if (values.length !== DETAILS_COURBE_RACCORDEMENT_FIXTURE.length) {
    throw new Error('La fixture du raccordement doit porter exactement 11 points publiés.')
  }
  return DETAILS_COURBE_RACCORDEMENT_FIXTURE.map((detail, index) =>
    pointRaccordementFixture(territoire, type, detail, values[index], key),
  )
}

function scalaireRaccordementFixture(
  territoire: string,
  type: Indicateur['type'],
  value: number | null,
  rang: Pick<Indicateur, 'rang_epci' | 'rang_epci_n' | 'rang_dep' | 'rang_dep_n' | 'rang_reg' | 'rang_reg_n'> = {
    rang_epci: null,
    rang_epci_n: null,
    rang_dep: null,
    rang_dep_n: null,
    rang_reg: null,
    rang_reg_n: null,
  },
  rider: string | null = value === null ? 'Non routée — aucune valeur mesurable publiée.' : null,
): Indicateur {
  return {
    territoire,
    type,
    theme: 'mobilite',
    key: 'raccordement_tc',
    detail: null,
    value,
    unit: '%',
    rider,
    ...rang,
    ...vintageRaccordementMobilite,
  }
}

export const indicateursRaccordementFixture: Indicateur[] = [
  // The subgroup's lead figure remains the published offre_tc indicator.
  { territoire: '22001', type: 'commune', theme: 'mobilite', key: 'offre_tc', detail: null, value: 0, unit: '%', rang_epci: 16, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOffreTcMobilite },
  { territoire: '200027027', type: 'epci', theme: 'mobilite', key: 'offre_tc', detail: null, value: 0.32764309281308279, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 41, rang_reg_n: 61, ...vintageOffreTcMobilite },
  { territoire: '22', type: 'departement', theme: 'mobilite', key: 'offre_tc', detail: null, value: 0.446562999011482, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageOffreTcMobilite },
  { territoire: '53', type: 'region', theme: 'mobilite', key: 'offre_tc', detail: null, value: 0.572896439016138, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOffreTcMobilite },
  scalaireRaccordementFixture('22001', 'commune', 0.00017075581917857464, {
    rang_epci: 30, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null,
  }),
  scalaireRaccordementFixture('200027027', 'epci', 0.04359749804131305, {
    rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 53, rang_reg_n: 61,
  }),
  scalaireRaccordementFixture('22', 'departement', 0.4420967567897238, {
    rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 4,
  }, 'Part de la population réellement mesurée par le réseau : 99,6 % (les communes non routées sont exclues du calcul).'),
  scalaireRaccordementFixture('53', 'region', 1, undefined, 'Part de la population réellement mesurée par le réseau : 98,9 % (les communes non routées sont exclues du calcul).'),
  ...pointsRaccordementFixture('22001', 'commune', [
    0.00017075581917857464, 0.00017075581917857464, 0.00017075581917857464,
    0.00017075581917857464, 0.00017075581917857464, 0.00017075581917857464,
    0.00017075581917857464, 0.00017075581917857464, 0.00017075581917857464,
    0.00017075581917857464, 0.00017075581917857464,
  ]),
  ...pointsRaccordementFixture('200027027', 'epci', [
    0.008044690902778755, 0.008660738999685672, 0.009152756470704142, 0.011645097652859683, 0.011645097652859683,
    0.04359749804131305, 0.10984392666300732, 0.29086765140532855,
    0.5329543215436799, 0.6193681885781575, 0.6534654684663129,
  ]),
  ...pointsRaccordementFixture('22', 'departement', [
    0.17486324377325208, 0.17909142728462654, 0.18917016180865387, 0.19356987703668257, 0.30038516933845644,
    0.4420967567897238, 0.5516964340168798, 0.7824174419313826,
    0.8277431586700633, 0.8655812960643294, 0.8699654708120458,
  ]),
  ...pointsRaccordementFixture('53', 'region', [
    0.0003992033327825081, 0.00047573904800006956, 0.0010361312355589571, 0.0023183943734652996, 0.004568080548042106,
    0.014584982185152652, 0.043124106720937444, 0.11412634770987166,
    0.21432087598604962, 0.24915854199462512, 0.2681051902231422,
  ], 'raccordement_reference'),
]

/**
 * #1048 slice 3 — les lignes du snapshot porté sont retirées : le thème
 * Mobilité ne publie plus de lecture résolue. Le symbole reste pour les specs
 * qui construisent un payload Mobilité, mais il ne porte aucune ligne.
 */
export const histoiresMobiliteFixture: Histoire[] = []

/** Le vintage CONSOENAF — le tampon de SA source de référence (manifest #171). */

/**
 * Le vintage OCS-GE d'artificialisation — le tampon de SA source (manifest
 * #234, amendé #243) : les HUIT archives millésimées « surfaces artificialisées »
 * du produit OCS GE Artificialisation v2.0 (IGN, Nouvelle Génération) de la
 * Géoplateforme (le DIFF est sorti — la couche différentielle n'est pas un
 * état). Le fixture exerce les couches de SES deux départements (22 : 2021/2025 ;
 * 29 : 2021/2024 — les paires de la spec), la région portant la citation
 * combinée de ses deux départements (le span multi-dépt, la discipline du
 * mélange).
 */



/**
 * Indicateurs Milieux (issue #172 + #173, re-keyés par la spec #225) — VALUES
 * mirror the histoires fixture (artif_m2_par_habitant / artif_m3_par_habitant
 * — l'état par habitant, m²/inhab, deux lignes par territoire : le millésime
 * M2 puis M3, detail = l'année de l'état pour les fenêtres simples, le nom de
 * l'état « M2 »/« M3 » pour la région dont la fenêtre est multi-dépt — le
 * span n'a pas de paire unique) et la série annuelle 2011-2024
 * conso_enaf_annuel (14 lignes pour 22001, detail = l'année — la forme
 * multi-lignes du contrat). La fenêtre et la trajectoire ZAN (conso_enaf_fenetre,
 * trajectoire_zan) sont MORTS avec les flux CONSOENAF : leurs lignes quittent
 * le bloc (la story porte la trajectoire). Les deux lignes de l'état partagent
 * le rang du territoire (l'état à M3, le même rang que la série annuelle).
 */

/**
 * Les Stories Milieux (issue #174, ADR-0014, re-keyées par la spec #225) —
 * « Se densifier, s'étaler, ou s'en aller » : une ligne par territoire, la
 * lecture par les signes (seuil 0), les deux forces (Δpopulation de la série
 * historique, trajectoire de la surface artificialisée par habitant — les
 * états OCS-GE) et les deux fenêtres nommées séparément (periode_pop, le
 * bracket RP partagé « 2017-2023 » ; periode_artif, la fenêtre des états par
 * département — le span multi-dépt pour la région). Depuis #306, la force
 * population du quadrant est le taux annuel pour mille
 * `taux_variation_population` (‰/an — le registre Démographie : delta / durée
 * / population moyenne × 1000) : les valeurs du fixture reprennent le contrat
 * R (signe identique au delta brut, qui reste publié pour le prose). Les
 * valeurs respectent l'invariant du contrat (sign(ratio − 1) = sign(delta))
 * et exercent les QUATRE lectures, cas de signes mélangés compris : 22002
 * grandit mais se densifie (ratio < 1, delta < 0), 200000002 se vide avec une
 * renaturation MESURÉE (artif_m3 < artif_m2, ratio < 1, delta < 0).
 */

/**
 * Programmes canonical tables (ADR-0013) — VALUES mirror the R-side contract
 * (theme_programmes.R / subventions.R), nothing invented: the five ANCT sigles declared in the source
 * registry (plus the SCDL source), the two anchor levels, the « convention valant
 * ORT » rider on the ACV label row (never a second ORT row for that commune),
 * the ORT rows carrying their per-row actualisation as date_reference
 * (publication null by contract), and the SCDL weekly vintage on the
 * subvention aggregates. Since #893 these tables are only persisted as the
 * two Parquets (programmes_membres / programmes_subventions — the
 * serving-recovery inputs) and re-derived app-side into the theme's fact rows
 * (indicateursProgrammesFixture below); the programmes.json file contract is
 * retired — no loader or validator reads it anymore.
 */

/** Le vintage des labels/contrats ANCT — le tampon de SA source (manifest #175). */




/**
 * Le vintage ORT — la version du JEU est dérivée du mois de l'actualisation
 * maximale des lignes (base `contenu_date`, #1113) ; chaque ligne garde sa date
 * de référence propre et la publication reste null (manifest #175).
 */

/**
 * Les lignes d'adhésion (ADR-0013) : ACV/PVD ancrées à la commune, CRTE/TI à
 * l'EPCI, ORT aux deux ancrages — la commune 29001 non labellisée et SON EPCI
 * (les lignes du fixture R : la convention signée porte les deux lignes). La
 * commune 22001 (ACV) porte le rider « convention valant ORT » sur SA ligne de
 * label, jamais une seconde ligne ORT. Triées par sigle (le tri R).
 */

/** Le vintage hebdomadaire SCDL — la source de référence des agrégats (#176). */

/**
 * Les agrégats de subventions (ADR-0013, #176, contrat révisé #305) : les
 * lignes communales portent la ventilation COMPLÈTE par domaine (programme_libl
 * + montant — le pipeline publie chaque domaine, plus jamais de ligne
 * « autres »), les lignes EPCI / département / région le total annuel unique
 * (programme_libl null). L'année de référence 2025 (la plus récente complète).
 * Triées par type puis territoire (le tri R) — mais les AXES d'une commune
 * sont DÉLIBÉRÉMENT dans l'ordre du payload R (non triés) : le tri décroissant
 * est l'affaire de l'app (issue #305), le fixture doit pouvoir le débusquer.
 */

/**
 * Le cohort NATIF de la carte pour l'onglet programmes (#282, #893) — la
 * forme produite par la lecture API déclarée `anchored_membership`
 * (mapSemanticAcquisition) : `member: true` pour un territoire couvert, null
 * quand l'enregistrement est absent (no_record — jamais false inventé). Les
 * sigles/ancrages suivent les lignes membres ci-dessus.
 */

/**
 * Les faits natifs de subvention de la carte (#893) — les lignes
 * `subventions_annuelles` admises par l'API au point de comparaison (2025),
 * que la carte lit via `mapGrantFacts` (ordered_series). Une ligne à
 * `value: null` reste ABSENTE de la carte — jamais un zéro inventé.
 */

/**
 * Les FAITS DU THÈME Programmes et subventions (#408) — le miroir app de la
 * publication R (construire_indicateurs_programmes) : les adhésions deviennent
 * l'indicateur catégoriel `couverture_programmes` (detail = sigle, value 1,
 * le rider « convention valant ORT » porté par la colonne rider, l'estampille
 * de SA source par ligne — les lignes ORT gardent leur actualisation par ligne
 * SANS date de publication), et les agrégats SCDL deviennent les deux clés
 * numériques `subventions_annuelles` (le total annuel poolé, dimension =
 * l'année) et `subventions_par_domaine` (la ventilation communale COMPLÈTE).
 * Les valeurs reprennent EXACTEMENT celles des tables membres/subventions du
 * fixture — la migration ne perd aucune valeur. Aucun rang : les faits
 * d'action publique ne sont pas un classement de désirabilité.
 */

/**
 * La DÉRIVATION EN ÉCHELLE (issue #181) — le fixture de l'échelle qui étend le
 * fixture partagé avec le cas transversal verrouillé par le PRD #162 : un EPCI
 * CROSS-DÉPARTEMENT (modèle du réel — Redon Agglomération, 35+56 : ses communes
 * s'étendent sur deux départements, sa ligne de référence ne porte QUE son
 * département « maison »). L'EPCI Z (200000003) porte la commune 22003
 * (département 22 — « Commune E », le nom du fixture R) et la commune 29003
 * (département 29 — « Commune F »). La dérivation compte les EPCIs d'un
 * département par l'APPARTENANCE de ses communes (les `epci` distincts des
 * communes du département), jamais par le champ `departement` de la ligne EPCI
 * — un EPCI transversal compte dans les DEUX départements. Les lignes
 * d'adhésion étendent le fixture : l'EPCI Z signe un CRTE (le contrat compte
 * dans 22 ET 29), ses deux communes non labellisées portent une convention ORT
 * signée (lignes commune + EPCI Z). La ventilation des subventions de la
 * commune 29003 est LARGE (7 domaines — la forme du contrat révisé #305 : la
 * ventilation COMPLÈTE par domaine, jamais de ligne « autres »), DÉLIBÉRÉMENT
 * non triée (l'app trie par montant décroissant, le fixture doit pouvoir le
 * débusquer), avec l'égalité 6 000 € (Enseignement / Tourisme) qui exerce le
 * départage par libellé. La commune 22003 porte sa propre ligne (Insertion) —
 * le total agrégé de l'EPCI Z (172 000) = la somme des deux communes, et la
 * part de contexte de 29003 n'est pas dégénérée. La commune 29001 porte une
 * ligne sans total agrégé pour SON EPCI (Y) — la part de contexte silencieuse.
 * Rien d'inventé — les valeurs suivent les conventions verrouillées côté R
 * (ADR-0013, #176).
 */

/** Le référentiel de l'échelle : le fixture partagé + l'EPCI Z transversal et ses deux communes. */

/**
 * The per-file charger built from a full fixture payload � the T2 test seam
 * (issue #298) : `PAYLOAD_CHARGER_KEY` becomes per-file, so component specs
 * drive the progressive store by injecting a charger that maps each file name
 * to its fixture section. A theme absent from the payload returns null (the
 * � 404 = table absente � contract, ADR-0013), so a fixture carrying only
 * demographie renders exactly one theme � the payload-driven tab bar
 * (ADR-0007) stays honest.
 */
export function chargerAvec(payload: import('./types').Payload): (fichier: Fichier) => Promise<unknown> {
  return async (fichier: Fichier) => {
    switch (fichier) {
      case 'territoires':
        return payload.territoires
      case 'territoires-metadata':
        return payload.territoryMetadata ?? null
      case 'run-report':
        return payload.runReport
      case 'vintages':
        return payload.vintages
    }
  }
}
