"""Source-grain AEDAR aggregate, fixed-comparison and selected-comparison snapshots."""

from math import fsum, isfinite
from typing import NamedTuple
import json

from fastapi import HTTPException

from api.aedar_models import (AEDAR_AGGREGATE_READINGS, AEDAR_CELLULE_AXES, AEDAR_MEASURE_KEYS,
                              aedar_fixed_context_level_error, aedar_typequ_registry_size)
from api.field_selection import normalize_field_selection
from api.publication_outcomes import publication_unavailable
from api.read_rows import summary_status
from api.resource_publication import (live_resource_publication,
                                       live_territory_reference_version)
from api.resource_catalogue import default_resource_grammar


# --- The Cellule store's row shapes (#1219) --------------------------------
# One dispatch point: the registry names the store. When it names the Bloc
# store, the generic projections in `api/cellule_store.py` supply the same rows
# the legacy queries returned; every caller below reads one row shape either
# way, so there is one AEDAR reader and no second store path.

def _cellule_store_mode(conn):
    from api import cellule_store
    return cellule_store.resource_storage(conn, aedar_publication_resource_id()) == "cellule"


_DESCRIPTOR_CACHE: dict[tuple, dict] = {}
_DESCRIPTOR_CACHE_LIMIT = 16


def _cellule_live_version(conn):
    from api import cellule_store
    return cellule_store.resource_publication_state(conn, "aedar")[1]


def _cellule_descriptor(conn, content_version=None):
    """The parsed descriptor for a version, cached per serving schema.

    A version's descriptor is immutable and large (the TYPEQU reference and the
    per-target identities); re-transferring and re-parsing it on every request
    would cost more than the whole legacy read. The cache key includes the
    connection's current schema so disposable test schemas never share entries,
    and a republished version naturally misses because its content version
    changes.
    """
    from api import cellule_store
    if content_version is None:
        content_version = _cellule_live_version(conn)
    if content_version is None:
        return None
    schema = cellule_store.current_schema(conn)
    key = (schema, content_version)
    if key in _DESCRIPTOR_CACHE:
        return _DESCRIPTOR_CACHE[key]
    descriptor = cellule_store.declared_descriptor(conn, "aedar", content_version)
    if descriptor is not None:
        if len(_DESCRIPTOR_CACHE) >= _DESCRIPTOR_CACHE_LIMIT:
            _DESCRIPTOR_CACHE.pop(next(iter(_DESCRIPTOR_CACHE)))
        _DESCRIPTOR_CACHE[key] = descriptor
    return descriptor


def _cellule_publication(descriptor):
    return ((descriptor or {}).get("descriptor") or {}).get("publication") or {}


def _cellule_summary_version(descriptor):
    return _cellule_publication(descriptor).get("summary_content_version")


def _cellule_bloc_value(bloc_key, descriptor):
    declaration = (descriptor.get("descriptor") or {}).get("bloc_reference") or {}
    separator = declaration.get("coordinate_separator", ":")
    return bloc_key.split(separator, 1)[1] if separator in bloc_key else bloc_key


def _cellule_references(descriptor, targets=None):
    """The declared TYPEQU attributes and the requested per-target identity.

    ``targets`` is an iterable of ``(territory_type, territory_id)`` pairs. A
    descriptor can declare one identity per territory (hundreds on the real
    artefact); parsing only the requested ones keeps a one-territory read from
    decoding the whole identity map on every call.
    """
    declared = descriptor.get("descriptor") or {}
    bloc = declared.get("bloc_reference") or {}
    typequ_key = bloc.get("attribute_key", "TYPEQU")
    attributes = {str(row.get(typequ_key)): row
                  for row in declared.get("typequ_metadata") or ()
                  if row.get(typequ_key) is not None}
    wanted = None if targets is None else {tuple(item) for item in targets}
    targets_map = {}
    for row in declared.get("target_metadata") or ():
        key = (row.get("territory_type"), row.get("territory_id"))
        if wanted is not None and key not in wanted:
            continue
        identity = row.get("identity")
        if isinstance(identity, str):
            identity = json.loads(identity)
        targets_map[key] = _jsonb_ordered(identity)
    return attributes, targets_map


def _cellule_provenance(conn):
    """The one published vintage's seven provenance fields."""
    from api import cellule_store
    rows = cellule_store.provenance_rows(conn, "aedar")
    if not rows:
        raise HTTPException(503, "AEDAR store has no published provenance")
    row = rows[0]
    return (row[0], row[1], row[4], row[5], row[6], row[7], row[8])


def _jsonb_order(mapping):
    """A dict in PostgreSQL jsonb key order (length, then bytewise)."""
    return {key: mapping[key]
            for key in sorted(mapping, key=lambda item: (len(item), item.encode()))}


def _jsonb_ordered(value):
    """A JSON value with every object in PostgreSQL jsonb key order."""
    if isinstance(value, dict):
        return {key: _jsonb_ordered(value[key])
                for key in sorted(value, key=lambda item: (len(item), item.encode()))}
    if isinstance(value, list):
        return [_jsonb_ordered(item) for item in value]
    return value


# `cellule_statut_nom(1)` is 'measured'; the reader maps the code directly so a
# one-territory read does not re-derive the name per packed position.
_CELLULE_MEASURED_CODE = 1


def _cellule_aggregate_rows(conn, territory_type, territory_ids, typequ=None,
                            limit=None, offset=0):
    """Legacy `aedar_territorial_aggregate` columns, built from the Bloc store.

    One whole Bloc is fetched per (territory, TYPEQU) and its declared packed
    axis is mapped to the response measures here: no per-position SQL rows and
    no per-position Python objects.
    """
    from api import cellule_store
    descriptor = _cellule_descriptor(conn)
    if descriptor is None:
        return []
    keys = ([f"typequ:{value}" for value in typequ] if typequ else None)
    blocs = cellule_store.bloc_rows(
        conn, "aedar", descriptor["content_version"], target_type=territory_type,
        target_ids=territory_ids, bloc_keys=keys)
    axis = descriptor.get("packed_axis") or []
    measures = [entry.get("measure") for entry in axis]
    attributes, identities = _cellule_references(
        descriptor, [(territory_type, target) for target in territory_ids])
    provenance = _cellule_provenance(conn)
    rows = []
    for bloc in blocs:
        typequ_value = _cellule_bloc_value(bloc.bloc_key, descriptor)
        values = bloc.values or []
        statuses = bloc.statuses or []
        measures_map = {}
        for index, measure in enumerate(measures):
            value = values[index] if index < len(values) else None
            code = statuses[index] if index < len(statuses) else None
            measures_map[measure] = value if code == _CELLULE_MEASURED_CODE else None
        metadata = attributes.get(typequ_value) or {}
        rows.append((
            bloc.target_id, bloc.target_type, typequ_value,
            metadata.get("PUBLISHED_LIB_TYPEQU"), metadata.get("LIB_TYPEQU"),
            metadata.get("description"), metadata.get("domain_code"),
            metadata.get("domain_label"), metadata.get("subdomain_code"),
            metadata.get("subdomain_label"), metadata.get("GAMME"),
            metadata.get("gamme_status"), metadata.get("source_order"),
            identities.get((bloc.target_type, bloc.target_id)),
            bloc.n_addresses, bloc.n_observed, bloc.coverage_status,
            _jsonb_order(measures_map),
            provenance[0], provenance[1], provenance[2], provenance[3],
            provenance[4], provenance[5], provenance[6]))
    rows.sort(key=lambda row: row[2])
    if offset:
        rows = rows[offset:]
    if limit is not None:
        rows = rows[:limit]
    return rows


def _cellule_summary_bloc_key(conn, descriptor, version, territory_type, target_ids):
    """Summary Bloc key from trusted data (no literal).

    Descriptor-declared key if present; otherwise the key the stored summary
    Blocs actually carry (same source as ``cellule_store.bloc_rows`` uses).
    """
    declared = (_cellule_publication(descriptor)
                if isinstance((descriptor or {}).get("descriptor"), dict) else {})
    key = declared.get("summary_bloc_key") or declared.get("bloc_key")
    if key:
        return str(key)
    from api import cellule_store
    rows = cellule_store.bloc_rows(conn, "aedar", version,
                                   target_type=territory_type,
                                   target_ids=list(target_ids)[:1])
    if rows:
        return rows[0].bloc_key
    # Fallback: any bloc for this version/type (target may be absent).
    rows = cellule_store.bloc_rows(conn, "aedar", version,
                                   target_type=territory_type)
    if rows:
        return rows[0].bloc_key
    return None


def _cellule_summary_rows(conn, territory_type, territory_ids, measures, *, registry_size=None):
    """Legacy `aedar_territory_summary` columns, built from the summary version."""
    from api import cellule_store
    facts = _cellule_descriptor(conn)
    if facts is None:
        return []
    version = _cellule_summary_version(facts)
    if not version:
        return []
    descriptor = _cellule_descriptor(conn, version)
    if descriptor is None:
        return []
    blocs = cellule_store.bloc_rows(
        conn, "aedar", version, target_type=territory_type, target_ids=territory_ids)
    axis = descriptor.get("packed_axis") or []
    axis_measures = [entry.get("measure") for entry in axis]
    wanted = set(measures)
    provenance = _cellule_provenance(conn)
    rows = []
    for bloc in blocs:
        values = bloc.values or []
        statuses = bloc.statuses or []
        for index, measure in enumerate(axis_measures):
            if measure not in wanted:
                continue
            code = statuses[index] if index < len(statuses) else None
            available = code == _CELLULE_MEASURED_CODE
            value = values[index] if index < len(values) else None
            rows.append((
                bloc.target_id, measure, value if available else None,
                "available" if available else "unavailable",
                bloc.n_typequ if available else None, bloc.n_addresses,
                bloc.n_observed, bloc.coverage_status,
                provenance[0], provenance[1], provenance[2], provenance[3],
                provenance[4], provenance[5], provenance[6]))
    rows.sort(key=lambda row: (row[0], row[1]))
    if rows:
        reg = registry_size if registry_size is not None else aedar_typequ_registry_size()
        # One SQL law ( _AEDAR_SUMMARY_VALID_SQL ) computed in SQL, no Python copy.
        valid_rows = conn.execute(
            "SELECT (" + _AEDAR_SUMMARY_VALID_SQL + ") AS valid FROM ("
            "SELECT * FROM unnest(%s::text[],%s::float8[],%s::int[],%s::int[],%s::int[],%s::text[]) "
            "AS t(status,value,n_typequ,n_addresses,n_observed,coverage_status)) t",
            (reg, reg,
             [r[3] for r in rows], [r[2] for r in rows], [r[4] for r in rows],
             [r[5] for r in rows], [r[6] for r in rows], [r[7] for r in rows])).fetchall()
        rows = [r + (v[0],) for r, v in zip(rows, valid_rows)]
    return rows


class _CelluleComparisonRow(NamedTuple):
    """One packed group position in the legacy per-cell projection."""
    value: float | None
    n_addresses: int | None
    n_observed: int | None
    coverage_status: str | None
    statistic: str | None
    status: str | None


def _legacy_comparison_row(row):
    """One legacy group row in the named per-cell projection."""
    if row is None:
        return None
    return _CelluleComparisonRow(
        value=row[0], n_addresses=row[1], n_observed=row[2],
        coverage_status=row[3], statistic=row[4],
        status="measured" if row[0] is not None else None)


# A target type that is one of the four administrative levels reads a territorial
# aggregate (`direct`); any other target type is a group territory reading a
# producer-pooled aggregate (`pooled`). The statistic label is derived from the
# context, never passed as a literal from the call sites.
_ADMIN_TARGET_TYPES = frozenset({"commune", "epci", "departement", "region"})


def _reference_statistic(reference_type):
    return _AEDAR_TERRITORIAL_DIRECT_STATISTIC if reference_type in _ADMIN_TARGET_TYPES else "pooled"


def _cellule_direct_reference(conn, measure, reference_type, group_id, typequ,
                              statistic=None):
    """One fixed reference read from a target's own Bloc, through the territory
    Bloc reader (`cellule_store.position_rows`).

    The reference is a territorial aggregate (`epci`/`region` -> `direct`) or a
    preset pooled aggregate stored as Blocs of a group territory (`density_class`
    / `littoral` -> `pooled`); both read identically. The stored Statut de
    Cellule is the read authority, consistently with the summary path. This is
    the single reader for fixed references; no comparison-group store.
    """
    from api import cellule_store
    descriptor = _cellule_descriptor(conn)
    if descriptor is None:
        return None
    wanted = f"typequ:{typequ}"
    match = None
    for row in cellule_store.position_rows(
            conn, "aedar", descriptor["content_version"], target_type=reference_type,
            target_ids=[group_id], bloc_keys=[wanted]):
        if (row.target_type == reference_type and row.target_id == group_id
                and row.bloc_key == wanted and row.measure == measure):
            match = row
            break
    if match is None:
        return None
    available = match.status == "measured"
    return _CelluleComparisonRow(
        value=match.value if available else None,
        n_addresses=match.n_addresses, n_observed=match.n_observed,
        coverage_status=match.coverage_status,
        statistic=statistic or _reference_statistic(reference_type),
        status=match.status)


def _cellule_reference_summary_rows(conn, context, group_id, measures):
    """Fixed density-class/littoral summary rows from the group territory Bloc.

    The pooled 40-reading aggregate is stored as one summary Bloc of the group
    territory and read by the same summary Bloc reader as an EPCI/région; the
    publication clocks the legacy row carries come from the version descriptor.
    """
    facts = _cellule_descriptor(conn)
    if facts is None:
        return []
    publication = _cellule_publication(facts)
    version = publication.get("summary_content_version")
    if not version:
        return []
    rows = _cellule_summary_rows(conn, context, [group_id], measures)
    ordered = []
    for row in rows:
        measure, value, status, n_typequ = row[1], row[2], row[3], row[4]
        ordered.append((
            measure, value, status, n_typequ, row[5], row[6], row[7],
            publication.get("aedar_content_version"),
            facts.get("reference_content_version"),
            publication.get("input_content_version")))
    ordered.sort(key=lambda item: item[0])
    return ordered


