"""Opt-in end-to-end checks against an explicitly disposable PostgreSQL database.

Nothing connects unless both LUSK_TEST_* DSNs and an exact disposable database
name are supplied. Each run owns a fresh schema; public is never modified.
"""

from __future__ import annotations

import json
import concurrent.futures
import csv
from contextlib import contextmanager
import os
import re
import subprocess
import sys
import threading
import uuid
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

import pytest

from api.tests.resource_catalogue_fixtures import default_resource_catalogue
from api.tests.integration.aedar_guarded import (
    aedar_guarded_configuration as _aedar_guarded_configuration,
    assert_aedar_server_identity as _assert_aedar_server_identity,
    configuration as _configuration,
)
from api.tests.integration.guarded_database import retain_schema
from api.tests.integration.resource_publication_helper import publish_resource
from api.tests.integration.schema_template import clone_schema


pytestmark = pytest.mark.integration








def _lineage_r_library_preflight():
    """Validate retained-proof settings before any schema or database work."""
    if not os.environ.get("LUSK_TEST_PUBLISH_DSN"):
        pytest.skip("guarded R publisher proof requires explicit LUSK_TEST_* DSNs")
    r_libs_user = os.environ.get("R_LIBS_USER", "")
    if not r_libs_user or not Path(r_libs_user).is_dir():
        pipeline = Path(__file__).resolve().parents[3] / "pipeline"
        completed = subprocess.run(
            ["Rscript", "-e", "writeLines(.libPaths()[1])"], cwd=pipeline,
            capture_output=True, text=True, timeout=30,
        )
        output_lines = completed.stdout.strip().splitlines()
        r_libs_user = output_lines[-1].strip() if output_lines else ""
        if completed.returncode or not r_libs_user or not Path(r_libs_user).is_dir():
            pytest.fail("Guarded R publisher proof requires a populated R library for --vanilla")
        # The lineage smoke deliberately uses --vanilla, so pass the worktree's
        # already-populated library explicitly rather than reading the renv cache.
        os.environ["R_LIBS_USER"] = r_libs_user
    return r_libs_user


@pytest.fixture


def test_issue_814_fixture_uses_explicit_retention_policy(monkeypatch):
    monkeypatch.delenv("LUSK_TEST_RETAIN_SCHEMA", raising=False)
    assert retain_schema() is False
    monkeypatch.setenv("LUSK_TEST_RETAIN_SCHEMA", "1")
    assert retain_schema() is True


def test_generic_canonical_fixture_keeps_cleanup_opt_in_separate(monkeypatch):
    monkeypatch.setenv("LUSK_TEST_ALLOW_SCHEMA_CLEANUP", "1")
    monkeypatch.setattr(sys.modules[__name__], "_configuration",
        lambda: (_ for _ in ()).throw(RuntimeError("generic canonical configuration reached")))
    with pytest.raises(RuntimeError, match="generic canonical configuration reached"):
        next(canonical_db_env.__wrapped__())


def _dsn_with_schema(dsn: str, schema: str) -> str:
    parts = urlsplit(dsn)
    query = parse_qs(parts.query, keep_blank_values=True)
    # psycopg's libpq options set search_path for this connection only.
    query["options"] = [f"-csearch_path={schema}"]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query, doseq=True), parts.fragment))




@pytest.fixture(scope="module", autouse=True)
def owned_schema_cleanup():
    """Drop only schemas introduced by this module unless retention is explicit."""
    if not all(os.environ.get(name) for name in (
            "LUSK_TEST_PUBLISH_DSN", "LUSK_TEST_READ_DSN",
            "LUSK_TEST_DATABASE_NAME", "LUSK_TEST_DATABASE_PREFIX")):
        yield
        return
    if retain_schema():
        yield
        return
    psycopg = pytest.importorskip("psycopg")
    publish_dsn = os.environ["LUSK_TEST_PUBLISH_DSN"]
    with psycopg.connect(publish_dsn, autocommit=True) as connection:
        before = {row[0] for row in connection.execute(
            "SELECT nspname FROM pg_namespace WHERE nspname LIKE 'it\\_%'"
        ).fetchall()}
    try:
        yield
    finally:
        with psycopg.connect(publish_dsn, autocommit=True) as connection:
            after = {row[0] for row in connection.execute(
                "SELECT nspname FROM pg_namespace WHERE nspname LIKE 'it\\_%'"
            ).fetchall()}
            for schema in sorted(after - before):
                connection.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')


@pytest.fixture(scope="module")
def db_env(tmp_path_factory):
    publish_dsn, read_dsn = _configuration()
    psycopg = pytest.importorskip("psycopg")
    schema = "it_" + uuid.uuid4().hex[:20]
    scoped_publish = _dsn_with_schema(publish_dsn, schema)
    scoped_read = _dsn_with_schema(read_dsn, schema)
    created = False
    try:
        with psycopg.connect(publish_dsn, autocommit=True) as connection:
            created = True
            clone_schema(connection, schema)
            reader_role = urlsplit(read_dsn).username
            if not reader_role or not re.fullmatch(r"[A-Za-z0-9_$-]+", reader_role):
                pytest.fail("Read DSN must identify a simple PostgreSQL role name")
            quoted_role = '"' + reader_role.replace('"', '""') + '"'
            connection.execute(f'GRANT USAGE ON SCHEMA "{schema}" TO {quoted_role}')
            connection.execute(f'GRANT SELECT ON ALL TABLES IN SCHEMA "{schema}" TO {quoted_role}')
        yield {
            "publish_dsn": scoped_publish,
            "read_dsn": scoped_read,
            "schema": schema,
            "artifacts": _write_artifacts(tmp_path_factory.mktemp("canonical")),
        }
    finally:
        if created and not retain_schema():
            with psycopg.connect(publish_dsn, autocommit=True) as connection:
                connection.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')


