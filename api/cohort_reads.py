"""Bounded semantic facts over a producer-declared territory population."""

from dataclasses import dataclass
from math import isfinite

from fastapi import HTTPException

from api import cellule_store
from api.publication_outcomes import publication_unavailable
from api.read_rows import absence_rule, cellule_status, fact_row, source_record, summary_status
from api.resource_layout import CELLULE, COLLECTION, read_layout
from api.resource_publication import (live_resource_publication,
                                       live_territory_reference_version)
from api.series_axis import PublishedSeriesAxis


@dataclass(frozen=True)
class TerritoryCohort:
    territory_type: str
    department_id: str | None
    epci_id: str | None
    members: tuple[dict, ...]
    reference_content_version: str

    @property
    def territory_ids(self):
        return [member["id"] for member in self.members]

    def envelope(self):
        return {
            "territory_type": self.territory_type,
            "department_id": self.department_id,
            "epci_id": self.epci_id,
            "member_count": len(self.members),
            "members": list(self.members),
            "reference_content_version": self.reference_content_version,
        }


def resolve_territory_cohort(conn, target, *, work_budget):
    """Resolve only a declared-level population from the published reference."""
    reference_version = live_territory_reference_version(conn)

    if target.department_id is not None:
        parent = conn.execute("""SELECT 1 FROM territory_reference
            WHERE territory_id=%s AND territory_type='departement'""",
            (target.department_id,)).fetchone()
        if not parent:
            raise HTTPException(422, "Cohort department filter is not a published department")
    if target.epci_id is not None:
        parent = conn.execute("""SELECT 1 FROM territory_reference
            WHERE territory_id=%s AND territory_type='epci'""", (target.epci_id,)).fetchone()
        if not parent:
            raise HTTPException(422, "Cohort EPCI filter is not a published EPCI")

    clauses = ["territory_type=%s"]
    params = [target.type]
    if target.department_id is not None:
        clauses.append("department_id=%s")
        params.append(target.department_id)
    if target.epci_id is not None:
        clauses.append("epci_id=%s")
        params.append(target.epci_id)
    limit = max(0, work_budget) + 1
    rows = conn.execute("""SELECT territory_id,territory_type,name FROM territory_reference
        WHERE """ + " AND ".join(clauses) + " ORDER BY territory_id LIMIT %s",
        (*params, limit)).fetchall()
    if len(rows) > work_budget:
        raise HTTPException(413, "Cohort population exceeds the bounded work limit")
    members = tuple({"id": row[0], "type": row[1], "name": row[2]} for row in rows)
    return TerritoryCohort(target.type, target.department_id, target.epci_id,
                           members, reference_version)


def _bounded_value(value, budget, message):
    """The one bounded-work decision: negative budget or an over-budget count."""
    if budget < 0:
        raise HTTPException(413, "Resource request exceeds the bounded work limit")
    if int(value) > budget:
        raise HTTPException(413, message)
    return int(value)


def _bounded_count(conn, query, params, budget, message):
    if budget < 0:
        raise HTTPException(413, "Resource request exceeds the bounded work limit")
    count = int(conn.execute("SELECT count(*) FROM (" + query + " LIMIT %s) AS bounded_rows",
                             (*params, budget + 1)).fetchone()[0])
    return _bounded_value(count, budget, message)


def _bounded_fact_summary(conn, query, params, budget, message):
    if budget < 0:
        raise HTTPException(413, "Resource request exceeds the bounded work limit")
    facts, members = conn.execute("SELECT count(*),count(DISTINCT territory_id) FROM (" + query +
        " LIMIT %s) AS bounded_rows", (*params, budget + 1)).fetchone()
    if int(facts) > budget:
        raise HTTPException(413, message)
    return int(facts), int(members)


def _scalar_contract(conn, resource_id, territory_type, cohort):
    publication = live_resource_publication(
        conn, resource_id, "scalar", reference_content_version=cohort.reference_content_version)
    if publication.storage == "cellule":
        # The registry names the store: the descriptor and the facts both come
        # from it, bound to the live version the response reports.
        rows = cellule_store.read_descriptors(conn, [resource_id])
        descriptor = rows[0] if rows else None
    else:
        descriptor = conn.execute("""SELECT indicator_id,theme_id,label,unit,direction,
            comparison_facet,allowed_levels,denominator_semantics,completeness,descriptor_version
            FROM scalar_descriptor WHERE indicator_id=%s""", (resource_id,)).fetchone()
    if not descriptor:
        publication_unavailable("scalar", "Declared scalar publication is unavailable")
    if territory_type not in descriptor[6]:
        raise HTTPException(422, "Indicator is not declared for this cohort level")
    reference_version = live_territory_reference_version(
        conn, expected_content_version=publication.reference_content_version)
    marker = (publication.content_version, publication.reference_content_version, reference_version)
    return descriptor, marker


def preflight_scalar_cohort(conn, item, resource, cohort, fields, work_budget):
    descriptor, marker = _scalar_contract(conn, item.resource, item.target.type, cohort)
    remaining = work_budget - len(cohort.members)
    ids = cohort.territory_ids
    if live_resource_publication(conn, item.resource, "scalar").storage == "cellule":
        facts, provenance = cellule_store.cohort_counts(
            conn, item.resource, marker[0], item.target.type, ids)
        return max(1, len(cohort.members) + facts + provenance)
    facts = _bounded_count(conn, """SELECT 1 FROM scalar_observation o
        WHERE o.indicator_id=%s AND o.territory_type=%s AND o.territory_id=ANY(%s::text[])""",
        (item.resource, item.target.type, ids), remaining,
        "Cohort scalar observations exceed the bounded work limit")
    remaining -= facts
    provenance = _bounded_count(conn, """SELECT 1 FROM scalar_observation_source s
        WHERE s.indicator_id=%s AND s.territory_id=ANY(%s::text[])""",
        (item.resource, ids), remaining,
        "Cohort scalar provenance exceeds the bounded work limit")
    return max(1, len(cohort.members) + facts + provenance)


def _cellule_cohort_rows(conn, resource_id, content_version, cohort, selected):
    """A Cellule cohort's facts, in ``read_scalar_cohort``'s row layout.

    The facts come from the one generic Cellule read; this only regroups them
    into the scalar cohort contract (one row per fact and source, the shape's
    provenance left join included). Territory names come from ``cohort.members``,
    the request's own territory reference rows.
    """
    names = {(member["id"], member["type"]): member["name"] for member in cohort.members}
    cells, _descriptor = cellule_store.read_cellules(
        conn, resource_id, content_version=content_version,
        target_type=cohort.territory_type, target_ids=cohort.territory_ids)
    optional = [field for field in ("value", "support_count", "denominator_count")
                if field in selected]
    rows = []
    for cell in cells:
        name = names.get((cell["target_id"], cell["target_type"]))
        if name is None:
            continue
        fact = [cell["target_id"], cell["target_type"], name]
        fact.extend(cell[field] for field in optional)
        fact.append(cell["status"])
        for source in (cell["sources"] or [None]):
            rows.append(tuple(fact) + ((None,) * 6 if source is None else (
                source["source_id"], source["name"], source["vintage_id"],
                source["version"], source["reference_date"],
                source["publication_date"])))
    source_index = 4 + len(optional)

    def order(row):
        source_id = row[source_index]
        return (row[0], source_id is None, source_id or "",
                row[source_index + 2] or "")

    return sorted(rows, key=order)


