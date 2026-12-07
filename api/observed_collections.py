"""Bounded reads of published sparse period/detail collections."""
import json

from fastapi import HTTPException
from statistics import median
from math import isfinite

from api import cellule_store
from api.field_selection import normalize_field_selection
from api.publication_outcomes import publication_unavailable
from api.read_rows import absence_rule, fact_row, source_record, territory_identity
from api.resource_publication import (live_resource_publication,
                                       live_territory_reference_version)
# One anchor-set law for membership reads (snapshot + cohort, legacy + Cellule).
# a = anchor territory row, f = focal territory row. Same law as cohort membership
# reads: self; commune -> its EPCI; EPCI -> member communes; departement ->
# communes and EPCIs having a member commune in it; region -> all.
_MEMBERSHIP_ANCHOR_RESOLUTION = """(
            a.territory_id=f.territory_id
            OR (f.territory_type='commune' AND a.territory_id=(
                SELECT epci_id FROM territory_reference WHERE territory_id=f.territory_id
                  AND territory_type='commune'))
            OR (f.territory_type='epci' AND a.territory_type='commune' AND a.epci_id=f.territory_id)
            OR (f.territory_type='departement' AND (
                (a.territory_type='commune' AND a.department_id=f.territory_id)
                OR (a.territory_type='epci' AND EXISTS(
                    SELECT 1 FROM territory_reference member
                    WHERE member.epci_id=a.territory_id AND member.department_id=f.territory_id))))
            OR f.territory_type='region')"""


def collection_descriptors(conn, *, indicator_id=None, theme_id=None):
    """One source per resource, decided by the registry (storage)."""
    storage = {}
    if conn.execute("SELECT to_regclass('resource_publication')").fetchone()[0]:
        cur = conn.execute(
            """SELECT resource_id, COALESCE(to_jsonb(p)->>'storage','legacy')
               FROM resource_publication p
               WHERE retired=false
                 AND (%s::text IS NULL OR resource_id=%s)""",
            (indicator_id, indicator_id))
        storage = {row[0]: row[1] for row in cur.fetchall()}

    rows = []
    if conn.execute("SELECT to_regclass('observed_collection_descriptor')").fetchone()[0]:
        cursor = conn.execute("""SELECT indicator_id,theme_id,kind,label,unit,descriptor_version,
        allowed_levels,comparison_detail,comparison_period,direction
        FROM observed_collection_descriptor WHERE (%s::text IS NULL OR indicator_id=%s)
          AND (%s::text IS NULL OR theme_id=%s) ORDER BY indicator_id""",
        (indicator_id, indicator_id, theme_id, theme_id))
        names = [column.name for column in cursor.description]
        for row in cursor.fetchall():
            descriptor = dict(zip(names, row))
            if storage.get(descriptor["indicator_id"]) == "cellule":
                continue
            rows.append(descriptor)

    if conn.execute("SELECT to_regclass('cellule_resource_descriptor')").fetchone()[0]:
        cursor = conn.execute("""SELECT d.resource_id, d.descriptor
            FROM cellule_resource_descriptor d
            JOIN resource_publication p ON p.resource_id = d.resource_id AND p.content_version = d.content_version
            WHERE p.storage='cellule' AND NOT p.retired
              AND (%s::text IS NULL OR d.resource_id=%s)""",
            (indicator_id, indicator_id))
        for resource_id, descriptor in cursor.fetchall():
            if isinstance(descriptor, str):
                descriptor = json.loads(descriptor)
            kind = descriptor.get("kind")
            if kind not in ("anchored_membership", "period_detail"):
                continue
            if theme_id is not None and descriptor.get("theme_id") != theme_id:
                continue
            rows.append({
                "indicator_id": descriptor.get("indicator_id", resource_id),
                "theme_id": descriptor.get("theme_id"),
                "kind": kind,
                "label": descriptor.get("label"),
                "unit": descriptor.get("unit"),
                "descriptor_version": descriptor.get("descriptor_version"),
                "allowed_levels": descriptor.get("allowed_levels"),
                "comparison_detail": descriptor.get("comparison_detail"),
                "comparison_period": descriptor.get("comparison_period"),
                "direction": descriptor.get("direction"),
            })
    return rows


def _cellule_collection_state(conn, indicator_id):
    publication = live_resource_publication(conn, indicator_id, "collection")
    if publication.storage != "cellule":
        return None, publication
    row = cellule_store.declared_descriptor(conn, indicator_id)
    if row is None:
        publication_unavailable("collection", "Observed collection publication is missing or incompatible")
    descriptor = json.loads(row["descriptor"]) if isinstance(row["descriptor"], str) else row["descriptor"]
    descriptor = dict(descriptor)
    descriptor.setdefault("indicator_id", indicator_id)
    descriptor["_absence_rule"] = row["absence_rule"]
    descriptor["_content_version"] = row["content_version"]
    descriptor["_reference_content_version"] = row["reference_content_version"]
    return descriptor, publication


_PUBLIC_DESCRIPTOR_KEYS = ("indicator_id", "theme_id", "kind", "label", "unit",
    "descriptor_version", "allowed_levels", "comparison_detail", "comparison_period", "direction")