def _cellule_focal_provenance(conn):
    return _cellule_provenance(conn)


def _cellule_selected_rows(conn, territory_type, territory_ids, typequ,
                           measures, focal=False):
    """Selected-comparison rows, in the legacy member/focal column order."""
    from api import cellule_store
    descriptor = _cellule_descriptor(conn)
    if descriptor is None:
        return []
    attributes, _identities = _cellule_references(descriptor, ())
    provenance = _cellule_provenance(conn)
    positions = cellule_store.position_rows(
        conn, "aedar", descriptor["content_version"], target_type=territory_type,
        target_ids=territory_ids,
        bloc_keys=[f"typequ:{value}" for value in typequ] if typequ else None)
    wanted = set(measures)
    grouped = {}
    for target, target_type, bloc_key, measure, value, status, n_addresses, \
            n_observed, coverage, _n_typequ in positions:
        key = (target, _cellule_bloc_value(bloc_key, descriptor))
        record = grouped.get(key)
        if record is None:
            record = grouped[key] = {
                "measures": {}, "n_addresses": n_addresses,
                "n_observed": n_observed, "coverage_status": coverage}
        if measure in wanted:
            record["measures"][measure] = value if status == "measured" else None
    rows = []
    for (target, typequ_value), record in grouped.items():
        ordered = _jsonb_order(record["measures"])
        if focal:
            metadata = attributes.get(typequ_value) or {}
            rows.append((
                typequ_value, metadata.get("PUBLISHED_LIB_TYPEQU"),
                provenance[0], provenance[1], provenance[2], provenance[3],
                provenance[4], provenance[5], provenance[6],
                record["n_addresses"], record["n_observed"],
                record["coverage_status"], ordered))
        else:
            rows.append((target, typequ_value, record["n_addresses"],
                         record["n_observed"], record["coverage_status"], ordered))
    rows.sort(key=lambda row: (row[1] if not focal else row[0]))
    return rows


def _cellule_focal_row(conn, territory_type, territory_id, typequ, measure):
    rows = _cellule_selected_rows(conn, territory_type, [territory_id], [typequ],
                                 [measure], focal=True)
    for row in rows:
        if row[0] != typequ:
            continue
        return (row[1], row[2], row[3], row[4], row[5], row[6], row[7], row[8],
                (row[12] or {}).get(measure), row[9], row[10], row[11])
    return None


_AEDAR_SELECTED_FOCAL_COLUMNS = (
    "typequ", "typequ_label", "source_id", "vintage_id", "source_url",
    "licence", "attribution", "reference_date", "publication_date",
    "n_addresses", "n_observed", "coverage_status", "measures")


def _aedar_summary_cohort_rows(conn, territory_type, territory_ids, measure):
    """Cohort summary rows incl. the source name/version the cohort response adds."""
    from api import cellule_store
    rows = _cellule_summary_rows(conn, territory_type, territory_ids, [measure])
    provenance = cellule_store.provenance_rows(conn, "aedar")
    if not provenance:
        raise HTTPException(503, "AEDAR store has no published provenance")
    name, version = provenance[0][2], provenance[0][3]
    # row = (territory_id, measure,value,status,n_typequ,n_addresses,n_observed,
    #        coverage_status,source_id,vintage_id,source_url,licence,attribution,
    #        reference_date,publication_date, valid)
    return [(row[0], *row[1:15], name, version, row[15]) for row in rows]


def _aedar_cohort_fact_rows(conn, territory_type, territory_ids, typequ, measure):
    """Cohort per-cell rows incl. the source name/version the response adds."""
    from api import cellule_store
    descriptor = _cellule_descriptor(conn)
    if descriptor is None:
        return []
    positions = cellule_store.position_rows(
        conn, "aedar", descriptor["content_version"], target_type=territory_type,
        target_ids=territory_ids, bloc_keys=[f"typequ:{value}" for value in typequ])
    provenance = cellule_store.provenance_rows(conn, "aedar")
    if not provenance:
        raise HTTPException(503, "AEDAR store has no published provenance")
    source = provenance[0]
    rows = [(row[0], row[4], row[6], row[7], row[8], source[0], source[1],
             source[4], source[5], source[6], source[7], source[8],
             source[2], source[3])
            for row in positions if row[3] == measure]
    rows.sort(key=lambda row: row[0])
    return rows


def _aedar_cohort_summary_count(conn, territory_type, territory_ids):
    from api import cellule_store
    descriptor = _cellule_descriptor(conn)
    version = _cellule_summary_version(descriptor) if descriptor else None
    if not version or not territory_ids:
        return 0
    return cellule_store.bloc_count(conn, "aedar", version, territory_type,
                                    list(territory_ids))


def _aedar_cohort_fact_count(conn, territory_type, territory_ids, typequ):
    from api import cellule_store
    descriptor = _cellule_descriptor(conn)
    if descriptor is None or not territory_ids:
        return 0
    return cellule_store.bloc_count(conn, "aedar", descriptor["content_version"],
                                    territory_type, list(territory_ids),
                                    [f"typequ:{value}" for value in typequ])


def _cellule_marker_publication(conn):
    descriptor = _cellule_descriptor(conn)
    if descriptor is None:
        raise HTTPException(503, "AEDAR Bloc publication is unavailable")
    return descriptor, _cellule_publication(descriptor)


class _AedarComparisonMarker(NamedTuple):
    """The reference-only comparison marker, in the legacy publication's order."""
    content_version: str | None
    source_snapshot_id: str | None
    aedar_content_version: str | None
    reference_content_version: str | None
    input_content_version: str | None
    input_identity: object
    group_row_count: int | None
    territory_row_count: int | None
    publication_mode: str | None
    comparison_content_version: str | None
    live_reference: str | None
    density_class_count: int | None
    density_measure_count: int | None
    density_row_count: int | None
    density_row_actual: int | None
    density_group_actual: int | None
    density_typequ_count: int | None
    littoral_status_count: int | None
    littoral_measure_count: int | None
    littoral_row_count: int | None
    littoral_row_actual: int | None
    littoral_group_actual: int | None


def _cellule_aggregate_marker(conn):
    descriptor, publication = _cellule_marker_publication(conn)
    reference = descriptor.get("reference_content_version")
    live = live_territory_reference_version(conn, expected_content_version=reference)
    if not publication.get("content_version") or not publication.get("row_count"):
        publication_unavailable("aedar", "AEDAR territorial publication is unavailable or incompatible")
    if live != reference:
        raise HTTPException(503, "AEDAR territorial publication is unavailable or incompatible")
    return (publication.get("content_version"), publication.get("row_count"),
            reference, live)


def _cellule_summary_marker(conn):
    descriptor, publication = _cellule_marker_publication(conn)
    reference = descriptor.get("reference_content_version")
    live = live_territory_reference_version(conn, expected_content_version=reference)
    version = publication.get("summary_content_version")
    if not version or not publication.get("summary_row_count"):
        publication_unavailable("aedar", "AEDAR territory summary publication is unavailable or stale")
    if (live != reference or publication.get("content_version")
            != publication.get("aedar_content_version")):
        raise HTTPException(503, "AEDAR territory summary publication is unavailable or stale")
    return (version, publication.get("summary_row_count"), reference,
            publication.get("aedar_content_version"),
            publication.get("content_version"), reference, live)


def _cellule_comparison_marker(conn):
    from api import cellule_store
    descriptor, publication = _cellule_marker_publication(conn)
    reference = descriptor.get("reference_content_version")
    live = live_territory_reference_version(conn, expected_content_version=reference)
    version = publication.get("summary_content_version")
    summary = _cellule_descriptor(conn, version) if version else None
    if summary is None or not publication.get("group_row_count"):
        publication_unavailable("aedar", "AEDAR comparison publication is unavailable or stale")
    measure_count = summary["axis_length"]
    density_groups, density_rows_actual, _ = cellule_store.bloc_count(
        conn, "aedar", version, "density_class", packed=True)
    littoral_groups, littoral_rows_actual, _ = cellule_store.bloc_count(
        conn, "aedar", version, "littoral", packed=True)
    declared = publication
    density_row_count = declared.get("density_row_count")
    density_typequ = declared.get("density_typequ_count")
    density_classes = declared.get("density_class_count")
    littoral_status = declared.get("littoral_status_count")
    littoral_measures = declared.get("littoral_measure_count")
    littoral_row_count = declared.get("littoral_row_count")
    if (live != reference
            or declared.get("publication_mode") != "reference_only"
            or declared.get("territory_row_count") != 0
            or not density_classes or density_classes < 1
            or declared.get("density_measure_count") != measure_count
            or density_row_count != density_classes * measure_count
            or int(density_groups) != density_classes
            or int(density_rows_actual) != density_row_count
            or density_typequ is None):
        raise HTTPException(503, "AEDAR comparison publication is unavailable or stale")
    if (littoral_status is None or littoral_measures is None
            or littoral_row_count is None):
        raise HTTPException(503, "AEDAR littoral publication is incomplete")
    if littoral_row_count == 0:
        if (littoral_status != 0 or int(littoral_rows_actual) != 0
                or int(littoral_groups) != 0):
            raise HTTPException(503, "AEDAR littoral publication is incomplete")
    elif (littoral_status < 1 or littoral_measures != measure_count
          or littoral_row_count != littoral_status * measure_count
          or int(littoral_rows_actual) != littoral_row_count
          or int(littoral_groups) != littoral_status):
        raise HTTPException(503, "AEDAR littoral publication is incomplete")
    input_identity = declared.get("input_identity")
    if isinstance(input_identity, str):
        try:
            input_identity = json.loads(input_identity)
        except ValueError:
            input_identity = {}
    input_identity = _jsonb_ordered(input_identity)
    return _AedarComparisonMarker(
        content_version=declared.get("comparison_content_version"),
        source_snapshot_id=declared.get("source_snapshot_id"),
        aedar_content_version=declared.get("aedar_content_version"),
        reference_content_version=reference,
        input_content_version=declared.get("input_content_version"),
        input_identity=input_identity,
        group_row_count=declared.get("group_row_count"),
        territory_row_count=declared.get("territory_row_count"),
        publication_mode=declared.get("publication_mode"),
        comparison_content_version=declared.get("content_version"),
        live_reference=live,
        density_class_count=declared.get("density_class_count"),
        density_measure_count=declared.get("density_measure_count"),
        density_row_count=density_row_count,
        density_row_actual=int(density_rows_actual),
        density_group_actual=int(density_groups),
        density_typequ_count=density_typequ,
        littoral_status_count=declared.get("littoral_status_count"),
        littoral_measure_count=declared.get("littoral_measure_count"),
        littoral_row_count=declared.get("littoral_row_count"),
        littoral_row_actual=int(littoral_rows_actual),
        littoral_group_actual=int(littoral_groups))




def aedar_publication_resource_id():
    """The one storage-resource identity declared by the semantic grammar."""
    declarations = default_resource_grammar().semantic_by_id
    publication_ids = {
        declaration.get("publication_resource_id", resource_id)
        for resource_id, declaration in declarations.items()
        if declaration.get("kind") in AEDAR_CELLULE_AXES
    }
    if len(publication_ids) != 1:
        raise HTTPException(503, "AEDAR publication resource identity is unavailable")
    return next(iter(publication_ids))


def _aedar_summary_publication_marker(conn):
    """Read and validate the summary publication clocks once.

    Shared by the focal summary read and the whole-level cohort read so the
    clock predicate and the typed-absence classification cannot drift.
    """
    if _cellule_store_mode(conn):
        return _cellule_summary_marker(conn)
    publication = live_resource_publication(conn, aedar_publication_resource_id(), "aedar")
    reference_version = live_territory_reference_version(
        conn, expected_content_version=publication.reference_content_version)
    marker = conn.execute("""SELECT s.content_version,s.row_count,s.reference_content_version,
            s.aedar_source_content_version,a.content_version,a.reference_content_version,%s AS reference_version
        FROM table_publication s
        JOIN table_publication a ON a.table_name='aedar_territorial_aggregate'
        WHERE s.table_name='aedar_territory_summary'""", (reference_version,)).fetchone()
    if not marker:
        # The join hides which publication is absent. The shared territory
        # reference is request-wide; only the AEDAR summary's own absence is a
        # typed item outcome.
        summary = conn.execute("""SELECT content_version,row_count FROM table_publication
            WHERE table_name='aedar_territory_summary'""").fetchone()
        if not summary or not summary[0] or summary[1] < 1:
            publication_unavailable("aedar", "AEDAR territory summary publication is unavailable or stale")
        aedar = conn.execute(
            "SELECT content_version FROM table_publication WHERE table_name='aedar_territorial_aggregate'"
        ).fetchone()
        if not aedar or not aedar[0]:
            raise HTTPException(503, "AEDAR territory summary publication is unavailable or stale")
        raise HTTPException(503, "AEDAR territory summary publication is unavailable or stale")
    if not marker[0] or marker[1] < 1 or not marker[3]:
        publication_unavailable("aedar", "AEDAR territory summary publication is unavailable or stale")
    if (marker[2] != marker[6] or marker[4] != marker[3]
            or marker[5] != marker[6] or publication.reference_content_version != marker[2]):
        raise HTTPException(503, "AEDAR territory summary publication is unavailable or stale")
    return marker


