# ADR-0057: A figure's population is authored per figure — no page-wide comparison context in the Atelier

- **Status:** accepted — owner decision 2026-12-14, validated live;
  relative predicates merged in PR #1464 (for #1463) and the removal
  of the page comparison group in PR #1466 (for #1465), 2026-12-15.
- **Supersedes:** ADR-0056 decision 6 (reader-context composition) and
  the page-group anticipation in its decision 5. Everything else in
  ADR-0056 stands — including decision 6's rule that a reader cannot
  change a published figure's population.
- **Related:** ADR-0046 (browser-only evaluation), ADR-0051 (the
  figure grammar), ADR-0053 (the one computation law), ADR-0056;
  CONTEXT.md « Filtre de population », « Sélecteur ».

## Context

ADR-0056 anticipated a page-level comparison context: a comparison
group shared by a page's figures, composed with each figure's filter
when the page is read. Building the Atelier against that anticipation
showed its cost: a page-level restriction silently narrows every
figure on the page, so no figure is about exactly the population its
author chose. The population is then defined twice — once on the
figure, once on the page — and the page's half is invisible where the
figure is authored. Two things made the anticipation unnecessary.
Relative predicates (#1463, PR #1464) let a figure's own Filtre de
population already be expressed relative to the Cahier's territory,
per figure, where the author sees it. And the owner's live trials of
2026-12-14 confirmed that figures read naturally when each carries
its population with it.

Three alternatives were considered and rejected:

- **The page group as a mandate** — every figure on a page restricted
  by the page's comparison group. Rejected: it is the anticipation
  above; the author cannot state a figure's exact population where
  the figure is written.
- **Option B — the page group as default, with a per-figure opt-out.**
  Rejected: figures that opt out and figures that do not drift into
  two populations with no visible marker of which is which — a
  widening gap between otherwise identical figures — and the page is
  still a concept the author must reason about for each figure. A
  default that must be escaped figure by figure is a mandate with
  friction.
- **A reader per-figure toggle.** Rejected as a built feature, for
  ADR-0056's reason: the population is the author's definition of
  what the figure is about. Reserved, not built: a Sélecteur over
  populations the author has listed for a figure — reader choice
  between author-defined populations, never reader redefinition of
  one. If it is ever built, it is a new decision on the Sélecteur's
  terms (ADR-0056, #1276), not a toggle added here.

## Decision

This ADR is recorded at principle level. It deliberately does not
freeze UI-sentence-level mechanics — how a header presents a
population, how rows are worded, which control carries which choice.
Those are presentation decisions, revisable without revisiting this
one; what follows is the law they must serve.

1. **There is no page-wide comparison context in the Atelier.** No
   page-level group restricts what a figure shows, by default or by
   mandate. A page is a document; it is not a population.

2. **A figure's population is authored per figure.** The figure's
   Filtre de population (ADR-0056, relative predicates included) is
   its population: the cohort at the figure's level narrowed by that
   filter, and nothing else. Prose and figures alike can therefore
   name the exact population they are about, because the author
   states it on the figure itself.

3. **The Cahier territory is a focal highlight, never an inclusion
   rule.** When the territory belongs to the figure's population it
   is highlighted; when the figure's filter excludes it, it is
   absent. There is no always-include exemption — inclusion is the
   filter's verdict, highlighting is the territory's presence in it.

4. **A reader cannot change a published figure's population.** This
   is ADR-0056 decision 6's reader rule, carried over unchanged;
   only its group-composition mechanics are superseded.
   Reader-adjustable choice remains the Sélecteur (#1276) — over
   options the author lists, in the Sélecteur's own terms.

5. **Explicit compositions keep their kind.** Barres remain the
   author's canvas composition under ADR-0056 decision 5: the list
   of bars is authored, the filter restricts membership only.
   Option D changes nothing about what an explicit composition is.

## Consequences

- A figure's population is stated where the figure is authored and
  can be read off the figure itself; no page state composes it at
  read time. Authoring a figure « about » a population and saying
  so in its prose are the same act.
- Production territory pages (the fiches) keep their comparison
  context untouched until the themes→models refurbish retires
  them — a separate track. This ADR governs the Atelier; it does
  not redesign the fiche, and shared code the production paths
  still consume stays until that track removes it.
- The population an inline number's rank is computed in is still
  to design (#1275). It can no longer silently be a page group;
  #1275 defines it in its own session, in per-figure terms or not
  at all.
- Filtered aggregates remain blocked on #1445 exactly as ADR-0056
  decision 7 left them: recomputed only from declared composantes,
  honestly absent until then. Nothing here changes that.
- Greyed context (ADR-0056) is unaffected: excluded territories
  are absent from a figure's population, not drawn beside it. If
  live use ever demands greyed context, it remains a new decision,
  not a rendering toggle.
