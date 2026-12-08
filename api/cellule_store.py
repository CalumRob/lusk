"""Read the Cellule store (ADR-0050) for resources the registry places there.

One store for every resource: facts are stored as **Blocs de Cellules**
(ADR-0050 amendment 2026-12-02, #1262) -- an array of values and an array of
Statuts de Cellule over the resource version's declared packed axis. This
module expands a Bloc server-side into the one-row-per-Cellule layout the
existing response builders already consume; packed arrays never reach the app,
and the API/app contract is unchanged. A resource with no packed axis has Blocs
of length 1.

A resource is read from this store because ``resource_publication.storage`` says
so, never because of its shape or of which tables happen to have rows.

ADR-0050 leaves the API grammar for its own ticket, so a Cellule-stored scalar is
still served in the scalar response contract. That projection is the read
counterpart of the temporary shape -> Blocs converter at artefact build: both
disappear with the shape adapters, and neither is a second implementation of the
response.

Every Cellule table is reached only after the registry has said that some
resource lives there, so a serving schema older than migration 050 (or a read
that touches only legacy resources) never references a missing relation. The
registry is read through ``to_jsonb``: an absent ``storage`` key reads as the
legacy store instead of raising.
"""

from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from typing import NamedTuple

_STORAGE_EXPRESSION = "COALESCE(to_jsonb(p)->>'storage','legacy')"

# One registry decision per request. `execute_single`/`execute_batch` open this
# scope around the whole preflight+read pass; every helper then answers from the
# same row instead of re-asking the registry per call (and per item in a batch).
# Outside the scope (direct unit calls), nothing is cached.
_STORAGE_CACHE: ContextVar[dict | None] = ContextVar(
    "lusk_resource_storage_cache", default=None)


@contextmanager
def request_scope():
    """Bind one registry decision to every resource read inside this request."""
    token = _STORAGE_CACHE.set({})
    try:
        yield
    finally:
        _STORAGE_CACHE.reset(token)


_ALLOWED_LEVELS_ARRAY = (
    "CASE WHEN jsonb_typeof(d.descriptor->'allowed_levels')='array' "
    "THEN ARRAY(SELECT jsonb_array_elements_text(d.descriptor->'allowed_levels')) "
    "ELSE ARRAY[]::text[] END"
)

# One stored Bloc's packed position: values/statuses position-paired by
# ``unnest`` (#1254: the paired ``unnest`` form, not the indexing loop).
_PACKED_ELEMENTS = (
    "CROSS JOIN LATERAL unnest(f.values, f.statuses) "
    "WITH ORDINALITY AS e(value, code, position)")


def resource_storages(conn, resource_ids):
    """The store each resource lives in, from the one registry column."""
    ids = sorted({str(resource_id) for resource_id in resource_ids})
    if not ids:
        return {}
    cache = _STORAGE_CACHE.get()
    found = {}
    missing = []
    for resource_id in ids:
        key = resource_id
        if cache is not None and key in cache:
            found[resource_id] = cache[key]
        else:
            missing.append(resource_id)
    if missing:
        rows = conn.execute(
            "SELECT p.resource_id," + _STORAGE_EXPRESSION + """
             FROM resource_publication p WHERE p.resource_id=ANY(%s)""",
            (missing,)).fetchall()
        loaded = {row[0]: row[1] for row in rows}
        for resource_id in missing:
            value = "cellule" if loaded.get(resource_id) == "cellule" else "legacy"
            found[resource_id] = value
            if cache is not None:
                cache[resource_id] = value
    return found


def resource_publication_state(conn, resource_id):
    """``(storage, content_version)`` once per request, from the registry."""
    cache = _STORAGE_CACHE.get()
    key = ("publication", str(resource_id))
    if cache is not None and key in cache:
        return cache[key]
    row = conn.execute(
        "SELECT p.resource_id," + _STORAGE_EXPRESSION + """,p.content_version
           FROM resource_publication p
          WHERE p.resource_id=ANY(%s) AND NOT p.retired""",
        ([resource_id],)).fetchone()
    value = (row[1], row[2]) if row else ("legacy", None)
    if cache is not None:
        cache[key] = value
    return value


def resource_storage(conn, resource_id):
    return resource_publication_state(conn, resource_id)[0]


def current_schema(conn):
    """The connection's serving schema, once per request."""
    cache = _STORAGE_CACHE.get()
    key = ("schema",)
    if cache is not None and key in cache:
        return cache[key]
    value = conn.execute("SELECT current_schema()").fetchone()[0]
    if cache is not None:
        cache[key] = value
    return value


def resource_state(conn, resource_id):
    """``(storage, shape)`` from the live registry row, or ``None``."""
    row = conn.execute(
        "SELECT " + _STORAGE_EXPRESSION + """,p.shape FROM resource_publication p
         WHERE p.resource_id=%s AND NOT p.retired""", (resource_id,)).fetchone()
    return (row[0], row[1]) if row else None


# --- Generic Bloc projections (#1219) ---------------------------------------
# The one reader of a packed store: these projections are driven only by the
# version's descriptor (packed axis, declared reference metadata and provenance).
# They know no resource, no shape and no legacy table.

_POSITION_ELEMENTS = (
    _PACKED_ELEMENTS + """
    JOIN LATERAL jsonb_array_elements(d.packed_axis)
      WITH ORDINALITY AS ax(entry, position) ON ax.position = e.position""")


class PackedPositionRow(NamedTuple):
    """One stored Bloc position, with the declared reading key and evidence."""
    target_id: str
    target_type: str
    bloc_key: str
    measure: str
    value: float | None
    status: str | None
    n_addresses: int | None
    n_observed: int | None
    coverage_status: str | None
    n_typequ: int | None


class PackedBlocRow(NamedTuple):
    """One whole stored Bloc, arrays included (one row, no position expansion)."""
    target_id: str
    target_type: str
    bloc_key: str
    values: list | None
    statuses: list | None
    n_addresses: int | None
    n_observed: int | None
    coverage_status: str | None
    n_typequ: int | None
    values_boolean: list | None = None