def _aedar_aggregate_publication_marker(conn):
    """Read and validate the aggregate publication clocks once, for focal and cohort reads."""
    if _cellule_store_mode(conn):
        return _cellule_aggregate_marker(conn)
    publication = live_resource_publication(conn, aedar_publication_resource_id(), "aedar")
    reference_version = live_territory_reference_version(
        conn, expected_content_version=publication.reference_content_version)
    marker = conn.execute("""SELECT p.content_version,p.row_count,p.reference_content_version,
            %s AS reference_version FROM table_publication p
            WHERE p.table_name='aedar_territorial_aggregate'""", (reference_version,)).fetchone()
    if not marker:
        own = conn.execute("""SELECT content_version,row_count FROM table_publication
            WHERE table_name='aedar_territorial_aggregate'""").fetchone()
        if not own or not own[0] or own[1] < 1:
            publication_unavailable("aedar", "AEDAR territorial publication is unavailable or incompatible")
        raise HTTPException(503, "AEDAR territorial publication is unavailable or incompatible")
    if not marker[0] or marker[1] < 1:
        publication_unavailable("aedar", "AEDAR territorial publication is unavailable or incompatible")
    if marker[2] != marker[3] or publication.reference_content_version != marker[2]:
        raise HTTPException(503, "AEDAR territorial publication is unavailable or incompatible")
    return marker


def _aedar_territory_summary_snapshot(conn, territory_type, territory_ids, measures, *,
                                      preflight_only=False):
    """Read published registry-wide readings from one caller-owned RR snapshot.

    The summary has its own content clock (its canonical hash differs from the
    source-grain hash); compatibility is established by explicit source and
    reference clocks plus a complete, internally consistent publication marker.
    """
    requested = tuple(dict.fromkeys(measures))
    if not requested or not set(requested) <= set(AEDAR_AGGREGATE_READINGS):
        raise HTTPException(422, "Unknown AEDAR summary measure")
    ids = tuple(sorted(set(territory_ids)))
    if not ids:
        return {"content_version": None, "aedar_content_version": None,
                "reference_content_version": None, "records": {}}
    marker = _aedar_summary_publication_marker(conn)
    if preflight_only:
        return {"content_version": marker[0], "aedar_content_version": marker[3],
                "reference_content_version": marker[2]}
    registry_size = aedar_typequ_registry_size()
    if _cellule_store_mode(conn):
        rows = _cellule_summary_rows(conn, territory_type, ids, requested)
    else:
        rows = conn.execute("""SELECT territory_id,measure,value,status,n_typequ,n_addresses,n_observed,
            coverage_status,source_id,vintage_id,source_url,licence,attribution,reference_date,publication_date,
            (""" + _AEDAR_SUMMARY_VALID_SQL + """) AS valid
        FROM aedar_territory_summary WHERE territory_type=%s AND territory_id=ANY(%s::text[])
          AND measure=ANY(%s::text[]) ORDER BY territory_id,measure""",
        (registry_size, registry_size, territory_type, list(ids), list(requested))).fetchall()
    by_key = {(row[0], row[1]): row[2:] for row in rows}
    expected = {(territory_id, measure) for territory_id in ids for measure in requested}
    if len(by_key) != len(rows) or set(by_key) != expected:
        raise HTTPException(503, "AEDAR territory summary is incomplete for the requested projection")
    readings = {}
    for (territory_id, measure), row in by_key.items():
        if len(row) == 14:
            (value,status,n_typequ,n_addresses,n_observed,coverage,source,vintage,url,licence,
             attribution,reference_date,publication_date,valid) = row
        else:
            (value,status,n_typequ,n_addresses,n_observed,coverage,source,vintage,url,licence,
             attribution,reference_date,publication_date) = row[:13]
            valid = row[13] if len(row) > 13 else True
        if not valid:
            raise HTTPException(503, "AEDAR territory summary contains an invalid reading")
        readings[(territory_id, measure)] = {"value": value, "available": status == "available",
            "status": summary_status(status),
            "n_typequ": n_typequ, "n_addresses": n_addresses, "n_observed": n_observed,
            "coverage_status": coverage, "statistic": "direct", "source_id": source,
            "vintage_id": vintage, "source_url": url, "licence": licence,
            "attribution": attribution, "reference_date": reference_date,
            "publication_date": publication_date}
    provenance = {(v["source_id"],v["vintage_id"],v["source_url"],v["licence"],v["attribution"],
                   v["reference_date"],v["publication_date"]) for v in readings.values()}
    if len(provenance) != 1:
        raise HTTPException(503, "AEDAR territory summary provenance is inconsistent")
    return {"content_version": marker[0], "aedar_content_version": marker[3],
            "reference_content_version": marker[2], "records": readings}


def _aedar_territory_summary_resource_snapshot(conn, territory_type, territory_id,
                                               measures, fields, summary_fields, *,
                                               preflight_only=False):
    """Read a projected focal summary without acquiring TYPEQU detail facts."""
    requested = tuple(dict.fromkeys(AEDAR_AGGREGATE_READINGS if measures is None else measures))
    if not requested or not set(requested) <= set(AEDAR_AGGREGATE_READINGS):
        raise HTTPException(422, "Unknown AEDAR summary measure")
    selected_fields = normalize_field_selection(fields, set(summary_fields))
    territory = conn.execute(
        "SELECT 1 FROM territory_reference WHERE territory_type=%s AND territory_id=%s",
        (territory_type, territory_id)).fetchone()
    if not territory:
        raise HTTPException(404, "Unknown territory type/id")
    snapshot = _aedar_territory_summary_snapshot(
        conn, territory_type, [territory_id], requested, preflight_only=preflight_only)
    if preflight_only:
        return snapshot
    projected = set(summary_fields) if selected_fields is None else set(selected_fields)
    readings = []
    for measure in requested:
        record = snapshot["records"][(territory_id, measure)]
        values = {**record, "statistic": "direct"}
        readings.append({"measure": measure,
                         **{field: values[field] for field in summary_fields if field in projected}})
    return {"territory": {"territory_type": territory_type, "territory_id": territory_id},
            "summary_content_version": snapshot["content_version"],
            "aedar_content_version": snapshot["aedar_content_version"],
            "reference_content_version": snapshot["reference_content_version"],
            "result": readings}


def _aedar_summary_records(snapshot, measures, territory_ids):
    """Adapt validated summary readings to the fixed-comparison record shape."""
    return {measure: {territory_id: snapshot["records"][(territory_id, measure)]
                      for territory_id in territory_ids}
            for measure in measures}


def _aedar_summary_provenance(snapshot):
    reading = next(iter(snapshot["records"].values()))
    return tuple(reading[key] for key in ("source_id", "vintage_id", "source_url", "licence",
                                           "attribution", "reference_date", "publication_date"))

_AEDAR_COMPARISON_OPTIONAL_FIELDS = {
    "group_value", "value",
}
# Request-time rank fields of AEDAR comparisons (ADR-0039's 2026-11-04
# aggregate-ranks amendment, #914, and the 2026-11-10 per-cell amendment,
# #951). They are opt-in for every fixed and selected comparison; a fixed
# per-cell default projection therefore keeps its reference-only shape.
_AEDAR_AGGREGATE_RANK_FIELDS = {"rank", "rank_size", "rank_ties"}
_AEDAR_COMPARISON_MANDATORY_FIELDS = {
    "comparison_context", "group_id", "territory_type", "typequ", "typequ_label",
    "source_id", "vintage_id", "source_url", "licence", "attribution", "reference_date",
    "publication_date", "measure", "statistic", "group_n_addresses", "group_n_observed",
    "group_coverage_status", "n_addresses", "n_observed", "coverage_status", "status",
}

def _aedar_comparison_optional_fields(aggregate):
    return _AEDAR_COMPARISON_OPTIONAL_FIELDS | (_AEDAR_AGGREGATE_RANK_FIELDS if aggregate else set())

def _aedar_comparison_field_selection(fields):
    """Validate one comparison projection; rank fields are selectable in both shapes.

    The aggregate readings keep the rank fields in their default projection
    (#914), while a fixed per-cell default stays reference-only; that difference
    lives in `_aedar_comparison_optional_fields`, never in what is selectable.
    """
    return normalize_field_selection(
        fields, _AEDAR_COMPARISON_OPTIONAL_FIELDS | _AEDAR_AGGREGATE_RANK_FIELDS
        | _AEDAR_COMPARISON_MANDATORY_FIELDS)

def _aedar_requested_rank_fields(fields, aggregate):
    """The rank fields this comparison actually requests.

    The fixed per-cell default projection predates the rank fields, so `None`
    (the full default response) only carries them on the aggregate readings —
    the shape #914 established. Per-cell ranks are strictly opt-in, which keeps
    every unranked request byte-equivalent to its pre-#951 response.
    """
    selected = _aedar_comparison_field_selection(fields)
    if selected is None:
        return set(_AEDAR_AGGREGATE_RANK_FIELDS) if aggregate else set()
    return set(selected) & _AEDAR_AGGREGATE_RANK_FIELDS

_NONFINITE_SQL = """value IS NOT NULL AND value <> 'NaN'::float8
                   AND value <> 'Infinity'::float8 AND value <> '-Infinity'::float8"""

_AEDAR_RANK_SELECT = """SELECT
  CASE WHEN NOT focal_ranked THEN NULL
       ELSE (SELECT count(*) FROM eligible e
              WHERE CASE WHEN %s = 'high' THEN e.value > focal_value
                         ELSE e.value < focal_value END)::int + 1 END AS rank,
  CASE WHEN NOT focal_ranked THEN NULL ELSE rank_size END AS rank_size,
  CASE WHEN NOT focal_ranked THEN NULL
       ELSE (SELECT count(*) FROM eligible e WHERE e.value = focal_value)::int END AS rank_ties,
  n_invalid, n_provenance, n_members
FROM
  (SELECT
     EXISTS (SELECT 1 FROM eligible WHERE terminal_id = %s) AS focal_ranked,
     (SELECT value FROM eligible WHERE terminal_id = %s) AS focal_value,
     (SELECT count(*) FROM eligible)::int AS rank_size,
     (SELECT count(*) FROM members WHERE NOT valid)::int AS n_invalid,
     (SELECT count(DISTINCT provenance_key) FROM members)::int AS n_provenance,
     (SELECT count(*) FROM members)::int AS n_members) context
"""


def _aedar_peer_rank_sql(member_source_sql, member_params, focal_id, direction,
                         *, extra_ctes=""):
    """One shared SQL rank query returning exactly one row.

    `member_source_sql` is the storage-specific adapter producing canonical
    members; `extra_ctes` may prepend shared CTEs. The eligible population
    (`valid` + finite value) mirrors the producer finite-value rule and the
    summary validity law, which never turn a missing member into zero.
    `n_invalid` and `n_provenance` are computed set-wise in SQL over all
    members for the caller's 503 refusals; no member rows are returned.
    """
    sql = (
        "WITH " + (extra_ctes + ", " if extra_ctes else "") +
        "members AS (" + member_source_sql + "), "
        "eligible AS (SELECT terminal_id, value FROM members "
        "WHERE valid AND " + _NONFINITE_SQL + ") " +
        _AEDAR_RANK_SELECT
    )
    params = tuple(member_params) + (direction, focal_id, focal_id)
    return sql, params


def _aedar_fixed_peer_ids_cached(conn, territory_type, territory_id, context, snapshot_state):
    """Resolve the fixed context's peer group once per snapshot state."""
    key = (territory_type, territory_id, context)
    cache = snapshot_state.setdefault("aedar_fixed_peer_ids", {}) if snapshot_state is not None else None
    peer_ids = cache.get(key) if cache is not None else None
    if peer_ids is None:
        peer_ids = _aedar_fixed_peer_ids(conn, territory_type, territory_id, context)
        if cache is not None:
            cache[key] = peer_ids
    return peer_ids

# Per-cell member sources for the shared rank query: one canonical
# `members(terminal_id, value, valid, provenance_key)`. The storage-specific
# part is only extracting this reading's member values; eligibility (a finite
# published value, never zeroed) is applied in the shared rank query.
_AEDAR_CELL_MEMBER_LEGACY_SOURCE = """SELECT territory_id AS terminal_id,
       (measures->>%s)::double precision AS value, true AS valid, NULL::text AS provenance_key
  FROM aedar_territorial_aggregate
  WHERE territory_type=%s AND territory_id=ANY(%s::text[]) AND typequ=%s"""

# Bloc member source: resolve the requested reading's packed position ONCE
# (bound %s, 1-based from the version's packed_axis); read values[pos] /
# statuses[pos] per member directly -- no per-member `jsonb_array_elements` +
# `unnest` expansion of the whole packed axis. `valid` is the measured status;
# a non-finite/missing value is excluded in the shared rank query.
_AEDAR_CELL_MEMBER_STORE_SOURCE = """SELECT f.target_id AS terminal_id, f.values[%s] AS value,
       (f.statuses[%s] = 1) AS valid, NULL::text AS provenance_key
  FROM (SELECT * FROM cellule_bloc
         WHERE resource_id=%s AND content_version=%s AND target_type=%s
           AND target_id=ANY(%s::text[]) AND bloc_key=%s) f"""


def _cellule_packed_position(descriptor, measure):
    """1-based packed-axis index of `measure`, resolved once; None if absent."""
    axis = (descriptor or {}).get("packed_axis") or []
    for index, entry in enumerate(axis):
        if isinstance(entry, dict) and entry.get("measure") == measure:
            return index + 1
    return None

