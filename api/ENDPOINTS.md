# API endpoint reference

This reference covers business routes registered by the current FastAPI app.
The generated inventory below is the exact parameter and request-body reference;
it is refreshed and checked against `app.openapi()` by
[`generate_endpoint_inventory.py`](scripts/generate_endpoint_inventory.py).
The schema at `/api/openapi.json` is authoritative when a detail changes.
Response schemas for several read routes are intentionally generic dictionaries
in OpenAPI; this reference points to resource contracts rather than inventing a
stronger response guarantee.

All paths below include the `/api` prefix. Path placeholders are literal
parameters, not slashes. The only path taking query parameters is
`/api/territories/search`; semantic reads carry arrays such as `fields` and
`coordinates` in the JSON request body. A validation failure
normally returns `422`; an unknown territory/resource/indicator is generally
`404`; an absent, stale or incompatible publication dependency fails closed
with `503`. Individual operations may have additional documented errors.

A known resource whose live `resource_publication` row, published descriptor or
required publication dependency is absent fails closed with `503` for every
intent it declares — `facts`, `fixed_comparison` and `selected_comparison`
alike, single or batch — rather than returning an empty successful result. A v2
batch instead reports that item as `status: "publication_unavailable"` with a
closed reason/family, while keeping one correlated result per item; see
`batch-read-contract.md`. Unknown resource identities, territories and
comparison members keep their existing `422`/`404` validation semantics, and
hard validation, SQL/service, reference-clock, provenance and snapshot failures
still reject the whole request in both versions, so a publication gap and a
malformed or unknown request are never conflated.

