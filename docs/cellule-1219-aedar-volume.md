# `aedar` in the Cellule store — measured volume, cost and budget (#1219, ADR-0050)

**Status:** stop-work measurement. The Cellule store misses both of ADR-0050's
per-resource budgets for `aedar` by one to two orders of magnitude; per #1219
("if the budget is missed, STOP and report the measurements and the hypotheses")
no converter, reader, migration or switch-over is landed by this change.

Measurements were taken on the guarded test database (`lusk_it_contract` on
`192.168.1.120`, PostgreSQL 18.6/aarch64), in disposable `it_probe_*` schemas,
with the store's own tables and `DBI::dbWriteTable` — the exact COPY path
`remplacer_cellules()` uses. The artefact is the real, live-shaped one from the
#1217 rollout (`E:\Temp\opencode\rollout-1143\artefacts-1217\aedar\a1c901f8…`,
read-only).

## 1. The volume the conversion produces

`aedar` is one stored resource with two read identities (`aedar_territorial_aggregate`,
`aedar_territory_summary`). Its declared Cellule space is
`typequ × horizon × mode × statistic` (235 × 4 × 6 × 13 = 73,320 Cellules) plus
`horizon × mode × kind` (4 × 5 × 2 = 40 summary Cellules). The artefact carries
one *wide* fact per `(territory, typequ)` with 312 measure values.

| Store relation | Rows | Derivation (measured on the artefact) |
|---|---:|---|
| `cellule_dimension` | 73,360 | 73,320 per-cell + 40 summary Cellules |
| `cellule_fact` | **92,969,760** | 1,268 territories × 73,320 Cellules (297,980 wide rows × 312 measures) |
| `cellule_fact_source` | **92,969,760** | ADR-0050 decision 5 is per Cellule; one vintage each |
| `cellule_comparison_group` | **806,520** | 2,585 (context, group_id, typequ) triples × 312 measure Cellules — the issue's figure |
| `cellule_comparison_source` | 806,520 | per-comparison lineage through the same vintage |
| `cellule_resource_descriptor` | 1 | |
| **Total** | **≈ 187.6 M rows** | versus **≈ 1.16 M** rows in the shape's own tables today |

Measured on the artefact: 297,980 wide fact rows (1,268 territories × 235 TYPEQU),
312 measures each, 92,823,120 non-null values and 146,640 absent ones (470
uncovered `(territory, typequ)` rows). The comparison groups are 7 density-class
× 235 TYPEQU × 312, 2 littoral × 235 × 312 (all unavailable) and 2 same-level ×
235 × 312 × 2 cohort types.

The expansion is irreducible inside the model: a Cellule's value is a single
number or boolean, and each of the 312 measures of a wide row is a distinct
declared coordinate combination. There is no "skip the zeros" saving — 86 % of
the values are genuine zeros, i.e. measured Cellules.

## 2. `apply --to-cellules` — 16 to 27 hours

