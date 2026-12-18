# Lusk read API (v2)

The API exposes bounded, read-only HTTP reads of resources published by Lusk's
pipeline into PostgreSQL database `lusk_v2` (ADR-0053). The R publication writes
one **Forme commune** file per resource; the API serves that published fact
without recomputing values, group statistics or ranks.

API v1 (the database `lusk`, its `schema.sql`, migrations, readers and tests)
was removed in #1367.

## Routes

Three cacheable `GET`/`HEAD` routes (plus health), all under `/api/v2/`:

- `GET /api/v2/health`
- `GET /api/v2/catalogue` — live reference version and published resources;
  `Cache-Control: public, no-cache` with a strong ETag (unchanged catalogue
  answers `304`).
- `GET /api/v2/targets/{set_id}` — ordered members of one target set; accepts
  `?version=<reference_version>` for an immutable response.
- `GET /api/v2/values/{resource_id}` — aligned values/Composantes, Statuts de
  Cellule and source-set indexes per coordinate; accepts repeatable
  `?cibles=<type:code>`, declared axis filters and `?version=<content_hash>`.
  Responses over the 32 MiB limit answer `413`.

Errors use the typed `{"detail": {"code", "message", …extra}}` envelope
(`stale_reference`, `version_perimee`, `resource_not_found`,
`target_set_not_found`, `resource_not_for_set`, `axis_not_declared`,
`coordinate_not_found`, `target_not_found`, `duplicate_target`,
`invalid_targets`, `duplicate_parameter`, `response_too_large`,
`integrity_error`, `database_unavailable`).

The reader lives in `api/v2_reads.py`; the HTTP app in `api/v2_main.py`.

## Run locally

From the repository root, in the project's Python environment:

```sh
python -m pip install -r api/requirements-dev.txt
python -m uvicorn api.v2_main:app --reload
```

The local API listens on `http://127.0.0.1:8000`. Connection configuration is
read from `LUSK_V2_HOST` / `LUSK_V2_PORT` / `LUSK_V2_DB` / `LUSK_V2_USER` /
`LUSK_V2_SCHEMA` (defaults: `127.0.0.1`, `5432`, `lusk_v2`, `lusk_v2`,
`public`). Passwords come only from libpq's passfile; the code never sets
`PGPASSFILE` and importing the modules touches neither the database nor the
environment.

Run the ordinary, database-free suite with:

```sh
python -m pytest api/tests
```

The exact file → R `publish` → API v2 round trip is the opt-in tier-B proof
`api/tests/integration/test_v2_roundtrip.py`; read
[`tests/integration/README.md`](tests/integration/README.md) before running it.
It targets the owner's PC local PostgreSQL only (`lusk_it_v2`), never the Pi.

## Deployment

`api/deploy/Dockerfile` builds the image; `api/deploy/compose.yaml` defines the
`api-v2` service (project `lusk-api`, alias `lusk-api-v2`);
`api/deploy/nginx-api.conf` proxies `/api/v2/` to it. The app and `/data/`
remain nginx's static responsibilities.
