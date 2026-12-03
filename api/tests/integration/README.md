# Opt-in PostgreSQL integration verification

These tests are **read-only by default**: with no configuration they skip
without importing psycopg or opening a connection. They never use `DATABASE_URL`
or `PUBLISH_DATABASE_URL` and never guess that `lusk` is safe.

## Test database guard

Provide both explicit DSNs plus the exact database name and prefix `lusk_it_`.
Both DSNs must name that same explicitly specified host/port and database; role
names must differ. The exact database name must begin with `lusk_it_`; production
and PostgreSQL template database names are explicitly refused. Use a dedicated disposable database,
not a schema in a live application database. Example PowerShell values (replace
the local-only credentials and names; do not save credentials in the repo):

```powershell
$env:LUSK_TEST_DATABASE_PREFIX = "lusk_it_"
$env:LUSK_TEST_DATABASE_NAME = "lusk_it_local"
$env:LUSK_TEST_PUBLISH_DSN = "postgresql://lusk_it_publisher:...@localhost:5432/lusk_it_local"
$env:LUSK_TEST_READ_DSN = "postgresql://lusk_it_reader:...@localhost:5432/lusk_it_local"
```

The publisher role must be allowed to create a schema in that disposable
database. Each invocation builds the current `api/schema.sql` once into a
private `lusk_tpl_*` template and clones it into each random, private test
schema (see the template section below). Tests grant only `USAGE` on their
schema and `SELECT` on its tables to the configured read role. The read-role
test verifies an `INSERT` is denied. Do not grant the test roles access to
production data.

```powershell
python -m pytest api/tests/integration -m integration
```

Python guarded schemas are dropped by default. Retention is an explicit
inspection opt-in, `LUSK_TEST_RETAIN_SCHEMA=1`; never set it for normal suite runs.
The older `LUSK_TEST_ALLOW_SCHEMA_CLEANUP=1` flag remains accepted/required by a
few non-retained proofs, but no Python suite retains its schema by default.
Cleanup never targets `public`, tables, or another schema. Unset all `LUSK_TEST_*`
variables after verification.

Every Python integration module holds `Local\LuskIntegrationContractDb` from
setup through its last test and cleanup. A session guard rejects any
`psycopg.connect` attempted outside that mutex, so a second module/process cannot
interleave database work with a live guarded fixture. A module-lifetime guard
also fails in the owning module if a new `it_*` schema survives its teardown.

The current PostgreSQL integration tests exercise database-backed serving,
publication contracts and the not-yet-live migration-050 checks against an
explicitly provided disposable database. Rehearsals of migrations already
applied live (up to and including 049) were retired with #1240. The suite does
not invoke the retired Python importer or read production artifacts. The
`legacy_*.sql` files below are historical schema references; the current suite
does not rehearse those importer-era layouts.

No external database is touched during ordinary development/test runs. The
integrator must inspect the DSNs and disposable target before opting in.

## Passfiles and server access

Layout on the owner's PC since 2026-11-25:

| File | Holds | Who points `PGPASSFILE` at it |
|---|---|---|
| `%APPDATA%\PostgreSQL\pgpass.conf` (libpq default) | only `lusk_it_contract:lusk_it_contract_pub` and `lusk_it_contract:lusk_it_contract_read` | guarded test runs (orchestrator, and workers when authorised) |
| `%APPDATA%\PostgreSQL\pgpass-prod.conf` | only `lusk:lusk_publisher` | the owner, process-scoped, for owner-only operations |

Because libpq falls back to the default file when `PGPASSFILE` is unset, a mistaken
connection to `lusk` finds no password. For owner-only work on the serving database,
in that window only:

```powershell
$env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass-prod.conf'
```

Never persist `PGPASSFILE` as a user or machine variable, never add a `lusk` line to
the default file, and never let an agent set `PGPASSFILE` to `pgpass-prod.conf` or read it.
Both files sit under the owner's Windows profile, so processes running as that identity
can technically read them. The split guards against mistakes; it does not isolate
the owner from agents.

Server side (PostgreSQL in Docker on the Pi): the test roles must have no `CONNECT` on
`lusk`. As the container's superuser (`sudo docker ps` to find the container, then
`sudo docker exec -it <container> psql -U postgres -d lusk`), list the roles that use `lusk`
(`SELECT DISTINCT grantee FROM information_schema.role_table_grants WHERE table_schema='public';`
and `SELECT DISTINCT usename FROM pg_stat_activity WHERE datname='lusk';`), then run
`REVOKE CONNECT ON DATABASE lusk FROM PUBLIC;` and
`GRANT CONNECT ON DATABASE lusk TO lusk_publisher, lusk_reader;`, adding any other serving role
those queries showed. Superusers are unaffected. Roll back with `GRANT CONNECT ON DATABASE lusk TO PUBLIC;`.
Verify read-only from `lusk_it_contract`:
`SELECT has_database_privilege('lusk_it_contract_pub','lusk','CONNECT')` and the same for
`lusk_it_contract_read` must both be `false`. Applied and verified 2026-11-25 (PostgreSQL 18
container `lusk-db-postgres-1`; `\l lusk` shows `=T/postgres`, `lusk_reader=c`, `lusk_publisher=c`;
both checks `false`; site unaffected).

`lusk_it_contract` is for pre-publication proofs, **not persistent storage** (owner,
2026-11-25). Any `it_*` schema in it, including ones a proof "retains for inspection", is
disposable and may be dropped at any time; never rely on one surviving between sessions. On
2026-11-25 all 78 accumulated `it_*` schemas were dropped (166 MB left).

Known residual risk: `lusk_it_contract_pub` owns `lusk_it_contract`, so a faulty test could
drop the database. Only test data is at stake.

## Persistent Pi test-only database and R publisher smoke