Legacy baseline (same database, from the #1143 rollout receipts, recheck at
#1197): **`apply aedar` = 685.1 s / 688.7 s ≈ 11.5 min**, for ~1.16 M rows.

Measured Cellule write of one territory's grain (73,320 facts + 73,320 sources),
clean heaps, in one transaction like `remplacer_cellules()`:

| Step | 73,320 facts (A) | 73,320 facts (B) | 73,320 facts (C) | 146,640 facts |
|---|---:|---:|---:|---:|
| `cellule_dimension` COPY (73,320 rows, once per version) | 10.4 | 15.6 | 13.4 | 12.3 |
| `cellule_fact` COPY | 27.2 | 10.0 | 9.9 | 41.3 |
| `cellule_fact_source` COPY | 15.3 | 20.9 | 12.8 | 72.5 |
| `COMMIT` (deferred source trigger + FK checks) | 24.0 | 19.4 | 21.5 | 40.9 |
| **fact + source + commit** | **66.4** | **50.4** | **44.2** | **154.6** |

A second run at 146,640 fact rows measured 1,055 s per million fact rows
(167 s); two later, single-territory runs measured 687 s/M and 603 s/M
(`fact` 10.0/9.9 s, `source` 20.9/12.8 s, `commit` 19.4/21.5 s). Four runs
bracket **603–1,055 s per million fact rows** on this host. Projected onto
92,969,760 facts:

- **≈ 56,000–98,000 s ≈ 15.5 to 27 hours**.
- Budget: 685 s. **Missed by ≈ 82–143×.**

The deferred `cellule_fact_source_required` trigger alone is 19–24 s per 73,320
facts (≈ 7.5–8.5 h at full volume): it runs two `EXISTS` probes per Cellule at
commit. Even deleting that trigger would leave ≈ 8–19 h.

## 3. Read latency — 40× the legacy read, on one intent

Legacy read of one territory (`aedar_territorial_aggregate`, the reader's own
projection): **median 6.3 ms** for 50 rows, **23.0 ms** for all 235.

The generic reader's minimum work from the store — one territory's 73,320 facts
aggregated back into 235 rows of 312-measure JSON, using the PK range
`(resource, content_version, target_id)` — measured **median 921 ms** (7 runs,
590 ms in `EXPLAIN ANALYZE`), before any TYPEQU metadata, provenance, status or
validation join. That is **40×** the 235-row legacy read and **146×** the
50-row one. Budget: +20 %.

A Cellule read cannot be made much cheaper by SQL: the cost is fetching and
aggregating 73,320 narrow rows to rebuild 235 wide ones. The `cellule_key`
suffix (`.t:<typequ>`) means a typequ-scoped read cannot be served from the
PK without scanning the territory's whole range, so the projection does not help.

## 4. Storage — ≈ 66 GB for one resource

Clean, vacuumed relations at 73,320 facts:

| Relation | bytes/row (heap + indexes) |
|---|---:|
| `cellule_fact` | 346 |
| `cellule_fact_source` | 360 |

Projected: 92.97 M × 706 B ≈ **65.6 GB**, plus the comparison store (~0.7 GB) and
the dimension (22.6 MB). The guarded database was 94 MB before these runs; the
store's arithmetic lands a single resource at ~70 GB.

The artefact grain has the same shape *before* writing: `cellules.rds` would hold
185.9 M rows as R data frames. At the measured row width the converter would need
tens of GB of RAM to build them; the current artefact format has no streaming
writer, and the grain is add-only and never rewritten (ADR-0049 §5). The
converter as specified is therefore infeasible on its own, independently of the
database (hypothesis — not separately measured; the database write was).

## 5. Observed server incident (reported, not diagnosed)

A 1,466,400-fact / 15-column single COPY transaction crashed the guarded server
(`terminating connection because of crash of another server process`; recovery
completed in ~45 s). The smaller runs (73,320 and 146,640 facts) commit
normally. Suspected OOM on the aarch64 host (`shared_buffers` 128 MB,
`work_mem` 4 MB); the server logs were not available to this worker. At full
volume the store asks this host for ~1,268× the transaction that crashed it.

## 6. Defects found in the store while building the measurement

These are real blockers for **any** multi-axis resource, independent of volume:

1. **The compact-key grammar cannot express a coordinate combination.**
   `pipeline/R/cellules_ressource.R:cle_cellule()` joins axes with `;` and `=`,
   but `cellule_dimension.cellule_key` is checked against
   `'^[A-Za-z0-9_.:-]{1,64}$'` (migration 050). The store rejects e.g.
   `h=5;m=walk;s=share;t=A104`. `densite` works only because its key is `"0"`.
   A `.`/`:` separator fits the grammar and the 64-character bound (measured max
   key length 36 for `h:5.m:walk.s:share.t:A104`), so this is a converter fix,
   not a migration.
2. **Evidence and outcome have no home in the comparison store.**
   `cellule_comparison_group` carries the statistic and territory-membership
   counts, but AEDAR's group rows also publish `n_addresses`, `n_observed` and
   `coverage_status` (and the summary tables a third count, `n_typequ`). Byte-
   identical AEDAR comparison responses need them; today they would need a
   generic store extension (a 051), not "indexing the existing tables".
3. **Provenance is not complete for a byte-identical AEDAR response.**
   `cellule_fact_source` reaches `source_vintage(source_id, vintage_id, version,
   reference_date, publication_date)`, but every AEDAR fact and comparison row
   publishes `source_url`, `licence` and `attribution` as well. Reading them from
   the store needs a vintage extension (051) or an AEDAR-only copy in the
   descriptor — the second being exactly the shape branch ADR-0050 forbids.

## 7. Hypotheses and the decision this ticket needs

- **H1 (primary):** the model's "one Cellule = one scalar" grain is what fails,
  not the writer. AEDAR's fact is a 312-measure wide vector; expanding it is a
  300× row amplification that no indexing or partitioning changes. `apply` and
  read both scale with the number of facts, and both miss by 1–2 orders.
- **H2:** the per-Cellule provenance requirement (decision 5) doubles the write
  and adds ~8.5 h of deferred-trigger work on its own; a "resource-wide vintage"
  exception would halve the rows but still leave ~12 h.
- **H3:** the artefact-format consequence is independent: an add-only 186 M-row
  grain cannot be built in memory by the current converter and cannot be
  rewritten, which ADR-0049's immutability rule forbids anyway.
- **H4:** if AEDAR is switched as specified, the read-only sweep's p95 would be
  dominated by `aedar` facts (≈ 0.9 s per territory against 6–23 ms today), so
  the +20 % budget cannot be met by a constant factor of tuning.

Options for the owner (none is a storage-switch hack):

1. **Do not switch `aedar`**; it keeps its shape tables until ADR-0049 step 3
   replaces the adapters, and the shape→Cellules path stops at the resources
   whose fact grain is already scalar. This contradicts ADR-0050's "every
   resource" goal and needs an explicit amendment.
2. **Amend the model** so a Cellule can carry a declared vector/measure axis
   inside one fact (a compact measure axis in the dimension instead of one
   Cellule per statistical decile). This is the only option that keeps aedar in
   one store at today's row count, and it is an ADR-0050 decision, not a #1219
   implementation detail.
3. **Revise the budget for `aedar`** and accept ~27 h applies and 66 GB — not
   compatible with the guarded test database or the rollout window; not
   recommended.

## 8. How to reproduce

`pipeline/scripts/measure-cellule-aedar-volume.R` (guarded, explicit `it_*`
schema, refuses anything else; truncates only the Cellule tables and prints a
JSON receipt) reproduces the write and read numbers. The "legacy baseline"
figures are the #1143/#1197 receipts (685.1 s / 688.7 s) and the reader's own
`SELECT` on the same schema, timed here at 6.3 ms / 23.0 ms.

Leftovers from these runs (for the orchestrator's cleanup, not dropped here):
`it_probe_23c66c51da3144aa` and `lusk_tpl_1796145135_fb08996a`,
`lusk_tpl_1796145146_1bda7aa5`, `lusk_tpl_1796145160_bc59095f`,
`lusk_tpl_1796145179_99ef26c9`.
