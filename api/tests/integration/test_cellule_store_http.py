"""Guarded proof: the Cellule store serves a resource exactly like its legacy tables,
and the explicit return (`--to-legacy`, #1241) answers byte-identically.

One disposable schema holds THREE Artefacts de ressource published through the
pipeline's own `apply`: a scalar nobody reads (`densite`), a scalar a declared
profile compares through (`part_passoires`) and that profile (`distribution_dpe`),
which stays on its shape's tables while its dependency moves (#1222).
``prepare`` puts them on their shapes' tables, ``--to-cellules`` moves the two
scalars into the generic Cellule store, ``--to-legacy`` returns them to their
tables at the SAME version. ``resource_publication.storage`` selects which store
the API reads, and every intent and level the read-only sweep uses must answer
byte-identically from both — before and after the round trip, and with the
abandoned shape rows made stale. That is the switch-over statement set of
#1217/#1222/ADR-0050, minus the rehearsal database.

Retired (proofs about past states, no longer run): migration 051's guarded
050->051 conversion proof `test_migration_051_converts_a_050_schema_to_identical_answers`
and its `_downgrade_store_to_050` rehearsal fixture; 051 is applied live.

The publication is done by the pipeline's own code, never by SQL written here:
``pipeline/scripts/cellule-store-guarded-postgres.R`` builds the artefacts and
calls `apply_publication()` for one step per invocation.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import uuid
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

import pytest

from api.tests.integration.schema_template import clone_schema

pytestmark = pytest.mark.integration

ROOT = Path(__file__).resolve().parents[3]
FIXTURE_SCRIPT = ROOT / "pipeline" / "scripts" / "cellule-store-guarded-postgres.R"
REFERENCE_VERSION = "reference-v1"
# The Cellule store's own tables (pipeline/R/cellules_ressource.R: CELLULE_TABLES).
# A return must leave none of the resource's rows in any of them.
CELLULE_TABLES = (
    "cellule_comparison_source", "cellule_comparison_territory",
    "cellule_comparison_group", "cellule_bloc_source", "cellule_bloc",
    "cellule_resource_descriptor",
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
    command = ["Rscript", str(FIXTURE_SCRIPT), fixture.schema,
               str(fixture.artefacts), step]
    if fixture.cellules is not None:
        command.append(fixture.cellules)
    completed = subprocess.run(
        command,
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
def cellule_store_fixture(*, include_aedar=False, cellules=None):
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
        created = True
        clone_schema(publisher, schema)
        littoral = {"c1": ("C", "Mer"), "c2": ("C", "Estuaire"),
                    "c3": ("NC", None), "c4": ("C", "Mer"), "c5": ("NC", None)}
        department_ids = {"c1": "d1", "c2": "d1", "c3": "d2", "c4": "d1", "c5": "d2",
                          "e1": "d1", "e2": "d2", "d1": "d1", "d2": "d2", "r1": "29"}
        for territory_id, territory_type, epci_id, density in REFERENCE_ROWS:
            code, classement = littoral.get(territory_id, (None, None))
            publisher.execute(
                """INSERT INTO territory_reference(territory_id,territory_type,name,
                    department_id,epci_id,density_class_code,density_class_label,
                    littoral_code,littoral_classement_source)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (territory_id, territory_type, territory_id, department_ids[territory_id],
                 epci_id, density, density, code, classement))
        publisher.execute(
            """INSERT INTO table_publication(table_name,content_version,row_count,
                reference_content_version) VALUES('territory_reference',%s,%s,%s)""",
            (REFERENCE_VERSION, len(REFERENCE_ROWS), REFERENCE_VERSION))

        if cellules is None:
            cellules = "aedar" if include_aedar else None
        fixture = SimpleNamespace(publisher=publisher, client=None, version=None,
                                 checked=checked, schema=schema, artefacts=artefacts,
                                 config=config,
                                 cellules=cellules)
        fixture.version = _run_fixture(fixture, "prepare")

        reader_role = urlsplit(config["LUSK_TEST_READ_DSN"]).username
        publisher.execute(f'GRANT USAGE ON SCHEMA "{schema}" TO "{reader_role}"')
        publisher.execute(
            f'GRANT SELECT ON ALL TABLES IN SCHEMA "{schema}" TO "{reader_role}"')

        main.app.dependency_overrides[main.get_repository] = lambda: ReadRepository(
            _Pool(config["LUSK_TEST_READ_DSN"], schema, checked))
        # catalogue is DB-built from this schema (same path as production).
        from api.resource_catalogue import default_resource_grammar
        main.app.dependency_overrides[main.get_resource_catalogue] = lambda: ReadRepository(
            _Pool(config["LUSK_TEST_READ_DSN"], schema, checked)).resource_catalogue(
                default_resource_grammar())
        main.pool.cache_clear()
        fixture.client = TestClient(main.app)
        yield fixture
    finally:
        main.app.dependency_overrides.pop(main.get_repository, None)
        main.app.dependency_overrides.pop(main.get_resource_catalogue, None)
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


def _without_declared_rule(answer):
    """One store's answer with the resource's declared R?gle d'absence removed.

    The Cellule store carries the resource's own declaration (`absence_rule`, the
    `cellule_resource_descriptor` column); the shape's legacy tables have no column
    to declare one, so they emit none (#1229 S2: the store is the only producer).
    That declaration is the one documented difference between the two answers;
    every fact and every other descriptor field must still be identical.
    """
    status, body = answer
    if not isinstance(body, dict):
        return answer
    if isinstance(body.get("descriptor"), dict) and "absence_rule" in body["descriptor"]:
        descriptor = {key: value for key, value in body["descriptor"].items()
                      if key != "absence_rule"}
        body = {**body, "descriptor": descriptor}
    # Collection payloads carry the declared rule at top level (not nested in
    # a descriptor object); this is the only other place it appears.
    if "absence_rule" in body:
        body = {key: value for key, value in body.items() if key != "absence_rule"}
    return status, body


def _without_version_tokens(answer):
    """``_without_declared_rule`` plus the ``content_version`` key, at any depth.

    Owner decision (#1225): the version token changes at the switch (Cellule serves
    the registry's ``content_version``, legacy serves ``observed_collection_publication``'s).
    Only that key is excluded - ``reference_content_version`` and every fact stay
    compared; both tokens are asserted explicitly by the parity test.
    """
    def strip(node):
        if isinstance(node, dict):
            return {key: strip(value) for key, value in node.items() if key != "content_version"}
        if isinstance(node, list):
            return [strip(item) for item in node]
        return node
    status, body = _without_declared_rule(answer)
    return status, strip(body)


