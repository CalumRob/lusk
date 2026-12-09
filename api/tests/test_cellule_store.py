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
                 marker_rows=(), descriptor_rows=(), cohort_rows=(), state=None,
                 generic_rows=(), provenance_rows=(), declared_descriptor_row=None):
        self.registry = list(registry)
        self.descriptor_row = descriptor_row
        self.fact_row = fact_row
        self.marker_rows = list(marker_rows)
        self.descriptor_rows = list(descriptor_rows)
        self.cohort_rows = list(cohort_rows)
        self.state = state
        self.generic_rows = list(generic_rows)
        self.provenance_rows = list(provenance_rows)
        self.declared_descriptor_row = declared_descriptor_row
        self.calls = []

    def execute(self, query, params=None):
        self.calls.append((query, params))
        if "FROM cellule_bloc_source fs" in query:
            return Result(rows=self.provenance_rows)
        if "unnest(f.values, f.statuses)" in query and "FROM cellule_bloc" in query:
            if "f.target_id=ANY(%s::text[])" in query:
                return Result(rows=self.cohort_rows)
            if self.generic_rows:
                return Result(rows=self.generic_rows)
            return Result(row=self.fact_row)
        if "FROM cellule_bloc f" in query:
            if "f.target_id=ANY(%s::text[])" in query:
                return Result(rows=self.cohort_rows)
            return Result(row=self.fact_row)
        if "FROM cellule_comparison_group g" in query:
            return Result(rows=self.marker_rows)
        if "FROM cellule_resource_descriptor d" in query:
            if ("d.content_version = %s" in query or "d.content_version=%s" in query) and self.declared_descriptor_row is not None:
                return Result(row=self.declared_descriptor_row)
            if "d.content_version = p.content_version" in query and self.declared_descriptor_row is not None:
                return Result(row=self.declared_descriptor_row)
            if "d.resource_id=ANY(%s)" in query:
                return Result(rows=self.descriptor_rows)
            return Result(row=self.descriptor_row)
        if "p.resource_id=%s AND NOT p.retired" in query:
            return Result(row=self.state)
        if "FROM resource_publication" in query:
            return Result(rows=self.registry)
        raise AssertionError(query)


def test_a_legacy_read_never_names_a_cellule_relation():
    connection = RecordingConnection(registry=[("population", "legacy")])
    assert cellule_store.resource_storages(connection, ["population"]) == {
        "population": "legacy"}
    assert cellule_store.resource_storage(connection, "population") == "legacy"
    assert cellule_store.cellule_resource_ids(connection, "scalar") == []
    # The theme merge and the theme resource list both start from that answer:
    # with no Cellule identity there is nothing to merge and no descriptor read.
    assert cellule_store.read_descriptors(connection, []) == []
    for query, _params in connection.calls:
        assert "cellule_bloc" not in query and "cellule_resource_descriptor" not in query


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


def test_a_cellule_fact_is_read_generically():
    connection = RecordingConnection(
        declared_descriptor_row=(
            "densite", "v1", 1,
            [{"measure": "densite", "unit": "hab/km2"}],
            "missing",
            {"label": "Densit?", "unit": "hab/km2", "direction": "high",
             "comparison_facet": "densite", "descriptor_version": "d-v1",
             "allowed_levels": ["commune"]},
            "v1", "ref-v1"),
        generic_rows=[
            ("35238", "commune", "0", {"measure": "densite", "unit": "hab/km2"},
             1, 12.5, "measured", 4, 10)],
        provenance_rows=[
            ("35238", "commune", "0", "census", "2020", "Census", "2020", None, None)])
    rows, descriptor = cellule_store.read_cellules(
        connection, "densite", content_version="v1",
        target_type="commune", target_ids=["35238"])
    assert descriptor["absence_rule"] == "missing"
    assert len(rows) == 1
    row = rows[0]
    assert row["resource_id"] == "densite"
    assert row["target_id"] == "35238" and row["target_type"] == "commune"
    assert row["bloc_key"] == "0" and row["bloc_coordinates"] == {}
    assert row["position"] == 1
    assert row["coordinates"] == {"measure": "densite", "unit": "hab/km2"}
    assert row["value"] == 12.5 and row["status"] == "measured"
    assert row["support_count"] == 4 and row["denominator_count"] == 10
    assert row["unit"] == "hab/km2"
    assert row["absence_rule"] == "missing"
    assert row["content_version"] == "v1"
    assert row["sources"] == [{"source_id": "census", "name": "Census",
                               "vintage_id": "2020", "version": "2020",
                               "reference_date": None, "publication_date": None}]
    fact_query = next(query for query, _ in connection.calls
                      if "unnest(f.values, f.statuses)" in query)
    # Narrow projection / selected columns contract (restored from scalar_fact_row):
    # the generic read selects only the cellule fact columns needed to build the
    # row, not descriptor metadata.
    for column in ("f.target_id", "f.target_type", "f.bloc_key", "ax.entry",
                   "e.position", "e.value", "cellule_statut_nom(e.code)",
                   "f.support_count", "f.denominator_count",
                   "unnest(f.values, f.statuses)",
                   "jsonb_array_elements(d.packed_axis)"):
        assert column in fact_query, column
    for forbidden in ("d.descriptor->>'label'", "d.descriptor->>'unit'",
                      "d.descriptor->>'direction'", "d.descriptor->>'comparison_facet'",
                      "d.descriptor->>'descriptor_version'", "AS sources"):
        assert forbidden not in fact_query, forbidden
    assert any("FROM cellule_bloc_source fs" in query for query, _ in connection.calls)


