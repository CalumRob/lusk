"""Capture public scalar HTTP envelopes from the guarded SQL fixture for the app bridge.

The capture posts exactly the request the app sends (``contract:
semantic-read-batch-v2`` and the request-correlated ids
``semantic-<index>-<resource>``), so each artefact is the real public API answer
and ``native-scalar-api-bridge.spec.ts`` replays it verbatim: no body the API
did not produce, no v1 -> v2 conversion in the spec. Each scenario writes the
tracked fixture of the same name
(``app/src/__tests__/fixtures/native-scalar-<scenario>-api.json``); regenerate
them by running this module through the guarded runner and copying the written
files unchanged.
"""

import json

import pytest
from api.tests.integration.resource_publication_fixtures import publish_indicator
from api.tests.integration.test_postgres_publication import canonical_db_env

pytestmark = pytest.mark.integration

BATCH_CONTRACT = "semantic-read-batch-v2"
REGION = "53"

COMMUNES = [
    {"territoire": "29001", "type": "commune", "nom": "Focal", "departement": "29",
     "epci": "E1", "classe_densite_code": "D1"},
    {"territoire": "29002", "type": "commune", "nom": "Peer", "departement": "29",
     "epci": "E2", "classe_densite_code": "D2"},
    {"territoire": "22001", "type": "commune", "nom": "Outside", "departement": "22",
     "epci": "E3", "classe_densite_code": "D2"},
]
EPCIS = [
    {"territoire": "200000001", "type": "epci", "nom": "Focal", "departement": None,
     "epci": None, "classe_densite_code": None},
    {"territoire": "200000002", "type": "epci", "nom": "Peer", "departement": None,
     "epci": None, "classe_densite_code": None},
]
DEPARTEMENTS = [
    {"territoire": "22", "type": "departement", "nom": "Focal", "departement": None,
     "epci": None, "classe_densite_code": None},
    {"territoire": "29", "type": "departement", "nom": "Peer", "departement": None,
     "epci": None, "classe_densite_code": None},
]

# scenario -> (level, focal id, [(territory id, value, status)])
SCENARIOS = {
    "commune": ("commune", "29001", [("29001", 100, "measured"), ("29002", 100, "measured")]),
    "epci": ("epci", "200000001", [("200000001", 100, "measured"), ("200000002", 50, "measured")]),
    "departement": ("departement", "22", [("22", 100, "measured"), ("29", 50, "measured")]),
    "commune-one": ("commune", "29001", [("29001", 100, "measured"), ("29002", None, "not_available")]),
    "commune-outside-missing-focal": ("commune", "22001",
                                      [("29001", 100, "measured"), ("29002", 80, "measured")]),
    "commune-unavailable": ("commune", "29001",
                            [("29001", None, "suppressed"), ("29002", None, "not_available")]),
}


