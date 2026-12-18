# Opt-in API v2 PostgreSQL integration proof

The only Python integration test left is the tier-B exact round trip
`test_v2_roundtrip.py` (file → R `publish` → API v2). It targets the owner's PC
local PostgreSQL only, never the Pi: host must be `127.0.0.1`/`localhost` and
the database must match `^lusk_it_` (default `lusk_it_v2`). The v1 guarded
suite, its fixtures/template clone and its passfile setup were removed with
API v1 (#1367).

## Running the v2 tier-B proof

With the default test passfile only (`%APPDATA%\PostgreSQL\pgpass.conf`,
`lusk_it_*` entries; leave `PGPASSFILE` unset):

```powershell
$env:LUSK_V2_TEST_DB = "1"
python -m pytest api/tests/integration/test_v2_roundtrip.py -m integration -q
```

Configuration (defaults suit the local test target):

| Env | Default |
|---|---|
| `LUSK_V2_HOST` | `127.0.0.1` |
| `LUSK_V2_PORT` | `5432` |
| `LUSK_V2_DB` | `lusk_it_v2` |
| `LUSK_V2_USER` | `lusk_it_v2` |
| `LUSK_V2_SCHEMA` | set by the test (`v2t_py_<rand>`) |

The gate runs before any connection: without `LUSK_V2_TEST_DB=1` every test
skips instantly. With the flag set it refuses a `PGPASSFILE` naming
`pgpass-prod.conf`, scrubs any other `PGPASSFILE` from the process so libpq
falls back to the default test passfile, and refuses a non-local host or a
database outside `lusk_it_*`.

The module fixture builds Forme commune files with the real R writer
(`v2_fixture_formes.R`), installs the v2 schema and fixture reference in a
disposable `v2t_py_<rand>` schema, publishes through
`Rscript scripts/publication_v2.R publish <id>`, and asserts catalogue,
targets and values slot for slot over HTTP. Its teardown drops that schema and
asserts its absence. The module holds the shared Windows mutex
`Local\LuskIntegrationContractDb` for setup, tests and cleanup; the integration
conftest refuses any `psycopg.connect` outside it.

Worktree renv note: the R subprocesses run from the worktree's `pipeline/`, so
the test passes `RENV_PATHS_LIBRARY` (and `R_LIBS_USER`) pointing at the main
checkout's shared library (`pipeline-fc1859c3` per `AGENTS.md`), respecting a
caller-provided `RENV_PATHS_LIBRARY`. Never run any `renv::` function from a
worktree.

## Volume experiments

Volume experiments still go through `pipeline/scripts/run-volume.ps1` on the
local `lusk_it_volume` database. Its helper `volume-schema.py` creates one
`vol_<epoch>_<hex>` schema and installs `v2-schema.sql` through its one applier
(`Rscript scripts/publication_v2.R install-schema`); see the script header for
the target guard, passfile rule and receipt format.