def _public_descriptor(descriptor):
    out = {key: descriptor.get(key) for key in _PUBLIC_DESCRIPTOR_KEYS}
    rule = descriptor.get("_absence_rule") or descriptor.get("absence_rule")
    if rule is not None:
        out["absence_rule"] = rule
    return out


def _detail_axis_map(descriptor):
    axis = descriptor.get("detail_axis") or []
    by_ordinal = {int(entry["ordinal"]): entry for entry in axis}
    by_key = {str(entry["detail"]): entry for entry in axis}
    return by_ordinal, by_key


def _provenance_by_bloc(conn, indicator_id, target_type, target_id):
    rows = cellule_store.provenance_rows_all(conn, indicator_id, target_type, [target_id])
    out = {}
    for row in rows:
        target_id_r, target_type_r, bloc_key, source_id, vintage_id, name, version, reference_date, publication_date = row
        out.setdefault(bloc_key, []).append(source_record(
            source_id=source_id, name=name, vintage_id=vintage_id, version=version,
            reference_date=reference_date, publication_date=publication_date))
    return out


def collection_marker(conn, descriptor):
    indicator = descriptor["indicator_id"]
    publication = live_resource_publication(conn, indicator, "collection")
    if publication.storage == "cellule":
        state, _publication = _cellule_collection_state(conn, indicator)
        if state is None:
            publication_unavailable("collection", "Observed collection publication is missing or incompatible")
        reference_version = live_territory_reference_version(
            conn, expected_content_version=publication.reference_content_version)
        if publication.reference_content_version != reference_version:
            raise HTTPException(503,"Observed collection publication is missing or incompatible")
        if state["kind"] not in ("period_detail","anchored_membership"):
            raise HTTPException(503,"Unknown observed collection contract")
        return {"content_version": publication.content_version,
                "reference_content_version": publication.reference_content_version}
    marker = conn.execute("""SELECT p.content_version,p.reference_content_version
        FROM observed_collection_publication p WHERE p.indicator_id=%s""", (indicator,)).fetchone()
    if not marker or not marker[0]:
        publication_unavailable("collection", "Observed collection publication is missing or incompatible")
    reference_version = live_territory_reference_version(
        conn, expected_content_version=publication.reference_content_version)
    if marker[1] != reference_version:
        raise HTTPException(503,"Observed collection publication is missing or incompatible")
    if descriptor["kind"] not in ("period_detail","anchored_membership"):
        raise HTTPException(503,"Unknown observed collection contract")
    # Full parity is enforced by the deferred publication constraint at commit.
    # Acquisition checks compatible tokens, then reads only its needed facts.
    return {"content_version":marker[0],"reference_content_version":marker[1]}


def collection_snapshot(conn, descriptor, territory_type, territory_id, *, fields=None,
                        preflight_only=False):
    if territory_type not in descriptor["allowed_levels"]:
        raise HTTPException(422,"Collection is not declared for this territory level")
    focal = conn.execute("SELECT name,territory_type FROM territory_reference WHERE territory_id=%s", (territory_id,)).fetchone()
    if not focal:
        raise HTTPException(404,"Territory not found")
    if focal[1] != territory_type:
        raise HTTPException(422,"Territory does not match its declared level")
    publication = live_resource_publication(conn, descriptor["indicator_id"], "collection")
    if publication.storage == "cellule":
        return _cellule_collection_snapshot(conn, descriptor, publication, territory_type, territory_id,
                                            focal[0], fields=fields, preflight_only=preflight_only)
    marker = collection_marker(conn,descriptor)
    if descriptor["kind"] == "anchored_membership":
        membership_fields = normalize_field_selection(fields,
            {"detail", "label", "rider", "anchor_count", "availability"})
        if preflight_only:
            work_units = membership_snapshot(conn, descriptor, territory_type, territory_id,
                focal[0], marker, preflight_only=True)
            return {**marker, "supported_fields": {
                "detail", "label", "rider", "anchor_count", "availability"},
                "work_units": work_units}
        return membership_snapshot(conn,descriptor,territory_type,territory_id,focal[0],marker,
                                   fields=membership_fields)
    selection = normalize_field_selection(fields, {"value", "status"})
    if preflight_only:
        count = conn.execute("""SELECT count(*) FROM period_detail_observation
            WHERE indicator_id=%s AND territory_id=%s AND territory_type=%s""",
            (descriptor["indicator_id"], territory_id, territory_type)).fetchone()[0]
        return {**marker, "supported_fields": {"value", "status"}, "work_units": int(count)}
    project_value = selection is None or "value" in selection
    rows = conn.execute("""SELECT o.detail_key,c.label,o.observation_period,
        CASE WHEN %s THEN o.value ELSE NULL::double precision END AS value,o.source_id,
        sd.name,o.vintage_id,v.version,v.reference_date,v.publication_date
        FROM period_detail_observation o JOIN observed_collection_category c USING(indicator_id,detail_key)
        JOIN source_dataset sd ON sd.source_id=o.source_id
        JOIN source_vintage v ON v.source_id=o.source_id AND v.vintage_id=o.vintage_id
        WHERE o.indicator_id=%s AND o.territory_id=%s AND o.territory_type=%s
        ORDER BY o.observation_period,c.ordinal""", (project_value,descriptor["indicator_id"],territory_id,territory_type)).fetchall()
    territory = territory_identity(territory_id, territory_type, focal[0])
    entries = [fact_row(territory=territory, cellule={"detail": key}, label=label,
        unit=descriptor["unit"], observation_period=period,
        value=value if project_value else None, value_projected=project_value, status="measured",
        availability="observed" if rows else "no_record",
        completeness="observed_sparse",
        sources=[source_record(source_id=source_id, name=source_name,
            vintage_id=vintage_id, version=version, reference_date=reference_date,
            publication_date=publication_date)])
        for key,label,period,value,source_id,source_name,vintage_id,version,reference_date,publication_date in rows]
    return {**descriptor,**marker,"availability":"observed" if rows else "no_record",
            "completeness":"observed_sparse","result": entries}


