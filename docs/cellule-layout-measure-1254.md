# `aedar` Cellule physical layouts — measured (#1254, ADR-0050)

**Status:** measurement only. Nothing in the Cellule store, the migrations, the
readers, the converters or `api/schema.sql` changes with this ticket. §11 lists
the facts, §12 a recommendation; the ADR-0050 amendment is the owner's decision.

Measurements ran on the owner's PC, on the local volume database
(`lusk_it_volume`, PostgreSQL 18.1, `127.0.0.1`), through
`pipeline/scripts/run-volume.ps1` only (`-Script`, never a command string).
Nothing ran on the Pi. Timings are **relative, same-machine comparisons — not Pi
latencies**; bytes and row counts are physical.

The database peaked at **112 MB** (checks), **468 MB** (sample), **1,248 MB**
(vector-full) and **932 MB** (legacy-full) — binary MB, as the runner prints —
and returned to 14–16 MB after each run. No file was copied or deleted; the
artefacts were read in place, read-only.

## 1. What was measured

The real `aedar` artefact of the #1217 rollout
(`E:\Temp\opencode\rollout-1143\artefacts-1217\aedar\a1c901f8…`, read-only):
297,980 wide rows = 1,268 territories × 235 TYPEQU, 312 measures each
(92,823,120 non-null values, 146,640 absent in 470 uncovered `(territory,
typequ)` rows). `densite` comes from the same store
(`…/densite/db972a644ec…/cellules.rds`, 1,268 facts, one Cellule of key `0`).

Four phases, one volume-runner invocation each:

| phase | what it loads | receipt |
|---|---|---|
| `checks` | no layout: the negative tests of §7 plus planner probes (§8) | `volume-1796207780-3372bfbf` |
| `sample` | **all four layouts on the same 8 communes** (586,560 Cellules) | `volume-1796205461-ce276f38` |
| `vector-full` | the vector family on the whole artefact | `volume-1796205713-3b57cf57` |
| `legacy-full` | the real `aedar_*` tables on the whole artefact | `volume-1796206480-ea418159` |

Sample: 8 communes chosen by evenly spaced rank over the 1,202 communes
(`22001, 22201, 22391, 29187, 35072, 35257, 56083, 56264`).

The script is one file with one shared routine: the sample and full-volume runs
execute the same code (`famille_vecteur`), so a number never differs between §3
and §4 because of two implementations.

Method: queries timed with a ~1 µs clock over **25 samples** (≥ 20 as the issue
requires), warm, each sample repeated enough to exceed ~2 ms; `p50`/`p95`
reported. Each filter is measured twice with the same SQL: the planner's default
plan and a forced sequential scan (`enable_indexscan`, `enable_bitmapscan`,
`enable_indexonlyscan` off). `EXPLAIN (ANALYZE, BUFFERS)` receipts are in §13.
The R round trip *includes* R-side parsing; the `EXPLAIN` execution time is the
portable figure and is quoted separately.

Machine: AMD Ryzen 7 5700X (8C/16T), 31.9 GB RAM, Windows 11 Pro, PostgreSQL
18.1 with `shared_buffers` 128 MB, `work_mem` 4 MB, `effective_cache_size` 4 GB,
`maintenance_work_mem` 64 MB, `max_wal_size` 1 GB, `default_toast_compression`
`pglz`, JIT on. R 4.4.1 / RPostgres 1.4.10.

### Hardcoded in the measurement (a generic form must declare or enforce it)

- **The filterable set is fixed in the script** (`FILTRABLE`: the six
  `count_10_*_share` measures). A descriptor field declaring filterable measures
  is a **proposal**, not an existing fact — nothing in the artefact says which
  measures may be filtered.
- **312** is hardcoded in the `CHECK`s; the axis length is not read from a
  descriptor.
- **Position `i` ↔ `mesure_axe.position`** is verified at load time (the script
  re-reads the six positions and asserts they equal the artefact's measure
  order: 79, 92, 105, 118, 131, 144) but **no constraint ties** an element of
  `values` to a row of `mesure_axe`. A generic store needs that link (or a
  generated column set).
- **An expression index needs a constant subscript** (`values[79]`). A generic
  reader must resolve the measure's position from the axis and inline it in the
  SQL — the index cannot be parameterised.
- The six measures are built from the same `count_<horizon>_<mode>_<stat>`
  grammar; only the measured set is fixed, not the grammar.

## 2. The layouts as built

**`narrow`** — a byte-for-byte copy of the 050 DDL (`cellule_fact`,
`cellule_fact_source`, `cellule_dimension`, the deferred
`cellule_fact_source_required` trigger), without the FK to
`resource_publication` (that row is not created; only the FK check is absent).
The compact key is **TYPEQU-first** with `.`/`:` separators —
`t:A504.h:10.m:walk.s:share`, max 36 characters — i.e. the #1219 grammar fix
(`;`/`=` fail the 050 `CHECK`) plus an ordering that lets a typequ-scoped read
use the primary key. Writer: the store's own `DBI::dbWriteTable` (COPY), one
territory (73,320 facts + 73,320 sources) per transaction. A separate filter
index `(resource, version, cellule_key) INCLUDE (target_id, value)` is added
**only** for the filter measurement — it is not part of the 050 tables.