def declared_descriptor(conn, resource_id, content_version=None):
    """The descriptor a live publication pins, or the one at ``content_version``.

    Without ``content_version`` the descriptor is the version the declared
    publication registry row names; with it, the exact version (a resource can
    publish several read versions under one publication, e.g. a summary).
    """
    if content_version is None:
        condition, params = "d.content_version = p.content_version", (resource_id,)
    else:
        condition = "d.content_version = %s"
        params = (resource_id, content_version)
    row = conn.execute(
        """SELECT d.resource_id,d.content_version,d.axis_length,d.packed_axis,
                  d.absence_rule,d.descriptor,p.content_version,
                  p.reference_content_version
           FROM cellule_resource_descriptor d
           JOIN resource_publication p
             ON p.resource_id = d.descriptor->>'publication_resource_id'
            AND NOT p.retired
           WHERE d.resource_id=%s AND """ + condition, params).fetchone()
    if not row:
        return None
    keys = ("resource_id", "content_version", "axis_length", "packed_axis",
            "absence_rule", "descriptor", "publication_content_version",
            "reference_content_version")
    return dict(zip(keys, row))


def _bloc_where(resource_id, content_version, target_type=None, target_ids=None,
                bloc_keys=None):
    """Shared `cellule_bloc` filter; matching is on the (target_type, target_id) pair."""
    clauses = ["resource_id=%s", "content_version=%s"]
    params = [resource_id, content_version]
    if target_type is not None:
        clauses.append("target_type=%s")
        params.append(target_type)
    if target_ids is not None:
        clauses.append("target_id=ANY(%s::text[])")
        params.append(list(target_ids))
    if bloc_keys is not None:
        clauses.append("bloc_key=ANY(%s::text[])")
        params.append(list(bloc_keys))
    return clauses, params


def bloc_rows(conn, resource_id, content_version, target_type=None, target_ids=None,
              bloc_keys=None):
    """Whole stored Blocs (arrays included), filtered before any expansion.

    The generic fact/summary read needs one row per Bloc, not one row per
    position: the reader maps the declared packed axis to the value/status
    arrays itself. This is the cheapest projection of the store and keeps the
    position expansion for the readers that genuinely address single positions.
    """
    clauses, params = _bloc_where(
        resource_id, content_version, target_type, target_ids, bloc_keys)
    sql = ("""SELECT target_id,target_type,bloc_key,values,statuses,
                     n_addresses,n_observed,coverage_status,n_typequ,values_boolean
              FROM cellule_bloc WHERE """ + " AND ".join(clauses) + """
              ORDER BY target_type,target_id,bloc_key""")
    return [PackedBlocRow(*row) for row in conn.execute(sql, tuple(params)).fetchall()]


def position_rows(conn, resource_id, content_version=None, target_type=None,
                  target_ids=None, bloc_keys=None):
    """One row per stored Bloc position, with its declared reading key.

    ``(target_id,target_type,bloc_key,measure,value,status,n_addresses,
       n_observed,coverage_status, n_typequ)``.

    The Bloc filter runs in a subquery *before* the lateral position expansion:
    filtering after the joins would unpack every Bloc in the store (297,980
    Blocs x 312 positions) before discarding them, which is the one read-path
    performance trap of the packed layout.
    """
    inner = ["resource_id=%s"]
    params = [resource_id]
    if content_version is not None:
        inner.append("content_version=%s")
        params.append(content_version)
    if target_type is not None:
        inner.append("target_type=%s")
        params.append(target_type)
    if target_ids is not None:
        inner.append("target_id=ANY(%s::text[])")
        params.append(list(target_ids))
    if bloc_keys is not None:
        inner.append("bloc_key=ANY(%s::text[])")
        params.append(list(bloc_keys))
    content_condition = "" if content_version is not None else \
        "f.content_version=d.content_version"
    where = ("WHERE " + content_condition) if content_condition else ""
    sql = ("""SELECT f.target_id,f.target_type,f.bloc_key,ax.entry->>'measure',
                     e.value,cellule_statut_nom(e.code),f.n_addresses,f.n_observed,
                     f.coverage_status,f.n_typequ
              FROM (SELECT * FROM cellule_bloc WHERE """ + " AND ".join(inner) + """) f
              JOIN cellule_resource_descriptor d
                ON d.resource_id=f.resource_id
               """ + ("AND d.content_version=f.content_version\n" if content_version is not None else "") + """
              """ + _POSITION_ELEMENTS + """
              JOIN resource_publication p
                ON p.resource_id = d.descriptor->>'publication_resource_id'
               AND NOT p.retired
              """ + where + """
              ORDER BY f.target_id,f.bloc_key,e.position""")
    return [PackedPositionRow(*row) for row in conn.execute(sql, tuple(params)).fetchall()]


def provenance_rows(conn, resource_id):
    """One representative published vintage for a resource.

    The resource's published provenance is uniform (the aggregate law checks
    `n_provenance == 1` over every row), so the reader takes the first stored
    source/vintage instead of scanning and de-duplicating the whole provenance
    table: on the real artefact that difference is ~215 ms per read.
    """
    return conn.execute(
        """SELECT fs.source_id,fs.vintage_id,sd.name,sv.version,
                  sv.url,sv.licence,sv.attribution,sv.reference_date,
                  sv.publication_date
           FROM cellule_bloc_source fs
           JOIN source_dataset sd ON sd.source_id=fs.source_id
           JOIN source_vintage sv ON sv.source_id=fs.source_id
             AND sv.vintage_id=fs.vintage_id
           WHERE fs.resource_id=%s
           LIMIT 1""", (resource_id,)).fetchall()


