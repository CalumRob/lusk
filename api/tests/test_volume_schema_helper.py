"""The volume helper refuses a wrong target before connecting (#1253).

``pipeline/scripts/volume-schema.py`` is the install/drop/size helper behind
``pipeline/scripts/run-volume.ps1``. These proofs stay DB-free: a wrong DSN, a
missing DSN or a schema name outside ``vol_*`` is refused before any connection,
and the helper must keep reusing the guarded schema install.
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
HELPER = REPO / "pipeline" / "scripts" / "volume-schema.py"
CANONICAL_DSN = "postgresql://lusk_it_volume@127.0.0.1:5432/lusk_it_volume"


def _run(arguments, dsn=None):
    environment = {name: value for name, value in os.environ.items()
                   if not name.startswith("LUSK_")}
    if dsn is not None:
        environment["LUSK_VOLUME_DSN"] = dsn
    return subprocess.run([sys.executable, str(HELPER), *arguments],
                          capture_output=True, text=True, env=environment,
                          timeout=60)


def test_volume_helper_reuses_the_guarded_schema_install():
    source = HELPER.read_text(encoding="utf-8")
    assert ("from api.tests.integration.schema_template import install_schema"
            in source)
    # One implementation of "build api/schema.sql into a private schema".
    assert "SCHEMA_SQL" not in source
    assert "read_text" not in source


def test_volume_helper_refuses_a_missing_dsn():
    result = _run(["build", "--name", "vol_1_abcdef01"])
    assert result.returncode != 0
    assert "Refusing: LUSK_VOLUME_DSN is not set" in result.stderr


def test_volume_helper_refuses_any_target_but_the_local_volume_database():
    for dsn in (
        "postgresql://lusk_it_volume@192.168.1.120:5432/lusk_it_volume",
        "postgresql://lusk_it_volume@127.0.0.1:5433/lusk_it_volume",
        "postgresql://lusk_it_volume@127.0.0.1:5432/lusk",
        "postgresql://lusk_it_contract_pub@127.0.0.1:5432/lusk_it_volume",
        "postgresql://lusk_it_volume:secret@127.0.0.1:5432/lusk_it_volume",
    ):
        result = _run(["build", "--name", "vol_1_abcdef01"], dsn=dsn)
        assert result.returncode != 0, dsn
        assert "Refusing:" in result.stderr, dsn


def test_volume_helper_refuses_a_schema_outside_the_volume_prefix():
    for name in ("public", "lusk_tpl_1_abcdef01", "vol_1_ABCDEF01"):
        result = _run(["build", "--name", name], dsn=CANONICAL_DSN)
        assert result.returncode != 0, name
        assert "Refusing: volume schema must be vol_<epoch>_<hex>" in result.stderr
