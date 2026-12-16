"""Tier-A (no database, #1357 PR1) contract tests for the v2 reader core.

The fake connection answers exactly the queries `api.v2_reads` issues and records
every call, so tests can prove the refusal *order* of design-1357 §5: stale, unknown
axis/key/set, descriptor incoherence and the size pre-flight all refuse before a
single `cell` array is fetched. Shapes are pinned field-by-field for plain,
composable, axis-less and two-axis synthetic fixtures; source indexes are pinned
**1-based verbatim** (owner amendment on #1357), including the two-source case.
The exact file → publish → API round trip against a local PostgreSQL is PR3.
"""

import copy
import os
import re
import subprocess
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

import pytest

from api import v2_reads
from api.v2_reads import (
    AxisNotDeclaredError,
    CoordinateNotFoundError,
    DatabaseUnavailableError,
    DuplicateTargetError,
    InvalidTargetsError,
    ResourceNotForSetError,
    ResourceNotFoundError,
    ResponseTooLargeError,
    StaleReferenceError,
    TargetNotFoundError,
    TargetSetNotFoundError,
    V2Config,
    V2ConfigError,
    V2IntegrityError,
    V2Reader,
)

REF = "ref-2026-1"
STATUSES = [(1, "measured"), (2, "suppressed"), (3, "not_available"),
            (4, "unsupported"), (5, "not_published")]


def source(source_id, vintage_id):
    return {"source_id": source_id, "vintage_id": vintage_id,
            "observation_date": "2024-01-01", "publication_date": None,
            "license": None, "attribution": None,
            "url": f"https://example.test/{source_id}"}


def descriptor(resource_id, *, composable=False, axes=(), target_set="tous_territoires",
               reference_version=REF, sources=None, source_sets=None):
    return {
        "resource_id": resource_id,
        "unit": "count" if not composable else "%",
        "composable": composable,
        "axes": [{"name": name, "keys": list(keys)} for name, keys in axes],
        "valid_combinations": None,
        "target_set": target_set,
        "sources": sources if sources is not None else [source("insee", "2024")],
        "source_sets": source_sets if source_sets is not None else [[1]],
        "reference_version": reference_version,
    }


def build_world():
    """A fresh fake database: 2 sets, 4 resources covering every shape kind."""
    densite = descriptor("densite")
    part_passoires = descriptor(
        "part_passoires", composable=True,
        sources=[source("dpe", "2026-v1"), source("insee", "2024")],
        source_sets=[[1, 2], [1]])
    distribution = descriptor("distribution_dpe",
                              axes=[("classe_dpe", ["A", "B", "C"])])
    aedar_mini = descriptor(
        "aedar_mini",
        axes=[("typequ", ["A104", "A105", "ensemble"]), ("measure", ["m1", "m2"])])
    return {
        "live_version": REF,
        "statuses": list(STATUSES),
        "sets": {
            "tous_territoires": {"id": 1, "size": 3, "members": [
                ("commune", "29001", "Alpha", "29", "242900077", None, "C",
                 "042", "20", "29301", "C", "29019", "00", "5303"),
                ("commune", "29002", "Beta", "29", None, "2", None,
                 None, "30", None, "H", "22119", "20", "5305"),
                ("epci", "242900077", "Gamma Agglo", None, None, None, None,
                 None, None, None, None, None, None, None),
            ]},
            "communes": {"id": 2, "size": 2, "members": [
                ("commune", "29001", "Alpha", "29", "242900077", None, "C",
                 "042", "20", "29301", "C", "29019", "00", "5303"),
                ("commune", "29002", "Beta", "29", None, "2", None,
                 None, "30", None, "H", "22119", "20", "5305"),
            ]},
            "vide": {"id": 3, "size": 0, "members": []},
            # #1399 PR2: the three zonage sets. A zonage row carries its
            # verbatim INSEE code and NULL in every membership/parent
            # field (department_id NULL included). The bv code 29001
            # deliberately collides with commune 29001 above — identity
            # is the (type, id) pair (cle_territoire, #1417).
            "aav": {"id": 4, "size": 1, "members": [
                ("aav", "042", "Aire de Brest (fixture)", None, None,
                 None, None, None, None, None, None, None, None, None),
            ]},
            "uu": {"id": 5, "size": 1, "members": [
                ("uu", "29301", "Unité de Brest (fixture)", None, None,
                 None, None, None, None, None, None, None, None, None),
            ]},
            "bv": {"id": 6, "size": 1, "members": [
                ("bv", "29001", "Bassin de Brest (fixture)", None, None,
                 None, None, None, None, None, None, None, None, None),
            ]},
        },
        "resources": {
            "densite": {
                "set_id": 1, "set_slug": "tous_territoires", "descriptor": densite,
                "content_hash": "aa" * 32, "reference_version": REF,
                "row_count": 1, "element_count": 3,
                "published_at": datetime(2026, 12, 1, 10, 30, tzinfo=timezone.utc),
                "cells": [([], [12.5, None, 0.0], None, None, [1, 3, 1], [11, 11, 11])],
            },
            "part_passoires": {
                "set_id": 1, "set_slug": "tous_territoires",
                "descriptor": part_passoires,
                "content_hash": "bb" * 32, "reference_version": REF,
                "row_count": 1, "element_count": 3,
                "published_at": "2026-12-02T09:00:00+00:00",
                "cells": [([], None, [30.0, None, 7.0], [100.0, None, 10.0],
                           [1, 2, 1], [31, 32, 31])],
            },
            "distribution_dpe": {
                "set_id": 1, "set_slug": "tous_territoires",
                "descriptor": distribution,
                "content_hash": "cc" * 32, "reference_version": REF,
                "row_count": 3, "element_count": 9,
                "published_at": "2026-12-03T09:00:00+00:00",
                # deliberately undeclared order: the reader sorts C, A, B -> A, B, C
                "cells": [
                    (["classe_dpe:C"], [3.0, 3.0, 3.0], None, None, [1, 1, 1], [11, 11, 11]),
                    (["classe_dpe:A"], [1.0, 1.0, 1.0], None, None, [1, 1, 1], [11, 11, 11]),
                    (["classe_dpe:B"], [2.0, None, 2.0], None, None, [1, 3, 1], [11, 11, 11]),
                ],
            },
            "aedar_mini": {
                "set_id": 1, "set_slug": "tous_territoires",
                "descriptor": aedar_mini,
                "content_hash": "dd" * 32, "reference_version": REF,
                "row_count": 4, "element_count": 12,
                "published_at": "2026-12-04T09:00:00+00:00",
                "cells": [
                    (["typequ:A104", "measure:m2"], [20.0, 20.0, 20.0], None, None,
                     [1, 1, 1], [11, 11, 11]),
                    (["typequ:A104", "measure:m1"], [10.0, 10.0, 10.0], None, None,
                     [1, 1, 1], [11, 11, 11]),
                ],
            },
        },
        # (source_id, vintage_id) is UNIQUE in the DB: insee/2024 is version 7
        # for every resource (densite and part_passoires alike).
        "source_versions": {7: ("insee", "2024"), 21: ("dpe", "2026-v1")},
        "source_members": {11: [7], 31: [21, 7], 32: [21]},
    }