def _aedar_fixed_cell_rank(conn, territory_type, territory_id, typequ, measure, context,
                           facet, snapshot_state=None):
    """Request-time rank of one fixed per-cell reading over the context's peers.

    One set-wise read of the resolved peer population per comparison item (no
    per-peer round trips); the peer values come from the same published
    `aedar_territorial_aggregate` snapshot the reference and focal were read in.
    """
    if not facet.get("ranked"):
        return None, None, None
    peer_ids = _aedar_fixed_peer_ids_cached(conn, territory_type, territory_id, context,
                                            snapshot_state)
    direction = facet["direction"]
    if _cellule_store_mode(conn):
        descriptor = _cellule_descriptor(conn)
        if descriptor is None:
            return None, None, None
        # Bloc mode: resolve the requested reading's packed position ONCE from
        # the version's packed_axis, then read values[pos]/statuses[pos] per
        # member (no per-member axis expansion); shared rank query computes rank.
        position = _cellule_packed_position(descriptor, measure)
        if position is None:
            return None, None, None
        member_source = _AEDAR_CELL_MEMBER_STORE_SOURCE
        member_params = (position, position, aedar_publication_resource_id(),
                         descriptor["content_version"], territory_type, list(peer_ids),
                         f"typequ:{typequ}")
    else:
        member_source = _AEDAR_CELL_MEMBER_LEGACY_SOURCE
        member_params = (measure, territory_type, list(peer_ids), typequ)
    sql, params = _aedar_peer_rank_sql(member_source, member_params,
                                       territory_id, direction)
    row = conn.execute(sql, params).fetchone()
    if row is None:
        return None, None, None
    return row[0], row[1], row[2]


def _aedar_territorial_aggregate_snapshot(conn, territory_type, territory_id,
                                         typequ=None, fields=None, limit=50, offset=0,
                                         *, preflight_only=False):
    """Build the published AEDAR aggregate response in a caller-owned snapshot."""
    if typequ is not None and (not typequ or any(not item or len(item)>32 for item in typequ)):
        raise HTTPException(422, "typequ must contain non-empty source codes")
    optional_fields = {"measures." + key for key in AEDAR_MEASURE_KEYS}
    selected_fields = normalize_field_selection(fields, optional_fields)
    selected_measure_keys = ({field.removeprefix("measures.") for field in selected_fields
                              if field.startswith("measures.")} if selected_fields is not None else None)
    marker = _aedar_aggregate_publication_marker(conn)
    supported = conn.execute("SELECT 1 FROM territory_reference WHERE territory_type=%s AND territory_id=%s",
                             (territory_type,territory_id)).fetchone()
    if not supported:
        raise HTTPException(404,"Unknown territory type/id")
    if preflight_only:
        return {"content_version": marker[0], "reference_content_version": marker[2]}
    measure_projection = ("measures" if selected_measure_keys is None else
        "COALESCE((SELECT jsonb_object_agg(k, v) FROM jsonb_each(aedar_territorial_aggregate.measures) AS m(k,v) WHERE k = ANY(%s::text[])), '{}'::jsonb) AS measures")
    base_projection = """SELECT territory_id,territory_type,typequ,typequ_label,typequ_hierarchy_label,typequ_description,
              typequ_domain_code,typequ_domain_label,typequ_subdomain_code,typequ_subdomain_label,
              typequ_gamme,typequ_gamme_status,typequ_source_order,identity,
              n_addresses,n_observed,coverage_status,""" + measure_projection + """,source_id,vintage_id,source_url,licence,attribution,
              reference_date,publication_date
              FROM aedar_territorial_aggregate
              WHERE territory_type=%s AND territory_id=%s AND (%s::text[] IS NULL OR typequ=ANY(%s))
              ORDER BY typequ LIMIT %s OFFSET %s"""
    params = ((sorted(selected_measure_keys), territory_type,territory_id,typequ,typequ,limit,offset)
              if selected_measure_keys is not None else
              (territory_type,territory_id,typequ,typequ,limit,offset))
    if _cellule_store_mode(conn):
        names = ["territory_id", "territory_type", "typequ", "typequ_label",
                 "typequ_hierarchy_label", "typequ_description", "typequ_domain_code",
                 "typequ_domain_label", "typequ_subdomain_code",
                 "typequ_subdomain_label", "typequ_gamme", "typequ_gamme_status",
                 "typequ_source_order", "identity", "n_addresses", "n_observed",
                 "coverage_status", "measures", "source_id", "vintage_id",
                 "source_url", "licence", "attribution", "reference_date",
                 "publication_date"]
        rows = [dict(zip(names, row)) for row in _cellule_aggregate_rows(
            conn, territory_type, [territory_id], typequ, limit=limit, offset=offset)]
        if selected_measure_keys is not None:
            for row in rows:
                row["measures"] = {key: value for key, value in row["measures"].items()
                                   if key in selected_measure_keys}
    else:
        cursor = conn.execute(base_projection, params)
        names = [d.name for d in cursor.description]
        rows = [dict(zip(names,row)) for row in cursor.fetchall()]
    expected_measures = AEDAR_MEASURE_KEYS if selected_measure_keys is None else selected_measure_keys
    if any(set(row["measures"] or {}) != expected_measures for row in rows):
        raise HTTPException(503, "AEDAR measure publication is incomplete for the requested projection")
    required_typequ_metadata = ("typequ_hierarchy_label","typequ_description","typequ_domain_code","typequ_domain_label",
        "typequ_subdomain_code","typequ_subdomain_label","typequ_gamme_status","typequ_source_order")
    if any(any(row[key] is None for key in required_typequ_metadata) for row in rows):
        raise HTTPException(503,"AEDAR TYPEQU metadata publication is incomplete")
    return {"territory":{"territory_type":territory_type,"territory_id":territory_id},
      "content_version":marker[0],"reference_content_version":marker[2],"limit":limit,"offset":offset,
      "result":rows}


def _aedar_comparison_marker(conn):
    """Read and validate the reference-only AEDAR comparison publication marker."""
    if _cellule_store_mode(conn):
        return _cellule_comparison_marker(conn)
    publication = live_resource_publication(conn, aedar_publication_resource_id(), "aedar")
    reference_version = live_territory_reference_version(
        conn, expected_content_version=publication.reference_content_version)
    row = conn.execute("""SELECT p.content_version,p.source_snapshot_id,p.aedar_content_version,
              p.reference_content_version,p.input_content_version,p.input_identity,p.group_row_count,p.territory_row_count,
              p.publication_mode,
              (SELECT content_version FROM table_publication
                 WHERE table_name='aedar_territorial_aggregate'),%s AS reference_version
              ,p.density_summary_class_count,p.density_summary_measure_count,p.density_summary_row_count,
              (SELECT count(*) FROM aedar_density_class_summary s
                 WHERE s.comparison_content_version=p.content_version),
              (SELECT count(DISTINCT group_id) FROM aedar_density_class_summary s
                  WHERE s.comparison_content_version=p.content_version),
              p.density_summary_typequ_count
              ,p.littoral_summary_status_count,p.littoral_summary_measure_count,p.littoral_summary_row_count,
              (SELECT count(*) FROM aedar_littoral_summary s
                 WHERE s.comparison_content_version=p.content_version),
              (SELECT count(DISTINCT group_id) FROM aedar_littoral_summary s
                  WHERE s.comparison_content_version=p.content_version)
              FROM aedar_comparison_publication p
              WHERE p.singleton""", (reference_version,)).fetchone()
    if not row or not row[0]:
        publication_unavailable("aedar", "AEDAR comparison publication is unavailable or stale")
    marker = _AedarComparisonMarker(*row)
    if marker.comparison_content_version is None or marker.live_reference is None:
        raise HTTPException(503, "AEDAR comparison publication is unavailable or stale")
    if (marker.aedar_content_version != marker.comparison_content_version
            or marker.reference_content_version != marker.live_reference
            or publication.reference_content_version != marker.reference_content_version
            or not marker.group_row_count or marker.group_row_count < 1
            or marker.territory_row_count != 0
            or marker.publication_mode != "reference_only"
            or marker.source_snapshot_id != "2026-v1"
            or not marker.density_class_count or marker.density_class_count < 1
            or marker.density_measure_count != len(AEDAR_AGGREGATE_READINGS)
            or marker.density_row_count != marker.density_class_count * marker.density_measure_count
            or marker.density_row_actual != marker.density_row_count
            or marker.density_group_actual != marker.density_class_count
            or not marker.density_typequ_count or marker.density_typequ_count < 1):
        raise HTTPException(503, "AEDAR comparison publication is unavailable or stale")
    # Sibling littoral publication. A complete pre-extension generation has zero
    # littoral groups and zero sibling counters; a partial C/NC generation is
    # rejected with a named reason instead of borrowing a density/Bretagne group.
    lit_status = marker.littoral_status_count
    lit_measure = marker.littoral_measure_count
    lit_rows = marker.littoral_row_count
    if lit_rows == 0:
        if (lit_status != 0 or marker.littoral_row_actual != 0
                or marker.littoral_group_actual != 0):
            raise HTTPException(503, "AEDAR littoral publication is incomplete")
    elif (lit_status < 1 or lit_measure != len(AEDAR_AGGREGATE_READINGS) or
          lit_rows != lit_status * lit_measure or
          marker.littoral_row_actual != lit_rows or
          marker.littoral_group_actual != lit_status):
        raise HTTPException(503, "AEDAR littoral publication is incomplete")
    return marker


def _aedar_direct_reference(conn, measure, reference_type, group_id, typequ):
    """Read one direct published aggregate as a fixed reference (statistic direct)."""
    if _cellule_store_mode(conn):
        return _cellule_direct_reference(
            conn, measure, reference_type, group_id, typequ, statistic="direct")
    row = conn.execute("""SELECT (measures->>%s)::double precision AS value,n_addresses,n_observed,coverage_status
        FROM aedar_territorial_aggregate WHERE territory_type=%s AND territory_id=%s AND typequ=%s""",
        (measure,reference_type,group_id,typequ)).fetchone()
    if not row:
        return None
    return _CelluleComparisonRow(
        value=row[0], n_addresses=row[1], n_observed=row[2],
        coverage_status=row[3], statistic="direct",
        status="measured" if row[0] is not None else None)


# Structural guarantee of the territorial adapter: it reads one territory's own
# published rows, so the reading's statistic is direct by construction.
_AEDAR_TERRITORIAL_DIRECT_STATISTIC = "direct"
_AEDAR_TERRITORIAL_DIRECT_STATISTIC_TIE = 1


class _AEDARAggregateLawInputs(NamedTuple):
    """The one normalized law-input record emitted by both aggregate SQL adapters."""
    n_rows: int
    n_measured: int
    total: float | None
    v_min: float | None
    v_max: float | None
    na_min: int | None
    na_max: int | None
    observed_sum: int | None
    n_provenance: int
    n_uncovered: int
    n_bad_observed: int
    n_statistic: int
    statistic: str | None
    coverage: str | None
    n_coverage: int


# One definition of the aggregate law. Both storage modes expose the same
# canonical `p(target_id, measure, value, n_addresses, n_observed,
# coverage_status, source_id, vintage_id, source_url, licence, attribution,
# reference_date, publication_date)` and this one SELECT computes the law over
# it: row/measured counts, sum, min/max, evidence ranges, observed sum,
# provenance cardinality, uncovered and invalid-evidence counts. The sum stays
# in SQL in both modes, so float accumulation is never a client reimplementation.
_AEDAR_LAW_SELECT = """SELECT target_id,measure,
       count(*) AS n_rows,
       count(value) AS n_measured,
       sum(value) AS total,
       min(value) AS v_min,
       max(value) AS v_max,
       min(n_addresses) AS na_min,max(n_addresses) AS na_max,
       sum(n_observed)::bigint AS observed_sum,
       count(DISTINCT (source_id,vintage_id,source_url,licence,attribution,
                       reference_date,publication_date)) AS n_provenance,
       count(*) FILTER (WHERE coverage_status IS DISTINCT FROM 'covered') AS n_uncovered,
       count(*) FILTER (WHERE n_observed IS NULL OR n_observed < 0
                          OR n_observed > n_addresses) AS n_bad_observed,
       """ + str(_AEDAR_TERRITORIAL_DIRECT_STATISTIC_TIE) + """ AS n_statistic,
       '""" + _AEDAR_TERRITORIAL_DIRECT_STATISTIC + """' AS statistic,
       min(coverage_status) AS coverage,
       count(DISTINCT coverage_status) AS n_coverage
  FROM p
  GROUP BY target_id,measure"""


def _aedar_law_rows(conn, source_sql, params):
    """Run the one law over a mode's canonical source CTE."""
    return conn.execute("WITH p AS (" + source_sql + ") " + _AEDAR_LAW_SELECT,
                        params).fetchall()


_LEGACY_LAW_SOURCE = """SELECT territory_id AS target_id, %s::text AS measure,
       (measures->>%s)::double precision AS value,
       n_addresses,n_observed,coverage_status,
       source_id,vintage_id,source_url,licence,attribution,
       reference_date,publication_date
  FROM aedar_territorial_aggregate
  WHERE territory_type=%s AND territory_id=ANY(%s::text[])"""

_LEGACY_MULTI_LAW_SOURCE = """SELECT a.territory_id AS target_id,m.measure,
       (a.measures->>m.measure)::double precision AS value,
       a.n_addresses,a.n_observed,a.coverage_status,
       a.source_id,a.vintage_id,a.source_url,a.licence,a.attribution,
       a.reference_date,a.publication_date
  FROM aedar_territorial_aggregate a CROSS JOIN unnest(%s::text[]) AS m(measure)
  WHERE a.territory_type=%s AND a.territory_id=ANY(%s::text[])"""

