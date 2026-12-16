"""Read-only reader for the v2 publication database (`lusk_v2`, ADR-0053, #1357).

PR1 of the API v2 work: this module is the reader core only — configuration, a lazy
connection pool, the three read operations behind the future
``GET /api/v2/catalogue|targets/{set}|values/{resource}`` routes, pure shaping
helpers, ETag preimages and the one size limit. There is deliberately no HTTP here;
the FastAPI app arrives in PR2 and consumes this module.

Contracts honoured (design note `design-1357.md`, owner decisions on #1357):

- English wire names; the published descriptor is served **verbatim**.
- Source indexes stay **1-based verbatim**: a slot's ``source_set_indexes`` entry is
  the 1-based position of its set in ``descriptor["source_sets"]`` (whose members are
  1-based into ``descriptor["sources"]``), exactly the aligned Forme commune form.
  DB global source-set ids are translated to those positions, as the R reader
  ``lire_ressource_v2`` does; an untranslatable id is an integrity error.
- One serialized-size limit for every resource (32 MiB): a pre-flight estimate
  refuses before any cell array is detoasted, and ``check_serialized_size`` is the
  authoritative final check on the bytes actually sent.
- A resource aligned to a stale territory reference is refused *before* its cells
  are fetched (``StaleReferenceError``; HTTP 409 mapping is PR2's).
- Passwords come only from libpq (passfile); this module reads no password env and
  never sets ``PGPASSFILE``. Importing it touches neither the DB nor the environment:
  the pool is built lazily by :func:`pool` on first use, like v1's ``api.main``.
"""

import hashlib
import json
import math
import os
import re
from contextlib import contextmanager
from dataclasses import dataclass, replace
from functools import lru_cache
from typing import Iterable, Mapping, Optional, Sequence

from psycopg_pool import ConnectionPool

# --- The one size limit (#1357 Q1) --------------------------------------------

LIMIT_BYTES = 32 * 1024 * 1024
# Pre-flight estimate budget. A slot's worst JSON text (two 17-digit floats, the
# longest status word, a source index, separators) is ~71 B; 56 B/slot keeps the
# estimate for a legitimate filtered one-TYPEQU AEDAR read (~22 MB) under the limit
# while the unfiltered read (~5 GB estimated) refuses before detoasting anything.
BYTES_PER_SLOT_ESTIMATE = 56
BYTES_PER_ROW_ESTIMATE = 256
FIXED_OVERHEAD_ESTIMATE = 4096


def estimate_response_bytes(rows: int, elements: int) -> int:
    """Pre-flight size estimate from matched row/element counts (no DB access)."""
    return FIXED_OVERHEAD_ESTIMATE + rows * BYTES_PER_ROW_ESTIMATE \
        + elements * BYTES_PER_SLOT_ESTIMATE


# --- Errors --------------------------------------------------------------------
# One envelope for PR2 to map onto HTTP: ``V2ReadError.detail()`` is
# ``{"code": …, "message": …, **fields}`` under FastAPI's ``{"detail": …}``, with
# ``status`` the HTTP status the route will answer. Codes/statuses are the design
# note §6 table as decided on #1357.


class V2ReadError(Exception):
    status = 500
    code = "internal_error"

    def __init__(self, message: str, **fields):
        super().__init__(message)
        self.message = message
        self.fields = fields
        for key, value in fields.items():
            setattr(self, key, value)

    def detail(self) -> dict:
        return {"code": self.code, "message": self.message, **self.fields}


class ResourceNotFoundError(V2ReadError):
    status = 404
    code = "resource_not_found"


class TargetSetNotFoundError(V2ReadError):
    status = 404
    code = "target_set_not_found"


class ResourceNotForSetError(V2ReadError):
    status = 404
    code = "resource_not_for_set"


class AxisNotDeclaredError(V2ReadError):
    status = 422
    code = "axis_not_declared"


class CoordinateNotFoundError(V2ReadError):
    status = 404
    code = "coordinate_not_found"


class TargetNotFoundError(V2ReadError):
    """A ``cibles`` key is not a member of the resource's target set (#1521)."""

    status = 404
    code = "target_not_found"


class DuplicateTargetError(V2ReadError):
    """A ``cibles`` key is named more than once (#1521)."""

    status = 422
    code = "duplicate_target"


class InvalidTargetsError(V2ReadError):
    """An empty ``cibles`` list cannot select anything (#1521)."""

    status = 422
    code = "invalid_targets"


class StaleReferenceError(V2ReadError):
    status = 409
    code = "stale_reference"


class VersionPerimeeError(V2ReadError):
    """The requested ``version`` fingerprint is no longer the published one (#1543)."""

    status = 409
    code = "version_perimee"


class ResponseTooLargeError(V2ReadError):
    status = 413
    code = "response_too_large"

    def __init__(self, message: str, *, rows: int, elements: int,
                 axes: Sequence[str], estimated_bytes: Optional[int] = None,
                 actual_bytes: Optional[int] = None):
        fields = {"limit_bytes": LIMIT_BYTES, "rows": rows,
                  "elements": elements, "axes": list(axes)}
        if estimated_bytes is not None:
            fields["estimated_bytes"] = estimated_bytes
        if actual_bytes is not None:
            fields["actual_bytes"] = actual_bytes
        super().__init__(message, **fields)


class V2IntegrityError(V2ReadError):
    """The published DB disagrees with itself (descriptor, codes, source sets)."""

    status = 503
    code = "integrity_error"


class DatabaseUnavailableError(V2ReadError):
    status = 503
    code = "database_unavailable"


class V2ConfigError(ValueError):
    """Invalid ``LUSK_V2_*`` configuration (raised at pool creation, never import)."""


# --- Configuration -------------------------------------------------------------
# The discrete names the R publisher uses for this database family
# (`publication_v2.R: parametres_connexion_v2`); password only via libpq passfile.

