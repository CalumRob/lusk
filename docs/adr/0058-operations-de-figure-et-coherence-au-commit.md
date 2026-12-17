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
   tickets. **One facet per layer** (owner, 2026-12-16): each layer owns a small
   interface and its own registry keyed by mark (édition, composition, rendu,
   persistance). Each mark's facets are separate files in that mark's folder. One
   contract test fails when any Préréglage's mark lacks any facet. Adding a mark is
   still "one folder plus its registrations", and slices on different layers never
   edit the same files.
6. **The persisted spec shape does not change, with one exception (decision 9).**
   There is no other document migration.

### Amendment 2026-12-16 (owner, after the first attempt at the dialog slice)

The dialog's three old assemblies did not agree with each other or with the
toolbox. For example, re-validating a Nuage dropped its repères, and changing the
Couleur Cellule wiped the mark colour in the dialog but not in the toolbox. These
differences are **evidence, not constraints**: the intended rule is decided once,
and both paths follow it. "No visible change" does not protect a mistake.

7. **The Cohérence de figure rules** (one place, every caller):
   - Couleur Cellule changed or removed → the colour scale and the category
     colours go; the mark colour stays.
   - An axis's Cellule changed (Nuage x or y) → that axis's repère goes; the other
     repères stay (no path deletes all repères any more). Barres and Courbe have no
     single Cellule per axis: their repères live in their own part and change only
     through that part's operations.
   - A Filtre de population gained → the subtitle turns on.
   - A filter with no conditions is the same as no filter.
   - A figure carries only its own mark's part (`bars` or `courbe`).
8. **Switching mark in the dialog** carries over everything that applies cleanly:
   level, Filtre de population, texts, display, alignments and colours (mark
   colour, category colours, scale). Cellules, repères and the old mark's part do
   not carry over; they stay in that mark's Brouillon for the session. **Stored
   category colours apply by key**: every mark uses only the keys matching its own
   categories and leaves the others dormant (the Nuage is aligned on Barres and
   Courbe), so a carried colour shows wherever the same category exists and never
   leaks elsewhere. A scale applies wherever the mark's Couleur is numeric.
9. **Couleur is an encoding on every mark.** Barres and Courbe stop storing a
   separate `colourSource`. Their Couleur lives in `encodings.colour`, like the
   Nuage's, as one of: a Cellule, a reference attribute, or the former choice
   `{ kind: 'source', par: 'territoire' | 'cellule' }`. Saved figures are migrated
   on read (`colourSource` → `encodings.colour`, as `normaliserPartBarres` already
   migrates parts). A Couleur variable on Barres or Courbe is read at the territory
   of each bar segment or series: a numeric Cellule gets a scale, a categorical one
   gets category colours. Stacked segments that share a colour are told apart by
   the existing per-segment alpha set by the author (formerly demi-teinte, #1489); nothing automatic. The Barres/Courbe toolbox colour
   switch goes; the dialog has a Couleur tab for every mark. Each mark's model builds its own colour targets (resolved territories, generated members, filters); the colour composition law itself (scale, categories, legend entries) is shared, not re-implemented per mark.

## Consequences

- The same change from the toolbox and from the dialog yields the same spec, and
  this is tested.
- Each rule is tested alone, on the operation or on `commettreFigure`, with no
  component mounted.
- A new Atelier operation is a new operation, not a new handler. A new mark is a
  new descriptor plus its registration.