def test_generic_read_unpacks_packed_and_length1_blocs_filters_and_absence():
    # Packed bloc (2 positions) + coordinates filter + statuses.
    packed_descriptor_row = (
        "taux", "v2", 2,
        [{"measure": "a", "unit": "pct"}, {"measure": "b", "unit": "pct"}],
        "missing",
        {"label": "Taux", "allowed_levels": ["commune"]},
        "v2", "ref-v2")
    connection = RecordingConnection(
        declared_descriptor_row=packed_descriptor_row,
        generic_rows=[
            ("35238", "commune", "0", {"measure": "a", "unit": "pct"}, 1, 1.0, "measured", None, None),
            ("35238", "commune", "0", {"measure": "b", "unit": "pct"}, 2, None, "not_available", None, None),
        ],
        provenance_rows=[
            ("35238", "commune", "0", "src", "v1", "Source", "1", None, None)])
    rows, descriptor = cellule_store.read_cellules(
        connection, "taux", content_version="v2",
        target_type="commune", target_ids=["35238"])
    assert [r["position"] for r in rows] == [1, 2]
    assert rows[0]["value"] == 1.0 and rows[0]["status"] == "measured"
    assert rows[1]["value"] is None and rows[1]["status"] == "not_available"
    assert rows[0]["sources"] == rows[1]["sources"]
    assert rows[0]["coordinates"]["measure"] == "a"
    assert rows[1]["coordinates"]["measure"] == "b"

    # Coordinates filter keeps only the matching position.
    filtered, _ = cellule_store.read_cellules(
        connection, "taux", content_version="v2",
        target_type="commune", target_ids=["35238"], coordinates={"measure": "b"})
    assert len(filtered) == 1
    assert filtered[0]["coordinates"]["measure"] == "b"
    assert filtered[0]["status"] == "not_available"
    # Coordinate filter is pushed into SQL (axis expansion runs only on Blocs
    # already selected by target in the subquery), not applied after unpacking.
    read_queries = [(q, p) for q, p in connection.calls
                    if "unnest(f.values, f.statuses)" in q and "FROM cellule_bloc" in q]
    query, params = read_queries[-1]
    assert "ax.entry->>%s = %s" in query
    assert "measure" in params and "b" in params
    assert "FROM (SELECT * FROM cellule_bloc WHERE" in query

    # Length-1 bloc (scalar-like) unpacks to one row.
    scalar_connection = RecordingConnection(
        declared_descriptor_row=(
            "densite", "v1", 1, [{"measure": "densite", "unit": "hab/km2"}],
            "missing", {"label": "Densit?", "allowed_levels": ["commune"]}, "v1", "ref-v1"),
        generic_rows=[
            ("35238", "commune", "0", {"measure": "densite", "unit": "hab/km2"}, 1, 12.5, "measured", 4, 10)],
        provenance_rows=[
            ("35238", "commune", "0", "census", "2020", "Census", "2020", None, None)])
    scalar_rows, _ = cellule_store.read_cellules(
        scalar_connection, "densite", content_version="v1",
        target_type="commune", target_ids=["35238"])
    assert len(scalar_rows) == 1 and scalar_rows[0]["position"] == 1

    # Absent Cellule versus the absence rule: no stored bloc returns no rows,
    # but the descriptor still declares the rule for the caller to apply.
    absent_connection = RecordingConnection(
        declared_descriptor_row=(
            "densite", "v1", 1, [{"measure": "densite", "unit": "hab/km2"}],
            "missing", {"label": "Densit?", "allowed_levels": ["commune"]}, "v1", "ref-v1"),
        generic_rows=[], provenance_rows=[])
    absent_rows, absent_descriptor = cellule_store.read_cellules(
        absent_connection, "densite", content_version="v1",
        target_type="commune", target_ids=["99999"])
    assert absent_rows == []
    assert absent_descriptor["absence_rule"] == "missing"
    from api.read_rows import absence_rule
    assert absence_rule(absent_descriptor["absence_rule"]) == "missing"


