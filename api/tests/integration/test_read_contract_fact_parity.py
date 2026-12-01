"""§5.1 fact parity: the one envelope carries the facts its shapes carried (#1228 T1).

T1 replaces the per-shape response containers with one ``result`` row array and
removes every shape word. ADR-0050's migration rule is that every fact stays
identical. This guarded proof answers the same reads twice against the same
seeded schema:

* this checkout answers in the new envelope;
* the merge base ``BASE_REF`` answers in the pre-T1 envelope, its readers taken
  from the git object with ``git archive`` and run in a child process.

Each answer is normalised to the same fact tuples — territory, Cellule
coordinates, value, status, observation period, provenance/version, counts,
availability/reason and the membership anchor facts — and a comparison result is
compared as the one result it already was, ranks included. Only the envelope may
differ; not a fact.

Families come from the guarded fixtures the suite already owns: the bounded
cohort fixture (scalar, declared profile, owned series, period detail, anchored
membership), the public-axis series fixture (named reference and its ranked
comparison) and the AEDAR fixture (aggregate facts and a ranked comparison).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest

# The guarded schema fixture and the two publishers live with the proofs that
# own them; importing them registers the fixtures here too.
from api.tests.integration.test_postgres_publication import canonical_db_env  # noqa: F401
from api.tests.integration.test_cohort_facts_http import cohort_http  # noqa: F401
from api.tests.integration.test_aedar_selected_comparison_http import aedar_http  # noqa: F401

pytestmark = pytest.mark.integration

ROOT = Path(__file__).resolve().parents[3]
BASE_REF = "9c58ebf3"
REFERENCE = "bretagne_all_assessed_communes_mean"

_BASE_RUNNER = r"""
import json, sys
from fastapi.testclient import TestClient
from api.main import app

requests = json.load(open(sys.argv[1], encoding="utf-8"))
answers = []
with TestClient(app) as client:
    for payload in requests:
        response = client.post("/api/resources/read", json=payload)
        answers.append({"status": response.status_code, "body": response.json()})
