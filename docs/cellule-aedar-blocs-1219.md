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
| `aedar` (facts version) | 297,980 | 312 | one Bloc per (territory, TYPEQU); horizon × mode × statistic |
| `aedar` (summary version) | 1,268 | 40 | one Bloc per territory; mode × horizon × kind |
| comparison groups (facts version) | 2,585 | 312 | density-class, littoral and same-level references |
| comparison groups (summary version) | 9 | 40 | the fixed density-class and littoral references |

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
the local `lusk_it_volume` (conversion reused from `cellules-aedar-v3.rds`;
store bytes and apply are measured on the same run). The probe reads the real
#1217 artefact in place, writes the **legacy** layout with the producer's own
writers, then the **Bloc** layout through the one writer, checks value identity
against the artefact, and times the **API read functions** (Python assembly
included) in both stores. PC timings are same-machine comparisons, not Pi
latencies.

| figure | legacy | Bloc |
|---|---:|---:|
| rows | 1,155,580 legacy rows | 299,248 Blocs + 2,594 packed groups |
| store bytes | 1,160.5 MB | **397.8 MB** (2.92× smaller) |
| `apply` (seconds) | 183.9 | **107.1** (0.58×) |
| `apply` inside facts/status literals (s) | — | 56.2 |
| `apply` inside the fact COPY (s) | — | 35.0 |
| `apply` inside the blocs/source/group COPYs (s) | — | 6.9 |
| one territory, SQL facts read p50/p95 (ms) | 11.5 / 12.0 | **5.5 / 6.0** |
| one territory, SQL summary read p50/p95 (ms) | 0.5 / 1.0 | 0.5 / 1.0 |
| **API** facts read p50/p95 (ms, assembly included) | 1.02 / 1.12 | 8.27 / 8.72 |
| **API** summary read p50/p95 (ms, assembly included) | 1.09 / 1.12 | 2.91 / 3.17 |

`apply` is now **faster** than the legacy apply on this PC (107.1 s vs 183.9 s),
so ADR-0050's « apply no slower than today » is met. The two changes that got
there: the array literals are formatted by jsonlite's C encoder in bounded
chunks (56.2 s instead of 164 s for `sprintf` per value; the chunking keeps the
93 M-value buffer out of memory), and a republished version no longer
re-formats them at all.

**Read latency is over the ADR's +20 % line on this local measurement.** The
server-side SQL is faster (facts 5.5 vs 11.5 ms), but the API's Python assembly
costs 8.27 ms p50 against 1.02 ms for the legacy read. The breakdown of one cold
Bloc read: marker/registry/reference 12.45 ms, descriptor parse (cached after
first use) 1.28 ms, `position_rows` 4.11 ms, provenance 3.43 ms. A per-process
descriptor cache (keyed by serving schema and content version, so a
republished version misses) already removes the repeated 190 KB JSON parse;
what remains is the extra round trips and row assembly. This is reported plainly
for the owner: the local ratio misses +20 %, while the sweep's end-to-end p95
(which includes HTTP and JSON encoding) is the ADR's actual metric and was not
measured here.

The converter itself spends 577 s converting 92.8 M values into Blocs (one-off
per version, outside the `apply` budget). It is the largest remaining cost of
the switch-over and is recorded as follow-up work.

**Follow-up:** remove the descriptor's per-target identity array from the hot
read (a generic reference relation keyed by target) if the sweep's p95 confirms
the local ratio matters.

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
   yielding `(target, type, bloc_key, measure, value, status, evidence)`.
3. `group_position_rows(...)` — the same for `cellule_comparison_group`, with
   group evidence (`statistic`, counts, `n_typequ`, coverage).
4. `provenance_rows(...)` — Bloc provenance joined to `source_dataset` /
   `source_vintage` (URL, licence, attribution, dates).
5. `comparison_counts`, `bloc_count`, `distinct_bloc_keys`,
   `law_rows` — marker counts, cohort work bounds, the published-descriptor
   domain check, and the aggregate law (sum/min/max/uniformity in SQL, so float
   accumulation is the store's).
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
