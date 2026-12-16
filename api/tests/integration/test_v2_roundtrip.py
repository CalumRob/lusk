"""Tier-B exact round trip for API v2 (#1357 PR3): file -> publish -> API.

Opt-in local proof, registered under the existing ``integration`` marker.
Without ``LUSK_V2_TEST_DB=1`` every test skips instantly and module import
connects to nothing (the pool is built only inside the fixture, after the
gate). With the flag set, the gate mirrors ``helper-garde-v2.R`` *before
any connection*: host must be ``127.0.0.1``/``localhost`` and database
must match ``^lusk_it_`` — otherwise hard refusal. Passwords come only
from libpq's default test passfile: the gate refuses a ``PGPASSFILE``
pointing at ``pgpass-prod.conf`` and scrubs any other value from the
process env, so this module's own connections and its subprocesses alike
always use the default test passfile and never set ``PGPASSFILE``.

The fixture builds Forme commune files with the real R writer
(``v2_fixture_formes.R``, run as a subprocess from ``pipeline/``), loads
the fixture reference into a disposable ``v2t_py_<rand>`` schema in
``lusk_it_v2``, publishes each resource through the real CLI
(``Rscript scripts/publication_v2.R publish <id>``), then asserts over
HTTP (``TestClient`` on ``create_app_v2`` pointed at the test schema)
that catalogue, targets and values match the R helper's ``expected.json``
manifest slot for slot. Teardown drops this run's schema and asserts its
absence specifically (other ``v2t_py_*`` orphans from killed runs are
reported, not this test's failure).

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
    # Passfile discipline for every connection this process makes (its own
    # pool/admin connections included, not only subprocess envs): refuse the
    # production passfile outright, scrub any other value so libpq falls
    # back to the owner's default test passfile (lusk_it_* entries only).
    passfile = os.environ.get("PGPASSFILE")
    if passfile is not None:
        basename = passfile.replace("\\", "/").rstrip("/").rsplit("/", 1)[-1]
        if basename.lower() == "pgpass-prod.conf":
            raise AssertionError(
                "tier-B refusal: PGPASSFILE points at pgpass-prod.conf; "
                "tier-B runs use the default test passfile only")
        os.environ.pop("PGPASSFILE", None)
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


def _subprocess_env(*, host, port, dbname, user, schema, repertoire,
                    contenu_dir=None):
    env = dict(os.environ)
    # Leave PGPASSFILE unset: libpq falls back to the owner's default test
    # passfile (lusk_it_* entries only). Never pgpass-prod.conf.
    env.pop("PGPASSFILE", None)
    # Jamais de contenu fixture hérité de l'appelant : seul le setup de ce
    # module le pose, pour ses sous-processus R de publication uniquement.
    env.pop("LUSK_CONTENU_V2_DIR", None)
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
        "LUSK_V2_TEST_DB": "1",
        "LUSK_V2_HOST": host,
        "LUSK_V2_PORT": str(port),
        "LUSK_V2_DB": dbname,
        "LUSK_V2_USER": user,
        "LUSK_V2_SCHEMA": schema,
        "LUSK_FORMES_COMMUNES": str(repertoire),
    })
    if contenu_dir is not None:
        env["LUSK_CONTENU_V2_DIR"] = str(contenu_dir)
    return env


def _run_rscript(args, *, cwd, env):
    result = subprocess.run(
        ["Rscript", *args], cwd=str(cwd), env=env,
        capture_output=True, text=True, encoding="utf-8",
        errors="replace", timeout=600)
    assert result.returncode == 0, (
        f"Rscript {' '.join(args)} failed (exit {result.returncode})\n"
        f"--- stdout ---\n{result.stdout}\n--- stderr ---\n{result.stderr}")
    return result


# --- Gate tests (no database, no connection of any kind) -------------------------


def _gate_env(monkeypatch, **overrides):
    """Clean gate env per test: every gate variable starts absent."""
    for name in ("LUSK_V2_TEST_DB", "LUSK_V2_HOST", "LUSK_V2_PORT",
                 "LUSK_V2_DB", "LUSK_V2_USER", "PGPASSFILE"):
        monkeypatch.delenv(name, raising=False)
    for name, value in overrides.items():
        monkeypatch.setenv(name, value)


def _forbid_connections(monkeypatch):
    calls = []

    def boom(*args, **kwargs):
        calls.append((args, kwargs))
        raise AssertionError("gate attempted a database connection")

    monkeypatch.setattr(psycopg, "connect", boom)
    return calls


def test_tierb_gate_skips_without_flag(monkeypatch):
    calls = _forbid_connections(monkeypatch)
    _gate_env(monkeypatch, LUSK_V2_HOST="127.0.0.1", LUSK_V2_DB="lusk_it_v2")
    with pytest.raises(pytest.skip.Exception):
        _tierb_gate()
    assert calls == []


def test_tierb_gate_refuses_nonlocal_host(monkeypatch):
    calls = _forbid_connections(monkeypatch)
    _gate_env(monkeypatch, LUSK_V2_TEST_DB="1",
              LUSK_V2_HOST="192.168.1.120", LUSK_V2_DB="lusk_it_v2")
    with pytest.raises(AssertionError, match="local host"):
        _tierb_gate()
    assert calls == []


@pytest.mark.parametrize("dbname", ["lusk", "lusk_v2"])
def test_tierb_gate_refuses_non_test_database(monkeypatch, dbname):
    calls = _forbid_connections(monkeypatch)
    _gate_env(monkeypatch, LUSK_V2_TEST_DB="1",
              LUSK_V2_HOST="127.0.0.1", LUSK_V2_DB=dbname)
    with pytest.raises(AssertionError, match="local host"):
        _tierb_gate()
    assert calls == []


def test_tierb_gate_passes_local_test_database(monkeypatch):
    calls = _forbid_connections(monkeypatch)
    _gate_env(monkeypatch, LUSK_V2_TEST_DB="1",
              LUSK_V2_HOST="127.0.0.1", LUSK_V2_DB="lusk_it_v2")
    assert _tierb_gate() == ("127.0.0.1", 5432, "lusk_it_v2", "lusk_it_v2")
    assert calls == []


def test_tierb_gate_refuses_pgpass_prod(monkeypatch):
    calls = _forbid_connections(monkeypatch)
    _gate_env(monkeypatch, LUSK_V2_TEST_DB="1",
              LUSK_V2_HOST="127.0.0.1", LUSK_V2_DB="lusk_it_v2",
              PGPASSFILE=r"C:\Users\owner\AppData\PostgreSQL\pgpass-prod.conf")
    with pytest.raises(AssertionError, match="pgpass-prod"):
        _tierb_gate()
    assert calls == []


def test_tierb_gate_scrubs_other_pgpassfile(monkeypatch):
    calls = _forbid_connections(monkeypatch)
    _gate_env(monkeypatch, LUSK_V2_TEST_DB="1",
              LUSK_V2_HOST="127.0.0.1", LUSK_V2_DB="lusk_it_v2",
              PGPASSFILE=r"E:\elsewhere\pgpass.conf")
    assert _tierb_gate() == ("127.0.0.1", 5432, "lusk_it_v2", "lusk_it_v2")
    assert "PGPASSFILE" not in os.environ
    assert calls == []


def test_tierb_gate_r_helper_without_flag_refuses_and_creates_nothing(tmp_path):
    repertoire = tmp_path / "formes_must_not_exist"
    env = _subprocess_env(host="127.0.0.1", port=5432, dbname="lusk_it_v2",
                          user="lusk_it_v2", schema="v2t_py_refusal_probe",
                          repertoire=repertoire)
    env.pop("LUSK_V2_TEST_DB", None)
    env.pop("PGPASSFILE", None)
    result = subprocess.run(
        ["Rscript", str(FIXTURE_HELPER), str(repertoire)],
        cwd=str(PIPELINE_DIR), env=env, capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=120)
    assert result.returncode != 0
    assert "LUSK_V2_TEST_DB=1 requis" in result.stderr
    assert not repertoire.exists()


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
        for nom_table in ("libelles-v2.json", "unites-v2.json"):
            assert (repertoire / nom_table).is_file(), (
                f"R fixture helper wrote no {nom_table} in {repertoire}")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

        # Les formes et unités synthétiques du fixture publient contre les
        # tables de contenu fixture (LUSK_CONTENU_V2_DIR), posées pour les
        # seuls sous-processus R de publication — jamais la table réelle.
        env_publish = _subprocess_env(
            host=host, port=port, dbname=dbname, user=user,
            schema=schema, repertoire=repertoire, contenu_dir=repertoire)
        for entry in manifest["resources"]:
            _run_rscript(
                ["scripts/publication_v2.R", "publish", entry["resource_id"]],
                cwd=PIPELINE_DIR, env=env_publish)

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
        # Nested try/finally: the mutex reset/release below runs
        # unconditionally, even when pool close or the admin
        # connect/drop fails. Cleanup failures are collected, printed
        # and raised chained (never silently replacing a setup/test
        # error already in flight, which Python chains as __context__).
        cleanup_errors = []
        try:
            try:
                if pool is not None:
                    pool.close()
            except Exception as exc:
                cleanup_errors.append(exc)
            try:
                # Drop THIS run's schema and assert only it is gone.
                # Other v2t_py_* orphans (killed runs) are reported,
                # not this test's failure.
                admin_config = v2_reads.V2Config(
                    host=host, port=port, dbname=dbname, user=user,
                    schema="public")
                with psycopg.connect(admin_config.conninfo(),
                                     autocommit=True) as connection:
                    exists = connection.execute(
                        "SELECT 1 FROM pg_namespace WHERE nspname = %s",
                        (schema,)).fetchone()
                    if exists is not None:
                        connection.execute(
                            f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
                    still = connection.execute(
                        "SELECT 1 FROM pg_namespace WHERE nspname = %s",
                        (schema,)).fetchone()
                    others = [row[0] for row in connection.execute(
                        "SELECT nspname FROM pg_namespace "
                        "WHERE nspname LIKE %s "
                        "AND nspname <> %s",
                        ("v2t_py_%", schema)).fetchall()]
                if still is not None:
                    raise AssertionError(
                        f"schema {schema} survived its DROP SCHEMA")
                if others:
                    print(f"tier-B teardown: other v2t_py_* schemas left "
                          f"in place (not this run): {others}")
            except Exception as exc:
                cleanup_errors.append(exc)
        finally:
            _current_mutex.reset(token)
            release_mutex(handle)
        if cleanup_errors:
            print(f"tier-B cleanup failure(s): {cleanup_errors!r}")
            raise cleanup_errors[0]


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
    assert response.headers["cache-control"] == "public, no-cache"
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
        assert entry["row_count"] == expected["row_count"], resource_id
        assert entry["element_count"] == expected["element_count"], \
            resource_id
    unchanged = roundtrip.client.get(
        "/api/v2/catalogue", headers={"if-none-match": response.headers["etag"]})
    assert unchanged.status_code == 304
    assert unchanged.content == b""
    assert unchanged.headers["cache-control"] == "public, no-cache"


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


def test_targets_zonage_sets_by_pair_with_null_parents(roundtrip):
    # #1399 PR2: the three zonage sets are served; every member is keyed
    # by its (territory_type, territory_id) pair — the bv 22001 collides
    # with commune 22001 as a bare code — and carries department_id NULL
    # (owner decision 2026-12-11) with every membership field NULL.
    # ze is not a level and answers the typed 404.
    zonage_types = {"aav", "uu", "bv"}
    assert zonage_types <= set(roundtrip.manifest["targets"])
    for set_id in sorted(zonage_types):
        response = roundtrip.client.get(f"/api/v2/targets/{set_id}")
        assert response.status_code == 200, set_id
        body = response.json()
        assert body["members"] == roundtrip.manifest["targets"][set_id]
        for member in body["members"]:
            assert member["territory_type"] == set_id
            assert member["name"]
            for field in ("department_id", "epci_id", "density_class_code",
                          "littoral_code", "aav_id", "aav_category_code",
                          "uu_id", "uu_category_code", "bv_id",
                          "bv_category_code", "ze_id"):
                assert member[field] is None, (set_id, field)
    bv_pairs = {(m["territory_type"], m["territory_id"])
                for m in roundtrip.manifest["targets"]["bv"]}
    assert ("bv", "22001") in bv_pairs
    ze = roundtrip.client.get("/api/v2/targets/ze")
    assert ze.status_code == 404
    assert ze.json()["detail"]["code"] == "target_set_not_found"


def test_values_tous_zonage_slots_not_available_shaped(roundtrip):
    # #1399 PR2: part_passoires lives on tous_territoires, whose order now
    # carries the zonage targets; their slots are shaped like any other
    # (null numerics, not_available, verbatim source index) — never
    # dropped, never zero-filled.
    tous = roundtrip.manifest["targets"]["tous_territoires"]
    zonage_at = [index for index, member in enumerate(tous)
                 if member["territory_type"] in ("aav", "uu", "bv")]
    assert len(zonage_at) == 7
    response = roundtrip.client.get("/api/v2/values/part_passoires")
    assert response.status_code == 200
    (row,) = response.json()["rows"]
    assert len(row["statuses"]) == len(tous)
    for index in zonage_at:
        assert row["statuses"][index] == "not_available"
        assert row["numerators"][index] is None
        assert row["denominators"][index] is None
        assert row["source_set_indexes"][index] >= 1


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


# --- cibles: optional target filter (#1521) -----------------------------------------


def _slot_indices(members, keys):
    """0-based slots of ordered ``type:code`` keys in a target set's order."""
    key_list = [f"{m['territory_type']}:{m['territory_id']}" for m in members]
    return [key_list.index(key) for key in keys]