_SCHEMA_RE = re.compile(r"^[a-z_][a-z0-9_]*$")
_SLUG_RE = re.compile(r"^[a-z0-9_]+$")
_SOURCE_FIELDS = {"source_id", "vintage_id", "observation_date",
                  "publication_date", "license", "attribution", "url"}


@dataclass(frozen=True)
class V2Config:
    host: str = "127.0.0.1"
    port: int = 5432
    dbname: str = "lusk_v2"
    user: str = "lusk_v2"
    schema: str = "public"

    def __post_init__(self):
        for name in ("host", "dbname", "user"):
            value = getattr(self, name)
            if not isinstance(value, str) or not value.strip():
                raise V2ConfigError(f"LUSK_V2_{name.upper()} must be a non-empty string")
        if not isinstance(self.port, int) or isinstance(self.port, bool) \
                or not (1 <= self.port <= 65535):
            raise V2ConfigError(f"LUSK_V2_PORT must be an integer in 1..65535: {self.port!r}")
        # Same slug discipline as R's valider_nom_schema_v2: the schema name is the
        # one value interpolated into SQL (search_path), so it is validated, never
        # merely quoted.
        if not isinstance(self.schema, str) or not _SCHEMA_RE.match(self.schema):
            raise V2ConfigError(
                f"LUSK_V2_SCHEMA must match ^[a-z_][a-z0-9_]*$: {self.schema!r}")

    @classmethod
    def from_env(cls, env: Optional[Mapping[str, str]] = None) -> "V2Config":
        env = os.environ if env is None else env
        raw_port = env.get("LUSK_V2_PORT", "5432")
        try:
            port = int(raw_port)
        except (TypeError, ValueError):
            raise V2ConfigError(f"LUSK_V2_PORT must be an integer: {raw_port!r}") from None
        return cls(
            host=env.get("LUSK_V2_HOST", "127.0.0.1"),
            port=port,
            dbname=env.get("LUSK_V2_DB", "lusk_v2"),
            user=env.get("LUSK_V2_USER", "lusk_v2"),
            schema=env.get("LUSK_V2_SCHEMA", "public"),
        )

    def conninfo(self) -> str:
        """libpq conninfo for this config. Carries no password — libpq reads it
        from the passfile (``PGPASSFILE`` or the platform default)."""
        from psycopg.conninfo import make_conninfo

        return make_conninfo(
            host=self.host, port=self.port, dbname=self.dbname, user=self.user,
            options=f"-c search_path={self.schema}")


def create_pool(config: Optional[V2Config] = None) -> ConnectionPool:
    config = V2Config.from_env() if config is None else config
    return ConnectionPool(conninfo=config.conninfo(), min_size=0, max_size=4,
                          open=True, kwargs={"autocommit": True})


@lru_cache(maxsize=1)
def pool() -> ConnectionPool:
    """The process pool, built lazily on first use (import touches no DB/config).

    An invalid ``LUSK_V2_*`` environment surfaces here — at first use, never at
    import — as the typed 503 ``database_unavailable`` the routes will answer.
    """
    try:
        return create_pool()
    except V2ConfigError as exc:
        raise DatabaseUnavailableError(
            "the v2 database configuration is invalid") from exc


def get_reader() -> "V2Reader":
    return V2Reader(pool())


# --- Pure helpers: serialization, size, ETags ----------------------------------


def serialize_body(payload) -> bytes:
    """The one JSON serialization for v2 bodies (compact, UTF-8, finite only).

    ``allow_nan=False`` makes a non-finite number a loud ``ValueError`` instead of
    invalid JSON; published DBs cannot contain one (``publish`` refuses them) and
    the shaper double-checks, so this is a backstop, not the control.
    """
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"),
                      allow_nan=False).encode("utf-8")


def check_serialized_size(body: bytes, *, rows: int, elements: int,
                          axes: Sequence[str]) -> None:
    """Authoritative size check on the exact bytes about to be sent."""
    if len(body) > LIMIT_BYTES:
        raise ResponseTooLargeError(
            "Response exceeds the one size limit; filter by a coordinate axis",
            rows=rows, elements=elements, axes=axes, actual_bytes=len(body))


def _quoted_sha256(preimage: str) -> str:
    return '"' + hashlib.sha256(preimage.encode("utf-8")).hexdigest() + '"'


def etag_catalogue(reference_version: str, resources: Iterable[Mapping]) -> str:
    """Strong ETag for the catalogue body: live version + per-resource identity.

    ``resources`` are catalogue body entries (``descriptor`` carries the id).
    Entries must already be in body order (``resource_id`` sorted by the query).
    """
    lines = [f"reference_version={reference_version}"]
    for entry in resources:
        resource_id = entry.get("resource_id") or entry["descriptor"]["resource_id"]
        lines.append("|".join((
            resource_id, entry["content_hash"], entry["reference_version"],
            str(entry["row_count"]), str(entry["element_count"]))))
    return _quoted_sha256("\n".join(lines))


def etag_targets(set_id: str, reference_version: str,
                 members: Iterable[Mapping]) -> str:
    """Strong ETag for a targets body: set, live version and every member row."""
    lines = [f"set_id={set_id}", f"reference_version={reference_version}"]
    for member in members:
        lines.append(json.dumps(member, ensure_ascii=False, sort_keys=True,
                                separators=(",", ":")))
    return _quoted_sha256("\n".join(lines))


def validate_filter_pairs(pairs: Iterable[tuple]) -> tuple:
    """Validate ``(axis, key)`` filter pairs: each axis at most once.

    PR2 calls this on the raw query params before building a dict (a dict would
    silently drop a repeated axis); the reader calls it on its canonical pairs.
    A repeated axis is the typed 422 ``axis_not_declared`` error.
    """
    seen = set()
    validated = []
    for axis, key in pairs:
        if axis in seen:
            raise AxisNotDeclaredError(
                f"duplicate axis filter: {axis!r}", axis=axis)
        seen.add(axis)
        validated.append((axis, key))
    return tuple(validated)


