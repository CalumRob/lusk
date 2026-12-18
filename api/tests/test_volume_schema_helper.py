"""The volume helper refuses a wrong target before connecting (#1253).

``pipeline/scripts/volume-schema.py`` is the install/drop/size helper behind
``pipeline/scripts/run-volume.ps1``. These proofs stay DB-free: a wrong DSN, a
missing DSN or a schema name outside ``vol_*`` is refused before any connection,
and the helper installs the v2 schema only through its one applier
(``publication_v2.R install-schema``, #1367).
"""

from __future__ import annotations

import importlib.util
import os
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
HELPER = REPO / "pipeline" / "scripts" / "volume-schema.py"
CANONICAL_DSN = "postgresql://lusk_it_volume@127.0.0.1:5432/lusk_it_volume"


def _load_helper():
    previous = sys.dont_write_bytecode
    sys.dont_write_bytecode = True
    try:
        spec = importlib.util.spec_from_file_location("lusk_volume_schema_helper", HELPER)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module
    finally:
        sys.dont_write_bytecode = previous


def _run(arguments, dsn=None):
    environment = {name: value for name, value in os.environ.items()
                   if not name.startswith("LUSK_")}
    if dsn is not None:
        environment["LUSK_VOLUME_DSN"] = dsn
    return subprocess.run([sys.executable, str(HELPER), *arguments],
                          capture_output=True, text=True, env=environment,
                          timeout=60)


def test_volume_helper_installs_the_v2_schema_through_its_one_applier():
    source = HELPER.read_text(encoding="utf-8")
    # API v1 and its guarded schema-template install are gone (#1367).
    assert "api.tests.integration.schema_template" not in source
    assert "api/schema.sql" not in source
    assert "scripts/publication_v2.R" in source
    assert '"install-schema"' in source
    # One implementation of "build v2-schema.sql into a private schema".
    assert "SCHEMA_SQL" not in source
    assert "read_text" not in source


def test_install_schema_v2_delegates_to_the_r_applier_with_the_target_env(monkeypatch):
    helper = _load_helper()
    captured = {}

    class Result:
        returncode = 0
        stdout = "install-schema : schema v2 installe\n"
        stderr = ""

    def fake_run(arguments, **kwargs):
        captured["arguments"] = arguments
        captured["kwargs"] = kwargs
        return Result()

    monkeypatch.setattr(helper.subprocess, "run", fake_run)
    helper._install_schema_v2("vol_1_abcdef01")

    assert captured["arguments"] == [
        "Rscript", "scripts/publication_v2.R", "install-schema"]
    kwargs = captured["kwargs"]
    assert Path(kwargs["cwd"]) == REPO / "pipeline"
    environment = kwargs["env"]
    assert environment["LUSK_V2_HOST"] == "127.0.0.1"
    assert environment["LUSK_V2_PORT"] == "5432"
    assert environment["LUSK_V2_DB"] == "lusk_it_volume"
    assert environment["LUSK_V2_USER"] == "lusk_it_volume"
    assert environment["LUSK_V2_SCHEMA"] == "vol_1_abcdef01"


def test_install_schema_v2_refuses_when_the_r_applier_fails(monkeypatch):
    helper = _load_helper()

    class Result:
        returncode = 1
        stdout = ""
        stderr = "publication v2 refuse"

    monkeypatch.setattr(helper.subprocess, "run", lambda *args, **kwargs: Result())
    with pytest.raises(SystemExit, match="v2 schema install failed: publication v2 refuse"):
        helper._install_schema_v2("vol_1_abcdef01")


def test_volume_helper_refuses_a_missing_dsn():
    result = _run(["build", "--name", "vol_1_abcdef01"])
    assert result.returncode != 0
    assert "Refusing: LUSK_VOLUME_DSN is not set" in result.stderr


def test_volume_helper_refuses_any_target_but_the_local_volume_database():
    for dsn in (
        "postgresql://lusk_it_volume@192.168.1.120:5432/lusk_it_volume",
        "postgresql://lusk_it_volume@127.0.0.1:5433/lusk_it_volume",
        "postgresql://lusk_it_volume@127.0.0.1:5432/lusk",
        "postgresql://lusk_it_other_pub@127.0.0.1:5432/lusk_it_volume",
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