def _cellule_collection_snapshot(conn, descriptor, publication, territory_type, territory_id, focal_name,
                                 *, fields=None, preflight_only=False):
    state, _publication = _cellule_collection_state(conn, descriptor["indicator_id"])
    if state is None:
        publication_unavailable("collection", "Observed collection publication is missing or incompatible")
    marker = collection_marker(conn, state)
    if state["kind"] == "anchored_membership":
        membership_fields = normalize_field_selection(fields,
            {"detail", "label", "rider", "anchor_count", "availability"})
        if preflight_only:
            anchors = _membership_anchor_targets(conn, territory_type, territory_id)
            ids_by_type = {}
            for anchor_id, anchor_type, _name in anchors:
                ids_by_type.setdefault(anchor_type, []).append(anchor_id)
            work_units = sum(
                int(cellule_store.bloc_count(conn, state["indicator_id"], state["_content_version"],
                                             target_type=anchor_type, target_ids=ids))
                for anchor_type, ids in ids_by_type.items())
            return {**marker, "supported_fields": {
                "detail", "label", "rider", "anchor_count", "availability"},
                "work_units": work_units}
        return _cellule_membership_snapshot(conn, state, territory_type, territory_id, focal_name, marker,
                                            fields=membership_fields)
    selection = normalize_field_selection(fields, {"value", "status"})
    if preflight_only:
        count = cellule_store.bloc_count(conn, state["indicator_id"], state["_content_version"], territory_type, [territory_id])
        return {**marker, "supported_fields": {"value", "status"}, "work_units": int(count)}
    project_value = selection is None or "value" in selection
    by_ordinal, by_key = _detail_axis_map(state)
    blocs = cellule_store.bloc_rows(conn, state["indicator_id"], state["_content_version"], territory_type, [territory_id])
    provenance = _provenance_by_bloc(conn, state["indicator_id"], territory_type, territory_id)
    territory = territory_identity(territory_id, territory_type, focal_name)
    entries = []
    for bloc in blocs:
        key_parts = cellule_store.decode_bloc_key(bloc.bloc_key)
        ordinal = int(key_parts["detail"])
        period = key_parts["observation_period"]
        detail = by_ordinal.get(ordinal, {})
        value = bloc.values[0] if bloc.values else None
        sources = provenance.get(bloc.bloc_key, [])
        entries.append(fact_row(territory=territory, cellule={"detail": detail.get("detail")},
            label=detail.get("label"), unit=state["unit"], observation_period=period,
            value=value if project_value else None, value_projected=project_value, status="measured",
            availability="observed", completeness="observed_sparse", sources=sources))
    def _sort_key(row):
        detail_key = row.get("cellule", {}).get("detail")
        ord_val = by_key.get(detail_key, {}).get("ordinal", 0)
        return (str(row.get("observation_period") or ""), int(ord_val) if ord_val is not None else 0)
    entries = sorted(entries, key=_sort_key)
    result = {**_public_descriptor(state),
              **marker, "availability": "observed" if entries else "no_record",
              "completeness": "observed_sparse", "result": entries}
    return result


def _membership_anchor_targets(conn, territory_type, territory_id):
    """Anchor territories for one focal, one law for legacy and Cellule reads.

    The predicate is _MEMBERSHIP_ANCHOR_RESOLUTION (api.cohort_reads), the same
    law the cohort membership readers use: self; commune -> its EPCI;
    EPCI -> its member communes; departement -> its communes and EPCIs having a
    member commune in it; region -> all. Legacy snapshot and Cellule snapshot/
    preflight use this same predicate so they cannot diverge on the anchor set.
    """
    return conn.execute(
        """SELECT a.territory_id, a.territory_type, a.name
           FROM territory_reference f
           JOIN territory_reference a ON """ + _MEMBERSHIP_ANCHOR_RESOLUTION + """
           WHERE f.territory_id=%s AND f.territory_type=%s
           ORDER BY a.territory_id""",
        (territory_id, territory_type)).fetchall()


