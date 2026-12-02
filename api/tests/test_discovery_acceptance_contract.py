"""Discovery advertises only combinations accepted by the published reader contract."""

from contextlib import contextmanager
from types import SimpleNamespace

from fastapi.testclient import TestClient

from api import main
from api.aedar_models import AEDAR_AGGREGATE_READINGS
from api.resource_catalogue import database_resource_catalogue, default_resource_grammar
from api.resource_requests import ResourceReadItem
from api.scripts import http_sweep
from api.semantic_resource_reader import SemanticResourceReader
from api.snapshot_reads import _owned_series_route


LEVEL_IDS = {
    "commune": ("c1", "c2"),
    "epci": ("e1", "e2"),
    "departement": ("d1", "d2"),
    "region": ("r1", "r2"),
}


def _series_metadata():
    owner = "raccordement_courbe"
    alias = "raccordement_reference"
    return {
        "theme": "mobilite",
        "indicator_keys": [owner, alias],
        "sources": {owner: "raccordement_source", alias: "raccordement_source"},
        "source_records": {"raccordement_source": {"name": "Raccordement"}},
        "indicator_pages": {
            owner: {
                "indicator": owner,
                "label": "Courbe de raccordement",
                "unit": "%",
                "direction": "high",
                "levels": ["commune", "epci", "departement", "region"],
                "axis_kind": "duration_minute",
                "comparison": {"unit": "%"},
            },
        },
        "owned_series_routes": {
            owner: {
                "dataset_id": "raccordement_courbe",
                "indicator_id": owner,
                "axis_kind": "duration_minute",
                # The producer declares the public minutes; the published
                # descriptor stores the same points as `tNNNN` keys.
                "axis_values": ["0", "15", "360"],
                "reference_read_route": True,
                "reference_indicator": alias,
                "reference_id": "bretagne_all_assessed_communes_mean",
            },
        },
    }


def _profile_metadata():
    indicator = "distribution_dpe"
    return {
        "theme": "habitat",
        "indicator_keys": [indicator],
        "sources": {indicator: "dpe_source"},
        "source_records": {"dpe_source": {"name": "DPE"}},
        "indicator_pages": {
            indicator: {
                "indicator": indicator,
                "label": "Distribution DPE",
                "unit": "%",
                "direction": "low",
                "levels": ["commune", "epci", "departement"],
                "family": "distribution",
                "comparison": {
                    "indicator": "part_passoires",
                    "label": "Part de passoires",
                    "unit": "%",
                    "details": ["A", "B"],
                },
            },
        },
        "profile_contracts": {indicator: {"completeness": "dense_complete"}},
    }


class Cursor:
    def __init__(self, rows=(), row=None):
        self.rows = list(rows)
        self.row = row

    def fetchone(self):
        return self.row if self.row is not None else (self.rows[0] if self.rows else None)

    def fetchall(self):
        return self.rows


