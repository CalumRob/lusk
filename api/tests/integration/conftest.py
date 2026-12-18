"""One guarded-database mutex fixture for Python integration modules."""

from __future__ import annotations

import importlib

import pytest

from api.tests.integration.guarded_database import _current_mutex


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
