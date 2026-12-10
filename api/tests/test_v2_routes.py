"""Tier-A (no database, #1357 PR2) HTTP contract tests for API v2.

Seam: ``create_app_v2(pool_factory=...)`` receives PR1's fake pool
(``FakePool``/``build_world`` from ``test_v2_reads`` — the one fake-connection
implementation, reused here rather than duplicated). The factory returns the
pool; ``api.v2_main`` builds the real ``V2Reader`` around it, so the whole
reader runs against the fake connection and only HTTP is new code under test.
No database is contacted; the exact producer → publish → API round trip on a
local PostgreSQL is PR3.

Owner decision Q5 (#1357): ``Cache-Control: public, max-age=300,
must-revalidate`` with strong ETags on all three routes (not the design
note's ``no-cache``). The literal is asserted, not the constant.
"""

import copy
import os
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api import v2_reads
from api.tests.test_v2_reads import REF, FakePool, build_world, descriptor
from api.v2_main import CACHE_CONTROL, create_app_v2

CACHE = "public, max-age=300, must-revalidate"


def make_client(world=None):
    world = copy.deepcopy(world if world is not None else build_world())
    pool = FakePool(world)
    app = create_app_v2(pool_factory=lambda: pool)
    return TestClient(app), pool, pool.connection_obj, world


def assert_cache_and_etag(response, etag):
    assert response.headers["cache-control"] == CACHE
    assert response.headers["etag"] == etag


def detail(response):
    return response.json()["detail"]


# --- Health / import safety -------------------------------------------------------