class Result:
    def __init__(self, rows=(), row=None):
        self.rows = list(rows)
        self.row = row

    def fetchall(self):
        return self.rows

    def fetchone(self):
        return self.row


class FakeConnection:
    """Answers the reader's queries from the world dict; anything else fails loud."""

    def __init__(self, world):
        self.world = world
        self.calls = []
        self.cell_fetch_calls = []

    @contextmanager
    def transaction(self):
        yield self

    def execute(self, query, params=None):
        params = tuple(params) if params is not None else ()
        self.calls.append((query, params))
        world = self.world
        if "SET TRANSACTION" in query:
            return Result()
        if "FROM reference_info" in query:
            version = world["live_version"]
            return Result(row=(version,) if version is not None else None)
        if "ORDER BY r.resource_id" in query:
            rows = [(rid, res["descriptor"], res["content_hash"],
                     res["reference_version"], res["row_count"],
                     res["element_count"], res["published_at"], res["set_slug"])
                    for rid, res in sorted(world["resources"].items())]
            return Result(rows=rows)
        if "WHERE r.resource_id = %s" in query:
            res = world["resources"].get(params[0])
            if res is None:
                return Result(row=None)
            return Result(row=(res["set_id"], res["set_slug"], res["descriptor"],
                               res["content_hash"], res["reference_version"]))
        if "count(*) FROM cell" in query:
            matched = self._matching_cells(params)
            return Result(row=(matched if isinstance(matched, int)
                               else len(matched),))
        if "FROM cell c" in query:
            self.cell_fetch_calls.append((query, params))
            return Result(rows=self._matching_cells(params))
        if "count(*) FROM target_set_member" in query:
            for known in world["sets"].values():
                if known["id"] == params[0]:
                    return Result(row=(known["size"],))
            raise AssertionError(f"unknown set id {params}")
        if "territory_type || ':' || t.territory_id" in query:
            for known in world["sets"].values():
                if known["id"] == params[0]:
                    return Result(rows=[(f"{m[0]}:{m[1]}",)
                                        for m in known["members"]])
            raise AssertionError(f"unknown set id {params}")
        if "FROM target_set_member m" in query:
            for known in world["sets"].values():
                if known["id"] == params[0]:
                    return Result(rows=known["members"])
            raise AssertionError(f"unknown set id {params}")
        if "FROM target_set WHERE set_id = %s" in query:
            known = world["sets"].get(params[0])
            return Result(row=(known["id"], params[0]) if known else None)
        if "FROM cellule_status" in query:
            return Result(rows=world["statuses"])
        if "FROM source_set_member" in query:
            wanted = set(params[0])
            rows = [(set_id, version_id) for set_id, version_ids
                    in world["source_members"].items() if set_id in wanted
                    for version_id in version_ids]
            return Result(rows=rows)
        if "FROM source_version" in query:
            # The reader fetches the whole (small) dictionary, like the R reader:
            # every descriptor source must resolve, used by this read or not.
            rows = [(vid, src, vin) for vid, (src, vin)
                    in world["source_versions"].items()]
            return Result(rows=rows)
        raise AssertionError(query)

    def _matching_cells(self, params):
        """Apply the real cells query, including its SQL-side cibles slice.

        The selected-form query binds one 1-based positions array per array
        column before the usual ``(resource_id, target_set_id, containment)``
        tail; projecting here emulates ``ARRAY(SELECT col[p] ...)`` exactly
        (including PostgreSQL returning NULL for an out-of-bounds subscript).
        ``matched_override`` remains as an explicit escape hatch for scale
        counts that cannot be canned as rows (the oversize pre-flight fixture).
        """
        if len(params) > 3:
            positions = list(params[0])
            resource_id, set_id, containment = params[-3:]
        else:
            positions = None
            resource_id, set_id, containment = params
        resource = self.world["resources"][resource_id]
        if resource.get("matched_override") is not None:
            return resource["matched_override"]
        if set_id != resource["set_id"]:
            return []
        wanted = set(containment)
        cells = [cell for cell in resource["cells"]
                 if wanted <= set(cell[0])]
        if positions is None:
            return cells
        return [self._project_cell(cell, positions) for cell in cells]

    @staticmethod
    def _project_cell(cell, positions):
        def pick(array):
            if array is None:
                # Mirror PostgreSQL: ARRAY(SELECT col[p] FROM unnest(positions))
                # over a NULL column yields an array of NULLs, not NULL.
                return [None for _ in positions]
            return [array[p - 1] if 1 <= p <= len(array) else None
                    for p in positions]
        coordinate, values, numerators, denominators, codes, set_ids = cell
        return (coordinate, pick(values), pick(numerators), pick(denominators),
                pick(codes), pick(set_ids))


class FakePool:
    def __init__(self, world):
        self.connection_obj = FakeConnection(world)

    @contextmanager
    def connection(self):
        yield self.connection_obj


def make_reader(world=None):
    world = copy.deepcopy(world if world is not None else build_world())
    pool = FakePool(world)
    return V2Reader(pool), pool.connection_obj, world


# --- Configuration ---------------------------------------------------------------


def test_config_defaults_match_the_publisher_names():
    config = V2Config.from_env({})
    assert (config.host, config.port, config.dbname, config.user, config.schema) == \
        ("127.0.0.1", 5432, "lusk_v2", "lusk_v2", "public")


def test_config_reads_overrides_and_never_carries_a_password():
    config = V2Config.from_env({
        "LUSK_V2_HOST": "127.0.0.1", "LUSK_V2_PORT": "5544",
        "LUSK_V2_DB": "lusk_it_v2", "LUSK_V2_USER": "lusk_it_v2",
        "LUSK_V2_SCHEMA": "v2t_py_abc123"})
    conninfo = config.conninfo()
    assert "host=127.0.0.1" in conninfo and "port=5544" in conninfo
    assert "dbname=lusk_it_v2" in conninfo and "user=lusk_it_v2" in conninfo
    assert "search_path=v2t_py_abc123" in conninfo
    assert "password" not in conninfo


@pytest.mark.parametrize("env", [
    {"LUSK_V2_PORT": "not-a-port"},
    {"LUSK_V2_PORT": "0"},
    {"LUSK_V2_PORT": "70000"},
    {"LUSK_V2_SCHEMA": "x; DROP TABLE cell"},
    {"LUSK_V2_SCHEMA": "Pas-espace"},
    {"LUSK_V2_SCHEMA": ""},
    {"LUSK_V2_SCHEMA": "1abc"},
    {"LUSK_V2_DB": ""},
])
def test_config_refuses_invalid_values(env):
    with pytest.raises(V2ConfigError):
        V2Config.from_env(env)


def test_import_without_env_connects_to_nothing():
    code = ("from api import v2_reads; "
            "print(v2_reads.pool.cache_info().currsize)")
    env = {k: v for k, v in os.environ.items() if not k.startswith("LUSK_V2")}
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=str(Path(__file__).resolve().parents[2]),
        env=env, capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "0"


