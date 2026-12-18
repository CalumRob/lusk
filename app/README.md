# Lusk — app

The Vue application: the map, the fiches d'identité, the lists. **The app renders the fiche payload; it does not compute it** (see `docs/architecture.md`).

## Stack

Vue 3.5 · TypeScript · Vite 7 · vue-router 5 · Vitest 4 (+ @vue/test-utils, happy-dom) · lucide-vue-next · Fontsource (Manrope, Newsreader, Mozilla Headline, Mozilla Text, Fira Code; variable, self-hosted).

Design decisions live in **`DESIGN.md`** (repo root) — the single source of truth for every visual decision. The token layer (`src/styles/tokens.css`) implements it 1:1; the contract test `src/__tests__/tokens.spec.ts` asserts that correspondence.

### Typography roles

`src/styles/tokens.css` separates family primitives from semantic roles. The five site-wide roles are `--font-wordmark`, `--font-display-title`, `--font-section-title`, `--font-body`, and `--font-ui`; their approved family assignments are pinned by `src/__tests__/tokens.spec.ts`. More specific surfaces (the global header, theme tabs, metadata, and figure text) have family-only override points where independent tuning is useful. The shared type scale continues to own size, weight, line-height, and tracking; surface tokens should not duplicate those properties merely to change a family. Fonts are imported from Fontsource and served locally.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (lockfile: `package-lock.json`) |
| `npm run dev` | Vite dev server (hot reload) |
| `npm run test` | Vitest, one run (payload contract + fiche/carte + bascule + tokens + router) |
| `npm run build` | `vue-tsc` type-check + `vite build` → `dist/` |
| `npm run verify:profile-pages` | Bounded Playwright proof of all retained API-only profile pages with fully intercepted semantic API traffic |
| `npm run verify:ordinary-scalar-pages` | Bounded browser proof for all 15 retained ordinary-scalar pages; emits a JSON report to stdout for external capture |
| `npm run verify:series-pages` | Bounded browser proof for the five retained series-backed pages, including cold/warm acquisition and comparison retry; emits a JSON report to stdout |
| `npm run verify:series-warm-503 -- <external-report.json>` | Mounted browser proof of cold-batch and warm-focal HTTP 503 recovery, comparison-only retry, cache revisits and no previous-focal substitution; requires a clean committed tree and writes a trace-bearing UTF-8 JSON report outside the checkout |
| `npm run verify:series-native-bridge -- <external-output-directory>` | Fresh guarded SQL/HTTP capture plus the real native series acquirer bridge tests; requires the documented test-only database environment and writes evidence outside the checkout |
| `npm run preview` | Serve the built `dist/` locally |

## Routes