def validate_targets(cibles: Iterable[str]) -> tuple:
    """Canonicalise a ``cibles`` request: one or more distinct target keys.

    Repeatable query parameter (``?cibles=a&cibles=b``); the request order is
    kept because the response arrays align to it (it is part of the
    representation and of the ETag). An empty list, a repeated key and a
    non-string key are typed refusals; membership of the resource's target set
    is checked against the database by :meth:`V2Reader.resolve_values`.
    """
    targets = []
    seen = set()
    for target in cibles:
        if not isinstance(target, str):
            raise InvalidTargetsError(
                "cibles must be territory keys (type:code)", target=target)
        if target in seen:
            raise DuplicateTargetError(f"duplicate target: {target!r}",
                                       target=target)
        seen.add(target)
        targets.append(target)
    if not targets:
        raise InvalidTargetsError("cibles must name at least one target")
    return tuple(targets)


def etag_values(content_hash: str, target_set: str,
                selected_filters: Iterable[tuple],
                targets: Optional[Iterable[str]] = None) -> str:
    """Strong ETag for a values body, computable *before* fetching any cell.

    ``selected_filters`` is an iterable of ``(axis, key)`` pairs already in
    descriptor-axis order (see :meth:`V2Reader.resolve_values`); the same content
    hash with the same canonical request yields the same representation because
    ``publish`` replaces rows and hash atomically. Duplicate axes are rejected
    with the typed axis error (:func:`validate_filter_pairs`). When ``targets``
    is given (the ``cibles`` filter, #1521), the ordered target list is part of
    the preimage: reordering or changing the targets changes the ETag. Target
    keys always carry ``:`` and axis keys never do, so the two parts stay
    unambiguous.
    """
    parts = [content_hash, target_set]
    for axis, key in validate_filter_pairs(selected_filters):
        parts.append(f"{axis}={key}")
    if targets is not None:
        # Whole-resource reads keep their pre-#1521 preimage (and ETag) byte
        # for byte; a filtered representation adds its ordered target list.
        parts.append("targets=" + ",".join(validate_targets(targets)))
    return _quoted_sha256("|".join(parts))


def if_none_match_matches(header: Optional[str], etag: str) -> bool:
    """RFC 9110 weak comparison for a GET ``If-None-Match`` value against the
    current strong ETag. ``*`` matches any existing representation."""
    if not header:
        return False
    for candidate in header.split(","):
        candidate = candidate.strip()
        if candidate == "*":
            return True
        if candidate.startswith("W/"):
            candidate = candidate[2:].strip()
        if candidate == etag:
            return True
    return False


# --- Pure helpers: coordinates, statuses, source translation -------------------


def containment_keys(selected_filters: Iterable[tuple]) -> tuple:
    """Axis-prefixed DB coordinate keys for a GIN containment match."""
    return tuple(f"{axis}:{key}" for axis, key in selected_filters)


def parse_coordinate(raw_coordinate: Sequence[str], axes: Sequence[Mapping]) -> dict:
    """Strip ``axis:`` prefixes, verifying axis order *and* key membership.

    ``axes`` is the descriptor's axes list (``{"name", "keys"}`` entries).
    Containment on prefixed keys is already exact (axis names unique, keys cannot
    contain ``:``); this is the shaping-time integrity assertion on detoasted rows:
    prefix sequence equals the declared axes and every bare key is declared for
    its axis, so row sorting downstream can never KeyError.
    """
    if len(raw_coordinate) != len(axes):
        raise V2IntegrityError(
            f"coordinate {list(raw_coordinate)!r} does not match {len(axes)} axes")
    coordinate = {}
    for raw, axis in zip(raw_coordinate, axes):
        name = axis["name"]
        prefix, sep, key = raw.partition(":")
        if not sep or prefix != name or not key:
            raise V2IntegrityError(
                f"coordinate key {raw!r} is not prefixed by declared axis {name!r}")
        if key not in axis["keys"]:
            raise V2IntegrityError(
                f"coordinate key {raw!r} is not a declared key of axis {name!r}")
        coordinate[name] = key
    return coordinate


def status_word_map(status_rows: Iterable[tuple]) -> dict:
    """``{code: word}`` from ``cellule_status`` rows."""
    return {code: label for code, label in status_rows}


def source_set_index_by_db_id(descriptor: Mapping, version_rows: Iterable[tuple],
                              member_rows: Iterable[tuple]) -> dict:
    """Map DB ``source_set_id`` → 1-based position in ``descriptor["source_sets"]``.

    Port of the translation ``lire_ressource_v2`` performs: descriptor source
    versions (1-based indexes into ``sources``) are resolved to DB version ids via
    ``(source_id, vintage_id)``; each descriptor set becomes the frozenset of its
    DB version ids; each DB set becomes the frozenset of its member version ids.
    The result is keyed by DB set id with **1-based** descriptor positions — the
    verbatim aligned-form indexes (#1357 amendment). A descriptor source missing
    from the dictionary, or a DB set with no descriptor counterpart when used,
    is an integrity error (raised by the caller-facing lookups in the shaper).
    """
    db_id_by_version = {}
    for version_id, source_id, vintage_id in version_rows:
        db_id_by_version[(source_id, vintage_id)] = version_id

    descriptor_by_db_ids = {}
    for position, members in enumerate(descriptor["source_sets"], start=1):
        db_ids = []
        for source_index in members:
            if not (1 <= source_index <= len(descriptor["sources"])):
                raise V2IntegrityError(
                    f"descriptor source_sets[{position}] names source index "
                    f"{source_index} outside sources[]")
            source = descriptor["sources"][source_index - 1]
            key = (source["source_id"], source["vintage_id"])
            if key not in db_id_by_version:
                raise V2IntegrityError(
                    f"descriptor source {key!r} is absent from the source dictionary")
            db_ids.append(db_id_by_version[key])
        descriptor_by_db_ids[frozenset(db_ids)] = position

    members_by_set: dict = {}
    for set_id, version_id in member_rows:
        members_by_set.setdefault(set_id, []).append(version_id)

    indexes = {}
    for set_id, version_ids in members_by_set.items():
        position = descriptor_by_db_ids.get(frozenset(version_ids))
        if position is None:
            raise V2IntegrityError(
                f"source set {set_id} in the database has no counterpart "
                "in the resource descriptor")
        indexes[set_id] = position
    return indexes