def provenance_rows_all(conn, resource_id, target_type=None, target_ids=None):
    """All provenance rows for a resource, optionally filtered to targets."""
    clauses = ["fs.resource_id=%s"]
    params = [resource_id]
    if target_type is not None:
        clauses.append("fs.target_type=%s")
        params.append(target_type)
    if target_ids is not None:
        clauses.append("fs.target_id=ANY(%s::text[])")
        params.append(list(target_ids))
    return conn.execute(
        """SELECT fs.target_id,fs.target_type,fs.bloc_key,fs.source_id,fs.vintage_id,
                  sd.name,sv.version,sv.reference_date,sv.publication_date
           FROM cellule_bloc_source fs
           JOIN source_dataset sd ON sd.source_id=fs.source_id
           JOIN source_vintage sv ON sv.source_id=fs.source_id
             AND sv.vintage_id=fs.vintage_id
           WHERE """ + " AND ".join(clauses) + """
           ORDER BY fs.target_id,fs.bloc_key,fs.source_id,fs.vintage_id""",
        tuple(params)).fetchall()


def bloc_count(conn, resource_id, content_version, target_type=None, target_ids=None,
               bloc_keys=None, packed=False):
    """Count stored Blocs; ``packed=True`` also sums packed positions / max n_typequ.

    ``packed=True`` returns ``(blocs, packed_positions, max_n_typequ)`` for the
    readers that validate a published count (a group territory publishes one
    Bloc of the version's axis per group). Filtering is the shared
    ``_bloc_where`` builder, matching on the (target_type, target_id) pair.
    """
    clauses, params = _bloc_where(
        resource_id, content_version, target_type, target_ids, bloc_keys)
    where = " AND ".join(clauses)
    if packed:
        return tuple(conn.execute(
            "SELECT count(*),COALESCE(sum(axis_length),0)::bigint,max(n_typequ) "
            "FROM cellule_bloc WHERE " + where, tuple(params)).fetchone())
    return int(conn.execute(
        "SELECT count(*) FROM cellule_bloc WHERE " + where,
        tuple(params)).fetchone()[0])


def decode_bloc_key(bloc_key):
    """Decode a compact bloc key ('name:value.name:value') into a dict.

    Bloc-key grammar is owned here (one place); readers use this instead of
    parsing keys themselves.
    """
    if not bloc_key or bloc_key == "0":
        return {}
    decoded = {}
    for part in str(bloc_key).split("."):
        name, value = part.split(":", 1)
        decoded[name] = value
    return decoded


def encode_bloc_key(coordinates):
    """Encode a dict of coordinates into the compact bloc key form."""
    if not coordinates:
        return "0"
    return ".".join(f"{name}:{value}" for name, value in coordinates.items())


def distinct_bloc_coordinate_values(conn, resource_id, content_version, coordinate):
    """Distinct values of one bloc-key coordinate for a published version."""
    values = []
    for (bloc_key,) in conn.execute(
            """SELECT DISTINCT bloc_key FROM cellule_bloc
               WHERE resource_id=%s AND content_version=%s""",
            (resource_id, content_version)).fetchall():
        decoded = decode_bloc_key(bloc_key)
        if coordinate in decoded:
            values.append(decoded[coordinate])
    return list(dict.fromkeys(values))


def distinct_bloc_keys(conn, resource_id, content_version):
    return [row[0] for row in conn.execute(
        """SELECT DISTINCT bloc_key FROM cellule_bloc
           WHERE resource_id=%s AND content_version=%s""",
        (resource_id, content_version)).fetchall()]


def bloc_keys_present(conn, resource_id, content_version, bloc_keys):
    """The requested Bloc keys that exist, answered with EXISTS per key.

    One probe per requested key that stops at the first matching row, never a
    scan returning one row per target that carries the key. Generic: no resource
    name is known here, only the stored `(resource_id, content_version,
    bloc_key)` identity.
    """
    keys = sorted({str(key) for key in bloc_keys})
    if not keys:
        return set()
    return {row[0] for row in conn.execute(
        """SELECT k FROM unnest(%s::text[]) k WHERE EXISTS (
             SELECT 1 FROM cellule_bloc b
              WHERE b.resource_id=%s AND b.content_version=%s AND b.bloc_key=k)""",
        (keys, resource_id, content_version)).fetchall()}


def _live_descriptor_row(conn, resource_id, content_version=None):
    """The descriptor at the resource's live version, or at an exact version."""
    if content_version is None:
        row = conn.execute(
            """SELECT d.resource_id,d.content_version,d.axis_length,d.packed_axis,
                      d.absence_rule,d.descriptor,p.content_version,
                      p.reference_content_version
               FROM cellule_resource_descriptor d
               JOIN resource_publication p ON p.resource_id=d.resource_id
                 AND p.content_version=d.content_version AND NOT p.retired
               WHERE d.resource_id=%s""", (resource_id,)).fetchone()
    else:
        row = conn.execute(
            """SELECT d.resource_id,d.content_version,d.axis_length,d.packed_axis,
                      d.absence_rule,d.descriptor,p.content_version,
                      p.reference_content_version
               FROM cellule_resource_descriptor d
               JOIN resource_publication p ON p.resource_id=d.resource_id AND NOT p.retired
               WHERE d.resource_id=%s AND d.content_version=%s""",
            (resource_id, content_version)).fetchone()
    if not row:
        return None
    return dict(zip(
        ("resource_id", "content_version", "axis_length", "packed_axis",
         "absence_rule", "descriptor", "publication_content_version",
         "reference_content_version"), row))


def _split_coordinates(packed_axis, coordinates):
    """Bloc-key coordinates and packed-position coordinates, by the declared axis."""
    axis_keys = set().union(
        *(entry.keys() for entry in (packed_axis or []) if isinstance(entry, dict)))
    coord_filters = dict(coordinates or {})
    return ({key: value for key, value in coord_filters.items() if key not in axis_keys},
            {key: value for key, value in coord_filters.items() if key in axis_keys})