def _declared_rule(answer):
    _status, body = answer
    if not isinstance(body, dict):
        return None
    descriptor = body.get("descriptor")
    if isinstance(descriptor, dict) and "absence_rule" in descriptor:
        return descriptor.get("absence_rule")
    return body.get("absence_rule")


def test_cellule_store_serves_densite_exactly_like_the_legacy_tables():
    with cellule_store_fixture() as fixture:
        # The switch-over: the same artefact is now in both stores.
        _run_fixture(fixture, "to-cellules")
        answers = _read_both_stores(fixture.client, fixture.publisher)
        assert answers["cellule"], "no request was answered"
        for label in answers["cellule"]:
            assert (_without_declared_rule(answers["cellule"][label])
                    == _without_declared_rule(answers["legacy"][label])), label
            assert _declared_rule(answers["legacy"][label]) is None, label
        # A real answer, not two identical failures: the focal facts and the
        # fixed comparison are served from the Cellule store.
        status, body = answers["cellule"]["facts-commune"]
        assert status == 200, body
        assert body["content_version"] == fixture.version
        assert body["result"][0]["value"] == 10
        # The resource's own Règle d'absence travels with the store's descriptor.
        assert body["descriptor"]["absence_rule"] == "missing"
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


PROFILE = "distribution_dpe"
DEPENDENCY = "part_passoires"


def _profile_item(kind):
    item = {"resource": PROFILE, "target": _target("commune", "c1"),
            "intent": {"kind": kind}}
    if kind == "fixed_comparison":
        item["intent"]["context"] = "default"
    if kind == "selected_comparison":
        # A member list that is NOT a published fixed group, so the dynamic
        # comparison path reads the dependency's own facts and provenance.
        item["intent"]["members"] = [
            {"type": "commune", "id": member} for member in ("c1", "c2", "c3")]
    return item


def _profile_requests():
    """Every intent that reads the declared profile's scalar dependency (#1222)."""
    return [("facts", _profile_item("facts")),
            ("fixed", _profile_item("fixed_comparison")),
            ("selected", _profile_item("selected_comparison"))]


def _ask(client, requests):
    answers = {}
    for label, payload in requests:
        response = client.post("/api/resources/read", json=payload)
        answers[label] = (response.status_code, response.json())
    return answers


def test_a_profile_dependency_moved_to_the_store_answers_identically():
    """#1222: the profile reads its declared scalar dependency through the
    registry's store, so switching that scalar cannot make it read the rows the
    switch-over left behind."""
    with cellule_store_fixture() as fixture:
        requests = _profile_requests()
        avant = _ask(fixture.client, requests)
        # Real answers, before any switch: the profile's own cells, its published
        # comparison and its dynamic comparison over the engine's own facts.
        for label in avant:
            assert avant[label][0] == 200, (label, avant[label][1])
        assert [row["value"] for row in avant["facts"][1]["result"]] == [1.0, 2.0]
        selected = avant["selected"][1]["result"]
        assert (selected["status"], selected["eligible_count"], selected["median"],
                selected["rank"]) == ("available", 3, 0.8, 1)
        assert [source["source_id"] for source in selected["comparison_sources"]] == [
            "src_part_passoires"]

        # 2. The switch-over: only the scalar moves; its dependent profile stays.
        _run_fixture(fixture, "to-cellules")
        registre = dict(fixture.publisher.execute(
            "SELECT resource_id,storage FROM resource_publication "
            "WHERE resource_id IN ('part_passoires','distribution_dpe')").fetchall())
        assert registre == {DEPENDENCY: "cellule", PROFILE: "legacy"}
        assert fixture.publisher.execute(
            "SELECT count(*) FROM cellule_bloc WHERE resource_id='part_passoires'"
        ).fetchone()[0] == 10
        cellule = _ask(fixture.client, requests)
        for label in avant:
            assert (_without_declared_rule(cellule[label])
                    == _without_declared_rule(avant[label])), label
        # The moved scalar's store declares its Règle d'absence; the profile that
        # stays on its legacy table declares none (the one documented difference,
        # stated as in the other cases rather than stripped silently).
        assert fixture.publisher.execute(
            "SELECT DISTINCT absence_rule FROM cellule_resource_descriptor "
            "WHERE resource_id='part_passoires'").fetchall() == [("missing",)]
        assert all(_declared_rule(cellule[label]) is None for label in cellule)

        # 3. Make the abandoned legacy rows observably NOT the artefact's facts:
        # a reader that still goes to them cannot answer these requests. The
        # extra vintage is a second provenance row the Cellule store does not have.
        fixture.publisher.execute(
            "UPDATE scalar_observation SET value=-1 "
            "WHERE indicator_id='part_passoires' AND status='measured'")
        fixture.publisher.execute(
            """UPDATE scalar_descriptor SET unit='stale-unit',direction='low',
               comparison_facet='stale-facet' WHERE indicator_id='part_passoires'""")
        fixture.publisher.execute(
            """INSERT INTO source_vintage(source_id,vintage_id,version)
               VALUES('src_part_passoires','stale-vintage','stale-vintage')""")
        fixture.publisher.execute(
            """INSERT INTO scalar_observation_source(indicator_id,territory_id,source_id,
               vintage_id) VALUES('part_passoires','c1','src_part_passoires','stale-vintage')""")
        stale = _ask(fixture.client, requests)
        for label in avant:
            assert stale[label] == avant[label], label

        # 4. The explicit return rewrites those rows: the same answers again.
        _run_fixture(fixture, "to-legacy")
        assert fixture.publisher.execute(
            "SELECT value FROM scalar_observation WHERE indicator_id='part_passoires' "
            "AND territory_id='c1'").fetchone() == (0.9,)
        assert fixture.publisher.execute(
            "SELECT count(*) FROM cellule_bloc WHERE resource_id='part_passoires'"
        ).fetchone()[0] == 0
        apres = _ask(fixture.client, requests)
        for label in avant:
            assert apres[label] == avant[label], label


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
        assert (_without_declared_rule((200, legacy.json()))
                == _without_declared_rule((200, cellule.json())))
        assert cellule.json()["descriptor"]["absence_rule"] == "missing"
        assert "absence_rule" not in legacy.json()["descriptor"]


def test_the_round_trip_to_legacy_answers_identically_apart_from_the_declared_rule():
    """`--to-cellules` then `--to-legacy` (#1241): the same artefact, the same
    version, the same facts — and not one Cellule left behind.

    Each answer is compared with the declared `descriptor.absence_rule` removed:
    the Cellule store declares it through `cellule_resource_descriptor`, and the
    shape's legacy tables have no column to (the rule is asserted separately where
    the comparison is first stated). Every other field is compared unchanged.
    """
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
            assert (_without_declared_rule(cellule[label])
                    == _without_declared_rule(avant[label])), label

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

