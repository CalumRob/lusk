"""Time the real AEDAR read path (SQL, round trips, Python assembly, HTTP).

Invoked by `pipeline/scripts/measure-cellule-aedar-volume.R` once on the legacy
publication and once on the Bloc publication, with the same real artefact and
the same intent in both. Everything is local (`lusk_it_volume`).

- `facts` / `summary`: the API's own read functions with a counting connection,
  so total = SQL (execute + fetch) + Python assembly, and the round trips are
  the number of `execute` calls.
- `http_facts` / `http_summary`: FastAPI's TestClient against the same schema
  through the public `POST /api/resources/read` route, i.e. the end-to-end
  in-process latency (HTTP parsing, routing, JSON encoding included).

Usage (the R volume script supplies all of these):
    python api/scripts/measure_aedar_read_path.py <dsn> <schema> <territory> \
        <legacy|cellule>
"""

import json
import sys
import time

import psycopg

from api import cellule_store
from api.aedar_reads import (_aedar_aggregate_publication_marker,
                            _aedar_territorial_aggregate_snapshot,
                            _aedar_territory_summary_resource_snapshot,
                            _cellule_descriptor, _cellule_store_mode)
from api.resource_catalogue import default_resource_grammar, database_resource_catalogue

SUMMARY_FIELDS = default_resource_grammar().semantic_by_id[
    "aedar_territory_summary"]["fields"]
REPETITIONS = 20
ROUNDS = 25
HTTP_REPETITIONS = 5
HTTP_ROUNDS = 15


def _percentiles(values):
    ordered = sorted(values)
    def at(fraction):
        return ordered[min(len(ordered) - 1, int(round(fraction * (len(ordered) - 1))))]
    return [at(0.5), at(0.95)]


class _CountingCursor:
    def __init__(self, cursor, stats):
        self._cursor = cursor
        self._stats = stats

    def _time(self, method, *args, **kwargs):
        started = time.perf_counter()
        try:
            return method(*args, **kwargs)
        finally:
            self._stats["sql"] += time.perf_counter() - started

    def fetchone(self):
        return self._time(self._cursor.fetchone)

    def fetchall(self):
        return self._time(self._cursor.fetchall)

    def __getattr__(self, name):
        return getattr(self._cursor, name)


class _CountingConnection:
    """A request connection that records round trips and SQL/fetch time."""

    def __init__(self, connection):
        self._connection = connection
        self.stats = {"round_trips": 0, "sql": 0.0}

    def execute(self, query, params=None, **kwargs):
        started = time.perf_counter()
        cursor = self._connection.execute(query, params, **kwargs)
        self.stats["sql"] += time.perf_counter() - started
        self.stats["round_trips"] += 1
        return _CountingCursor(cursor, self.stats)

    def __getattr__(self, name):
        return getattr(self._connection, name)


def _time_parts(call, connection, repetitions=REPETITIONS, rounds=ROUNDS):
    def one():
        with cellule_store.request_scope():
            counting = _CountingConnection(connection)
            started = time.perf_counter()
            call(counting)
            total = time.perf_counter() - started
        return total * 1000, counting.stats["sql"] * 1000, counting.stats["round_trips"]

    for _ in range(3):
        one()
    totals, sqls, assemblies, trips = [], [], [], []
    for _ in range(rounds):
        round_total = round_sql = 0.0
        round_trips = 0
        for _ in range(repetitions):
            total, sql, count = one()
            round_total += total
            round_sql += sql
            round_trips += count
        totals.append(round_total / repetitions)
        sqls.append(round_sql / repetitions)
        assemblies.append((round_total - round_sql) / repetitions)
        trips.append(round_trips / repetitions)
    return {
        "total_ms": _percentiles(totals),
        "sql_ms": _percentiles(sqls),
        "assembly_ms": _percentiles(assemblies),
        "round_trips": _percentiles(trips),
    }


def _http_latency(client, body, repetitions=HTTP_REPETITIONS, rounds=HTTP_ROUNDS):
    for _ in range(3):
        client.post("/api/resources/read", json=body)
    samples = []
    for _ in range(rounds):
        started = time.perf_counter()
        for _ in range(repetitions):
            response = client.post("/api/resources/read", json=body)
            if response.status_code != 200:
                raise SystemExit(f"HTTP read failed: {response.status_code} {response.text[:300]}")
        samples.append((time.perf_counter() - started) * 1000 / repetitions)
    return _percentiles(samples)


class _RequestPool:
    """One fresh connection per request, scoped to the volume schema."""

    def __init__(self, dsn, schema):
        self._dsn = dsn
        self._schema = schema

    def connection(self):
        pool = self

        class _Connection:
            def __enter__(self):
                self.connection = psycopg.connect(pool._dsn, autocommit=True,
                                                  connect_timeout=10)
                self.connection.execute(f'SET search_path TO "{pool._schema}"')
                return self.connection

            def __exit__(self, *_exc):
                self.connection.close()

        return _Connection()