@pytest.fixture
def canonical_db_env():
    """Generic owned schema; the documented cleanup opt-in applies to this fixture."""
    publish_dsn, read_dsn = _configuration()
    psycopg = pytest.importorskip("psycopg")
    passfile = os.environ.get("PGPASSFILE")
    if not passfile or not Path(passfile).is_file():
        pytest.fail("Guarded comparison publication requires the existing private PGPASSFILE")
    publish, reader = urlsplit(publish_dsn), urlsplit(read_dsn)
    expected_database = "lusk_it_contract"
    expected_host = "192.168.1.120"
    expected_port = 5432
    expected_publisher = "lusk_it_contract_pub"
    expected_reader = "lusk_it_contract_read"
    if (os.environ.get("LUSK_TEST_DATABASE_NAME") != expected_database or
            os.environ.get("LUSK_TEST_DATABASE_PREFIX") != "lusk_it_" or
            (publish.hostname, publish.port, publish.path.lstrip("/"), publish.username) !=
            (expected_host, expected_port, expected_database, expected_publisher) or
            (reader.hostname, reader.port, reader.path.lstrip("/"), reader.username) !=
            (expected_host, expected_port, expected_database, expected_reader)):
        pytest.fail("Guarded comparison publication requires the exact test-only host, database, and roles")
    schema = "it_" + uuid.uuid4().hex[:20]
    scoped_publish = _dsn_with_schema(publish_dsn, schema)
    scoped_read = _dsn_with_schema(read_dsn, schema)
    created = False
    try:
        for dsn, role in ((publish_dsn, expected_publisher), (read_dsn, expected_reader)):
            with psycopg.connect(dsn, autocommit=True) as connection:
                identity = connection.execute("""SELECT current_database(),current_user,
                    inet_server_addr()::text,inet_server_port()""").fetchone()
                if identity != (expected_database, role, "192.168.16.3/32", expected_port):
                    pytest.fail(f"Guarded comparison database identity mismatch: {identity!r}")
        with psycopg.connect(publish_dsn, autocommit=True) as connection:
            created = True
            clone_schema(connection, schema)
            reader_role = urlsplit(read_dsn).username
            if not reader_role or not re.fullmatch(r"[A-Za-z0-9_$-]+", reader_role):
                pytest.fail("Read DSN must identify a simple database role name")
            quoted_role = '"' + reader_role.replace('"', '""') + '"'
            connection.execute(f'GRANT USAGE ON SCHEMA "{schema}" TO {quoted_role}')
            connection.execute(f'GRANT SELECT ON ALL TABLES IN SCHEMA "{schema}" TO {quoted_role}')
        yield {"publish_dsn": scoped_publish, "read_dsn": scoped_read, "schema": schema}
    finally:
        if created and not retain_schema():
            with psycopg.connect(publish_dsn, autocommit=True) as connection:
                connection.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')


def _write_artifacts(root: Path) -> tuple[Path, Path]:
    """Small canonical Parquet-shaped publication, with metadata owned by fixture."""
    pa = pytest.importorskip("pyarrow")
    import pyarrow.parquet as pq

    territories = [
        {"territoire": "29001", "nom": "Alpha", "departement": "29", "epci": "200000001",
         "classe_densite_code": "D1", "classe_densite_libelle_public": "Centres urbains"},
        {"territoire": "29002", "nom": "Beta", "departement": "29", "epci": "200000001",
         "classe_densite_code": "D1", "classe_densite_libelle_public": "Centres urbains"},
        {"territoire": "29003", "nom": "Gamma", "departement": "29", "epci": "200000002",
         "classe_densite_code": "D2", "classe_densite_libelle_public": "Bourgs ruraux"},
        {"territoire": "200000001", "nom": "Intercommunalité Alpha", "departement": "29", "epci": None,
         "classe_densite_code": None, "classe_densite_libelle_public": None},
    ]
    rows = []
    values = {"t": [0.2, 0.5, 0.8, 0.6], "b": [0.4, 0.5, 0.6, 0.7], "c": [0.8, 0.5, 0.2, 0.4]}
    for index, territory in enumerate(territories):
        for mode, vals in values.items():
            rows.append({"theme": "mobilite", "territoire": territory["territoire"],
                         "type": "epci" if territory["territoire"].startswith("2") and len(territory["territoire"]) == 9 else "commune",
                         "key": f"share_school_{mode}", "value": vals[index], "unit": "%",
                         "vintage_source": "Fixture source", "vintage_version": "2026-01",
                         "vintage_date_reference": "2025-01-01", "vintage_date_publication": "2026-02-01"})
    pq.write_table(pa.Table.from_pylist(territories), root / "territoires.parquet")
    pq.write_table(pa.Table.from_pylist(rows), root / "indicateurs_mobilite.parquet")
    pq.write_table(pa.Table.from_pylist([{"id": "fixture", "source": "Fixture source", "version": "2026-01",
        "date_reference": "2025-01-01", "date_publication": "2026-02-01"}]), root / "vintages.parquet")
    metadata = root / "theme_mobilite.json"
    metadata.write_text(json.dumps({
        "sources": {f"share_school_{mode}": "fixture" for mode in "tbc"},
        "indicator_labels": {f"share_school_{mode}": f"School access {mode}" for mode in "tbc"},
        "indicator_directions": {"share_school_t": "high", "share_school_b": "high", "share_school_c": "low"},
        "comparison_scopes": {"bretagne": {"kind": "communes-bretagne", "label": "communes bretonnes"}},
        "subgroups": [{"key": "services", "indicators": [f"share_school_{mode}" for mode in "tbc"]}],
    }), encoding="utf-8")
    return root, metadata


