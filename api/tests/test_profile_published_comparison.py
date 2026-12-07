import pytest
from fastapi import HTTPException

from api import snapshot_reads as main


class Cursor:
    def __init__(self, row=None, rows=()):
        self.row, self.rows = row, list(rows)

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


PROFILE = {"indicator": "housing_profile", "label": "Housing", "unit": "%",
    "descriptor_version": "pd1", "comparison_scalar": None,
    "comparison_point": {"detail": "old", "sex": None, "direction": "low"},
    "denominator_semantics": "stock", "cells": [{"detail": "old", "sex": None, "unit": "%"}]}


_DEFAULT = object()


class DetailConnection:
    def __init__(self, *, marker=_DEFAULT, members=("c1", "c2"), group=None, territory=None,
                 member_rows=None):
        self.marker = (("pub-v1", "profile-v1", "ref-v1", 1, len(members), "profile-v1", "ref-v1")
            if marker is _DEFAULT else marker)
        self.members, self.sql, self.comparison_rows_returned = members, [], 0
        self.group = ([("housing_profile", "old", "", "median", 20.0, len(members), len(members), 0, 1, "profile-v1", "ref-v1")]
            if group is None else group)
        self.territory = ([("housing_profile", "old", "", "c1", 10.0, "measured", 1, 1, len(members), "profile-v1", "ref-v1")]
            if territory is None else territory)
        self.group = [row if len(row) > 11 else (*row,
            (row[6] == 0 and row[4] is None) or (row[6] > 0 and row[4] is not None))
            for row in self.group]
        self.territory = [row if len(row) > 11 else (*row,
            ((row[5] == "measured" and all(value is not None for value in (row[4],row[6],row[7],row[8]))) or
             (row[5] != "measured" and all(value is None for value in (row[4],row[6],row[7],row[8])))))
            for row in self.territory]
        self.member_rows = ([("housing_profile", "old", "", member_id, "measured",
            index + 1, 1, len(members), "profile-v1", "ref-v1", True)
            for index, member_id in enumerate(members)] if member_rows is None else member_rows)

    def execute(self, sql, params=None):
        self.sql.append((sql, params))
        if "to_regclass('profile_resource_comparison_publication')" in sql:
            return Cursor(("profile_resource_comparison_publication",))
        if "FROM resource_publication" in sql:
            return Cursor(rows=[(params[0][0], "declared_profile", "profile-v1", "ref-v1")])
        if "SELECT content_version" in sql and "territory_reference" in sql:
            return Cursor(("ref-v1",))
        if "FROM profile_resource_comparison_publication" in sql:
            return Cursor() if self.marker is None else Cursor(rows=[("housing_profile", *self.marker)])
        if "WHERE d.table_name='declared_profile'" in sql:
            return Cursor(("profile-v1", "ref-v1"))
        if "FROM profile_comparison_publication" in sql and "WHERE singleton" in sql:
            return Cursor((self.marker[0],) if self.marker else ())
        if "FROM profile_comparison_group" in sql:
            self.comparison_rows_returned += len(self.group)
            return Cursor(rows=self.group)
        if "FROM profile_comparison_territory" in sql:
            if "territory_id=ANY(%s)" in sql:
                self.comparison_rows_returned += len(self.member_rows)
                return Cursor(rows=self.member_rows)
            assert "territory_id=%s" in sql
            self.comparison_rows_returned += len(self.territory)
            return Cursor(rows=self.territory)
        if "FROM comparison_source_lineage l" in sql:
            return Cursor(rows=[("housing_profile", "housing", "2024", "Housing", "2024", None, None, "pub-v1")])
        if "FROM profile_observation_source" in sql:
            return Cursor()
        if "SELECT DISTINCT p.indicator_id,os.source_id" in sql:
            return Cursor()
        raise AssertionError(sql)


def test_fixed_detail_uses_published_statistics_and_only_reads_focal_row():
    conn = DetailConnection()
    result = main._published_profile_comparison_results(conn, [PROFILE],
        ("density_class", "A", "commune"), "commune", ("c1", "c2"), "c1")
    assert result["housing_profile"]["median"] == 20.0
    assert result["housing_profile"]["rank_ties"] == 1
    assert "missing_count" not in result["housing_profile"]
    sql = [statement for statement, _ in conn.sql]
    assert not any("count(" in statement.lower() for statement in sql)
    assert not any("o.value" in statement and "profile_observation o" in statement for statement in sql)
    territory_read = next((statement, params) for statement, params in conn.sql
        if "FROM profile_comparison_territory" in statement)
    assert "territory_id=%s" in territory_read[0]
    assert territory_read[1][8] == "c1"