_STORE_LAW_SOURCE = """SELECT f.target_id,ax.entry->>'measure' AS measure,e.value,
       f.n_addresses,f.n_observed,f.coverage_status,
       fs.source_id,fs.vintage_id,sv.url,sv.licence,sv.attribution,
       sv.reference_date,sv.publication_date
  FROM (SELECT * FROM cellule_bloc
         WHERE resource_id=%s AND content_version=%s AND target_type=%s
           AND target_id=ANY(%s::text[])) f
  JOIN cellule_resource_descriptor d ON d.resource_id=f.resource_id
    AND d.content_version=f.content_version
  JOIN LATERAL unnest(f.values, f.statuses)
    WITH ORDINALITY AS e(value, code, position) ON TRUE
  JOIN LATERAL jsonb_array_elements(d.packed_axis)
    WITH ORDINALITY AS ax(entry, position) ON ax.position = e.position
  JOIN cellule_bloc_source fs ON fs.resource_id=f.resource_id
    AND fs.content_version=f.content_version
    AND fs.target_type=f.target_type
    AND fs.target_id=f.target_id AND fs.bloc_key=f.bloc_key
  JOIN source_vintage sv ON sv.source_id=fs.source_id
    AND sv.vintage_id=fs.vintage_id
  WHERE ax.entry->>'measure'=ANY(%s::text[])"""


def _aedar_law_inputs(conn, territory_type, territory_ids, measures):
    """Law rows for one or several readings, from whichever store serves aedar."""
    ids = sorted(set(territory_ids))
    wanted = sorted(set(measures))
    if not ids:
        return []
    if _cellule_store_mode(conn):
        descriptor = _cellule_descriptor(conn)
        if descriptor is None:
            return []
        return _aedar_law_rows(
            conn, _STORE_LAW_SOURCE,
            ("aedar", descriptor["content_version"], territory_type, ids, wanted))
    if len(wanted) == 1:
        return _aedar_law_rows(
            conn, _LEGACY_LAW_SOURCE,
            (wanted[0], wanted[0], territory_type, ids))
    return _aedar_law_rows(conn, _LEGACY_MULTI_LAW_SOURCE,
                           (wanted, territory_type, ids))



def _aedar_aggregate_available(inputs, registry_size, underlying):
    """The fiche's compatibility law over one normalized law-input record.

    Applied once, over the single record type both adapters emit. Mirrors
    `carAccessMeans` (app/src/fiche/content/aedarAccessSection.ts) and
    CONTEXT.md « Moyennes d'accès en voiture AEDAR »: the reading is available
    only over the complete TYPEQU registry, with one shared source
    vintage/provenance across all rows, one uniform statistic, every row
    `covered`, an agreeing positive address population, valid observed counts
    (0 <= n_observed <= n_addresses; NULL counts as bad) and finite
    non-negative per-type values (<= 1 for share readings). Incomplete,
    uncovered or unknown evidence never becomes a partial sum or a fabricated
    zero — the reading is honestly unavailable.
    """
    return bool(
        inputs.n_rows == registry_size
        and inputs.n_provenance == 1
        and inputs.n_statistic == 1
        and inputs.n_uncovered == 0
        and inputs.na_min == inputs.na_max and inputs.na_max is not None and inputs.na_max > 0
        and inputs.n_bad_observed == 0
        and inputs.n_measured == registry_size
        and inputs.v_min is not None
        and isfinite(inputs.v_min) and isfinite(inputs.v_max)
        and inputs.v_min >= 0
        and (not underlying.endswith("_share") or inputs.v_max <= 1)
    )


def _aedar_aggregate_reading(inputs, registry_size, underlying):
    """Assemble one registry-wide aggregate reading's response fields.

    The territorial assembler used by direct reference aggregates, peer-rank
    populations and selected members/focals. Fixed density references consume
    the producer-published summary instead.
    """
    available = _aedar_aggregate_available(inputs, registry_size, underlying)
    return {
        "value": float(inputs.total) if available else None,
        "available": available,
        "n_addresses": inputs.na_max if inputs.na_min == inputs.na_max else None,
        "n_observed": inputs.observed_sum,
        "coverage_status": inputs.coverage if inputs.n_coverage == 1 else None,
        "statistic": inputs.statistic if inputs.n_statistic == 1 else None,
    }


def _aedar_aggregate_records(conn, territory_type, territory_ids, underlying, registry_size):
    """Territorial adapter: per-territory law inputs from the published store.

    A territory's reading is the sum over its complete published registry and
    is available only under the full compatibility law above; otherwise it
    stays unknown, never a partial value (ADR-0039's 2026-11-04 amendment,
    #914). All law inputs — including provenance uniformity and observed
    validity — are computed in SQL, once, for either storage mode.
    """
    rows = _aedar_law_inputs(conn, territory_type, territory_ids, [underlying])
    records = {}
    for territory_id, _measure, *law_inputs in rows:
        records[territory_id] = _aedar_aggregate_reading(
            _AEDARAggregateLawInputs(*law_inputs), registry_size, underlying)
    return records


def _aedar_multi_aggregate_records(conn, territory_type, territory_ids, measures, registry_size):
    """Set-wise territorial adapter for compatible readings in one request snapshot."""
    underlying_to_reading = {AEDAR_AGGREGATE_READINGS[measure]: measure for measure in measures}
    rows = _aedar_law_inputs(conn, territory_type, territory_ids,
                             list(underlying_to_reading))
    result = {measure: {} for measure in measures}
    for territory_id, underlying, *law_inputs in rows:
        measure = underlying_to_reading[underlying]
        result[measure][territory_id] = _aedar_aggregate_reading(
            _AEDARAggregateLawInputs(*law_inputs), registry_size, underlying)
    return result


def _aedar_focal_provenance(conn, territory_type, territory_id):
    """Shared source provenance of one territory's published aggregate rows."""
    if _cellule_store_mode(conn):
        return _cellule_focal_provenance(conn)
    row = conn.execute("""SELECT source_id,vintage_id,source_url,licence,attribution,
        reference_date,publication_date FROM aedar_territorial_aggregate
        WHERE territory_type=%s AND territory_id=%s LIMIT 1""",
        (territory_type, territory_id)).fetchone()
    if not row:
        raise HTTPException(404, "No published focal AEDAR value")
    return row


def _aedar_direct_aggregate(conn, underlying, reference_type, group_id, registry_size):
    """Registry-wide sum of a direct reference territory's published rows.

    A thin consumer of the territorial adapter: the assembled record already
    carries the direct statistic.
    """
    record = _aedar_aggregate_records(conn, reference_type, [group_id], underlying,
                                      registry_size).get(group_id)
    if record is None:
        raise HTTPException(404, "No published result for this fixed context")
    return record


def _aedar_density_class_summary_records(conn, group_id, measures, marker):
    """Read producer-published pooled class summaries from this RR snapshot."""
    requested = tuple(dict.fromkeys(measures))
    if not requested or not set(requested) <= set(AEDAR_AGGREGATE_READINGS):
        raise HTTPException(422, "Unknown AEDAR density summary measure")
    if _cellule_store_mode(conn):
        rows = _cellule_reference_summary_rows(conn, "density_class", group_id, requested)
    else:
        rows = conn.execute("""SELECT measure,value,status,n_typequ,n_addresses,n_observed,coverage_status,
            aedar_content_version,reference_content_version,input_content_version
        FROM aedar_density_class_summary
        WHERE comparison_content_version=%s AND group_id=%s AND measure=ANY(%s::text[])""",
        (marker[0], group_id, sorted(requested))).fetchall()
    if not rows:
        publication_unavailable("aedar", "AEDAR density-class summary is missing or incomplete")
    if len(rows) != len(requested) or len({row[0] for row in rows}) != len(requested):
        raise HTTPException(503, "AEDAR density-class summary is missing or incomplete")
    result = {}
    for (measure, value, status, n_typequ, n_addresses, n_observed, coverage_status,
         aedar_version, reference_version, input_version) in rows:
        if (measure not in requested or status not in ("available", "unavailable") or
                aedar_version != marker[2] or reference_version != marker[3] or input_version != marker[4]):
            raise HTTPException(503, "AEDAR density-class summary is malformed")
        available = status == "available"
        if (available and (value is None or not isfinite(value) or value < 0 or n_typequ != marker[16] or
                n_addresses is None or n_addresses <= 0 or n_observed is None or n_observed < 0 or
                n_observed > marker[16] * n_addresses or coverage_status != "covered")) or (
                not available and (value is not None or n_typequ is not None or
                    (n_addresses is not None and n_addresses < 0) or
                    (n_observed is not None and n_observed < 0))):
            raise HTTPException(503, "AEDAR density-class summary contains an invalid reading")
        result[measure] = {
            "value": value,
            "available": available,
            "n_typequ": n_typequ,
            "n_addresses": n_addresses,
            "n_observed": n_observed,
            "coverage_status": coverage_status,
            "statistic": "pooled",
        }
    return result


def _aedar_littoral_summary_records(conn, group_id, measures, marker):
    """Read producer-published pooled C/NC summaries from this RR snapshot.

    The littoral summary is a SIBLING publication of the density summary: same
    availability/support law, distinct relation and descriptor. It never reads
    or mutates the density counters and never re-aggregates TYPEQU facts.
    """
    requested = tuple(dict.fromkeys(measures))
    if not requested or not set(requested) <= set(AEDAR_AGGREGATE_READINGS):
        raise HTTPException(422, "Unknown AEDAR littoral summary measure")
    if group_id not in ("C", "NC"):
        raise HTTPException(422, "AEDAR littoral group must be C or NC")
    if _cellule_store_mode(conn):
        rows = _cellule_reference_summary_rows(conn, "littoral", group_id, requested)
    else:
        rows = conn.execute("""SELECT measure,value,status,n_typequ,n_addresses,n_observed,coverage_status,
            aedar_content_version,reference_content_version,input_content_version
        FROM aedar_littoral_summary
        WHERE comparison_content_version=%s AND group_id=%s AND measure=ANY(%s::text[])""",
        (marker[0], group_id, sorted(requested))).fetchall()
    if not rows:
        publication_unavailable("aedar", "AEDAR littoral summary is missing or incomplete")
    if len(rows) != len(requested) or len({row[0] for row in rows}) != len(requested):
        raise HTTPException(503, "AEDAR littoral summary is missing or incomplete")
    result = {}
    for (measure, value, status, n_typequ, n_addresses, n_observed, coverage_status,
         aedar_version, reference_version, input_version) in rows:
        if (measure not in requested or status not in ("available", "unavailable") or
                aedar_version != marker[2] or reference_version != marker[3] or input_version != marker[4]):
            raise HTTPException(503, "AEDAR littoral summary is malformed")
        available = status == "available"
        if (available and (value is None or not isfinite(value) or value < 0 or n_typequ != marker[16] or
                n_addresses is None or n_addresses <= 0 or n_observed is None or n_observed < 0 or
                n_observed > marker[16] * n_addresses or coverage_status != "covered")) or (
                not available and (value is not None or n_typequ is not None or
                    (n_addresses is not None and n_addresses < 0) or
                    (n_observed is not None and n_observed < 0))):
            raise HTTPException(503, "AEDAR littoral summary contains an invalid reading")
        result[measure] = {
            "value": value,
            "available": available,
            "n_typequ": n_typequ,
            "n_addresses": n_addresses,
            "n_observed": n_observed,
            "coverage_status": coverage_status,
            "statistic": "pooled",
        }
    return result


def _aedar_fixed_littoral_code(conn, territory_type, territory_id):
    """The published same-status classification of a commune, fail-closed."""
    level_error = aedar_fixed_context_level_error("littoral", territory_type)
    if level_error:
        raise HTTPException(422, level_error)
    row = conn.execute(
        "SELECT littoral_code FROM territory_reference WHERE territory_type=%s AND territory_id=%s",
        (territory_type, territory_id)).fetchone()
    if not row or row[0] not in ("C", "NC"):
        raise HTTPException(503, "Published littoral classification is unavailable for this commune")
    return row[0]


def _aedar_fixed_peer_ids(conn, territory_type, territory_id, context):
    """Resolved peer group of a declared fixed context (ADR-0021 scopes).

    The ambient comparison group behind a request-time aggregate rank: the
    communes of the focal EPCI, all Breton communes, the density class, or the
    same-level territories — resolved from the published territory reference
    in the same committed snapshot.
    """
    focal = conn.execute(
        "SELECT epci_id,density_class_code FROM territory_reference WHERE territory_type=%s AND territory_id=%s",
        (territory_type, territory_id)).fetchone()
    if not focal:
        raise HTTPException(404, "Unknown territory type/id")
    level_error = aedar_fixed_context_level_error(context, territory_type)
    if level_error:
        raise HTTPException(422, level_error)
    if context == "density_class":
        rows = conn.execute(
            "SELECT territory_id FROM territory_reference WHERE territory_type='commune' AND density_class_code=%s",
            (focal[1],)).fetchall()
    elif context == "littoral":
        code = _aedar_fixed_littoral_code(conn, territory_type, territory_id)
        rows = conn.execute(
            "SELECT territory_id FROM territory_reference WHERE territory_type='commune' AND littoral_code=%s",
            (code,)).fetchall()
    elif context == "same_level":
        rows = conn.execute("SELECT territory_id FROM territory_reference WHERE territory_type=%s",
                            (territory_type,)).fetchall()
    elif context == "epci":
        if not focal[0]:
            raise HTTPException(503, "Published AEDAR reference identity is unavailable")
        rows = conn.execute(
            "SELECT territory_id FROM territory_reference WHERE territory_type='commune' AND epci_id=%s",
            (focal[0],)).fetchall()
    elif context == "bretagne":
        rows = conn.execute(
            "SELECT territory_id FROM territory_reference WHERE territory_type='commune'").fetchall()
    ids = sorted({row[0] for row in rows})
    if territory_id not in ids:
        ids = sorted([*ids, territory_id])
    return ids