# --- Catalogue ---------------------------------------------------------------------


def test_catalogue_shape_is_verbatim_descriptor_plus_row_facts():
    reader, _conn, _world = make_reader()
    body = reader.catalogue()
    assert body["reference_version"] == REF
    assert [entry["descriptor"]["resource_id"] for entry in body["resources"]] == \
        ["aedar_mini", "densite", "distribution_dpe", "part_passoires"]
    densite = next(e for e in body["resources"]
                   if e["descriptor"]["resource_id"] == "densite")
    assert densite == {
        "descriptor": descriptor("densite"),
        "content_hash": "aa" * 32,
        "reference_version": REF,
        "target_set": "tous_territoires",
        "row_count": 1,
        "element_count": 3,
        "published_at": "2026-12-01T10:30:00+00:00",  # datetime -> ISO string
    }


def test_derivation_is_served_verbatim_from_the_stored_descriptor():
    # #1407 : la déclaration de dérivation par niveau vit dans le
    # descripteur stocké et ressort telle quelle (catalogue comme
    # values) — l'API ne la recalcule ni ne la complète jamais.
    derivation = {
        "commune": {"mode": "source"},
        "epci": {"mode": "repool", "grain": "dvf_transactions"},
        "departement": {"mode": "weighted_mean", "weight": "population"},
        "region": {"mode": "sum"},
    }
    world = build_world()
    world["resources"]["densite"]["descriptor"]["derivation"] = derivation
    reader, _conn, _world = make_reader(world)
    body = reader.catalogue()
    densite = next(e for e in body["resources"]
                   if e["descriptor"]["resource_id"] == "densite")
    assert densite["descriptor"]["derivation"] == derivation
    prepared = reader.resolve_values("densite")
    assert prepared.descriptor["derivation"] == derivation


def test_combinaison_is_served_verbatim_from_the_stored_descriptor():
    # #1500 : la Combinaison déclarée par le producteur (terme unique ou
    # carte par clé d'un axe) vit dans le descripteur stocké et ressort
    # telle quelle au catalogue comme sur values — l'API ne la recalcule ni
    # ne la complète jamais.
    world = build_world()
    world["resources"]["densite"]["descriptor"]["combinaison"] = (
        "moyenne_des_valeurs")
    carte = {"m1": "minimum", "m2": "maximum"}
    world["resources"]["aedar_mini"]["descriptor"]["combinaison"] = carte
    reader, _conn, _world = make_reader(world)
    body = reader.catalogue()
    by_id = {e["descriptor"]["resource_id"]: e["descriptor"]
             for e in body["resources"]}
    assert by_id["densite"]["combinaison"] == "moyenne_des_valeurs"
    assert by_id["aedar_mini"]["combinaison"] == carte
    assert reader.resolve_values("densite").descriptor["combinaison"] == (
        "moyenne_des_valeurs")
    assert reader.resolve_values("aedar_mini").descriptor["combinaison"] == carte


def test_catalogue_keeps_a_stale_resource_listed_with_its_old_version():
    world = build_world()
    world["resources"]["densite"]["reference_version"] = "ref-old"
    world["resources"]["densite"]["descriptor"]["reference_version"] = "ref-old"
    reader, _conn, _world = make_reader(world)
    body = reader.catalogue()
    listed = {e["descriptor"]["resource_id"]: e["reference_version"]
              for e in body["resources"]}
    assert listed["densite"] == "ref-old"
    assert body["reference_version"] == REF


def test_catalogue_without_live_reference_is_unavailable():
    world = build_world()
    world["live_version"] = None
    reader, _conn, _world = make_reader(world)
    with pytest.raises(DatabaseUnavailableError) as caught:
        reader.catalogue()
    assert caught.value.status == 503
    assert caught.value.code == "database_unavailable"


# --- Targets -----------------------------------------------------------------------


def test_targets_members_in_set_order_with_null_memberships():
    reader, _conn, _world = make_reader()
    body = reader.targets("tous_territoires")
    assert body["set_id"] == "tous_territoires"
    assert body["reference_version"] == REF
    assert body["members"] == [
        {"territory_type": "commune", "territory_id": "29001", "name": "Alpha",
         "department_id": "29", "epci_id": "242900077",
         "density_class_code": None, "littoral_code": "C",
         "aav_id": "042", "aav_category_code": "20",
         "uu_id": "29301", "uu_category_code": "C",
         "bv_id": "29019", "bv_category_code": "00", "ze_id": "5303"},
        {"territory_type": "commune", "territory_id": "29002", "name": "Beta",
         "department_id": "29", "epci_id": None,
         "density_class_code": "2", "littoral_code": None,
         "aav_id": None, "aav_category_code": "30",
         "uu_id": None, "uu_category_code": "H",
         "bv_id": "22119", "bv_category_code": "20", "ze_id": "5305"},
        {"territory_type": "epci", "territory_id": "242900077", "name": "Gamma Agglo",
         "department_id": None, "epci_id": None,
         "density_class_code": None, "littoral_code": None,
         "aav_id": None, "aav_category_code": None,
         "uu_id": None, "uu_category_code": None,
         "bv_id": None, "bv_category_code": None, "ze_id": None},
    ]


def test_targets_unknown_set_is_404():
    reader, conn, _world = make_reader()
    with pytest.raises(TargetSetNotFoundError) as caught:
        reader.targets("nowhere")
    assert caught.value.status == 404
    assert caught.value.code == "target_set_not_found"
    assert conn.cell_fetch_calls == []


def test_targets_zonage_sets_carry_the_per_type_contract():
    # #1399 PR2: aav/uu/bv are territory levels with their own sets; a zonage
    # row carries its INSEE code verbatim and its type-paired name, and NULL
    # everywhere else (department_id NULL by owner decision 2026-12-11).
    reader, _conn, _world = make_reader()
    expected = {
        "aav": ("aav", "042", "Aire de Brest (fixture)"),
        "uu": ("uu", "29301", "Unité de Brest (fixture)"),
        # Same bare code as commune 29001 in tous_territoires: identity is
        # the (type, id) pair, never the bare code (#1417 cle_territoire).
        "bv": ("bv", "29001", "Bassin de Brest (fixture)"),
    }
    for set_id, (territory_type, territory_id, name) in expected.items():
        body = reader.targets(set_id)
        assert body["set_id"] == set_id
        assert body["reference_version"] == REF
        (member,) = body["members"]
        assert (member["territory_type"], member["territory_id"]) == \
            (territory_type, territory_id), set_id
        assert member["name"] == name, set_id
        for field in ("department_id", "epci_id", "density_class_code",
                      "littoral_code", "aav_id", "aav_category_code",
                      "uu_id", "uu_category_code", "bv_id",
                      "bv_category_code", "ze_id"):
            assert member[field] is None, (set_id, field)