def test_health_never_calls_the_pool_factory():
    def exploding_factory():
        raise AssertionError("pool factory called by /health")

    client = TestClient(create_app_v2(pool_factory=exploding_factory))
    response = client.get("/api/v2/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_import_without_env_connects_to_nothing():
    code = ("from api import v2_main, v2_reads; "
            "print(v2_reads.pool.cache_info().currsize); "
            "print(v2_main.CACHE_CONTROL); "
            "print(sorted(r.path for r in v2_main.app.routes "
            "if getattr(r, 'path', '').startswith('/api/v2')))")
    env = {k: v for k, v in os.environ.items() if not k.startswith("LUSK_V2")}
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=str(Path(__file__).resolve().parents[2]),
        env=env, capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr
    lines = result.stdout.strip().splitlines()
    assert lines[0] == "0"
    assert lines[1] == CACHE
    assert "/api/v2/catalogue" in lines[2]
    assert "/api/v2/values/{resource}" in lines[2] or "/api/v2/values/{resource_id}" in lines[2]


def test_cache_control_constant_is_the_owner_q5_choice():
    assert CACHE_CONTROL == CACHE


# --- Catalogue ---------------------------------------------------------------------


def test_catalogue_body_pinned_field_by_field_with_cache_headers():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/catalogue")
    assert response.status_code == 200
    expected_etag = v2_reads.etag_catalogue(
        REF, response.json()["resources"])
    assert_cache_and_etag(response, expected_etag)
    assert response.json() == {
        "reference_version": REF,
        "resources": [
            {"descriptor": descriptor(
                "aedar_mini",
                axes=[("typequ", ["A104", "A105", "ensemble"]),
                      ("measure", ["m1", "m2"])]),
             "content_hash": "dd" * 32, "reference_version": REF,
             "target_set": "tous_territoires", "row_count": 4,
             "element_count": 12, "published_at": "2026-12-04T09:00:00+00:00"},
            {"descriptor": descriptor("densite"),
             "content_hash": "aa" * 32, "reference_version": REF,
             "target_set": "tous_territoires", "row_count": 1,
             "element_count": 3, "published_at": "2026-12-01T10:30:00+00:00"},
            {"descriptor": descriptor(
                "distribution_dpe",
                axes=[("classe_dpe", ["A", "B", "C"])]),
             "content_hash": "cc" * 32, "reference_version": REF,
             "target_set": "tous_territoires", "row_count": 3,
             "element_count": 9, "published_at": "2026-12-03T09:00:00+00:00"},
            {"descriptor": descriptor(
                "part_passoires", composable=True,
                sources=[{"source_id": "dpe", "vintage_id": "2026-v1",
                          "observation_date": "2024-01-01",
                          "publication_date": None, "license": None,
                          "attribution": None},
                         {"source_id": "insee", "vintage_id": "2024",
                          "observation_date": "2024-01-01",
                          "publication_date": None, "license": None,
                          "attribution": None}],
                source_sets=[[1, 2], [1]]),
             "content_hash": "bb" * 32, "reference_version": REF,
             "target_set": "tous_territoires", "row_count": 1,
             "element_count": 3, "published_at": "2026-12-02T09:00:00+00:00"},
        ],
    }


def test_catalogue_if_none_match_variants_answer_304_empty():
    client, _pool, _conn, _world = make_client()
    etag = client.get("/api/v2/catalogue").headers["etag"]
    for header in (etag, f"W/{etag}", f'"other", {etag}', "*"):
        response = client.get("/api/v2/catalogue",
                              headers={"if-none-match": header})
        assert response.status_code == 304, header
        assert response.content == b""
        assert_cache_and_etag(response, etag)


def test_catalogue_nonmatching_and_malformed_if_none_match_serve_200():
    client, _pool, _conn, _world = make_client()
    for header in ('"nope"', '"unclosed', "W/", ",,,", "not-an-etag"):
        response = client.get("/api/v2/catalogue",
                              headers={"if-none-match": header})
        assert response.status_code == 200, header
        assert response.headers["cache-control"] == CACHE
        assert response.headers["etag"].startswith('"')


def test_catalogue_descriptor_mismatch_is_503_integrity():
    world = build_world()
    world["resources"]["densite"]["descriptor"]["resource_id"] = "autre"
    client, _pool, _conn, _world = make_client(world)
    response = client.get("/api/v2/catalogue")
    assert response.status_code == 503
    assert detail(response)["code"] == "integrity_error"


# --- Targets -----------------------------------------------------------------------


def test_targets_body_pinned_field_by_field_with_cache_headers():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/targets/tous_territoires")
    assert response.status_code == 200
    body = response.json()
    assert body == {
        "set_id": "tous_territoires",
        "reference_version": REF,
        "members": [
            {"territory_type": "commune", "territory_id": "29001",
             "name": "Alpha", "department_id": "29",
             "epci_id": "242900077", "density_class_code": None,
             "littoral_code": "C"},
            {"territory_type": "commune", "territory_id": "29002",
             "name": "Beta", "department_id": "29", "epci_id": None,
             "density_class_code": "2", "littoral_code": None},
            {"territory_type": "epci", "territory_id": "242900077",
             "name": "Gamma Agglo", "department_id": None, "epci_id": None,
             "density_class_code": None, "littoral_code": None},
        ],
    }
    expected_etag = v2_reads.etag_targets(
        body["set_id"], body["reference_version"], body["members"])
    assert_cache_and_etag(response, expected_etag)

    again = client.get("/api/v2/targets/tous_territoires",
                       headers={"if-none-match": expected_etag})
    assert again.status_code == 304
    assert again.content == b""
    assert_cache_and_etag(again, expected_etag)


def test_targets_unknown_set_is_404_and_empty_set_is_200():
    client, _pool, _conn, _world = make_client()
    missing = client.get("/api/v2/targets/nowhere")
    assert missing.status_code == 404
    assert detail(missing)["code"] == "target_set_not_found"

    empty = client.get("/api/v2/targets/vide")
    assert empty.status_code == 200
    assert empty.json() == {"set_id": "vide", "reference_version": REF,
                            "members": []}
    assert empty.headers["cache-control"] == CACHE


# --- Values: bodies ------------------------------------------------------------------


def test_values_plain_body_pinned_field_by_field_with_cache_headers():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/values/densite")
    assert response.status_code == 200
    assert response.json() == {
        "resource_id": "densite",
        "content_hash": "aa" * 32,
        "reference_version": REF,
        "target_set": "tous_territoires",
        "descriptor": descriptor("densite"),
        "rows": [{
            "coordinate": {},
            "values": [12.5, None, 0.0],
            "statuses": ["measured", "not_available", "measured"],
            "source_set_indexes": [1, 1, 1],
        }],
    }
    expected_etag = v2_reads.etag_values("aa" * 32, "tous_territoires", [])
    assert_cache_and_etag(response, expected_etag)


def test_values_composable_filtered_body_and_explicit_set():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/values/part_passoires",
                          params={"set": "tous_territoires"})
    assert response.status_code == 200
    (row,) = response.json()["rows"]
    assert row == {
        "coordinate": {},
        "numerators": [30.0, None, 7.0],
        "denominators": [100.0, None, 10.0],
        "statuses": ["measured", "suppressed", "measured"],
        "source_set_indexes": [1, 2, 1],
    }
    assert "values" not in row

    filtered = client.get("/api/v2/values/aedar_mini",
                          params={"typequ": "A104"})
    assert filtered.status_code == 200
    assert [r["coordinate"] for r in filtered.json()["rows"]] == [
        {"typequ": "A104", "measure": "m1"},
        {"typequ": "A104", "measure": "m2"}]
    expected_etag = v2_reads.etag_values(
        "dd" * 32, "tous_territoires", [("typequ", "A104")])
    assert_cache_and_etag(filtered, expected_etag)