def test_cibles_round_trip_slices_and_reorders_communes(roundtrip):
    expected = roundtrip.by_id["densite"]
    descriptor = expected["descriptor"]
    assert descriptor["target_set"] == "communes"
    members = roundtrip.manifest["targets"]["communes"]
    keys = ["commune:22002", "commune:29001"]
    indices = _slot_indices(members, keys)

    response = roundtrip.client.get(
        "/api/v2/values/densite",
        params=[("cibles", keys[0]), ("cibles", keys[1])])
    assert response.status_code == 200
    body = response.json()
    assert body["targets"] == keys
    assert body["target_set"] == "communes"
    assert len(body["rows"]) == len(expected["rows"])
    for api_row, expected_row in zip(body["rows"], expected["rows"]):
        assert api_row["coordinate"] == expected_row["coordinate"]
        assert api_row["statuses"] == [
            expected_row["statuses"][i] for i in indices]
        assert api_row["source_set_indexes"] == [
            expected_row["source_set_indexes"][i] for i in indices]
        _assert_numerics(
            api_row["values"],
            [expected_row["values"][i] for i in indices], "values")

    whole = roundtrip.client.get("/api/v2/values/densite")
    assert "targets" not in whole.json()
    assert response.headers["etag"] != whole.headers["etag"]
    reversed_response = roundtrip.client.get(
        "/api/v2/values/densite",
        params=[("cibles", keys[1]), ("cibles", keys[0])])
    assert reversed_response.status_code == 200
    assert reversed_response.headers["etag"] != response.headers["etag"]
    assert reversed_response.json()["rows"][0]["statuses"] == [
        expected["rows"][0]["statuses"][i] for i in reversed(indices)]

    not_modified = roundtrip.client.get(
        "/api/v2/values/densite",
        params=[("cibles", keys[0]), ("cibles", keys[1])],
        headers={"if-none-match": response.headers["etag"]})
    assert not_modified.status_code == 304
    assert not_modified.content == b""