def read_cellules(conn, resource_id, *, content_version=None, target_type=None,
                  target_ids=None, coordinates=None):
    """The Cellules of resource R at its live version, for targets T.

    Optionally restricted to coordinates C. Unpacks Blocs into one row per
    Cellule using the descriptor's packed axis and positions. Values, statuses,
    units, and sources are returned per Cellule (sources carried by the Bloc).
    Generic: it knows only resources, versions, targets, coordinates, packed
    axes and positions, statuses, the absence rule and provenance, all read
    from the descriptor and the store.
    """
    descriptor = _live_descriptor_row(conn, resource_id, content_version)
    if not descriptor:
        return [], None
    version = descriptor["content_version"]
    absence = descriptor["absence_rule"]
    bloc_coord_filters, position_coord_filters = _split_coordinates(
        descriptor["packed_axis"], coordinates)
    bloc_key_filter = encode_bloc_key(bloc_coord_filters) if bloc_coord_filters else None

    clauses, params = _bloc_where(resource_id, version, target_type, target_ids,
                                  [bloc_key_filter] if bloc_key_filter is not None else None)
    # Position coordinates are pushed into SQL so axis expansion runs only on
    # the Blocs already selected by target (the subquery filters blocs first).
    coord_clauses = []
    for key, value in position_coord_filters.items():
        coord_clauses.append("ax.entry->>%s = %s")
        params.extend([key, str(value)])
    coord_sql = (" AND " + " AND ".join(coord_clauses)) if coord_clauses else ""
    sql = (
        """SELECT f.target_id,f.target_type,f.bloc_key,ax.entry,e.position,
                  e.value,cellule_statut_nom(e.code),f.support_count,f.denominator_count
           FROM (SELECT * FROM cellule_bloc WHERE """ + " AND ".join(clauses) + """) f
           -- Resolves a resource's own live descriptor (resource_id + live version).
           -- `declared_descriptor` still resolves through `publication_resource_id`
           -- because `aedar` stores its presets under a second version; unifying the
           -- two is #1338.
           JOIN cellule_resource_descriptor d
             ON d.resource_id=f.resource_id AND d.content_version=f.content_version
           """ + _POSITION_ELEMENTS + """
           JOIN resource_publication p
             ON p.resource_id=f.resource_id
            AND p.content_version=f.content_version AND NOT p.retired
           WHERE 1=1""" + coord_sql + """
           ORDER BY f.target_type,f.target_id,f.bloc_key,e.position""")
    raw_rows = conn.execute(sql, tuple(params)).fetchall()

    sources_by_bloc = {}
    for source in provenance_rows_all(conn, resource_id, target_type=target_type,
                                      target_ids=target_ids):
        key = (source[0], source[1], source[2])
        sources_by_bloc.setdefault(key, []).append({
            "source_id": source[3], "name": source[5], "vintage_id": source[4],
            "version": source[6], "reference_date": source[7],
            "publication_date": source[8]})

    result = []
    for (target_id, row_target_type, row_bloc_key, entry, position, value, status,
         support_count, denominator_count) in raw_rows:
        entry = dict(entry) if isinstance(entry, dict) else {}
        if position_coord_filters and not all(
                str(entry.get(k)) == str(v) for k, v in position_coord_filters.items()):
            continue
        bloc_coords = decode_bloc_key(row_bloc_key)
        if bloc_coord_filters and not all(
                str(bloc_coords.get(k)) == str(v) for k, v in bloc_coord_filters.items()):
            continue
        result.append({
            "resource_id": resource_id,
            "content_version": version,
            "target_id": target_id,
            "target_type": row_target_type,
            "bloc_key": row_bloc_key,
            "bloc_coordinates": bloc_coords,
            "position": position,
            "coordinates": entry,
            "value": value,
            "status": status,
            "support_count": support_count,
            "denominator_count": denominator_count,
            "unit": entry.get("unit"),
            "absence_rule": absence,
            "sources": list(sources_by_bloc.get((target_id, row_target_type, row_bloc_key), [])),
        })
    return result, descriptor




def cellule_resource_ids(conn, shape="scalar"):
    """Every live resource the registry places in the Cellule store."""
    rows = conn.execute(
        "SELECT p.resource_id," + _STORAGE_EXPRESSION + """
         FROM resource_publication p WHERE NOT p.retired AND p.shape=%s""",
        (shape,)).fetchall()
    return sorted(row[0] for row in rows if row[1] == "cellule")


# The relation that holds a version's descriptor in the store. The reader names
# this constant (the store module owns storage layout), never a shape.
DESCRIPTOR_RELATION = "cellule_resource_descriptor"


def scalar_descriptor(conn, resource_id):
    """The live Cellule descriptor in ``scalar_descriptor``'s column order."""
    row = conn.execute(
        """SELECT d.descriptor->>'indicator_id',d.descriptor->>'theme_id',
                  d.descriptor->>'label',d.descriptor->>'unit',
                  d.descriptor->>'direction',d.descriptor->>'comparison_facet',
                  """ + _ALLOWED_LEVELS_ARRAY + """,
                  d.descriptor->>'denominator_semantics',
                  d.descriptor->>'completeness',d.descriptor->>'descriptor_version'
           FROM cellule_resource_descriptor d
           JOIN resource_publication p ON p.resource_id=d.resource_id
             AND p.content_version=d.content_version AND NOT p.retired
           WHERE d.resource_id=%s""", (resource_id,)).fetchone()
    return tuple(row) if row else None


def descriptor_for(conn, resource_id, shape):
    """The live descriptor in the layout the resource's own shape reads.

    Only the shapes whose conversion exists are served from the store; a shape
    with no registered layout here is not served from it.
    """
    if str(shape) != "scalar":
        return None
    return scalar_descriptor(conn, resource_id)


def theme_levels(conn, resource_id, shape):
    """``(theme_id, allowed_levels)`` for the comparison dispatch, or ``None``."""
    descriptor = descriptor_for(conn, resource_id, shape)
    if descriptor is None:
        return None
    return (descriptor[1], tuple(descriptor[6] or ()))


def scalar_theme_levels(conn, resource_id):
    return theme_levels(conn, resource_id, "scalar")