def test_reader_role_cannot_insert_or_create(db_env):
    import psycopg
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with psycopg.connect(db_env["read_dsn"], autocommit=True) as connection:
            connection.execute("INSERT INTO table_publication(table_name,content_version,row_count) VALUES ('territory_reference','x',0)")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with psycopg.connect(db_env["read_dsn"], autocommit=True) as connection:
            connection.execute("CREATE TABLE forbidden_reader_write (id integer)")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with psycopg.connect(db_env["read_dsn"], autocommit=True) as connection:
            connection.execute("CREATE SCHEMA forbidden_reader_schema")


def test_fresh_schema_contains_retained_model_and_excludes_legacy_access_objects(canonical_db_env):
    """Pin the actual fresh-install object boundary, not only the API inventory."""
    import psycopg

    excluded = {
        "access_publication_metadata", "service_registry", "essential_service_access",
        "building_evidence_descriptor", "building_evidence_descriptor_source",
        "building_ramp", "building_grid", "bpe_profile_evidence_descriptor",
        "bpe_profile_class_axis", "bpe_profile_evidence", "bpe_profile_evidence_source",
        "mobility_density_distribution_descriptor", "mobility_density_distribution_range",
        "mobility_density_distribution_point",
    }
    retained = {
        "territory_reference", "source_dataset", "source_vintage", "scalar_descriptor",
        "scalar_observation", "profile_descriptor", "ordered_series",
        "observed_collection_descriptor", "period_detail_observation", "anchored_membership",
        "aedar_territorial_aggregate", "aedar_comparison_publication", "aedar_density_class_summary",
    }
    with psycopg.connect(canonical_db_env["read_dsn"]) as connection:
        tables = {row[0] for row in connection.execute("""SELECT table_name
            FROM information_schema.tables WHERE table_schema=current_schema()
              AND table_type='BASE TABLE'""")}
        functions = {row[0] for row in connection.execute("""SELECT p.proname FROM pg_proc p
            JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=current_schema()""")}
    assert excluded.isdisjoint(tables), f"excluded legacy serving tables remain: {sorted(excluded & tables)}"
    assert retained <= tables, f"retained serving tables missing: {sorted(retained - tables)}"
    excluded_functions = {
        "assert_building_fact_source", "assert_building_dataset_complete",
        "assert_building_descriptor_publication", "assert_current_dataset_complete",
        "assert_bpe_profile_evidence_complete", "validate_mobility_density_distribution_territory",
        "assert_mobility_density_distribution_complete",
    }
    assert excluded_functions.isdisjoint(functions), (
        f"excluded legacy validation functions remain: {sorted(excluded_functions & functions)}")


def test_r_retained_reference_publisher_uses_fresh_schema_and_noops(canonical_db_env, tmp_path):
    """Exercise the production DBI adapter with self-contained canonical inputs."""
    publish = urlsplit(os.environ["LUSK_TEST_PUBLISH_DSN"])
    pipeline = Path(__file__).resolve().parents[3] / "pipeline"
    canonical_dir = tmp_path / "canonical"
    fixture = Path(__file__).resolve().parent / "fixtures/retained_reference_fixture.R"
    r_libs_user = _lineage_r_library_preflight()
    env = os.environ.copy()
    env["R_LIBS_USER"] = r_libs_user
    generated = subprocess.run(
        ["Rscript", "--vanilla", str(fixture), str(canonical_dir)], cwd=pipeline,
        env=env, capture_output=True, text=True, timeout=120,
    )
    assert generated.returncode == 0, generated.stdout + "\n" + generated.stderr
    env.update({
        "LUSK_REFERENCE_TEST_HOST": publish.hostname or "",
        "LUSK_REFERENCE_TEST_PORT": str(publish.port or ""),
        "LUSK_REFERENCE_TEST_DATABASE": os.environ["LUSK_TEST_DATABASE_NAME"],
        "LUSK_REFERENCE_TEST_USER": publish.username or "",
        "LUSK_REFERENCE_TEST_SCHEMA": canonical_db_env["schema"],
        "LUSK_REFERENCE_TEST_CANONICAL_DIR": str(canonical_dir),
        "R_LIBS_USER": _lineage_r_library_preflight(),
    })
    completed = subprocess.run(
        ["Rscript", "--vanilla", "scripts/smoke-retained-territory-reference.R"],
        cwd=pipeline, env=env, capture_output=True, text=True, timeout=120,
    )
    assert completed.returncode == 0, completed.stdout + "\n" + completed.stderr