**`vecteur`** — `mesure_vecteur(resource_id, content_version, target_type,
target_id, typequ, values float8[], statuses smallint[], n_addresses, n_observed,
coverage_status)`, PK `(resource, version, target_type, target, typequ)`; 312
values + 312 status codes per row (the artefact's own wide grain, one row per
`(territory, TYPEQU)`); `mesure_axe` declares the 312-measure axis; one index on
`(resource, version, target_type, typequ)` for typequ-scoped reads.

**Provenance.** ADR-0050 decision 5 is per Cellule, so the vector layout carries
`mesure_vecteur_source(resource, version, target_type, target, typequ, source_id,
vintage_id)` — **one source/vintage row per stored row** (the 312 elements of a
row share one source, true for `aedar` and stated as a design assumption), same
FK to `source_vintage`, and a deferred constraint trigger identical in spirit to
the 050 one: a vector row committed without its source row is refused at
`COMMIT`. Its cost is measured (§4, §7).

**`projection`** — `mesure_projection(resource, version, target_type, target_id,
typequ, measure, value, status)` for the six `FILTRABLE` measures, PK
`(resource, version, target_type, target, typequ, measure)`, plus one of two
indexes (each measured alone): `(resource, version, target_type, typequ, measure)
INCLUDE (target_id, value)` ("typequ-leading") or `(resource, version,
target_type, measure, value) INCLUDE (typequ, target_id)` ("value-leading").

**`vecteur + index d'expression`** — the vector table plus **one expression index
per filterable measure**: A = `(resource, version, target_type, typequ,
(values[k]))`, B = `(resource, version, target_type, (values[k]), typequ)`, both
**non-partial** (see §8: a partial index gets no expression statistics).

**`legacy`** — the real tables, filled by the real writer
`publish_aedar_aggregates()` (149 JSON batches of 2,000 rows, one transaction),
plus a COPY-only baseline of the same aggregate rows, loaded into a
`LIKE … INCLUDING ALL` clone of the table (measured, then dropped) so the
harness itself never writes a service table; the real table is filled only by
the producer's writer.

## 3. Same-sample comparison (8 communes, 586,560 Cellules)

Every row below comes from the **same** 8 communes, loaded in one run. No
full-volume number appears here.

### 3.1 Bytes per row and totals (decimal MB)

| relation | rows | heap | TOAST | indexes | total | B/row |
|---|---:|---:|---:|---:|---:|---:|
| `narrow` dimension | 73,320 | 11.9 | 0.0 | 9.8 | 21.8 | 296.9 |
| `narrow` fact (050, PK only) | 586,560 | 88.0 | 0.1 | 78.3 | 166.4 | **283.8** |
| `narrow` fact + filter index | 586,560 | 87.8 | 0.1 | 145.3 | 233.2 | **397.6** |
| `narrow` source (per Cellule) | 586,560 | 77.3 | 0.1 | 125.2 | 202.5 | **345.3** |
| `vecteur` (PK only) | 1,880 | 1.8 | 0.0 | 0.2 | 2.1 | **1,093.7** |
| `vecteur` + typequ index | 1,880 | 1.8 | 0.0 | 0.2 | 2.1 | 1,119.9 |
| `vecteur_source` (per row) | 1,880 | 0.2 | 0.0 | 0.2 | 0.5 | **261.4** |
| `projection` (PK only) | 11,280 | 1.5 | 0.0 | 1.8 | 3.3 | **295.6** |
| `projection` + typequ-leading index | 11,280 | 1.5 | 0.0 | 3.2 | 4.7 | 418.3 |
| `projection` + value-leading index | 11,280 | 1.5 | 0.0 | 3.2 | 4.8 | 423.4 |
| `legacy` aggregate | 1,880 | 2.1 | 3.7 | 0.2 | 6.0 | **3,189.7** |
| `legacy` summary | 320 | 0.1 | 0.0 | 0.1 | 0.2 | 742.4 |
| `densite` scalar / length-1 vector | 1,268 | 0.2 | 0.0 | 0.1 | 0.3 | 258.4 / 264.9 |