def test_fixed_detail_selection_projects_result_columns_in_published_sql():
    conn=DetailConnection()
    result=main._published_profile_comparison_results(conn,[PROFILE],
        ("density_class","A","commune"),"commune",("c1","c2"),"c1",
        selected_fields=("median",))["housing_profile"]
    assert result["median"]==20.0 and result["status"]=="available"
    assert not {"focal_value","rank","rank_size","rank_ties","eligible_count"} & set(result)
    group_sql,group_params=next((sql,params) for sql,params in conn.sql if "FROM profile_comparison_group" in sql)
    focal_sql,focal_params=next((sql,params) for sql,params in conn.sql if "FROM profile_comparison_territory" in sql)
    assert "CASE WHEN %s THEN median" in group_sql and group_params[0] is True
    assert all(value is False for value in focal_params[:4])


def test_fixed_detail_returns_peer_ranks_only_when_the_field_is_requested():
    conn = DetailConnection()
    result = main._published_profile_comparison_results(conn, [PROFILE],
        ("density_class", "A", "commune"), "commune", ("c1", "c2"), "c1",
        selected_fields=("median", "member_ranks"))["housing_profile"]
    assert [(row["territory_id"], row["rank"], row["rank_size"], row["rank_ties"])
            for row in result["member_ranks"]] == [("c1", 1, 2, 1), ("c2", 2, 2, 1)]
    peer_sql, peer_params = next((sql, params) for sql, params in conn.sql
        if "territory_id=ANY(%s)" in sql and "FROM profile_comparison_territory" in sql)
    assert "rank,tie_count,rank_size" in peer_sql.replace(" ", "")
    assert peer_params[4] == ["c1", "c2"]


def test_fixed_detail_default_response_does_not_expand_with_cohort_rank_arrays():
    conn = DetailConnection()
    result = main._published_profile_comparison_results(conn, [PROFILE],
        ("density_class", "A", "commune"), "commune", ("c1", "c2"), "c1")["housing_profile"]
    assert "member_ranks" not in result
    assert not any("territory_id=ANY(%s)" in sql for sql, _ in conn.sql
        if "FROM profile_comparison_territory" in sql)


def test_fixed_detail_reconciles_peer_status_counts_with_published_group():
    conn = DetailConnection(member_rows=[
        ("housing_profile", "old", "", "c1", "measured", 1, 1, 2, "profile-v1", "ref-v1", True),
        ("housing_profile", "old", "", "c2", "not_available", None, None, None,
         "profile-v1", "ref-v1", True),
    ])
    with pytest.raises(HTTPException) as error:
        main._published_profile_comparison_results(conn, [PROFILE],
            ("density_class", "A", "commune"), "commune", ("c1", "c2"), "c1",
            selected_fields=("median", "member_ranks"))
    assert error.value.status_code == 503


def test_profile_comparison_rejects_scalar_only_field_before_publication_reads():
    conn=DetailConnection()
    with pytest.raises(HTTPException) as error:
        main._published_profile_comparison_results(conn,[PROFILE],
            ("density_class","A","commune"),"commune",("c1","c2"),"c1",
            selected_fields=("mean",))
    assert error.value.status_code==422
    assert not any("FROM profile_comparison_group" in sql for sql,_ in conn.sql)


def test_selected_detail_profile_keeps_support_count_internal_only(monkeypatch):
    # #1340: profiles are detail-backed (no scalar-backed borrowed ranking).
    profile={"indicator":"housing_profile","label":"Housing","unit":"%",
        "descriptor_version":"pd1",
        "denominator_semantics":"stock","comparison_point":{"detail":"old","sex":None,"direction":"high"},
        "cells":[{"detail":"old","sex":None,"unit":"%","scope":"commune","value":10.0,"status":"measured"}]}
    class Connection:
        def execute(self,sql,params=None):
            if "FROM resource_publication p" in sql:
                return Cursor(rows=[("housing_profile","declared_profile","profile-v1","ref-v1")])
            if "table_name='territory_reference'" in sql:
                return Cursor(row=("ref-v1",))
            raise AssertionError(sql)
    received={}
    def published(_conn,_profiles,_context,_cohort_type,_members,_territory_id,
                  *,selected_fields=None, publication_family=None, **_kw):
        received["fields"]=selected_fields
        result={"status":"unavailable","reason":"no_selected_comparable_values",
            "comparison_sources":[]}
        if selected_fields and "eligible_count" in selected_fields: result["eligible_count"]=0
        return {"housing_profile":result}
    monkeypatch.setattr(main,"_published_profile_comparison_results",published)
    result=main._profile_comparison_results(Connection(),[profile],("c1","c2"),"commune","c1",
        ("density_class","D1","commune"),selected_fields=("status",))[0]
    assert "eligible_count" in received["fields"]
    assert result["status"]=="unavailable"
    assert not {"eligible_count","median","rank","rank_size","rank_ties"} & set(result)


