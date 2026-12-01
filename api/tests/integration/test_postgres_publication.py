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
from api.tests.integration.guarded_database import retain_schema
from api.tests.integration.resource_publication_helper import publish_resource
from api.tests.integration.schema_template import clone_schema


pytestmark = pytest.mark.integration


def _configuration():
    publish_dsn = os.environ.get("LUSK_TEST_PUBLISH_DSN")
    read_dsn = os.environ.get("LUSK_TEST_READ_DSN")
    database_name = os.environ.get("LUSK_TEST_DATABASE_NAME")
    prefix = os.environ.get("LUSK_TEST_DATABASE_PREFIX")
    if not all((publish_dsn, read_dsn, database_name, prefix)):
        pytest.skip("requires explicit LUSK_TEST_* DSNs, database name, and disposable prefix")
    if prefix != "lusk_it_" or not database_name.startswith(prefix):
        pytest.fail("LUSK_TEST_DATABASE_PREFIX must be exactly 'lusk_it_' and prefix the database name")
    if database_name.casefold() in {"lusk", "postgres", "template0", "template1"}:
        pytest.fail("Refusing a production/default PostgreSQL database name")
    publish = urlsplit(publish_dsn)
    reader = urlsplit(read_dsn)
    if publish.scheme not in {"postgres", "postgresql"} or reader.scheme not in {"postgres", "postgresql"}:
        pytest.fail("Integration DSNs must be PostgreSQL URI DSNs")
    if publish.path.lstrip("/") != database_name or reader.path.lstrip("/") != database_name:
        pytest.fail("Both DSNs must target exactly LUSK_TEST_DATABASE_NAME")
    if not publish.hostname or not publish.port or not reader.hostname or not reader.port:
        pytest.fail("Both DSNs must specify an explicit PostgreSQL host and port")
    if publish.hostname.casefold() != reader.hostname.casefold() or publish.port != reader.port:
        pytest.fail("Publish/read DSNs must target the same explicitly named test server")
    if publish.username == reader.username:
        pytest.fail("Use distinct publisher and read-only database roles")
    return publish_dsn, read_dsn


def _aedar_guarded_configuration():
    """Pin AEDAR DDL proofs to the documented operator-owned test target."""
    publish_dsn, read_dsn = _configuration()
    passfile = os.environ.get("PGPASSFILE")
    if not passfile or not Path(passfile).is_file():
        pytest.fail("AEDAR guarded tests require the existing private PGPASSFILE")
    publish, reader = urlsplit(publish_dsn), urlsplit(read_dsn)
    expected = {
        "database": "lusk_it_contract",
        "host": "192.168.1.120",
        "port": 5432,
        "publisher": "lusk_it_contract_pub",
        "reader": "lusk_it_contract_read",
    }
    if (os.environ.get("LUSK_TEST_DATABASE_NAME") != expected["database"] or
            os.environ.get("LUSK_TEST_DATABASE_PREFIX") != "lusk_it_" or
            publish.scheme not in {"postgres", "postgresql"} or
            reader.scheme not in {"postgres", "postgresql"} or
            (publish.hostname, publish.port, publish.path.lstrip("/"), publish.username) !=
            (expected["host"], expected["port"], expected["database"], expected["publisher"]) or
            (reader.hostname, reader.port, reader.path.lstrip("/"), reader.username) !=
            (expected["host"], expected["port"], expected["database"], expected["reader"])):
        pytest.fail("AEDAR guarded tests require the exact documented test host, database, and roles")
    return publish_dsn, read_dsn


def _assert_aedar_server_identity(connection, expected_role):
    identity = connection.execute("""SELECT current_database(),current_user,
        inet_server_addr()::text,inet_server_port()""").fetchone()
    if identity != ("lusk_it_contract", expected_role, "192.168.16.3/32", 5432):
        pytest.fail(f"AEDAR guarded server identity mismatch: {identity!r}")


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
        assert full.json()["value"] == 0 and full.json()["status"] == "measured"
        assert full.json()["content_version"] == "fixture-v1"
        assert [source["version"] for source in full.json()["sources"]] == ["2026", "2025"]
        assert support_only.status_code == 200, support_only.text
        assert value_only.status_code == 200, value_only.text
        assert full.json()["status"] == "measured"
        assert support_only.json()["support_count"] == 0 and "value" not in support_only.json()
        assert value_only.json()["value"] == 0 and "support_count" not in value_only.json()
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






