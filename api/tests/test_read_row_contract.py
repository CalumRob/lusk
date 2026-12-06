"""The one read contract: one ``result`` container, one row schema, no shape (#1228).

Every intent answers with exactly one container named ``result``; every row of
a facts or cohort answer carries exactly the one row schema; no response body
names a storage shape. These are the assertions the audit's T1 evidence table
records, kept as a test so a future reader cannot reintroduce a per-shape row
layout or a shape word without failing here.
"""

import ast
import re
from pathlib import Path

import pytest

from api.read_rows import FACT_ROW_KEYS, SOURCE_KEYS, fact_projection, fact_row, source_record

API_DIR = Path(__file__).resolve().parents[1]

# The storage vocabulary a response must never carry. The layout resolver names
# it internally; a response field with one of these names is the defect.
SHAPE_WORDS = {
    "scalar", "declared_profile", "profile", "ordered_series", "series",
    "named_reference", "period_detail", "anchored_membership", "collection",
    "observed_collection", "aedar_per_cell_cohort", "aedar_summary_cohort",
}


def test_the_row_has_exactly_the_one_schema():
    row = fact_row(territory={"id": "22001", "type": "commune", "name": "Commune"},
                   cellule={"detail": "F"}, value=1.0, status="measured")
    assert tuple(row) == FACT_ROW_KEYS
    # A row with no optional fact is the same row, not a narrower layout.
    bare = fact_row(territory=None, status="not_available")
    assert tuple(bare) == FACT_ROW_KEYS
    assert bare["value"] is None and bare["sources"] == []


def test_the_row_status_is_one_of_the_five_and_the_only_stored_alias_is_mapped():
    """ADR-0050 decision 7: one closed set; ``missing`` is storage-only (#1229)."""
    from api.read_rows import CELLULE_STATUSES, cellule_status
    assert CELLULE_STATUSES == ("measured", "suppressed", "not_available",
                                "unsupported", "not_published")
    for status in CELLULE_STATUSES:
        value = 1.0 if status == "measured" else None
        assert fact_row(territory=None, status=status, value=value)["status"] == status
    assert fact_row(territory=None, status="missing")["status"] == "not_available"
    for word in (None, "", "available", "unavailable", "no_record", "observed"):
        with pytest.raises(ValueError):
            cellule_status(word)
        with pytest.raises(ValueError):
            fact_row(territory=None, status=word)


def test_a_value_exists_if_and_only_if_the_cellule_is_measured():
    for status in ("suppressed", "not_available", "unsupported", "not_published", "missing"):
        with pytest.raises(ValueError, match="carries no value"):
            fact_row(territory=None, status=status, value=1.0)
    with pytest.raises(ValueError, match="carries its value"):
        fact_row(territory=None, status="measured")
    # A field selection that left the value out is the one legal measured-without-value row.
    assert fact_row(territory=None, status="measured", value_projected=False)["value"] is None
    # A membership Cellule's value is a boolean (decision 2): present means true.
    assert fact_row(territory=None, status="measured", value=True)["value"] is True


def test_the_summary_store_word_is_mapped_in_one_place():
    from api.read_rows import summary_status
    assert summary_status("available") == "measured"
    assert summary_status("unavailable") == "not_available"
    for word in ("measured", "missing", None):
        with pytest.raises(ValueError):
            summary_status(word)


def test_the_absence_rule_is_the_declared_one_and_an_undeclared_rule_is_refused():
    from api.read_rows import absence_rule
    assert absence_rule("missing") == "missing" and absence_rule("no") == "no"
    # The series descriptor's words both declare « a missing value, never a zero ».
    assert absence_rule("unavailable") == "missing" and absence_rule("no_record") == "missing"
    for undeclared in (None, "peut_etre"):
        with pytest.raises(ValueError):
            absence_rule(undeclared)


def test_the_read_contract_declares_absence_rule():
    """#1324: the machine-readable contract names the rule, its vocabulary and meaning."""
    import json
    from api.read_rows import ABSENCE_RULES
    contract = json.loads(
        (API_DIR.parent / "pipeline/inst/extdata/semantic-resource-contracts.json").read_text(
            encoding="utf-8"))
    rule = contract["descriptor_fields"]["absence_rule"]
    assert rule["vocabulary"] == list(ABSENCE_RULES)
    assert set(rule["meanings"]) == set(ABSENCE_RULES)
    # Present on Cellule-stored descriptors; legacy scalars/profiles stay byte-identical.
    assert "cellule" in rule["present_when"].lower()
    assert "legacy scalar/profile" in rule["present_when"].lower()


def test_the_app_fixture_row_builder_mirrors_the_api_row_schema():
    """The spec double builds rows from the same key list the API emits."""
    source = (API_DIR.parent / "app/src/__tests__/helpers/semanticApiFixtures.ts").read_text(
        encoding="utf-8")
    match = re.search(r"const ROW_KEYS = \[(.*?)\] as const", source, re.S)
    assert match, "the app fixture row builder is missing"
    keys = tuple(re.findall(r"'([a-z_]+)'", match.group(1)))
    assert keys == FACT_ROW_KEYS


def test_a_source_record_uses_the_shared_provenance_vocabulary():
    record = source_record(source_id="s", vintage_id="v", name="Dataset", version="2024")
    assert tuple(record)[:len(SOURCE_KEYS)] == SOURCE_KEYS
    # A store with lineage or a citation adds its own keys, never renames these.
    lineage = source_record(source_id="s", name="Dataset", version="1", revision_id="r")
    assert lineage["name"] == "Dataset" and lineage["version"] == "1"


def test_a_fact_row_projects_value_and_status_only():
    """Declared counts belong to a scalar facet, never to a series/profile row."""
    assert fact_projection(None) is None
    assert fact_projection(["value", "support_count"]) == ["value"]
    assert fact_projection(["value", "status", "denominator_count"]) == ["value", "status"]
    # A projection that selects only facet fields still asks the row for status.
    assert fact_projection(["support_count", "denominator_count"]) == ["status"]


def _dict_string_keys(path):
    """Every string key of every dict literal in one module."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    for node in ast.walk(tree):
        if isinstance(node, ast.Dict):
            for key in node.keys:
                if isinstance(key, ast.Constant) and isinstance(key.value, str):
                    yield node, key.value


def _response_dict_literals():
    """Dict literals returned or nested in returned payloads."""
    for path in sorted(API_DIR.glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if not isinstance(node, ast.Return) or not isinstance(node.value, ast.Dict):
                continue
            for key, value in zip(node.value.keys, node.value.values):
                if isinstance(key, ast.Constant) and isinstance(key.value, str):
                    yield path.name, key.value, value


def test_no_read_body_names_a_storage_shape():
    offenders = [(name, key) for name, key, _value in _response_dict_literals()
                 if key == "shape"]
    assert not offenders, (
        "A read body names a storage shape again (#1228 T1 removed `shape`): "
        f"{offenders}")


def test_the_result_container_is_the_one_row_container():
    """No module builds a per-shape row container in a response literal."""
    per_shape_containers = {"observations", "profiles", "values", "territories",
                            "facts", "readings", "comparisons"}
    offenders = [(name, key) for name, key, _value in _response_dict_literals()
                 if key in per_shape_containers]
    assert not offenders, (
        "A response carries a per-shape row container instead of `result`: "
        f"{offenders}")


@pytest.mark.parametrize("word", sorted(SHAPE_WORDS))
def test_shape_vocabulary_is_not_a_response_key(word):
    offenders = [name for name, key, _value in _response_dict_literals() if key == word]
    assert not offenders, f"`{word}` is a storage word, not a response field: {offenders}"