def test_member_fields_pin_the_v2_schema_territory_columns():
    # #1399 PR2 revue S2 — choix Python (pas un test R lisant le tuple
    # Python) : le DDL est l'artefact dont les deux côtés dépendent déjà,
    # et le test R `test-forme-commune.R` épingle DDL ↔
    # reference_v2_colonnes() ; égalité transitive Python ↔ DDL ferme donc
    # Python ↔ R sans coupler cette suite à la syntaxe R (dont
    # COLONNES_APPARTENANCES est composé côté descripteur). `_MEMBER_FIELDS`
    # doit égaler les colonnes `territory` du schéma moins l'identité
    # positionnelle (reference_position, jamais servie comme membre).
    schema_path = (Path(__file__).resolve().parents[2] / "pipeline" / "inst"
                   / "extdata" / "v2-schema.sql")
    schema = schema_path.read_text(encoding="utf-8")
    sans_commentaires = "\n".join(
        ligne for ligne in schema.splitlines()
        if not ligne.strip().startswith("--"))
    bloc = re.search(r"CREATE TABLE territory \((.*?)\);",
                     sans_commentaires, re.S).group(1)
    bloc = re.sub(r"UNIQUE\s*\([^)]*\)", "", bloc)
    colonnes = [entree.strip().split()[0]
                for entree in bloc.split(",") if entree.strip()]
    assert colonnes[0] == "reference_position"
    assert list(v2_reads._MEMBER_FIELDS) == colonnes[1:]


def test_targets_ze_is_not_a_territory_level():
    # ZE2020 stays a commune membership (ze_id), never a level or a set.
    reader, _conn, _world = make_reader()
    with pytest.raises(TargetSetNotFoundError):
        reader.targets("ze")


def test_values_zonage_slots_are_not_available_and_shaped():
    # #1399 PR2: a forme on tous_territoires carries the zonage slots
    # (here one bv appended after the admin members, Law A not_available);
    # the values route shapes them like any other slot — null value,
    # not_available status, verbatim source index — never dropped.
    reader, conn, world = make_reader()
    bv_member = ("bv", "29001", "Bassin de Brest (fixture)", None, None,
                 None, None, None, None, None, None, None, None, None)
    world["sets"]["tous_territoires"]["members"].append(bv_member)
    world["sets"]["tous_territoires"]["size"] = 4
    world["resources"]["densite"]["element_count"] = 4
    world["resources"]["densite"]["cells"] = [
        ([], [12.5, None, 0.0, None], None, None, [1, 3, 1, 3],
         [11, 11, 11, 11])]
    body = reader.values("densite")
    (row,) = body["rows"]
    assert row["values"] == [12.5, None, 0.0, None]
    assert row["statuses"] == ["measured", "not_available", "measured",
                               "not_available"]
    assert row["source_set_indexes"] == [1, 1, 1, 1]
    pairs = [(m["territory_type"], m["territory_id"])
             for m in reader.targets("tous_territoires")["members"]]
    assert ("commune", "29001") in pairs and ("bv", "29001") in pairs \
        and pairs[-1] == ("bv", "29001")


# --- Values: shapes ------------------------------------------------------------------


def test_values_plain_axisless_resource():
    reader, _conn, _world = make_reader()
    body = reader.values("densite")
    assert body["resource_id"] == "densite"
    assert body["content_hash"] == "aa" * 32
    assert body["reference_version"] == REF
    assert body["target_set"] == "tous_territoires"
    assert body["descriptor"] == descriptor("densite")
    assert body["rows"] == [{
        "coordinate": {},
        "values": [12.5, None, 0.0],
        "statuses": ["measured", "not_available", "measured"],
        "source_set_indexes": [1, 1, 1],
    }]


def test_values_composable_two_source_indexes_stay_one_based_verbatim():
    reader, _conn, _world = make_reader()
    body = reader.values("part_passoires")
    (row,) = body["rows"]
    assert row == {
        "coordinate": {},
        "numerators": [30.0, None, 7.0],
        "denominators": [100.0, None, 10.0],
        "statuses": ["measured", "suppressed", "measured"],
        # DB set 31 = {dpe, insee} -> descriptor set 1 = [1, 2];
        # DB set 32 = {dpe}     -> descriptor set 2 = [1]. 1-based, verbatim.
        "source_set_indexes": [1, 2, 1],
    }
    assert body["descriptor"]["source_sets"] == [[1, 2], [1]]


def test_values_rows_sorted_in_declared_axis_key_order():
    reader, _conn, _world = make_reader()
    body = reader.values("distribution_dpe")
    assert [row["coordinate"] for row in body["rows"]] == [
        {"classe_dpe": "A"}, {"classe_dpe": "B"}, {"classe_dpe": "C"}]
    assert body["rows"][1]["values"] == [2.0, None, 2.0]
    assert body["rows"][1]["statuses"] == ["measured", "not_available", "measured"]


def test_values_two_axis_filters_select_by_containment_and_sort():
    reader, conn, _world = make_reader()
    body = reader.values("aedar_mini", filters={"typequ": "A104"})
    assert body["rows"] == [
        {"coordinate": {"typequ": "A104", "measure": "m1"},
         "values": [10.0, 10.0, 10.0],
         "statuses": ["measured", "measured", "measured"],
         "source_set_indexes": [1, 1, 1]},
        {"coordinate": {"typequ": "A104", "measure": "m2"},
         "values": [20.0, 20.0, 20.0],
         "statuses": ["measured", "measured", "measured"],
         "source_set_indexes": [1, 1, 1]},
    ]
    (preflight_query, preflight_params), = [
        call for call in conn.calls if "count(*) FROM cell" in call[0]]
    assert preflight_params == ("aedar_mini", 1, ["typequ:A104"])
    (_query, params), = [call for call in conn.calls if "FROM cell c" in call[0]]
    assert params == ("aedar_mini", 1, ["typequ:A104"])


def test_values_explicit_set_equal_to_the_published_set_serves():
    reader, _conn, _world = make_reader()
    body = reader.values("densite", target_set="tous_territoires")
    assert body["target_set"] == "tous_territoires"
    assert len(body["rows"]) == 1


# --- Values: resolution refusals (nothing fetched) -----------------------------------


def test_values_unknown_resource_is_404_and_fetches_nothing():
    reader, conn, _world = make_reader()
    with pytest.raises(ResourceNotFoundError) as caught:
        reader.values("inconnue")
    assert caught.value.status == 404
    assert caught.value.code == "resource_not_found"
    assert conn.cell_fetch_calls == []


def test_values_unknown_set_slug_and_wrong_set_are_distinct_404s():
    reader, conn, _world = make_reader()
    with pytest.raises(TargetSetNotFoundError):
        reader.values("densite", target_set="nowhere")
    with pytest.raises(ResourceNotForSetError) as caught:
        reader.values("densite", target_set="communes")
    assert caught.value.code == "resource_not_for_set"
    assert caught.value.target_set == "tous_territoires"
    assert conn.cell_fetch_calls == []


