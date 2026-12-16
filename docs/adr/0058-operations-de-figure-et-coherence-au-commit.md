# ADR-0058: A Figure changes through operations; its consistency rules apply once per commit; marks plug in by descriptor

- **Status:** accepted — owner decision 2026-12-16 (grilling of #1519).
- **Related:** ADR-0051 (the figure grammar), ADR-0056 (Filtre de population);
  CONTEXT.md « Figure », « Préréglage de figure », « Brouillon de figure »,
  « Cohérence de figure »; issues #1519, #1496.

## Context

A Figure de Cahier was changed by three separately written paths: inline
handlers in the Atelier toolbox (`DocumentEditor.vue`), the data dialog
(`DataChooser.vue`), which assembled a whole spec from a dozen refs at
« Valider », and the Barres/Courbe draft functions. The rules that keep a figure
consistent were tied to the path, not to the change: the palette was purged only
on the dialog's Valider, the subtitle switched on with a new filter only inside
`applyFigureSpec` (and not at all when a figure was inserted outside
« modifier »), and the document's legend entries followed the colours only after
some handlers. Upcoming Atelier operations (#1084, #1276, #1481, #1489, #1083) and
a third caller (#1496, figures from a reader's sentence) would have widened the gap,
which breaks the standing rule of no two implementations of the same operation.

## Decisions

1. **Operations are the only way to change a Figure.** A module of pure, named
   functions over `CahierFigureSpec` is used by the toolbox, the data dialog and
   any future caller. No caller edits a spec by hand.
2. **Rules that depend on before → after live in one commit law, not in each
   operation.** `commettreFigure(avant, apres)` (the **Cohérence de figure**)
   holds them: the colours are purged when the Couleur Cellule changes, and the
   subtitle switches on when the figure gains a Filtre de population. The editor's
   single figure writer applies it on every commit, whatever the caller, then
   synchronises the document's legend entries.
   *Rejected: rules inside each operation.* The dialog's draft would fire them at
   every click: choosing Couleur A → B → A would lose the palette, and adding and
   then removing a filter would leave the subtitle on. Both are visible changes,
   while the net change is nil. *Rejected: operations taking the committed spec as
   a second argument.* It gives the same result as the commit law but threads two
   specs through every signature.
3. **The data dialog's draft is a Brouillon de figure per mark** (`point`, `bar`,
   `line`), each built only by operations from the committed spec (or a new one).
   Switching Préréglage switches the active draft, so each mark's work is kept for
   the session without special code. « Valider » commits the active draft through
   the Cohérence. UI-only state (active encoding, search, selection in progress,
   filter editing scope) stays in the component.
4. **Undo is unchanged:** one document undo step per commit. The draft has no
   history of its own, and « Annuler » discards it.
5. **Marks plug in by descriptor.** Each mark the editor knows has one descriptor in
   its own folder: empty draft, where its part lives in the spec, its operations,
   its repère slot, its colour kind, its legend source, whether it is complete
   enough to validate, and its dialog panel. Shared operations and the dialog
   dispatch through the descriptor. No `spec.bars` / `spec.courbe` branch remains
   in the operations, the editor or the dialog. A contract test fails when a
   Préréglage's mark has no descriptor. The descriptor is keyed by **mark**, never
   by a « type de figure » (CONTEXT.md avoids the term): a new Préréglage reuses its
   mark's descriptor, and only a new mark adds one. #1519 covers the editing layer.
   Composition/reading, rendering and persistence join the same seam in follow-up
   tickets.
6. **The persisted spec shape does not change.** There is no document migration.

## Consequences

- The same change from the toolbox and from the dialog yields the same spec, and
  this is tested.
- Each rule is tested alone, on the operation or on `commettreFigure`, with no
  component mounted.
- A new Atelier operation is a new operation, not a new handler. A new mark is a
  new descriptor plus its registration.