class FixtureConnection:
    """Answer the registry, published descriptors and reader preflight lookups."""

    def __init__(self):
        self.statements = []
        series = _series_metadata()
        profile = _profile_metadata()
        self.registry_rows = [
            ("raccordement_courbe", "series-v1", "raccordement_courbe",
             {"kind": "indicator", "metadata": series}, True),
            ("raccordement_courbe", "series-v1", "raccordement_reference",
             {"kind": "indicator", "metadata": series}, True),
            ("distribution_dpe", "profile-v1", "distribution_dpe",
             {"kind": "indicator", "metadata": profile}, True),
            ("aedar", "aedar-v1", "aedar_territorial_aggregate",
             {"kind": "aedar_source_grain"}, True),
            ("aedar", "aedar-v1", "aedar_territory_summary",
             {"kind": "aedar_territory_summary"}, True),
        ]
        # The stored keys differ from the public minutes on purpose: that is
        # the drift #1204 records, and it must be translated, never advertised.
        self.series_axis = (["t0000", "t0015", "t0360"], [0, 15, 360])

    @contextmanager
    def transaction(self):
        yield

    def _territory_type(self, identity):
        return {"c": "commune", "e": "epci", "d": "departement", "r": "region"}.get(
            identity[0] if identity else "", "commune")

    def execute(self, sql, params=None):
        normalized = " ".join(sql.split())
        self.statements.append(normalized)
        if normalized.startswith("SET TRANSACTION"):
            return Cursor()
        if "SELECT p.resource_id,COALESCE(to_jsonb(p)->>'storage','legacy')" in normalized:
            return Cursor()
        if "FROM resource_publication_descriptor d" in normalized:
            return Cursor(self.registry_rows)
        if "SELECT dataset_id,theme_id,indicator_id,axis_values,axis_numeric_values,active_read_route FROM series_dataset_descriptor" in normalized:
            return Cursor(rows=[("raccordement_courbe", "mobilite", "raccordement_courbe",
                                 *self.series_axis, True)])
        if "SELECT d.dataset_id,s.theme_id,d.indicator_id,d.reference_id,d.reference_indicator_id,d.active_read_route,s.axis_values FROM series_named_reference_descriptor" in normalized:
            return Cursor(rows=[("raccordement_courbe", "mobilite", "raccordement_courbe",
                                 "bretagne_all_assessed_communes_mean", "raccordement_reference",
                                 True, ["5", "15", "360"])])
        if "SELECT indicator_id,axis_values FROM series_descriptor" in normalized:
            return Cursor()
        if "SELECT indicator_id,axis_name,axis_key FROM profile_axis" in normalized:
            return Cursor(rows=[("distribution_dpe", "detail", "A"),
                                ("distribution_dpe", "detail", "B")])
        if "SELECT indicator_id,comparison_detail,comparison_sex,comparison_scalar FROM profile_descriptor" in normalized:
            return Cursor(rows=[("distribution_dpe", "A", None, "part_passoires")])
        if "SELECT indicator_id,detail_key FROM observed_collection_category" in normalized:
            return Cursor()
        if "SELECT DISTINCT indicator_id,observation_period FROM period_detail_observation" in normalized:
            return Cursor()
        if normalized.startswith("SELECT to_regclass('series_dataset_descriptor')"):
            return Cursor(row=("series_dataset_descriptor",))
        if "SELECT 1 FROM series_dataset_descriptor WHERE indicator_id=%s LIMIT 1" in normalized:
            return Cursor(row=(1,) if params[0] == "raccordement_courbe" else None)
        if "information_schema.columns" in normalized and "active_read_route" in normalized:
            return Cursor(row=(True,))
        if "SELECT dataset_id,theme_id,indicator_id FROM series_dataset_descriptor" in normalized:
            return Cursor(rows=[("raccordement_courbe", "mobilite", "raccordement_courbe")]
                          if params[0] == "raccordement_courbe" else [])
        if normalized.startswith("SELECT to_regclass('series_named_reference_descriptor')"):
            return Cursor(row=("series_named_reference_descriptor",))
        if "FROM series_named_reference_descriptor d JOIN series_dataset_descriptor s" in normalized:
            return Cursor(rows=[("raccordement_courbe", "mobilite", "raccordement_courbe",
                                 "bretagne_all_assessed_communes_mean")]
                          if params[0] == "raccordement_reference" else [])
        if "SELECT 1 FROM series_named_reference_descriptor" in normalized:
            return Cursor(row=(1,) if params[0] == "raccordement_reference" else None)
        if "SELECT axis_values,axis_numeric_values FROM series_dataset_descriptor" in normalized:
            return Cursor(row=self.series_axis)
        if "SELECT axis_values FROM series_dataset_descriptor" in normalized:
            return Cursor(row=(self.series_axis[0],))
        if "SELECT axis_values FROM series_descriptor" in normalized:
            return Cursor(row=(self.series_axis[0],))
        if "SELECT comparison_detail,comparison_sex,comparison_scalar FROM profile_descriptor" in normalized:
            return Cursor(row=("A", None, "part_passoires"))
        if "SELECT allowed_levels FROM profile_descriptor" in normalized:
            return Cursor(row=(["commune", "epci", "departement"],))
        if "SELECT axis_key FROM profile_axis" in normalized:
            return Cursor(rows=[("A",), ("B",)])
        if "SELECT territory_id,territory_type FROM territory_reference WHERE territory_id=ANY" in normalized:
            return Cursor(rows=[(identity, self._territory_type(identity)) for identity in params[0]])
        if "SELECT 1 FROM territory_reference WHERE territory_type=%s AND territory_id=%s" in normalized:
            return Cursor(row=(1,))
        if "SELECT territory_type FROM territory_reference WHERE territory_id=%s" in normalized:
            return Cursor(row=(self._territory_type(params[0]),))
        if "SELECT t.epci_id,r.territory_id" in normalized:
            return Cursor(row=(None, "r1"))
        if "SELECT epci_id,density_class_code FROM territory_reference" in normalized:
            return Cursor(row=("e1", "D1"))
        if "SELECT littoral_code FROM territory_reference" in normalized:
            return Cursor(row=("C",))
        if "SELECT territory_id FROM territory_reference WHERE territory_type=%s AND density_class_code=%s" in normalized:
            return Cursor(rows=[("c1",), ("c2",)])
        if "SELECT territory_id FROM territory_reference WHERE territory_type='commune' AND littoral_code=%s" in normalized:
            return Cursor(rows=[("c1",), ("c2",)])
        if "SELECT territory_id FROM territory_reference WHERE territory_type='commune' AND epci_id=%s" in normalized:
            return Cursor(rows=[("c1",), ("c2",)])
        if "SELECT territory_id FROM territory_reference WHERE territory_type='commune'" in normalized:
            return Cursor(rows=[("c1",), ("c2",)])
        if "SELECT territory_id FROM territory_reference WHERE territory_type=%s" in normalized:
            level = params[0]
            return Cursor(rows=[(identity,) for identity in LEVEL_IDS.get(level, ())])
        if "FROM resource_publication" in normalized and "retired=false" in normalized:
            rows = []
            for resource_id in params[0]:
                if resource_id == "aedar":
                    rows.append((resource_id, "aedar", "aedar-v1", "ref-v1"))
                elif resource_id == "raccordement_courbe":
                    rows.append((resource_id, "ordered_series", "series-v1", "ref-v1"))
                elif resource_id == "distribution_dpe":
                    rows.append((resource_id, "declared_profile", "profile-v1", "ref-v1"))
            return Cursor(rows=rows)
        if "FROM table_publication" in normalized and "territory_reference" in normalized:
            return Cursor(row=("ref-v1", 6))
        if "FROM table_publication s" in normalized and "aedar_territory_summary" in normalized:
            return Cursor(row=("summary-v1", 1, "ref-v1", "aedar-v1", "aedar-v1", "ref-v1", "ref-v1"))
        if "FROM table_publication p" in normalized and "aedar_territorial_aggregate" in normalized:
            return Cursor(row=("aedar-v1", 1, "ref-v1", "ref-v1"))
        if "FROM aedar_comparison_publication p" in normalized:
            measures = len(AEDAR_AGGREGATE_READINGS)
            return Cursor(row=("comparison-v1", "2026-v1", "aedar-v1", "ref-v1", "input-v1", {},
                               1, 0, "reference_only", "aedar-v1", "ref-v1", 1, measures,
                               measures, measures, 1, 1, 1, measures, measures, measures, 1))
        if "SELECT DISTINCT typequ FROM aedar_territorial_aggregate" in normalized:
            return Cursor(rows=[("A104",)])
        if "SELECT count(*) FROM aedar_territorial_aggregate" in normalized:
            return Cursor(row=(1,))
        if "SELECT count(*) FROM series_dataset_observation" in normalized:
            return Cursor(row=(1,))
        if "SELECT count(*) FROM series_observation_provenance" in normalized:
            return Cursor(row=(1,))
        raise AssertionError(f"Unexpected SQL: {normalized}")