def read_scalar_cohort(conn, item, resource, cohort, fields):
    descriptor, marker = _scalar_contract(conn, item.resource, item.target.type, cohort)
    selected = set(fields) if fields is not None else {"value", "support_count", "denominator_count"}
    optional_columns = {
        "value": "value",
        "support_count": "support_count",
        "denominator_count": "denominator_count",
    }
    if live_resource_publication(conn, item.resource, "scalar").storage == "cellule":
        rows = _cellule_cohort_rows(conn, item.resource, marker[0], cohort, selected)
    else:
        projection = ["o.territory_id", "o.territory_type", "t.name AS territory_name"]
        projection.extend(f"o.{optional_columns[field]} AS {field}"
                          for field in ("value", "support_count", "denominator_count")
                          if field in selected)
        projection.extend(("o.status", "s.source_id", "sd.name AS source_name", "s.vintage_id", "v.version",
                          "v.reference_date", "v.publication_date"))
        cursor = conn.execute("""SELECT """ + ",".join(projection) + """
            FROM scalar_observation o
            JOIN territory_reference t ON t.territory_id=o.territory_id
              AND t.territory_type=o.territory_type
            LEFT JOIN scalar_observation_source s ON s.indicator_id=o.indicator_id
              AND s.territory_id=o.territory_id
            LEFT JOIN source_dataset sd ON sd.source_id=s.source_id
            LEFT JOIN source_vintage v ON v.source_id=s.source_id AND v.vintage_id=s.vintage_id
            WHERE o.indicator_id=%s AND o.territory_type=%s AND o.territory_id=ANY(%s::text[])
            ORDER BY o.territory_id,s.source_id,s.vintage_id""",
            (item.resource, item.target.type, cohort.territory_ids))
        rows = cursor.fetchall()
    names = (["territory_id", "territory_type", "territory_name"] +
             [field for field in ("value", "support_count", "denominator_count")
              if field in selected] +
             ["status", "source_id", "source_name", "vintage_id", "version",
              "reference_date", "publication_date"])
    grouped = {}
    for row in rows:
        values = dict(zip(names, row))
        territory_id = values["territory_id"]
        fact = grouped.setdefault(territory_id, {
            "territory": {"id": territory_id, "type": values["territory_type"],
                          "name": values["territory_name"]},
            "status": values["status"], "sources": [],
        })
        for field in selected:
            if field in optional_columns:
                fact[field] = values[field]
        if not values["source_id"] or not values["source_name"] or not values["version"]:
            raise HTTPException(503, "Scalar observation provenance is incomplete")
        fact["sources"].append({
            "source_id": values["source_id"], "name": values["source_name"],
            "vintage_id": values["vintage_id"], "version": values["version"],
            "reference_date": values["reference_date"],
            "publication_date": values["publication_date"],
        })
    desc = dict(zip(("indicator_id", "theme_id", "label", "unit", "direction",
                     "comparison_facet", "allowed_levels", "denominator_semantics",
                     "completeness", "descriptor_version"), descriptor))
    observations = list(grouped.values())
    if any(not fact["sources"] for fact in observations):
        raise HTTPException(503, "Scalar observation provenance is incomplete")
    rows = [fact_row(territory=fact["territory"],
                     value=fact.get("value"), value_projected="value" in fact,
                     status=fact["status"],
                     support_count=fact.get("support_count"),
                     denominator_count=fact.get("denominator_count"),
                     sources=fact["sources"])
            for fact in observations]
    return {"resource": item.resource, "target": item.target.model_dump(),
        "cohort": cohort.envelope(),
        "content_version": marker[0], "reference_content_version": marker[1],
        "descriptor": desc, "result": rows}


def _profile_context(conn, item, cohort, fields):
    # Reuse the current profile contract validator, including scalar dependency
    # versions, rather than introducing another descriptor authority.
    from api.profile_reads import focal_profiles

    profiles, version = focal_profiles(conn, item.target.type, "", indicator_id=item.resource,
        include_cells=False, fields=fields, include_all_descriptors=True)
    if len(profiles) > 1:
        raise HTTPException(503, "Declared profile publication is unavailable")
    if not profiles:
        publication_unavailable("profile", "Declared profile publication is unavailable")
    descriptor = conn.execute("""SELECT indicator_id,theme_id,label,unit,allowed_levels,completeness,
        descriptor_version,comparison_detail,comparison_sex,comparison_direction,comparison_scalar,
        required_scalar_version,denominator_semantics,detail_units_required
        FROM profile_descriptor WHERE indicator_id=%s""", (item.resource,)).fetchone()
    if not descriptor:
        publication_unavailable("profile", "Declared profile publication is unavailable")
    if item.target.type not in descriptor[4]:
        raise HTTPException(422, "Profile is not declared for this cohort level")
    axes = conn.execute("""SELECT axis_name,axis_key,label,ordinal,unit FROM profile_axis
        WHERE indicator_id=%s ORDER BY axis_name,ordinal""", (item.resource,)).fetchall()
    axes_by_name = {}
    for axis, key, label, ordinal, unit in axes:
        axes_by_name.setdefault(axis, []).append({"name": axis, "key": key, "label": label,
                                                  "order": ordinal, "unit": unit})
    details = axes_by_name.get("detail", [])
    sexes = axes_by_name.get("sex", [])
    if (not details or any(axis not in {"detail", "sex"} for axis in axes_by_name)
            or any(entry["order"] != index for axis in axes_by_name.values()
                   for index, entry in enumerate(axis))):
        raise HTTPException(503, "Profile axes are invalid")
    if descriptor[13]:
        if any(not entry["unit"] or not str(entry["unit"]).strip() for entry in details):
            raise HTTPException(503, "Profile detail units are unavailable")
        detail_units = {entry["key"]: entry["unit"] for entry in details}
    else:
        if not descriptor[3] or any(entry["unit"] is not None and entry["unit"] != descriptor[3]
                                    for entry in details):
            raise HTTPException(503, "Legacy profile unit contract is incompatible")
        detail_units = {entry["key"]: entry["unit"] or descriptor[3] for entry in details}
    if set(detail_units) != {entry["key"] for entry in details}:
        raise HTTPException(503, "Profile detail units are unavailable")

    coordinates = item.coordinates or {}
    selected_details = [entry["key"] for entry in details
                        if "detail" not in coordinates or entry["key"] in coordinates["detail"]]
    selected_sexes = [entry["key"] for entry in sexes
                      if "sex" not in coordinates or entry["key"] in coordinates["sex"]]
    if not sexes:
        selected_sexes = [""]
    if not selected_details or not selected_sexes:
        raise HTTPException(422, "Profile coordinate selection is empty")
    publication = live_resource_publication(
        conn, item.resource, "profile", reference_content_version=cohort.reference_content_version)
    reference_version = live_territory_reference_version(
        conn, expected_content_version=publication.reference_content_version)
    if publication.content_version != version:
        raise HTTPException(503, "Profile publication is unavailable or incompatible")
    marker = (publication.content_version, reference_version)
    return descriptor, marker, axes_by_name, detail_units, selected_details, selected_sexes


def preflight_profile_cohort(conn, item, resource, cohort, fields, work_budget):
    descriptor, _marker, _axes, _units, details, sexes = _profile_context(
        conn, item, cohort, fields)
    expected = len(cohort.members) * len(details) * len(sexes)
    remaining = work_budget - len(cohort.members)
    params = (item.resource, item.target.type, cohort.territory_ids, details, sexes)
    facts = _bounded_count(conn, """SELECT 1 FROM profile_observation o
        WHERE o.indicator_id=%s AND o.territory_type=%s AND o.territory_id=ANY(%s::text[])
          AND o.detail_key=ANY(%s::text[]) AND o.sex_key=ANY(%s::text[])""",
        params, remaining, "Cohort profile observations exceed the bounded work limit")
    if facts != expected:
        raise HTTPException(503, "Declared profile population is incomplete")
    remaining -= facts
    sources = _bounded_count(conn, """SELECT 1 FROM profile_observation_source s
        JOIN profile_observation o USING(indicator_id,territory_id,detail_key,sex_key)
        WHERE s.indicator_id=%s AND o.territory_type=%s AND o.territory_id=ANY(%s::text[])
          AND s.detail_key=ANY(%s::text[]) AND s.sex_key=ANY(%s::text[])""",
        params, remaining, "Cohort profile provenance exceeds the bounded work limit")
    if sources < facts:
        raise HTTPException(503, "Profile cell provenance is unavailable")
    return max(1, len(cohort.members) + facts + sources)