def test_the_descriptor_is_read_from_the_live_version_only():
    connection = RecordingConnection(
        registry=[("densite", "cellule")],
        descriptor_rows=[("densite", "demographie", "Densité", "hab/km2", "high",
                          "densite", ["commune"], "population", "dense_complete",
                          "d-v1")])
    rows = cellule_store.read_descriptors(connection, ["densite"])
    assert len(rows) == 1
    descriptor = rows[0]
    assert descriptor.theme_id == "demographie"
    assert tuple(descriptor.allowed_levels) == ("commune",)
    query, params = connection.calls[-1]
    assert "p.content_version=d.content_version AND NOT p.retired" in query
    assert params == (["densite"], None, None, None, None)


def test_a_missing_cellule_descriptor_is_absent_publication_not_an_error():
    connection = RecordingConnection(registry=[("densite", "cellule")])
    assert cellule_store.read_descriptors(connection, ["densite"]) == []
    assert cellule_store.descriptor_for(connection, "densite", "scalar") is None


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


def test_the_registry_state_names_both_the_store_and_the_shape():
    legacy = RecordingConnection(state=("legacy", "scalar"))
    assert cellule_store.resource_state(legacy, "densite") == ("legacy", "scalar")
    # The shape is the registry's, never a literal of the reader.
    moved = RecordingConnection(state=("cellule", "scalar"))
    assert cellule_store.resource_state(moved, "densite") == ("cellule", "scalar")
    assert cellule_store.resource_state(RecordingConnection(state=None), "x") is None
    # Only a shape with a registered layout is served from the store.
    descriptor = ("densite", "demographie", "Densité", "hab/km2", "high",
                  "densite", ["commune"], "population", "dense_complete", "d-v1")
    connection = RecordingConnection(state=("cellule", "scalar"),
                                     descriptor_rows=[descriptor])
    assert cellule_store.descriptor_for(connection, "densite", "scalar") is not None
    assert cellule_store.descriptor_for(connection, "densite", "aedar") is None


def test_a_cohort_read_uses_the_live_version_and_the_shared_provenance_join():
    from api.cohort_reads import TerritoryCohort, _cellule_cohort_rows

    connection = RecordingConnection(
        descriptor_row=("densite", "v1", 1, [{"measure": "densite"}], "missing",
                        {"label": "Densité"}, "v1", "ref-v1"),
        generic_rows=[("c1", "commune", "0", {"measure": "densite"}, 1, 10.0,
                       "measured", 100, 200)],
        provenance_rows=[("c1", "commune", "0", "census", "2020", "Census", "2020",
                          None, None)])
    cohort = TerritoryCohort("commune", None, None, (
        {"id": "c1", "type": "commune", "name": "Commune 1"},
        {"id": "c2", "type": "commune", "name": "Commune 2"}), "ref-v1")
    selected = {"value", "support_count", "denominator_count"}
    assert _cellule_cohort_rows(connection, "densite", "v1", cohort, selected) == [
        ("c1", "commune", "Commune 1", 10.0, 100, 200, "measured", "census",
         "Census", "2020", "2020", None, None)]
    fact_query, fact_params = next(
        (query, params) for query, params in connection.calls
        if "unnest(f.values, f.statuses)" in query and "FROM cellule_bloc" in query)
    # The read is bound to the published version and to the cohort's targets.
    assert fact_params == ("densite", "v1", "commune", ["c1", "c2"])
    assert "FROM (SELECT * FROM cellule_bloc WHERE" in fact_query
    provenance_query, provenance_params = next(
        (query, params) for query, params in connection.calls
        if "FROM cellule_bloc_source fs" in query)
    # Provenance is bound to the same live version as the facts, never the
    # whole resource's history.
    assert "fs.content_version=%s" in provenance_query
    assert provenance_params == ("densite", "v1", "commune", ["c1", "c2"])


def test_cohort_counts_are_version_bound():
    class Counting:
        def __init__(self):
            self.calls = []

        def execute(self, query, params=None):
            self.calls.append((query, params))
            return Result(row=(4,))

    connection = Counting()
    assert cellule_store.cohort_counts(
        connection, "densite", "v1", "commune", ["c1"]) == (4, 4)
    for query, params in connection.calls:
        assert params == ("densite", "v1", ["c1"]) or params == ("densite", "v1", "commune", ["c1"])