def _diff(a, b, path=""):
    """First structural/value difference between two JSON answers, or None."""
    if type(a) is not type(b):
        return f"{path}: {type(a).__name__} != {type(b).__name__}"
    if isinstance(a, dict):
        if set(a) != set(b):
            return f"{path}: keys differ by {sorted(set(a) ^ set(b))}"
        for key in a:
            found = _diff(a[key], b[key], f"{path}.{key}")
            if found:
                return found
        return None
    if isinstance(a, (list, tuple)):
        if len(a) != len(b):
            return f"{path}: length {len(a)} != {len(b)}"
        for index, (left, right) in enumerate(zip(a, b)):
            found = _diff(left, right, f"{path}[{index}]")
            if found:
                return found
        return None
    return None if a == b else f"{path}: {a!r} != {b!r}"


AEDAR_AGGREGATE = "aedar_territorial_aggregate"
AEDAR_SUMMARY = "aedar_territory_summary"
AEDAR_RESOURCES = {AEDAR_AGGREGATE, AEDAR_SUMMARY}


def _aedar_targets():
    """The four sweep levels, with a C and an NC focal commune."""
    return {
        "commune:C": {"kind": "territory", "type": "commune", "id": "c1",
                      "name": "Commune c1", "selection": "littoral:C",
                      "search_id": "id:c1", "classification_evidence": {}},
        "commune:NC": {"kind": "territory", "type": "commune", "id": "c3",
                       "name": "Commune c3", "selection": "littoral:NC",
                       "search_id": "id:c3", "classification_evidence": {}},
        "epci": {"kind": "territory", "type": "epci", "id": "e1",
                 "name": "EPCI e1", "selection": "first_api_search_candidate",
                 "search_id": "id:e1"},
        "departement": {"kind": "territory", "type": "departement", "id": "d1",
                        "name": "Departement d1",
                        "selection": "first_api_search_candidate",
                        "search_id": "id:d1"},
        "region": {"kind": "territory", "type": "region", "id": "r1",
                   "name": "Region r1", "selection": "first_api_search_candidate",
                   "search_id": "id:r1"},
    }


def _aedar_plan(client):
    """The sweep planner's own read plan for both AEDAR resources.

    Deriving the plan from `api/scripts/http_sweep.py` (rather than a hand list)
    keeps this proof tied to what the sweep actually issues: every advertised
    level, intent and context, the C and NC focal communes, and the planner's
    multi-member selections. Each planned fixed comparison is also expanded to
    every context the API advertises for its level, so no fixed context escapes
    the proof while the planner still supplies targets, coordinates and members.
    """
    from api.scripts.http_sweep import _coordinates, _item, _members, _plan_reads
    discovery = client.get("/api/resources")
    assert discovery.status_code == 200, discovery.text
    resources = [resource for resource in discovery.json()["resources"]
                 if resource["resource_id"] in AEDAR_RESOURCES]
    assert {resource["resource_id"] for resource in resources} == AEDAR_RESOURCES
    by_id = {resource["resource_id"]: resource for resource in resources}
    candidates = [{"type": territory_type, "id": territory_id,
                   "name": territory_id, "search_id": f"id:{territory_id}"}
                  for territory_id, territory_type, _epci, _density in REFERENCE_ROWS]
    targets = _aedar_targets()
    plan = _plan_reads(resources, candidates, targets)
    assert plan, "the sweep planner produced no AEDAR read"
    # Discovery advertises fixed/facts for AEDAR, while the reader also serves
    # the sweep's selected_comparison intent. Issue it for every level through
    # the sweep's own item/member builders so the proof covers all three intents.
    for resource in resources:
        if "selected_comparison" in resource["intents"]:
            continue
        for level in resource["allowed_levels"]:
            focals = ([targets["commune:C"], targets["commune:NC"]]
                      if level == "commune" else [targets[level]])
            for target in focals:
                item = _item(
                    resource, target, {"kind": "selected_comparison"},
                    f"selected-{resource['resource_id']}-{level}-{target['id']}",
                    level=level, members=_members(target, candidates))
                item["coordinates"] = _coordinates(resource)
                plan.append(item)
    expanded = []
    for item in plan:
        expanded.append(item)
        if item["intent"]["kind"] != "fixed_comparison":
            continue
        resource = by_id[item["resource"]]
        by_level = resource.get("context_values_by_level") or {}
        contexts = by_level.get(item["target"]["type"]) or []
        for context in contexts:
            if context == item["intent"]["context"]:
                continue
            expanded.append({**item, "id": f'{item["id"]}-{context}',
                             "intent": {**item["intent"], "context": context}})
    return [(item["id"], {key: value for key, value in item.items()
                          if key not in {"id", "level"}})
            for item in expanded]


def _assert_aedar_plan_covers_sweep(client, plan):
    """The plan really covers every advertised level, context and intent."""
    discovery = client.get("/api/resources").json()["resources"]
    resources = [resource for resource in discovery
                 if resource["resource_id"] in AEDAR_RESOURCES]
    payloads = [payload for _label, payload in plan]
    for resource in resources:
        resource_id = resource["resource_id"]
        for level in resource["allowed_levels"]:
            mine = [payload for payload in payloads
                    if payload["resource"] == resource_id
                    and payload["target"]["type"] == level]
            assert any(payload["intent"]["kind"] == "facts" for payload in mine), (
                resource_id, level, "facts")
            assert any(payload["intent"]["kind"] == "selected_comparison"
                       for payload in mine), (resource_id, level, "selected")
            contexts = (resource.get("context_values_by_level") or {}).get(level) or []
            for context in contexts:
                assert any(payload["intent"]["kind"] == "fixed_comparison"
                           and payload["intent"].get("context") == context
                           for payload in mine), (resource_id, level, context)
    commune_facts = {payload["target"]["id"] for payload in payloads
                     if payload["target"]["type"] == "commune"
                     and payload["intent"]["kind"] == "facts"}
    assert {"c1", "c3"} <= commune_facts, commune_facts
    multi = [payload for payload in payloads
             if payload["intent"]["kind"] == "selected_comparison"
             and payload["resource"] == AEDAR_AGGREGATE
             and payload["target"]["type"] == "commune"]
    assert multi and all(len(payload["intent"]["members"]) == 3 for payload in multi)


