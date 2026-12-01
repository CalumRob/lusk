# Contract audit — where the API and the app encode the per-shape model (#1218)

- **Type:** research ticket, no production change. Parent #1202 (PRD), design
  [ADR-0050](adr/0050-one-cellule-store-for-every-resource.md) (accepted 2026-12-01).
- **Vocabulary** (`CONTEXT.md`): « Cellule » (236-237), « Statut de Cellule » (240-241),
  « Règle d'absence » (244-245), « Ressource sémantique de service » (744-760).
- **Target recalled, not reopened:** one identity = one stored resource (ADR-0050 decision 9), one
  closed status set — mesurée, secret statistique (suppressed), non disponible, non prise en charge
  (unsupported), non publiée — (decision 7), a declared Règle d'absence (decision 2), every resource
  carries its own comparison (decision 10).
- **Method.** Static reading of `api/`, `app/src/`, `pipeline/R/`,
  `pipeline/inst/extdata/` on `origin/main` at `318067e3`. Every claim carries `file:line`.
  No database was contacted and no suite was run: this report audits the contract, it does not
  measure it.

## At a glance

| Measure | Value | Where |
|---|---|---|
| Shape words in the response contract | **11** — 9 storage words (`scalar`, `series`, `profile`, `named_reference`, `ordered_series`, `collection`, `observed_collection`, `period_detail`, `anchored_membership`) + 2 AEDAR cohort words (`aedar_per_cell_cohort`, `aedar_summary_cohort`) | `api/cohort_reads.py:176,327,523,630,713,798,932,959`; `api/snapshot_reads.py:1679,2055,2150,2352,2573,2626,2690,2772` |
| `declaration.shapes` reads in `app/src` (non-test) | 47 sites / 16 files | §3 |
| `.shapes` / `shapes:` occurrences in `app/src/__tests__` | 175 | §3.3 |
| `.shapes` reads in `api/*.py` | 28 | §1 |
| `REGISTRE_FORMES_RESSOURCE` references in `pipeline/R` | 26 | `pipeline/R/splitter_ressources.R:369-495` |
| Tables declared in `api/schema.sql` | 55, of which **47 belong to a shape layout** (scalar 7, profile 8, series 16, collection 9, AEDAR 7) | `api/schema.sql` (`CREATE TABLE` ×55) |
| Distinct status vocabularies in `api/schema.sql` | **8** — 6 fact-status, 1 comparison-result (`available`/`unavailable`), 1 AEDAR coordinate classification (`classified`/`hors_gamme`/`absent`) — written across 9 literals | §4.1 |
| Guarded API tests / app spec files | 458 unit + 139 integration functions; 238 spec files | `api/tests/`, `app/src/__tests__/` |

## 1. Response fields that name a shape or family