def test_shared_scalar_schema_constraints_and_bounded_read(canonical_db_env):
    import psycopg
    from fastapi.testclient import TestClient
    from psycopg_pool import ConnectionPool
    from api import main

    with psycopg.connect(canonical_db_env["publish_dsn"], autocommit=True) as connection:
        connection.execute("INSERT INTO territory_reference(territory_id,territory_type,name) VALUES ('29001','commune','Alpha')")
        connection.execute("INSERT INTO territory_reference(territory_id,territory_type,name) VALUES ('29002','commune','Beta')")
        connection.execute("INSERT INTO territory_reference(territory_id,territory_type,name) VALUES ('29003','commune','Gamma')")
        connection.execute("INSERT INTO territory_reference(territory_id,territory_type,name) VALUES ('E1','epci','Intercommunalité')")
        connection.execute("UPDATE territory_reference SET epci_id='E1' WHERE territory_id='29002'")
        connection.execute("UPDATE territory_reference SET density_class_code='D1',density_class_label='Dense' WHERE territory_type='commune' AND territory_id IN ('29001','29002')")
        connection.execute("INSERT INTO source_dataset(source_id,name) VALUES ('fixture','Fixture source')")
        connection.execute("INSERT INTO source_vintage(source_id,vintage_id,version) VALUES ('fixture','v2026','2026')")
        connection.execute("INSERT INTO source_dataset(source_id,name) VALUES ('fixture_secondary','Secondary source')")
        connection.execute("INSERT INTO source_vintage(source_id,vintage_id,version) VALUES ('fixture_secondary','v2025','2025')")
        with connection.transaction():
            connection.execute("INSERT INTO scalar_descriptor(indicator_id,theme_id,label,unit,direction,comparison_facet,allowed_levels,denominator_semantics,completeness,descriptor_version) VALUES ('fixture_scalar','demographie','Fixture scalar','count','high','fixture_scalar',ARRAY['commune'],'buildings','sparse','d1')")
            connection.execute("INSERT INTO scalar_descriptor(indicator_id,theme_id,label,unit,direction,comparison_facet,allowed_levels,denominator_semantics,completeness,descriptor_version) VALUES ('other_theme_scalar','habitat','Other theme scalar','count','high','other_theme_scalar',ARRAY['commune'],'buildings','sparse','other-v1')")
            connection.execute("INSERT INTO scalar_descriptor_source VALUES ('fixture_scalar','fixture'),('fixture_scalar','fixture_secondary')")
            connection.execute("INSERT INTO scalar_descriptor_source VALUES ('other_theme_scalar','fixture')")
        with connection.transaction():
            connection.execute("INSERT INTO scalar_observation(indicator_id,territory_id,territory_type,value,status,support_count,denominator_count) VALUES ('fixture_scalar','29001','commune',0,'measured',0,0)")
            connection.execute("INSERT INTO scalar_observation_source VALUES ('fixture_scalar','29001','fixture','v2026')")
            connection.execute("INSERT INTO scalar_observation_source VALUES ('fixture_scalar','29001','fixture_secondary','v2025')")
            connection.execute("INSERT INTO scalar_observation(indicator_id,territory_id,territory_type,value,status,support_count,denominator_count) VALUES ('fixture_scalar','29002','commune',2,'measured',1,1)")
            connection.execute("INSERT INTO scalar_observation_source VALUES ('fixture_scalar','29002','fixture','v2026')")
            connection.execute("INSERT INTO scalar_observation(indicator_id,territory_id,territory_type,value,status,support_count,denominator_count) VALUES ('other_theme_scalar','29001','commune',99,'measured',1,1)")
            connection.execute("INSERT INTO scalar_observation_source VALUES ('other_theme_scalar','29001','fixture','v2026')")
        with pytest.raises(psycopg.errors.ForeignKeyViolation):
            with connection.transaction():
                connection.execute("DELETE FROM scalar_descriptor_source WHERE indicator_id='fixture_scalar' AND source_id='fixture'")
        with connection.transaction():
            connection.execute("INSERT INTO scalar_descriptor(indicator_id,theme_id,label,unit,direction,comparison_facet,allowed_levels,denominator_semantics,completeness,descriptor_version) VALUES ('unreferenced_fixture','demographie','Unreferenced fixture','count','high',NULL,ARRAY['commune'],'buildings','sparse','d1')")
            connection.execute("INSERT INTO scalar_descriptor_source VALUES ('unreferenced_fixture','fixture'),('unreferenced_fixture','fixture_secondary')")
        # A non-last source can be removed without involving the observed
        # fixture's provenance; the remaining declared source keeps the
        # descriptor invariant satisfied.
        connection.execute("DELETE FROM scalar_descriptor_source WHERE indicator_id='unreferenced_fixture' AND source_id='fixture_secondary'")
        with pytest.raises(psycopg.errors.RaiseException, match="descriptor must declare at least one source dataset"):
            with connection.transaction():
                connection.execute("DELETE FROM scalar_descriptor_source WHERE indicator_id='unreferenced_fixture' AND source_id='fixture'")
        with connection.transaction():
            connection.execute("INSERT INTO scalar_descriptor(indicator_id,theme_id,label,unit,direction,comparison_facet,allowed_levels,denominator_semantics,completeness,descriptor_version) VALUES ('cascade_fixture','demographie','Cascade fixture','count','high',NULL,ARRAY['commune'],'buildings','sparse','d1')")
            connection.execute("INSERT INTO scalar_descriptor_source VALUES ('cascade_fixture','fixture')")
        connection.execute("DELETE FROM scalar_descriptor WHERE indicator_id='cascade_fixture'")
        connection.execute("INSERT INTO table_publication(table_name,content_version,row_count) VALUES ('territory_reference','territory-v1',4)")
        # The fixed default context must have a coherent comparison owner;
        # fixtures do not fall back to read-time aggregates or raw provenance.
        connection.execute("INSERT INTO scalar_comparison_group(comparison_context,group_id,territory_type,indicator_id,statistic,median,member_count,eligible_count,missing_count,lineage_source_count) VALUES ('density_class','D1','commune','fixture_scalar','median',1,2,2,0,2)")
        connection.execute("INSERT INTO scalar_comparison_territory(comparison_context,group_id,territory_type,indicator_id,territory_id,value,status,rank,tie_count,rank_size) VALUES ('density_class','D1','commune','fixture_scalar','29001',0,'measured',2,1,2),('density_class','D1','commune','fixture_scalar','29002',2,'measured',1,1,2)")
        connection.execute("INSERT INTO comparison_source_lineage(comparison_family,comparison_context,group_id,territory_type,facet_id,source_id,vintage_id,comparison_content_version) VALUES ('scalar','density_class','D1','commune','fixture_scalar','fixture','v2026','comparison-v1'),('scalar','density_class','D1','commune','fixture_scalar','fixture_secondary','v2025','comparison-v1')")
        connection.execute("INSERT INTO scalar_resource_comparison_publication(indicator_id,content_version,scalar_content_version,reference_content_version,group_row_count,territory_row_count,lineage_row_count) VALUES ('fixture_scalar','comparison-v1','fixture-v1','territory-v1',1,2,2)")
        publish_resource(connection, "fixture_scalar", "scalar", "fixture-v1",
                         reference_content_version="territory-v1")
        # Zero is measured; null is legal only with typed unavailability.
        with pytest.raises(psycopg.errors.CheckViolation):
            connection.execute("INSERT INTO scalar_observation(indicator_id,territory_id,territory_type,value,status) VALUES ('fixture_scalar','29001','commune',NULL,'measured')")
        with pytest.raises(psycopg.errors.RaiseException):
            connection.execute("INSERT INTO scalar_observation(indicator_id,territory_id,territory_type,value,status) VALUES ('fixture_scalar','29001','region',1,'measured')")
        with pytest.raises(psycopg.errors.RaiseException):
            connection.execute("UPDATE scalar_descriptor SET allowed_levels=ARRAY['epci'] WHERE indicator_id='fixture_scalar'")
        with pytest.raises(psycopg.errors.RaiseException):
            connection.execute("UPDATE territory_reference SET territory_type='region' WHERE territory_id='29001'")
        with pytest.raises(psycopg.errors.CheckViolation):
            with connection.transaction():
                connection.execute("UPDATE scalar_observation SET value=0.5 WHERE indicator_id='fixture_scalar'")
                connection.execute("UPDATE resource_publication SET content_version='partial' WHERE resource_id='fixture_scalar'")
                connection.execute("INSERT INTO scalar_observation(indicator_id,territory_id,territory_type,value,status) VALUES ('fixture_scalar','29001','commune',NULL,'measured')")
        assert connection.execute("SELECT value FROM scalar_observation WHERE indicator_id='fixture_scalar'").fetchone()[0] == 0
        assert connection.execute("SELECT content_version FROM resource_publication WHERE resource_id='fixture_scalar'").fetchone()[0] == "fixture-v1"
        with pytest.raises(psycopg.errors.RaiseException, match="lacks a source-vintage association"):
            with connection.transaction():
                connection.execute("DELETE FROM scalar_observation_source WHERE indicator_id='fixture_scalar'")

    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with psycopg.connect(canonical_db_env["read_dsn"], autocommit=True) as reader:
            reader.execute("INSERT INTO scalar_observation(indicator_id,territory_id,territory_type,value,status) VALUES ('fixture_scalar','29001','commune',1,'measured')")

    from dataclasses import replace

    pool = ConnectionPool(conninfo=canonical_db_env["read_dsn"], min_size=0, max_size=2, open=True,
                          kwargs={"autocommit": True})
    scalar_sql_reads = []
    class RecordingConnection:
        def __init__(self, connection): self._connection = connection
        def execute(self, sql, params=None):
            if "FROM scalar_observation o" in sql:
                scalar_sql_reads.append(sql)
            return self._connection.execute(sql, params)
        def __getattr__(self, name): return getattr(self._connection, name)
    class RecordingConnections:
        @contextmanager
        def connection(self):
            with pool.connection() as connection:
                yield RecordingConnection(connection)

    catalogue = default_resource_catalogue()
    template = catalogue.resources_by_id["densite"]
    fixture_resource = replace(template, resource_id="fixture_scalar", indicator_id="fixture_scalar",
        theme_id="demographie", label="Fixture scalar", unit="count")
    test_catalogue = replace(catalogue, resources=(*catalogue.resources, fixture_resource))
    previous = main.app.dependency_overrides.get(main.get_repository)
    previous_catalogue = main.app.dependency_overrides.get(main.get_resource_catalogue)
    main.app.dependency_overrides[main.get_repository] = lambda: main.ReadRepository(RecordingConnections())
    main.app.dependency_overrides[main.get_resource_catalogue] = lambda: test_catalogue

    target = {"kind": "territory", "type": "commune", "id": "29001"}
    facts = {"resource": "fixture_scalar", "target": target, "intent": {"kind": "facts"}}
    support_facts = {**facts, "fields": ["support_count"]}
    value_facts = {**facts, "fields": ["value"]}
    comparison = {"resource": "fixture_scalar", "target": target,
                  "intent": {"kind": "fixed_comparison", "context": "default"}}
    try:
        with TestClient(main.app) as client:
            full = client.post("/api/resources/read", json=facts)
            support_only = client.post("/api/resources/read", json=support_facts)
            value_only = client.post("/api/resources/read", json=value_facts)
            compared = client.post("/api/resources/read", json=comparison)
            one_batch = client.post("/api/resources/read-batch", json={"items": [
                {"id": "facts", **value_facts}, {"id": "comparison", **comparison}]})
            absent = client.post("/api/resources/read", json={**facts,
                "target": {**target, "id": "29003"}})
            mismatched = client.post("/api/resources/read", json={**facts,
                "target": {"kind": "territory", "type": "epci", "id": "29001"}})
        assert full.status_code == 200, full.text
        assert full.json()["result"][0]["value"] == 0 and full.json()["result"][0]["status"] == "measured"
        assert full.json()["content_version"] == "fixture-v1"
        assert [source["version"] for source in full.json()["result"][0]["sources"]] == ["2026", "2025"]
        assert support_only.status_code == 200, support_only.text
        assert value_only.status_code == 200, value_only.text
        assert full.json()["result"][0]["status"] == "measured"
        assert support_only.json()["result"][0]["support_count"] == 0 and support_only.json()["result"][0]["value"] is None
        assert value_only.json()["result"][0]["value"] == 0 and value_only.json()["result"][0]["support_count"] is None
        assert len(scalar_sql_reads) >= 4
        assert any("o.status" in sql and "o.value" not in sql.split("FROM scalar_observation o")[0]
                   for sql in scalar_sql_reads)
        assert any("o.support_count" in sql and "o.value" not in sql.split("FROM scalar_observation o")[0]
                   for sql in scalar_sql_reads)
        assert compared.status_code == 200, compared.text
        result = compared.json()["result"]
        assert result["median"] == 1 and result["rank"] == 2
        assert {(source["source_id"], source["vintage_id"])
                for source in result["comparison_sources"]} == {
                    ("fixture", "v2026"), ("fixture_secondary", "v2025")}
        assert one_batch.status_code == 200, one_batch.text
        batch = {entry["id"]: entry["data"] for entry in one_batch.json()["results"]}
        assert batch["facts"] == value_only.json()
        assert batch["comparison"] == compared.json()
        assert absent.status_code == 404
        assert mismatched.status_code == 422
        with psycopg.connect(canonical_db_env["publish_dsn"], autocommit=True) as publisher:
            publisher.execute("UPDATE table_publication SET content_version='territory-v2' WHERE table_name='territory_reference'")
        stale = client.post("/api/resources/read", json=facts)
        assert stale.status_code == 503
        with psycopg.connect(canonical_db_env["publish_dsn"], autocommit=True) as publisher:
            publisher.execute("UPDATE resource_publication SET reference_content_version='territory-v2' WHERE resource_id='fixture_scalar'")
        rebound = client.post("/api/resources/read", json=facts)
        assert rebound.status_code == 200, rebound.text
        with psycopg.connect(canonical_db_env["publish_dsn"], autocommit=True) as publisher:
            publisher.execute("UPDATE resource_publication SET reference_content_version='obsolete' WHERE resource_id='fixture_scalar'")
        stale = client.post("/api/resources/read", json=facts)
        assert stale.status_code == 503
        with psycopg.connect(canonical_db_env["publish_dsn"], autocommit=True) as publisher:
            publisher.execute("UPDATE resource_publication SET reference_content_version='territory-v2' WHERE resource_id='fixture_scalar'")
            publisher.execute("UPDATE table_publication SET reference_content_version='territory-v2' WHERE table_name='territory_reference'")
            publisher.execute("UPDATE scalar_resource_comparison_publication SET reference_content_version='territory-v2' WHERE indicator_id='fixture_scalar'")
            publisher.execute("DROP TABLE scalar_comparison_territory CASCADE")
        missing_storage = client.post("/api/resources/read", json=comparison)
        assert missing_storage.status_code == 503, missing_storage.text
    finally:
        if previous is None:
            main.app.dependency_overrides.pop(main.get_repository, None)
        else:
            main.app.dependency_overrides[main.get_repository] = previous
        if previous_catalogue is None:
            main.app.dependency_overrides.pop(main.get_resource_catalogue, None)
        else:
            main.app.dependency_overrides[main.get_resource_catalogue] = previous_catalogue
        pool.close()