class BatchCountingConnection:
    """Registry plus batched and legacy descriptor lookups for query-count proofs."""

    def __init__(self, resource_count):
        self.statements = []
        self.registry_rows = []
        self.series_rows = []
        self.profile_axes = []
        self.profile_defaults = []
        for index in range(resource_count):
            series_id = f"series_{index:03d}"
            profile_id = f"profile_{index:03d}"
            series_metadata = {
                "theme": "fixture",
                "indicator_keys": [series_id],
                "sources": {series_id: "source_a"},
                "source_records": {"source_a": {"name": "Source A"}},
                "indicator_pages": {series_id: {
                    "indicator": series_id, "label": series_id, "unit": "count",
                    "direction": "high", "levels": ["commune"],
                    "axis_kind": "year", "axis_values": ["2026"],
                }},
                "owned_series_routes": {series_id: {
                    "dataset_id": series_id, "axis_kind": "year", "axis_values": ["2026"],
                }},
            }
            profile_metadata = {
                "theme": "fixture",
                "indicator_keys": [profile_id],
                "sources": {profile_id: "source_a"},
                "source_records": {"source_a": {"name": "Source A"}},
                "indicator_pages": {profile_id: {
                    "indicator": profile_id, "label": profile_id, "unit": "%",
                    "direction": "high", "levels": ["commune"],
                    "comparison": {"unit": "%", "details": ["A"]},
                }},
                "profile_contracts": {profile_id: {"completeness": "dense_complete"}},
            }
            self.registry_rows.extend([
                (series_id, "series-v1", series_id,
                 {"kind": "indicator", "metadata": series_metadata}, True),
                (profile_id, "profile-v1", profile_id,
                 {"kind": "indicator", "metadata": profile_metadata}, True),
            ])
            self.series_rows.append((series_id, "fixture", series_id, ["2026"], None, True))
            self.profile_axes.append((profile_id, "detail", "A"))
            self.profile_defaults.append((profile_id, "A", None, None))

    @contextmanager
    def transaction(self):
        yield

    def execute(self, sql, params=None):
        normalized = " ".join(sql.split())
        self.statements.append(normalized)
        if normalized.startswith("SET TRANSACTION"):
            return Cursor()
        if "SELECT p.resource_id,COALESCE(to_jsonb(p)->>'storage','legacy')" in normalized:
            return Cursor()
        if "FROM resource_publication_descriptor d" in normalized:
            return Cursor(self.registry_rows)
        if "SELECT dataset_id,theme_id,indicator_id,axis_values,axis_numeric_values,active_read_route FROM series_dataset_descriptor" in normalized:
            return Cursor(self.series_rows)
        if "SELECT d.dataset_id,s.theme_id,d.indicator_id,d.reference_id,d.reference_indicator_id,d.active_read_route,s.axis_values FROM series_named_reference_descriptor" in normalized:
            return Cursor()
        if "SELECT indicator_id,axis_values FROM series_descriptor" in normalized:
            return Cursor()
        if "SELECT indicator_id,axis_name,axis_key FROM profile_axis" in normalized:
            return Cursor(self.profile_axes)
        if "SELECT indicator_id,comparison_detail,comparison_sex,comparison_scalar FROM profile_descriptor" in normalized:
            return Cursor(self.profile_defaults)
        if "FROM observed_collection_category" in normalized:
            return Cursor()
        if "FROM period_detail_observation" in normalized:
            return Cursor()
        # Legacy per-resource reader lookups, so the RED proof fails on count
        # growth rather than on an unsupported fake query.
        if normalized.startswith("SELECT to_regclass('series_dataset_descriptor')"):
            return Cursor(row=("series_dataset_descriptor",))
        if normalized.startswith("SELECT to_regclass('series_named_reference_descriptor')"):
            return Cursor(row=("series_named_reference_descriptor",))
        if "SELECT 1 FROM series_dataset_descriptor WHERE indicator_id=%s LIMIT 1" in normalized:
            return Cursor(row=(1,))
        if "information_schema.columns" in normalized and "active_read_route" in normalized:
            return Cursor(row=(True,))
        if "SELECT dataset_id,theme_id,indicator_id FROM series_dataset_descriptor" in normalized:
            return Cursor(rows=[row[:3] for row in self.series_rows if row[2] == params[0]])
        if "FROM series_named_reference_descriptor d JOIN series_dataset_descriptor s" in normalized:
            return Cursor()
        if "SELECT 1 FROM series_named_reference_descriptor" in normalized:
            return Cursor()
        if "SELECT axis_values,axis_numeric_values FROM series_dataset_descriptor" in normalized:
            return Cursor(row=next((row[3], row[4]) for row in self.series_rows
                                   if row[0] == params[0] and row[2] == params[1]))
        if "SELECT axis_key FROM profile_axis" in normalized:
            return Cursor(rows=[(row[2],) for row in self.profile_axes
                                if row[0] == params[0] and row[1] == params[1]])
        if "SELECT comparison_detail,comparison_sex,comparison_scalar FROM profile_descriptor" in normalized:
            return Cursor(row=next(row for row in self.profile_defaults if row[0] == params[0]))
        raise AssertionError(f"Unexpected SQL: {normalized}")


