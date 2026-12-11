# ADR-0055: Accepted colour atoms and stop-chain scales — the picker composes, nothing is gated

- **Status:** accepted — owner decision, 2026-12-10 (final decision comment
  on #1387); implementation #1391.
- **Supersedes:** ADR-0019's shared-coral diverging pole rule (the map half
  of ADR-0019 — contents derive from the payload — stands). The owner
  records that coral as the automatic negative pole *was never a considered
  decision, only a default that stuck*.
- **Related:** ADR-0052 (stored document), ADR-0053; DESIGN.md §5 update is
  proposed to the owner in the #1391 PR, not applied by this ADR — DESIGN.md
  is human-owned.

## Context

The Atelier offered a closed catalogue of named ramps: four sequential
presets (wash → strong of a theme anchor) and three diverging presets
sharing coral as the negative pole, a cool-white neutral at zero, plus a
custom 2–3-colour escape hatch. The wash ends (8 % of the anchor over cool
white) sat at contrast ~1.0 against the warm cahier paper — effectively
invisible at small sizes. The categorical fallback concatenated unrelated
groups with duplicates adjacent in use. Eleven hand-drawn diverging pairs
were all liked in the #1387 rounds: evidence that a named catalogue does
not converge, and that the real decision is the set of accepted colours.

## Decision

1. **One owner for the accepted colours.** `app/src/couleurs/atomes.ts`
   owns the accepted set: hue families (the six themes, brand,
   coral/voiture, transit, vélo, editorial margin, shared-cycle purple)
   × three levels, plus the neutral family:
   - *pâle* — 28 % of the anchor over the cahier paper `#f5f2eb` in OKLab
     (the round-1 flat variant; it replaces the 8 % wash);
   - *moyenne* — the anchor as it stands (`line`);
   - *forte* — 62 % of the anchor over `#0C1B19` in OKLab (the current
     `strong` recipe, unchanged).
   Neutrals are the existing editorial tokens (paper, paper-deep, muted,
   ink), the maps' light zero, and the warm grey `#cdccc7` (ink 17 % on
   paper) — the default centre of a *new* diverging chain. Anchors mirror
   `tokens.css` under a contract test; the shared-cycle purple stays owned
   by `editorialPageRoles.ts` and is read, not copied. The map mirror
   (`carte/couleurs.ts`) and the Atelier scales read this module; no new
   hex literals in components.

2. **A numeric scale is an ordered stop chain.** Stored as
   `{ preset: 'chaine', kind, mode, classes, colors[], center? }`:
   sequential = ≥ 2 stops (the picker caps at 5), diverging = exactly 3
   (bas → centre → haut). Sampling is unchanged — OKLab interpolation,
   classes 4/5/6 (centre always a class bound) or continuous 24 stops,
   centre rule milieu / zéro / valeur — and one source still feeds the
   toolbar strip, the legend and the marks. Switching kind keeps the
   first/last stops and inserts (or drops) the warm-grey centre. The
   default scale of a new figure is **Marque pâle → Marque forte**.

3. **Five categorical sets**, fixed hexes and order as decided in #1387
   (current palette; Pale8 alterné; Pale10 alterné; PaleApp8; PaleApp12),
   owned by the atoms module and shown as nameless strips. The default
   categorical palette is **Pale10 alterné**. Per-category assignment from
   any atom or custom colour keeps working.

4. **No usage restrictions.** Every chain and every set is available for
   every colour encoding; order may adapt to the encoding, nothing is
   policed. Named assignments (Mobilité modes, DPE's official A→G colours)
   still work exactly as today.

5. **Migration.** Documents saved with the historical preset ids
   (`terracotta`, `indigo`, `vert-bleu`, `ambre`, `corail-*`,
   `personnalise`) resolve to equivalent chains at read: strong ends
   unchanged, light ends lifted to the pâle level, and a historical
   diverging centre stays the light zero it was drawn with. The closed
   schema still admits those forms; anything else is refused.

6. **Maps keep their appearance.** `echelleChoroplethe` and
   `rampeDivergente` are re-expressed over the atoms (same anchors, same
   wash/soft bases) with unchanged output: the map light end sits on the
   basemap, so the paper pâle recipe is not applied there.

## Consequences

- The picker's named catalogue is gone; the author composes start/end (and
  middle stops) from the atoms, custom hexes included, in the same panel
  that holds Classes/Continu and the centre rule.
- DESIGN.md §5's "theme-anchor-derived numeric ramps, no theme-independent
  hardcoded hue" no longer describes the system; its update is proposed to
  the owner in the #1391 PR and takes effect on approval.
- Corail remains an ordinary atom family (and the map's negative pole);
  it is no longer the obligatory counter-pole of every diverging cahier
  scale.
