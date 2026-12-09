# ADR-0050: One Cellule store for every resource

- **Superseded by ADR-0053** (2026-12-09): publication is rebuilt beside v1; Blocs, the per-shape
  converters and the migration below are abandoned.
- **Status:** superseded; was accepted — decision 2026-12-01 (owner grilling session, #1202); physical layout
  amended 2026-12-02 (« Blocs de Cellules », below, after #1219/#1254); read side amended
  2026-12-07 (« one generic read », below, #1223 grilling). Implementation
  started: #1216 lands the store (migration 050), the temporary shape→Cellules converter at
  artefact build, the generic `apply` writer and the registry-selected reader; `densite` is
  switched in #1217 and no other resource has moved yet.
- **Supersedes:** ADR-0049 decision 1's « Shapes keep their typed tables and constraints » and
  decision 8's « One adapter per shape » seam. The rest of ADR-0049 (resource as the unit of
  version, plan/apply, lineage freeze, immutable artefacts, catalogue from the database) stands.
- **Related:** CONTEXT.md « Cellule », « Règle d'absence », « Statut de Cellule », « Ressource
  sémantique de service »; AGENTS.md « Resource-shape freeze »; #1143 (rollout that exposed the
  shape boundaries), #1185, #1189, #1191, #1196, #1197, #1200, #1201, #1207.

## Context

After ADR-0049 step 2 every resource is versioned and published on its own, but it is still
stored in one of five shape layouts (`scalar`, `declared_profile`, `owned_series`,
`observed_collection`, `aedar`) — 51 serving tables, five R adapters with their adoption and
lineage layers, and specialised API readers. Nearly every defect of the #1143 rehearsal and live
run sat at a shape boundary (AEDAR descriptor only in fixtures, collections without provenance,
`prix_m2` as scalar and series under one identity, discovery and acceptance derived from two
sources, a resource the splitter forgot). The guarded suite grew largely to test the same
behaviour five times.

## Decision

Every published fact is stored as a **Cellule** of its resource; the shape becomes a property
of the resource's descriptor (how many axes, which ones), not a set of tables.

1. **Unit of storage.** One fact store keyed by `(resource, version, target, cellule)`.
2. **Typed value and absence rule.** A Cellule's value is a number or a boolean (membership).
   The descriptor declares what an absent Cellule means: *missing* (default) or *no* (a closed
   membership list). Nothing turns an absence into a zero unless declared.
3. **One published comparison store**, computed by the producer and never recomputed by the API:
   a group statistic `(resource, version, context, group, cellule)` → statistic and member /
   eligible / missing counts, and a territory position `(resource, version, context, territory,
   cellule)` → rank, rank size, ties. Comparison contexts are unchanged.
4. **Only the live version is stored.** `apply` inserts the new version, switches the registry
   pointer and deletes the previous rows in one transaction; readers never see a mix. Rollback is
   an `apply` of the previous Artefact de ressource.
5. **Provenance per Cellule**, many-to-many with the shared source vintages; a vintage carries
   the source version, reference and publication dates and revision hash (the series revision
   model folds into it). Comparisons record their lineage through the same link.
6. **Target.** A Cellule describes a territory or a **reference** declared by the descriptor
   (label, statistic). The `named_reference` shape and pseudo-territories are not used.
7. **Status.** One closed set on every Cellule — measured, suppressed, not available,
   unsupported, not published — with an optional reason; a value exists if and only if measured.
   An explicit status row says more than an absence.
8. **Coordinates.** Each resource version publishes its dimension of Cellules (the coordinate
   combinations, already declared for discovery since #1075); facts and comparisons reference a
   compact Cellule key, so a fact cannot exist for an undeclared Cellule.
9. **One read identity = one stored resource.** No views over another resource's Cellules.
   Overlapping data (e.g. a latest-year scalar beside its series) is computed by the producer and
   published as its own resource; relations between resources are declared dependencies.
   Discovery is the registry, one to one.
10. **Every resource carries its own comparison.** A resource ranked like another (e.g.
    `distribution_dpe` like `part_passoires`) gets a producer-computed copy; the declared
    dependency makes `apply` cascade so the copies never diverge.
11. **Shape-to-Cellule conversion happens when the Artefact de ressource is built, and only
    there.** The artefact has one format; `plan`, `apply`, `adopt`, lineage, discovery and the
    API reader are generic. The per-shape converters are temporary and disappear with ADR-0049
    step 3, when producers emit Cellules directly.

## Migration

- **Order:** tracer bullet on `densite` (the whole path, cheap loop), then `aedar` (volume and
  four axes: the model's stress test), then every other resource through the registry; each
  adapter is deleted when its last resource leaves it.
- **Legacy rows (amendment 2026-12-02, owner):** a switch-over does not delete the resource's
  rows from its shape's tables; they stay, unread, until the legacy tables are dropped wholesale
  at the end of the migration (#1226). This avoids a per-shape delete seam. It holds only because
  every read of a Cellule-stored resource is bound to the registry; the existing stale-row
  injection of the Cellule HTTP proof is the guard (no new guard), extended whenever a resource
  with a cross-resource read moves (`part_passoires` → `distribution_dpe`, the `prix_m2` facet).
  `apply --to-legacy` (#1241) rewrites the legacy rows before switching back.
- **Switch-over gate, per resource:** republish the same artefact (same version) into the Cellule
  store; facts compared one by one (values,
  versions, ranks, sources, statuses) must be identical, first on a restored copy, then live.
- **Contract changes are separate steps.** Where the API grammar or the app encodes the per-shape
  model (`family`, per-shape fields, aliases such as `raccordement_reference`, the two AEDAR
  identities, `dvf_prix_m2`/`prix_m2`), it is simplified deliberately in its own ticket, API and
  app together, never inside a storage switch-over. Such a ticket may come first when it makes the
  migration simpler.
- **Performance budget, per switch-over:** the resource's read latency (p95 in the sweep) at most
  +20% over the old storage, `apply` no slower than today; a resource over budget does not switch.
  Guarded suite size and duration are measured before and after the whole migration.

## Amendment 2026-12-02 — physical layout: Blocs de Cellules (owner)

**Why.** Decision 1 stored one row per Cellule. `aedar` (297,980 wide facts × 312 measures =
93.4 M numbers, a 38 MB artefact) would become ~186 M rows and ~58.5 GB with the per-Cellule
provenance of decision 5, an `apply` of ≥ 1.7 h, and a 10.6 GB index to filter one measure
(#1219, `docs/cellule-layout-measure-1254.md`, #1254). Measured on the same data, the packed
layout below holds `aedar` in **391 MB with its provenance** (today's shape tables: 961.6 MB),
writes it in 46 s, reads one territory as fast as today (0.27 vs 0.26 ms server), and `densite`
is indifferent to it (0.571 vs 0.576 ms, +2.5 % bytes). PC timings are relative, not Pi latencies.

**Decisions (amending 1, 5 and 8; the rest stands):**

A. **The Cellule stays the unit of the model, not of the row.** A Cellule is still one number
   (or membership) with its status; the API and the app read one row per Cellule, unchanged.
   Storage packs the Cellules of one target that differ only along the resource's declared
   **packed axis** into one stored **Bloc de Cellules**: an array of values and an array of
   statuses, position *i* being the *i*-th value of the packed axis as the version's descriptor
   orders it. Readers expand Blocs server-side; packed arrays never reach the app.
B. **One layout for every resource.** A resource without a packed axis stores Blocs of length 1;
   there is no second (scalar) layout and no per-resource storage branch. `densite`, already live
   in the 050 layout, moves to it through a rehearsed switch-over like any other.
C. **The per-element law is enforced twice.** For every position: a value if and only if the
   status is « measured », status within the closed set, array lengths equal to the declared
   packed-axis cardinality — by a SQL check on the stored row and by an assertion in the one
   writer. (Measured: 39 µs/row in SQL, 6.3 µs/row in the writer; 25 rejection cases.)
D. **Provenance per Bloc** (amends 5): a stored row carries one set of source vintages, shared by
   all its Cellules. The writer refuses to pack Cellules whose provenance differs; they go in
   separate Blocs. Comparison lineage keeps the same link.
E. **Positions are part of the version.** The packed axis and its order belong to the version's
   descriptor (and so to its content hash): changing the measure list or order is a new version,
   never an in-place reinterpretation.
F. **Keys.** Cellule and Bloc keys follow the compact grammar `^[A-Za-z0-9_.:-]{1,64}$` (`:`
   between coordinate and value, `.` between coordinates); the Bloc key is the Cellule key
   without the packed coordinate, ordered so that a target's Blocs read from one primary-key
   range.
G. **Comparisons use the same packing** along the same axis: one group-statistic row and one
   territory-position row per Bloc, with the producer's evidence counts the reads need (for
   `aedar`: address and observed counts, coverage status) as declared columns of the store, not
   resource-specific tables.
H. **Value filtering is designed in, not built.** The descriptor may declare **filterable
   measures** (none by default). When a feature needs to filter territories by value, the one
   writer also fills a narrow filter projection — one row per (target, filterable Cellule), with a
   value-leading index — for the declared measures only (measured: 123 MB per `aedar` measure,
   2 ms across all equipment types). No projection is built before such a feature exists.
   Per-position expression indexes were measured cheaper per measure (26 MB) but are tied to a
   fixed array position and therefore fragile across versions in a shared store.

**Considered and rejected here:** keeping one row per Cellule with a faster writer (still
~58.5 GB, the provenance alone 32 GB); leaving `aedar` in its shape tables (keeps an adapter and
prevents #1226 from dropping every legacy table); publishing only the measures the app reads
(still a 300×-amplified grain for the rest, and a product decision disguised as storage).

**Migration impact.** The scalar switch-overs into the 050 layout pause until the Bloc layout has
landed on `densite`, so no resource is converted twice. #1219 becomes `aedar` into the Bloc
layout.

## Amendment 2026-12-07 — one generic read; no family on the read side (owner)

**Why.** The storage half of this decision landed (one Bloc store, one writer, one `apply`, one
registry), but `aedar` and the observed collections were switched with **family-specific Bloc
readers** (`api/aedar_reads.py`, the Cellule branches of `api/observed_collections.py`), and the
collections' descriptor took **family tags** (`collection_kind`,
`packed_axis_kind: membership_attributes`). Those readers sit above the store, so #1226 would not
remove them. Decided in the #1223 grilling.

**Decisions (amending 10 and 11; the rest stands):**

I. **The read contract is the shared scalar/profile one.** An envelope `resource, target,
   content_version, reference_content_version, descriptor, result`; one row per Cellule (the
   shared `fact_row`, coordinates in `cellule`); a descriptor that declares the axes (ordered
   values, labels, unit per value) and nothing that names a family. Every family converges on
   it: series and collections today carry their own envelopes (#1338 and a series ticket).
J. **One generic Bloc read function** in `api/cellule_store.py` (« the Cellules of resource R, for
   targets T, these coordinates », plus the comparison read) serves every Cellule-stored resource.
   No family branch on the Cellule path. It lands with the scalars as its first user (no
   coordinates), then the declared profiles; `aedar` and the collections move onto it in #1338.
K. **No borrowed comparison, not even as a copy (amends 10's example).** `distribution_dpe` is an
   ordinary declared profile: producer-computed comparisons on each DPE level, no dependency on
   `part_passoires`, no binding token, no `apply` cascade between them. The scalar-backed profile
   comparison (`comparison_scalar`, `required_scalar_version`) is deleted from the backend; the
   two descriptor keys stay as constant `null` until the owner's app rework removes them (#1339).
   Decision 10 still holds for any future case: a resource serves only its own comparisons.
L. **The app is out of scope of the migration** (owner, 2026-12-07): a backend change may break an
   app reading; the debt is recorded in a ticket for the app rework, never hidden by keeping a
   backend branch alive.

## Considered options

- **Typed tables with one shared path:** keeps 51 tables and the per-shape knowledge they force
  on every writer, reader and test.
- **Comparisons computed at read time:** no comparison storage, but latency on AEDAR and the
  statistic's authority moves from the producer to the API.
- **Declared views for read identities:** no duplication, but selection logic (« latest year »)
  would live on the read side, a second implementation outside the producer.
- **Borrowed comparisons** (`comparison: from <resource>`): no copy, but a resource would no
  longer carry everything it serves; rejected by the owner in favour of a copy plus cascade.
- **Keeping the previous version in the database:** instant rollback, at double storage for the
  largest resources and a retention policy to run.