def _cellule_membership_snapshot(conn, state, territory_type, territory_id, focal_name, marker, *, fields=None):
    project_rider = fields is None or "rider" in fields
    project_anchor_count = fields is None or "anchor_count" in fields
    by_ordinal, by_key = _detail_axis_map(state)
    anchors = _membership_anchor_targets(conn, territory_type, territory_id)
    anchor_by_pair = {(anchor_id, anchor_type): name for anchor_id, anchor_type, name in anchors}
    ids_by_type = {}
    for anchor_id, anchor_type, _name in anchors:
        ids_by_type.setdefault(anchor_type, []).append(anchor_id)
    blocs = []
    for anchor_type, ids in ids_by_type.items():
        blocs.extend(cellule_store.bloc_rows(conn, state["indicator_id"], state["_content_version"],
                                             target_type=anchor_type, target_ids=ids))
    provenance = {}
    for anchor_type, ids in ids_by_type.items():
        for row in cellule_store.provenance_rows_all(conn, state["indicator_id"], target_type=anchor_type, target_ids=ids):
            t_id, _t_type, bloc_key, source_id, vintage_id, name, version, reference_date, publication_date = row
            provenance.setdefault((t_id, bloc_key), []).append(source_record(
                source_id=source_id, name=name, vintage_id=vintage_id, version=version,
                reference_date=reference_date, publication_date=publication_date))
    entries = []
    for bloc in blocs:
        key = (bloc.target_id, bloc.target_type)
        if key not in anchor_by_pair:
            continue
        key_parts = cellule_store.decode_bloc_key(bloc.bloc_key)
        ordinal = int(key_parts["detail"])
        detail = by_ordinal.get(ordinal, {})
        detail_key = detail.get("detail")
        label = detail.get("label")
        convention = bool(bloc.values[1]) if bloc.values and len(bloc.values) > 1 else False
        rider = detail.get("rider_label") if (project_rider and convention) else None
        entries.append({
            "detail_key": detail_key,
            "label": label,
            "rider": rider,
            "anchor_id": bloc.target_id,
            "anchor_type": bloc.target_type,
            "anchor_name": anchor_by_pair[key],
            "sources": provenance.get((bloc.target_id, bloc.bloc_key), []),
            "ordinal": int(by_key.get(detail_key, {}).get("ordinal", 0)),
        })
    # Legacy order: category ordinal, then anchor territory id.
    entries.sort(key=lambda e: (e["ordinal"], e["anchor_id"]))
    anchor_counts = {}
    result_rows = []
    territory = territory_identity(territory_id, territory_type, focal_name)
    for entry in entries:
        detail_key = entry["detail_key"]
        anchor_counts[detail_key] = anchor_counts.get(detail_key, 0) + 1
        anchor_id = entry["anchor_id"]
        result_rows.append(fact_row(
            territory=territory, cellule={"detail": detail_key}, label=entry["label"],
            unit=state["unit"], status="measured", value=True,
            availability="observed", completeness="observed_sparse",
            anchor_count=anchor_counts[detail_key] if project_anchor_count else None,
            rider=entry["rider"] if project_rider else None,
            anchor=None if anchor_id == territory_id else {
                "id": anchor_id, "type": entry["anchor_type"], "name": entry["anchor_name"]},
            relation=None if anchor_id == territory_id else (
                "covering_parent" if territory_type == "commune" else "member_anchor"),
            sources=entry["sources"]))
    if not result_rows:
        return {**_public_descriptor(state),
                **marker, "result": [], "availability": "no_record", "completeness": "observed_sparse"}
    return {**_public_descriptor(state),
            **marker, "availability": "observed", "completeness": "observed_sparse", "result": result_rows}


def collection_comparison(conn, descriptor, territory_type, territory_id, cohort_type, members,
                          fixed_context=None, fields=None, coordinates=None):
    allowed = ({"status", "reason", "selected_member_count"} if descriptor["kind"] == "anchored_membership"
               else {"status", "reason", "selected_member_count", "eligible_count", "missing_count",
                     "median", "rank", "rank_size"})
    selected = normalize_field_selection(fields, allowed)
    selected = set(allowed) if selected is None else set(selected)
    publication = live_resource_publication(conn, descriptor["indicator_id"], "collection")
    marker = collection_marker(conn,descriptor)
    if descriptor["kind"] == "anchored_membership":
        return {"indicator_id":descriptor["indicator_id"],"theme_id":descriptor["theme_id"],
                "status":"unavailable","reason":"categorical_membership_not_comparable",
                **({"selected_member_count":len(members)} if "selected_member_count" in selected else {}),**marker}
    valid = territory_type in descriptor["allowed_levels"] and cohort_type in descriptor["allowed_levels"]
    coordinates = coordinates or {}
    detail_values = coordinates.get("detail", [descriptor["comparison_detail"]])
    period_values = coordinates.get("period", [descriptor["comparison_period"]])
    if len(detail_values) != 1 or len(period_values) != 1:
        raise HTTPException(422, "Collection comparison requires one selected category and period")
    facet = (detail_values[0], str(period_values[0]))
    if fixed_context is not None and valid:
        if publication.storage == "cellule":
            result = _cellule_collection_comparison(conn, descriptor, territory_type, territory_id,
                                                    members, fixed_context, marker, selected, facet)
        else:
            result = _published_collection_comparison(conn, descriptor, territory_type, territory_id,
                                                     members, fixed_context, marker, selected, facet)
        result["source_facet"]["observation_period"] = period_values[0]
        return result
    if publication.storage == "cellule":
        return _cellule_collection_comparison_inline(conn, descriptor, territory_type, territory_id,
                                                     members, marker, selected, facet, valid)
    rows = conn.execute("""SELECT o.territory_id,o.value,o.source_id,sd.name,o.vintage_id,v.version,
        v.reference_date,v.publication_date FROM period_detail_observation o
        JOIN source_dataset sd ON sd.source_id=o.source_id
        JOIN source_vintage v ON v.source_id=o.source_id AND v.vintage_id=o.vintage_id
        WHERE o.indicator_id=%s AND o.detail_key=%s AND o.observation_period=%s
          AND o.territory_id=ANY(%s)""", (descriptor["indicator_id"],facet[0],
            facet[1],list(dict.fromkeys([*members,territory_id])))).fetchall() if valid else []
    peers = [row for row in rows if row[0] in members]
    values_by_target = {row[0]: row[1] for row in rows}
    sources = {(row[2], row[4]): {"source_id": row[2], "name": row[3], "vintage_id": row[4],
        "version": row[5], "reference_date": row[6], "publication_date": row[7]} for row in peers}
    return _collection_comparison_result(descriptor, territory_id, members, (facet[0], period_values[0]), marker, selected, valid,
                                         values_by_target, sources)


