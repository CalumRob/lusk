#!/usr/bin/env python
"""One ``vol_*`` schema on the local volume-experiment database (#1253).

``pipeline/scripts/run-volume.ps1`` is the only caller. The schema install
delegates to the one v2 applier
(``Rscript scripts/publication_v2.R install-schema`` in ``pipeline/``), so a
volume experiment and a v2 publication use the same ``v2-schema.sql`` install.
Since API v1 and its schema were removed (#1367), no v1 schema remains.

Every run owns exactly one ``vol_<epoch>_<hex>`` schema. ``build`` re-verifies
the target (from ``LUSK_VOLUME_DSN`` and from the server itself), sweeps every
leftover ``vol_*`` schema, then installs. ``drop`` removes the run's own schema;
``size`` reports the database size after cleanup. The caller holds
``Local\\LuskIntegrationContractDb`` for the whole run, so a sweep never races a
concurrent experiment.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit

REPO = Path(__file__).resolve().parents[2]

TARGET_HOST = "127.0.0.1"
TARGET_PORT = 5432
TARGET_DATABASE = "lusk_it_volume"
TARGET_USER = "lusk_it_volume"
TARGET_CANONICAL = (
    f"postgresql://{TARGET_USER}@{TARGET_HOST}:{TARGET_PORT}/{TARGET_DATABASE}"
)
VOLUME_PREFIX = "vol_"
VOLUME_SCHEMA = re.compile(r"vol_[0-9]+_[0-9a-f]{8,}")
SIMPLE_IDENTIFIER = re.compile(r"[A-Za-z0-9_]+")
LOOPBACK = {"127.0.0.1", "::1"}


def _refuse(message):
    raise SystemExit(f"Refusing: {message}")


def _dsn():
    value = os.environ.get("LUSK_VOLUME_DSN", "").strip()
    if not value:
        _refuse("LUSK_VOLUME_DSN is not set; run pipeline/scripts/run-volume.ps1.")
    try:
        parts = urlsplit(value)
        port = parts.port
    except ValueError:
        _refuse("LUSK_VOLUME_DSN is not a valid PostgreSQL URL.")
    if (
        parts.scheme not in ("postgres", "postgresql")
        or parts.username != TARGET_USER
        or parts.hostname != TARGET_HOST
        or port != TARGET_PORT
        or parts.path.lstrip("/") != TARGET_DATABASE
    ):
        _refuse(f"volume DSN must name {TARGET_CANONICAL}.")
    if parts.password is not None:
        _refuse("volume DSN must not carry a password; libpq reads the default passfile.")
    return value


def _schema_name(value):
    if not VOLUME_SCHEMA.fullmatch(value or ""):
        _refuse(f"volume schema must be vol_<epoch>_<hex>, not {value!r}.")
    return value


def _connect(dsn):
    try:
        import psycopg
    except ImportError:  # pragma: no cover - reported to the caller, never guessed
        raise SystemExit("python psycopg is required for volume experiments.")
    return psycopg.connect(dsn, autocommit=True)


def _identity(connection):
    row = connection.execute(
        """SELECT current_database(), current_user,
                  host(inet_server_addr()), inet_server_port(),
                  current_setting('server_version')"""
    ).fetchone()
    if row is None:
        _refuse("the server returned no identity row.")
    database, user, address, port, version = row
    if (
        database != TARGET_DATABASE
        or user != TARGET_USER
        or address not in LOOPBACK
        or port != TARGET_PORT
    ):
        _refuse(
            "connected to "
            f"{user}@{address}:{port}/{database}; volume experiments "
            f"target {TARGET_USER}@127.0.0.1:{TARGET_PORT}/{TARGET_DATABASE} only."
        )
    return {
        "database": database,
        "user": user,
        "server_addr": address,
        "server_port": port,
        "postgres_version": version,
    }


def _database_size(connection):
    return int(connection.execute(
        "SELECT pg_database_size(current_database())").fetchone()[0])


def _sweep(connection):
    """Drop every leftover ``vol_*`` schema; the lock excludes a live owner."""
    names = [row[0] for row in connection.execute(
        "SELECT nspname FROM pg_namespace WHERE nspname LIKE 'vol\\_%' ORDER BY 1"
    ).fetchall()]
    for name in names:
        if not SIMPLE_IDENTIFIER.fullmatch(name) or not name.startswith(VOLUME_PREFIX):
            raise SystemExit(f"Refusing: unexpected volume schema name {name!r}.")
        connection.execute(f'DROP SCHEMA IF EXISTS "{name}" CASCADE')
    return names


def _install_schema_v2(name):
    """Apply ``v2-schema.sql`` through its one applier into ``name``.

    ``publication_v2.R install-schema`` reads LUSK_V2_HOST/PORT/DB/USER/SCHEMA;
    the target is the already-verified local volume database and the schema
    ``name`` must exist first (the R connection sets ``search_path`` to it).
    """
    environment = dict(os.environ)
    environment.update({
        "LUSK_V2_HOST": TARGET_HOST,
        "LUSK_V2_PORT": str(TARGET_PORT),
        "LUSK_V2_DB": TARGET_DATABASE,
        "LUSK_V2_USER": TARGET_USER,
        "LUSK_V2_SCHEMA": name,
        "PYTHONIOENCODING": "utf-8",
    })
    result = subprocess.run(
        ["Rscript", "scripts/publication_v2.R", "install-schema"],
        cwd=str(REPO / "pipeline"), env=environment, capture_output=True,
        text=True, encoding="utf-8", errors="replace", timeout=300,
    )
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip()
        raise SystemExit(f"Refusing: v2 schema install failed: {detail}")


def _build(name):
    dsn = _dsn()
    name = _schema_name(name)
    with _connect(dsn) as connection:
        identity = _identity(connection)
        swept = _sweep(connection)
        before = _database_size(connection)
        connection.execute(f'CREATE SCHEMA "{name}"')
        _install_schema_v2(name)
        installed = connection.execute(
            "SELECT 1 FROM information_schema.tables "
            "WHERE table_schema = %s AND table_name = 'reference_info'",
            (name,),
        ).fetchone()
        if installed is None:
            raise SystemExit(
                f"Refusing: v2 schema install created no reference_info in {name}.")
        identity.update(schema=name, swept_schemas=swept,
                        database_size_bytes_before=before,
                        database_size_bytes=_database_size(connection))
    return identity


def _drop(name):
    dsn = _dsn()
    name = _schema_name(name)
    with _connect(dsn) as connection:
        _identity(connection)
        connection.execute(f'DROP SCHEMA IF EXISTS "{name}" CASCADE')
        size = _database_size(connection)
    return {"schema": name, "dropped": True, "database_size_bytes": size}


def _size():
    dsn = _dsn()
    with _connect(dsn) as connection:
        _identity(connection)
        size = _database_size(connection)
    return {"database_size_bytes": size}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("build", "drop", "size"))
    parser.add_argument("--name", default="")
    arguments = parser.parse_args(argv)
    if arguments.action in ("build", "drop"):
        action = _build if arguments.action == "build" else _drop
        payload = action(arguments.name)
    else:
        payload = _size()
    print(json.dumps(payload, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