class Connections:
    def __init__(self, connection):
        self.current = connection

    @contextmanager
    def connection(self):
        yield self.current


def validation_reader():
    def comparison_snapshot(*args, **kwargs):
        if kwargs.get("publication_family") == "ordered_series":
            return {"result": {"mean_curve": {"points": [{"axis": "t0000", "value": 1.0},
                                          {"axis": "t0015", "value": 2.0}]}}}
        return {"result": {"cells": [{"detail": "A", "axis": "5"}]}}

    return SemanticResourceReader(
        indicator_facts_snapshot=lambda *args, **kwargs: {"work_units": 1},
        indicator_comparison_preflight=lambda *args, **kwargs: {"members": [], "fixed_context": None},
        indicator_comparison_snapshot=comparison_snapshot,
        owned_series_route=_owned_series_route,
        owned_named_reference_snapshot=lambda *args, **kwargs: {},
        comparison_field_selection=lambda fields: fields,
        max_owned_series_provenance_per_point=8,
    )


@contextmanager
def client_env(connection=None):
    connection = connection or FixtureConnection()
    repository = main.ReadRepository(Connections(connection))
    reader = validation_reader()
    overrides = {
        main.get_repository: lambda: repository,
        main.get_semantic_resource_reader: lambda: reader,
    }
    previous = {dependency: main.app.dependency_overrides.get(dependency)
                for dependency in overrides}
    main.app.dependency_overrides.update(overrides)
    try:
        with TestClient(main.app) as client:
            yield client, connection, reader
    finally:
        for dependency, value in previous.items():
            if value is None:
                main.app.dependency_overrides.pop(dependency, None)
            else:
                main.app.dependency_overrides[dependency] = value


