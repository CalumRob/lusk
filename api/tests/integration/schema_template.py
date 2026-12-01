"""One guarded schema template per run, cloned per test.

The guarded database is the shared, persistent ``lusk_it_contract`` owned by
``lusk_it_contract_pub``; its isolation contract is a random disposable schema.
``CREATE DATABASE ... TEMPLATE`` is therefore not available (it needs CREATEDB,
would replace the schema-level leftover check with a database-level one, and
would not let the R and Python layers share a template through the same
pristine database). Instead the current ``api/schema.sql`` install is built
once into a private template schema and PostgreSQL duplicates it with the
catalog-driven DDL in :mod:`schema_clone.sql`.

The template is named ``lusk_tpl_*`` on purpose: the guarded lifetime fixtures
only police ``it_*`` schemas, and the template is dropped by the session
fixture (or by the next run after an abnormal exit) so it never appears in a
``Leftover schemas`` report.

:func:`install_schema` is the shared install step: the volume-experiment runner
(``pipeline/scripts/run-volume.ps1``, #1253) builds its one ``vol_*`` schema
through it instead of re-implementing ``api/schema.sql``.
"""

from __future__ import annotations

import os
from pathlib import Path
import time
import uuid

from api.tests.integration.guarded_database import (
    _current_mutex, acquire_mutex, guarded_configuration_present, release_mutex,
)

HERE = Path(__file__).resolve().parent
SCHEMA_SQL = HERE.parents[1] / "schema.sql"
CLONE_SQL = HERE / "schema_clone.sql"

TEMPLATE_PREFIX = "lusk_tpl_"
_STALE_LIKE = "lusk\\_tpl\\_%"
# A live template can belong to another lock-free filtered run. Only names whose
# embedded creation epoch is clearly abandoned (a crashed run) are swept.
STALE_AFTER_SECONDS = 12 * 3600


class _Templates:
    def __init__(self):
        self.schema = None

    def reset(self):
        self.schema = None


_templates = _Templates()


def _quote(value):
    return "'" + value.replace("'", "''") + "'"


def template_created_epoch(name):
    """Return the creation epoch embedded in ``lusk_tpl_<epoch>_<hex>``."""
    if not name.startswith(TEMPLATE_PREFIX):
        return None
    head = name[len(TEMPLATE_PREFIX):].split("_", 1)[0]
    return int(head) if head.isdigit() else None


def _drop_stale_templates(connection, *, now=None):
    """Drop only clearly abandoned templates, never a concurrent fresh one."""
    now = time.time() if now is None else now
    names = [row[0] for row in connection.execute(
        "SELECT nspname FROM pg_namespace WHERE nspname LIKE %s", (_STALE_LIKE,)
    ).fetchall()]
    dropped = []
    for name in names:
        created = template_created_epoch(name)
        if created is None or now - created < STALE_AFTER_SECONDS:
            continue
        connection.execute(f'DROP SCHEMA IF EXISTS "{name}" CASCADE')
        dropped.append(name)
    return dropped


def install_schema(connection, name):
    """Apply the current ``schema.sql`` into a freshly created schema ``name``.

    The guarded template and the volume-experiment runner
    (``pipeline/scripts/run-volume.ps1``) share this one install path: a volume
    experiment must exercise the same ``api/schema.sql`` build, never a second
    implementation.
    """
    connection.execute(f'CREATE SCHEMA "{name}"')
    connection.execute(f'SET search_path TO "{name}"')
    connection.execute(SCHEMA_SQL.read_text(encoding="utf-8"))
    return name


def _build_template(connection):
    """Apply the current schema.sql once into a private template schema."""
    _drop_stale_templates(connection)
    name = f"{TEMPLATE_PREFIX}{int(time.time())}_{uuid.uuid4().hex[:8]}"
    install_schema(connection, name)
    _templates.schema = name
    return name


def template_schema(connection):
    """Return the run's template schema, building it on first use."""
    if _templates.schema is None:
        _build_template(connection)
    return _templates.schema


def clone_schema(connection, destination):
    """Create ``destination`` as a copy of the run's template schema."""
    source = template_schema(connection)
    script = (
        CLONE_SQL.read_text(encoding="utf-8")
        + f"\nSELECT pg_temp.lusk_clone_schema({_quote(source)}, {_quote(destination)});"
    )
    connection.execute(script)
    connection.execute(f'SET search_path TO "{destination}"')


def drop_templates():
    """Drop every template this process created, under the shared mutex."""
    if _templates.schema is None:
        return
    if not guarded_configuration_present():
        _templates.reset()
        return
    name = _templates.schema
    handle = acquire_mutex()
    token = _current_mutex.set(handle)
    try:
        import psycopg

        with psycopg.connect(os.environ["LUSK_TEST_PUBLISH_DSN"], autocommit=True) as connection:
            connection.execute(f'DROP SCHEMA IF EXISTS "{name}" CASCADE')
    finally:
        _current_mutex.reset(token)
        release_mutex(handle)
        _templates.reset()