def read_profile_cohort(conn, item, resource, cohort, fields):
    descriptor, marker, axes_by_name, detail_units, details, sexes = _profile_context(
        conn, item, cohort, fields)
    project_value = fields is None or "value" in fields
    cursor = conn.execute("""SELECT o.territory_id,o.territory_type,t.name,o.detail_key,o.sex_key,
        CASE WHEN %s THEN o.value ELSE NULL::double precision END AS value,o.status,
        s.source_id,sd.name AS source_name,s.vintage_id,v.version,v.reference_date,v.publication_date
        FROM profile_observation o JOIN territory_reference t
          ON t.territory_id=o.territory_id AND t.territory_type=o.territory_type
        LEFT JOIN profile_observation_source s ON s.indicator_id=o.indicator_id
          AND s.territory_id=o.territory_id AND s.detail_key=o.detail_key AND s.sex_key=o.sex_key
        LEFT JOIN source_dataset sd ON sd.source_id=s.source_id
        LEFT JOIN source_vintage v ON v.source_id=s.source_id AND v.vintage_id=s.vintage_id
        WHERE o.indicator_id=%s AND o.territory_type=%s AND o.territory_id=ANY(%s::text[])
          AND o.detail_key=ANY(%s::text[]) AND o.sex_key=ANY(%s::text[])
        ORDER BY o.territory_id,array_position(%s::text[],o.detail_key),array_position(%s::text[],o.sex_key),
          s.source_id,s.vintage_id""",
        (project_value, item.resource, item.target.type, cohort.territory_ids,
         details, sexes, details, sexes))
    names = [column.name for column in cursor.description]
    grouped = {}
    for row in cursor.fetchall():
        value = dict(zip(names, row))
        territory_id = value["territory_id"]
        key = (territory_id, value["detail_key"], value["sex_key"])
        cell = grouped.setdefault(key, {
            "territory": territory_id,
            "cellule": {"detail": value["detail_key"], "sex": value["sex_key"] or None},
            "unit": detail_units[value["detail_key"]],
            "denominator_semantics": descriptor[12], "status": value["status"], "sources": [],
        })
        if project_value:
            cell["value"] = value["value"]
        if not value["source_id"] or not value["source_name"] or not value["version"]:
            raise HTTPException(503, "Profile cell provenance is unavailable")
        cell["sources"].append({"source_id": value["source_id"],
            "vintage_id": value["vintage_id"], "name": value["source_name"],
            "version": value["version"], "reference_date": value["reference_date"],
            "publication_date": value["publication_date"]})

    members = []
    for member in cohort.members:
        cells = []
        for detail in details:
            for sex in sexes:
                cell = grouped.get((member["id"], detail, sex))
                if not cell or not cell["sources"]:
                    raise HTTPException(503, "Declared profile population is incomplete")
                cells.append(cell)
        members.append({"territory": member, "cells": cells})
    desc = {
        "indicator": descriptor[0], "label": descriptor[2], "unit": descriptor[3],
        "allowed_levels": descriptor[4], "completeness": descriptor[5],
        "descriptor_version": descriptor[6], "comparison_scalar": descriptor[10],
        "required_scalar_version": descriptor[11], "denominator_semantics": descriptor[12],
        "axes": [{**axis, "unit": detail_units[axis["key"]] if axis["name"] == "detail" else axis["unit"]}
                 for axis in (*axes_by_name.get("detail", []), *axes_by_name.get("sex", []))],
        "comparison_point": (None if descriptor[10] else {
            "detail": descriptor[7], "sex": descriptor[8], "direction": descriptor[9],
            "unit": detail_units.get(descriptor[7], descriptor[3])}),
    }
    return {"resource": item.resource, "target": item.target.model_dump(),
        "cohort": cohort.envelope(),
        "content_version": marker[0], "reference_content_version": marker[1],
        "descriptor": desc,
        "result": [fact_row(territory=member["territory"], cellule=cell["cellule"],
                            value=cell.get("value"), value_projected="value" in cell,
                            status=cell["status"], unit=cell["unit"],
                            denominator_semantics=cell["denominator_semantics"],
                            sources=cell["sources"])
                   for member in members for cell in member["cells"]]}


def _selected_axis_values(item, axis, declared, axis_numeric_values=None):
    coordinates = item.coordinates or {}
    selected = coordinates.get(axis)
    if selected is not None:
        # The request names the public value; the rows are keyed by the
        # descriptor's stored key.
        selected = PublishedSeriesAxis(declared, axis_numeric_values).storage_keys(selected)
    values = [str(value) for value in declared]
    return [value for value in values if selected is None or value in set(selected)]


def _owned_series_context(conn, item, resource, cohort):
    from api.snapshot_reads import _owned_series_route

    route = _owned_series_route(conn, item.resource)
    if not route:
        publication_unavailable("ordered_series", "Owned-series cohort route is unavailable")
    if route[2]:
        raise HTTPException(503, "Owned-series cohort route is unavailable")
    dataset_id, _theme_id, _is_reference, indicator_id, _reference_id = route
    publication = live_resource_publication(conn, dataset_id, "ordered_series")
    marker = conn.execute("""SELECT content_version,reference_content_version,row_count,published_at
        FROM series_dataset_publication WHERE dataset_id=%s""",
        (dataset_id,)).fetchone()
    if not marker or not marker[0]:
        publication_unavailable("ordered_series", "Owned-series publication is stale or unavailable")
    reference_version = live_territory_reference_version(
        conn, expected_content_version=cohort.reference_content_version)
    if (marker[1] != reference_version
            or publication.reference_content_version != marker[1]):
        raise HTTPException(503, "Owned-series publication is stale or unavailable")
    descriptor = conn.execute("""SELECT axis_kind,axis_values,axis_numeric_values,completeness,label,unit,
        direction,descriptor_version,allowed_levels,comparison_point,theme_id,observation_period_kind,
        COALESCE(to_jsonb(series_dataset_descriptor)->>'absence_semantics','unavailable')
        FROM series_dataset_descriptor WHERE dataset_id=%s AND indicator_id=%s AND active_read_route""",
        (dataset_id, indicator_id)).fetchone()
    if not descriptor:
        raise HTTPException(503, "Owned-series active publication route is unavailable")
    if item.target.type not in descriptor[8]:
        raise HTTPException(422, "Owned series is not declared for this cohort level")
    axes = _selected_axis_values(item, descriptor[0], descriptor[1], descriptor[2])
    if not axes:
        raise HTTPException(422, "Series coordinate selection is empty")
    return route, marker, descriptor, axes


def preflight_owned_series_cohort(conn, item, resource, cohort, fields, work_budget):
    route, marker, descriptor, axes = _owned_series_context(conn, item, resource, cohort)
    budget = work_budget - len(cohort.members)
    publication_rows = _bounded_count(conn, """SELECT 1 FROM series_dataset_observation
        WHERE dataset_id=%s UNION ALL SELECT 1 FROM series_named_reference WHERE dataset_id=%s""",
        (route[0], route[0]), budget,
        "Owned-series publication integrity exceeds the bounded work limit")
    if publication_rows != int(marker[2]):
        raise HTTPException(503, "Owned-series marker row count does not match its facts")
    budget -= publication_rows
    params = (route[0], route[3], item.target.type, cohort.territory_ids, axes)
    facts, populated_members = _bounded_fact_summary(conn, """SELECT o.territory_id
        FROM series_dataset_observation o
        WHERE o.dataset_id=%s AND o.indicator_id=%s AND o.territory_type=%s
          AND o.territory_id=ANY(%s::text[]) AND o.axis_value=ANY(%s::text[])""",
        params, budget, "Cohort ordered-series facts exceed the bounded work limit")
    if descriptor[3] == "dense_complete" and facts != len(cohort.members) * len(axes):
        raise HTTPException(503, "Owned-series cohort is incomplete")
    axis_work = (populated_members if descriptor[12] == "no_record" and
                 descriptor[3] == "may_be_missing" else len(cohort.members)) * len(axes)
    budget = work_budget - len(cohort.members) - publication_rows - axis_work
    if budget < 0:
        raise HTTPException(413, "Cohort ordered-series axes exceed the bounded work limit")
    provenance = _bounded_count(conn, """SELECT 1 FROM series_observation_provenance p
        WHERE p.dataset_id=%s AND p.indicator_id=%s AND p.territory_id=ANY(%s::text[])
          AND p.axis_value=ANY(%s::text[])""",
        (route[0], route[3], cohort.territory_ids, axes), budget,
        "Cohort ordered-series provenance exceeds the bounded work limit")
    if provenance < facts:
        raise HTTPException(503, "Owned-series provenance is incomplete")
    return max(1, len(cohort.members) + publication_rows + axis_work + provenance)


