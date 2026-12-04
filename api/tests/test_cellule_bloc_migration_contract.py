"""Fast (DB-free) contract for the Bloc layout / schema.sql parity (#1262, ADR-0050).

050 and 051 are applied live (051 on 2026-12-02, #1263), so the current store
layout is the Bloc layout. Migration 051's past-state proofs are retired; what
remains pins CURRENT behaviour on `api/schema.sql`, plus the named additions of
live migration 052 (`ADDED_BY_052`).

Retired (proofs about past states, no longer run): migration 051 owns its
transaction and converts 050 in place; no scalar side table; conversion-source
checks; replay-safe trigger re-creation; the guarded 050->051 conversion proof
(`test_cellule_store_http.py`).
"""

import hashlib
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
M051 = ROOT / "api/migrations/051_cellule_blocs.sql"
SCHEMA = ROOT / "api/schema.sql"

BLOC_TABLES = (
    "cellule_bloc", "cellule_bloc_source",
    "cellule_comparison_group", "cellule_comparison_territory",
    "cellule_comparison_source", "cellule_resource_descriptor",
)
PER_ELEMENT_FUNCTIONS = (
    "cellule_nombres_iff_mesure", "cellule_membres_iff_mesure",
    "cellule_axe_valide", "cellule_motifs_valides",
    "cellule_statistiques_valides", "cellule_positions_valides",
)


def _m():
    return M051.read_text(encoding="utf-8")


def _block(text, table):
    marker = "CREATE TABLE " + table
    if marker not in text:
        marker = "CREATE TABLE IF NOT EXISTS " + table
    start = text.index(marker)
    end = text.index(");", start) + 2
    return text[start:end]


def _normalised(body):
    return body.replace("CREATE TABLE IF NOT EXISTS ", "CREATE TABLE ")


def test_the_bloc_row_carries_both_typed_value_arrays_and_the_closed_status_set():
    body = _block(_m(), "cellule_bloc")
    assert "values double precision[]" in body
    assert "values_boolean boolean[]" in body
    assert "statuses smallint[] NOT NULL" in body
    assert "cardinality(values) = axis_length" in body
    assert "cardinality(values_boolean) = axis_length" in body
    assert "statuses <@ ARRAY[1,2,3,4,5]::smallint[]" in body
    # The per-element law is the measured paired-`unnest` formulation.
    assert "unnest(v)" in _m() and "unnest(s)" in _m()
    code = "\n".join(line for line in _m().splitlines()
                     if not line.lstrip().startswith("--"))
    assert "generate_subscripts" not in code
    assert "cellule_nombres_iff_mesure(values, statuses)" in body
    assert "cellule_membres_iff_mesure(values_boolean, statuses)" in body
    # Lengths come from the version's declared packed-axis cardinality.
    assert ("FOREIGN KEY (resource_id, content_version, axis_length)\n"
            "      REFERENCES cellule_resource_descriptor(resource_id, content_version, axis_length)"
            in body)


def test_provenance_is_per_bloc_and_deferred():
    body = _block(_m(), "cellule_bloc_source")
    assert "bloc_key text NOT NULL" in body
    assert "cellule_bloc_source_required" in _m()
    assert "cellule bloc lacks a source-vintage association" in _m()
    # Replay-safe: the triggers are dropped before being recreated.
    assert "DROP TRIGGER IF EXISTS cellule_bloc_source_required ON cellule_bloc" in _m()
    assert ("DROP TRIGGER IF EXISTS cellule_bloc_source_not_empty "
            "ON cellule_bloc_source" in _m())


def test_the_descriptor_declares_the_packed_axis_and_filterable_measures():
    m = _m()
    for column in ("axis_length smallint NOT NULL DEFAULT 1",
                   "packed_axis jsonb NOT NULL DEFAULT '[{}]'::jsonb",
                   "filterable_measures text[] NOT NULL DEFAULT '{}'"):
        assert column in m, column
    assert "CHECK (cellule_axe_valide(packed_axis, axis_length))" in m
    assert "cellule_mesures_filtrables_valides(filterable_measures)" in m
    # Positions are part of the version: the descriptor is keyed by the version.
    assert ("PRIMARY KEY (resource_id, content_version)" in
            _block(SCHEMA.read_text(encoding="utf-8"), "cellule_resource_descriptor"))