def test_ordered_series_read_uses_one_repeatable_read_publication_snapshot():
    """Pause after the marker read while a second complete publication commits."""
    from contextlib import contextmanager
    import threading

    import psycopg
    from fastapi.testclient import TestClient
    from psycopg_pool import ConnectionPool
    from api import main
    from dataclasses import replace
    from api.tests.resource_catalogue_fixtures import default_resource_catalogue

    publish_dsn, read_dsn = _configuration()
    schema = "it_" + uuid.uuid4().hex[:20]
    scoped_publish = _dsn_with_schema(publish_dsn, schema)
    scoped_read = _dsn_with_schema(read_dsn, schema)
    marker_read = threading.Event()
    continue_read = threading.Event()
    try:
        reader_role = urlsplit(read_dsn).username
        if not reader_role or not re.fullmatch(r"[A-Za-z0-9_$-]+", reader_role):
            pytest.fail("Read DSN must identify a simple PostgreSQL role name")
        quoted_role = '"' + reader_role.replace('"', '""') + '"'
        with psycopg.connect(scoped_publish, autocommit=True) as publisher:
            clone_schema(publisher, schema)
            publisher.execute(f'GRANT USAGE ON SCHEMA "{schema}" TO {quoted_role}')
            publisher.execute(f'GRANT SELECT ON ALL TABLES IN SCHEMA "{schema}" TO {quoted_role}')
            publisher.execute("INSERT INTO territory_reference(territory_id,territory_type,name,department_id,epci_id) VALUES ('59791','commune','Snapshot focal','22','e1'),('59792','commune','Snapshot peer','22','e1')")
            publisher.execute("INSERT INTO source_dataset(source_id,name) VALUES ('snapshot_fixture','Snapshot fixture')")
            publisher.execute("INSERT INTO source_vintage(source_id,vintage_id,version,reference_date,publication_date) VALUES ('snapshot_fixture','v1','2026-01','2025-01-01','2026-02-01')")
            publisher.execute("""INSERT INTO series_descriptor(indicator_id,axis_kind,axis_values,completeness,comparison_point,allowed_levels,label,unit,direction,source_id,vintage_id,descriptor_version)
                VALUES ('snapshot_annual','year',ARRAY['2022','2023','2024'],'may_be_missing','2024',ARRAY['commune'],'Snapshot annual','ha','low','snapshot_fixture','v1','descriptor-v1')""")
            publisher.execute("""INSERT INTO ordered_series(indicator_id,territory_id,territory_type,axis_value,observation_period,value,status,source_id,vintage_id) VALUES
                ('snapshot_annual','59791','commune','2022','2022',0,'measured','snapshot_fixture','v1'),
                ('snapshot_annual','59791','commune','2024','2024',2,'measured','snapshot_fixture','v1'),
                ('snapshot_annual','59792','commune','2024','2024',1,'measured','snapshot_fixture','v1')""")
            publisher.execute("""INSERT INTO table_publication(table_name,content_version,row_count)
                VALUES ('territory_reference','territory-snapshot-v1',2)
                ON CONFLICT (table_name) DO UPDATE SET content_version=EXCLUDED.content_version,row_count=EXCLUDED.row_count""")
            publisher.execute("INSERT INTO table_publication(table_name,content_version,row_count,reference_content_version) VALUES ('ordered_series','series-snapshot-v1',3,'territory-snapshot-v1')")
            publish_resource(publisher, "snapshot_annual", "owned_series", "series-snapshot-v1",
                             reference_content_version="territory-snapshot-v1")

        pool = ConnectionPool(conninfo=scoped_read, min_size=0, max_size=2, open=True,
                              kwargs={"autocommit": True})

        catalogue = default_resource_catalogue()
        snapshot_resource = replace(catalogue.resources_by_id["subventions_annuelles"],
            resource_id="snapshot_annual", indicator_id="snapshot_annual")
        test_catalogue = replace(catalogue, resources=(*catalogue.resources, snapshot_resource))

        class ConnectionProxy:
            def __init__(self, connection):
                self.connection = connection

            def execute(self, query, *args, **kwargs):
                result = self.connection.execute(query, *args, **kwargs)
                if (isinstance(query, str) and "FROM table_publication s" in query
                        and "ordered_series" in query):
                    marker_read.set()
                    if not continue_read.wait(timeout=15):
                        raise TimeoutError("publication snapshot test barrier was not released")
                return result

            def __getattr__(self, name):
                return getattr(self.connection, name)

        class PausingPool:
            @contextmanager
            def connection(self):
                with pool.connection() as connection:
                    yield ConnectionProxy(connection)

        previous = main.app.dependency_overrides.get(main.get_repository)
        previous_catalogue = main.app.dependency_overrides.get(main.get_resource_catalogue)
        main.app.dependency_overrides[main.get_repository] = lambda: main.ReadRepository(PausingPool())
        main.app.dependency_overrides[main.get_resource_catalogue] = lambda: test_catalogue
        request = {"resource": "snapshot_annual",
            "target": {"kind": "territory", "type": "commune", "id": "59791"},
            "intent": {"kind": "facts"}}
        try:
            with TestClient(main.app) as client:
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as requests:
                    pending = requests.submit(client.post, "/api/resources/read", json=request)
                    assert marker_read.wait(timeout=10), "API did not reach the publication-marker barrier"
                    with psycopg.connect(scoped_publish) as publisher:
                        with publisher.transaction():
                            publisher.execute("UPDATE series_descriptor SET descriptor_version='descriptor-v2' WHERE indicator_id='snapshot_annual'")
                            publisher.execute("UPDATE source_vintage SET version='2026-02' WHERE source_id='snapshot_fixture' AND vintage_id='v1'")
                            publisher.execute("UPDATE ordered_series SET value=9 WHERE indicator_id='snapshot_annual' AND territory_id='59791' AND axis_value='2024'")
                            publisher.execute("UPDATE table_publication SET content_version='series-snapshot-v2',row_count=3 WHERE table_name='ordered_series'")
                            publisher.execute("UPDATE resource_publication SET content_version='series-snapshot-v2' WHERE resource_id='snapshot_annual'")
                    continue_read.set()
                    response = pending.result(timeout=20)
                assert response.status_code == 200, response.text
                old = response.json()
                assert old["publication_id"] == "series-snapshot-v1"
                assert old["descriptor_version"] == "descriptor-v1"
                assert old["result"][2]["value"] == 2
                assert old["result"][2]["sources"][0]["version"] == "2026-01"

                # A new request must see the next committed snapshot, proving
                # the paused response was consistently old, not stale forever.
                current = client.post("/api/resources/read", json=request)
                assert current.status_code == 200, current.text
                new = current.json()
                assert new["publication_id"] == "series-snapshot-v2"
                assert new["descriptor_version"] == "descriptor-v2"
                assert new["result"][2]["value"] == 9
                assert new["result"][2]["sources"][0]["version"] == "2026-02"
        finally:
            continue_read.set()
            if previous is None:
                main.app.dependency_overrides.pop(main.get_repository, None)
            else:
                main.app.dependency_overrides[main.get_repository] = previous
            if previous_catalogue is None:
                main.app.dependency_overrides.pop(main.get_resource_catalogue, None)
            else:
                main.app.dependency_overrides[main.get_resource_catalogue] = previous_catalogue
            pool.close()
    finally:
        if not retain_schema():
            with psycopg.connect(publish_dsn, autocommit=True) as connection:
                connection.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')


