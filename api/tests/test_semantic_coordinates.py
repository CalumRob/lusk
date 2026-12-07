from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from api.series_axis import PublishedSeriesAxis
from api.tests.resource_catalogue_fixtures import default_resource_catalogue
from api.resource_requests import ResourceReadItem
from api.semantic_resource_reader import SemanticResourceReader


class Connection:
    def __init__(self, axis_values):
        self.axis_values = axis_values
        self.statements = []

    def execute(self, sql, params=None):
        self.statements.append(sql)
        if "SELECT territory_id,territory_type FROM territory_reference WHERE territory_id=ANY" in sql:
            return Cursor([(territory_id, "commune") for territory_id in params[0]])
        if "FROM resource_publication" in sql:
            ids = params[0] if params else []
            rows = []
            for rid in ids:
                if rid == "prix_m2":
                    rows.append(("prix_m2", "owned_series", "series-v1", "ref-v1"))
                else:
                    rows.append((rid, "collection", "coll-v1", "ref-v1"))
            return Cursor(rows)
        if "FROM observed_collection_category" in sql:
            return Cursor([(value,) for value in ("ACV", "PVD")])
        if "FROM series_descriptor" in sql:
            return Cursor([(self.axis_values,)])
        raise AssertionError(sql)


class Cursor:
    def __init__(self, rows):
        self.rows = rows

    def fetchall(self):
        return self.rows

    def fetchone(self):
        return self.rows[0] if self.rows else None


def reader():
    return SemanticResourceReader(
        indicator_facts_snapshot=lambda *args, **kwargs: {"work_units": 3},
        indicator_comparison_preflight=lambda *args, **kwargs: None,
        indicator_comparison_snapshot=lambda *args, **kwargs: {},
        owned_series_route=lambda *args, **kwargs: None,
        owned_named_reference_snapshot=lambda *args, **kwargs: {},
        comparison_field_selection=lambda fields: fields,
        max_owned_series_provenance_per_point=8,
    )


def item(resource, axis, value, intent=None):
    return ResourceReadItem.model_validate({
        "resource": resource,
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "coordinates": {axis: [value]},
        "intent": intent or {"kind": "facts"},
    })


def test_membership_coordinate_filters_category_rows_instead_of_returning_empty():
    catalogue = default_resource_catalogue.__wrapped__()
    resource = catalogue.resources_by_id["couverture_programmes"]
    request = item("couverture_programmes", "membership", "ACV")
    conn = Connection([])
    domains = reader()._coordinate_values(conn, request, resource)
    assert domains["membership"] == {"ACV", "PVD"}
    data = reader()._filter_coordinates(
        {"result": [{"cellule": {"detail": "ACV"}}, {"cellule": {"detail": "PVD"}}]},
        request.coordinates, resource)
    assert data["result"] == [{"cellule": {"detail": "ACV"}}]


def test_dynamic_axis_domain_comes_from_published_descriptor_not_facts():
    catalogue = default_resource_catalogue.__wrapped__()
    resource = catalogue.resources_by_id["prix_m2"]
    valid = item("prix_m2", "year", "2020")
    conn = Connection(["2020", "2021"])
    assert reader()._coordinate_values(conn, valid, resource)["year"] == {"2020", "2021"}
    invalid = item("prix_m2", "year", "2030")
    with pytest.raises(HTTPException) as error:
        reader().preflight(conn, invalid, catalogue)
    assert error.value.status_code == 422
    # Shared identity/registry gates plus descriptor lookup; no facts read.
    assert len(conn.statements) == 4


@pytest.mark.parametrize("coordinate,rows,expected", [
    ({"membership": ["ACV"]},
     [{"cellule": {"detail": "ACV"}}, {"cellule": {"detail": "PVD"}}],
     [{"cellule": {"detail": "ACV"}}]),
    ({"year": ["2021"]},
     [{"cellule": {"axis": "2020"}}, {"cellule": {"axis": "2021"}}],
     [{"cellule": {"axis": "2021"}}]),
    ({"declared_detail": ["A"]},
     [{"cellule": {"axis": "A"}}, {"cellule": {"axis": "B"}}],
     [{"cellule": {"axis": "A"}}]),
    ({"sex": ["F"]},
     [{"cellule": {"sex": "F"}}, {"cellule": {"sex": "M"}}],
     [{"cellule": {"sex": "F"}}]),
    ({"typequ": ["B316"]},
     [{"cellule": {"typequ": "B316"}}, {"cellule": {"typequ": "A104"}}],
     [{"cellule": {"typequ": "B316"}}]),
    ({"period": ["2025"]},
     [{"observation_period": "2024"}, {"observation_period": "2025"}],
     [{"observation_period": "2025"}]),
])
def test_declared_axis_names_bind_to_typed_row_properties(coordinate, rows, expected):
    resource = SimpleNamespace()
    result = reader()._filter_coordinates({"result": rows}, coordinate, resource)
    assert result["result"] == expected


def test_comparison_coordinate_grammar_is_supported_but_not_ignored():
    parsed = item("prix_m2", "year", "2021", {"kind": "selected_comparison", "members": [
        {"type": "commune", "id": "22002"}]})
    assert parsed.coordinates == {"year": ["2021"]}
    result = reader()._filter_coordinates({"result": [
        {"cellule": {"axis": "2020"}, "value": 1},
        {"cellule": {"axis": "2021"}, "value": 2}]},
        parsed.coordinates, SimpleNamespace())
    assert result["result"] == [{"cellule": {"axis": "2021"}, "value": 2}]


