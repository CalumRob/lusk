"""Guarded proof: the Cellule store serves `densite` exactly like its legacy tables,
and the explicit return (`--to-legacy`, #1241) answers byte-identically.

One disposable schema holds ONE Artefact de ressource published through the
pipeline's own `apply`:
``prepare`` puts it on the scalar shape's tables, ``--to-cellules`` moves it into
the generic Cellule store, ``--to-legacy`` returns it to its shape's tables at the
SAME version. ``resource_publication.storage`` selects which store the API reads,
and every intent and level the read-only sweep uses must answer byte-identically
from both — before and after the round trip. That is the switch-over statement
set of #1217/ADR-0050, minus the rehearsal database.

The publication is done by the pipeline's own code, never by SQL written here:
``pipeline/scripts/cellule-store-guarded-postgres.R`` builds the artefact and
calls `apply_publication()` for one step per invocation.
"""

from __future__ import annotations

import os
import subprocess
import uuid
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

import pytest

pytestmark = pytest.mark.integration

ROOT = Path(__file__).resolve().parents[3]
SCHEMA_SQL = ROOT / "api" / "schema.sql"
FIXTURE_SCRIPT = ROOT / "pipeline" / "scripts" / "cellule-store-guarded-postgres.R"
REFERENCE_VERSION = "reference-v1"
# The Cellule store's own tables (pipeline/R/cellules_ressource.R: CELLULE_TABLES).
# A return must leave none of the resource's rows in any of them.
CELLULE_TABLES = (
    "cellule_comparison_source", "cellule_comparison_territory",
    "cellule_comparison_group", "cellule_fact_source", "cellule_fact",
    "cellule_dimension", "cellule_resource_descriptor",
)
# The bounded reference the pipeline fixture computes the artefact's comparison
# on (pipeline/tests/testthat/helper-artefacts-ressource.R:
# artefacts_fixture_reference). A transport fixture, not a domain literal.
REFERENCE_ROWS = (
    ("c1", "commune", "e1", "A"), ("c2", "commune", "e1", "A"),
    ("c3", "commune", "e2", "B"), ("c4", "commune", None, "A"),
    ("c5", "commune", "e2", "B"), ("e1", "epci", None, None),
    ("e2", "epci", None, None), ("d1", "departement", None, None),
    ("d2", "departement", None, None), ("r1", "region", None, None),
)
LEVEL_TARGETS = (("commune", "c1"), ("epci", "e1"), ("departement", "d1"),
                 ("region", "r1"))
LEVEL_MEMBERS = {
    "commune": [("commune", f"c{index}") for index in range(1, 6)],
    "epci": [("epci", "e1"), ("epci", "e2")],
    "departement": [("departement", "d1"), ("departement", "d2")],
    "region": [("region", "r1")],
}


def _guarded_configuration():
    required = ("LUSK_TEST_PUBLISH_DSN", "LUSK_TEST_READ_DSN",
                "LUSK_TEST_DATABASE_NAME", "LUSK_TEST_DATABASE_PREFIX")
    if not all(os.getenv(name) for name in required):
        pytest.skip("requires explicitly guarded private PostgreSQL test configuration")
    if os.environ["LUSK_TEST_DATABASE_PREFIX"] != "lusk_it_":
        pytest.skip("guarded configuration must target a lusk_it_ database")
    return {name: os.environ[name] for name in required}


def _scoped(dsn, schema):
    parsed = urlsplit(dsn)
    query = parse_qs(parsed.query)
    query["options"] = [f"-csearch_path={schema}"]
    return urlunsplit((parsed.scheme, parsed.netloc, parsed.path,
                       urlencode(query, doseq=True), parsed.fragment))


def _r_environment(publish_dsn):
    parsed = urlsplit(publish_dsn)
    environment = dict(os.environ)
    environment.update({
        "LUSK_PROFILE_TEST_HOST": parsed.hostname or "",
        "LUSK_PROFILE_TEST_PORT": str(parsed.port or 5432),
        "LUSK_PROFILE_TEST_DATABASE": os.environ["LUSK_TEST_DATABASE_NAME"],
        "LUSK_PROFILE_TEST_USER": parsed.username or "",
    })
    return environment