def collection_comparison_preflight(conn, descriptor, fields, fixed_context, marker):
    """Resolve collection comparison dependencies without reading published results."""
    allowed = ({"status", "reason", "selected_member_count"}
        if descriptor["kind"] == "anchored_membership" else
        {"status", "reason", "selected_member_count", "eligible_count", "missing_count",
         "median", "rank", "rank_size"})
    normalize_field_selection(fields, allowed)
    if descriptor["kind"] == "anchored_membership" or fixed_context is None:
        return marker
    publication = live_resource_publication(conn, descriptor["indicator_id"], "collection")
    if publication.storage == "cellule":
        state, _publication = _cellule_collection_state(conn, descriptor["indicator_id"])
        if state is None:
            publication_unavailable("collection",
                "Observed collection comparison publication is missing or incompatible")
        if (state["_content_version"] != marker.get("content_version")
                or state["_reference_content_version"] != marker.get("reference_content_version")):
            raise HTTPException(503, "Observed collection comparison publication is missing or incompatible")
        return marker
    storage = conn.execute("""SELECT to_regclass('observed_collection_comparison_lineage'),
        EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema()
          AND table_name='observed_collection_comparison_publication' AND column_name='lineage_complete')""").fetchone()
    if not storage or not storage[0] or not storage[1]:
        raise HTTPException(503,"Observed collection comparison lineage storage is unavailable")
    publication_row = conn.execute("""SELECT content_version,collection_content_version,
        reference_content_version,lineage_complete FROM observed_collection_comparison_publication
        WHERE indicator_id=%s""", (descriptor["indicator_id"],)).fetchone()
    if not publication_row or not publication_row[0]:
        publication_unavailable("collection",
            "Observed collection comparison publication is missing or incompatible")
    if (publication_row[1] != marker["content_version"]
            or publication_row[2] != marker["reference_content_version"] or publication_row[3] is not True):
        raise HTTPException(503,"Observed collection comparison publication is missing or incompatible")
    return marker


def _collection_comparison_result(descriptor, territory_id, members, facet, marker, selected, valid,
                                  values_by_target, sources):
    """One rank/median computation for collection comparison (shared by stores)."""
    peers = [values_by_target[m] for m in members if m in values_by_target]
    comparable = len(peers) >= 1
    enough = len(peers) >= 2
    focal = values_by_target.get(territory_id)
    rank = (1 + sum(value > focal if descriptor["direction"] == "high" else value < focal for value in peers)
            if enough and focal is not None and territory_id in members else None)
    return {"indicator_id": descriptor["indicator_id"], "theme_id": descriptor["theme_id"],
        "label": descriptor["label"], "unit": descriptor["unit"], "descriptor_version": descriptor["descriptor_version"],
        "source_facet": {"detail": facet[0], "observation_period": facet[1]},
        "direction": descriptor["direction"], "statistic": "median", "status": "available" if comparable else "unavailable",
        "reason": None if comparable else "fewer_than_two_comparable_values" if valid else "unsupported_comparison_contract",
        **({"selected_member_count": len(members)} if "selected_member_count" in selected else {}),
        **({"eligible_count": len(peers)} if "eligible_count" in selected else {}),
        **({"missing_count": len(members) - len(peers)} if "missing_count" in selected else {}),
        **({"median": median(peers) if comparable else None} if "median" in selected else {}),
        **({"rank": rank} if "rank" in selected else {}),
        **({"rank_size": len(peers) if rank is not None else None} if "rank_size" in selected else {}),
        "comparison_sources": list(sources.values()), **marker}