def _aedar_prepare_fixed_aggregate_batch(conn, territory_type, territory_id, context, batch, marker):
    """Prepare compatible aggregate readings once inside the owning RR snapshot."""
    measures = list(dict.fromkeys(batch["measures"]))
    group_type = None
    group_id = None
    focal = conn.execute("""SELECT t.epci_id,r.territory_id
        FROM territory_reference t CROSS JOIN territory_reference r
        WHERE t.territory_type=%s AND t.territory_id=%s AND r.territory_type='region'""",
        (territory_type,territory_id)).fetchone()
    if not focal:
        raise HTTPException(404, "Unknown territory type/id")
    level_error = aedar_fixed_context_level_error(context, territory_type)
    if level_error:
        raise HTTPException(422, level_error)
    if context == "density_class":
        from api.snapshot_reads import _comparison_cohort
        _, _, scope = _comparison_cohort(conn, territory_type, territory_id, None)
        if not scope or scope.get("kind") != "density_class":
            raise HTTPException(422, "Density reference is available for commune scopes only")
        group_type, group_id = "commune", scope["density_class_code"]
        groups = _aedar_density_class_summary_records(conn, group_id, measures, marker)
    elif context == "littoral":
        group_type, group_id = "commune", _aedar_fixed_littoral_code(conn, territory_type, territory_id)
        groups = _aedar_littoral_summary_records(conn, group_id, measures, marker)
    elif context == "same_level":
        group_type, group_id = "region", focal[1]
    elif context in ("epci", "bretagne"):
        group_type = "epci" if context == "epci" else "region"
        group_id = focal[0] if context == "epci" else focal[1]
        if not group_id:
            raise HTTPException(503, "Published AEDAR reference identity is unavailable")

    rank_measures = set(batch.get("rank_measures", ()))
    peer_ids = (batch.get("peer_ids") or [territory_id]) if rank_measures else [territory_id]
    rank_peer_ids = sorted(set(peer_ids) | {territory_id})
    # Focal reading + provenance only; the full peer population is NOT read
    # into Python (member validation for rank is set-wise in SQL).
    summary = _aedar_territory_summary_snapshot(conn, territory_type, [territory_id], measures)
    territorial = _aedar_summary_records(summary, measures, [territory_id])
    if context not in ("density_class", "littoral"):
        group_snapshot = _aedar_territory_summary_snapshot(conn, group_type, [group_id], measures)
        if group_snapshot["content_version"] != summary["content_version"]:
            raise HTTPException(503, "AEDAR territory summary publication changed within the read snapshot")
        group_records = _aedar_summary_records(group_snapshot, measures, [group_id])
        groups = {measure: records.get(group_id) for measure, records in group_records.items()}
    provenance = _aedar_summary_provenance(summary)
    return {"group_id": group_id, "group_type": group_type,
            "groups": groups, "territorial": territorial, "provenance": provenance,
            "rank_peer_ids": rank_peer_ids,
            "rank_measures": rank_measures,
            "summary_content_version": summary["content_version"]}


def _aedar_comparison_snapshot(conn, territory_type, territory_id, context,
                               typequ, measure, fields=None, measure_facets=None, *,
                               preflight_only=False, snapshot_state=None):
    """Build one fixed AEDAR result inside a caller-owned snapshot."""
    aggregate = measure in AEDAR_AGGREGATE_READINGS
    if not aggregate and measure not in AEDAR_MEASURE_KEYS:
        raise HTTPException(422, "Unknown AEDAR measure")
    if aggregate and typequ:
        raise HTTPException(422, "Aggregate readings are registry-wide and take no typequ coordinate")
    if not aggregate and not typequ:
        raise HTTPException(422, "AEDAR per-cell comparison requires one TYPEQU coordinate")
    selected_fields = _aedar_comparison_field_selection(fields)
    optional_fields = _aedar_comparison_optional_fields(aggregate)
    selected = set(optional_fields) if selected_fields is None else set(selected_fields)
    # The rank fields are opt-in per shape: the aggregate default projection
    # carries them (#914), the per-cell one never does.
    wants_rank = bool(_AEDAR_AGGREGATE_RANK_FIELDS & selected)
    facet = (measure_facets or {}).get(measure)
    # The facet declaration is mandatory whenever this request consults it:
    # every aggregate reading (which also requires a ranked facet), and a
    # per-cell reading only when it asks for a rank. An unranked per-cell facet
    # is not an error - it serves null ranks.
    if (aggregate or wants_rank) and (facet is None or (aggregate and not facet.get("ranked"))):
        raise HTTPException(503, "AEDAR comparison facet declaration is incomplete for the requested measures")
    marker = _aedar_comparison_marker(conn)
    territory = conn.execute("SELECT 1 FROM territory_reference WHERE territory_type=%s AND territory_id=%s",
                             (territory_type, territory_id)).fetchone()
    if not territory:
        raise HTTPException(404, "Unknown territory type/id")
    level_error = aedar_fixed_context_level_error(context, territory_type)
    if level_error:
        raise HTTPException(422, level_error)
    if preflight_only:
        return {"content_version": marker[0], "reference_content_version": marker[3]}
    if aggregate:
        return _aedar_fixed_aggregate_snapshot(conn, territory_type, territory_id, context,
                                               measure, facet, selected, marker, snapshot_state=snapshot_state)
    focal = conn.execute("""SELECT t.epci_id,r.territory_id
        FROM territory_reference t CROSS JOIN territory_reference r
        WHERE t.territory_type=%s AND t.territory_id=%s AND r.territory_type='region'""",
        (territory_type,territory_id)).fetchone()
    if not focal:
        raise HTTPException(404, "Unknown territory type/id")
    if context == "density_class":
        from api.snapshot_reads import _comparison_cohort
        _, _, scope = _comparison_cohort(conn, territory_type, territory_id, None)
        if not scope or scope.get("kind") != "density_class":
            raise HTTPException(422, "Density reference is available for commune scopes only")
        group_id, reference_type = scope["density_class_code"], "commune"
        if _cellule_store_mode(conn):
            group_row = _cellule_direct_reference(
                conn, measure, "density_class", group_id, typequ)
        else:
            group_row = conn.execute("""SELECT value,n_addresses,n_observed,coverage_status,statistic
                FROM aedar_comparison_group WHERE comparison_context='density_class' AND group_id=%s
                  AND territory_type='commune' AND typequ=%s AND measure=%s""",
                (group_id,typequ,measure)).fetchone()
            if group_row is not None:
                group_row = _legacy_comparison_row(group_row)
    elif context == "littoral":
        group_id = _aedar_fixed_littoral_code(conn, territory_type, territory_id)
        reference_type = "commune"
        if _cellule_store_mode(conn):
            group_row = _cellule_direct_reference(
                conn, measure, "littoral", group_id, typequ)
        else:
            group_row = conn.execute("""SELECT value,n_addresses,n_observed,coverage_status,statistic
                FROM aedar_comparison_group WHERE comparison_context='littoral' AND group_id=%s
                  AND territory_type='commune' AND typequ=%s AND measure=%s""",
                (group_id,typequ,measure)).fetchone()
            if group_row is not None:
                group_row = _legacy_comparison_row(group_row)
    elif context == "same_level":
        # The published EPCI/departement same-level median summaries are retired
        # (#768/#859): the reference is the Region's own direct published AEDAR
        # aggregate ("Moyenne de Bretagne"), as commune Bretagne references already do.
        reference_type, group_id = "region", focal[1]
        group_row = _aedar_direct_reference(conn, measure, reference_type, group_id, typequ)
    elif context in ("epci", "bretagne"):
        reference_type = "epci" if context == "epci" else "region"
        group_id = focal[0] if context == "epci" else focal[1]
        if not group_id:
            raise HTTPException(503, "Published AEDAR reference identity is unavailable")
        group_row = _aedar_direct_reference(conn, measure, reference_type, group_id, typequ)
    else:
        raise HTTPException(422, "AEDAR comparison context is not declared")
    if not group_row:
        raise HTTPException(404, "No published result for this fixed context")
    if _cellule_store_mode(conn):
        focal_row = _cellule_focal_row(
            conn, territory_type, territory_id, typequ, measure)
    else:
        focal_row = conn.execute("""SELECT a.typequ_label,a.source_id,a.vintage_id,a.source_url,a.licence,
            a.attribution,a.reference_date,a.publication_date,(a.measures->>%s)::double precision AS value,a.n_addresses,
            a.n_observed,a.coverage_status FROM aedar_territorial_aggregate a
            WHERE a.territory_type=%s AND a.territory_id=%s AND a.typequ=%s""",
            (measure,territory_type,territory_id,typequ)).fetchone()
    if not focal_row:
        raise HTTPException(404, "No published focal AEDAR value")
    result = {
        "comparison_context": context,
        "group_id": group_id,
        "territory_type": reference_type,
        "typequ": typequ,
        "typequ_label": focal_row[0],
        "source_id": focal_row[1],
        "vintage_id": focal_row[2],
        "source_url": focal_row[3],
        "licence": focal_row[4],
        "attribution": focal_row[5],
        "reference_date": focal_row[6],
        "publication_date": focal_row[7],
        "measure": measure,
        "statistic": group_row.statistic,
        "group_value": group_row.value,
        "group_n_addresses": group_row.n_addresses,
        "group_n_observed": group_row.n_observed,
        "group_coverage_status": group_row.coverage_status,
        "value": focal_row[8],
        "status": "measured" if focal_row[8] is not None else "not_available",
        "n_addresses": focal_row[9],
        "n_observed": focal_row[10],
        "coverage_status": focal_row[11],
    }
    if wants_rank:
        rank, rank_size, rank_ties = _aedar_fixed_cell_rank(
            conn, territory_type, territory_id, typequ, measure, context, facet,
            snapshot_state=snapshot_state)
        result.update({"rank": rank, "rank_size": rank_size, "rank_ties": rank_ties})
        for key in _AEDAR_AGGREGATE_RANK_FIELDS - selected:
            result.pop(key, None)
    for key in optional_fields-selected:
        result.pop(key,None)
    return {"territory":{"territory_type":territory_type,"territory_id":territory_id},
      "content_version":marker[0],"source_snapshot_id":marker[1],
      "aedar_content_version":marker[2],"reference_content_version":marker[3],
      "input_content_version":marker[4],"input_identity":marker[5],"result":result}



# Summary member sources for the shared rank query. `valid` is the SQL summary
# validity law (`_AEDAR_SUMMARY_VALID_SQL`); `provenance_key` carries the seven
# provenance fields so `n_provenance == 1` is checked set-wise. Registry size is bound.
_AEDAR_SUMMARY_VALID_SQL = """status IN ('available','unavailable')
       AND NOT (status = 'available' AND (value IS NULL
             OR value = 'NaN'::float8 OR value = 'Infinity'::float8 OR value = '-Infinity'::float8
             OR n_typequ IS NULL OR n_typequ <> %s
             OR n_addresses IS NULL OR n_addresses <= 0
             OR n_observed IS NULL OR n_observed < 0
             OR n_observed::numeric > %s::numeric * n_addresses::numeric
             OR coverage_status IS DISTINCT FROM 'covered'))
       AND NOT (status = 'unavailable' AND (value IS NOT NULL OR n_typequ IS NOT NULL
             OR (n_addresses IS NOT NULL AND n_addresses < 0)
             OR (n_observed IS NOT NULL AND n_observed < 0)))"""

_AEDAR_SUMMARY_PROVENANCE_KEY_SQL = """md5(
       coalesce(source_id,'') || E'\x1f' || coalesce(vintage_id,'') || E'\x1f' ||
       coalesce(source_url,'') || E'\x1f' || coalesce(licence,'') || E'\x1f' ||
       coalesce(attribution,'') || E'\x1f' || coalesce(reference_date::text,'') || E'\x1f' ||
       coalesce(publication_date::text,''))"""

_AEDAR_SUMMARY_MEMBER_LEGACY_SOURCE = """SELECT s.territory_id AS terminal_id, s.value AS value,
       (""" + _AEDAR_SUMMARY_VALID_SQL + """) AS valid,
       """ + _AEDAR_SUMMARY_PROVENANCE_KEY_SQL + """ AS provenance_key
  FROM aedar_territory_summary s
  WHERE s.territory_type=%s AND s.territory_id=ANY(%s::text[]) AND s.measure=%s"""

# Cellule summary member source: same canonical shape, read from the packed
# summary Bloc (one requested reading's position), provenance per stored Bloc.
# Bloc summary member source: resolve the reading's packed position ONCE
# (bound %s, 1-based); read values[pos] / statuses[pos] per member directly --
# no per-member `jsonb_array_elements` + `unnest` expansion. Validity is the
# SQL summary validity law (`_AEDAR_SUMMARY_VALID_SQL`, measured/unavailable).
_AEDAR_SUMMARY_MEMBER_STORE_SOURCE = """SELECT terminal_id, value,
       (""" + _AEDAR_SUMMARY_VALID_SQL + """) AS valid, provenance_key
  FROM (
    SELECT f.target_id AS terminal_id,
           CASE WHEN cellule_statut_nom(f.statuses[pos]) = 'measured' THEN f.values[pos]
                ELSE NULL::float8 END AS value,
           CASE WHEN cellule_statut_nom(f.statuses[pos]) = 'measured' THEN 'available'
                ELSE 'unavailable' END AS status,
           CASE WHEN cellule_statut_nom(f.statuses[pos]) = 'measured' THEN f.n_typequ
                ELSE NULL END AS n_typequ,
           f.n_addresses, f.n_observed, f.coverage_status,
           md5(coalesce(fs.source_id,'') || E'\x1f' || coalesce(fs.vintage_id,'') || E'\x1f' ||
               coalesce(sv.url,'') || E'\x1f' || coalesce(sv.licence,'') || E'\x1f' ||
               coalesce(sv.attribution,'') || E'\x1f' || coalesce(sv.reference_date::text,'') || E'\x1f' ||
               coalesce(sv.publication_date::text,'')) AS provenance_key
      FROM (SELECT * FROM cellule_bloc
             WHERE resource_id=%s AND content_version=%s AND target_type=%s
               AND target_id=ANY(%s::text[]) AND bloc_key=%s) f
      CROSS JOIN LATERAL (SELECT %s::int AS pos) pos
      LEFT JOIN cellule_bloc_source fs ON fs.resource_id=f.resource_id
        AND fs.content_version=f.content_version AND fs.target_type=f.target_type
        AND fs.target_id=f.target_id AND fs.bloc_key=f.bloc_key
      LEFT JOIN source_vintage sv ON sv.source_id=fs.source_id AND sv.vintage_id=fs.vintage_id
  ) remapped"""


