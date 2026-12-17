"""Shared #1514 source attribution table reader and map citation builder.

QGIS-free: map production and pure citation tests both use this one owner.
"""
from __future__ import annotations

import csv
from pathlib import Path

_SOURCES_ATTRIBUTIONS_PATH = (
    Path(__file__).resolve().parents[2] / "inst" / "extdata" / "sources_attributions.csv"
)


def source_attributions_path() -> Path:
    """The one tracked #1514 attribution CSV, anchored on this pipeline module."""
    return _SOURCES_ATTRIBUTIONS_PATH


def load_source_attributions(path: str | Path | None = None) -> dict[str, str]:
    """Read the owner-approved attribution table shared with the R pipeline."""
    source = Path(path) if path is not None else source_attributions_path()
    if not source.is_file():
        raise FileNotFoundError(f"Missing source attributions table: {source}")
    with source.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None or not {"source_id", "attribution", "url"} <= set(reader.fieldnames):
            raise RuntimeError(f"Source attributions table lacks source_id/attribution/url columns: {source}")
        attributions: dict[str, str] = {}
        for row in reader:
            source_id = row.get("source_id") or ""
            attribution = row.get("attribution") or ""
            if not source_id or not attribution:
                raise RuntimeError(f"Invalid source attribution row in {source}: {row}")
            if source_id in attributions:
                raise RuntimeError(f"Duplicate source_id in {source}: {source_id}")
            attributions[source_id] = attribution
    return attributions


def source_citation(mode: str, path: str | Path | None = None) -> str:
    """Build the footer credit from the sources the map draws."""
    attributions = load_source_attributions(path)

    def approved(source_id: str) -> str:
        try:
            return attributions[source_id]
        except KeyError:
            raise RuntimeError(f"Missing approved attribution for source: {source_id}") from None

    ocsge_id = next((source_id for source_id in attributions
                     if source_id.startswith("ocsge_artificialisation_")), None)
    if ocsge_id is None:
        raise RuntimeError("Missing approved attribution for an ocsge_artificialisation_* source")
    ocsge = approved(ocsge_id)
    if mode == "bike":
        return f"{approved('amenagements_cyclables')} · {ocsge}"
    return f"{approved('osm_reseaux')} · {ocsge}"
