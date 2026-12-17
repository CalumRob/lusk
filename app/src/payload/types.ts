/**
 * The fiche payload — the TS mirror of the pipeline contract
 * (docs/architecture.md §The fiche payload, R-side test-contract-payload.R).
 *
 * These interfaces match the JSON projections published to public/data/
 * (indicateurs_<theme>.json, histoires_<theme>.json, territoires.json,
 * run-report.json) field for field. They are the app's half of
 * validate_payload(): drift on the pipeline side must surface here as a
 * loud type/validation error, never as silent wrong figures.
 * #894: apercu.json is RETIRED source-only — no browser type, loader or
 * validator references it anymore (the committed artifact is deleted with #903);
 * the R-side in-memory `apercu` table and apercu.parquet remain the producer
 * contract.
 *
 * Semantics locked by the contract:
 * - ranks are direction-aware ordinals ≥ 1 (1 = best, ADR-0015), each with its
 *   group-size column (« / Y »); null = no comparison group at that level
 * - value null = not computable for that territory
 * - two vintage dates per indicator: reference + publication
 * - territoires.epci is the SIREN for communes, null otherwise
 */

/**
 * The six themes, in canonical order (#408 — Programmes et subventions is the
 * sixth). The FICHE presents Programmes et subventions FIRST and selects it by
 * default (#408) — the presentation order is the fiche's own concern
 * (TerritoireView), never a second canonical list.
 */
export const THEMES_CANONIQUES = [
  'mobilite',
  'demographie',
  'habitat',
  'economie',
  'milieux',
  'programmes',
] as const

export type Theme = (typeof THEMES_CANONIQUES)[number]

export type TerritoireType = 'commune' | 'epci' | 'departement' | 'region'

/** L'ensemble fermé des niveaux territoriaux, dans l'ordre de lecture. */
export const TYPES_TERRITOIRE: readonly TerritoireType[] = [
  'commune',
  'epci',
  'departement',
  'region',
]

/**
 * The sex dimension of an indicator's rows (issue #390): « F » (femmes) or
 * « M » (hommes). Only the sex-split indicators (e.g. structure_age, the real
 * pyramid) carry it; null/undefined = the row is not sex-split (the historical
 * scalar / total rows).
 */
export type Sexe = 'F' | 'M'

/** Les libellés lecteur des deux codes sexe INSEE, partagés par l'Atelier et la fiche. */
export const LIBELLES_SEXE: Readonly<Record<Sexe, string>> = {
  F: 'Femmes',
  M: 'Hommes',
}

/** Reference table — one row per territory, the real names (LIBGEO/LIBEPCI). */
export interface Territoire {
  territoire: string
  type: TerritoireType
  nom: string
  departement: string | null
  epci: string | null
  /** Pipeline-owned INSEE communal density classification, when published. */
  classe_densite_code?: string | null
  classe_densite_libelle_insee?: string | null
  classe_densite_libelle_public?: string | null
  /** Producer-owned littoral classification (#1041): C / NC, null elsewhere. */
  littoral_code?: 'C' | 'NC' | null
  /** The DREAL source's own classement (Mer / Estuaire), provenance for C. */
  littoral_classement_source?: string | null
  /** Appartenances géographiques de la Référence territoriale vivante v2 (#1397). */
  aav?: string | null
  uu?: string | null
  bv?: string | null
  ze?: string | null
  aav_categorie_code?: string | null
  uu_categorie_code?: string | null
  bv_categorie_code?: string | null
}



export type ModeSource = 'cron' | 'manuel'
export type StatutSource = 'frais' | 'échec' | 'à traiter à la main'

/** One dataset's record in the run report (CONTEXT.md §Run report). */
export interface StatutRun {
  id: string
  mode: ModeSource
  status: StatutSource
}

/** The per-run record committed alongside the payload (run-report.json). */
export interface RunReport {
  mode: string
  timestamp: string
  statuts: StatutRun[]
}