def test_cibles_round_trip_with_axis_filter_and_typed_refusals(roundtrip):
    expected = roundtrip.by_id["aedar_mini"]
    descriptor = expected["descriptor"]
    assert descriptor["target_set"] == "tous_territoires"
    members = roundtrip.manifest["targets"]["tous_territoires"]
    keys = ["epci:200000001", "commune:29001"]
    indices = _slot_indices(members, keys)
    expected_rows = [row for row in expected["rows"]
                     if row["coordinate"].get("typequ") == "A104"]
    assert expected_rows

    response = roundtrip.client.get(
        "/api/v2/values/aedar_mini",
        params=[("typequ", "A104"),
                ("cibles", keys[0]), ("cibles", keys[1])])
    assert response.status_code == 200
    body = response.json()
    assert body["targets"] == keys
    assert [row["coordinate"] for row in body["rows"]] == [
        row["coordinate"] for row in expected_rows]
    for api_row, expected_row in zip(body["rows"], expected_rows):
        if "values" in expected_row:
            _assert_numerics(
                api_row["values"],
                [expected_row["values"][i] for i in indices], "values")
        else:
            _assert_numerics(
                api_row["numerators"],
                [expected_row["numerators"][i] for i in indices], "numerators")
            _assert_numerics(
                api_row["denominators"],
                [expected_row["denominators"][i] for i in indices],
                "denominators")
        assert api_row["statuses"] == [
            expected_row["statuses"][i] for i in indices]
        assert api_row["source_set_indexes"] == [
            expected_row["source_set_indexes"][i] for i in indices]
    filtered_only = roundtrip.client.get(
        "/api/v2/values/aedar_mini", params={"typequ": "A104"})
    assert response.headers["etag"] != filtered_only.headers["etag"]

    unknown = roundtrip.client.get(
        "/api/v2/values/densite", params={"cibles": "commune:99999"})
    assert unknown.status_code == 404
    assert unknown.json()["detail"]["code"] == "target_not_found"

    # epci:200000001 is a reference member but not of densite's set communes.
    outside = roundtrip.client.get(
        "/api/v2/values/densite", params={"cibles": "epci:200000001"})
    assert outside.status_code == 404
    assert outside.json()["detail"]["code"] == "target_not_found"
    assert outside.json()["detail"]["target_set"] == "communes"

    duplicate = roundtrip.client.get(
        "/api/v2/values/densite",
        params=[("cibles", "commune:29001"), ("cibles", "commune:29001")])
    assert duplicate.status_code == 422
    assert duplicate.json()["detail"]["code"] == "duplicate_target"

    comma = roundtrip.client.get(
        "/api/v2/values/densite",
        params={"cibles": "commune:29001,commune:22001"})
    assert comma.status_code == 404
    assert comma.json()["detail"]["code"] == "target_not_found"

