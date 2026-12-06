# `aedar` in the Bloc layout — implementation note (#1219, ADR-0050)

**Status:** implemented on `issue/1219-aedar-blocs`: storage/converter slice,
the generic Bloc read path (§6) and its guarded identity proof. `aedar` stays
`storage='legacy'` in the registry until an operator runs `apply
--to-cellules aedar`; nothing in production reads the new store path before
that explicit decision.

Parent: #1202. Amendment: ADR-0050 « Blocs de Cellules » (2026-12-02). Measured
basis: `docs/cellule-layout-measure-1254.md`. Predecessor layout: migration 051
(#1262).

## 1. What the store now holds

The one converter (`pipeline/R/cellules_ressource.R`, `convertir_aedar_cellules`)
is the only code that knows AEDAR. For the real #1217 artefact it produces:

| stored resource | Blocs | axis | content |
|---|---:|---:|---|
| `aedar` (facts version) | 300,095 | 312 | one Bloc per (territory, TYPEQU); horizon × mode × statistic |
| `aedar` (summary version) | 1,277 | 40 | one Bloc per territory; mode × horizon × kind |
| comparison groups (facts version) | 470 | 312 | the `same_level` references only (see § 3) |
| comparison groups (summary version) | 0 | 40 | none: the presets are group-territory Blocs (see § 3) |

The 2,115 preset fact Blocs and 9 preset summary Blocs are the density-class
and littoral group territories (§ 3), not comparison-group rows.

The summary is a **second version of the same stored resource**, keyed by its
own content hash (the hash the legacy publication already used), not a second
`resource_publication` row: the store's descriptor FK pins every version to the
one registry resource, and ADR-0050 decision 9's separate read identity is
served by that version. #1247/T6 (#1234) merges the read identities; #1219 must
serve both, so it stores both versions and declares
`descriptor.publication_resource_id = 'aedar'` on each.

The packed-axis descriptor names every position's **reading key** (`measure`),
so a generic reader never re-derives AEDAR's measure grammar. The version's
descriptor also carries the TYPEQU reference metadata, the per-target identity
string the legacy rows published, and the publication tokens
(`aedar_content_version`, `input_content_version`, `input_identity`,
`source_snapshot_id`, `publication_mode`, row counts, summary version) — all
produced by the converter, never reconstructed by a reader.

The equipment range is a **coordinate in the Bloc key** (`typequ:A104`), not a
status: the Cellule's status array is exactly the 312 packed positions. Absent
artefact values are `not_available` per position (the artefact carries no
per-measure status); all 470 uncovered `(territory, TYPEQU)` rows are absent
together.

Two stored read identities are deliberate: ADR-0050 decision 9 says one read
identity is one stored resource, and the summary is independently versioned by
its own content hash. #1247/T6 (#1234) merges the two read identities; #1219
must serve both, so it stores both versions and declares
`descriptor.publication_resource_id = 'aedar'` on each.

## 2. Migration 052

Additive generic columns: evidence on Blocs and packed groups (`n_addresses`,
`n_observed`, `n_typequ`, `coverage_status`) and vintage provenance on
`source_vintage` (`url`, `licence`, `attribution`). The legacy AEDAR adapter now
fills the vintage columns too, so the #1219 provenance defect is fixed on the
legacy path before any switch-over.

## 3. Writer

The one Cellule writer accepts the read identities a stored resource declares
and deletes them together (`publication_resource_id` in the descriptor). No
second writer.

## 4. Volume and timing

One clean local run through `pipeline/scripts/measure-cellule-aedar-volume.R` on
the local `lusk_it_volume` (receipt `volume-1796283367-35fc9b67`; conversion
reused from `cellules-aedar-v3.rds`). The probe reads the real #1217 artefact in
place, writes the **legacy** layout with the producer's own writers, then the
**Bloc** layout through the one writer, checks value identity against the
artefact, and times the **API's own read functions** and the public HTTP route
through FastAPI's TestClient, all against the same schema. PC timings are
same-machine comparisons, not Pi latencies.

All read figures below use the **same intent** on the same territory (`22001`)
and the same one-TYPEQU facts coordinate / full summary. An earlier run's
"SQL-only" facts figure read all 235 TYPEQU rows of the territory (12.5 ms) and
was **not** comparable to the API intent (one TYPEQU, 1 ms); it is replaced by
the like-for-like measurements below.

| figure | legacy | Bloc |
|---|---:|---:|
| rows | 1,155,580 legacy rows | 299,248 Blocs + 2,594 packed groups |
| store bytes | 1,160.5 MB | **397.8 MB** (2.92× smaller) |
| `apply` (seconds) | 186.3 | **109.0** (0.58×) |
| — facts/status literals (s) | — | 54.7 |
| — fact COPY (s) | — | 35.3 |
| — blocs/source/group COPYs (s) | — | 9.6 |
| — transaction overhead/validation (s) | — | 9.4 |
| API facts, round trips | 6 | 6 |
| API facts, SQL+fetch p50/p95 (ms) | 1.00 / 1.14 | 0.94 / 0.99 |
| API facts, Python assembly p50/p95 (ms) | 0.15 / 0.17 | 0.42 / 0.46 |
| **API facts total p50/p95 (ms)** | **1.15 / 1.31** | **1.35 / 1.42** |
| API summary, round trips | 6 | 6 |
| API summary, SQL+fetch p50/p95 (ms) | 1.03 / 1.07 | 0.83 / 0.84 |
| API summary, Python assembly p50/p95 (ms) | 0.18 / 0.19 | 0.20 / 0.21 |
| **API summary total p50/p95 (ms)** | **1.21 / 1.26** | **1.03 / 1.05** |
| HTTP facts p50/p95 (ms, TestClient) | 107.6 / 112.6 | 87.6 / 151.1 |
| HTTP summary p50/p95 (ms, TestClient) | 70.7 / 106.2 | 72.3 / 109.0 |

`apply` is **faster** than the legacy apply (109.0 s vs 186.3 s), so ADR-0050's
« apply no slower than today » is met. The two changes that got there: the array
literals are formatted by jsonlite's C encoder in bounded chunks (54.7 s instead
of ~164 s for `sprintf` per value; the chunking keeps the 93 M-value buffer out
of memory), and a republished version no longer re-formats them at all.

