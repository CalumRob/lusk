"""Fast (DB-free) contract for the Cellule evidence layout (#1219, ADR-0050).

Migration 052 is applied live (2026-12-03). Its past-state proofs are retired:
owning its transaction and being additive; replaying 052 on a 051 schema;
the replay-safe `IF NOT EXISTS` constraint guards; "created only when absent";
and the checks that migration-052 text agrees with `api/schema.sql`. What
remains pins CURRENT behaviour on `api/schema.sql`: the generic evidence
columns (nullable, non-negative, non-blank), the constraints under their names,
the optional per-position group status, the vintage provenance, and the one
spelling of the closed Statut de Cellule set pinned to `api/read_rows.py`
`CELLULE_STATUSES` (the #1265 review follow-up).

Retired (proofs about past states, no longer run): migration 052 owns its
transaction and is additive; replaying 052 on a 051 schema; the `ADD COLUMN`
clauses of migration 052; replay-safe constraint creation; agreement of the
migration file with the fresh schema.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = ROOT / "api/schema.sql"

EVIDENCE = ("n_addresses", "n_observed", "n_typequ", "coverage_status")
VINTAGE = ("url", "licence", "attribution")


def _block(text, table):
    marker = "CREATE TABLE " + table
    start = text.index(marker)
    end = text.index(");", start) + 2
    return text[start:end]


def test_the_bloc_and_the_group_declare_the_evidence_columns():
    schema = SCHEMA.read_text(encoding="utf-8")
    for table in ("cellule_bloc", "cellule_comparison_group"):
        body = _block(schema, table)
        for column in EVIDENCE:
            assert re.search(rf"\n\s+{column} (bigint|integer|text)", body), (table, column)
            # Nullable: a resource without evidence keeps NULL, never a fabricated zero.
            assert not re.search(rf"\n\s+{column} (bigint|integer|text) NOT NULL", body), (table, column)
    # Every column but `coverage_status` is numeric; `coverage_status` is text.
    for table in ("cellule_bloc", "cellule_comparison_group"):
        body = _block(schema, table)
        for column in EVIDENCE[:3]:
            assert re.search(rf"\n\s+{column} (bigint|integer),", body), (table, column)


def test_the_evidence_constraints_exist_under_their_names():
    schema = SCHEMA.read_text(encoding="utf-8")
    for constraint in ("cellule_bloc_evidence", "cellule_comparison_group_evidence",
                       "source_vintage_provenance"):
        assert constraint in schema


def test_the_vintage_carries_the_published_provenance():
    body = _block(SCHEMA.read_text(encoding="utf-8"), "source_vintage")
    for column in VINTAGE:
        assert re.search(rf"\n\s+{column} text", body), column
        assert not re.search(rf"\n\s+{column} text NOT NULL", body), column


def test_the_group_carries_an_optional_per_position_status():
    """A partial group is representable without a second layout (#1219)."""
    schema = SCHEMA.read_text(encoding="utf-8")
    body = _block(schema, "cellule_comparison_group")
    assert "statuses smallint[]" in body
    # `statuses` is nullable; a resource that publishes only values keeps the
    # contract unchanged. The value-only law is the `statuses IS NULL` branch;
    # the other branch pairs each value with its position status.
    assert "statuses smallint[] NOT NULL" not in body
    assert "statuses IS NULL" in body and "cellule_statistiques_valides" in body
    assert "cellule_nombres_iff_mesure(statistic_values, statuses)" in body


def test_the_sql_status_names_are_the_python_closed_set():
    """The #1265 review follow-up: one spelling of the Statut de Cellule."""
    from api.read_rows import CELLULE_STATUSES

    sql = SCHEMA.read_text(encoding="utf-8")
    body = sql.split("LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_statut$", 1)[1].split(
        "$m051_statut$", 1)[0]
    names = tuple(re.findall(r"WHEN \d+ THEN '([a-z_]+)'", body))
    assert names == tuple(CELLULE_STATUSES)
