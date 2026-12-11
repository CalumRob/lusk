# ADR-0054: Per-level derivation declaration — no default, completeness checked

- **Status:** accepted — owner decision, 2026-12-11 (relaxation of
  ADR-0053 decision 3); foundation slice #1407. **Amended 2026-12-11
  by #1399 (Law A, decision 3 + 7 below)** — a level is filled when it
  carries a fact; zonage levels join `tous_territoires`. **Amended
  2026-12-11 by #1362 (decision 8 below)** — `sum` reads "sum over
  member communes covered by the source".
- **Amends:** ADR-0053 decision 3 (the pipeline may now compute zonage
  levels by sum or weighted mean of communes) and decision 5 (the
  descriptor gains a `derivation` field). Everything else in ADR-0053
  stands.
- **Related:** CONTEXT.md « Forme commune », « Ensemble de cibles »;
  `pipeline/inst/extdata/forme-commune.md` § « La dérivation par niveau »;
  design note for #1360, finding D3 (`E:\Temp\opencode\wave1\design-1360.md`).

## Context

ADR-0053 decision 3 originally kept every published figure either a
source figure or a component pair the app pools. The owner relaxed it
(2026-12-11): a zonage level's value may be a sum or weighted mean of its
member communes. demographie already worked exactly that way in the
pipeline; habitat's `prix_m2` showed the other shape — medians re-pooled
from raw DVF transactions at EPCI/département/région, because medians do
not combine from commune medians.

With the relaxation, a published figure no longer reveals how it was
obtained. A reader (or a future producer, or a reviewer) cannot tell a
source figure from a sum of communes from a re-pooling of raw rows.