def _cellule_collection_comparison_inline(conn, descriptor, territory_type, territory_id, members,
                                          marker, selected, facet, valid):
    state, _publication = _cellule_collection_state(conn, descriptor["indicator_id"])
    if state is None:
        publication_unavailable("collection", "Observed collection comparison publication is missing or incompatible")
    by_ordinal, by_key = _detail_axis_map(state)
    detail_entry = by_key.get(facet[0])
    if detail_entry is None:
        return _collection_comparison_result(descriptor, territory_id, members, facet, marker,
                                             selected, valid=False, values_by_target={}, sources={})
    bloc_key = cellule_store.encode_bloc_key({"detail": int(detail_entry["ordinal"]),
                                              "observation_period": str(facet[1])})
    values_by_target = {}
    sources = {}
    if valid:
        target_ids = list(dict.fromkeys([*members, territory_id]))
        blocs = cellule_store.bloc_rows(conn, descriptor["indicator_id"], state["_content_version"], territory_type, target_ids)
        prov = cellule_store.provenance_rows_all(conn, descriptor["indicator_id"], territory_type, target_ids)
        prov_by_target = {}
        for row in prov:
            tid, _tt, bk, source_id, vintage_id, name, version, reference_date, publication_date = row
            if bk == bloc_key:
                prov_by_target.setdefault(tid, []).append(source_record(
                    source_id=source_id, name=name, vintage_id=vintage_id, version=version,
                    reference_date=reference_date, publication_date=publication_date))
        for bloc in blocs:
            if bloc.bloc_key != bloc_key:
                continue
            value = bloc.values[0] if bloc.values else None
            if value is None:
                continue
            values_by_target[bloc.target_id] = value
            for s in prov_by_target.get(bloc.target_id, []):
                sources[(s.get("source_id"), s.get("vintage_id"))] = s
    return _collection_comparison_result(descriptor, territory_id, members, facet, marker,
                                         selected, valid, values_by_target, sources)


def _cellule_collection_comparison(conn, descriptor, territory_type, territory_id, members,
                                    fixed_context, marker, selected, facet=None):
    context, group_id, group_type = fixed_context
    indicator = descriptor["indicator_id"]
    facet = facet or (descriptor["comparison_detail"], str(descriptor["comparison_period"]))
    state, _publication = _cellule_collection_state(conn, indicator)
    if state is None:
        publication_unavailable("collection", "Observed collection comparison publication is missing or incompatible")
    by_ordinal, by_key = _detail_axis_map(state)
    detail_entry = by_key.get(facet[0])
    if detail_entry is None:
        raise HTTPException(503, "Observed collection comparison publication is incomplete")
    bloc_key = cellule_store.encode_bloc_key({"detail": int(detail_entry["ordinal"]),
                                              "observation_period": str(facet[1])})
    # The one comparison read: cellule_store's primitives (also used by the scalar,
    # densite and AEDAR comparisons), narrowed to this facet's Bloc. They join the
    # live registry row, so a row of any other content version is never returned.
    group_rows = cellule_store.comparison_groups(
        conn, [indicator], context, group_id, group_type, "median" in selected, bloc_key=bloc_key)
    focal_rows = cellule_store.comparison_territory(
        conn, [indicator], context, group_id, group_type, territory_id, selected, bloc_key=bloc_key)
    lineage = cellule_store.comparison_source_rows(
        conn, [indicator], context, group_id, group_type, bloc_key=bloc_key)
    expected = set(members)
    if len(group_rows) != 1 or len(focal_rows) > 1:
        raise HTTPException(503, "Observed collection comparison publication is incomplete")
    _rid, statistic, median_value, member_count, eligible_count, missing_count, lineage_count, median_valid = group_rows[0]
    if (statistic != "median" or not median_valid or member_count != len(expected)
            or eligible_count + missing_count != member_count):
        raise HTTPException(503, "Observed collection comparison publication is incomplete")
    focal = focal_rows[0] if focal_rows else None
    if territory_id in expected:
        if not focal:
            raise HTTPException(503, "Observed collection comparison publication is stale")
        if not focal[6]:
            raise HTTPException(503, "Observed collection comparison row is invalid")
        if focal[2] == "measured" and focal[5] != eligible_count:
            raise HTTPException(503, "Observed collection comparison row is invalid")
    if (len(lineage) != lineage_count or any(row[7] != state["_content_version"] for row in lineage)
            or len({(row[1], row[2]) for row in lineage}) != len(lineage)
            or (eligible_count > 0 and not lineage)
            or any(not r[1] or not r[2] or not r[3] or not r[4] for r in lineage)):
        raise HTTPException(503, "Observed collection comparison provenance is incomplete")
    sources = [{"source_id": r[1], "name": r[3], "vintage_id": r[2], "version": r[4],
                "reference_date": r[5], "publication_date": r[6]} for r in lineage]
    comparable = eligible_count >= 1
    enough = eligible_count >= 2
    rank = focal[3] if focal and focal[2] == "measured" else None
    focal_rank_size = focal[5] if focal and rank is not None else None
    return {"indicator_id":indicator,"theme_id":descriptor["theme_id"],"label":descriptor["label"],
        "unit":descriptor["unit"],"descriptor_version":descriptor["descriptor_version"],
         "source_facet":{"detail":facet[0],"observation_period":facet[1]},
        "direction":descriptor["direction"],"statistic":"median","status":"available" if comparable else "unavailable",
        "reason":None if comparable else "fewer_than_two_comparable_values",
        **({"selected_member_count":len(expected)} if "selected_member_count" in selected else {}),
        **({"eligible_count":eligible_count} if "eligible_count" in selected else {}),
        **({"missing_count":missing_count} if "missing_count" in selected else {}),
        **({"median":median_value if comparable else None} if "median" in selected else {}),
        **({"rank":rank if enough else None} if "rank" in selected else {}),
        **({"rank_size":focal_rank_size if rank and enough else None} if "rank_size" in selected else {}),
        "comparison_sources":sources,**marker}