def _resources(client):
    response = client.get("/api/resources")
    assert response.status_code == 200, response.text
    return {resource["resource_id"]: resource for resource in response.json()["resources"]}


def _catalogue(connection):
    return database_resource_catalogue(connection, default_resource_grammar())


def _item(resource, level, intent_kind, *, context=None, coordinates=None):
    target_id = LEVEL_IDS[level][0]
    intent = {"kind": intent_kind}
    if intent_kind == "fixed_comparison":
        intent["context"] = context or "default"
    elif intent_kind == "selected_comparison":
        intent["members"] = [{"type": level, "id": identity} for identity in LEVEL_IDS[level]]
    return ResourceReadItem.model_validate({
        "resource": resource["resource_id"],
        "target": {"kind": "territory", "type": level, "id": target_id},
        "coordinates": coordinates,
        "intent": intent,
    })


def test_owned_series_discovery_advertises_the_published_public_values():
    with client_env() as (client, connection, _reader):
        resources = _resources(client)
        for resource_id in ("raccordement_courbe", "raccordement_reference"):
            axis_values = dict(resources[resource_id]["axis_values"])
            # The descriptor stores `t0000`/`t0015`/`t0360`; discovery and the
            # request grammar speak the public minutes those keys address.
            assert axis_values["duration_minute"] == ["0", "15", "360"]
        # The sweep derives its coordinate from the same advertisement.
        assert http_sweep._coordinates(resources["raccordement_courbe"]) == {
            "duration_minute": ["0"]}

        accepted = client.post("/api/resources/read", json={
            "resource": "raccordement_courbe",
            "target": {"kind": "territory", "type": "commune", "id": "c1"},
            "coordinates": {"duration_minute": ["15"]},
            "intent": {"kind": "selected_comparison",
                       "members": [{"type": "commune", "id": "c2"}]},
        })
        assert accepted.status_code == 200, accepted.text
        # The public minute addressed the stored point, so one row survives.
        assert accepted.json()["result"]["mean_curve"]["points"] == [{"axis": "t0015", "value": 2.0}]

        refused = client.post("/api/resources/read", json={
            "resource": "raccordement_courbe",
            "target": {"kind": "territory", "type": "commune", "id": "c1"},
            "coordinates": {"duration_minute": ["t0015"]},
            "intent": {"kind": "facts"},
        })
        assert refused.status_code == 422
        assert "coordinate value is not declared" in refused.json()["detail"].lower()


def test_scalar_backed_profile_fixed_comparison_stays_coordinate_less():
    with client_env() as (client, _connection, _reader):
        resources = _resources(client)
        profile = resources["distribution_dpe"]
        assert "fixed_comparison" in profile["intents"]
        assert "fixed_comparison" not in profile["intents_with_coordinates"]

        accepted = client.post("/api/resources/read", json={
            "resource": "distribution_dpe",
            "target": {"kind": "territory", "type": "commune", "id": "c1"},
            "intent": {"kind": "fixed_comparison", "context": "default"},
        })
        assert accepted.status_code == 200, accepted.text

        refused = client.post("/api/resources/read", json={
            "resource": "distribution_dpe",
            "target": {"kind": "territory", "type": "commune", "id": "c1"},
            "coordinates": {"detail": ["A"]},
            "intent": {"kind": "fixed_comparison", "context": "default"},
        })
        assert refused.status_code == 422
        assert refused.json()["detail"] == "Fixed profile comparisons require a declared detail facet"


