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
  ThemeMetadata,
  Vintage,
} from './types'
import type { CelluleStatus } from './celluleStatus'

// --- Test-only v1 payload fixture shapes (removed from payload/types.ts) ---

/** Narrow factual descriptor copied from the validated native theme API read.
 * It is deliberately not a ThemeMetadata projection: only the producer's
 * resource label/shape/axes needed to bind already-validated rows are retained. */
export interface NativeThemeFactAxis {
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
export interface LectureResolueBase {
  territoire: string
  type: TerritoireType
  theme: Theme
  /** The fiche subgroup this reading belongs to — the (territoire, groupe) identity. */
  groupe: string
  story_key: string
  /** Pourquoi cette lecture est choisie — « defaut » ou la raison de saillance déclarée. */
  salience_reason: RaisonSaillance
}

export interface HistoireDemographie extends LectureResolueBase {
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

export interface HistoireHabitat extends LectureResolueBase {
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
export interface HistoireEconomie extends LectureResolueBase, VintageStamp {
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
export interface HistoireMilieux extends LectureResolueBase {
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
export const SIGLES_PROGRAMMES = [
  'ACV',
  'PVD',
  'CRTE',
  "Territoires d'industrie",
  'ORT',
] as const

export type SigleProgramme = (typeof SIGLES_PROGRAMMES)[number]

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
export interface MembreProgramme {
  territoire: string
  type: 'commune' | 'epci'
  sigle: SigleProgramme
  /** Le rider « convention valant ORT » — TRUE sur les seules lignes de label ACV/PVD. */
  convention_valant_ort: boolean
  vintage_source: string
  vintage_version: string
  /** Date ISO — l'actualisation PAR LIGNE pour les lignes ORT, jamais null. */
  vintage_date_reference: string
  /** Date ISO, ou null pour les lignes ORT (la publication source est NA par contrat). */
  vintage_date_publication: string | null
}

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
export interface SubventionProgramme {
  territoire: string
  type: TerritoireType
  annee: number
  /** Le domaine (libellé) sur les lignes communales, null sur les lignes agrégat. */
  programme_libl: string | null
  montant: number
  vintage_source: string
  vintage_version: string
  vintage_date_reference: string
  vintage_date_publication: string
}

/**
 * One native map membership entry (ADR-0013, #282) — acquired through the
 * API's producer-declared `anchored_membership` read (mapSemanticAcquisition),
 * never from a static file. `availability: 'no_record'` keeps a missing
 * record distinct from `member: false` (the neutral no-data state, never a
 * non-member invented).
 */
export interface MapMembershipProgramme {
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
  themeMetadata?: Partial<Record<Theme, ThemeMetadata>>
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
const vintageDemographie = {
  vintage_source: 'INSEE — Série historique du recensement',
  vintage_version: '2023',
  vintage_date_reference: '2023-01-01',
  vintage_date_publication: '2026-06-30',
}

/** The ménages source — its own vintage (the reference source of taille_menages). */
const vintageMenages = {
  vintage_source: 'INSEE — Ménages (dossier complet)',
  vintage_version: '2023',
  vintage_date_reference: '2023-01-01',
  vintage_date_publication: '2026-06-30',
}

export const indicateursDemographieFixture: Indicateur[] = [
  // densite — 9 territoires, rangs ordinaux du R fixture (ADR-0015/0021 : une
  // commune se classe dans SON EPCI — rang_epci ; un EPCI ou un département
  // parmi ses pairs régionaux — rang_reg ; la région nulle part). L'ex æquo
  // 29001/29002 (150 dans l'EPCI Y) partage la 1re place — competition ranking.
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'densite', detail: null, value: 200, unit: 'hab/km²', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22002', type: 'commune', theme: 'demographie', key: 'densite', detail: null, value: 50, unit: 'hab/km²', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '29001', type: 'commune', theme: 'demographie', key: 'densite', detail: null, value: 150, unit: 'hab/km²', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '29002', type: 'commune', theme: 'demographie', key: 'densite', detail: null, value: 150, unit: 'hab/km²', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '200000001', type: 'epci', theme: 'demographie', key: 'densite', detail: null, value: 133.33333333333334, unit: 'hab/km²', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageDemographie },
  { territoire: '200000002', type: 'epci', theme: 'demographie', key: 'densite', detail: null, value: 150, unit: 'hab/km²', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageDemographie },
  { territoire: '22', type: 'departement', theme: 'demographie', key: 'densite', detail: null, value: 133.33333333333334, unit: 'hab/km²', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageDemographie },
  { territoire: '29', type: 'departement', theme: 'demographie', key: 'densite', detail: null, value: 150, unit: 'hab/km²', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageDemographie },
  { territoire: '53', type: 'region', theme: 'demographie', key: 'densite', detail: null, value: 144.82758620689654, unit: 'hab/km²', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  // structure_age — the multi-value key (issue #390) : 14 lignes pour 22001 —
  // 7 tranches d'âge × 2 sexes (F / M). `detail` reste la tranche ; `sex` porte
  // le sexe. Chaque part = effectif du sexe / population (ici 0.6 F / 0.4 M par
  // tranche, les 14 parts sommant à 1). Toutes les lignes partagent le rang du
  // scalaire (le même motif que la machinerie).
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '<15', sex: 'F', value: 0.18, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '15-24', sex: 'F', value: 0.09, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '25-39', sex: 'F', value: 0.12, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '40-54', sex: 'F', value: 0.09, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '55-64', sex: 'F', value: 0.03, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '65-79', sex: 'F', value: 0.06, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '80+', sex: 'F', value: 0.03, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '<15', sex: 'M', value: 0.12, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '15-24', sex: 'M', value: 0.06, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '25-39', sex: 'M', value: 0.08, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '40-54', sex: 'M', value: 0.06, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '55-64', sex: 'M', value: 0.02, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '65-79', sex: 'M', value: 0.04, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'structure_age', detail: '80+', sex: 'M', value: 0.02, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  // evolution_1968 — the long-run series (1968 → 2023), a fraction with unit '%'
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'evolution_1968', detail: null, value: 0.33333333333333331, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '22002', type: 'commune', theme: 'demographie', key: 'evolution_1968', detail: null, value: -0.33333333333333331, unit: '%', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '29001', type: 'commune', theme: 'demographie', key: 'evolution_1968', detail: null, value: 0.25, unit: '%', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '29002', type: 'commune', theme: 'demographie', key: 'evolution_1968', detail: null, value: -0.090909090909090912, unit: '%', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  { territoire: '200000001', type: 'epci', theme: 'demographie', key: 'evolution_1968', detail: null, value: 0.14285714285714285, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageDemographie },
  { territoire: '200000002', type: 'epci', theme: 'demographie', key: 'evolution_1968', detail: null, value: 0.052631578947368418, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageDemographie },
  { territoire: '22', type: 'departement', theme: 'demographie', key: 'evolution_1968', detail: null, value: 0.14285714285714285, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageDemographie },
  { territoire: '29', type: 'departement', theme: 'demographie', key: 'evolution_1968', detail: null, value: 0.052631578947368418, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageDemographie },
  { territoire: '53', type: 'region', theme: 'demographie', key: 'evolution_1968', detail: null, value: 0.076923076923076927, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageDemographie },
  // taille_menages — its own reference source (ménages)
  { territoire: '22001', type: 'commune', theme: 'demographie', key: 'taille_menages', detail: null, value: 2.2941176470588234, unit: 'pers./ménage', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageMenages },
  { territoire: '22002', type: 'commune', theme: 'demographie', key: 'taille_menages', detail: null, value: 2.2285714285714286, unit: 'pers./ménage', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageMenages },
  { territoire: '29001', type: 'commune', theme: 'demographie', key: 'taille_menages', detail: null, value: 2.0857142857142859, unit: 'pers./ménage', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageMenages },
  { territoire: '29002', type: 'commune', theme: 'demographie', key: 'taille_menages', detail: null, value: 1.9666666666666666, unit: 'pers./ménage', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageMenages },
  { territoire: '200000001', type: 'epci', theme: 'demographie', key: 'taille_menages', detail: null, value: 2.2829268292682925, unit: 'pers./ménage', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageMenages },
  { territoire: '200000002', type: 'epci', theme: 'demographie', key: 'taille_menages', detail: null, value: 2.0241379310344829, unit: 'pers./ménage', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageMenages },
  { territoire: '22', type: 'departement', theme: 'demographie', key: 'taille_menages', detail: null, value: 2.2829268292682925, unit: 'pers./ménage', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageMenages },
  { territoire: '29', type: 'departement', theme: 'demographie', key: 'taille_menages', detail: null, value: 2.0241379310344829, unit: 'pers./ménage', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageMenages },
  { territoire: '53', type: 'region', theme: 'demographie', key: 'taille_menages', detail: null, value: 2.0917197452229299, unit: 'pers./ménage', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageMenages },
]

/**
 * Histoires — the rate-quadrant story (ADR-0011): the two annualized
 * per-mille rates (taux_solde_*) cross at 0; classification is their signs.
 * Rates mirror the R fixture output (solde / 6 ans / population moyenne
 * × 1000, population moyenne = (pop_prec + pop) / 2).
 */
export const histoiresDemographieFixture: Histoire[] = [
  { territoire: '22001', type: 'commune', theme: 'demographie', story_key: 'trajectoire-demographique', groupe: 'trajectoire-demographique', salience_reason: 'defaut', periode: '2017-2023', solde_naturel: 70, solde_migratoire: 30, taux_solde_naturel: 5.982905982905983, taux_solde_migratoire: 2.564102564102564, classification: 'attire-renouvelle' },
  { territoire: '22002', type: 'commune', theme: 'demographie', story_key: 'trajectoire-demographique', groupe: 'trajectoire-demographique', salience_reason: 'defaut', periode: '2017-2023', solde_naturel: -20, solde_migratoire: -5, taux_solde_naturel: -8.080808080808081, taux_solde_migratoire: -2.02020202020202, classification: 'vide-meurt' },
  { territoire: '29001', type: 'commune', theme: 'demographie', story_key: 'trajectoire-demographique', groupe: 'trajectoire-demographique', salience_reason: 'defaut', periode: '2017-2023', solde_naturel: 20, solde_migratoire: 380, taux_solde_naturel: 1.19047619047619, taux_solde_migratoire: 22.61904761904762, classification: 'attire-renouvelle' },
  { territoire: '29002', type: 'commune', theme: 'demographie', story_key: 'trajectoire-demographique', groupe: 'trajectoire-demographique', salience_reason: 'defaut', periode: '2017-2023', solde_naturel: -20, solde_migratoire: -380, taux_solde_naturel: -1.041666666666667, taux_solde_migratoire: -19.79166666666667, classification: 'vide-meurt' },
  { territoire: '200000001', type: 'epci', theme: 'demographie', story_key: 'trajectoire-demographique', groupe: 'trajectoire-demographique', salience_reason: 'defaut', periode: '2017-2023', solde_naturel: 50, solde_migratoire: 25, taux_solde_naturel: 3.527336860670194, taux_solde_migratoire: 1.763668430335097, classification: 'attire-renouvelle' },
  { territoire: '200000002', type: 'epci', theme: 'demographie', story_key: 'trajectoire-demographique', groupe: 'trajectoire-demographique', salience_reason: 'defaut', periode: '2017-2023', solde_naturel: 0, solde_migratoire: 0, taux_solde_naturel: 0, taux_solde_migratoire: 0, classification: 'vide-meurt' },
  { territoire: '22', type: 'departement', theme: 'demographie', story_key: 'trajectoire-demographique', groupe: 'trajectoire-demographique', salience_reason: 'defaut', periode: '2017-2023', solde_naturel: 50, solde_migratoire: 25, taux_solde_naturel: 3.527336860670194, taux_solde_migratoire: 1.763668430335097, classification: 'attire-renouvelle' },
  { territoire: '29', type: 'departement', theme: 'demographie', story_key: 'trajectoire-demographique', groupe: 'trajectoire-demographique', salience_reason: 'defaut', periode: '2017-2023', solde_naturel: 0, solde_migratoire: 0, taux_solde_naturel: 0, taux_solde_migratoire: 0, classification: 'vide-meurt' },
  { territoire: '53', type: 'region', theme: 'demographie', story_key: 'trajectoire-demographique', groupe: 'trajectoire-demographique', salience_reason: 'defaut', periode: '2017-2023', solde_naturel: 50, solde_migratoire: 25, taux_solde_naturel: 0.9965122072700558, taux_solde_migratoire: 0.4982561036350279, classification: 'attire-renouvelle' },
]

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
export const runReportEchecFixture: RunReport = {
  mode: 'full',
  timestamp: '2026-08-03T22:03:28Z',
  statuts: [
    { id: 'serie_historique', mode: 'cron', status: 'frais' },
    { id: 'menages', mode: 'cron', status: 'échec' },
    { id: 'age_detail', mode: 'cron', status: 'frais' },
    { id: 'epci', mode: 'cron', status: 'frais' },
  ],
}

/** Run report variant with a manual source (the freshness line's « à traiter » branch). */
export const runReportManuelFixture: RunReport = {
  mode: 'manuel',
  timestamp: '2026-08-03T22:03:28Z',
  statuts: [
    { id: 'serie_historique', mode: 'cron', status: 'frais' },
    { id: 'menages', mode: 'manuel', status: 'à traiter à la main' },
  ],
}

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
 *  Keyed on the REAL habitat payload (public/data/indicateurs_habitat.json):
 *  the seven registered keys, the 22001 commune carrying the full detail set
 *  (mix_logements 3, statut 4 — HLM comprise —, age_du_bati 6, type 2,
 *  prix_m2 pooled + 5 vintages, part_passoires, distribution_dpe A–G — every
 *  detail the metadata labels, so the loader's parity guard passes), the
 *  région 53 its scalars. DPE rows wear the rolling-base reference (null —
 *  ADR-0009), like the committed payload. */
const vintageHabitatLogements = {
  vintage_source: 'INSEE — Logements (dossier complet)',
  vintage_version: '2023',
  vintage_date_reference: '2023-01-01',
  vintage_date_publication: '2026-06-30',
}

/** DVF — la médiane prix au m² (la référence du millésime le plus récent). */
const vintageHabitatDvf = {
  vintage_source: 'Étalab — DVF géolocalisées',
  vintage_version: '2025',
  vintage_date_reference: '2025-01-01',
  vintage_date_publication: '2026-06-30',
}

/** DPE — la base roulante (ADR-0009) : la référence est null, jamais inventée. */
const vintageHabitatDpe = {
  vintage_source: 'ADEME — Observatoire DPE, logements existants',
  vintage_version: '2024',
  vintage_date_reference: null,
  vintage_date_publication: '2026-06-30',
}

function ligneHabitat(
  territoire: string,
  type: Territoire['type'],
  key: string,
  detail: string | null,
  value: number,
  unit: string,
  vintage: {
    vintage_source: string
    vintage_version: string
    vintage_date_reference: string | null
    vintage_date_publication: string
  },
): Indicateur {
  return {
    territoire,
    type,
    theme: 'habitat',
    key,
    detail,
    value,
    unit,
    rang_epci: null,
    rang_epci_n: null,
    rang_dep: null,
    rang_dep_n: null,
    rang_reg: null,
    rang_reg_n: null,
    ...vintage,
  }
}

const DETAILS_STATUT: { detail: string; valeur: number }[] = [
  { detail: 'proprietaire', valeur: 0.62 },
  { detail: 'hlm', valeur: 0.12 },
  { detail: 'locataire_prive', valeur: 0.2 },
  { detail: 'loge_gratuit', valeur: 0.06 },
]

const DETAILS_AGE_DU_BATI: { detail: string; valeur: number }[] = [
  { detail: 'lt1919', valeur: 0.08 },
  { detail: '1919_1945', valeur: 0.11 },
  { detail: '1946_1970', valeur: 0.14 },
  { detail: '1971_1990', valeur: 0.21 },
  { detail: '1991_2005', valeur: 0.19 },
  { detail: '2006_plus', valeur: 0.27 },
]

const DETAILS_TYPE: { detail: string; valeur: number }[] = [
  { detail: 'maison', valeur: 0.68 },
  { detail: 'appartement', valeur: 0.32 },
]

export const indicateursHabitatFixture: Indicateur[] = [
  ...['principales', 'secondaires', 'vacants'].map((detail, i) =>
    ligneHabitat('22001', 'commune', 'mix_logements', detail, [0.9, 0.07, 0.03][i]!, '%', vintageHabitatLogements),
  ),
  ...DETAILS_STATUT.map(({ detail, valeur }) =>
    ligneHabitat('22001', 'commune', 'statut', detail, valeur, '%', vintageHabitatLogements),
  ),
  ...DETAILS_AGE_DU_BATI.map(({ detail, valeur }) =>
    ligneHabitat('22001', 'commune', 'age_du_bati', detail, valeur, '%', vintageHabitatLogements),
  ),
  ...DETAILS_TYPE.map(({ detail, valeur }) =>
    ligneHabitat('22001', 'commune', 'type', detail, valeur, '%', vintageHabitatLogements),
  ),
  ligneHabitat('22001', 'commune', 'prix_m2', null, 2450, '€/m²', vintageHabitatDvf),
  ...['2021', '2022', '2023', '2024', '2025'].map((annee, i) =>
    ligneHabitat('22001', 'commune', 'prix_m2', annee, 2100 + i * 90, '€/m²', vintageHabitatDvf),
  ),
  ligneHabitat('22001', 'commune', 'part_passoires', null, 0.13, '%', vintageHabitatDpe),
  ...['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((etiquette, i) =>
    ligneHabitat('22001', 'commune', 'distribution_dpe', etiquette, [0.05, 0.1, 0.15, 0.2, 0.2, 0.15, 0.15][i]!, '%', vintageHabitatDpe),
  ),
  ligneHabitat('53', 'region', 'part_passoires', null, 0.12, '%', vintageHabitatDpe),
  ligneHabitat('53', 'region', 'prix_m2', null, 2400, '€/m²', vintageHabitatDvf),
]

export const histoiresHabitatFixture: Histoire[] = [
  {
    territoire: '22001',
    type: 'commune',
    theme: 'habitat',
    story_key: 'etat-energetique-du-parc',
    groupe: 'etat-energetique-du-parc',
    salience_reason: 'defaut',
    classification: 'parc-performant',
    part_passoires: 0.13333333333333333,
    part_abc: 0.5,
    n_dpe: 90,
  },
  {
    territoire: '53',
    type: 'region',
    theme: 'habitat',
    story_key: 'etat-energetique-du-parc',
    groupe: 'etat-energetique-du-parc',
    salience_reason: 'defaut',
    classification: 'parc-intermediaire',
    part_passoires: 0.08704730274243572,
    part_abc: 0.4590208416431279,
    n_dpe: 737082,
  },
]

/**
 * Économie fixture — the three indicator keys and the two Story keys, VALUES
 * extracted from the REAL reshaped payload (public/data/indicateurs_economie.json,
 * histoires_economie.json, run 2026-08-06, issue #131): one commune (22001), one
 * EPCI (the real 200027027 rows, remapped to the fixture's 200000001), the
 * département 22 and the région 53. Nothing invented — every label, value and
 * vintage is copied from the committed payload.
 */

/** Flores A88 — the reference source of effectifs_salaires. */
const vintageFlores = {
  vintage_source:
    "INSEE — Flores : nombre d'établissements et effectifs salariés par secteur d'activité (A88)",
  vintage_version: '2024',
  vintage_date_reference: '2024-12-31',
  vintage_date_publication: '2026-03-31',
}

/** RP emploi — the reference source of chomage. */
const vintageRpChomage = {
  vintage_source:
    'INSEE — Population active et chômage (dossier complet, principaux indicateurs, exploitation principale)',
  vintage_version: '2023',
  vintage_date_reference: '2023-01-01',
  vintage_date_publication: '2026-07-15',
}

/** SIRENE régional — the reference source of eco_activites AND the two Stories. */
const vintageSirene = {
  vintage_source: 'data.bretagne.bzh — Base SIRENE — Région Bretagne',
  vintage_version: '2026-04',
  vintage_date_reference: '2026-03-31',
  vintage_date_publication: '2026-05-01',
}

/**
 * The three Économie indicators (issue #131): « Taille » (effectifs_salaries,
 * Flores A88), « santé » (chomage, RP) and « verdure » (eco_activites, SIRENE ×
 * EGSS) — FIXED multiplicity: one line per territory, the contract order
 * effectifs_salaries → chomage → eco_activites (INDICATEURS_ECONOMIE, theme_economie.R).
 */
export const indicateursEconomieFixture: Indicateur[] = [
  // la commune 22001 — les valeurs réelles du payload régénéré (rangs ordinaux)
  { territoire: '22001', type: 'commune', theme: 'economie', key: 'effectifs_salaries', detail: null, value: 31, unit: 'salariés', rang_epci: 29, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageFlores },
  { territoire: '22001', type: 'commune', theme: 'economie', key: 'chomage', detail: null, value: 0.07117029606927434, unit: '%', rang_epci: 28, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageRpChomage },
  { territoire: '22001', type: 'commune', theme: 'economie', key: 'eco_activites', detail: null, value: 0.541095890410959, unit: '%', rang_epci: 2, rang_epci_n: 38, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSirene },
  // l'EPCI (les lignes réelles de 200027027, remappées sur le 200000001 du fixture) —
  // un EPCI se classe parmi TOUS les EPCIs bretons (rang_reg, ADR-0021)
  { territoire: '200000001', type: 'epci', theme: 'economie', key: 'effectifs_salaries', detail: null, value: 6967, unit: 'salariés', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 40, rang_reg_n: 61, ...vintageFlores },
  { territoire: '200000001', type: 'epci', theme: 'economie', key: 'chomage', detail: null, value: 0.08533735474411866, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 36, rang_reg_n: 61, ...vintageRpChomage },
  { territoire: '200000001', type: 'epci', theme: 'economie', key: 'eco_activites', detail: null, value: 0.26564928642079977, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 28, rang_reg_n: 61, ...vintageSirene },
  // le département 22 — parmi les départements (rang_reg)
  { territoire: '22', type: 'departement', theme: 'economie', key: 'effectifs_salaries', detail: null, value: 199446, unit: 'salariés', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 4, rang_reg_n: 4, ...vintageFlores },
  { territoire: '22', type: 'departement', theme: 'economie', key: 'chomage', detail: null, value: 0.09569409103288876, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 4, ...vintageRpChomage },
  { territoire: '22', type: 'departement', theme: 'economie', key: 'eco_activites', detail: null, value: 0.24933991838991001, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 4, ...vintageSirene },
  // la région 53 — aucun rang (nulle part, ADR-0015)
  { territoire: '53', type: 'region', theme: 'economie', key: 'effectifs_salaries', detail: null, value: 1261149, unit: 'salariés', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageFlores },
  { territoire: '53', type: 'region', theme: 'economie', key: 'chomage', detail: null, value: 0.09329395376073676, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageRpChomage },
  { territoire: '53', type: 'region', theme: 'economie', key: 'eco_activites', detail: null, value: 0.22450225227303586, unit: '%', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSirene },
]

/**
 * The two Économie Stories (issue #120, RÉSOLUES par #312) — UNE lecture par
 * (territoire, groupe) : « ce que la commune abrite » (la spécialisation LQ,
 * communes/EPCIs/départements — groupe sante-et-taille). La structure verte est
 * un sous-groupe indicateur silencieux, sans lecture. Le top-5 est replié dans la ligne (top1_*..top5_* — le
 * rang est l'index). Labels et nombres réels du payload reshapé — jamais codés
 * en dur.
 */
export const histoiresEconomieFixture: Histoire[] = [
  // 22001 — le top-5 de spécialisation (LQ) replié
  {
    territoire: '22001', type: 'commune', theme: 'economie', groupe: 'sante-et-taille', story_key: 'ce-que-la-commune-abrite', salience_reason: 'defaut',
    top1_activity_code: '01.47Z', top1_activity_label: 'Élevage de volailles', top1_lq: 23.6794426899885, top1_n: 12, top1_part_parc: null,
    top2_activity_code: '46.23Z', top2_activity_label: "Commerce de gros (commerce interentreprises) d'animaux vivants", top2_lq: 22.98966541398957, top2_n: 1, top2_part_parc: null,
    top3_activity_code: '36.00Z', top3_activity_label: "Captage, traitement et distribution d'eau", top3_lq: 19.31473748535927, top3_n: 1, top3_part_parc: null,
    top4_activity_code: '77.29Z', top4_activity_label: "Location et location-bail d'autres biens personnels et domestiques", top4_lq: 11.125619665014225, top4_n: 1, top4_part_parc: null,
    top5_activity_code: '78.30Z', top5_activity_label: 'Autre mise à disposition de ressources humaines', top5_lq: 10.999995166326697, top5_n: 3, top5_part_parc: null,
    ...vintageSirene,
  },
  // l'EPCI (les lignes réelles de 200027027, remappées)
  {
    territoire: '200000001', type: 'epci', theme: 'economie', groupe: 'sante-et-taille', story_key: 'ce-que-la-commune-abrite', salience_reason: 'defaut',
    top1_activity_code: '08.93Z', top1_activity_label: 'Production de sel', top1_lq: 35.69822429466346, top1_n: 2, top1_part_parc: null,
    top2_activity_code: '15.11Z', top2_activity_label: 'Apprêt et tannage des cuirs ; préparation et teinture des fourrures', top2_lq: 21.418934576798076, top2_n: 1, top2_part_parc: null,
    top3_activity_code: '11.02B', top3_activity_label: 'Vinification', top3_lq: 17.84911214733173, top3_n: 1, top3_part_parc: null,
    top4_activity_code: '50.30Z', top4_activity_label: 'Transports fluviaux de passagers', top4_lq: 17.84911214733173, top4_n: 1, top4_part_parc: null,
    top5_activity_code: '25.92Z', top5_activity_label: "Fabrication d'emballages métalliques légers", top5_lq: 15.299238983427198, top5_n: 1, top5_part_parc: null,
    ...vintageSirene,
  },
  // le département 22
  {
    territoire: '22', type: 'departement', theme: 'economie', groupe: 'sante-et-taille', story_key: 'ce-que-la-commune-abrite', salience_reason: 'defaut',
    top1_activity_code: '01.22Z', top1_activity_label: 'Culture de fruits tropicaux et subtropicaux', top1_lq: 5.51753307681677, top1_n: 1, top1_part_parc: null,
    top2_activity_code: '07.10Z', top2_activity_label: 'Extraction de minerais de fer', top2_lq: 5.51753307681677, top2_n: 1, top2_part_parc: null,
    top3_activity_code: '08.91Z', top3_activity_label: "Extraction des minéraux chimiques et d'engrais minéraux", top3_lq: 5.51753307681677, top3_n: 1, top3_part_parc: null,
    top4_activity_code: '14.20Z', top4_activity_label: "Fabrication d'articles en fourrure", top4_lq: 5.51753307681677, top4_n: 1, top4_part_parc: null,
    top5_activity_code: '25.94Z', top5_activity_label: 'Fabrication de vis et de boulons', top5_lq: 5.51753307681677, top5_n: 1, top5_part_parc: null,
    ...vintageSirene,
  },
]

/**
 * Mobilité fixture (issue #142) — VALUES extracted from the REAL committed payload
 * (public/data/indicateurs_mobilite.json, histoires_mobilite.json, run 2026-08-06,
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
export const indicateursOffreCyclableFixture: Indicateur[] = [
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

/** A literal raccordement slice copied from public/data after artefact promotion (#487). */
export const territoiresRaccordementFixture: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Allineuc', departement: '22', epci: '200067460' },
  { territoire: '200027027', type: 'epci', nom: 'CC Arc Sud Bretagne', departement: '56', epci: null },
  { territoire: '22', type: 'departement', nom: 'Côtes-d’Armor', departement: '22', epci: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
]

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
const vintageConsoenaf = {
  vintage_source:
    "Cerema — Consommation d'espaces naturels, agricoles et forestiers (CONSOENAF) 2011-2025 : indicateurs communaux (Fichiers Fonciers)",
  vintage_version: '2025',
  vintage_date_reference: '2025-01-01',
  vintage_date_publication: '2026-07-24',
}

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
const vintageOcsge22 = {
  vintage_source:
    "IGN — OCS GE « surfaces artificialisées » v2.0 (Nouvelle Génération) — Côtes-d'Armor (22), millésime 2025",
  vintage_version: '2025',
  vintage_date_reference: '2025-01-01',
  vintage_date_publication: '2026-07-03',
}

const vintageOcsge29 = {
  vintage_source:
    'IGN — OCS GE « surfaces artificialisées » v2.0 (Nouvelle Génération) — Finistère (29), millésime 2024',
  vintage_version: '2024',
  vintage_date_reference: '2024-01-01',
  vintage_date_publication: '2026-06-12',
}

const vintageOcsgeRegion = {
  vintage_source:
    "IGN — OCS GE « surfaces artificialisées » v2.0 (Nouvelle Génération) — 22 (2021 · 2025) · 29 (2021 · 2024)",
  vintage_version: '2025 · 2024',
  vintage_date_reference: '2024-01-01',
  vintage_date_publication: '2026-07-03',
}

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
export const indicateursMilieuxFixture: Indicateur[] = [
  // ---- 22001 — l'état complet + la série annuelle complète. Rangs ordinaux
  // directionnels (ADR-0015) : artif_par_habitant et conso_enaf_annuel sont
  // low-is-good — dans l'EPCI X, 22002 (900 m²/hab) est 1er devant 22001 (2250).
{ territoire: '22001', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2021', value: 2250, unit: 'm²/hab', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge22 },
{ territoire: '22001', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2025', value: 2550, unit: 'm²/hab', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge22 },
// les autres millésimes du jeu (35 : 2020/2023 · 56 : 2022/2024) — chaque
// détail déclaré par la métadonnée est publié quelque part (la parité #318)
{ territoire: '22001', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2020', value: 2180, unit: 'm²/hab', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge22 },
{ territoire: '22001', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2022', value: 2320, unit: 'm²/hab', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge22 },
{ territoire: '22001', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2023', value: 2410, unit: 'm²/hab', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge22 },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2011', value: 12, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2012', value: 8, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2013', value: 10, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2014', value: 10, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2015', value: 10, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2016', value: 10, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2017', value: 10, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2018', value: 10, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2019', value: 10, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2020', value: 10, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2021', value: 6, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2022', value: 5, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2023', value: 8, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  { territoire: '22001', type: 'commune', theme: 'milieux', key: 'conso_enaf_annuel', detail: '2024', value: 4.3202, unit: 'ha', rang_epci: 1, rang_epci_n: 1, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageConsoenaf },
  // ---- les autres communes : l'état seul (la série annuelle est exercée sur
  // 22001 — la forme multi-lignes du contrat)
  { territoire: '22002', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2021', value: 900, unit: 'm²/hab', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge22 },
  { territoire: '22002', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2025', value: 855, unit: 'm²/hab', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge22 },
  { territoire: '29001', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2021', value: 500, unit: 'm²/hab', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge29 },
  { territoire: '29001', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2024', value: 530, unit: 'm²/hab', rang_epci: 2, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge29 },
  { territoire: '29002', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2021', value: 400, unit: 'm²/hab', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge29 },
  { territoire: '29002', type: 'commune', theme: 'milieux', key: 'artif_par_habitant', detail: '2024', value: 403, unit: 'm²/hab', rang_epci: 1, rang_epci_n: 2, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsge29 },
  // ---- les agrégats (les sommes des communes — la forme du contrat) : les
  // EPCIs se comparent entre eux (rang_reg), jamais dans un département
  { territoire: '200000001', type: 'epci', theme: 'milieux', key: 'artif_par_habitant', detail: '2021', value: 1500, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageOcsge22 },
  { territoire: '200000001', type: 'epci', theme: 'milieux', key: 'artif_par_habitant', detail: '2025', value: 1750, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageOcsge22 },
  { territoire: '200000002', type: 'epci', theme: 'milieux', key: 'artif_par_habitant', detail: '2021', value: 420, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageOcsge29 },
  { territoire: '200000002', type: 'epci', theme: 'milieux', key: 'artif_par_habitant', detail: '2024', value: 410, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageOcsge29 },
  { territoire: '22', type: 'departement', theme: 'milieux', key: 'artif_par_habitant', detail: '2021', value: 1500, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageOcsge22 },
  { territoire: '22', type: 'departement', theme: 'milieux', key: 'artif_par_habitant', detail: '2025', value: 1750, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 2, rang_reg_n: 2, ...vintageOcsge22 },
  { territoire: '29', type: 'departement', theme: 'milieux', key: 'artif_par_habitant', detail: '2021', value: 420, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageOcsge29 },
  { territoire: '29', type: 'departement', theme: 'milieux', key: 'artif_par_habitant', detail: '2024', value: 425, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: 1, rang_reg_n: 2, ...vintageOcsge29 },
  // la région (53) : la fenêtre multi-dépt n'a pas de paire d'années unique —
  // les lignes portent les noms des états (M2/M3), jamais une année inventée
  { territoire: '53', type: 'region', theme: 'milieux', key: 'artif_par_habitant', detail: 'M2', value: 750, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsgeRegion },
  { territoire: '53', type: 'region', theme: 'milieux', key: 'artif_par_habitant', detail: 'M3', value: 830, unit: 'm²/hab', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOcsgeRegion },
]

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
export const histoiresMilieuxFixture: Histoire[] = [
  { territoire: '22001', type: 'commune', theme: 'milieux', story_key: 'se-densifier-setaler-ou-sen-aller', groupe: 'artificialisation', salience_reason: 'defaut', periode_pop: '2017-2023', periode_artif: '2021-2025', delta_population: 200, taux_variation_population: 14.4927536231884, artif_m2: 240, artif_m3: 300, artif_m2_par_habitant: 2250, artif_m3_par_habitant: 2550, trajectoire_artif_par_habitant: 1.1333333333333333, classification: 'grandir-en-setalant' },
  { territoire: '22002', type: 'commune', theme: 'milieux', story_key: 'se-densifier-setaler-ou-sen-aller', groupe: 'artificialisation', salience_reason: 'defaut', periode_pop: '2017-2023', periode_artif: '2021-2025', delta_population: 100, taux_variation_population: 13.3333333333333, artif_m2: 120, artif_m3: 129, artif_m2_par_habitant: 900, artif_m3_par_habitant: 855, trajectoire_artif_par_habitant: 0.95, classification: 'grandir-en-se-densifiant' },
  { territoire: '29001', type: 'commune', theme: 'milieux', story_key: 'se-densifier-setaler-ou-sen-aller', groupe: 'artificialisation', salience_reason: 'defaut', periode_pop: '2017-2023', periode_artif: '2021-2024', delta_population: -150, taux_variation_population: -8.26446280991736, artif_m2: 150, artif_m3: 155, artif_m2_par_habitant: 500, artif_m3_par_habitant: 530, trajectoire_artif_par_habitant: 1.06, classification: 'sen-aller-et-consommer-quand-meme' },
  { territoire: '29002', type: 'commune', theme: 'milieux', story_key: 'se-densifier-setaler-ou-sen-aller', groupe: 'artificialisation', salience_reason: 'defaut', periode_pop: '2017-2023', periode_artif: '2021-2024', delta_population: -10, taux_variation_population: -1.82149362477231, artif_m2: 100, artif_m3: 100.75, artif_m2_par_habitant: 400, artif_m3_par_habitant: 403, trajectoire_artif_par_habitant: 1.0075, classification: 'sen-aller-et-consommer-quand-meme' },
  { territoire: '200000001', type: 'epci', theme: 'milieux', story_key: 'se-densifier-setaler-ou-sen-aller', groupe: 'artificialisation', salience_reason: 'defaut', periode_pop: '2017-2023', periode_artif: '2021-2025', delta_population: 300, taux_variation_population: 14.0845070422535, artif_m2: 360, artif_m3: 435, artif_m2_par_habitant: 1500, artif_m3_par_habitant: 1750, trajectoire_artif_par_habitant: 1.1666666666666667, classification: 'grandir-en-setalant' },
  { territoire: '200000002', type: 'epci', theme: 'milieux', story_key: 'se-densifier-setaler-ou-sen-aller', groupe: 'artificialisation', salience_reason: 'defaut', periode_pop: '2017-2023', periode_artif: '2021-2024', delta_population: -160, taux_variation_population: -6.00600600600601, artif_m2: 250, artif_m3: 246, artif_m2_par_habitant: 420, artif_m3_par_habitant: 410, trajectoire_artif_par_habitant: 0.9761904761904762, classification: 'les-departs-laissent-la-place-a-la-renaturation' },
  { territoire: '22', type: 'departement', theme: 'milieux', story_key: 'se-densifier-setaler-ou-sen-aller', groupe: 'artificialisation', salience_reason: 'defaut', periode_pop: '2017-2023', periode_artif: '2021-2025', delta_population: 300, taux_variation_population: 14.0845070422535, artif_m2: 360, artif_m3: 435, artif_m2_par_habitant: 1500, artif_m3_par_habitant: 1750, trajectoire_artif_par_habitant: 1.1666666666666667, classification: 'grandir-en-setalant' },
  { territoire: '29', type: 'departement', theme: 'milieux', story_key: 'se-densifier-setaler-ou-sen-aller', groupe: 'artificialisation', salience_reason: 'defaut', periode_pop: '2017-2023', periode_artif: '2021-2024', delta_population: -160, taux_variation_population: -6.00600600600601, artif_m2: 250, artif_m3: 252, artif_m2_par_habitant: 420, artif_m3_par_habitant: 425, trajectoire_artif_par_habitant: 1.011904761904762, classification: 'sen-aller-et-consommer-quand-meme' },
  { territoire: '53', type: 'region', theme: 'milieux', story_key: 'se-densifier-setaler-ou-sen-aller', groupe: 'artificialisation', salience_reason: 'defaut', periode_pop: '2017-2023', periode_artif: '2021-2025 (22) · 2021-2024 (29)', delta_population: 140, taux_variation_population: 0.9, artif_m2: 610, artif_m3: 690, artif_m2_par_habitant: 750, artif_m3_par_habitant: 830, trajectoire_artif_par_habitant: 1.1066666666666667, classification: 'grandir-en-setalant' },
]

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
const vintageAcv = {
  vintage_source:
    'ANCT — Programme Action cœur de ville : liste des communes sélectionnées (COG 2025)',
  vintage_version: '2025',
  vintage_date_reference: '2025-01-01',
  vintage_date_publication: '2025-09-24',
}

const vintagePvd = {
  vintage_source:
    'ANCT — Programme Petites villes de demain : liste des communes sélectionnées (COG 2025)',
  vintage_version: '2025',
  vintage_date_reference: '2025-01-01',
  vintage_date_publication: '2026-04-27',
}

const vintageCrte = {
  vintage_source:
    "ANCT — Contrat de relance et de transition écologique : suivi du périmètre (COG 2025), les groupements couverts par CRTE",
  vintage_version: '2025',
  vintage_date_reference: '2025-07-17',
  vintage_date_publication: '2025-09-24',
}

const vintageTi = {
  vintage_source:
    "ANCT/Banque des Territoires — liste des Territoires d'industrie et des communes concernées (les territoires arrêtés fin 2022)",
  vintage_version: '2022',
  vintage_date_reference: '2022-12-31',
  vintage_date_publication: '2025-09-30',
}

/**
 * Le vintage ORT — la version du JEU est dérivée du mois de l'actualisation
 * maximale des lignes (base `contenu_date`, #1113) ; chaque ligne garde sa date
 * de référence propre et la publication reste null (manifest #175).
 */
const vintageOrt = {
  vintage_source:
    'DGALN/ANCT — Liste des communes couvertes par des opérations de revitalisation de territoire (ORT) : conventions signées (classeur XLSX, feuille « Suivi conventions »)',
  vintage_version: '2026-07',
  vintage_date_publication: null as string | null,
}

/**
 * Les lignes d'adhésion (ADR-0013) : ACV/PVD ancrées à la commune, CRTE/TI à
 * l'EPCI, ORT aux deux ancrages — la commune 29001 non labellisée et SON EPCI
 * (les lignes du fixture R : la convention signée porte les deux lignes). La
 * commune 22001 (ACV) porte le rider « convention valant ORT » sur SA ligne de
 * label, jamais une seconde ligne ORT. Triées par sigle (le tri R).
 */
export const membresProgrammesFixture: MembreProgramme[] = [
  // ACV — 22001 lauréate, rider « convention valant ORT » true
  { territoire: '22001', type: 'commune', sigle: 'ACV', convention_valant_ort: true, ...vintageAcv },
  // PVD — 22002 lauréate, sans rider
  { territoire: '22002', type: 'commune', sigle: 'PVD', convention_valant_ort: false, ...vintagePvd },
  // CRTE — l'EPCI X signataire
  { territoire: '200000001', type: 'epci', sigle: 'CRTE', convention_valant_ort: false, ...vintageCrte },
  // Territoires d'industrie — l'EPCI Y
  { territoire: '200000002', type: 'epci', sigle: "Territoires d'industrie", convention_valant_ort: false, ...vintageTi },
  // ORT — la commune 29001 non labellisée + son EPCI, actualisation par ligne
  { territoire: '29001', type: 'commune', sigle: 'ORT', convention_valant_ort: false, ...vintageOrt, vintage_date_reference: '2026-07-15' },
  { territoire: '200000002', type: 'epci', sigle: 'ORT', convention_valant_ort: false, ...vintageOrt, vintage_date_reference: '2026-07-15' },
]

/** Le vintage hebdomadaire SCDL — la source de référence des agrégats (#176). */
const vintageSubventions = {
  vintage_source:
    'Région Bretagne — subventions attribuées (SCDL), data.bretagne.bzh, rafraîchi chaque semaine',
  vintage_version: '2026-08-05',
  vintage_date_reference: '2026-08-05',
  vintage_date_publication: '2026-08-05',
}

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
export const subventionsProgrammesFixture: SubventionProgramme[] = [
  { territoire: '22001', type: 'commune', annee: 2025, programme_libl: 'Agriculture', montant: 15000, ...vintageSubventions },
  { territoire: '22001', type: 'commune', annee: 2025, programme_libl: 'Développement économique', montant: 30000, ...vintageSubventions },
  { territoire: '200000001', type: 'epci', annee: 2025, programme_libl: null, montant: 45000, ...vintageSubventions },
  { territoire: '22', type: 'departement', annee: 2025, programme_libl: null, montant: 300000, ...vintageSubventions },
  { territoire: '53', type: 'region', annee: 2025, programme_libl: null, montant: 2000000, ...vintageSubventions },
]

/**
 * Le cohort NATIF de la carte pour l'onglet programmes (#282, #893) — la
 * forme produite par la lecture API déclarée `anchored_membership`
 * (mapSemanticAcquisition) : `member: true` pour un territoire couvert, null
 * quand l'enregistrement est absent (no_record — jamais false inventé). Les
 * sigles/ancrages suivent les lignes membres ci-dessus.
 */
export const mapMembershipsProgrammesFixture: MapMembershipProgramme[] = [
  { territoire: '22001', type: 'commune', sigle: 'ACV', availability: 'observed', member: true, rider: 'convention valant ORT', relationships: [], summaries: [] },
  { territoire: '22002', type: 'commune', sigle: 'PVD', availability: 'observed', member: true, rider: null, relationships: [], summaries: [] },
  { territoire: '29001', type: 'commune', sigle: 'ORT', availability: 'observed', member: true, rider: null, relationships: [], summaries: [] },
  // no_record : l'absence d'enregistrement reste distincte de non-membre
  { territoire: '29002', type: 'commune', sigle: 'ACV', availability: 'no_record', member: null, rider: null, relationships: [], summaries: [] },
  { territoire: '200000001', type: 'epci', sigle: 'CRTE', availability: 'observed', member: true, rider: null, relationships: [], summaries: [] },
  { territoire: '200000002', type: 'epci', sigle: "Territoires d'industrie", availability: 'observed', member: true, rider: null, relationships: [], summaries: [] },
  { territoire: '200000002', type: 'epci', sigle: 'ORT', availability: 'observed', member: true, rider: null, relationships: [], summaries: [] },
]

/**
 * Les faits natifs de subvention de la carte (#893) — les lignes
 * `subventions_annuelles` admises par l'API au point de comparaison (2025),
 * que la carte lit via `mapGrantFacts` (ordered_series). Une ligne à
 * `value: null` reste ABSENTE de la carte — jamais un zéro inventé.
 */
export const mapGrantFactsProgrammesFixture: Indicateur[] = [
  { territoire: '22001', type: 'commune', theme: 'programmes', key: 'subventions_annuelles', detail: '2025', dimension: '2025', value: 45000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
  { territoire: '22002', type: 'commune', theme: 'programmes', key: 'subventions_annuelles', detail: '2025', dimension: '2025', value: null, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
  { territoire: '200000001', type: 'epci', theme: 'programmes', key: 'subventions_annuelles', detail: '2025', dimension: '2025', value: 45000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
  { territoire: '22', type: 'departement', theme: 'programmes', key: 'subventions_annuelles', detail: '2025', dimension: '2025', value: 300000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
  { territoire: '53', type: 'region', theme: 'programmes', key: 'subventions_annuelles', detail: '2025', dimension: '2025', value: 2000000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
]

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
export const indicateursProgrammesFixture: Indicateur[] = [
  // ---- couverture_programmes : les lignes d'adhésion au niveau d'ancrage
  { territoire: '22001', type: 'commune', theme: 'programmes', key: 'couverture_programmes', detail: 'ACV', value: 1, unit: 'adhésion', rider: 'convention valant ORT', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageAcv },
  { territoire: '22002', type: 'commune', theme: 'programmes', key: 'couverture_programmes', detail: 'PVD', value: 1, unit: 'adhésion', rider: null, rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintagePvd },
  { territoire: '200000001', type: 'epci', theme: 'programmes', key: 'couverture_programmes', detail: 'CRTE', value: 1, unit: 'adhésion', rider: null, rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageCrte },
  // ORT — l'actualisation PAR LIGNE comme référence, publication null (contrat)
  { territoire: '29001', type: 'commune', theme: 'programmes', key: 'couverture_programmes', detail: 'ORT', value: 1, unit: 'adhésion', rider: null, rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageOrt, vintage_date_reference: '2026-07-15', vintage_date_publication: null },
  // ---- subventions_annuelles : le total annuel poolé (dimension = l'année)
  { territoire: '22001', type: 'commune', theme: 'programmes', key: 'subventions_annuelles', detail: null, dimension: '2025', value: 45000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
  { territoire: '200000001', type: 'epci', theme: 'programmes', key: 'subventions_annuelles', detail: null, dimension: '2025', value: 45000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
  { territoire: '22', type: 'departement', theme: 'programmes', key: 'subventions_annuelles', detail: null, dimension: '2025', value: 300000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
  { territoire: '53', type: 'region', theme: 'programmes', key: 'subventions_annuelles', detail: null, dimension: '2025', value: 2000000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
  // ---- subventions_par_domaine : la ventilation communale COMPLÈTE (#305)
  { territoire: '22001', type: 'commune', theme: 'programmes', key: 'subventions_par_domaine', detail: 'Agriculture', dimension: '2025', value: 15000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
  { territoire: '22001', type: 'commune', theme: 'programmes', key: 'subventions_par_domaine', detail: 'Développement économique', dimension: '2025', value: 30000, unit: '€', rang_epci: null, rang_epci_n: null, rang_dep: null, rang_dep_n: null, rang_reg: null, rang_reg_n: null, ...vintageSubventions },
]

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
export const territoiresLadderFixture: Territoire[] = [
  ...territoiresFixture,
  { territoire: '22003', type: 'commune', nom: 'Commune E', departement: '22', epci: '200000003' },
  { territoire: '29003', type: 'commune', nom: 'Commune F', departement: '29', epci: '200000003' },
  // L'EPCI transversal — comme Redon Agglomération : son champ `departement`
  // est SON département « maison » (le préfixe du SIREN), jamais une
  // appartenance exclusive — la dérivation ne le lit pas.
  { territoire: '200000003', type: 'epci', nom: 'EPCI Z', departement: '22', epci: null },
]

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
      default:
        return payload.themeMetadata?.[fichier.slice('theme_'.length) as Theme] ?? null
    }
  }
}
/**
 * Les fixtures VALIDES du contrat theme_<theme>.json (issue #309) sont
 * app-owned (#1374, les fixtures R miroir ont été supprimées avec le
 * validateur R).
 * Un sous-groupe par histoire résolue (la bijection du contrat) : Démographie,
 * Habitat, Milieux et Mobilité ont une story unique → un sous-groupe ;
 * Économie a deux stories → deux sous-groupes (l'ordre des sous-groupes est
 * l'ordre de la fiche). Les clés d'indicateurs, les story_keys et les sources
 * de référence reprennent les registres réels des thèmes construits.
 * Programmes et subventions est le SIXIÈME thème (#408) : deux sous-groupes
 * (couverture + subventions), AUCUNE story — le registre vide est le contrat.
 */
export const metadonneesThemesFixtures: Record<Theme, ThemeMetadata> = {
  demographie: {
    theme: 'demographie',
    subgroups: [
      {
        key: 'trajectoire-demographique',
        label: 'État et dynamique de la population',
        framing: 'La population de la commune : sa taille, sa densité, son évolution depuis 1968 et la structure de ses ménages.',
        indicators: ['densite', 'structure_age', 'evolution_1968', 'taille_menages'],
        figure: { family: 'composition', indicator: 'structure_age' },
        reading: {
          story_key: 'trajectoire-demographique',
          params: ['periode', 'taux_solde_naturel', 'taux_solde_migratoire', 'classification'],
          template: [
            { type: 'text', content: 'Entre ' },
            { type: 'param', key: 'periode' },
            { type: 'text', content: ', la population de ' },
            { type: 'territoire' },
            { type: 'text', content: ' ' },
            { type: 'strong', children: [{ type: 'param', key: 'classification' }] },
            { type: 'text', content: ' : ' },
            { type: 'param', key: 'taux_solde_naturel' },
            { type: 'text', content: ' par an (naturel), ' },
            { type: 'param', key: 'taux_solde_migratoire' },
            { type: 'text', content: ' (migratoire). ' },
            {
              type: 'link',
              href: '/sources',
              children: [{ type: 'text', content: 'Sources' }],
            },
          ],
        },
      },
    ],
    indicator_keys: ['densite', 'structure_age', 'evolution_1968', 'taille_menages'],
    story_keys: ['trajectoire-demographique'],
    sources: {
      densite: 'serie_historique',
      structure_age: 'age_detail',
      evolution_1968: 'serie_historique',
      taille_menages: 'menages',
    },
    indicator_labels: {
      densite: 'Densité de population',
      structure_age: 'Structure par âge',
      evolution_1968: 'Évolution de la population depuis 1968',
      taille_menages: 'Taille moyenne des ménages',
    },
    detail_labels: {
      structure_age: {
        '<15': 'Moins de 15 ans',
        '15-24': '15 à 24 ans',
        '25-39': '25 à 39 ans',
        '40-54': '40 à 54 ans',
        '55-64': '55 à 64 ans',
        '65-79': '65 à 79 ans',
        '80+': '80 ans et plus',
      },
    },
    param_labels: {
      periode: 'Période',
      taux_solde_naturel: 'Solde naturel (‰/an)',
      taux_solde_migratoire: 'Solde migratoire (‰/an)',
      classification: 'Classification',
    },
    classification_labels: {
      'attire-renouvelle': 'attire et se renouvelle',
      'attire-meurt': 'attire, mais se meurt',
      'vide-meurt': 'se vide et se meurt',
      'vide-renouvelle': 'se vide, mais se renouvelle',
    },
    source_records: { serie_historique: { dataset: 'Série historique', publisher: 'INSEE', url: 'https://www.insee.fr', licence: 'Licence ouverte', vintage: 'RP 2023', freshness: 'Publication annuelle' } },
  },
  habitat: {
    theme: 'habitat',
    subgroups: [
      {
        key: 'etat-energetique-du-parc',
        label: 'L\u2019état du parc',
        framing: 'Le parc de logements de la commune : sa composition, son statut, son âge, son type, son prix et son efficacité énergétique.',
        indicators: ['mix_logements', 'statut', 'age_du_bati', 'type', 'prix_m2', 'part_passoires', 'distribution_dpe'],
        figure: { family: 'composition', indicator: 'distribution_dpe' },
        reading: {
          story_key: 'etat-energetique-du-parc',
          params: ['classification', 'part_passoires', 'part_abc', 'n_dpe'],
          template: [
            { type: 'text', content: 'Le parc de ' },
            { type: 'territoire' },
            { type: 'text', content: ' est ' },
            { type: 'strong', children: [{ type: 'param', key: 'classification' }] },
            { type: 'text', content: ' : ' },
            { type: 'param', key: 'part_passoires' },
            { type: 'text', content: ' de passoires thermiques. ' },
            {
              type: 'link',
              href: '/sources',
              children: [{ type: 'text', content: 'Sources' }],
            },
          ],
        },
      },
    ],
    indicator_keys: ['mix_logements', 'statut', 'age_du_bati', 'type', 'prix_m2', 'part_passoires', 'distribution_dpe'],
    story_keys: ['etat-energetique-du-parc'],
    sources: {
      mix_logements: 'logements',
      statut: 'logements',
      age_du_bati: 'logements',
      type: 'logements',
      prix_m2: 'dvf_2025_dep22',
      part_passoires: 'dpe_22',
      distribution_dpe: 'dpe_22',
    },
    indicator_labels: {
      mix_logements: 'Mix de logements',
      statut: 'Statut d’occupation',
      age_du_bati: 'Âge du bâti',
      type: 'Type de logement',
      prix_m2: 'Médiane prix au m²',
      part_passoires: 'Part de passoires thermiques',
      distribution_dpe: 'Distribution des étiquettes DPE (A à G)',
    },
    detail_labels: {
      mix_logements: {
        principales: 'Résidences principales',
        secondaires: 'Résidences secondaires',
        vacants: 'Logements vacants',
      },
      statut: {
        proprietaire: 'Propriétaires',
        hlm: 'Locataires HLM (parc social)',
        locataire_prive: 'Locataires du parc privé',
        loge_gratuit: 'Logés gratuitement',
      },
      age_du_bati: {
        lt1919: 'Avant 1919',
        '1919_1945': 'De 1919 à 1945',
        '1946_1970': 'De 1946 à 1970',
        '1971_1990': 'De 1971 à 1990',
        '1991_2005': 'De 1991 à 2005',
        '2006_plus': 'De 2006 à aujourd’hui',
      },
      type: {
        maison: 'Maisons',
        appartement: 'Appartements',
      },
      prix_m2: {
        '2021': '2021',
        '2022': '2022',
        '2023': '2023',
        '2024': '2024',
        '2025': '2025',
      },
      distribution_dpe: {
        A: 'A',
        B: 'B',
        C: 'C',
        D: 'D',
        E: 'E',
        F: 'F',
        G: 'G',
      },
    },
    param_labels: {
      classification: 'Classification',
      part_passoires: 'Part de passoires thermiques',
      part_abc: 'Part des étiquettes A/B/C',
      n_dpe: 'Nombre de DPE recensés',
    },
    classification_labels: {
      'parc-performant': 'performant',
      'parc-intermediaire': 'intermédiaire',
      'passoire-energetique': 'une passoire énergétique',
      'parc-heterogene': 'hétérogène',
    },
  },
  economie: {
    theme: 'economie',
    subgroups: [
      {
        key: 'sante-et-taille',
        label: 'Santé et taille du tissu productif',
        framing: 'La santé du tissu productif local : l\u2019emploi salarié au lieu de travail et le chômage au sens du recensement.',
        indicators: ['effectifs_salaries', 'chomage'],
        figure: { family: 'scalar', indicator: 'effectifs_salaries' },
        reading: {
          story_key: 'ce-que-la-commune-abrite',
          figure: { family: 'list', indicator: 'lq' },
          params: ['rang', 'activity_label', 'lq', 'n'],
          template: [
            { type: 'text', content: 'La commune se spécialise dans ' },
            { type: 'strong', children: [{ type: 'param', key: 'activity_label' }] },
            { type: 'text', content: ' (rang ' },
            { type: 'param', key: 'rang' },
            { type: 'text', content: ' du top 5). ' },
            {
              type: 'link',
              href: '/sources',
              children: [{ type: 'text', content: 'Sources' }],
            },
          ],
        },
      },
      {
        key: 'structure-verte',
        label: 'La structure verte',
        framing: 'La place des établissements verts dans le tissu productif.',
        indicators: ['eco_activites'],
         figure: { family: 'scalar', indicator: 'eco_activites' },
      },
    ],
    indicator_keys: ['effectifs_salaries', 'chomage', 'eco_activites'],
     story_keys: ['ce-que-la-commune-abrite'],
    sources: {
      effectifs_salaries: 'flores_a88',
      chomage: 'rp_chomage',
      eco_activites: 'sirene_snapshot',
    },
    indicator_labels: {
      effectifs_salaries: 'Effectifs salariés (lieu de travail)',
      chomage: 'Chômage (population active)',
      eco_activites: 'Part des éco-activités',
    },
    detail_labels: {},
    param_labels: {
      rang: 'Rang',
      activity_label: 'Activité dominante',
      lq: 'Location quotient (LQ)',
      n: 'Nombre d’établissements',
    },
  },
  milieux: {
    theme: 'milieux',
    subgroups: [
      {
        key: 'artificialisation',
        label: 'L\u2019artificialisation',
        framing: 'La consommation de la terre par l\u2019urbanisation : l\u2019état artificialisé et le flux annuel.',
        indicators: ['artif_par_habitant', 'conso_enaf_annuel'],
        figure: { family: 'trajectory', indicator: 'artif_par_habitant' },
        reading: {
          story_key: 'se-densifier-setaler-ou-sen-aller',
          params: ['periode_pop', 'periode_artif', 'delta_population', 'trajectoire_artif_par_habitant', 'classification'],
          template: [
            { type: 'text', content: 'Entre ' },
            { type: 'param', key: 'periode_pop' },
            { type: 'text', content: ' et ' },
            { type: 'param', key: 'periode_artif' },
            { type: 'text', content: ', ' },
            { type: 'territoire' },
            { type: 'text', content: ' ' },
            { type: 'strong', children: [{ type: 'param', key: 'classification' }] },
            { type: 'text', content: ' (trajectoire ' },
            { type: 'param', key: 'trajectoire_artif_par_habitant' },
            { type: 'text', content: ' par habitant). ' },
            {
              type: 'link',
              href: '/sources',
              children: [{ type: 'text', content: 'Sources' }],
            },
          ],
        },
      },
    ],
    indicator_keys: ['artif_par_habitant', 'conso_enaf_annuel'],
    story_keys: ['se-densifier-setaler-ou-sen-aller'],
    sources: {
      artif_par_habitant: 'ocsge_artificialisation_22_2025',
      conso_enaf_annuel: 'consoenaf',
    },
    indicator_labels: {
      artif_par_habitant: 'Intensité état',
      conso_enaf_annuel: 'Consommation d’ENAF — série annuelle',
    },
    detail_labels: {
      artif_par_habitant: {
        M2: 'État initial (M2)',
        M3: 'État final (M3)',
        '2020': '2020',
        '2021': '2021',
        '2022': '2022',
        '2023': '2023',
        '2024': '2024',
        '2025': '2025',
      },
      conso_enaf_annuel: {
        '2011': '2011',
        '2012': '2012',
        '2013': '2013',
        '2014': '2014',
        '2015': '2015',
        '2016': '2016',
        '2017': '2017',
        '2018': '2018',
        '2019': '2019',
        '2020': '2020',
        '2021': '2021',
        '2022': '2022',
        '2023': '2023',
        '2024': '2024',
      },
    },
    param_labels: {
      periode_pop: 'Période de population',
      periode_artif: 'Période des états OCS-GE',
      delta_population: 'Variation de population',
      trajectoire_artif_par_habitant: 'Trajectoire par habitant',
      classification: 'Classification',
    },
    classification_labels: {
      'grandir-en-se-densifiant': 'grandit en se densifiant',
      'grandir-en-setalant': "grandit en s'étalant",
      'sen-aller-et-consommer-quand-meme': 'se vide, et consomme quand même',
      'les-departs-laissent-la-place-a-la-renaturation': 'se vide, laissant la place à la renaturation',
    },
  },
  mobilite: {
    theme: 'mobilite',
    subgroups: [
      {
        key: 'acces-aux-services',
        label: 'L\u2019accès aux services',
        framing: 'Ce que les bâtiments de la commune peuvent atteindre à pied ou en transports en commun, et l\u2019offre de transport qui le permet.',
        indicators: [
          'voitures_menage',
          'reseaux',
          'reseaux_par_habitant',
          'surface_reseaux_routiers',
          'offre_tc',
          'bornes_recharge',
          'places_stationnement_velo_1000',
          'offre_cyclable',
        ],
        figure: { family: 'scalar', indicator: 'offre_cyclable' },
      },
    ],
    indicator_keys: [
      'voitures_menage',
      'reseaux',
      'reseaux_par_habitant',
      'surface_reseaux_routiers',
      'offre_tc',
      'bornes_recharge',
      'places_stationnement_velo_1000',
      'offre_cyclable',
    ],
    story_keys: [],
    sources: {
      voitures_menage: 'rp_logement_princ',
      reseaux: 'amenagements_cyclables',
      reseaux_par_habitant: 'osm_reseaux',
      surface_reseaux_routiers: 'ocsge_reseaux_routiers',
      offre_tc: 'korrigo',
      bornes_recharge: 'bornes-recharges',
      places_stationnement_velo_1000: 'stationnement-velo',
      offre_cyclable: 'osm_reseaux',
    },
    source_records: {
      rp_logement_princ: {
        dataset: 'INSEE — Recensement de la population, logements (LOG T12)',
        publisher: 'INSEE', url: 'https://www.insee.fr', licence: 'Licence Ouverte 2.0',
        vintage: '2023', freshness: '29 juillet 2026',
        vintages: [{ id: 'rp_logement_princ', label: 'Millésime 2023', version: '2023',
          licence: 'Licence Ouverte 2.0', dateReference: '2023-01-01', datePublication: '2026-07-29' }],
      },
      amenagements_cyclables: {
        dataset: 'Geovelo — Aménagements cyclables France Métropolitaine',
        publisher: 'Geovelo', url: 'https://www.data.gouv.fr', licence: 'ODbL',
        vintage: '2026-08', freshness: '7 août 2026',
        vintages: [{ id: 'amenagements_cyclables', label: 'Snapshot 2026-08', version: '2026-08',
          licence: 'ODbL', dateReference: '2026-08-07', datePublication: '2026-08-07' }],
      },
      osm_reseaux: {
        dataset: 'OpenStreetMap — réseaux routier/cyclable/piéton (extrait Geofabrik Bretagne)',
        publisher: 'OpenStreetMap', url: 'https://download.geofabrik.de', licence: 'ODbL',
        vintage: '2026-08', freshness: '6 août 2026',
        vintages: [{ id: 'osm_reseaux', label: 'Extrait 2026-08', version: '2026-08',
          licence: 'ODbL', dateReference: '2026-08-05', datePublication: '2026-08-06' }],
      },
      ocsge_reseaux_routiers: {
        dataset: 'IGN — OCS GE v2.0, réseaux routiers',
        publisher: 'IGN', url: 'https://geoservices.ign.fr', licence: 'Licence Ouverte 2.0',
        vintage: '2023-2025', freshness: '3 juillet 2026',
        vintages: [{ id: 'ocsge_reseaux_routiers', label: 'Millésime 2023-2025', version: '2023-2025',
          licence: 'Licence Ouverte 2.0', dateReference: '2023-01-01', datePublication: '2026-07-03' }],
      },
      korrigo: {
        dataset: 'Bretagne Mobilité — Korrigo',
        publisher: 'Bretagne Mobilité', url: 'https://data.bretagne.bzh', licence: 'ODbL',
        vintage: '2026-02', freshness: '3 février 2026',
        vintages: [{ id: 'korrigo', label: 'Snapshot 2026-02', version: '2026-02',
          licence: 'ODbL', dateReference: '2026-02-03', datePublication: '2026-02-03' }],
      },
      'bornes-recharges': {
        dataset: 'Etalab — Bornes de recharge pour véhicules électriques',
        publisher: 'Etalab', url: 'https://data.bretagne.bzh', licence: 'Licence Ouverte 2.0',
        vintage: '2026-07', freshness: '4 août 2026',
        vintages: [{ id: 'bornes-recharges', label: 'Snapshot 2026-07', version: '2026-07',
          licence: 'Licence Ouverte 2.0', dateReference: '2026-07-28', datePublication: '2026-08-04' }],
      },
      'stationnement-velo': {
        dataset: 'Ecolab — Stationnement vélo',
        publisher: 'Ecolab', url: 'https://www.data.gouv.fr', licence: 'ODbL',
        vintage: '2022-2025', freshness: '3 février 2026',
        vintages: [{ id: 'stationnement-velo', label: 'Snapshot 2022-2025', version: '2022-2025',
          licence: 'ODbL', dateReference: '2025-01-01', datePublication: '2026-02-03' }],
      },
    },
    indicator_labels: {
      voitures_menage: 'Voitures par ménage',
      reseaux: 'Réseaux à pied / vélo / voiture',
      reseaux_par_habitant: 'Longueur du réseau par habitant',
      surface_reseaux_routiers: 'Part du territoire consacré aux réseaux routiers',
      offre_tc: 'Part des bâtiments près d’un arrêt (à 500 m)',
      bornes_recharge: 'Bornes de recharge pour véhicules électriques',
      places_stationnement_velo_1000: 'Places de stationnement vélo pour 1 000 hab.',
      offre_cyclable: 'L’offre cyclable',
    },
    detail_labels: {
      reseaux: {
        t_longueur: 'Longueur — à pied ou en transports en commun',
        b_longueur: 'Longueur — à vélo',
        c_longueur: 'Longueur — en voiture',
      },
      reseaux_par_habitant: {
        t_km_1000: 'Longueur — à pied',
        b_km_1000: 'Longueur — à vélo',
        c_km_1000: 'Longueur — en voiture',
      },
      voitures_menage: {
        sans_voiture: 'Ménages sans voiture',
        une_voiture: 'Ménages avec 1 voiture',
        deux_plus: 'Ménages avec 2 voitures ou plus',
      },
      offre_cyclable: {
        protege_longueur: 'Longueur protégée',
        protege_km_1000: 'Protégé',
        partage_longueur: 'Longueur partagée',
        partage_km_1000: 'Partagé',
        total_longueur: 'Longueur totale',
      },
    },
    param_labels: {},
  },
  programmes: {
    theme: 'programmes',
    subgroups: [
      {
        key: 'couverture',
        label: 'Programmes et contrats',
        framing:
          'Les programmes de l’État et les outils juridiques qui couvrent le territoire : labels communaux, contrats intercommunaux et convention ORT — des faits d’action publique, jamais des résultats.',
        indicators: ['couverture_programmes'],
        figure: { family: 'list', indicator: 'couverture_programmes' },
      },
      {
        key: 'subventions',
        label: 'Subventions attribuées',
        framing:
          'Les subventions attribuées par la Région Bretagne au territoire : le total annuel partout, la ventilation par domaine sur les fiches communales.',
        indicators: ['subventions_annuelles', 'subventions_par_domaine'],
        figure: { family: 'scalar', indicator: 'subventions_annuelles' },
      },
    ],
    indicator_keys: ['couverture_programmes', 'subventions_annuelles', 'subventions_par_domaine'],
    story_keys: [],
    sources: {
      couverture_programmes: 'acv',
      subventions_annuelles: 'subventions_scdl',
      subventions_par_domaine: 'subventions_scdl',
    },
    indicator_labels: {
      couverture_programmes: 'Couverture programmatique',
      subventions_annuelles: 'Subventions régionales attribuées (année de référence)',
      subventions_par_domaine: 'Subventions régionales par domaine',
    },
    detail_labels: {
      couverture_programmes: {
        ACV: 'Action Cœur de Ville',
        PVD: 'Petites Villes de Demain',
        CRTE: 'Contrat de Relance et de Transition Écologique',
        "Territoires d'industrie": "Territoires d'industrie",
        ORT: 'Opération de revitalisation de territoire',
      },
      subventions_par_domaine: {
        Agriculture: 'Agriculture',
        'Développement économique': 'Développement économique',
      },
    },
    param_labels: {},
    source_records: {
      subventions_scdl: {
        dataset: 'Région Bretagne — subventions attribuées (SCDL)',
        publisher: 'Région Bretagne',
        url: 'https://data.bretagne.bzh/explore/dataset/subventions-attribuees/',
        licence: 'Licence Ouverte 2.0',
        vintage: '2026-08-05',
        freshness: 'hebdomadaire',
      },
      acv: {
        dataset: 'ANCT — Programme Action cœur de ville : liste des communes sélectionnées (COG 2025)',
        publisher: 'ANCT',
        url: 'https://www.data.gouv.fr/fr/datasets/programme-action-coeur-de-ville/',
        licence: 'Licence Ouverte 2.0',
        vintage: 'COG 2025',
        freshness: '24 septembre 2025',
      },
    },
  },
}

/** The promoted Mobilité metadata slice, including the raccordement subgroup. */
export const metadonneesMobiliteRaccordementFixture: ThemeMetadata = (() => {
  const base = structuredClone(metadonneesThemesFixtures.mobilite)
  const detailsCourbe = Object.fromEntries([
    ['t0000', '0'], ['t0015', '15'], ['t0030', '30'], ['t0045', '45'],
    ['t0060', '1 h'], ['t0090', '1 h 30'], ['t0120', '2 h'], ['t0180', '3 h'],
    ['t0240', '4 h'], ['t0300', '5 h'], ['t0360', '6 h'],
  ])
  base.subgroups = base.subgroups.map((group) => group.key === 'acces-aux-services'
    ? { ...group, indicators: group.indicators.filter((indicator) => indicator !== 'offre_tc') }
    : group)
  base.subgroups.push({
    key: 'offre-transports-commun',
    label: 'L’offre de transports en commun',
    framing:
      'La part des bâtiments à moins de 500 mètres d’un arrêt, et le raccordement du territoire au réseau : la population bretonne joignable en 90 minutes en transports en commun, par des trajets planifiés aller simple entre arrêts.',
    indicators: ['offre_tc', 'raccordement_tc', 'raccordement_courbe', 'raccordement_reference'],
    figure: { family: 'scalar', indicator: 'offre_tc' },
  })
  base.indicator_keys = [
    ...base.indicator_keys,
    'raccordement_tc',
    'raccordement_courbe',
    'raccordement_reference',
  ]
  base.sources = {
    ...base.sources,
    raccordement_tc: 'raccordement_gtfs_national',
    raccordement_courbe: 'raccordement_gtfs_national',
    raccordement_reference: 'raccordement_gtfs_national',
  }
  base.source_records = {
    ...(base.source_records ?? {}),
    raccordement_gtfs_national: {
      dataset: RACCORDEMENT_GTFS_FIXTURE_SOURCE,
      publisher: 'Lusk',
      url: 'https://github.com/CalumRob/lusk',
      licence: RACCORDEMENT_GTFS_FIXTURE_VINTAGE.licence,
      vintage: RACCORDEMENT_GTFS_FIXTURE_VINTAGE.version,
      freshness: RACCORDEMENT_GTFS_FIXTURE_VINTAGE.datePublication,
      vintages: [{ ...RACCORDEMENT_GTFS_FIXTURE_VINTAGE }],
    },
  }
  base.indicator_labels = {
    ...base.indicator_labels,
    raccordement_tc: 'Population bretonne joignable en 90 minutes en TC',
    raccordement_courbe: 'Courbe de population bretonne jointe selon le temps de trajet',
    raccordement_reference: 'Référence nommée — moyenne des courbes communales évaluées',
  }
  base.detail_labels = {
    ...base.detail_labels,
    raccordement_courbe: detailsCourbe,
    raccordement_reference: detailsCourbe,
  }
  base.indicator_caveats = {
    ...base.indicator_caveats,
    raccordement_tc:
      'Trajets GTFS planifiés entre arrêts, au meilleur départ de la date réelle du modèle ; aucune durée de retour ni liaison bâtiment–arrêt n’est modélisée. Aux niveaux agrégés, les courbes des communes membres ont le même poids, zéros du modèle inclus.',
    raccordement_courbe:
      'Trajets GTFS planifiés entre arrêts, au meilleur départ de la date réelle du modèle ; aucune durée de retour ni liaison bâtiment–arrêt n’est modélisée. Aux niveaux agrégés, les courbes des communes membres ont le même poids, zéros du modèle inclus.',
    raccordement_reference:
      'Moyenne des courbes communales évaluées, jamais une médiane ; elle n’est pas la série de comparaison de la fiche Mobilité.',
  }
  base.map_layers = {
    ...base.map_layers,
    offre_tc: true,
    raccordement_tc: true,
    raccordement_courbe: false,
    raccordement_reference: false,
  }
  base.source_records = {
    ...(base.source_records ?? {}),
    raccordement_gtfs_national: {
      dataset: `${RACCORDEMENT_GTFS_FIXTURE_SOURCE} (issue #728)`,
      publisher: 'Lusk',
      url: 'https://github.com/CalumRob/lusk',
      licence: 'ODbL – © OpenStreetMap contributors (GTFS SNCF/Korrigo)',
      vintage: RACCORDEMENT_GTFS_FIXTURE_VINTAGE.version,
      freshness: RACCORDEMENT_GTFS_FIXTURE_VINTAGE.datePublication,
      vintages: [{ ...RACCORDEMENT_GTFS_FIXTURE_VINTAGE }],
      clocks: [{
        name: 'Horaires GTFS du raccordement',
        frequency: 'instantané versionné ; tout nouveau millésime exige une nouvelle matrice et un nouveau pin',
        reference: 'trajets planifiés au meilleur départ de la date réelle du modèle',
        trigger: 'Recalcul contrôlé après acquisition validée de nouveaux flux GTFS.',
      }],
    },
  }
  return base
})()