# --- Fingerprinted versions (#1543) -----------------------------------------------


def test_version_round_trip_match_immutable_and_mismatch_409(roundtrip):
    immutable = "public, max-age=31536000, immutable"
    reference_version = roundtrip.manifest["reference_version"]
    catalogue = roundtrip.client.get("/api/v2/catalogue").json()
    hashes = {entry["descriptor"]["resource_id"]: entry["content_hash"]
              for entry in catalogue["resources"]}
    densite_hash = hashes["densite"]

    plain = roundtrip.client.get("/api/v2/values/densite")
    matched = roundtrip.client.get("/api/v2/values/densite",
                                   params={"version": densite_hash})
    assert matched.status_code == 200
    assert matched.headers["cache-control"] == immutable
    assert matched.headers["etag"] == plain.headers["etag"]
    assert matched.content == plain.content

    mismatch = roundtrip.client.get("/api/v2/values/densite",
                                    params={"version": "0" * 64})
    assert mismatch.status_code == 409
    detail = mismatch.json()["detail"]
    assert detail["code"] == "version_perimee"
    assert detail["requested_version"] == "0" * 64
    assert detail["current_version"] == densite_hash

    plain_targets = roundtrip.client.get(
        "/api/v2/targets/tous_territoires")
    matched_targets = roundtrip.client.get(
        "/api/v2/targets/tous_territoires",
        params={"version": reference_version})
    assert matched_targets.status_code == 200
    assert matched_targets.headers["cache-control"] == immutable
    assert matched_targets.headers["etag"] == plain_targets.headers["etag"]
    assert matched_targets.content == plain_targets.content

    targets_mismatch = roundtrip.client.get(
        "/api/v2/targets/tous_territoires", params={"version": "ref-old"})
    assert targets_mismatch.status_code == 409
    target_detail = targets_mismatch.json()["detail"]
    assert target_detail["code"] == "version_perimee"
    assert target_detail["requested_version"] == "ref-old"
    assert target_detail["current_version"] == reference_version

    aedar_hash = hashes["aedar_mini"]
    keys = ["epci:200000001", "commune:29001"]
    params = [("version", aedar_hash), ("typequ", "A104"),
              ("cibles", keys[0]), ("cibles", keys[1])]
    fingerprinted = roundtrip.client.get("/api/v2/values/aedar_mini",
                                         params=params)
    assert fingerprinted.status_code == 200
    assert fingerprinted.headers["cache-control"] == immutable
    assert fingerprinted.json()["targets"] == keys
    unfingerprinted = roundtrip.client.get(
        "/api/v2/values/aedar_mini",
        params=params[1:])
    assert fingerprinted.headers["etag"] == unfingerprinted.headers["etag"]
    assert fingerprinted.content == unfingerprinted.content
    filtered_mismatch = roundtrip.client.get(
        "/api/v2/values/aedar_mini",
        params=[("version", "0" * 64), ("typequ", "A104"),
                ("cibles", keys[0])])
    assert filtered_mismatch.status_code == 409
    assert filtered_mismatch.json()["detail"]["code"] == "version_perimee"