def _aedar_raw_answers(client, plan):
    """Status + raw bytes for every planned read, plus a raw batch envelope."""
    answers = {}
    for label, payload in plan:
        response = client.post("/api/resources/read", json=payload)
        answers[label] = (response.status_code, response.content)
    batch = client.post("/api/resources/read-batch", json={"items": [
        {**payload, "id": label} for label, payload in plan[:4]]})
    answers["batch"] = (batch.status_code, batch.content)
    return answers


def _bytes_difference(left, right):
    if left == right:
        return None
    index = next((position for position, (a, b) in enumerate(zip(left, right))
                  if a != b), min(len(left), len(right)))
    return (f"byte {index}: {left[max(0, index - 60):index + 60]!r} != "
            f"{right[max(0, index - 60):index + 60]!r}")


def _assert_aedar_answers_match(client, plan, expected):
    answers = _aedar_raw_answers(client, plan)
    for label, (status, content) in answers.items():
        assert status == 200, (label, status, content[:500])
    for label in expected:
        got = answers[label]
        assert got[0] == expected[label][0], label
        difference = _bytes_difference(got[1], expected[label][1])
        assert difference is None, (label, difference)


def _aedar_cellule_rows(publisher, schema):
    tables = ("cellule_bloc", "cellule_bloc_source",
              "cellule_comparison_group", "cellule_comparison_territory",
              "cellule_comparison_source", "cellule_resource_descriptor")
    return {table: publisher.execute(
        f'SELECT count(*) FROM "{schema}"."{table}" WHERE resource_id=\'aedar\''
    ).fetchone()[0] for table in tables}


def _make_aedar_legacy_rows_stale(publisher):
    """Change every abandoned legacy row, at every level and table.

    A read that still answers identically cannot be reading these tables.
    """
    publisher.execute(
        """UPDATE aedar_territorial_aggregate
             SET measures=(SELECT jsonb_object_agg(key,
                   CASE WHEN value='null'::jsonb THEN value
                        ELSE '0.999'::jsonb END)
                           FROM jsonb_each(measures)),
                 source_url='https://stale'""")
    publisher.execute(
        """UPDATE aedar_territory_summary
             SET value=99, source_url='https://stale'""")
    publisher.execute(
        """UPDATE aedar_comparison_group
             SET value=99, n_addresses=1, n_observed=0""")
    publisher.execute("UPDATE aedar_density_class_summary SET value=99")
    publisher.execute("UPDATE aedar_littoral_summary SET value=99")


def test_aedar_bloc_store_answers_every_sweep_intent_identically():
    """#1219: both AEDAR read identities answer byte-identically from the Bloc.

    The same artefact is published by the pipeline's own `apply`; the Bloc store
    must answer the sweep planner's whole AEDAR plan — every advertised level,
    fact/fixed/selected intent and context, the C and NC focal communes, both
    read identities and the multi-member selections — with the same bytes as the
    legacy tables. The abandoned legacy rows are then changed at every level:
    answers that still match prove the read path is the Bloc, not a surviving
    legacy table.
    """
    with cellule_store_fixture(include_aedar=True) as fixture:
        plan = _aedar_plan(fixture.client)
        _assert_aedar_plan_covers_sweep(fixture.client, plan)
        avant = _aedar_raw_answers(fixture.client, plan)
        for label, (status, content) in avant.items():
            assert status == 200, (label, status, content[:500])

        _run_fixture(fixture, "to-cellules")
        assert fixture.publisher.execute(
            "SELECT storage FROM resource_publication WHERE resource_id='aedar'"
        ).fetchone() == ("cellule",)
        # #1300: the presets are Blocs of their group territories, not
        # comparison-group rows. Density A/B and littoral C/NC each get two
        # fact Blocs (one TYPEQU) and two summary Blocs.
        assert fixture.publisher.execute(
            """SELECT target_type,count(*) FROM cellule_bloc
               WHERE resource_id='aedar'
                 AND target_type IN ('density_class','littoral')
               GROUP BY target_type ORDER BY target_type""").fetchall() == [
            ("density_class", 4), ("littoral", 4)]
        assert fixture.publisher.execute(
            "SELECT count(*) FROM cellule_comparison_group "
            "WHERE resource_id='aedar'").fetchone()[0] == 0
        _assert_aedar_answers_match(fixture.client, plan, avant)

        _make_aedar_legacy_rows_stale(fixture.publisher)
        _assert_aedar_answers_match(fixture.client, plan, avant)


def test_aedar_bloc_store_round_trips_to_legacy_byte_identically():
    """#1219: `--to-legacy` returns the same bytes and leaves no Bloc rows.

    `apply` always calls the shape writer; its unchanged-version fast path leaves
    identical fact rows untouched, so the return is proven from a fresh
    publication rather than after deliberately corrupting rows. The legacy
    tables must answer the planner's whole plan exactly as before the
    switch-over, and no Bloc row may survive.
    """
    with cellule_store_fixture(include_aedar=True) as fixture:
        plan = _aedar_plan(fixture.client)
        _assert_aedar_plan_covers_sweep(fixture.client, plan)
        avant = _aedar_raw_answers(fixture.client, plan)
        for label, (status, content) in avant.items():
            assert status == 200, (label, status, content[:500])

        _run_fixture(fixture, "to-cellules")
        assert fixture.publisher.execute(
            "SELECT storage FROM resource_publication WHERE resource_id='aedar'"
        ).fetchone() == ("cellule",)
        _assert_aedar_answers_match(fixture.client, plan, avant)

        _run_fixture(fixture, "to-legacy")
        assert fixture.publisher.execute(
            "SELECT storage FROM resource_publication WHERE resource_id='aedar'"
        ).fetchone() == ("legacy",)
        assert _aedar_cellule_rows(fixture.publisher, fixture.schema) == {
            table: 0 for table in (
                "cellule_bloc", "cellule_bloc_source",
                "cellule_comparison_group", "cellule_comparison_territory",
                "cellule_comparison_source", "cellule_resource_descriptor")}
        _assert_aedar_answers_match(fixture.client, plan, avant)


# Canonical summary token for the guarded fixture, computed by
# pipeline/R/aedar_aggregates.R:empreinte_resume_canonique on the fixture summary
# rows (the one-time value this PR moves the live token to).
AEDAR_FIXTURE_SUMMARY_TOKEN = "a4526da57734dbd5cea271e6b922598cc299deb8a21e880e89f91b6fc4465aca"

_AEDAR_SUMMARY_TOKEN = re.compile(
    rb'"summary_content_version"\s*:\s*"([0-9a-f]{64})"')


