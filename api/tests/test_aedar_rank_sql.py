"""The shared request-time rank law is computed in SQL, one row back (#1314).

ONE rank implementation shared by the legacy and Bloc storage modes: a single
SQL query returns the focal's rank, the group size and the ties (plus set-wise
invalid-reading / provenance checks) instead of one row per member. No member
rows are returned; no rank rows are published (ADR-0039).
"""

from api import aedar_reads


class _OneRowRankCursor:
    def __init__(self, row):
        self._row = row

    def fetchone(self):
        return self._row

    def fetchall(self):
        return [self._row]


class _OneRowRankConnection:
    """Records execute calls; answers any query with one rank row."""

    def __init__(self, row=(2, 3, 1, 0, 0, 3)):
        self.row = row
        self.calls = []

    def execute(self, sql, params=None):
        self.calls.append((sql, params))
        return _OneRowRankCursor(self.row)


def test_shared_rank_query_returns_one_row_not_one_per_member():
    # The canonical member source lists every member; the query output is a
    # single rank row. No ORDER BY/LIMIT member projection leaks out.
    member_source = aedar_reads._AEDAR_CELL_MEMBER_LEGACY_SOURCE
    sql, params = aedar_reads._aedar_peer_rank_sql(
        member_source, ("count_5_walk_mean", "commune", ["a", "b", "c"], "A104"),
        "a", "high")
    # exactly one query; member rows feed an inner CTE, output is one row
    assert sql.count("SELECT") >= 1
    assert "members AS" in sql
    # rank, rank_size, rank_ties come out as scalars, not member rows
    assert "rank_size" in sql and "rank_ties" in sql
    assert sql.rstrip().endswith(") context")
    # the outer output is exactly one rank row, not `terminal_id,value` members
    outer_select = sql[sql.index("CASE WHEN NOT focal_ranked"):].split("FROM", 1)[0]
    assert "rank" in outer_select and "terminal_id" not in outer_select.replace("focal_id", "")
    assert len(params) == 4 + 3  # member params + direction + focal + focal


def test_fixed_cell_rank_reads_one_row_per_request():
    conn = _OneRowRankConnection()
    facet = {"ranked": True, "direction": "high"}
    # peer-id resolution + cellule detection are separate; stub them out.
    orig_peers = aedar_reads._aedar_fixed_peer_ids_cached
    orig_store = aedar_reads._cellule_store_mode
    aedar_reads._aedar_fixed_peer_ids_cached = lambda *a, **k: ["a", "b", "c"]
    aedar_reads._cellule_store_mode = lambda conn: False
    try:
        result = aedar_reads._aedar_fixed_cell_rank(
            conn, "commune", "a", "A104", "count_5_walk_mean", "epci", facet)
    finally:
        aedar_reads._aedar_fixed_peer_ids_cached = orig_peers
        aedar_reads._cellule_store_mode = orig_store
    # one query for the rank; one rank row consumed; rank triple returned
    rank_calls = [c for c in conn.calls if "members AS" in c[0]]
    assert len(rank_calls) == 1
    assert result == (2, 3, 1)


def test_shared_rank_law_is_direction_aware_and_excludes_ineligible():
    sql, _ = aedar_reads._aedar_peer_rank_sql(
        aedar_reads._AEDAR_CELL_MEMBER_LEGACY_SOURCE,
        ("m", "commune", ["a"], "X"), "a", "low")
    # direction-aware competition rank; eligible population excludes non-finite
    assert "'high'" in sql
    assert "'NaN'::float8" in sql and "'Infinity'::float8" in sql and "'-Infinity'::float8" in sql
    assert "e.value > focal_value" in sql and "e.value < focal_value" in sql
    # ties share focal rank; ineligible members never zeroed
    assert "e.value = focal_value" in sql
    assert "WHERE valid" in sql
