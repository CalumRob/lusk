"""The run template clones into a schema identical to a fresh schema.sql install.

This is the contract for the per-run template in ``schema_template.py`` and the
catalog-driven clone in ``schema_clone.sql``: a cloned schema must carry the
same tables, columns, identity sequences, constraints, indexes, triggers,
functions, and table/schema/function/sequence grants as an install of the
current ``api/schema.sql``, and no rows.

The clone is deliberately limited to the object kinds ``schema.sql`` uses. It
fails loudly (here) if a future schema adds a view, materialized view, standalone
sequence, domain, enum, standalone composite, procedure, aggregate, foreign
table, or partitioned table, or if any cloned definition still points at the
template schema.
"""

from __future__ import annotations

import os
import re
import time
import uuid
from pathlib import Path

import pytest

from api.tests.integration.schema_template import (
    SCHEMA_SQL, _drop_stale_templates, clone_schema, template_created_epoch,
    template_schema,
)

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


def _grantee_name(column):
    return f"""CASE WHEN {column}=0 THEN 'PUBLIC' ELSE pg_get_userbyid({column}) END"""


def _unsupported_objects(connection, schema):
    """Object kinds the clone does not handle, returned as labelled rows."""
    problems = []
    for relname, relkind, kind in connection.execute(
        """SELECT c.relname,c.relkind,
                  CASE c.relkind WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized view'
                       WHEN 'p' THEN 'partitioned table' WHEN 'f' THEN 'foreign table'
                       ELSE c.relkind::text END
           FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname=%s AND c.relkind NOT IN ('r','i','S') ORDER BY 1""",
        (schema,)).fetchall():
        problems.append((kind, relname))
    for relname in connection.execute(
        """SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname=%s AND c.relkind='S' AND NOT EXISTS (
             SELECT 1 FROM pg_depend d
             JOIN pg_attribute a ON a.attrelid=d.refobjid AND a.attnum=d.refobjsubid
             WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='i')
           ORDER BY 1""", (schema,)).fetchall():
        problems.append(("standalone sequence", relname[0]))
    for typname, typtype in connection.execute(
        """SELECT t.typname,t.typtype FROM pg_type t
           JOIN pg_namespace n ON n.oid=t.typnamespace
           WHERE n.nspname=%s AND (t.typtype IN ('d','e') OR (t.typtype='c' AND t.typrelid=0))
           ORDER BY 1""", (schema,)).fetchall():
        problems.append(("domain/enum/standalone composite", typname))
    for proname, prokind in connection.execute(
        """SELECT p.proname,p.prokind FROM pg_proc p
           JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname=%s AND p.prokind <> 'f' ORDER BY 1""", (schema,)).fetchall():
        problems.append((f"non-function prokind {prokind}", proname))
    return problems


def _template_references(connection, schema):
    """Definitions in ``schema`` that still point at a lusk_tpl_* schema."""
    tests = [
        ("attribute default", """SELECT c.relname, pg_get_expr(d.adbin,d.adrelid)
            FROM pg_attrdef d JOIN pg_class c ON c.oid=d.adrelid
            JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=%s"""),
        ("constraint", """SELECT c.relname, pg_get_constraintdef(x.oid)
            FROM pg_constraint x JOIN pg_class c ON c.oid=x.conrelid
            JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=%s"""),
        ("index", """SELECT c.relname, pg_get_indexdef(i.indexrelid)
            FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
            JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=%s"""),
        ("trigger", """SELECT c.relname, pg_get_triggerdef(g.oid)
            FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid
            JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname=%s AND NOT g.tgisinternal"""),
        ("function", """SELECT p.proname, pg_get_functiondef(p.oid)
            FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname=%s"""),
    ]
    found = []
    for label, query in tests:
        for name, text in connection.execute(query, (schema,)).fetchall():
            if text and "lusk_tpl_" in text:
                found.append((label, name, text))
    return found


def _identity_sequences(connection, schema):
    rows = connection.execute(
        """SELECT c.relname,a.attname,
                  pg_get_serial_sequence(format('%%I.%%I',n.nspname,c.relname),a.attname)
           FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
           JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname=%s AND a.attidentity <> '' AND a.attnum > 0
           ORDER BY c.relname,a.attname""", (schema,)).fetchall()
    return tuple(rows)


def _schema_grants(connection, schema):
    return tuple(connection.execute(
        f"""SELECT {_grantee_name('a.grantee')},a.privilege_type,a.is_grantable
            FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a
            WHERE n.nspname=%s AND a.grantee <> n.nspowner
            ORDER BY 1,2,3""", (schema,)).fetchall())


def _function_grants(connection, schema):
    return tuple(connection.execute(
        f"""SELECT p.proname,pg_get_function_identity_arguments(p.oid),
                   {_grantee_name('a.grantee')},a.privilege_type,a.is_grantable
            FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace,
            LATERAL aclexplode(p.proacl) a
            WHERE n.nspname=%s AND a.grantee <> p.proowner
            ORDER BY 1,2,3,4,5""", (schema,)).fetchall())


