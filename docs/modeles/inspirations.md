# Inspirations

**Status: exploration, not decisions.** Outside work that could inspire Lusk: data sources, UX,
methods, Modèle ideas, ways of working. One row per idea; add rows as sources come in. Ideas that
become Modèle candidates move to `idea-board.md`; nothing here is in `CONTEXT.md` or an ADR.
Started 2026-12-17 (#1484).

## Sources

| Key | Source | What it is |
|---|---|---|
| FEU | Thierry Feuillet, *France injustices* — https://tfeuillet.github.io/france_injustices/ — code MIT (github.com/tfeuillet/france_injustices), DOI 10.5281/zenodo.24691521 | Interactive map of cumulated territorial injustices: ~25 indicators in dimensions, population-weighted ranks, composite score, count of worst-ranked dimensions; commune / EPCI / BV / ZE |
| CDI | Campanelli, Marzolla, Bruno, Melo, Loreto (2026), *Car Dependency in Urban Accessibility*, arXiv 2604.01019 | Car Dependency Index = (O_car − O_PT) / (O_car + O_PT) on time-decayed opportunity scores, 18 cities; validated on car commuting share and, in Vienna, on car ownership net of income; Rome metro what-if |
| QSE | Horcher, Cusson, Graham (2026), quantitative spatial economics for transport, SSRN 6155346 | Survey of quantitative spatial models: commuting gravity, inversion of location fundamentals (amenity, productivity), travel-time counterfactuals |
| CLO | Hugo Sant'Anna, *clo-author* — https://github.com/hugosantanna/clo-author — MIT | Claude Code scaffold for empirical economics research: discovery, identification strategy, analysis, paired worker/critic agents, simulated referees |

## Ideas

Reaction: owner's first reaction (2026-12-17). Status: `idea` → `candidate` (on the idea-board) →
`grilled` → `specified` → `done`, or `dropped` with a reason.

| Idea | From | Feeds | Data | Reaction / notes | Status |
|---|---|---|---|---|---|
| Borrow clo-author research skills: `/discover`, `/strategize` (+ critic verdict), `/analyze`, referee dispositions (Credibility, Measurement, Skeptic), `/explain` quiz | CLO | How every Modèle is designed | — | Deep dive done (commit 142c9f7). Owner leaning: a separate research repo running the whole clo-author scaffold under Claude Code, unadapted; studies graduate into Lusk through the usual grilling → PRD → issues → TDD path | idea |
| One design note per Modèle before data work (question, layers, design, threats, expected result), in `docs/modeles/` | CLO | Every Modèle | — | Pre-analysis plan in Lusk form | idea |
| New sources: EDI by IRIS (SPF), DREES APL, DEPP IPS by collège, Ineris NO₂ / PM2.5, Météo-France hot nights, Géorisques (EAIP flood envelope, Seveso, CatNat), ARS tap-water nitrates / pesticides, Urssaf jobs, abstention, INSEE deaths (ICM) | FEU | Résilience, Eau, Vulnérabilité, themes | All open (Licence Ouverte mostly); Adonis pesticides restricted | "All sound great" | idea |
| Count of dimensions where a territory is in the worst X % (non-compensating, beside an averaged score) | FEU | Atelier / Formules, Résilience | Published Cellules + the shared rank law | Could live in the Formules environment — needs ranks / percentiles expressible in a Formule | idea |
| Warn when two chosen indicators correlate above a threshold | FEU | Atelier | Cellules of the chosen indicators, fetched on demand | Owner feared DB precomputation; the computation over ~1,200 communes is cheap in the browser, the cost is fetching the values (not necessarily loaded) — to confirm | idea |
| Correlations and fits in the Atelier (e.g. on the Nuage de points: r / ρ, a fitted line, its residuals) | FEU (correlation warning) | Atelier | Cellules of the chosen population (not necessarily loaded already) | Owner idea 2026-12-17. A fit is a reader's computation, like a Formule: labelled as such, never fed back into fiches | idea |
| Imputed values flagged | FEU | Everywhere | — | Avoid imputation; if unavoidable, flag | principle |
| Scale switch commune / EPCI / BV / ZE | FEU | — | — | Lusk already does it | dropped (exists) |
| Résilience Modèle: Feuillet-style composite vulnerability / cumulated exposure, with Breton dimensions (green algae, bocage, seasonal pressure) | FEU | New Modèle candidate; overlaps Vulnérabilité | FEU sources + Eau, Vivant, Saisons outputs | Owner: maybe a resilience-ish Modèle | idea |
| Rank uncertainty for composites (bootstrap / shrinkage intervals) and robustness of a territory's position across reasonable indicator sets | FEU (gap) | Résilience, Atelier | Published Cellules | Original — Feuillet shows none | idea |
| Cumulated burdens at address level (same homes, not same commune) | FEU (gap) | Résilience, Vulnérabilité | Few address-level sources | Owner doubtful: little address data, painful to serve | idea (weak) |
| Car Dependency Index from AEDAR: (car − transit) / (car + transit) on the same equipment universe | CDI | Mobilité, Vulnérabilité | AEDAR car + transit (in hand) | AEDAR transit is simulated on one October Wednesday, 10–11 am (owner's memory; check the AEDAR documentation PDF) — off-peak midday, unlike the paper's 8 am–10 pm average. Near 1 almost everywhere outside cities; car vs bike / walk may separate rural communes better | idea |
| Car ownership explained by car dependency + income → "forced car ownership" residual | CDI | Mobilité, Vulnérabilité | RP `voitures_menage` + Filosofi + AEDAR (in hand) | "Fun and straightforward". Owner: mostly for larger cities, risks a new IRIS scale. Commune level across Bretagne (~1,200 units) may suffice; IRIS optional for the largest cities | idea |
| What-if: new bus line / Korrigo service change → change in car dependency | CDI | Vulnérabilité, Mobilité | Needs re-running AEDAR-like transit routing on a modified GTFS | Yes | idea |
| Commuting gravity on MOBPRO: how flows fall off with travel time | QSE | Centralité | MOBPRO (to acquire) + road-time matrix (to build) | OK. Both building blocks fairly cheap: MOBPRO is one INSEE file; the matrix needs a router on OSM | idea |
| Invert residential and workplace attractiveness per commune | QSE | Centralité, Saisons | MOBPRO + matrix (+ wages, rents if available) | Fun but work. Must separate residential from tourist attractiveness | idea |
| Travel-time counterfactual (e.g. LGV 2017, a road improvement) | QSE | LGV 2017, Centralité | Same + model | Complements the LGV event study | idea |
| ADR on model outputs (estimates, residuals, simulations, causal effects) | idea-board | Every model | — | Not urgent until a model actually exists | parked |
