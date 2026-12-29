# ADR-0062: One Éditeur de figure — draft on the left, mark-declared sections on the right

- **Status:** accepted — owner decisions 2026-12-30 (grilling session, after the Carte authoring
  prototype).
- **Amends:** ADR-0058 — the Brouillon de figure now also holds presentation; the Présentation de la
  figure (#1608), which applied live without a Brouillon, is merged into the one editor.
- **Retires:** the separate data dialog and Présentation dialog as two surfaces; the toolbox's quick
  colour Variantes (#1614) and its figure Données / Repère sections.
- **Related:** ADR-0058, ADR-0060 (Conditions du Cahier — the Population section hosts its filter
  editor), ADR-0061 (the Carte figure); CONTEXT.md « Éditeur de figure », « Brouillon de figure »,
  « Contours », « Remplissage », « Cadre »; `app/src/cahier/figure/README.md`.

## Context

A figure is edited today in two dialogs sharing one skeleton (`SqueletteDialogueFigure.vue`): the data
dialog (a Brouillon committed at « Valider ») and the Présentation (applied live), plus quick colour
actions in the toolbox. Prototyping the Carte's authoring (three variants on one route) showed the
owner preferring a layout where the figure fills the left of a large modal and the controls stack as
collapsible sections on the right. That layout is not map-specific, and maps exposed that most
« shared » dimensions (Couleurs, Axes, Territoire(s)) do not apply to every mark.

## Decisions

1. **One modal, the Éditeur de figure**, titled « Modifier la figure » (« Ajouter une figure » when
   inserting). Nearly full-window on desktop: the figure's live draft on the left, sections on the
   right. On a phone (the shared ≤ 760 px breakpoint): the draft pinned at the top (~35–40 % of the
   height), sections scrolling below, Valider / Annuler in a fixed footer.
2. **One Brouillon, one « Valider ».** Data and presentation edits join the same draft; the left
   canvas shows it live; « Valider » commits once through the Cohérence de figure as one undo step;
   « Annuler » discards the whole session.
3. **Every change to a figure happens in the editor.** No quick actions in the toolbox. Three ways
   in: double-clicking the figure, the figure button at the top of the toolbox (insert, or modify
   when a figure is selected), and a cog before « Dupliquer » in the toolbox's figure part, which
   then holds only cog, Dupliquer and Supprimer.
4. **Sections are a mark facet.** Each mark's descriptor declares its ordered sections, drawn from
   shared blocks: Données (mark-specific contents), Population (the filter editor as a black box,
   ADR-0060), Territoire(s), Couleurs or a Carte's Remplissage, Contours, Cadre, Axes, Ligne de
   repère, Éléments, Mise en page, Style. The host knows only the Type row, the layout and the order.
   Several sections may be open at once; each header summarises its state.
5. **The draft renders at its real size in the Cahier's current Format**, scaled down if it does not
   fit, with a preview-only Format switcher (Web, A4, Diapositive, Téléphone) that is not stored and
   does not change the Cahier's Format.
6. **Order:** the editor ships before the Carte's app side (the Carte's pipeline geometry may proceed
   in parallel), moving every existing mark at once through the shared skeleton and host — never two
   dialog systems side by side. It merges after #1654 (Conditions du Cahier).

## Considered options

- *Two regimes in one modal* (drafted data, live presentation) — rejected: « Annuler » would undo
  half of a session.
- *Everything live, no draft* — rejected: it drops ADR-0058's single commit and lets data pass through
  incoherent intermediate states.
- *Keep toolbox quick actions (Variantes) beside the editor* — rejected by the owner for one path to
  every change.
- *The Carte pilots the new modal, other marks later* — rejected: two dialog systems and two ways of
  committing presentation for a while.
- *A dedicated Carte dialog only* — superseded: its layout is right for every mark.
- *A fixed set of shared sections* — rejected: Couleurs, Axes and Territoire(s) do not apply to every
  mark (the Carte has Remplissage, Contours, Cadre instead).

## Consequences

- `DataChooser.vue`, `DialoguePresentationFigure.vue` and the skeleton are reshaped into one host;
  presentation operations become figure operations on the draft.
- The figure README gains a fifth facet, sections, with its registry and guard test.
- The toolbox's figure part shrinks to cog, Dupliquer, Supprimer; Variantes de couleur and its
  « Plus… » are removed.
- The visual gate and the owner's live check apply (a new surface for every mark).