| # | Field | Emitted (API) | App consumer | What the app does with it |
|---|---|---|---|---|
| S1 | `shape` — a bare shape string in every read `result`/cohort body | `api/cohort_reads.py:176,327,523,630,713,798,960` (values `scalar`, `declared_profile`, `ordered_series`, `period_detail`, `anchored_membership`, `aedar_*_cohort`); `api/snapshot_reads.py:1679,2055,2150,2352,2413,2486,2552,2573,2621,2690,2772` (values `named_reference`, `series`, `scalar`, `ordered_series`, `collection`, `observed_collection`) | `app/src/atelier/acquisition.ts:141-167` (picks a row array by key, then re-labels it `scalar`/`aedar`/`declared_profile`/`ordered_series`); `app/src/payload/themeFactsAdapter.ts:168-256,766-789`; `app/src/payload/sparseCollectionPage.ts:24,75,117`; `app/src/payload/themeAcquisition.ts:329,633,1184`; `app/src/payload/mapSemanticAcquisition.ts:78`; `app/src/payload/seriesSemanticAcquisition.ts:586` | Chooses the envelope, the validation rule and the reader. `mapSemanticAcquisition.ts:78` even intersects the response word with the discovery word (`declaration.shapes.find(c => c === data.shape)`), which only matches where both happen to be spelled the same |
| S2 | `family` (`scalar`, `profile`, `ordered_series`, `named_reference`, `collection`, `aedar`) | `api/publication_outcomes.py:26-33` (closed set), `:36-55` (`family_for_resource`: reads `resource.shapes` + `resource_kind`), `:83-86` (outcome) | `app/src/payload/semanticResourceClient.ts:97-100` (copy of the set), `:110-123` (hand-written mirror of `family_for_resource`), `:585-598` (rejects a mismatch), `app/src/atelier/acquisition.ts:172` | Validates a typed-absence against its own second implementation of the mapping; stores `family` on the unavailable cohort |
| S3 | `shapes` (array) in discovery | `api/resource_catalogue.py:94-110` (`asdict` of `IndicatorResource`, which carries `shapes` at `:43`), filled at `:828-830,900,997` | 47 sites, §3.1-3.2 | Selects the reader, the page layout, the map layer fields and the Atelier cache key |
| S4 | One row array per shape — `observations`, `profiles[].cells`, `series[].points`, `values`, `territories[].entries/.relationships/.summaries`, `facts`, `measures`, `points`, `axis_comparisons`, `scalar_facet` | `api/semantic_resource_reader.py:799-807` (`observations`); `api/cohort_reads.py:314,329` (`profiles`/`cells`), `:515,525,622,632` (`series`/`points`), `:712-716,793-801` (`territories`/`entries`/`relationships`/`summaries`), `:964` (`values`); `api/snapshot_reads.py:1447,1568,1655,2844` (`points`); `api/aedar_reads.py:310` (`measures`) | App sniffs the key (`atelier/acquisition.ts:142-165`); series and profile readers read their own key (`seriesSemanticAcquisition.ts:586`; `profileAcquisition.ts:694-695`) | The response *is* the shape. There is no common row contract to validate |
| S5 | `axis_values` / `axis_numeric_values` | `api/snapshot_reads.py:1447,1568` (descriptor `axis_values`,`axis_numeric_values`), `api/semantic_resource_reader.py:383,394` (`PublishedSeriesAxis`) | `app/src/components/fiche/FigureTrajectoire.vue:63-65`; `FigureCompositionDpe.vue:37-38`; `app/src/carte/coucheModel.ts:72` (`nativeContract.axisValues`) | Rebuilds the axis order for the figure. Only the series shape transports its axis this way; a profile's axes travel as discovery `axis_values` tuples and `profile_axis` rows (`api/semantic_resource_reader.py:402-409`), a scalar has none |
| S6 | `measure_facets` (312 per-cell + 40 aggregate readings) | `api/resource_catalogue.py:758-778` (validated, projected), `:970-978` (summary inherits the aggregate's facets) | `app/src/__tests__/aedar-api-client.spec.ts:33,70,107`; AEDAR comparison client | Enumerates the addresses it may ask for. Legitimate under ADR-0050 decision 8 **if** it becomes the declared dimension rather than an AEDAR-only field |
| S7 | `cellule` declaration | `api/resource_catalogue.py:298-330`, `:205-208` (`_CELLULE_SHAPES = {scalar, declared_profile, ordered_series}` — AEDAR, collections and typed readings are excluded) | `app/src/atelier/join.ts:92-101`; `app/src/atelier/acquisition.ts:72-76` (cache key includes `shapes` **and** `cellule`) | Binds Atelier cells. Only three of the five shapes declare a coordinate space, so the Atelier's addressable universe is itself shape-defined |
| S8 | `counts_available` | `api/resource_catalogue.py:57,550-570` (`scalar_contracts` only) | `app/src/payload/scalarCohort.ts:440-443,470,553,727-728` | Decides whether `support_count`/`denominator_count` may be requested — a scalar-only capability flag inside otherwise generic discovery |
| S9 | Six version tokens, one per shape | `content_version` (most), `profile_content_version` (`api/snapshot_reads.py:419,472,2776`), `publication_id` (`api/snapshot_reads.py:1563,1649,2840`), `collection_content_version` (`api/observed_collections.py:156,191,203`), `aedar_content_version` (`api/aedar_reads.py:113-117,879`), `descriptor_version` (`api/profile_reads.py:13`) | `app/src/payload/themeAcquisition.ts:128-179` (`datasetGeneration` branches on the five families, each requiring a different token) | Asserts coherence per shape. ADR-0050 gives one version per resource, so five of these six names have no future |
| S10 | `evidence` | `api/resource_catalogue.py:99-103` (built from `side_relations`, which carry `storage_relation`/`publication_table`/`fields`) | **nothing** — no app file reads discovery `evidence` (the app `evidence` hits are unrelated fiche section content) | Exports storage table names to the browser. No producer declares `semantic_resources` or `side_relations` today (`pipeline/inst/extdata/theme-metadata/*.json`), so the field is always `[]` in production and only exercised by `api/tests/resource_grammar_fixtures.py:32-51` |
| S11 | `resource_kind` (`indicator`, `aedar_source_grain`, `aedar_territory_summary`) and `shapes = (kind,)` for non-indicator resources | `api/resource_catalogue.py:58,997` | `app/src/payload/semanticResourceClient.ts:113-115` (`kind.startsWith('aedar_')`) | Re-derives AEDAR membership from the kind string; for AEDAR, `shapes` carries a *kind* (`aedar_source_grain`), not a shape — one field, two vocabularies |

### 1.1 The API discovers the shape by probing serving tables

`api/cohort_reads.py:332-367` (`_indicator_shape`) asks Postgres which descriptor table has a row:
`to_regclass('scalar_descriptor'|'profile_descriptor'|'series_descriptor')` at `:345-346` and
`:355-356`, then compares the answer to the producer declaration at `:363-366`. The same probe is
repeated in `api/snapshot_reads.py:2575-2586`. Under ADR-0050 there is no table to probe: the shape
disappears, so this branch (and its `503 "Indicator has ambiguous collection/storage declarations"`
at `api/cohort_reads.py:349`) has no subject left.

### 1.2 Three vocabularies for the same five shapes

| Vocabulary | Example | Source of truth |
|---|---|---|
| Storage table | `scalar_descriptor`, `profile_descriptor`, `series_descriptor`, `observed_collection_descriptor`, `aedar_*` | `api/schema.sql`; probed at `api/cohort_reads.py:342-344` |
| Producer/registry shape | `scalar`, `declared_profile`, `ordered_series`, `observed_collection`, `aedar` | `pipeline/R/splitter_ressources.R:369-495`; `resource_publication.shape` (`pipeline/R/registre_ressource.R:15,68-75`) |
| Response / discovery family | `scalar`, `profile`, `series`, `collection`, `named_reference`, `ordered_series`, `declared_profile`, `observed_collection` | `api/snapshot_reads.py:2150` (`scalar`) vs `:2578` (`profile`, `series`) vs `:2690` (`observed_collection`) vs `api/cohort_reads.py:327` (`declared_profile`) |

The app already copes with the drift by accepting both spellings: `themeFactsAdapter.ts:789`
(`shape === 'declared_profile' || item.shapes.includes('declared_profile')`) and
`mapSemanticAcquisition.ts:78`. The app **test fixtures also disagree with the API**:
`app/src/__tests__/helpers/semanticApiFixtures.ts:927,1008` emit `shape: 'declared_profile'` /
`'ordered_series'` where the API emits `'profile'` / `'series'` (`api/snapshot_reads.py:2615`).
A contract that needs three spellings and two test vocabularies is already unenforceable.

## 2. Read identities that are not exactly one stored resource

`pipeline/R/splitter_ressources.R:437-443` makes the two identities explicit for owned series
(`publication = dataset_id`, `decouverte = indicator_id`), and `pipeline/R/registre_ressource.R`
publishes additional discovery identities per stored resource. Measured against ADR-0050 decision 9
(and CONTEXT.md:753-757, « _Avoid_: alias / vue (an identity over another resource's facts) »):

| # | Discovery (read) identity | Stored resource / registry row | Evidence | ADR-0050 conflict | Proposed target |
|---|---|---|---|---|---|
| I1 | `raccordement_reference` | `raccordement_courbe` (owned series dataset) | `pipeline/R/registre_ressource.R:204-221` (a series route publishes a *second* semantic identity for its reference curve); `pipeline/R/publish_series.R:1149` (`aliases <- c(raccordement_reference="raccordement_courbe")`); metadata `theme_mobilite.json` route `reference_indicator: raccordement_reference`, `reference_read_route: true`; app special-case `app/src/payload/raccordementSemanticProjection.ts:9,119,186,202` | An alias over another resource's facts | The reference curve is a **reference target** of `raccordement_courbe`: `{kind: reference, id: bretagne_all_assessed_communes_mean}`, read through `target.kind == "reference"` on the one resource. ADR-0050 decision 6 admits exactly two target kinds, a territory or a reference declared by the descriptor; the `named_reference` shape and pseudo-territories are retired, so the alias resource and its `named_reference` target kind both go. The stored identity (`raccordement_courbe`) already carries the curve; only its second read identity disappears |
| I2 | `aedar_territorial_aggregate` **and** `aedar_territory_summary` | one row: `aedar` | `pipeline/inst/extdata/semantic-resource-contracts.json:5-6` and `:371-372` (`publication_resource_id: "aedar"` for both); `pipeline/R/registre_ressource.R:179-196` (`declarations_semantiques_publication` matches on `publication_resource_id`); `api/resource_catalogue.py:74-77`; `api/resource_publication.py:22-28` | Two read identities over one stored resource | One identity `aedar` whose declared Cellule dimension is the union of the axes (`typequ`,`horizon`,`mode`,`statistic`,`kind`) with `valid_combinations` authoritative (decision 8). The per-cell/summary split then belongs to the combination set, not to a resource identity — and the `family` axis of the address (§1 S6, `api/aedar_models.py:64-72`) disappears |
| I3 | `prix_m2` | **two** rows: `prix_m2` (shape `scalar`) and `dvf_prix_m2` (shape `owned_series`) | `pipeline/inst/extdata/theme-metadata/theme_habitat.json`: `scalar_contracts` contains `prix_m2` **and** `indicator_pages.prix_m2.series_dataset_id = dvf_prix_m2`; `pipeline/R/registre_ressource.R:225-237` (`declarations_decouverte_publication` suppresses the scalar row's discovery declaration precisely because « A dual scalar/owned-series indicator has ONE semantic discovery identity but two registry rows »); API `api/semantic_resource_reader.py:183-185,469-472,750-754,816-820` (`_has_dual_scalar_series`, `scalar_facet`); admission `api/resource_catalogue.py:689-702` | One identity over two stored resources | Publish the latest-year value as its **own** resource (decision 9: « overlapping data … is computed by the producer and published as its own resource »), e.g. `prix_m2_derniere_annee` + `dvf_prix_m2`, and delete the `scalar_facet` envelope. One identity, one row |
| I4 | `artif_par_habitant` | `ocsge_artif_etats` (owned series dataset) | `pipeline/inst/extdata/theme-metadata/theme_milieux.json:90` (`"series_dataset_id": "ocsge_artif_etats"`); `pipeline/R/splitter_ressources.R:437-443`; app fixtures must translate it (`app/src/__tests__/helpers/semanticApiFixtures.ts:186-194,170`) | Identity ≠ stored resource | Rename the stored resource to the semantic identity (`artif_par_habitant`) at the next switch-over, or declare the pair in discovery until #1224. Preferred: the identity **is** the resource id, so discovery becomes the registry one-to-one |
| I5 | `conso_enaf_annuel`, `subventions_annuelles` | same id | `pipeline/inst/extdata/theme-metadata/theme_milieux.json` and `theme_programmes.json`: `indicator_pages.*.series_dataset_id` equal the identity; `pipeline/R/splitter_ressources.R:112-119` | none | Control cases: keep as they are |
| I6 | `aedar_source_grain` (a `resource_kind`) vs `aedar_territorial_aggregate` (a `resource_id`) | — | `api/aedar_models.py:69-72`; `api/resource_catalogue.py:997` | Naming, not a second stored resource | Fold into I2: `resource_kind` is an implementation axis, not a public identity |

No further alias pairs exist: every other discovery identity in `theme-metadata/*.json`
`indicator_keys` resolves to a registry row of the same name through
`pipeline/R/registre_ressource.R:198-223`.

## 3. App code that branches on shape/family

### 3.1 Route and layout selection

| Site | What it branches on | Why it is a finding |
|---|---|---|
| `app/src/views/IndicateurPage.vue:141,276-277,284,294,309-313,551` | `resource.shapes.includes('declared_profile' / 'ordered_series' / 'scalar' / 'period_detail')`, `shapes.length === 1` | The page decides *which reader to run* from the storage shape. Under ADR-0050 there is one reader, so this classification loses its input |
| `app/src/indicateurs/pagePresentation.ts:84-93` | `shapes` → `layoutFamily` (`profile`/`trajectory`/`scalar`/`sparse-collection`) | **Presentation is derived from storage.** This is the app-side counterpart of the shape model and must become a producer/app-declared presentation key |
| `app/src/components/fiche/OngletTheme.vue:129-131` | `nativeContract.shapes` → figure family | same |
| `app/src/components/fiche/FigureCompositionDpe.vue:37` | `nativeContract.shapes.includes('declared_profile')` | same |
| `app/src/carte/coucheModel.ts:54,98-109` | `declaration.shapes` filter; `shapes.includes('scalar')` | The layer set depends on shape: a scalar resource becomes one detail-free layer, every other shape one layer per declared detail. A storage fact decides the map's layers |
| `app/src/fiche/content/demandInventory.ts:50` | `shapes.includes('named_reference')` | The demand inventory counts a shape |

### 3.2 Per-shape readers, acquisitions and special cases

| Module | Shape / resource it owns | Evidence |
|---|---|---|
| `app/src/payload/scalarCohort.ts` | `scalar` (and the pooled facet of the dual resource) | `:408,440,450,756` |
| `app/src/payload/profileAcquisition.ts` | `declared_profile` | `:229,560,694-695,812,857` |
| `app/src/payload/seriesSemanticAcquisition.ts` | `ordered_series` | `:586,790,911` |
| `app/src/payload/sparseCollectionPage.ts` | `period_detail` | `:24,75,117` |
| `app/src/payload/mapSemanticAcquisition.ts` | all five, each with its own field projection | `:78-163` (`scalar`/`declared_profile`/`period_detail`/`ordered_series`/`anchored_membership`), `:219-241` |
| `app/src/payload/themeFactsAdapter.ts` | all five, each with its own validity rule | `:168-256`, `:615-621`, `:681`, `:789` |
| `app/src/payload/themeAcquisition.ts` | five publication families, five version tokens | `:128-179` |
| `app/src/payload/raccordementSemanticProjection.ts` | **one resource**, hardcoded | `:9` (`indicator_id: 'raccordement_courbe'` literal type), `:119,186,202` |
| `app/src/views/IndicateurPage.vue:1014-1016` | `adapter.indicator === 'raccordement_courbe'` drops three fact keys | a named-resource exception in the page |
| `app/src/payload/semanticResourceClient.ts:110-123` | second implementation of `family_for_resource` | duplicates `api/publication_outcomes.py:36-55` |
| `app/src/atelier/acquisition.ts:141-167,176`; `app/src/atelier/types.ts:25-32,54-57`; `app/src/atelier/join.ts:92,156` | the Atelier learns the shape from the response and reports `unsupported_shape` | the browser-facing vocabulary of storage |

### 3.3 Per-shape fixtures and tests

| Artifact | Evidence |
|---|---|
| A grammar fixture literally named after the five shapes | `api/tests/resource_grammar_fixtures.py:27-51` (`five_shape_grammar`, `SHAPES`, `storage_relation`) |
| A browser fixture that re-implements every shape's payload, including the wrong `shape` words | `app/src/__tests__/helpers/semanticApiFixtures.ts:681-1104` (`shape: 'declared_profile'` at `:927`, `'ordered_series'` at `:1008`, `'scalar'` at `:594,1046`, `'series'` at `:366`); per-resource special cases at `:117-194` |
| Per-shape spec files | `api/tests/test_scalar_contract.py`, `test_owned_series_contract.py`, `test_profile_published_comparison.py`, `test_observed_collection_comparison.py`, `test_aedar_contract.py`; app `annual-series-api-page.spec.ts`, `profile-page-api.spec.ts`, `scalar-cohort-api-page.spec.ts`, `native-scalar-api-bridge.spec.ts`, `native-series-page-boundary.spec.ts` |
| Guarded suite volume | 458 `def test_` in `api/tests/*.py`, 139 in `api/tests/integration/*.py`, 238 `.spec.ts` under `app/src/__tests__` |

These are the numbers #1216 and #1226 must measure before and after; the audit only records the
baseline shape of the problem.

## 4. Statuses outside the closed Statut de Cellule set, and implicit absence rules

### 4.1 Eight status vocabularies in one schema (nine literals)

`CONTEXT.md:241` fixes one closed set: mesurée, suppressed, non disponible (`not_available`),
non prise en charge (`unsupported`), non publiée (`not_published`). The serving schema declares
**eight distinct vocabularies across nine `IN (…)` literals**: seven fact-status literals collapsing
to six memberships (rows 1 and 2 differ only in enumeration order), one comparison-result vocabulary
(row 8) and one coordinate classification (last row).

| # | `IN (…)` set | Column, table | Line | What it actually is |
|---|---|---|---|---|
| 1 | `measured, not_available, suppressed, unsupported` | `status`, `profile_observation` | `api/schema.sql:48` | fact status — four of the five |
| 2 | `measured, suppressed, unsupported, not_available` | `status`, `scalar_observation` | `:167` | same membership as #1, other order (a ninth literal) |
| 3 | `measured, suppressed, unsupported, not_available, not_published` | `status`, `scalar_comparison_territory`, `profile_comparison_territory` | `:269,331` | fact status, closed set |
| 4 | `measured, missing` | `status`, `ordered_series`, `series_dataset_observation`, `series_named_reference` | `:364,492,518` | fact status + a storage-only `missing` |
| 5 | `measured, missing, not_published` | `status`, `ordered_series_comparison_territory` | `:411` | fact status + `missing` |
| 6 | `measured, not_published` | `status`, `observed_collection_comparison_territory` | `:836` | fact status, two values |
| 7 | `measured, not_available` | `status`, `aedar_comparison_territory` | `:1134` | fact status, two values |
| 8 | `available, unavailable` | `status`, `aedar_territory_summary`, `aedar_density_class_summary`, `aedar_littoral_summary` | `:1041,1103,1121` | **a comparison result**, not a Cellule status |
| — | `classified, hors_gamme, absent` | `typequ_gamme_status`, `aedar_territorial_aggregate` | `:1011` | **a classification of the `typequ` coordinate**, not a status |

`missing` is a sixth fact value with no Cellule meaning; `not_published`, `not_available` and
`unsupported` are each legal in some tables and rejected in others.

**How the two non-fact vocabularies are treated under ADR-0050** (decision 7 defines a status as
what a published Cellule says about its *value*, so neither of these is one):

- **`typequ_gamme_status` (`:1011`)** is a property of the `typequ` coordinate, i.e. a declared
  coordinate attribute (decision 8), not the Cellule's status. It stays AEDAR domain data — typed at
  `api/aedar_models.py:286`, read at `api/aedar_reads.py:313,329` — and it moves into the declared
  coordinate-value envelope that already carries `value`/`label`/`unit`
  (`api/resource_catalogue.py:254-258`) when the AEDAR dimension is declared. **Owned by T6**; T2
  explicitly excludes it. Note it has **no app consumer** today (no `gamme` reference in `app/src`
  reaches this field), so the move is API-only.
- **`available`/`unavailable` (`:1041,1103,1121`)** is a comparison *outcome* over a group, not a
  Cellule status. It is emitted from one shared shape and consumed in the browser as an outcome:

| Direction | Evidence |
|---|---|
| Emitted | `api/snapshot_reads.py:559,729,791,1021,1237,1683,1925,1983,2402` (`"status": "available" if … else "unavailable"`), `:2360`, `api/observed_collections.py:132` (the companion closed reason set) |
| Consumed | `app/src/payload/themeFactsAdapter.ts:151`; `profileAcquisition.ts:539,603`; `scalarCohort.ts:281`; `seriesSemanticAcquisition.ts:410,464`; `orderedSeriesAdapter.ts:58,145`; `IndicateurPage.vue:1687,1707,1730,1746` |

  **Owned by T2b**, a separate small ticket: it keeps a two-word comparison outcome but in a
  vocabulary disjoint from the five Cellule statuses, and its three per-table copies move into the
  single comparison store of decision 3. T2 does not touch it, because a comparison outcome belongs
  to the comparison grain and would otherwise leak back into the fact-status migration.

### 4.2 Status vocabularies in the read paths

| Vocabulary | Where | Values outside the five |
|---|---|---|
| Five-value Cellule status | `api/snapshot_reads.py:545,572,968,982,1043`; `app/src/payload/scalarCohort.ts:551,779`; `app/src/payload/themeFactsAdapter.ts:341,537-539` | — (the reference list) |
| Storage `missing` | `api/snapshot_reads.py:1920`; `api/schema.sql:364,411,492,518` | `missing` |
| Two-value AEDAR | `api/aedar_reads.py:863,996,1188,1293` (`"measured"` / `"not_available"` only) | collapses three of five |
| `availability` instead of status | `api/cohort_reads.py:710-711,793-794` (`observed` / `no_record`); `app/src/atelier/types.ts:54-57` | `observed`, `no_record` (+ the app wrapper's `available`) |
| Comparison-result status — **T2b**, not a Cellule status | `api/snapshot_reads.py:559,729,791,1021,1237,1683,1925,1983,2360,2402` (`available` / `unavailable`); `api/schema.sql:1041,1103,1121`; `api/observed_collections.py:132` (`reason`: `fewer_than_two_comparable_values`, `unsupported_comparison_contract`) | a second status axis |
| Read-outcome status | `app/src/payload/semanticResourceClient.ts:132-135` (`available` / `publication_unavailable`); `api/publication_outcomes.py:61,85` | a third |
| App union with a sixth value | `app/src/payload/types.ts:150` (the five words plus `'unavailable'`); `app/src/payload/orderedSeriesAdapter.ts:126`; `app/src/payload/seriesSemanticAcquisition.ts:790` | `unavailable` |
| App sets that disagree with each other | `app/src/payload/profileAcquisition.ts:16` (four values, no `not_published`) vs `:749` (five); `scalarCohort.ts:14-22` (four cases, `measured` falls through to `null`) | — |

### 4.3 Implicit absence rules (nothing declares what an absent Cellule means)

| Rule the code assumes | Evidence | Why it violates decision 2 |
|---|---|---|
| A suppressed/absent AEDAR cohort row simply does not appear | `api/cohort_reads.py:889` (« missing or suppressed territories are absent, never zero »), `:907`, `:943-947` | Absence is turned into a *reading rule* at the reader. The Cellule model publishes an explicit status instead: « An explicit status row says more than an absence » (ADR-0050 decision 7) |
| A period-detail row implies `measured`; no row implies `no_record` | `api/cohort_reads.py:700` (`"status": "measured"` hardcoded), `:710-711` | The status is derived from existence, not published |
| A missing membership row means « not a member » | `api/cohort_reads.py:752-801` (only listed anchors become relationships; no declared `non` rule) | This is exactly the Règle d'absence case (« non » over a closed list) that must be *declared*, and today it is assumed |
| A non-finite or null value means « absent », with no status carried | `app/src/atelier/acquisition.ts:122-125`; `app/src/atelier/types.ts:44-52` (`CohortValue` has no status field) | The Atelier cannot tell « non disponible » from « secret statistique » from « non publiée » |
| Absence of a comparison member means « not eligible » | `api/snapshot_reads.py:965-969,977-983` (`result_valid` accepts only `measured` with ranks, or one of `suppressed`/`unsupported`/`not_available`/`not_published` with all nulls — `missing` falls outside both groups) | Eligibility law is re-encoded per table in SQL |

## 5. Proposed contract tickets

Each ticket is independently shippable (API + app together, plus the pipeline declaration it
depends on) and is verified by the same three steps: **sweep**, **app walk**, **suite**.

Ordered by how much it simplifies the storage migration — not by effort.

| # | Ticket | Simplifies the migration by | Depends on |
|---|---|---|---|
| T1 | **Read contract: one identity, one envelope, no `shape`** | Deleting `_indicator_shape`'s table probe (`api/cohort_reads.py:332-367`), the row-key sniffing (`app/src/atelier/acquisition.ts:141-167`), `_FIELDS_BY_SHAPE` (`api/resource_catalogue.py:498-508`), `_legacy_fields` (`api/semantic_resource_reader.py:671-686`) and the three vocabularies of §1.2. The generic Cellule reader needs a single row contract to exist at all | — |
| T2 | **One status set on every fact read; declared Règle d'absence** | Collapsing the seven fact-status literals (`api/schema.sql:48,167,269,331,364,411,492,518,836,1134`) to the five-value set, deleting `missing` and `no_record`, and giving the Cellule converter one status column instead of five layouts' worth of rules. Excludes the two non-fact vocabularies: the comparison outcome is T2b, and `typequ_gamme_status` is a coordinate attribute owned by T6 | T1 (envelope known) |
| T2b | **A comparison outcome is not a Cellule status** | Replacing the `available`/`unavailable` status columns (`api/schema.sql:1041,1103,1121`) and their twelve emitters (`api/snapshot_reads.py:559,729,791,1021,1237,1683,1925,1983,2360,2402`) with one named comparison outcome on the single comparison store (decision 3), in a vocabulary disjoint from the five Cellule statuses — today `available` reads like a status word in both the app and the API | T2 |
| T3 | **One version token per resource** | Replacing `profile_content_version`, `publication_id`, `collection_content_version`, `aedar_content_version` and the per-shape `descriptor_version` with the resource version + reference version; deletes `datasetGeneration`'s five branches (`app/src/payload/themeAcquisition.ts:128-179`) | T2 |
| T4 | **`prix_m2`: one identity = one stored resource** | Removing the dual `_has_dual_scalar_series` path (`api/semantic_resource_reader.py:183-185,469-472,750-754,816-820`), the `scalar_facet` envelope, and the special registry rule `pipeline/R/registre_ressource.R:225-237`. Without it, generic `apply` needs an exception for exactly one resource (#1216/#1222) | T1 |
| T5 | **A reference is a Cellule target, not a read identity** | Removing the alias publication in `pipeline/R/registre_ressource.R:204-221`, `publish_series.R:1149`, the `named_reference` target kind itself (replaced by `reference`, decision 6), and the hardcoded reader `app/src/payload/raccordementSemanticProjection.ts:9` + page exception `IndicateurPage.vue:1014-1016` | T4 (identity rule settled) |
| T6 | **AEDAR: one read identity over the Cellule dimension** | Removing `family` from the AEDAR address and the two-registrations-one-row shape (`semantic-resource-contracts.json:5-6,371-372`); prerequisite for #1219 rather than for #1217 | T1, T3 |
| T7 | **Drop the storage vocabulary from discovery** | Deleting `evidence`, `storage_relation`, `publication_table`, `side_relations` (`api/resource_catalogue.py:63-65,99-105,950-961,1004-1010`) and `counts_available` (`:57`), so discovery is the registry one-to-one (decision 9). `evidence` is currently dead in production (§1 S10) | T1, T4, T5, T6 |
| T8 | **App selects reader and layout from a declared presentation, not `shapes`** | Removing 47 `shapes` reads, including `pagePresentation.ts:84-93` and `IndicateurPage.vue:141-313`; the page no longer knows the storage layout | T1, T7 |
| T9 | **One identity per stored resource for the owned-series datasets** | Renaming `ocsge_artif_etats` → `artif_par_habitant` (and the same check for every `series_dataset_id`), so `splitter_ressources.R:437-443` no longer needs a two-name rule | T5 (alias policy) |
| T10 | **Retire the five-shape test scaffolding; parameterise the guarded suite** | Collapsing `five_shape_grammar` (`api/tests/resource_grammar_fixtures.py:27-51`) and the per-shape spec files into one parameterised contract suite; this is the size/duration measurement #1216 and #1226 need | T1-T8 landed |

### 5.1 Ticket detail (scope and verification)

Every ticket below is verified by:

1. **Sweep** — `python api/scripts/http_sweep.py <base_url> --output before.json` on the pre-change
   image, the same after, then `python api/scripts/http_sweep.py --compare before.json after.json`
   (`api/scripts/http_sweep.py:9-11,883-895`). The sweep plans reads from discovery only
   (`_plan_reads`, `:609-648`; `_coordinates`, `:446-472`), so it is sensitive to discovery-grammar
   changes and blind to response-field renames — hence step 2.
2. **App walk** — load, at desktop and phone width: the fiche, `/carte`, `/atelier`, and every
   affected `/indicateurs/<theme>/<key>` page. Per-shape coverage set: `habitat/prix_m2`
   (dual + series), `habitat/distribution_dpe` + `habitat/mix_logements` (profile, comparison
   dependency), `habitat/part_passoires` (scalar + comparison), `demographie/densite` (the #1216
   tracer), `milieux/artif_par_habitant` (owned series, identity ≠ dataset), `mobilite/raccordement_courbe`
   plus its reference target, `programmes/subventions_par_domaine` (period_detail),
   `programmes/couverture_programmes` (anchored_membership), and the two AEDAR pages.
3. **App suite** — `npm --prefix app test`; API unit tests in the touched module.

| Ticket | API scope | App scope | Extra evidence to record in the PR |
|---|---|---|---|
| T1 | `api/cohort_reads.py`, `api/snapshot_reads.py`, `api/semantic_resource_reader.py`, `api/resource_catalogue.py` (`_FIELDS_BY_SHAPE`, `_legacy_fields`), `api/observed_collections.py`, `api/profile_reads.py`, `api/aedar_reads.py`: one `result` row array, `shape` removed | `atelier/acquisition.ts`, `themeFactsAdapter.ts`, `sparseCollectionPage.ts`, `seriesSemanticAcquisition.ts`, `profileAcquisition.ts`, `scalarCohort.ts`, `mapSemanticAcquisition.ts` | Before/after sweep JSON; the walk receipts; a diff of the single row schema per intent |
| T2 | `api/schema.sql` (one fact-status `CHECK`; `:1011` and `:1041,1103,1121` untouched — see T2b/T6), `api/snapshot_reads.py:545,572,968,982,1043,1920`, `api/aedar_reads.py:863,996,1188,1293`, `api/observed_collections.py:204`, `api/cohort_reads.py:700`, plus a declared `absence_rule` per resource in the descriptor | `types.ts:150`, `scalarCohort.ts:14-22`, `profileAcquisition.ts:16`, `orderedSeriesAdapter.ts:126`, `themeFactsAdapter.ts:341`, `atelier/types.ts:44-57` (carry the status into `CohortValue`) | A table mapping every current value to the five, plus the declared rule per resource; the Atelier must show the same reason copy as the fiche |
| T2b | `api/schema.sql:1041,1103,1121`; `api/snapshot_reads.py:559,729,791,1021,1237,1683,1925,1983,2360,2402`; `api/observed_collections.py:132` (reason set) | `themeFactsAdapter.ts:151`; `profileAcquisition.ts:539,603`; `scalarCohort.ts:281`; `seriesSemanticAcquisition.ts:410,464`; `orderedSeriesAdapter.ts:58,145`; `types.ts:167,171`; `IndicateurPage.vue:1687,1707,1730,1746` | one outcome word per comparison (not two) plus a closed reason set; the sweep diff must show identical `eligible_count`/`missing_count`/rank fields for every compared resource |
| T3 | every reader that emits a second version token; `api/profile_reads.py:13`, `api/observed_collections.py:156,191,203`, `api/aedar_reads.py:113-117`, `api/snapshot_reads.py:1563,1649,2840` | `themeAcquisition.ts:128-179` becomes one branch | token inventory before/after; sweep equality on `content_version` |
| T4 | `api/semantic_resource_reader.py:183-185,469-472,750-754,816-820`; `api/resource_catalogue.py:689-702`; the `scalar_facet` envelope in `api/snapshot_reads.py`; `pipeline/R/registre_ressource.R:225-237`; publisher split of `prix_m2` | `themeFactsAdapter.ts:256,529,766-773`; `themeAcquisition.ts:1269-1271`; `scalarCohort.ts` pooled facet path; fixtures `semanticApiFixtures.ts:196-212,893` | both identities appear in discovery with their own registry row; no `scalar_facet` key in any response |
| T5 | `pipeline/R/registre_ressource.R:204-221`; `publish_series.R:1149`; discovery `target_ids` for `raccordement_courbe` | `raccordementSemanticProjection.ts` (delete the hardcoded reader or make it read a target), `IndicateurPage.vue:1014-1016`, `fiche/content/ficheGrammar.ts:149` | sweep shows one fewer resource and the same reference values through the target |
| T6 | `semantic-resource-contracts.json` (one resource id), `api/aedar_models.py:64-72,125-233` (`family` removed from the address), `api/resource_catalogue.py:339-354,422-495,971-991`, `api/publication_outcomes.py:45-46` | `app/src/fiche/content/aedar*.ts`, `aedarComparisonClient.ts` (address by coordinates only) | a per-Cellule fact comparison between the two identities' union and the current responses (facts identical, order aside) |
| T7 | `api/resource_catalogue.py:63-65,94-110,950-961,1004-1010`, `:57`, `api/tests/resource_grammar_fixtures.py` | `semanticResourceClient.ts:25,230,234`; `scalarCohort.ts:440` | discovery payload before/after (no storage identifier, no dead field); app suite green |
| T8 | none | `pagePresentation.ts:84-93`, `IndicateurPage.vue:141-313`, `coucheModel.ts:54,98`, `OngletTheme.vue:129`, `FigureCompositionDpe.vue:37`, `demandInventory.ts:50` | a presentation declaration per resource (app-owned content), then all 47 `shapes` reads gone |
| T9 | `pipeline/R/splitter_ressources.R:437-443` (`identites_publication` no longer needed once ids match) | app fixtures that translate `ocsge_artif_etats` → `artif_par_habitant` (`semanticApiFixtures.ts:170,186-194`) | registry and discovery identity lists identical |
| T10 | `api/tests/` | `app/src/__tests__/` | guarded suite size + duration before/after (feeds #1226) |

## 6. What this audit does **not** propose to change

- **`FamilleFigure` / `figureFamily`** (`app/src/payload/types.ts:994-1002`,
  `app/src/indicateurs/familySeam.ts:53-62,113-150`): this is *presentation* (scalar, trajectory,
  composition, distribution, list, relationship, pyramid, comparison-bars), declared by the producer
  page metadata and app content. It is not the storage shape and it survives ADR-0050. It is,
  however, the natural home for the declared presentation that T8 needs — the two vocabularies must
  stop sharing the word `family` (`api/publication_outcomes.py:26-33` vs
  `app/src/indicateurs/familySeam.ts:5`) or readers will keep conflating them.
- **`measure_facets`** as a declared dimension (T6 keeps it, re-homed), and **`cellule`** as the
  declared coordinate space (T7 keeps it; T1 removes its shape gate at
  `api/resource_catalogue.py:205-208`, so collections and AEDAR also declare one).
- **`publication_resource_id`** as a *migration* column: T4-T6 remove its last users, but the
  registry column itself is #1226's business.

## 7. How to verify this audit later

1. Re-count, from the repo root:
   `Get-ChildItem app\src -Recurse -Include *.ts,*.vue | Where-Object { $_.FullName -notlike '*__tests__*' } | Select-String -Pattern '\.shapes'`
   (47 today); the distinct `status IN (…)` vocabularies in `api/schema.sql` — grep
   `Select-String api\schema.sql -Pattern 'status IN \('` and group by value list (**8 today**: six
   fact-status, `available/unavailable` on the three AEDAR summary tables, and
   `classified/hors_gamme/absent` on `typequ_gamme_status`, across 9 literals); and the shape words
   emitted by `api/cohort_reads.py` + `api/snapshot_reads.py` (11 today). The three numbers are the
   audit's falsifiable claims.
2. Re-run the sweep diff after any contract ticket; a response-field rename does not show in the
   sweep (it plans from discovery, `api/scripts/http_sweep.py:609-648`), so it must be paired with
   the app walk.
3. A ticket is not done while `app/src/payload/semanticResourceClient.ts:110-123` still exists: two
   implementations of `family_for_resource` means the shape vocabulary has not left the contract.

## 8. Anomalies and follow-ups found while auditing

- `app/src/payload/profileAcquisition.ts:16` declares four statuses and `:749` validates five: a
  `not_published` profile observation is accepted by one code path and its reason string produced by
  the other — dead branch today, latent contradiction.
- `app/src/payload/types.ts:150` adds `'unavailable'` to the Cellule status union; no API status word
  produces it for a *fact* (it is a *comparison* result status, `api/snapshot_reads.py:1925`). The
  union conflates the two axes.
- `api/resource_catalogue.py:99-103` exports `evidence` (storage table names) in every discovery
  payload, but no producer declares `side_relations` and no app code reads it: dead publication
  surface that should not survive T7.
- `typequ_gamme_status` (`api/schema.sql:1011`, typed at `api/aedar_models.py:286`, read at
  `api/aedar_reads.py:313,329`) has **no app consumer**: an AEDAR coordinate attribute published to
  nobody, and a good reminder that the third `IN (…)` set in §4.1 is a classification, not a status.
- The app test fixtures emit shape words the API never emits (`declared_profile` / `ordered_series` in
  `semanticApiFixtures.ts:927,1008` vs `profile` / `series` in `api/snapshot_reads.py:2615`). Any
  future test that asserts on `data.shape` will pass against a fixture and fail in production or the
  reverse — a defect class worth a one-line contract test while T1 waits.
- `api/cohort_reads.py:349` and `:361-362` return `503 "ambiguous … storage shapes"` when two
  descriptor tables hold a row for one identity. After T4 this state is unrepresentable; until then
  it is the runtime symptom of I3.