def read_owned_series_cohort(conn, item, resource, cohort, fields):
    route, marker, descriptor, axes = _owned_series_context(conn, item, resource, cohort)
    project_value = fields is None or "value" in fields
    cursor = conn.execute("""SELECT o.territory_id,o.territory_type,t.name AS territory_name,o.axis_value,o.observation_period,
        CASE WHEN %s THEN o.value ELSE NULL::double precision END AS value,o.status,o.missing_reason,o.state_role,
        p.provenance_revision_id,p.source_id,p.vintage_id,p.source_name,p.dataset_name,p.source_version,
        p.reference_date,p.publication_date,p.revision_hash
        FROM series_dataset_observation o JOIN territory_reference t
          ON t.territory_id=o.territory_id AND t.territory_type=o.territory_type
        LEFT JOIN series_observation_provenance a ON a.dataset_id=o.dataset_id
          AND a.indicator_id=o.indicator_id AND a.territory_id=o.territory_id AND a.axis_value=o.axis_value
        LEFT JOIN series_provenance_revision p USING(provenance_revision_id)
        WHERE o.dataset_id=%s AND o.indicator_id=%s AND o.territory_type=%s
          AND o.territory_id=ANY(%s::text[]) AND o.axis_value=ANY(%s::text[])
        ORDER BY o.territory_id,array_position(%s::text[],o.axis_value),p.provenance_revision_id""",
        (project_value, route[0], route[3], item.target.type, cohort.territory_ids,
         axes, list(descriptor[1])))
    names = [column.name for column in cursor.description]
    grouped = {}
    for row in cursor.fetchall():
        value = dict(zip(names, row))
        key = (value["territory_id"], value["axis_value"])
        point = grouped.setdefault(key, {
            "territory": {"id": value["territory_id"], "type": value["territory_type"],
                          "name": value["territory_name"]},
            "cellule": {"axis": value["axis_value"]},
            "observation_period": value["observation_period"],
            "status": cellule_status(value["status"]), "missing_reason": value["missing_reason"],
            "sources": [],
        })
        if (point["observation_period"], point["status"], point["missing_reason"]) != (
                value["observation_period"], cellule_status(value["status"]), value["missing_reason"]):
            raise HTTPException(503, "Owned-series fact conflicts across provenance rows")
        if project_value:
            if "value" in point and point["value"] != value["value"]:
                raise HTTPException(503, "Owned-series value conflicts across provenance rows")
            point["value"] = value["value"]
        if value["provenance_revision_id"] is None or not value["source_id"] or not value["source_version"]:
            raise HTTPException(503, "Owned-series provenance is incomplete")
        point["sources"].append(source_record(
            revision_id=value["provenance_revision_id"],
            source_id=value["source_id"], vintage_id=value["vintage_id"],
            name=value["source_name"], dataset_name=value["dataset_name"],
            version=value["source_version"], reference_date=value["reference_date"],
            publication_date=value["publication_date"],
            revision_hash=value["revision_hash"]))
        if value["state_role"] is not None:
            point["state_role"] = value["state_role"]

    rows = []
    for member in cohort.members:
        observations = [grouped.get((member["id"], axis)) for axis in axes]
        present = [point for point in observations if point is not None]
        if not present and descriptor[12] == "no_record" and descriptor[3] == "may_be_missing":
            points = []
            availability = "no_record"
        else:
            points = []
            for axis, point in zip(axes, observations):
                if point is None:
                    if descriptor[3] == "dense_complete":
                        raise HTTPException(503, "Owned-series declared axis point is missing")
                    point = {"territory": dict(member), "cellule": {"axis": axis},
                             "observation_period": None, "status": "not_available",
                             "missing_reason": None, "sources": []}
                    if project_value:
                        point["value"] = None
                points.append(point)
            availability = "complete" if all(point["status"] == "measured" for point in points) else "incomplete"
        rows.extend(fact_row(territory=point["territory"], cellule=point["cellule"],
                             value=point.get("value"), value_projected=project_value,
                             status=point["status"],
                             unit=descriptor[5], observation_period=point["observation_period"],
                             availability=availability, completeness=descriptor[3],
                             missing_reason=point["missing_reason"],
                             state_role=point.get("state_role"), sources=point["sources"])
                    for point in points)
    desc = {"dataset_id": route[0], "theme_id": descriptor[10], "axis_kind": descriptor[0],
        "axis_values": descriptor[1], "axis_numeric_values": descriptor[2],
        "completeness": descriptor[3], "absence_rule": absence_rule(descriptor[12]),
        "label": descriptor[4], "unit": descriptor[5], "direction": descriptor[6],
        "descriptor_version": descriptor[7], "allowed_levels": descriptor[8],
        "comparison_point": descriptor[9], "observation_period_kind": descriptor[11]}
    return {"resource": item.resource, "target": item.target.model_dump(),
        "cohort": cohort.envelope(),
        "content_version": marker[0], "reference_content_version": marker[1],
        "descriptor": desc, "result": rows}


def _legacy_series_context(conn, item, cohort):
    publication = live_resource_publication(conn, item.resource, "ordered_series")
    reference_version = live_territory_reference_version(
        conn, expected_content_version=cohort.reference_content_version)
    row = conn.execute("""SELECT s.content_version,s.reference_content_version
        FROM table_publication s WHERE s.table_name='ordered_series'""").fetchone()
    marker = (row[0], row[1], reference_version) if row else None
    if not marker or not marker[0]:
        publication_unavailable("ordered_series", "Series publication is unavailable or incompatible")
    if (not marker[1] or not marker[2] or marker[1] != marker[2]
            or marker[1] != cohort.reference_content_version
            or publication.reference_content_version != marker[1]):
        raise HTTPException(503, "Series publication is unavailable or incompatible")
    descriptor = conn.execute("""SELECT axis_kind,axis_values,completeness,comparison_point,label,unit,
        direction,source_id,vintage_id,descriptor_version,allowed_levels
        FROM series_descriptor WHERE indicator_id=%s""", (item.resource,)).fetchone()
    if not descriptor:
        raise HTTPException(503, "Series descriptor is unavailable")
    if item.target.type not in descriptor[10]:
        raise HTTPException(422, "Series is not declared for this cohort level")
    axes = _selected_axis_values(item, descriptor[0], descriptor[1])
    if not axes:
        raise HTTPException(422, "Series coordinate selection is empty")
    return marker, descriptor, axes


def preflight_legacy_series_cohort(conn, item, resource, cohort, fields, work_budget):
    marker, descriptor, axes = _legacy_series_context(conn, item, cohort)
    axis_work = len(cohort.members) * len(axes)
    remaining = work_budget - len(cohort.members) - axis_work
    if remaining < 0:
        raise HTTPException(413, "Cohort ordered-series axes exceed the bounded work limit")
    params = (item.resource, item.target.type, cohort.territory_ids, axes)
    facts = _bounded_count(conn, """SELECT 1 FROM ordered_series o
        WHERE o.indicator_id=%s AND o.territory_type=%s AND o.territory_id=ANY(%s::text[])
          AND o.axis_value=ANY(%s::text[])""",
        params, axis_work, "Cohort ordered-series facts exceed the bounded work limit")
    if descriptor[2] == "dense_complete" and facts != len(cohort.members) * len(axes):
        raise HTTPException(503, "Series cohort is incomplete")
    # The legacy series contract has one descriptor-owned source/vintage per point.
    if not descriptor[7] or not descriptor[8]:
        raise HTTPException(503, "Series source provenance is unavailable")
    if facts > remaining:
        raise HTTPException(413, "Cohort ordered-series provenance exceeds the bounded work limit")
    return max(1, len(cohort.members) + axis_work + facts)


def read_legacy_series_cohort(conn, item, resource, cohort, fields):
    marker, descriptor, axes = _legacy_series_context(conn, item, cohort)
    project_value = fields is None or "value" in fields
    cursor = conn.execute("""SELECT o.territory_id,o.territory_type,t.name,o.axis_value,o.observation_period,
        CASE WHEN %s THEN o.value ELSE NULL::double precision END AS value,o.status,o.source_id,o.vintage_id,
        sd.name AS source_name,v.version,v.reference_date,v.publication_date
        FROM ordered_series o JOIN territory_reference t
          ON t.territory_id=o.territory_id AND t.territory_type=o.territory_type
        LEFT JOIN source_dataset sd ON sd.source_id=o.source_id
        LEFT JOIN source_vintage v ON v.source_id=o.source_id AND v.vintage_id=o.vintage_id
        WHERE o.indicator_id=%s AND o.territory_type=%s AND o.territory_id=ANY(%s::text[])
          AND o.axis_value=ANY(%s::text[])
        ORDER BY o.territory_id,array_position(%s::text[],o.axis_value)""",
        (project_value, item.resource, item.target.type, cohort.territory_ids, axes,
         list(descriptor[1])))
    names = [column.name for column in cursor.description]
    by_member = {}
    for raw in cursor.fetchall():
        row = dict(zip(names, raw))
        if not row["version"]:
            raise HTTPException(503, "Series source provenance is unavailable")
        points = by_member.setdefault(row["territory_id"], {})
        if row["axis_value"] in points:
            raise HTTPException(503, "Series contains duplicate axis facts")
        point = {"cellule": {"axis": row["axis_value"]}, "status": cellule_status(row["status"]),
            "observation_period": row["observation_period"],
            "sources": [source_record(source_id=row["source_id"],
                name=row["source_name"], vintage_id=row["vintage_id"],
                version=row["version"], reference_date=row["reference_date"],
                publication_date=row["publication_date"])]}
        if project_value:
            point["value"] = row["value"]
        points[row["axis_value"]] = point
    rows = []
    for member in cohort.members:
        actual = by_member.get(member["id"], {})
        if descriptor[2] == "dense_complete" and set(actual) != set(axes):
            raise HTTPException(503, "Series cohort is incomplete")
        points = []
        for axis in axes:
            point = actual.get(axis)
            if point is None:
                point = {"cellule": {"axis": axis}, "status": "not_available", "observation_period": None,
                         "sources": [source_record(source_id=descriptor[7],
                             vintage_id=descriptor[8])]}
                if project_value:
                    point["value"] = None
            points.append(point)
        availability = "complete" if all(p["status"] == "measured" for p in points) else "incomplete"
        rows.extend(fact_row(territory=dict(member), cellule=point["cellule"],
                             value=point.get("value"), value_projected=project_value,
                             status=point["status"],
                             unit=descriptor[5], observation_period=point["observation_period"],
                             availability=availability, completeness=descriptor[2],
                             sources=point["sources"])
                    for point in points)
    desc = {"axis_kind": descriptor[0], "axis_values": descriptor[1],
        "completeness": descriptor[2], "comparison_point": descriptor[3],
        "label": descriptor[4], "unit": descriptor[5], "direction": descriptor[6],
        "source_id": descriptor[7], "vintage_id": descriptor[8],
        "descriptor_version": descriptor[9], "allowed_levels": descriptor[10]}
    return {"resource": item.resource, "target": item.target.model_dump(),
        "cohort": cohort.envelope(),
        "content_version": marker[0], "reference_content_version": marker[1],
        "descriptor": desc, "result": rows}


