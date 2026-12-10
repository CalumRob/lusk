# Lusk read API

The API exposes bounded, read-only HTTP reads of data published by Lusk's R
pipeline into PostgreSQL. The pipeline owns calculations, descriptors, source
lineage and publication; the API validates publication dependencies and serves
typed projections. It is not an arbitrary SQL interface, a computation service,
or the owner of source facts.

## Start here

- [Endpoint reference](ENDPOINTS.md) — every registered business operation,
  inputs, bounds, response-contract pointers and availability behavior.
- [Semantic resource contract](batch-read-contract.md) — database-backed
  discovery at `GET /api/resources`, single reads at `POST /api/resources/read`,
  and atomic batches at `POST /api/resources/read-batch`; producer-declared
  targets, coordinates, intents, fields, and bounds.
- [Field selection contract](field-selection-contract.md) — current resource-owned
  projection rules and mandatory response metadata.
- [Historical theme-read contract](theme-read-contract.md) — retired theme and
  comparison route shapes retained for migration context only; those routes are
  not supported by the current API.
- [Database migrations](migrations/README.md) — fresh-schema versus additive
  migration guidance (not authorization to apply either).
- [Historical API notes](README-history.md) — retained design, test and
  operations evidence from earlier API slices. It is archival, not current
  deployment guidance; do not execute its one-off commands.

## Run locally

From the repository root, in the project's Python environment:

```sh
python -m pip install -r api/requirements-dev.txt
python -m uvicorn api.main:app --reload
```

The local API listens on `http://127.0.0.1:8000`; interactive Swagger is at
[`/api/docs`](http://127.0.0.1:8000/api/docs) and its schema at
[`/api/openapi.json`](http://127.0.0.1:8000/api/openapi.json). The schema is
generated from the running FastAPI application. Regenerate the endpoint
reference inventory after route/request-schema changes with
`python -m api.scripts.generate_endpoint_inventory`; verify it is current with
`python -m api.scripts.generate_endpoint_inventory --check`. Both commands
derive from the existing app without a database connection.

Run the ordinary, database-free API suite with:

```sh
python -m pytest api/tests
```

Database-backed integration tests are separately guarded and opt-in. Read
[`tests/integration/README.md`](tests/integration/README.md) before considering
them; never target a serving database. Documentation and OpenAPI generation do
not need PostgreSQL or `DATABASE_URL`.

## Availability and deployment boundary

The repository describes what this source revision can serve. It does not
establish which revision, schema, publications, or endpoints are currently
installed in any live environment. Check the deployed source/schema/publication
versions with the operator before relying on a route. Routes can return `503`
when the requested resource has no live `resource_publication` row, when a
required per-resource/storage publication marker is absent or stale, or when
dependent published tables are incompatible; this is intentional fail-closed
availability, not an empty successful result. Legacy global scalar/profile
markers may still exist during the expand phase but do not authorize reads. A `semantic-read-batch-v2` batch instead reports a
classified absent publication as one `publication_unavailable` item outcome;
hard validation, SQL/service, global-clock, provenance and snapshot failures
still return `503`/`4xx` for the whole request. Missing focal records and
invalid inputs have their own `404` and `422` behavior; see the endpoint
reference and OpenAPI for the operation's declared responses.

The API's deployment requires an operator-provisioned PostgreSQL read role and
private runtime configuration, an initialized compatible schema, and coherent
published data. R publication is a separate, owner/operator-controlled path.
`GET /api/resources` opens a read-only repeatable-read snapshot and intersects
the image-owned semantic grammar with live, non-retired registry rows and their
version-bound `resource_publication_descriptor` rows. The image carries
`semantic-resource-contracts.json` and the TYPEQU universe, not the app-owned
theme metadata (#1374);
adding or retiring a resource therefore needs no API rebuild.
The operator-owned, gitignored `README-deploy.md` and private deployment
configuration are intentionally outside this public source documentation.
This README authorizes no migration, publication, deployment, production
connection, application consumer rollout, or security-boundary change. Public
Swagger/OpenAPI makes the read contract discoverable; it is not an
authentication or security boundary.

## Reading contracts

Responses preserve producer-owned status/availability, units and axes, source
and vintage provenance, and independent publication/version metadata. Omitted
facts remain unavailable rather than becoming zero; a failed dependency check
does not imply that a route is unsupported or that its data is empty. The API
does not promise a single global release version or production performance
characteristics. Examples in the endpoint reference use illustrative IDs only;
they do not define producer-domain policy.

### Descriptor field: `absence_rule`

`absence_rule` is the declared Règle d'absence (ADR-0050 decision 2, CONTEXT.md « Règle d'absence »): it tells a reader how to interpret an absent Cellule value. An absence is never a zero unless a rule declares it.

Closed vocabulary:
- `missing` — the value was not measured or not observed (default).
- `no` — explicit non-membership in a closed list: a territory not listed is not a member (used by observed collections, #1225).

Presence (option a, #1324): the field is present on descriptors served from the Cellule store (`resource_publication.storage = 'cellule'`) and on legacy ordered-series descriptors that already declare it. Legacy scalar/profile descriptors on pre-Cellule storage do not carry it until their storage moves. Clients must tolerate its absence and must not add a second implementation of the rule.

The machine-readable declaration lives in `pipeline/inst/extdata/semantic-resource-contracts.json` (`descriptor_fields.absence_rule`); the Python validator is `api.read_rows.absence_rule`.

### Where a resource's rows come from

`resource_publication.storage` names the store that serves a resource
(ADR-0050). `'legacy'` (every resource today) reads the tables of the resource's
shape; `'cellule'` reads the Cellule store through `api/cellule_store.py`. The
selection is the registry column and nothing else — never a shape, never which
tables happen to have rows. The store column is read through `to_jsonb`, so a
serving schema older than migration 050 answers the legacy store instead of
failing, and a read that touches only legacy resources never names a Cellule
relation. The Cellule rows are presented in the response layout the shape's
reader already consumes; simplifying that layout is its own ticket (#1218), not
part of a storage change.