def _summary_tokens(answers):
    tokens = set()
    for _label, (status, content) in answers.items():
        assert status == 200, (status, content[:300])
        tokens.update(m.group(1).decode()
                      for m in _AEDAR_SUMMARY_TOKEN.finditer(content))
    return tokens


def test_aedar_round_trip_from_pre052_vintage_byte_identical():
    """#1294: production-shaped pre-052 legacy publication round-trips byte-identically.

    `source_vintage` provenance is NULL (as written before 052). After
    `--to-cellules` every abandoned legacy row is changed at every level,
    provenance columns included: an answer that still matches cannot be reading
    the legacy tables, so provenance comes from `source_vintage` (completed on
    switch-over), never from a per-row fallback. The return to legacy is covered
    by `test_aedar_bloc_store_round_trips_to_legacy_byte_identically`.
    """
    with cellule_store_fixture(include_aedar=True) as fixture:
        plan = _aedar_plan(fixture.client)
        _assert_aedar_plan_covers_sweep(fixture.client, plan)
        # production-shaped: source_vintage written before 052, provenance NULL.
        fixture.publisher.execute(
            """UPDATE source_vintage
                 SET url=NULL, licence=NULL, attribution=NULL
                 WHERE source_id='aedar_fixture'""")
        avant = _aedar_raw_answers(fixture.client, plan)
        for label, (status, content) in avant.items():
            assert status == 200, (label, status, content[:500])

        _run_fixture(fixture, "to-cellules")
        assert fixture.publisher.execute(
            "SELECT storage FROM resource_publication WHERE resource_id='aedar'"
        ).fetchone() == ("cellule",)
        _assert_aedar_answers_match(fixture.client, plan, avant)

        _make_aedar_legacy_rows_stale(fixture.publisher)
        _assert_aedar_answers_match(fixture.client, plan, avant)

        vintage = fixture.publisher.execute(
            """SELECT url, licence, attribution FROM source_vintage
               WHERE source_id='aedar_fixture' AND vintage_id='2026-v1'"""
        ).fetchone()
        assert vintage is not None and all(value is not None for value in vintage), vintage


def test_aedar_summary_token_becomes_canonical_once_and_stays():
    """#1294 B: the one-time token change, stable across both switches.

    Before the switch the stored legacy summary token is overwritten with a
    different value, standing in for the old `serialize()`-based token. After
    `--to-cellules` the served token is the canonical one
    (`empreinte_resume_canonique` on the summary rows); `--to-legacy` keeps it.
    """
    with cellule_store_fixture(include_aedar=True) as fixture:
        plan = _aedar_plan(fixture.client)
        canonical = fixture.publisher.execute(
            """SELECT content_version FROM table_publication
               WHERE table_name='aedar_territory_summary'""").fetchone()[0]
        assert canonical == AEDAR_FIXTURE_SUMMARY_TOKEN, canonical
        old = "0" * 64
        assert old != canonical
        fixture.publisher.execute(
            """UPDATE table_publication SET content_version=%s
               WHERE table_name='aedar_territory_summary'""", (old,))
        assert _summary_tokens(_aedar_raw_answers(fixture.client, plan)) == {old}

        _run_fixture(fixture, "to-cellules")
        assert _summary_tokens(_aedar_raw_answers(fixture.client, plan)) == {canonical}

        _run_fixture(fixture, "to-legacy")
        assert _summary_tokens(_aedar_raw_answers(fixture.client, plan)) == {canonical}


def test_aedar_vintage_provenance_conflict_refuses_with_zero_writes():
    """#1294 A: a differing non-NULL stored provenance refuses, with zero writes."""
    with cellule_store_fixture(include_aedar=True) as fixture:
        fixture.publisher.execute(
            """UPDATE source_vintage SET url='https://stored-different'
               WHERE source_id='aedar_fixture' AND vintage_id='2026-v1'""")

        def state():
            return (
                fixture.publisher.execute(
                    """SELECT url, licence, attribution FROM source_vintage
                       WHERE source_id='aedar_fixture' AND vintage_id='2026-v1'"""
                ).fetchone(),
                fixture.publisher.execute("SELECT count(*) FROM cellule_bloc").fetchone()[0],
                fixture.publisher.execute(
                    "SELECT count(*) FROM cellule_resource_descriptor").fetchone()[0],
                fixture.publisher.execute(
                    """SELECT storage, content_version FROM resource_publication
                       WHERE resource_id='aedar'""").fetchone(),
            )

        conflicting = state()
        with pytest.raises(AssertionError, match="refusing with zero writes"):
            _run_fixture(fixture, "to-cellules")
        assert state() == conflicting


M053 = ROOT / "api" / "migrations" / "053_cellule_group_territories.sql"

_BLOC_COLS = ("resource_id,content_version,target_type,target_id,bloc_key,"
              "values,statuses,n_addresses,n_observed,n_typequ,coverage_status,"
              "support_count,denominator_count")
_SRC_COLS = ("resource_id,content_version,target_type,target_id,bloc_key,"
             "source_id,vintage_id")

# Test-only 053 -> 052 restoration of the disposable `densite` schema. Build
# with the real writer on 053, then restore the 052 shape so the test exercises
# the actual backfill and deferred provenance triggers, not a 053 replay alone.
_DOWNGRADE_053_TO_052 = """
DO $m052_drop_fks$
DECLARE fk record;
BEGIN
  FOR fk IN SELECT conname FROM pg_constraint
     WHERE contype='f' AND conrelid='cellule_bloc_source'::regclass
       AND confrelid='cellule_bloc'::regclass
  LOOP EXECUTE format('ALTER TABLE cellule_bloc_source DROP CONSTRAINT %I', fk.conname); END LOOP;
END $m052_drop_fks$;
ALTER TABLE cellule_bloc_source DROP CONSTRAINT cellule_bloc_source_pkey;
ALTER TABLE cellule_bloc_source DROP COLUMN target_type;
ALTER TABLE cellule_bloc DROP CONSTRAINT cellule_bloc_pkey;
ALTER TABLE cellule_bloc ADD CONSTRAINT cellule_bloc_pkey
    PRIMARY KEY (resource_id, content_version, target_id, bloc_key);
ALTER TABLE cellule_bloc_source ADD CONSTRAINT cellule_bloc_source_pkey
    PRIMARY KEY (resource_id, content_version, target_id, bloc_key, source_id, vintage_id);
ALTER TABLE cellule_bloc_source ADD CONSTRAINT cellule_bloc_source_bloc_fkey
    FOREIGN KEY (resource_id, content_version, target_id, bloc_key)
    REFERENCES cellule_bloc(resource_id, content_version, target_id, bloc_key)
    ON DELETE CASCADE;
ALTER TABLE cellule_bloc DROP CONSTRAINT cellule_bloc_target_type_check;
ALTER TABLE cellule_bloc ADD CONSTRAINT cellule_bloc_target_type_check
    CHECK (target_type IN ('commune','epci','departement','region','reference'));
CREATE OR REPLACE FUNCTION assert_cellule_bloc_has_source() RETURNS trigger
LANGUAGE plpgsql AS $m052_source$
DECLARE cle record;
BEGIN
 IF TG_OP = 'DELETE' THEN cle := OLD; ELSE cle := NEW; END IF;
 IF EXISTS (SELECT 1 FROM cellule_bloc f WHERE
   f.resource_id=cle.resource_id AND f.content_version=cle.content_version
   AND f.target_id=cle.target_id AND f.bloc_key=cle.bloc_key)
   AND NOT EXISTS (SELECT 1 FROM cellule_bloc_source s WHERE
     s.resource_id=cle.resource_id AND s.content_version=cle.content_version
     AND s.target_id=cle.target_id AND s.bloc_key=cle.bloc_key) THEN
   RAISE EXCEPTION 'cellule bloc lacks a source-vintage association';
 END IF;
 RETURN NULL;
END $m052_source$;
"""