def test_values_unknown_axis_is_422_listing_declared_axes():
    reader, conn, _world = make_reader()
    with pytest.raises(AxisNotDeclaredError) as caught:
        reader.values("aedar_mini", filters={"bogus": "x"})
    assert caught.value.status == 422
    assert caught.value.code == "axis_not_declared"
    assert caught.value.declared_axes == ["typequ", "measure"]
    assert conn.cell_fetch_calls == []


def test_values_unknown_key_on_a_declared_axis_is_404():
    reader, conn, _world = make_reader()
    with pytest.raises(CoordinateNotFoundError) as caught:
        reader.values("aedar_mini", filters={"typequ": "ZZZ"})
    assert caught.value.status == 404
    assert caught.value.code == "coordinate_not_found"
    assert caught.value.axis == "typequ" and caught.value.key == "ZZZ"
    assert conn.cell_fetch_calls == []


def test_values_invalid_combination_matching_zero_rows_is_404():
    # No preset count: the fake applies the containment params itself, and no
    # canned AEDAR-mini row is (ensemble, m1) — the 404 arises naturally.
    reader, conn, _world = make_reader()
    with pytest.raises(CoordinateNotFoundError):
        reader.values("aedar_mini",
                      filters={"typequ": "ensemble", "measure": "m1"})
    assert conn.cell_fetch_calls == []


def test_values_stale_reference_refuses_before_any_cell_fetch():
    world = build_world()
    world["resources"]["densite"]["reference_version"] = "ref-old"
    world["resources"]["densite"]["descriptor"]["reference_version"] = "ref-old"
    reader, conn, _world = make_reader(world)
    with pytest.raises(StaleReferenceError) as caught:
        reader.values("densite")
    error = caught.value
    assert error.status == 409 and error.code == "stale_reference"
    assert error.resource_reference_version == "ref-old"
    assert error.reference_version == REF
    assert error.detail() == {
        "code": "stale_reference", "message": error.message,
        "resource_reference_version": "ref-old", "reference_version": REF}
    assert conn.cell_fetch_calls == []


def test_descriptor_disagreeing_with_the_row_is_an_integrity_error():
    world = build_world()
    world["resources"]["densite"]["descriptor"]["resource_id"] = "autre"
    reader, conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError) as caught:
        reader.values("densite")
    assert caught.value.status == 503
    assert caught.value.code == "integrity_error"
    assert conn.cell_fetch_calls == []


def test_values_without_live_reference_is_unavailable():
    world = build_world()
    world["live_version"] = None
    reader, conn, _world = make_reader(world)
    with pytest.raises(DatabaseUnavailableError):
        reader.values("densite")
    assert conn.cell_fetch_calls == []


# --- Values: integrity while shaping ---------------------------------------------------


def test_unknown_status_code_is_an_integrity_error():
    world = build_world()
    world["resources"]["densite"]["cells"][0] = (
        [], [1.0, 2.0, 3.0], None, None, [1, 99, 1], [11, 11, 11])
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.values("densite")


def test_unknown_db_source_set_is_an_integrity_error():
    world = build_world()
    world["resources"]["densite"]["cells"][0] = (
        [], [1.0, 2.0, 3.0], None, None, [1, 1, 1], [999, 11, 11])
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.values("densite")


def test_descriptor_source_absent_from_dictionary_is_an_integrity_error():
    world = build_world()
    world["resources"]["densite"]["descriptor"]["sources"] = [source("absente", "2024")]
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.values("densite")


def test_non_finite_number_is_an_integrity_error():
    world = build_world()
    world["resources"]["densite"]["cells"][0] = (
        [], [float("inf"), 2.0, 3.0], None, None, [1, 1, 1], [11, 11, 11])
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.values("densite")


def test_misaligned_arrays_are_an_integrity_error():
    world = build_world()
    world["resources"]["densite"]["cells"][0] = (
        [], [1.0, 2.0], None, None, [1, 1, 1], [11, 11, 11])
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.values("densite")


# --- Size limit ------------------------------------------------------------------------


def test_estimate_arithmetic_is_the_documented_budget():
    # 4096 fixed + 312 rows * 256 + (312*1268 elements) * 56
    assert v2_reads.estimate_response_bytes(312, 312 * 1268) == \
        4096 + 312 * 256 + 312 * 1268 * 56
    assert v2_reads.LIMIT_BYTES == 32 * 1024 * 1024


def test_oversize_preflight_refuses_before_fetching_cells():
    world = build_world()
    world["resources"]["aedar_mini"]["matched_override"] = 73_360
    world["sets"]["tous_territoires"]["size"] = 1_268
    reader, conn, _world = make_reader(world)
    with pytest.raises(ResponseTooLargeError) as caught:
        reader.values("aedar_mini")
    error = caught.value
    assert error.status == 413 and error.code == "response_too_large"
    assert error.limit_bytes == v2_reads.LIMIT_BYTES
    assert error.rows == 73_360
    assert error.elements == 73_360 * 1_268
    assert error.axes == ["typequ", "measure"]
    assert error.estimated_bytes == v2_reads.estimate_response_bytes(
        73_360, 73_360 * 1_268)
    assert error.estimated_bytes > v2_reads.LIMIT_BYTES
    assert conn.cell_fetch_calls == []


def test_final_serialized_size_check_is_authoritative():
    body = v2_reads.serialize_body({"rows": []})
    v2_reads.check_serialized_size(body, rows=0, elements=0, axes=[])
    with pytest.raises(ResponseTooLargeError) as caught:
        v2_reads.check_serialized_size(
            b"x" * (v2_reads.LIMIT_BYTES + 1), rows=312,
            elements=312 * 1268, axes=["typequ", "measure"])
    error = caught.value
    assert error.actual_bytes == v2_reads.LIMIT_BYTES + 1
    assert error.limit_bytes == v2_reads.LIMIT_BYTES
    assert error.axes == ["typequ", "measure"]


def test_serialize_body_is_compact_utf8_and_refuses_non_finite():
    assert v2_reads.serialize_body({"a": "hab/km²", "b": [1.5, None]}) == \
        '{"a":"hab/km²","b":[1.5,null]}'.encode("utf-8")
    with pytest.raises(ValueError):
        v2_reads.serialize_body({"x": float("nan")})


# --- cibles: optional target filter (#1521) ------------------------------------------


def test_values_cibles_sql_projects_requested_slots_in_postgresql():
    reader, conn, _world = make_reader()
    body = reader.values("densite",
                         cibles=["epci:242900077", "commune:29001"])
    (query, params) = conn.cell_fetch_calls[-1]
    for column in ("values", "numerators", "denominators", "statuses",
                   "source_set_ids"):
        assert (
            f"ARRAY(SELECT c.{column}[p] FROM unnest(%s::int[]) "
            f"WITH ORDINALITY AS u(p, o) ORDER BY o) AS {column}") in query
    # set order is 29001, 29002, epci -> requested slots are 3 then 1 (1-based)
    assert params == ([3, 1], [3, 1], [3, 1], [3, 1], [3, 1],
                      "densite", 1, [])
    assert body["rows"][0]["values"] == [0.0, 12.5]

    # Whole-resource reads keep the unchanged query with no slicing.
    whole = reader.values("densite")
    (whole_query, whole_params) = conn.cell_fetch_calls[-1]
    assert "ARRAY(" not in whole_query
    assert whole_params == ("densite", 1, [])
    assert whole["rows"][0]["values"] == [12.5, None, 0.0]


