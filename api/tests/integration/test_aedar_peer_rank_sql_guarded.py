"""Guarded proof of the shared request-time rank law `_aedar_peer_rank_sql`.

One SQL query returns one row `(rank, rank_size, rank_ties, n_invalid,
n_provenance, n_members)` over a canonical `members(terminal_id, value, valid,
provenance_key)` source. Real PostgreSQL. Non-retained: requires documented
guarded DSNs + cleanup opt-in; no schema changes; no serving database.

The cases here are the former `_aedar_peer_rank` contract ported case for case
(`test_aedar_peer_rank_is_direction_aware_with_shared_ties`) plus missing /
NaN / ±Infinity exclusion, the two set-wise 503 counts, and the same member
values reached from BOTH storage adapters (legacy `aedar_territorial_aggregate`
and packed `cellule_bloc`) to prove one rank implementation.
"""

from __future__ import annotations

import os

import pytest

from api.aedar_reads import _aedar_peer_rank_sql
from api.tests.integration.aedar_guarded import (
    aedar_guarded_configuration as _aedar_guarded_configuration,
    assert_aedar_server_identity as _assert_aedar_server_identity,
)

pytestmark = pytest.mark.integration


def _connect():
    publish_dsn, _read_dsn = _aedar_guarded_configuration()
    if os.environ.get("LUSK_TEST_ALLOW_SCHEMA_CLEANUP") != "1":
        pytest.fail("non-retained; set LUSK_TEST_ALLOW_SCHEMA_CLEANUP=1")
    psycopg = pytest.importorskip("psycopg")
    conn = psycopg.connect(publish_dsn, autocommit=True)
    _assert_aedar_server_identity(conn, "lusk_it_contract_pub")
    return conn


def _member(tid, value, *, valid=True, provenance="p"):
    if isinstance(value, str):  # raw SQL value, e.g. 'NaN'::float8
        val = value
    elif value is None:
        val = "NULL::float8"
    else:
        val = f"{value}::float8"
    pv = "NULL::text" if provenance is None else f"'{provenance}'::text"
    return f"SELECT '{tid}'::text AS terminal_id, {val} AS value, {str(valid).lower()} AS valid, {pv} AS provenance_key"


def _members_source(members):
    return " UNION ALL ".join(members) if members else (
        "SELECT 'x'::text AS terminal_id, NULL::float8 AS value, false AS valid, NULL::text AS provenance_key WHERE false")


def _rank(conn, members, focal, direction):
    sql, params = _aedar_peer_rank_sql(_members_source(members), (), focal, direction)
    return conn.execute(sql, params).fetchone()


def test_one_row_returned_and_direction_aware_with_shared_ties():
    # former _aedar_peer_rank contract, ported case for case
    a_b8_c8_d1 = [_member("a", 5.0), _member("b", 8.0), _member("c", 8.0), _member("d", 1.0)]
    with _connect() as conn:
        row = _rank(conn, a_b8_c8_d1, "a", "high")
        assert row[0:3] == (3, 4, 1) and len(row) == 6          # higher-is-better
        assert _rank(conn, a_b8_c8_d1, "a", "low")[0:3] == (2, 4, 1)   # lower-is-better
        assert _rank(conn, a_b8_c8_d1, "b", "high")[0:3] == (1, 4, 2)  # ties 1,1,3 share focal rank
        # exactly one row back
        cur = conn.execute(*_aedar_peer_rank_sql(_members_source(a_b8_c8_d1), (), "a", "high"))
        assert len(cur.fetchall()) == 1
        # ineligible focal is never ranked, never zeroed
        assert _rank(conn, [_member("a", 5.0)], "b", "high")[0:3] == (None, None, None)
        # tie at focal
        assert _rank(conn, [_member("a", 5.0), _member("b", 5.0)], "a", "high")[0:3] == (1, 2, 2)


def test_missing_nan_and_infinity_members_are_excluded_never_zero():
    with _connect() as conn:
        members = [
            _member("a", 5.0),
            _member("m", None),                       # missing value
            _member("n", "'NaN'::float8"),            # NaN
            _member("i", "'Infinity'::float8"),       # +Infinity
            _member("j", "'-Infinity'::float8"),      # -Infinity
            _member("z", 0.0),                         # a genuine zero IS rankable
            _member("u", None, valid=False),           # unavailable member
        ]
        # eligible population = {a=5, z=0}; focal a=5 ranked on high; zero not zeroed-as-missing
        row = _rank(conn, members, "a", "high")
        assert row[0:3] == (1, 2, 1)
        z = _rank(conn, members, "z", "high")
        assert z[0:3] == (2, 2, 1)
        # n_members counts every stored member; n_invalid counts non-valid rows
        assert row[5] == 7 and row[3] == 1
        assert row[4] == 1                             # one provenance