The site map lives in `src/router/index.ts`. The **fiche d'identité** (`/territoire/:type/:id`) is built — breadcrumb, H1 + type chip, context switcher, and the manifest-driven theme tabs: one shared subgroup loop over each theme's metadata (`theme_<theme>.json` — labels, order, figures, and reading templates are payload-owned, never app-side dictionaries), with the resolved `histoires` readings and payload-driven `?theme=` tabs — and lives in `src/views/TerritoireView.vue` (issues #35, #308, #314). The **carte interactive** (`/carte`) is built too (issue #39) — MapExplorer (MapLibre GL, Etalab positron vector basemap per ADR-0018 — OSM under ODbL, local vendored style without labels, GeoJSON territory masks per ADR-0008), MapSidebar (search, mask levels, legend), and the same ThemeTabs subheader. The carte consumes the **same metadata contract as the fiche** (ADR-0019): its layers, default layer, and popup rank semantics derive from `theme_<theme>.json` + `histoires_<theme>.json`, never from a carte-specific spec. maplibre-gl is lazy-loaded with the route (a ~225 ko gzip chunk on `/carte` only). The three **data lists** are built — `/communes`, `/epcis`, `/departements` as filterable link directories to the fiches (issue #40), sharing `src/components/ListeTerritoires.vue` over the pure list logic in `src/listes/listes.ts`. The remaining routes are placeholders until their tickets land:

| Route | Name | Status |
|---|---|---|
| `/` | `accueil` | **Owner-reviewed preview: spacing and shared palette accepted; review pending** — compact introduction, tabbed territory entry, catalogue link and three inert editorial slots (#1027) |
| `/carte` | `carte` | **Built** — map (#39) ; épargnée par ruling PO (2026-08-26, #410) : routée et fonctionnelle mais SANS aucun lien face-utilisateur |
| `/communes` | `communes` | **Built** — link directory (#40) |
| `/epcis` | `epcis` | **Built** — link directory (#40) |
| `/departements` | `departements` | **Built** — link directory (#40) |
| `/territoire/:type/:id` | `territoire` | **Built** — fiche (#35, manifest-driven #308/#314, Programmes et subventions premier #408) |
| `/sources` | `sources` | **Built** — la page Sources (#406) |
| `/a-propos` | `a-propos` | **Shell** — À propos (#42) |
| `/indicateurs` | `indicateurs` | **Built** — le catalogue des Pages d'indicateur (#409) |
| `/indicateurs/:theme/:indicator` | `indicateur` | **Built** — une Page d'indicateur (#409 et suites) |

La route `/methodologie` est **retirée** par la bascule atomique #410 : Méthodes n'est plus une destination — l'explication par indicateur vit sur « L'indicateur » de chaque Page d'indicateur, la provenance des jeux de données sur Sources (#406), le propos du projet sur À propos. Aucun alias ne subsiste.

### Homepage preview (#1027)

The [approved direction](../docs/design/accueil.md) is copied as the owner's
pre-implementation brief, with a short owner-approved shared-palette status note
added on 16 November 2026. The implementation now provides the compact
introduction, stable-width equal-width territory tabs (“Rechercher” by default and
“Parcourir” linking to existing lists) and separate catalogue link, plus three
equal-width, noninteractive “À venir” slots (one column on mobile). No texts,
figures, article routes or publishing infrastructure exist. The shared footer
retains the personal-site link only: Sources and À propos remain in the header,
not repeated in the footer. It no longer acquires payload data or repeats
biography/freshness promotion. Data-surface provenance contracts are unchanged.

The owner inspected the first previews and requested tabs/footer revisions,
then the shorter “Parcourir” label, equal tab widths and more structured list
links (issue #1027 comments 6918606917 and 6918859554). The three separated
full-width arrow rows were proposed in the third preview. The owner accepted the
visual direction but explicitly rejected reserved common panel height (comment
6919092689). Each panel now takes its natural height: browsing intentionally
pushes the indicator link and following content down; returning to search
contracts the page. Stable widths and search-state geometry remain required.

After the fourth preview (comment 6919452040) the hero brand block is anchored
inside the composition: a tab change grows the access area downward while the
logo/ermine keeps its position — no viewport fixed/sticky. On the single-column
layout the brand is ordered before the access area for the same reason. The
translation/pronunciation caption is removed for this preview; the brand keeps
its accessible name.

The fifth preview exposed a layout defect: `.accueil-hero-marque` never declared
`grid-area: marque`, so the brand was auto-placed in the first row only and
stretched the intro row (127px intro→tabs at 1440px). The owner also asked for
more brand presence after a density complaint (comment 6919838590). The brand
now occupies its named area, the intro→tabs gap is 28px at ≥768px, and the
wordmark/ermine scale together from 120px to 144px at 1440px (+20%) with the
same em ratio, overlap and colours.

The seventh preview is an explicit experiment (comment 6920100491): the
permanent empty 80px recovery reservation is gone (a real error now grows the
document), the hero/section rule is removed, and the three provisional slots are
small Cahier-like paper pages using the existing `--editorial-paper`/
`--editorial-margin` roles, page border, faint margin rule and shared type
roles — no new content, pagination or tokens.

The eighth preview balances the remaining whitespace (comment 6920444304). The
app shell pins the footer to the viewport bottom when content is short, so slack
pools below the pages; the homepage now uses a 48px separation above the pages
and a homepage-scoped 36px footer margin (other routes keep the shared 64px).
Measured at 1440×900: 48px above / 50px below in « Rechercher », 48/36 in
« Parcourir »; 1440×800 overflows honestly by 86px; mobile is 36px above /
36px below and stacks the pages. The mini-page look, anchored brand, equal tabs
and natural browse expansion are unchanged. The owner accepted this spacing for
now and separately approved the shared palette; reviewer dispatch, content review
and merge remain pending, and this is not site-wide adoption.

#### Shared Cahier paper-colour approval (#1027, owner-approved)

The owner approved the warmer shared pair on 16 November 2026 (“Yes, these are
nice”). The values live **only** in the shared token layer
(`src/styles/tokens.css`) and are recorded in human-owned `DESIGN.md`; there is
no homepage override:

| Token | Previous | Owner-approved |
|---|---|---|
| `--editorial-paper` | `#f1f2ec` | `#f5f2eb` |
| `--editorial-paper-deep` | `#dfe5df` | `#e6e1d7` |

Ink (`#232a2a`), muted (`#62706c`), margin (`#a44f51`), brand and theme colours
are unchanged. Homepage mini-pages and the existing Cahier/Mobilité surfaces
consume the same values (measured: homepage page/figure `rgb(245,242,235)` /
`rgb(230,225,215)`; Rennes Mobilité page and its dialog `rgb(245,242,235)`, with
no visible element left on the old paper values). Contrast: ink/paper 13.08:1
(previously 12.99), muted/paper 4.63:1 (previously 4.60), margin/paper 4.92:1.
This approves the **colours only**: implementation and code review are not
claimed complete, and adoption across every surface is not validated. The
provisional “Figure à venir” text (muted on paper-deep, approximately 3.98:1) is
accepted by the owner **while it remains provisional placeholder text**; this is
not a site-wide accessibility waiver and real content still needs to meet normal
contrast rules. The documented brand-200 comparison exception (2.49:1 on white)
is untouched.

The former `scripts/verify-homepage.mjs` browser check (retired by #1557) covered real
committed territory assets, long labels, fixed geometry, empty/loading/error and
retry states, intentional cross-tab expansion/contraction, brand area/size,
bounded intro spacing, balanced above/below gaps in both tabs, absent divider,
the mini-page paper treatment, compact 1440×900 fit and honest 1440×800
overflow at 1440/900/375/320, equal tab widths,
exact and prefix administrative-code search,
row targets/separators/hover/focus/active states,
tab keyboard/focus behavior, actual list navigation, preserved
header/mobile links, keyboard suggestions and inert placeholders.
`LUSK_PREVIEW_URL` selects the server; `LUSK_SCREENSHOT_DIR` selects an external
evidence folder (default `E:/Temp/opencode/homepage-1027-r8`). It simulates one failed
territory request per viewport, then retries the real file; it does not publish
or invent data. This browser proof complements the homepage/footer/app and shared
search unit tests, not owner visual acceptance.

## Deploy path

Two hosts, one URL contract (`/` = app, `/data/` = payload):

- **Pi (primary, `docs/self-hosting.md`)** — `git tag vX.Y` triggers the `build-dist.yml` workflow (tests first, then build, then a `github-actions[bot]` commit of `app/dist` to main); the Pi's systemd timer pulls it and nginx serves `app/dist/` at the site root with `try_files $uri /index.html` (SPA fallback) and aliases `/data/` to repo-root `public/data/` — the payload is served live from the working tree, never baked into the app.
- **Vercel (failover/dev, ADR-0006)** — the repo-root `vercel.json` drives the whole deploy, so the Vercel project needs no dashboard setting (leave Root Directory at the default `/`): `installCommand` installs in `app/`, `buildCommand` is the root wrapper, `outputDirectory` is `app/dist`, and `rewrites` supply the SPA fallback while `/data/` keeps real 404s (the loader's « 404 = theme absent » contract — the catch-all must never swallow a missing payload file). Vercel can only serve what the build output contains, so the Vite build copies `public/data/` into `dist/data/` (ADR-0010) — a per-deploy snapshot, exactly the failover role: current as of the last push, no nginx alias needed.

The app therefore uses **history-mode routing** (`createWebHistory`, default base `/`) — matching the fallback on both hosts. The app's own bundle never ships the payload; `public/data/` at the repo root remains the single source, fetched at runtime from `/data/`.

From the repo root, `npm run dev` / `build` / `test` / `preview` forward to the app via the root `package.json` wrapper.

The bounded browser proofs use intercepted API routes and fail closed for any
unrecognized request (HTTP 599); Chromium has a loopback-only outbound proxy
(`127.0.0.1:9`). Pass a unique output path under an external evidence directory,
for example:

```powershell
npm run verify:series-warm-503 -- 'E:\Temp\opencode\857-series-parent-review\luna-readiness\attempt-<id>\series-warm-503.json'
```

For the #857 final acceptance battery, run the five-page series proof, this
warm-503 proof, the native bridge, all 15 ordinary-scalar and 10 declared-profile
page proofs, plus the separately retained fiche 8-scenario and facts-first
3-scenario browser proofs. Capture each JSON stdout stream as UTF-8 in the
attempt's external evidence directory, use the native bridge's explicit external
output directory, and record the full exact source SHA; a passing browser fixture
run is not live-publication parity.

## Conventions

- **French is the product language** — UI copy, page titles, route names. No "under construction" copy: empty states say "À venir."
- Component names and behaviors follow `CONTEXT.md` (territoire, fiche d'identité, thème, indicateur, rang, vintage…).
- Tokens only from `src/styles/tokens.css`. No new color/heuristic outside it — extend `DESIGN.md` first.
## Configuration

The app does not require tracked `.env.development` or `.env.production` files.
Normal commands use the defaults defined in app source; intentional overrides
can be supplied through the invoking process environment.

- Since #868 the fiche's numerical runtime is API-only: the fiche bootstraps
  identity/navigation from the compact territory reference (`/data/territoires.json`)
  and reads every theme numeric from the semantic API. The former static runtime
  (`VITE_THEME_ACQUISITION_API='0'`) is retired — there is no environment switch
  anymore, and rollback is the previous release / manual recovery, not a second
  numerical browser runtime.
- Since #871 `VITE_SCALAR_COHORT_API` is retired with its last indicator-page
  consumers: unset, `'0'` and `'1'` all select the same single numerical
  runtime. Its former page-level branches — the reserved cohort reader and the
  read-model manifest gate — are removed at their proven final callers; the
  fiche and standalone map stopped reading the switch in #868/#627.
- Every canonical `/indicateurs/:theme/:indicator` route first discovers its
  producer-owned resource classification through the v2 catalogue (`/api/v2/catalogue`). A fresh
  discovery outage is retryable for all indicator pages. Since #871 the
  read-model manifest is never consulted: unknown and owner-retired URLs render
  the honest unknown-indicator state with zero `/data/modeles-lecture/`
  requests, even when a stale manifest or model file would be served, and no
  reader can be authorized while discovery is unavailable. Page presentation is
  gated on successful producer classification: theme metadata already warm in
  the shared payload store (e.g. after a Sources visit) can enrich an admitted
  page but never authorizes a route.
  Ordinary scalar pages use API-only facts and comparisons when the
  producer catalogue declares a scalar-only resource accepted by the existing
  normalized scalar page grammar; they have no environment switch or static
  numeric fallback. The five producer-declared ordered-series pages also use
  API-only facts, with their existing page grammar retained. Producer
  descriptor, facet, publication, and source identity remain authoritative:
  incompatibilities fail closed, comparison-only failures stay retryable
  without rereading valid facts, and the app does not invent source clocks.
  Producer-allowed levels do not expand the page's normalized comparison
  controls or create regional facts-only behavior. Retained ordered-series,
  sparse-collection and raccordement readers keep their existing modes. Since
  #900 the committed read-model artifacts (`modeles-lecture/**`) and their
  schema validators/CLI are retired: no production reader, route, validator
  or test requires them anymore. The remaining `/data/modeles-lecture/`
  mentions are negative contract assertions only — the route/profile
  verifiers keep asserting zero such requests.
- All retained declared-profile Page d’indicateur resources use the shared
  semantic profile reader without an opt-in switch. They remain API-only —
  no retired scalar or theme-acquisition switch can disable or replace
  them; their incumbent page numerics are never a fallback. The old
  `VITE_STRUCTURE_AGE_PROFILE_API` switch and retired age-profile route reader
  have been removed. This does not change series, fiche, or standalone map
  acquisition modes.
- `LUSK_API_ORIGIN` optionally overrides the Vite development server's `/api`
  proxy target only; it is not bundled into the production frontend.
- `VITE_MAPS_PUBLIC_BASE_URL` optionally overrides the map-asset origin; the
  source-defined default is used when it is unset.