def scalar_descriptor_rows(conn, resource_ids, theme_id=None, indicator_id=None):
    """Cellule-stored scalar descriptors, in the theme query's column order."""
    ids = sorted({str(resource_id) for resource_id in resource_ids})
    if not ids:
        return []
    rows = conn.execute(
        """SELECT d.resource_id,d.descriptor->>'label',d.descriptor->>'unit',
                  d.descriptor->>'direction',d.descriptor->>'comparison_facet',
                  """ + _ALLOWED_LEVELS_ARRAY + """,
                  d.descriptor->>'descriptor_version'
           FROM cellule_resource_descriptor d
           JOIN resource_publication p ON p.resource_id=d.resource_id
             AND p.content_version=d.content_version AND NOT p.retired
           WHERE d.resource_id=ANY(%s)
             AND (%s::text IS NULL OR d.descriptor->>'theme_id'=%s)
             AND (%s::text IS NULL OR d.resource_id=%s)""",
        (ids, theme_id, theme_id, indicator_id, indicator_id)).fetchall()
    return [tuple(row) for row in rows]


def scalar_descriptor_facets(conn, resource_ids):
    """``{resource_id: (unit,direction,allowed_levels,comparison_facet)}``.

    The projection a declared profile requires of the scalar it compares through
    (``profile_descriptor.comparison_scalar``), so the dependency is checked
    against the store the registry names rather than a shape table it left.
    """
    return {row[0]: (row[2], row[3], row[5], row[4])
            for row in scalar_descriptor_rows(conn, resource_ids)}


def merge_scalar_descriptors(conn, rows, theme_id, indicator_id=None):
    """Legacy scalar descriptor rows plus the Cellule-stored ones, by identity.

    The registry decides which store represents a resource: a legacy descriptor
    row for a resource the registry places in the Cellule store is ignored, never
    served twice.
    """
    cellule_ids = cellule_resource_ids(conn, "scalar")
    if not cellule_ids:
        return list(rows)
    moved = set(cellule_ids)
    merged = [row for row in rows if row[0] not in moved]
    merged += scalar_descriptor_rows(conn, cellule_ids, theme_id, indicator_id)
    return sorted(merged, key=lambda row: row[0])


def scalar_resources(conn, theme_id, indicator_id=None):
    """Cellule-stored scalar identities of one theme (the registry's answer)."""
    cellule_ids = cellule_resource_ids(conn, "scalar")
    if not cellule_ids:
        return []
    return [row[0] for row in scalar_descriptor_rows(
        conn, cellule_ids, theme_id, indicator_id)]


def scalar_observation_rows(conn, resource_ids, cohort_type, members, territory_id,
                            territory_type):
    """Facts the selected-comparison projection reads, in its row layout."""
    ids = sorted({str(resource_id) for resource_id in resource_ids})
    if not ids:
        return []
    return conn.execute(
        """SELECT f.resource_id,f.target_id,f.target_type,e.value,cellule_statut_nom(e.code)
           FROM cellule_bloc f
           """ + _PACKED_ELEMENTS + """
           
           JOIN resource_publication p ON p.resource_id=f.resource_id
             AND p.content_version=f.content_version AND NOT p.retired
           WHERE f.resource_id=ANY(%s)
             AND ((f.target_type=%s AND f.target_id=ANY(%s))
               OR (f.target_id=%s AND f.target_type=%s))""",
        (ids, cohort_type, list(members), territory_id, territory_type)).fetchall()


def scalar_observation_sources(conn, resource_ids, cohort_type, members):
    """Distinct source/vintage records behind those facts, one bounded query."""
    ids = sorted({str(resource_id) for resource_id in resource_ids})
    if not ids or not members:
        return []
    return conn.execute(
        """SELECT DISTINCT fs.resource_id,fs.source_id,fs.vintage_id,sd.name,
                  sv.version,sv.reference_date,sv.publication_date
           FROM cellule_bloc_source fs
           JOIN territory_reference t ON t.territory_id=fs.target_id AND t.territory_type=fs.target_type
           JOIN source_dataset sd ON sd.source_id=fs.source_id
           JOIN source_vintage sv ON sv.source_id=fs.source_id
             AND sv.vintage_id=fs.vintage_id
           WHERE fs.resource_id=ANY(%s) AND fs.target_id=ANY(%s)
             AND t.territory_type=%s
           ORDER BY fs.resource_id,fs.source_id,fs.vintage_id""",
        (ids, list(members), cohort_type)).fetchall()


def scalar_dependency_rows(conn, dependencies, cohort_type, territory_ids):
    """A declared profile's scalar dependency, in the dynamic comparison's rows.

    ``dependencies`` maps each profile to the scalar it declares as
    ``comparison_scalar``. The columns are the ones
    ``profile_descriptor JOIN scalar_descriptor LEFT JOIN scalar_observation``
    returns, attributed to the profile, so the caller's result builder reads both
    stores through one projection. A dependency with no fact in this cohort keeps
    its descriptor row, exactly as the left join does.
    """
    ids = sorted({str(scalar) for scalar in dependencies.values()})
    if not ids:
        return []
    descriptors = {row[0]: row for row in scalar_descriptor_rows(conn, ids)}
    targets = sorted({str(territory) for territory in territory_ids})
    facts = {}
    if targets:
        for row in conn.execute(
                """SELECT f.resource_id,f.target_id,e.value,cellule_statut_nom(e.code)
                   FROM cellule_bloc f
                   """ + _PACKED_ELEMENTS + """
                   
                   JOIN resource_publication p ON p.resource_id=f.resource_id
                     AND p.content_version=f.content_version AND NOT p.retired
                   WHERE f.resource_id=ANY(%s) AND f.target_type=%s
                     AND f.target_id=ANY(%s)""", (ids, cohort_type, targets)).fetchall():
            facts.setdefault(row[0], []).append(row)
    rows = []
    for profile_id, scalar_id in sorted(dependencies.items()):
        descriptor = descriptors.get(str(scalar_id))
        if descriptor is None:
            continue
        selected = sorted(facts.get(str(scalar_id), ()), key=lambda row: row[1])
        if not selected:
            rows.append((profile_id, *descriptor[1:], None, None, None))
            continue
        for fact in selected:
            rows.append((profile_id, *descriptor[1:], fact[1], fact[2], fact[3]))
    return rows