The obvious fix — one contract-level default ("the skeleton's pooled
law") with per-resource exceptions — was rejected on evidence: `prix_m2`
already falsifies it. A default cannot be machine-checked, so the next
false case would be invisible, and a declaration that looks explicit and
lies is worse than none.

## Decision

1. **One field per (resource, level).** The Forme commune descriptor
   carries `derivation`: a map from territory level (a type of the living
   territorial reference) to how that level's figure was obtained. No
   default anywhere in code, no inheritance between levels.
2. **Closed vocabulary — four terms, named for their inputs:**
   - `source` — the source **publishes this figure for this territory**.
     **Gloss (settles design-note finding D3, #1360, amended in review):**
     summation over the resource's own *coordinate cells* (NAF divisions,
     APET × establishment-size band, age brackets — axes of the **same**
     territory) is the resource's **definition**, present at every level,
     and is **not** a derivation. The field answers "where did *this
     territory's* figure come from", not "what arithmetic ran last".
     Hence `effectifs_salaries` at commune is `source` even though the
     producer sums divisions.
   - `sum` — sum over the member **communes** of that territory's figure.
     Never over an intermediate level: a département is a sum of
     communes, not of EPCIs.
   - `weighted_mean` — mean over member communes with the **declared
     weight** (`weight` required, e.g. `population`).
   - `repool` — recomputed from a **declared finer row grain** (`grain`
     required) at **every** level where the producer calculates the
     figure from finer rows than the territory, commune included:
     `prix_m2` from raw DVF transactions (`dvf_transactions`) — a source
     publishes transactions, not commune medians — AEDAR presets from
     address rows (`address_rows`). Rows are a finer observation grain;
     cells are an axis of the same territory. The two are different.
   One table in code (`DERIVATIONS_MODES` in `forme_commune.R`: mode →
   required/forbidden fields) drives the validator, the JSON reader and
   the builder helpers — no second list anywhere; an invented term, a
   `weighted_mean` without a weight, or a `repool` without a grain fails.
3. **Completeness is machine-checked, unconditionally — Law A
   (#1399, owner decision 2026-12-11).** A level is **filled when it
   carries a fact**: it has at least one cell whose status is not
   `not_available`. `ecrire_forme_commune()` refuses a descriptor that
   fills a level without declaring its derivation there, and refuses a
   declaration for a level that is not a type present in the set. A
   declared level whose cells are all `not_available` is **admitted**:
   the rule exists, the data is absent. The check reads the cells
   themselves and stays unconditional; `types_cibles` stays required.
   The target types are a **required** argument at every entry point
   (`types_cibles`, no default): a caller that omits the context fails
   loudly (missing argument), never silently skips the check. In
   production the types come from the reference itself (the graph's
   jeu, `publish`'s live DB reference, the DB reader's set membership)
   — never guessed from codes, never merely asserted by the caller
   where a reference is available. This is the property a default
   cannot have, and it replaces audit-by-discipline. (Before #1399,
   "filled" meant "present in the target set" — with zonage types
   joining `tous_territoires`, that would have made every resource
   declare levels it does not compute.)
4. **No value changes in this slice.** The audit of the 14 existing
   resources (habitat 7, démographie 7) declares what the code does
   today: démographie and the habitat RP stock are pipeline sums of
   communes (`source` at commune, `sum` above); `prix_m2` and the two
   DPE resources re-pool rows at **every** level, commune included
   (`repool` — the source publishes transactions/DPE rows, not figures
   per territory); no current resource uses `weighted_mean`. The
   builder helpers declare only the levels the resource actually
   **computes** (the types of the jeu targets its agregats rows cover,
   matched on the (type, code) pair — `niveaux_calcules_agregats()`,
   #1399), never every type of the set, so a future type is opted into
   per resource, never inherited by all. `prix_m2` is the standing
   counter-example that justifies the no-default rule and belongs in
   every future producer's review checklist.
5. **One helper per derivation.** Resources needing the same derivation
   share one helper in `ressources_commun.R`
   (`derivation_somme_communes()`, `derivation_repool(grain)`) — never
   two producers writing their own sum.
6. **Served verbatim.** The descriptor is stored as JSON in v2 and
   served unchanged by API v2: a fact of the resource, not a presentation
   choice. The API does not recompute or default it.
7. **Zonages join the union (#1399, owner decision 2026-12-11).** The
   AAV/UU/BV types are members of `tous_territoires` like any other
   type, and the resulting forme growth (≈30 %: 1,268 → ≈1,655 targets)
   is accepted as-is. No size measurement gate, no threshold, no
   fallback onto the explicit administrative sets: the union means the
   union. Territorial identity is the pair (type, id) everywhere — a
   BV code is its pole commune's code, verbatim, no prefix (owner
   decision 2026-12-11, option C).
8. **Amendment — the two cases of `sum` (#1362, owner decision A,
   2026-12-11).** Decision 2's `sum` ("sum over the member communes")
   is read as **sum over member communes covered by the source**:
   - a commune **suppressed** at commune level (secrecy, floors) still
     **contributes** its counts to the aggregate — suppression protects
     the published cell, not the sum;
   - a commune **not covered** by the source (absent from the source
     file — Île-de-Sein and Île-Molène in Cerema's consumption file)
     **contributes nothing and is excluded** from the sum, neither
     counted as 0 nor poisoning it; its own cell is `not_available`;
   - an **unknown value inside the source** (a covered commune with an
     empty value) makes the aggregate **missing**.
   An aggregate that excludes uncovered communes is still `measured`:
   the figure is honest for what it covers, and there is no "partial"
   status. Completeness is recoverable from the member cells — a
   reader compares the member communes carrying a value (status
   `measured` or `suppressed`) with the set's membership for that
   territory and sees exactly which members the total covers; that is
   the intended recovery path (app-side reading). The producer adds
   **no coverage field** to the Forme or the descriptor. Stated once
   in `pipeline/inst/extdata/forme-commune.md` (§ « La dérivation par
   niveau »); implemented once, in the milieux aggregation
   (`agreger_territoires_milieux`).

## Considered options

- **Contract-level default with exceptions.** Rejected: already false
  for `prix_m2`, and uncheckable — each new exception would be invisible.
- **Derivation computed/stated at publish time.** Rejected: the producer
  is where the derivation actually happens; stating it there makes the
  completeness check a build refusal, not a publication surprise.
- **Open vocabulary (free text).** Rejected: unsearchable and
  unvalidatable; four terms cover every audited case, and a fifth case
  should visibly fail until the vocabulary is amended here.
- **An `absent` derivation mode for declared-but-empty levels
  (option B, #1399).** Rejected by the owner: Law A admits a declared
  level whose cells are all `not_available` without a new term — the
  vocabulary stays at four modes.

## Consequences

- Every future producer declares the levels it fills or cannot be
  written; a level it does not compute (zonage before opt-in, #1399)
  publishes `not_available` there, undeclared — by Law A, not by
  inheritance.
- Descriptor content hashes change once (new field); emitted values are
  unchanged by this slice (the habitat parquet pins are the proof).
- Level-key order is canonicalised in the descriptor, because the stored
  JSON (`jsonb`) does not preserve key order; the DB round trip stays
  identical to the file.
- **Audit finding, unfixed by design (#1407):** habitat's
  `etendre_points()` drops points whose commune has no EPCI (the three
  Breton island communes) before extending them to all levels, so DPE
  and DVF figures for island communes contribute to *no* level —
  commune included — while the RP/démographie sums include them at
  département/région. Fixing it would change published values, which
  this declaration slice forbids; it needs its own owner decision.
- The two DPE resources (and `prix_m2`) declare `repool` at commune too:
  the producer genuinely calculates their figures from finer rows
  (DPE diagnostics, DVF transactions) at every level, and the
  declaration states today's mechanism.