def _published_collection_comparison(conn, descriptor, territory_type, territory_id, members,
                                     fixed_context, marker, selected, facet=None):
    context, group_id, group_type = fixed_context
    indicator = descriptor["indicator_id"]
    facet = facet or (descriptor["comparison_detail"], str(descriptor["comparison_period"]))
    storage = conn.execute("""SELECT to_regclass('observed_collection_comparison_lineage'),
        EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema()
          AND table_name='observed_collection_comparison_publication' AND column_name='lineage_complete')""").fetchone()
    if not storage or not storage[0] or not storage[1]:
        raise HTTPException(503,"Observed collection comparison lineage storage is unavailable")
    publication = conn.execute("""SELECT content_version,collection_content_version,
        reference_content_version,group_row_count,territory_row_count,lineage_row_count,lineage_complete
        FROM observed_collection_comparison_publication WHERE indicator_id=%s""", (indicator,)).fetchone()
    if not publication or not publication[0]:
        publication_unavailable("collection",
            "Observed collection comparison publication is missing or incompatible")
    if (publication[1] != marker["content_version"]
        or publication[2] != marker["reference_content_version"]):
        raise HTTPException(503, "Observed collection comparison publication is missing or incompatible")
    if publication[6] is not True:
        raise HTTPException(503,"Observed collection comparison lineage is not complete")
    group = conn.execute("""SELECT statistic,
        CASE WHEN %s THEN median ELSE NULL::double precision END,member_count,eligible_count,missing_count,
        lineage_source_count,collection_content_version,reference_content_version,
        ((eligible_count=0 AND median IS NULL) OR (eligible_count>0 AND median IS NOT NULL
          AND median NOT IN ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8))) AS median_valid
        FROM observed_collection_comparison_group
        WHERE indicator_id=%s AND comparison_context=%s AND group_id=%s AND territory_type=%s
        AND detail_key=%s AND observation_period=%s""",
        ("median" in selected,indicator,context,group_id,group_type,*facet)).fetchone()
    focal = conn.execute("""SELECT territory_id,
        CASE WHEN %s THEN value ELSE NULL::double precision END,status,
        CASE WHEN %s THEN rank ELSE NULL::integer END,
        CASE WHEN %s THEN tie_count ELSE NULL::integer END,
        CASE WHEN %s THEN rank_size ELSE NULL::integer END,
        collection_content_version,reference_content_version,
        ((status='not_published' AND value IS NULL AND rank IS NULL AND tie_count IS NULL AND rank_size IS NULL)
         OR (status='measured' AND value IS NOT NULL AND rank IS NOT NULL AND tie_count IS NOT NULL AND rank_size IS NOT NULL
             AND rank>=1 AND rank<=rank_size AND tie_count>=1 AND tie_count<=rank_size
             AND rank_size=(SELECT eligible_count FROM observed_collection_comparison_group g
               WHERE g.indicator_id=observed_collection_comparison_territory.indicator_id
                 AND g.comparison_context=observed_collection_comparison_territory.comparison_context
                 AND g.group_id=observed_collection_comparison_territory.group_id
                 AND g.territory_type=observed_collection_comparison_territory.territory_type
                 AND g.detail_key=observed_collection_comparison_territory.detail_key
                 AND g.observation_period=observed_collection_comparison_territory.observation_period))) AS result_valid
        FROM observed_collection_comparison_territory
        WHERE indicator_id=%s AND comparison_context=%s AND group_id=%s AND territory_type=%s
        AND detail_key=%s AND observation_period=%s AND territory_id=%s""",
        ("focal_value" in selected,"rank" in selected,"rank_ties" in selected,"rank_size" in selected,
         indicator,context,group_id,group_type,*facet,territory_id)).fetchone()
    expected = set(members)
    if (not group or group[0] != "median" or not group[8]
        or group[2] != len(expected) or group[3] + group[4] != group[2]
        or publication[3] < 1 or publication[4] < 1
        or group[6:8] != (marker["content_version"], marker["reference_content_version"])):
        raise HTTPException(503, "Observed collection comparison publication is incomplete")
    if territory_id in expected:
        if (not focal or focal[0] != territory_id or
                focal[6:8] != (marker["content_version"], marker["reference_content_version"]) or not focal[8]):
            raise HTTPException(503, "Observed collection comparison publication is stale")
        valid = focal[8]
        if not valid:
            raise HTTPException(503, "Observed collection comparison row is invalid")
    lineage = conn.execute("""SELECT source_id,vintage_id,comparison_content_version
        FROM observed_collection_comparison_lineage WHERE indicator_id=%s AND comparison_context=%s
          AND group_id=%s AND territory_type=%s AND detail_key=%s AND observation_period=%s""",
        (indicator,context,group_id,group_type,*facet)).fetchall()
    if (len(lineage)!=group[5] or len(lineage)>publication[5] or
        any(row[2]!=publication[0] for row in lineage) or
        len({(row[0],row[1]) for row in lineage})!=len(lineage) or (group[3]>0 and not lineage)):
        raise HTTPException(503,"Observed collection comparison provenance is incomplete")
    sources=[]
    if lineage:
        metadata=conn.execute("""SELECT sd.source_id,sd.name,v.vintage_id,v.version,v.reference_date,v.publication_date
            FROM source_dataset sd JOIN source_vintage v ON v.source_id=sd.source_id
            WHERE (sd.source_id,v.vintage_id) IN
              (SELECT * FROM unnest(%s::text[],%s::text[])) ORDER BY sd.source_id,v.vintage_id""",
            ([row[0] for row in lineage],[row[1] for row in lineage])).fetchall()
        if (len(metadata)!=len(lineage) or
            any(not r[0] or not r[1] or not r[2] or not r[3] for r in metadata)):
            raise HTTPException(503,"Observed collection comparison source metadata is incomplete")
        sources=[{"source_id":r[0],"name":r[1],"vintage_id":r[2],"version":r[3],
                  "reference_date":r[4],"publication_date":r[5]} for r in metadata]
    # #917: the published group median is served whenever at least one member is
    # comparable (the publication already stores it); ranks stay below two.
    comparable = group[3] >= 1
    enough = group[3] >= 2
    rank = focal[3] if focal and focal[2]=="measured" else None
    return {"indicator_id":indicator,"theme_id":descriptor["theme_id"],"label":descriptor["label"],
        "unit":descriptor["unit"],"descriptor_version":descriptor["descriptor_version"],
         "source_facet":{"detail":facet[0],"observation_period":facet[1]},
        "direction":descriptor["direction"],"statistic":"median","status":"available" if comparable else "unavailable",
        "reason":None if comparable else "fewer_than_two_comparable_values",
        **({"selected_member_count":len(expected)} if "selected_member_count" in selected else {}),
        **({"eligible_count":group[3]} if "eligible_count" in selected else {}),
        **({"missing_count":group[4]} if "missing_count" in selected else {}),
        **({"median":group[1] if comparable else None} if "median" in selected else {}),
        **({"rank":rank if enough else None} if "rank" in selected else {}),
        **({"rank_size":focal[5] if rank and enough else None} if "rank_size" in selected else {}),
        "comparison_sources":sources,**marker}