def test_fixed_detail_caller_reads_required_mixed_vintage_provenance_once():
    sources = [
        ("housing_profile", "housing", "2024", "Housing", "2024", None, None, "pub-v1"),
        ("housing_profile", "housing", "2025", "Housing", "2025", None, None, "pub-v1"),
    ]

    class Connection(DetailConnection):
        def execute(self, sql, params=None):
            if "FROM profile_comparison_group" in sql:
                self.sql.append((sql, params))
                return Cursor(rows=[("housing_profile", "old", "", "median", 20.0, 2, 2, 0, 2, "profile-v1", "ref-v1",True)])
            if "FROM comparison_source_lineage l" in sql:
                self.sql.append((sql, params))
                return Cursor(rows=sources)
            return super().execute(sql, params)

    conn = Connection()
    result = main._profile_comparison_results(conn, [PROFILE], ("c1", "c2"), "commune", "c1",
        ("density_class", "A", "commune"))[0]
    assert result["comparison_sources"] == [
        {"source_id": "housing", "name": "Housing", "vintage_id": "2024",
         "version": "2024", "reference_date": None, "publication_date": None},
        {"source_id": "housing", "name": "Housing", "vintage_id": "2025",
         "version": "2025", "reference_date": None, "publication_date": None},
    ]
    source_queries = [(sql, params) for sql, params in conn.sql if "FROM comparison_source_lineage l" in sql]
    assert len(source_queries) == 1
    assert source_queries[0][1] == ("profile", "density_class", "A", "commune", ["housing_profile"])


def test_fixed_detail_published_comparison_read_work_is_bounded_as_cohort_grows():
    returned_rows = []
    for size in (2, 50, 1_202):
        members = tuple(f"c{i}" for i in range(size))
        conn = DetailConnection(members=members)
        main._published_profile_comparison_results(conn, [PROFILE],
            ("bretagne", "region", "commune"), "commune", members, "c1")
        returned_rows.append(conn.comparison_rows_returned)
        assert not any("count(" in statement.lower() for statement, _ in conn.sql)
        territory_queries = [(statement, params) for statement, params in conn.sql
            if "FROM profile_comparison_territory" in statement]
        assert len(territory_queries) == 1
        assert territory_queries[0][1][8] == "c1"
    assert returned_rows == [2, 2, 2]


@pytest.mark.parametrize("marker,group,territory", [
    (("pub", "stale", "ref-v1", 1, 2, "profile-v1", "ref-v1"), None, None),
    (("pub", "profile-v1", "wrong-ref", 1, 2, "profile-v1", "ref-v1"), None, None),
    (None, [], None),
    (("", "profile-v1", "ref-v1", 1, 2, "profile-v1", "ref-v1"), [], None),
])
def test_fixed_detail_fails_closed_on_stale_or_incomplete_publication(marker, group, territory):
    conn = DetailConnection(marker=marker, group=group, territory=territory)
    with pytest.raises(HTTPException) as error:
        main._published_profile_comparison_results(conn, [PROFILE],
            ("density_class", "A", "commune"), "commune", ("c1", "c2"), "c1")
    assert error.value.status_code == 503


@pytest.mark.parametrize("corrupt", ["stale_focal", "invalid_focal", "extra_focal", "wrong_group_key"])
def test_fixed_detail_rejects_corrupt_or_extra_focal_rows(corrupt):
    rows = [("housing_profile", "old", "", "c1", 10.0, "measured", 1, 1, 2, "profile-v1", "ref-v1")]
    if corrupt == "stale_focal":
        rows[0] = (*rows[0][:-2], "old-profile", rows[0][-1])
    elif corrupt == "invalid_focal":
        rows[0] = (*rows[0][:6], None, None, None, *rows[0][9:])
    elif corrupt == "extra_focal":
        rows.append(("housing_profile", "old", "", "stray", 11.0, "measured", 1, 1, 2, "profile-v1", "ref-v1"))
    else:
        rows[0] = ("housing_profile", "wrong-detail", "", "c1", 10.0, "measured", 1, 1, 2, "profile-v1", "ref-v1")
    conn = DetailConnection(territory=rows)
    with pytest.raises(HTTPException) as error:
        main._published_profile_comparison_results(conn, [PROFILE],
            ("density_class", "A", "commune"), "commune", ("c1", "c2"), "c1")
    assert error.value.status_code == 503


