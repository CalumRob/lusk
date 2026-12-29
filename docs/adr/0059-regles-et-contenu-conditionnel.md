# ADR-0059: Règles — conditional content in a Modèle (Choix and Règle de Page)

- **Status:** accepted — owner decision 2026-12-27 (grilling session). **Superseded in part by
  ADR-0060** (2026-12-29): decisions 1, 5 and 7, the Rang group of decision 2, and the rejected
  option « Branches as tabs ».
- **Amends:** ADR-0051 decision 4 (« Text is static; numbers are bound »): an owner-written
  Modèle may now choose what it shows from published facts about the territory, through a
  closed rule language. Text inside each branch stays static.
- **Supersedes:** the owner decision of 2026-12-07 on levels of a Modèle (a Page declares the
  levels it applies to; no attribute per element and no container) — replaced by the optional
  **Règle de Page** below. The rest of that decision stands: a Figure or inline number whose data
  is not published at the territory's level is simply absent.
- **Related:** ADR-0051, ADR-0052 (the document schema), ADR-0053 (the one computation law,
  ranks included), ADR-0056 and ADR-0057 (Filtre de population, populations per figure);
  CONTEXT.md « Règle », « Condition », « Choix », « Branche », « Modèle », « Filtre de population »;
  issues #1275, #1280.

## Context

A territory page is a Modèle applied to a territory, and its wording is the same for every
territory (ADR-0051 decision 4). Writing the first real Modèles, the owner needs wording, figures
and images that depend on the territory: « say X if it ranks high on A but low on B, Y if high on
both, Z if low on both », over any number of facts, with freely chosen thresholds and contexts —
and some figures or images are only worth showing under such conditions. ADR-0051 had rejected
conditional template text « for now » because it becomes a programming language, and left a
dev-only form open for later. Since ADR-0057 there is no page-wide comparison group, so « high »
cannot silently mean « high in the page's group »: the author must say against what.

## Decisions

1. **A Règle is a set of Conditions combined by one expression.** Each Condition has a letter
   (A, B, C…) and an optional name; the expression combines letters with ET / OU / NON and
   parentheses. Evaluation is three-valued — Oui / Non / Inconnu, Kleene logic — and only a
   definite Oui matches: a missing fact never satisfies a Règle.

2. **Conditions are free, from an open set of kinds** (a registry: adding a kind is one entry and
   its editor, nothing else). The first kinds:
   - **Niveau** — the territory is a commune, an EPCI, a département, the Région;
   - **Attribut** — a Catégorie territoriale or an Appartenance;
   - **Valeur** — a published Cellule against the Filtre de population's thresholds (at least a
     minimum, at most a maximum, or between both, bounds included — amended 2026-12-28: the first
     wording « ≥, <, between » was arbitrary; one threshold vocabulary and one shared editor for
     Règles and Filtres);
   - **Rang dans un groupe** — the territory's rank for a published Cellule within a group defined
     like a figure's population (a Filtre de population, relative predicates allowed, e.g. « the
     communes of its EPCI »): top or bottom X %, or rank ≤ n / ≥ n.
   Attribut, Valeur and Rang may be measured on the territory or on one of its ancestors (its
   EPCI, its département).

3. **Rank uses the one ADR-0053 law.** Rank 1 is the highest value, ties share the best rank
   (1, 1, 3). « Top X % » is rank ≤ X % × group size (43 communes, top 10 % → ranks 1–4); « bottom
   X % » counts from the lowest value. Territories without a value are not counted in the group.
   The rank is Inconnu when the territory has no value, is not in the group, or fewer than two
   territories of the group have a value. « Haut » means a high value or rank, never « better »:
   a Règle has no direction; the wording of the branch carries the judgement.

4. **A Règle is a separate concept from the Filtre de population, with one shared evaluation
   core.** The Filtre keeps its figure semantics (relations to ancestors and members, inclusion vs
   membership per Préréglage). « Does territory T satisfy this condition — Oui / Non / Inconnu? »
   has a single implementation used by both, so a threshold or a missing value cannot read
   differently in a figure and in a sentence about the same territory.