def _aedar_summary_peer_rank(conn, territory_type, member_ids, measure, focal_id,
                             direction, *, summary_version=None):
    """Shared SQL rank over a summary peer group (one row back).

    One canonical member source per storage mode; one shared rank law; no
    member rows returned. Invalid readings and inconsistent provenance are
    checked set-wise in SQL.
    """
    registry_size = aedar_typequ_registry_size()
    ids = list(member_ids)
    if summary_version is None and _cellule_store_mode(conn):
        summary_version = _cellule_summary_version(_cellule_descriptor(conn))
    if summary_version is not None:
        member_source = _AEDAR_SUMMARY_MEMBER_STORE_SOURCE
        # resolve the reading's packed position ONCE from the summary version's
        # packed_axis; read values[pos]/statuses[pos] per member.
        descriptor = _cellule_descriptor(conn, summary_version)
        position = _cellule_packed_position(descriptor, measure)
        # resource_id param + bloc_key filter (key from descriptor/stored blocs);
        # value/n_typequ remapped by the source like _cellule_summary_rows.
        bloc_key = _cellule_summary_bloc_key(conn, descriptor, summary_version, territory_type, ids)
        if bloc_key is None:
            return None, None, None
        member_params = (registry_size, registry_size,
                         aedar_publication_resource_id(),
                         summary_version, territory_type, ids, bloc_key, position)
    else:
        member_source = _AEDAR_SUMMARY_MEMBER_LEGACY_SOURCE
        member_params = (registry_size, registry_size, territory_type, ids, measure)
    sql, params = _aedar_peer_rank_sql(member_source, member_params, focal_id, direction)
    row = conn.execute(sql, params).fetchone()
    if row is None:
        return None, None, None
    rank, rank_size, rank_ties, n_invalid, n_provenance, n_members = row
    # Main's order: incomplete -> invalid -> provenance.
    if n_members != len(ids):
        raise HTTPException(503, "AEDAR territory summary is incomplete for the requested projection")
    if n_invalid:
        raise HTTPException(503, "AEDAR territory summary contains an invalid reading")
    if n_provenance != 1:
        raise HTTPException(503, "AEDAR territory summary provenance is inconsistent")
    return rank, rank_size, rank_ties


def _aedar_fixed_aggregate_snapshot(conn, territory_type, territory_id, context,
                                    measure, facet, selected, marker, *, snapshot_state=None):
    """One fixed-context registry-wide aggregate reading with its request-time rank.

    The group statistic keeps the declared context semantics unchanged (the
    direct EPCI/Bretagne/Région aggregate, or the producer-published pooled
    density summary); the focal's direction-aware rank, group size
    and tie count are computed per request over the context's resolved peer
    group from the published territory summaries in the same committed snapshot — no
    peer/rank rows are published (#810 stance intact; ADR-0039's 2026-11-04
    amendment, #914). Both the reference and the peer/focal readings flow
    through producer-owned summary projections. Density references read final
    pooled summaries from the atomic comparison publication; requests never
    aggregate the typed density artifact.
    """
    underlying = AEDAR_AGGREGATE_READINGS[measure]
    key = (territory_type, territory_id, context)
    batch = (snapshot_state or {}).get("aedar_fixed_aggregates", {}).get(key)
    prepared = None
    if batch and len(batch["measures"]) > 1:
        prepared = batch.get("prepared")
        if prepared is None:
            prepared = _aedar_prepare_fixed_aggregate_batch(conn, territory_type, territory_id, context, batch, marker)
            batch["prepared"] = prepared
    wants_rank = bool(_AEDAR_AGGREGATE_RANK_FIELDS & selected)
    if prepared:
        group_id, reference_type = prepared["group_id"], prepared["group_type"]
        group = prepared["groups"].get(measure)
        focal_record = prepared["territorial"].get(measure, {}).get(territory_id)
        provenance = prepared["provenance"]
        summary_content_version = prepared["summary_content_version"]
        if group is None:
            raise HTTPException(404, "No published result for this fixed context")
    else:
        summary_content_version = None
        focal = conn.execute("""SELECT t.epci_id,r.territory_id
            FROM territory_reference t CROSS JOIN territory_reference r
            WHERE t.territory_type=%s AND t.territory_id=%s AND r.territory_type='region'""",
            (territory_type,territory_id)).fetchone()
        if not focal:
            raise HTTPException(404, "Unknown territory type/id")
        level_error = aedar_fixed_context_level_error(context, territory_type)
        if level_error:
            raise HTTPException(422, level_error)
        if context == "density_class":
            from api.snapshot_reads import _comparison_cohort
            _, _, scope = _comparison_cohort(conn, territory_type, territory_id, None)
            if not scope or scope.get("kind") != "density_class":
                raise HTTPException(422, "Density reference is available for commune scopes only")
            group_id, reference_type = scope["density_class_code"], "commune"
            group = _aedar_density_class_summary_records(conn, group_id, [measure], marker).get(measure)
        elif context == "littoral":
            group_id, reference_type = _aedar_fixed_littoral_code(conn, territory_type, territory_id), "commune"
            group = _aedar_littoral_summary_records(conn, group_id, [measure], marker).get(measure)
        elif context == "same_level":
            reference_type, group_id = "region", focal[1]
            group_snapshot = _aedar_territory_summary_snapshot(conn, reference_type, [group_id], [measure])
            summary_content_version = group_snapshot["content_version"]
            group = group_snapshot["records"][(group_id, measure)]
        elif context in ("epci", "bretagne"):
            reference_type = "epci" if context == "epci" else "region"
            group_id = focal[0] if context == "epci" else focal[1]
            if not group_id:
                raise HTTPException(503, "Published AEDAR reference identity is unavailable")
            group_snapshot = _aedar_territory_summary_snapshot(conn, reference_type, [group_id], [measure])
            summary_content_version = group_snapshot["content_version"]
            group = group_snapshot["records"][(group_id, measure)]
        else:
            raise HTTPException(422, "AEDAR comparison context is not declared")
        peer_ids = (_aedar_fixed_peer_ids(conn, territory_type, territory_id, context)
                    if wants_rank else [territory_id])
        # Focal reading + provenance only: the full member population is NOT
        # read into Python; member validation/completeness/provenance for rank
        # happen once, set-wise in SQL, inside `_aedar_summary_peer_rank`.
        summary = _aedar_territory_summary_snapshot(conn, territory_type, [territory_id], [measure])
        if summary_content_version is not None and summary_content_version != summary["content_version"]:
            raise HTTPException(503, "AEDAR territory summary publication changed within the read snapshot")
        summary_content_version = summary["content_version"]
        focal_record = summary["records"].get((territory_id, measure))
        provenance = _aedar_summary_provenance(summary)
    if focal_record is None:
        raise HTTPException(404, "No published focal AEDAR value")
    direction = facet["direction"]
    focal_value = focal_record["value"]
    rank = rank_size = rank_ties = None
    if wants_rank and focal_value is not None:
        # Peers whose rows do not satisfy the compatibility law are honestly
        # unavailable: they are ineligible for the rank (never zeroed or
        # ranked), and rank_size reflects the eligible population; ties share
        # the focal's rank.
        # Shared SQL rank law over the resolved peer population; the member
        # values are read set-wise in SQL, one row back. Peers not satisfying
        # the compatibility law are ineligible (never zeroed or ranked).
        rank, rank_size, rank_ties = _aedar_summary_peer_rank(
            conn, territory_type,
            (prepared.get("rank_peer_ids") if prepared else sorted(set(peer_ids) | {territory_id})),
            measure, territory_id, direction)
    result = {
        "comparison_context": context,
        "group_id": group_id,
        "territory_type": reference_type,
        "typequ": None,
        "typequ_label": None,
        "source_id": provenance[0],
        "vintage_id": provenance[1],
        "source_url": provenance[2],
        "licence": provenance[3],
        "attribution": provenance[4],
        "reference_date": provenance[5],
        "publication_date": provenance[6],
        "measure": measure,
        "statistic": group["statistic"],
        "group_value": group["value"],
        "group_n_addresses": group["n_addresses"],
        "group_n_observed": group["n_observed"],
        "group_coverage_status": group["coverage_status"],
        "value": focal_value,
        "status": "measured" if focal_value is not None else "not_available",
        "n_addresses": focal_record["n_addresses"],
        "n_observed": focal_record["n_observed"],
        "coverage_status": focal_record["coverage_status"],
        "rank": rank,
        "rank_size": rank_size,
        "rank_ties": rank_ties,
    }
    for key in _aedar_comparison_optional_fields(True)-selected:
        result.pop(key,None)
    return {"territory":{"territory_type":territory_type,"territory_id":territory_id},
      "content_version":marker[0],"source_snapshot_id":marker[1],
      "aedar_content_version":marker[2],"reference_content_version":marker[3],
      "input_content_version":marker[4],"input_identity":marker[5],
      "summary_content_version":summary_content_version,"result":result}


_AEDAR_SELECTED_OPTIONAL_FIELDS = {"group_value", "value", "rank", "rank_size", "rank_ties"}
_AEDAR_SELECTED_MANDATORY_FIELDS = {
    "comparison_context", "group_id", "territory_type", "typequ", "typequ_label",
    "source_id", "vintage_id", "source_url", "licence", "attribution", "reference_date",
    "publication_date", "measure", "statistic", "direction", "comparison_facet",
    "group_n_addresses", "group_n_observed", "group_coverage_status",
    "n_addresses", "n_observed", "coverage_status", "status",
}


def _aedar_selected_field_selection(fields):
    return normalize_field_selection(
        fields, _AEDAR_SELECTED_OPTIONAL_FIELDS | _AEDAR_SELECTED_MANDATORY_FIELDS)


def _aedar_selected_members(conn, territory_type, members):
    """Resolve same-level typed members; fail closed naming any failed member."""
    members = tuple(members)
    if not members:
        raise HTTPException(422, "AEDAR selected comparison requires at least one member")
    if len({(level, code) for level, code in members}) != len(members):
        raise HTTPException(422, "selected comparison members must be unique")
    by_id = {row[0]: row[1] for row in conn.execute(
        "SELECT territory_id,territory_type FROM territory_reference WHERE territory_id=ANY(%s::text[])",
        ([code for _, code in members],)).fetchall()}
    resolved = []
    for level, code in members:
        if code not in by_id:
            raise HTTPException(404, f"Unknown selected comparison member {level}/{code}")
        if by_id[code] != level:
            raise HTTPException(422, f"Selected comparison member type does not match {level}/{code}")
        if level != territory_type:
            raise HTTPException(422, f"Selected comparison member {level}/{code} is not same-level as the focal territory")
        resolved.append((level, code))
    return tuple(resolved)


