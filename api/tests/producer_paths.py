"""One location for the app-owned theme metadata in API tests (#1374)."""

from pathlib import Path

# api/tests/producer_paths.py -> parents[2] is the repository root.
THEME_METADATA_DIR = (
    Path(__file__).resolve().parents[2] / "app" / "src" / "payload" / "theme-metadata"
)