/** One dataset's vintage record (vintages.json — the shared source table). */
export interface Vintage {
  id: string
  source: string
  version: string
  licence: string
  date_reference: string | null
  date_publication: string | null
}

/** The assembled payload — everything the app renders, parsed and validated. */
/** The assembled payload — everything the app renders, parsed and validated. */
export interface Payload {
  territoires: Territoire[]
  /** Shared territorial-reference metadata; absent in legacy payloads. */
  territoryMetadata?: TerritoryMetadata | null
  runReport: RunReport | null
  /** The shared vintage table (vintages.json) — optional, like run-report. */
  vintages: Vintage[] | null
  /**
   * The producer per-theme metadata files (theme_<theme>.json, issue #309,
   * wired by #313) — keyed by theme, present themes only. These retain factual
   * labels and page contracts consumed outside shared fiche presentation.
   */
  themeMetadata?: Partial<Record<Theme, ThemeMetadata>>
}

/**
 * The per-theme metadata file (theme_<theme>.json, parent #308, issue #309) —
 * the payload-declared fiche grammar: subgroup order, labels/framing, figure
 * families, typed rich text, the resolved-histoire linkage and the
 * source-reference policy. The app renders labels, order and figures from
 * this file; it never keeps a second vocabulary. Since #408, Programmes et
 * subventions IS a theme — the sixth — and publishes its own
 * theme_programmes.json; its story registry is empty (a theme may hold
 * categorical and numeric indicators and no lecture).
 *
 * The TypeScript validator is the only implementation since #1374 (the R
 * mirror and its parity test were deleted).
 */

/** The eight figure families of the shared figure grammar (ADR-0023, #370). */
export const FAMILLES_FIGURE = [
  'scalar',
  'composition',
  'distribution',
  'trajectory',
  'relationship',
  'list',
  'pyramid',
  'comparison-bars',
] as const

export type FamilleFigure = (typeof FAMILLES_FIGURE)[number]

/**
 * La vocabulaire sémantique fermé des SIX familles de Repères (#437) :
 * scalar · composition · trajectory · distribution · relationship · list.
 * C'est LA
 * liste sur laquelle les quatre tickets de grammaire Repères se branchent
 * (#438 trajectoires, #439 profils/listes, #440 distributions, #441
 * relations) ; les familles pyramid et comparison-bars partagent la mécanique
 * composition sans ajouter de sémantique (ADR-0023).
 */
export const FAMILLES_SEMANTIQUES = [
  'scalar',
  'composition',
  'trajectory',
  'distribution',
  'relationship',
  'list',
] as const

export type FamilleSemantique = (typeof FAMILLES_SEMANTIQUES)[number]

/** The constrained rich-text node types — raw HTML is forbidden (parent #308). */
export const TYPES_NOEUD_TEXTE_RICHE = [
  'text',
  'param',
  'territoire',
  'strong',
  'link',
] as const

export type TypeNoeudTexteRiche = (typeof TYPES_NOEUD_TEXTE_RICHE)[number]

/**
 * The canonical story keys per theme — the hermeticity registry (ADR-0020):
 * a theme's metadata may only link ITS OWN stories, never another theme's —
 * a story key owned by another theme is a cross-theme reference, rejected.
 * Programmes et subventions owns NONE (#408): a theme may legitimately hold
 * categorical and numeric indicators and no lecture — the registry is empty,
 * the theme's fiche subgroups declare no reading, none is invented.
 */
export const CLES_HISTOIRES_PAR_THEME: Record<Theme, readonly string[]> = {
  // #1048 slice 3 — le snapshot Mobilité est retiré : le thème reste canonique
  // mais ne porte aucune lecture (comme Programmes).
  mobilite: [],
  demographie: ['trajectoire-demographique'],
  habitat: ['etat-energetique-du-parc'],
  economie: ['ce-que-la-commune-abrite'],
  milieux: ['se-densifier-setaler-ou-sen-aller'],
  programmes: [],
}

