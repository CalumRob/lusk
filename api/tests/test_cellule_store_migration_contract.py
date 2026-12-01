"""Fast (DB-free) contract for migration 050 / schema.sql parity (#1216, ADR-0050)."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
M050 = ROOT / "api/migrations/050_cellule_store.sql"
SCHEMA = ROOT / "api/schema.sql"

CELLULE_TABLES = (
    "cellule_dimension", "cellule_fact", "cellule_fact_source",
    "cellule_comparison_group", "cellule_comparison_territory",
    "cellule_comparison_source", "cellule_resource_descriptor",
)


def _m():
    return M050.read_text(encoding="utf-8")


def _block(text, table):
    """Return the CREATE TABLE body for `table`, with or without IF NOT EXISTS."""
    marker = "CREATE TABLE " + table
    if marker not in text:
        marker = "CREATE TABLE IF NOT EXISTS " + table
    start = text.index(marker)
    end = text.index(");", start) + 2
    return text[start:end]


def _normalised(body):
    return body.replace("CREATE TABLE IF NOT EXISTS ", "CREATE TABLE ")


def test_migration_050_is_additive_and_owns_its_transaction():
    m = _m()
    assert m.lstrip().startswith("BEGIN;")
    assert m.rstrip().endswith("COMMIT;")
    assert "WITHOUT --single-transaction" in m
    code = "\n".join(line for line in m.splitlines()
                     if not line.lstrip().startswith("--"))
    for pattern in (r"DROP TABLE", r"DROP COLUMN", r"DELETE FROM", r"(?m)^\s*UPDATE\s"):
        assert not re.search(pattern, code), pattern
    # The one existing table it touches only gains the store column.
    assert "ALTER TABLE resource_publication" in code
    assert "ADD COLUMN IF NOT EXISTS storage text NOT NULL DEFAULT 'legacy'" in code
    for table in CELLULE_TABLES:
        assert f"CREATE TABLE IF NOT EXISTS {table}" in m


def test_a_fact_value_is_a_number_or_a_boolean_and_only_when_measured():
    body = _block(_m(), "cellule_fact")
    assert "value double precision" in body
    assert "value_boolean boolean" in body
    # Exactly one typed value, and only for « mesurée ».
    assert "((value IS NOT NULL) <> (value_boolean IS NOT NULL))" in body
    assert "status <> 'measured' AND value IS NULL AND value_boolean IS NULL" in body
    for status in ("measured", "suppressed", "not_available", "unsupported",
                   "not_published"):
        assert f"'{status}'" in body


def test_the_absence_rule_is_declared_per_version_from_a_closed_set():
    body = _block(_m(), "cellule_resource_descriptor")
    assert "absence_rule text NOT NULL CHECK (absence_rule IN ('missing','no'))" in body
    assert "descriptor jsonb NOT NULL" in body


def test_reader_can_select_but_not_mutate_the_cellule_store():
    m = _m()
    select = "cellule_dimension" + m.split(
        "GRANT SELECT ON cellule_dimension")[1].split(";")[0]
    revoke = "cellule_dimension" + m.split(
        "REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON cellule_dimension")[1].split(";")[0]
    publisher = "cellule_dimension" + m.split(
        "GRANT SELECT, INSERT, UPDATE, DELETE ON cellule_dimension")[1].split(";")[0]
    for table in CELLULE_TABLES:
        assert table in select, table
        assert table in revoke, table
        assert table in publisher, table
    assert "TO lusk_reader" in select
    assert "FROM lusk_reader" in revoke
    assert "TO lusk_publisher" in publisher


def test_fresh_schema_matches_migration_050():
    schema = SCHEMA.read_text(encoding="utf-8")
    migrated = _m()
    for table in CELLULE_TABLES:
        assert f"CREATE TABLE {table}" in schema, table
    for grant in (
        "REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON cellule_dimension, cellule_fact,",
        "GRANT SELECT, INSERT, UPDATE, DELETE ON cellule_dimension, cellule_fact,",
    ):
        assert grant in schema
    # The store column is added exactly as the migration adds it, so migration
    # 046's block stays the single definition of the registry table.
    assert ("ALTER TABLE resource_publication\n"
            "  ADD COLUMN IF NOT EXISTS storage text NOT NULL DEFAULT 'legacy'"
            in schema)
    # Same typed fact and descriptor bodies as the migration.
    for table in CELLULE_TABLES:
        assert (_normalised(_block(migrated, table))
                == _normalised(_block(schema, table))), f"schema.sql drift for {table}"