# --- Values: 304 before fetch, stale never 304 ---------------------------------------


@pytest.mark.parametrize("make_header", [
    lambda etag: etag,
    lambda etag: f"W/{etag}",
    lambda etag: f'"zzz", {etag}',
    lambda etag: "*",
])
def test_values_if_none_match_answers_304_without_fetching_cells(make_header):
    client, _pool, conn, _world = make_client()
    etag = v2_reads.etag_values("aa" * 32, "tous_territoires", [])
    response = client.get("/api/v2/values/densite",
                          headers={"if-none-match": make_header(etag)})
    assert response.status_code == 304
    assert response.content == b""
    assert_cache_and_etag(response, etag)
    assert conn.cell_fetch_calls == []


def test_values_malformed_if_none_match_serves_200():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/values/densite",
                          headers={"if-none-match": '"unclosed'})
    assert response.status_code == 200
    assert response.json()["resource_id"] == "densite"


def stale_world():
    world = build_world()
    world["resources"]["densite"]["reference_version"] = "ref-old"
    world["resources"]["densite"]["descriptor"]["reference_version"] = "ref-old"
    return world


def test_values_stale_reference_is_409_with_both_versions_never_304():
    client, _pool, conn, _world = make_client(stale_world())
    etag = v2_reads.etag_values("aa" * 32, "tous_territoires", [])
    for headers in ({}, {"if-none-match": etag}, {"if-none-match": "*"}):
        response = client.get("/api/v2/values/densite", headers=headers)
        assert response.status_code == 409, headers
        found = detail(response)
        assert found["code"] == "stale_reference"
        assert found["resource_reference_version"] == "ref-old"
        assert found["reference_version"] == REF
        assert isinstance(found["message"], str) and found["message"]
    assert conn.cell_fetch_calls == []
    # …but the stale resource stays listed in the catalogue (design §2.4).
    catalogue = client.get("/api/v2/catalogue")
    assert catalogue.status_code == 200
    listed = {e["descriptor"]["resource_id"]: e["reference_version"]
              for e in catalogue.json()["resources"]}
    assert listed["densite"] == "ref-old"


# --- Values: 404 / 422 matrix ---------------------------------------------------------


def test_values_unknown_resource_is_404_resource_not_found():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/values/inconnue")
    assert response.status_code == 404
    found = detail(response)
    assert found["code"] == "resource_not_found"
    assert set(found) == {"code", "message"}


def test_values_unknown_set_and_resource_not_for_set_are_distinct_404s():
    client, _pool, _conn, _world = make_client()
    unknown = client.get("/api/v2/values/densite", params={"set": "nowhere"})
    assert unknown.status_code == 404
    assert detail(unknown)["code"] == "target_set_not_found"

    wrong = client.get("/api/v2/values/densite", params={"set": "communes"})
    assert wrong.status_code == 404
    found = detail(wrong)
    assert found["code"] == "resource_not_for_set"
    assert found["target_set"] == "tous_territoires"


def test_values_unknown_axis_is_422_listing_declared_axes():
    client, _pool, conn, _world = make_client()
    response = client.get("/api/v2/values/aedar_mini", params={"bogus": "x"})
    assert response.status_code == 422
    found = detail(response)
    assert found["code"] == "axis_not_declared"
    assert found["axis"] == "bogus"
    assert found["declared_axes"] == ["typequ", "measure"]
    assert conn.cell_fetch_calls == []


def test_values_duplicate_axis_param_is_422_with_declared_axes():
    client, _pool, conn, _world = make_client()
    response = client.get(
        "/api/v2/values/aedar_mini",
        params=[("typequ", "A104"), ("typequ", "A105")])
    assert response.status_code == 422
    found = detail(response)
    assert found["code"] == "axis_not_declared"
    assert found["axis"] == "typequ"
    assert found["declared_axes"] == ["typequ", "measure"]
    assert conn.cell_fetch_calls == []


