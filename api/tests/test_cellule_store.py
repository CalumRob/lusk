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
                 marker_rows=(), descriptor_rows=(), cohort_rows=(), state=None):
        self.registry = list(registry)
        self.descriptor_row = descriptor_row
        self.fact_row = fact_row
        self.marker_rows = list(marker_rows)
        self.descriptor_rows = list(descriptor_rows)
        self.cohort_rows = list(cohort_rows)
        self.state = state
        self.calls = []

    def execute(self, query, params=None):
        self.calls.append((query, params))
        if "FROM cellule_bloc f" in query:
            if "f.target_id=ANY(%s::text[])" in query:
                return Result(rows=self.cohort_rows)
            return Result(row=self.fact_row)
        if "FROM cellule_comparison_group g" in query:
            return Result(rows=self.marker_rows)
        if "FROM cellule_resource_descriptor d" in query:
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
    rows = [("population", "Population", "persons", "high", "population",
             ["commune"], "d-v1")]
    assert cellule_store.merge_scalar_descriptors(
        connection, rows, "demographie", "population") == rows
    assert cellule_store.scalar_resources(connection, "demographie", "population") == []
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


def test_a_cellule_fact_is_presented_in_the_scalar_response_layout():
    connection = RecordingConnection(
        registry=[("densite", "cellule")],
        fact_row=("densite", "35238", "commune", 12.5, "measured", 4, 10,
                  "Densité", "hab/km2", "high", "densite", "d-v1", "missing", "v1",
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
                         "descriptor_version", "absence_rule", "content_version", "sources"]
    assert row["value"] == 12.5 and row["status"] == "measured"
    assert row["content_version"] == "v1"
    assert row["sources"][0]["source_id"] == "census"
    fact_query, params = connection.calls[-1]
    assert params == ("v1", "densite", "35238", "commune")
    for column in ("e.value", "cellule_statut_nom(e.code)", "f.support_count", "f.denominator_count",
                   "d.descriptor->>'label'", "d.descriptor->>'unit'",
                   "d.descriptor->>'direction'", "d.descriptor->>'comparison_facet'",
                   "d.descriptor->>'descriptor_version'",
                   "FROM cellule_bloc_source fs", "AS sources",
                   "unnest(f.values, f.statuses)", "cellule_statut_nom"):
        assert column in fact_query, column


def test_a_selected_field_projection_stays_narrow():
    connection = RecordingConnection(
        registry=[("densite", "cellule")],
        fact_row=("densite", "35238", "commune", 12.5, "measured", "Densité",
                  "hab/km2", "high", "densite", "d-v1", "missing", "v1", []))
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
    connection = RecordingConnection(state=("cellule", "scalar"), descriptor_row=descriptor)
    assert cellule_store.descriptor_for(connection, "densite", "scalar") is not None
    assert cellule_store.descriptor_for(connection, "densite", "aedar") is None


def test_a_cohort_read_uses_the_live_version_and_the_shared_provenance_join():
    rows = [("c1", "commune", "Commune 1", 10.0, 100, 200, "measured", "census",
             "Census", "2020", "2020", None, None)]
    connection = RecordingConnection(cohort_rows=rows)
    selected = {"value", "support_count", "denominator_count"}
    assert cellule_store.cohort_fact_rows(
        connection, "densite", "v1", "commune", ["c1", "c2"], selected) == rows
    query, params = connection.calls[-1]
    assert params == ("densite", "v1", "commune", ["c1", "c2"])
    for column in ("f.target_id AS territory_id", "FROM cellule_bloc f",
                   "LEFT JOIN cellule_bloc_source s", "cellule_statut_nom(e.code) AS status",
                   "unnest(f.values, f.statuses)",
                   "sv.reference_date", "ORDER BY f.target_id,s.source_id,s.vintage_id"):
        assert column in query, column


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
    hold the resource — and never refuses a resource the registry moved."""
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
            if "FROM cellule_resource_descriptor d" in query:
                return Result(row=("prix_m2", "habitat", "Prix au m²", "€/m²", "low",
                                   "prix_m2", ["commune"], "transactions", "sparse",
                                   "prix-descriptor-v1"))
            if "SELECT territory_type FROM territory_reference" in query:
                return Result(row=("commune",))
            if "FROM cellule_bloc f" in query:
                return Result(row=("prix_m2", "35238", "commune", 525.0, "measured", 12, 20,
                                   "Prix au m²", "€/m²", "low", "prix_m2",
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
                       "label": "Prix au m²", "unit": "€/m²", "direction": "low",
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
                return Result(row=("prix_m2", "habitat", "Prix au m²", "€/m²", "low",
                                   "prix_m2", ["commune"], "transactions", "sparse",
                                   "prix-descriptor-v1"))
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

    monkeypatch.setattr(cellule_store, "facet_comparison_counts", counts)

    class Connection:
        def execute(self, query, params=None):
            assert "FROM cellule_resource_descriptor d" in query
            return Result(row=("prix_m2", "habitat", "Prix au m²", "€/m²", "low",
                               "prix_m2", ["commune"], "transactions", "sparse",
                               "prix-descriptor-v1"))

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
        ("part_passoires", "Part de passoires", "kWh", "high", "part_passoires",
         ["commune"], "part-v1")])
    assert cellule_store.scalar_descriptor_facets(connection, ["part_passoires"]) == {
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
                return Result(rows=[("part_passoires", "Part de passoires", "kWh",
                                     "high", "part_passoires", ["commune"], "part-v1")])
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
            return Result(rows=[("part_passoires", "Part de passoires", "kWh", "high",
                                 "part_passoires", ["commune"], "part-v1")])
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