def _bloc_rows(fixture, table):
    return fixture.publisher.execute(
        f'SELECT {_BLOC_COLS if table == "cellule_bloc" else _SRC_COLS} '
        f'FROM "{fixture.schema}"."{table}" WHERE resource_id=%s '
        f'ORDER BY target_type,target_id,bloc_key', ("densite",)).fetchall()


def test_migration_053_applied_on_densite_keeps_every_row_and_answers():
    """#1300: one-session 053 over real-writer `densite` on 052 keeps every row
    and answers byte-identically; deferred provenance is safe, and replays."""
    with cellule_store_fixture() as fixture:
        _run_fixture(fixture, "to-cellules")
        avant = _read_answers(fixture.client)
        blocs_before = _bloc_rows(fixture, "cellule_bloc")
        src_before = _bloc_rows(fixture, "cellule_bloc_source")
        assert blocs_before, "densite must hold Blocs before applying 053"
        assert src_before, "densite must hold real-writer provenance before applying 053"

        # Restore 052 without removing data, then apply the exact 053 FILE in
        # one session; do not split statements or wrap it in autocommit pieces.
        fixture.publisher.execute(_DOWNGRADE_053_TO_052)
        migration = M053.read_text(encoding="utf-8")
        fixture.publisher.execute(migration)
        # Replayable: the fixed-point second application is a structural no-op.
        fixture.publisher.execute(migration)

        assert _bloc_rows(fixture, "cellule_bloc") == blocs_before
        assert _bloc_rows(fixture, "cellule_bloc_source") == src_before
        assert _read_answers(fixture.client) == avant


def test_the_same_target_id_under_two_target_types_now_coexists():
    """#1300: `target_type` is part of the Bloc key; provenance cannot leak
    between two types sharing a target id, and no provenance row is duplicated."""
    from api import cellule_store
    from api.aedar_reads import _STORE_LAW_SOURCE

    with cellule_store_fixture() as fixture:
        _run_fixture(fixture, "to-cellules")
        version = fixture.publisher.execute(
            "SELECT content_version FROM resource_publication WHERE resource_id='densite'"
        ).fetchone()[0]
        # a commune target id, reused under another target type in the same version
        commune_id = fixture.publisher.execute(
            "SELECT target_id FROM cellule_bloc WHERE resource_id='densite' "
            "AND content_version=%s AND target_type='commune' AND bloc_key='0' LIMIT 1",
            (version,)).fetchone()[0]
        original_source = fixture.publisher.execute(
            """SELECT source_id,vintage_id FROM cellule_bloc_source
               WHERE resource_id='densite' AND content_version=%s
                 AND target_type='commune' AND target_id=%s AND bloc_key='0' LIMIT 1""",
            (version, commune_id)).fetchone()
        assert original_source is not None
        with fixture.publisher.transaction():
            fixture.publisher.execute(
                """INSERT INTO cellule_bloc(resource_id,content_version,target_type,target_id,
                       bloc_key,axis_length,values,statuses)
                   VALUES('densite',%s,'region',%s,'0',1,ARRAY[42.0],ARRAY[1])""",
                (version, commune_id))
            fixture.publisher.execute("INSERT INTO source_dataset(source_id,name) VALUES('src_region','region')")
            fixture.publisher.execute(
                """INSERT INTO source_vintage(source_id,vintage_id,version)
                   VALUES('src_region','region-vintage','region-vintage')""")
            fixture.publisher.execute(
                """INSERT INTO cellule_bloc_source(resource_id,content_version,target_type,target_id,
                       bloc_key,source_id,vintage_id)
                   VALUES('densite',%s,'region',%s,'0','src_region','region-vintage')""",
                (version, commune_id))
        rows = fixture.publisher.execute(
            """SELECT target_type FROM cellule_bloc
               WHERE resource_id='densite' AND content_version=%s AND target_id=%s
                 AND bloc_key='0' ORDER BY target_type""",
            (version, commune_id)).fetchall()
        assert rows == [("commune",), ("region",)]

        # `_STORE_LAW_SOURCE`: no source row from the other type may be joined.
        # Remove only the final measure filter to inspect every packed reading.
        source_sql = _STORE_LAW_SOURCE.rsplit("WHERE", 1)[0]
        for target_type, expected_source in (
                ("commune", original_source), ("region", ("src_region", "region-vintage"))):
            provenance = fixture.publisher.execute(
                "WITH p AS (" + source_sql + ") SELECT source_id,vintage_id FROM p",
                ("densite", version, target_type, [commune_id])).fetchall()
            assert provenance == [expected_source]

        # `comparison_input_counts`: two facts, exactly one own provenance each.
        facts, lineage = cellule_store.comparison_input_counts(
            fixture.publisher, "densite", version, [commune_id])
        assert (facts, lineage) == (2, 2)