def comparison_groups(conn, resource_ids, context, group_id, cohort_type,
                      with_statistic, bloc_key=None):
    """Published group statistics, in ``_published_scalar_comparison_results``' shape."""
    ids = sorted({str(resource_id) for resource_id in resource_ids})
    if not ids:
        return []
    return conn.execute(
        """SELECT g.resource_id,g.statistic,
                  CASE WHEN %s THEN e.value ELSE NULL::double precision END,
                  g.member_count,g.eligible_count,g.missing_count,
                  g.lineage_source_count,
                  ((g.eligible_count=0 AND e.value IS NULL) OR
                   (g.eligible_count>0 AND e.value IS NOT NULL AND
                    e.value NOT IN ('Infinity'::float8,'-Infinity'::float8,
                      'NaN'::float8))) AS statistic_valid
           FROM cellule_comparison_group g
           CROSS JOIN LATERAL unnest(g.statistic_values)
             WITH ORDINALITY AS e(value, position)
           JOIN resource_publication p ON p.resource_id=g.resource_id
             AND p.content_version=g.content_version AND NOT p.retired
           WHERE g.resource_id=ANY(%s) AND g.comparison_context=%s
             AND g.group_id=%s AND g.cohort_type=%s
             AND (%s::text IS NULL OR g.bloc_key=%s)""",
        (with_statistic, ids, context, group_id, cohort_type, bloc_key, bloc_key)).fetchall()


_TERRITORY_VALIDITY = """((cellule_statut_nom(e.code)='measured' AND e.value IS NOT NULL AND e.rank IS NOT NULL
            AND e.tie_count IS NOT NULL AND e.rank_size IS NOT NULL
            AND e.tie_count>=1 AND e.rank_size>=1 AND e.rank>=1 AND e.rank<=e.rank_size
            AND e.tie_count<=e.rank_size AND e.rank+e.tie_count<=e.rank_size+1)
         OR (cellule_statut_nom(e.code) IN ('suppressed','unsupported','not_available','not_published')
             AND e.value IS NULL AND e.rank IS NULL AND e.tie_count IS NULL
             AND e.rank_size IS NULL))"""

_TERRITORY_ELEMENTS = """CROSS JOIN LATERAL unnest(t.values, t.statuses, t.ranks,
              t.tie_counts, t.rank_sizes)
            WITH ORDINALITY AS e(value, code, rank, tie_count, rank_size, position)"""


def comparison_territory(conn, resource_ids, context, group_id, cohort_type,
                         territory_id, selected, bloc_key=None, position=None):
    """One territory's published position per Cellule, in the fixed-read projection's shape."""
    ids = sorted({str(resource_id) for resource_id in resource_ids})
    if not ids:
        return []
    return conn.execute(
        """SELECT t.resource_id,
                  CASE WHEN %s THEN e.value ELSE NULL::double precision END,cellule_statut_nom(e.code),
                  CASE WHEN %s THEN e.rank ELSE NULL::integer END,
                  CASE WHEN %s THEN e.tie_count ELSE NULL::integer END,
                  CASE WHEN %s THEN e.rank_size ELSE NULL::integer END,
                  """ + _TERRITORY_VALIDITY + """ AS result_valid
           FROM cellule_comparison_territory t
           """ + _TERRITORY_ELEMENTS + """
           JOIN resource_publication p ON p.resource_id=t.resource_id
             AND p.content_version=t.content_version AND NOT p.retired
           WHERE t.resource_id=ANY(%s) AND t.comparison_context=%s
             AND t.group_id=%s AND t.cohort_type=%s AND t.territory_id=%s
             AND (%s::int IS NULL OR e.position=%s)
             AND (%s::text IS NULL OR t.bloc_key=%s)""",
        ("focal_value" in selected, "rank" in selected, "rank_ties" in selected,
         "rank_size" in selected, ids, context, group_id, cohort_type,
         territory_id, position, position, bloc_key, bloc_key)).fetchall()


def comparison_source_rows(conn, resource_ids, context, group_id, cohort_type, bloc_key=None):
    """Comparison lineage rows, in ``comparison_source_lineage``'s read shape."""
    ids = sorted({str(resource_id) for resource_id in resource_ids})
    if not ids:
        return []
    return conn.execute(
        """SELECT l.resource_id,l.source_id,l.vintage_id,sd.name,sv.version,
                  sv.reference_date,sv.publication_date,l.content_version
           FROM cellule_comparison_source l
           JOIN source_dataset sd ON sd.source_id=l.source_id
           JOIN source_vintage sv ON sv.source_id=l.source_id
             AND sv.vintage_id=l.vintage_id
           WHERE l.resource_id=ANY(%s) AND l.comparison_context=%s
             AND l.group_id=%s AND l.cohort_type=%s
             AND (%s::text IS NULL OR l.bloc_key=%s)
           ORDER BY l.resource_id,l.source_id,l.vintage_id""",
        (ids, context, group_id, cohort_type, bloc_key, bloc_key)).fetchall()


class ComparisonGroupRow(NamedTuple):
    """One Cellule's published group statistic and its evidence counts."""
    bloc_key: str
    position: int
    statistic: str
    value: float | None
    member_count: int
    eligible_count: int
    missing_count: int
    lineage_source_count: int
    statistic_valid: bool


class ComparisonTerritoryRow(NamedTuple):
    """One Cellule of one territory's published position."""
    bloc_key: str
    position: int
    value: float | None
    status: str | None
    rank: int | None
    tie_count: int | None
    rank_size: int | None
    result_valid: bool


class ComparisonPeerRow(NamedTuple):
    """One Cellule of one selected member's published position."""
    territory_id: str
    bloc_key: str
    position: int
    status: str | None
    rank: int | None
    tie_count: int | None
    rank_size: int | None
    result_valid: bool


class ComparisonSourceRow(NamedTuple):
    """One Bloc's lineage record (lineage is stored per Bloc, not per position)."""
    source_id: str
    vintage_id: str
    name: str
    version: str
    reference_date: str | None
    publication_date: str | None
    content_version: str
    bloc_key: str


class ComparisonRows(NamedTuple):
    """One resource's published comparison, every part per Cellule."""
    groups: list
    territories: list
    peers: list
    sources: list