def test_aedar_fixed_comparison_contexts_are_discovered_per_level():
    with client_env() as (client, _connection, _reader):
        resources = _resources(client)
        expected = {
            "commune": ["density_class", "littoral", "epci", "bretagne"],
            "epci": ["same_level"],
            "departement": ["same_level"],
            "region": [],
        }
        for resource_id in ("aedar_territorial_aggregate", "aedar_territory_summary"):
            assert resources[resource_id]["context_values_by_level"] == expected

        refused = client.post("/api/resources/read", json={
            "resource": "aedar_territory_summary",
            "target": {"kind": "territory", "type": "region", "id": "r1"},
            "coordinates": {"horizon": ["5"], "mode": ["walk"], "kind": ["diversity"]},
            "intent": {"kind": "fixed_comparison", "context": "bretagne"},
        })
        assert refused.status_code == 422
        assert refused.json()["detail"] == "Commune reference is unavailable for this territory scope"


def _advertised_items(resources):
    for resource in resources:
        coordinates = http_sweep._coordinates(resource)
        if "named_reference" in resource["target_kinds"] and resource.get("target_ids"):
            yield ResourceReadItem.model_validate({
                "resource": resource["resource_id"],
                "target": {"kind": "named_reference", "id": resource["target_ids"][0]},
                "coordinates": coordinates,
                "intent": {"kind": "facts"},
            })
        if "territory" not in resource["target_kinds"]:
            continue
        coordinate_intents = resource.get("intents_with_coordinates", resource["intents"])
        for level in resource["allowed_levels"]:
            for intent_kind in resource["intents"]:
                intent_coordinates = coordinates if intent_kind in coordinate_intents else None
                if intent_kind == "facts":
                    yield _item(resource, level, intent_kind, coordinates=intent_coordinates)
                elif intent_kind == "selected_comparison":
                    yield _item(resource, level, intent_kind, coordinates=intent_coordinates)
                elif intent_kind == "fixed_comparison":
                    by_level = resource.get("context_values_by_level")
                    contexts = (by_level.get(level, []) if isinstance(by_level, dict)
                                else resource.get("context_values") or ["default"])
                    for context in contexts:
                        yield _item(resource, level, intent_kind, context=context,
                                    coordinates=intent_coordinates)


def test_every_advertised_fixture_combination_passes_reader_preflight():
    with client_env() as (client, connection, reader):
        resources = list(_resources(client).values())
        catalogue = _catalogue(connection)
        items = list(_advertised_items(resources))
        assert items
        for item in items:
            estimate = reader.preflight(connection, item, catalogue, snapshot_state={})
            assert isinstance(estimate, int) and estimate >= 0, item


# One catalogue query plus one set-based prefetch per live descriptor family.
# This series + declared-profile fixture uses four families (owned series,
# legacy series, profile axis, profile default) and never one query per
# resource, so the count does not grow with the catalogue: 5 queries for 38
# live resources, versus 191 before the batch. A catalogue with every family
# live tops out at 8 (1 + 7).
DISCOVERY_SELECT_QUERIES = 5


def test_discovery_descriptor_query_count_is_constant_as_resource_count_grows():
    counts = []
    # 19 pairs = 38 advertised resources, the order of the live catalogue.
    for resource_count in (1, 19):
        connection = BatchCountingConnection(resource_count)
        with client_env(connection) as (client, _connection, _reader):
            response = client.get("/api/resources")
            assert response.status_code == 200, response.text
            assert len(response.json()["resources"]) == resource_count * 2
        selects = sum(sql.startswith("SELECT") for sql in connection.statements)
        counts.append(selects)
    assert counts == [DISCOVERY_SELECT_QUERIES, DISCOVERY_SELECT_QUERIES]


def test_discovery_survives_resources_with_unavailable_typed_descriptors():
    connection = BatchCountingConnection(1)
    connection.series_rows = []
    connection.profile_axes = []
    with client_env(connection) as (client, _connection, _reader):
        response = client.get("/api/resources")
        assert response.status_code == 200, response.text
        resources = {resource["resource_id"]: resource
                     for resource in response.json()["resources"]}
        assert dict(resources["series_000"]["axis_values"])["year"] == []
        assert dict(resources["profile_000"]["axis_values"])["detail"] == []
        assert resources["series_000"]["cellule"] is None
        assert resources["profile_000"]["cellule"] is None
