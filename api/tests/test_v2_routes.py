"""Tier-A (no database, #1357 PR2) HTTP contract tests for API v2.

Seam: ``create_app_v2(pool_factory=...)`` receives PR1's fake pool
(``FakePool``/``build_world`` from ``test_v2_reads`` — the one fake-connection
implementation, reused here rather than duplicated). The factory returns the
pool; ``api.v2_main`` builds the real ``V2Reader`` around it, so the whole
reader runs against the fake connection and only HTTP is new code under test.
No database is contacted; the exact producer → publish → API round trip on a
local PostgreSQL is PR3.

Owner decision Q5 (#1357): ``Cache-Control: public, max-age=300,
must-revalidate`` with strong ETags on values/targets without a fingerprint.
#1543: ``catalogue`` answers ``public, no-cache`` (strong ETag kept; unchanged
catalogue → 304) and fingerprinted values/targets answer
``public, max-age=31536000, immutable``. The literals are asserted, not the
constants.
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
from api.v2_main import CACHE_CONTROL, CACHE_CONTROL_CATALOGUE, create_app_v2

CACHE = "public, max-age=300, must-revalidate"
CACHE_CATALOGUE = "public, no-cache"


def make_client(world=None):
    world = copy.deepcopy(world if world is not None else build_world())
    pool = FakePool(world)
    app = create_app_v2(pool_factory=lambda: pool)
    return TestClient(app), pool, pool.connection_obj, world


def assert_cache_and_etag(response, etag, cache=CACHE):
    assert response.headers["cache-control"] == cache
    assert response.headers["etag"] == etag


def assert_not_modified(response, etag, cache=CACHE):
    assert_cache_and_etag(response, etag, cache)
    assert response.content == b""
    assert "content-type" not in response.headers
    assert "content-length" not in response.headers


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
    code = (
        "from api import v2_main, v2_reads\n"
        "print(v2_reads.pool.cache_info().currsize)\n"
        "print(v2_main.CACHE_CONTROL)\n"
        "for r in sorted((r for r in v2_main.app.routes "
        "if getattr(r, 'path', '').startswith('/api/v2')), key=lambda r: r.path):\n"
        "    print(r.path, ' '.join(sorted(getattr(r, 'methods', None) or ())))\n")
    env = {k: v for k, v in os.environ.items() if not k.startswith("LUSK_V2")}
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=str(Path(__file__).resolve().parents[2]),
        env=env, capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr
    lines = result.stdout.strip().splitlines()
    assert lines[0] == "0"
    assert lines[1] == CACHE
    # Route table, path-param spelling per Starlette, GET among methods.
    assert "/api/v2/catalogue GET HEAD" in lines
    assert "/api/v2/targets/{set_id} GET HEAD" in lines
    assert "/api/v2/values/{resource_id} GET HEAD" in lines
    assert "/api/v2/health GET HEAD" in lines


def test_cache_control_constant_is_the_owner_q5_choice():
    assert CACHE_CONTROL == CACHE
    assert CACHE_CONTROL_CATALOGUE == CACHE_CATALOGUE


# --- Catalogue ---------------------------------------------------------------------


def test_catalogue_body_pinned_field_by_field_with_cache_headers():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/catalogue")
    assert response.status_code == 200
    expected_etag = v2_reads.etag_catalogue(
        REF, response.json()["resources"])
    assert_cache_and_etag(response, expected_etag, CACHE_CATALOGUE)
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
                          "attribution": None,
                          "url": "https://example.test/dpe"},
                         {"source_id": "insee", "vintage_id": "2024",
                          "observation_date": "2024-01-01",
                          "publication_date": None, "license": None,
                          "attribution": None,
                          "url": "https://example.test/insee"}],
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
        assert_not_modified(response, etag, CACHE_CATALOGUE)


def test_catalogue_nonmatching_and_malformed_if_none_match_serve_200():
    client, _pool, _conn, _world = make_client()
    for header in ('"nope"', '"unclosed', "W/", ",,,", "not-an-etag"):
        response = client.get("/api/v2/catalogue",
                              headers={"if-none-match": header})
        assert response.status_code == 200, header
        assert response.headers["cache-control"] == CACHE_CATALOGUE
        assert response.headers["etag"].startswith('"')


def test_catalogue_descriptor_mismatch_is_503_integrity():
    world = build_world()
    world["resources"]["densite"]["descriptor"]["resource_id"] = "autre"
    client, _pool, _conn, _world = make_client(world)
    response = client.get("/api/v2/catalogue")
    assert response.status_code == 503
    assert detail(response) == {
        "code": "integrity_error",
        "message": "descriptor resource_id 'autre' disagrees with the "
                   "resource row 'densite'"}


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
             "littoral_code": "C",
             "aav_id": "042", "aav_category_code": "20",
             "uu_id": "29301", "uu_category_code": "C",
             "bv_id": "29019", "bv_category_code": "00", "ze_id": "5303"},
            {"territory_type": "commune", "territory_id": "29002",
             "name": "Beta", "department_id": "29", "epci_id": None,
             "density_class_code": "2", "littoral_code": None,
             "aav_id": None, "aav_category_code": "30",
             "uu_id": None, "uu_category_code": "H",
             "bv_id": "22119", "bv_category_code": "20", "ze_id": "5305"},
            {"territory_type": "epci", "territory_id": "242900077",
             "name": "Gamma Agglo", "department_id": None, "epci_id": None,
             "density_class_code": None, "littoral_code": None,
             "aav_id": None, "aav_category_code": None,
             "uu_id": None, "uu_category_code": None,
             "bv_id": None, "bv_category_code": None, "ze_id": None},
        ],
    }
    expected_etag = v2_reads.etag_targets(
        body["set_id"], body["reference_version"], body["members"])
    assert_cache_and_etag(response, expected_etag)

    again = client.get("/api/v2/targets/tous_territoires",
                       headers={"if-none-match": expected_etag})
    assert again.status_code == 304
    assert_not_modified(again, expected_etag)


def test_targets_zonage_set_served_by_pair_identity():
    # #1399 PR2 (route layer): /targets/bv serves the zonage row keyed by
    # its (territory_type, territory_id) pair — the bv code 29001 collides
    # with commune 29001, so a bare-code body would be ambiguous — with
    # department_id NULL (owner decision 2026-12-11). ze is not a level.
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/targets/bv")
    assert response.status_code == 200
    body = response.json()
    assert body["set_id"] == "bv"
    (member,) = body["members"]
    assert (member["territory_type"], member["territory_id"]) == \
        ("bv", "29001")
    assert member["name"] == "Bassin de Brest (fixture)"
    assert member["department_id"] is None
    assert member["epci_id"] is None
    assert response.headers["cache-control"] == CACHE

    ze = client.get("/api/v2/targets/ze")
    assert ze.status_code == 404
    assert detail(ze)["code"] == "target_set_not_found"


def test_targets_unknown_set_is_404_and_empty_set_is_200():
    client, _pool, _conn, _world = make_client()
    missing = client.get("/api/v2/targets/nowhere")
    assert missing.status_code == 404
    assert detail(missing) == {"code": "target_set_not_found",
                                "message": "unknown target set: 'nowhere'"}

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
    assert_not_modified(response, etag)
    assert conn.cell_fetch_calls == []


def test_values_malformed_if_none_match_serves_200():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/values/densite",
                          headers={"if-none-match": '"unclosed'})
    assert response.status_code == 200
    assert response.json()["resource_id"] == "densite"
    assert_cache_and_etag(
        response, v2_reads.etag_values("aa" * 32, "tous_territoires", []))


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
        assert set(found) == {"code", "message", "resource_reference_version",
                              "reference_version"}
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
    assert detail(unknown) == {"code": "target_set_not_found",
                                "message": "unknown target set: 'nowhere'"}

    wrong = client.get("/api/v2/values/densite", params={"set": "communes"})
    assert wrong.status_code == 404
    found = detail(wrong)
    assert found["code"] == "resource_not_for_set"
    assert found["target_set"] == "tous_territoires"
    assert set(found) == {"code", "message", "target_set"}


def test_values_unknown_axis_is_422_listing_declared_axes():
    client, _pool, conn, _world = make_client()
    response = client.get("/api/v2/values/aedar_mini", params={"bogus": "x"})
    assert response.status_code == 422
    found = detail(response)
    assert found["code"] == "axis_not_declared"
    assert found["axis"] == "bogus"
    assert found["declared_axes"] == ["typequ", "measure"]
    assert set(found) == {"code", "message", "axis", "declared_axes"}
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
    assert set(found) == {"code", "message", "axis", "declared_axes"}
    assert conn.cell_fetch_calls == []


def test_values_duplicate_axis_on_unknown_resource_is_404_first():
    # Design §5 order restored (review round): resource resolution (404)
    # precedes axis validation, so an unknown resource answers 404 even
    # when the axis param is duplicated — NOT the old 422-first behaviour.
    client, _pool, _conn, _world = make_client()
    response = client.get(
        "/api/v2/values/inconnue",
        params=[("typequ", "A104"), ("typequ", "A105")])
    assert response.status_code == 404
    assert detail(response) == {
        "code": "resource_not_found",
        "message": "unpublished resource: 'inconnue'"}


def test_values_duplicate_axis_on_stale_resource_is_422_with_declared_axes():
    # The duplicate-axis enrichment (reader.axis_names) has NO stale gate:
    # a stale resource with a duplicated axis answers the 422 carrying the
    # exact declared axes, not the 409.
    client, _pool, conn, _world = make_client(stale_world())
    response = client.get(
        "/api/v2/values/densite",
        params=[("typequ", "A104"), ("typequ", "A105")])
    assert response.status_code == 422
    found = detail(response)
    assert found["code"] == "axis_not_declared"
    assert found["axis"] == "typequ"
    assert found["declared_axes"] == []
    assert set(found) == {"code", "message", "axis", "declared_axes"}
    assert conn.cell_fetch_calls == []


def test_values_repeated_set_param_is_422_duplicate_parameter():
    client, _pool, conn, _world = make_client()
    for params in ([("set", "tous_territoires"), ("set", "communes")],
                   [("set", "tous_territoires"), ("set", "tous_territoires")]):
        response = client.get("/api/v2/values/densite", params=params)
        assert response.status_code == 422, params
        found = detail(response)
        assert found["code"] == "duplicate_parameter"
        assert found["parameter"] == "set"
        assert set(found) == {"code", "message", "parameter"}
    assert conn.cell_fetch_calls == []


def test_values_unknown_key_and_invalid_combination_are_404():
    client, _pool, conn, _world = make_client()
    unknown_key = client.get("/api/v2/values/aedar_mini",
                             params={"typequ": "ZZZ"})
    assert unknown_key.status_code == 404
    found = detail(unknown_key)
    assert found["code"] == "coordinate_not_found"
    assert found["axis"] == "typequ" and found["key"] == "ZZZ"
    assert set(found) == {"code", "message", "axis", "key"}

    invalid_combo = client.get(
        "/api/v2/values/aedar_mini",
        params={"typequ": "ensemble", "measure": "m1"})
    assert invalid_combo.status_code == 404
    # Zero matching rows: the reader names the last selected filter.
    assert detail(invalid_combo) == {
        "code": "coordinate_not_found",
        "message": "no published coordinate matches the filters of "
                   "'aedar_mini'",
        "axis": "measure", "key": "m1"}
    assert conn.cell_fetch_calls == []


def test_values_descriptor_mismatch_is_503_integrity():
    world = build_world()
    world["resources"]["densite"]["descriptor"]["resource_id"] = "autre"
    client, _pool, conn, _world = make_client(world)
    response = client.get("/api/v2/values/densite")
    assert response.status_code == 503
    assert detail(response) == {
        "code": "integrity_error",
        "message": "descriptor resource_id 'autre' disagrees with the "
                   "resource row 'densite'"}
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
        assert set(detail(response)) == {"code", "message"}
        assert secret not in response.text
        assert "RuntimeError" not in response.text
        assert "Traceback" not in response.text


def test_head_works_via_the_get_routes_with_identical_headers():
    client, _pool, _conn, _world = make_client()
    for path, cache in (("/api/v2/catalogue", CACHE_CATALOGUE),
                        ("/api/v2/targets/vide", CACHE),
                        ("/api/v2/values/densite", CACHE)):
        get_response = client.get(path)
        head_response = client.head(path)
        assert head_response.status_code == 200, path
        assert head_response.content == b""
        assert head_response.headers["etag"] == get_response.headers["etag"]
        assert head_response.headers["cache-control"] == cache
        assert head_response.headers["content-length"] == \
            get_response.headers["content-length"], path
        assert head_response.headers["content-type"] == \
            get_response.headers["content-type"], path


def test_values_etag_and_body_are_canonical_for_set_and_filter_order():
    client, _pool, _conn, _world = make_client()
    omitted = client.get("/api/v2/values/densite")
    explicit = client.get("/api/v2/values/densite",
                          params={"set": "tous_territoires"})
    assert explicit.headers["etag"] == omitted.headers["etag"]
    assert explicit.content == omitted.content

    forward = client.get("/api/v2/values/aedar_mini",
                         params=[("typequ", "A104"), ("measure", "m1")])
    reversed_order = client.get("/api/v2/values/aedar_mini",
                                params=[("measure", "m1"), ("typequ", "A104")])
    assert forward.status_code == reversed_order.status_code == 200
    assert reversed_order.headers["etag"] == forward.headers["etag"]
    assert reversed_order.content == forward.content


# --- Values: optional cibles target filter (#1521) ----------------------------------

def test_values_cibles_single_target_body_echo_and_etag():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/values/densite",
                          params={"cibles": "commune:29002"})
    assert response.status_code == 200
    assert response.json() == {
        "resource_id": "densite",
        "content_hash": "aa" * 32,
        "reference_version": REF,
        "target_set": "tous_territoires",
        "targets": ["commune:29002"],
        "descriptor": descriptor("densite"),
        "rows": [{
            "coordinate": {},
            "values": [None],
            "statuses": ["not_available"],
            "source_set_indexes": [1],
        }],
    }
    expected_etag = v2_reads.etag_values("aa" * 32, "tous_territoires", [],
                                         targets=["commune:29002"])
    assert_cache_and_etag(response, expected_etag)
    assert response.headers["cache-control"] == CACHE


def test_values_cibles_repeatable_form_keeps_request_order_and_changes_etag():
    client, _pool, _conn, _world = make_client()
    forward = client.get(
        "/api/v2/values/densite",
        params=[("cibles", "epci:242900077"), ("cibles", "commune:29001")])
    assert forward.status_code == 200
    body = forward.json()
    assert body["targets"] == ["epci:242900077", "commune:29001"]
    assert body["rows"][0]["values"] == [0.0, 12.5]
    assert body["rows"][0]["statuses"] == ["measured", "measured"]
    assert body["rows"][0]["source_set_indexes"] == [1, 1]

    reversed_order = client.get(
        "/api/v2/values/densite",
        params=[("cibles", "commune:29001"), ("cibles", "epci:242900077")])
    assert reversed_order.status_code == 200
    assert reversed_order.json()["rows"][0]["values"] == [12.5, 0.0]
    assert reversed_order.headers["etag"] != forward.headers["etag"]

    single = client.get("/api/v2/values/densite",
                        params={"cibles": "commune:29001"})
    whole = client.get("/api/v2/values/densite")
    assert len({forward.headers["etag"], single.headers["etag"],
                whole.headers["etag"]}) == 3
    assert forward.headers["etag"] == v2_reads.etag_values(
        "aa" * 32, "tous_territoires", [],
        targets=["epci:242900077", "commune:29001"])


def test_values_cibles_is_repeatable_only_never_comma_separated():
    client, _pool, conn, _world = make_client()
    response = client.get(
        "/api/v2/values/densite",
        params={"cibles": "commune:29001,commune:29002"})
    assert response.status_code == 404
    found = detail(response)
    assert found["code"] == "target_not_found"
    assert found["target"] == "commune:29001,commune:29002"
    assert conn.cell_fetch_calls == []


def test_values_cibles_combines_with_axis_filters():
    client, _pool, _conn, _world = make_client()
    response = client.get(
        "/api/v2/values/aedar_mini",
        params=[("typequ", "A104"), ("cibles", "epci:242900077")])
    assert response.status_code == 200
    body = response.json()
    assert body["targets"] == ["epci:242900077"]
    assert [row["coordinate"] for row in body["rows"]] == [
        {"typequ": "A104", "measure": "m1"},
        {"typequ": "A104", "measure": "m2"}]
    assert [row["values"] for row in body["rows"]] == [[10.0], [20.0]]
    assert response.headers["etag"] == v2_reads.etag_values(
        "dd" * 32, "tous_territoires", [("typequ", "A104")],
        targets=["epci:242900077"])


def test_values_cibles_unknown_target_is_404_typed_and_never_fetches_cells():
    client, _pool, conn, _world = make_client()
    response = client.get(
        "/api/v2/values/densite",
        params=[("cibles", "commune:29001"), ("cibles", "commune:99999")])
    assert response.status_code == 404
    found = detail(response)
    assert found["code"] == "target_not_found"
    assert found["target"] == "commune:99999"
    assert found["target_set"] == "tous_territoires"
    assert set(found) == {"code", "message", "target", "target_set"}
    assert conn.cell_fetch_calls == []


def test_values_cibles_unknown_target_resolves_before_duplicate_axis():
    # Review #1532: cibles validation precedes axis validation, so an unknown
    # target answers 404 (not the duplicate-axis 422).
    client, _pool, conn, _world = make_client()
    response = client.get(
        "/api/v2/values/densite",
        params=[("cibles", "commune:99999"), ("typequ", "A"), ("typequ", "B")])
    assert response.status_code == 404
    found = detail(response)
    assert found["code"] == "target_not_found"
    assert found["target"] == "commune:99999"
    assert found["target_set"] == "tous_territoires"
    assert set(found) == {"code", "message", "target", "target_set"}
    assert conn.cell_fetch_calls == []


def test_values_cibles_duplicate_target_is_422_and_unknown_resource_is_404_first():
    client, _pool, conn, _world = make_client()
    response = client.get(
        "/api/v2/values/densite",
        params=[("cibles", "commune:29001"), ("cibles", "commune:29001")])
    assert response.status_code == 422
    found = detail(response)
    assert found["code"] == "duplicate_target"
    assert found["target"] == "commune:29001"
    assert set(found) == {"code", "message", "target"}
    assert conn.cell_fetch_calls == []

    unknown = client.get(
        "/api/v2/values/inconnue",
        params=[("cibles", "commune:29001"), ("cibles", "commune:29001")])
    assert unknown.status_code == 404
    assert detail(unknown)["code"] == "resource_not_found"


def test_values_cibles_malformed_target_on_stale_resource_is_404_not_409():
    client, _pool, conn, _world = make_client(stale_world())
    response = client.get("/api/v2/values/densite",
                          params={"cibles": "commune:99999"})
    assert response.status_code == 404
    assert detail(response)["code"] == "target_not_found"
    assert conn.cell_fetch_calls == []


def test_values_cibles_if_none_match_answers_304_and_whole_etag_serves_200():
    client, _pool, conn, _world = make_client()
    etag = v2_reads.etag_values("aa" * 32, "tous_territoires", [],
                                targets=["commune:29002"])
    response = client.get("/api/v2/values/densite",
                          params={"cibles": "commune:29002"},
                          headers={"if-none-match": etag})
    assert response.status_code == 304
    assert_not_modified(response, etag)
    assert conn.cell_fetch_calls == []

    whole_etag = v2_reads.etag_values("aa" * 32, "tous_territoires", [])
    not_matched = client.get("/api/v2/values/densite",
                             params={"cibles": "commune:29002"},
                             headers={"if-none-match": whole_etag})
    assert not_matched.status_code == 200
    assert not_matched.headers["etag"] == etag
    assert not_matched.json()["targets"] == ["commune:29002"]


def test_values_cibles_keeps_the_32_mib_guard_counted_on_selected_targets(monkeypatch):
    monkeypatch.setattr(v2_reads, "LIMIT_BYTES", 10)
    client, _pool, conn, _world = make_client()
    response = client.get("/api/v2/values/densite",
                          params={"cibles": "commune:29002"})
    assert response.status_code == 413
    found = detail(response)
    assert found["code"] == "response_too_large"
    assert found["limit_bytes"] == 10
    assert found["rows"] == 1
    assert found["elements"] == 1
    assert found["axes"] == []
    assert found["estimated_bytes"] > 10
    assert "actual_bytes" not in found
    assert conn.cell_fetch_calls == []


def test_values_cibles_head_has_the_same_headers():
    client, _pool, _conn, _world = make_client()
    path = "/api/v2/values/densite?cibles=commune:29002"
    get_response = client.get(path)
    head_response = client.head(path)
    assert head_response.status_code == 200
    assert head_response.content == b""
    assert head_response.headers["etag"] == get_response.headers["etag"]
    assert head_response.headers["cache-control"] == CACHE
    assert head_response.headers["content-length"] == \
        get_response.headers["content-length"]

# --- Fingerprinted URLs (#1543, amending #1366 Q2) ----------------------------------

IMMUTABLE = "public, max-age=31536000, immutable"
HASH_DENSITE = "aa" * 32
HASH_AEDAR = "dd" * 32


def assert_immutable_and_etag(response, etag):
    assert response.headers["cache-control"] == IMMUTABLE
    assert response.headers["etag"] == etag


def test_values_matching_version_serves_immutable_with_unchanged_etag():
    client, _pool, _conn, _world = make_client()
    plain = client.get("/api/v2/values/densite")
    assert plain.status_code == 200
    assert plain.headers["cache-control"] == CACHE
    plain_etag = plain.headers["etag"]

    matched = client.get("/api/v2/values/densite",
                         params={"version": HASH_DENSITE})
    assert matched.status_code == 200
    assert_immutable_and_etag(matched, plain_etag)
    assert matched.headers["etag"] == v2_reads.etag_values(
        HASH_DENSITE, "tous_territoires", [])
    assert matched.content == plain.content

    not_modified = client.get(
        "/api/v2/values/densite", params={"version": HASH_DENSITE},
        headers={"if-none-match": plain_etag})
    assert not_modified.status_code == 304
    assert_immutable_and_etag(not_modified, plain_etag)
    assert not_modified.content == b""
    assert "content-type" not in not_modified.headers
    assert "content-length" not in not_modified.headers


def test_values_mismatched_version_is_409_version_perimee_never_304():
    client, _pool, conn, _world = make_client()
    etag = v2_reads.etag_values(HASH_DENSITE, "tous_territoires", [])
    for headers in ({}, {"if-none-match": etag}, {"if-none-match": "*"}):
        response = client.get(
            "/api/v2/values/densite",
            params={"version": "ff" * 32}, headers=headers)
        assert response.status_code == 409, headers
        found = detail(response)
        assert found["code"] == "version_perimee"
        assert found["requested_version"] == "ff" * 32
        assert found["current_version"] == HASH_DENSITE
        assert set(found) == {"code", "message", "requested_version",
                              "current_version"}
        assert isinstance(found["message"], str) and found["message"]
        assert "cache-control" not in response.headers
    assert conn.cell_fetch_calls == []


def test_values_absent_version_keeps_short_cache_and_empty_version_is_409():
    client, _pool, conn, _world = make_client()
    absent = client.get("/api/v2/values/densite")
    assert absent.status_code == 200
    assert absent.headers["cache-control"] == CACHE

    fetches = len(conn.cell_fetch_calls)
    empty = client.get("/api/v2/values/densite", params={"version": ""})
    assert empty.status_code == 409
    assert detail(empty)["code"] == "version_perimee"
    assert len(conn.cell_fetch_calls) == fetches


def test_values_version_combines_with_axis_filters_and_cibles():
    client, _pool, conn, _world = make_client()
    matched = client.get(
        "/api/v2/values/aedar_mini",
        params=[("version", HASH_AEDAR), ("typequ", "A104"),
                ("cibles", "epci:242900077")])
    assert matched.status_code == 200
    body = matched.json()
    assert body["targets"] == ["epci:242900077"]
    assert [row["coordinate"] for row in body["rows"]] == [
        {"typequ": "A104", "measure": "m1"},
        {"typequ": "A104", "measure": "m2"}]
    assert [row["values"] for row in body["rows"]] == [[10.0], [20.0]]
    expected_etag = v2_reads.etag_values(
        HASH_AEDAR, "tous_territoires", [("typequ", "A104")],
        targets=["epci:242900077"])
    assert_immutable_and_etag(matched, expected_etag)

    fetches = len(conn.cell_fetch_calls)
    mismatched = client.get(
        "/api/v2/values/aedar_mini",
        params=[("version", "ff" * 32), ("typequ", "A104"),
                ("cibles", "epci:242900077")])
    assert mismatched.status_code == 409
    found = detail(mismatched)
    assert found["code"] == "version_perimee"
    assert found["requested_version"] == "ff" * 32
    assert found["current_version"] == HASH_AEDAR
    assert len(conn.cell_fetch_calls) == fetches


def test_values_version_is_not_an_axis_and_rejects_duplicates():
    client, _pool, conn, _world = make_client()
    on_axis_less = client.get(
        "/api/v2/values/densite", params={"version": HASH_DENSITE})
    assert on_axis_less.status_code == 200

    fetches = len(conn.cell_fetch_calls)
    duplicated = client.get(
        "/api/v2/values/densite",
        params=[("version", HASH_DENSITE), ("version", HASH_DENSITE)])
    assert duplicated.status_code == 422
    found = detail(duplicated)
    assert found["code"] == "duplicate_parameter"
    assert found["parameter"] == "version"
    assert set(found) == {"code", "message", "parameter"}
    assert len(conn.cell_fetch_calls) == fetches


def test_values_version_on_unknown_resource_is_404_first():
    client, _pool, conn, _world = make_client()
    response = client.get("/api/v2/values/inconnue",
                          params={"version": HASH_DENSITE})
    assert response.status_code == 404
    assert detail(response)["code"] == "resource_not_found"
    assert conn.cell_fetch_calls == []


def test_values_version_head_has_immutable_headers():
    client, _pool, _conn, _world = make_client()
    path = f"/api/v2/values/densite?version={HASH_DENSITE}"
    get_response = client.get(path)
    head_response = client.head(path)
    assert head_response.status_code == 200
    assert head_response.content == b""
    assert head_response.headers["etag"] == get_response.headers["etag"]
    assert head_response.headers["cache-control"] == IMMUTABLE
    assert head_response.headers["content-length"] == \
        get_response.headers["content-length"]


def test_targets_matching_reference_version_serves_immutable_with_same_etag():
    client, _pool, _conn, _world = make_client()
    plain = client.get("/api/v2/targets/tous_territoires")
    assert plain.status_code == 200
    plain_etag = plain.headers["etag"]

    matched = client.get("/api/v2/targets/tous_territoires",
                         params={"version": REF})
    assert matched.status_code == 200
    assert_immutable_and_etag(matched, plain_etag)
    assert matched.content == plain.content

    not_modified = client.get(
        "/api/v2/targets/tous_territoires", params={"version": REF},
        headers={"if-none-match": plain_etag})
    assert not_modified.status_code == 304
    assert_immutable_and_etag(not_modified, plain_etag)
    assert not_modified.content == b""


def test_targets_mismatched_version_is_409_version_perimee():
    client, _pool, _conn, _world = make_client()
    response = client.get("/api/v2/targets/tous_territoires",
                          params={"version": "ref-old"})
    assert response.status_code == 409
    found = detail(response)
    assert found["code"] == "version_perimee"
    assert found["requested_version"] == "ref-old"
    assert found["current_version"] == REF
    assert set(found) == {"code", "message", "requested_version",
                          "current_version"}
    assert "cache-control" not in response.headers

    absent = client.get("/api/v2/targets/tous_territoires")
    assert absent.status_code == 200
    assert absent.headers["cache-control"] == CACHE


def test_targets_version_unknown_set_is_404_first_and_duplicate_is_422():
    client, _pool, _conn, _world = make_client()
    unknown = client.get("/api/v2/targets/nowhere",
                         params={"version": "ref-old"})
    assert unknown.status_code == 404
    assert detail(unknown)["code"] == "target_set_not_found"

    duplicated = client.get(
        "/api/v2/targets/tous_territoires",
        params=[("version", REF), ("version", REF)])
    assert duplicated.status_code == 422
    assert detail(duplicated)["code"] == "duplicate_parameter"
    assert detail(duplicated)["parameter"] == "version"


def test_targets_version_head_has_immutable_headers():
    client, _pool, _conn, _world = make_client()
    path = f"/api/v2/targets/tous_territoires?version={REF}"
    get_response = client.get(path)
    head_response = client.head(path)
    assert head_response.status_code == 200
    assert head_response.content == b""
    assert head_response.headers["etag"] == get_response.headers["etag"]
    assert head_response.headers["cache-control"] == IMMUTABLE
