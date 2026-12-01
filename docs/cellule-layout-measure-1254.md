# `aedar` Cellule physical layouts — measured (#1254, ADR-0050)

**Status:** measurement only. Nothing in the Cellule store, the migrations, the
readers, the converters or `api/schema.sql` changes with this ticket. The
recommendation at the end is an input to the ADR-0050 amendment; the decision is
the owner's.

Measurements were taken on the owner's PC, on the local volume database
(`lusk_it_volume`, PostgreSQL 18.1, `127.0.0.1`), through
`pipeline/scripts/run-volume.ps1` only. Nothing ran on the Pi. Timings here are
**relative, same-machine comparisons — not Pi latencies**; bytes and row counts
are physical and comparable.

The database peaked at **465 MB** (sample), **1,026 MB** (vector) and **938 MB**
(legacy) — binary MB, as the runner prints — and returned to 14 MB after each
run (the run schema is dropped). No file was copied and nothing was written to
the artefact store.

## 1. What was measured

The real `aedar` artefact of the #1217 rollout
(`E:\Temp\opencode\rollout-1143\artefacts-1217\aedar\a1c901f8…`, read-only):
297,980 wide rows = 1,268 territories × 235 TYPEQU, 312 measures each
(92,823,120 non-null values, 146,640 absent in 470 uncovered `(territory,
typequ)` rows). `densite` comes from the same store
(`…/densite/db972a644ec…/cellules.rds`, 1,268 facts, one Cellule of key `0`).

Four physical layouts, compared **on the same capped sample** (8 communes,
586,560 Cellules) and, where the layout allows it, at full volume:

| layout | grain | rows at full `aedar` |
|---|---|---:|
| `narrow` | one row per Cellule (today's 050 `cellule_fact` + `cellule_fact_source`) | 92,969,760 facts + 92,969,760 sources |
| `vector` | one row per (resource, version, target, **Cellule-block**) with `values float8[312]` + `statuses smallint[312]` | 297,980 |
| `vector + projection` | `vector` plus a narrow table for the measures the descriptor declares filterable (6 here) | 1,787,880 |
| `legacy` | the real `aedar_territorial_aggregate` (312-measure `jsonb`) + `aedar_territory_summary` | 297,980 + 50,720 |

The sample is 8 communes chosen by evenly spaced rank over the 1,202 communes
(`22001, 22201, 22391, 29187, 35072, 35257, 56083, 56264`). `narrow` is **never
loaded at full volume** (owner rule: no 66 GB run); its full size and write time
are extrapolated from the measured bytes/row and µs/Cellule and from #1219's
92.97 M-row count. Every extrapolated figure is marked *extrapolated*.

Method: `pipeline/scripts/measure-cellule-layouts.R`, three phases
(`sample`, `vector-full`, `legacy-full`), each one volume-runner invocation.
Queries are timed with a ~1 µs clock over 25 samples (20 for the client
assembly), warm, each sample repeated enough to exceed ~2 ms where needed;
`p50`/`p95` are reported. Representative queries are captured with
`EXPLAIN (ANALYZE, BUFFERS)` (§8). The R round trip *includes* the R-side
parsing; the server `Execution Time` of the same statement is the portable
figure.

Machine: AMD Ryzen 7 5700X (8C/16T), 31.9 GB RAM, Windows 11 Pro, PostgreSQL
18.1 with `shared_buffers` 128 MB, `work_mem` 4 MB, `effective_cache_size` 4 GB,
`maintenance_work_mem` 64 MB, `max_wal_size` 1 GB, `default_toast_compression`
`pglz`, JIT on. R 4.4.1 / RPostgres 1.4.10.

## 2. The layouts as built

**`narrow`** — a byte-for-byte copy of the 050 DDL (`cellule_fact`,
`cellule_fact_source`, `cellule_dimension`, the deferred
`cellule_fact_source_required` trigger), with one difference: no FK to
`resource_publication` (that row was not created; it only removes the FK check,
none of the per-row work measured below). The compact key is **TYPEQU-first**
with `.`/`:` separators —
`t:A504.h:10.m:walk.s:share`, max 36 characters — i.e. the #1219 grammar fix
(`;`/`=` fail the 050 `CHECK`) plus an ordering that lets a typequ-scoped read
use the primary key. The writer is the same `DBI::dbWriteTable` (COPY) the store
uses, one territory (73,320 facts + 73,320 sources) per transaction.

**`vector`** — `mesure_vecteur(resource_id, content_version, target_type,
target_id, typequ, values float8[], statuses smallint[], n_addresses, n_observed,
coverage_status)`, PK `(resource, version, target_type, target, typequ)`,
`CHECK cardinality(values)=cardinality(statuses)=312`, a status-domain check, and
the per-element check of §7. The declared packed axis is
`mesure_axe(resource, version, position 1..312, measure)` (312 rows = `horizon ×
mode × statistic`, the artefact's own measure order). One index:
`(resource, version, target_type, typequ)` for typequ-scoped reads. Rows are the
artefact's own wide grain, so the "Cellule-block" is the TYPEQU coordinate.

**`vector + projection`** — `mesure_projection(resource, version, target_type,
target_id, typequ, measure, value, status)` for the six measures
`count_10_{walk,transit,transit_gain,bike_lts2,bike_lts4,car}_share` (the
10-minute shares; the example of the issue is one of them), PK `(resource,
version, target_type, target, typequ, measure)`, index
`(resource, version, target_type, typequ, measure) INCLUDE (target_id, value)`.
The cost is linear in the number of declared measures.

**`legacy`** — the real tables, filled by the real writer
`publish_aedar_aggregates()` (149 JSON batches of 2,000 rows, one transaction),
plus a COPY-only baseline of the same aggregate rows to separate the writer style
from the layout.

## 3. Bytes and rows

Measured after `VACUUM (ANALYZE)`; MB and GB are **decimal** (bytes / 10⁶ and /
10⁹, as in the #1219 report `docs/cellule-1219-aedar-volume.md`, on branch
`issue/1219-aedar-cellule`). The `narrow` rows come from the
8-commune sample; `vector`, `projection` and `legacy` are the full artefact.

| relation | rows | heap | TOAST | indexes | total | bytes/row |
|---|---:|---:|---:|---:|---:|---:|
| `mesure_narrow_dimension` | 73,320 | 12.3 | 0.0 | 9.8 | 22.2 | 302 |
| `mesure_narrow_fact` — 050 DDL | 586,560 | 88.0 | 0.1 | 78.3 | 166.4 | **284** |
| `mesure_narrow_fact` — + filter index | 586,560 | 87.8 | 0.1 | 145.3 | 233.2 | **398** |
| `mesure_narrow_source` | 586,560 | 77.3 | 0.1 | 125.2 | 202.5 | **345** |
| `mesure_vecteur` — PK only | 297,980 | 295.8 | 0.1 | 25.7 | 321.6 | **1,079** |
| `mesure_vecteur` — + typequ index | 297,980 | 295.5 | 0.1 | 28.1 | 323.7 | **1,086** |
| `mesure_axe` | 312 | — | — | — | 0.2 | 604 |
| `mesure_projection` — PK only | 1,787,880 | 235.2 | 0.1 | 284.5 | 519.7 | **291** |
| `mesure_projection` — + filter index | 1,787,880 | 235.1 | 0.1 | 500.8 | 736.0 | **412** |
| `aedar_territorial_aggregate` | 297,980 | 327.2 | 596.8 | 14.4 | 938.3 | **3,149** |
| `aedar_territory_summary` | 50,720 | 16.6 | 0.0 | 12.0 | 28.7 | **566** |
| `mesure_densite_scalaire` | 1,268 | — | — | — | 0.33 | 258 |
| `mesure_densite_vecteur` (length 1) | 1,268 | — | — | — | 0.34 | 265 |

The vector is **1,086 B/row, not 3.2 KB**: the 2,520-byte `values` array and the
648-byte `statuses` array are mostly zeros and identical codes, so `pglz` keeps
the row inline and compresses it ~3×. That is a property of the layout, not a
measurement artefact.

Full-volume totals (rows × measured bytes/row):

| layout | total | vs legacy |
|---|---:|---:|
| `narrow` (050 DDL) | **58.49 GB** *extrapolated* (+22.2 MB dimension) | 60.5× |
| `narrow` + filter index | 69.07 GB *extrapolated* — of which **10.58 GB** is the filter index alone | 71.4× |
| `vector` | **323.9 MB** (323.7 MB relation + 0.2 MB axis) | 0.33× |
| `vector + projection` (6 measures) | 1,059.7 MB (736.0 MB projection, 122.7 MB per declared measure) | 1.10× |
| `legacy` | **967.0 MB** (938.3 + 28.7) | 1× |

These agree with #1219 within ~10 % (Pi: 706 B/Cellule for the narrow
fact+source and 65.6 GB projected; here 629 B and 58.5 GB) — the PC row is
slightly narrower. The comparison store (`cellule_comparison_*`, ~0.7 GB per
#1219) is common to every design and was not loaded here.

## 4. Write

One transaction per bounded block. `narrow`: one territory per transaction
(73,320 facts + 73,320 sources, deferred source trigger active). `vector` and
`projection`: COPY per 20,000 / 100,000 rows; the per-element check is active for
the vector. `legacy`: the real writer, and a pure COPY baseline.

| writer | rows | blocks | seconds | per row | full `aedar` |
|---|---:|---:|---:|---:|---|
| `narrow`, 050 DDL with deferred trigger | 586,560 | 8 | **36.90** | 62.9 µs | **1.62 h** *extrapolated* |
| `narrow`, trigger disabled | 586,560 | 8 | **19.85** | 33.8 µs | 52 min *extrapolated* |
| `vector`, literals + COPY with per-element check | 297,980 | 15 | 138.8 + **27.2** = 166.0 | 557 µs | measured |
| `vector`, literals + COPY without the check | 297,980 | 15 | 139.4 + **18.6** = 158.0 | 530 µs | measured |
| `projection` (6 measures) | 1,787,880 | 18 | **16.92** | 9.5 µs | measured |
| `legacy`, real writer (`publish_aedar_aggregates`) | 348,700 | 149 JSON batches | **171.31** | — | measured |
| `legacy`, COPY baseline (aggregate only) | 297,980 | 60 | **76.35** | 256 µs | measured |
| `densite` scalar / length-1 vector | 1,268 | 1 / 1 | 0.013 / 0.018 | 10 / 14 µs | — |

Reading:

- The narrow write is **62.9 µs per Cellule** with the deferred trigger and
  **33.8 µs** without it: the trigger (#1219's "two `EXISTS` probes per Cellule
  at commit") is **~29 µs/Cellule**, i.e. ~45 % of the write and ~45 min at full
  volume. The dimension is excluded (the current row-by-row loop is the separate
  #1219 defect; on COPY it is 73,320 rows in 1.15 s including its index).
- The narrow write is extrapolated **1.6 h**, but the number is noisy: four runs
  of the same 8 territories gave 36.9 / 43.9 / 66.6 / 64.8 s because of
  checkpoint stalls (5–13 s on some territories). The clean-tree run above is
  the steadiest; the range for the extrapolation is **1.6–2.9 h**.
- The vector's **139 s are R-side text formatting**, not the database: 0.495 ms
  to build one 312-value literal (186 M numbers formatted). The COPY itself is
  18.6 s without the check, 27.2 s with it. A binary COPY writer would remove
  most of the 139 s; the database cost stays ~27 s.
- The legacy writer takes **171.3 s** where a plain COPY takes 76.3 s. Part of
  that is JSON serialization and part is the writer's own double work (line 2596
  of `aedar_aggregates.R` rebuilds the whole aggregate row set to obtain the
  summary projection), i.e. the real `apply aedar` cost is in the same order as
  the narrow write and 4.6× the vector's.

## 5. Reads

One territory, all 235 typequ (73,320 numbers) and one typequ (312 numbers);
p50/p95 in ms over 25 runs. "server" is the `Execution Time` of the same
statement under `EXPLAIN ANALYZE`.

| query | narrow | vector | legacy |
|---|---:|---:|---:|
| one territory, all typequ | **34.94 / 36.10** (server 14.36) | **30.56 / 31.03** (server 0.10) | **12.93 / 13.27** (server 0.13) |
| one typequ (312 values) | 1.009 / 1.150 (312 rows) | 1.030 / 1.099 (1 row) | 0.791 / 0.871 (1 row) |
| one territory from the projection (1,410 rows) | — | 1.411 / 1.560 | — |
| client assembly of 235 × 312 (no DB) | **0.166** | **0.149** | **181.3** |
| `densite`, one territory (1 row) | 0.582 / 0.654 | 0.561 / 0.609 | — |

- Server-side, the vector read is **~145× cheaper** than the narrow read of the
  same territory (0.10 ms vs 14.36 ms) and equal to the legacy read.
- The vector's R round trip (30.6 ms) is **almost entirely client-side parsing**:
  RPostgres 1.4.10 returns `float8[]` as text, and the script parses 235 × 312
  values. `psycopg` parses arrays in C, so the API's client cost will be much
  lower; the 0.10 ms server time is the layout's own cost. Do **not** ship the
  packed arrays to the app — the API expands them.
- The legacy read looks fast only because the jsonb arrives as text; rebuilding
  the 235 × 312 matrix costs **181 ms** with `jsonlite`. A Python `json.loads`
  would be faster, but the work is real and larger than the narrow/vector
  assembly (~0.15 ms).
- `densite` as a length-1 vector costs the same as the scalar row (0.561 vs
  0.582 ms p50, difference inside the noise): **a single layout does not slow
  scalars down**, and a scalar just reads `values[1]`.

## 6. Filter — one level × one typequ × one measure (`> x`)

Query: level `commune`, `TYPEQU = A504`, `count_10_walk_share > 0.5` → **321 of
1,202 communes**. All four layouts returned exactly the expected set.

| layout | its index | sequential scan | server (indexed) |
|---|---:|---:|---:|
| `narrow` (sample: 586,560 rows) | 0.611 / 0.621 | 37.39 / 141.4 → **≈5.9 s full** *extrapolated* | 0.023 |
| `vector` | 3.790 / 3.981 | 105.2 / 136.8 | 2.255 |
| `vector + projection` | **0.925 / 1.003** | 70.1 / 135.3 | 0.181 |
| `legacy` (typequ index + jsonb) | 13.31 / 13.47 | 69.96 / 136.5 | 11.55 |

- The narrow filter is fast **only because of the 10.58 GB index** (§3). Without
  it, testing one Cellule across all territories is a sequential scan of the
  whole 58.5 GB table: ~5.9 s here extrapolated from the sample's 37.4 ms for
  586,560 rows. That is the honest comparison for "filtering by value" in the
  current grain.
- The vector's indexed filter reads the 1,202 rows of that TYPEQU (each ~1 KB) to
  test one element: 1,206 buffers, 2.25 ms server. The projection answers the
  same question from an index-only scan: 21 buffers, 0.18 ms — **12× cheaper
  server-side, 4.1× cheaper end to end** (0.93 vs 3.79 ms).
- The legacy jsonb filter is the most expensive indexed path (11.5 ms): the
  typequ index finds 1,202 rows, but each `measures` document must be detoasted
  (6,076 buffers, 596.8 MB of TOAST), and no index can serve a range on a JSON
  member.

## 7. Per-element integrity (« value iff measured »)

The invariant: for every element of the packed axis, **a value exists if and only
if the Statut de Cellule is `measured`**; a non-measured element carries `NULL`
and a status code (1 measured, 2 suppressed, 3 not available, 4 unsupported,
5 not published).

**In SQL.** PostgreSQL forbids a subquery in a `CHECK`, but allows a function. The
table carries

```sql
CHECK (mesure_valeurs_iff_mesure(values, statuses))
```

with an `IMMUTABLE` SQL function that pairs the two arrays and checks each
element (and rejects `NULL` status elements, which `bool_and` would otherwise
skip):

```sql
SELECT cardinality(v) = cardinality(s)
   AND array_position(s, NULL) IS NULL
   AND (SELECT bool_and(CASE WHEN val IS NULL THEN st <> 1::smallint
                             ELSE st = 1::smallint END)
          FROM (SELECT unnest(v) AS val, unnest(s) AS st) AS z) IS TRUE
```

Measured cost, full 297,980-row load:

| enforcement | cost | per row |
|---|---:|---:|
| `CHECK` on COPY (unnest formulation) | **+8.58 s** (27.20 vs 18.62 s) | **28.8 µs** (+46 % of the index-free COPY) |
| one full verification pass, same function | 3.05 s | 10.2 µs |
| `CHECK` with `generate_subscripts` + `v[i]` (20k-row probe) | — | 142 µs (**11×** the unnest form) |
| one full verification pass, `generate_subscripts` form | 17.49 s | 58.7 µs (5.7×) |

So the per-element law is enforceable in SQL at a *measurable but acceptable*
cost, and the formulation matters by an order of magnitude. Both bad directions
are caught by the function: a `NULL` element whose status is not `measured`
(through `st <> 1`), and a non-`NULL` element whose status is not `measured`
(through `st = 1`); `array_position(s, NULL)` rejects a `NULL` status element,
which `bool_and` would otherwise skip. The CHECK accepted all 297,980 valid rows
of the full load, and an ad-hoc probe on the same DDL had a deliberately
corrupted row of each direction rejected (`New row … violates check
constraint`; receipt `volume-1796162840-6bc4f594`). The table also carries
`statuses <@ ARRAY[1,2,3,4,5]::smallint[]`, which independently rejects `NULL`
elements.

**In the writer.** The converter builds `values` and `statuses` **together**, one
element per `(value, status)` pair, in one constructor: the writer never has a
value without its status or the reverse, so the invariant is structural there
(`values[i] <- NULL` exactly when the status is not `measured`). The writer's
cost is the array serialization (0.495 ms per 312-value row in R, §4); it is not
a second integrity pass. The `CHECK` is the second line of defence against any
other writer.

**Storage cost of the statuses.** Not isolated: the measured 1,086 B/row is the
whole row after `pglz` (2,520 B of values + 648 B of statuses raw). A length-312
`smallint[]` of the same code compresses to almost nothing, but a variant without
it was not loaded — stated as a gap, not estimated.

## 8. `EXPLAIN (ANALYZE, BUFFERS)` receipts

One territory, all typequ — `narrow` (sample), `vector` and `legacy` (full):

```
Index Scan using mesure_narrow_fact_pkey on mesure_narrow_fact  (cost=0.55..26077.30 rows=74689 width=48) (actual time=0.018..12.613 rows=73320.00 loops=1)
  Index Cond: ((resource_id = 'aedar') AND (content_version = 'a1c901f8…') AND (target_id = '22001'))
  Buffers: shared hit=8232
Execution Time: 14.358 ms

Index Scan using mesure_vecteur_pkey on mesure_vecteur  (cost=0.42..421.57 rows=221 width=823) (actual time=0.021..0.086 rows=235.00 loops=1)
  Index Cond: ((resource_id = 'aedar') AND (content_version = 'a1c901f8…') AND (target_type = 'commune') AND (target_id = '22001'))
  Buffers: shared hit=33
Execution Time: 0.098 ms

Index Scan using aedar_territorial_aggregate_pkey on aedar_territorial_aggregate  (cost=0.42..418.19 rows=221 width=23) (actual time=0.023..0.118 rows=235.00 loops=1)
  Index Cond: ((territory_type = 'commune') AND (territory_id = '22001'))
  Buffers: shared hit=38
Execution Time: 0.132 ms
```

The filter, with each layout's index (full volume except `narrow`, sample):

```
-- narrow (sample): Index Scan using mesure_narrow_filtre_idx
  Index Cond: ((resource_id = 'aedar') AND (content_version = 'a1c901f8…') AND (cellule_key = 't:A504.h:10.m:walk.s:share'))
  Filter: ((value > '0.5'::double precision) AND (target_type = 'commune'))
  Rows Removed by Filter: 5          Buffers: shared hit=12
Execution Time: 0.023 ms

-- vector: Index Scan using mesure_vecteur_typequ_idx
  Index Cond: (… AND target_type = 'commune' AND typequ = 'A504')
  Filter: ("values"[79] > '0.5'::double precision)
  Rows Removed by Filter: 881        Buffers: shared hit=1206
Execution Time: 2.255 ms

-- vector + projection: Index Only Scan using mesure_projection_filtre_idx
  Index Cond: (… target_type = 'commune' AND typequ = 'A504' AND measure = 'count_10_walk_share')
  Filter: (value > '0.5'::double precision)
  Rows Removed by Filter: 881        Heap Fetches: 0      Buffers: shared hit=21
Execution Time: 0.181 ms

-- legacy: Index Scan using aedar_territorial_aggregate_typequ_idx
  Index Cond: ((territory_type = 'commune') AND (typequ = 'A504'))
  Filter: (((measures ->> 'count_10_walk_share'))::double precision > '0.5'::double precision)
  Rows Removed by Filter: 881        Buffers: shared hit=6076
Execution Time: 11.547 ms
```

The `narrow` filter without its index (sample, parallel seq scan):

```
Gather  (cost=1000.00..17216.10 rows=1 width=6) (actual time=21.555..35.432 rows=3.00 loops=1)
  Workers Launched: 2   Buffers: shared hit=6373 read=4344
  ->  Parallel Seq Scan on mesure_narrow_fact  (actual time=9.681..15.179 rows=1.00 loops=3)
        Filter: ((value > '0.5') AND (resource_id = 'aedar') AND (content_version = 'a1c901f8…') AND (target_type = 'commune') AND (cellule_key = 't:A504.h:10.m:walk.s:share'))
        Rows Removed by Filter: 195519
Execution Time: 35.444 ms
```

## 9. What the numbers support (recommendation — the owner decides)

1. **ADR-0050's current grain does not survive `aedar`.** 58.5 GB for one
   resource, a 1.6–2.9 h write and a 14.4 ms per-territory read; #1219's
   conclusion holds and is now measured against the alternative, not only
   against the legacy shape.
2. **The packed measure axis (layout 2, ADR-0050 option 2 of #1219) is the only
   measured layout that keeps `aedar` in one generic store at sane cost**:
   323.9 MB instead of 58.5 GB (**180×**), 297,980 rows instead of 92.97 M
   (**312×**, exactly the artefact's own grain), a 166 s write instead of
   1.6–2.9 h (of which 139 s is R text formatting, removable), a 0.10 ms server
   read instead of 14.4 ms, and a 3.8 ms indexed filter instead of ~6 s.
   It does not beat today's legacy shape on bytes (324 MB vs 967 MB, 3.0×
   smaller) or on the server read (0.10 vs 0.13 ms), but it does on the write
   (166 vs 171 s) and on filtering (3.8 vs 13.3 ms, or 105 ms vs 70 ms without
   an index), and it is what makes "one store for every resource" affordable.
3. **Filtering is a descriptor decision, not a layout assumption.** Six declared
   filterable measures cost 736 MB and 17 s of write, and buy 0.93 ms filters
   (vs 3.79 ms on the vector, vs 13.3 ms on legacy). The cost is linear: 122.7 MB
   and ~2.8 s per declared measure. Declare only what the API genuinely filters.
4. **Keep the per-element law in SQL**, with the `unnest` formulation: 8.6 s on
   the full load (29 µs/row) is affordable and it is the only automatic guard
   against a second writer. If the writer is trusted and the load time matters,
   a post-load audit of the same function costs 3.05 s — one implementation, not
   two.
5. **Two implementation cautions for any switch-over**: (a) the writer must not
   format array literals element by element in R (139 s of the 166 s); (b) the
   API must expand the arrays server-side (psycopg parses in C) and never ship
   them to the app.

## 10. Limits and open items

- PC timings are relative, same-machine comparisons; they are not Pi latencies.
  Bytes and row counts are physical.
- `narrow` is a capped sample (8 communes, 586,560 Cellules); its full size and
  write are extrapolated from measured bytes/row and µs/Cellule. No 66 GB
  database was ever built.
- The comparison store is common to both designs and excluded.
- The narrow write has checkpoint-induced variance (36.9 / 43.9 / 66.6 / 64.8 s
  for the same 8 territories across four runs); the §4 figure is the steadiest
  (clean-tree) run, and the extrapolation range is given.
- The `aedar` artefact carries **no per-measure Statut de Cellule**: absent wide
  values were mapped to `not_available`. Distinguishing suppressed / unsupported
  needs a producer change, not a storage one.
- RPostgres 1.4.10 has no `array = TRUE` connection option and returns arrays as
  text, so the vector's *R* read includes a text parse; psycopg parses in C.
  The server `Execution Time` is the portable comparison.
- The status array's marginal byte cost was not isolated (the row was measured
  as a whole).
- The vector's PK includes `target_type` (a target id is unique per level in
  this artefact, but the model should not rely on it). The 050 tables keep the
  migration's own PK.

## 11. Reproduce

```powershell
# from the repository root, one run at a time (the runner takes the machine lock)
powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/scripts/run-volume.ps1 `
  -Script pipeline/scripts/measure-cellule-layouts.R -ScriptArgs sample
powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/scripts/run-volume.ps1 `
  -Script pipeline/scripts/measure-cellule-layouts.R -ScriptArgs vector-full
powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/scripts/run-volume.ps1 `
  -Script pipeline/scripts/measure-cellule-layouts.R -ScriptArgs legacy-full
```

Each run builds one `vol_<epoch>_<hex>` schema from `api/schema.sql`, drops it in
a `finally`, and writes a receipt under `E:\Temp\opencode\volume-receipts`. The
script prints a JSON result and also writes it to `LUSK_MEASURE_OUT`
(default `E:\Temp\opencode\work-1254`, `phase-<name>.json`).

Receipts behind the numbers in this report (clean tree, HEAD `c32704b9`, script
SHA-256 `0430450D44FF…`):

| phase | schema | peak DB (binary MB) | receipt |
|---|---|---:|---|
| `sample` | `vol_1796166017_e35efb49` | 465 MB | `volume-1796166017-e35efb49.receipt.json` |
| `vector-full` | `vol_1796166240_2cad0a2b` | 1,026 MB | `volume-1796166240-2cad0a2b.receipt.json` |
| `legacy-full` | `vol_1796166802_775c1a59` | 938 MB | `volume-1796166802-775c1a59.receipt.json` |

Every receipt records `dirty: false`, `dropped: true` and the database back at
14–15 MB. Raw per-query samples (25 values each) are in the three
`phase-*.json` files above; the report keeps their p50/p95.