def test_values_cibles_single_target_slices_aligned_arrays_and_echoes_targets():
    reader, conn, _world = make_reader()
    body = reader.values("densite", cibles=["commune:29002"])
    assert body["targets"] == ["commune:29002"]
    assert body["resource_id"] == "densite"
    assert body["target_set"] == "tous_territoires"
    (row,) = body["rows"]
    assert row["values"] == [None]
    assert row["statuses"] == ["not_available"]
    assert row["source_set_indexes"] == [1]
    assert len(conn.cell_fetch_calls) == 1

    # The whole-resource body is byte-identical to the pre-filter contract.
    whole = reader.values("densite")
    assert "targets" not in whole
    assert whole["rows"][0]["values"] == [12.5, None, 0.0]


def test_values_cibles_composable_slices_in_request_order():
    reader, _conn, _world = make_reader()
    # set order is 29001, 29002, epci; request epci then 29001 (reordered).
    body = reader.values("part_passoires",
                         cibles=["epci:242900077", "commune:29001"])
    assert body["targets"] == ["epci:242900077", "commune:29001"]
    (row,) = body["rows"]
    assert row["numerators"] == [7.0, 30.0]
    assert row["denominators"] == [10.0, 100.0]
    assert row["statuses"] == ["measured", "measured"]
    assert row["source_set_indexes"] == [1, 1]
    assert "values" not in row


def test_values_cibles_combine_with_axis_filters():
    reader, _conn, _world = make_reader()
    body = reader.values("aedar_mini", filters={"typequ": "A104"},
                         cibles=["epci:242900077"])
    assert body["targets"] == ["epci:242900077"]
    assert [row["coordinate"] for row in body["rows"]] == [
        {"typequ": "A104", "measure": "m1"},
        {"typequ": "A104", "measure": "m2"},
    ]
    assert [row["values"] for row in body["rows"]] == [[10.0], [20.0]]


def test_values_cibles_unknown_target_is_typed_404_and_fetches_no_cells():
    reader, conn, _world = make_reader()
    with pytest.raises(TargetNotFoundError) as caught:
        reader.values("densite", cibles=["commune:29001", "commune:99999"])
    assert caught.value.status == 404
    assert caught.value.code == "target_not_found"
    assert caught.value.detail()["target"] == "commune:99999"
    assert caught.value.detail()["target_set"] == "tous_territoires"
    assert conn.cell_fetch_calls == []


def test_values_cibles_target_outside_the_resources_set_is_unknown():
    world = build_world()
    descriptor_communes = descriptor("densite_communes", target_set="communes")
    world["resources"]["densite_communes"] = {
        "set_id": 2, "set_slug": "communes",
        "descriptor": descriptor_communes,
        "content_hash": "ee" * 32, "reference_version": REF,
        "row_count": 1, "element_count": 2,
        "published_at": "2026-12-05T09:00:00+00:00",
        "cells": [([], [12.5, None], None, None, [1, 3], [11, 11])],
    }
    reader, conn, _world = make_reader(world)
    # epci:242900077 is a reference member (set 1) but not of set `communes`.
    with pytest.raises(TargetNotFoundError) as caught:
        reader.values("densite_communes", cibles=["epci:242900077"])
    assert caught.value.detail()["target_set"] == "communes"
    assert conn.cell_fetch_calls == []
    body = reader.values("densite_communes", cibles=["commune:29002"])
    assert body["rows"][0]["values"] == [None]
    assert body["targets"] == ["commune:29002"]


def test_values_cibles_duplicate_or_empty_list_is_typed_422():
    reader, conn, _world = make_reader()
    with pytest.raises(DuplicateTargetError) as caught:
        reader.values("densite", cibles=["commune:29001", "commune:29001"])
    assert caught.value.status == 422
    assert caught.value.code == "duplicate_target"
    assert caught.value.detail()["target"] == "commune:29001"
    with pytest.raises(InvalidTargetsError) as empty:
        reader.values("densite", cibles=[])
    assert empty.value.status == 422
    assert empty.value.code == "invalid_targets"
    assert conn.cell_fetch_calls == []


def test_etag_values_covers_the_ordered_target_list():
    base = v2_reads.etag_values("ab" * 32, "tous_territoires", [])
    one = v2_reads.etag_values("ab" * 32, "tous_territoires", [],
                               targets=["commune:29001"])
    two = v2_reads.etag_values("ab" * 32, "tous_territoires", [],
                               targets=["commune:29001", "commune:29002"])
    two_again = v2_reads.etag_values("ab" * 32, "tous_territoires", [],
                                     targets=("commune:29001", "commune:29002"))
    reversed_order = v2_reads.etag_values(
        "ab" * 32, "tous_territoires", [],
        targets=["commune:29002", "commune:29001"])
    filtered = v2_reads.etag_values("ab" * 32, "tous_territoires",
                                    [("typequ", "A104")],
                                    targets=["commune:29001"])
    assert two == two_again
    assert len({base, one, two, reversed_order, filtered}) == 5
    with pytest.raises(DuplicateTargetError):
        v2_reads.etag_values("ab" * 32, "tous_territoires", [],
                             targets=["commune:29001", "commune:29001"])
    with pytest.raises(InvalidTargetsError):
        v2_reads.etag_values("ab" * 32, "tous_territoires", [], targets=[])
    with pytest.raises(InvalidTargetsError):
        v2_reads.validate_targets([1])


def test_cibles_preflight_size_counts_selected_targets_only():
    reader, conn, _world = make_reader()
    whole = reader.preflight_values(reader.resolve_values("densite"))
    assert whole.set_size == 3
    assert whole.selected_target_count == 3
    assert whole.estimated_bytes == v2_reads.estimate_response_bytes(1, 3)
    sliced = reader.preflight_values(reader.resolve_values(
        "densite", cibles=["commune:29002"]))
    assert sliced.set_size == 3
    assert sliced.selected_target_count == 1
    assert sliced.matched_rows == 1
    assert sliced.estimated_bytes == v2_reads.estimate_response_bytes(1, 1)
    assert conn.cell_fetch_calls == []


def test_cibles_size_guard_counts_the_requested_targets(monkeypatch):
    reader, conn, _world = make_reader()
    # Whole read: 1 row x 3 targets = 4096 + 256 + 3*56 = 4520 estimated.
    # One cible: 1 row x 1 target = 4408 — under a 4500-byte limit.
    monkeypatch.setattr(v2_reads, "LIMIT_BYTES", 4500)
    with pytest.raises(ResponseTooLargeError) as caught:
        reader.values_body(reader.resolve_values("densite"))
    assert caught.value.elements == 3
    assert conn.cell_fetch_calls == []
    body = reader.values_body(reader.resolve_values(
        "densite", cibles=["commune:29001"]))
    assert b'"values":[12.5]' in body
    assert conn.cell_fetch_calls != []