def test_the_comparison_store_is_packed_on_the_same_axis():
    group = _block(_m(), "cellule_comparison_group")
    assert "statistic_values double precision[] NOT NULL" in group
    assert "cardinality(statistic_values) = axis_length" in group
    territory = _block(_m(), "cellule_comparison_territory")
    for column in ("values double precision[] NOT NULL",
                   "statuses smallint[] NOT NULL", "ranks integer[] NOT NULL",
                   "tie_counts integer[] NOT NULL", "rank_sizes integer[] NOT NULL"):
        assert column in territory
    assert "cellule_positions_valides(values, statuses, ranks, tie_counts, rank_sizes)" in territory
    # The declared evidence counts remain declared columns of the store.
    for column in ("member_count integer NOT NULL", "eligible_count integer NOT NULL",
                   "missing_count integer NOT NULL",
                   "lineage_source_count integer NOT NULL"):
        assert column in group


def test_the_status_names_are_spelled_once_from_the_closed_set():
    m = _m()
    assert "FUNCTION cellule_statut_nom(code smallint)" in m
    code = "\n".join(line for line in m.splitlines()
                     if not line.lstrip().startswith("--"))
    for name in ("measured", "suppressed", "not_available", "unsupported",
                 "not_published"):
        assert f"'{name}'" in code
    schema = SCHEMA.read_text(encoding="utf-8")
    assert "CREATE FUNCTION cellule_statut_nom(code smallint)" in schema
    assert "CREATE TABLE cellule_statut " not in schema


def test_reader_can_select_but_not_mutate_the_bloc_store():
    m = _m()
    select = "cellule_bloc" + m.split("GRANT SELECT ON cellule_bloc")[1].split(";")[0]
    revoke = m.split("REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON cellule_bloc")[1].split(";")[0]
    publisher = m.split("GRANT SELECT, INSERT, UPDATE, DELETE ON cellule_bloc")[1].split(";")[0]
    for table in BLOC_TABLES:
        assert table in select, table
        assert table in revoke, table
        assert table in publisher, table
    assert "TO lusk_reader" in select
    assert "FROM lusk_reader" in revoke
    assert "TO lusk_publisher" in publisher


def _declarations(body):
    """Split one CREATE TABLE block into its top-level declarations, normalised.

    Comma splitting happens only at parenthesis depth zero, so a multi-line
    constraint or CHECK stays one declaration. Comparing declarations (not raw
    lines) lets the contract name exactly what a later migration added.
    """
    start = body.index("(") + 1
    end = body.rindex(")")
    text = body[start:end]
    parts, current, depth, quoted = [], [], 0, False
    for char in text:
        if char == "'":
            quoted = not quoted
        if not quoted:
            if char == "(":
                depth += 1
            elif char == ")":
                depth -= 1
            elif char == "," and depth == 0:
                parts.append(" ".join("".join(current).split()))
                current = []
                continue
        current.append(char)
    if "".join(current).strip():
        parts.append(" ".join("".join(current).split()))
    return parts


_NEW_GROUP_LAW = (
    "CONSTRAINT cellule_comparison_group_statistiques CHECK ( "
    "cardinality(statistic_values) = axis_length AND ((statuses IS NULL AND "
    "cellule_statistiques_valides(statistic_values, eligible_count)) OR "
    "(statuses IS NOT NULL AND cardinality(statuses) = axis_length AND "
    "array_position(statuses, NULL) IS NULL AND "
    "statuses <@ ARRAY[1,2,3,4,5]::smallint[] AND "
    "cellule_nombres_iff_mesure(statistic_values, statuses))))")

_OLD_GROUP_LAW = (
    "CONSTRAINT cellule_comparison_group_statistiques CHECK ( "
    "cardinality(statistic_values) = axis_length AND "
    "cellule_statistiques_valides(statistic_values, eligible_count))")

_EVIDENCE_COLUMNS = (
    "n_addresses bigint", "n_observed bigint", "n_typequ integer",
    "coverage_status text")

_EVIDENCE_CONSTRAINT = (
    "CONSTRAINT %s CHECK ( (n_addresses IS NULL OR n_addresses >= 0) AND "
    "(n_observed IS NULL OR n_observed >= 0) AND "
    "(n_typequ IS NULL OR n_typequ >= 0) AND "
    "(coverage_status IS NULL OR length(trim(coverage_status)) > 0))")