@pytest.mark.parametrize("table", ["cellule_bloc", "cellule_bloc_source",
                                   "cellule_comparison_group",
                                   "cellule_resource_descriptor"])
def test_every_cellule_relation_is_read_through_the_registry_gate(table):
    connection = RecordingConnection(registry=[("densite", "legacy")])
    cellule_store.cellule_resource_ids(connection, "scalar")
    for query, _params in connection.calls:
        assert table not in query


def test_the_scalar_facet_of_a_cellule_stored_resource_is_read_from_the_store(monkeypatch):
    """#1222: a legacy-only facet route never silently reads tables that no longer
    hold the resource ??" and never refuses a resource the registry moved."""
    from types import SimpleNamespace

    from api import snapshot_reads

    published = SimpleNamespace(storage="cellule", content_version="v1",
                                reference_content_version="ref-v1")
    monkeypatch.setattr(snapshot_reads, "live_resource_publication",
                        lambda *_args, **_kwargs: published)
    monkeypatch.setattr(snapshot_reads, "live_territory_reference_version",
                        lambda *_args, **_kwargs: "ref-v1")
    queries = []
    facts = {
        "value": 525.0, "support_count": 12, "denominator_count": 20,
        "sources": [{"source_id": "dvf", "name": "DVF", "vintage_id": "2025",
                     "version": "2025", "reference_date": None,
                     "publication_date": None}]}

    class Connection:
        def execute(self, query, params=None):
            queries.append(" ".join(query.split()))
            if "d.axis_length" in query and "FROM cellule_resource_descriptor d" in query:
                return Result(row=("prix_m2", "v1", 1,
                                   [{"measure": "prix_m2", "unit": "?/m?"}],
                                   "missing",
                                   {"label": "Prix au m?", "unit": "?/m?", "direction": "low",
                                    "comparison_facet": "prix_m2", "allowed_levels": ["commune"],
                                    "descriptor_version": "prix-descriptor-v1"},
                                   "v1", "ref-v1"))
            if "FROM cellule_resource_descriptor d" in query:
                return Result(rows=[("prix_m2", "habitat", "Prix au m?", "?/m?", "low",
                                     "prix_m2", ["commune"], "transactions", "sparse",
                                     "prix-descriptor-v1")])
            if "SELECT territory_type FROM territory_reference" in query:
                return Result(row=("commune",))
            if "unnest(f.values, f.statuses)" in query and "FROM cellule_bloc" in query:
                return Result(rows=[("35238", "commune", "0",
                                     {"measure": "prix_m2", "unit": "?/m?"},
                                     1, 525.0, "measured", 12, 20)])
            if "FROM cellule_bloc_source fs" in query:
                return Result(rows=[("35238", "commune", "0", "dvf", "2025", "DVF",
                                     "2025", None, None)])
            if "FROM cellule_bloc f" in query:
                return Result(row=("prix_m2", "35238", "commune", 525.0, "measured", 12, 20,
                                   "Prix au m?", "?/m?", "low", "prix_m2",
                                   "prix-descriptor-v1", "missing", "v1", facts["sources"]))
            raise AssertionError(query)

    connection = Connection()
    facet = snapshot_reads._scalar_facet_snapshot(
        connection, "commune", "35238", "prix_m2")
    assert facet == {
        "source_facet": "prix_m2", "content_version": "v1",
        "reference_content_version": "ref-v1",
        "descriptor_version": "prix-descriptor-v1",
        "descriptor": {"indicator_id": "prix_m2", "theme_id": "habitat",
                       "label": "Prix au m?", "unit": "?/m?", "direction": "low",
                       "comparison_facet": "prix_m2", "allowed_levels": ["commune"],
                       "denominator_semantics": "transactions", "completeness": "sparse",
                       "descriptor_version": "prix-descriptor-v1"},
        "observation": {"territory_id": "35238", "territory_type": "commune",
                        "status": "measured", "value": 525.0, "support_count": 12,
                        "denominator_count": 20, "sources": facts["sources"]}}
    assert not any("scalar_observation" in query for query in queries)