**Read latency now meets the ADR's +20 % line on the like-for-like API intent**:
facts total is +17 % at p50 and +8 % at p95; summary is 15 %/17 % **faster**.
Both paths do 6 round trips. The read path was closed by:

- one whole Bloc row per (territory, TYPEQU) instead of one row per packed
  position, so facts/summary fetch one row and map the declared axis in Python;
- checking only the **requested** Bloc keys in preflight (the old domain check
  scanned all 299 k stored keys: 74 ms → 17 ms per HTTP request);
- decoding only the **requested** target identity (the 487 KB descriptor declares
  1,268 identities; parsing all of them cost ~4 ms per read, now ~0.4 ms);
- one registry/schema decision per request, with the content version reused from
  the same row.

The HTTP numbers are the public route through FastAPI's `TestClient` (in-process,
no network). Their absolute level (~70–150 ms) is dominated by the per-request
catalogue dependency and the harness; the facts p95 varies run to run (this run
151 ms, a previous one 107 ms against a legacy 114 ms). The ADR metric is the
sweep's real end-to-end p95; this harness is the closest local proxy and the
owner should judge the remaining HTTP spread.

The converter spends 577 s converting 92.8 M values into Blocs (one-off per
version, outside the `apply` budget); it remains follow-up work.

## 5. #1247 (multi-value `typequ`)