class DurationConnection:
    """The published duration descriptor: stored keys plus their public minutes."""

    def __init__(self):
        self.statements = []

    def execute(self, sql, params=None):
        self.statements.append(sql)
        if "SELECT axis_values,axis_numeric_values FROM series_dataset_descriptor" in sql:
            return Cursor([(["t0000", "t0015", "t0360"], [0, 15, 360])])
        raise AssertionError(sql)


def duration_reader():
    return SemanticResourceReader(
        indicator_facts_snapshot=lambda *args, **kwargs: {"work_units": 3},
        indicator_comparison_preflight=lambda *args, **kwargs: None,
        indicator_comparison_snapshot=lambda *args, **kwargs: {},
        owned_series_route=lambda *args, **kwargs: (
            "raccordement_courbe", "mobilite", False, "raccordement_courbe", None),
        owned_named_reference_snapshot=lambda *args, **kwargs: {},
        comparison_field_selection=lambda fields: fields,
        max_owned_series_provenance_per_point=8,
    )


def test_published_duration_domain_is_the_public_minute_value():
    catalogue = default_resource_catalogue.__wrapped__()
    resource = catalogue.resources_by_id["raccordement_courbe"]
    conn = DurationConnection()
    domains = duration_reader()._coordinate_values(
        conn, item("raccordement_courbe", "duration_minute", "0"), resource)
    assert domains["duration_minute"] == {"0", "15", "360"}
    with pytest.raises(HTTPException) as error:
        duration_reader()._coordinate_values(
            conn, item("raccordement_courbe", "duration_minute", "t0000"), resource)
    assert error.value.status_code == 422


def test_public_duration_coordinate_addresses_stored_row_keys():
    resource = SimpleNamespace(axes=("duration_minute",))
    axis = PublishedSeriesAxis(["t0000", "t0015", "t0360"], [0, 15, 360])
    rows = [{"cellule": {"axis": "t0000"}, "value": 1},
            {"cellule": {"axis": "t0015"}, "value": 2}]
    translated = reader()._filter_coordinates(
        {"result": rows}, {"duration_minute": ["15"]}, resource, series_axis=axis)
    assert translated["result"] == [{"cellule": {"axis": "t0015"}, "value": 2}]
    # Without the published translation a public value addresses no stored row.
    untranslated = reader()._filter_coordinates(
        {"result": rows}, {"duration_minute": ["0"]}, resource)
    assert untranslated["result"] == []


def test_scalar_comparison_facet_coordinate_is_applied():
    resource = SimpleNamespace(axes=("duration_minute",))
    result = reader()._filter_coordinates({"result": {
        "source_facet": "t0090", "median": 0.5, "rank": 1, "status": "available"}},
        {"duration_minute": ["t0090"]}, resource)
    assert result["result"]["median"] == 0.5
    unselected = reader()._filter_coordinates({"result": {
        "source_facet": "t0090", "median": 0.5, "rank": 1, "status": "available"}},
        {"duration_minute": ["t0015"]}, resource)
    assert unselected["result"]["status"] == "unavailable"
    assert "median" not in unselected["result"]


def test_profile_comparison_coordinate_binds_the_complete_facet():
    resource = SimpleNamespace(axes=("detail", "sex"), shapes=("declared_profile",))
    result = reader()._filter_coordinates({"result": {
        "source_facet": {"detail": "15-24", "sex": "M"},
        "median": 0.7, "rank": 2, "status": "available"}},
        {"detail": ["15-24"], "sex": ["M"]}, resource)

    assert result["result"]["median"] == 0.7
    assert result["result"]["rank"] == 2
    assert result["result"]["status"] == "available"


def test_period_detail_comparison_maps_requested_period_to_native_observation_period():
    resource = SimpleNamespace(axes=("period", "detail"), shapes=("period_detail",))
    published = {"result": {"source_facet": {"detail": "mobility", "observation_period": "2025"},
        "median": 15.0, "rank": 1, "status": "available"}}
    matched = reader()._filter_coordinates(published,
        {"detail": ["mobility"], "period": ["2025"]}, resource)
    assert matched["result"]["status"] == "available"
    assert matched["result"]["median"] == 15.0

    wrong_period = reader()._filter_coordinates(published,
        {"detail": ["mobility"], "period": ["2024"]}, resource)
    assert wrong_period["result"]["status"] == "unavailable"
    assert wrong_period["result"]["reason"] == "selected_coordinate_has_no_comparison_result"
    assert "median" not in wrong_period["result"]


def test_linked_profile_scalar_comparison_is_not_filtered_as_a_profile_bin():
    resource = SimpleNamespace(axes=("detail",), shapes=("declared_profile",))
    result = reader()._filter_coordinates({"result": {
        "source_facet": "part_passoires", "median": 12.0, "rank": 1,
        "status": "available"}}, {"detail": ["F"]}, resource)

    assert result["result"]["median"] == 12.0
    assert result["result"]["rank"] == 1