def test_invalid_reading_and_provenance_counts_are_setwise():
    with _connect() as conn:
        # one invalid member
        row = _rank(conn, [_member("a", 5.0), _member("b", 8.0, valid=False)], "a", "high")
        assert row[3] == 1                             # n_invalid > 0 -> 503 upstream
        # two provenances
        row = _rank(conn, [_member("a", 5.0, provenance="p1"),
                           _member("b", 8.0, provenance="p2")], "a", "high")
        assert row[4] == 2                             # n_provenance != 1 -> 503 upstream
        # ranking still computed, but caller refuses


def test_503_cases_through_real_member_sources_legacy_and_blocs(monkeypatch):
    """Real member sources (legacy + Blocs): 503 message/order = main's.

    Main's order (summary fixed path): incomplete -> invalid -> provenance.
    Each case asserts the message and that earlier conditions win.
    """
    from api.aedar_reads import (
        _AEDAR_SUMMARY_MEMBER_LEGACY_SOURCE, _AEDAR_SUMMARY_MEMBER_STORE_SOURCE,
        _aedar_peer_rank_sql, _aedar_summary_peer_rank, aedar_typequ_registry_size,
        aedar_publication_resource_id,
    )
    import pytest as _pytest

    reg = aedar_typequ_registry_size()
    schema = f"it_1314_{os.getpid()}"
    with _connect() as conn:
        conn.execute(f"CREATE SCHEMA {schema}")
        try:
            conn.execute(f"SET search_path TO {schema}, public")
            # --- legacy real member source ---
            conn.execute("""CREATE TABLE aedar_territory_summary (
                territory_type text, territory_id text, measure text, value double precision,
                status text, n_typequ integer, n_addresses integer, n_observed integer,
                coverage_status text, source_id text, vintage_id text, source_url text,
                licence text, attribution text, reference_date date, publication_date date)""")
            def ins(territory_id, value, status='available', n_typequ=reg, n_addresses=100, n_observed=10,
                    coverage_status='covered', source_id='s1', vintage_id='v1'):
                conn.execute("""INSERT INTO aedar_territory_summary
                    (territory_type,territory_id,measure,value,status,n_typequ,n_addresses,n_observed,
                     coverage_status,source_id,vintage_id,source_url,licence,attribution,reference_date,publication_date)
                    VALUES ('commune',%s,'meanDiversity',%s,%s,%s,%s,%s,%s,%s,%s,'u','l','a',NULL,NULL)""",
                    (territory_id, value, status, n_typequ, n_addresses, n_observed, coverage_status, source_id, vintage_id))
            ids = ['22001','22002','22003']

            # Force legacy path: real aedar_territory_summary table in our schema.
            monkeypatch.setattr("api.aedar_reads._cellule_store_mode", lambda _conn: False)
            monkeypatch.setattr("api.aedar_reads.aedar_typequ_registry_size", lambda: reg)

            # one missing member (incomplete) -> main's message, first in order
            conn.execute("DELETE FROM aedar_territory_summary")
            ins('22001', 1.0); ins('22002', 2.0)  # 22003 missing
            with _pytest.raises(Exception) as exc:
                _aedar_summary_peer_rank(conn, 'commune', ids, 'meanDiversity', '22001', 'high')
            assert exc.value.status_code == 503
            assert exc.value.detail == "AEDAR territory summary is incomplete for the requested projection"

            # one invalid member
            conn.execute("DELETE FROM aedar_territory_summary")
            ins('22001', 1.0); ins('22002', 2.0)
            ins('22003', None, status='available', n_typequ=reg, n_addresses=100, n_observed=10, coverage_status='covered') # invalid: available but NULL value
            with _pytest.raises(Exception) as exc:
                _aedar_summary_peer_rank(conn, 'commune', ids, 'meanDiversity', '22001', 'high')
            assert exc.value.status_code == 503
            assert exc.value.detail == "AEDAR territory summary contains an invalid reading"

            # two provenances
            conn.execute("DELETE FROM aedar_territory_summary")
            ins('22001', 1.0, source_id='s1'); ins('22002', 2.0, source_id='s2'); ins('22003', 3.0, source_id='s1')
            with _pytest.raises(Exception) as exc:
                _aedar_summary_peer_rank(conn, 'commune', ids, 'meanDiversity', '22001', 'high')
            assert exc.value.status_code == 503
            assert exc.value.detail == "AEDAR territory summary provenance is inconsistent"

            # order: incomplete wins over invalid/provenance (main's order)
            conn.execute("DELETE FROM aedar_territory_summary")
            ins('22001', 1.0); ins('22002', None, status='available')  # invalid, and 22003 missing
            with _pytest.raises(Exception) as exc:
                _aedar_summary_peer_rank(conn, 'commune', ids, 'meanDiversity', '22001', 'high')
            assert exc.value.detail == "AEDAR territory summary is incomplete for the requested projection"

            # real legacy source SQL gives the counts (proof of real source)
            conn.execute("DELETE FROM aedar_territory_summary")
            ins('22001', 1.0); ins('22002', 2.0); ins('22003', None, status='available')  # invalid
            sql, params = _aedar_peer_rank_sql(_AEDAR_SUMMARY_MEMBER_LEGACY_SOURCE,
                                               (reg, reg, 'commune', ids, 'meanDiversity'),
                                               '22001', 'high')
            row = conn.execute(sql, params).fetchone()
            assert row[3] >= 1  # n_invalid

            # --- bloc real member source ---
            conn.execute("""CREATE OR REPLACE FUNCTION cellule_statut_nom(s smallint) RETURNS text
                LANGUAGE sql IMMUTABLE AS $$ SELECT CASE s WHEN 1 THEN 'measured' WHEN 2 THEN 'suppressed' WHEN 3 THEN 'not_available' WHEN 4 THEN 'unsupported' WHEN 5 THEN 'not_published' END $$""")
            conn.execute("""CREATE TABLE cellule_bloc (
                resource_id text, content_version text, target_type text, target_id text,
                bloc_key text, axis_length smallint, values double precision[],
                values_boolean boolean[], statuses smallint[], reasons text[],
                support_count bigint, n_addresses bigint, n_observed bigint, n_typequ integer,
                coverage_status text, is_complete boolean)""")
            conn.execute("""CREATE TABLE cellule_bloc_source (
                resource_id text, content_version text, target_type text, target_id text,
                bloc_key text, source_id text, vintage_id text)""")
            conn.execute("""CREATE TABLE source_vintage (
                source_id text, vintage_id text, url text, licence text, attribution text,
                reference_date date, publication_date date)""")
            conn.execute("""INSERT INTO source_vintage VALUES ('s1','v1','u','l','a',NULL,NULL)""")
            # valid bloc rows for all 3
            for tid, val in [('22001',1.0),('22002',2.0),('22003',3.0)]:
                conn.execute("""INSERT INTO cellule_bloc VALUES
                    ('aedar','sv1','commune',%s,'0',1,ARRAY[%s]::float8[],NULL,ARRAY[1]::smallint[],NULL,NULL,100,10,235,'covered',true)""",(tid,val))
                conn.execute("""INSERT INTO cellule_bloc_source VALUES ('aedar','sv1','commune',%s,'0','s1','v1')""",(tid,))
            sql, params = _aedar_peer_rank_sql(_AEDAR_SUMMARY_MEMBER_STORE_SOURCE,
                                               (reg, reg, aedar_publication_resource_id(), 'sv1', 'commune', ids, '0', 1),
                                               '22001', 'high')
            row = conn.execute(sql, params).fetchone()
            assert row[0:3] == (3, 3, 1)  # rank/size/ties
            assert row[3] == 0 and row[4] == 1 and row[5] == 3

            # Drive the Bloc source through _aedar_summary_peer_rank in store mode
            # (same guard as legacy) and assert 503s/messages in main's order.
            monkeypatch.setattr("api.aedar_reads._cellule_store_mode", lambda _conn: True)
            monkeypatch.setattr("api.aedar_reads.aedar_typequ_registry_size", lambda: reg)
            monkeypatch.setattr("api.aedar_reads.aedar_publication_resource_id", lambda: 'aedar')
            monkeypatch.setattr("api.aedar_reads._cellule_summary_version", lambda _d: 'sv1')
            monkeypatch.setattr("api.aedar_reads._cellule_descriptor", lambda _conn, _v=None: {"descriptor": {"publication": {}}})
            monkeypatch.setattr("api.aedar_reads._cellule_packed_position", lambda _d, _m: 1)
            # _cellule_summary_bloc_key is NOT monkeypatched: it derives the key from stored blocs.

            def _reset_bloc(rows_data, sources_data, extra_source_vintage=None):
                conn.execute("DELETE FROM cellule_bloc"); conn.execute("DELETE FROM cellule_bloc_source")
                if extra_source_vintage:
                    conn.execute("""INSERT INTO source_vintage VALUES (%s,%s,'u2','l','a',NULL,NULL) ON CONFLICT DO NOTHING""", extra_source_vintage)
                for tid, val, status, n_typequ, n_addresses, n_observed, cov in rows_data:
                    conn.execute("""INSERT INTO cellule_bloc VALUES
                        ('aedar','sv1','commune',%s,'0',1,ARRAY[%s]::float8[],NULL,ARRAY[%s]::smallint[],NULL,NULL,%s,%s,%s,%s,true)""",
                        (tid, val, status, n_addresses, n_observed, n_typequ, cov))
                for tid, sid, vid in sources_data:
                    conn.execute("""INSERT INTO cellule_bloc_source VALUES ('aedar','sv1','commune',%s,'0',%s,%s)""", (tid, sid, vid))

            # missing member (incomplete) -> main's message, first in order
            _reset_bloc([('22001',1.0,1,235,100,10,'covered'),('22002',2.0,1,235,100,10,'covered')],
                        [('22001','s1','v1'),('22002','s1','v1')])  # 22003 missing
            with _pytest.raises(Exception) as exc:
                _aedar_summary_peer_rank(conn, 'commune', ids, 'meanDiversity', '22001', 'high')
            assert exc.value.status_code == 503
            assert exc.value.detail == "AEDAR territory summary is incomplete for the requested projection"

            # invalid member
            _reset_bloc([('22001',1.0,1,235,100,10,'covered'),('22002',2.0,1,235,100,10,'covered'),
                         ('22003',None,1,235,100,10,'covered')],  # measured but NULL -> invalid
                        [('22001','s1','v1'),('22002','s1','v1'),('22003','s1','v1')])
            with _pytest.raises(Exception) as exc:
                _aedar_summary_peer_rank(conn, 'commune', ids, 'meanDiversity', '22001', 'high')
            assert exc.value.status_code == 503
            assert exc.value.detail == "AEDAR territory summary contains an invalid reading"

            # two provenances
            _reset_bloc([('22001',1.0,1,235,100,10,'covered'),('22002',2.0,1,235,100,10,'covered'),
                         ('22003',3.0,1,235,100,10,'covered')],
                        [('22001','s1','v1'),('22002','s2','v2'),('22003','s1','v1')],
                        extra_source_vintage=('s2','v2'))
            with _pytest.raises(Exception) as exc:
                _aedar_summary_peer_rank(conn, 'commune', ids, 'meanDiversity', '22001', 'high')
            assert exc.value.status_code == 503
            assert exc.value.detail == "AEDAR territory summary provenance is inconsistent"

            # order: incomplete wins over invalid/provenance (main's order)
            _reset_bloc([('22001',1.0,1,235,100,10,'covered'),('22002',None,1,235,100,10,'covered')],  # invalid + 22003 missing
                        [('22001','s1','v1'),('22002','s1','v1')])
            with _pytest.raises(Exception) as exc:
                _aedar_summary_peer_rank(conn, 'commune', ids, 'meanDiversity', '22001', 'high')
            assert exc.value.detail == "AEDAR territory summary is incomplete for the requested projection"

            # raw-count checks (extra): bloc invalid/provenance/missing counts via real SQL
            _reset_bloc([('22001',1.0,1,235,100,10,'covered'),('22002',2.0,1,235,100,10,'covered'),
                         ('22003',None,1,235,100,10,'covered')],
                        [('22001','s1','v1'),('22002','s1','v1'),('22003','s1','v1')])
            sql, params = _aedar_peer_rank_sql(_AEDAR_SUMMARY_MEMBER_STORE_SOURCE,
                                               (reg, reg, 'aedar', 'sv1', 'commune', ids, '0', 1),
                                               '22001', 'high')
            row = conn.execute(sql, params).fetchone()
            assert row[3] >= 1  # n_invalid
            _reset_bloc([('22001',1.0,1,235,100,10,'covered'),('22002',2.0,1,235,100,10,'covered'),
                         ('22003',3.0,1,235,100,10,'covered')],
                        [('22001','s1','v1'),('22002','s2','v2'),('22003','s1','v1')])
            sql, params = _aedar_peer_rank_sql(_AEDAR_SUMMARY_MEMBER_STORE_SOURCE,
                                               (reg, reg, 'aedar', 'sv1', 'commune', ids, '0', 1),
                                               '22001', 'high')
            row = conn.execute(sql, params).fetchone()
            assert row[4] == 2  # n_provenance
            _reset_bloc([('22001',1.0,1,235,100,10,'covered'),('22002',2.0,1,235,100,10,'covered')],
                        [('22001','s1','v1'),('22002','s1','v1')])
            sql, params = _aedar_peer_rank_sql(_AEDAR_SUMMARY_MEMBER_STORE_SOURCE,
                                               (reg, reg, 'aedar', 'sv1', 'commune', ids, '0', 1),
                                               '22001', 'high')
            row = conn.execute(sql, params).fetchone()
            assert row[5] == 2  # n_members missing one
        finally:
            conn.execute("SET search_path TO public")
            conn.execute(f"DROP SCHEMA IF EXISTS {schema} CASCADE")