/**
 * The closed salience-reason vocabulary (issue #312): « defaut » for the
 * always-on reading. The retired Mobilité bike-delta salience reason
 * was dropped with its story (#1048 slice 3); the
 * validator refuses any other value — never an invented reason.
 */
export const RAISONS_SAILLANCE = ['defaut'] as const

export type RaisonSaillance = (typeof RAISONS_SAILLANCE)[number]

/**
 * The fiche subgroup per story (issue #312): the groupe each
 * story resolves into, the explicit join the app never infers. Mobilité's
 * snapshot pool is retired (#1048 slice 3) — the theme declares no reading;
 * Économie's readings live in their own groups.
 */
export const GROUPES_PAR_STORY: Record<Theme, Record<string, string>> = {
  mobilite: {},
  demographie: { 'trajectoire-demographique': 'trajectoire-demographique' },
  habitat: { 'etat-energetique-du-parc': 'etat-energetique-du-parc' },
  economie: { 'ce-que-la-commune-abrite': 'sante-et-taille' },
  milieux: { 'se-densifier-setaler-ou-sen-aller': 'artificialisation' },
  programmes: {},
}

/** A text node — raw HTML in the content is forbidden (chevrons rejected). */
export interface NoeudTexte {
  type: 'text'
  content: string
}

/** A reading value — must be declared in the subgroup's reading.params. */
export interface NoeudParam {
  type: 'param'
  key: string
}

/** Renders the territory's name — no payload to carry. */
export interface NoeudTerritoire {
  type: 'territoire'
}

/** A container node — non-empty children; a link never nests inside it. */
export interface NoeudGras {
  type: 'strong'
  children: NoeudTexteRiche[]
}

/** An explicit link node — raw HTML anchors are forbidden; no nested links. */
export interface NoeudLien {
  type: 'link'
  href: string
  children: NoeudTexteRiche[]
}

/** The constrained typed rich-text AST of a reading template. */
export type NoeudTexteRiche = NoeudTexte | NoeudParam | NoeudTerritoire | NoeudGras | NoeudLien

/** The subgroup's compact figure — a family + the indicator it renders. */
export interface FigureSousGroupe {
  family: FamilleFigure
  /** An indicator the subgroup owns — the figure renders the subgroup's matter. */
  indicator: string
}

/**
 * The resolved-histoire reading of a subgroup (parent #308): the explicit
 * story_key link (the app never infers it from names), the reading values
 * the template may reference (params) and the typed rich-text template.
 */
export interface LectureSousGroupe {
  story_key: string
  params: string[]
  template: NoeudTexteRiche[]
  figure?: FigureSousGroupe
}

/**
 * Producer subgroup declaration retained in theme metadata for validation,
 * non-shared-fiche consumers and the two fact-bearing framing clauses whose
 * typed factual context is not available at the shared fiche seam.
 */
export interface SousGroupeMetadata {
  key: string
  label: string
  framing: string
  indicators: string[]
  /**
   * Producer contract (extdata) : required. #868 : the served browser projection
   * (projection_navigateur) no longer ships it — figure presentation is app-owned
   * (fiche/content/ficheGrammar.ts) — so it is optional in the navigateur context.
   */
  figure?: FigureSousGroupe
  /** Absent for an honest indicator-only subgroup (e.g. structure-verte). */
  reading?: LectureSousGroupe
}