def test_the_scalar_facet_preflight_counts_the_store_rows(monkeypatch):
    from types import SimpleNamespace

    from api import snapshot_reads

    published = SimpleNamespace(storage="cellule", content_version="v1",
                                reference_content_version="ref-v1")
    monkeypatch.setattr(snapshot_reads, "live_resource_publication",
                        lambda *_args, **_kwargs: published)
    monkeypatch.setattr(snapshot_reads, "live_territory_reference_version",
                        lambda *_args, **_kwargs: "ref-v1")
    queries = []

    class Connection:
        def execute(self, query, params=None):
            queries.append(" ".join(query.split()))
            if "FROM cellule_resource_descriptor d" in query:
                return Result(rows=[("prix_m2", "habitat", "Prix au m²", "€/m²", "low",
                                     "prix_m2", ["commune"], "transactions", "sparse",
                                     "prix-descriptor-v1")])
            if "SELECT territory_type FROM territory_reference" in query:
                return Result(row=("commune",))
            if "FROM cellule_bloc" in query:
                return Result(row=(1,))
            raise AssertionError(query)

    assert snapshot_reads._scalar_facet_snapshot(
        Connection(), "commune", "35238", "prix_m2",
        preflight_only=True) == {"content_version": "v1",
                                 "reference_content_version": "ref-v1",
                                 "work_units": 2}  # one fact + one provenance row
    assert not any("scalar_observation" in query for query in queries)


def test_the_scalar_facet_comparison_budget_counts_the_store(monkeypatch):
    """#1222: the facet comparison's bounded budget counts the store the registry
    names, at that resource's live version."""
    from types import SimpleNamespace

    from api import snapshot_reads

    published = SimpleNamespace(storage="cellule", content_version="v1",
                                reference_content_version="ref-v1")
    monkeypatch.setattr(snapshot_reads, "live_resource_publication",
                        lambda *_args, **_kwargs: published)
    monkeypatch.setattr(snapshot_reads, "_theme_comparison_snapshot",
                        lambda *_args, **_kwargs: {"cohort_type": "commune",
                                                   "members": ["c1", "c2"],
                                                   "fixed_context": None})
    counted = {}

    def counts(_conn, resource_id, content_version, cohort_type, members,
               territory_id, territory_type):
        counted.update(resource_id=resource_id, content_version=content_version,
                       cohort_type=cohort_type, members=list(members),
                       territory_id=territory_id, territory_type=territory_type)
        return 2, 1

    monkeypatch.setattr(snapshot_reads, "_cellule_facet_counts", counts)

    class Connection:
        def execute(self, query, params=None):
            assert "FROM cellule_resource_descriptor d" in query
            return Result(rows=[("prix_m2", "habitat", "Prix au m²", "€/m²", "low",
                                 "prix_m2", ["commune"], "transactions", "sparse",
                                 "prix-descriptor-v1")])

    assert snapshot_reads._scalar_facet_comparison_preflight(
        Connection(), "commune", "c1", "prix_m2", "habitat", None, None) == 2 + 1 + 1
    assert counted == {"resource_id": "prix_m2", "content_version": "v1",
                       "cohort_type": "commune", "members": ["c1", "c2"],
                       "territory_id": "c1", "territory_type": "commune"}


def test_a_dynamic_comparison_counts_the_store_rows():
    """The selected-comparison work estimate counts the store's own rows, at the
    resource's live version (#1222)."""
    class Counting:
        def __init__(self):
            self.calls = []

        def execute(self, query, params=None):
            self.calls.append((" ".join(query.split()), params))
            return Result(row=(3,))

    connection = Counting()
    assert cellule_store.comparison_input_counts(
        connection, "densite", "v1", ["c1", "c2"]) == (3, 3)
    for query, params in connection.calls:
        assert "FROM cellule_bloc" in query or "FROM cellule_bloc_source" in query
        assert params == ("densite", "v1", ["c1", "c2"])


def test_a_profile_dependency_projects_the_cellule_descriptor_facet():
    connection = RecordingConnection(descriptor_rows=[
        ("part_passoires", "dpe", "Part de passoires", "kWh", "high", "part_passoires",
         ["commune"], "buildings", "sparse", "part-v1")])
    assert cellule_store.descriptor_facets(connection, ["part_passoires"]) == {
        "part_passoires": ("kWh", "high", ["commune"], "part_passoires")}