def _collection_requests(conn, resource_id, kind):
    """Requests covering every collection endpoint for one resource."""
    if kind == 'anchored_membership':
        cohort = {'kind': 'territory_cohort', 'type': 'commune'}
        requests = []
        # Every territory type: commune sees covering_parent (EPCI's membership);
        # epci/departement see member_anchor (communes' memberships); region sees all.
        for ttype, tid in (('commune', 'c1'), ('epci', 'e1'), ('departement', 'd1'), ('region', 'r1')):
            target = {'kind': 'territory', 'type': ttype, 'id': tid}
            requests.append((f'facts:{ttype}', {'resource': resource_id, 'target': target, 'intent': {'kind': 'facts'}}))
        target = {'kind': 'territory', 'type': 'commune', 'id': 'c1'}
        requests.extend([
            ('fixed', {'resource': resource_id, 'target': target,
                       'intent': {'kind': 'fixed_comparison', 'context': 'default'}}),
            ('selected', {'resource': resource_id, 'target': target,
                          'intent': {'kind': 'selected_comparison',
                                     'members': [{'type': 'commune', 'id': 'c1'}, {'type': 'commune', 'id': 'c2'}]}}),
            ('cohort', {'resource': resource_id, 'target': cohort, 'intent': {'kind': 'facts'}}),
        ])
        return requests
    target = {'kind': 'territory', 'type': 'commune', 'id': 'c1'}
    cohort = {'kind': 'territory_cohort', 'type': 'commune'}
    return [
        ('facts', {'resource': resource_id, 'target': target, 'intent': {'kind': 'facts'}}),
        ('fixed', {'resource': resource_id, 'target': target,
                   'intent': {'kind': 'fixed_comparison', 'context': 'default'}}),
        ('selected', {'resource': resource_id, 'target': target,
                      'intent': {'kind': 'selected_comparison',
                                 'members': [{'type': 'commune', 'id': 'c1'}, {'type': 'commune', 'id': 'c2'}]}}),
        ('cohort', {'resource': resource_id, 'target': cohort, 'intent': {'kind': 'facts'}}),
    ]


def _read_collection_answers(client, publisher, resources):
    answers = {}
    for resource_id, kind in resources:
        for label, payload in _collection_requests(publisher, resource_id, kind):
            response = client.post('/api/resources/read', json=payload)
            answers[f'{resource_id}:{label}'] = (response.status_code, response.json())
    catalogue = client.get('/api/resources')
    answers['catalogue'] = (catalogue.status_code, catalogue.json())
    return answers


def _read_collection_both_stores(client, publisher, resources):
    answers = {'cellule': {}, 'legacy': {}}
    ids = [r for r, _ in resources]
    for store in ('cellule', 'legacy'):
        for rid in ids:
            publisher.execute(
                "UPDATE resource_publication SET storage=%s WHERE resource_id=%s",
                (store, rid))
        answers[store] = _read_collection_answers(client, publisher, resources)
    return answers


def _stale_collection_legacy_rows(publisher):
    """Make abandoned legacy collection rows observably stale (must not leak).

    Mutations must happen inside a publication transaction (the schema guards
    require published_at == transaction_timestamp()). Every legacy row in every
    collection table the legacy reader reads is changed for BOTH collections.
    """
    with publisher.transaction():
        # Publication markers (read by marker/descriptor lookups).
        publisher.execute("""UPDATE observed_collection_publication
        SET published_at = transaction_timestamp()
        WHERE indicator_id IN ('couverture_programmes','subventions_par_domaine')""")
        publisher.execute("""UPDATE observed_collection_comparison_publication
        SET published_at = transaction_timestamp(),
            content_version = content_version || '-stale'
        WHERE indicator_id IN ('couverture_programmes','subventions_par_domaine')""")

        # Descriptor + categories (read by legacy descriptor/category paths).
        publisher.execute("""UPDATE observed_collection_descriptor
        SET label = label || ' [stale]'
        WHERE indicator_id IN ('couverture_programmes','subventions_par_domaine')""")
        publisher.execute("""UPDATE observed_collection_category
        SET label = label || ' [stale]'
        WHERE indicator_id IN ('couverture_programmes','subventions_par_domaine')""")

        # Period/detail facts (subventions_par_domaine): mutate every row.
        publisher.execute("""UPDATE period_detail_observation SET value = value + 999999
        WHERE indicator_id='subventions_par_domaine'""")

        # Anchored membership (couverture_programmes): mutate every row, REMOVE one,
        # ADD a membership for a non-member territory.
        publisher.execute("""UPDATE anchored_membership
        SET convention_valant_ort = CASE WHEN convention_valant_ort THEN FALSE
          ELSE EXISTS(SELECT 1 FROM observed_collection_category c
            WHERE c.indicator_id=anchored_membership.indicator_id
              AND c.detail_key=anchored_membership.detail_key AND c.rider_label IS NOT NULL) END
        WHERE indicator_id='couverture_programmes'""")
        # REMOVE one existing membership row.
        removed = publisher.execute(
        """DELETE FROM anchored_membership
           WHERE indicator_id='couverture_programmes' AND territory_id='c2'
           RETURNING territory_id, detail_key, source_id, vintage_id, convention_valant_ort""").fetchall()
        # ADD a membership for a non-member territory (c3) using an existing valid row as template.
        template = publisher.execute(
        """SELECT detail_key, source_id, vintage_id, convention_valant_ort
           FROM anchored_membership
           WHERE indicator_id='couverture_programmes' AND territory_id='c1'
           LIMIT 1""").fetchone()
        if template is None and removed:
            r = removed[0]
            template = (r[1], r[2], r[3], False)
        if template is not None:
            publisher.execute(
                """INSERT INTO anchored_membership(indicator_id,territory_id,territory_type,detail_key,source_id,vintage_id,convention_valant_ort)
                   VALUES('couverture_programmes','c3','commune',%s,%s,%s,FALSE)
                   ON CONFLICT DO NOTHING""",
                (template[0], template[1], template[2]))

        # Comparison tables (read by comparison endpoints).
        publisher.execute("""UPDATE observed_collection_comparison_group
        SET median = CASE WHEN median IS NULL THEN NULL ELSE median + 999999 END
        WHERE indicator_id IN ('couverture_programmes','subventions_par_domaine')""")
        publisher.execute("""UPDATE observed_collection_comparison_territory
        SET value = CASE WHEN value IS NULL THEN NULL ELSE value + 999999 END
        WHERE indicator_id IN ('couverture_programmes','subventions_par_domaine')""")
        # lineage rows: mutate every row in step with the publication token above (the
        # deferred contract requires them equal), so legacy rows are observably stale.
        publisher.execute("""UPDATE observed_collection_comparison_lineage
        SET comparison_content_version = comparison_content_version || '-stale'
        WHERE indicator_id IN ('couverture_programmes','subventions_par_domaine')""")

