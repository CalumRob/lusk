"""§5.1 fact parity: the one envelope carries the facts its shapes carried (#1228 T1).

T1 replaces the per-shape response containers with one ``result`` row array and
removes every shape word. ADR-0050's migration rule is that every fact stays
identical. This guarded proof answers the same reads twice against the same
seeded schema:

* this checkout answers in the new envelope;
* the real pre-T1 base — the pinned commit ``dc45e843`` — answers in the
  pre-T1 envelope, its readers taken from that git object with ``git archive``
  and run in a child process.

The base is pinned, not computed as ``git merge-base origin/main HEAD``: after
#1246 merged, the merge base is the T1 merge itself, so a runtime merge base
would compare the new contract with itself. T1 is not deployed live yet, so this
proof stays until it is.

Each answer is normalised to the same fact tuples: territory, Cellule
coordinates, value, status, observation period, label, unit, completeness,
denominator semantics, state role, support/denominator counts,
availability/reason, the membership anchor facts, and the FULL provenance
record (source identity, one label — the base's ``source_name`` is mapped to the
new ``name`` explicitly — vintage, version and both dates). A comparison result
is compared as the one result it already was, ranks included. Only the envelope
may differ; not a fact, and not a missing family: each case asserts the expected
fact count.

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
REFERENCE = "bretagne_all_assessed_communes_mean"
# The last main commit before T1 (#1228) landed. Pin it: a runtime
# `git merge-base origin/main HEAD` became the T1 merge itself after #1246, and
# would compare the new contract with itself. The base tree cache stays keyed
# by this ref; a missing object fails in `_base_api_tree` rather than skipping.
BASE_REF = "dc45e843"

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


def _source_record(source):
    """One provenance record, the base's `source_name` mapped to the new `name`."""
    if not isinstance(source, dict):
        return None
    name = source.get("name")
    if name is None:
        name = source.get("source_name")
    version = source.get("version")
    if version is None:
        version = source.get("source_version")
    return (source.get("source_id"), name, source.get("vintage_id"), version,
            source.get("reference_date"), source.get("publication_date"))


def _sources(values):
    if not isinstance(values, list):
        return ()
    return tuple(sorted(record for record in (_source_record(source) for source in values)
                        if record is not None))


def _body_unit(body):
    unit = body.get("unit")
    if unit is None and isinstance(body.get("descriptor"), dict):
        unit = body["descriptor"].get("unit")
    return unit


def _body_completeness(body):
    completeness = body.get("completeness")
    if completeness is None and isinstance(body.get("descriptor"), dict):
        completeness = body["descriptor"].get("completeness")
    return completeness