def test_a_profile_dependency_row_keeps_its_descriptor_without_a_fact():
    """The legacy LEFT JOIN yields one descriptor row when nothing matched; the
    store read must answer the same shape, or a sparse dependency would turn into
    a failed comparison."""
    class Connection:
        def __init__(self):
            self.calls = []

        def execute(self, query, params=None):
            self.calls.append(" ".join(query.split()))
            if "FROM cellule_resource_descriptor d" in query:
                return Result(rows=[("part_passoires", "dpe", "Part de passoires", "kWh",
                                     "high", "part_passoires", ["commune"], "buildings",
                                     "sparse", "part-v1")])
            if "FROM cellule_bloc f" in query:
                return Result(rows=[("part_passoires", "c2", 0.8, "measured")])
            raise AssertionError(query)

    connection = Connection()
    rows = cellule_store.scalar_dependency_rows(
        connection, {"distribution_dpe": "part_passoires"},
        "commune", ["c1", "c2"])
    assert rows == [
        ("distribution_dpe", "Part de passoires", "kWh", "high", "part_passoires",
         ["commune"], "part-v1", "c2", 0.8, "measured")]
    missing = cellule_store.scalar_dependency_rows(
        _EmptyFacts(), {"distribution_dpe": "part_passoires"}, "commune", ["c9"])
    assert missing == [
        ("distribution_dpe", "Part de passoires", "kWh", "high", "part_passoires",
         ["commune"], "part-v1", None, None, None)]


class _EmptyFacts:
    def execute(self, query, params=None):
        if "FROM cellule_resource_descriptor d" in query:
            return Result(rows=[("part_passoires", "dpe", "Part de passoires", "kWh",
                                 "high", "part_passoires", ["commune"], "buildings",
                                 "sparse", "part-v1")])
        if "FROM cellule_bloc f" in query:
            return Result(rows=[])
        raise AssertionError(query)


class _SqlCapture:
    def __init__(self):
        self.queries = []

    def execute(self, query, params=None):
        self.queries.append((query, params))
        return Result(rows=[])


def test_position_rows_filters_blocs_before_the_lateral_expansion():
    connection = _SqlCapture()
    cellule_store.position_rows(
        connection, "aedar", content_version="v", target_type="commune",
        target_ids=["56205"], bloc_keys=["typequ:A104"])
    sql = connection.queries[-1][0]
    assert "bloc_key=ANY" in sql
    assert sql.index("bloc_key=ANY") < sql.index("LATERAL unnest")


class _KeyProbeConnection:
    """Emulates the EXISTS-per-key probe over a fixed set of stored keys."""

    def __init__(self, stored):
        self.stored = set(stored)
        self.captured = None

    def execute(self, query, params=None):
        self.captured = (query, params)
        keys, _resource_id, _content_version = params
        return Result(rows=[(key,) for key in keys if key in self.stored])


def test_bloc_keys_present_answers_existence_with_exists_per_key():
    connection = _KeyProbeConnection({"typequ:A104", "typequ:B207"})
    present = cellule_store.bloc_keys_present(
        connection, "aedar", "v1", ["typequ:A104", "typequ:B207"])
    assert present == {"typequ:A104", "typequ:B207"}
    sql, params = connection.captured
    # Existence with EXISTS per key, stops at first match: no row-per-target scan.
    assert "EXISTS" in sql.upper()
    assert "unnest(%s::text[])" in sql
    assert "bloc_key=k" in sql
    # No output beyond the requested key; one row per requested key at most.
    assert params == (["typequ:A104", "typequ:B207"], "aedar", "v1")


def test_bloc_keys_present_absent_key_is_not_returned():
    connection = _KeyProbeConnection({"typequ:A104"})
    present = cellule_store.bloc_keys_present(
        connection, "aedar", "v1", ["typequ:ZZZ"])
    assert present == set()


def test_bloc_keys_present_mixed_keys_returns_only_present():
    connection = _KeyProbeConnection({"typequ:A104", "typequ:B207"})
    present = cellule_store.bloc_keys_present(
        connection, "aedar", "v1",
        ["typequ:A104", "typequ:ZZZ", "typequ:B207", "typequ:A104"])
    assert present == {"typequ:A104", "typequ:B207"}
    # Duplicate requested keys collapse; the probe keys are sorted.
    assert connection.captured[1][0] == ["typequ:A104", "typequ:B207", "typequ:ZZZ"]


def test_bloc_keys_present_empty_request_skips_the_query():
    connection = _KeyProbeConnection({"typequ:A104"})
    assert cellule_store.bloc_keys_present(connection, "aedar", "v1", []) == set()
    assert connection.captured is None


def test_a_cellule_descriptor_carries_a_declared_absence_rule():
    """#1324: a Cellule-stored descriptor declares its Règle d'absence."""
    connection = RecordingConnection(
        registry=[("densite", "cellule")],
        descriptor_row=("densite", "v1", 1, "measures", "missing",
                        {"label": "Densité"}, "v1", "ref-v1"))
    descriptor = cellule_store.declared_descriptor(connection, "densite")
    assert descriptor is not None
    from api.read_rows import ABSENCE_RULES, absence_rule
    assert "absence_rule" in descriptor
    assert descriptor["absence_rule"] in ABSENCE_RULES
    # The one validator accepts it (no second implementation).
    assert absence_rule(descriptor["absence_rule"]) == descriptor["absence_rule"]