def _run_fixture(fixture, step):
    """Run ONE `apply` step of the pipeline fixture; return its published version."""
    completed = subprocess.run(
        ["Rscript", str(FIXTURE_SCRIPT), fixture.schema, str(fixture.artefacts), step],
        cwd=ROOT / "pipeline",
        env=_r_environment(fixture.config["LUSK_TEST_PUBLISH_DSN"]),
        capture_output=True, text=True)
    assert completed.returncode == 0, completed.stdout + completed.stderr
    lines = [line.strip() for line in completed.stdout.splitlines() if line.strip()]
    assert lines, completed.stdout
    version = lines[-1]
    # Every step publishes the SAME artefact: a store decision is not a republication.
    if fixture.version is not None:
        assert version == fixture.version, completed.stdout
    return version


class _Pool:
    """A read pool whose every connection is scoped to the guarded schema."""

    def __init__(self, dsn, schema, checked):
        self._dsn = dsn
        self._schema = schema
        self._checked = checked

    def connection(self):
        pool = self

        class _Connection:
            def __enter__(self):
                self.connection = pool._checked["connect"](_scoped(pool._dsn, pool._schema))
                pool._checked["connections"].append(self.connection)
                return self.connection

            def __exit__(self, *_exc):
                self.connection.close()

        return _Connection()


@contextmanager
def cellule_store_fixture():
    config = _guarded_configuration()
    psycopg = pytest.importorskip("psycopg")
    from fastapi.testclient import TestClient
    from api import main
    from api.repository import ReadRepository

    schema = "it_cellule_" + uuid.uuid4().hex[:20]
    artefacts = Path(os.environ.get("TEMP", "/tmp")) / f"cellule-artefacts-{schema}"
    publisher = psycopg.connect(config["LUSK_TEST_PUBLISH_DSN"], autocommit=True)
    created = False
    previous = main.app.dependency_overrides.get(main.get_repository)
    checked = {"connections": [], "connect": psycopg.connect}
    try:
        identity = publisher.execute("SELECT current_database(),current_user").fetchone()
        assert identity[0] == config["LUSK_TEST_DATABASE_NAME"]
        publisher.execute(f'CREATE SCHEMA "{schema}"')
        created = True
        publisher.execute(f'SET search_path TO "{schema}"')
        publisher.execute(SCHEMA_SQL.read_text(encoding="utf-8"))
        for territory_id, territory_type, epci_id, density in REFERENCE_ROWS:
            publisher.execute(
                """INSERT INTO territory_reference(territory_id,territory_type,name,
                    department_id,epci_id,density_class_code,density_class_label)
                    VALUES (%s,%s,%s,%s,%s,%s,%s)""",
                (territory_id, territory_type, territory_id, "29", epci_id, density, density))
        publisher.execute(
            """INSERT INTO table_publication(table_name,content_version,row_count,
                reference_content_version) VALUES('territory_reference',%s,%s,%s)""",
            (REFERENCE_VERSION, len(REFERENCE_ROWS), REFERENCE_VERSION))

        fixture = SimpleNamespace(publisher=publisher, client=None, version=None,
                                 checked=checked, schema=schema, artefacts=artefacts,
                                 config=config)
        fixture.version = _run_fixture(fixture, "prepare")

        reader_role = urlsplit(config["LUSK_TEST_READ_DSN"]).username
        publisher.execute(f'GRANT USAGE ON SCHEMA "{schema}" TO "{reader_role}"')
        publisher.execute(
            f'GRANT SELECT ON ALL TABLES IN SCHEMA "{schema}" TO "{reader_role}"')

        main.app.dependency_overrides[main.get_repository] = lambda: ReadRepository(
            _Pool(config["LUSK_TEST_READ_DSN"], schema, checked))
        main.pool.cache_clear()
        fixture.client = TestClient(main.app)
        yield fixture
    finally:
        main.app.dependency_overrides.pop(main.get_repository, None)
        if previous is not None:
            main.app.dependency_overrides[main.get_repository] = previous
        main.pool.cache_clear()
        if created:
            if publisher.info.transaction_status != psycopg.pq.TransactionStatus.IDLE:
                publisher.rollback()
            publisher.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
        publisher.close()
        if artefacts.exists():
            for path in sorted(artefacts.rglob("*"), reverse=True):
                if path.is_file():
                    path.unlink()
                else:
                    path.rmdir()
            artefacts.rmdir()