def _collection_conflict_seed(connection):
    """A complete period/detail collection the real publisher can republish."""
    connection.execute(
        "INSERT INTO source_dataset(source_id,name) VALUES('collection_source','Collection source')")
    connection.execute(
        """INSERT INTO source_vintage(source_id,vintage_id,version,reference_date,publication_date)
           VALUES('collection_source','v1','2023-01','2022-01-01','2023-01-01')""")
    connection.execute(
        """INSERT INTO territory_reference(territory_id,territory_type,name)
           VALUES('22001','commune','Focal'),('22002','commune','Peer'),
                 ('53','region','Bretagne')""")
    connection.execute(
        """INSERT INTO table_publication(table_name,content_version,row_count)
           VALUES('territory_reference','ref-v1',3)""")
    # The publication's own deferred completeness trigger fires at COMMIT, so
    # the marker, descriptor, categories and facts must land in one transaction.
    with connection.transaction():
        connection.execute(
            """INSERT INTO observed_collection_publication(indicator_id,content_version,
               reference_content_version,row_count)
               VALUES('lineage_collection','collection-v1','ref-v1',4)""")
        connection.execute(
            """INSERT INTO observed_collection_descriptor(indicator_id,theme_id,kind,label,unit,
               descriptor_version,allowed_levels,comparison_detail,comparison_period,direction)
               VALUES('lineage_collection','mobilite','period_detail','Lineage collection','%',
               'collection-d1',ARRAY['commune'],'detail-a','2024','high')""")
        connection.execute(
            """INSERT INTO observed_collection_category(indicator_id,detail_key,label,ordinal,source_id)
               VALUES('lineage_collection','detail-a','Detail A',0,'collection_source')""")
        for territory, value in (("22001", 1.0), ("22002", 2.0)):
            for period in ("2023", "2024"):
                connection.execute(
                    """INSERT INTO period_detail_observation(indicator_id,territory_id,territory_type,
                       detail_key,observation_period,value,source_id,vintage_id)
                       VALUES('lineage_collection',%s,'commune','detail-a',%s,%s,
                       'collection_source','v1')""", (territory, period, value))