def test_cibles_resolution_precedes_axes_and_stale_refusal():
    world = build_world()
    world["resources"]["aedar_mini"]["reference_version"] = "ref-old"
    world["resources"]["aedar_mini"]["descriptor"]["reference_version"] = "ref-old"
    reader, conn, _world = make_reader(world)
    with pytest.raises(TargetNotFoundError):
        reader.values("aedar_mini", cibles=["commune:99999"])
    with pytest.raises(DuplicateTargetError):
        reader.values("aedar_mini", cibles=["commune:29001", "commune:29001"],
                      filters={"bogus": "x"})
    assert conn.cell_fetch_calls == []


def test_cibles_shorter_cell_array_is_an_integrity_error():
    world = build_world()
    world["resources"]["densite"]["cells"][0] = (
        [], [12.5, None], None, None, [1, 3], [11, 11])
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.values("densite", cibles=["epci:242900077"])


# --- ETags, coordinate stripping, prepared flow -----------------------------------------


def test_etag_values_is_deterministic_and_filter_order_is_canonical():
    forward = v2_reads.etag_values("ab" * 32, "tous_territoires",
                                   [("typequ", "A104"), ("measure", "m1")])
    again = v2_reads.etag_values("ab" * 32, "tous_territoires",
                                 [("typequ", "A104"), ("measure", "m1")])
    reversed_order = v2_reads.etag_values("ab" * 32, "tous_territoires",
                                          [("measure", "m1"), ("typequ", "A104")])
    other_hash = v2_reads.etag_values("cd" * 32, "tous_territoires",
                                      [("typequ", "A104"), ("measure", "m1")])
    assert forward == again and forward.startswith('"') and forward.endswith('"')
    assert len(forward) == 66  # quoted sha256 hex
    assert forward != reversed_order  # caller canonicalises in descriptor order
    assert forward != other_hash
    # pinned exact value for this fixed fixture (preimage "ab…|tous_territoires|typequ=A104|measure=m1")
    assert forward == '"e2a8b58ce71de7ca34e2b22c598bc7294bfe43463fd8e7053e4456156d9cc7c2"'
    with pytest.raises(AxisNotDeclaredError):
        v2_reads.etag_values("ab" * 32, "tous_territoires",
                             [("typequ", "A104"), ("typequ", "A105")])


def test_validate_filter_pairs_rejects_a_repeated_axis_typed():
    pairs = v2_reads.validate_filter_pairs(
        [("typequ", "A104"), ("measure", "m1")])
    assert pairs == (("typequ", "A104"), ("measure", "m1"))
    with pytest.raises(AxisNotDeclaredError) as caught:
        v2_reads.validate_filter_pairs(
            [("typequ", "A104"), ("measure", "m1"), ("typequ", "A105")])
    assert caught.value.status == 422
    assert caught.value.code == "axis_not_declared"
    assert caught.value.axis == "typequ"


def test_etag_catalogue_and_targets_move_with_their_facts():
    reader, _conn, _world = make_reader()
    catalogue = reader.catalogue()
    etag = v2_reads.etag_catalogue(catalogue["reference_version"],
                                   catalogue["resources"])
    assert etag == v2_reads.etag_catalogue(catalogue["reference_version"],
                                           catalogue["resources"])
    changed = copy.deepcopy(catalogue["resources"])
    changed[0]["content_hash"] = "ff" * 32
    assert etag != v2_reads.etag_catalogue(catalogue["reference_version"], changed)

    targets = reader.targets("communes")
    targets_etag = v2_reads.etag_targets(
        targets["set_id"], targets["reference_version"], targets["members"])
    assert targets_etag == v2_reads.etag_targets(
        targets["set_id"], targets["reference_version"], targets["members"])
    changed_members = copy.deepcopy(targets["members"])
    changed_members[0]["name"] = "Renommée"
    assert targets_etag != v2_reads.etag_targets(
        targets["set_id"], targets["reference_version"], changed_members)


def test_if_none_match_weak_comparison():
    etag = '"abc123"'
    assert v2_reads.if_none_match_matches(etag, etag)
    assert v2_reads.if_none_match_matches('"zzz", "abc123"', etag)
    assert v2_reads.if_none_match_matches('W/"abc123"', etag)
    assert v2_reads.if_none_match_matches("*", etag)
    assert not v2_reads.if_none_match_matches('"other"', etag)
    assert not v2_reads.if_none_match_matches(None, etag)
    assert not v2_reads.if_none_match_matches("", etag)


AXES_TWO = [{"name": "typequ", "keys": ["A104", "A105"]},
            {"name": "measure", "keys": ["m1", "m2"]}]


def test_parse_coordinate_strips_prefixes_exactly():
    assert v2_reads.parse_coordinate(
        ["typequ:A104", "measure:m1"], AXES_TWO) == \
        {"typequ": "A104", "measure": "m1"}
    assert v2_reads.parse_coordinate([], []) == {}
    with pytest.raises(V2IntegrityError):
        v2_reads.parse_coordinate(["measure:m1", "typequ:A104"], AXES_TWO)
    with pytest.raises(V2IntegrityError):
        v2_reads.parse_coordinate(["A104"], AXES_TWO[:1])
    with pytest.raises(V2IntegrityError):
        v2_reads.parse_coordinate(["typequ:A104"], AXES_TWO)
    with pytest.raises(V2IntegrityError):  # key not declared for its axis
        v2_reads.parse_coordinate(["typequ:ZZZ", "measure:m1"], AXES_TWO)


def test_resolve_is_the_304_ready_stage_and_fetches_no_cells():
    reader, conn, _world = make_reader()
    prepared = reader.resolve_values(
        "aedar_mini", filters={"measure": "m1", "typequ": "A104"})
    # canonicalised into descriptor-axis order regardless of caller order
    assert prepared.selected_filters == (("typequ", "A104"), ("measure", "m1"))
    assert prepared.containment == ("typequ:A104", "measure:m1")
    assert prepared.etag == v2_reads.etag_values(
        "dd" * 32, "tous_territoires",
        [("typequ", "A104"), ("measure", "m1")])
    assert conn.cell_fetch_calls == []

    prepared = reader.preflight_values(prepared)
    # the fake applies both containment keys: only the (A104, m1) canned row matches
    assert prepared.matched_rows == 1
    assert prepared.set_size == 3
    assert prepared.estimated_bytes == v2_reads.estimate_response_bytes(1, 3)

    body = reader.fetch_values(prepared)
    assert body["rows"][0]["coordinate"] == {"typequ": "A104", "measure": "m1"}


# --- Review round (PR #1386): items 1–8 ---------------------------------------------