# What migration 052 adds to each 051 table, named explicitly. A table absent
# from this map must match 051 exactly. `cellule_comparison_group` also has 051's
# own group-statistic law replaced (asserted below), which is the one rewrite.
ADDED_BY_052 = {
    "cellule_bloc": list(_EVIDENCE_COLUMNS) + [
        _EVIDENCE_CONSTRAINT % "cellule_bloc_evidence"],
    "cellule_comparison_group": list(_EVIDENCE_COLUMNS) + [
        "statuses smallint[]",
        _EVIDENCE_CONSTRAINT % "cellule_comparison_group_evidence",
        _NEW_GROUP_LAW],
}
REPLACED_BY_052 = {"cellule_comparison_group": [_OLD_GROUP_LAW]}

# What migration 053 (#1300) replaces on 051: the closed target-type set is
# widened to a non-blank target type (a preset's group territory is a
# first-class Bloc target), `target_type` becomes part of the Bloc key, and
# provenance names its (target_type, target_id). The migration re-creates the
# constraints under the same names the fresh schema uses.
OLD_TARGET_TYPE = ("target_type text NOT NULL CHECK (target_type IN "
                   "('commune','epci','departement','region','reference'))")
NEW_TARGET_TYPE = ("target_type text NOT NULL CHECK "
                   "(length(trim(target_type)) > 0)")
_OLD_BLOC_KEY = "PRIMARY KEY (resource_id, content_version, target_id, bloc_key)"
_NEW_BLOC_KEY = ("PRIMARY KEY (resource_id, content_version, target_type, "
                 "target_id, bloc_key)")
_OLD_SOURCE_KEY = ("PRIMARY KEY (resource_id, content_version, target_id, "
                   "bloc_key, source_id, vintage_id)")
_NEW_SOURCE_KEY = ("PRIMARY KEY (resource_id, content_version, target_type, "
                   "target_id, bloc_key, source_id, vintage_id)")
_OLD_SOURCE_FK = ("FOREIGN KEY (resource_id, content_version, target_id, "
                  "bloc_key) REFERENCES cellule_bloc(resource_id, content_version, "
                  "target_id, bloc_key) ON DELETE CASCADE")
_NEW_SOURCE_FK = ("FOREIGN KEY (resource_id, content_version, target_type, "
                  "target_id, bloc_key) REFERENCES cellule_bloc(resource_id, "
                  "content_version, target_type, target_id, bloc_key) ON DELETE CASCADE")
REPLACED_BY_053 = {
    "cellule_bloc": [OLD_TARGET_TYPE, _OLD_BLOC_KEY],
    "cellule_bloc_source": [_OLD_SOURCE_KEY, _OLD_SOURCE_FK],
}
ADDED_BY_053 = {
    "cellule_bloc": [NEW_TARGET_TYPE, _NEW_BLOC_KEY],
    "cellule_bloc_source": ["target_type text NOT NULL", _NEW_SOURCE_KEY,
                            _NEW_SOURCE_FK],
}


@pytest.mark.parametrize("table", ["cellule_bloc", "cellule_bloc_source",
                                   "cellule_comparison_group",
                                   "cellule_comparison_territory",
                                   "cellule_comparison_source"])
def test_fresh_schema_is_migration_051_plus_the_named_051_to_053_additions(table):
    """The fresh schema is 051 verbatim, plus only the additions named here.

    052 adds evidence columns/constraints (and the optional group `statuses`) and
    replaces 051's `cellule_comparison_group_statistiques` law with the one that
    accepts an optional per-position status; 053 replaces 051's closed Bloc
    target-type set with the non-blank target type (#1300). It removes no other
    051 column, constraint or key. Equality is exact, in declaration order.
    """
    migration = _declarations(_normalised(_block(_m(), table)))
    schema = _declarations(_normalised(_block(SCHEMA.read_text(encoding="utf-8"), table)))
    for declaration in ADDED_BY_052.get(table, ()):
        assert declaration in schema, f"052 addition missing from {table}: {declaration}"
        schema.remove(declaration)
    for declaration in ADDED_BY_053.get(table, ()):
        assert declaration in schema, f"053 addition missing from {table}: {declaration}"
        schema.remove(declaration)
    for declaration in REPLACED_BY_052.get(table, ()):
        assert declaration in migration, f"051 declaration missing from {table}: {declaration}"
        migration.remove(declaration)
    for declaration in REPLACED_BY_053.get(table, ()):
        assert declaration in migration, f"051 declaration missing from {table}: {declaration}"
        migration.remove(declaration)
    assert schema == migration, f"{table}: fresh schema is not 051 plus the named additions"
    if table == "cellule_comparison_group":
        constraint = next(item for item in _declarations(
            _normalised(_block(SCHEMA.read_text(encoding="utf-8"), table)))
            if item.startswith("CONSTRAINT cellule_comparison_group_statistiques"))
        assert "statuses IS NULL" in constraint and "statuses IS NOT NULL" in constraint
        assert "cellule_nombres_iff_mesure(statistic_values, statuses)" in constraint


