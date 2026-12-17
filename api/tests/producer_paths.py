"""One location for the app-owned theme metadata in API tests (#1374)."""

from copy import deepcopy
import json
from pathlib import Path

# api/tests/producer_paths.py -> parents[2] is the repository root.
THEME_METADATA_DIR = (
    Path(__file__).resolve().parents[2] / "app" / "src" / "payload" / "theme-metadata"
)
# Retired app-side page declarations still feed the producer resource catalogue
# projection in API fixtures; they are not shipped in the app bundle (#1507).
# Input of API v1 tests only; deleted with API v1 in #1367.
INDICATOR_PAGES_PATH = (
    Path(__file__).resolve().parents[2] / "pipeline" / "inst" / "extdata" / "theme-indicator-pages.json"
)

_PAGES_CACHE = None


def indicator_pages() -> dict:
    global _PAGES_CACHE
    if _PAGES_CACHE is None:
        _PAGES_CACHE = json.loads(INDICATOR_PAGES_PATH.read_text(encoding="utf-8"))
    return _PAGES_CACHE


def merge_indicator_pages(metadata: dict) -> dict:
    """Attach the producer page declarations omitted from the app bundle."""
    if "indicator_pages" not in metadata:
        pages = indicator_pages().get(metadata.get("theme"))
        if pages is not None:
            metadata["indicator_pages"] = deepcopy(pages)
    return metadata


def load_theme_metadata(theme: str) -> dict:
    metadata = json.loads((THEME_METADATA_DIR / f"theme_{theme}.json").read_text(encoding="utf-8"))
    return merge_indicator_pages(metadata)