def _aedar_selected_comparison_snapshot(conn, territory_type, territory_id, members,
                                          typequ, measures, fields=None, measure_facets=None,
                                          *, preflight_only=False, snapshot_state=None):
    """Build one request-time AEDAR selected comparison in a caller-owned snapshot.

    The group statistic is the address-weighted mean of the members' published
    aggregate values (weights = published n_addresses) - exactly the pooled
    address aggregate of the selection - computed per request from one
    committed snapshot, for scalar readings and per-cell curve readings alike.
    The focal receives a direction-aware rank and the group size only when it
    is itself a member; no peer/rank rows are published (#810 stance intact).
    The registry-wide aggregate readings (#914) reuse the same pooled semantics
    over each member's sum over the complete TYPEQU registry.
    """
    if not measures:
        raise HTTPException(422, "AEDAR selected comparison requires measure coordinates")
    if not set(measures) <= AEDAR_MEASURE_KEYS | set(AEDAR_AGGREGATE_READINGS):
        raise HTTPException(422, "Coordinate measure is not declared for AEDAR")
    aggregate = set(measures) <= set(AEDAR_AGGREGATE_READINGS)
    if aggregate and typequ:
        raise HTTPException(422, "Aggregate readings are registry-wide and take no typequ coordinate")
    if not aggregate:
        if not typequ:
            raise HTTPException(422, "AEDAR selected comparison requires typequ and measure coordinates")
        if not set(measures) <= AEDAR_MEASURE_KEYS:
            raise HTTPException(422, "Coordinate measure mixes aggregate readings with per-cell measures")
    facets = measure_facets or {}
    if any(measure not in facets for measure in measures):
        raise HTTPException(503, "AEDAR comparison facet declaration is incomplete for the requested measures")
    selected_fields = _aedar_selected_field_selection(fields)
    selected = set(_AEDAR_SELECTED_OPTIONAL_FIELDS) if selected_fields is None else set(selected_fields)
    marker = _aedar_comparison_marker(conn)
    if not conn.execute("SELECT 1 FROM territory_reference WHERE territory_type=%s AND territory_id=%s",
                        (territory_type,territory_id)).fetchone():
        raise HTTPException(404, "Unknown territory type/id")
    resolved = _aedar_selected_members(conn, territory_type, members)
    aggregate_batch = None
    if aggregate and snapshot_state is not None:
        batch_key = (territory_type, territory_id,
                     tuple(sorted(code for _, code in resolved)))
        aggregate_batch = snapshot_state.setdefault("aedar_selected_aggregates", {}).setdefault(
            batch_key, {"measures": [], "summary": None})
        for measure in measures:
            if measure not in aggregate_batch["measures"]:
                aggregate_batch["measures"].append(measure)
    if preflight_only:
        return {"content_version": marker[0], "reference_content_version": marker[3]}
    if aggregate:
        return _aedar_selected_aggregate_snapshot(conn, territory_type, territory_id, resolved,
                                                  sorted(measures), selected, marker, facets,
                                                  snapshot_state=snapshot_state)
    typequ_list = sorted(typequ)
    measure_list = sorted(measures)
    member_ids = [code for _, code in resolved]
    member_rows = {}
    focal_rows = {}
    if _cellule_store_mode(conn):
        for row in _cellule_selected_rows(conn, territory_type, member_ids,
                                          typequ_list, measure_list):
            record = dict(zip(
                ("territory_id", "typequ", "n_addresses", "n_observed",
                 "coverage_status", "measures"), row))
            member_rows[(record["territory_id"], record["typequ"])] = record
        for row in _cellule_selected_rows(conn, territory_type, [territory_id],
                                          typequ_list, measure_list, focal=True):
            record = dict(zip(_AEDAR_SELECTED_FOCAL_COLUMNS, row))
            focal_rows[record["typequ"]] = record
    else:
        cursor = conn.execute("""SELECT territory_id,typequ,n_addresses,n_observed,coverage_status,
              COALESCE((SELECT jsonb_object_agg(k, v) FROM jsonb_each(aedar_territorial_aggregate.measures) AS m(k,v)
                        WHERE k = ANY(%s::text[])), '{}'::jsonb) AS measures
              FROM aedar_territorial_aggregate
              WHERE territory_type=%s AND territory_id=ANY(%s::text[]) AND typequ=ANY(%s::text[])""",
            (measure_list, territory_type, member_ids, typequ_list))
        names = [d.name for d in cursor.description]
        for row in cursor.fetchall():
            record = dict(zip(names, row))
            member_rows[(record["territory_id"], record["typequ"])] = record
        cursor = conn.execute("""SELECT a.typequ,a.typequ_label,a.source_id,a.vintage_id,a.source_url,a.licence,
              a.attribution,a.reference_date,a.publication_date,a.n_addresses,a.n_observed,a.coverage_status,
              COALESCE((SELECT jsonb_object_agg(k, v) FROM jsonb_each(a.measures) AS m(k,v)
                        WHERE k = ANY(%s::text[])), '{}'::jsonb) AS measures
              FROM aedar_territorial_aggregate a
              WHERE a.territory_type=%s AND a.territory_id=%s AND a.typequ=ANY(%s::text[])""",
            (measure_list, territory_type, territory_id, typequ_list))
        names = [d.name for d in cursor.description]
        for row in cursor.fetchall():
            record = dict(zip(names, row))
            focal_rows[record["typequ"]] = record
    entries = []
    for typequ_value in typequ_list:
        focal_row = focal_rows.get(typequ_value)
        if not focal_row:
            raise HTTPException(404, "No published focal AEDAR value")
        member_records = []
        for level, code in resolved:
            record = member_rows.get((code, typequ_value))
            if record is None:
                raise HTTPException(422, f"Selected comparison member {level}/{code} has no published AEDAR aggregate for typequ {typequ_value}")
            member_records.append((level, code, record))
        # Honest derived coverage: the members' common published status when
        # they all agree (all covered -> covered); a disagreement has no single
        # derivable coverage and stays unknown (null), never upgraded.
        statuses = {record["coverage_status"] for _, _, record in member_records}
        group_coverage = next(iter(statuses)) if len(statuses) == 1 else None
        for measure in measure_list:
            facet = facets[measure]
            values = []
            for level, code, record in member_records:
                value = (record["measures"] or {}).get(measure)
                weight = record["n_addresses"]
                if value is None or weight is None or weight <= 0:
                    raise HTTPException(422, f"Selected comparison member {level}/{code} has no published value for measure {measure} at typequ {typequ_value}")
                values.append((code, float(value), int(weight), int(record["n_observed"] or 0)))
            total_weight = sum(weight for _, _, weight, _ in values)
            group_value = fsum(value * weight for _, value, weight, _ in values) / total_weight
            total_observed = sum(observed for _, _, _, observed in values)
            rank = rank_size = rank_ties = None
            if facet["ranked"] and territory_id in member_ids:
                # Rank only: shared SQL rank over selected ids (legacy/Bloc source).
                direction = facet["direction"]
                if _cellule_store_mode(conn):
                    descriptor = _cellule_descriptor(conn)
                    if descriptor is not None:
                        position = _cellule_packed_position(descriptor, measure)
                        if position is not None:
                            member_source = _AEDAR_CELL_MEMBER_STORE_SOURCE
                            member_params = (position, position, aedar_publication_resource_id(),
                                             descriptor["content_version"], territory_type,
                                             list(member_ids), f"typequ:{typequ_value}")
                            sql, params = _aedar_peer_rank_sql(member_source, member_params, territory_id, direction)
                            rrow = conn.execute(sql, params).fetchone()
                            if rrow is not None:
                                rank, rank_size, rank_ties = rrow[0], rrow[1], rrow[2]
                else:
                    member_source = _AEDAR_CELL_MEMBER_LEGACY_SOURCE
                    member_params = (measure, territory_type, list(member_ids), typequ_value)
                    sql, params = _aedar_peer_rank_sql(member_source, member_params, territory_id, direction)
                    rrow = conn.execute(sql, params).fetchone()
                    if rrow is not None:
                        # Rank triple only: selected per-cell path never raised the
                        # n_invalid/n_provenance/n_members 503s (it validates the
                        # focal/member readings via their snapshots above).
                        rank, rank_size, rank_ties = rrow[0], rrow[1], rrow[2]
            focal_measures = focal_row["measures"] or {}
            focal_value = focal_measures.get(measure)
            entry = {
                "comparison_context": "selected_comparison",
                "group_id": None,
                "territory_type": territory_type,
                "typequ": typequ_value,
                "typequ_label": focal_row["typequ_label"],
                "source_id": focal_row["source_id"],
                "vintage_id": focal_row["vintage_id"],
                "source_url": focal_row["source_url"],
                "licence": focal_row["licence"],
                "attribution": focal_row["attribution"],
                "reference_date": focal_row["reference_date"],
                "publication_date": focal_row["publication_date"],
                "measure": measure,
                "statistic": "pooled",
                "direction": facet["direction"],
                "comparison_facet": facet["facet"],
                "group_value": group_value,
                "group_n_addresses": total_weight,
                "group_n_observed": total_observed,
                "group_coverage_status": group_coverage,
                "value": focal_value,
                "status": "measured" if focal_value is not None else "not_available",
                "n_addresses": focal_row["n_addresses"],
                "n_observed": focal_row["n_observed"],
                "coverage_status": focal_row["coverage_status"],
                "rank": rank,
                "rank_size": rank_size,
                "rank_ties": rank_ties,
            }
            for key in _AEDAR_SELECTED_OPTIONAL_FIELDS - selected:
                entry.pop(key, None)
            entries.append(entry)
    return {"territory":{"territory_type":territory_type,"territory_id":territory_id},
      "content_version":marker[0],"source_snapshot_id":marker[1],
      "aedar_content_version":marker[2],"reference_content_version":marker[3],
      "input_content_version":marker[4],"input_identity":marker[5],
      "selection":[{"territory_type":level,"territory_id":code} for level, code in resolved],
      "scope":{"kind":"explicit_selection","member_count":len(resolved),"territory_type":territory_type},
      "result":entries}


def _aedar_selected_aggregate_snapshot(conn, territory_type, territory_id, resolved,
                                       measure_list, selected, marker, facets, *,
                                       snapshot_state=None):
    """Request-time registry-wide aggregate readings over an explicit selection.

    Each member's reading is the sum of its per-type measure over the complete
    published TYPEQU registry; the group statistic keeps #859's address-weighted
    pooled semantics (weights = published n_addresses) over those readings -
    exactly the pooled address aggregate of the selection's overview scalars -
    and the focal receives a direction-aware rank within the selection when it
    is itself a member. Computed per request from one committed snapshot; no
    peer/rank rows are published (ADR-0039's 2026-11-04 amendment, #914).
    Availability is producer-owned in the summary rows; unavailable members
    remain ineligible for rank and excluded from the pooled statistic - never
    converted to zero or ranked.
    """
    member_ids = [code for _, code in resolved]
    territory_ids = sorted(set(member_ids) | {territory_id})
    batch_key = (territory_type, territory_id, tuple(sorted(member_ids)))
    batch = (snapshot_state or {}).get("aedar_selected_aggregates", {}).get(batch_key)
    summary_measures = list(dict.fromkeys(batch["measures"])) if batch else list(measure_list)
    summary = batch.get("summary") if batch else None
    if summary is None:
        summary = _aedar_territory_summary_snapshot(
            conn, territory_type, territory_ids, summary_measures)
        if batch is not None:
            batch["summary"] = summary
    records_by_measure = _aedar_summary_records(summary, summary_measures, territory_ids)
    provenance = _aedar_summary_provenance(summary)
    wants_rank = bool(_AEDAR_AGGREGATE_RANK_FIELDS & selected)
    entries = []
    for measure in measure_list:
        facet = facets[measure]
        records = records_by_measure[measure]
        # A member whose rows do not satisfy the compatibility law contributes
        # no comparable value: its reading is honestly unavailable and the
        # member is ineligible — never converted to zero, never ranked, and
        # excluded from the pooled statistic (family contract semantics).
        values = []
        for level, code in resolved:
            record = records.get(code)
            if record is None or not record["available"]:
                continue
            values.append((code, record["value"], int(record["n_addresses"]), int(record["n_observed"] or 0)))
        statuses = {records[code]["coverage_status"] for _, code in resolved
                    if records.get(code) is not None and records[code]["available"]}
        group_coverage = next(iter(statuses)) if len(statuses) == 1 else None
        total_weight = sum(weight for _, _, weight, _ in values)
        group_value = (fsum(value * weight for _, value, weight, _ in values) / total_weight
                       if total_weight > 0 else None)
        total_observed = sum(observed for _, _, _, observed in values)
        focal_record = records.get(territory_id)
        if focal_record is None:
            raise HTTPException(404, "No published focal AEDAR value")
        focal_value = focal_record["value"]
        rank = rank_size = rank_ties = None
        if (wants_rank and facet["ranked"] and territory_id in member_ids
                and focal_value is not None):
            # Rank only: shared SQL rank over selected ids (legacy/Bloc source).
            reg = aedar_typequ_registry_size()
            ids_rank = list(member_ids)
            if _cellule_store_mode(conn):
                summary_version = _cellule_summary_version(_cellule_descriptor(conn))
                descriptor = _cellule_descriptor(conn, summary_version)
                position = _cellule_packed_position(descriptor, measure)
                if position is not None:
                    bloc_key = _cellule_summary_bloc_key(conn, descriptor, summary_version, territory_type, ids_rank)
                    if bloc_key is not None:
                        member_source = _AEDAR_SUMMARY_MEMBER_STORE_SOURCE
                        member_params = (reg, reg, aedar_publication_resource_id(),
                                         summary_version, territory_type, ids_rank, bloc_key, position)
                        sql, params = _aedar_peer_rank_sql(member_source, member_params, territory_id, facet["direction"])
                        rrow = conn.execute(sql, params).fetchone()
                        if rrow is not None:
                            # Rank triple only: the selected summary validates every
                            # member through its snapshot above; this path never
                            # raised the n_invalid/n_provenance/n_members 503s.
                            rank, rank_size, rank_ties = rrow[0], rrow[1], rrow[2]
            else:
                member_source = _AEDAR_SUMMARY_MEMBER_LEGACY_SOURCE
                member_params = (reg, reg, territory_type, ids_rank, measure)
                sql, params = _aedar_peer_rank_sql(member_source, member_params, territory_id, facet["direction"])
                rrow = conn.execute(sql, params).fetchone()
                if rrow is not None:
                    rank, rank_size, rank_ties = rrow[0], rrow[1], rrow[2]
        entry = {
            "comparison_context": "selected_comparison",
            "group_id": None,
            "territory_type": territory_type,
            "typequ": None,
            "typequ_label": None,
            "source_id": provenance[0],
            "vintage_id": provenance[1],
            "source_url": provenance[2],
            "licence": provenance[3],
            "attribution": provenance[4],
            "reference_date": provenance[5],
            "publication_date": provenance[6],
            "measure": measure,
            "statistic": "pooled",
            "direction": facet["direction"],
            "comparison_facet": facet["facet"],
            "group_value": group_value,
            "group_n_addresses": total_weight,
            "group_n_observed": total_observed,
            "group_coverage_status": group_coverage,
            "value": focal_value,
            "status": "measured" if focal_value is not None else "not_available",
            "n_addresses": focal_record["n_addresses"],
            "n_observed": focal_record["n_observed"],
            "coverage_status": focal_record["coverage_status"],
            "rank": rank,
            "rank_size": rank_size,
            "rank_ties": rank_ties,
        }
        for key in _AEDAR_SELECTED_OPTIONAL_FIELDS - selected:
            entry.pop(key, None)
        entries.append(entry)
    return {"territory":{"territory_type":territory_type,"territory_id":territory_id},
      "content_version":marker[0],"source_snapshot_id":marker[1],
      "aedar_content_version":marker[2],"reference_content_version":marker[3],
      "input_content_version":marker[4],"input_identity":marker[5],
      "summary_content_version":summary["content_version"],
      "selection":[{"territory_type":level,"territory_id":code} for level, code in resolved],
      "scope":{"kind":"explicit_selection","member_count":len(resolved),"territory_type":territory_type},
      "result":entries}