The operator-owned integration target is PostgreSQL on the Pi at
`192.168.1.120:5432`, in **`lusk_it_contract`**, not the serving database
`lusk`. Its test-only roles are `lusk_it_contract_pub` (database owner; creates
isolated schemas) and `lusk_it_contract_read` (CONNECT only until a test grants
SELECT on its own schema). These roles must not have access to serving data.
The database persists between runs; **test schemas are disposable**, uniquely
named, and never created in `public`. Do not drop the database after each run.

Credentials are **not in this repository**. On the publishing PC, libpq reads
exact-host entries for these two roles and `lusk_it_contract` from the private
`%APPDATA%\PostgreSQL\pgpass.conf`. Keep that file private to the operator;
never print, commit, or pass its contents to workers. Set `PGPASSFILE` to that
path in the test process. A password once shared in chat for the old disposable
`lusk_it_594` database must not be reused for this persistent target. Future
workers should request that the operator provision or confirm access rather
than guessing credentials or using production roles.

From the checkout root on the PC, focused guarded API tests use:

```powershell
$env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
$env:LUSK_TEST_DATABASE_PREFIX = 'lusk_it_'
$env:LUSK_TEST_DATABASE_NAME = 'lusk_it_contract'
$env:LUSK_TEST_PUBLISH_DSN = 'postgresql://lusk_it_contract_pub@192.168.1.120:5432/lusk_it_contract'
$env:LUSK_TEST_READ_DSN = 'postgresql://lusk_it_contract_read@192.168.1.120:5432/lusk_it_contract'
# Read-role name: guarded modules that publish through R and read back through
# the HTTP API assert it (the AEDAR publisher-to-HTTP proof is one of them).
$env:LUSK_TEST_READ_USER = 'lusk_it_contract_read'
# Any guarded module that spawns Rscript needs the populated project library;
# take it from `Rscript -e ".libPaths()[1]"` in the main checkout's pipeline/.
# Without it the module fails loudly rather than skipping.
$env:R_LIBS_USER = '<populated R library>'
$env:PYTHONPATH = '.'
$env:TESTTHAT_PARALLEL = 'FALSE'
$env:PGCONNECT_TIMEOUT = '5'
$env:PGOPTIONS = '-c statement_timeout=45000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=60000'
$env:LUSK_TEST_ALLOW_SCHEMA_CLEANUP = '1'
python -m pytest api/tests/integration/test_postgres_publication.py -k shared_scalar -q
```

Before running, verify both connections report `current_database() =
lusk_it_contract` and the expected test roles. Afterward, unset the
`LUSK_TEST_*` variables; do not export them globally. Python fixtures drop only
schemas created by that invocation unless `LUSK_TEST_RETAIN_SCHEMA=1` explicitly
requests inspection. Review the selected test and exact cleanup path before
opting into retention.

### Shared v2 publication-outcome proof (#984)

The v2 outcome proof is a focused, non-retained guarded suite. It acquires the
Windows named mutex `Local\LuskIntegrationContractDb` before its first
connection, keeps it for the whole module including cleanup/verification,
and releases it last. Do not point another worker at `lusk_it_contract` while it
holds the lock. The proof creates one random `it_outcome_*` schema, seeds only
its own families, and always drops that schema in `finally`; it fails before the
unlock if its own schema or any schema introduced by the run remains, or if a
`public` relation remains, and prints the database byte size/schema state before
and after. On a clean serialized target this verifies zero user schemas; a
sibling's pre-existing schema is reported but never dropped by this fixture. It
is not a retained benchmark fixture.

The suite proves mixed and all-unavailable envelopes across scalar, profile,
owned series, named reference, collection, comparison and AEDAR;
three actual refuelling scalar keys exercise facts/fixed/selected absence;
unchanged values/ranks/units/clocks/provenance; item correlation and one
repeatable-read snapshot; v2 identity admission (unknown target/member with an
unpublished resource still rejects the whole request); hard `404`/`422`
member/malformed failures; global clock/provenance and SQL/service faults
rejecting the whole request; the v1 atomic bridge; and the executor's
work/byte bounds (ordinary unit tests). The run refuses before its first
connection/DDL unless `LUSK_TEST_ALLOW_SCHEMA_CLEANUP=1`; ordinary collection
without test DSNs skips normally. Use the documented guarded DSNs, dedicated
roles and private `PGPASSFILE`:

```powershell
$env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
$env:LUSK_TEST_DATABASE_PREFIX = 'lusk_it_'
$env:LUSK_TEST_DATABASE_NAME = 'lusk_it_contract'
$env:LUSK_TEST_PUBLISH_DSN = 'postgresql://lusk_it_contract_pub@192.168.1.120:5432/lusk_it_contract'
$env:LUSK_TEST_READ_DSN = 'postgresql://lusk_it_contract_read@192.168.1.120:5432/lusk_it_contract'
$env:PYTHONPATH = '.'
$env:PGCONNECT_TIMEOUT = '5'
$env:PGOPTIONS = '-c statement_timeout=45000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=60000'
$env:LUSK_TEST_ALLOW_SCHEMA_CLEANUP = '1'
python -m pytest api/tests/integration/test_publication_outcome_http.py -q -s
```

Before the run, verify both connections report `current_database() =
lusk_it_contract` and the expected roles; the suite does this itself before any
DDL. If the process dies before cleanup, remove only its own `it_outcome_*`
schemas under the same mutex, then verify zero user schemas and zero `public`
relations. The shared module mutex serializes this proof with every other
Python guarded module.

### Selected-profile equal-weight mean proof (#996, owner #979)