def _schema_table_snapshot(connection, schema):
    tables = [row[0] for row in connection.execute(
        "SELECT tablename FROM pg_tables WHERE schemaname=%s ORDER BY 1", (schema,))]
    return {
        table: sorted(connection.execute(
            f'SELECT * FROM "{schema}"."{table}"').fetchall(), key=repr)
        for table in tables
    }


def test_collection_vintage_conflict_rolls_back_label_and_full_schema_snapshot(tmp_path):
    """The real collection publisher rolls back a conflicting vintage publish.

    This restores the current-behaviour proof that was previously reached through
    the retired retained synthetic schema: a changed source label and fact with an
    incompatible immutable vintage clock must leave every base-table row unchanged.
    """
    import psycopg

    publish_dsn, _read_dsn = _configuration()
    r_libs_user = _lineage_r_library_preflight()
    schema = "it_collection_conflict_" + uuid.uuid4().hex[:12]
    root = Path(__file__).resolve().parents[3]
    created = False
    try:
        with psycopg.connect(publish_dsn, autocommit=True) as connection:
            created = True
            clone_schema(connection, schema)
            _collection_conflict_seed(connection)
            before = _schema_table_snapshot(connection, schema)

        publish = urlsplit(publish_dsn)
        env = os.environ.copy()
        env.update({
            "LUSK_LINEAGE_TEST_HOST": publish.hostname or "",
            "LUSK_LINEAGE_TEST_PORT": str(publish.port or ""),
            "LUSK_LINEAGE_TEST_DATABASE": os.environ["LUSK_TEST_DATABASE_NAME"],
            "LUSK_LINEAGE_TEST_USER": publish.username or "",
            "LUSK_LINEAGE_TEST_SCHEMA": schema,
            "LUSK_LINEAGE_TEST_MANIFEST": str(tmp_path / "conflict-manifest.json"),
            "LUSK_LINEAGE_TEST_INDICATOR": "lineage_collection",
            "LUSK_LINEAGE_TEST_COLLECTION_CONFLICT_ONLY": "1",
            "R_LIBS_USER": r_libs_user,
            "PGCONNECT_TIMEOUT": "5",
        })
        completed = subprocess.run(
            ["Rscript", "--vanilla", "scripts/smoke-comparison-lineage-fixture.R"],
            cwd=root / "pipeline", env=env, capture_output=True, text=True, timeout=180,
        )
        assert completed.returncode == 0, completed.stdout + "\n" + completed.stderr
        assert "expected vintage conflict rolled back changed source label and collection publication" in completed.stdout

        with psycopg.connect(publish_dsn, autocommit=True) as connection:
            after = _schema_table_snapshot(connection, schema)
        assert after == before
    finally:
        if created:
            with psycopg.connect(publish_dsn, autocommit=True) as connection:
                connection.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