5. **The Choix.** A node of the Cahier document holding ordered **Branches**. Its Conditions are
   defined once on the Choix; each Branche has an optional name and an expression over them. The
   first Branche whose expression is Oui is shown; the last Branche, « Sinon », always exists, may
   be empty, and may be renamed. A Branche holds anything a Page holds except another Choix (one
   level; nesting is expressed by the expression). Showing a figure only under a condition is a
   Choix with one Branche and an empty « Sinon ».

6. **The Règle de Page.** A Page may carry one Règle in the same language. When it is not Oui, the
   Page is absent for that territory — from the sommaire, the pagination and every Format. This
   replaces the per-Page level declaration: « Communes et EPCI » is a Règle with one Niveau
   Condition.

7. **Editing, dev server only.** Choix and Règles are created and edited only in the owner's dev
   build, like « Enregistrer dans le dépôt » (#1279); the production bundle carries none of the
   editing UI. Branch contents are written like the rest of the Page, with the same toolbox. All
   actions live in the toolbox (ADR-0051 amendment 2026-12-05: nothing drawn on the content is a
   control): a « Choix » group (Conditions…, add / move / rename / delete Branche), « Conditions de
   la Page… », « Insérer un choix », « Mettre sous condition » (the selection becomes the first
   Branche). In « Modifier », Branches are stacked under label-only headers (name or expression),
   the Branche that applies to the current territory is marked, and the Conditions panel shows each
   Condition's value for the territory; a Page whose Règle fails stays visible, dimmed, with its
   Règle under its title and a mark in the sommaire. « Aperçu » shows only what applies.
   (Amended 2026-12-28.) The Conditions editor and the Filtre de population editor share their UI
   components — lettered condition cards, variable picker, measurement level, category and
   threshold controls, expression field — so the Atelier has one way to write a condition; each
   adds only what is its own (Niveau and the value for the territory for a Règle, the retained
   count for a Filtre).

8. **Without a territory nothing is evaluated.** Règles de Page are ignored and each Choix shows its
   « Sinon » — the one Branche written to hold for any territory — in « Aperçu »; « Modifier »
   shows every Branche without a mark.

9. **Readers.** Règles are evaluated everywhere a published Modèle is read. A reader's copy opened
   with « Ouvrir dans l'Atelier » freezes, for now, each Choix to its current Branche (« Sinon »
   without a territory) and drops Règles de Page that are not Oui. Keeping working Choix in
   reader copies is reserved: the stored format does not change, only a locked production editor
   view would be added.

10. **Sources.** The Sources page also lists the sources of every Cellule used by the Conditions
    evaluated for the territory (Règles of the Pages shown and of their Choix), by the same law as
    the rest of the page. Reader text still renders no citation.

## Considered options

- *A condition on each element* — rejected: X / Y / Z would be three rules kept exclusive by hand,
  with no guaranteed fallback, and a paragraph and its figure would carry copies of one rule.
- *A wrapper with one rule* — rejected for the same exclusivity and fallback reasons.
- *Branches as tabs* — rejected: variants could not be compared side by side.
- *A « position » with labelled bands* (measure + population + value or rank + bands) — rejected by
  the owner as less free than independent conditions; several Branches with different thresholds
  express levels.
- *The Règle as a Filtre de population applied to one territory* — rejected as a concept (figure
  semantics would leak into rules); kept as a shared evaluation core.
- *Conditions per Branche* — rejected: the same Condition would be copied between Branches.
- *Without a territory, evaluate as Inconnu* — rejected: every Choix would fall to « Sinon » and
  every conditional Page would vanish while the owner writes.
- *Working Choix in reader copies from the start* — deferred (decision 9).

## Consequences

- The per-Page level declaration planned for #1280 is not built; #1280 evaluates Règles de Page
  instead (or ships before them with every Page applying).
- The shared condition-evaluation core is extracted from the Filtre de population code before the
  Règle builds on it; the Filtre's behaviour does not change.
- A new Condition kind is a registry entry with its editor and its tests; the owner expects to add
  kinds while experimenting.
- A Rang Condition reads its group's values through the existing semantic client, planned with the
  Page's other reads.
- A Modèle still binds only published Cellules: Conditions read published facts, never Formules.
