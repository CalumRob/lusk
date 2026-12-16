# ADR-0053: Rebuild publication - components in one table, statistics computed in the app

- **Status:** accepted - owner grilling session, 2026-12-09.
- **Supersedes:** ADR-0050 in full; ADR-0049 except "the resource is the unit of publication";
  ADR-0045's equal-weight statistic; ADR-0046's restriction of browser computation to the Atelier.
- **Related:** CONTEXT.md « Composantes », « Moyenne poolée », « Ensemble de cibles »,
  « Forme commune », « Référence territoriale vivante ». Decision log:
  `E:\Temp\opencode\rollout-1219\grilling-publication-rebuild.md`.

## Context

ADR-0049/0050 aimed at one consistent way to store and publish every resource. The migration drifted.
Each switch added a per-shape converter and kept the old path "for rollback", which built a second
system beside the first.

Measured on 2026-12-09: 15,300 lines of R publication code, 11,000 lines of API readers, ≈ 88,000
lines of tests, and a 1.75 GB database of which most is precomputed comparisons. The median/rank law
is copied four times (`publish_scalar.R`, `publish_profile.R`, `publish_observed_collections.R`,
`publish_series.R`). Work went into adapting code that was due for deletion. The owner's ground rule
from now on: old code is a question, never a constraint.

## Decision

Publication is rebuilt beside the current one (v1), whose data is frozen.

1. **Components.** A resource publishes, per target, its **numerator and denominator**; or, for a
   non-composable statistic (median, decile, score), its value. It also publishes a Statut de Cellule.
   - The value of a composable resource is their ratio; the scale belongs to the unit.
   - Every target of the set has an explicit slot. There is no Règle d'absence; "not covered" is a value (0).
2. **One group statistic per resource, no medians.**
   - Composable: **pooled mean** (Σ numerator / Σ denominator), the group's own value as one territory,
     transitive. Always: no per-indicator equal-weight exception (supersedes ADR-0045).
   - Non-composable: the plain mean of members' values, non-transitive but published.
   - Whether a reading must name its statistic is left open.
3. **The app computes group statistics and ranks** from the components: one law in JavaScript, shared by
   fiches, Atelier and map, tested alone on hand-computed cases.
   - The API serves facts only. Ranks are 1 = highest value; direction is presentation.
   - The producer computes no comparison; comparison tables, contexts and markers disappear.
4. **Storage.** A separate database `lusk_v2` holds one row per (resource, coordinate combination,
   target set). Values, statuses and source-set ids are arrays aligned to the order of the **one live
   territory reference** (a new reference means republishing every resource).
   - Every dimension is a coordinate, time included.
   - The shapes (scalar, profile, series, collection, AEDAR) disappear. The AEDAR summary is a pseudo-TYPEQU `ensemble`.
   - Provenance: an aligned source-set id plus a per-version dictionary {source, vintage, observation date},
     which covers OCS GE M1/M2.
   - Layout to be validated first by a throwaway prototype on the PC.
5. **Publication.** Producers write one file per resource in the **Forme commune**, plus a descriptor
   holding facts only: unit, scale, axes and keys, valid combinations, target set, sources.
   - Labels, themes, direction and wording are the app's.
   - `publish <resource>` replaces that resource's rows in one transaction and records a content hash.
     There are no releases, plan, cascade or scoped publication.
   - Rollback = republish the previous file, plus the database backup.
   - AEDAR may be a heavy operation on the Pi, still one transaction unless measured otherwise.
6. **API v2:** three cacheable `GET` routes: `catalogue`, `targets/{set}` (with memberships),
   `values/{resource}?set=…` (optional coordinate filters and optional repeatable `cibles` target
   filter; one size limit for all).
   - **Amendment (owner, 2026-12-16; #1521, amending #1366 Q1):** whole resource for figures that
     compare (groups, cohorts, ranks, map); by territory for figures about one territory.
     `values/{resource}` takes an optional repeatable `cibles` parameter naming target keys
     (`type:code`) of the resource's target set: arrays align to the requested targets in request
     order, `targets` echoes the list; unknown target 404, duplicate 422; the ETag covers the
     target list and `Cache-Control` is unchanged.
   - **Amendment (owner, 2026-12-16; #1543, amending #1366 Q2):** `values/{resource}`
     accepts `version=<content_hash>` and `targets/{set}` accepts
     `version=<reference_version>`. Matching fingerprint → same body and strong ETag,
     `Cache-Control: public, max-age=31536000, immutable`; mismatch → `409` typed
     `version_perimee` (the session-pinning reload state) before any cell fetch; absent →
     unchanged. It combines with axis filters and `cibles`. `catalogue` is the entry point
     that says what is current: it is served `Cache-Control: public, no-cache` (strong ETag
     kept; unchanged catalogue → 304), so a fresh session always revalidates and learns a
     republish; the app data layer fetches it with `cache: 'no-cache'`. The layer sends the
     pinned catalogue/reference fingerprint on every values/targets read. nginx
     (`api/deploy/nginx-api.conf`) has no cache directive and passes `Cache-Control` and
     `ETag` through untouched.
7. **Proof without an authority.**
   - Gates: (a) exact round trip from the producer file to v2; (b) the law's own tests.
   - (c) A v1/v2 fact comparison is a report, each difference classified (v1 bug, v2 bug, intended,
     newer vintage) and signed off by the owner. v1 is not the reference.
8. **v1.**
   - No longer fed.
   - Its publication code (R) is deleted at once, after tagging `v1-publication-final`; a checkout of
     that tag is the emergency path.
   - API v1 serves the app until the app moves; then `DROP DATABASE lusk`, API v1 and its tests go, and v2 is renamed.
   - Tests, prototype and rehearsals run on the owner's PC; only live publishing touches the Pi.

**Order:** record → prototype → delete v1 publication → v2 foundation → API v2 → producers →
v1/v2 report → app → drop v1.

## Considered options

- **Freeze the API contract** and prove by identical responses. Rejected: it recreates the constraint
  that kept old code alive.
- **Static files instead of a database.** Feasible at Breton scale (≈ 200 kB per ordinary resource,
  AEDAR 273 MB). The owner kept a database.
- **Ranks in SQL.** Rejected: the Atelier already computes in the browser, so it would be a second
  implementation of the law.
- **One row per Cellule** (AEDAR ≈ 94 M rows, too heavy for the Pi) and **Blocs per territory** (a rank
  unpacks every member's Bloc, which is why AEDAR ranks are slow). Both rejected.
- **Releases with a live pointer.** Rejected as too complex for one owner publishing one resource at a time.
