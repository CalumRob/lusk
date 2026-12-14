#!/usr/bin/env python3
"""Derive the Lusk wordmark SVG from the bundled synthetic-oblique face.

The site's wordmark is one outlined drawing, never live text and never
Newsreader's real italic cut (#1455). The browser previously rendered
``Newsreader Variable`` at weight 600 with a synthetic oblique; the PDF
pipeline bakes the same face into ``src/assets/fonts/pdf/newsreader-600-italic.ttf``
(see ``derive-pdf-fonts.py``). This script outlines the glyphs ``lusk`` from
that committed TTF with the canonical tracking ``-0.01em`` (the PDF role
``ROLE_PDF.marqueMot.espacementEm``) into a tight-ink ``viewBox`` and writes
``src/assets/brand/lusk-wordmark.svg``.

The SVG is the artwork truth: ``luskBrandMark.ts`` imports it with ``?raw``
and parses it. Provenance (source TTF path, SHA-256 recorded in the PDF font
manifest, glyph list, tracking, units per em, optical stroke calibration)
travels on the SVG root as ``data-*`` attributes so the committed file stays
standalone and reproducible.

The outlined path carries a deliberate optical weight calibration: a centred
``currentColor`` stroke of ``STROKE_WIDTH_UNITS`` font units with round joins.
Chrome's live-text rendering of the approved face is roughly 3 % heavier than
the same geometry filled alone (owner visual review round 3, #1455), so the
calibrated stroke matches the pre-#1455 live-text weight at header and hero
sizes without changing the outline geometry or footprint.

Requires ``fonttools`` locally (same tool as ``derive-pdf-fonts.py``).

Run from ``app/``:  python scripts/derive-wordmark-outline.py
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / "src" / "assets" / "fonts" / "pdf"
DESTINATION = ROOT / "src" / "assets" / "brand"
WORDMARK_ID = "newsreader-600-italic"
GLYPHS = "lusk"
# Canonical tracking, matching ROLE_PDF.marqueMot.espacementEm (`-0.01`).
TRACKING_EM = -0.01
# Optical weight calibration (#1455, owner visual review round 3). The browser
# renders the live face ~3% heavier than the same outline filled alone; a
# centred stroke of 5 font units (0.0025em at unitsPerEm 2000) with round joins
# matches the approved live-text weight (before/after probe at 1440/375).
STROKE_WIDTH_UNITS = 5
STROKE_LINEJOIN = "round"
STROKE_COLOUR = "currentColor"


def fmt(value: float) -> str:
    """Deterministic compact number formatting (at most 2 decimals)."""
    rounded = round(value, 2)
    if rounded == 0:
        rounded = 0.0
    text = f"{rounded:.2f}".rstrip("0").rstrip(".")
    return "0" if text == "-0" else text


def main() -> None:
    source = FONTS / f"{WORDMARK_ID}.ttf"
    manifest = json.loads((FONTS / "manifest.json").read_text(encoding="utf8"))
    faces = {face["id"]: face for face in manifest["faces"]}
    if WORDMARK_ID not in faces:
        raise SystemExit(f"Missing manifest face: {WORDMARK_ID}")
    face = faces[WORDMARK_ID]
    payload = source.read_bytes()
    sha256 = hashlib.sha256(payload).hexdigest()
    if sha256 != face["sha256"]:
        raise SystemExit(
            f"{source.name} does not match manifest.json sha256 "
            f"({sha256} != {face['sha256']})"
        )

    font = TTFont(source)
    glyph_set = font.getGlyphSet()
    cmap = font.getBestCmap()
    upem = font["head"].unitsPerEm
    hmtx = font["hmtx"]

    # First pass: place each glyph at its pen origin and collect its bounds.
    placements: list[tuple[str, str, float]] = []
    pen_x = 0.0
    bounds: list[tuple[float, float, float, float]] = []
    for char in GLYPHS:
        name = cmap[ord(char)]
        bounds_pen = BoundsPen(glyph_set)
        glyph_set[name].draw(TransformPen(bounds_pen, (1, 0, 0, 1, pen_x, 0)))
        if bounds_pen.bounds is None:
            raise SystemExit(f"Glyph {char!r} has no outline")
        bounds.append(bounds_pen.bounds)
        placements.append((char, name, pen_x))
        # The bundled face keeps upright advances; tracking is applied per gap.
        pen_x += hmtx[name][0] + TRACKING_EM * upem

    xs = [coordinate for box in bounds for coordinate in (box[0], box[2])]
    ys = [coordinate for box in bounds for coordinate in (box[1], box[3])]
    min_x, min_y, max_x, max_y = min(xs), min(ys), max(xs), max(ys)
    width = max_x - min_x
    height = max_y - min_y

    # Tight-ink viewBox `0 0 width height`: translate the ink box to the origin
    # and flip the font's y-up coordinates into SVG's y-down space.
    commands: list[str] = []
    for _char, name, origin in placements:
        matrix = (1, 0, 0, -1, origin - min_x, max_y)
        pen = SVGPathPen(glyph_set, ntos=fmt)
        glyph_set[name].draw(TransformPen(pen, matrix))
        commands.append(pen.getCommands())
    path = " ".join(commands)

    view_box = f"0 0 {fmt(width)} {fmt(height)}"
    source_path = source.relative_to(ROOT).as_posix()
    svg = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        "<!-- Lusk wordmark — outlined from the bundled synthetic-oblique face.\n"
        "     Generated by `python scripts/derive-wordmark-outline.py`; do not hand-edit.\n"
        f"     Source: {source_path} (sha256 {sha256})\n"
        f"     Glyphs: {GLYPHS}; tracking: {TRACKING_EM:g}em; unitsPerEm: {upem}.\n"
        f"     Optical calibration (#1455): stroke {STROKE_COLOUR} "
        f"{fmt(STROKE_WIDTH_UNITS)} font units, {STROKE_LINEJOIN} joins — matches the\n"
        "     approved browser live-text weight (live text rasterises ~3% heavier). -->\n"
        "<svg\n"
        '  xmlns="http://www.w3.org/2000/svg"\n'
        f'  viewBox="{view_box}"\n'
        '  role="img"\n'
        '  aria-label="lusk"\n'
        f'  data-source-police="{source_path}"\n'
        f'  data-sha256-police="{sha256}"\n'
        f'  data-glyphes="{",".join(GLYPHS)}"\n'
        f'  data-espacement-em="{TRACKING_EM:g}"\n'
        f'  data-unites-par-em="{upem}"\n'
        f'  data-calibration-optique-unites="{fmt(STROKE_WIDTH_UNITS)}"\n'
        f'  data-calibration-optique-jointure="{STROKE_LINEJOIN}"\n'
        ">\n"
        f'  <path d="{path}" fill="currentColor" stroke="{STROKE_COLOUR}" '
        f'stroke-width="{fmt(STROKE_WIDTH_UNITS)}" stroke-linejoin="{STROKE_LINEJOIN}"/>\n'
        "</svg>\n"
    )
    DESTINATION.mkdir(parents=True, exist_ok=True)
    target = DESTINATION / "lusk-wordmark.svg"
    target.write_text(svg, encoding="utf8", newline="\n")
    print(
        f"Derived lusk-wordmark.svg: viewBox={view_box} "
        f"({fmt(width / upem)}em x {fmt(height / upem)}em), {len(path)} path chars"
    )


if __name__ == "__main__":
    main()
