"""A published duration series accepts its public minute, never its stored key (#1204).

The producer declares public minutes; ``series_dataset_descriptor`` stores the
same points as ``tNNNN`` keys. Discovery, the request grammar and the reader
must all speak the public value, and a read coordinate must address the stored
point. The strict HTTP sweep derives its coordinate from discovery, so this
proof walks exactly that path on a real guarded PostgreSQL publication.
"""

from __future__ import annotations

import pytest

from api.tests.integration.resource_publication_fixtures import publish_indicator
# The guarded schema fixture is module-local there; its cleanup opt-in
# (LUSK_RETAIN_SCHEMA) must be the one this proof honours.
from api.tests.integration.test_postgres_publication import canonical_db_env  # noqa: F401

pytestmark = pytest.mark.integration

AXIS_KEYS = ["t0000", "t0015", "t0360"]
PUBLIC_MINUTES = [0, 15, 360]
DATASET = "raccordement_courbe"
REFERENCE = "bretagne_all_assessed_communes_mean"
TERRITORIES = (
    ("35238", "commune", "35", "243500139", "D1"),
    ("35001", "commune", "35", "243500139", "D1"),
    ("35002", "commune", "35", "243500139", "D1"),
    ("22001", "commune", "22", "243500140", "D2"),
    ("243500139", "epci", "35", None, None),
    ("35", "departement", None, None, None),
    ("53", "region", None, None, None),
)


