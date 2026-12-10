"""Tier-B exact round trip for API v2 (#1357 PR3): file -> publish -> API.

Opt-in local proof, registered under the existing ``integration`` marker.
Without ``LUSK_V2_TEST_DB=1`` every test skips instantly and module import
connects to nothing (the pool is built only inside the fixture, after the
gate). With the flag set, the gate mirrors ``helper-garde-v2.R`` *before
any connection*: host must be ``127.0.0.1``/``localhost`` and database
must match ``^lusk_it_`` — otherwise hard refusal. Passwords come only
from libpq's default test passfile: this module never sets ``PGPASSFILE``
(the subprocess env explicitly leaves it unset).

The fixture builds Forme commune files with the real R writer
(``v2_fixture_formes.R``, run as a subprocess from ``pipeline/``), loads
the fixture reference into a disposable ``v2t_py_<rand>`` schema in
``lusk_it_v2``, publishes each resource through the real CLI
(``Rscript scripts/publication_v2.R publish <id>``), then asserts over
HTTP (``TestClient`` on ``create_app_v2`` pointed at the test schema)
that catalogue, targets and values match the R helper's ``expected.json``
manifest slot for slot. Teardown drops the schema and asserts its
absence (and that no ``v2t_py_*`` schema survives).

Mini AEDAR-like only (owner Q8 on #1357): no real-size AEDAR API proof.
"""

import json
import math
import os
import re
import secrets
import subprocess
from pathlib import Path
from types import SimpleNamespace

import psycopg
import pytest
from fastapi.testclient import TestClient

from api import v2_reads
from api.tests.integration.guarded_database import (
    _current_mutex,
    acquire_mutex,
    release_mutex,
)
from api.v2_main import create_app_v2

pytestmark = pytest.mark.integration

REPO_ROOT = Path(__file__).resolve().parents[3]
PIPELINE_DIR = REPO_ROOT / "pipeline"
FIXTURE_HELPER = Path(__file__).resolve().with_name("v2_fixture_formes.R")


# --- Gate (mirror of helper-garde-v2.R, before any connection) ------------------


def _tierb_gate():
    if os.environ.get("LUSK_V2_TEST_DB") != "1":
        pytest.skip("LUSK_V2_TEST_DB=1 requis (base locale lusk_it_v2)")
    host = os.environ.get("LUSK_V2_HOST", "127.0.0.1")
    dbname = os.environ.get("LUSK_V2_DB", "lusk_it_v2")
    if host not in ("127.0.0.1", "localhost") or not re.match(r"^lusk_it_", dbname):
        raise AssertionError(
            f"tier-B refusal: local host and lusk_it_* database required, "
            f"got {host}/{dbname}")
    raw_port = os.environ.get("LUSK_V2_PORT", "5432")
    try:
        port = int(raw_port)
    except (TypeError, ValueError):
        raise AssertionError(
            f"tier-B refusal: LUSK_V2_PORT must be an integer: {raw_port!r}") from None
    user = os.environ.get("LUSK_V2_USER", "lusk_it_v2")
    return host, port, dbname, user


def _subprocess_env(*, host, port, dbname, user, schema, repertoire):
    env = dict(os.environ)
    # Leave PGPASSFILE unset: libpq falls back to the owner's default test
    # passfile (lusk_it_* entries only). Never pgpass-prod.conf.
    env.pop("PGPASSFILE", None)
    # Worktree renv rule (AGENTS.md): a worktree's pipeline/ resolves the
    # main checkout's shared library, read-only. Respect a caller-provided
    # library; otherwise point at pipeline-fc1859c3 under LOCALAPPDATA.
    renv_library = env.get("RENV_PATHS_LIBRARY") or os.path.join(
        os.environ.get("LOCALAPPDATA", r"C:\Users\calum\AppData\Local"),
        "R", "cache", "R", "renv", "library", "pipeline-fc1859c3")
    env["RENV_PATHS_LIBRARY"] = renv_library
    env["R_LIBS_USER"] = os.path.join(
        renv_library, "windows", "R-4.4", "x86_64-w64-mingw32")
    env.update({
        "LUSK_V2_HOST": host,
        "LUSK_V2_PORT": str(port),
        "LUSK_V2_DB": dbname,
        "LUSK_V2_USER": user,
        "LUSK_V2_SCHEMA": schema,
        "LUSK_FORMES_COMMUNES": str(repertoire),
    })
    return env


def _run_rscript(args, *, cwd, env):
    result = subprocess.run(
        ["Rscript", *args], cwd=str(cwd), env=env,
        capture_output=True, text=True, timeout=600)
    assert result.returncode == 0, (
        f"Rscript {' '.join(args)} failed (exit {result.returncode})\n"
        f"--- stdout ---\n{result.stdout}\n--- stderr ---\n{result.stderr}")
    return result


# --- Module fixture: formes + publish + client, schema dropped at teardown ------