The focused mean proof is a non-retained guarded suite. It acquires the same
`Local\LuskIntegrationContractDb` mutex before its first connection, waits (up to
10 minutes) for the concurrent pipeline publisher worker instead of colliding
with it, and holds the lock through cleanup and verification. Without the
guarded `LUSK_TEST_*` DSNs the whole module skips, so ordinary collection never
waits on the operator database. With the DSNs present it refuses before its
first connection/DDL unless `LUSK_TEST_ALLOW_SCHEMA_CLEANUP=1`, creates one random
`it_mean_*` schema, seeds only its own declared profiles, and always drops that
schema in `finally`. It verifies its own schema isolation and zero `public`
relations; unrelated guarded schemas are left untouched. Proofs are never
retained.

```powershell
$env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
$env:LUSK_TEST_DATABASE_PREFIX = 'lusk_it_'
$env:LUSK_TEST_DATABASE_NAME = 'lusk_it_contract'
$env:LUSK_TEST_PUBLISH_DSN = 'postgresql://lusk_it_contract_pub@192.168.1.120:5432/lusk_it_contract'
$env:LUSK_TEST_READ_DSN = 'postgresql://lusk_it_contract_read@192.168.1.120:5432/lusk_it_contract'
$env:PYTHONPATH = '.'
$env:PGCONNECT_TIMEOUT = '5'
$env:PGOPTIONS = '-c statement_timeout=45000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=60000'
$env:LUSK_TEST_ALLOW_SCHEMA_CLEANUP = '1'
python -m pytest api/tests/integration/test_selected_profile_mean_http.py -q -s
```

The suite proves the equal-weight arithmetic over actual measured peers (mean and
median differ, a measured zero stays eligible, a missing cell is never zeroed),
the identical `eligible_members` population behind an additive
total/protected/shared stack and raw/per-capita units, equal counts with
different identities (honest non-population evidence), empty/one/missing
selections and a focal outside the selection, served rank/ties,
profile/reference clocks and source lineage, single/v2 batch parity, typed
publication-absent outcomes, `422` statistic/field combinations, and the shared
work bound. It does not publish fixed mean rows, change schema, run R/pipeline
work or touch the serving database.

The R publisher-to-PostgreSQL smokes are a separate opt-in path. The operator
must provision a permanent **test-only database on the Pi server** whose name
begins `lusk_it_`, plus dedicated publisher and read roles restricted to that
database. Do not point them at `lusk`; each script verifies the database and
role, creates a random schema, runs fresh `api/schema.sql`, grants only that
schema to the read role, and cleans up only its own schema when
`LUSK_TEST_ALLOW_SCHEMA_CLEANUP=1`. `public` and other schemas are never
changed. Do not reuse serving credentials. The guarded R proofs cover retained
scalar, profile, owned-series, collection, AEDAR, adoption and baseline contracts
with bounded synthetic or producer-owned fixtures; no typed-reading owner or
artifact participates. Programme proofs use their canonical membership/grant
Parquets and existing R projectors for temporary test expectations. These paths
do not copy `data/raw`, reconstruct from browser JSON, or run a pipeline build.

Run focused files from `pipeline/` on the trusted workstation during iteration.
Store credentials in a private libpq passfile (not the repository or shell
history) and set `PGPASSFILE` to its path; use a separate test role from the
serving publisher. The role name is the only credential passed in process
environment. At handoff, run the full touched-layer suite through
`pipeline/scripts/run-guarded-r.ps1` so cleanup, identity and serialization are
guarded and a receipt is written:

```powershell
$env:LUSK_SCALAR_TEST_HOST = "192.168.1.120"
$env:LUSK_SCALAR_TEST_PORT = "5432"
$env:LUSK_SCALAR_TEST_DATABASE = "lusk_it_contract"
$env:LUSK_SCALAR_TEST_USER = "lusk_it_contract_pub"
$env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
$env:LUSK_SCALAR_TEST_CLEANUP = "1"
Rscript scripts/smoke-scalar-postgres.R
```

The AEDAR producer-to-public-HTTP proof is a single-schema run and requires the
cleanup opt-in. It records a sanitized run receipt under its own
`E:\Temp\opencode\aedar-it-*` directory, then drops only its generated
`it_aedar_<uuid>` schema in `finally` (including after assertion failures). A
failed drop is recorded in the receipt; do not use a broad schema janitor.
Set `R_LIBS_USER` to the populated project library reported by `.libPaths()[1]`
when running `Rscript` from `pipeline/`, then run only this focused command:

```powershell
$env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
$env:LUSK_TEST_DATABASE_PREFIX = 'lusk_it_'
$env:LUSK_TEST_DATABASE_NAME = 'lusk_it_contract'
$env:LUSK_TEST_PUBLISH_DSN = 'postgresql://lusk_it_contract_pub@192.168.1.120:5432/lusk_it_contract'
$env:LUSK_TEST_READ_DSN = 'postgresql://lusk_it_contract_read@192.168.1.120:5432/lusk_it_contract'
$env:LUSK_TEST_READ_USER = 'lusk_it_contract_read'
$env:LUSK_TEST_ALLOW_SCHEMA_CLEANUP = '1'
$env:PYTHONPATH = '.'
$env:TESTTHAT_PARALLEL = 'FALSE'
$env:PGCONNECT_TIMEOUT = '5'
$env:PGOPTIONS = '-c statement_timeout=45000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=60000'
python -m pytest api/tests/integration/test_aedar_publisher_http.py -q -s
```

The scalar smoke retains its random schema by default. It drops only its own
schema when `LUSK_SCALAR_TEST_CLEANUP=1`; inspect ownership before manual cleanup.
It checks canonical fact/status, descriptor and versions, source associations,
no-op behavior, dependency-only marker rebinding, DB-behind-local retry, and
transaction rollback after an injected insert failure.