def _publish_public_axis_series(pub):
    for territory_id, territory_type, department, epci, density in TERRITORIES:
        pub.execute("""INSERT INTO territory_reference(territory_id,territory_type,name,
            department_id,epci_id,density_class_code) VALUES(%s,%s,%s,%s,%s,%s)""",
            (territory_id, territory_type, f"Fixture {territory_id}",
             department, epci, density))
    pub.execute("INSERT INTO table_publication(table_name,content_version,row_count) "
                "VALUES('territory_reference','ref-v1',%s)", (len(TERRITORIES),))
    pub.execute("""INSERT INTO series_dataset_publication(dataset_id,content_version,
        reference_content_version,row_count) VALUES(%s,'series-v1','ref-v1',15)""", (DATASET,))
    pub.execute("""INSERT INTO series_dataset_descriptor(dataset_id,indicator_id,axis_kind,
        axis_values,axis_numeric_values,completeness,comparison_point,label,unit,direction,
        allowed_levels,descriptor_version,active_read_route,theme_id,comparison_statistic,
        comparison_scope,observation_period_kind,absence_semantics)
        VALUES(%s,%s,'duration_minute',%s,%s,'dense_complete','t0015','Courbe raccordement',
        %s,'high',ARRAY['commune'],'fixture-descriptor',true,
        'mobilite','median','default_group','snapshot_date','unavailable')""",
        (DATASET, DATASET, AXIS_KEYS, PUBLIC_MINUTES, "%"))
    pub.execute("""INSERT INTO series_provenance_revision VALUES('fixture-revision',
        'fixture_source','fixture-vintage','Fixture source','Fixture dataset','fixture-version',
        '2026-01-02','2026-07-03','fixture-hash')""")
    for territory_id, territory_type, *_rest in TERRITORIES[:4]:
        for ordinal, axis in enumerate(AXIS_KEYS):
            pub.execute("""INSERT INTO series_dataset_observation(dataset_id,indicator_id,
                territory_id,territory_type,axis_value,observation_period,value,status)
                VALUES(%s,%s,%s,%s,%s,'2026-09-16',%s,'measured')""",
                (DATASET, DATASET, territory_id, territory_type, axis, 0.2 + ordinal / 10))
            pub.execute("INSERT INTO series_observation_provenance VALUES(%s,%s,%s,%s,"
                        "'fixture-revision')", (DATASET, DATASET, territory_id, axis))
    pub.execute("""INSERT INTO series_named_reference_descriptor VALUES(%s,%s,%s,
        'Bretagne — moyenne des courbes communales','analytical_reference',
        'mean_all_assessed_communes',true,'raccordement_reference',true)""",
        (DATASET, DATASET, REFERENCE))
    for ordinal, axis in enumerate(AXIS_KEYS):
        pub.execute("""INSERT INTO series_named_reference(dataset_id,indicator_id,reference_id,
            axis_value,observation_period,value,status)
            VALUES(%s,%s,%s,%s,'2026-09-16',%s,'measured')""",
            (DATASET, DATASET, REFERENCE, axis, 0.1 + ordinal / 10))
        pub.execute("INSERT INTO series_named_reference_provenance VALUES(%s,%s,%s,%s,"
                    "'fixture-revision')", (DATASET, DATASET, REFERENCE, axis))
    members = ["35238", "35001", "35002"]
    context, group, level = "density_class", "D1", "commune"
    pub.execute("""INSERT INTO ordered_series_comparison_publication(dataset_id,indicator_id,
        content_version,ordered_series_content_version,reference_content_version,
        group_row_count,territory_row_count,lineage_row_count,comparison_axes)
        VALUES(%s,%s,'fixture-comparison','series-v1','ref-v1',3,9,3,%s)""",
        (DATASET, DATASET, AXIS_KEYS))
    for ordinal, axis in enumerate(AXIS_KEYS):
        values = [0.2 + ordinal / 10 + index / 100 for index in range(len(members))]
        median = sorted(values)[len(values) // 2]
        pub.execute("""INSERT INTO ordered_series_comparison_group VALUES(%s,%s,%s,%s,%s,%s,
            'median',%s,%s,%s,0,1)""",
            (DATASET, DATASET, context, group, level, axis, median,
             len(members), len(members)))
        for member, value in zip(members, values):
            rank = 1 + sum(other > value for other in values)
            pub.execute("""INSERT INTO ordered_series_comparison_territory VALUES(%s,%s,%s,%s,
                %s,%s,%s,%s,'measured',%s,1,%s)""",
                (DATASET, DATASET, context, group, level, axis, member, value,
                 rank, len(members)))
        pub.execute("""INSERT INTO ordered_series_comparison_lineage VALUES(%s,%s,%s,%s,%s,
            %s,'fixture-revision')""", (DATASET, DATASET, context, group, level, axis))
    publish_indicator(pub, DATASET, "owned_series", "series-v1",
                      reference_content_version="ref-v1", publication_id=DATASET)


def test_published_duration_series_accepts_the_public_minute(canonical_db_env):
    import psycopg
    from psycopg_pool import ConnectionPool
    from fastapi.testclient import TestClient
    from api import main

    with psycopg.connect(canonical_db_env["publish_dsn"]) as pub:
        _publish_public_axis_series(pub)

    pool = ConnectionPool(conninfo=canonical_db_env["read_dsn"], min_size=0, max_size=1,
                          open=True, kwargs={"autocommit": True})
    previous = main.app.dependency_overrides.get(main.get_repository)
    main.app.dependency_overrides[main.get_repository] = lambda: main.ReadRepository(pool)
    focal = {"kind": "territory", "type": "commune", "id": "35238"}
    try:
        with TestClient(main.app) as client:
            discovery = client.get("/api/resources")
            assert discovery.status_code == 200, discovery.text
            resources = {resource["resource_id"]: resource
                         for resource in discovery.json()["resources"]}
            for resource_id in (DATASET, "raccordement_reference"):
                advertised = dict(resources[resource_id]["axis_values"])["duration_minute"]
                assert advertised == ["0", "15", "360"], resource_id
            assert "t0000" not in dict(resources[DATASET]["axis_values"])["duration_minute"]
            assert resources[DATASET]["cellule"] is None

            full = client.post("/api/resources/read", json={
                "resource": DATASET, "target": focal, "intent": {"kind": "facts"}})
            assert full.status_code == 200, full.text
            assert [point["axis"] for point in full.json()["points"]] == AXIS_KEYS

            facts = client.post("/api/resources/read", json={
                "resource": DATASET, "target": focal,
                "coordinates": {"duration_minute": ["0"]},
                "intent": {"kind": "facts"}})
            assert facts.status_code == 200, facts.text
            assert [point["axis"] for point in facts.json()["points"]] == ["t0000"]
            assert facts.json()["axis_numeric_values"] == PUBLIC_MINUTES

            fixed = client.post("/api/resources/read", json={
                "resource": DATASET, "target": focal,
                "coordinates": {"duration_minute": ["15"]},
                "intent": {"kind": "fixed_comparison", "context": "default"}})
            assert fixed.status_code == 200, fixed.text
            assert fixed.json()["result"]["median"] is not None

            selected = client.post("/api/resources/read", json={
                "resource": DATASET, "target": focal,
                "coordinates": {"duration_minute": ["15"]},
                "intent": {"kind": "selected_comparison", "members": [
                    {"type": "commune", "id": "35001"},
                    {"type": "commune", "id": "35002"}]}})
            assert selected.status_code == 200, selected.text
            assert selected.json()["result"]["status"] == "available"

            reference = client.post("/api/resources/read", json={
                "resource": "raccordement_reference",
                "target": {"kind": "named_reference", "id": REFERENCE},
                "coordinates": {"duration_minute": ["0"]},
                "intent": {"kind": "facts"}})
            assert reference.status_code == 200, reference.text
            assert [point["axis"] for point in reference.json()["points"]] == ["t0000"]

            cohort = client.post("/api/resources/read", json={
                "resource": DATASET,
                "target": {"kind": "territory_cohort", "type": "commune",
                           "department_id": "35"},
                "coordinates": {"duration_minute": ["15"]},
                "intent": {"kind": "facts"}})
            assert cohort.status_code == 200, cohort.text
            assert cohort.json()["series"]
            assert all([point["axis"] for point in member["points"]] == ["t0015"]
                       for member in cohort.json()["series"])

            stored_key = client.post("/api/resources/read", json={
                "resource": DATASET, "target": focal,
                "coordinates": {"duration_minute": ["t0000"]},
                "intent": {"kind": "facts"}})
            assert stored_key.status_code == 422
            assert "coordinate value is not declared" in stored_key.json()["detail"].lower()
    finally:
        if previous is None:
            main.app.dependency_overrides.pop(main.get_repository, None)
        else:
            main.app.dependency_overrides[main.get_repository] = previous
        pool.close()