def main():
    dsn, schema, territory, expected = sys.argv[1:5]
    if expected not in {"legacy", "cellule"}:
        raise SystemExit("expected store must be legacy or cellule")
    with psycopg.connect(dsn, autocommit=True, connect_timeout=10) as connection:
        connection.execute(f'SET search_path TO "{schema}"')
        actual = "cellule" if _cellule_store_mode(connection) else "legacy"
        if actual != expected:
            raise SystemExit(f"store is {actual}, expected {expected}")
        typequ = connection.execute(
            "SELECT DISTINCT typequ FROM aedar_territorial_aggregate "
            "ORDER BY typequ LIMIT 1").fetchone()[0]
        coordinates = {"typequ": [typequ], "horizon": ["5"], "mode": ["walk"],
                       "statistic": ["mean"]}
        summary_coordinates = {"horizon": ["5"], "mode": ["walk"],
                               "kind": ["volume"]}

        def facts(conn):
            return _aedar_territorial_aggregate_snapshot(
                conn, "commune", territory, [typequ], None, 50, 0)

        def summary(conn):
            return _aedar_territory_summary_resource_snapshot(
                conn, "commune", territory, None, None, SUMMARY_FIELDS)

        marker_started = time.perf_counter()
        _aedar_aggregate_publication_marker(connection)
        marker_ms = (time.perf_counter() - marker_started) * 1000
        descriptor_started = time.perf_counter()
        descriptor = _cellule_descriptor(connection)
        descriptor_ms = (time.perf_counter() - descriptor_started) * 1000
        catalogue_started = time.perf_counter()
        catalogue = database_resource_catalogue(connection, default_resource_grammar())
        catalogue_ms = (time.perf_counter() - catalogue_started) * 1000
        catalogue_started = time.perf_counter()
        database_resource_catalogue(connection, default_resource_grammar())
        catalogue_warm_ms = (time.perf_counter() - catalogue_started) * 1000

        result = {
            "store": actual,
            "territory": territory,
            "typequ": typequ,
            "facts": _time_parts(facts, connection),
            "summary": _time_parts(summary, connection),
            "steps_ms": {"marker": marker_ms, "descriptor": descriptor_ms,
                         "catalogue": catalogue_ms,
                         "catalogue_warm": catalogue_warm_ms},
        }
        if descriptor is not None:
            result["descriptor_bytes"] = len(json.dumps(descriptor["descriptor"]))

    from fastapi.testclient import TestClient
    from api import main as api_main
    from api.repository import ReadRepository

    previous = api_main.app.dependency_overrides.get(api_main.get_repository)
    api_main.app.dependency_overrides[api_main.get_repository] = lambda: ReadRepository(
        _RequestPool(dsn, schema))
    try:
        with TestClient(api_main.app) as client:
            def body_for(resource, coordinates, intent):
                return {"resource": resource,
                        "target": {"kind": "territory", "type": "commune",
                                   "id": territory},
                        "coordinates": coordinates, "intent": intent}

            result["http_facts_ms"] = _http_latency(
                client, body_for("aedar_territorial_aggregate", coordinates,
                                 {"kind": "facts"}))
            result["http_summary_ms"] = _http_latency(
                client, body_for("aedar_territory_summary", summary_coordinates,
                                 {"kind": "facts"}))
            previous_catalogue = api_main.app.dependency_overrides.get(
                api_main.get_resource_catalogue)
            api_main.app.dependency_overrides[api_main.get_resource_catalogue] = \
                lambda: catalogue
            result["http_facts_warm_catalogue_ms"] = _http_latency(
                client, body_for("aedar_territorial_aggregate", coordinates,
                                 {"kind": "facts"}))
            result["http_summary_warm_catalogue_ms"] = _http_latency(
                client, body_for("aedar_territory_summary", summary_coordinates,
                                 {"kind": "facts"}))
            if previous_catalogue is None:
                api_main.app.dependency_overrides.pop(
                    api_main.get_resource_catalogue, None)
            else:
                api_main.app.dependency_overrides[api_main.get_resource_catalogue] = \
                    previous_catalogue

            # One request through a timed reader to split preflight from read.
            class _TimedReader:
                def __init__(self, reader):
                    self._reader = reader
                    self.preflight_ms = None
                    self.read_ms = None

                def preflight(self, *args, **kwargs):
                    started = time.perf_counter()
                    try:
                        return self._reader.preflight(*args, **kwargs)
                    finally:
                        self.preflight_ms = (time.perf_counter() - started) * 1000

                def read(self, *args, **kwargs):
                    started = time.perf_counter()
                    try:
                        return self._reader.read(*args, **kwargs)
                    finally:
                        self.read_ms = (time.perf_counter() - started) * 1000

                def __getattr__(self, name):
                    return getattr(self._reader, name)

            timed = _TimedReader(api_main.get_semantic_resource_reader())
            previous_reader = api_main.app.dependency_overrides.get(
                api_main.get_semantic_resource_reader)
            api_main.app.dependency_overrides[
                api_main.get_semantic_resource_reader] = lambda: timed
            client.post("/api/resources/read", json=body_for(
                "aedar_territorial_aggregate", coordinates, {"kind": "facts"}))
            result["http_steps_ms"] = {"preflight": timed.preflight_ms,
                                       "read": timed.read_ms}
            if previous_reader is None:
                api_main.app.dependency_overrides.pop(
                    api_main.get_semantic_resource_reader, None)
            else:
                api_main.app.dependency_overrides[
                    api_main.get_semantic_resource_reader] = previous_reader
    finally:
        if previous is None:
            api_main.app.dependency_overrides.pop(api_main.get_repository, None)
        else:
            api_main.app.dependency_overrides[api_main.get_repository] = previous
        api_main.pool.cache_clear()

    json.dump(result, sys.stdout, separators=(",", ":"))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
