# ADR-0054: Per-level derivation declaration — no default, completeness checked

- **Status:** accepted — owner decision, 2026-12-11 (relaxation of
  ADR-0053 decision 3); foundation slice #1407.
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
   - `source` — the source publishes at this level; the figure is the
     source's for this territory. **Gloss (settles design-note finding
     D3, #1360):** summation over the resource's own *coordinate cells*
     (NAF divisions, APET × establishment-size band, age brackets) is the
     resource's **definition**, present at every level, and is **not** a
     derivation. The field answers "where did *this territory's* figure
     come from", not "what arithmetic ran last". Hence `effectifs_salaries`
     at commune is `source` even though the producer sums divisions.
   - `sum` — sum over the member **communes** of that territory's figure.
     Never over an intermediate level: a département is a sum of
     communes, not of EPCIs.
   - `weighted_mean` — mean over member communes with the **declared
     weight** (`weight` required, e.g. `population`).
   - `repool` — recomputed from a **declared finer grain** (`grain`
     required) because the statistic does not compose: `prix_m2` from raw
     DVF transactions (`dvf_transactions`) at every aggregated level,
     AEDAR presets from address rows (`address_rows`).
   One declaration of the vocabulary in code (`MODES_DERIVATION` in
   `forme_commune.R`), consumed by the validator; an invented term, a
   `weighted_mean` without a weight, or a `repool` without a grain fails.
3. **Completeness is machine-checked.** `ecrire_forme_commune()` refuses
   a descriptor that fills a level without declaring its derivation
   there, and refuses a declaration for a level outside the filled set.
   The check runs against the types of the actual targets (always
   supplied by the graph and by `publish`, and again on the DB reader),
   never guessed from codes. This is the property a default cannot have,
   and it replaces audit-by-discipline.
4. **No value changes in this slice.** The audit of the 14 existing
   resources (habitat 7, démographie 7) declares what the code does
   today: démographie and the habitat RP stock are pipeline sums of
   communes (`source` at commune, `sum` above); `prix_m2` and the two
   DPE resources re-pool rows at aggregated levels (`repool`); no
   current resource uses `weighted_mean`. `prix_m2` is the standing
   counter-example that justifies the no-default rule and belongs in
   every future producer's review checklist.
5. **One helper per derivation.** Resources needing the same derivation
   share one helper in `ressources_commun.R`
   (`derivation_somme_communes()`, `derivation_repool(grain)`) — never
   two producers writing their own sum.
6. **Served verbatim.** The descriptor is stored as JSON in v2 and
   served unchanged by API v2: a fact of the resource, not a presentation
   choice. The API does not recompute or default it.

## Considered options

- **Contract-level default with exceptions.** Rejected: already false
  for `prix_m2`, and uncheckable — each new exception would be invisible.
- **Derivation computed/stated at publish time.** Rejected: the producer
  is where the derivation actually happens; stating it there makes the
  completeness check a build refusal, not a publication surprise.
- **Open vocabulary (free text).** Rejected: unsearchable and
  unvalidatable; four terms cover every audited case, and a fifth case
  should visibly fail until the vocabulary is amended here.

## Consequences

- Every future producer declares its levels or cannot be written;
  futures levels (zonage, #1399) are refused until declared — loud, by
  design.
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
- The two DPE resources declare `repool` although weights compose: the
  producer genuinely re-sums DPE rows per territory rather than summing
  commune weights, and the declaration states today's mechanism.