The comparison-lineage checkpoint has a synthetic publisher-to-API-reader
test. It invokes the real R publishers and PostgreSQL adapters for scalar,
declared-profile, ordered-series, and numeric period/detail collection
comparisons, then reads them through the API using the dedicated read role.
It checks source/vintage parity (including mixed collection vintages), no-op
publication, stale/truncated fail-closed behavior, rollback of a changed source
label when the collection's immutable vintage clock conflicts, and rollback/retry
after an injected collection-lineage write failure. It needs no canonical artifact
directory or pipeline data:

```powershell
$env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
$env:LUSK_TEST_DATABASE_PREFIX = 'lusk_it_'
$env:LUSK_TEST_DATABASE_NAME = 'lusk_it_contract'
$env:LUSK_TEST_PUBLISH_DSN = 'postgresql://lusk_it_contract_pub@192.168.1.120:5432/lusk_it_contract'
$env:LUSK_TEST_READ_DSN = 'postgresql://lusk_it_contract_read@192.168.1.120:5432/lusk_it_contract'
# Optional: set an existing, populated R library. The Python preflight derives
# the worktree library when R_LIBS_USER is unset; no renv restore/install runs.
Remove-Item Env:LUSK_TEST_RETAIN_SCHEMA -ErrorAction SilentlyContinue
$env:PYTHONPATH = '.'
python -m pytest api/tests/integration/test_postgres_publication.py -k synthetic_r_comparison_lineage_publish_to_api_reader -q
```

The test creates a random `it_*` schema and drops it after the module. Set
`LUSK_TEST_RETAIN_SCHEMA=1` only for deliberate inspection; evidence is then
retained alongside the schema. It does not modify any benchmark schema or
publish to the serving database. Evidence is written under
`LUSK_TEST_EVIDENCE_DIR` when configured; otherwise it uses a pytest temporary
directory.

The historical fixture name `retained_canonical_db_env` does not imply default
retention. It and the generic `canonical_db_env` both honor the same explicit
`LUSK_TEST_RETAIN_SCHEMA=1` opt-in.

The focused vintage-clock rollback regression can be run without replaying the
full publisher proof by setting `LUSK_LINEAGE_TEST_SCHEMA` to an existing,
populated retained `it_*` schema, then selecting only:

```powershell
python -m pytest api/tests/integration/test_postgres_publication.py -k test_collection_vintage_conflict_rolls_back_label_and_full_schema_snapshot -q
```

It attempts a changed collection label and facts with an incompatible vintage
version/date, expects the exact immutable-vintage conflict, and compares every
base-table row in the retained schema before and after. The failed publication
must leave the full SQL snapshot unchanged.

The same selector runs `fresh`, `populated_upgrade`, and `bases_absent_upgrade`
cases. `populated_upgrade` reconstructs all twelve comparison result/marker
tables and the old collection publication contracts from the pinned
pre-lineage Git schema at `d5832fca`, preserving the real synthetic publisher's
numerical rows. It then executes 033, 034 and 035 in order, checks that the old
rows survive but each family fails closed until republished, and invokes all
four real R adapters with the same saved synthetic inputs. Responses must match
the fresh publication exactly; a second unchanged invocation must preserve
publication markers, including their timestamps.

`bases_absent_upgrade` models the #806 serving shape: after the same synthetic
publication it removes only the scalar and ordered-series base relations,
their 033/034 lineage relations, and the profile lineage column. It verifies
that the missing scalar/ordered families return 503 (not 500 or stale data)
while the untouched numeric-collection publication still returns 200, applies
**039 -> 033 -> 034**, confirms facts, descriptors, sources and unrelated
markers survive, and then republishes through the real R adapters twice.
039 must run before 033/034 because it creates the pre-lineage bases those
migrations alter; 033/034 must not be run again for a family 039 reports as
current.