print(json.dumps(answers))
"""


def _identity(value):
    if not isinstance(value, dict):
        return (None, None)
    return (value.get("id", value.get("territory_id")),
            value.get("type", value.get("territory_type")))


def _cellule(row):
    cellule = row.get("cellule") if isinstance(row.get("cellule"), dict) else {}
    if cellule:
        return tuple(sorted((str(key), cellule[key]) for key in cellule
                            if cellule[key] is not None))
    return tuple(sorted(
        (key, row[key]) for key in ("axis", "detail", "sex", "typequ", "measure")
        if row.get(key) is not None))


def _sources(values):
    if not isinstance(values, list):
        return ()
    return tuple(sorted(
        (source.get("source_id"), source.get("vintage_id"), source.get("version"))
        for source in values if isinstance(source, dict)))


def _fact(*, territory, cellule, value, status, observation_period, sources,
          support_count, denominator_count, availability, missing_reason,
          anchor_count=None, anchor=None, relation=None, rider=None):
    return (
        territory[0], territory[1], cellule,
        value, status, observation_period, _sources(sources),
        support_count, denominator_count, availability, missing_reason,
        anchor_count, anchor, relation, rider,
    )


def _row_fact(row):
    """One Cellule row of the new envelope as a comparable fact."""
    return _fact(
        territory=_identity(row.get("territory")),
        cellule=_cellule(row),
        value=row.get("value"),
        status=row.get("status"),
        observation_period=row.get("observation_period"),
        sources=row.get("sources"),
        support_count=row.get("support_count"),
        denominator_count=row.get("denominator_count"),
        availability=row.get("availability"),
        missing_reason=row.get("missing_reason"),
        anchor_count=row.get("anchor_count"),
        anchor=(row.get("anchor") or {}).get("id") if isinstance(row.get("anchor"), dict) else None,
        relation=row.get("relation"),
        rider=row.get("rider"),
    )


def _aedar_fact(row):
    measures = row.get("measures")
    return (
        row.get("territory_id"), row.get("territory_type"), row.get("typequ"),
        tuple(sorted((str(key), value) for key, value in (measures or {}).items())),
        row.get("source_id"), row.get("vintage_id"), row.get("licence"),
        row.get("reference_date"), row.get("publication_date"),
    )


def _summaries(member):
    return {summary["detail"]: summary.get("anchor_count")
            for summary in member.get("summaries", []) if isinstance(summary, dict)}


def _base_facts(body):
    """The pre-T1 envelope as the same comparable facts."""
    if "facts" in body:  # AEDAR aggregate (T6 still carries flat attributes)
        return sorted(_aedar_fact(row) for row in body["facts"])
    facts = []
    target = _identity(body.get("target"))
    # A profile's focal cells and a scalar's cohort rows were `observations`.
    for row in body.get("observations", []):
        facts.append(_fact(
            territory=_identity(row.get("territory")) if "territory" in row else target,
            cellule=_cellule(row),
            value=row.get("value"), status=row.get("status"),
            observation_period=row.get("observation_period"),
            sources=row.get("sources"), support_count=row.get("support_count"),
            denominator_count=row.get("denominator_count"),
            availability=row.get("availability"), missing_reason=row.get("missing_reason"),
        ))
    # An owned/named series' focal points were `points`; the focal name lives on
    # the envelope and a named reference has no territory at all.
    territory = _identity(body.get("territory")) if "territory" in body else (None, None)
    for row in body.get("points", []):
        facts.append(_fact(
            territory=territory, cellule=_cellule(row),
            value=row.get("value"), status=row.get("status"),
            observation_period=row.get("observation_period"),
            sources=row.get("provenance"), support_count=None, denominator_count=None,
            availability=body.get("availability"), missing_reason=row.get("missing_reason"),
        ))
    # A series cohort was `series`: one list of members, each with `points`.
    for member in body.get("series", []):
        for point in member.get("points", []):
            facts.append(_fact(
                territory=_identity(member.get("territory")), cellule=_cellule(point),
                value=point.get("value"), status=point.get("status"),
                observation_period=point.get("observation_period"),
                sources=point.get("provenance"), support_count=None, denominator_count=None,
                availability=member.get("availability"),
                missing_reason=point.get("missing_reason"),
            ))
    # A period-detail or anchored-membership cohort was `territories`: entries,
    # relationships and per-detail summaries.
    for member in body.get("territories", []):
        summaries = _summaries(member)
        for entry in member.get("entries", []):
            facts.append(_fact(
                territory=_identity(member.get("territory")), cellule=_cellule(entry),
                value=entry.get("value"), status=entry.get("status"),
                observation_period=entry.get("observation_period"),
                sources=entry.get("sources"), support_count=None, denominator_count=None,
                availability=member.get("availability"), missing_reason=None,
                anchor_count=summaries.get(entry.get("detail")), rider=entry.get("rider"),
            ))
        for relation in member.get("relationships", []):
            facts.append(_fact(
                territory=_identity(member.get("territory")), cellule=_cellule(relation),
                value=None, status=None, observation_period=None,
                sources=relation.get("sources"), support_count=None, denominator_count=None,
                availability=member.get("availability"), missing_reason=None,
                anchor_count=summaries.get(relation.get("detail")),
                anchor=(relation.get("anchor") or {}).get("id"),
                relation=relation.get("relation"), rider=relation.get("rider"),
            ))
    if not facts and "value" in body:  # scalar focal facts were a flat body
        facts.append(_fact(
            territory=(body.get("territory_id"), body.get("territory_type")),
            cellule=(), value=body.get("value"), status=body.get("status"),
            observation_period=None, sources=body.get("sources"),
            support_count=body.get("support_count"),
            denominator_count=body.get("denominator_count"),
            availability=None, missing_reason=None,
        ))
    return sorted(facts)


def _new_facts(body):
    rows = body.get("result") if isinstance(body.get("result"), list) else []
    if rows and isinstance(rows[0], dict) and "measures" in rows[0]:
        return sorted(_aedar_fact(row) for row in rows)
    return sorted(_row_fact(row) for row in rows)


def _comparison_result(body):
    for key in ("comparison", "comparisons", "result"):
        if key in body:
            return body[key]
    raise AssertionError("comparison envelope names no result")


def _has_base_ref():
    return subprocess.run(["git", "cat-file", "-e", f"{BASE_REF}^{{commit}}"],
                          cwd=ROOT, capture_output=True).returncode == 0


def _base_api_tree():
    target = Path(os.environ.get("TEMP") or "/tmp") / "lusk-base-api-1228"
    if (target / "api").is_dir() and (
            target / "pipeline/inst/extdata/semantic-resource-contracts.json").is_file():
        return target
    archive = target / "base.zip"
    target.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["git", "archive", "--format=zip", "--output", str(archive), BASE_REF,
         "api", "pipeline/inst/extdata/semantic-resource-contracts.json",
         "pipeline/inst/extdata/aedar-typequ-universe.json"],
        cwd=ROOT, check=True)
    with zipfile.ZipFile(archive) as bundle:
        bundle.extractall(target)
    archive.unlink()
    return target


@pytest.fixture(scope="session")
def base_api_tree():
    if not _has_base_ref():
        pytest.skip(f"merge base {BASE_REF} is not available in this checkout")
    return _base_api_tree()


def _base_reads(base_tree, read_dsn, payloads):
    script = base_tree / "read_runner.py"
    script.write_text(_BASE_RUNNER, encoding="utf-8")
    request_path = base_tree / "requests.json"
    request_path.write_text(json.dumps(payloads, ensure_ascii=False), encoding="utf-8")
    env = dict(os.environ)
    env["DATABASE_URL"] = read_dsn
    env["PYTHONPATH"] = str(base_tree)
    env["PYTHONIOENCODING"] = "utf-8"
    completed = subprocess.run([sys.executable, str(script), str(request_path)],
                               cwd=base_tree, env=env, capture_output=True, text=True,
                               encoding="utf-8", errors="replace")
    assert completed.returncode == 0, completed.stdout + completed.stderr
    return json.loads(completed.stdout.strip().splitlines()[-1])


def _client_for(env):
    from fastapi.testclient import TestClient
    from psycopg_pool import ConnectionPool
    from api import main

    pool = ConnectionPool(conninfo=env["read_dsn"], min_size=0, max_size=1, open=True,
                          kwargs={"autocommit": True})
    previous = main.app.dependency_overrides.get(main.get_repository)
    main.app.dependency_overrides[main.get_repository] = lambda: main.ReadRepository(pool)
    client = TestClient(main.app)
    client.__enter__()

    def stop():
        client.__exit__(None, None, None)
        main.app.dependency_overrides.pop(main.get_repository, None)
        if previous is not None:
            main.app.dependency_overrides[main.get_repository] = previous
        pool.close()

    return client, stop


@pytest.fixture
def named_reference_http(canonical_db_env):
    import psycopg
    from api.tests.integration.test_series_public_axis_http import _publish_public_axis_series

    with psycopg.connect(canonical_db_env["publish_dsn"]) as publisher:
        _publish_public_axis_series(publisher)
    client, stop = _client_for(canonical_db_env)
    try:
        yield client
    finally:
        stop()


# family -> (fixture name, facts read)
CASE_FACTS = {
    "scalar": ("cohort_http", {
        "resource": "densite",
        "target": {"kind": "territory", "type": "commune", "id": "cohort-c1"},
        "intent": {"kind": "facts"}}),
    "declared_profile": ("cohort_http", {
        "resource": "structure_age",
        "target": {"kind": "territory", "type": "commune", "id": "cohort-c1"},
        "intent": {"kind": "facts"}}),
    "owned_series": ("cohort_http", {
        "resource": "prix_m2",
        "target": {"kind": "territory", "type": "commune", "id": "cohort-c1"},
        "intent": {"kind": "facts"}}),
    "period_detail": ("cohort_http", {
        "resource": "subventions_par_domaine",
        "target": {"kind": "territory_cohort", "type": "commune",
                   "department_id": "29", "epci_id": "cohort-e29"},
        "coordinates": {"period": ["2025"], "detail": ["education"]},
        "fields": ["value"], "intent": {"kind": "facts"}}),
    "anchored_membership": ("cohort_http", {
        "resource": "couverture_programmes",
        "target": {"kind": "territory_cohort", "type": "commune",
                   "department_id": "29", "epci_id": "cohort-e29"},
        "coordinates": {"membership": ["ACV"]},
        "fields": ["detail", "label", "rider", "anchor_count", "availability"],
        "intent": {"kind": "facts"}}),
    "named_reference": ("named_reference_http", {
        "resource": "raccordement_reference",
        "target": {"kind": "named_reference", "id": REFERENCE},
        "intent": {"kind": "facts"}}),
    "aedar": ("aedar_http", {
        "resource": "aedar_territorial_aggregate",
        "target": {"kind": "territory", "type": "commune", "id": "sel-c1"},
        "coordinates": {"typequ": ["A104"]},
        "fields": ["measures.count_5_walk_mean"], "intent": {"kind": "facts"}}),
}

# The ranked comparison each family publishes, where it publishes one.
CASE_COMPARISON = {
    "owned_series": {
        "resource": "prix_m2",
        "target": {"kind": "territory", "type": "commune", "id": "cohort-c1"},
        "intent": {"kind": "fixed_comparison", "context": "default"}},
    "named_reference": {
        "resource": "raccordement_courbe",
        "target": {"kind": "territory", "type": "commune", "id": "35238"},
        "intent": {"kind": "fixed_comparison", "context": "default"}},
    "aedar": {
        "resource": "aedar_territorial_aggregate",
        "target": {"kind": "territory", "type": "commune", "id": "sel-c1"},
        "coordinates": {"measure": ["meanVolume"]},
        "intent": {"kind": "fixed_comparison", "context": "epci"}},
}


def _answer(client, payload):
    response = client.post("/api/resources/read", json=payload)
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize("family", sorted(CASE_FACTS))
def test_one_envelope_carries_the_same_facts_as_its_pre_t1_shapes(
        family, request, base_api_tree):
    fixture_name, facts_payload = CASE_FACTS[family]
    fixture = request.getfixturevalue(fixture_name)
    env = request.getfixturevalue("canonical_db_env")
    client = fixture.client if fixture_name == "cohort_http" else fixture
    payloads = [facts_payload]
    if family in CASE_COMPARISON:
        payloads.append(CASE_COMPARISON[family])

    base = _base_reads(base_api_tree, env["read_dsn"], payloads)
    assert [answer["status"] for answer in base] == [200] * len(payloads), base

    assert _new_facts(_answer(client, facts_payload)) == _base_facts(base[0]["body"]), family
    if family in CASE_COMPARISON:
        assert (_comparison_result(_answer(client, payloads[1]))
                == _comparison_result(base[1]["body"])), family
