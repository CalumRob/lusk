# ADR-0061: The Carte figure — an SVG mark in Lambert-93 on published IGN geometry, not MapLibre

- **Status:** accepted — owner decisions 2026-12-29 (grilling session).
- **Related:** ADR-0008 and ADR-0018 (the standalone `/carte`'s GeoJSON + MapLibre + Etalab basemap,
  unchanged), ADR-0046, ADR-0051, ADR-0055 (the shared colour engine), ADR-0056 (Filtre de
  population), ADR-0058 (figure facets and operations), ADR-0059 and ADR-0060 (Conditions); CONTEXT.md « Figure »,
  « Carte (figure) », « Cadre (de carte) », « Contours (d'une carte) », « Remplissage (d'une carte) », « Condition ».

## Context

Cahiers and Modèles need maps among their Figures. The app already has one map, the unlinked
`/carte` tool, built on MapLibre (WebGL), Web Mercator and Etalab vector tiles. A Cahier Figure lives
under other constraints: it is printed in A4 and Diapositives through the vector jsPDF + svg2pdf
painter, sits in Tableau cells and at phone widths, follows the shared figure layout and colour
engine, and in a Modèle must mean something for every territory it is applied to.

## Decisions

1. **A Carte is a figure mark**, with its own facets like Nuage, Barres, Courbe and Anneaux. Its rows
   are the territories of one level (the Filtre de population applies as for any figure); its
   position is fixed by geometry. No basemap.
2. **Rendered in SVG, projected in Lambert-93.** The map goes through the existing figure machinery
   and the vector PDF path. MapLibre is not used in Cahiers.
3. **Geometry is a producer fact.** The pipeline republishes the IGN product it already reads,
   ADMIN EXPRESS COG CARTO PE (COG-accurate, already generalised for small scale, consistent between
   administrative levels), as a second output in EPSG:2154: commune polygons, one anchor point per
   territory, boundaries of every Appartenance grouping by dissolving commune polygons, and a
   silhouette of the neighbouring départements beyond Bretagne. The app neither simplifies, projects
   nor dissolves geometry. A published territory without geometry is a named absence, and coverage
   is checked against the Référence territoriale vivante.
4. **Colour uses the shared colour engine unchanged** (continuous, classes, categorical). The map
   only supplies its targets; it has no colour logic of its own.
5. **Encodings arrive in steps:** colour (a Cellule, a Catégorie or an Appartenance), then size
   (proportional circles on the anchor points), then bivariate colour after its own design pass.

## Considered options

- *MapLibre, as on `/carte`* — rejected: a WebGL canvas comes out as a raster in the PDF and needs a
  separate capture path; it brings its own camera, loading and resize handling into the figure
  layout; it can't be tested in the happy-dom suite; browsers cap live WebGL contexts per page. Its
  strengths (basemap, free camera) are excluded or deferred here.
- *Web Mercator* — rejected: Lambert-93 is the official projection for metropolitan France and
  doesn't distort Bretagne.
- *Projecting, simplifying and dissolving in the browser over the existing WGS84 files* — rejected:
  it would be a second implementation of geometry operations the pipeline owns, and anchor points
  and boundaries are facts.
- *Our own topological simplification* — not needed: the IGN "PE" product is already generalised
  and consistent between levels.
- *A basemap (roads, places)* — rejected for now: an external tile dependency without an SLA in
  published Modèles and PDFs, plus an attribution obligation and clutter at figure size.

## Consequences

- `/carte` keeps MapLibre and its own WGS84 files; the two map stacks share the IGN source and one
  pipeline recipe, not their rendering.
- The pipeline gains a Lambert-93 output of the geometry recipe, its dissolved boundaries, anchor
  points and the neighbouring silhouette, plus a coverage check against the live reference.
- Prototype (2026-12-29) confirmed "PE" at figure size: the WFS serves EPSG:2154 natively (≤ 5.3 mm
  from a local Lambert-93 projection), commune edges coincide exactly with EPCI and département
  outlines, no gaps or overlaps; at 360 px across all Bretagne the smallest communes are ~1 px. PE
  drops small islets (Glénan, Sept-Îles) and keeps the main islands coarse — accepted by the owner as
  good enough.
- Adding a basemap or a free frame later would revisit decision 2.