def _collection_context(conn, item, cohort, descriptor):
    from api.observed_collections import collection_marker

    if item.target.type not in descriptor["allowed_levels"]:
        raise HTTPException(422, "Collection is not declared for this cohort level")
    marker = collection_marker(conn, descriptor)
    if marker["reference_content_version"] != cohort.reference_content_version:
        raise HTTPException(503, "Observed collection publication is incompatible with the cohort")
    coordinates = item.coordinates or {}
    if live_resource_publication(conn, item.resource, "collection").storage == "cellule":
        # The registry pointer decides the store: a Cellule resource's categories are
        # its declared detail axis, never the legacy observed_collection_category rows.
        state = _cellule_collection_state(conn, item.resource)
        if state is None:
            publication_unavailable("collection", "Observed collection publication is missing or incompatible")
        categories = [(entry["detail"], entry.get("label"), int(entry["ordinal"]), None,
                       entry.get("rider_label"))
                      for entry in sorted(state.get("detail_axis") or [],
                                          key=lambda entry: int(entry["ordinal"]))]
    else:
        categories = conn.execute("""SELECT detail_key,label,ordinal,source_id,rider_label
            FROM observed_collection_category WHERE indicator_id=%s ORDER BY ordinal""",
            (item.resource,)).fetchall()
    if not categories:
        raise HTTPException(503, "Collection coordinate descriptor is unavailable")
    details = [row[0] for row in categories]
    selected_details = [key for key in details
                        if "detail" not in coordinates and "membership" not in coordinates
                        or key in coordinates.get("detail", coordinates.get("membership", []))]
    if not selected_details:
        raise HTTPException(422, "Collection coordinate selection is empty")
    periods = None
    if descriptor["kind"] == "period_detail":
        if "period" in coordinates:
            periods = coordinates["period"]
    return marker, categories, selected_details, periods


def preflight_period_detail_cohort(conn, item, resource, descriptor, cohort, fields, work_budget):
    pub = live_resource_publication(conn, item.resource, "collection")
    if pub.storage == "cellule":
        return _preflight_period_detail_cohort_cellule(conn, item, resource, descriptor, cohort, fields, work_budget)
    _marker, _categories, details, periods = _collection_context(conn, item, cohort, descriptor)
    remaining = work_budget - len(cohort.members)
    clauses = ["indicator_id=%s", "territory_type=%s", "territory_id=ANY(%s::text[])",
               "detail_key=ANY(%s::text[])"]
    params = [item.resource, item.target.type, cohort.territory_ids, details]
    if periods is not None:
        clauses.append("observation_period=ANY(%s::text[])")
        params.append(periods)
    facts = _bounded_count(conn, "SELECT 1 FROM period_detail_observation WHERE " + " AND ".join(clauses),
        tuple(params), remaining, "Cohort period/detail facts exceed the bounded work limit")
    if facts:
        return max(1, len(cohort.members) + facts * 2)
    return max(1, len(cohort.members))


def read_period_detail_cohort(conn, item, resource, descriptor, cohort, fields):
    pub = live_resource_publication(conn, item.resource, "collection")
    if pub.storage == "cellule":
        return _read_period_detail_cohort_cellule(conn, item, resource, descriptor, cohort, fields)
    marker, _categories, details, periods = _collection_context(conn, item, cohort, descriptor)
    project_value = fields is None or "value" in fields
    params = [project_value, item.resource, cohort.territory_type, cohort.territory_ids, details]
    period_clause = ""
    if periods is not None:
        period_clause = " AND o.observation_period=ANY(%s::text[])"
        params.append(periods)
    cursor = conn.execute("""SELECT o.territory_id,o.detail_key,c.label,o.observation_period,
        CASE WHEN %s THEN o.value ELSE NULL::double precision END AS value,o.source_id,sd.name AS source_name,
        o.vintage_id,v.version,v.reference_date,v.publication_date,c.ordinal
        FROM period_detail_observation o JOIN observed_collection_category c USING(indicator_id,detail_key)
        JOIN source_dataset sd ON sd.source_id=o.source_id
        JOIN source_vintage v ON v.source_id=o.source_id AND v.vintage_id=o.vintage_id
        WHERE o.indicator_id=%s AND o.territory_type=%s AND o.territory_id=ANY(%s::text[])
          AND o.detail_key=ANY(%s::text[])""" + period_clause + " ORDER BY o.territory_id,o.observation_period,c.ordinal",
        tuple(params))
    names = [column.name for column in cursor.description]
    entries = {}
    for raw in cursor.fetchall():
        row = dict(zip(names, raw))
        entry = {"cellule": {"detail": row["detail_key"]}, "label": row["label"],
            "observation_period": row["observation_period"], "status": "measured",
            "sources": [source_record(source_id=row["source_id"], name=row["source_name"],
                vintage_id=row["vintage_id"], version=row["version"],
                reference_date=row["reference_date"],
                publication_date=row["publication_date"])]}
        if project_value:
            entry["value"] = row["value"]
        entries.setdefault(row["territory_id"], []).append(entry)
    rows = []
    for member in cohort.members:
        member_rows = entries.get(member["id"], [])
        rows.extend(fact_row(territory=dict(member), cellule=entry["cellule"],
                             value=entry.get("value"), value_projected=project_value,
                             status=entry["status"],
                             label=entry["label"], unit=descriptor["unit"],
                             observation_period=entry["observation_period"],
                             availability="observed" if member_rows else "no_record",
                             completeness="observed_sparse",
                             sources=entry["sources"])
                    for entry in member_rows)
    return {"resource": item.resource, "target": item.target.model_dump(),
        "cohort": cohort.envelope(),
        "content_version": marker["content_version"],
        "reference_content_version": marker["reference_content_version"],
        "descriptor": descriptor, "result": rows}


def _cellule_collection_state(conn, indicator_id):
    import json
    row = cellule_store.declared_descriptor(conn, indicator_id)
    if row is None:
        return None
    descriptor = json.loads(row["descriptor"]) if isinstance(row["descriptor"], str) else row["descriptor"]
    descriptor = dict(descriptor)
    descriptor.setdefault("indicator_id", indicator_id)
    descriptor["_content_version"] = row["content_version"]
    descriptor["_reference_content_version"] = row["reference_content_version"]
    return descriptor


def _collection_detail_maps(state):
    axis = state.get("detail_axis") or []
    by_ordinal = {int(entry["ordinal"]): entry for entry in axis}
    by_key = {str(entry["detail"]): entry for entry in axis}
    return by_ordinal, by_key


# (bloc-key decoding is owned by cellule_store.decode_bloc_key)


def _preflight_period_detail_cohort_cellule(conn, item, resource, descriptor, cohort, fields, work_budget):
    _marker, _categories, details, periods = _collection_context(conn, item, cohort, descriptor)
    state = _cellule_collection_state(conn, item.resource)
    if state is None:
        publication_unavailable("collection", "Observed collection publication is missing or incompatible")
    _by_ordinal, by_key = _collection_detail_maps(state)
    selected_ordinals = {int(by_key[d]["ordinal"]) for d in details if d in by_key}
    blocs = cellule_store.bloc_rows(conn, item.resource, state["_content_version"], cohort.territory_type, cohort.territory_ids)
    facts = 0
    for bloc in blocs:
        key = cellule_store.decode_bloc_key(bloc.bloc_key)
        if int(key["detail"]) not in selected_ordinals:
            continue
        if periods is not None and key["observation_period"] not in periods:
            continue
        facts += 1
    remaining = work_budget - len(cohort.members)
    if facts > remaining:
        raise HTTPException(422, "Cohort period/detail facts exceed the bounded work limit")
    if facts:
        return max(1, len(cohort.members) + facts * 2)
    return max(1, len(cohort.members))