/**
 * The producer theme_<theme>.json contract, retained for factual vocabularies,
 * page contracts, validation, two fact-bearing framing clauses and consumers
 * outside the shared fiche subgroup presentation. The shared fiche's subgroup
 * ordering, headings, editorial framing, indicator order, figures and reading
 * copy live in app-owned ficheGrammar.ts, except the explicitly marked
 * producer-sourced factual framing clauses.
 * Validation rules (both sides):
 * - `theme` ∈ THEMES_CANONIQUES (the six, Programmes et subventions included
 *   since #408);
 * - `indicator_keys` / `story_keys` are the theme's registries; each subgroup
 *   indicator ∈ indicator_keys and each reading.story_key ∈ story_keys, and
 *   the bijection holds — every registry entry lives in EXACTLY one subgroup
 *   (nothing orphaned, nothing shared: the unique (territoire × groupe)
 *   identity of the parent #308). `story_keys` MAY BE EMPTY (#408): a theme
 *   may hold categorical and numeric indicators and no lecture — none is
 *   invented; any story that IS declared obeys the same rules as elsewhere;
 * - story keys must be owned by the theme (CLES_HISTOIRES_PAR_THEME — no
 *   cross-theme reference, ADR-0020);
 * - `sources` declares EXACTLY indicator_keys, each to a non-empty source id
 *   (the source-reference policy; the pipeline cross-checks ids against the
 *   vintages table at run time);
 * - the three label maps (issue #318 — the payload-owned vocabulary, the
 *   ONLY labels the fiche and the carte render, never a raw internal key):
 *   `indicator_labels` declares EXACTLY indicator_keys (a French label per
 *   registered indicator), `detail_labels` declares the detail labels of the
 *   multi-detail keys (each declared key ∈ indicator_keys, each label a
 *   non-empty string), `param_labels` declares EXACTLY the union of the
 *   subgroups' reading.params (the story-scalar labels the carte reads). The
 *   bidirectional parity against the published facts — every (key, detail)
 *   row of the payload has its label, no declared label is dead — is the
 *   guard verifierPariteLibelles (validate.ts), run at load.
 * - the fourth map (issue #362 — the reading-VALUE labels):
 *   `classification_labels` maps the classification VALUES of the reading
 *   templates (the pipeline's quadrants/lectures — attire-meurt,
 *   parc-intermediaire…) to their French prose, so a reading never renders a
 *   raw key. Optional for a theme whose templates never reference
 *   `classification` (plus aucun thème depuis la retraite du snapshot Mobilité); REQUIRED (non-empty object of non-empty
 *   strings) once a reading.params references it. The one-directional
 *   parity — every published non-null classification value has its label —
 *   is verifierPariteLibelles.
 */
export interface ThemeMetadata {
  theme: Theme
  subgroups: SousGroupeMetadata[]
  indicator_keys: string[]
  /**
   * Registre des histoires — présent dans le canon producteur (extdata) ;
   * la projection navigateur servie (#868) ne le shippe plus (les lectures
   * déclarées des sous-groupes le remplacent). Optionnel côté app.
   */
  story_keys?: string[]
  sources: Record<string, string>
  /**
   * The indicator labels — EXACTLY indicator_keys, key → French label
   * (the fiche's figures and the carte's indicator layers read it).
   */
  indicator_labels: Record<string, string>
  /**
   * The detail labels of the multi-detail keys — key → (detail → French
   * label). Keys are a subset of indicator_keys; the parity guard proves
   * every published detail value has its label.
   */
  detail_labels: Record<string, Record<string, string>>
  /**
   * The reading-param labels — EXACTLY the union of subgroups[].reading.params
   * (first-declaration order), param → French label. The carte reads it for
   * the story-scalar layers; a raw histoire field name is never a label.
   */
  param_labels: Record<string, string>
  /**
   * The classification-VALUE labels (issue #362 — the 4th map, the reading
   * values): classification key → French prose (attire-meurt → « attire, mais
   * se meurt »). The reading templates resolve the `classification` param
   * through it — a value absent from the map makes the reading unavailable,
   * never a raw key. Optional for themes that never reference `classification`
   * (plus aucun thème) ; REQUIRED once a reading.params references it (non-empty
   * object of non-empty strings). The published-value parity is the
   * verifierPariteLibelles load guard.
   */
  classification_labels?: Record<string, string>
  /** Reusable provenance records. */
  source_records?: Record<string, SourceRecord>
  /** Caveats for published facts; optional producer-declared caveat fallbacks. */
  indicator_caveats?: Record<string, string>
  /** Optional map-layer eligibility, keyed by indicator; omitted entries stay eligible. */
  map_layers?: Record<string, boolean>
  /** Producer-owned eligibility for scalar cohort serving; absent means incumbent static facts. */
  scalar_contracts?: unknown
}

