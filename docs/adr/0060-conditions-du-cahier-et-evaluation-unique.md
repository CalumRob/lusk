# ADR-0060: One list of Conditions per Cahier, the Règle de Modèle and one Évaluation du Cahier

- **Status:** accepted — owner decisions 2026-12-29 (design session after the live check of
  #1638/#1639 and an engine audit).
- **Supersedes (in part) ADR-0059:** decision 1 (Conditions defined per Règle and per Choix),
  decision 2's Rang group « defined like a figure's population » (now a Filtre over the Cahier's
  Conditions), decision 5 (« Its Conditions are defined once on the Choix »), decision 7 (Branches
  stacked in « Modifier »; « Conditions de la Page… » panel) and the rejected option *Branches as
  tabs*. ADR-0059 decisions 3, 4, 6, 8, 9 and 10 stand.
- **Amends ADR-0056/0057:** a Filtre de population's predicates are Conditions of the Cahier's
  list; the Filtre itself is only an expression over their letters.
- **Related:** ADR-0046, ADR-0051, ADR-0053; CONTEXT.md « Condition », « Règle », « Modèle »,
  « Page de territoire », « Évaluation du Cahier », « Filtre de population »; issues #1629, #1634,
  #1645, #1275.

## Context

The first implementation of ADR-0059 (#1630–#1633) evaluated correctly — an audit recomputed 27
cases by hand, all matching — but the owner's live check found the authoring unusable (the Rang
editor did not show where to pick the indicator; Choix tools and stacked Branches made testing
tedious), and its data loading had been redesigned several times in a day: seven separate
mechanisms answered « is this still loading? », and Pages flickered before reads started (#1645).
Conditions were also retyped in every Règle, every Choix and every figure filter. Meanwhile the
territory page's direction became explicit: no longer one page per Thème, but a grid of published
Modèles the reader picks from.

## Decisions

1. **One list of Conditions per Cahier, with permanent letters.** Every Condition of a Cahier —
   whether first written in a figure's Filtre de population or, on the owner's dev server, in a
   Règle — joins one list, where its letter (A, B, … Z, AA, AB…) is its name everywhere in that
   Cahier. A letter is never reused, so an expression never silently changes meaning; a Condition
   still used by an expression cannot be deleted, and the editor shows where each is used.
   Conditions are created and edited where they are used; the list can also be reviewed whole.

2. **A Filtre or a Règle is only an expression over those letters, empty by default.** Empty means
   no restriction for a Filtre de population, no Règle for a Page or a Modèle, and « incomplete »
   (never matching, flagged in « Modifier ») for a Branche other than « Sinon ». Labels and
   sentences show the letters with the Conditions' names.

3. **Readers see Conditions only through figure filters.** Règles, Choix and the Règle de Modèle
   stay dev-only (ADR-0059 decision 7). Conditions relative to the territory (« même EPCI que le
   territoire »…) are offered in Filtres, not in Règles, where the territory would be compared
   with itself.

4. **The Règle de Modèle.** A Modèle may carry one Règle; it decides whether the Modèle is offered
   in a territory's **Page de territoire** (the grid of published Modèles). Not Oui ⇒ not offered,
   and opening the Modèle directly for that territory says it does not apply. In the Atelier the
   Modèle stays editable, with a notice.

5. **Rang** is a way of judging an Indicateur Condition, not a kind of its own in the selector:
   Indicateur → Valeur \| Rang; in Rang mode, Parmi → Comparaison replaces the bounds.
   Switching keeps the Indicateur (and its measured level) and resets the rest. **Parmi** is
   a territorial scope relative to the territory being ranked itself: the territories of the
   measured level sharing its own values for the chosen published reference categories
   (none = the level entire). It is not an expression over Condition letters — authors no
   longer create Conditions just to describe the group (owner design decision, #1656 round 11,
   superseding the Filtre-over-letters wording above; UX shape from round 6). The ADR-0053
   law is unchanged.

6. **Choix in « Modifier »: one Branche at a time, by tabs.** The default tab is the Branche that
   applies to the current territory, so « Modifier » and « Aperçu » paginate alike; the author
   switches tabs to edit another case, which is marked as not the one the territory would see.
   Reverses ADR-0059's rejection of tabs: stacked Branches made pages longer than what readers see
   and lost which content belonged to which case.

7. **One Évaluation du Cahier per (Cahier, territory).** It knows every fact the Cahier needs —
   figures' Cellules, Conditions' Cellules, and territory outlines for maps (the static
   `/data/*.geojson` geometries) — reads each once, and holds an explicit state per fact
   (loading, read, failed). Figures, Pages, Choix, the Règle de Modèle and, later, Sources, every
   Format and reader copies all read from it; none keeps its own loading state.

8. **Loading is never Inconnu; failure is never silent.** While a fact loads nothing depending on
   it is decided: content keeps its place with a placeholder, so the sommaire and pagination never
   jump and « aucune page ne s'applique » never flashes. A failed read makes what depends on it
   Inconnu (absent, per ADR-0059) and always shows a message with « Réessayer »; retry happens
   only on request. A fact that simply does not exist for the territory is absent without a
   message.

9. **No migration of existing Cahiers.** Nothing of value uses the earlier format; it fails like
   any invalid file.

## Considered options

- *Conditions local to each Règle, Choix and Filtre* (ADR-0059) — rejected: thresholds retyped,
  several editors to design, the same fact evaluated many times.
- *Named Populations shared by figures* — rejected in favour of sharing Conditions: a new concept
  and a new screen, when reusing the tests already removes the retyping.
- *Letters local to each expression* — rejected: the same Condition would be B here and A there.
- *Two lists (figure Conditions, Règle Conditions)* — rejected: a density threshold used by a
  Règle and a figure would live twice.
- *Repairing the existing read orchestration* — rejected by the audit: its state was scattered
  over flags and counters; the evaluation core and the read planners are kept.

## Consequences

- The Cahier's stored format changes (Conditions at Cahier level; expressions everywhere).
- The pure evaluation core, the ADR-0053 rank law, the threshold rule and the expression parser of
  #1630–#1633 are kept; the read orchestration is replaced by the Évaluation du Cahier.
- The figure mark interface for declaring reads stays stable, so new marks (a map) are added
  without touching the engine.
- Delivery order: Évaluation du Cahier (absorbing #1645) → Conditions list and expressions →
  Règles de Page and de Modèle → Rang → Choix by tabs; then the Page de territoire grid, reader
  copies (#1634), the PDF and Sources (#1275).
