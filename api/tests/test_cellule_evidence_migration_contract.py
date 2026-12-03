"""Fast (DB-free) contract for migration 052 / schema.sql parity (#1219, ADR-0050).

052 adds the generic evidence columns the AEDAR reads publish and the vintage
provenance the #1219 defect lost: no AEDAR table, no shape branch. It also pins
the SQL status spelling to the one Python closed set (the #1265 review follow-up).
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
M051 = ROOT / "api/migrations/051_cellule_blocs.sql"
M052 = ROOT / "api/migrations/052_cellule_evidence.sql"
SCHEMA = ROOT / "api/schema.sql"

EVIDENCE = ("n_addresses", "n_observed", "n_typequ", "coverage_status")
VINTAGE = ("url", "licence", "attribution")


def _block(text, table):
    marker = "CREATE TABLE " + table
    start = text.index(marker)
    end = text.index(");", start) + 2
    return text[start:end]


def test_migration_052_owns_its_transaction_and_is_additive():
    m = M052.read_text(encoding="utf-8")
    assert m.lstrip().startswith("BEGIN;")
    assert m.rstrip().endswith("COMMIT;")
    assert "WITHOUT --single-transaction" in m
    # Additive: no resource-specific table, no table/column drop, no data rewrite.
    # The 051 group-statistic CHECK is replaced (a constraint, not a table) so a
    # partial group can carry a position status.
    assert "CREATE TABLE" not in m.upper().replace("CREATE TABLE IF NOT EXISTS", "")
    assert "DROP TABLE" not in m.upper()
    assert "DROP COLUMN" not in m.upper()
    assert "DELETE FROM" not in m.upper() and "UPDATE " not in m.upper()
    assert "aedar" not in "\n".join(
        line for line in m.splitlines() if not line.lstrip().startswith("--")
    ).lower()


def test_the_bloc_and_the_group_declare_the_evidence_columns():
    m = M052.read_text(encoding="utf-8")
    for table in ("cellule_bloc", "cellule_comparison_group"):
        added = m.split(f"ALTER TABLE {table}", 1)[1].split(";", 1)[0]
        for column in EVIDENCE:
            assert f"ADD COLUMN IF NOT EXISTS {column}" in added, (table, column)
    # Nullable: a resource without evidence keeps NULL, never a fabricated zero.
    for column in EVIDENCE[:3]:
        assert re.search(rf"ADD COLUMN IF NOT EXISTS {column} (bigint|integer),", m)


def test_the_vintage_carries_the_published_provenance():
    m = M052.read_text(encoding="utf-8")
    added = m.split("ALTER TABLE source_vintage", 1)[1].split(";", 1)[0]
    for column in VINTAGE:
        assert f"ADD COLUMN IF NOT EXISTS {column} text" in added, column


def test_migration_and_fresh_schema_agree_on_the_evidence_contract():
    schema = SCHEMA.read_text(encoding="utf-8")
    m = M052.read_text(encoding="utf-8")
    for table in ("cellule_bloc", "cellule_comparison_group"):
        body = _block(schema, table)
        for column in EVIDENCE:
            assert re.search(rf"\n\s+{column} (bigint|integer|text)", body), (table, column)
    for column in VINTAGE:
        assert re.search(rf"\n\s+{column} text", _block(schema, "source_vintage")), column
    # Both constraints exist in both places, under the same names.
    for constraint in ("cellule_bloc_evidence", "cellule_comparison_group_evidence",
                       "source_vintage_provenance"):
        assert constraint in m
        assert constraint in schema
    # Replay-safe guards: each constraint is created only when absent.
    assert m.count("IF NOT EXISTS (SELECT 1 FROM pg_constraint c") == 3


def test_the_group_carries_an_optional_per_position_status():
    """A partial group is representable without a second layout (#1219)."""
    m = M052.read_text(encoding="utf-8")
    assert "ADD COLUMN IF NOT EXISTS statuses smallint[]" in m
    schema = SCHEMA.read_text(encoding="utf-8")
    assert "statuses smallint[]" in _block(schema, "cellule_comparison_group")
    # The 051 value-only law is the `statuses IS NULL` branch; the new branch
    # pair each value with its position status.
    assert "statuses IS NULL" in m and "cellule_statistiques_valides" in m
    assert "cellule_nombres_iff_mesure(statistic_values, statuses)" in m


def test_the_sql_status_names_are_the_python_closed_set():
    """The #1265 review follow-up: one spelling of the Statut de Cellule."""
    from api.read_rows import CELLULE_STATUSES

    sql = M051.read_text(encoding="utf-8")
    body = sql.split("LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_statut$", 1)[1].split(
        "$m051_statut$", 1)[0]
    names = tuple(re.findall(r"WHEN \d+ THEN '([a-z_]+)'", body))
    assert names == tuple(CELLULE_STATUSES)