def membership_snapshot(conn, descriptor, territory_type, territory_id, focal_name, marker, *, fields=None,
                        preflight_only=False):
    project_rider = fields is None or "rider" in fields
    project_anchor_count = fields is None or "anchor_count" in fields
    select_clause = "count(*)" if preflight_only else """a.territory_id,a.territory_type,a.name,m.detail_key,c.label,
        CASE WHEN %s AND m.convention_valant_ort THEN c.rider_label ELSE NULL END,
        m.source_id,sd.name,m.vintage_id,v.version,v.reference_date,v.publication_date"""
    # Same anchor-set law as the Cellule snapshot/preflight and the cohort readers
    # (_MEMBERSHIP_ANCHOR_RESOLUTION in api.cohort_reads): self; commune -> EPCI;
    # EPCI -> member communes; departement -> communes + EPCIs having a member
    # commune in it; region -> all.
    source_clause = """FROM territory_reference f
        JOIN anchored_membership m ON m.indicator_id=%s
        JOIN territory_reference a ON a.territory_id=m.territory_id
        JOIN observed_collection_category c USING(indicator_id,detail_key)
        JOIN source_dataset sd ON sd.source_id=m.source_id
        JOIN source_vintage v ON v.source_id=m.source_id AND v.vintage_id=m.vintage_id
        WHERE f.territory_id=%s AND f.territory_type=%s
          AND """ + _MEMBERSHIP_ANCHOR_RESOLUTION
    ordering = "" if preflight_only else " ORDER BY c.ordinal,a.territory_id"
    params = ((descriptor["indicator_id"], territory_id, territory_type) if preflight_only else
              (project_rider, descriptor["indicator_id"], territory_id, territory_type))
    cursor = conn.execute(f"SELECT {select_clause} {source_clause}{ordering}", params)
    if preflight_only:
        return int(cursor.fetchone()[0])
    rows = cursor.fetchall()
    anchor_counts = {}
    entries = []
    for anchor_id,anchor_type,name,detail,label,rider,source_id,source_name,vintage_id,version,reference_date,publication_date in rows:
        anchor_counts[detail] = anchor_counts.get(detail, 0) + 1
        entries.append(fact_row(
            territory=territory_identity(territory_id, territory_type, focal_name),
            cellule={"detail": detail}, label=label,
            unit=descriptor["unit"], status="measured", value=True,
            availability="observed", completeness="observed_sparse",
            anchor_count=anchor_counts[detail] if project_anchor_count else None,
            rider=rider if project_rider else None,
            anchor=None if anchor_id == territory_id else {
                "id": anchor_id, "type": anchor_type, "name": name},
            relation=None if anchor_id == territory_id else (
                "covering_parent" if territory_type == "commune" else "member_anchor"),
            sources=[source_record(source_id=source_id, name=source_name,
                vintage_id=vintage_id, version=version, reference_date=reference_date,
                publication_date=publication_date)]))
    if not entries:
        return {**descriptor, **marker, "result": [],
                "availability": "no_record", "completeness": "observed_sparse"}
    return {**descriptor,**marker,"availability":"observed","completeness":"observed_sparse",
            "result": entries}
