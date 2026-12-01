"""The run template clones into a schema identical to a fresh schema.sql install.

This is the contract for the per-run template in ``schema_template.py`` and the
catalog-driven clone in ``schema_clone.sql``: a cloned schema must carry the
same tables, columns, constraints, indexes, triggers, functions and table
grants as an install of the current ``api/schema.sql``, and no rows.
"""

from __future__ import annotations

import os
import re
import uuid
from pathlib import Path

import pytest

from api.tests.integration.schema_template import SCHEMA_SQL, clone_schema

pytestmark = pytest.mark.integration


def _configuration():
    required = ("LUSK_TEST_PUBLISH_DSN", "LUSK_TEST_DATABASE_NAME",
                "LUSK_TEST_DATABASE_PREFIX", "LUSK_TEST_ALLOW_SCHEMA_CLEANUP")
    if not all(os.environ.get(name) for name in required):
        pytest.skip("requires the documented guarded lusk_it_* configuration")
    assert os.environ["LUSK_TEST_DATABASE_NAME"].startswith("lusk_it_")
    return os.environ["LUSK_TEST_PUBLISH_DSN"]


def _normalize(text, schema):
    if text is None:
        return None
    text = re.sub(rf'"{re.escape(schema)}"\.', "", text)
    return re.sub(rf"\b{re.escape(schema)}\.", "", text)


def _contract(connection, schema):
    """Schema-local object contract, independent of the schema's name."""
    tables = tuple(row[0] for row in connection.execute(
        """SELECT c.relname FROM pg_class c
           JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname=%s AND c.relkind='r' ORDER BY c.relname""", (schema,)))
    columns = tuple(connection.execute(
        """SELECT table_name,ordinal_position,column_name,data_type,udt_name,
                  is_nullable,column_default,is_identity,identity_generation,is_generated
           FROM information_schema.columns WHERE table_schema=%s
           ORDER BY table_name,ordinal_position""", (schema,)).fetchall())
    constraints = tuple(
        (table, contype, conname, _normalize(definition, schema), validated, deferrable, deferred)
        for table, contype, conname, definition, validated, deferrable, deferred in connection.execute(
            """SELECT t.relname,c.contype,c.conname,pg_get_constraintdef(c.oid),
                      c.convalidated,c.condeferrable,c.condeferred
               FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
               JOIN pg_namespace n ON n.oid=t.relnamespace
               WHERE n.nspname=%s ORDER BY t.relname,c.conname""", (schema,)).fetchall())
    indexes = tuple(
        (table, name, _normalize(definition, schema))
        for table, name, definition in connection.execute(
            """SELECT tablename,indexname,indexdef FROM pg_indexes
               WHERE schemaname=%s ORDER BY tablename,indexname""", (schema,)).fetchall())
    triggers = tuple(
        (table, name, _normalize(definition, schema))
        for table, name, definition in connection.execute(
            """SELECT t.relname,g.tgname,pg_get_triggerdef(g.oid)
               FROM pg_trigger g JOIN pg_class t ON t.oid=g.tgrelid
               JOIN pg_namespace n ON n.oid=t.relnamespace
               WHERE n.nspname=%s AND NOT g.tgisinternal
               ORDER BY t.relname,g.tgname""", (schema,)).fetchall())
    functions = tuple(
        (name, _normalize(definition, schema))
        for name, definition in connection.execute(
            """SELECT p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',
                      pg_get_functiondef(p.oid)
               FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
               WHERE n.nspname=%s ORDER BY 1""", (schema,)).fetchall())
    grants = tuple(connection.execute(
        """SELECT table_name,grantee,privilege_type,is_grantable
           FROM information_schema.role_table_grants WHERE table_schema=%s
           ORDER BY table_name,grantee,privilege_type""", (schema,)).fetchall())
    return {
        "tables": tables,
        "columns": columns,
        "constraints": constraints,
        "indexes": indexes,
        "triggers": triggers,
        "functions": functions,
        "grants": grants,
    }


def test_cloned_schema_matches_a_fresh_schema_sql_install():
    dsn = _configuration()
    psycopg = pytest.importorskip("psycopg")
    fresh = "it_tpl_fresh_" + uuid.uuid4().hex[:12]
    cloned = "it_tpl_clone_" + uuid.uuid4().hex[:12]
    created = False
    try:
        with psycopg.connect(dsn, autocommit=True) as connection:
            connection.execute(f'CREATE SCHEMA "{fresh}"')
            created = True
            connection.execute(f'SET search_path TO "{fresh}"')
            connection.execute(SCHEMA_SQL.read_text(encoding="utf-8"))

            clone_schema(connection, cloned)

            expected = _contract(connection, fresh)
            actual = _contract(connection, cloned)
            for section in expected:
                assert actual[section] == expected[section], section

            # The clone is an empty install, not a copy of test data.
            for table in expected["tables"]:
                count = connection.execute(
                    f'SELECT count(*) FROM "{cloned}"."{table}"').fetchone()[0]
                assert count == 0, table
    finally:
        if created:
            with psycopg.connect(dsn, autocommit=True) as connection:
                for schema in (fresh, cloned):
                    connection.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
