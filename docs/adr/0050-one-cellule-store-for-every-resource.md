# ADR-0050: One Cellule store for every resource

- **Status:** accepted — decision 2026-12-01 (owner grilling session, #1202). Implementation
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
