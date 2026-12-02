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

The publication is done by the pipeline's own code, never by SQL written here:
``pipeline/scripts/cellule-store-guarded-postgres.R`` builds the artefacts and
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

from api.tests.integration.schema_template import clone_schema

pytestmark = pytest.mark.integration

ROOT = Path(__file__).resolve().parents[3]
FIXTURE_SCRIPT = ROOT / "pipeline" / "scripts" / "cellule-store-guarded-postgres.R"
MIGRATION_050 = ROOT / "api" / "migrations" / "050_cellule_store.sql"
MIGRATION_051 = ROOT / "api" / "migrations" / "051_cellule_blocs.sql"
MIGRATION_052 = ROOT / "api" / "migrations" / "052_cellule_evidence.sql"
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


def _run_fixture(fixture, step, resources=None):
    """Run ONE `apply` step of the pipeline fixture; return its published version."""
    command = ["Rscript", str(FIXTURE_SCRIPT), fixture.schema,
               str(fixture.artefacts), step]
    if resources is not None:
        command.append(resources)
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
        created = True
        clone_schema(publisher, schema)
        littoral = {"c1": ("C", "Mer"), "c2": ("C", "Estuaire"),
                    "c3": ("NC", None), "c4": ("C", "Mer"), "c5": ("NC", None)}
        for territory_id, territory_type, epci_id, density in REFERENCE_ROWS:
            code, classement = littoral.get(territory_id, (None, None))
            publisher.execute(
                """INSERT INTO territory_reference(territory_id,territory_type,name,
                    department_id,epci_id,density_class_code,density_class_label,
                    littoral_code,littoral_classement_source)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (territory_id, territory_type, territory_id, "29", epci_id, density,
                 density, code, classement))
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


def _without_declared_rule(answer):
    """One store's answer with the resource's declared Règle d'absence removed.

    The Cellule store carries the resource's own declaration (`absence_rule`, the
    `cellule_resource_descriptor` column); the shape's legacy tables have no column
    to declare one, so they emit none (#1229 S2: the store is the only producer).
    That declaration is the one documented difference between the two answers;
    every fact and every other descriptor field must still be identical.
    """
    status, body = answer
    if not isinstance(body, dict) or not isinstance(body.get("descriptor"), dict):
        return answer
    if "absence_rule" not in body["descriptor"]:
        return answer
    descriptor = {key: value for key, value in body["descriptor"].items()
                  if key != "absence_rule"}
    return status, {**body, "descriptor": descriptor}


def _declared_rule(answer):
    _status, body = answer
    if not isinstance(body, dict) or not isinstance(body.get("descriptor"), dict):
        return None
    return body["descriptor"].get("absence_rule")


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


def _downgrade_store_to_050(publisher):
    """Rewrite the live Bloc rows into the 050 per-Cellule layout, as a rehearsal.

    This is a fixture of the pre-051 state (migration 050 applied, densite's rows
    stored one Cellule per row), never a production conversion: it lets the 051
    guarded proof apply the real migration to exactly the layout it targets.
    """
    for table in ("cellule_bloc", "cellule_bloc_source",
                  "cellule_comparison_group", "cellule_comparison_territory",
                  "cellule_comparison_source"):
        publisher.execute(f"CREATE TABLE {table}_backup AS SELECT * FROM {table}")
    publisher.execute("DROP TABLE cellule_bloc_source, cellule_bloc")
    publisher.execute("DROP TABLE cellule_comparison_source, "
                      "cellule_comparison_territory, cellule_comparison_group")
    # 050's additive DDL creates the per-Cellule relations (the 051 relations
    # whose names it would reuse are gone or renamed here).
    publisher.execute(MIGRATION_050.read_text(encoding="utf-8"))
    with publisher.transaction():
        publisher.execute(
            """INSERT INTO cellule_dimension(resource_id,content_version,cellule_key,coordinates)
               SELECT DISTINCT resource_id,content_version,'0','{}'::jsonb
               FROM cellule_bloc_backup""")
        publisher.execute(
            """INSERT INTO cellule_fact(resource_id,content_version,cellule_key,target_id,
                 target_type,value,value_boolean,status,reason,support_count,denominator_count)
               SELECT resource_id,content_version,bloc_key,target_id,target_type,
                 values[1],values_boolean[1],cellule_statut_nom(statuses[1]),
                 reasons[1],support_count,denominator_count
               FROM cellule_bloc_backup""")
        publisher.execute(
            """INSERT INTO cellule_fact_source(resource_id,content_version,target_id,
                 cellule_key,source_id,vintage_id)
               SELECT resource_id,content_version,target_id,bloc_key,source_id,vintage_id
               FROM cellule_bloc_source_backup""")
    publisher.execute(
        """INSERT INTO cellule_comparison_group(resource_id,content_version,cellule_key,
             comparison_context,group_id,cohort_type,statistic,statistic_value,
             member_count,eligible_count,missing_count,lineage_source_count)
           SELECT resource_id,content_version,bloc_key,comparison_context,group_id,
             cohort_type,statistic,statistic_values[1],member_count,eligible_count,
             missing_count,lineage_source_count
           FROM cellule_comparison_group_backup""")
    publisher.execute(
        """INSERT INTO cellule_comparison_territory(resource_id,content_version,cellule_key,
             comparison_context,group_id,cohort_type,territory_id,value,status,rank,
             tie_count,rank_size)
           SELECT resource_id,content_version,bloc_key,comparison_context,group_id,
             cohort_type,territory_id,values[1],cellule_statut_nom(statuses[1]),
             ranks[1],tie_counts[1],rank_sizes[1]
           FROM cellule_comparison_territory_backup""")
    publisher.execute(
        """INSERT INTO cellule_comparison_source(resource_id,content_version,cellule_key,
             comparison_context,group_id,cohort_type,source_id,vintage_id)
           SELECT resource_id,content_version,bloc_key,comparison_context,group_id,
             cohort_type,source_id,vintage_id
           FROM cellule_comparison_source_backup""")


def test_migration_051_converts_a_050_schema_to_identical_answers():
    """050+ rule: 051 keeps its own guarded proof until it is applied live.

    A schema holding densite in the 050 layout, after the real migration 051,
    answers byte-identically and stores the same Blocs the 051 writer produced.
    """
    with cellule_store_fixture() as fixture:
        avant = _read_answers(fixture.client)
        _run_fixture(fixture, "to-cellules")
        _downgrade_store_to_050(fixture.publisher)
        assert fixture.publisher.execute(
            "SELECT count(*) FROM cellule_fact").fetchone()[0] > 0
        assert fixture.publisher.execute(
            "SELECT to_regclass('cellule_bloc')").fetchone()[0] is None

        fixture.publisher.execute(MIGRATION_051.read_text(encoding="utf-8"))
        # 052 is the current store layout (051 is applied live); replay it so
        # the rebuilt relations carry the evidence columns the fixture wrote.
        fixture.publisher.execute(MIGRATION_052.read_text(encoding="utf-8"))
        # The migration recreates relations after the fixture's blanket grant;
        # re-grant to the guarded reader role exactly as the fixture did.
        reader_role = urlsplit(fixture.config["LUSK_TEST_READ_DSN"]).username
        fixture.publisher.execute(
            f'GRANT SELECT ON ALL TABLES IN SCHEMA "{fixture.schema}" TO "{reader_role}"')

        # The real migration rebuilt the 051 layout from the 050 rows, exactly.
        for table in ("cellule_bloc", "cellule_bloc_source",
                      "cellule_comparison_group", "cellule_comparison_territory",
                      "cellule_comparison_source"):
            diff = fixture.publisher.execute(
                f"""SELECT count(*) FROM (
                      (SELECT * FROM {table}
                       EXCEPT SELECT * FROM {table}_backup)
                      UNION ALL
                      (SELECT * FROM {table}_backup
                       EXCEPT SELECT * FROM {table})) AS diff""").fetchone()[0]
            assert diff == 0, table
        assert fixture.publisher.execute(
            "SELECT to_regclass('cellule_fact')").fetchone()[0] is None

        # Replay-safe: a second run changes nothing (the deferred triggers are
        # dropped and recreated, the conversion block is skipped).
        tables = ("cellule_bloc", "cellule_bloc_source",
                  "cellule_comparison_group", "cellule_comparison_territory",
                  "cellule_comparison_source")
        before_replay = {table: fixture.publisher.execute(
            f"SELECT count(*) FROM {table}").fetchone()[0] for table in tables}
        fixture.publisher.execute(MIGRATION_051.read_text(encoding="utf-8"))
        after_replay = {table: fixture.publisher.execute(
            f"SELECT count(*) FROM {table}").fetchone()[0] for table in tables}
        assert after_replay == before_replay

        apres = _read_answers(fixture.client)
        assert apres, "no request was answered"
        for label in avant:
            assert (_without_declared_rule(apres[label])
                    == _without_declared_rule(avant[label])), label
        # The store's own declared Règle d'absence survives the conversion.
        status, body = apres["facts-commune"]
        assert status == 200, body
        assert body["descriptor"]["absence_rule"] == "missing"


AEDAR_AGGREGATE = "aedar_territorial_aggregate"
AEDAR_SUMMARY = "aedar_territory_summary"


def _aedar_item(resource, coordinates, intent, level="commune", territory="c1",
                target_kind="territory", **scope):
    target = {"kind": target_kind, "type": level}
    if target_kind == "territory":
        target["id"] = territory
    target.update(scope)
    return {"resource": resource, "target": target,
            "coordinates": coordinates, "intent": intent}


def _aedar_requests(typequ, summary):
    """Every intent the sweep uses for AEDAR, on one small declared Cellule.

    Per-cell readings address one measure (horizon/mode/statistic); summary
    readings address one of the 40 readings (horizon/mode/kind).
    """
    cell = {"typequ": [typequ], "horizon": ["5"], "mode": ["walk"],
            "statistic": ["mean"]}
    aggregate = {"horizon": ["5"], "mode": ["walk"], "kind": ["volume"]}
    contexts = {"density_class": ("commune", "c1"), "littoral": ("commune", "c1"),
                "epci": ("commune", "c1"), "bretagne": ("commune", "c1"),
                "same_level": ("epci", "e1")}
    selected_member = [{"type": "commune", "id": "c2"}]
    requests = [
        ("agg-facts", _aedar_item(AEDAR_AGGREGATE, cell, {"kind": "facts"})),
        ("agg-facts-all", _aedar_item(AEDAR_AGGREGATE, {"typequ": [typequ]},
                                      {"kind": "facts"})),
        ("summary-facts", _aedar_item(AEDAR_SUMMARY, aggregate, {"kind": "facts"})),
        ("summary-facts-all", _aedar_item(AEDAR_SUMMARY, None, {"kind": "facts"})),
    ]
    for context, (level, territory) in contexts.items():
        requests.append((f"agg-fixed-{context}", _aedar_item(
            AEDAR_AGGREGATE, cell, {"kind": "fixed_comparison", "context": context},
            level=level, territory=territory)))
        requests.append((f"summary-fixed-{context}", _aedar_item(
            AEDAR_SUMMARY, aggregate,
            {"kind": "fixed_comparison", "context": context},
            level=level, territory=territory)))
    requests.append(("agg-selected", _aedar_item(
        AEDAR_AGGREGATE, cell,
        {"kind": "selected_comparison", "members": selected_member})))
    requests.append(("summary-selected", _aedar_item(
        AEDAR_SUMMARY, aggregate,
        {"kind": "selected_comparison", "members": selected_member})))
    requests.append(("agg-cohort", _aedar_item(
        AEDAR_AGGREGATE, cell, {"kind": "facts"}, target_kind="territory_cohort")))
    requests.append(("summary-cohort", _aedar_item(
        AEDAR_SUMMARY, aggregate, {"kind": "facts"}, target_kind="territory_cohort")))
    return requests


def _aedar_answers(client, typequ, summary):
    answers = {}
    for label, payload in _aedar_requests(typequ, summary):
        response = client.post("/api/resources/read", json=payload)
        answers[label] = (response.status_code, response.json())
    batch = client.post("/api/resources/read-batch", json={"items": [
        {**_aedar_item(AEDAR_AGGREGATE, {"typequ": [typequ],
                                         "horizon": ["5"], "mode": ["walk"],
                                         "statistic": ["mean"]}, {"kind": "facts"}),
         "id": "a"},
        {**_aedar_item(AEDAR_SUMMARY, {"horizon": ["5"], "mode": ["walk"],
                                       "kind": ["volume"]}, {"kind": "facts"}),
         "id": "b"}]})
    answers["batch"] = (batch.status_code, batch.json())
    return answers


def _aedar_cellule_rows(publisher, schema):
    tables = ("cellule_bloc", "cellule_bloc_source",
              "cellule_comparison_group", "cellule_comparison_territory",
              "cellule_comparison_source", "cellule_resource_descriptor")
    return {table: publisher.execute(
        f'SELECT count(*) FROM "{schema}"."{table}" WHERE resource_id=\'aedar\''
    ).fetchone()[0] for table in tables}


def _aedar_shape(publisher):
    typequ = publisher.execute(
        "SELECT DISTINCT typequ FROM aedar_territorial_aggregate ORDER BY typequ LIMIT 1"
    ).fetchone()[0]
    return typequ


def _aedar_answers_are_identical(client, expected, typequ):
    answers = _aedar_answers(client, typequ, None)
    for label, answer in answers.items():
        assert answer[0] == 200, (label, answer)
    for label in expected:
        difference = _diff(answers[label], expected[label])
        assert difference is None, (label, difference)


def test_aedar_bloc_store_answers_every_sweep_intent_identically():
    """#1219: both AEDAR read identities answer byte-identically from the Bloc.

    The same artefact is published by the pipeline's own `apply`; the Bloc store
    must answer every focal/fixed/selected/cohort intent, all levels and both
    read identities, exactly as the legacy tables do. The abandoned legacy rows
    are then made observably stale: answers that still match prove the read path
    is the Bloc, not a surviving legacy table.
    """
    with cellule_store_fixture() as fixture:
        typequ = _aedar_shape(fixture.publisher)
        avant = _aedar_answers(fixture.client, typequ, None)
        for label, answer in avant.items():
            assert answer[0] == 200, (label, answer)

        _run_fixture(fixture, "to-cellules", resources="aedar")
        assert fixture.publisher.execute(
            "SELECT storage FROM resource_publication WHERE resource_id='aedar'"
        ).fetchone() == ("cellule",)
        _aedar_answers_are_identical(fixture.client, avant, typequ)

        # The abandoned rows must be observably NOT the artefact's facts.
        fixture.publisher.execute(
            """UPDATE aedar_territorial_aggregate
                 SET measures=jsonb_set(measures,'{count_5_walk_mean}','0.999'),
                     source_url='https://stale'
               WHERE territory_type='commune' AND territory_id='c1'""")
        fixture.publisher.execute(
            """UPDATE aedar_territory_summary SET value=99,
                 source_url='https://stale' WHERE territory_id='c1'""")
        fixture.publisher.execute(
            """UPDATE aedar_comparison_group SET value=99, n_addresses=1,
                 n_observed=0""")
        fixture.publisher.execute(
            """UPDATE aedar_density_class_summary SET value=99""")
        fixture.publisher.execute(
            """UPDATE aedar_littoral_summary SET value=99""")
        _aedar_answers_are_identical(fixture.client, avant, typequ)


def test_aedar_bloc_store_round_trips_to_legacy_byte_identically():
    """#1219: `--to-legacy` returns the same answers and leaves no Bloc rows.

    `apply` is idempotent on an unchanged content version, so the return is
    proven from a fresh publication (not on top of the deliberately staled
    rows above): the legacy tables are rebuilt by the shape writer and every
    sweep intent must answer exactly as it did before the switch-over.
    """
    with cellule_store_fixture() as fixture:
        typequ = _aedar_shape(fixture.publisher)
        avant = _aedar_answers(fixture.client, typequ, None)
        for label, answer in avant.items():
            assert answer[0] == 200, (label, answer)

        _run_fixture(fixture, "to-cellules", resources="aedar")
        assert fixture.publisher.execute(
            "SELECT storage FROM resource_publication WHERE resource_id='aedar'"
        ).fetchone() == ("cellule",)
        _aedar_answers_are_identical(fixture.client, avant, typequ)

        _run_fixture(fixture, "to-legacy", resources="aedar")
        assert fixture.publisher.execute(
            "SELECT storage FROM resource_publication WHERE resource_id='aedar'"
        ).fetchone() == ("legacy",)
        assert _aedar_cellule_rows(fixture.publisher, fixture.schema) == {
            table: 0 for table in (
                "cellule_bloc", "cellule_bloc_source",
                "cellule_comparison_group", "cellule_comparison_territory",
                "cellule_comparison_source", "cellule_resource_descriptor")}
        _aedar_answers_are_identical(fixture.client, avant, typequ)