def _target(level, territory_id):
    return {"kind": "territory", "type": level, "id": territory_id}


def _item(level, intent, **extra):
    territory_id = dict(LEVEL_TARGETS)[level]
    item = {"resource": "densite", "target": _target(level, territory_id),
            "intent": {"kind": intent}}
    if intent == "fixed_comparison":
        item["intent"]["context"] = "default"
    if intent == "selected_comparison":
        item["intent"]["members"] = [
            {"type": member_type, "id": member_id}
            for member_type, member_id in LEVEL_MEMBERS[level]]
    item.update(extra)
    return item


def _sweep_requests():
    """Every intent and level the read-only sweep uses for a scalar resource."""
    requests = []
    for level, _territory in LEVEL_TARGETS:
        requests.append((f"facts-{level}", _item(level, "facts")))
        requests.append((f"facts-value-{level}",
                         _item(level, "facts", fields=["value"])))
        requests.append((f"facts-value-status-{level}",
                         _item(level, "facts", fields=["value", "status"])))
        requests.append((f"fixed-{level}", _item(level, "fixed_comparison")))
        requests.append((f"selected-{level}", _item(level, "selected_comparison")))
    # The status the store must carry through unchanged: an explicit absence.
    requests.append(("facts-not-available",
                     {"resource": "densite",
                      "target": _target("commune", "c5"),
                      "intent": {"kind": "facts"}}))
    # The app also reads a scalar as a TERRITORY COHORT (maps, lists, the fiche's
    # population views): every level, and the two bounded filters the API accepts.
    for level, _territory in LEVEL_TARGETS:
        requests.append((f"cohort-{level}", _cohort_item(level)))
    requests.append(("cohort-commune-departement", _cohort_item("commune", department_id="29")))
    requests.append(("cohort-commune-epci", _cohort_item("commune", epci_id="e1")))
    return requests


def _cohort_item(level, **scope):
    target = {"kind": "territory_cohort", "type": level, **scope}
    return {"resource": "densite", "target": target, "intent": {"kind": "facts"}}


def _read_answers(client):
    """Ask every sweep request once, through whatever store the registry names."""
    answers = {}
    for label, payload in _sweep_requests():
        response = client.post("/api/resources/read", json=payload)
        answers[label] = (response.status_code, response.json())
    batch = client.post("/api/resources/read-batch", json={"items": [
        *(_item(level, "facts") for level, _t in LEVEL_TARGETS),
        _cohort_item("commune")]})
    answers["batch-facts"] = (batch.status_code, batch.json())
    catalogue = client.get("/api/resources")
    answers["catalogue"] = (catalogue.status_code, catalogue.json())
    return answers


def _read_both_stores(client, publisher):
    """Ask every request once from the Cellule store and once from the legacy one."""
    answers = {"cellule": {}, "legacy": {}}
    for store in ("cellule", "legacy"):
        publisher.execute(
            "UPDATE resource_publication SET storage=%s WHERE resource_id='densite'",
            (store,))
        answers[store] = _read_answers(client)
    return answers