@pytest.mark.parametrize("scenario", list(SCENARIOS))
def test_capture_native_scalar_page_batches(canonical_db_env, tmp_path, scenario):
    import psycopg
    from fastapi.testclient import TestClient
    from psycopg_pool import ConnectionPool
    from api import main

    level, focal_id, observations = SCENARIOS[scenario]
    territories = {"commune": COMMUNES, "epci": EPCIS, "departement": DEPARTEMENTS}[level]

    with psycopg.connect(canonical_db_env["publish_dsn"]) as conn:
        reference_rows = 0
        if level == "commune":
            for department_id in {territory["departement"] for territory in territories}:
                conn.execute("""INSERT INTO territory_reference(territory_id,territory_type,name)
                    VALUES (%s,'departement',%s)""", (department_id, f"Département {department_id}"))
                reference_rows += 1
            for territory in territories:
                conn.execute("""INSERT INTO territory_reference(territory_id,territory_type,name,department_id,epci_id,density_class_code)
                    VALUES (%s,'commune',%s,%s,%s,%s)""", (territory["territoire"], territory["nom"],
                    territory["departement"], territory["epci"], territory["classe_densite_code"]))
                reference_rows += 1
        else:
            for territory in territories:
                conn.execute("""INSERT INTO territory_reference(territory_id,territory_type,name)
                    VALUES (%s,%s,%s)""", (territory["territoire"], level, territory["nom"]))
                reference_rows += 1
            # The fixed same-level comparison resolves its group from the one region.
            conn.execute("""INSERT INTO territory_reference(territory_id,territory_type,name)
                VALUES (%s,'region','Bretagne')""", (REGION,))
            reference_rows += 1
        conn.execute("INSERT INTO table_publication(table_name,content_version,row_count) VALUES ('territory_reference','ref-v1',%s)",
            (reference_rows,))
        conn.execute("INSERT INTO source_dataset VALUES ('serie_historique','Historical population')")
        conn.execute("""INSERT INTO source_vintage(source_id,vintage_id,version,reference_date,publication_date)
            VALUES ('serie_historique','serie_historique','2023','2023-01-01','2025-01-01')""")
        conn.execute("""INSERT INTO scalar_descriptor(indicator_id,theme_id,label,unit,direction,comparison_facet,
            allowed_levels,denominator_semantics,completeness,descriptor_version)
            VALUES ('densite','demographie','Densité de population','hab/km²','high','densite',
            ARRAY['commune','epci','departement','region'],'population municipale','sparse','densite-native-d1')""")
        conn.execute("INSERT INTO scalar_descriptor_source VALUES ('densite','serie_historique')")
        for territory_id, value, status in observations:
            conn.execute("""INSERT INTO scalar_observation(indicator_id,territory_id,territory_type,value,status)
                VALUES ('densite',%s,%s,%s,%s)""", (territory_id, level, value, status))
            conn.execute("""INSERT INTO scalar_observation_source(indicator_id,territory_id,source_id,vintage_id)
                VALUES ('densite',%s,'serie_historique','serie_historique')""", (territory_id,))
        if level != "commune":
            # The published same-level comparison the fixed intent reads: the
            # independent seed ranks the 100 above the 50, median 75.
            conn.execute("""INSERT INTO scalar_comparison_group(comparison_context,group_id,territory_type,
                indicator_id,statistic,median,member_count,eligible_count,missing_count,lineage_source_count)
                VALUES ('same_level',%s,%s,'densite','median',75,2,2,0,1)""", (REGION, level))
            for (territory_id, value, status), rank in zip(observations, (1, 2)):
                conn.execute("""INSERT INTO scalar_comparison_territory(comparison_context,group_id,
                    territory_type,indicator_id,territory_id,value,status,rank,tie_count,rank_size)
                    VALUES ('same_level',%s,%s,'densite',%s,%s,%s,%s,1,2)""",
                    (REGION, level, territory_id, value, status, rank))
            conn.execute("""INSERT INTO comparison_source_lineage(comparison_family,comparison_context,
                group_id,territory_type,facet_id,source_id,vintage_id,comparison_content_version)
                VALUES ('scalar','same_level',%s,%s,'densite','serie_historique','serie_historique',
                'densite-comparison-v1')""", (REGION, level))
            conn.execute("""INSERT INTO scalar_resource_comparison_publication(indicator_id,content_version,
                scalar_content_version,reference_content_version,group_row_count,territory_row_count,
                lineage_row_count) VALUES ('densite','densite-comparison-v1','densite-v1','ref-v1',1,2,1)""")
        publish_indicator(conn, "densite", "scalar", "densite-v1",
                          reference_content_version="ref-v1")

    pool = ConnectionPool(conninfo=canonical_db_env["read_dsn"], min_size=0, max_size=1,
                          open=True, kwargs={"autocommit": True})
    previous = main.app.dependency_overrides.get(main.get_repository)
    main.app.dependency_overrides[main.get_repository] = lambda: main.ReadRepository(pool)
    try:
        with TestClient(main.app) as client:
            catalogue = client.get("/api/resources")
            assert catalogue.status_code == 200, catalogue.text

            def read(item):
                # The app's own request: the v2 contract and its correlated id.
                request = {"contract": BATCH_CONTRACT,
                           "items": [{**item, "id": "semantic-0-densite"}]}
                response = client.post("/api/resources/read-batch", json=request)
                return {"request": request, "response_status": response.status_code,
                    "response": response.json()}

            cohort_target = {"kind": "territory_cohort", "type": level,
                             "department_id": "29" if level == "commune" else None, "epci_id": None}
            cohort = read({"resource": "densite", "target": cohort_target,
                "fields": ["value"], "intent": {"kind": "facts"}})
            assert cohort["response_status"] == 200, cohort
            members = [row["territory"] for row in cohort["response"]["results"][0]["data"]["result"]]
            focal = read({"resource": "densite", "target": {"kind": "territory", "type": level, "id": focal_id},
                "fields": ["value"], "intent": {"kind": "facts"}})
            comparison_fields = ["median", "rank", "rank_size", "eligible_count", "selected_member_count",
                "missing_count", "member_ranks"]
            if level == "commune":
                selected = [{"type": row["type"], "id": row["id"]} for row in members]
                intent = {"kind": "selected_comparison", "members": selected}
            else:
                intent = {"kind": "fixed_comparison", "context": "default"}
            comparison = read({"resource": "densite", "target": {"kind": "territory", "type": level, "id": focal_id},
                "fields": comparison_fields, "intent": intent})
        assert comparison["response_status"] == 200, comparison
        for capture in (cohort, focal, comparison):
            assert capture["request"]["contract"] == BATCH_CONTRACT
            if capture["response_status"] == 200:
                assert capture["response"]["contract"] == BATCH_CONTRACT, capture
        result = comparison["response"]["results"][0]["data"]["result"]
        if scenario == "commune-one":
            assert result["eligible_count"] == 1 and result["median"] == 100
            assert result["member_ranks"] == [
                {"territory_id": "29001", "rank": 1, "rank_size": 1, "rank_ties": 1},
                {"territory_id": "29002", "rank": None, "rank_size": None, "rank_ties": None},
            ]
        elif scenario == "commune-outside-missing-focal":
            assert result["focal_in_selection"] is False and result["rank"] is None
            assert focal["response_status"] == 404
        elif scenario == "commune-unavailable":
            assert result["status"] == "unavailable" and result["eligible_count"] == 0
            assert result["median"] is None and all(row["rank"] is None for row in result["member_ranks"])
        elif scenario == "commune":
            assert result["eligible_count"] == 2 and result["median"] == 100 and result["rank"] == 1
        else:
            assert result["eligible_count"] == 2 and result["median"] == 75
            assert [(row["territory_id"], row["rank"]) for row in result["member_ranks"]] == [
                (observations[0][0], 1), (observations[1][0], 2)]
        capture = {"level": level, "catalogue": catalogue.json(), "territories": territories,
            "cohort": cohort, "focal": focal, "comparison": comparison}
        output = tmp_path / f"native-scalar-{scenario}-api.json"
        output.write_text(json.dumps(capture, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"Guarded native scalar HTTP capture: {output}", flush=True)
    finally:
        if previous is None:
            main.app.dependency_overrides.pop(main.get_repository, None)
        else:
            main.app.dependency_overrides[main.get_repository] = previous
        pool.close()