`GET /api/resources` is the live catalogue: image-owned semantic grammar ×
live, non-retired `resource_publication` rows × version-bound
`resource_publication_descriptor` rows. It opens a read-only repeatable-read
PostgreSQL snapshot. Retirement or a new publication appears on the next request
without rebuilding the image; the theme metadata is app-owned (#1374) and is
not an API image input. A
retired resource is omitted from discovery but remains admissible by name so its
read returns the classified `503` above. Each resource's `sources` contains its
declared native source identities, including producer-declared vintage IDs when
one editorial source record covers multiple territorial source snapshots;
callers bind response provenance to these identities, not to a page's editorial
source list. `intents_with_coordinates` names the intents that accept the
resource's advertised coordinate point. An intent omitted from that list must
be requested without `coordinates`; for example, a scalar-backed profile's
`fixed_comparison` is coordinate-less even though its facts and selected
comparison accept profile-bin coordinates. The acceptance projection fetches
its descriptor inputs with one set-based query per live descriptor family (at
most seven), so a catalogue request uses at most eight data queries regardless
of the number of live resources.

Each indicator resource also returns two additive producer capabilities:

- `map_eligible` is the indicator's `map_layers` declaration. An explicit
  producer `false` disables map eligibility; an omitted `map_layers` object or
  indicator entry returns `true`, preserving the established default. The
  capability is independent of resource shape, axes, allowed levels, geometry,
  and current publication contents. It does not make an ordered series or a
  named reference interchangeable with an ordinary scalar resource.
- `counts_available` is true only when that indicator has a declared scalar
  shape and its `scalar_contracts[resource_id].counts_available` is true. It
  describes support/denominator facet capability, not whether rows or a current
  publication exist. Non-scalar resources return false even if unrelated page
  content contains a similarly named property. The general `fields` list is
  not evidence that count facets are available.

Non-indicator semantic resources return `map_eligible: null` (map-layer
eligibility is not declared for them) and `counts_available: false`. Invalid
capability types and declarations naming unknown indicators fail discovery;
the API does not guess or repair producer declarations.

Retained scalar, declared-profile and owned-series resources also carry a
`cellule` declaration, the producer-owned addressing space an Atelier reader
uses to bind a Cellule without parsing a key, guessing a label or hardcoding a
default:

- `coordinates` names each coordinate axis and declares every value with a
  readable `label` and its `unit`. For a detail axis the unit is the producer's
  per-detail unit, else the page's `comparison.unit`, else `null` — a profile's
  categories never inherit the indicator's scalar unit. Non-detail axes keep
  the `comparison.unit`/scalar fallback. Where the producer declares no wording,
  the value's own key is a valid label — a year, a DPE class or the F/M keys are
  not reformulated at runtime. A series coordinate universe is the published
  descriptor's **public** axis: its `axis_values` keys, translated through
  `axis_numeric_values` where the two differ (a duration axis stores `tNNNN` and
  publishes the minutes) so the advertised value is the one a request names. The
  separate `trajectory.endpoints` comparison facet is not a coordinate axis.
- `valid_combinations` lists the addressable coordinate combinations. It is the
  full cross product where every combination exists, or the producer's explicit
  narrower set where it does not. A read naming a combination outside that set
  fails with `422 coordinate combination is not declared for this resource`
  instead of returning an empty cohort. A resource with no declaration keeps
  the existing axis-by-axis admission and the descriptor's own membership.
- `default_point` is the declared comparison point of a profile or series, so a
  consumer never hardcodes one. A scalar has no coordinates and no default; a
  profile backed by a linked scalar facet has no detail default of its own.

The declaration is derived from the same producer metadata the publisher
validates the descriptor against. The published descriptor remains the factual
source for label, unit, ordinal and coordinate domain; discovery projects those
accepted domains instead of maintaining a second value list. Observed
collections are declared by their own producer contracts, not here.

### AEDAR Cellules (#1076)

The two AEDAR resources each carry a `cellule` block, declared in the producer
semantic-resource contract rather than a theme page. Their axes differ:

- `aedar_territorial_aggregate` declares four coordinates — `typequ` (the 235
  structured producer values: code, readable label, domain, subdomain, gamme
  status and readable gamme label, source order), `horizon` (5/10/15/20
  minutes), `mode` (the six source modes including `transit_gain`) and
  `statistic` (share, min, max, déciles 1–9, mean). A Cellule is equipment ×
  horizon × mode × statistic. The 312 valid combinations are the full
  4 × 6 × 13 measure space, orthogonal to the equipment axis; no key is parsed.
- `aedar_territory_summary` declares its own family and address with `horizon`,
  the five display `mode`s and `kind` (diversité / volume). Its 40 combinations
  are that product; `transit_gain` is declared in `no_summary_modes` as having
  no summary. The car × 15 point is addressed as `car`/`15`/diversity or volume
  even though its legacy comparison-facet keys are `meanDiversity`/`meanVolume`;
  those legacy keys remain comparison facets and are never Cellule addresses.
- The families are disjoint **on the declared address**. A client addresses
  AEDAR by these declared coordinates: `{typequ, horizon, mode, statistic}` for
  a per-cell Cellule, `{horizon, mode, kind}` for a summary. These are the only
  documented addresses; the reader alone translates them to the internal
  measure key, so a declared address never carries a measure-key string. A
  summary point sent to the aggregate (or a per-cell point to the summary) is
  refused by name. The legacy, measure-free `{typequ}` facts read still returns
  every published measure of that equipment type; it never names a measure.

`context_values` is the union of declared fixed-comparison contexts.
`context_values_by_level` is the authoritative level-native projection used by
discovery clients and request admission: commune scopes declare
`density_class`/`littoral`/`epci`/`bretagne`, EPCI and département scopes declare
`same_level`, and region declares no fixed-comparison context. Ordinary
indicator resources leave the mapping empty and use the implicit `default`
context.

**Deprecated `measure` alias.** Until #1098 migrates the fiche, `measure` is
still accepted as a deprecated address alias on both resources, with its
**pre-#1076 semantics** frozen: `{typequ, measure: [per-cell key]}` and
`{measure: [summary key]}` on `aedar_territorial_aggregate` (the latter is a
summary reading on the aggregate, exactly as the fiche calls it today), and
`{measure: [summary key]}` on `aedar_territory_summary`. The alias keeps the
old union selector — a mixed per-cell/summary set is still rejected, as are
facts naming a summary key on the aggregate. It is not advertised as a declared
coordinate in discovery and carries no family-separation or combination rules.
**Removal condition:** #1098 migrates the fiche/AEDAR callers to declared
Cellule coordinates, after which the alias and the deprecated
`AEDAR_COMPARISON_MEASURE_KEYS` symbol are removed; declared coordinates then
become the only accepted address.

The Typequ universe pins the source sha256 of the INSEE registry, hierarchy and
gamme sheet, so a stale committed projection fails discovery loudly. The gamme
entry carries both its `status` (`classified`/`hors_gamme`/`absent`) and its
readable label; `absent` has a null label, which is the pipeline's declared
case for self-regrouping types, not a missing label.

Where a producer page sets `cellule.declare: false`, discovery emits no
`cellule` and the published descriptor owns the coordinate space. The complete
deferred set among Cellule-eligible resources is:

- `raccordement_courbe` — it has no Cellule declaration; its published series
  descriptor owns the coordinate domain, and discovery advertises that domain
  rather than the producer's minute input grid.
- `subventions_annuelles` — its annual axis is data-driven, so the producer
  declares no static value list and the descriptor owns it.

`raccordement_reference` is excluded by shape (a named reference, not a cohort
Cellule), and `raccordement_tc` is an ordinary scalar and is declared. The
reasons live here, not in the browser projection: `declare` is a plain boolean.

`POST /api/resources/read` accepts the shared semantic item (`resource`, typed
`target`, optional closed `coordinates`, `fields`, and typed `intent`). The
single-read request and each batch item have the same fields; only a batch item
adds its correlation `id`. `POST /api/resources/read-batch` validates all items
before returning results. Under v1 any item failure returns no partial result
and keeps its historical status/detail wording. Under the opt-in
`"contract": "semantic-read-batch-v2"` the batch first admits the actual focal
target, selected members, cohort filters and declared territory level, then
returns one result per item: only a classified absent publication becomes
`publication_unavailable`, while validation, identity, SQL/service,
global-clock/provenance and snapshot failures still abort the whole request.
The declared `family` always comes from the producer resource declaration, not
the failed lookup. Both versions execute on one `READ ONLY REPEATABLE READ`
snapshot. Nonempty batches have no item-count ceiling and are bounded by
200,000 preflight work units and 8 MB serialized output. Supported intents
are `facts`, `fixed_comparison` with its declared closed comparison context, and
bounded `selected_comparison` with at most 1,500 unique typed territory members. Facts
coordinates and optional fields are producer-declared; status, availability,
descriptor, axis, and provenance metadata remain mandatory where declared.
Comparison fields use the closed comparison-result vocabulary. For declared-profile
and numeric period/detail collection comparisons, `median` is served when exactly one
member is comparable (the singleton median, #917); `rank`/`rank_size`/`rank_ties` and
peer `member_ranks` remain null until at least two members are comparable.
Each public comparison is per resource: `profile_content_version` is that
profile's own registry version, and scalar `content_version` is that scalar's own
registry version. A batch may return different versions for different resources.
See `batch-read-contract.md` for the separate adopted/apply comparison token clocks.
A declared-profile `fixed_comparison` also accepts one declared value per profile
axis: the descriptor's published default detail/sex point keeps the published
comparison, while any other declared point (for example `t_km_1000` or
`c_km_1000` of `reseaux_par_habitant`) is computed over the same resolved cohort
from its committed published cells, with the same median, direction-aware
rank/ties, missingness, unit and lineage as an identical explicit selection.
That request-scoped point creates no publication row. Its fail-closed authority
is the profile's live `resource_publication` row, the `territory_reference`
generation and the cohort's per-cell provenance — not the default comparison
publication generation: a missing/stale `profile_resource_comparison_publication`
fails the published default read closed while the alternate point still serves
from the same committed cells, which is intentional. A scalar-backed profile keeps its
linked scalar facet: `fixed_comparison` rejects its profile coordinates with
`422`, while `selected_comparison` keeps its existing coordinate semantics.
Fixed profile comparisons (published default or alternate declared point) also
reject `member_ranks` with `422`; that cohort-sized projection stays a
selected-comparison field.
A selected declared-profile comparison may explicitly request an equal-weight
mean with the optional closed intent `statistic: "mean"` (or `"median"`, the
unchanged default when omitted). The selector belongs to the intent, not to
`fields`: `fields: ["mean"]` without it, or `["median"]` with it, is rejected
with `422`, as is any scalar, owned-series, collection, scalar-backed-profile or
fixed combination. The mean counts each actually measured commune once in the
declared detail unit; a measured `0` stays eligible and a missing cell is never
zeroed. The result carries `statistic: "mean"`, `mean`, the existing counts,
direction-aware ranks and clocks, plus a bounded API-owned `eligible_members`
list of the contributing commune identities (not removable by `fields`). Equal
counts with different `eligible_members` are honest evidence, not one population:
a consumer comparing a total/partition stack must compare that list and refuse an
incoherent stack. An explicit mean is always computed from the members' committed
cells and never from the published fixed/default median projection.
Owned ordered-series comparisons additionally accept the requested-only
`axis_comparisons` projection: it returns API-owned comparison values, eligibility,
missing counts, ranks/ties, and lineage for the axes already present in the comparison
publication. It never aliases factual axes to comparison axes or reconstructs fixed
groups. Each projected axis row carries `axis`, `statistic` (the descriptor's declared
comparison statistic), `status`, `value`, `min`/`max` over the eligible peers,
`selected_member_count`, `eligible_count`, `missing_count`, per-member
`member_ranks` (`territory_id`, `rank`, `rank_size`, `rank_ties` — direction-aware
ex-æquo with ties), and `sources` lineage. The projection validates its own
published evidence (statistics, rank spans within the eligible population, member
identity, counts, and lineage) and fails closed with HTTP 503 rather than serving
an inconsistent published group; a request that names a non-published comparison
axis is refused with 422. For an ordered-series comparison, `member_ranks` is not
an independently selectable peer field: it is accepted only when a dual
scalar/ordered-series indicator explicitly selects both `axis_comparisons` and
`scalar_facet`. In that case, `member_ranks` belongs to the nested pooled scalar
comparison, while `axis_comparisons` remains the separate published series
projection. A dual resource's focal facts request retains its existing scalar facet;
the `facts` request may explicitly select `scalar_facet` on a cohort target to return
pooled scalar cohort facts. The comparison request may explicitly select
`scalar_facet` for the pooled result. The nested scalar and annual series retain
their own numeric values, statistic, descriptor, provenance and publication/reference
clocks; neither facet supplies or substitutes for the other's facts. The axis
projection, pooled comparison projection, and cohort scalar-facts projection are
opt-in; omission preserves the existing focal dual-facet and legacy common-field
behavior without injecting the new pooled peer projection.

For example, the dual `prix_m2` page's cohort-facts item selects the pooled
cohort projection with `fields: ["value", "scalar_facet"]`. Its comparison
item explicitly requests the two independent projections and the nested pooled
peer fields:

```json
{
  "fields": ["axis_comparisons", "scalar_facet", "median", "rank", "rank_size",
    "rank_ties", "selected_member_count", "eligible_count", "missing_count", "member_ranks"]
}
```

`median`, rank/count fields and `member_ranks` requested here apply to the
producer's nested pooled-scalar comparison; `axis_comparisons` applies to the
owned series. Do not request `member_ranks` for an ordinary ordered-series
comparison: that field is rejected there rather than projected from annual
points or silently added to the response.
`territory_cohort` is a facts-only target for bounded producer-declared populations;
it does not add comparison or arbitrary query semantics. The target `type` must be
declared by the resource. Optional `department_id` and `epci_id` filters are accepted
only for `commune` cohorts and intersect against the published `territory_reference`.
The response carries a shared `cohort` envelope (ordered member identities, count,
filters, and reference version) plus the resource's native fact family: scalar
`observations`, profile `profiles`, ordered-series `series`, sparse collection
`territories`, or an AEDAR Cellule's `values` — one published number per present
territory, from either the
per-cell or the summary family on its own declared coordinates. Both AEDAR Cellule
resources accept declared-coordinate cohort targets at every producer-declared level,
region included; the deprecated `measure` alias is not a cohort address. Named
references and comparison intents do not accept cohort targets. Sparse missing
records are not converted into zero-valued facts. Member,
selected-axis, and evidence/lineage work is preflighted before reads. The existing
8 MB serialized-output cap is enforced after native response serialization; an
oversized response returns 413, and an oversized batch returns no partial results on
its single repeatable-read snapshot.

Theme/family-specific facts, direct-profile, series-dataset, building-access,
essential-services and legacy batch routes have been retired in favor of the
semantic resource contract. `aedar_territorial_aggregate` is declared as a
semantic resource and can be read through `/api/resources/read` and
`/api/resources/read-batch`; it is addressed by the declared Cellule coordinates
`{typequ, horizon, mode, statistic}` (or, until #1098, the deprecated `measure`
alias described above), `measures.<registered-id>` is a field projection, and
comparison context belongs to `fixed_comparison` intent. The two
legacy AEDAR GET operations
(`/api/aedar/territories/{type}/{id}/aggregates` and `/comparisons`) are
retired: AEDAR data is available only through the unified resource contract.
This backend change removes those compatibility paths; no frontend migration or
caller edits are included in this backend change.

<!-- BEGIN GENERATED API REQUEST INVENTORY -->
## Generated route and request-schema inventory

Generated from `api.main:app.openapi()` by
`python -m api.scripts.generate_endpoint_inventory`. This inventory is
the authoritative source for exact methods, paths, parameter schemas,
request-body requiredness, and request-model property constraints. It
intentionally does not duplicate response/business vocabularies; follow
the linked resource contracts and the operation notes below.

| Method | Path | Operation | Parameters | Request body |
| --- | --- | --- | --- | --- |
| `GET` | `/api/resources` | Discover Resources | — | — |
| `POST` | `/api/resources/read` | Read Resource | — | required request body: `ResourceReadItem` |
| `POST` | `/api/resources/read-batch` | Read Resource Batch | — | required request body: `ResourceBatchRequest` |
| `GET` | `/api/territories/search` | Search Territories | `q` (query, required: string; min chars: `1`; max chars: `64`)<br>`limit` (query, optional: integer; min: `1`; max: `50`; default: `8`) | — |
| `GET` | `/api/health` | Health | — | — |

### Request-model properties

These are the model fields reachable from request bodies, including nested and discriminated-union members. `required` is per model; array/string/numeric bounds and defaults come from OpenAPI.

| Model | Property | Required? | Schema |
| --- | --- | --- | --- |
| `ResourceReadItem` | `resource` | yes | string; pattern: `^[a-z][a-z0-9_]{0,95}$` |
| `ResourceReadItem` | `target` | yes | one of TerritoryTarget / TerritoryCohortTarget / NamedReferenceTarget |
| `ResourceReadItem` | `coordinates` | no | object |
| `ResourceReadItem` | `fields` | no | array of string; max items: `32` |
| `ResourceReadItem` | `intent` | yes | one of FactsIntent / FixedComparisonIntent / SelectedComparisonIntent |
| `ResourceBatchRequest` | `items` | yes | array of ResourceBatchItem; min items: `1` |
| `ResourceBatchRequest` | `contract` | no | string; const: `semantic-read-batch-v2` |
| `TerritoryTarget` | `kind` | yes | string; const: `territory` |
| `TerritoryTarget` | `type` | yes | string; one of `commune`, `epci`, `departement`, `region` |
| `TerritoryTarget` | `id` | yes | string; min chars: `1`; max chars: `32` |
| `TerritoryCohortTarget` | `kind` | yes | string; const: `territory_cohort` |
| `TerritoryCohortTarget` | `type` | yes | string; one of `commune`, `epci`, `departement`, `region` |
| `TerritoryCohortTarget` | `department_id` | no | string; min chars: `1`; max chars: `32` |
| `TerritoryCohortTarget` | `epci_id` | no | string; min chars: `1`; max chars: `32` |
| `NamedReferenceTarget` | `kind` | yes | string; const: `named_reference` |
| `NamedReferenceTarget` | `id` | yes | string; min chars: `1`; max chars: `128` |
| `FactsIntent` | `kind` | yes | string; const: `facts` |
| `FixedComparisonIntent` | `kind` | yes | string; const: `fixed_comparison` |
| `FixedComparisonIntent` | `context` | yes | string; min chars: `1`; max chars: `64` |
| `SelectedComparisonIntent` | `kind` | yes | string; const: `selected_comparison` |
| `SelectedComparisonIntent` | `members` | yes | array of TerritoryMember; max items: `1500` |
| `SelectedComparisonIntent` | `statistic` | no | string; one of `median`, `mean` |
| `ResourceBatchItem` | `resource` | yes | string; pattern: `^[a-z][a-z0-9_]{0,95}$` |
| `ResourceBatchItem` | `target` | yes | one of TerritoryTarget / TerritoryCohortTarget / NamedReferenceTarget |
| `ResourceBatchItem` | `coordinates` | no | object |
| `ResourceBatchItem` | `fields` | no | array of string; max items: `32` |
| `ResourceBatchItem` | `intent` | yes | one of FactsIntent / FixedComparisonIntent / SelectedComparisonIntent |
| `ResourceBatchItem` | `id` | yes | string; min chars: `1`; max chars: `64`; pattern: `^[A-Za-z0-9_-]+$` |
| `TerritoryMember` | `type` | yes | string; one of `commune`, `epci`, `departement`, `region` |
| `TerritoryMember` | `id` | yes | string; min chars: `1`; max chars: `32` |

<!-- END GENERATED API REQUEST INVENTORY -->

## Shared inputs and response rules

### `GET /api/health`

Reports process health only; it does not certify publication readiness.

### `GET /api/resources`

Returns grammar × live non-retired registry rows × version-bound published
descriptors from one read-only repeatable-read database snapshot.

### `POST /api/resources/read`

Reads one producer-declared resource item. The request grammar is shared with
each item in the batch contract below.

### `POST /api/resources/read-batch`

Executes bounded semantic resource items on one read-only repeatable-read
snapshot; v1 failures reject the request without partial results. An optional
`"contract": "semantic-read-batch-v2"` returns one result per item, replacing
only a classified absent publication with `status: "publication_unavailable"`,
`reason` and `family`; hard failures still abort the whole request.

### `GET /api/territories/search`

Searches the retained published territory reference with bounded query inputs.

- The generated inventory above is authoritative for paths, request schemas and
  bounds. `GET /api/resources` returns the live database catalogue; the API
  image carries semantic shape grammar, not the producer resource inventory.
- `POST /api/resources/read` and `/api/resources/read-batch` use the same typed
  item grammar. Resource identity, target, coordinates, fields and intent are
  validated against producer declarations. Comparisons preflight the complete
  request before any data read. Batch reads share one read-only repeatable-read
  snapshot and return no partial results.
- Producer metadata owns membership, labels, units, axes, source lineage,
  vintages and publication versions. Missing values are not zero; absent, stale
  or incompatible publication dependencies fail closed.
- AEDAR aggregate and fixed-comparison reads are available only through the
  semantic single/batch grammar; the retired source-grain GET routes were
  adapters over the same caller-owned snapshot readers.
  AEDAR fixed comparisons return focal values and their declared reference:
  direct EPCI/Bretagne aggregates, pooled density-class references, or — for
  EPCI/département same-level contexts — the Région's own direct published
  aggregate (« Moyenne de Bretagne »); the same-level median summaries are
  retired. AEDAR publishes no peer/rank rows. `selected_comparison` on
  `aedar_territorial_aggregate` computes, per
  request on one committed snapshot, the address-weighted mean of the
  same-level members' published aggregates (weights = `n_addresses`) for each
  requested per-cell Cellule `{typequ, horizon, mode, statistic}` (or the
  deprecated `{typequ, measure}` alias) — scalar readings and per-cell curve
  readings alike — plus the opt-in direction-aware focal `rank`/`rank_size`/`rank_ties`
  within the selection (ties share rank; the focal must be a member to receive a
  rank). Unknown or partial members fail closed naming the failed member.
  The 40 registry-wide aggregate readings (five displayed modes × four horizons
  × diversity/share and volume/mean; car/15-minute retains `meanDiversity` and
  `meanVolume`),
  addressed by the declared summary Cellule `{horizon, mode, kind}` on
  `aedar_territory_summary` (the old `measure`-only form on the aggregate is the
  deprecated alias until #1098) are computed the same
  way per request from published per-type rows, never published, and gain the
  opt-in rank fields in BOTH intents (#914, ADR-0039's 2026-11-04 amendment):
  fixed declared contexts rank the focal's registry-wide reading within the
  context's resolved peer group beside the declared reference value, and
  selections keep the address-weighted pooled statistic over the members'
  readings. A reading is available only under the fiche's compatibility law
  (complete TYPEQU registry, shared source provenance, every row `covered`,
  agreeing positive address population, valid observed counts and values —
  CONTEXT.md « Moyennes d'accès en voiture AEDAR »); members/peers failing it
  are honestly unavailable (`status: "not_available"`, null rank fields) and
  ineligible for the rank — `rank_size` reflects the eligible population, never
  a zero-filled or fabricated value. Both aggregate shapes — per-territory
  rows in `aedar_territorial_aggregate` and the pooled density rows in
  `aedar_comparison_group` — flow through one availability law over one
  normalized input record (#914 amendment, 2026-11-05): on the pooled
  artifact, provenance uniformity is a publication-level tie (the artifact
  publishes atomically against one committed AEDAR content version) and the
  statistic is schema-CHECKed to `pooled`, while observed-count validity
  (`0 ≤ n_observed ≤ n_addresses`, NULL counts as bad) is computed honestly
  for both shapes — a pooled row with NULL `n_observed` makes the reading
  honestly unavailable, never silently served. Fixed per-cell comparisons serve
  the same opt-in `rank`/`rank_size`/`rank_ties` (#951, superseding #904's
  reference-only boundary): the focal's published per-`typequ` value is ranked
  within the context's resolved peer group by one set-wise read of
  `aedar_territorial_aggregate` in the same snapshot, beside the unchanged
  reference value. Eligibility follows the selected comparison's law — a
  published finite value for that cell (an uncovered row publishes none, while a
  genuine zero stays rankable) — so peers without a published value are
  excluded, never zeroed, and `rank_size` counts the eligible population (focal
  included). Every declared AEDAR distribution facet is ranked: the deciles
  since #948 and the min/max cutpoints since #963. Ranks are therefore `null` —
  with `200` — only for a facet the producer does not declare ranked, or an
  unavailable focal. Requesting no rank field keeps the previous per-cell
  response exactly.

## API v2 read routes (#1357, #1521, #1543)

API v2 is a separate app (`uvicorn api.v2_main:app`) wired to the `lusk_v2`
database (ADR-0053); the generated inventory above covers the v1 app only.
Three cacheable `GET` routes, each with a strong ETag:

- `GET /api/v2/catalogue`: live reference version and published resources;
  `Cache-Control: public, no-cache`.
- `GET /api/v2/targets/{set}`: a target set's members in set order;
  `Cache-Control: public, max-age=300, must-revalidate` without `version`.
- `GET /api/v2/values/{resource}`: decoded rows of one resource;
  `Cache-Control: public, max-age=300, must-revalidate` without `version`.

**Fingerprinted URLs (#1543, amending #1366 Q2, owner 2026-12-16):** `values`
accepts `?version=<content_hash>` (the resource's fingerprint from the
catalogue) and `targets` accepts `?version=<reference_version>` (from the
catalogue / reference). When the fingerprint matches the published one the
response (and its 304) carries `Cache-Control: public, max-age=31536000,
immutable` with the same body and strong ETag as the unfingerprinted request —
the URL itself never enters the ETag preimage. A mismatch answers `409` with
`code: "version_perimee"` (`requested_version`, `current_version`) and never
fetches cell arrays or serves a 304; without `version` the behaviour is
unchanged. `version` combines with the axis filters and `cibles`, is accepted
at most once (`422 duplicate_parameter` when repeated), and is a reserved
query name, never a coordinate filter. `catalogue` is the entry point that
tells what is current and is served `Cache-Control: public, no-cache` with its
strong ETag kept (unchanged catalogue → 304), so every fresh session
revalidates and learns a republish instead of replaying stale fingerprints;
the app data layer fetches it with `cache: 'no-cache'`. `api/deploy/nginx-api.conf`
sets no cache directives (`expires`, `proxy_cache`, `proxy_hide_header`,
`proxy_ignore_headers`), so nginx passes the API's `Cache-Control` and `ETag`
through untouched.

`values` accepts optional coordinate filters (one query parameter per declared
axis, e.g. `?typequ=A104`) and, since #1521 (amending #1366 decision Q1), an
optional `cibles` target filter: one or more target keys of the resource's
target set, written `type:code` (e.g. `commune:35238`). **The one parameter
form is repeatable**, `?cibles=commune:35238&cibles=commune:29001`, never
comma-separated (a comma-joined value is an unknown target). The response keeps
the same shape, with its aligned arrays sliced to the requested targets **in
request order**, and echoes the ordered list in `targets`; PostgreSQL projects
only those array slots, so the full target-set arrays never cross the DB→API
boundary. A whole-resource read (no `cibles`) keeps its pre-#1521 body and ETag
unchanged. `cibles` combines with the axis filters. An unknown target (not a member of the
resource's target set, including an empty value) answers `404` with
`code: "target_not_found"` (`target`, `target_set`); a target repeated in the
list answers `422` with `code: "duplicate_target"` (`target`). The strong ETag
covers `content_hash`, target set, axis filters and the ordered target list, so
reordering or changing the targets changes the ETag. The one 32 MiB size limit
still applies (its estimate counts only the selected targets); a response over
it is `413 response_too_large`. Errors use the same
`{"detail": {"code", "message", …}}` envelope; a stale reference is
`409 stale_reference`.

Whole-resource reads remain the default for figures that compare; `cibles` is
for figures about one territory (#1366 Q1 amendment, 2026-12-16).

## Retired route families

Theme/family-specific facts and comparisons, direct indicator/profile/series
reads, owned-dataset reads, legacy scalar-specific cohorts, building-access, essential-services,
the legacy AEDAR GET compatibility routes, and the legacy `/api/read-batch`
request grammar have been retired. Use the live database catalogue and
semantic single/batch read routes for retained resources. Legacy
building/service accessibility and Mobility snapshot-derived read models are
excluded, not aliases for AEDAR resources. This backend change records the
contract boundary; it does not include frontend migration.

## Resource contracts

`api/batch-read-contract.md` documents semantic resource intent and batch
semantics. `api/field-selection-contract.md` documents projection rules, and
`api/resource_catalogue.py` plus generated OpenAPI define the accepted request
shapes. AEDAR source-grain fields and coordinate selectors are declared in
`pipeline/inst/extdata/semantic-resource-contracts.json` (measure registry in
`api/aedar_models.py`) and enforced by the semantic read grammar.
