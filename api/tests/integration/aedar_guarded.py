"""Shared guarded AEDAR configuration and identity checks.

Several guarded modules need the same documented ``lusk_it_contract`` target and
the same exact server identity assertion. They live here instead of being
imported from another test module's private helpers.
"""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlsplit

import pytest


def configuration():
    """Validate the generic guarded DSNs and return them."""
    publish_dsn = os.environ.get("LUSK_TEST_PUBLISH_DSN")
    read_dsn = os.environ.get("LUSK_TEST_READ_DSN")
    database_name = os.environ.get("LUSK_TEST_DATABASE_NAME")
    prefix = os.environ.get("LUSK_TEST_DATABASE_PREFIX")
    if not all((publish_dsn, read_dsn, database_name, prefix)):
        pytest.skip("requires explicit LUSK_TEST_* DSNs, database name, and disposable prefix")
    if prefix != "lusk_it_" or not database_name.startswith(prefix):
        pytest.fail("LUSK_TEST_DATABASE_PREFIX must be exactly 'lusk_it_' and prefix the database name")
    if database_name.casefold() in {"lusk", "postgres", "template0", "template1"}:
        pytest.fail("Refusing a production/default PostgreSQL database name")
    publish = urlsplit(publish_dsn)
    reader = urlsplit(read_dsn)
    if publish.scheme not in {"postgres", "postgresql"} or reader.scheme not in {"postgres", "postgresql"}:
        pytest.fail("Integration DSNs must be PostgreSQL URI DSNs")
    if publish.path.lstrip("/") != database_name or reader.path.lstrip("/") != database_name:
        pytest.fail("Both DSNs must target exactly LUSK_TEST_DATABASE_NAME")
    if not publish.hostname or not publish.port or not reader.hostname or not reader.port:
        pytest.fail("Both DSNs must specify an explicit PostgreSQL host and port")
    if publish.hostname.casefold() != reader.hostname.casefold() or publish.port != reader.port:
        pytest.fail("Publish/read DSNs must target the same explicitly named test server")
    if publish.username == reader.username:
        pytest.fail("Use distinct publisher and read-only database roles")
    return publish_dsn, read_dsn


def aedar_guarded_configuration():
    """Pin AEDAR DDL proofs to the documented operator-owned test target."""
    publish_dsn, read_dsn = configuration()
    passfile = os.environ.get("PGPASSFILE")
    if not passfile or not Path(passfile).is_file():
        pytest.fail("AEDAR guarded tests require the existing private PGPASSFILE")
    publish, reader = urlsplit(publish_dsn), urlsplit(read_dsn)
    expected = {
        "database": "lusk_it_contract",
        "host": "192.168.1.120",
        "port": 5432,
        "publisher": "lusk_it_contract_pub",
        "reader": "lusk_it_contract_read",
    }
    if (os.environ.get("LUSK_TEST_DATABASE_NAME") != expected["database"] or
            os.environ.get("LUSK_TEST_DATABASE_PREFIX") != "lusk_it_" or
            publish.scheme not in {"postgres", "postgresql"} or
            reader.scheme not in {"postgres", "postgresql"} or
            (publish.hostname, publish.port, publish.path.lstrip("/"), publish.username) !=
            (expected["host"], expected["port"], expected["database"], expected["publisher"]) or
            (reader.hostname, reader.port, reader.path.lstrip("/"), reader.username) !=
            (expected["host"], expected["port"], expected["database"], expected["reader"])):
        pytest.fail("AEDAR guarded tests require the exact documented test host, database, and roles")
    return publish_dsn, read_dsn


def assert_aedar_server_identity(connection, expected_role):
    identity = connection.execute("""SELECT current_database(),current_user,
        inet_server_addr()::text,inet_server_port()""").fetchone()
    if identity != ("lusk_it_contract", expected_role, "192.168.16.3/32", 5432):
        pytest.fail(f"AEDAR guarded server identity mismatch: {identity!r}")
