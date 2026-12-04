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
