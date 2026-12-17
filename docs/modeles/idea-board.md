# Modèle idea-board

**Status: exploration, not decisions.** A parking place for Modèle ideas, to be taken one at
a time. Nothing here is recorded in `CONTEXT.md` or an ADR; each Modèle still goes through a
grilling session before anything is specified. Background: #1484 (themes → a grid of Modèles),
#1039 (the HLM exploration). Started from an owner brainstorm, 2026-12-16.

## What makes a good Modèle

A Modèle answers a reader's question, not a data family. The strong ones layer:

1. **Official descriptions** — categories, labels and appartenances (density class, UU, AAV, BV,
   ZE, ANCT programmes): what the State says the place is.
2. **Descriptive facts** — published Cellules.
3. **At least one analysis only Lusk does** — original crossings, models, light econometrics,
   naive causal designs where time allows.

## Open question for an ADR (agreed it is needed)

Is a model output a published fact or a comparison? ADR-0053 says no producer computes a
comparison, but a residual depends on the population it was fitted on. The ADR should cover
four kinds of output — estimates with intervals, residuals, simulations, group-level causal
effects — and how each is labelled to readers (interval, model version, never confused with an
observation).

## Shared building blocks

Each feeds several Modèles; build once.

| Block | Feeds |
|---|---|
| Commune × commune road-distance matrix (cheap) | Centralité, Vulnérabilité, commuting models |
| MOBPRO commuting graph, with mode | Centralité, Concentration, Vulnérabilité |
| Address-level join: AEDAR × RPLS / DPE / Enedis per address | Logement social, Énergie, Vulnérabilité, Concentration |
| Yearly territory panel (DVF, Sirene creations, OCS GE vintages, LOVAC, RP vintages, programme dates) | every causal design |
| Small-commune shrinkage (hierarchical, spatial BYM2) | every commune-level rate; raw value always shown beside it |

## Modèle candidates

### Centralité
- **Question:** what role does this place play for others?
- **Official:** density class, UU/AAV/BV/ZE, ANCT programmes, raccordement.
- **Original:** road detour ratio; road betweenness by scope (EPCI / département / Bretagne) on a
  graph buffered beyond the border, scope as a coordinate; hubs and authorities on the MOBPRO
  graph; dependence on one destination.
- **Models:** doubly constrained gravity (PPML) residual = over/under-attractiveness; excess
  commuting (linear programme: actual vs minimum commute given homes and jobs).
- **Dropped:** community detection — ZE (built from commuting) already does it.

### Concentration
- **Question:** is what's here gathered or spread out?
- **Original:** largest commune's share of its EPCI; intra-commune dispersion (200 m grid);
  sector concentration (Herfindahl, A17); access inequality across addresses (AEDAR D9/D1);
  LISA clusters.
- **Models:** rank-size (Zipf) gaps by EPCI/département.

### Logement social
- **Question:** who is housed socially, where, and how well?
- **Original:** **RPLS × AEDAR — are social tenants better or worse served than their
  neighbours?** (owner: "Absolutely!"); SRU gap under three definitions.
- **Data:** the #1039 exploration; none of it is in the pipeline yet.
- **Weak:** SRU 3,500 threshold discontinuity — few Breton units.

### Énergie des ménages
- **Question:** how much do homes consume, and against what?
- **Descriptive:** Enedis annual consumption per commune and per address (≥10 dwellings) beside
  density, growth, DPE labels, heating modes.
- **Original:** DPE theoretical vs Enedis measured — the prebound gap, a sign of under-heating /
  hidden energy poverty; residual against what the housing stock predicts.
- **Weak spot:** Enedis is electricity only.

### Vulnérabilité (housing + car)
- **Question:** who is exposed if energy gets dearer?
- **Original:** homes both poorly rated and car-dependent (DPE × AEDAR at address level).
- **Model:** microsimulation of an energy-price shock — synthetic households (RP × DPE × MOBPRO ×
  Filosofi, IPF); burden = shock / income; **before and after switching** to alternatives
  (AEDAR for everyday services, GTFS / raccordement for commuting) — exposure vs adaptive
  capacity.
