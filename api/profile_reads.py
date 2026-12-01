"""Focal-only declared profiles inside the caller's read-only DB snapshot."""
from fastapi import HTTPException
from api import cellule_store
from api.field_selection import normalize_field_selection
from api.publication_outcomes import publication_unavailable
from api.read_rows import absence_rule
from api.resource_publication import (live_resource_publications,
                                       live_territory_reference_version)


def focal_profiles(conn, territory_type, territory_id, *, theme_id=None, indicator_id=None, include_cells=True,
                   fields=None, include_all_descriptors=False):
    selection = normalize_field_selection(fields, {"value", "status"})
    project_value = selection is None or "value" in selection
    descriptors = conn.execute("""SELECT indicator_id,label,unit,allowed_levels,descriptor_version,
        comparison_detail,comparison_sex,comparison_direction,comparison_scalar,required_scalar_version,denominator_semantics,detail_units_required
        FROM profile_descriptor WHERE (%s::text IS NULL OR theme_id=%s)
          AND (%s::text IS NULL OR indicator_id=%s) AND %s=ANY(allowed_levels)
        ORDER BY indicator_id""", (theme_id, theme_id, indicator_id, indicator_id, territory_type)).fetchall()
    if not descriptors:
        return [], None
    publications = live_resource_publications(
        conn, [d[0] for d in descriptors], "profile")
    reference_versions = {publication.reference_content_version
                          for publication in publications.values()}
    if len(reference_versions) != 1:
        raise HTTPException(503, 'Profile publication is unavailable or incompatible')
    reference_version = live_territory_reference_version(
        conn, expected_content_version=next(iter(reference_versions)))
    # ADR-0049: each profile is a resource with its own published version. The
    # reference clock stays shared, but no sibling profile's version authorizes
    # this profile's facts. Single-resource callers retain the legacy scalar
    # marker; a theme with multiple versions has no singular profile version.
    version = next(iter(publications.values())).content_version if len(publications) == 1 else None
    dependencies = [d[8] for d in descriptors if d[8] is not None]
    if dependencies:
        scalar_publications = live_resource_publications(
            conn, dependencies, "profile", reference_content_version=reference_version)
        try:
            scalar_markers = {row[0]: row[1] for row in conn.execute(
                """SELECT indicator_id,scalar_content_version
                   FROM scalar_resource_comparison_publication
                   WHERE indicator_id=ANY(%s)""", (dependencies,)).fetchall()}
        except Exception as error:
            if getattr(error, "sqlstate", None) in ("42P01", "42703"):
                raise HTTPException(503, 'Profile scalar dependency is stale or incompatible') from error
            raise
        # The binding TOKEN (`required_scalar_version`) above is the legacy global
        # scalar publication token, and only this per-resource marker carries it;
        # the Cellule store records no such token. It is therefore read as is, and
        # the one-token-per-resource contract that retires it is T3 (#1232).
        # The dependency's declared facet comes from the store the registry names:
        # a scalar switched over to the Cellule store is never checked against the
        # descriptor row its switch-over left behind.
        storages = cellule_store.resource_storages(conn, dependencies)
        moved = [resource_id for resource_id in dependencies
                 if storages.get(resource_id) == "cellule"]
        retained = [resource_id for resource_id in dependencies
                    if resource_id not in moved]
        scalar_descriptors = {row[0]: row[1:] for row in conn.execute("""SELECT indicator_id,unit,direction,
            allowed_levels,comparison_facet FROM scalar_descriptor WHERE indicator_id=ANY(%s)""",
            (retained,)).fetchall()} if retained else {}
        scalar_descriptors.update(cellule_store.scalar_descriptor_facets(conn, moved))
        for d in descriptors:
            if d[8] is None:
                continue
            facet = scalar_descriptors.get(d[8])
            # Adopt deliberately carries the live global comparison token;
            # it is not the scalar resource's artefact `content_version`.
            if (scalar_markers.get(d[8]) != d[9]
                    or not facet or facet[0] != d[2] or facet[1] != d[7]
                    or not set(d[3]).issubset(facet[2]) or facet[3] != d[8]):
                raise HTTPException(503, 'Profile scalar dependency is stale or incompatible')
    if not include_cells:
        return [{'indicator': d[0],
                 'content_version': publications[d[0]].content_version,
                 'comparison_scalar': d[8],
                 'reference_content_version': publications[d[0]].reference_content_version}
                for d in descriptors if include_all_descriptors or d[8]], version
    ids = [d[0] for d in descriptors]
    axes_by_id = {}
    for row in conn.execute("""SELECT indicator_id,axis_name,axis_key,label,ordinal,unit FROM profile_axis
        WHERE indicator_id=ANY(%s) ORDER BY indicator_id,axis_name,ordinal""", (ids,)).fetchall():
        axes_by_id.setdefault(row[0], []).append(row[1:])
    cells_by_id = {}
    for row in conn.execute("""SELECT o.indicator_id,o.detail_key,o.sex_key,
        CASE WHEN %s THEN o.value ELSE NULL::double precision END AS value,o.status,
        COALESCE((SELECT json_agg(json_build_object('source_id',os.source_id,'vintage_id',os.vintage_id,
          'name',sd.name,'version',sv.version,'reference_date',sv.reference_date,'publication_date',sv.publication_date)
          ORDER BY os.source_id,os.vintage_id) FROM profile_observation_source os
          JOIN source_dataset sd USING(source_id) JOIN source_vintage sv USING(source_id,vintage_id)
          WHERE os.indicator_id=o.indicator_id AND os.territory_id=o.territory_id
            AND os.detail_key=o.detail_key AND os.sex_key=o.sex_key),'[]'::json)
        FROM profile_observation o WHERE o.indicator_id=ANY(%s) AND o.territory_id=%s AND o.territory_type=%s""",
        (project_value, ids, territory_id, territory_type)).fetchall():
        cells_by_id.setdefault(row[0], []).append(row[1:])
    profiles = []
    for d in descriptors:
        axes = axes_by_id.get(d[0], [])
        details = [a[1] for a in axes if a[0] == 'detail']
        sexes = [a[1] for a in axes if a[0] == 'sex']
        if (not details or any(a[0] not in ('detail', 'sex') for a in axes)
                or any([a[3] for a in axes if a[0] == name] != list(range(len([a for a in axes if a[0] == name])))
                       for name in ('detail', 'sex'))):
            raise HTTPException(503, 'Profile axes are invalid')
        if d[8] is None and (d[5] not in details or (d[6] not in sexes if sexes else d[6] is not None)):
            raise HTTPException(503, 'Profile comparison point is invalid')
        rows = cells_by_id.get(d[0], [])
        detail_units = {}
        for axis_name, key, _label, _order, unit in axes:
            if axis_name != 'detail':
                continue
            if d[11]:
                if unit is None or not str(unit).strip():
                    raise HTTPException(503, 'Profile detail units are unavailable')
                detail_units[key] = unit
            else:
                # Legacy homogeneous profiles predate per-axis units. Their
                # descriptor unit is the contract; migration 014 backfills it,
                # and this fallback also handles older NULL-unit snapshots.
                if not d[2] or (unit is not None and unit != d[2]):
                    raise HTTPException(503, 'Legacy profile unit contract is incompatible')
                detail_units[key] = unit if unit is not None else d[2]
        if set(detail_units) != set(details):
            raise HTTPException(503, 'Profile detail units are unavailable')
        expected = [(detail, sex) for detail in details for sex in (sexes or [''])]
        cells = {(r[0], r[1]): r for r in rows}
        if len(cells) != len(rows) or set(cells) != set(expected):
            raise HTTPException(503, 'Profile publication is incomplete')
        if any(not row[4] for row in rows):
            raise HTTPException(503, 'Profile cell provenance is unavailable')
        comparison_unit = detail_units.get(d[5], d[2])
        cell_results = []
        for detail, sex in expected:
            cell = {'detail': detail, 'sex': sex or None, 'unit': detail_units[detail],
                    'denominator_semantics': d[10], 'status': cells[(detail,sex)][3],
                    'sources': cells[(detail,sex)][4]}
            if project_value:
                cell['value'] = cells[(detail,sex)][2]
            cell_results.append(cell)
        profiles.append({'indicator': d[0], 'label': d[1], 'unit': d[2], 'denominator_semantics': d[10], 'descriptor_version': d[4],
            'content_version': publications[d[0]].content_version,
            'reference_content_version': publications[d[0]].reference_content_version,
            'comparison_scalar': d[8], 'required_scalar_version': d[9],
            'allowed_levels': d[3], 'absence_rule': absence_rule(),
            'comparison_point': None if d[8] else {'detail': d[5], 'sex': d[6], 'direction': d[7], 'unit': comparison_unit},
            'axes': [{'name': name, 'key': key, 'label': label, 'order': order,
                      'unit': detail_units[key] if name == 'detail' else unit} for name,key,label,order,unit in axes],
            'cells': cell_results})
    return profiles, version