def test_ordered_series_bounded_read_comparison_and_rollback():
    import psycopg
    from fastapi.testclient import TestClient
    from psycopg_pool import ConnectionPool
    from api import main

    publish_dsn, read_dsn = _configuration()
    schema = "it_" + uuid.uuid4().hex[:20]
    scoped_publish = _dsn_with_schema(publish_dsn, schema)
    scoped_read = _dsn_with_schema(read_dsn, schema)
    try:
        reader_role = urlsplit(read_dsn).username
        if not reader_role or not re.fullmatch(r"[A-Za-z0-9_$-]+", reader_role):
            pytest.fail("Read DSN must identify a simple PostgreSQL role name")
        quoted_role = '"' + reader_role.replace('"', '""') + '"'
        with psycopg.connect(scoped_publish, autocommit=True) as publisher:
            clone_schema(publisher, schema)
            publisher.execute(f'GRANT USAGE ON SCHEMA "{schema}" TO {quoted_role}')
            publisher.execute(f'GRANT SELECT ON ALL TABLES IN SCHEMA "{schema}" TO {quoted_role}')
            publisher.execute("INSERT INTO territory_reference(territory_id,territory_type,name,department_id,epci_id,density_class_code,density_class_label) VALUES ('59701','commune','Series focal','22','e1','D1','Dense'),('59702','commune','Series peer','22','e1','D1','Dense'),('59703','commune','Series tie','22','e2','D1','Dense'),('53','region','Series region',NULL,NULL,NULL,NULL)")
            publisher.execute("INSERT INTO source_dataset(source_id,name) VALUES ('series_fixture','Series fixture')")
            publisher.execute("INSERT INTO source_vintage(source_id,vintage_id,version,reference_date,publication_date) VALUES ('series_fixture','v1','2026-01','2025-01-01','2026-02-01')")
            publisher.execute("""INSERT INTO series_descriptor(indicator_id,axis_kind,axis_values,completeness,comparison_point,allowed_levels,label,unit,direction,source_id,vintage_id,descriptor_version)
                VALUES ('fixture_annual','year',ARRAY['2022','2023','2024'],'may_be_missing','2024',ARRAY['commune','region'],'Fixture annual','ha','low','series_fixture','v1','d1')""")
            publisher.execute("""INSERT INTO series_descriptor(indicator_id,axis_kind,axis_values,completeness,comparison_point,allowed_levels,label,unit,direction,source_id,vintage_id,descriptor_version)
                VALUES ('fixture_unranked','year',ARRAY['2024'],'may_be_missing',NULL,ARRAY['commune'],'Unranked series','ha','none','series_fixture','v1','d1')""")
            publisher.execute("""INSERT INTO ordered_series(indicator_id,territory_id,territory_type,axis_value,observation_period,value,status,source_id,vintage_id) VALUES
                ('fixture_annual','59701','commune','2022','2022',0,'measured','series_fixture','v1'),
                ('fixture_annual','59701','commune','2024','2024',2,'measured','series_fixture','v1'),
                ('fixture_annual','59702','commune','2024','2024',1,'measured','series_fixture','v1'),
                ('fixture_annual','59703','commune','2024','2024',2,'measured','series_fixture','v1'),
                ('fixture_annual','53','region','2024','2024',10,'measured','series_fixture','v1')""")
            publisher.execute("""INSERT INTO table_publication(table_name,content_version,row_count)
                VALUES ('territory_reference','territory-series-v1',4)
                ON CONFLICT (table_name) DO UPDATE SET content_version=EXCLUDED.content_version,row_count=EXCLUDED.row_count""")
            publisher.execute("INSERT INTO table_publication(table_name,content_version,row_count,reference_content_version) VALUES ('ordered_series','series-v1',5,'territory-series-v1')")
            publisher.execute("INSERT INTO source_dataset(source_id,name) VALUES ('collection_fixture','Collection fixture')")
            publisher.execute("INSERT INTO source_vintage(source_id,vintage_id,version,reference_date,publication_date) VALUES ('collection_fixture','v1','2026-01','2025-01-01','2026-02-01')")
            with publisher.transaction():
                publisher.execute("INSERT INTO observed_collection_publication(indicator_id,content_version,reference_content_version,row_count) VALUES ('fixture_period','collection-v1','territory-series-v1',1)")
                publisher.execute("INSERT INTO observed_collection_descriptor(indicator_id,theme_id,kind,label,unit,descriptor_version,allowed_levels,direction) VALUES ('fixture_period','test','period_detail','Fixture period','units','d1',ARRAY['commune'],'none')")
                publisher.execute("INSERT INTO observed_collection_category(indicator_id,detail_key,label,ordinal,source_id) VALUES ('fixture_period','detail-a','Detail A',0,'collection_fixture')")
                publisher.execute("INSERT INTO period_detail_observation(indicator_id,territory_id,territory_type,detail_key,observation_period,value,source_id,vintage_id) VALUES ('fixture_period','59701','commune','detail-a','2024',0,'collection_fixture','v1')")
            with publisher.transaction():
                publisher.execute("INSERT INTO series_dataset_publication(dataset_id,content_version,reference_content_version,row_count) VALUES ('owned_fixture','owned-v1','territory-series-v1',4)")
                publisher.execute("""INSERT INTO series_dataset_descriptor(dataset_id,indicator_id,axis_kind,axis_values,
                    completeness,comparison_point,label,unit,direction,allowed_levels,descriptor_version,active_read_route)
                    VALUES ('owned_fixture','fixture_owned','year',ARRAY['2022','2024'],'dense_complete',NULL,
                    'Owned fixture','units','none',ARRAY['commune'],'owned-d1',true)""")
                publisher.execute("""INSERT INTO series_named_reference_descriptor(dataset_id,indicator_id,reference_id,
                    reference_label,reference_role,reference_statistic,required,reference_indicator_id,active_read_route)
                    VALUES ('owned_fixture','fixture_owned','reference-a','Reference A','analytical_reference',
                    'declared baseline',true,'fixture_named_reference',true)""")
                publisher.execute("""INSERT INTO series_provenance_revision(provenance_revision_id,source_id,vintage_id,
                    source_name,dataset_name,source_version,reference_date,publication_date,revision_hash)
                    VALUES ('owned-revision','series_fixture','v1','Series fixture','Fixture dataset','2026-01',
                    '2025-01-01','2026-02-01','owned-hash')""")
                for axis, value in (("2022", 0.0), ("2024", 2.0)):
                    publisher.execute("""INSERT INTO series_dataset_observation(dataset_id,indicator_id,territory_id,
                        territory_type,axis_value,observation_period,value,status) VALUES
                        ('owned_fixture','fixture_owned','59701','commune',%s,%s,%s,'measured')""",
                        (axis, axis, value))
                    publisher.execute("""INSERT INTO series_observation_provenance(dataset_id,indicator_id,territory_id,
                        axis_value,provenance_revision_id) VALUES ('owned_fixture','fixture_owned','59701',%s,'owned-revision')""", (axis,))
                    publisher.execute("""INSERT INTO series_named_reference(dataset_id,indicator_id,reference_id,
                        axis_value,observation_period,value,status) VALUES
                        ('owned_fixture','fixture_owned','reference-a',%s,%s,%s,'measured')""", (axis, axis, value))
                    publisher.execute("""INSERT INTO series_named_reference_provenance(dataset_id,indicator_id,
                        reference_id,axis_value,provenance_revision_id) VALUES
                        ('owned_fixture','fixture_owned','reference-a',%s,'owned-revision')""", (axis,))
            publisher.execute("""INSERT INTO profile_descriptor(indicator_id,label,unit,allowed_levels,completeness,
                descriptor_version,comparison_detail,comparison_sex,comparison_direction,theme_id)
                VALUES ('fixture_profile','Fixture profile','units',ARRAY['commune'],'dense_complete',
                'profile-d1','detail-a','F','low','test')""")
            publisher.execute("""INSERT INTO profile_axis(indicator_id,axis_name,axis_key,label,ordinal) VALUES
                ('fixture_profile','detail','detail-a','Detail A',0),('fixture_profile','detail','detail-b','Detail B',1),
                ('fixture_profile','sex','F','Female',0),('fixture_profile','sex','M','Male',1)""")
            publisher.execute("INSERT INTO profile_descriptor_source VALUES ('fixture_profile','series_fixture')")
            for detail, sex, value in (("detail-a", "F", .2), ("detail-a", "M", .3),
                                       ("detail-b", "F", .4), ("detail-b", "M", .5)):
                publisher.execute("""INSERT INTO profile_observation(indicator_id,territory_id,territory_type,
                    detail_key,sex_key,value,status) VALUES ('fixture_profile','59701','commune',%s,%s,%s,'measured')""",
                    (detail, sex, value))
                publisher.execute("INSERT INTO profile_observation_source VALUES ('fixture_profile','59701',%s,%s,'series_fixture','v1')",
                                  (detail, sex))
            publisher.execute("INSERT INTO table_publication(table_name,content_version,row_count,reference_content_version) VALUES ('declared_profile','profile-fixture-v1',4,'territory-series-v1')")
            publisher.execute("""INSERT INTO series_descriptor(indicator_id,axis_kind,axis_values,completeness,comparison_point,allowed_levels,label,unit,direction,source_id,vintage_id,descriptor_version)
                VALUES ('fixture_sparse','year',ARRAY['2024'],'may_be_missing','2024',ARRAY['commune'],'Fixture sparse','ha','low','series_fixture','v1','d1')""")
            publisher.execute("""INSERT INTO ordered_series(indicator_id,territory_id,territory_type,axis_value,observation_period,value,status,source_id,vintage_id) VALUES
                ('fixture_sparse','59701','commune','2024','2024',4,'measured','series_fixture','v1'),
                ('fixture_sparse','59702','commune','2024','2024',NULL,'missing','series_fixture','v1')""")
            publisher.execute("UPDATE table_publication SET content_version='series-v2',row_count=7 WHERE table_name='ordered_series'")
            with pytest.raises(psycopg.errors.CheckViolation):
                with publisher.transaction():
                    publisher.execute("UPDATE ordered_series SET value=99 WHERE territory_id='59701' AND axis_value='2024'")
                    publisher.execute("UPDATE table_publication SET content_version='partial' WHERE table_name='ordered_series'")
                    publisher.execute("INSERT INTO ordered_series(indicator_id,territory_id,territory_type,axis_value,observation_period,value,status,source_id,vintage_id) VALUES ('fixture_annual','59701','commune','2023','2023',NULL,'measured','series_fixture','v1')")
            assert publisher.execute("SELECT value FROM ordered_series WHERE territory_id='59701' AND axis_value='2024'").fetchone()[0] == 2
            assert publisher.execute("SELECT content_version FROM table_publication WHERE table_name='ordered_series'").fetchone()[0] == 'series-v2'
            for resource_id, shape, version in (
                ("fixture_annual", "owned_series", "series-v2"),
                ("fixture_unranked", "owned_series", "series-v2"),
                ("fixture_sparse", "owned_series", "series-v2"),
                ("fixture_period", "observed_collection", "collection-v1"),
                ("fixture_profile", "declared_profile", "profile-fixture-v1"),
                ("owned_fixture", "owned_series", "owned-v1"),
                ("fixture_owned", "owned_series", "owned-v1"),
                ("fixture_named_reference", "owned_series", "owned-v1"),
            ):
                publish_resource(publisher, resource_id, shape, version,
                                 reference_content_version="territory-series-v1")

        from dataclasses import replace
        from api.tests.resource_catalogue_fixtures import default_resource_catalogue

        pool = ConnectionPool(conninfo=scoped_read, min_size=0, max_size=2, open=True,
                              kwargs={"autocommit": True})
        catalogue = default_resource_catalogue()
        resources = list(catalogue.resources)
        def add_fixture_resource(resource_id, template_id, **changes):
            template = catalogue.resources_by_id[template_id]
            resources.append(replace(template, resource_id=resource_id,
                indicator_id=resource_id, theme_id="test", **changes))
        add_fixture_resource("fixture_annual", "subventions_annuelles")
        add_fixture_resource("fixture_sparse", "subventions_annuelles")
        add_fixture_resource("fixture_owned", "artif_par_habitant")
        add_fixture_resource("fixture_named_reference", "raccordement_reference",
            target_kinds=("named_reference",), target_ids=("reference-a",))
        add_fixture_resource("fixture_profile", "structure_age")
        add_fixture_resource("fixture_period", "subventions_par_domaine")
        test_catalogue = replace(catalogue, resources=tuple(resources))
        previous = main.app.dependency_overrides.get(main.get_repository)
        previous_catalogue = main.app.dependency_overrides.get(main.get_resource_catalogue)
        main.app.dependency_overrides[main.get_repository] = lambda: main.ReadRepository(pool)
        main.app.dependency_overrides[main.get_resource_catalogue] = lambda: test_catalogue

        def fact_item(resource, resource_target=None, fields=None):
            item = {"resource": resource,
                "target": resource_target or {"kind": "territory", "type": "commune", "id": "59701"},
                "intent": {"kind": "facts"}}
            if fields is not None:
                item["fields"] = fields
            return item
        def comparison_item(resource, members=None):
            intent = ({"kind": "fixed_comparison", "context": "default"} if members is None else
                {"kind": "selected_comparison", "members": members})
            return {"resource": resource,
                "target": {"kind": "territory", "type": "commune", "id": "59701"},
                "intent": intent}
        try:
            with TestClient(main.app) as client:
                annual = client.post("/api/resources/read", json=fact_item("fixture_annual"))
                annual_value = client.post("/api/resources/read", json=fact_item("fixture_annual", fields=["value"]))
                profile = client.post("/api/resources/read", json=fact_item("fixture_profile"))
                collection = client.post("/api/resources/read", json=fact_item("fixture_period"))
                owned = client.post("/api/resources/read", json=fact_item("fixture_owned"))
                reference = client.post("/api/resources/read", json=fact_item("fixture_named_reference",
                    {"kind": "named_reference", "id": "reference-a"}, fields=["value"]))
                compared = client.post("/api/resources/read", json=comparison_item("fixture_annual", [
                    {"type": "commune", "id": "59702"}, {"type": "commune", "id": "59703"}]))
                sparse = client.post("/api/resources/read", json=comparison_item("fixture_sparse"))
                combined = client.post("/api/resources/read-batch", json={"items": [
                    {"id": "annual", **fact_item("fixture_annual")},
                    {"id": "profile", **fact_item("fixture_profile")},
                    {"id": "owned", **fact_item("fixture_owned")}]})
                retired_series = client.get("/api/territories/commune/59701/series/fixture_annual")
                retired_owned = client.get("/api/series-datasets/owned_fixture/territories/commune/59701/fixture_owned")
            assert annual.status_code == annual_value.status_code == 200, (annual.text, annual_value.text)
            series_data = annual.json()
            assert [point["axis"] for point in series_data["points"]] == ["2022", "2023", "2024"]
            assert series_data["points"][0]["value"] == 0
            assert series_data["points"][1]["status"] == "missing"
            assert [point["value"] for point in annual_value.json()["points"]] == [
                point["value"] for point in series_data["points"]]
            assert [point["status"] for point in annual_value.json()["points"]] == [
                point["status"] for point in series_data["points"]]
            assert series_data["publication_id"] == "series-v2"
            assert profile.status_code == 200, profile.text
            assert [cell["value"] for cell in profile.json()["observations"]] == [.2, .3, .4, .5]
            assert collection.status_code == 200, collection.text
            assert collection.json()["entries"][0]["value"] == 0
            assert owned.status_code == 200, owned.text
            assert [point["axis"] for point in owned.json()["points"]] == ["2022", "2024"]
            assert all(point["provenance"] for point in owned.json()["points"])
            assert reference.status_code == 200, reference.text
            assert [point["value"] for point in reference.json()["points"]] == [0, 2]
            assert compared.status_code == 200, compared.text
            assert compared.json()["result"]["median"] == 1.5
            assert sparse.status_code == 200, sparse.text
            assert sparse.json()["result"]["status"] == "unavailable"
            assert combined.status_code == 200, combined.text
            combined_data = {entry["id"]: entry["data"] for entry in combined.json()["results"]}
            assert combined_data["annual"] == annual.json()
            assert combined_data["profile"] == profile.json()
            assert combined_data["owned"] == owned.json()
            assert retired_series.status_code == retired_owned.status_code == 404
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
    finally:
        if not retain_schema():
            with psycopg.connect(publish_dsn, autocommit=True) as connection:
                connection.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')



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
                assert old["points"][2]["value"] == 2
                assert old["points"][2]["source_version"] == "2026-01"

                # A new request must see the next committed snapshot, proving
                # the paused response was consistently old, not stale forever.
                current = client.post("/api/resources/read", json=request)
                assert current.status_code == 200, current.text
                new = current.json()
                assert new["publication_id"] == "series-snapshot-v2"
                assert new["descriptor_version"] == "descriptor-v2"
                assert new["points"][2]["value"] == 9
                assert new["points"][2]["source_version"] == "2026-02"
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