def _comparison_coordinate_filter(alias, bloc_key, position_filters):
    """SQL narrowing a comparison's packed unnest to one Cellule, and its params.

    The filter has ``read_cellules``' shape: a Bloc-key coordinate selects the
    Bloc, a packed-axis coordinate selects positions of it through the declared
    axis. Lineage carries no position, so its reader applies the Bloc part only.
    """
    join = ""
    clauses = []
    params = []
    if position_filters:
        join = ("""
            JOIN cellule_resource_descriptor d
              ON d.resource_id=""" + alias + """.resource_id
             AND d.content_version=""" + alias + """.content_version
            JOIN LATERAL jsonb_array_elements(d.packed_axis)
              WITH ORDINALITY AS ax(entry, position) ON ax.position = e.position""")
        for key, value in position_filters.items():
            clauses.append("ax.entry->>%s = %s")
            params.extend([key, str(value)])
    if bloc_key is not None:
        clauses.append(alias + ".bloc_key = %s")
        params.append(bloc_key)
    where = "".join("\n              AND " + clause for clause in clauses)
    return join, where, params


def _comparison_coordinates(conn, resource_id, coordinates):
    """The Bloc-key and packed-position filters of a comparison read."""
    if not coordinates:
        return None, {}
    descriptor = _live_descriptor_row(conn, resource_id)
    bloc_filters, position_filters = _split_coordinates(
        descriptor["packed_axis"] if descriptor else [], coordinates)
    return (encode_bloc_key(bloc_filters) if bloc_filters else None), position_filters


def read_comparison_cellules(conn, resource_id, *, context, group_id, cohort_type,
                             territory_id=None, members=None, coordinates=None):
    """One resource R's published comparison for one context, per Cellule.

    Generic comparison read: it knows only resources, contexts, groups, cohorts,
    Cellules (Bloc key and packed position), members and the stored comparison
    arrays -- no shape and no family. It returns the group statistic, the focal
    territory's position (when ``territory_id`` is given), every listed member's
    position (when ``members`` is given) and the Bloc lineage rows.

    ``coordinates`` has ``read_cellules``' filter shape: Bloc-key coordinates
    select a Bloc, packed-axis coordinates select positions of it. Lineage is
    stored per Bloc, so a position coordinate does not narrow it.
    """
    bloc_key, position_filters = _comparison_coordinates(conn, resource_id, coordinates)
    group_join, group_where, group_params = _comparison_coordinate_filter(
        "g", bloc_key, position_filters)
    groups = [ComparisonGroupRow(*row) for row in conn.execute(
        """SELECT g.bloc_key,e.position,g.statistic,e.value,
                  g.member_count,g.eligible_count,g.missing_count,
                  g.lineage_source_count,
                  ((g.eligible_count=0 AND e.value IS NULL) OR
                   (g.eligible_count>0 AND e.value IS NOT NULL AND
                    e.value NOT IN ('Infinity'::float8,'-Infinity'::float8,
                      'NaN'::float8))) AS statistic_valid
           FROM cellule_comparison_group g
           CROSS JOIN LATERAL unnest(g.statistic_values)
             WITH ORDINALITY AS e(value, position)
           JOIN resource_publication p ON p.resource_id=g.resource_id
             AND p.content_version=g.content_version AND NOT p.retired""" + group_join + """
           WHERE g.resource_id=%s AND g.comparison_context=%s
             AND g.group_id=%s AND g.cohort_type=%s""" + group_where + """
           ORDER BY g.bloc_key,e.position""",
        (resource_id, context, group_id, cohort_type, *group_params)).fetchall()]
    territory_join, territory_where, territory_params = _comparison_coordinate_filter(
        "t", bloc_key, position_filters)
    territories = [] if territory_id is None else [ComparisonTerritoryRow(*row)
        for row in conn.execute(
            """SELECT t.bloc_key,e.position,e.value,cellule_statut_nom(e.code),
                      e.rank,e.tie_count,e.rank_size,
                      """ + _TERRITORY_VALIDITY + """ AS result_valid
               FROM cellule_comparison_territory t
               """ + _TERRITORY_ELEMENTS + """
               JOIN resource_publication p ON p.resource_id=t.resource_id
                 AND p.content_version=t.content_version AND NOT p.retired""" + territory_join + """
               WHERE t.resource_id=%s AND t.comparison_context=%s
                 AND t.group_id=%s AND t.cohort_type=%s AND t.territory_id=%s""" + territory_where + """
               ORDER BY t.bloc_key,e.position""",
            (resource_id, context, group_id, cohort_type, territory_id,
             *territory_params)).fetchall()]
    peer_join, peer_where, peer_params = _comparison_coordinate_filter(
        "t", bloc_key, position_filters)
    peers = [] if members is None else [ComparisonPeerRow(*row)
        for row in conn.execute(
            """SELECT t.territory_id,t.bloc_key,e.position,cellule_statut_nom(e.code),
                      e.rank,e.tie_count,e.rank_size,
                      """ + _TERRITORY_VALIDITY + """ AS result_valid
               FROM cellule_comparison_territory t
               """ + _TERRITORY_ELEMENTS + """
               JOIN resource_publication p ON p.resource_id=t.resource_id
                 AND p.content_version=t.content_version AND NOT p.retired""" + peer_join + """
               WHERE t.resource_id=%s AND t.comparison_context=%s
                 AND t.group_id=%s AND t.cohort_type=%s
                 AND t.territory_id=ANY(%s::text[])""" + peer_where + """
               ORDER BY t.territory_id,t.bloc_key,e.position""",
            (resource_id, context, group_id, cohort_type, list(members),
             *peer_params)).fetchall()]
    sources = [ComparisonSourceRow(*row) for row in conn.execute(
        """SELECT l.source_id,l.vintage_id,sd.name,sv.version,sv.reference_date,
                  sv.publication_date,l.content_version,l.bloc_key
           FROM cellule_comparison_source l
           JOIN source_dataset sd ON sd.source_id=l.source_id
           JOIN source_vintage sv ON sv.source_id=l.source_id
             AND sv.vintage_id=l.vintage_id
           WHERE l.resource_id=%s AND l.comparison_context=%s
             AND l.group_id=%s AND l.cohort_type=%s""" +
        ("" if bloc_key is None else "\n             AND l.bloc_key=%s") + """
           ORDER BY l.source_id,l.vintage_id""",
        ((resource_id, context, group_id, cohort_type)
         + (() if bloc_key is None else (bloc_key,)))).fetchall()]
    return ComparisonRows(groups, territories, peers, sources)




