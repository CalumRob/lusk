# Lusk — Observatoire des territoires bretons

> *« Je transforme des données publiques éparses en intelligence territoriale — de l'idée à l'analyse, en passant par la donnée et le logiciel. »*

Lusk is an **open territorial observatory for Brittany** — départements 22 · 29 · 35 · 56. Every commune, EPCI, and département gets a *fiche d'identité*: a compact portrait of the territory built from public open data, across six themes — **Mobilité**, **Démographie**, **Habitat**, **Économie/Emploi**, **Milieux**, **Programmes et subventions**. And every published indicator gets its own *Page d'indicateur*: the same data read the other way, followed across all comparable territories.

## What the app will do

For each territory, the app assembles a fiche whose structure is **declared in the payload**: each theme publishes its own metadata file (`theme_<theme>.json`) naming its **subgroups** — stable, ordered slots that carry the indicators, a compact figure, and one **resolved Story reading** per subgroup. Every indicator carries its **rank-in-context** — a direction-aware ordinal « Xᵉ / Y » among its comparison peers (a commune within its EPCI, an EPCI among all Breton EPCIs, a département among the four départements — ADR-0015/0021). Stories are computed readings, resolved **per (territoire, subgroup) by the pipeline** and shipped as `histoires_<theme>.json` — the app never picks or infers them (ADR-0002). Each theme stays **hermetic**: it renders only its own metadata, indicators, and histories files, plus the shared reference tables (ADR-0020).

On top of the fiches:

- **Pages d'indicateur** — one canonical page per published indicator (`/indicateurs`), with three views: Repères (distribution, extremes, ranks), Carte (the indicator's spatial view), and L'indicateur (definition, calculation, sources)
- **Search** — find a territory by name
- **Freshness you can see** — every indicator shows its **vintage** (source, version, date), so the product never pretends to be fresher than it is; dataset provenance lives on the **Sources** page

## How it's built

One person, three moving parts:

```
lusk/
├── README.md       ← you are here
├── pipeline/       → R data pipeline (download → compute → publish)   ✅ built (v2 publication)
├── api/            → API v2 over PostgreSQL database `lusk_v2`       ✅ built
└── app/            → Vue application (fiches, Pages d'indicateur, Sources) ✅ built
```

- **`pipeline/`** - an R pipeline that downloads the source datasets (INSEE, data.gouv.fr, data.bretagne.bzh, data.ademe.fr), filters to Bretagne, computes the fiche indicators and ranks, resolves the subgroup Story readings and records each dataset's vintage (reference **and** publication dates). The v1 publication code is deleted (#1354): in v2 (ADR-0053) the pipeline builds one **Forme commune** file per resource and `pipeline/scripts/publication_v2.R publish <resource>` publishes it to the PostgreSQL database `lusk_v2` (the live step is run by the owner). Idempotent (re-runs never duplicate; corrupt downloads are re-fetched) with a testthat suite. All five themes are built and run end-to-end.
- **`api/`** — a read-only FastAPI service serving three cacheable routes under `/api/v2/` (`catalogue`, `targets/{set}`, `values/{resource}`) from `lusk_v2`; see [`api/README.md`](api/README.md). API v1 and the database `lusk` were removed on 2026-12-18 (#1367).
- **`app/`** — a Vue application that renders the payload: territory pages (the fiches), the Pages d'indicateur catalogue and its pages, search, lists, and the Sources page. The app renders; the pipeline computes; the app reads API v2. Navigation: Territoires · Indicateurs · Sources · À propos; the standalone `/carte` remains routed but carries no link (PO ruling 2026-08-26).
- **Automation** - the weekly cron is disabled and no scheduled publication runs; the committed data under `public/data` is frozen. Publishing to `lusk_v2` is the owner's live step; `scripts/backup-live.ps1` takes the backup from `lusk_v2`. A vintage table is the seam that makes the freshness promise honest.
- **Adding data** - [`docs/adding-a-resource.md`](docs/adding-a-resource.md): the step-by-step path for adding a source, resource or indicator in v2 (ADR-0053).

The data is **open**: the bulk under Licence Ouverte, with OSM-derived layers under ODbL (attribution "© OpenStreetMap contributors"). The code is **public**; there are **no accounts**.

## Scope

- All of Brittany — ~1 200 communes, their EPCIs, the four départements, and the région
- Six theme blocks on the fiche: **Mobilité** (the flagship — an existing accessibility analysis, ported), **Démographie**, **Habitat**, **Économie/Emploi**, **Milieux**, **Programmes et subventions**
- A fiche d'identité per territory, a Page d'indicateur per published indicator, search, the Sources page
- Scheduled refresh with visible vintage

## Status

- **v0.5 (now)** — all five data themes are built end-to-end: each downloads its sources, filters to Bretagne, computes its indicators (a variable set, decided per theme) with direction-aware ordinal ranks and its subgroup Story readings, and publishes its payload — `indicateurs_<theme>.json` (facts), `histoires_<theme>.json` (resolved readings), and `theme_<theme>.json` (the declared structure) — plus the programmes payload and the shared reference tables (1 268 territoires, testthat suite green). The app is built: fiches (Programmes et subventions first/default), the catalogue `/indicateurs` and its 34 Pages d'indicateur across the six themes, search, lists, and Sources; navigation Territoires · Indicateurs · Sources · À propos (Vitest suite green — 88 files, 1 344 tests).
- **v1** — Bretagne, the six theme blocks, light themes automated, the app (fiches, Pages d'indicateur, charts). Shipped; the v1 API and database were removed on 2026-12-18 (#1367) and the app reads API v2.
- **After v1** — an AI query layer, France-wide coverage, finer-grained data

---

*Conçu par Calum Robertson — Docteur en économie urbaine.*
