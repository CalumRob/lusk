"""Grammar-declared but unpublished resources fail per item, not as unknown."""

from __future__ import annotations

from contextlib import contextmanager
import json

import pytest
from fastapi.testclient import TestClient

from api import main
from api.repository import ReadRepository
from api.tests.resource_grammar_fixtures import (
    PUBLISHED_SCALAR, SHAPES, five_shape_grammar, semantic_resource_id,
)


PUBLISHED = PUBLISHED_SCALAR
FOCAL = "22001"


class Cursor:
    def __init__(self, rows=()):
        self.rows = list(rows)

    def fetchone(self):
        return self.rows[0] if self.rows else None

    def fetchall(self):
        return self.rows


class Connection:
    def __init__(self):
        self.statements = []

    @contextmanager
    def transaction(self):
        yield self

    def execute(self, sql, params=None):
        self.statements.append(sql)
        normalized = " ".join(sql.split())
        if normalized.startswith("SET TRANSACTION ISOLATION LEVEL"):
            return Cursor()
        if "FROM resource_publication_descriptor" in normalized:
            return Cursor([(
                PUBLISHED, "published-v1", PUBLISHED,
                json.dumps({"kind": "scalar"}), True,
            )])
        if "FROM resource_publication" in normalized:
            requested = set(params[0])
            rows = [(PUBLISHED, "scalar", "published-v1", "ref-v1")] if PUBLISHED in requested else []
            return Cursor(rows)
        # Discovery's seven set-based descriptor prefetches; a scalar resource
        # has no typed descriptor rows.
        if "SELECT dataset_id,theme_id,indicator_id,axis_values,active_read_route FROM series_dataset_descriptor" in normalized:
            return Cursor()
        if "FROM series_named_reference_descriptor d JOIN series_dataset_descriptor s" in normalized:
            return Cursor()
        if "SELECT indicator_id,axis_values FROM series_descriptor" in normalized:
            return Cursor()
        if "SELECT indicator_id,axis_name,axis_key FROM profile_axis" in normalized:
            return Cursor()
        if "SELECT indicator_id,comparison_detail,comparison_sex,comparison_scalar FROM profile_descriptor" in normalized:
            return Cursor()
        if "SELECT indicator_id,detail_key FROM observed_collection_category" in normalized:
            return Cursor()
        if "SELECT DISTINCT indicator_id,observation_period FROM period_detail_observation" in normalized:
            return Cursor()
        if "to_regclass" in normalized:
            return Cursor([(params[0],)])
        if "table_name='territory_reference'" in normalized:
            return Cursor([("ref-v1", 1)])
        if "territory_id=ANY" in normalized:
            return Cursor([(territory_id, "commune") for territory_id in params[0]
                           if territory_id == FOCAL])
        if "FROM profile_descriptor" in normalized:
            return Cursor([(["commune"],)])
        if "SELECT count(*) FROM aedar_territorial_aggregate" in normalized:
            return Cursor([(0,)])
        raise AssertionError(sql)


class Pool:
    def __init__(self):
        self.connection_value = Connection()

    @contextmanager
    def connection(self):
        yield self.connection_value


@pytest.fixture(scope="module")
def grammar(tmp_path_factory):
    return five_shape_grammar(
        tmp_path_factory.mktemp("declared-unpublished-grammar"),
        include_published_scalar=True,
    )


@pytest.fixture
def client(monkeypatch, grammar):
    import api.aedar_reads as aedar_reads

    pool = Pool()
    repository = ReadRepository(pool)
    reader = main.get_semantic_resource_reader()

    def facts(connection, territory_type, territory_id, indicator_id, fields=None, **kwargs):
        if kwargs.get("preflight_only"):
            return 1
        return {"resource": indicator_id, "value": 12}

    def aedar_snapshot(*args, **kwargs):
        if kwargs.get("preflight_only"):
            return 0
        return {"observations": []}

    monkeypatch.setattr(reader, "_indicator_facts_snapshot", facts)
    monkeypatch.setattr(aedar_reads, "_aedar_territorial_aggregate_snapshot", aedar_snapshot)
    main.app.dependency_overrides[main.get_repository] = lambda: repository
    main.app.dependency_overrides[main.get_resource_grammar] = lambda: grammar
    main.app.dependency_overrides[main.get_semantic_resource_reader] = lambda: reader
    try:
        yield TestClient(main.app)
    finally:
        main.app.dependency_overrides.clear()


def request(resource_id):
    return {
        "resource": resource_id,
        "target": {"kind": "territory", "type": "commune", "id": FOCAL},
        "intent": {"kind": "facts"},
    }


@pytest.mark.parametrize(("kind", "family", "relation"), SHAPES)
def test_declared_but_unpublished_single_read_is_typed_unavailable(client, kind, family, relation):
    resource_id = semantic_resource_id(kind)

    response = client.post("/api/resources/read", json=request(resource_id))

    assert response.status_code == 503, response.text
    assert response.json()["detail"] == "Resource publication is unavailable"


@pytest.mark.parametrize(("kind", "family", "relation"), SHAPES)
def test_declared_but_unpublished_batch_item_does_not_block_published_sibling(
        client, kind, family, relation):
    resource_id = semantic_resource_id(kind)

    response = client.post("/api/resources/read-batch", json={
        "contract": "semantic-read-batch-v2",
        "items": [
            {"id": "missing", **request(resource_id)},
            {"id": "published", **request(PUBLISHED)},
        ],
    })

    assert response.status_code == 200, response.text
    missing, published = response.json()["results"]
    assert missing == {
        "id": "missing", "resource": resource_id, "status": "publication_unavailable",
        "reason": "publication_absent", "family": family,
    }
    assert published["id"] == "published"
    assert published["resource"] == PUBLISHED
    assert published["status"] == "available"
    assert published["data"]["value"] == 12


@pytest.mark.parametrize(("kind", "family", "relation"), SHAPES)
def test_never_declared_identity_remains_request_wide_422(client, kind, family, relation):
    response = client.post("/api/resources/read-batch", json={
        "contract": "semantic-read-batch-v2",
        "items": [
            {"id": "unknown", **request("never_declared")},
            {"id": "published", **request(PUBLISHED)},
        ],
    })

    assert response.status_code == 422, response.text
    assert response.json()["detail"] == "unknown semantic resource"


def test_declared_but_unpublished_keeps_hard_territory_errors(client):
    missing_focal = client.post("/api/resources/read", json=request("declared_scalar") | {
        "target": {"kind": "territory", "type": "commune", "id": "missing"},
    })
    missing_member = client.post("/api/resources/read", json=request("declared_scalar") | {
        "intent": {"kind": "selected_comparison", "members": [
            {"type": "commune", "id": FOCAL}, {"type": "commune", "id": "missing"},
        ]},
    })
    wrong_member_type = client.post("/api/resources/read", json=request("declared_scalar") | {
        "intent": {"kind": "selected_comparison", "members": [
            {"type": "epci", "id": FOCAL},
        ]},
    })

    assert missing_focal.status_code == 404
    assert missing_focal.json()["detail"] == "Focal territory not found"
    assert missing_member.status_code == 404, missing_member.text
    assert missing_member.json()["detail"] == "Selected comparison territory not found: commune/missing"
    assert wrong_member_type.status_code == 422


@pytest.mark.parametrize(("kind", "family", "relation"), SHAPES)
def test_discovery_still_lists_only_live_version_bound_resources(client, kind, family, relation):
    response = client.get("/api/resources")

    assert response.status_code == 200, response.text
    assert [row["resource_id"] for row in response.json()["resources"]] == [PUBLISHED]