def _fact(*, territory, cellule, value, status, observation_period, sources,
          support_count, denominator_count, availability, missing_reason,
          label=None, unit=None, completeness=None, denominator_semantics=None,
          state_role=None, anchor_count=None, anchor=None, relation=None, rider=None):
    return (
        territory[0], territory[1], cellule,
        value, status, observation_period, label, unit, completeness,
        denominator_semantics, state_role, _sources(sources),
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
        label=row.get("label"),
        unit=row.get("unit"),
        completeness=row.get("completeness"),
        denominator_semantics=row.get("denominator_semantics"),
        state_role=row.get("state_role"),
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
    """An AEDAR aggregate row: flat reading attributes are T6's remaining scope."""
    measures = row.get("measures")
    return (
        row.get("territory_id"), row.get("territory_type"), row.get("typequ"),
        tuple(sorted((str(key), value) for key, value in (measures or {}).items())),
        row.get("source_id"), row.get("vintage_id"), row.get("source_url"),
        row.get("licence"), row.get("attribution"),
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
    unit = _body_unit(body)
    completeness = _body_completeness(body)
    # A profile's focal cells and a scalar's cohort rows were `observations`.
    for row in body.get("observations", []):
        facts.append(_fact(
            territory=_identity(row.get("territory")) if "territory" in row else target,
            cellule=_cellule(row),
            value=row.get("value"), status=row.get("status"),
            observation_period=row.get("observation_period"),
            label=row.get("label"), unit=row.get("unit"),
            denominator_semantics=row.get("denominator_semantics"),
            state_role=row.get("state_role"),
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
            label=row.get("label"), unit=unit, completeness=completeness,
            denominator_semantics=row.get("denominator_semantics"),
            state_role=row.get("state_role"),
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
                label=point.get("label"), unit=unit, completeness=completeness,
                denominator_semantics=point.get("denominator_semantics"),
                state_role=point.get("state_role"),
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
                label=entry.get("label"), unit=unit, completeness=member.get("completeness"),
                denominator_semantics=entry.get("denominator_semantics"),
                state_role=entry.get("state_role"),
                sources=entry.get("sources"), support_count=None, denominator_count=None,
                availability=member.get("availability"), missing_reason=None,
                anchor_count=summaries.get(entry.get("detail")), rider=entry.get("rider"),
            ))
        for relation in member.get("relationships", []):
            facts.append(_fact(
                territory=_identity(member.get("territory")), cellule=_cellule(relation),
                value=None, status=None, observation_period=None,
                label=relation.get("label"), unit=unit, completeness=member.get("completeness"),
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
            observation_period=None, unit=body.get("unit"),
            sources=body.get("sources"), support_count=body.get("support_count"),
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


# --- T2 (#1229): the one status mapping, old word -> Statut de Cellule ----------
#
# The base answers fact rows with today's vocabulary; this checkout answers with
# the five-word set of ADR-0050 decision 7. The mapping is the whole change:
#
#   measured | suppressed | not_available | unsupported | not_published -> itself
#   missing        (owned-series point or reference with no value)  -> not_available
#   unavailable    (scalar facet with no observation; mean-curve axis) -> not_available
#   <null>         (anchored-membership row: the reading said « member ») -> measured
#
# `<null>` is legal only for membership rows, whose base answered no status at all.
STATUS_MAP = {
    "measured": "measured", "suppressed": "suppressed", "not_available": "not_available",
    "unsupported": "unsupported", "not_published": "not_published",
    "missing": "not_available", "unavailable": "not_available",
}
NULL_STATUS_FAMILIES = {"anchored_membership"}
# family -> the rule its descriptor declares (None: nothing declared, nothing emitted).
DECLARED_RULE = {"scalar": None, "declared_profile": None, "owned_series": "missing",
                 "period_detail": None, "anchored_membership": None,
                 "named_reference": None, "aedar": None}
CELLULE_STATUSES = {"measured", "suppressed", "not_available", "unsupported", "not_published"}
STATUS_INDEX = 4  # position of the status in a comparable fact tuple (`_fact`)
VALUE_INDEX = 3

# family -> the (old, new) status pairs its fixture exercises.
EXPECTED_STATUS_PAIRS = {
    "scalar": {("measured", "measured")},
    "declared_profile": {("measured", "measured")},
    "owned_series": {("measured", "measured"), ("missing", "not_available")},
    "period_detail": {("measured", "measured")},
    "anchored_membership": {(None, "measured")},
    "named_reference": {("measured", "measured")},
    "aedar": set(),
}


def _map_statuses(old_facts, family):
    """The base facts with each status read through the table, plus the pairs seen."""
    if family == "aedar":  # flat aggregate attributes carry no status (T6)
        return sorted(old_facts, key=repr), set()
    mapped, pairs = [], set()
    for fact in old_facts:
        old = fact[STATUS_INDEX]
        if old is None:
            assert family in NULL_STATUS_FAMILIES, (family, fact)
            new = "measured"
        else:
            assert old in STATUS_MAP, (family, old)
            new = STATUS_MAP[old]
        pairs.add((old, new))
        value = fact[VALUE_INDEX]
        if old is None:  # a present membership is the boolean true (ADR-0050 decision 2)
            assert value is None, (family, fact)
            value = True
        mapped.append(fact[:VALUE_INDEX] + (value, new) + fact[STATUS_INDEX + 1:])
    return sorted(mapped, key=repr), pairs


def _assert_one_status_set(new_facts, family):
    """Every new fact reads one of the five words; a value exists if and only if measured."""
    if family == "aedar":
        return
    for fact in new_facts:
        assert fact[STATUS_INDEX] in CELLULE_STATUSES, (family, fact)
        assert (fact[VALUE_INDEX] is not None) == (fact[STATUS_INDEX] == "measured"), (family, fact)


def _git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True,
                          encoding="utf-8", errors="replace")


def _base_ref():
    """The pinned real pre-T1 base (dc45e843), never a runtime merge base."""
    return BASE_REF


def _base_api_tree(base_ref):
    """The base's readers, extracted once per ref under the OS temp directory."""
    target = Path(os.environ.get("TEMP") or "/tmp") / f"lusk-base-api-{base_ref}"
    if (target / "api").is_dir() and (
            target / "pipeline/inst/extdata/semantic-resource-contracts.json").is_file():
        return target
    archive = target / "base.zip"
    target.mkdir(parents=True, exist_ok=True)
    extracted = _git("archive", "--format=zip", "--output", str(archive), base_ref,
                     "api", "pipeline/inst/extdata/semantic-resource-contracts.json",
                     "pipeline/inst/extdata/aedar-typequ-universe.json")
    assert extracted.returncode == 0, (
        f"cannot extract the pre-T1 base {base_ref} with git archive: "
        + extracted.stdout + extracted.stderr)
    assert archive.is_file(), f"git archive produced no bundle for {base_ref}"
    with zipfile.ZipFile(archive) as bundle:
        bundle.extractall(target)
    archive.unlink()
    assert (target / "api" / "main.py").is_file(), (
        f"the extracted pre-T1 base {base_ref} carries no api package")
    return target


@pytest.fixture(scope="session")
def base_api_tree():
    base_ref = _base_ref()
    return base_ref, _base_api_tree(base_ref)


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


# family -> (fixture name, facts read, expected fact count)
CASE_FACTS = {
    "scalar": ("cohort_http", {
        "resource": "densite",
        "target": {"kind": "territory", "type": "commune", "id": "cohort-c1"},
        "intent": {"kind": "facts"}}, 1),
    "declared_profile": ("cohort_http", {
        "resource": "structure_age",
        "target": {"kind": "territory", "type": "commune", "id": "cohort-c1"},
        "intent": {"kind": "facts"}}, 4),
    "owned_series": ("cohort_http", {
        "resource": "prix_m2",
        "target": {"kind": "territory", "type": "commune", "id": "cohort-c1"},
        "intent": {"kind": "facts"}}, 2),
    "period_detail": ("cohort_http", {
        "resource": "subventions_par_domaine",
        "target": {"kind": "territory_cohort", "type": "commune",
                   "department_id": "29", "epci_id": "cohort-e29"},
        "coordinates": {"period": ["2025"], "detail": ["education"]},
        "fields": ["value"], "intent": {"kind": "facts"}}, 1),
    "anchored_membership": ("cohort_http", {
        "resource": "couverture_programmes",
        "target": {"kind": "territory_cohort", "type": "commune",
                   "department_id": "29", "epci_id": "cohort-e29"},
        "coordinates": {"membership": ["ACV"]},
        "fields": ["detail", "label", "rider", "anchor_count", "availability"],
        "intent": {"kind": "facts"}}, 1),
    "named_reference": ("named_reference_http", {
        "resource": "raccordement_reference",
        "target": {"kind": "named_reference", "id": REFERENCE},
        "intent": {"kind": "facts"}}, 3),
    "aedar": ("aedar_http", {
        "resource": "aedar_territorial_aggregate",
        "target": {"kind": "territory", "type": "commune", "id": "sel-c1"},
        "coordinates": {"typequ": ["A104"]},
        "fields": ["measures.count_5_walk_mean"], "intent": {"kind": "facts"}}, 1),
}

# The ranked comparison each family publishes, where it publishes one.
CASE_COMPARISON = {
    "scalar": {
        "resource": "densite",
        "target": {"kind": "territory", "type": "commune", "id": "cohort-c1"},
        "intent": {"kind": "fixed_comparison", "context": "default"}},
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
    base_ref, base_tree = base_api_tree
    fixture_name, facts_payload, expected_facts = CASE_FACTS[family]
    fixture = request.getfixturevalue(fixture_name)
    env = request.getfixturevalue("canonical_db_env")
    client = fixture.client if fixture_name == "cohort_http" else fixture
    payloads = [facts_payload]
    if family in CASE_COMPARISON:
        payloads.append(CASE_COMPARISON[family])

    base = _base_reads(base_tree, env["read_dsn"], payloads)
    assert [answer["status"] for answer in base] == [200] * len(payloads), (
        base_ref, base)

    new_body = _answer(client, facts_payload)
    new_facts = _new_facts(new_body)
    old_facts = _base_facts(base[0]["body"])
    # T2: a resource that declares a Règle d'absence emits it (an owned series
    # declares it in its descriptor); one that declares nothing emits none.
    declared = new_body.get("absence_rule") or (new_body.get("descriptor") or {}).get("absence_rule")
    assert declared == DECLARED_RULE[family], (family, declared)
    assert new_facts, f"{family}: the new envelope carries no fact"
    assert old_facts, f"{family}/{base_ref}: the pre-T1 readers carry no fact"
    assert len(new_facts) == len(old_facts) == expected_facts, family
    # T2 (#1229): every value, version, rank and source stays identical; only the
    # status word moves, by the one documented table.
    mapped_old, pairs = _map_statuses(old_facts, family)
    assert sorted(new_facts, key=repr) == mapped_old, (family, base_ref)
    assert pairs == EXPECTED_STATUS_PAIRS[family], (family, pairs)
    _assert_one_status_set(new_facts, family)
    if family in CASE_COMPARISON:
        assert (_comparison_result(_answer(client, payloads[1]))
                == _comparison_result(base[1]["body"])), (family, base_ref)


# --- T2 (#1229): the AEDAR territory summary reading ---------------------------
#
# The summary store records ``available`` / ``unavailable`` (its comparison-outcome
# column, T2b). Read as a fact, that word is the reading's Statut de Cellule.
SUMMARY_STATUS_MAP = {"available": "measured", "unavailable": "not_available"}


@pytest.mark.parametrize("target_id,old,new", [
    ("sel-c1", "available", "measured"), ("sel-c4", "unavailable", "not_available")])
def test_the_aedar_summary_reading_maps_its_stored_word_to_the_cellule_status(
        target_id, old, new, aedar_http, canonical_db_env, base_api_tree):
    from api.tests.integration.test_aedar_selected_comparison_http import _summary_item

    base_ref, base_tree = base_api_tree
    payload = _summary_item(target_id=target_id, measures=("meanVolume",))
    base = _base_reads(base_tree, canonical_db_env["read_dsn"], [payload])
    assert base[0]["status"] == 200, base
    old_reading = base[0]["body"]["readings"][0]  # the base's envelope named them `readings`
    new_body = _answer(aedar_http, payload)
    new_reading = new_body["result"][0]
    assert old_reading["status"] == old and new_reading["status"] == new
    assert SUMMARY_STATUS_MAP[old] == new
    # Everything but the status word is the same reading, value included.
    assert {**old_reading, "status": None} == {**new_reading, "status": None}
    assert (new_reading["value"] is not None) == (new == "measured")
    assert {key: value for key, value in base[0]["body"].items() if key != "readings"} == {
        key: value for key, value in new_body.items() if key != "result"}
