"""Time the real AEDAR read path (Python assembly included) on the volume DB.

Invoked by `pipeline/scripts/measure-cellule-aedar-volume.R` once on the legacy
publication and once on the Bloc publication, with the same real artefact in
both. It calls the API's own read functions (not the raw `position_rows` SQL), so
the measured latency is the one a sweep request pays: registry decision, SQL
projection, Python row assembly and JSON-ready dict. `cellule_store.request_scope`
is opened exactly as `execute_single`/`execute_batch` do, so the registry is asked
once per call.

Usage (the R volume script supplies all three through its own runner):
    python api/scripts/measure_aedar_read_path.py <dsn> <schema> <territory> \
        <legacy|cellule>
"""

import json
import sys
import time

import psycopg

from api import cellule_store
from api.aedar_reads import (_aedar_territorial_aggregate_snapshot,
                            _aedar_territory_summary_resource_snapshot,
                            _cellule_store_mode)
from api.resource_catalogue import default_resource_grammar

SUMMARY_FIELDS = default_resource_grammar().semantic_by_id[
    "aedar_territory_summary"]["fields"]
REPETITIONS = 20
ROUNDS = 25


def _percentiles(values):
    ordered = sorted(values)
    def at(fraction):
        return ordered[min(len(ordered) - 1, int(round(fraction * (len(ordered) - 1))))]
    return [at(0.5), at(0.95)]


def _time(call, connection):
    for _ in range(3):
        with cellule_store.request_scope():
            call(connection)
    samples = []
    for _ in range(ROUNDS):
        started = time.perf_counter()
        for _ in range(REPETITIONS):
            with cellule_store.request_scope():
                call(connection)
        samples.append((time.perf_counter() - started) * 1000 / REPETITIONS)
    return _percentiles(samples)


def main():
    dsn, schema, territory, expected = sys.argv[1:5]
    if expected not in {"legacy", "cellule"}:
        raise SystemExit("expected store must be legacy or cellule")
    with psycopg.connect(dsn, connect_timeout=10) as connection:
        with connection.transaction():
            connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            connection.execute(f'SET search_path TO "{schema}"')
            actual = "cellule" if _cellule_store_mode(connection) else "legacy"
            if actual != expected:
                raise SystemExit(f"store is {actual}, expected {expected}")
            typequ = connection.execute(
                "SELECT DISTINCT typequ FROM aedar_territorial_aggregate "
                "ORDER BY typequ LIMIT 1").fetchone()[0]

            def facts(conn):
                return _aedar_territorial_aggregate_snapshot(
                    conn, "commune", territory, [typequ], None, 50, 0)

            def summary(conn):
                return _aedar_territory_summary_resource_snapshot(
                    conn, "commune", territory, None, None, SUMMARY_FIELDS)

            from api.aedar_reads import (_aedar_aggregate_publication_marker,
                                         _cellule_descriptor)
            from api import cellule_store
            steps = {}
            marker_started = time.perf_counter()
            _aedar_aggregate_publication_marker(connection)
            steps["marker"] = (time.perf_counter() - marker_started) * 1000
            descriptor_started = time.perf_counter()
            descriptor = _cellule_descriptor(connection)
            steps["descriptor"] = (time.perf_counter() - descriptor_started) * 1000
            if descriptor is not None:
                positions_started = time.perf_counter()
                cellule_store.position_rows(
                    connection, "aedar", descriptor["content_version"],
                    target_type="commune", target_ids=[territory],
                    bloc_keys=[f"typequ:{typequ}"])
                steps["positions"] = (time.perf_counter() - positions_started) * 1000
                provenance_started = time.perf_counter()
                cellule_store.provenance_rows(connection, "aedar")
                steps["provenance"] = (time.perf_counter() - provenance_started) * 1000

            result = {
                "store": actual,
                "territory": territory,
                "typequ": typequ,
                "facts_ms": _time(facts, connection),
                "summary_ms": _time(summary, connection),
                "steps_ms": steps,
            }
    json.dump(result, sys.stdout, separators=(",", ":"))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