The vector row stores 2,520 B of `values` and 648 B of `statuses` and lands at
**1,094 B/row**: `pglz` keeps the row inline and compresses it ~3×, because most
values are zero and most statuses identical. The per-row provenance adds
**261 B** (a third of the vector row's own bytes).

### 3.2 Writes

| writer | rows | seconds | per row |
|---|---:|---:|---:|
| `narrow`, 050 DDL, deferred source trigger | 586,560 | **38.20** (fact 8.99 + source 11.83 + commit 17.38) | 65.1 µs |
| `narrow`, trigger disabled | 586,560 | **20.91** (commit 0.01) | 35.6 µs |
| `vecteur` + provenance + per-element check | 1,880 | 0.29 (DB) + 0.87 (literals) | — |
| `projection` | 11,280 | 0.07 | 6.6 µs |
| `legacy` (COPY of the producer's rows) | 1,880 | 0.49 | 262 µs |
| `densite` scalar / length-1 vector | 1,268 | 0.013 / 0.018 | 10 / 14 µs |

The narrow write decomposes cleanly: the deferred trigger is **2.17 s per
territory** (29.6 µs/Cellule, 45 % of the write), and the per-Cellule source row
costs **more** to write than the fact row (11.83 vs 8.99 s). On the sample the
vector numbers are too small to say anything; §4 gives them at volume.

### 3.3 Reads (p50/p95 ms over 25 runs; "srv" = `EXPLAIN ANALYZE` execution time)

| query | narrow | vecteur | legacy |
|---|---:|---:|---:|
| one territory, all 235 typequ (73,320 values) | 37.26 / 40.79 (srv 16.03) | 30.73 / 37.51 (srv 0.27, cold) | 12.74 / 13.17 (srv 0.26) |
| one typequ (312 values) | 1.041 / 1.107 | 1.088 / 1.387 | 0.876 / 0.921 |
| provenance of one territory (distinct source/vintage) | **16.75 / 17.45** | **0.759 / 0.867** | — |
| one territory from the projection (1,410 rows) | — | 1.448 / 1.699 | — |
| client assembly of 235 × 312 (no DB) | 0.133 | 0.156 | 187.2 |
| `densite`, one territory (1 row) | 0.571 / 0.615 | 0.576 / 0.607 | — |

The provenance read is the sharpest difference on the sample: answering "which
source/vintage does this territory's data come from" costs **22× more** in the
narrow grain (a `DISTINCT` over 73,320 per-Cellule source rows) than in the
vector grain (235 rows). The vector's R round trip is dominated by parsing the
235 × 312 text arrays; the server work is 0.27 ms. `densite`'s length-1 vector
costs the same as the scalar row.

### 3.4 Filters on the sample (same query, same rows)

One typequ `A504`, `count_10_walk_share > 0.5` → 3 of the 8 communes. All typequ,
same measure and threshold → 24 `(territory, typequ)` pairs. p50 ms (25 runs);
`srv` = `EXPLAIN` execution time of the default plan.

| layout | one typequ, default | one typequ, seq | all typequ, default | all typequ, seq |
|---|---:|---:|---:|---:|
| `narrow` (+ filter index) | 0.652 (srv 0.02) | 39.77 | 50.19 (srv 45.55) | 49.82 |
| `vecteur` (+ typequ index) | 0.663 (srv 0.03) | 2.434 | 2.459 (srv 1.42) | 2.424 |
| `projection` (typequ-leading) | 0.657 (srv 0.03) | 1.597 | 1.628 (srv 0.71) | 1.632 |
| `projection` (value-leading) | 0.659 (srv 0.04) | 1.642 | 0.663 (srv 0.04) | 1.641 |
| `vecteur` + 6 expression indexes A | 0.688 (srv 0.02) | 2.420 | 0.829 (srv 0.13) | 2.446 |
| `vecteur` + 1 expression index B | 0.671 (srv 0.03) | 2.433 | 0.702 (srv 0.03) | 2.462 |
| `legacy` (typequ index, jsonb) | 0.769 (srv 0.32) | 1.623 | 14.06 (srv 13.60) | 14.02 |

All layouts return the same rows (`same_result_set = TRUE` everywhere). At this
size the one-typequ filters are all round-trip-bound (~0.65 ms); the differences
appear at volume (§4) and in the all-typequ pattern, where the narrow key (no
measure column, suffix `LIKE`) cannot use an index at all.

## 4. Full-volume comparison (whole artefact, measured)

### 4.1 Bytes (decimal MB)

| relation | rows | heap | TOAST | indexes | total | B/row |
|---|---:|---:|---:|---:|---:|---:|
| `vecteur` (PK only) | 297,980 | 295.8 | 0.1 | 25.7 | **321.7** | 1,079.5 |
| `vecteur` + typequ index | 297,980 | 295.8 | 0.1 | 28.1 | 324.0 | 1,087.4 |
| `vecteur` + 6 expression indexes (A) | 297,980 | 295.4 | 0.1 | 183.0 | 478.5 | 1,605.7 |
| `vecteur_source` (per row) | 297,980 | 35.0 | 0.0 | 34.2 | **69.3** | 232.5 |
| `projection` (PK only) | 1,787,880 | 235.2 | 0.1 | 284.5 | 519.7 | 290.7 |
| `projection` + typequ-leading index | 1,787,880 | 235.1 | 0.1 | 500.8 | **736.0** | 411.6 |
| `projection` + value-leading index | 1,787,880 | 235.1 | 0.1 | 508.9 | 744.1 | 416.2 |
| `legacy` aggregate (jsonb) | 297,980 | 321.7 | 596.8 | 14.4 | **932.9** | 3,130.6 |
| `legacy` summary | 50,720 | 16.6 | 0.0 | 12.0 | 28.7 | 565.8 |

Index sizes that matter (measured, each alone): vector PK 25.7 MB, typequ index
2.4 MB, **each expression index 25.8 MB** (6 → 154.8 MB), source PK 34.2 MB,
projection PK 284.5 MB, projection filter index 216.3 MB (typequ-leading) or
224.4 MB (value-leading). The six expression indexes build in **0.80–1.04 s
each**; the projection index in 5.6 s. The vector typequ index was not timed
(2.4 MB).

### 4.2 Writes (the whole artefact, one transaction per 20,000-row block)

| stage | seconds | per row |
|---|---:|---:|
| array literals built in R (`%.17g`, 186 M numbers) | 135.62 | 455 µs |
| writer-side pairing assertion (`assert_paires`) | 1.887 | 6.3 µs |
| vector COPY **with** the per-element `CHECK` | 30.84 | 103.5 µs |
| vector COPY of the same rows **without** the `CHECK` | 19.22 | 64.5 µs |
| per-element check (difference) | **11.62** | **39.0 µs** |
| provenance rows COPY | 5.59 | 18.8 µs |
| `COMMIT` (deferred provenance trigger) | **9.66** | **32.4 µs** |
| **database total with provenance and check** | **46.09** | 154.7 µs |
| projection write (1,787,880 rows) | 18.90 | 10.6 µs |

The vector write is **46.1 s of database time** for the whole resource, of which
the provenance (5.59 + 9.66) is **15.3 s, a third** — the same order as the
per-element check. The 135.6 s of literal formatting is R-side and removable
(binary COPY or a vectorised formatter); it is not a database property.

### 4.3 Reads (full volume, p50/p95 ms over 25 runs)

| query | vecteur | legacy |
|---|---:|---:|
| one territory, all 235 typequ (73,320 values) | 30.68 / 33.18 (srv 0.27, cold) | 13.70 / 14.50 (srv 0.26) |
| one typequ (312 values) | 1.057 / 1.182 | 0.923 / 1.042 |
| provenance of one territory | **0.719 / 0.785** | — |
| one territory from the projection (1,410 rows) | 1.542 / 1.653 | — |
| one territory from `aedar_territory_summary` (40 readings) | — | 0.782 / 0.942 |
| client assembly of 235 × 312 (no DB) | 0.171 | 203.43 |

### 4.4 Filters at full volume (321 communes for one typequ; 4,473 pairs for all)

| layout | one typequ, default | one typequ, seq | all typequ, default | all typequ, seq |
|---|---:|---:|---:|---:|
| `vecteur` (+ typequ index) | 3.937 (srv 2.55) | 110.36 | **232.83** (srv 230.45) | 235.25 |
| `projection` (typequ-leading) | 1.003 (srv 0.15) | 74.54 | 28.10 (srv 27.81) | 73.94 |
| `projection` (value-leading) | 1.456 (srv 0.56) | 73.83 | **2.034** (srv 0.72) | 71.60 |
| `vecteur` + 6 expression indexes A | **1.001** (srv 0.16) | 107.42 | 5.423 (srv 3.43) | 114.47 |
| `vecteur` + 1 expression index B | 1.335 (srv 0.33) | 113.19 | 4.129 (srv 2.21) | 111.78 |
| `legacy` (typequ index, jsonb) | 13.717 (srv 12.03) | 75.25 | **2,308.4** (srv 2,324.27) | 2,311.09 |

All layouts return exactly the 321 / 4,473 expected rows. The full-volume
patterns:

- Without an expression index, the vector's **all-typequ** filter is a
  sequential scan of the whole 322 MB table (232.8 ms, 28,726 blocks read): the
  typequ index cannot help when no typequ is given.
- An expression index per measure fixes that (5.4 ms with A, 4.1 ms with B) at
  25.8 MB per measure, and is the **fastest one-typequ** path (1.0 ms end to
  end, 0.16 ms server) because the index condition covers the value.
- The projection is the best one-typequ path (1.0 ms, 0.15 ms server) and, with
  the **value-leading** index, the best all-typequ path (2.0 ms, 0.72 ms server).
  The typequ-leading index alone still needs 236 index searches (skip scan) for
  the all-typequ case: 28.1 ms.
- The legacy jsonb is 13.7 ms for one typequ and **2.3 s** for all typequ — it
  detoasts the whole 597 MB TOAST (1,062,677 buffers touched) and no index can
  serve a range on a JSON member.

## 5. Byte decomposition and multiples

The narrow layout's size is **extrapolated** from the sample's measured
bytes/row (×158.5 = 92,969,760 / 586,560); the vector and legacy rows are
**measured at full volume**.

| component | `narrow` (extrapolated) | `vecteur` (measured) |
|---|---:|---:|
| facts, heap | 13.95 GB | 295.8 MB |
| facts, primary key | 12.41 GB | 25.7 MB |
| facts subtotal | **26.36 GB** | **321.5 MB** |
| provenance rows, heap | 12.25 GB | 35.0 MB |
| provenance rows, primary key | 19.84 GB | 34.2 MB |
| provenance subtotal | **32.09 GB** | **69.2 MB** |
| dimension / axis | 21.8 MB | 0.2 MB |
| **total with provenance** | **58.47 GB** | **391.0 MB** |
| filter support (one index) | +10.62 GB | +2.4 MB (typequ) or +25.8 MB per expression index |
| **total with provenance + filter support** | **69.09 GB** | **393.4 MB** (typequ) / **547.8 MB** (6 expression indexes) |
| `legacy` (measured, for reference) | — | 961.6 MB |

Derived multiples, stated both ways:

- **facts only:** 26.36 GB / 321.5 MB = **82×**;
- **with the per-Cellule / per-row provenance ADR-0050 requires:** 58.47 GB /
  391.0 MB = **149×**;
- vector-with-provenance against today's legacy shape: 961.6 / 391.0 = **2.46×
  smaller**.

Provenance is 55 % of the narrow footprint (32.09 of 58.47 GB) and 18 % of the
vector's. The narrow source table's **primary key alone** (19.84 GB) is a third
of the whole narrow layout, because it carries the 36-character Cellule key.

## 6. The narrow full-scale figures are lower bounds

The narrow layout was **never loaded at volume** (owner rule: no 66 GB run). Its
size, write time and read/filter costs are extrapolated from an 8-commune sample
that was **fully cache-resident**: the whole run database was 468 MB, inside the
machine's 4 GB `effective_cache_size` and mostly inside the OS cache, while
`shared_buffers` is 128 MB.

- **Reads.** The sample's 37.3 ms for one territory (73,320 rows) is a warm
  throughput floor. At full size the same query walks one territory's ~21 MB of
  fact heap and its ~10 MB share of the primary key that are not cache-resident;
  the first read after a cache miss will be slower. The *server* cost of the same
  shape is 16.0 ms in the sample; treat it as a floor, not an estimate.
- **Filters.** The sample's 39.8 ms sequential filter (586,560 rows) extrapolates
  to ~6.3 s for 92.97 M rows by pure linear scaling of a **cached** scan. At 58
  GB, the same scan reads ~14 GB of fact heap (or 10.6 GB of filter index) that
  cannot be cached in 128 MB of shared_buffers; **6.3 s is therefore a floor**,
  not an estimate. No I/O-bound measurement of the narrow layout was made (it
  would require the 66 GB load the owner forbids).
- **Write.** 38.20 s for 8 territories extrapolates to **1.68 h**; the
  extrapolation assumes the per-Cellule cost is constant. It is not: the
  deferred trigger runs two `EXISTS` probes per Cellule against indexes that, at
  full volume, no longer fit in cache (12.4 GB of fact PK, 19.8 GB of source
  PK), so the real trigger cost will be **higher** than the sample's 2.17 s per
  territory. The measured figure is a floor. Across four runs of the same 8
  territories the total varied 36.9–66.6 s (checkpoint stalls), i.e. 1.6–2.9 h
  extrapolated; the clean-tree run above is 1.68 h.

## 7. Per-element integrity (« value iff measured »)

**The invariant.** For every element of the packed axis, a value exists if and
only if the Statut de Cellule is `measured`; a non-measured element carries
`NULL` and a status code (1 measured, 2 suppressed, 3 not available,
4 unsupported, 5 not published); a measured value must be finite (parity with
the 050 `CHECK`, which forbids NaN/Infinity).

**In SQL.** PostgreSQL forbids a subquery in a `CHECK`, so the table carries
`CHECK (mesure_valeurs_iff_mesure(values, statuses))`, an `IMMUTABLE` SQL
function pairing the arrays with `unnest`, plus
`array_position(s, NULL) IS NULL` (because `bool_and` skips NULLs) and a
finiteness test per element.

**In the writer.** The same law is asserted in R on the matrices (rows × axis)
**before serialisation** (`assert_paires`): value present iff status `measured`,
no NA status, no status outside the closed set, no non-finite measured value,
and identical dimensions.

### 7.1 Negative tests (committed, run through the runner, receipt `volume-1796207780-3372bfbf`)

17 SQL cases and 8 writer cases, all with the expected outcome and — for the
rejections — the expected constraint in the error message:

| case | expected | observed |
|---|---|---|
| 312 measured values | accepted | accepted |
| `NULL` value with status `not_available` | accepted | accepted |
| a value with a non-measured status | rejected | `mesure_vecteur_valeur_iff_mesure` |
| a `NULL` value with status `measured` | rejected | `mesure_vecteur_valeur_iff_mesure` |
| a `NULL` status element | rejected | `mesure_vecteur_etats` |
| out-of-domain status 9 (value `NULL`) | rejected | `mesure_vecteur_etats` |
| out-of-domain status 0 (value `NULL`) | rejected | `mesure_vecteur_etats` |
| length mismatch, values 312 vs statuses 311 | rejected | `mesure_vecteur_axe` |
| length mismatch, values 311 vs statuses 311 | rejected | `mesure_vecteur_axe` |
| NaN with status `measured` | rejected | `mesure_vecteur_valeur_iff_mesure` |
| Infinity with status `measured` | rejected | `mesure_vecteur_valeur_iff_mesure` |
| `densite` length-1, `{0.5},{1}` | accepted | accepted |
| `densite` length-1, value with status 3 | rejected | `mesure_densite_vecteur_valeur_iff_mesure` |
| `densite` length-1, length 2 | rejected | `mesure_densite_vecteur_axe` |
| a vector row committed **without** a source row | rejected at `COMMIT` | `source_required` (deferred trigger) |
| the same row committed **with** its source row | accepted | accepted |
| a source row naming an unknown vintage | rejected | `…_source_id_vintage_id_fkey` |
| writer: the same rejections, plus two accepted controls (8 cases) | rejected / accepted | rejected (`assert_paires`) / accepted |

### 7.2 Cost (full 297,980-row load, measured)

| enforcement | cost | per row |
|---|---:|---:|
| `CHECK` on COPY (unnest formulation, with finiteness) | **11.62 s** (30.84 vs 19.22 s) | **39.0 µs** |
| writer-side assertion (`assert_paires`, matrices) | 1.887 s | 6.3 µs |
| one full verification pass, same function | 4.16 s | 14.0 µs |
| one full verification pass, `generate_subscripts` form | 35.76 s | 120.0 µs (8.6×) |
| provenance trigger at `COMMIT` (deferred) | 9.66 s | 32.4 µs |

The per-element check costs **25 % of the vector's database write** (11.62 of
46.09 s) and the provenance trigger another 21 %. Both are affordable for one
resource and are the only automatic guards; the naive `generate_subscripts`
formulation is 8.6× more expensive for the same law.

## 8. The expression-index option (and why non-partial)

A committed probe (receipt `volume-1796207780-3372bfbf`) on a synthetic
141,000-row table shows the planner behaviour that decides the shape. Its data
is **deterministic** (built from `(territory, typequ, element)`, no `random()`,
so the numbers are reproducible): ~20 % non-zero values on `[0,1)`, 2,783 rows
above the 0.9 threshold across all typequ and 57 above 0.5 on `T7`.

| index | all typequ | one typequ |
|---|---:|---:|
| A `(…, typequ, (values[79]))`, non-partial | 6.62 ms (236 index searches, skip scan) | 0.058 ms |
| B `(…, (values[79]), typequ)`, non-partial | 1.84 ms (1 search) | 1.03 ms |
| B **partial** `WHERE resource_id='aedar'`, no extended statistics | **165.5 ms, sequential scan** | — |
| B partial + `CREATE STATISTICS ON (values[79])` | 1.93 ms | — |

A **partial** expression index gets no expression statistics, so the planner
estimates the range predicate with the default selectivity and abandons the
index; it needs an explicit `CREATE STATISTICS` expression (per measure, per
index, maintained by `ANALYZE`). The measured full-volume indexes are therefore
**non-partial**; on a table that holds more than one resource they would carry
the other resources' rows at that position, which is why a real design needs
either per-resource tables, the statistics expression, or a partition. This
trade-off is a finding, not a recommendation.

## 9. `densite` — a scalar in a vector layout

`densite` (1,268 facts, one Cellule of key `0`) is stored both ways on the
sample: the scalar 050-shaped row (258.4 B/row) and a length-1 `values`/`statuses`
row (264.9 B/row, +2.5 %). Reads of one territory: **0.571 / 0.615 ms** scalar
vs **0.576 / 0.607 ms** vector — the same within noise. A single layout does not
slow scalars down; the +6.5 B is the array header.

## 10. Measured vs extrapolated

| figure | status |
|---|---|
| every sample row (§3), the 8-commune comparison | **measured** |
| vector bytes, writes, reads, filters at full volume (§4) | **measured** |
| legacy bytes, writes, reads, filters at full volume (§4) | **measured** |
| index sizes and build times (§4, §5) | **measured** |
| integrity costs and negative tests (§7) | **measured** |
| plan shapes and planner probes (§8, §13) | **measured** |
| narrow full size (58.47 GB / 69.09 GB) | **extrapolated** from the sample ×158.5 |
| narrow full write (1.68 h) | **extrapolated**, and a **floor** (trigger probes leave cache) |
| narrow full read / filter costs (§6) | **extrapolated cached floors**, not I/O-bound estimates |
| per-measure projection cost (123 MB, 3.15 s write) | **average assuming linearity** (equal row counts per measure; 6 measures measured together) |
| the comparison store (`cellule_comparison_*`, ~0.7 GB per #1219) | **not measured** (common to every design) |

## 11. Findings (facts, no recommendation)

1. **Provenance changes the multiples.** ADR-0050 decision 5 makes a Cellule's
   source per Cellule; in the narrow grain that is a second 92.97 M-row table
   whose PK alone is 19.84 GB. Facts-only, the packed axis is 82× smaller; with
   the provenance both layouts need, it is **149×** smaller (58.47 GB vs
   391.0 MB), and 2.5× smaller than today's legacy shape (961.6 MB).
2. **The narrow layout's provenance table is more than half its bytes** (32.09 of
   58.47 GB) and its read cost: one territory's source/vintage answer is 16.75 ms
   against 0.72 ms for the vector (22×).
3. **Writes invert.** The narrow write is ~1.7 h (a floor) for 92.97 M facts +
   92.97 M sources; the vector's database write is **46.1 s** for the whole
   resource including provenance and the per-element check (plus 135.6 s of
   removable R text formatting). The legacy writer takes 175.4 s, and a COPY of
   the same rows into a byte-identical clone 80.4 s.
4. **One-territory reads.** Server-side the vector and legacy reads are equal
   (0.27 vs 0.26 ms); the narrow read needs 16.0 ms. The vector's R round trip is
   parsing-dominated (30.7 ms) because RPostgres returns arrays as text; a
   `psycopg` client parses in C.
5. **Filtering needs a plan.** In the narrow grain a value filter needs a
   10.62 GB index (then 0.65 ms) or a scan; the key has no measure column, so the
   all-typequ pattern cannot use an index (50 ms on a 586,560-row sample, a
   cached floor for 58 GB). In the vector grain a one-typequ filter is 3.9 ms
   with the typequ index and 1.0 ms with an expression index; the all-typequ
   filter is a 232.8 ms table scan without one.
6. **Two cheap ways to make the vector filterable:** 25.8 MB per expression
   index (one per filterable measure; 1.0 ms / 5.4 ms) or a projection of
   122.7 MB per measure (1.0 ms / 28.1 ms with the typequ-leading index,
   2.0 ms all-typequ with the value-leading one). The legacy jsonb fits no
   pattern: 13.7 ms one typequ, 2.3 s all typequ.
7. **The per-element law is affordable** at 39.0 µs/row (11.62 s on the full
   load), with a writer-side assertion at 6.3 µs/row; the provenance trigger is
   32.4 µs/row.
8. **`densite` is indifferent** to the packed layout (0.571 vs 0.576 ms; +2.5 %
   bytes).

## 12. Recommendation (the decision is the owner's)

1. **Amend ADR-0050's physical grain to the declared packed axis, with the
   per-row provenance.** It is the only measured layout that keeps `aedar` in
   one generic store: 391.0 MB with the provenance ADR-0050 requires (149× under
   the narrow grain, 2.5× under the legacy shape), a 46.1 s database write
   (+135.6 s of removable R formatting) against ~1.7 h (a floor), and a
   one-territory server read equal to today's (0.27 vs 0.26 ms).
2. **Make the filter set a descriptor declaration, and choose its
   implementation deliberately.** If the API must filter many measures with one
   index shape, the projection is the best option: its **typequ-leading** index
   answers one typequ in 1.0 ms (all typequ: 28.1 ms), its **value-leading**
   index answers all typequ in 2.0 ms (one typequ: 1.5 ms) — 122.7 MB per
   measure. If the filterable set is small and fixed, one expression index per
   measure is cheaper in bytes (25.8 MB each) and the fastest one-typequ path
   (1.0 ms, and 5.4 ms for all typequ), but it needs the constant subscript and,
   if partial, `CREATE STATISTICS`. Do not ship the packed arrays to the app:
   expand them server-side.
3. **Keep the per-element law in SQL** (39.0 µs/row) plus the writer assertion
   (6.3 µs/row); drop the `generate_subscripts` formulation (8.6× the cost) and
   keep the `unnest` one.
4. **Budget the provenance explicitly.** Per-row provenance is 69.2 MB and
   15.3 s of the vector write; it cannot be an afterthought in either layout.
5. **Do not use the sample's narrow read/filter numbers as a cost estimate.** If
   the owner wants I/O-bound narrow figures, they require the 66 GB load the
   current rule forbids.

## 13. Plan receipts (`EXPLAIN (ANALYZE, BUFFERS)`, abridged)

```
-- vecteur, one territory, all typequ (full volume)
Index Scan using mesure_vecteur_pkey on mesure_vecteur  (actual time=0.063..0.256 rows=235.00 loops=1)
  Index Cond: (resource_id='aedar' AND content_version='a1c901f8…' AND target_type='commune' AND target_id='22001')
  Buffers: shared hit=1 read=32          Execution Time: 0.274 ms

-- legacy, one territory, all typequ (sample)
Bitmap Heap Scan on aedar_territorial_aggregate  (actual time=0.060..0.196 rows=235.00 loops=1)
  Buffers: shared hit=225                Execution Time: 0.262 ms

-- narrow, one territory, all typequ (sample)
Index Scan using mesure_narrow_fact_pkey on mesure_narrow_fact  (actual time=0.018..14.322 rows=73320.00 loops=1)
  Buffers: shared hit=8232               Execution Time: 16.032 ms

-- filter, one typequ, default plan (full volume)
Index Scan using mesure_vecteur_typequ_idx   (rows=321)  Filter: ("values"[79] > 0.5)       Buffers: shared hit=1205  Execution Time: 2.554 ms
Index Only Scan using mesure_projection_filtre_idx (rows=321) Heap Fetches: 0            Buffers: shared hit=21    Execution Time: 0.146 ms
Index Scan using mesure_vecteur_expr_a_79_idx (rows=321)                                Buffers: shared hit=327   Execution Time: 0.156 ms
Index Scan using aedar_territorial_aggregate_typequ_idx (rows=321) Filter: measures->>…  Buffers: shared hit=6076  Execution Time: 12.028 ms

-- filter, all typequ, default plan (full volume)
Seq Scan on mesure_vecteur  (rows=4,473) Rows Removed by Filter: 293,507  Buffers: hit=7,386 read=28,726  Execution Time: 230.448 ms
Index Only Scan using mesure_projection_valeur_idx (rows=4,473) Heap Fetches: 0  Buffers: shared hit=72  Execution Time: 0.715 ms
Index Scan using mesure_vecteur_expr_b_79_idx (rows=4,473) Index Searches: 1  Buffers: shared hit=4,475  Execution Time: 2.210 ms
Seq Scan on aedar_territorial_aggregate (rows=4,473) Buffers: hit=1,062,677 read=108,355  Execution Time: 2,324.267 ms

-- filter, all typequ, narrow (sample)
Parallel Seq Scan on mesure_narrow_fact  Rows Removed by Filter: 195,512  Buffers: shared hit=10,717  Execution Time: 45.546 ms
  Filter: cellule_key ~~ '%.h:10.m:walk.s:share' AND value > 0.5 AND …
```

## 14. Reproduce

```powershell
# from the repository root, one phase per invocation (the runner takes the machine lock)
foreach ($p in 'checks','sample','vector-full','legacy-full') {
  powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/scripts/run-volume.ps1 `
    -Script pipeline/scripts/measure-cellule-layouts.R -ScriptArgs $p
}
```

Each run builds one `vol_<epoch>_<hex>` schema from `api/schema.sql`, drops it in
a `finally`, and writes a receipt under `E:\Temp\opencode\volume-receipts`. The
script writes its JSON result to `LUSK_MEASURE_OUT` (default
`E:\Temp\opencode\work-1254`, `phase-<name>.json`). Receipts behind this report
(`dirty: false`, `dropped: true`):

| phase | schema | HEAD | script SHA-256 | peak DB (binary MB) | receipt |
|---|---|---|---|---|---|
| `checks` | `vol_1796207780_3372bfbf` | `6412667c` | `F8D21034…` | 112 | `volume-1796207780-3372bfbf.receipt.json` |
| `sample` | `vol_1796205461_ce276f38` | `b09fa289` | `7289E5CF…` | 468 | `volume-1796205461-ce276f38.receipt.json` |
| `vector-full` | `vol_1796205713_3b57cf57` | `b09fa289` | `7289E5CF…` | 1,248 | `volume-1796205713-3b57cf57.receipt.json` |
| `legacy-full` | `vol_1796208365_1aedb26a` | `2b1510fe` | `F9998922…` | 932 | `volume-1796208365-1aedb26a.receipt.json` |

The `checks` phase was rerun at `6412667c` after making its synthetic probe data
deterministic, and `legacy-full` at `2b1510fe` after moving the COPY baseline
into a clone (no service-table write). Those commits change only those two
phases' setup, so `sample` and `vector-full` still measure the code at
`b09fa289`.

Per-query samples (25 values each) are in the four `phase-*.json` files.

## 15. Limits

- PC timings are relative, same-machine comparisons; not Pi latencies. Bytes and
  row counts are physical.
- `narrow` is an 8-commune sample; its full size, write and read/filter costs are
  extrapolated (§6, §10) and the read/filter ones are cached floors.
- The narrow filter index is an addition, not part of the 050 tables; without it
  the filter is a 58 GB scan.
- The comparison store is common to every design and was not loaded.
- The narrow write varies with checkpoints (36.9–66.6 s for the same 8
  territories across runs).
- `aedar` carries no per-measure Statut de Cellule in the artefact: absent values
  were mapped to `not_available`. Distinguishing suppressed / unsupported needs a
  producer change, not a storage one.
- The vector's per-row provenance assumes all 312 elements of a row share one
  source/vintage (true for `aedar`; a per-element source would need a different
  shape).
- RPostgres 1.4.10 has no `array = TRUE` option and returns arrays as text, so
  the vector's R read includes a text parse; psycopg parses in C.
- The six filterable measures and the 312 axis length are hardcoded in the
  measurement (§1); the position↔axis link is verified at load, not enforced.
- `densite`'s +6.5 B/row is the array header; the status array's marginal byte
  cost was not isolated (the row was measured as a whole).
