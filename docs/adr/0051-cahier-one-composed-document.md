# ADR-0051: The Cahier — one composed document for the Atelier, territory pages and owner publications

- **Status:** accepted — product owner, 2026-12-02 (grilling session); implementation tickets to follow
  (PRD « Cahier core », superseding #1074).
- **Amends:** ADR-0046 point 4 (« no write endpoint, account or server storage »): reader Cahiers
  are now shared by short links to immutable snapshots stored off the Pi. The rest of ADR-0046
  (Formules computed in the browser, Atelier-only; one Filtre de population vocabulary) stands.
- **Supersedes:** ADR-0023's eight figure families as the figure model (replaced by one figure
  grammar and its Préréglages); the generated readings of the fiche (Lecture, Marelle, Page rundown,
  Figure textuelle) as the territory page's text model. ADR-0024's Pages d'indicateur are expected
  to be let go (direction, not decided — see Consequences).
- **Related:** ADR-0005, ADR-0046, ADR-0048, ADR-0049, ADR-0050; CONTEXT.md « Cahier », « Atelier »,
  « Modèle », « Page », « Feuille / Diapositive », « Tableau », « Couleur prédéfinie », « Format »,
  « Texte d'un Cahier » (Rangée, Encadré and Bloc retired 2026-12-05),
  « Figure », « Préréglage de figure », « Vue des données », « Sélecteur », « Image »,
  « Sources (d'un Cahier) », « Lien de partage » (« Mention de source » retired 2026-12-07).

## Context

Lusk turns published facts into pages three separate ways: the territory fiche (typed theme
grammar in code — ThemeContent, ContentSections, generated Lectures and Page rundowns, chapter
loading tuned per theme), the Pages d'indicateur (one grammar per figure family) and the Atelier
(reader-composed figures and prose bound to Cellules). Every new theme means more bespoke grammar,
the owner fights to keep pages coherent, and the three paths break the standing rule of one
implementation per operation. Only Mobilité is a cahier in production; four themes still use the
legacy tab and Programmes its own block. The owner also wants PDF and slide outputs, and to
author territory pages themselves rather than code them.

## Decision

1. **One document model, the Cahier.** A Cahier is Pages → Rangées (one to three columns of
   stacked Blocs) → Blocs (Figure, text, Sélecteur, Image); an Encadré is a frame placed like a
   Bloc that holds Blocs of its own (amended 2026-12-03, see below; **structure superseded
   2026-12-05: a Page is one document, see the last amendment**). There are no sections. Every surface that presents published data — a reader's work,
   a territory page, an owner publication — is a Cahier.
2. **The Atelier is the one editor**, public, for every Cahier. Owner and readers use the same
   editor; only saving into the repository is owner-only, and exists only on the dev server.
3. **A territory page is a Modèle applied to a Territoire.** A Modèle is a Cahier whose territory
   is left open; its level, Appartenances and default Contexte de comparaison derive from the
   territory, and the reader may change the comparison group as today. One Modèle per Thème serves
   every level to start. (Amended 2026-12-07: data-bound elements are absent where their data is
   not published at the territory's level; a Page declares the levels its text applies to.
   Amended 2026-12-15 by ADR-0057: there is no page-wide comparison group in the Atelier — each
   Figure carries its own population. Amended 2026-12-27 by ADR-0059: the per-Page level
   declaration is replaced by an optional Règle de Page.)
4. **Text is static; numbers are bound.** A Modèle's wording is the same for every territory. It
   embeds inline numbers (a published Cellule, optionally with its rank, honest when absent).
   Generated, data-adaptive readings retire. (Mentions de source, live references in text, were
   retired 2026-12-07: sources are cited by the Sources page and each Figure's sources line.)
   (Amended 2026-12-27 by ADR-0059: an owner-written Modèle may choose what it shows — wording,
   Figures, Images, whole Pages — through Règles over published facts about the territory; the
   text inside each Branche stays static.)
5. **Published Modèles bind published Cellules only.** No Formule on a public page; a computation
   wanted there is published by the pipeline first. The ADR-0046 exception stays reader-only.
6. **Figures are one small grammar** — rows (territories of a population, or the coordinates of a
   Cellule for one territory, optionally with its comparison group) × mark (point, bar, line, area,
   cell, number, map) × encodings — rendered by Lusk's own components, never a general engine. The
   builder offers Préréglages first. Anything a Modèle shows can be rebuilt in the Atelier.
   Figures may show published ranks and comparison references; they never compute them.
7. **Interaction is closed:** the territory, the comparison group, Sélecteurs (one producer-declared
   coordinate axis, e.g. the AEDAR equipment type), and the optional Vue des données. Nothing else.
8. **Three Formats from one Cahier:** *Web*, *A4* (PDF) and *Diapositives* (16:9 PDF), switchable at
   any time, while building included. Content flows Rangée by Rangée into Feuilles/Diapositives,
   never clipped; per-Format overrides are local. Exports are composed in the browser.
9. **Provenance has a floor.** A Figure's sources show under it by default (removable), and every
   Cahier ends with an unremovable Sources page listing the sources of the Cellules shown.
10. **Storage.** Published Modèles and owner Cahiers are readable JSON in the repository, reviewed
    as diffs, compressed at build, kept under their content identity so references stay valid. A
    reader's work in progress stays on their device. Sharing creates an immutable snapshot in a
    Cloudflare Worker + R2 store, reached by a short link — no account, no editing, no Pi or
    PostgreSQL involvement; per-IP rate limiting, « Signaler » reports stored and emailed to the
    owner, owner-only removal, kept indefinitely without an advertised retention.

**Amendment (owner, 2026-12-03).** Decision 6 gains the **arc** mark (the concentric-ring donut of
the HLM prototype, #1039). Decision 7: a figure's view switch is a Sélecteur scoped to that one
figure, not a new interaction; **figure navigation** (hover, tooltip, keyboard inspection, zoom and
pan of a cloud) is a reading aid inside one figure — it changes neither data nor other figures,
exists in the *Web* Format only, and print Formats show the figure unzoomed. The HLM prototype's
domain-neutral primitives (`CahierScatterCloud`, `CahierLineChart`, `CahierDonutChart`, its bars and
paired scalars, branch `prototype/1039-hlm-cahier-section-v3`) are the starting point for the point,
line, arc, bar and number marks.

## Considered options

- *Keep the three paths, share styles only* — rejected: coherence would keep depending on discipline,
  and every theme would still need bespoke grammar.
- *Data-adaptive template text* (conditional wording) — rejected for now: it becomes a programming
  language; figures and published comparisons do the interpreting. A dev-only form may come later.
- *Sections as containers with a closed set of arrangements* — rejected: once Lectures retire, a
  section's only remaining job is visual separation, which an Encadré does.
- *Free placement per Format* — rejected: every Modèle would be laid out three times by hand.
- *A closed catalogue of hand-coded figure types* — rejected: the figure count would keep growing
  as hand-coded components, and Atelier parity would never be true by construction.
- *A general charting engine (Vega-like)* — rejected: the Lusk look and honesty rules would fight it.
- *PPTX slides* — rejected: editing belongs in the Atelier; a second renderer is not worth it.
- *Long state links only (no server)* — rejected: links of tens of thousands of characters are
  fragile to share. *Accounts* — rejected: authentication and personal data are a product of their own.

## Consequences

- Lusk becomes a host of reader content (French LCEN, EU DSA): a contact point in À propos, a
  report path and prompt removal are standing duties.
- The first Modèle is Habitat (born new); Mobilité is ported last and stays bespoke in production
  until its Modèle passes the visual gate against today's cahier.
- Owner authoring needs unpublished variables in dev: a local `lusk_it_dev` database seeded from a
  verified backup dump with unpublished builds applied on top, reached through the real API — never
  a second read implementation.
- The map mark needs the `/carte` interactive display repaired first.
- DESIGN.md is rewritten around the Cahier (owner-approved); the Marelle typeface and the figure
  compactness rule do not survive.
- Pages d'indicateur are expected to be let go; explaining data moves into owner-authored Cahiers
  whose place on the site is undecided. Old `/indicateurs/...` URLs then need a destination.
- Open: Comment lire, text-editor richness, when generated readings are removed, backward
  compatibility of saved Cahiers when published data changes.

## Amendment 2026-12-03 — layout editing (owner, after the #1273 live check)

- **The Rangée is not reader-facing.** It stays in the model because Formats lay out by it, but
  the Atelier never names it nor gives it controls: readers handle Blocs only (placing a Bloc
  beside another creates columns; emptying a column removes it).
- **The Encadré is a container, not a span of Rangées.** It is placed like a Bloc — full width or
  inside a column — and holds Blocs of its own, laid out in Rangées like a Page. It grows and
  shrinks in both directions: by row (taking in or releasing the neighbouring Bloc above or below)
  and by column (spreading over or releasing the neighbouring column). One level only: no Encadré
  inside an Encadré. « Encadrer » always starts a new frame; joining a neighbouring frame is an
  explicit action. Considered: a rectangle on a fixed page grid (freest, suits A4/Diapositives, but
  replaces the rows-and-columns model) and frames by whole lines only (cannot frame a column).
- The editing gestures are being chosen through a throwaway prototype
  (branch `prototype/atelier-bloc-editing`); the owner leans to a separate layout mode with quick
  moves in writing mode. *(Superseded by the 2026-12-05 amendment below.)*

## Amendment 2026-12-05 — a Page is one document (owner, after prototype variant F)

Six hand-built prototype variants (A–E: a 6-column grid of Blocs, framed rectangles, separate
« Rédiger » / « Mise en page » modes) kept producing spacing and text-entry defects that could only
be fixed with more custom code. The owner judged the grid and the mode split to be artifacts of
building everything by hand, and asked for an existing editor instead.

- **A Page is one continuous document**, written like a word-processor page: paragraphs, two
  heading levels under the Page title, lists, Tableaux, and Figures, Images and Sélecteurs inserted
  at the cursor. This supersedes decision 1's « Pages → Rangées → Blocs » and the 2026-12-03
  amendment: **Bloc, Rangée and Encadré retire** as Cahier concepts.
- **Side by side is a Tableau; a frame is a cell.** Cells hold text, Figures and Images (no nested
  Tableau), carry author-set fill, borders, padding and vertical alignment, merge and split, and
  resize by dragging. A new Tableau is bordered; a borderless one is a column layout. A Tableau never
  exceeds its page's width and never scrolls inside itself; on a phone it keeps its columns.
- **Two modes: « Aperçu » and « Modifier »**, laid out identically. Every action is in one toolbox
  (under the Sommaire on desktop, a one-row bar at the bottom of the screen on a phone) and applies
  to the selection; nothing is drawn on the content — no handles, outlines or per-element buttons.
- **Text formatting** is bold, italic, underline, highlight, colour, size and alignment. Colour
  pickers offer the **Couleurs prédéfinies** — the colour tokens the app already declares for
  content, referenced from their source — plus a custom colour.
- **The editor is Tiptap** (ProseMirror, `@tiptap/vue-3` and its MIT extensions, including the
  table extension built on `prosemirror-tables`); no paid extension. It is loaded only on the
  Atelier route; the prototype measured about +120 kB gzip on that chunk, to be measured again in
  the real ticket.
- Considered: keeping the Bloc model on Tiptap with a drag handle and column nodes (variant F, first
  round) — rejected by the owner as still reconciling Blocs; Gridstack for layout — not needed once
  layout is a Tableau; floats and a dedicated Encadré node — more special cases than cells.
- **Storage settled by ADR-0052** (the editor's document JSON is the Cahier format). Formerly open:
  the Cahier's storage format (Tiptap's document JSON as the Cahier
  format, or a translation to and from the current codec), with it the conversion of saved Cahiers
  and Modèles, how A4 and Diapositives cut a Page (flow unit, an element taller than a unit), and
  how part of a Modèle declares the levels it applies to now that Blocs are gone.