def test_fresh_schema_carries_the_descriptor_declaration_and_no_050_tables():
    schema = SCHEMA.read_text(encoding="utf-8")
    body = _block(schema, "cellule_resource_descriptor")
    assert "axis_length smallint NOT NULL DEFAULT 1 CHECK (axis_length >= 1)" in body
    assert "packed_axis jsonb NOT NULL DEFAULT '[{}]'::jsonb" in body
    assert "filterable_measures text[] NOT NULL DEFAULT '{}'" in body
    assert "CONSTRAINT cellule_resource_descriptor_axe" in body
    assert "cellule_axe_valide(packed_axis, axis_length)" in body
    for old in ("cellule_dimension", "cellule_fact ", "cellule_fact_source"):
        assert re.search(r"CREATE TABLE " + re.escape(old.strip()) + r"\b", schema) is None


M053 = ROOT / "api/migrations/053_cellule_group_territories.sql"
M053_README = ROOT / "api/migrations/README.md"


def test_migration_053_is_transactional_replayable_and_key_change():
    """DB-free contract on the 053 file itself (#1300)."""
    m = M053.read_text(encoding="utf-8")
    code = "\n".join(line for line in m.splitlines()
                     if not line.lstrip().startswith("--"))
    assert "BEGIN;" in m and "COMMIT;" in m, "053 owns its transaction"
    # replayable
    assert "ADD COLUMN IF NOT EXISTS target_type" in m
    assert "DROP CONSTRAINT IF EXISTS cellule_bloc_source_pkey" in m
    assert "DROP CONSTRAINT IF EXISTS cellule_bloc_pkey" in m
    assert "CREATE OR REPLACE FUNCTION assert_cellule_bloc_has_source" in m
    # widened non-blank target type; no closed administrative list left
    assert "length(trim(target_type)) > 0" in m
    assert "target_type IN (" not in code
    # target_type is part of the key, for both tables
    flat = " ".join(m.split())
    assert _NEW_BLOC_KEY in flat
    assert _NEW_SOURCE_KEY in flat
    assert _NEW_SOURCE_FK in flat
    # `cellule_bloc_source.target_type` backfilled from cellule_bloc, then NOT NULL
    assert "ADD COLUMN IF NOT EXISTS target_type" in m
    assert "SET target_type = b.target_type" in m
    assert "SET NOT NULL" in m
    assert "FROM cellule_bloc AS b" in m
    # deferred provenance events are flushed before any later ALTER TABLE
    assert "SET CONSTRAINTS ALL IMMEDIATE" in m
    assert code.index("SET target_type = b.target_type") < code.index("SET CONSTRAINTS ALL IMMEDIATE")
    assert code.index("SET CONSTRAINTS ALL IMMEDIATE") < code.index("SET NOT NULL")
    # provenance foreign key recreated on the widened key
    assert "DROP CONSTRAINT %I" in m
    assert "ON DELETE CASCADE" in m
    # provenance trigger matches on the (target_type, target_id) pair
    assert "f.target_type=cle.target_type" in m
    assert "s.target_type=cle.target_type" in m
    # no `pg_advisory`/transaction-level trickery, no preset name inside the store
    assert "density_class" not in code and "littoral" not in code


def test_migration_053_readme_and_md5():
    readme = M053_README.read_text(encoding="utf-8")
    assert "## Migration 053" in readme
    digest = hashlib.md5(M053.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
    assert digest in readme, f"053 md5 (LF) missing from README: {digest}"