export interface SourceRecord {
  /** Stable source-record key; when nested this is the dataset anchor. */
  id?: string
  dataset: string
  publisher: string
  url: string
  licence: string
  vintage: string
  freshness: string
  sha256?: string
  /** Full freshness rows; the scalar fields remain a compatibility summary. */
  vintages?: SourceVintageRecord[]
  /** Named clocks are structured facts, never prose concatenated by a view. */
  clocks?: SourceClock[]
  caveat?: string
  /** The exact source acquisition endpoint, when the file is a service export. */
  acquisition_url?: string
  /** The producer's statutory/domain definition of the classification. */
  definition?: string
  /** The producer's declared geographic coverage and complement rule. */
  coverage?: string
  /** The source's own classification values, preserved as provenance. */
  classements?: string[]
  /** Structured methodology facts owned by the source record. */
  methodology?: SourceMethodology
}

export interface DensityClassMetadata {
  code: string
  libelle_insee: string
  libelle_public: string
}

export interface TerritoryMetadata {
  schema_version: '1'
  source_records: Record<string, SourceRecord>
  territory_reference_label: string
  density_classes: Record<string, DensityClassMetadata>
}

/** A numeric parameter exposed by a source's methodology contract. */
export interface SourceMethodologyFactor {
  key: string
  label: string
  value: number
  unit: string
}

/** Payload-owned explanation of how a source-derived measure is estimated. */
export interface SourceMethodology {
  title: string
  summary: string
  factors: SourceMethodologyFactor[]
  fallbackFactors?: SourceMethodologyFactor[]
  notes: string[]
}

export interface SourceVintageRecord {
  id: string
  label: string
  version: string | null
  licence: string | null
  dateReference: string | null
  datePublication: string | null
  /** Immutable native observation-revision digest, when supplied by the API. */
  revisionHash?: string
}

export interface SourceClock {
  name: string
  frequency: string
  reference: string
  trigger?: string
}

/** A declared x-axis tick for a metadata-driven trajectory. */
export interface TrajectoryTickMetadata {
  /** Published detail represented by this tick. */
  detail: string
  /** Human label; raw detail keys never render. */
  label: string
  /** Native numeric coordinate for this tick, when the producer declares one. */
  numericValue?: number
  /** Keep this anchor when the chart has to hide dense labels on mobile. */
  mobile?: boolean
}

/** Optional second series, axis grammar and marker for a metadata-driven trajectory. */
export interface TrajectoryReferenceMetadata {
  /** Published indicator key carrying the comparison series. */
  indicator: string
  /** Territory row carrying the reference series. */
  territoire: string
  /** Public label shown in the legend and text alternative. */
  label: string
}

export interface TrajectoryMarkerMetadata {
  /** Detail on the x axis at which the marker is drawn. */
  detail: string
  /** Public label shown with the marker and in the text alternative. */
  label: string
}

export interface TrajectoryMetadata {
  endpoints: string[]
  /** `numeric` positions points from their detail; omitted means ordinal. */
  axis?: 'ordinal' | 'numeric'
  /** Optional explicit axis labels, owned by the metadata contract. */
  axisLabels?: { x: string; y: string }
  /** Optional explicit ticks; omitted trajectories derive labels from details. */
  ticks?: TrajectoryTickMetadata[]
  reference?: TrajectoryReferenceMetadata
  marker?: TrajectoryMarkerMetadata
}