class ComparisonConnection:
    """Answers the generic comparison read's queries; anything else is a failure."""

    def __init__(self, group_rows=(), territory_rows=(), peer_rows=(),
                 source_rows=(), packed_axis=()):
        self.group_rows = list(group_rows)
        self.territory_rows = list(territory_rows)
        self.peer_rows = list(peer_rows)
        self.source_rows = list(source_rows)
        self.packed_axis = packed_axis
        self.calls = []

    def execute(self, query, params=None):
        self.calls.append((query, params))
        if "FROM cellule_comparison_group g" in query:
            return Result(rows=self.group_rows)
        if "FROM cellule_comparison_territory t" in query:
            if "t.territory_id=ANY(%s::text[])" in query:
                return Result(rows=self.peer_rows)
            return Result(rows=self.territory_rows)
        if "FROM cellule_comparison_source l" in query:
            return Result(rows=self.source_rows)
        if "FROM cellule_resource_descriptor d" in query:
            return Result(row=("distribution_dpe", "v1", len(self.packed_axis) or 1,
                               self.packed_axis, "missing", {}, "v1", "ref-v1"))
        raise AssertionError(query)


def test_a_comparison_is_read_generically_per_cellule():
    """#1345: one generic read of group statistic, territory position and lineage.

    The rows carry the resource and Cellule identity (Bloc key, packed position),
    so a resource with several Cellules (a profile's A-G) is read by the same code
    as a scalar's one. No shape or family name is known here.
    """
    connection = ComparisonConnection(
        group_rows=[("part_passoires", "0", 1, "median", 0.8, 3, 2, 1, 2, True)],
        territory_rows=[("part_passoires", "0", 1, 0.9, "measured", 2, 1, 3, True)],
        source_rows=[("part_passoires", "src", "v1", "Source", "2024", None, None, "v1", "0")])
    read = cellule_store.read_comparison_cellules(
        connection, ["part_passoires"], context="default", group_id="commune:g1",
        cohort_type="commune", territory_id="c1")
    assert read.groups == [
        ("part_passoires", "0", 1, "median", 0.8, 3, 2, 1, 2, True)]
    assert read.territories == [
        ("part_passoires", "0", 1, 0.9, "measured", 2, 1, 3, True)]
    assert read.peers == []
    assert read.sources == [
        ("part_passoires", "src", "v1", "Source", "2024", None, None, "v1", "0")]
    group_query, group_params = next(
        call for call in connection.calls if "unnest(g.statistic_values)" in call[0])
    # The group read keeps the Cellule identity and the stored arrays' positions.
    for column in ("g.resource_id", "g.bloc_key", "e.position", "g.member_count",
                   "g.eligible_count", "g.missing_count", "g.lineage_source_count"):
        assert column in group_query, column
    # The one group-statistic validity law, shared with the collection reader.
    assert cellule_store._GROUP_STATISTIC_VALIDITY in group_query
    assert group_params == (["part_passoires"], "default", "commune:g1", "commune")
    territory_query, territory_params = next(
        call for call in connection.calls if "FROM cellule_comparison_territory t" in call[0])
    # The one validity law, not a second copy of it.
    assert cellule_store._TERRITORY_VALIDITY in territory_query
    assert territory_params == (["part_passoires"], "default", "commune:g1", "commune", "c1")
    source_query, source_params = next(
        call for call in connection.calls if "FROM cellule_comparison_source l" in call[0])
    assert "l.content_version" in source_query
    assert source_params == (["part_passoires"], "default", "commune:g1", "commune")


def test_comparison_peers_are_read_only_when_members_are_asked():
    connection = ComparisonConnection(
        group_rows=[("part_passoires", "0", 1, "median", 0.8, 3, 2, 1, 2, True)],
        territory_rows=[("part_passoires", "0", 1, 0.9, "measured", 2, 1, 3, True)],
        peer_rows=[("part_passoires", "c1", "0", 1, "measured", 2, 1, 3, True),
                   ("part_passoires", "c2", "0", 1, "suppressed", None, None, None, True)])
    without = cellule_store.read_comparison_cellules(
        connection, ["part_passoires"], context="default", group_id="g",
        cohort_type="commune", territory_id="c1")
    assert without.peers == []
    assert not any("t.territory_id=ANY" in query for query, _ in connection.calls)
    with_members = cellule_store.read_comparison_cellules(
        connection, ["part_passoires"], context="default", group_id="g",
        cohort_type="commune", territory_id="c1", members=["c1", "c2"])
    assert with_members.peers == [
        ("part_passoires", "c1", "0", 1, "measured", 2, 1, 3, True),
        ("part_passoires", "c2", "0", 1, "suppressed", None, None, None, True)]
    peer_query, peer_params = next(
        call for call in connection.calls if "t.territory_id=ANY" in call[0])
    assert cellule_store._TERRITORY_VALIDITY in peer_query
    assert peer_params == (["part_passoires"], "default", "g", "commune", ["c1", "c2"])


