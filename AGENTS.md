# Lusk — Agent notes

## Agent skills

### Issue tracker

Issues and PRDs live as GitHub issues on `CalumRob/lusk`, managed via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Issues move through the five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: `CONTEXT.md` at the repo root, ADRs in `docs/adr/`. See `docs/agents/domain.md`.

### PostgreSQL integration tests

v2's database tests run on the owner's PC's local PostgreSQL, never on the Pi; see
« Publication rebuild » below. API v1 and its guarded suite were removed with the v1 drop
(#1367); `api/tests/integration/README.md` now covers only the opt-in tier-B proof
`test_v2_roundtrip.py`.

Before running database-backed API tests, read `api/tests/integration/README.md` for the
local test target (`lusk_it_v2`) and passfile setup. Never point tests at the serving
database `lusk_v2` or copy credentials into the repository.

**No volume runs on the Pi's PostgreSQL (owner, 2026-12-01).** The serving `lusk_v2` and
any other database live in ONE PostgreSQL server: a crash in any database restarts all of
them, production included (a 1.47 M-row single-transaction test did exactly that on
2026-12-01). Agents never load a full real artefact, run a volume or performance
experiment, or open a bulk transaction there. Volume measurements run on a PostgreSQL off
the Pi (e.g. a local one on the owner's PC), with the owner's go, through the one supported
entry point: `pipeline/scripts/run-volume.ps1` (`-SelfCheck`, or `-Script <a .R/.py file under pipeline/, api/ or
E:\Temp\opencode\volume-probe\> [-ScriptArgs ...]` — an experiment is a file, never a command string). It
is hard-wired to the local `lusk_it_volume` database, one `vol_*` schema dropped in a `finally`, and
it deletes no files; receipts go to `E:\Temp\opencode\volume-receipts`.

**Nothing heavy on the Pi at all, owner operations included (owner, 2026-12-02, #1269).** The Pi has
3.8 GB of RAM shared with ~15 containers. On 2026-12-02 a `pg_restore` of the live dump into a
rehearsal database made the shared server restart every process and cut production for ~3.5 min.
Dump restore tests and rehearsals (restore, rehearsals, before/after sweeps and body diffs)
therefore run on the owner's PC's local PostgreSQL 18: copy the dump to the PC, restore it into
a local `lusk_it_*` database (e.g. `lusk_it_backup_check`, via
`scripts/backup-live.ps1 -RestoreTest`), and point the local APIs at it. Only what the live run
strictly needs touches the Pi: `pg_dump` (a read, streamed to the PC by `scripts/backup-live.ps1`),
the publication itself, the API rebuild, and one health sweep with `--concurrency 1`. No
`pg_restore`, no rehearsal database and no comparison sweeps run on the Pi.

**Backups.** `scripts/backup-live.ps1` backs up `lusk_v2` through the Pi's forced `pg_dump`
command (the Pi's `authorized_keys` forced command names `-d lusk_v2`; owner-run change); the
restore test runs on the PC into `lusk_it_backup_check`, never on the Pi.

**Two passfiles on the owner's PC (since 2026-11-25).** The libpq default
`%APPDATA%\PostgreSQL\pgpass.conf` holds **only** test entries (`lusk_it_*`: the local
`lusk_it_v2` and `lusk_it_volume` roles on `127.0.0.1`), so a connection that forgets to set
`PGPASSFILE`, or names the wrong database, can never authenticate to `lusk_v2`. The serving
credential(s) for `lusk_v2` only live alone in `%APPDATA%\PostgreSQL\pgpass-prod.conf` (the v1
`lusk:lusk_publisher` line may remain in it: it is inert since database `lusk` and role
`lusk_publisher` were dropped on 2026-12-18; the serving credential in use is `lusk_v2`'s). Only the owner points
`PGPASSFILE` at it, process-scoped, in the window doing owner-only work (publication, Pi
operations). Agents never set `PGPASSFILE` to `pgpass-prod.conf`, never read it, and never add a
`lusk_v2` line to the default file. Never persist `PGPASSFILE` as a user or machine variable.
On the server the test roles have no `CONNECT` on `lusk_v2`. Details:
`api/tests/integration/README.md`.

### Orchestrator duties before merging a worker PR — Pocock orchestrator only, NOT workers

Workers cannot run everything a merge needs. Before merging, the orchestrator (the session that
dispatches and reviews) does what the worker could not:

1. **Slow tier.** `pipeline/slow-tests/` is outside the default suite and nobody else runs it. From
   `pipeline/`, run `Rscript scripts/run-slow-tests.R --for <files changed by the PR…>` (all slow tests
   when `--for` is omitted); each slow-test header declares its subject files. Also run the whole tier at
   every periodic cold-build audit and before an E release (ADR-0049 decision 4).
2. **DB-touching PRs (v2) — owner policy.** DB-backed tests are NOT part of the work loop.
   A PR runs them only if it touches database-facing code: R publishers/readers,
   `pipeline/inst/extdata/v2-schema.sql`, or API code that issues SQL (`api/v2_reads.py`).
   Other PRs (app UI, docs, pure pipeline computation, non-DB tests) run none.
   - While iterating on a DB-touching PR: at most the single DB-tier test covering the code
     being changed, only when needed.
   - At handoff of a DB-touching PR: ONE full run of the DB suite of each touched layer,
     producing the receipt:
     - R tier-2: `pipeline/tests/testthat/test-publication-v2-db.R` with `LUSK_V2_TEST_DB=1`
       on local `lusk_it_v2`, never the Pi (see « Publication rebuild »);
     - Python: `python -m pytest api/tests/integration/test_v2_roundtrip.py -m integration`
       with `LUSK_V2_TEST_DB=1` on local `lusk_it_v2`.
   - Orchestrator before merge: verify the receipt against the PR head + clean tree, and
     compare with a baseline of the same suite on `origin/main` (rerun the baseline only when
     main changed in DB-facing files since the last baseline); any test green on main and red
     on the PR blocks the merge. Rerun the PR suite only when in doubt.
   The Python tier-B test uses the default test passfile only (`%APPDATA%\PostgreSQL\pgpass.conf`,
   `lusk_it_*` entries; leave `PGPASSFILE` unset) — its gate refuses `pgpass-prod.conf`.
   `heavy-test-lock.*` stays for the slow, budget and volume runners.
3. **Two-axis review** (Standards + Spec, `code-review` skill) on every PR; the owner's standing rule is
   no two implementations of the same operation — check new code against existing writers/readers.
   When a review requires fixes, the fixes are re-reviewed on both axes; merge only when every review
   is clean (owner, 2026-12-27).
4. **Concurrent PRs** touching the same shared structures (`pipeline/inst/extdata/v2-schema.sql`): merge one, make the other rebase.
5. Edit GitHub issue bodies through UTF-8 files (`--body-file`) written by a UTF-8-safe tool; piping
   `gh` output through Windows PowerShell 5 corrupts accents and dashes.

### UI/UX workflow (impeccable + intent) — READ BEFORE ANY UI WORK ON `app/`

`.opencode/skills/` holds **impeccable** (design craft + a deterministic anti-slop detector) and five
**intent** skills (`intent`, `include`, `fortify`, `articulate`, `evaluate`). They are deliberately
UNTRACKED — the whitelist `.gitignore` keeps them out of the repo; never commit them. Refresh via
`npx impeccable install --providers=opencode --scope=project`, and selective copy from `ghaida/intent`.

Layers, cheapest first:

1. **Always-on, zero tokens.** `npm --prefix app run verify:detector` (~1 s warm), which pins
   `npx --yes impeccable@4.9.2 detect app/src`. Clean means the command exits 0 and prints only its
   scan header (no finding count line); any finding prints `N anti-patterns found.` and exits
   non-zero, which blocks. Pinning matters: `4.10.0` prints the same header and also exits 0, but it
   retired the `[side-tab]` regex rule, so only the version pin guarantees the right engine ran.
   Workers get this as a dispatch-brief line; reviewers run it scoped to the diff. It parses `.vue`
   SFCs natively.
2. **Design standards + review.** Root `DESIGN.md` is the single source of truth for visual
   decisions; `/code-review`'s Standards axis cites it plus detector findings. `code-review` runs on
   EVERY UI-touching merge — orchestrator's job during wave review, not ad hoc.
   **`DESIGN.md` is human-owned:** never let `/impeccable init` or `/impeccable document` write over
   it. Pre-campaign backup: `E:\Temp\opencode\lusk-DESIGN-v1-backup.md`.
3. **Expensive craft passes.** Orchestrator session ONLY — never workers, no standing agent. One
   scoped `/impeccable critique <surface>` when an issue ships a genuinely NEW screen/tab/surface;
   otherwise on demand only.
4. **Visual gate before merge (any ticket that creates or changes a visible surface).** The detector
   scans *source*, not what renders. The orchestrator screenshots the surface at **desktop and phone**
   widths and compares it with the reference named in the issue's acceptance criteria before merge —
   e.g. the Atelier against the production Mobilité cahier
   (`/territoire/commune/35238?theme=mobilite`), not against an ordinary fiche. A structural test or a
   green detector is not evidence that the rendered page matches the reference; the recorded
   before/after receipts are. For a ticket that must leave a surface pixel-identical, capture both
   before and after against the same fixture and report any difference that cannot be justified.
   **Owner live check (owner, 2026-12-03).** Territory pages, `/carte` and the **Atelier** are merged
   only after the owner has used the change live (a dev server on the PR branch). Screenshots are the
   orchestrator's pre-check, not a sign-off: an Atelier PR whose screenshots looked right was merged
   with clumsy interactions and developer vocabulary in reader-facing text.

Intent usage policy — *enforce-in-docs, method-as-skills*: intent skills are invoked at milestones
by the orchestrator, never standing. `fortify` = edge-state inventory → issue generator;
`include` = accessibility / RGAA; `articulate` = UX copy; `evaluate` = reserved for the
DESIGN.md v2 audit (#511). Mechanically checkable rules get vendored into repo docs so code-review
can cite them; method depth stays in the skills. No intent personas/subagents.

**Known baseline:** 0 detector findings on current code (#1557 deleted the last two,
`.carte-figure--accent-fort/faible` in `base.css`). **Reproduce with
`npm --prefix app run verify:detector`** (pinned `npx --yes impeccable@4.9.2 detect app/src`): clean
means exit 0 with only the scan header (no finding count line); any finding prints
`N anti-patterns found.` and exits non-zero. The `4.9.x` line (4.9.0/4.9.1/4.9.2) enforces the rule;
`4.10.0` prints the same header and also exits 0 but retired the `[side-tab]` regex rule, so the
version pin — not the output — is what proves the right engine ran. The default engine pass scans
`.css`/`.mjs`/`.ts`/`.vue` with regex rules only (rendered/element rules are not exercised by that
pass).

### Atelier figures — adding a mark

Read `app/src/cahier/figure/README.md` (« Ajouter une marque ») first: one folder per mark, one
facet per registry, one dialog panel. `app/src/__tests__/cahier-figure-facettes-marque.spec.ts` and
`app/src/__tests__/cahier-figure-panneaux-1556.spec.ts` enforce it.

### Publication rebuild (ADR-0053, owner decision 2026-12-09) — READ BEFORE ANY DATA/API WORK

Publication is v2 only. **Old code is a question, never a constraint:** do not adapt, polish
or extend v1 to make new work fit; the v1 R publication code is deleted (#1354, tag
`v1-publication-final` for an emergency checkout) and API v1, its tests and its guarded-test
infrastructure were deleted (#1367). If a v1 artefact seems to require something, stop and ask.

**v1 drop, done live by the owner on 2026-12-18 (#1367):** the v1 API container is removed;
the Pi's nginx config (`/srv/lusk/nginx.conf`, an untracked host file mounted as
`conf.d/default.conf`) no longer has `/api` and `/api/` (only `/api/v2/`); databases `lusk`
and `lusk_it_contract` were dropped (`lusk_rehearsal` did not exist); roles `lusk_reader`,
`lusk_publisher`, `lusk_it_contract_read`, `lusk_it_contract_pub` were dropped. Remaining on
the Pi: `lusk_v2` (owner `lusk_v2_publisher`), roles `lusk_v2_publisher`, `lusk_v2_reader`,
`postgres`; health check 200 on `/api/v2/catalogue` and `/`. The final v1 backup is kept on
the owner's PC at `E:\Backups\lusk\lusk-20261207-1733.dump`. The v1 `lusk:lusk_publisher` line
may remain in `pgpass-prod.conf` (owner-only file — never read it): it is inert since `lusk` and
role `lusk_publisher` were dropped, and the serving credential in use is `lusk_v2`'s.

**Adding a source, resource or indicator:** follow [`docs/adding-a-resource.md`](docs/adding-a-resource.md) — the v2 path step by step, with the file to touch and the test that catches a mistake at each step.

- **v1** (the five shapes, Blocs, artefacts, plan/apply/adopt) is gone: its R publication code
  (#1354), its API, tests and database `lusk` (#1367). No new work targets v1.
- **v2:** database `lusk_v2`. Producers write one **Forme commune** file per resource
  (Composantes or a value, a Statut de Cellule, source + vintage + observation date per target
  and coordinate; a descriptor of facts only). `publish <resource>` replaces that resource in
  one transaction. One row per (resource, coordinate, Ensemble de cibles), arrays aligned to
  the one **Référence territoriale vivante**. No shapes, no per-shape branch anywhere.
- **No producer computes a comparison.** Group statistics (Moyenne poolée, else Moyenne des
  valeurs) and ranks are computed by the app, by ONE law shared with the Atelier.
- **API v2:** three cacheable `GET` routes (`catalogue`, `targets/{set}`, `values/{resource}`).
- **Proof:** the exact producer → v2 round trip and the law's own tests are the gates; a v1/v2
  fact comparison is a report the owner signs off — v1 is not an authority.
- **Tests, prototypes and rehearsals for v2 run on the owner's PC's local PostgreSQL,** never on
  the Pi. Only live publishing touches the Pi; AEDAR's publication may be a heavy operation
  there (owner exception), in one transaction unless a measurement proves otherwise.
- **v2 test tiers (#1356 PR2).** Default suite: no DB — writer/reader validation and tampered-file
  refusals, plus the pure (no-connection) publication tests (PG array-literal formatting,
  canonical-descriptor equality, schema-name validation); the DB-tier refusals (live reference,
  target-set and status-dictionary mismatches, fast-path condition, transactional rollback,
  concurrent-publish serialization) live only in the tier-2 file, which skips instantly there.
  Opt-in local tier: `LUSK_V2_TEST_DB=1` runs `pipeline/tests/testthat/test-publication-v2-db.R`
  against the owner's PC local PostgreSQL database `lusk_it_v2` (host `127.0.0.1`/`localhost`
  and a `lusk_it_*` database are hard requirements, refused otherwise; per-test `v2t_*` schemas
  are dropped and their absence asserted). The code never sets `PGPASSFILE`: libpq uses the
  owner's default test passfile (`%APPDATA%\PostgreSQL\pgpass.conf`, local `lusk_it_*` entries
  only); agents never point `PGPASSFILE` at `pgpass-prod.conf`. Real-size proofs go through
  `pipeline/scripts/run-volume.ps1` (AEDAR).

### General implementation rule — derive facts from contracts; own presentation in the app

- Stable presentation/editorial choices belong in the appropriate shared app content/config layer:
  headings, explanatory copy, display labels, page/subgroup organisation, and figure presentation.
  Ordinary wording or organisation changes do not require R publication, generated presentation
  metadata, hashes/global release versions, or a new metadata API/framework. Keep these choices out
  of scattered renderer literals and do not duplicate factual semantics in them.
- Do not hardcode domain facts or derived policy: numeric values, units/scales, actual axis domains or
  order, eligibility/facets/direction, status, provenance, source observation dates, or territory
  identities and relationships. Bind app-owned content to the actual producer/API identities and
  consume those facts and semantics from their source of truth.
- Before adding a domain-looking literal, identify whether it is stable app presentation or a fact
  owned upstream, and put it in that owner's layer. Add or update a contract test proving factual
  consumers use the source contract rather than silently duplicating it.
- **Computed in the app (ADR-0053):** group statistics (Moyenne poolée for a composable
  Indicateur, else Moyenne des valeurs) and ranks are computed in the browser from published
  Composantes / values, by ONE law (tested alone on hand-computed cases) shared by fiches, map and
  Atelier. The app never recomputes a published fact itself (a value, a status, a provenance).
  Direction ("higher is better") is app presentation.
- **The Atelier (`/atelier`, ADR-0046):** reader-written **Formules**, population filters and value
  filters are evaluated in the browser over published Cellules. A Formule is the reader's
  computation (labelled by its expression, marked computed, no direction/rank, missing ⇒ not
  plotted and counted, never zero), not a published fact, and is never fed back into fiche or map
  readings.

### Theme acquisition contract

**Thèmes are retired as a product concept (owner, 2026-12-29; ADR-0060):** territory pages become a
**Page de territoire**, a grid of published Modèles. Nothing replaces Thèmes; no new theme work.
The contract below only keeps the legacy fiche code consistent while it is still served.

- Every added indicator or theme ships through the registered theme-acquisition path (or an owner-owned acquisition path such as the Mobilité prototype E flow).
- Since #868 the API path is the ONLY mode: `VITE_THEME_ACQUISITION_API='0'` and its callers are retired; rollback is previous-release/manual recovery, not a second numerical browser runtime.
- Keep the acquisition registry complete against `THEMES_CANONIQUES`; its contract test must fail when a canonical theme is omitted.
- Domain vocabulary and owner decisions for this mode live in `CONTEXT.md` — « Acquisition par thème » (anciennement « Acquisition paresseuse par thème »).

### App tests (`app/`) — how to run them

- `npm test` = `vitest run`, the **only automated suite**: happy-dom only, **no browser anywhere in it**,
  and no Playwright/Chromium import reachable. Config lives in `app/vitest.config.ts` (never in
  `vite.config.ts`).
- Type check = `npm --prefix app run typecheck` (`vue-tsc --noEmit -p tsconfig.app.json`). Plain `npx vue-tsc --noEmit` checks nothing (solution `tsconfig.json` has `"files": []`).
- During iteration run filtered: `npx vitest run <file-or-regex>`. Run the full `npm test` **once,
  before handoff** — not after every edit.
- Browser-level PDF/layout verification lives only in the `app/scripts/verify-*.mjs` acceptance scripts,
  notably `verify:cahier-pdf-production`, `verify:cahier-pdf-browser`, `verify:mobile-cahier-overflow`
  and `verify:rank-circles`. Run one from the repository root with, for example,
  `npm --prefix app run verify:cahier-pdf-browser`; `CAHIER_PDF_CHROMIUM`, `CAHIER_PDF_PORT` and
  `CAHIER_PDF_EVIDENCE_DIR` configure that script. The orchestrator runs the relevant scripts when a
  ticket touches the Cahier PDF composer / native paint / DOM painter; the UI/UX visual gate above
  still applies.
- `npm ci` first on a fresh checkout/worktree (missing `jspdf` / `pdfjs-dist` breaks module loading).
  `node_modules` must be a real directory per checkout — never a junction to another checkout.

### R / renv in worktrees (pipeline) — READ BEFORE RUNNING ANY R

**Load-order rule (owner, 2026-12-14, #1424 S7).** `pipeline/R` top-level code defines
functions and self-contained literal constants only; anything derived at load time from an
object defined in another file is a function computed at call time (precedent:
`sources_registre()`). File loading is alphabetical and must never matter — no `Collate:`
field, no roxygen `@include`. Enforced by `pipeline/tests/testthat/test-ordre-chargement.R`,
which sources every `pipeline/R` file alone into a fresh environment and fails naming the
file and symbol on a direct top-level reference to another file's object. Known blind
spots (probed in review #1439): an `exists()`-guarded fallback, a `tryCatch`-swallowed
fallback, and `get(envir = asNamespace(...))` reaching into the already-loaded namespace
evade that test — deliberately guarded forms, absent from top-level code today and never
to be written at load time.

The R pipeline (`pipeline/`) uses renv, which stores each project's package library at
`%LOCALAPPDATA%\R\cache\R\renv\library\pipeline-<hash>\...`, keyed by a hash of the project
directory path. A **git worktree is a different path → a different hash → an EMPTY renv library**
(only the tracked `renv/activate.R` + `renv.lock` + `.Rprofile` come with the checkout; the
library itself never does). On R startup renv then prints "None of the packages recorded in the
lockfile are currently installed. Use renv::restore()...". **This is a trap.**

**A worktree uses the main checkout's library — no copy (owner decision 2026-12-01).** Every R
command run from a worktree's `pipeline/` sets, in the same command and for that process only:

```powershell
$env:RENV_PATHS_LIBRARY = Join-Path $env:LOCALAPPDATA 'R\cache\R\renv\library\pipeline-fc1859c3'
```

renv then resolves the project library to the main checkout's (`E:\Lusk\pipeline` →
`pipeline-fc1859c3`). The opt-in tier-B Python test (`test_v2_roundtrip.py`), which spawns the R
publisher, also needs `R_LIBS_USER` set to that library's `windows\R-4.4\x86_64-w64-mingw32` subfolder. Setting these variables is the only
contact with the renv cache allowed: the library is shared, so it is **read-only** from a worktree
(nothing installs, updates or removes packages there). Never persist either variable as a user or
machine variable. One exception: a branch that changes `renv.lock` needs its own library — the
orchestrator copies one (procedure at the end of this section).

**Workers and reviewers never read, list or write the renv cache (`%LOCALAPPDATA%\R\cache\...`) or anything else under the owner's user profile** (owner has denied such access repeatedly). The only allowed environment check is, from the worktree's `pipeline/` with `RENV_PATHS_LIBRARY` set as above, `Rscript -e "cat(basename(dirname(dirname(dirname(.libPaths()[1])))), requireNamespace('dplyr'), requireNamespace('testthat'), requireNamespace('pkgload'))"` → `pipeline-fc1859c3 TRUE TRUE TRUE`; the startup notice "The project is out-of-sync" is normal. If the check fails, STOP and report to the orchestrator.

**NEVER run `renv::restore()`, `renv::install()`, `source('renv/activate.R')`, or any `renv::` function from a worktree.** It re-triggers bootstrap/restore against the shared cache, wipes/truncates the worktree library mid-copy, breaks the environment, and can disturb the main checkout's working renv. If a command seems to need renv, STOP and report to the orchestrator instead.

The environment is already live: R's startup `.Rprofile` auto-activates renv, and the packages
resolve from the main checkout's library (via `RENV_PATHS_LIBRARY`) + the user library. Run R
commands from `pipeline/` (never activate renv yourself); the runners below inherit the variable. Keep three verification loops distinct:

```
# During iteration: only the affected default (or opt-in tier-2) test files (the value is a regex).
# Filtered runs stay lock-free; do not run the whole default suite each round.
Rscript -e "testthat::test_local(filter = 'distribution-acces-batiments|modeles-lecture', stop_on_failure = TRUE)"

# Handoff: this ONE run replaces a separate plain test_local(). It reports every
# failed/erroring test (file, test, first message line), exits non-zero, and checks
# the serial budget: no test > 5 s and no file > 15 s unless listed with a reason.
Rscript scripts/verify-r-suite-budget.R --csv-prefix=<path-outside-repo>/r-serial

# Guarded R tests are gone with the v1 R publication code (#1354) : the runner
# and its receipt tooling were deleted; the heavy-run lock stays for the slow,
# budget and volume runners.

# Workers do not run the slow tier unless the dispatch explicitly requires it.
# The orchestrator owns the normal pre-merge slow-tier gate and receipt verification:
Rscript scripts/run-slow-tests.R --for pipeline/R/example.R tests/testthat/example.R
# Reuse an existing timing CSV pair without rerunning the default suite:
Rscript scripts/verify-r-suite-budget.R --from-csv-prefix=<path-outside-repo>/r-serial
```

The full default/budget run and the slow tier share one machine-wide heavy-run lock:
`Local\LuskIntegrationContractDb` on Windows, `/tmp/lusk-integration-contract-db.lock` on the Pi.
They wait rather than overlap; a contending invocation prints that it is waiting. Filtered iteration
runs deliberately stay lock-free. Timing evidence is taken with no other heavy run on the machine.

Whole-payload, committed-artefact and execution-only fixture contracts also live in `pipeline/slow-tests/`,
each with the contract it protects; keep default tests on small fixtures and run `scripts/verify-r-suite-budget.R`
for the serial 5 s/test and 15 s/file guard (reasoned exceptions are listed in that script).
`pipeline/slow-tests/` is run by the ORCHESTRATOR before merging any PR that touches a declared subject file and at every periodic cold-build audit / E release (ADR-0049 decision 4).
Use `Rscript scripts/run-slow-tests.R --for <changed files...>` (all slow tests when `--for` is omitted); every slow-test header declares its subject files.

This audit is separate from the real-data verification locks: those remain input-driven `verif_*`
targets in `_targets.R` and need no environment-variable opt-in (issue #342). Do not reintroduce
`LUSK_RUN_REAL` for those checks.

**Only for a branch that changes `renv.lock`** (orchestrator only), give the worktree its own
library by copying the main checkout's library into the worktree's hashed library — never by
restoring — then run that worktree WITHOUT `RENV_PATHS_LIBRARY`. Each copy is ~330 MB on C:; the
owner deletes it after merge.

```powershell
# find each side's hash by running Rscript there and reading .libPaths()[1]
# main checkout (E:\Lusk\pipeline)  -> e.g. pipeline-fc1859c3  (57 packages incl. testthat + pkgload)
# worktree (E:\Temp\...\issue-N\pipeline) -> e.g. pipeline-1ae02460
$src = "C:\Users\calum\AppData\Local\R\cache\R\renv\library\pipeline-<MAIN-HASH>\windows\R-4.4\x86_64-w64-mingw32"
$dst = "C:\Users\calum\AppData\Local\R\cache\R\renv\library\pipeline-<WORKTREE-HASH>\windows\R-4.4\x86_64-w64-mingw32"
Copy-Item (Join-Path $src '*') -Destination $dst -Recurse -Force
```

Verify from that worktree (without `RENV_PATHS_LIBRARY`): `Rscript -e "cat(requireNamespace('dplyr'), requireNamespace('testthat'), requireNamespace('pkgload'))"` → `TRUE TRUE TRUE`.

### Data + worktrees (pipeline) — READ BEFORE ANY WORKTREE OPERATION

The real data lives ONLY in the main checkout: `E:\Lusk\pipeline\data\raw` (the ~14 GB download
cache) and `data/processed` (regenerated intermediates). Both are gitignored — a worktree
checkout NEVER contains them.

**Do not create symlinks, junctions, hard links, or other reparse points inside or pointing into
a worker worktree, including via setup scripts.** This is not limited to `pipeline/data`. On
Windows, recursive cleanup has followed junctions and destroyed the real cache. If you find a
junction or symlink, or a setup step requires one, stop and report it; do not unlink it yourself.

A worktree that needs real data gets its OWN COPY — deleting the worktree then only deletes the
copy:

```powershell
robocopy E:\Lusk\pipeline\data <worktree>\pipeline\data /E /MT:16 /NFL /NDL /NJH /NJS
```

(~2–5 min for the full cache on NVMe; disk cost ≈14 GB per copy. `data/` is gitignored, so the
copy never pollutes git.)

**Worktree removal is human-only.** Workers and orchestrators must never remove, unlink,
prune, or force-delete a worktree, including through an API or delegated tool. After merge,
report `BLOCKED — manual worktree cleanup required` with the exact paths. Do not advance to
the next wave or follow-on implementation until the user has removed those worktrees and a
read-only check confirms they are gone from both the filesystem and `git worktree list
--porcelain`. If a check fails or the two disagree, stay blocked. Failed and unmerged worktrees
remain intact for review. The existing guard's success message alone is not clearance to delete.

As a last line of defence, `data/raw` is ACL-protected against **deletion**
(`scripts/set-data-acl.ps1`, owner-run only from the main checkout): an inherited
Everyone Deny `(OI)(CI)(DE,DC)` covers the folder and every file inside it, so a
recursive delete fails at the first file. Protection is against deletion, **not**
against overwriting — truncate-overwrite needs Write, not Delete, and stays
possible. `data/processed` keeps a folder-only Deny (no inheritance; its files stay
deletable — regenerable). Runtime artefacts live BESIDE the cache, outside the lock:
`data/.digests-cache/` (per-source sidecars + aggregate), `data/extracted/` (archive
extractions), `data/.staging-<pid>` (atomic-write staging, disposable),
`data/formes_communes/` (content-addressed). Replacing an existing file in `raw`
(corrupt cache, pinned-source drift) stops LOUDLY — writers never unlink silently
under the lock. To replace a corrupt file or deliberately clear the cache, remove the
lock first with `powershell -File E:\Lusk\scripts\set-data-acl.ps1 -Remove`, do the
operation, then re-apply `powershell -File E:\Lusk\scripts\set-data-acl.ps1`
(absolute path: works from any directory; the script lives at the repo-root
`scripts/`, R runs in `pipeline/`).

One-time migration after #1381 merges (owner, once): run
`powershell -File E:\Lusk\scripts\migrate-data-layout-1381.ps1` **before the next
pipeline run** — a run first would stop loudly at the OCS GE manual-extraction step
(no R extractor) and may create an empty `data\extracted\`, which a plain folder
move would then nest into; the script handles both cases, is idempotent, removes
the lock itself, re-applies it, and verifies with unlocked + BLOCKED probes. Until
it runs, the graph re-derives missing sidecars/extractions (re-hash, re-extract;
OCS GE manual step) — no data loss, one slower run.
