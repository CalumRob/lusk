# ADR-0052: A Cahier is stored as the editor's document

- **Status:** accepted — product owner, 2026-12-05.
- **Amends:** ADR-0051 decision 1 (structure, already amended 2026-12-05) and decision 10 (what the
  stored JSON is); settles the storage question that amendment left open.
- **Related:** ADR-0046, ADR-0051; CONTEXT.md « Cahier », « Tableau », « Texte d'un Cahier »,
  « Couleur prédéfinie », « Feuille / Diapositive », « Lien de partage ».

## Context

Since the 2026-12-05 amendment of ADR-0051, a Cahier Page is one document edited with Tiptap
(ProseMirror). Tiptap reads and writes its own document JSON: a tree of typed nodes (paragraph,
heading, list, table, row, cell…) with marks (bold, colour…) and attributes. The current Cahier
codec (`app/src/cahier/cahier.ts`, schema v2) describes Pages → Rangées → Blocs → Encadrés, a model
that no longer exists. What is saved today: Cahiers on the reader's device (`deviceStore.ts`) and
long links carrying the whole Cahier in the URL fragment (`fragment.ts`), in schema v1 or v2. No
Modèle is in the repository yet, and the short-link store of the Lien de partage is not built.

## Decision

1. **A Page's body is stored as the editor's document JSON**, under a Lusk schema. The Cahier keeps
   its own envelope — schema version, title, Pages (each with its id and title), territory, comparison
   group — and each Page carries one document. There is one format: the one the editor reads and
   writes. No second model of the content and no translation layer.
2. **The schema is Lusk's and closed.** It allows only what CONTEXT.md « Texte d'un Cahier » and
   « Tableau » allow: two heading levels, lists, the listed marks, Tableau cells with their
   attributes, no nested Tableau, no link except a Mention de source in reader content. Figures,
   Images, Sélecteurs, inline numbers and Mentions de source are Lusk node types, rendered by Lusk's
   own components; their attributes hold bindings (Cellule identities, Préréglage, encodings), never
   computed values. Colours are stored as token references for Couleurs prédéfinies, or as a value
   for a custom colour. Anything the schema does not allow is refused on load (as invalid content),
   and stripped on paste.
3. **Reading needs no editor.** *Aperçu*, territory pages and the A4 and Diapositives Formats render
   the stored document with Lusk's own renderer and CSS; Tiptap loads only in the Atelier's
   « Modifier ». The renderer and the editor share one schema definition, so they cannot disagree.
4. **One conversion, on load.** Schema v1 and v2 Cahiers (device store, long links) are converted
   once into the new schema version when opened: text Blocs become paragraphs, headings and lists;
   a Rangée of several columns becomes a borderless Tableau; an Encadré becomes a cell with the
   frame fill and border; a figure Bloc becomes a Figure node. The converted Cahier is saved back in
   the new version. The conversion is the only code that knows the old model and is deleted once no
   supported link can carry v1/v2.
5. **Formats cut a Page in document order.** A4 and Diapositives flow the document's top-level
   nodes and Tableau rows into Feuilles and Diapositives, with the author's manual breaks on top. How
   an element taller than a unit is handled (a Tableau row, a Figure) is decided with the A4 ticket;
   it is never silently clipped.

## Considered options

- *Keep the v2 codec as the reference and translate to and from the editor on every load and
  save* — rejected: two models of the same content, two conversions to maintain, and every editor
  capability (cell borders, colour, alignment) would need a twin in the codec.
- *Store HTML* — rejected: harder to validate against a closed schema, and bindings would hide in
  attributes of arbitrary markup.

## Consequences

- The stored format follows ProseMirror's document structure. If Tiptap is ever replaced, the
  document stays readable by any ProseMirror-based editor, and Lusk's renderer does not depend on
  Tiptap at all.
- Published Modèles, when they arrive, are written in this format from the start; repository review
  reads them as JSON diffs, as ADR-0051 decision 10 intends.
- How part of a Modèle declares the levels it applies to is still open (formerly per Bloc); it will
  be a node attribute or a wrapping node of this schema, decided with the first Modèle.