def test_values_duplicate_axis_beats_unknown_resource():
    # Task order: raw duplicate validation precedes the reader preflight
    # (resource 404 included), so the 422 wins even for an unknown resource.
    client, _pool, _conn, _world = make_client()
    response = client.get(
        "/api/v2/values/inconnue",
        params=[("typequ", "A104"), ("typequ", "A105")])
    assert response.status_code == 422
    assert detail(response)["code"] == "axis_not_declared"
    assert detail(response)["axis"] == "typequ"


def test_values_unknown_key_and_invalid_combination_are_404():
    client, _pool, conn, _world = make_client()
    unknown_key = client.get("/api/v2/values/aedar_mini",
                             params={"typequ": "ZZZ"})
    assert unknown_key.status_code == 404
    found = detail(unknown_key)
    assert found["code"] == "coordinate_not_found"
    assert found["axis"] == "typequ" and found["key"] == "ZZZ"

    invalid_combo = client.get(
        "/api/v2/values/aedar_mini",
        params={"typequ": "ensemble", "measure": "m1"})
    assert invalid_combo.status_code == 404
    assert detail(invalid_combo)["code"] == "coordinate_not_found"
    assert conn.cell_fetch_calls == []


def test_values_descriptor_mismatch_is_503_integrity():
    world = build_world()
    world["resources"]["densite"]["descriptor"]["resource_id"] = "autre"
    client, _pool, conn, _world = make_client(world)
    response = client.get("/api/v2/values/densite")
    assert response.status_code == 503
    assert detail(response)["code"] == "integrity_error"
    assert conn.cell_fetch_calls == []


# --- Values: oversize 413 ------------------------------------------------------------


def test_values_oversize_preflight_is_413_with_limit_rows_elements_axes(monkeypatch):
    monkeypatch.setattr(v2_reads, "LIMIT_BYTES", 10)
    client, _pool, conn, _world = make_client()
    response = client.get("/api/v2/values/distribution_dpe")
    assert response.status_code == 413
    found = detail(response)
    assert found["code"] == "response_too_large"
    assert found["limit_bytes"] == 10
    assert found["rows"] == 3
    assert found["elements"] == 9
    assert found["axes"] == ["classe_dpe"]
    assert found["estimated_bytes"] > 10
    assert "actual_bytes" not in found
    assert conn.cell_fetch_calls == []


def test_values_oversize_final_serialized_stage_is_413_actual_bytes(monkeypatch):
    # Estimate budgets zeroed so pre-flight passes; the authoritative byte
    # check on the serialized body (values_body → check_serialized_size) fires.
    monkeypatch.setattr(v2_reads, "LIMIT_BYTES", 100)
    monkeypatch.setattr(v2_reads, "BYTES_PER_SLOT_ESTIMATE", 0)
    monkeypatch.setattr(v2_reads, "BYTES_PER_ROW_ESTIMATE", 0)
    monkeypatch.setattr(v2_reads, "FIXED_OVERHEAD_ESTIMATE", 0)
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/values/densite")
    assert response.status_code == 413
    found = detail(response)
    assert found["code"] == "response_too_large"
    assert found["limit_bytes"] == 100
    assert found["rows"] == 1 and found["elements"] == 3
    assert found["axes"] == []
    assert found["actual_bytes"] > 100
    assert "estimated_bytes" not in found


# --- Unexpected failures / HEAD -------------------------------------------------------


def test_unexpected_pool_failure_is_503_database_unavailable_without_leak():
    secret = "host=db.internal password=hunter2 conninfo"

    def boom():
        raise RuntimeError(secret)

    client = TestClient(create_app_v2(pool_factory=boom),
                        raise_server_exceptions=False)
    for path in ("/api/v2/catalogue", "/api/v2/targets/communes",
                 "/api/v2/values/densite"):
        response = client.get(path)
        assert response.status_code == 503, path
        assert detail(response)["code"] == "database_unavailable"
        assert secret not in response.text
        assert "RuntimeError" not in response.text
        assert "Traceback" not in response.text


def test_head_works_via_the_get_routes_with_identical_headers():
    client, _pool, _conn, _world = make_client()
    for path in ("/api/v2/catalogue", "/api/v2/targets/vide",
                 "/api/v2/values/densite"):
        get_response = client.get(path)
        head_response = client.head(path)
        assert head_response.status_code == 200, path
        assert head_response.content == b""
        assert head_response.headers["etag"] == get_response.headers["etag"]
        assert head_response.headers["cache-control"] == CACHE