@pytest.mark.parametrize("stale", ["group_profile", "group_reference", "focal_profile", "focal_reference"])
def test_fixed_detail_fails_closed_on_stale_group_or_focal_versions(stale):
    group = [("housing_profile", "old", "", "median", 20.0, 2, 2, 0, 1, "profile-v1", "ref-v1")]
    territory = [("housing_profile", "old", "", "c1", 10.0, "measured", 1, 1, 2, "profile-v1", "ref-v1")]
    if stale == "group_profile":
        group[0] = (*group[0][:-2], "old-profile", group[0][-1])
    elif stale == "group_reference":
        group[0] = (*group[0][:-1], "old-reference")
    elif stale == "focal_profile":
        territory[0] = (*territory[0][:-2], "old-profile", territory[0][-1])
    else:
        territory[0] = (*territory[0][:-1], "old-reference")
    conn = DetailConnection(group=group, territory=territory)
    with pytest.raises(HTTPException) as error:
        main._published_profile_comparison_results(conn, [PROFILE],
            ("density_class", "A", "commune"), "commune", ("c1", "c2"), "c1")
    assert error.value.status_code == 503


@pytest.mark.parametrize("corrupt", ["missing_group", "missing_focal", "group_member_count", "group_shape"])
def test_fixed_detail_fails_closed_on_missing_or_invalid_local_publication_rows(corrupt):
    group = [("housing_profile", "old", "", "median", 20.0, 2, 2, 0, 1, "profile-v1", "ref-v1")]
    rows = [("housing_profile", "old", "", "c1", 10.0, "measured", 1, 1, 2, "profile-v1", "ref-v1")]
    if corrupt == "missing_group":
        group = []
    elif corrupt == "missing_focal":
        rows = []
    elif corrupt == "group_member_count":
        group[0] = (*group[0][:5], 3, 2, 1, *group[0][8:])
    else:
        group[0] = (*group[0][:4], None, *group[0][5:])
    conn = DetailConnection(group=group, territory=rows)
    with pytest.raises(HTTPException) as error:
        main._published_profile_comparison_results(conn, [PROFILE],
            ("density_class", "A", "commune"), "commune", ("c1", "c2"), "c1")
    assert error.value.status_code == 503


def test_profile_detail_serves_singleton_median_but_keeps_ranks_null_below_two():
    """#917: one comparable member IS the profile group median; ranks stay below two."""
    conn = DetailConnection(group=[("housing_profile", "old", "", "median", 10.0, 2, 1, 1, 1, "profile-v1", "ref-v1")],
        territory=[("housing_profile", "old", "", "c1", 10.0, "measured", 1, 1, 1, "profile-v1", "ref-v1")])
    result = main._published_profile_comparison_results(conn, [PROFILE],
        ("density_class", "A", "commune"), "commune", ("c1", "c2"), "c1")["housing_profile"]
    assert result["status"] == "available"
    assert result["reason"] is None
    assert result["median"] == 10.0
    assert (result["rank"], result["rank_size"], result["rank_ties"]) == (None, None, None)


def test_theme_uses_fixed_context_for_profile_only_filtered_default(monkeypatch):
    calls = []

    class Conn:
        def execute(self, sql, params=None):
            if "SELECT indicator_id,label,unit,direction,comparison_facet" in sql:
                return Cursor(rows=[])
            if "to_regclass('bpe_profile_evidence_descriptor')" in sql:
                return Cursor((None,))
            if "to_regclass('series_dataset_descriptor')" in sql:
                return Cursor((None,))
            if "FROM resource_publication" in sql:
                return Cursor(rows=[(params[0][0], "declared_profile", "profile-v1", "ref")])
            if "table_name='territory_reference'" in sql:
                return Cursor(("ref",))
            return Cursor()

    monkeypatch.setattr(main, "focal_profiles", lambda *_a, **_kw: ([PROFILE], "profile-v1"))
    monkeypatch.setattr(main, "collection_descriptors", lambda *_a, **_kw: [])
    monkeypatch.setattr(main, "_comparison_cohort", lambda *_a: ("commune", ("c1", "c2"), {"kind": "density_class"}))
    monkeypatch.setattr(main, "_fixed_scalar_comparison_context", lambda *_a, **_kw: ("density_class", "A", "commune"))
    monkeypatch.setattr(main, "_profile_comparison_results", lambda *a: calls.append(a[-1]) or [])
    monkeypatch.setattr(main, "_owned_series_comparison_results", lambda *_a, **_kw: ([], {}, None, None, None))
    main._theme_comparison_snapshot(Conn(), "commune", "c1", "habitat", None, indicator_id="housing_profile")
    assert calls == [("density_class", "A", "commune")]


# #1340: deleted scalar-backed DPE borrowed-ranking tests (feature removed).


# #1340: deleted scalar-backed DPE fixed-wrapper test (feature removed).