def _read_period_detail_cohort_cellule(conn, item, resource, descriptor, cohort, fields):
    marker, _categories, details, periods = _collection_context(conn, item, cohort, descriptor)
    state = _cellule_collection_state(conn, item.resource)
    if state is None:
        publication_unavailable("collection", "Observed collection publication is missing or incompatible")
    project_value = fields is None or "value" in fields
    by_ordinal, by_key = _collection_detail_maps(state)
    selected_ordinals = {int(by_key[d]["ordinal"]) for d in details if d in by_key}
    blocs = cellule_store.bloc_rows(conn, item.resource, state["_content_version"], cohort.territory_type, cohort.territory_ids)
    provenance = {}
    for row in cellule_store.provenance_rows_all(conn, item.resource, cohort.territory_type, cohort.territory_ids):
        target_id, target_type, bloc_key, source_id, vintage_id, name, version, reference_date, publication_date = row
        provenance.setdefault((target_id, bloc_key), []).append(source_record(
            source_id=source_id, name=name, vintage_id=vintage_id, version=version,
            reference_date=reference_date, publication_date=publication_date))
    entries = {}
    for bloc in blocs:
        key = cellule_store.decode_bloc_key(bloc.bloc_key)
        ordinal = int(key["detail"])
        if ordinal not in selected_ordinals:
            continue
        period = key["observation_period"]
        if periods is not None and period not in periods:
            continue
        detail = by_ordinal.get(ordinal, {})
        entry = {"cellule": {"detail": detail.get("detail")}, "label": detail.get("label"),
            "observation_period": period, "status": "measured",
            "sources": provenance.get((bloc.target_id, bloc.bloc_key), [])}
        if project_value:
            entry["value"] = bloc.values[0] if bloc.values else None
        entries.setdefault(bloc.target_id, []).append(entry)
    rows = []
    for member in cohort.members:
        member_rows = sorted(entries.get(member["id"], []),
            key=lambda r: (str(r.get("observation_period") or ""), int(by_key.get(r.get("cellule", {}).get("detail"), {}).get("ordinal", 0))))
        rows.extend(fact_row(territory=dict(member), cellule=entry["cellule"],
                             value=entry.get("value"), value_projected=project_value,
                             status=entry["status"],
                             label=entry["label"], unit=descriptor["unit"],
                             observation_period=entry["observation_period"],
                             availability="observed" if member_rows else "no_record",
                             completeness="observed_sparse",
                             sources=entry["sources"])
                    for entry in member_rows)
    return {"resource": item.resource, "target": item.target.model_dump(),
        "cohort": cohort.envelope(),
        "content_version": state["_content_version"],
        "reference_content_version": state["_reference_content_version"],
        "descriptor": descriptor, "result": rows}


from api.observed_collections import _MEMBERSHIP_ANCHOR_RESOLUTION


def _membership_cohort_query_cellule():
    return """SELECT f.territory_id AS focal_id, a.territory_id AS anchor_id,
        a.territory_type AS anchor_type, a.name AS anchor_name,
        b.bloc_key, b.values, b.values_boolean, b.statuses
        FROM territory_reference f
        JOIN cellule_bloc b ON b.resource_id=%s AND b.content_version=%s
        JOIN territory_reference a ON a.territory_id=b.target_id AND a.territory_type=b.target_type
        WHERE f.territory_type=%s AND f.territory_id=ANY(%s::text[])
          AND """ + _MEMBERSHIP_ANCHOR_RESOLUTION


def _preflight_membership_cohort_cellule(conn, item, resource, descriptor, cohort, fields, work_budget):
    _marker, _categories, details, _periods = _collection_context(conn, item, cohort, descriptor)
    state = _cellule_collection_state(conn, item.resource)
    if state is None:
        publication_unavailable("collection", "Observed collection publication is missing or incompatible")
    _by_ordinal, by_key = _collection_detail_maps(state)
    selected_ordinals = {int(by_key[d]["ordinal"]) for d in details if d in by_key}
    cursor = conn.execute(_membership_cohort_query_cellule(),
        (item.resource, state["_content_version"], cohort.territory_type, cohort.territory_ids))
    names = [column.name for column in cursor.description]
    facts = 0
    for raw in cursor.fetchall():
        row = dict(zip(names, raw))
        key = cellule_store.decode_bloc_key(row["bloc_key"])
        if int(key["detail"]) not in selected_ordinals:
            continue
        facts += 1
    remaining = work_budget - len(cohort.members)
    if facts > remaining:
        raise HTTPException(422, "Cohort membership relationships exceed the bounded work limit")
    return max(1, len(cohort.members) + facts * 2)


def _read_membership_cohort_cellule(conn, item, resource, descriptor, cohort, fields):
    marker, _categories, details, _periods = _collection_context(conn, item, cohort, descriptor)
    state = _cellule_collection_state(conn, item.resource)
    if state is None:
        publication_unavailable("collection", "Observed collection publication is missing or incompatible")
    project_rider = fields is None or "rider" in fields
    project_anchor_count = fields is None or "anchor_count" in fields
    by_ordinal, by_key = _collection_detail_maps(state)
    selected_ordinals = {int(by_key[d]["ordinal"]) for d in details if d in by_key}
    cursor = conn.execute(_membership_cohort_query_cellule(),
        (item.resource, state["_content_version"], cohort.territory_type, cohort.territory_ids))
    names = [column.name for column in cursor.description]
    by_focal = {member["id"]: [] for member in cohort.members}
    anchor_counts = {}
    provenance = {}
    # provenance keyed by (target_id, bloc_key)
    for p_row in cellule_store.provenance_rows_all(conn, item.resource):
        target_id, target_type, bloc_key, source_id, vintage_id, name, version, reference_date, publication_date = p_row
        provenance.setdefault((target_id, bloc_key), []).append(source_record(
            source_id=source_id, name=name, vintage_id=vintage_id, version=version,
            reference_date=reference_date, publication_date=publication_date))
    for raw in cursor.fetchall():
        row = dict(zip(names, raw))
        key = cellule_store.decode_bloc_key(row["bloc_key"])
        ordinal = int(key["detail"])
        if ordinal not in selected_ordinals:
            continue
        detail = by_ordinal.get(ordinal, {})
        detail_key = detail.get("detail")
        label = detail.get("label")
        values = row["values"] or []
        convention = bool(values[1]) if len(values) > 1 else False
        rider = detail.get("rider_label") if (project_rider and convention) else None
        entry = {"cellule": {"detail": detail_key}, "label": label,
                 "rider": rider, "status": "measured", "value": True,
                 "sources": provenance.get((row["anchor_id"], row["bloc_key"]), [])}
        focal_id = row["focal_id"]
        count_key = (focal_id, detail_key)
        anchor_counts[count_key] = anchor_counts.get(count_key, 0) + 1
        entry["_anchor_sort_id"] = row["anchor_id"]
        if row["anchor_id"] == focal_id:
            entry["anchor"] = None
            entry["relation"] = None
        else:
            entry["anchor"] = {"id": row["anchor_id"], "type": row["anchor_type"],
                               "name": row["anchor_name"]}
            entry["relation"] = ("covering_parent" if cohort.territory_type == "commune"
                                 else "member_anchor")
        by_focal.setdefault(focal_id, []).append(entry)
    rows = []
    for member in cohort.members:
        member_rows = by_focal.get(member["id"], [])
        # Legacy order: f.territory_id (grouped by member), c.ordinal, a.territory_id.
        member_rows.sort(key=lambda e: (int(by_key.get(e["cellule"]["detail"], {}).get("ordinal", 0)),
                                        e.get("_anchor_sort_id") or ""))
        availability = "observed" if member_rows else "no_record"
        rows.extend(fact_row(territory=dict(member), cellule=entry["cellule"],
                             label=entry["label"], unit=descriptor["unit"],
                             availability=availability, completeness="observed_sparse",
                             anchor_count=(anchor_counts[(member["id"],
                                                          entry["cellule"]["detail"])]
                                           if project_anchor_count else None),
                             anchor=entry["anchor"], relation=entry["relation"],
                             rider=(entry["rider"] if project_rider else None),
                             status=entry["status"], value=entry["value"],
                             sources=entry["sources"])
                    for entry in member_rows)
    return {"resource": item.resource, "target": item.target.model_dump(),
        "cohort": cohort.envelope(),
        "content_version": state["_content_version"],
        "reference_content_version": state["_reference_content_version"],
        "descriptor": descriptor, "result": rows}


def _membership_cohort_query(projection):
    return f"""SELECT {projection}
        FROM territory_reference f
        JOIN anchored_membership m ON m.indicator_id=%s
        JOIN territory_reference a ON a.territory_id=m.territory_id
        JOIN observed_collection_category c
          ON c.indicator_id=m.indicator_id AND c.detail_key=m.detail_key
        JOIN source_dataset sd ON sd.source_id=m.source_id
        JOIN source_vintage v ON v.source_id=m.source_id AND v.vintage_id=m.vintage_id
        WHERE f.territory_type=%s AND f.territory_id=ANY(%s::text[])
          AND m.detail_key=ANY(%s::text[]) AND """ + _MEMBERSHIP_ANCHOR_RESOLUTION