# --- Prepared values request ----------------------------------------------------


@dataclass(frozen=True)
class PreparedValues:
    """A validated ``values`` request, ready for the size pre-flight and fetch.

    Produced by :meth:`V2Reader.resolve_values` (identity, set + axis/key
    validation, stale check, ETag) before any ``cell`` array is touched, so PR2 can
    answer 304 from ``etag`` without detoasting.
    """

    resource_id: str
    content_hash: str
    reference_version: str
    target_set_id: int
    target_set: str
    descriptor: dict
    axis_names: tuple
    selected_filters: tuple          # ((axis, key), …) in descriptor-axis order
    containment: tuple               # axis-prefixed keys, same order
    etag: str
    targets: Optional[tuple] = None          # requested keys, request order; None = whole
    target_positions: Optional[tuple] = None  # 0-based slots in the set's own order
    set_size: Optional[int] = None
    matched_rows: Optional[int] = None
    estimated_bytes: Optional[int] = None

    @property
    def axes(self) -> list:
        return list(self.axis_names)

    @property
    def selected_target_count(self) -> int:
        """Number of aligned slots this representation carries."""
        if self.target_positions is not None:
            return len(self.target_positions)
        return self.set_size


# --- SQL ------------------------------------------------------------------------

_SQL_REFERENCE_VERSION = "SELECT version FROM reference_info WHERE id = 1"

_SQL_CATALOGUE = """
SELECT r.resource_id, r.descriptor, r.content_hash, r.reference_version,
       r.row_count, r.element_count, r.published_at, ts.set_id
FROM resource r
JOIN target_set ts ON ts.target_set_id = r.target_set_id
ORDER BY r.resource_id
"""

_SQL_TARGET_SET = "SELECT target_set_id, set_id FROM target_set WHERE set_id = %s"

# The one declaration of a member's fields: _SQL_MEMBERS' select list is
# built from this tuple, so the SQL columns and the dict(zip(...)) keys in
# _targets can never diverge (a silent field shift on the wire).
_MEMBER_FIELDS = ("territory_type", "territory_id", "name", "department_id",
                  "epci_id", "density_class_code", "littoral_code",
                  "aav_id", "aav_category_code", "uu_id", "uu_category_code",
                  "bv_id", "bv_category_code", "ze_id")

_SQL_MEMBERS = f"""
SELECT {", ".join(f"t.{c}" for c in _MEMBER_FIELDS)}
FROM target_set_member m
JOIN territory t ON t.reference_position = m.reference_position
WHERE m.target_set_id = %s
ORDER BY m.set_position
"""

_SQL_RESOURCE = """
SELECT r.target_set_id, ts.set_id, r.descriptor, r.content_hash, r.reference_version
FROM resource r
JOIN target_set ts ON ts.target_set_id = r.target_set_id
WHERE r.resource_id = %s
"""

_SQL_SET_SIZE = "SELECT count(*) FROM target_set_member WHERE target_set_id = %s"

# Every member key of a target set in the set's own array order (`set_position`):
# the slot index of a `cibles` key is its position here (arrays in `cell` are
# aligned to this order; #1521).
_SQL_SET_TARGET_KEYS = """
SELECT t.territory_type || ':' || t.territory_id
FROM target_set_member m
JOIN territory t ON t.reference_position = m.reference_position
WHERE m.target_set_id = %s
ORDER BY m.set_position
"""
# ^ DISTINCT SQL prefix: the fake connection matches this exact select list.

_SQL_MATCHED_ROWS = """
SELECT count(*) FROM cell
WHERE resource_id = %s AND target_set_id = %s AND coordinate @> %s::text[]
"""

_SQL_CELLS = """
SELECT c.coordinate, c.values, c.numerators, c.denominators,
       c.statuses, c.source_set_ids
FROM cell c
WHERE c.resource_id = %s AND c.target_set_id = %s AND c.coordinate @> %s::text[]
"""

# Array columns of `cell`, in the same order as the row tuple read by
# `_fetch_values` (coordinate is the leading text[] key, never sliced).
_ARRAY_COLUMNS = ("values", "numerators", "denominators", "statuses",
                  "source_set_ids")


def cells_query(target_positions: Optional[Sequence[int]] = None):
    """The cell-rows SQL and its 1-based selected positions (#1521).

    With ``target_positions`` (0-based slots in the set's own order), every
    array column is projected IN POSTGRESQL: one subquery per column slices
    the stored array to the requested slots in request order
    (``ARRAY(SELECT c.<col>[p] FROM unnest(%s::int[]) WITH ORDINALITY ...)``),
    so the DB→API transfer and the Python parsing carry only the selected
    targets instead of the whole 1,655-element arrays. Without positions the
    whole-resource query is unchanged. Returns ``(sql, positions_1based)``;
    the SQL carries one ``%s::int[]`` placeholder per array column.
    """
    if target_positions is None:
        return _SQL_CELLS, None
    positions = [position + 1 for position in target_positions]
    columns = ["c.coordinate"]
    for column in _ARRAY_COLUMNS:
        columns.append(
            f"ARRAY(SELECT c.{column}[p] FROM unnest(%s::int[]) "
            f"WITH ORDINALITY AS u(p, o) ORDER BY o) AS {column}")
    select = ",\n       ".join(columns)
    sql = f"""
SELECT {select}
FROM cell c
WHERE c.resource_id = %s AND c.target_set_id = %s AND c.coordinate @> %s::text[]
"""
    return sql, positions