@pytest.fixture(scope="module")
def roundtrip(tmp_path_factory):
    host, port, dbname, user = _tierb_gate()
    schema = f"v2t_py_{secrets.token_hex(6)}"
    repertoire = tmp_path_factory.mktemp("v2-formes") / "formes_communes"
    env = _subprocess_env(host=host, port=port, dbname=dbname, user=user,
                          schema=schema, repertoire=repertoire)

    # Hold the shared integration mutex for the whole module (setup, tests,
    # cleanup), like every guarded Python module: the integration conftest
    # refuses any psycopg.connect outside it.
    handle = acquire_mutex()
    token = _current_mutex.set(handle)
    pool = None
    try:
        _run_rscript([str(FIXTURE_HELPER), str(repertoire)],
                     cwd=PIPELINE_DIR, env=env)

        manifest_path = repertoire / "expected.json"
        assert manifest_path.is_file(), (
            f"R fixture helper wrote no manifest at {manifest_path}")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

        for entry in manifest["resources"]:
            _run_rscript(
                ["scripts/publication_v2.R", "publish", entry["resource_id"]],
                cwd=PIPELINE_DIR, env=env)

        config = v2_reads.V2Config(host=host, port=port, dbname=dbname,
                                   user=user, schema=schema)
        pool = v2_reads.create_pool(config)
        client = TestClient(create_app_v2(pool_factory=lambda: pool))
        yield SimpleNamespace(
            client=client, manifest=manifest, pool=pool, schema=schema,
            host=host, port=port, dbname=dbname, user=user,
            by_id={entry["resource_id"]: entry
                   for entry in manifest["resources"]})
    finally:
        if pool is not None:
            pool.close()
        # Drop the per-run schema and assert no v2t_py_* schema survives.
        admin_config = v2_reads.V2Config(
            host=host, port=port, dbname=dbname, user=user, schema="public")
        remaining = []
        with psycopg.connect(admin_config.conninfo(),
                             autocommit=True) as connection:
            exists = connection.execute(
                "SELECT 1 FROM pg_namespace WHERE nspname = %s",
                (schema,)).fetchone()
            if exists is not None:
                connection.execute(
                    f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
            remaining = connection.execute(
                "SELECT nspname FROM pg_namespace "
                "WHERE nspname LIKE 'v2t_py_%'").fetchall()
        _current_mutex.reset(token)
        release_mutex(handle)
        assert remaining == [], f"leftover v2t_py_* schemas: {remaining}"


# --- Slot-for-slot comparison against the manifest --------------------------------


def _assert_numerics(api_values, tokens, field):
    assert len(api_values) == len(tokens), field
    for api_value, token in zip(api_values, tokens):
        if token is None:
            assert api_value is None, f"{field}: expected null, got {api_value!r}"
        else:
            expected = float(token)
            assert api_value == expected, (
                f"{field}: {api_value!r} != manifest token {token!r}")
            if expected == 0.0:
                assert math.copysign(1.0, api_value) == \
                    math.copysign(1.0, expected), (
                        f"{field}: signed zero mismatch for token {token!r}")


def _assert_rows_match(api_rows, expected_rows, descriptor):
    assert len(api_rows) == len(expected_rows), (
        f"row count {len(api_rows)} != manifest {len(expected_rows)}")
    for api_row, expected in zip(api_rows, expected_rows):
        assert api_row["coordinate"] == expected["coordinate"]
        if "values" in expected:
            assert set(api_row) == {"coordinate", "values", "statuses",
                                    "source_set_indexes"}
            _assert_numerics(api_row["values"], expected["values"], "values")
        else:
            assert set(api_row) == {"coordinate", "numerators", "denominators",
                                    "statuses", "source_set_indexes"}
            _assert_numerics(api_row["numerators"], expected["numerators"],
                             "numerators")
            _assert_numerics(api_row["denominators"],
                             expected["denominators"], "denominators")
        assert api_row["statuses"] == expected["statuses"]
        assert api_row["source_set_indexes"] == \
            expected["source_set_indexes"]
        # 1-based indexes resolve to the expected source triples.
        for position, triple in zip(api_row["source_set_indexes"],
                                    expected["source_triples"]):
            assert 1 <= position <= len(descriptor["source_sets"])
            resolved = [
                [descriptor["sources"][member - 1]["source_id"],
                 descriptor["sources"][member - 1]["vintage_id"],
                 descriptor["sources"][member - 1]["observation_date"]]
                for member in descriptor["source_sets"][position - 1]]
            assert resolved == triple


# --- The round trip -----------------------------------------------------------------


def test_catalogue_descriptor_and_hash_match_manifest(roundtrip):
    response = roundtrip.client.get("/api/v2/catalogue")
    assert response.status_code == 200
    body = response.json()
    assert body["reference_version"] == roundtrip.manifest["reference_version"]
    listed = {entry["descriptor"]["resource_id"]: entry
              for entry in body["resources"]}
    assert [entry["descriptor"]["resource_id"]
            for entry in body["resources"]] == sorted(roundtrip.by_id)
    assert set(listed) == set(roundtrip.by_id)
    for resource_id, expected in roundtrip.by_id.items():
        entry = listed[resource_id]
        assert entry["descriptor"] == expected["descriptor"], resource_id
        assert entry["content_hash"] == expected["content_hash"], resource_id
        assert entry["reference_version"] == \
            roundtrip.manifest["reference_version"], resource_id
        assert entry["target_set"] == \
            expected["descriptor"]["target_set"], resource_id


def test_targets_order_matches_manifest(roundtrip):
    for set_id, expected_members in roundtrip.manifest["targets"].items():
        response = roundtrip.client.get(f"/api/v2/targets/{set_id}")
        assert response.status_code == 200, set_id
        body = response.json()
        assert body["set_id"] == set_id
        assert body["reference_version"] == \
            roundtrip.manifest["reference_version"]
        assert [member["territory_id"] for member in body["members"]] == \
            [member["territory_id"] for member in expected_members], set_id
        assert body["members"] == expected_members, set_id


def test_values_match_manifest_slot_for_slot(roundtrip):
    for resource_id, expected in roundtrip.by_id.items():
        response = roundtrip.client.get(f"/api/v2/values/{resource_id}")
        assert response.status_code == 200, (resource_id, response.text)
        body = response.json()
        assert body["resource_id"] == resource_id
        assert body["content_hash"] == expected["content_hash"], resource_id
        assert body["reference_version"] == \
            roundtrip.manifest["reference_version"], resource_id
        assert body["target_set"] == \
            expected["descriptor"]["target_set"], resource_id
        assert body["descriptor"] == expected["descriptor"], resource_id
        _assert_rows_match(body["rows"], expected["rows"], body["descriptor"])
        if resource_id == "bords_float":
            # -0.0 sign and extreme floats in the raw serialized body.
            assert b"-0.0" in response.content
            assert b"5e-324" in response.content
            assert b"1.7976931348623157e+308" in response.content


def test_aedar_like_filtered_read_returns_manifest_subset(roundtrip):
    expected = roundtrip.by_id["aedar_mini"]
    descriptor = expected["descriptor"]

    filtered = roundtrip.client.get(
        "/api/v2/values/aedar_mini", params={"typequ": "A104"})
    assert filtered.status_code == 200
    _assert_rows_match(
        filtered.json()["rows"],
        [row for row in expected["rows"]
         if row["coordinate"].get("typequ") == "A104"],
        descriptor)

    ensemble_one = roundtrip.client.get(
        "/api/v2/values/aedar_mini",
        params={"typequ": "ensemble", "measure": "s1"})
    assert ensemble_one.status_code == 200
    _assert_rows_match(
        ensemble_one.json()["rows"],
        [row for row in expected["rows"]
         if row["coordinate"] == {"typequ": "ensemble", "measure": "s1"}],
        descriptor)


def test_values_etag_then_304_round_trip(roundtrip):
    first = roundtrip.client.get("/api/v2/values/part_passoires")
    assert first.status_code == 200
    etag = first.headers["etag"]
    assert etag.startswith('"') and etag.endswith('"')

    revalidated = roundtrip.client.get(
        "/api/v2/values/part_passoires", headers={"if-none-match": etag})
    assert revalidated.status_code == 304
    assert revalidated.content == b""
    assert revalidated.headers["etag"] == etag

    other = roundtrip.client.get(
        "/api/v2/values/part_passoires",
        headers={"if-none-match": '"' + "0" * 64 + '"'})
    assert other.status_code == 200
    assert other.json()["resource_id"] == "part_passoires"


def test_stale_reference_409_while_catalogue_still_lists(roundtrip):
    mutated = "tierb-stale-mutated"
    original = roundtrip.manifest["reference_version"]
    try:
        with roundtrip.pool.connection() as connection:
            connection.execute(
                "UPDATE reference_info SET version = %s WHERE id = 1",
                (mutated,))

        stale = roundtrip.client.get("/api/v2/values/densite")
        assert stale.status_code == 409
        detail = stale.json()["detail"]
        assert detail["code"] == "stale_reference"
        assert detail["resource_reference_version"] == original
        assert detail["reference_version"] == mutated

        catalogue = roundtrip.client.get("/api/v2/catalogue")
        assert catalogue.status_code == 200
        body = catalogue.json()
        assert body["reference_version"] == mutated
        listed = {entry["descriptor"]["resource_id"]: entry
                  for entry in body["resources"]}
        assert "densite" in listed
        assert listed["densite"]["reference_version"] == original
    finally:
        with roundtrip.pool.connection() as connection:
            connection.execute(
                "UPDATE reference_info SET version = %s WHERE id = 1",
                (original,))

    restored = roundtrip.client.get("/api/v2/values/densite")
    assert restored.status_code == 200