def cohort_fact_rows(conn, resource_id, content_version, territory_type,
                     territory_ids, selected):
    """A cohort's facts, in ``read_scalar_cohort``'s row layout."""
    optional = {"value": "e.value AS value",
                "support_count": "f.support_count AS support_count",
                "denominator_count": "f.denominator_count AS denominator_count"}
    projection = ["f.target_id AS territory_id", "f.target_type AS territory_type",
                  "t.name AS territory_name"]
    projection.extend(optional[field] for field in ("value", "support_count",
                                                    "denominator_count")
                      if field in selected)
    projection.extend(("cellule_statut_nom(e.code) AS status", "s.source_id",
                       "sd.name AS source_name", "s.vintage_id", "sv.version",
                       "sv.reference_date", "sv.publication_date"))
    return conn.execute(
        "SELECT " + ",".join(projection) + """
           FROM cellule_bloc f
           """ + _PACKED_ELEMENTS + """
           
           JOIN territory_reference t ON t.territory_id=f.target_id
             AND t.territory_type=f.target_type
           LEFT JOIN cellule_bloc_source s ON s.resource_id=f.resource_id
             AND s.content_version=f.content_version AND s.target_type=f.target_type
             AND s.target_id=f.target_id AND s.bloc_key=f.bloc_key
           LEFT JOIN source_dataset sd ON sd.source_id=s.source_id
           LEFT JOIN source_vintage sv ON sv.source_id=s.source_id
             AND sv.vintage_id=s.vintage_id
          WHERE f.resource_id=%s AND f.content_version=%s
            AND f.target_type=%s AND f.target_id=ANY(%s::text[])
          ORDER BY f.target_id,s.source_id,s.vintage_id""",
        (resource_id, content_version, territory_type,
         list(territory_ids))).fetchall()


def cohort_counts(conn, resource_id, content_version, territory_type, territory_ids):
    """``(blocs, provenance_rows)`` for one cohort, for the bounded preflight."""
    ids = list(territory_ids)
    facts = bloc_count(conn, resource_id, content_version, territory_type, ids)
    provenance = conn.execute(
        """SELECT count(*) FROM cellule_bloc_source WHERE resource_id=%s
             AND content_version=%s AND target_type=%s AND target_id=ANY(%s::text[])""",
        (resource_id, content_version, territory_type, ids)).fetchone()[0]
    return int(facts), int(provenance)


def comparison_input_counts(conn, resource_id, content_version, territory_ids):
    """``(blocs, provenance_rows)`` a dynamic comparison of the resource reads.

    The Cellule counterpart of the selected-comparison work estimate: the stored
    Blocs and provenance rows the request will touch, at whatever level the
    members belong to.
    """
    ids = list(territory_ids)
    facts = bloc_count(conn, resource_id, content_version, target_ids=ids)
    provenance = conn.execute(
        """SELECT count(*) FROM cellule_bloc_source s
           JOIN cellule_bloc f ON f.resource_id=s.resource_id
             AND f.content_version=s.content_version
             AND f.target_type=s.target_type AND f.target_id=s.target_id
             AND f.bloc_key=s.bloc_key
           WHERE s.resource_id=%s AND s.content_version=%s
             AND s.target_id=ANY(%s::text[])""",
        (resource_id, content_version, ids)).fetchone()[0]
    return int(facts), int(provenance)


def facet_comparison_counts(conn, resource_id, content_version, cohort_type, members,
                            territory_id, territory_type):
    """``(blocs, distinct source/vintages)`` the scalar facet's dynamic budget reads.

    The cohort filter is the facet comparison's own: the selected members at the
    cohort level, or the focal territory at its own level. Provenance is counted
    as distinct source/vintages over the cohort, as the published lineage is.
    """
    ids = list(members)
    facts = conn.execute(
        """SELECT count(*) FROM cellule_bloc f WHERE f.resource_id=%s
             AND f.content_version=%s
             AND ((f.target_type=%s AND f.target_id=ANY(%s::text[]))
               OR (f.target_id=%s AND f.target_type=%s))""",
        (resource_id, content_version, cohort_type, ids, territory_id,
         territory_type)).fetchone()[0]
    lineage = conn.execute(
        """SELECT count(*) FROM (
             SELECT DISTINCT fs.source_id,fs.vintage_id FROM cellule_bloc_source fs
             JOIN territory_reference t ON t.territory_id=fs.target_id AND t.territory_type=fs.target_type
             WHERE fs.resource_id=%s AND fs.content_version=%s
               AND fs.target_id=ANY(%s::text[]) AND t.territory_type=%s
           ) source_vintages""",
        (resource_id, content_version, ids, cohort_type)).fetchone()[0] if ids else 0
    return int(facts), int(lineage)


def comparison_marker(conn, resource_ids):
    """The Cellule store's comparison marker, in the legacy marker's row shape.

    The registry row is the pointer; the counts prove the published comparison
    belongs to that one live version.
    """
    ids = sorted({str(resource_id) for resource_id in resource_ids})
    if not ids:
        return {}
    rows = conn.execute(
        """SELECT p.resource_id,p.content_version,p.content_version,
                  p.reference_content_version,
                  (SELECT count(*) FROM cellule_comparison_group g
                    WHERE g.resource_id=p.resource_id
                      AND g.content_version=p.content_version),
                  (SELECT count(*) FROM cellule_comparison_territory t
                    WHERE t.resource_id=p.resource_id
                      AND t.content_version=p.content_version),
                  (SELECT count(*) FROM cellule_comparison_source l
                    WHERE l.resource_id=p.resource_id
                      AND l.content_version=p.content_version)
           FROM resource_publication p
           WHERE p.resource_id=ANY(%s) AND NOT p.retired""", (ids,)).fetchall()
    return {row[0]: tuple(row[1:]) for row in rows}
