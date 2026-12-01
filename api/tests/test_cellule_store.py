"""DB-free contract of the Cellule store reader (ADR-0050, #1216).

The store is selected by ``resource_publication.storage`` and by nothing else:
a read that touches only legacy resources never names a Cellule relation, and a
schema older than migration 050 answers the legacy store instead of raising.
"""

import pytest

from api import cellule_store


class Result:
    def __init__(self, rows=(), row=None):
        self.rows = list(rows)
        self.row = row

    def fetchall(self):
        return self.rows

    def fetchone(self):
        return self.row


class RecordingConnection:
    """Answers registry and store queries; any other relation is a hard failure."""

    def __init__(self, registry=(), descriptor_row=None, fact_row=None,
                 marker_rows=(), descriptor_rows=()):
        self.registry = list(registry)
        self.descriptor_row = descriptor_row
        self.fact_row = fact_row
        self.marker_rows = list(marker_rows)
        self.descriptor_rows = list(descriptor_rows)
        self.calls = []

    def execute(self, query, params=None):
        self.calls.append((query, params))
        if "FROM cellule_fact f" in query:
            return Result(row=self.fact_row)
        if "FROM cellule_comparison_group g" in query:
            return Result(rows=self.marker_rows)
        if "FROM cellule_resource_descriptor d" in query:
            if "d.resource_id=ANY(%s)" in query:
                return Result(rows=self.descriptor_rows)
            return Result(row=self.descriptor_row)
        if "FROM resource_publication" in query:
            return Result(rows=self.registry)
        raise AssertionError(query)


def test_a_legacy_read_never_names_a_cellule_relation():
    connection = RecordingConnection(registry=[("population", "legacy")])
    assert cellule_store.resource_storages(connection, ["population"]) == {
        "population": "legacy"}
    assert cellule_store.resource_storage(connection, "population") == "legacy"
    assert cellule_store.cellule_resource_ids(connection, "scalar") == []
    rows = [("population", "Population", "persons", "high", "population",
             ["commune"], "d-v1")]
    assert cellule_store.merge_scalar_descriptors(
        connection, rows, "demographie", "population") == rows
    assert cellule_store.scalar_resources(connection, "demographie", "population") == []
    for query, _params in connection.calls:
        assert "cellule_fact" not in query and "cellule_resource_descriptor" not in query


def test_the_registry_column_is_the_only_selector():
    connection = RecordingConnection(registry=[
        ("densite", "cellule"), ("population", "legacy")])
    assert cellule_store.resource_storages(connection, ["densite", "population"]) == {
        "densite": "cellule", "population": "legacy"}
    # An absent registry row is the legacy store, never an error.
    assert cellule_store.resource_storage(connection, "inconnue") == "legacy"
    assert cellule_store.cellule_resource_ids(connection, "scalar") == ["densite"]
    # The store column is read through to_jsonb: a schema older than migration
    # 050 has no column and must not raise.
    assert all("to_jsonb(p)->>'storage'" in query for query, _params in connection.calls)


def test_an_unpublished_resource_reads_the_legacy_store():
    assert cellule_store.resource_storages(RecordingConnection(), ["densite"]) == {
        "densite": "legacy"}


def test_a_cellule_fact_is_presented_in_the_scalar_response_layout():
    connection = RecordingConnection(
        registry=[("densite", "cellule")],
        fact_row=("densite", "35238", "commune", 12.5, "measured", 4, 10,
                  "Densité", "hab/km2", "high", "densite", "d-v1", "v1",
                  [{"source_id": "census", "name": "Census", "vintage_id": "2020",
                    "version": "2020", "reference_date": None,
                    "publication_date": None}]))
    row = cellule_store.scalar_fact_row(
        connection, "densite", "commune", "35238",
        {"value", "support_count", "denominator_count"}, "v1")
    # The keys are the scalar response's own projection, in its own order: the
    # Cellule store never invents a second response contract.
    assert list(row) == ["indicator_id", "territory_id", "territory_type", "value",
                         "status", "support_count", "denominator_count", "label",
                         "unit", "direction", "comparison_facet",
                         "descriptor_version", "content_version", "sources"]
    assert row["value"] == 12.5 and row["status"] == "measured"
    assert row["content_version"] == "v1"
    assert row["sources"][0]["source_id"] == "census"
    fact_query, params = connection.calls[-1]
    assert params == ("v1", "densite", "35238", "commune")
    for column in ("f.value", "f.status", "f.support_count", "f.denominator_count",
                   "d.descriptor->>'label'", "d.descriptor->>'unit'",
                   "d.descriptor->>'direction'", "d.descriptor->>'comparison_facet'",
                   "d.descriptor->>'descriptor_version'",
                   "FROM cellule_fact_source fs", "AS sources"):
        assert column in fact_query, column


def test_a_selected_field_projection_stays_narrow():
    connection = RecordingConnection(
        registry=[("densite", "cellule")],
        fact_row=("densite", "35238", "commune", 12.5, "measured", "Densité",
                  "hab/km2", "high", "densite", "d-v1", "v1", []))
    row = cellule_store.scalar_fact_row(
        connection, "densite", "commune", "35238", {"value"}, "v1")
    assert "support_count" not in row and "denominator_count" not in row
    assert list(row)[:5] == ["indicator_id", "territory_id", "territory_type",
                             "value", "status"]


def test_the_descriptor_is_read_from_the_live_version_only():
    connection = RecordingConnection(
        registry=[("densite", "cellule")],
        descriptor_row=("densite", "demographie", "Densité", "hab/km2", "high",
                        "densite", ["commune"], "population", "dense_complete",
                        "d-v1"))
    descriptor = cellule_store.scalar_descriptor(connection, "densite")
    assert descriptor[1] == "demographie"
    assert tuple(descriptor[6]) == ("commune",)
    assert cellule_store.scalar_theme_levels(connection, "densite") == (
        "demographie", ("commune",))
    query, params = connection.calls[-1]
    assert "p.content_version=d.content_version AND NOT p.retired" in query
    assert params == ("densite",)


def test_a_missing_cellule_descriptor_is_absent_publication_not_an_error():
    connection = RecordingConnection(registry=[("densite", "cellule")])
    assert cellule_store.scalar_descriptor(connection, "densite") is None
    assert cellule_store.scalar_theme_levels(connection, "densite") is None
    assert cellule_store.merge_scalar_descriptors(
        connection, [], "demographie", "densite") == []


def test_the_comparison_marker_is_the_registry_pointer_with_its_row_counts():
    connection = RecordingConnection(
        registry=[("densite", "cellule")],
        marker_rows=[("densite", "v1", "v1", "ref-v1", 3, 12, 2)])
    markers = cellule_store.comparison_marker(connection, ["densite"])
    # The marker keeps the legacy row shape the reader validates: content
    # version, its facts token, the reference and the three row counts.
    assert markers == {"densite": ("v1", "v1", "ref-v1", 3, 12, 2)}
    query, params = connection.calls[-1]
    assert "FROM resource_publication p" in query
    assert "FROM cellule_comparison_group g" in query
    assert "FROM cellule_comparison_territory t" in query
    assert "FROM cellule_comparison_source l" in query
    assert params == (["densite"],)


@pytest.mark.parametrize("table", ["cellule_fact", "cellule_dimension",
                                   "cellule_comparison_group",
                                   "cellule_resource_descriptor"])
def test_every_cellule_relation_is_read_through_the_registry_gate(table):
    connection = RecordingConnection(registry=[("densite", "legacy")])
    cellule_store.cellule_resource_ids(connection, "scalar")
    for query, _params in connection.calls:
        assert table not in query
