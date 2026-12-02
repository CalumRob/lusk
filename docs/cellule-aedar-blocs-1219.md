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

One clean run through `pipeline/scripts/measure-cellule-aedar-volume.R` on the
local `lusk_it_volume` (receipt `volume-1796229258-6f0eff85`: HEAD
`5b93e1ea`, `dirty: false`, `succeeded: true`, DB peak 1.57 GB). The probe reads
the real #1217 artefact in place, writes the **legacy** layout with the
producer's own writers (facts, summary, comparison, fixed summaries), then the
**Bloc** layout through the one writer, and checks the identity territory's
values/statuses against the artefact. PC timings are same-machine comparisons,
not Pi latencies.

| figure | legacy | Bloc |
|---|---:|---:|
| rows | 1,155,580 legacy rows | 299,248 Blocs + 2,594 packed groups |
| store bytes | 1,160.5 MB | **397.8 MB** (2.92× smaller) |
| `apply` (seconds) | 190.6 | 230.0 (+20.7 %) |
| one territory, facts read p50/p95 (ms) | 12.5 / 14.4 | **6.0 / 7.8** |
| one territory, summary read p50/p95 (ms) | 0.5 / 1.0 | 1.0 / 1.5 |
| facts read, server execution (ms) | 0.174 | **0.140** |
| summary read, server execution (ms) | 0.032 | 0.105 |
| conversion at artefact build (s) | — | 532.5 (one-off per version) |

Both apply figures are far under the issue's **685 s (~11.5 min)** budget. The
Bloc `apply` is 39.4 s slower than the full legacy apply, so ADR-0050's « apply
no slower than today » wording is **missed by 20.7 %** on this PC; the removable
part is R-side literal formatting (the #1254 measurement put it at ~136 s of the
write). The store is 2.9× smaller with its comparison, and the facts read is
faster both client-side and server-side. The summary read pays ~0.5 ms for the
packed 40-position row.

The `aedar` artefact build now spends 532 s converting 92.8 M values into Blocs
(one-off per version, outside the `apply` budget). It is the largest remaining
cost of the switch-over and is recorded as follow-up work.

**Follow-up:** make the writer's array literals cheaper (binary COPY or a
vectorised formatter) if the conversion cost matters for routine builds.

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
artefact (10 reference territories × the 235-TYPEQU registry, 936 comparison
rows, 80 summary readings) through the pipeline's own `apply` on a disposable
`lusk_it_contract` schema:

- `test_aedar_bloc_store_answers_every_sweep_intent_identically` compares every
  intent the sweep uses (facts, all facts, fixed comparison for density, littoral,
  epci, bretagne and same-level, selected comparison, both read identities,
  cohort and batch) byte-for-byte between the legacy tables and the Bloc store,
  then makes the abandoned legacy rows observably stale and proves the answers
  do not move.
- `test_aedar_bloc_store_round_trips_to_legacy_byte_identically` runs
  `--to-legacy` and proves the same answers and zero remaining Bloc rows. The
  return is proven from a fresh publication because `apply` is idempotent on an
  unchanged content version: it does not rewrite the shape tables, which is the
  production contract, not a gap in the read path.

The store read figures in §4 are the same `position_rows` SQL the new path
executes; they did not change. The API adds in-process row assembly on top, so
the §4 figures remain an upper bound on the store side only.

## 7. Follow-ups folded in (#1265 review)

- `test_cellule_evidence_migration_contract.py` pins `cellule_statut_nom` to
  `api/read_rows.py` `CELLULE_STATUSES`.
- `api/migrations/README.md` states which 050/051 contracts remain after 052.