def test_filtered_read_resolves_unused_descriptor_sets_without_error():
    # Item 1: descriptor declares sets [[1], [2]] (insee-only, dpe-only) but the
    # served slots use only set 1. Resolving every descriptor set must not need
    # version rows fetched only for used sets — the whole dictionary is fetched.
    world = build_world()
    world["resources"]["densite"]["descriptor"]["sources"] = [
        source("insee", "2024"), source("dpe", "2026-v1")]
    world["resources"]["densite"]["descriptor"]["source_sets"] = [[1], [2]]
    world["source_members"] = {11: [7], 12: [21]}
    reader, _conn, _world = make_reader(world)
    body = reader.values("densite")
    assert body["rows"][0]["source_set_indexes"] == [1, 1, 1]


def test_fetch_revalidates_the_live_reference_inside_its_transaction():
    # Item 2: the version moves between preflight and fetch (PR2's resolved
    # 304 path runs several transactions) — fetch must refuse stale, serve nothing.
    reader, conn, world = make_reader()
    prepared = reader.resolve_values("densite")
    prepared = reader.preflight_values(prepared)
    world["live_version"] = "ref-2"
    with pytest.raises(StaleReferenceError) as caught:
        reader.fetch_values(prepared)
    assert caught.value.resource_reference_version == REF
    assert caught.value.reference_version == "ref-2"
    assert conn.cell_fetch_calls == []


def test_stored_coordinate_with_undeclared_key_is_an_integrity_error():
    world = build_world()
    world["resources"]["distribution_dpe"]["cells"][0] = (
        ["classe_dpe:Z"], [1.0, 1.0, 1.0], None, None, [1, 1, 1], [11, 11, 11])
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.values("distribution_dpe")


def test_string_shaped_axis_keys_are_an_integrity_error():
    world = build_world()
    world["resources"]["distribution_dpe"]["descriptor"]["axes"][0]["keys"] = "ABC"
    reader, conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.values("distribution_dpe")
    assert conn.cell_fetch_calls == []


def test_source_entry_missing_a_key_is_an_integrity_error():
    world = build_world()
    del world["resources"]["densite"]["descriptor"]["sources"][0]["license"]
    reader, conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.values("densite")
    assert conn.cell_fetch_calls == []


def test_pool_wraps_invalid_config_into_typed_unavailable(monkeypatch):
    # Item 4: bad env surfaces as the typed 503 at first use, never at import.
    monkeypatch.setenv("LUSK_V2_SCHEMA", "x; DROP TABLE cell")
    v2_reads.pool.cache_clear()
    try:
        with pytest.raises(DatabaseUnavailableError) as caught:
            v2_reads.pool()
        assert caught.value.status == 503
        assert caught.value.code == "database_unavailable"
        with pytest.raises(DatabaseUnavailableError):
            v2_reads.get_reader()
    finally:
        v2_reads.pool.cache_clear()


def test_values_body_preserves_negative_zero_sign():
    # Item 6: -0.0 stays -0.0 in the serialized body.
    import json as _json
    import math as _math
    reader, _conn, world = make_reader()
    world["resources"]["densite"]["cells"][0] = (
        [], [-0.0, None, 0.0], None, None, [1, 3, 1], [11, 11, 11])
    prepared = reader.preflight_values(reader.resolve_values("densite"))
    body = reader.values_body(prepared)
    assert b"-0.0" in body
    values = _json.loads(body)["rows"][0]["values"]
    assert values[0] == 0.0 and _math.copysign(1.0, values[0]) == -1.0


def test_values_body_final_stage_refuses_a_body_over_the_limit():
    # Item 6: estimate passes (counts are small) but the serialized body does not.
    reader, _conn, world = make_reader()
    big = 1.2345678901234567
    world["resources"]["densite"]["cells"] = [(
        [], [big] * 2_000_000, None, None,
        [1] * 2_000_000, [11] * 2_000_000)]
    prepared = reader.preflight_values(reader.resolve_values("densite"))
    assert prepared.estimated_bytes <= v2_reads.LIMIT_BYTES
    with pytest.raises(ResponseTooLargeError) as caught:
        reader.values_body(prepared)
    assert caught.value.actual_bytes > v2_reads.LIMIT_BYTES
    assert caught.value.limit_bytes == v2_reads.LIMIT_BYTES


def test_catalogue_descriptor_reference_mismatch_is_an_integrity_error():
    world = build_world()
    world["resources"]["densite"]["descriptor"]["reference_version"] = "ref-other"
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.catalogue()


def test_catalogue_descriptor_target_set_mismatch_is_an_integrity_error():
    world = build_world()
    world["resources"]["densite"]["descriptor"]["target_set"] = "communes"
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError):
        reader.catalogue()


def test_resolution_precedence_axis_and_set_before_stale():
    # Item 8 order: resource → descriptor → set → axes/keys → stale → ETag.
    world = build_world()
    world["resources"]["densite"]["reference_version"] = "ref-old"
    world["resources"]["densite"]["descriptor"]["reference_version"] = "ref-old"
    reader, conn, _world = make_reader(world)
    with pytest.raises(TargetSetNotFoundError):
        reader.values("densite", target_set="nowhere")
    with pytest.raises(AxisNotDeclaredError):
        reader.values("densite", filters={"bogus": "x"})
    assert conn.cell_fetch_calls == []


def test_malformed_if_none_match_neither_crashes_nor_matches():
    etag = '"abc123"'
    for garbage in ('"unclosed', "W/", ",,,", "not-an-etag", 'W/"unclosed'):
        assert not v2_reads.if_none_match_matches(garbage, etag)


def test_targets_existing_empty_set_serves_no_members():
    reader, _conn, _world = make_reader()
    assert reader.targets("vide") == {
        "set_id": "vide", "reference_version": REF, "members": []}


# --- axis_names (PR2 review round: duplicate-axis enrichment) -----------------------


def test_axis_names_returns_declared_axes_in_descriptor_order():
    reader, conn, _world = make_reader()
    assert reader.axis_names("aedar_mini") == ["typequ", "measure"]
    assert reader.axis_names("densite") == []
    assert conn.cell_fetch_calls == []


def test_axis_names_unknown_resource_is_typed_404():
    reader, _conn, _world = make_reader()
    with pytest.raises(ResourceNotFoundError) as caught:
        reader.axis_names("inconnue")
    assert caught.value.status == 404
    assert caught.value.code == "resource_not_found"


def test_axis_names_descriptor_mismatch_is_typed_503():
    world = build_world()
    world["resources"]["densite"]["descriptor"]["resource_id"] = "autre"
    reader, _conn, _world = make_reader(world)
    with pytest.raises(V2IntegrityError) as caught:
        reader.axis_names("densite")
    assert caught.value.status == 503
    assert caught.value.code == "integrity_error"


def test_axis_names_has_no_stale_gate():
    # No stale check (and no set gate): a stale resource still yields its
    # declared axes, so PR2 can answer the duplicate-axis 422 with them.
    world = build_world()
    world["resources"]["aedar_mini"]["reference_version"] = "ref-old"
    world["resources"]["aedar_mini"]["descriptor"]["reference_version"] = "ref-old"
    reader, conn, _world = make_reader(world)
    assert reader.axis_names("aedar_mini") == ["typequ", "measure"]
    assert conn.cell_fetch_calls == []