The focused `test_migration_039_comparison_base_upgrade_states_and_fresh_equivalence`
covers the per-family absent/present/current/partial states directly. It
rehearses populated pre-lineage facts, exact pre-lineage and current no-ops,
transactional rejection of mixed/partial shapes, and compares the
039 -> 033 -> 034 structural contract (columns, constraints, indexes, grants,
triggers and owned functions) with a fresh `schema.sql` install. The only
normalized differences are the documented nullable lineage-count sentinel and
the retained 034 zero-reason foreign-key shape described in
[`migrations/README.md`](../../migrations/README.md#migration-039--restore-scalar-and-ordered-series-comparison-bases).
`test_migration_039_rejects_broken_contract_without_mutation` separately breaks
present/current PKs, FK targets/actions, CHECKs, defaults, a unique index,
triggers, lineage constraints, and required grants. Each case asserts that 039
fails and leaves both fact/marker rows and the complete relation catalog
unchanged. Run the focused migration tests serially with:

```powershell
python -m pytest api/tests/integration/test_postgres_publication.py -k test_migration_039 -q
```

The read-only pre/post operator inventory and its required state checks are
documented in [`migrations/README.md`](../../migrations/README.md#migration-039--restore-scalar-and-ordered-series-comparison-bases).
This is a populated comparison-storage upgrade rehearsal, not a
restored production-database or deployed-API rehearsal. The pinned Git object
must be available locally; no network fetch or pipeline data is needed.

### Littoral reference publisher proof (#1041)

The pre-043 migration rehearsal was retired with #1240 (migration 043 is
applied live); the current `territory_reference` contract is covered by the
schema template and the publisher proof below.

The real-adapter proof is
`test_littoral_reference_publisher.py`: it applies a fresh `api/schema.sql` in
one random schema, runs `pipeline/scripts/smoke-littoral-reference.R` against a
small synthetic classified reference (valid publish, marker, no-op,
ON CONFLICT update, rollback of an invalid classification), verifies values
externally, and drops only its own schema. It does not need any
scalar/profile serving artifact.

```powershell
$env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
$env:LUSK_TEST_DATABASE_PREFIX = 'lusk_it_'
$env:LUSK_TEST_DATABASE_NAME = 'lusk_it_contract'
$env:LUSK_TEST_PUBLISH_DSN = 'postgresql://lusk_it_contract_pub@192.168.1.120:5432/lusk_it_contract'
$env:LUSK_TEST_READ_DSN = 'postgresql://lusk_it_contract_read@192.168.1.120:5432/lusk_it_contract'
$env:PYTHONPATH = '.'
$env:PGCONNECT_TIMEOUT = '5'
$env:PGOPTIONS = '-c statement_timeout=45000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=60000'
$env:LUSK_TEST_ALLOW_SCHEMA_CLEANUP = '1'
python -m pytest api/tests/integration/test_littoral_reference_publisher.py -q
```

### AEDAR littoral summary trigger proof (#1043)

The focused, non-retained proof
`api/tests/integration/test_aedar_littoral_summary_trigger.py` clones the
current `api/schema.sql` into its own random `it_littoral_aedar_*` schema and
proves: a complete pre-extension AEDAR generation (zero littoral groups and
counters) still commits; an incomplete littoral generation is rejected with a
named reason; and a complete C/NC generation commits in the SIBLING summary
table with density counters still correct and no C/NC inserted into the density
summary. The migration-045 replay was retired with #1240 (045 is applied live).
It holds the shared mutex for the whole process, verifies both dedicated roles
and the exact `lusk_it_contract` database before any DDL, and drops only its own
schema in `finally`. Without the guarded `LUSK_TEST_*` DSNs it skips.

```powershell
$env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
$env:LUSK_TEST_DATABASE_PREFIX = 'lusk_it_'
$env:LUSK_TEST_DATABASE_NAME = 'lusk_it_contract'
$env:LUSK_TEST_PUBLISH_DSN = 'postgresql://lusk_it_contract_pub@192.168.1.120:5432/lusk_it_contract'
$env:LUSK_TEST_READ_DSN = 'postgresql://lusk_it_contract_read@192.168.1.120:5432/lusk_it_contract'
$env:PYTHONPATH = '.'
$env:PGCONNECT_TIMEOUT = '5'
$env:PGOPTIONS = '-c statement_timeout=45000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=60000'
$env:LUSK_TEST_ALLOW_SCHEMA_CLEANUP = '1'
python -m pytest api/tests/integration/test_aedar_littoral_summary_trigger.py -q
```

### Guarded-loop policy (owner decision 2026-11-26)

Guarded DB tests are not part of the work loop. Only PRs touching R
publishers/adapters/adopt/apply/serving writers, `api/schema.sql`,
`api/migrations/`, or API code that issues SQL run them. Iteration uses at most
the single relevant guarded file when needed; handoff runs one full suite of each
touched layer through the repo runner and produces a receipt. The orchestrator
verifies receipt/head/clean-tree and compares with the same suite on
`origin/main`. No scheduled/nightly guarded runs. The focused commands below are
instructions for eligible proofs, not a standing schedule; the complete rule is
in `AGENTS.md`.

### Volume experiments (local PostgreSQL, #1253)

Volume and performance experiments never run on the Pi's server: `lusk_it_contract`,
`lusk_rehearsal` and the serving `lusk` share one PostgreSQL, and a bulk transaction
there restarted production (2026-12-01, #1219). They run on the owner's PC through
`pipeline/scripts/run-volume.ps1`, the only entry point. Dump restore tests and
rehearsals also run on the PC, never on the Pi: a `pg_restore` into `lusk_rehearsal`
restarted the server again on 2026-12-02 (#1269); see `AGENTS.md`.

The target is hard-coded and no parameter or environment variable can change it:
PostgreSQL 18.1 on `127.0.0.1:5432`, database and role `lusk_it_volume` (not a
superuser; owns the database), password from the default libpq passfile, which the
runner refuses if it holds anything but `lusk_it_*` entries. The NOLOGIN roles
`lusk_reader` and `lusk_publisher` exist on that server so the `api/schema.sql`
grants apply. The script refuses a different target before connecting, then verifies
on the server that `current_database()` and `current_user` are `lusk_it_volume` and
that `inet_server_addr()` is loopback on the expected port. It scrubs
`DATABASE_URL`, `PUBLISH_DATABASE_URL`, `PG*`, `LUSK_TEST_*`,
`LUSK_SCALAR_TEST_*`, `LUSK_PUBLISH_*` and `LUSK_VOLUME_*` before running anything.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/scripts/run-volume.ps1 -SelfCheck
powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/scripts/run-volume.ps1 -Script E:\Temp\opencode\volume-probe\probe.py
powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/scripts/run-volume.ps1 -Script pipeline/scripts/your_experiment.R -ScriptArgs 1000000,town
```

An experiment is a **file, never a command string**: `-Script` must name an
existing `.R` or `.py` file resolved to a full path, living under the repo's
`pipeline/`, the repo's `api/`, or `E:\Temp\opencode\volume-probe\`; any other
extension or location, a missing file, or a reparse point anywhere in the path
is refused before connecting. The runner executes it with the call operator
only (`& Rscript $script @ScriptArgs`, or `& python $script @ScriptArgs`) — it
never builds or evaluates a command string. `-ScriptArgs` is an argument array
(on a `powershell -File` command line pass it comma-separated, as in the example;
from PowerShell pass an array). An `.R` script runs from
`pipeline/` with `RENV_PATHS_LIBRARY` pointing at the main checkout's library,
per `AGENTS.md`; a `.py` script runs from the repository root with
`LUSK_VOLUME_DSN` and `LUSK_VOLUME_SCHEMA` set.

Each run holds `Local\LuskIntegrationContractDb` (timings never overlap another
heavy run), sweeps every leftover `vol_*` schema in `lusk_it_volume` (the lock
guarantees no concurrent run owns one), and builds one fresh `vol_<epoch>_<hex>`
schema from `api/schema.sql` through the guarded install path
(`api/tests/integration/schema_template.py::install_schema`, the same code the
guarded template uses — not a second implementation). The schema is dropped in
a `finally`: there is no `-Keep` and no volume data survives the run.

The schema is the only store: experiments read artefacts read-only in place and keep
intermediates in their schema. The script deletes no file or folder; its only writes
are one small receipt per run under `E:\Temp\opencode\volume-receipts` (kept). It
refuses to start with less than 20 GB free on E:, records
`pg_database_size('lusk_it_volume')` and E: free space at start and end, exits
non-zero (and still drops the schema) if the database exceeds 5 GB after the build or
after the script, and warns if it is more than 200 MB above its start size after
cleanup.

Receipts record the git HEAD, the script path and its SHA-256, the arguments,
start/end, the schema, whether it was dropped, the PostgreSQL version, database
sizes and E: free space. Timings on the PC are relative — same-machine comparisons,
bytes and row counts — not Pi latencies.

### Retired migration rehearsals and the run template (#1240)

Owner rule (2026-12-01): a migration's own tests are retired once that migration
is applied live. Every migration up to and including 049 is applied on `lusk`, so
the guarded rehearsals that rebuilt a pre-049 schema (for example 004-036, 025,
043, 044, 047 and 048) are gone; current behaviour keeps its coverage against
`api/schema.sql`. Migrations not yet applied live (050 onward) keep their tests,
and a rehearsal that also carries a not-yet-live or current check keeps that
check (the #1239 050 additions in the 046/049 and adopt/baseline files are
kept).

Each layer builds the current `api/schema.sql` once per run into a private
`lusk_tpl_<epoch>_<hex>` schema and clones it per test with
`api/tests/integration/schema_clone.sql`. `CREATE DATABASE ... TEMPLATE` is not
usable: the target is the shared `lusk_it_contract` database with its two test
roles, and per-run isolation is a disposable schema. The template is dropped at
session exit (Python session fixture; R exit finalizer), so the runner still
reports `Leftover schemas: none`, and the per-run random `it_*` schemas remain
disposable. Only templates older than 12 hours (embedded creation epoch) are
swept as abandoned; a live template from a concurrent lock-free filtered run is
never dropped.

The clone covers exactly these object kinds: tables (columns, types, NOT NULL,
defaults, identity, generated columns, comments), named CHECK/PRIMARY
KEY/UNIQUE/EXCLUSION constraints, named non-constraint indexes, foreign keys,
functions, triggers, and table/schema/function/sequence grants (non-owner
entries, with grant option). Identity sequences are created per clone and
verified per schema. It does **not** clone data, standalone sequences, views,
materialized views, domains/enums/standalone composites, procedures/aggregates,
foreign tables or partitioned tables. `test_schema_template.py` and
`test-schema-template-db.R` fail loudly if `schema.sql` introduces an object
kind outside that list, compare every cloned object and grant with a fresh
`schema.sql` install, and fail if any cloned definition still points at the
template (`lusk_tpl_*`) or if an identity sequence is not owned by its own
schema.

### Per-resource publication (migration 046 and scalar apply, #1137)

Two focused, non-retained proofs cover ADR-0049 step 2. Both require the exact
documented `lusk_it_contract` DSNs, dedicated roles, private `PGPASSFILE`,
`Local\LuskIntegrationContractDb` mutex, cleanup opt-in and runtime identity
checks; both skip before any connection without the `LUSK_TEST_*` variables.

`test_resource_publication_migration.py` upgrades a populated pre-046 schema,
checks every pre-existing row and both global scalar/comparison markers survive,
verifies the three new relations and their fresh-`schema.sql` parity, replays 046
as a no-op, and proves the receipt is append-only (UPDATE/DELETE refused).

```powershell
python -m pytest api/tests/integration/test_resource_publication_migration.py -q
```

The end-to-end `apply` proof lives with the R code
(`pipeline/tests/testthat/test-apply-scalar-db.R`). It uses the
`LUSK_SCALAR_TEST_*` variables from the R smoke section above plus
`LUSK_SCALAR_TEST_CLEANUP=1`, one random schema and fresh `api/schema.sql`. It
proves applying scalar A leaves every other scalar's facts, descriptors,
provenance and comparison byte-identical; a forced failure mid-apply rolls back
everything (registry and receipts unchanged); applying the previous version
restores A exactly; retirement removes A's rows and leaves a receipt; and a
definition change refuses with zero writes unless confirmed. It never connects
to the serving database `lusk`.

```powershell
$env:TESTTHAT_PARALLEL = 'FALSE'
Rscript -e "testthat::test_local(filter='apply-scalar-db', stop_on_failure=TRUE)"
```

### Declared-profile cascade proof (#1138)

The migration-047 rehearsal was retired with #1240 (047 is applied live); the
per-resource profile comparison contract is covered by `api/schema.sql` and the
template clone. The end-to-end apply proof below remains.

**Retirement boundary (#1141).** The expand-phase coexistence ended with
migration 049: typed readings and the global scalar/profile markers are gone,
and every legacy whole-snapshot publisher refuses a post-049 schema before
reading a dropped marker. Consequently **adopt must complete before 049**, and
per-resource `apply` must not be used on the serving database before the #1143
rollout; no worker applies it to `lusk`.

The end-to-end cascade proof lives with the R code
(`pipeline/tests/testthat/test-apply-profile-db.R`). It uses the
`LUSK_SCALAR_TEST_*` variables plus `LUSK_SCALAR_TEST_CLEANUP=1`, one random
schema and fresh `api/schema.sql` (migrations 046/047 parity). It proves
`apply part_passoires` republishes `part_passoires` and `distribution_dpe` in
one transaction while every other resource stays byte-identical; that the DPE
profile's `required_scalar_version` is rebound to the scalar's RESOURCE version
and the retired global markers remain absent; that a forced failure
while publishing the profile rolls the scalar back; and that applying an
unrelated scalar or a profile with no scalar dependency does not touch the DPE
profile. It never connects to `lusk` and skips without the guarded variables.

```powershell
$env:TESTTHAT_PARALLEL = 'FALSE'
Rscript -e "testthat::test_local(filter='apply-profile-db', stop_on_failure=TRUE)"
```

### Per-resource API readers and database discovery (#1140)

The migration-048 rehearsal was retired with #1240 (048 is applied live). The
current proof is `test_per_resource_publication_http.py`: it clones the current
schema and uses documented SQL fixtures to exercise the real read-role SQL/HTTP
path: scalar and profile reads use their resource versions while old global
markers remain; publishing B does not stale A; retirement disappears from
`/api/resources` and returns typed `503` (including a v2 item outcome); a new
registry descriptor appears without an image change; and a grammar-known
resource with no registry row fails closed rather than being reported unknown.
It holds `Local\LuskIntegrationContractDb`, verifies the exact documented
database/roles before DDL, requires the cleanup opt-in, creates only its own
schema and drops it in `finally`. Without guarded DSNs it skips before any
connection.

```powershell
python -m pytest api/tests/integration/test_per_resource_publication_http.py -q
```

### Owned series, observed collection and AEDAR adapters (#1139)

The companion shape-adapter proof (`pipeline/tests/testthat/test-apply-shapes-db.R`,
#1139) uses the same `LUSK_SCALAR_TEST_*` variables, cleanup opt-in, mutex and
random schema. Each snapshot is scoped to one resource (never a whole table):

- applying one owned series leaves the other series byte-identical, and a
  cross-shape proof seeds scalar, collection and AEDAR first and shows their
  rows and markers byte-identical after applying another series;
- applying one observed collection leaves the other collections byte-identical,
  with the symmetric cross-shape proof against scalar, series and AEDAR;
- AEDAR `apply` passes the deferred `check_aedar_comparison_publication`
  validator both with and without littoral summaries, and leaves seeded scalar,
  series and collection rows byte-identical.

AEDAR reads the live `territory_reference` rows ONCE inside apply's transaction
(shared with the series and collection adapters) and validates dense territory ×
TYPEQU coverage with them; its comparison facts come from the artefact. Without
the opt-in the module skips before any connection.

```powershell
$env:TESTTHAT_PARALLEL = 'FALSE'
Rscript -e "testthat::test_local(filter='apply-shapes-db', stop_on_failure=TRUE)"
```

### Registry adoption (#1142)

`pipeline/tests/testthat/test-adopt-db.R` is the guarded, non-retained adoption
proof. It uses the same `LUSK_SCALAR_TEST_*` variables, exact
`lusk_it_contract` target and publisher role, private `PGPASSFILE`, cleanup
opt-in and runtime identity checks as the shape proofs. It skips before any connection without
that configuration and drops only its own random `it_adopt_*` schema.

The fixture calls the normal `publish_retained_backend_snapshot(atomic=TRUE,
companion_profiles=TRUE)` entry point for territory reference, scalar and declared
profiles (including a DPE-like `comparison_scalar` binding). Owned series use
`publish_owned_series_projection`, period-detail and anchored collections use
`publish_observed_collection`, and AEDAR uses `publish_aedar_aggregates` plus
`publish_aedar_comparisons`. No typed-reading owner or expected serving row
participates. The proof adopts all eight retained resources,
requires the whole-schema data digest to stay byte-identical apart from
registry/receipt/descriptor rows, asserts one version-bound discovery descriptor per
resource, refuses one altered live row in each shape with zero writes and the
resource/table named, checks `plan` reports every resource unchanged, and forces a
receipt failure to prove transaction rollback.

```powershell
$env:TESTTHAT_PARALLEL = 'FALSE'
Rscript -e "testthat::test_local(filter='adopt-db', stop_on_failure=TRUE)"
```

The default-suite persisted-row comparison/orchestration contracts live in
`test-adoption.R`. The real-writer proof is the guarded DB tier above, not an
artefact-vs-itself comparison. A skip is not a guarded pass. Under the owner
policy in `AGENTS.md`, only DB-touching PRs run guarded tests: at most one focused
file while iterating, then one full touched-layer suite at handoff through the
repo runner with a receipt. The orchestrator verifies that receipt against the
PR head and clean tree and compares the same suite with `origin/main`; there are
no scheduled/nightly guarded runs.

### The Cellule store, tracer bullet on `densite` (#1216, ADR-0050)

Two guarded proofs, both non-retained and disposable:

- `pipeline/tests/testthat/test-apply-cellules-db.R` (run with
  `filter='apply-cellules-db'` and the `LUSK_SCALAR_TEST_*` configuration) builds
  one `densite` artefact, applies it, and compares the Cellule store fact for
  fact with the shape's own row builder: facts, per-Cellule provenance, group
  statistics, territory positions, lineage and descriptor. It also proves the
  store keeps only the live version, that retirement empties it with a receipt,
  that `--to-legacy` returns the same version to the shape's own row sets with no
  Cellule left and refuses an already-legacy resource with `deja_legacy`, and that
  the schema refuses an undeclared Cellule, a value without « mesurée », a status
  outside the closed set and a Cellule without a source vintage.
- `api/tests/integration/test_cellule_store_http.py` creates one guarded schema and
  lets `pipeline/scripts/cellule-store-guarded-postgres.R` run the pipeline's own
  `apply` one step per invocation (`prepare` → `--to-cellules` → `--to-legacy`,
  #1241). It flips `resource_publication.storage` and requires byte-identical API
  answers for every intent and level the read-only sweep uses (facts at four
  levels, fixed and selected comparisons, batch, catalogue); then it proves the
  ROUND TRIP: after `--to-legacy` the registry is back on `legacy`, no Cellule row
  survives, the shape's tables hold the artefact's own facts again (the abandoned
  rows are made stale first, so a silent no-op cannot pass) and every answer is
  byte-identical to the pre-switch state. The R child needs `Rscript` on `PATH`
  and inherits `PGPASSFILE`; it connects with the same publish DSN the Python test
  uses.
  The same schema publishes three resources (#1222): `densite`, plus the scalar
  `part_passoires` and the declared profile `distribution_dpe` that compares
  through it. One test proves the cross-resource read: with only the scalar moved,
  the profile's facts, fixed comparison and dynamic comparison must answer
  byte-identically to the pre-switch state **after** the scalar's abandoned shape
  rows (facts, descriptor facet and provenance) are made stale, and again after
  `--to-legacy` rewrites them. `prix_m2`'s scalar facet is bound to the registry
  too (unit-tested in `api/tests/test_cellule_store.py`) but cannot be exercised
  here until its dual read identity has one stored resource (T4, #1232).

```powershell
$env:LUSK_TEST_ALLOW_SCHEMA_CLEANUP = '1'
python -m pytest api/tests/integration/test_cellule_store_http.py -q
```

Neither proof switches a real database: the live switch-over is #1217.

### Native bridge captures (#857, #1252)

Three modules write the public answers the app's bridge specs replay:
`test_native_scalar_bridge_capture.py` (six scenarios), `test_native_series_family_capture.py`
(four families) and `test_native_series_page_boundary.py`. Each posts exactly the request the
app sends (`contract: semantic-read-batch-v2` and the request-correlated ids
`semantic-<index>-<resource>`), so every artefact is the real API answer and the specs replay it
verbatim: no v1 → v2 conversion and no body the API did not produce.

- `native-scalar-<scenario>-api.json` and `native-state-calendar-boundary.json` are tracked under
  `app/src/__tests__/fixtures/`. Regenerate them by running the modules through the guarded
  runner with `PYTEST_ADDOPTS=--basetemp=<directory outside the repository, forward slashes>`
  and copying the written files unchanged (never edit a captured body by hand).
- The family captures are not tracked: `npm --prefix app run verify:series-native-bridge --
  <external-output-directory>` produces fresh ones and runs `native-series-semantic-bridge.spec.ts`
  against them.

## Current retained model and migration selectors

Migration 036 and 039 rehearsals were retired with #1240 (both applied live);
the comparison-base and legacy-retirement contracts are covered by the current
`api/schema.sql` and its template clone. Migration 037 is applied and exercised
by the exhaustive AEDAR publisher-to-HTTP proof; it has no standalone fast
selector. Migration 046 and 049 rehearsals remain because #1239 extended them
with migration-050 parity; 050 is not applied live, so its tests stay. Do not
confuse these current selectors with the historical migration 009 procedure
retained in [`migrations/README.md`](../../migrations/README.md).

```powershell
# From repository root; use the guarded DSNs above.
# 046/049 rehearsals also prove migration-050 parity (050 is not live yet).
python -m pytest api/tests/integration/test_resource_publication_migration.py -q
python -m pytest api/tests/integration/test_typed_reading_retirement_migration.py -q
python -m pytest api/tests/integration/test_schema_template.py -q

# Migration 037 is part of this comprehensive AEDAR proof (about 8 minutes).
# Do not run it as part of quick harness iteration.
python -m pytest api/tests/integration/test_aedar_publisher_http.py -k test_aedar_r_publication_is_read_through_bounded_http -q

# Ordinary API suite is not DB proof; report its guarded skips separately.
python -m pytest api/tests -q

# From pipeline/; focused default files while iterating, then ONE budget run at handoff.
$env:TESTTHAT_PARALLEL = 'FALSE'
Rscript -e "testthat::test_local(filter='publish-series|scoped-publication-plan', stop_on_failure=TRUE)"
Rscript scripts/verify-r-suite-budget.R --csv-prefix=<path-outside-repo>/r-serial
```

The AEDAR semantic phase also writes sanitized public `read-batch` responses
(focal/reference summaries, fixed comparison evidence including ranks, and one
typed fact) under `E:\Temp\opencode`, then invokes the focused mounted Vue route
test with that artifact. The capture posts exactly the request the app sends
(`contract: semantic-read-batch-v2` and the shared request-correlated ids), so
the artifact is the real public API answer and the spec replays it verbatim —
never a converted body the API did not produce. The route replays captured
fixture responses through
the real app clients while an independent typed-detail request returns 503;
the test checks the summary remains visible and the typed consumer accepts its
captured response when retried directly. This is synthetic guarded fixture
replay, not a production-browser benchmark. The Vitest child receives only the
artifact path, not PostgreSQL environment or credentials.

The current retained publisher proofs are the guarded R files described above,
each using a bounded fixture and a guarded random schema. The ordinary suite and
focused R test counts do not substitute for those publisher-to-database proofs.
Do not run the full AEDAR proof while iterating on unrelated harnesses; cite its
pinned run and duration when reporting acceptance.

The separate AEDAR summary-storage/read-path benchmark is strictly read-only;
it requires an explicitly selected current-compatible retained schema and the
current API marker gate (including migration-042 metadata) to pass before adapter
timing. It uses the dedicated read role, does not run the publisher, and measures
adapter preparation rather than HTTP endpoint latency. It has no default schema;
the historical fixture referenced by its old receipt was deleted. See
[`docs/aedar-territory-summary-benchmark.md`](../../../docs/aedar-territory-summary-benchmark.md)
and `benchmark_aedar_summary_reads.py` for the bounded workload and external
receipt format.