_SQL_STATUSES = "SELECT code, label FROM cellule_status"

_SQL_SOURCE_MEMBERS = """
SELECT source_set_id, source_version_id FROM source_set_member
WHERE source_set_id = ANY(%s)
"""

_SQL_SOURCE_VERSIONS = """
SELECT source_version_id, source_id, vintage_id FROM source_version
"""
# NB: the whole source-version dictionary, like the R reader
# (`lire_ressource_v2` reads every source_version row). The dictionary is small,
# and resolution must cover *every* descriptor set — a filtered read serving only
# set 1 of [[1], [2]] would otherwise false-503 on set 2's unused version.

def _as_descriptor(raw) -> dict:
    """psycopg returns jsonb as a dict; tolerate a JSON string from other drivers."""
    if isinstance(raw, str):
        return json.loads(raw)
    return raw


def _iso(value):
    return value.isoformat() if hasattr(value, "isoformat") else value


# --- The reader -------------------------------------------------------------------


class V2Reader:
    """The one v2 reader. ``connections`` is a psycopg pool (``.connection()``),
    injected so tests can substitute a fake — the pattern of v1's ReadRepository.
    Every public read runs in one ``REPEATABLE READ, READ ONLY`` transaction."""

    def __init__(self, connections):
        self._connections = connections

    @contextmanager
    def _transaction(self):
        try:
            with self._connections.connection() as connection:
                with connection.transaction():
                    connection.execute(
                        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                    yield connection
        except V2ReadError:
            raise
        except Exception as exc:  # psycopg failures only; test fakes propagate
            if type(exc).__module__.startswith("psycopg"):
                raise DatabaseUnavailableError(
                    "the v2 database is unavailable") from exc
            raise

    # -- catalogue -----------------------------------------------------------

    def catalogue(self) -> dict:
        with self._transaction() as connection:
            return self._catalogue(connection)

    def _catalogue(self, connection) -> dict:
        version_row = connection.execute(_SQL_REFERENCE_VERSION).fetchone()
        if version_row is None:
            raise DatabaseUnavailableError("no live territory reference is published")
        resources = []
        for row in connection.execute(_SQL_CATALOGUE).fetchall():
            (resource_id, descriptor, content_hash, reference_version,
             row_count, element_count, published_at, target_set) = row
            parsed = _as_descriptor(descriptor)
            self._cross_check_descriptor(parsed, resource_id,
                                         reference_version, target_set)
            resources.append({
                "descriptor": parsed,
                "content_hash": content_hash,
                "reference_version": reference_version,
                "target_set": target_set,
                "row_count": row_count,
                "element_count": element_count,
                "published_at": _iso(published_at),
            })
        return {"reference_version": version_row[0], "resources": resources}

    # -- targets --------------------------------------------------------------

    def targets(self, set_id: str, *, version: Optional[str] = None) -> dict:
        """Target set members; an optional ``version`` pins the reference (#1543).

        A mismatching fingerprint answers the typed 409 ``version_perimee``
        before any member row is read; matching lets the HTTP route serve the
        body ``immutable``.
        """
        with self._transaction() as connection:
            return self._targets(connection, set_id, version=version)

    def _targets(self, connection, set_id: str,
                 version: Optional[str] = None) -> dict:
        row = connection.execute(_SQL_TARGET_SET, (set_id,)).fetchone()
        if row is None:
            raise TargetSetNotFoundError(f"unknown target set: {set_id!r}")
        version_row = connection.execute(_SQL_REFERENCE_VERSION).fetchone()
        if version_row is None:
            raise DatabaseUnavailableError("no live territory reference is published")
        live_version = version_row[0]
        if version is not None and version != live_version:
            raise VersionPerimeeError(
                f"target set {set_id!r} is published on reference "
                f"{live_version!r}, not the requested version {version!r}",
                requested_version=version, current_version=live_version)
        members = [dict(zip(_MEMBER_FIELDS, member_row)) for member_row in
                   connection.execute(_SQL_MEMBERS, (row[0],)).fetchall()]
        return {"set_id": row[1], "reference_version": live_version,
                "members": members}

    # -- values: resolve → pre-flight → fetch ---------------------------------

    def resolve_values(self, resource_id: str, *, target_set: Optional[str] = None,
                       filters: Optional[Mapping[str, str]] = None,
                       cibles: Optional[Iterable[str]] = None,
                       filter_pairs: Optional[Iterable[tuple]] = None,
                       version: Optional[str] = None) -> PreparedValues:
        """Validate a values request without touching any ``cell`` array.

        Order (design §5): resource (404) → descriptor cross-checks (503) →
        set resolution (404) → ``cibles`` validation (422 duplicate / 404
        unknown target, #1521) → axis/key validation (422/404) → live
        reference present (503) → stale refusal (409). The returned object
        carries the request's ETag (target list included).
        """
        with self._transaction() as connection:
            return self._resolve_values(connection, resource_id,
                                        target_set=target_set, filters=filters,
                                        cibles=cibles,
                                        filter_pairs=filter_pairs,
                                        version=version)

    def _resource_identity(self, connection, resource_id):
        """The resource row + cross-checked descriptor, or the typed refusal.

        Shared by :meth:`resolve_values` and :meth:`axis_names`: resource
        resolution (404) then descriptor cross-checks (503), nothing else.
        """
        row = connection.execute(_SQL_RESOURCE, (resource_id,)).fetchone()
        if row is None:
            raise ResourceNotFoundError(f"unpublished resource: {resource_id!r}")
        set_id_db, set_slug, raw_descriptor, content_hash, reference_version = row
        descriptor = _as_descriptor(raw_descriptor)
        self._cross_check_descriptor(descriptor, resource_id, reference_version, set_slug)
        return set_id_db, set_slug, descriptor, content_hash, reference_version

    def axis_names(self, resource_id: str) -> list:
        """The resource's declared axis names, in descriptor order.

        Resource resolution only (404 ``resource_not_found``, descriptor
        cross-checks 503 ``integrity_error``) — deliberately **no stale gate
        and no set gate**: PR2 calls this to enrich a duplicate-axis 422
        with ``declared_axes`` *after* resource resolution (§5 order: a
        duplicate on an unknown resource answers 404, on a stale resource
        still answers the 422 with its declared axes).
        """
        with self._transaction() as connection:
            _set_id, _set_slug, descriptor, _hash, _version = \
                self._resource_identity(connection, resource_id)
            return [axis["name"] for axis in descriptor["axes"]]

    def _resolve_targets(self, connection, resource_id, set_id_db, set_slug,
                         cibles):
        """Resolve requested ``cibles`` keys to their slots in the set's order.

        Duplicates and an empty list are refused before touching the database
        (:func:`validate_targets`); a key absent from the resource's target set
        answers the typed 404 (:class:`TargetNotFoundError`). Returns
        ``(targets, positions)`` in request order, or ``(None, None)`` for a
        whole-resource read.
        """
        if cibles is None:
            return None, None
        targets = validate_targets(cibles)
        keys = [row[0] for row in
                connection.execute(_SQL_SET_TARGET_KEYS, (set_id_db,)).fetchall()]
        slot_by_key = {key: position for position, key in enumerate(keys)}
        positions = []
        for target in targets:
            position = slot_by_key.get(target)
            if position is None:
                raise TargetNotFoundError(
                    f"target {target!r} is not a member of target set "
                    f"{set_slug!r}",
                    target=target, target_set=set_slug)
            positions.append(position)
        return targets, tuple(positions)

    def _resolve_values(self, connection, resource_id, *, target_set, filters,
                        cibles=None, filter_pairs=None, version=None):
        (set_id_db, set_slug, descriptor, content_hash,
         reference_version) = self._resource_identity(connection, resource_id)

        # Precedence (design §5): resource → descriptor → set → targets →
        # axes/keys → stale → ETag. A malformed request is refused as malformed
        # even when the resource also happens to be stale.
        if target_set is None:
            resolved_set_id, resolved_slug = set_id_db, set_slug
        else:
            set_row = connection.execute(_SQL_TARGET_SET, (target_set,)).fetchone()
            if set_row is None:
                raise TargetSetNotFoundError(f"unknown target set: {target_set!r}")
            if set_row[0] != set_id_db:
                raise ResourceNotForSetError(
                    f"resource {resource_id!r} is not published for set "
                    f"{target_set!r}",
                    target_set=set_slug)
            resolved_set_id, resolved_slug = set_row

        targets, target_positions = self._resolve_targets(
            connection, resource_id, resolved_set_id, resolved_slug, cibles)

        axes = descriptor["axes"]
        axis_names = tuple(axis["name"] for axis in axes)

        if filter_pairs is not None:
            # Duplicate-axis refusal happens after cibles validation (review
            # #1532): `?cibles=<unknown>&typequ=A&typequ=B` must answer 404
            # target_not_found, not 422 duplicate axis.
            try:
                filter_pairs = validate_filter_pairs(filter_pairs)
            except AxisNotDeclaredError as duplicate:
                raise AxisNotDeclaredError(
                    duplicate.message, axis=duplicate.axis,
                    declared_axes=list(axis_names)) from duplicate
            filters = dict(filter_pairs)
        else:
            filters = dict(filters or {})
        for axis in filters:
            if axis not in axis_names:
                raise AxisNotDeclaredError(
                    f"resource {resource_id!r} declares no axis {axis!r}",
                    axis=axis, declared_axes=list(axis_names))
        selected = []
        for axis in axes:
            if axis["name"] in filters:
                key = filters[axis["name"]]
                if key not in axis["keys"]:
                    raise CoordinateNotFoundError(
                        f"axis {axis['name']!r} of resource {resource_id!r} "
                        f"has no key {key!r}",
                        axis=axis["name"], key=key)
                selected.append((axis["name"], key))
        selected = tuple(selected)

        version_row = connection.execute(_SQL_REFERENCE_VERSION).fetchone()
        if version_row is None:
            raise DatabaseUnavailableError("no live territory reference is published")
        live_version = version_row[0]
        if reference_version != live_version:
            raise StaleReferenceError(
                f"resource {resource_id!r} is aligned to reference "
                f"{reference_version!r}, the live reference is {live_version!r}",
                resource_reference_version=reference_version,
                reference_version=live_version)
        if version is not None and version != content_hash:
            raise VersionPerimeeError(
                f"resource {resource_id!r} is published at version "
                f"{content_hash!r}, not the requested version {version!r}",
                requested_version=version, current_version=content_hash)

        return PreparedValues(
            resource_id=resource_id, content_hash=content_hash,
            reference_version=reference_version,
            target_set_id=resolved_set_id, target_set=resolved_slug,
            descriptor=descriptor, axis_names=axis_names,
            selected_filters=selected, containment=containment_keys(selected),
            etag=etag_values(content_hash, resolved_slug, selected,
                             targets=targets),
            targets=targets, target_positions=target_positions)

    @staticmethod
    def _cross_check_descriptor(descriptor, resource_id, reference_version, set_slug):
        """Structural validation of everything the reader relies on, then the
        identity checks ``lire_ressource_v2`` makes: row ↔ descriptor.

        A published DB can only hold descriptors ``publish`` validated, so any
        failure here is corruption — always :class:`V2IntegrityError`, never a
        KeyError/TypeError leaking into shaping or sorting.
        """
        def fail(message):
            raise V2IntegrityError(f"descriptor of {resource_id!r}: {message}")

        if not isinstance(descriptor, dict):
            raise V2IntegrityError(f"descriptor of {resource_id!r} is not an object")
        for field in ("resource_id", "target_set", "reference_version"):
            value = descriptor.get(field)
            if not isinstance(value, str) or not value:
                fail(f"{field} must be a non-empty string")
        for field in ("resource_id", "target_set"):
            if not _SLUG_RE.match(descriptor[field]):
                fail(f"{field} must be a slug [a-z0-9_]: {descriptor[field]!r}")
        if type(descriptor.get("composable")) is not bool:
            fail("composable must be a boolean")
        axes = descriptor.get("axes")
        if not isinstance(axes, list):
            fail("axes must be a list")
        seen_axes = set()
        for axis in axes:
            if not isinstance(axis, dict) or set(axis) != {"name", "keys"}:
                fail("each axis must be exactly {name, keys}")
            if not isinstance(axis["name"], str) or not _SLUG_RE.match(axis["name"]):
                fail(f"axis name must be a slug [a-z0-9_]: {axis['name']!r}")
            if axis["name"] in seen_axes:
                fail(f"duplicate axis name {axis['name']!r}")
            seen_axes.add(axis["name"])
            keys = axis["keys"]
            if not isinstance(keys, list) or not keys or any(
                    not isinstance(key, str) or not key or ":" in key
                    for key in keys) or len(set(keys)) != len(keys):
                fail(f"axis {axis['name']!r} keys must be a non-empty list "
                     "of unique strings without ':'")
        sources = descriptor.get("sources")
        if not isinstance(sources, list) or not sources:
            fail("sources must be a non-empty list")
        for entry in sources:
            if not isinstance(entry, dict) or set(entry) != _SOURCE_FIELDS:
                fail(f"each source must carry exactly {sorted(_SOURCE_FIELDS)}")
            for field in ("source_id", "vintage_id"):
                if not isinstance(entry[field], str) or not entry[field]:
                    fail(f"source {field} must be a non-empty string")
            for field in ("observation_date", "publication_date",
                          "license", "attribution", "url"):
                if entry[field] is not None and not isinstance(entry[field], str):
                    fail(f"source {field} must be a string or null")
        source_sets = descriptor.get("source_sets")
        if not isinstance(source_sets, list) or not source_sets:
            fail("source_sets must be a non-empty list")
        for members in source_sets:
            if not isinstance(members, list) or not members or any(
                    type(index) is not int for index in members):
                fail("each source set must be a non-empty list of integers")
            if any(not 1 <= index <= len(sources) for index in members):
                fail("a source set names an index outside sources[]")
        if descriptor["resource_id"] != resource_id:
            raise V2IntegrityError(
                f"descriptor resource_id {descriptor['resource_id']!r} "
                f"disagrees with the resource row {resource_id!r}")
        if descriptor["reference_version"] != reference_version:
            raise V2IntegrityError(
                f"descriptor reference_version of {resource_id!r} disagrees "
                "with the resource row")
        if descriptor["target_set"] != set_slug:
            raise V2IntegrityError(
                f"descriptor target_set of {resource_id!r} disagrees "
                "with the resource row")

    def preflight_values(self, prepared: PreparedValues) -> PreparedValues:
        """Count matching rows and estimate the body size — no detoast.

        Raises :class:`ResponseTooLargeError` over the limit, and
        :class:`CoordinateNotFoundError` when filters were given but match zero
        rows (an invalid combination); a published resource matching zero rows
        unfiltered is an integrity error.
        """
        with self._transaction() as connection:
            return self._preflight_values(connection, prepared)

    def _preflight_values(self, connection, prepared: PreparedValues) -> PreparedValues:
        matched = connection.execute(
            _SQL_MATCHED_ROWS,
            (prepared.resource_id, prepared.target_set_id,
             list(prepared.containment))).fetchone()[0]
        set_size = connection.execute(
            _SQL_SET_SIZE, (prepared.target_set_id,)).fetchone()[0]
        selected_count = (len(prepared.target_positions)
                          if prepared.target_positions is not None else set_size)
        elements = matched * selected_count
        estimated = estimate_response_bytes(matched, elements)
        if estimated > LIMIT_BYTES:
            raise ResponseTooLargeError(
                "Response exceeds the one size limit; filter by a coordinate axis",
                rows=matched, elements=elements, axes=prepared.axis_names,
                estimated_bytes=estimated)
        if matched == 0:
            if prepared.selected_filters:
                axis, key = prepared.selected_filters[-1]
                raise CoordinateNotFoundError(
                    f"no published coordinate matches the filters of "
                    f"{prepared.resource_id!r}",
                    axis=axis, key=key)
            raise V2IntegrityError(
                f"resource {prepared.resource_id!r} has no published rows")
        return replace(prepared, set_size=set_size, matched_rows=matched,
                       estimated_bytes=estimated)

    def fetch_values(self, prepared: PreparedValues) -> dict:
        """Fetch and shape the rows of a prepared (and pre-flighted) request.

        The resource hash is re-checked inside the fetch transaction: if a
        ``publish`` landed between resolve and fetch, the prepared ETag no longer
        describes the rows — refuse as integrity rather than serve a body whose
        validator lies (PR2 re-resolves and answers 200 with the new ETag).
        """
        with self._transaction() as connection:
            return self._fetch_values(connection, prepared)

    def values_body(self, prepared: PreparedValues) -> bytes:
        """The final size stage, wired: fetch, serialize, authoritative check.

        Serializes with :func:`serialize_body` (``allow_nan=False`` — a non-finite
        number anywhere in the body is an integrity error, never invalid JSON on
        the wire) and runs :func:`check_serialized_size`, so the 32 MiB limit is
        enforced on the exact bytes PR2 will send. Returns the body bytes.
        """
        if prepared.estimated_bytes is None:
            prepared = self.preflight_values(prepared)
        payload = self.fetch_values(prepared)
        try:
            body = serialize_body(payload)
        except ValueError as exc:
            raise V2IntegrityError(
                f"non-finite number in the serialized body of "
                f"{prepared.resource_id!r}") from exc
        elements = prepared.matched_rows * prepared.selected_target_count
        check_serialized_size(body, rows=prepared.matched_rows,
                              elements=elements, axes=prepared.axis_names)
        return body

    def _fetch_values(self, connection, prepared: PreparedValues) -> dict:
        # Revalidate inside THIS transaction: fetch_values is PR2's post-304
        # path and may run in a later snapshot than resolve/preflight. A
        # republish or a new live reference landing in between must refuse
        # here, never serve rows under a stale validator. (In values() the
        # whole read is one snapshot and these rechecks are free.)
        row = connection.execute(_SQL_RESOURCE, (prepared.resource_id,)).fetchone()
        if row is None:
            raise V2IntegrityError(
                f"resource {prepared.resource_id!r} changed during the read; retry")
        self._cross_check_descriptor(_as_descriptor(row[2]),
                                     prepared.resource_id, row[4], row[1])
        if row[3] != prepared.content_hash or row[4] != prepared.reference_version:
            raise V2IntegrityError(
                f"resource {prepared.resource_id!r} changed during the read; retry")
        version_row = connection.execute(_SQL_REFERENCE_VERSION).fetchone()
        if version_row is None:
            raise DatabaseUnavailableError("no live territory reference is published")
        if version_row[0] != prepared.reference_version:
            raise StaleReferenceError(
                f"resource {prepared.resource_id!r} is aligned to reference "
                f"{prepared.reference_version!r}, the live reference is "
                f"{version_row[0]!r}",
                resource_reference_version=prepared.reference_version,
                reference_version=version_row[0])
        if prepared.estimated_bytes is None:
            prepared = self._preflight_values(connection, prepared)

        cells_sql, selected_positions = cells_query(prepared.target_positions)
        if selected_positions is None:
            cell_params = (prepared.resource_id, prepared.target_set_id,
                           list(prepared.containment))
        else:
            cell_params = (
                (selected_positions,) * len(_ARRAY_COLUMNS)
                + (prepared.resource_id, prepared.target_set_id,
                   list(prepared.containment)))
        cell_rows = connection.execute(cells_sql, cell_params).fetchall()
        words = status_word_map(
            connection.execute(_SQL_STATUSES).fetchall())

        used_set_ids = sorted({set_id for cell in cell_rows
                               for set_id in cell[5]})
        indexes = self._source_indexes(connection, prepared.descriptor, used_set_ids)

        composable = prepared.descriptor["composable"]
        shapes = []
        for coordinate_raw, values, numerators, denominators, codes, db_set_ids in cell_rows:
            coordinate = parse_coordinate(coordinate_raw,
                                          prepared.descriptor["axes"])
            shape = {"coordinate": coordinate}
            if composable:
                shape["numerators"] = self._numerics(
                    numerators, codes, prepared.resource_id)
                shape["denominators"] = self._numerics(
                    denominators, codes, prepared.resource_id)
            else:
                shape["values"] = self._numerics(
                    values, codes, prepared.resource_id)
            try:
                shape["statuses"] = [words[code] for code in codes]
            except KeyError as exc:
                raise V2IntegrityError(
                    f"unknown Statut de Cellule code {exc.args[0]!r} in resource "
                    f"{prepared.resource_id!r}") from exc
            try:
                shape["source_set_indexes"] = [indexes[set_id]
                                               for set_id in db_set_ids]
            except KeyError as exc:
                raise V2IntegrityError(
                    f"source set {exc.args[0]!r} of resource "
                    f"{prepared.resource_id!r} is absent from the dictionary") from exc
            shapes.append((coordinate, shape))

        order = {axis["name"]: {key: position for position, key in
                                enumerate(axis["keys"])}
                 for axis in prepared.descriptor["axes"]}
        shapes.sort(key=lambda item: tuple(
            order[axis][item[0][axis]] for axis in prepared.axis_names))

        body = {
            "resource_id": prepared.resource_id,
            "content_hash": prepared.content_hash,
            "reference_version": prepared.reference_version,
            "target_set": prepared.target_set,
        }
        if prepared.targets is not None:
            # Echoed only on a filtered read; a whole-resource body stays
            # byte-identical to the pre-#1521 contract (same ETag preimage).
            body["targets"] = list(prepared.targets)
        body["descriptor"] = prepared.descriptor
        body["rows"] = [shape for _coordinate, shape in shapes]
        return body

    @staticmethod
    def _numerics(array, codes, resource_id):
        if array is None or len(array) != len(codes):
            raise V2IntegrityError(
                f"misaligned numeric/status arrays in resource {resource_id!r}")
        result = list(array)
        for value in result:
            if value is not None and not math.isfinite(value):
                raise V2IntegrityError(
                    f"non-finite number published in resource {resource_id!r}")
        return result

    def _source_indexes(self, connection, descriptor, used_set_ids) -> dict:
        if not used_set_ids:
            return {}
        member_rows = connection.execute(
            _SQL_SOURCE_MEMBERS, (used_set_ids,)).fetchall()
        # Whole dictionary (R parity in lire_ressource_v2): resolution covers
        # every descriptor set, not only the sets this read happened to serve.
        version_rows = connection.execute(_SQL_SOURCE_VERSIONS).fetchall()
        return source_set_index_by_db_id(descriptor, version_rows, member_rows)

    def values(self, resource_id: str, *, target_set: Optional[str] = None,
               filters: Optional[Mapping[str, str]] = None,
               cibles: Optional[Iterable[str]] = None) -> dict:
        """The read in one snapshot: resolve → pre-flight → fetch.

        ``cibles`` narrows every aligned array to the named targets of the
        resource's target set, in request order (#1521); omitted, the read is
        the whole target set.
        """
        with self._transaction() as connection:
            prepared = self._resolve_values(connection, resource_id,
                                            target_set=target_set,
                                            filters=filters, cibles=cibles)
            prepared = self._preflight_values(connection, prepared)
            return self._fetch_values(connection, prepared)