- **Weak spot:** joint distribution assumed; first-order exposure only. Scoping is hard.

### Sols
- **Question:** where does land go, and what did it produce?
- **Original:** land per extra household / job; growth vs dispersion split.
- **Model:** spatial Durbin model of consoENAF with neighbours' growth and prices — direct vs
  spillover pressure. **Same analysis:** with a post-2021 term it also measures ZAN
  displacement (to the next ring, across SCoT boundaries), and comparing modelled pressure with
  the ZAN allowance gives winners and losers of ZAN (owner: wanted to explore this).
- **Checked 2026-12-16 (consoENAF + SuDocUH 31/12/2024):** ZAN 1-ha guarantee kink at 2 ha of
  2011–2021 consumption — 128 Breton communes below 2 ha, 147 in 1–3 ha; raw pace ratios
  noisy, mean reversion a threat; revisit with more post-2023 years. RNU communes: 67, of which
  45 already prescribed a document → ~22 truly excluded; RNU design dead.
- **To verify:** what Mon Diagnostic Artificialisation shows per commune (likely the
  non-regulatory 50 %, not SCoT territorialisation); TRACE bill's final status.

### Vivant (bocage, continuités)
- **Question:** what nature is left, and how connected is it?
- **Model:** resistance surface from OCS GE + BD Haie; core habitats from ZNIEFF / Natura 2000 /
  OEB wetlands; Graphab (dPC per patch) + Omniscape (bottlenecks) → each commune's contribution
  to regional connectivity, change across OCS GE vintages. Bocage deficit: observed hedgerow
  density vs what slope, soil and parcels predict (BD Haie rebuilt at commune level — fine).
- **Data:** OEB (data.bretagne-environnement.fr), GéoBretagne; BD Haie licence to confirm.
- **Overlap with Sols:** shared Cellules, different question — merge only if the questions blur.

