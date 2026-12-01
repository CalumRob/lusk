"""One guarded-database mutex fixture for every Python integration module."""

from __future__ import annotations

import importlib
import os

import pytest

from api.tests.integration.guarded_database import (
    _current_mutex, acquire_mutex, guarded_configuration_present, release_mutex,
    retain_schema,
)


@pytest.fixture(scope="session", autouse=True)
def guarded_psycopg_connections():
    """No Python test can open PostgreSQL outside the shared module mutex."""
    try:
        psycopg = importlib.import_module("psycopg")
    except ImportError:
        yield
        return
    original = psycopg.connect

    def connect(*args, **kwargs):
        if _current_mutex.get() is None:
            raise RuntimeError(
                "Guarded PostgreSQL connection attempted without Local\\LuskIntegrationContractDb")
        return original(*args, **kwargs)

    psycopg.connect = connect
    try:
        yield
    finally:
        psycopg.connect = original


@pytest.fixture(scope="session", autouse=True)
def guarded_schema_templates():
    """Build the run's schema template before any module, and drop it last.

    Building it here (not lazily in the first cloning test) keeps it inside the
    "before" snapshot of the proofs that compare the whole user-schema set, and
    makes the run hold exactly one template regardless of test order.
    """
    if guarded_configuration_present():
        handle = acquire_mutex()
        token = _current_mutex.set(handle)
        try:
            import psycopg

            from api.tests.integration.schema_template import template_schema

            with psycopg.connect(os.environ["LUSK_TEST_PUBLISH_DSN"],
                                 autocommit=True) as connection:
                template_schema(connection)
        finally:
            _current_mutex.reset(token)
            release_mutex(handle)
    yield
    from api.tests.integration.schema_template import drop_templates

    drop_templates()


@pytest.fixture(scope="module", autouse=True)
def integration_db_mutex():
    """Hold the shared mutex for setup, every test, cleanup and verification."""
    if not guarded_configuration_present():
        yield
        return
    handle = acquire_mutex()
    token = _current_mutex.set(handle)
    try:
        yield
    finally:
        _current_mutex.reset(token)
        release_mutex(handle)


@pytest.fixture(scope="module", autouse=True)
def isolated_app_dependencies():
    """No FastAPI dependency override may cross a guarded module boundary."""
    from api import main

    previous = dict(main.app.dependency_overrides)
    main.app.dependency_overrides.clear()
    try:
        yield
    finally:
        main.app.dependency_overrides.clear()
        main.app.dependency_overrides.update(previous)


@pytest.fixture(scope="module", autouse=True)
def guarded_module_schema_lifetime(integration_db_mutex, request):
    """Fail in the owning module if any guarded schema crosses its boundary."""
    if not guarded_configuration_present() or retain_schema():
        yield
        return
    import psycopg

    publish_dsn = os.environ["LUSK_TEST_PUBLISH_DSN"]
    with psycopg.connect(publish_dsn, autocommit=True) as connection:
        before = {row[0] for row in connection.execute(
            "SELECT nspname FROM pg_namespace WHERE nspname LIKE 'it\\_%'"
        ).fetchall()}
    try:
        yield
    finally:
        with psycopg.connect(publish_dsn, autocommit=True) as connection:
            after = {row[0] for row in connection.execute(
                "SELECT nspname FROM pg_namespace WHERE nspname LIKE 'it\\_%'"
            ).fetchall()}
        leaked = sorted(after - before)
        if leaked:
            pytest.fail(
                f"{request.node.module.__name__} left guarded schemas: {leaked}")
