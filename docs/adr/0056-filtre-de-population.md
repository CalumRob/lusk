# ADR-0056: A population filter defines a figure's population — author-set, three-valued, fixed for the reader

- **Status:** accepted — owner validated the #1089 trial live, 2026-12-14;
  implementation merged in PR #1429.
- **Related:** ADR-0046 (browser-only evaluation, amended #1077; one filter
  vocabulary), ADR-0051 (the figure grammar), ADR-0053 (the one computation
  law); CONTEXT.md « Filtre de population ».
- **Blocked follow-up:** #1445 — filtered aggregates beyond Moyenne poolée
  await the v2 catalogue declarations of how each statistic aggregates over
  members (the declaration question of #1378).

## Context

Figures needed to be *about* a restricted population independently of what
they plot. The owner's validated examples: a nuage of only rural communes,
without density used as any encoding; only communes above 20 000 inhabitants,
via a population Cellule that appears nowhere in X/Y/colour/size; a Bretagne
bar aggregated over only the communes above 10 000 inhabitants; whole EPCIs
included or excluded by an EPCI-level predicate when the rows are EPCIs.

The trial (#1089, validated live 2026-12-14) rejected four alternatives:

- **Encoding-linked filters** — a filter whose variable must be one of the
  figure's encodings. Rejected: every owner example needs a predicate
  variable that is plotted nowhere.
- **Reader-adjustable per-figure controls** — thresholds a reader moves in a
  published Cahier. Rejected: the population is the author's definition of
  what the figure is about; reader choice already has its own mechanism, the
  **Sélecteur** (#1276), a separate thing.
- **Greyed context** — excluded territories drawn greyed beside the kept
  ones. Rejected for the trial: excluded territories are not in the
  population, so on a Nuage they are absent — hidden entirely, not greyed,
  and not counted as non-tracées.
- **Guessed aggregation** — a filtered aggregate estimated from the members'
  values, units or support counts. Rejected: a mean of commune populations
  is not Bretagne's population, and the producer evidence counts
  (`support_count`/`denominator_count`) carry no declared aggregation
  semantics to reinterpret (#1445's live payload check).

## Decision

1. **Author-set, stored in the figure, defines the population.** The filter
   is part of the figure spec and applies before aggregation and before
   plotting; it does not hide encodings or plotted items. An absent or empty
   filter behaves exactly as a figure without one (no behaviour change, no
   subtitle change).

2. **Predicates on anything, combined by a typed expression stored
   verbatim.** A predicate targets any Cellule or any reference attribute
   from the published reference and registry (classe de densité, littoral,
   département, EPCI…), independent of the figure's encodings, each measured
   at a level (default: the figure's row level). Categorical/reference
   conditions are in-sets over several values (OR within the set); numeric
   Cellule conditions are `≥`, `≤` or between two bounds. Conditions are
   lettered (A, B, C…) and combined in one typed expression — ET/OU/NON or
   AND/OR/NOT, case-insensitive, parentheses accepted, groups nesting with
   no depth limit. **The typed text is what the figure stores, verbatim**,
   with the lettered conditions and an `auto` flag; the tree exists only at
   evaluation time and is never stored. Until the author types, the
   expression follows the conditions as `A ET B ET C`. Formule predicates
   are deferred to #1085. Evaluation is browser-only over planned reads
   (ADR-0046 as amended by #1077): predicate Cellules join the figure's read
   plan and its sources line, and changing a condition on an already-read
   Cellule, typing a bound or typing the expression never re-plans reads —
   reads depend on condition variables and levels only.

3. **Three-valued: missing is Inconnu, and Inconnu is never retained.** Per
   territory a predicate yields Oui / Non / Inconnu; a missing value (Cellule
   not published at that level, a Statut without a value, an absent row) is
   Inconnu. Kleene logic: `NOT Inconnu = Inconnu`; an AND needs every child
   definitely true; an OR passes on one definite true even if a sibling is
   Inconnu. Only a definite Oui at the top level includes a territory —
   Inconnu and Non both exclude there, but stay distinct inside the tree,
   which matters under NOT and nesting (`NOT(Non ∧ Inconnu)` is definitely
   true).

4. **Application by relation to the measured level.** A unit is judged at
   the level its condition is measured on, by relation to it: at the same
   level, the unit itself; below the measured level, its unique ancestor at
   that level (a commune is kept when *its EPCI* satisfies an EPCI-measured
   condition), resolved only from the reference, never fabricated; above
   the measured level, membership restriction — the row's members at the
   measured level (intermediate subunit levels included) are filtered
   before recomputing. When the reference cannot resolve a unique
   counterpart (ambiguous cross-level relations, a missing link), the
   condition is **neutral in its parent operator** — labelled, never
   silent. Relation resolution lives in one core function over the
   reference index, so the v2 reference can strengthen it without touching
   the engine.

5. **Each Préréglage declares how the shared filter applies**, decided in
   that type's own design session:
   - **Nuage** (cohort rows): inclusion plus membership. Excluded communes
     are absent (above).
   - **Barres** (explicit canvas composition): **membership only**. The
     filter never adds, removes, hides or reorders bars or segments — the
     author composes the list in the canvas. A segment whose territory
     aggregates members from a predicate's level recomputes over the passing
     members; a predicate at the segment territory's own level leaves its
     published value untouched.
   - Courbe, Composition, Distribution, Classement and Carte: application
     mode deferred to each type's design session (#1086). The expression
     engine and storage are shared in core from the start.

6. **Reader context composition.** Shown rows are **(comparison group ∪
   focal) ∩ passes-the-filter** when a comparison group applies; otherwise
   the whole cohort ∩ passes-the-filter. The filter applies to
   comparison-group territories too — no exemptions. A focal territory that
   fails the filter is absent; one that passes keeps the existing
   always-include-and-highlight behaviour. **A reader cannot change a
   published figure's filter**; reader-adjustable choice remains the
   Sélecteur (#1276).

7. **Filtered aggregates: recomputed only from declared composantes, else
   absent.** A filtered aggregate is recomputed over the passing members by
   the one ADR-0053 law shared with the Atelier — today only **Moyenne
   poolée from served composantes**. Without them the value is honestly
   absent (« Valeur non calculable pour un sous-ensemble filtré. » — a
   non-tracée reason on Nuage, a missing segment / « non disponible » bar
   keeping its place on Barres): never a guessed mean of values, and never
   a silent fallback to the unfiltered published aggregate. There is no
   second implementation of the law.

8. **Subtitle visibility is hard-linked to `display.subtitle`.** When a
   filter exists and the subtitle is still auto, the subtitle slot carries
   a faithful recursive verbalization of the tree (« et »/« ou » between
   group children, parentheses around nested groups, « hors … » for NOT),
   worded with Cellule labels and reference names, never codes, and with no
   count (the count would go stale across reader contexts; it lives in the
   authoring panel only). The first active filter sets `display.subtitle`
   **on**; from then on the Afficher toggle is authoritative — the author
   can turn the generated subtitle off, and later filter edits do not force
   it back on. No derived visibility. An author-written subtitle
   (`auto: false`) wins and replaces the generated description entirely.

## Addendum (owner, 2026-12-16) — Barres filters are stored per segment

Decision 5's Barres application is refined without changing the engine:
- A Barres population filter is stored on each **segment** of a bar
  (`FigureBarSegment.filtre`), not on the bar. A segment's effective filter is
  the figure filter ∧ its own segment filter, evaluated by the same Kleene
  engine; absent or free on either side leaves the other alone.
- Two segments of one bar may therefore retain different members and recompute
  different values; the bar's canvas — bars, segments, order — is still never
  changed by a filter.
- The former per-bar storage (`FigureBar.filtre`, #1453) is superseded. A
  legacy document migrates only through `normaliserPartBarres`, which copies
  the legacy filter to every segment of that bar as independent copies;
  current-shape documents reject a bar-level filter and validate each
  segment's filter.
- Generators keep whole-bar replication correlated by pile (same source,
  level and placement): each source segment retains members under its own
  filter, and a member bar contains exactly the source segments that retained
  that member (partial stacks are honest, never completed). A Courbe keeps
  the figure filter alone.

## Consequences

- Filtered aggregates are honestly absent for every indicator that does not
  yet serve declared composantes, until #1445 lands the v2 aggregation-kind
  declarations (counts summed, shares pooled, …) as published facts the app
  consumes. « Absent until declared » is a feature, not a gap to paper over
  with a mean.
- The engine seam is core (`app/src/cahier/figure/core/filtre.ts`): the
  serialized types, three-valued evaluation, verbalization and
  level-relation effects live there once; no type-specific rule lives in it
  beyond the common mechanics. Each Préréglage declares its application on
  top, and catalogue-declared composantes will map in at the existing
  recompute seam when #1445 lands — the law itself never moves.
- A filter can be authored and stored on types whose application mode is
  not yet decided (#1086) without deciding it early: storage and engine are
  shared, application is per-type.
- In a published Cahier the population is fixed. Changing it is the
  author's edit in the Atelier, not a reader control; the Sélecteur keeps
  sole ownership of reader-adjustable choice.
- Greyed context is not current behaviour anywhere the filter applies. If
  live use ever demands it, it is a new decision recorded here — not a
  rendering toggle smuggled into one type.