Stays with T6 (#1234); it does **not** fall out for free. Nothing in this
change admits or rewrites a multi-value TYPEQU cohort address: every intent
still addresses `typequ:[one value]`, and the reader's `bloc_keys` filter is
`typequ:<value>`. The packed layout makes the fix cheap later (a row can carry
`cellule.typequ` from its Bloc key) but #1219 does not change the read contract.

## 6. The API read path (landed)

One dispatch point in `api/aedar_reads.py` (`_cellule_store_mode`) asks the
registry which store serves `aedar`. When it says `cellule`, the generic
projections in `api/cellule_store.py` supply the same row shapes the legacy
queries returned, and every caller keeps one implementation:

1. `declared_descriptor(conn, resource_id, content_version=None)` — the
   descriptor pinned by the live registry row, or the exact summary version.
2. `position_rows(...)` — `cellule_bloc` × `unnest(values,statuses)` ×
   `jsonb_array_elements(packed_axis)`, ordered by `(target, bloc, position)`,
   yielding `(target, type, bloc_key, measure, value, status, evidence)`. Matching
   is on the `(target_type, target_id)` pair.
3. `provenance_rows(...)` — Bloc provenance joined to `source_dataset` /
   `source_vintage` (URL, licence, attribution, dates).
4. `bloc_count` (with `packed=True` for packed-position/`n_typequ` counts),
   `distinct_bloc_keys`, `law_rows` — marker counts, cohort work bounds, the
   published-descriptor domain check, and the aggregate law (sum/min/max/
   uniformity in SQL, so float accumulation is the store's).
6. The AEDAR readers build their legacy row shapes from those projections
   (facts, summary, fixed and selected comparison, aggregate law, cohort
   per-cell and summary counts); `api/cohort_reads.py` and the reader preflight
   use the same dispatch.

No AEDAR table, shape or storage branch is added: the descriptor name, the
packed-axis reading key and the declared reference metadata are the
converter's. `cellule_store.py` knows no resource and no AEDAR concept; the
only store knowledge in `aedar_reads.py` is which declared keys to read.

### Guarded proof

`api/tests/integration/test_cellule_store_http.py` publishes a small AEDAR
artefact (10 reference territories × the 235-TYPEQU registry, 160 comparison
rows, 80 summary readings) through the pipeline's own `apply` on a disposable
`lusk_it_contract` schema:

- `test_aedar_bloc_store_answers_every_sweep_intent_identically` derives its plan
  from `api/scripts/http_sweep.py` itself, so it covers every advertised level,
  intent and context for both read identities, the C and NC focal communes, and
  the planner's multi-member selections; each fixed comparison is expanded to
  every advertised context. It compares **raw response bytes** (not parsed
  JSON) between the legacy tables and the Bloc store, then changes the abandoned
  legacy rows at every level and table and proves the bytes do not move.
- `test_aedar_bloc_store_round_trips_to_legacy_byte_identically` runs
  `--to-legacy` and proves the same bytes and zero remaining Bloc rows. The
  return is proven from a fresh publication because the writer's
  unchanged-version fast path leaves identical fact rows untouched; the shape
  writer is still invoked, and the test asserts the real post-return store and
  response.

The store read figures in §4 are the same `position_rows` SQL the new path
executes; the API adds in-process row assembly on top, and §4 now reports both
the SQL and the API numbers separately.

## 7. Follow-ups folded in (#1265 review)

- `test_cellule_evidence_migration_contract.py` pins `cellule_statut_nom` to
  `api/read_rows.py` `CELLULE_STATUSES`.
- `api/migrations/README.md` states which 050/051 contracts remain after 052.

## 8. Presets are group territories (#1300)

A density-class or littoral preset is the same kind of fact as an EPCI
aggregate: one pooled row per (group, TYPEQU) with the same 312 measures and
evidence, plus its 40-reading summary. It is therefore stored as **Blocs of the
group territory** — `target_type` is the declared comparison context
(`density_class`, `littoral`; any future preset is added without a schema
change) and `target_id` the group code (`6`, `C`, ...) — and read by the same
territory Bloc reader as `epci`/`bretagne`:

- facts: `_cellule_direct_reference` (the one reader `_aedar_direct_reference`
  and the presets share), statistic derived from the target type, stored
  Statut de Cellule read;
- summary: `_cellule_summary_rows` (the reader territory summaries use).

The comparison-group reader (`cellule_store.group_position_rows`) and its
counter (`comparison_counts`) are deleted: no preset name remains in
`cellule_store.py`, and no preset reaches `cellule_comparison_group`.

**A preset is a group whose `statistic == "pooled"`, not a hard-coded list.**
The converter selects preset facts on `comparison$groups$statistic == "pooled"`
(a producer declaration, `aedar_aggregates.R`) and keeps every other group
(e.g. `same_level` medians) in `cellule_comparison_group`. The summary presets
are keyed off the artefact's named 40-reading slots; today those are
`density_rows` (context `density_class`) and `littoral_rows` (context
`littoral`). **A future preset needs today; there is no generic `<context>_rows` discovery.**
Pooled facts are already generic, but named summary slots are not:

1. **Producer** (`pipeline/R/aedar_aggregates.R`): emit pooled
   `statistic == "pooled"` `comparison$groups` with `comparison_context=<context>`;
   produce a real 40-reading summary table with the same columns/status/provenance
   as today's summaries; write it in `ecrire_aedar_comparaison_rows`; expose it
   as an explicitly named slot in `comparaison_aedar_pour_artefact`.
   Currently `density_class` uses `density_rows` + `density_class_summaries`
   and `littoral` uses `littoral_rows` + `littoral_summaries`; neither
   `<context>_rows` nor `<context>_summaries` is inferred.
2. **Converter** (`pipeline/R/cellules_ressource.R`): add an explicit
   `if (!is.null(rows$comparison$<named_slot>)) references_resume[[\"<context>\"]] <- rows$comparison$<named_slot>`
   beside `references_resume$density_class <- rows$comparison$density_rows`
   and `references_resume$littoral <- rows$comparison$littoral_rows`.
   `.paquet_presets_resume_aedar` reads `references_resume`; pooled facts use
   generic `es_pooled` / `contextes_pooled`. The
   `for (contexte_pooled in contextes_pooled)` check then fails loudly if no
   summary was inserted.
3. **Missing-summary check** (`pipeline/R/aedar_aggregates.R`
   `comparaison_aedar_pour_artefact`): `pooled_contexts` is computed, but the
   loud checks currently name only `density_class` and `littoral`; add the
   future context's manifest-descriptor + returned-summary check. Converter
   still checks again independently.
4. **API** (`api/aedar_reads.py`): add `<context>` branches in
   `_aedar_comparison_snapshot`, `_aedar_prepare_fixed_aggregate_batch`, and
   `_aedar_fixed_aggregate_snapshot`, resolving `group_id`, target type and
   provenance; call `_cellule_direct_reference(reference_type=<context>)` /
   `_cellule_direct_reference(reference_type=<context>)` (pooled; `_aedar_direct_reference`
   is the `direct` variant) and `_cellule_reference_summary_rows(context=<context>)`.
   Add producer-specific
   summary validation and include `<context>` in the existing
   `context not in ("density_class", "littoral")` conditions where required.
   **No preset name or schema change is needed in `cellule_store.py`.**

A declared pooled preset whose summary is missing **fails loudly**
(`comparaison_aedar_pour_artefact` and the converter).

`same_level` is left as a comparison group on purpose. Its statistic is the
**median** over all EPCI/département territories of the region, which is a
different statistic from the Région's own direct aggregate; since #768/#859 the
API already serves that Région Bloc for `same_level`, so the median rows are
written but never read. They are not a preset pooled aggregate.

**Statistics after a switch (#1320).** `apply` does not run `ANALYZE` after a
switch-over: it runs as `lusk_publisher`, which does not own the tables, so the
former post-switch ANALYZE was refused with a PostgreSQL warning while `apply`
still reported success. Fresh planner statistics come from autovacuum; the
switch runbook may include an optional manual `ANALYZE` as `postgres` after the
transaction commits. (The #1294 first-sweep timeout came from stale statistics
immediately after a switch-over, but an in-transaction ANALYZE by a non-owner
role is not a workable fix.)