def test_cellule_store_serves_densite_exactly_like_the_legacy_tables():
    with cellule_store_fixture() as fixture:
        # The switch-over: the same artefact is now in both stores.
        _run_fixture(fixture, "to-cellules")
        answers = _read_both_stores(fixture.client, fixture.publisher)
        assert answers["cellule"], "no request was answered"
        for label in answers["cellule"]:
            assert answers["cellule"][label] == answers["legacy"][label], label
        # A real answer, not two identical failures: the focal facts and the
        # fixed comparison are served from the Cellule store.
        status, body = answers["cellule"]["facts-commune"]
        assert status == 200, body
        assert body["content_version"] == fixture.version
        assert body["result"][0]["value"] == 10
        status, body = answers["cellule"]["fixed-commune"]
        assert status == 200, body
        assert body["result"]["status"] == "available"
        assert body["result"]["rank"] >= 1
        assert body["result"]["comparison_sources"]
        # The explicit absence travels as a status, never as a zero.
        status, body = answers["cellule"]["facts-not-available"]
        assert status == 200, body
        assert body["result"][0]["status"] == "not_available"
        assert body["result"][0]["value"] is None
        # A territory-cohort read is served from the Cellule store too, and its
        # bounded filters still narrow the members.
        status, body = answers["cellule"]["cohort-commune"]
        assert status == 200, body
        assert body["content_version"] == fixture.version
        assert body["cohort"]["member_count"] == 5
        assert len(body["result"]) == 5
        status, body = answers["cellule"]["cohort-commune-epci"]
        assert status == 200, body
        assert [row["territory"]["id"] for row in body["result"]] == ["c1", "c2"]
        status, body = answers["cellule"]["cohort-departement"]
        assert status == 200, body
        assert len(body["result"]) == 2
        # Every read went through the schema-scoped read pool.
        assert fixture.checked["connections"]


def test_cellule_store_is_selected_by_the_registry():
    with cellule_store_fixture() as fixture:
        _run_fixture(fixture, "to-cellules")
        fixture.publisher.execute(
            "UPDATE resource_publication SET storage='legacy' WHERE resource_id='densite'")
        legacy = fixture.client.post("/api/resources/read", json=_item("commune", "facts"))
        fixture.publisher.execute(
            "UPDATE resource_publication SET storage='cellule' WHERE resource_id='densite'")
        cellule = fixture.client.post("/api/resources/read", json=_item("commune", "facts"))
        assert legacy.status_code == cellule.status_code == 200
        assert legacy.json() == cellule.json()


def test_the_round_trip_to_legacy_answers_byte_identically():
    """`--to-cellules` then `--to-legacy` (#1241): the same artefact, the same
    version, the same facts — and not one Cellule left behind."""
    with cellule_store_fixture() as fixture:
        # 1. The reference state: densite served by its shape's tables.
        avant = _read_answers(fixture.client)
        status, body = avant["facts-commune"]
        assert status == 200, body
        assert body["result"][0]["value"] == 10
        assert body["content_version"] == fixture.version

        # 2. The explicit switch-over.
        _run_fixture(fixture, "to-cellules")
        cellule = _read_answers(fixture.client)
        assert cellule, "no request was answered"
        for label in avant:
            assert cellule[label] == avant[label], label

        # Make the abandoned shape rows observably NOT the artefact's facts, so
        # the return must rewrite them: a mere pointer flip, or a silent no-op,
        # fails the byte comparison below. (They are not served while the
        # registry names the Cellule store.)
        fixture.publisher.execute(
            "UPDATE scalar_observation SET value=-1 "
            "WHERE indicator_id='densite' AND status='measured'")
        fixture.publisher.execute(
            "DELETE FROM scalar_comparison_group WHERE indicator_id='densite'")

        # 3. The explicit return.
        _run_fixture(fixture, "to-legacy")
        registre = fixture.publisher.execute(
            "SELECT storage,content_version FROM resource_publication "
            "WHERE resource_id='densite'").fetchone()
        assert registre[0] == "legacy"
        assert registre[1] == fixture.version
        # The Cellule store holds NOTHING of densite.
        for table in CELLULE_TABLES:
            reste = fixture.publisher.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
            assert reste == 0, table
        # And the shape's tables hold the artefact's own facts again.
        row = fixture.publisher.execute(
            "SELECT value FROM scalar_observation "
            "WHERE indicator_id='densite' AND territory_id='c1'").fetchone()
        assert row == (10.0,)

        # Every request answers byte-identically to the state before the switch.
        apres = _read_answers(fixture.client)
        assert apres, "no request was answered"
        for label in avant:
            assert apres[label] == avant[label], label