def test_a_comparison_read_is_one_query_per_table_for_the_whole_set():
    """#1345: the query count does not grow with the number of resources."""
    for ids in (["a"], ["a", "b", "c"]):
        connection = ComparisonConnection()
        cellule_store.read_comparison_cellules(
            connection, ids, context="default", group_id="g", cohort_type="commune",
            territory_id="c1", members=["c1", "c2"])
        assert len(connection.calls) == 4, ids
        connection = ComparisonConnection()
        cellule_store.read_comparison_cellules(
            connection, ids, context="default", group_id="g", cohort_type="commune")
        # Group and lineage: no territory position is asked, no query is spent.
        assert len(connection.calls) == 2, ids


def test_comparison_reads_without_a_focal_territory_skip_its_position():
    """A lineage-only caller asks for sources; no territory position is invented."""
    connection = ComparisonConnection(
        group_rows=[], source_rows=[
            ("part_passoires", "src", "v1", "Source", "2024", None, None, "v1", "0")])
    read = cellule_store.read_comparison_cellules(
        connection, ["part_passoires"], context="default", group_id="g",
        cohort_type="commune")
    assert read.territories == []
    assert read.sources
    assert not any("FROM cellule_comparison_territory t" in query
                   for query, _ in connection.calls)


def test_a_comparison_coordinate_selects_a_bloc_key_or_a_packed_position():
    """#1345: the comparison read's coordinate filter has read_cellules' shape."""
    packed_axis = [{"detail": "A", "sex": "F"}, {"detail": "G", "sex": "F"}]
    connection = ComparisonConnection(packed_axis=packed_axis)
    # A packed-axis coordinate filters positions through the declared axis,
    # expanded by the one packed-axis join read_cellules also uses.
    cellule_store.read_comparison_cellules(
        connection, ["distribution_dpe"], context="default", group_id="g",
        cohort_type="commune", territory_id="c1", coordinates={"detail": "A"})
    group_query, group_params = next(
        call for call in connection.calls if "unnest(g.statistic_values)" in call[0])
    assert cellule_store._PACKED_AXIS_ELEMENTS in cellule_store._POSITION_ELEMENTS
    assert cellule_store._PACKED_AXIS_ELEMENTS in group_query
    assert "ax.entry->>%s = %s" in group_query
    assert group_params[:4] == (["distribution_dpe"], "default", "g", "commune")
    assert group_params[4:] == ("detail", "A")
    # A Bloc-key coordinate narrows every comparison query (lineage carries the
    # Bloc key but no packed position).
    connection = ComparisonConnection(packed_axis=packed_axis)
    cellule_store.read_comparison_cellules(
        connection, ["distribution_dpe"], context="default", group_id="g",
        cohort_type="commune", territory_id="c1",
        coordinates={"typequ": "A104"})
    for query, params in connection.calls:
        if "FROM cellule_comparison_source l" in query:
            assert "l.bloc_key=%s" in query and params[-1] == "typequ:A104"
        elif "FROM cellule_comparison_group g" in query:
            assert "g.bloc_key = %s" in query and params[-1] == "typequ:A104"
    # No coordinate, no axis join: a scalar's read is the plain one.
    connection = ComparisonConnection()
    cellule_store.read_comparison_cellules(
        connection, ["part_passoires"], context="default", group_id="g",
        cohort_type="commune", territory_id="c1")
    assert not any("jsonb_array_elements(d.packed_axis)" in query
                   for query, _ in connection.calls)


def test_a_comparison_coordinate_addresses_one_resource():
    """One packed axis belongs to one resource; a set of resources has none."""
    connection = ComparisonConnection(packed_axis=[{"detail": "A"}])
    with pytest.raises(ValueError, match="one resource"):
        cellule_store.read_comparison_cellules(
            connection, ["a", "b"], context="default", group_id="g",
            cohort_type="commune", territory_id="c1", coordinates={"detail": "A"})
    assert connection.calls == []