def _sequence_grants(connection, schema):
    return tuple(connection.execute(
        f"""SELECT c.relname,{_grantee_name('a.grantee')},a.privilege_type,a.is_grantable
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace,
            LATERAL aclexplode(c.relacl) a
            WHERE n.nspname=%s AND c.relkind='S' AND a.grantee <> c.relowner
            ORDER BY 1,2,3,4""", (schema,)).fetchall())


def _sequence_parameters(connection, schema):
    return tuple(connection.execute(
        """SELECT sequencename,data_type,start_value,min_value,max_value,
                  increment_by,cycle,cache_size
           FROM pg_sequences WHERE schemaname=%s ORDER BY sequencename""",
        (schema,)).fetchall())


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
               WHERE n.nspname=%s AND p.prokind='f' ORDER BY 1""", (schema,)).fetchall())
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
        "table_grants": grants,
        "schema_grants": _schema_grants(connection, schema),
        "function_grants": _function_grants(connection, schema),
        "sequence_grants": _sequence_grants(connection, schema),
        "sequences": _sequence_parameters(connection, schema),
        "identity_sequences": tuple(
            (table, column, _normalize(sequence, schema))
            for table, column, sequence in _identity_sequences(connection, schema)),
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

            assert _unsupported_objects(connection, fresh) == [], (
                "schema.sql uses an object kind the clone does not handle")
            assert _template_references(connection, fresh) == []

            clone_schema(connection, cloned)

            # A clone that still points at the template (a default, regclass,
            # constraint, index, trigger or function body) is not a clone.
            assert _template_references(connection, cloned) == []
            assert _unsupported_objects(connection, cloned) == []

            expected = _contract(connection, fresh)
            actual = _contract(connection, cloned)
            for section in expected:
                assert actual[section] == expected[section], section

            # Identity sequences are per-schema, never shared with the template.
            for schema in (fresh, cloned):
                identity = _identity_sequences(connection, schema)
                assert identity
                for table, column, sequence in identity:
                    assert sequence and sequence.split(".")[0].strip('"') == schema, (
                        table, column, sequence)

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


def test_fresh_schema_restricts_aedar_comparison_territory_from_the_reader_role():
    """schema.sql REVOKEs the AEDAR territory peers from lusk_reader."""
    dsn = _configuration()
    psycopg = pytest.importorskip("psycopg")
    schema = "it_tpl_priv_" + uuid.uuid4().hex[:12]
    created = False
    try:
        with psycopg.connect(dsn, autocommit=True) as connection:
            created = True
            clone_schema(connection, schema)
            group = f'{schema}.aedar_comparison_group'
            territory = f'{schema}.aedar_comparison_territory'
            assert connection.execute(
                """SELECT has_table_privilege('lusk_reader',%s,'SELECT'),
                          has_table_privilege('lusk_reader',%s,'SELECT')""",
                (group, territory)).fetchone() == (True, False)
            assert connection.execute(
                "SELECT has_table_privilege('lusk_reader',%s,'INSERT,UPDATE,DELETE,TRUNCATE')",
                (territory,)).fetchone()[0] is False
    finally:
        if created:
            with psycopg.connect(dsn, autocommit=True) as connection:
                connection.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')


def test_template_sweep_never_drops_a_concurrent_live_template():
    dsn = _configuration()
    psycopg = pytest.importorskip("psycopg")
    now = int(time.time())
    fresh = f"lusk_tpl_{now}_{uuid.uuid4().hex[:8]}"
    stale = f"lusk_tpl_{now - 13 * 3600}_{uuid.uuid4().hex[:8]}"
    assert template_created_epoch(fresh) == now
    assert template_created_epoch(stale) == now - 13 * 3600
    try:
        with psycopg.connect(dsn, autocommit=True) as connection:
            connection.execute(f'CREATE SCHEMA "{fresh}"')
            connection.execute(f'CREATE SCHEMA "{stale}"')
            template_schema(connection)  # the live run's own template
            dropped = _drop_stale_templates(connection)
            remaining = {row[0] for row in connection.execute(
                "SELECT nspname FROM pg_namespace WHERE nspname IN (%s,%s)",
                (fresh, stale)).fetchall()}
            assert dropped == [stale]
            assert remaining == {fresh}
            assert connection.execute(
                "SELECT count(*) FROM pg_namespace WHERE nspname=%s",
                (template_schema(connection),)).fetchone()[0] == 1
    finally:
        with psycopg.connect(dsn, autocommit=True) as connection:
            for name in (fresh, stale):
                connection.execute(f'DROP SCHEMA IF EXISTS "{name}" CASCADE')