def test_collection_cellule_store_answers_every_endpoint_identically_except_absence_rule():
    """#1225: both collections answer every endpoint identically from legacy and
    from Cellule, except descriptor.absence_rule. Stale legacy rows after the
    switch must not leak into Cellule answers. Built through the real publisher
    and apply_publication (--to-cellules/--to-legacy), never hand-rolled SQL."""
    with cellule_store_fixture(cellules='couverture_programmes,subventions_par_domaine') as fixture:
        resources = [('couverture_programmes', 'anchored_membership'),
                     ('subventions_par_domaine', 'period_detail')]
        legacy = _read_collection_answers(fixture.client, fixture.publisher, resources)
        for key in ('couverture_programmes:facts:commune', 'subventions_par_domaine:facts'):
            assert legacy[key][0] == 200, legacy[key]
        # The fixed comparison must carry real values, or no parity step can tell a
        # Cellule answer from a stale legacy one.
        fixed = legacy['subventions_par_domaine:fixed'][1]['result']
        assert fixed['status'] == 'available' and fixed['eligible_count'] >= 2, fixed
        assert fixed['median'] is not None and fixed['rank'] is not None, fixed
        # Anchored memberships: commune sees covering_parent (EPCI's membership);
        # epci/departement see member_anchor (communes' memberships). The fixture
        # builds these through the real publication path (see the R fixture).
        commune_facts = legacy['couverture_programmes:facts:commune'][1]['result']
        assert any(r.get('relation') == 'covering_parent' for r in commune_facts), commune_facts
        epci_facts = legacy['couverture_programmes:facts:epci'][1]['result']
        assert any(r.get('relation') == 'member_anchor' for r in epci_facts), epci_facts
        dept_facts = legacy['couverture_programmes:facts:departement'][1]['result']
        assert any(r.get('relation') == 'member_anchor' for r in dept_facts), dept_facts
        region_facts = legacy['couverture_programmes:facts:region'][1]['result']
        assert any(r.get('relation') == 'member_anchor' for r in region_facts), region_facts

        _run_fixture(fixture, 'to-cellules')
        answers = _read_collection_both_stores(fixture.client, fixture.publisher, resources)
        assert answers['cellule']
        reg = {r[0]: (r[1], r[2]) for r in fixture.publisher.execute(
            "SELECT resource_id, content_version, reference_content_version FROM resource_publication WHERE resource_id IN ('couverture_programmes','subventions_par_domaine')").fetchall()}
        legpub = {r[0]: (r[1], r[2]) for r in fixture.publisher.execute(
            "SELECT indicator_id, content_version, reference_content_version FROM observed_collection_publication WHERE indicator_id IN ('couverture_programmes','subventions_par_domaine')").fetchall()}
        for label in answers['cellule']:
            if label == 'catalogue':
                continue
            assert (_without_version_tokens(answers['cellule'][label])
                    == _without_version_tokens(answers['legacy'][label])), label
            assert _declared_rule(answers['legacy'][label]) is None, label
            cellule_body = answers['cellule'][label][1]
            legacy_body = answers['legacy'][label][1]
            if isinstance(cellule_body, dict) and 'content_version' in cellule_body:
                rid = cellule_body.get('resource') or cellule_body.get('indicator_id')
                assert cellule_body['content_version'] == reg[rid][0], (label, 'cellule registry')
                assert legacy_body['content_version'] == legpub[rid][0], (label, 'legacy publication')
                # reference_content_version is equal in both stores (kept in body comparison).
        assert _declared_rule(answers['cellule']['couverture_programmes:facts:commune']) == 'no'
        assert _declared_rule(answers['cellule']['subventions_par_domaine:facts']) == 'missing'

        # Storage is cellule (switched above); stale legacy rows must not leak.
        for rid, _kind in resources:
            fixture.publisher.execute(
                "UPDATE resource_publication SET storage='cellule' WHERE resource_id=%s", (rid,))
        _stale_collection_legacy_rows(fixture.publisher)
        stale = _read_collection_answers(fixture.client, fixture.publisher, resources)
        for label in legacy:
            if label == 'catalogue':
                continue
            assert (_without_version_tokens(stale[label])
                    == _without_version_tokens(legacy[label])), label

        _run_fixture(fixture, 'to-legacy')
        apres = _read_collection_answers(fixture.client, fixture.publisher, resources)
        for label in legacy:
            if label == 'catalogue':
                continue
            assert (_without_declared_rule(apres[label])
                    == _without_declared_rule(legacy[label])), label

def test_collection_cellule_absence_rule_no_vs_missing_on_real_endpoint():
    """#1225 (a): anchored membership absence is 'no' (not a member) - never missing.
    Period/detail absence is missing/not available - never 'no' or zero."""
    with cellule_store_fixture(cellules='couverture_programmes,subventions_par_domaine') as fixture:
        legacy_no = fixture.client.post('/api/resources/read', json={
            'resource': 'couverture_programmes',
            'target': {'kind': 'territory', 'type': 'commune', 'id': 'c5'},
            'intent': {'kind': 'facts'}})
        legacy_missing = fixture.client.post('/api/resources/read', json={
            'resource': 'subventions_par_domaine',
            'target': {'kind': 'territory', 'type': 'commune', 'id': 'c5'},
            'intent': {'kind': 'facts'}})
        assert legacy_no.status_code == 200
        assert legacy_missing.status_code == 200

        _run_fixture(fixture, 'to-cellules')
        cell_no = fixture.client.post('/api/resources/read', json={
            'resource': 'couverture_programmes',
            'target': {'kind': 'territory', 'type': 'commune', 'id': 'c5'},
            'intent': {'kind': 'facts'}})
        cell_missing = fixture.client.post('/api/resources/read', json={
            'resource': 'subventions_par_domaine',
            'target': {'kind': 'territory', 'type': 'commune', 'id': 'c5'},
            'intent': {'kind': 'facts'}})

        assert cell_no.status_code == 200
        assert _without_version_tokens((cell_no.status_code, cell_no.json())) == _without_version_tokens((legacy_no.status_code, legacy_no.json()))
        body_no = cell_no.json()
        assert body_no['result'] == []
        assert body_no['availability'] == 'no_record'
        assert _declared_rule((cell_no.status_code, body_no)) == 'no'

        assert cell_missing.status_code == 200
        assert _without_version_tokens((cell_missing.status_code, cell_missing.json())) == _without_version_tokens((legacy_missing.status_code, legacy_missing.json()))
        body_missing = cell_missing.json()
        assert body_missing['result'] == []
        assert body_missing['availability'] == 'no_record'
        assert _declared_rule((cell_missing.status_code, body_missing)) == 'missing'
        for row in body_missing.get('result', []):
            assert row.get('value') not in (0, 0.0)
            assert row.get('status') != 'measured'