def preflight_membership_cohort(conn, item, resource, descriptor, cohort, fields, work_budget):
    pub = live_resource_publication(conn, item.resource, "collection")
    if pub.storage == "cellule":
        return _preflight_membership_cohort_cellule(conn, item, resource, descriptor, cohort, fields, work_budget)
    _marker, _categories, details, _periods = _collection_context(conn, item, cohort, descriptor)
    remaining = work_budget - len(cohort.members)
    facts = _bounded_count(conn, _membership_cohort_query("1"),
        (item.resource, item.target.type, cohort.territory_ids, details), remaining,
        "Cohort membership relationships exceed the bounded work limit")
    return max(1, len(cohort.members) + facts * 2)


def read_membership_cohort(conn, item, resource, descriptor, cohort, fields):
    pub = live_resource_publication(conn, item.resource, "collection")
    if pub.storage == "cellule":
        return _read_membership_cohort_cellule(conn, item, resource, descriptor, cohort, fields)
    marker, _categories, details, _periods = _collection_context(conn, item, cohort, descriptor)
    project_rider = fields is None or "rider" in fields
    project_anchor_count = fields is None or "anchor_count" in fields
    projection = """f.territory_id AS focal_id,a.territory_id AS anchor_id,a.territory_type AS anchor_type,
        a.name AS anchor_name,m.detail_key,c.label,
        CASE WHEN %s AND m.convention_valant_ort THEN c.rider_label ELSE NULL END AS rider,
        m.source_id,sd.name AS source_name,m.vintage_id,v.version,v.reference_date,v.publication_date,
        c.ordinal"""
    cursor = conn.execute(_membership_cohort_query(projection) +
        " ORDER BY f.territory_id,c.ordinal,a.territory_id",
        (project_rider, item.resource, item.target.type, cohort.territory_ids, details))
    names = [column.name for column in cursor.description]
    by_focal = {member["id"]: [] for member in cohort.members}
    anchor_counts = {}
    for raw in cursor.fetchall():
        row = dict(zip(names, raw))
        result = by_focal[row["focal_id"]]
        entry = {"cellule": {"detail": row["detail_key"]}, "label": row["label"],
                 "rider": row["rider"], "status": "measured", "value": True,
                 "sources": [source_record(source_id=row["source_id"],
                     name=row["source_name"], vintage_id=row["vintage_id"],
                     version=row["version"], reference_date=row["reference_date"],
                     publication_date=row["publication_date"])]}
        key = (row["focal_id"], row["detail_key"])
        anchor_counts[key] = anchor_counts.get(key, 0) + 1
        if row["anchor_id"] == row["focal_id"]:
            entry["anchor"] = None
            entry["relation"] = None
        else:
            entry["anchor"] = {"id": row["anchor_id"], "type": row["anchor_type"],
                               "name": row["anchor_name"]}
            entry["relation"] = ("covering_parent" if item.target.type == "commune"
                                 else "member_anchor")
        result.append(entry)

    rows = []
    for member in cohort.members:
        member_rows = by_focal[member["id"]]
        availability = "observed" if member_rows else "no_record"
        rows.extend(fact_row(territory=dict(member), cellule=entry["cellule"],
                             label=entry["label"], unit=descriptor["unit"],
                             availability=availability, completeness="observed_sparse",
                             anchor_count=(anchor_counts[(member["id"],
                                                          entry["cellule"]["detail"])]
                                           if project_anchor_count else None),
                             anchor=entry["anchor"], relation=entry["relation"],
                             rider=(entry["rider"] if project_rider else None),
                             status=entry["status"], value=entry["value"],
                             sources=entry["sources"])
                    for entry in member_rows)
    return {"resource": item.resource, "target": item.target.model_dump(),
        "cohort": cohort.envelope(),
        "content_version": marker["content_version"],
        "reference_content_version": marker["reference_content_version"],
        "descriptor": descriptor, "result": rows}


# --- AEDAR Cellule cohorts (#1078) ----------------------------------------
#
# One declared Cellule projected over every published territory of a level in
# one bounded read. Both families use the same address resolver as admission,
# preflight and the per-territory reads; neither family can answer the other's
# cohort. The deprecated ``measure`` alias is not a cohort address.

_AEDAR_SUMMARY_ROW_COLUMNS = (
    "territory_id", "measure", "value", "status", "n_typequ", "n_addresses",
    "n_observed", "coverage_status", "source_id", "vintage_id", "source_url",
    "licence", "attribution", "reference_date", "publication_date",
    "source_name", "source_version")


def _aedar_cohort_address(item, resource):
    """Resolve the one declared Cellule a cohort reads, with family separation."""
    from api.aedar_models import AEDARAddressError, aedar_cohort_cellule
    try:
        return aedar_cohort_cellule(resource.resource_kind, item.coordinates, "facts")
    except AEDARAddressError as exc:
        raise HTTPException(422, str(exc)) from exc


def _aedar_cohort_marker(conn, family, cohort):
    """Read the one AEDAR publication on this snapshot and pin it to the cohort reference.

    The publication clock predicate and typed-absence classification are the
    same guards the focal AEDAR reads use; only the cohort-reference check is
    added here.
    """
    from api.aedar_models import AEDAR_SUMMARY_FAMILY
    from api.aedar_reads import (_aedar_aggregate_publication_marker,
                                 _aedar_summary_publication_marker)
    if family == AEDAR_SUMMARY_FAMILY:
        marker = _aedar_summary_publication_marker(conn)
        version, reference_version, aedar_version = marker[0], marker[2], marker[3]
    else:
        marker = _aedar_aggregate_publication_marker(conn)
        version, reference_version, aedar_version = marker[0], marker[2], marker[0]
    if reference_version != cohort.reference_content_version:
        raise HTTPException(503, "AEDAR publication is inconsistent with the cohort reference")
    return {"content_version": version, "reference_content_version": reference_version,
            "aedar_content_version": aedar_version}


def _aedar_pin(marker, family, snapshot_state):
    """One publication identity per AEDAR family per batch; a second, different
    one fails whole. The two families own distinct content clocks, so they pin
    independently — neither can be used to answer the other's cohort.
    """
    if not isinstance(snapshot_state, dict):
        return
    pins = snapshot_state.setdefault("aedar_cohort_pin", {})
    pin = pins.get(family)
    if pin is None:
        pins[family] = marker
        return
    if any(pin[key] != marker[key] for key in (
            "content_version", "reference_content_version", "aedar_content_version")):
        raise HTTPException(503, "AEDAR publication changed within the batch snapshot")


def preflight_aedar_cohort(conn, item, resource, cohort, fields, work_budget, snapshot_state=None):
    """Validate the AEDAR publication and charge the whole-level Cellule read."""
    from api.aedar_models import AEDAR_SUMMARY_FAMILY
    typequ, measure, family = _aedar_cohort_address(item, resource)
    marker = _aedar_cohort_marker(conn, family, cohort)
    _aedar_pin(marker, family, snapshot_state)
    remaining = work_budget - len(cohort.members)
    from api.aedar_reads import _cellule_store_mode
    if family == AEDAR_SUMMARY_FAMILY:
        message = "Cohort AEDAR summary facts exceed the bounded work limit"
        if _cellule_store_mode(conn):
            from api.aedar_reads import _aedar_cohort_summary_count
            facts = _bounded_value(
                _aedar_cohort_summary_count(conn, cohort.territory_type,
                                            cohort.territory_ids),
                remaining, message)
        else:
            facts = _bounded_count(conn, """SELECT 1 FROM aedar_territory_summary
                WHERE territory_type=%s AND territory_id=ANY(%s::text[]) AND measure=%s""",
                (cohort.territory_type, cohort.territory_ids, measure), remaining,
                message)
    else:
        # Charge exactly the rows the read scans: every published row of this
        # typequ in the cohort. Rows with no value for the Cellule are absent
        # from the response, but they are still scanned and still charged.
        message = "Cohort AEDAR per-cell facts exceed the bounded work limit"
        if _cellule_store_mode(conn):
            from api.aedar_reads import _aedar_cohort_fact_count
            facts = _bounded_value(
                _aedar_cohort_fact_count(conn, cohort.territory_type,
                                         cohort.territory_ids, typequ),
                remaining, message)
        else:
            facts = _bounded_count(conn, """SELECT 1 FROM aedar_territorial_aggregate
                WHERE territory_type=%s AND territory_id=ANY(%s::text[]) AND typequ=ANY(%s::text[])""",
                (cohort.territory_type, cohort.territory_ids, typequ), remaining,
                message)
    return max(1, len(cohort.members) + facts + 1)