### Eau (nitrates, algues vertes)
- **Question:** how much nitrate pressure does each catchment's land use explain?
- **Model:** agricultural pressure routed downstream, calibrated on stations (Naïades /
  Hub'Eau, OEB), checked against green-algae strandings.
- **Owner:** perhaps the most eye-catching. Hence the most rigour: publish per catchment
  first, communes as an allocation never a responsibility, "pressure" not "blame", validation
  on the page.

### Saisons (tourism)
- **Question:** how does this place change between winter and summer?
- **Model:** seasonal presence for every commune — proxies (coastal class, second homes, BPE
  tourism beds as a share, Flores tourism jobs, GTFS summer vs winter service) calibrated on
  **AirDNA monthly 2016–2019** (owner's dataset; model fitting is fine) and **ROSEAU plant
  peak vs mean load**. Published: peak vs residents, 12-month profile, interval; measurement
  beside estimate where reliable.
- **Verified 2026-12-16:** the national ROSEAU export (portail assainissement, 169 columns)
  has, per plant and year, *Charge maximale entrante (EH)*, *Flux moyen annuel DBO5*, capacity,
  connected communes. One value a year. Caveats: industrial effluent (agrifood), rare
  sampling under 2,000 EH, multi-commune plants. Monthly data: Seine-Normandie and
  Adour-Garonne only on data.gouv; nothing found for Loire-Bretagne.
- **Possible causal:** 2023 extension of the second-home surcharge (needs pooling).

### Centres-bourgs
- **Question:** is the centre holding up against the periphery?
- **Descriptive:** centre vs periphery shops (geocoded Sirene), centre vacancy (LOVAC), retail
  zones (OCS GE).
- **Naive causal:** PVD / ACV effects (matched DiD, selection is political); new peripheral
  supermarket → centre (event study, Sirene panel).

### ZRR / FRR (rural revitalisation zoning)
- **Question:** did classification change anything — creations, jobs, health professionals
  setting up?
- **Rule (ANCT documentation, ZRR 2017):** classification is decided at **EPCI** level — EPCI
  density ≤ median of EPCI densities AND median income per UC ≤ median of EPCI medians — and
  applies to every commune of the EPCI. Communes leaving in 2017 kept the effects from 2018
  (« sortantes »); FRR replaced ZRR on 1 July 2024, reversal for some by arrêté of 14 April 2025.
- **Counted 2026-12-16 (ANCT historical lists, Breton communes):** classified 133 (2014) →
  235 (2017). Of 1,233 communes matched across COG: 87 stayed in, **148 entered**, 44 left
  (but kept the effects — so leaving is a weak treatment), 954 never; 37 unmatched (communes
  nouvelles).
- **Designs:**
  - threshold on the EPCI criteria (density, income) — needs all French EPCIs (~1,250) for
    power, Breton results shown;
  - **commune size enters through the EPCI aggregate:** a commune weighs in its EPCI's density
    and median income in proportion to its population, so a large town decides its EPCI's side
    of the threshold while small communes inherit it — for small communes in EPCIs near the
    threshold, status is close to exogenous to their own situation;
  - NOTRe 2017 mergers moved EPCI aggregates across the threshold at the same date.
- **Outcomes:** Sirene creations and transfers, Flores jobs, health professionals (the
  exemptions targeted them; ties to AEDAR health access).
- **Expect:** national ZRR evaluations found little or no effect; a Breton null still reads.
- **FRR rules (ministerial answer to Senate written question 04236, JO Sénat 29/05/2025;
  CGI art. 44 quindecies A):**
  - **commune population < 30,000** — the commune-level threshold (owner remembered one);
  - member of an EPCI-FP with density ≤ 63.57 hab/km² and median disposable income ≤ 21,570 €;
  - complementary route on the regional prefect's proposal: the same two criteria measured on
    the commune's **bassin de vie** (2022 BV; thresholds 70.84 hab/km², 21,600 €) — so two
    communes of one EPCI can differ (the Senate example: 15 of 20 communes of CC Aunis
    Atlantique classified through their BV, none through the EPCI);
  - **FRR+** (décret 2025-628, 9 July 2025): rural communes (INSEE density grid) with the
    weakest synthetic index, as many as a quarter of FRR communes (~4,500) — a rank cut-off at
    commune level;
  - LFI 2025 art. 99: every former ZRR commune not classified on 1 July 2024 gets FRR effects.
- **Designs this adds:** the 30,000 cap is probably irrelevant in Bretagne (communes that size
  sit in dense EPCIs — to confirm); the **BV route** gives within-EPCI variation; the **FRR+
  cut-off** is a commune-level discontinuity on the synthetic index, if the index is published.
- **To verify:** the FRR / FRR+ commune lists and the synthetic index (not found on data.gouv
  under ANCT; try the Observatoire des territoires); EPCI 2017 density and income values.

### Littoral et risques
- **Question:** what is exposed, and is the risk priced?
- **Model:** hedonic DVF (DPE label, AEDAR access, coastal distance, Géorisques exposure,
  commune and quarter fixed effects) → green premium, access premium, risk discount; PPRL
  before/after; loi Littoral boundary.
- **Weak spot:** sea view and risk come together; thin DVF in rural communes.

### LGV 2017
- **Question:** what did the TGV's time gain do to the places it serves?
- **Design:** dose-response event study — time gained to Paris via the nearest station *served
  by the TGVs through Rennes* vs distance to it; central Bretagne (Carhaix, Loudéac, Pontivy)
  as the comparison; DVF, Sirene around July 2017.
- **To verify:** DVF pre-2017 availability (data.gouv keeps ~5 years; Cerema DVF+ earlier?).

## Open ideas

- **Scaling — to make more interesting than one exponent.** UU level (consistent definition),
  fitted on all of France, Breton residuals. Directions: scaling of diversity (distinct BPE
  types / sectors), of access (does a bigger town give its residents more access? AEDAR), of
  land per resident, residual trajectories over time.

## Dropped, with reasons

- **Économie** — a theme, not a Modèle.
- **Âges** — republishing MIGCOM is not original; not dense enough.
- **Argent public** — descriptive; programme evaluation lives in Centres-bourgs.
- **Fibre rollout DiD** — too much of a classic.
- **1,000-inhabitant electoral rule, DGF thresholds, communes nouvelles** — off-topic outcomes,
  too few Breton units or compound treatments. (NOTRe and FRR come back inside the ZRR / FRR
  entry above.)