def _aedar_summary_cohort_values(conn, cohort, measure):
    """Set-wise summary read; missing or suppressed territories are absent, never zero."""
    from api.aedar_reads import (_aedar_summary_cohort_rows, _cellule_store_mode,
                                 _AEDAR_SUMMARY_VALID_SQL, aedar_typequ_registry_size)
    if _cellule_store_mode(conn):
        rows = _aedar_summary_cohort_rows(conn, cohort.territory_type,
                                          cohort.territory_ids, measure)
    else:
        reg = aedar_typequ_registry_size()
        rows = conn.execute("""SELECT s.territory_id,s.measure,s.value,s.status,s.n_typequ,s.n_addresses,s.n_observed,
            s.coverage_status,s.source_id,s.vintage_id,s.source_url,s.licence,s.attribution,
            s.reference_date,s.publication_date,sd.name AS source_name,sv.version AS source_version,
            (""" + _AEDAR_SUMMARY_VALID_SQL + """) AS valid
        FROM aedar_territory_summary s
        LEFT JOIN source_dataset sd ON sd.source_id=s.source_id
        LEFT JOIN source_vintage sv ON sv.source_id=s.source_id AND sv.vintage_id=s.vintage_id
        WHERE s.territory_type=%s AND s.territory_id=ANY(%s::text[])
          AND s.measure=ANY(%s::text[]) ORDER BY s.territory_id""",
        (reg, reg, cohort.territory_type, cohort.territory_ids, [measure])).fetchall()
    values = []
    provenance = set()
    for raw in rows:
        row = dict(zip(_AEDAR_SUMMARY_ROW_COLUMNS, raw))
        # valid is computed by _AEDAR_SUMMARY_VALID_SQL (single law) in SQL.
        valid = raw[-1]
        if not valid:
            raise HTTPException(503, "AEDAR territory cohort contains an invalid reading")
        status = row["status"]
        provenance.add(tuple(row[key] for key in ("source_id", "vintage_id", "source_url",
            "licence", "attribution", "reference_date", "publication_date")))
        if status != "available":
            continue  # suppressed reading: absent, never zero
        values.append(row)
    if len(provenance) != 1:
        raise HTTPException(503, "AEDAR territory cohort provenance is inconsistent")
    return values


def read_aedar_cohort(conn, item, resource, cohort, fields, snapshot_state=None):
    """Read one declared AEDAR Cellule over every published member of the cohort."""
    from api.aedar_models import AEDAR_SUMMARY_FAMILY
    typequ, measure, family = _aedar_cohort_address(item, resource)
    marker = _aedar_cohort_marker(conn, family, cohort)
    _aedar_pin(marker, family, snapshot_state)
    by_member = {member["id"]: member for member in cohort.members}
    values = []

    def aedar_row(territory_id, *, value, status, source):
        """One Cellule row of the one schema, plus the AEDAR reading attributes."""
        return fact_row(territory=dict(by_member[territory_id]), value=value, status=status,
                        sources=[source_record(
                            source_id=source["source_id"], name=source["source_name"],
                            vintage_id=source["vintage_id"],
                            version=source["source_version"],
                            reference_date=source["reference_date"],
                            publication_date=source["publication_date"],
                            source_url=source["source_url"], licence=source["licence"],
                            attribution=source["attribution"])])

    if family == AEDAR_SUMMARY_FAMILY:
        for row in _aedar_summary_cohort_values(conn, cohort, measure):
            cell = aedar_row(row["territory_id"], value=row["value"],
                             status=summary_status(row["status"]), source=row)
            cell.update({"n_typequ": row["n_typequ"], "n_addresses": row["n_addresses"],
                         "n_observed": row["n_observed"],
                         "coverage_status": row["coverage_status"], "statistic": "direct"})
            values.append(cell)
    else:
        from api.aedar_reads import _aedar_cohort_fact_rows, _cellule_store_mode
        if _cellule_store_mode(conn):
            rows = _aedar_cohort_fact_rows(conn, cohort.territory_type,
                                           cohort.territory_ids, typequ, measure)
        else:
            rows = conn.execute("""SELECT a.territory_id,(a.measures->>%s)::double precision AS value,
                a.n_addresses,a.n_observed,a.coverage_status,a.source_id,a.vintage_id,a.source_url,
                a.licence,a.attribution,a.reference_date,a.publication_date,
                sd.name AS source_name,sv.version AS source_version
            FROM aedar_territorial_aggregate a
            LEFT JOIN source_dataset sd ON sd.source_id=a.source_id
            LEFT JOIN source_vintage sv ON sv.source_id=a.source_id AND sv.vintage_id=a.vintage_id
            WHERE a.territory_type=%s AND a.territory_id=ANY(%s::text[]) AND a.typequ=ANY(%s::text[])
            ORDER BY a.territory_id""",
            (measure, cohort.territory_type, cohort.territory_ids, typequ)).fetchall()
        names = ["territory_id", "value", "n_addresses", "n_observed",
                 "coverage_status", "source_id", "vintage_id", "source_url",
                 "licence", "attribution", "reference_date", "publication_date",
                 "source_name", "source_version"]
        provenance = set()
        for raw in rows:
            row = dict(zip(names, raw))
            value = row["value"]
            if value is None or not isfinite(value):
                continue  # uncovered or suppressed cell: absent, never zero
            provenance.add(tuple(row[key] for key in ("source_id", "vintage_id", "source_url",
                "licence", "attribution", "reference_date", "publication_date")))
            cell = aedar_row(row["territory_id"], value=value, status="measured", source=row)
            cell.update({"n_addresses": row["n_addresses"], "n_observed": row["n_observed"],
                         "coverage_status": row["coverage_status"]})
            values.append(cell)
        if len(provenance) != 1:
            raise HTTPException(503, "AEDAR per-cell cohort provenance is inconsistent")
    return {"resource": item.resource, "target": item.target.model_dump(),
        "family": family, "cellule": {"measure": measure, **({"typequ": typequ} if typequ else {})},
        "cohort": cohort.envelope(), "content_version": marker["content_version"],
        "reference_content_version": marker["reference_content_version"],
        "aedar_content_version": marker["aedar_content_version"], "result": values}


def _cohort_reader(layout):
    """The reader name a layout selects.

    A collection layout names its published kind (``period_detail`` or
    ``anchored_membership``) in ``shape``, which is what ``read_cohort``
    dispatches on; the Cellule store names its declared shape the same way. A
    shape it does not yet project keeps the classified 503 rather than borrowing
    a legacy table.
    """
    if layout.store in {CELLULE, COLLECTION}:
        return layout.shape
    return layout.store


def preflight_cohort(conn, item, resource, cohort, fields, work_budget, snapshot_state=None):
    """Validate the native publication and actual bounded work before any read."""
    if resource.resource_kind == "indicator":
        layout = read_layout(conn, item, resource)
        reader = _cohort_reader(layout)
        if reader == "owned_series":
            return preflight_owned_series_cohort(conn, item, resource, cohort, fields, work_budget)
        if reader == "scalar":
            return preflight_scalar_cohort(conn, item, resource, cohort, fields, work_budget)
        if reader == "declared_profile":
            return preflight_profile_cohort(conn, item, resource, cohort, fields, work_budget)
        if reader == "legacy_series":
            return preflight_legacy_series_cohort(conn, item, resource, cohort, fields, work_budget)
        if reader == "period_detail":
            return preflight_period_detail_cohort(conn, item, resource, layout.collection,
                                                  cohort, fields, work_budget)
        if reader == "anchored_membership":
            return preflight_membership_cohort(conn, item, resource, layout.collection,
                                               cohort, fields, work_budget)
        raise HTTPException(503, "Cohort facts are unavailable for this published resource shape")
    if resource.resource_kind in {"aedar_source_grain", "aedar_territory_summary"}:
        return preflight_aedar_cohort(conn, item, resource, cohort, fields, work_budget,
                                      snapshot_state)
    raise HTTPException(503, "Cohort facts are unavailable for this published resource shape")


def read_cohort(conn, item, resource, cohort, fields, snapshot_state=None):
    if resource.resource_kind == "indicator":
        layout = read_layout(conn, item, resource)
        reader = _cohort_reader(layout)
        if reader == "owned_series":
            return read_owned_series_cohort(conn, item, resource, cohort, fields)
        if reader == "scalar":
            return read_scalar_cohort(conn, item, resource, cohort, fields)
        if reader == "declared_profile":
            return read_profile_cohort(conn, item, resource, cohort, fields)
        if reader == "legacy_series":
            return read_legacy_series_cohort(conn, item, resource, cohort, fields)
        if reader == "period_detail":
            return read_period_detail_cohort(conn, item, resource, layout.collection,
                                             cohort, fields)
        if reader == "anchored_membership":
            return read_membership_cohort(conn, item, resource, layout.collection,
                                          cohort, fields)
    if resource.resource_kind in {"aedar_source_grain", "aedar_territory_summary"}:
        return read_aedar_cohort(conn, item, resource, cohort, fields, snapshot_state)
    raise HTTPException(503, "Cohort facts are unavailable for this published resource shape")
