"""Project semantic resource requests through the retained snapshot readers.

This module owns shape/intent dispatch and coordinate projection. SQL snapshot
readers are explicit constructor dependencies so this layer never imports the
FastAPI composition root.
"""

import json
from types import SimpleNamespace

from fastapi import HTTPException

from api import cellule_store

from api.cohort_reads import preflight_cohort, read_cohort, resolve_territory_cohort
from api.profile_reads import focal_profiles
from api.publication_outcomes import (PublicationUnavailable, family_for_resource,
                                      publication_unavailable)
from api.read_rows import fact_projection, fact_row, territory_identity
from api.resource_catalogue import (ResourceCatalogue, database_resource_catalogue,
                                     default_resource_grammar)
from api.resource_publication import (live_resource_publication,
                                      live_territory_reference_version,
                                      publication_resource_id)
from api.series_axis import PublishedSeriesAxis


# The row's declared coordinate values live in ``cellule``; the two reading
# facts (period, state role) travel at row level. One map serves every resource;
# a reference point keeps its axis at top level, which the lookup honours.
_ROW_DIMENSIONS = {
    "detail": ("cellule", "detail"),
    "membership": ("cellule", "detail"),
    "sex": ("cellule", "sex"),
    "axis": ("cellule", "axis"),
    "year": ("cellule", "axis"),
    "duration_minute": ("cellule", "axis"),
    "declared_detail": ("cellule", "axis"),
    "typequ": ("cellule", "typequ"),
    "measure": ("cellule", "measure"),
    "period": ("row", "observation_period"),
    "observation_period": ("row", "observation_period"),
    "state_role": ("row", "state_role"),
}


def _row_dimension(row, axis):
    source, key = _ROW_DIMENSIONS.get(axis, ("cellule", axis))
    if source == "row" or key in row:
        return row.get(key)
    cellule = row.get("cellule")
    return cellule.get(key) if isinstance(cellule, dict) else None


def _row_matches(row, coordinates):
    """Whether one row (or one reference point) is inside the selection."""
    return all(str(_row_dimension(row, axis)) in set(values)
               for axis, values in coordinates.items())


def profile_comparison_default(conn, resource_id):
    row = conn.execute(
        "SELECT comparison_detail,comparison_sex,comparison_scalar "
        "FROM profile_descriptor WHERE indicator_id=%s", (resource_id,)).fetchone()
    return row or (None, None, None)


def fixed_profile_comparison_supported(default_detail, comparison_scalar):
    """Whether a fixed profile comparison accepts an explicit profile point.

    Scalar-backed profiles keep their linked scalar facet and reject profile
    coordinates under the fixed intent (#960); selected comparisons retain
    their existing coordinate semantics.
    """
    return comparison_scalar is None and bool(default_detail)


def profile_comparison_coordinates(item, resource, default):
    """Resolve a declared profile comparison point against its fixed cohort."""
    if ("declared_profile" not in resource.shapes or not item.coordinates
            or item.intent.kind not in {"fixed_comparison", "selected_comparison"}):
        return None
    axes = {axis for axis, _values in resource.axis_values}
    if not axes:
        axes = set(resource.axes)
    if set(item.coordinates) != axes or any(len(values) != 1
                                            for values in item.coordinates.values()):
        raise HTTPException(
            422, "Profile comparison requires one value for every declared coordinate axis")
    coordinates = {axis: values[0] for axis, values in item.coordinates.items()}
    if item.intent.kind == "fixed_comparison":
        default_detail, default_sex, comparison_scalar = default
        if not fixed_profile_comparison_supported(default_detail, comparison_scalar):
            raise HTTPException(
                422, "Fixed profile comparisons require a declared detail facet")
        if (coordinates.get("detail") == default_detail
                and coordinates.get("sex") == default_sex):
            return None
    return coordinates


class SemanticResourceReader:
    def __init__(self, *, indicator_facts_snapshot, indicator_comparison_preflight,
                 indicator_comparison_snapshot, owned_series_route,
                 owned_named_reference_snapshot, comparison_field_selection,
                 max_owned_series_provenance_per_point):
        self._indicator_facts_snapshot = indicator_facts_snapshot
        self._indicator_comparison_preflight = indicator_comparison_preflight
        self._indicator_comparison_snapshot = indicator_comparison_snapshot
        self._owned_series_route = owned_series_route
        self._owned_named_reference_snapshot = owned_named_reference_snapshot
        self._comparison_field_selection = comparison_field_selection
        self._max_owned_series_provenance_per_point = max_owned_series_provenance_per_point
        self._cohort_scopes = {}

    @staticmethod
    def _aedar_resolve(item, resource):
        """Resolve the declared Cellule address or deprecated alias to internal selectors.

        Returns ``(resolved_item, family)``. The reader's single address seam,
        backed by the same ``aedar_resolve`` admission uses; preflight and read
        both call it, hence single and batch reads share it. The resolved
        ``measure`` lives only on this in-memory copy; a measure-key string is
        not a declared address. The family returned here is what the comparison
        dispatch consumes; the lower-level AEDAR snapshots still derive their
        own family as before.
        """
        from api.aedar_models import AEDARAddressError, aedar_cohort_cellule, aedar_resolve
        if resource.resource_kind not in {"aedar_source_grain", "aedar_territory_summary"}:
            return item, None
        if item.target.kind == "territory_cohort":
            # #1078: cohorts speak declared Cellule coordinates only. Validate
            # with the one shared guard, but never rewrite the address into the
            # internal measure alias or inject a per-territory field projection.
            try:
                _typequ, _measure, family = aedar_cohort_cellule(
                    resource.resource_kind, item.coordinates, item.intent.kind)
            except AEDARAddressError as exc:
                raise HTTPException(422, str(exc)) from exc
            return item, family
        try:
            typequ, measures, family, is_alias = aedar_resolve(
                resource.resource_kind, item.coordinates, item.intent.kind)
        except AEDARAddressError as exc:
            raise HTTPException(422, str(exc)) from exc
        coordinates = dict(item.coordinates or {})
        for axis in ("typequ", "horizon", "mode", "statistic", "kind", "measure"):
            coordinates.pop(axis, None)
        if typequ is not None:
            coordinates["typequ"] = typequ
        if measures is not None:
            coordinates["measure"] = measures
        update = {"coordinates": coordinates or None}
        # A declared Cellule with no explicit field projection projects just its
        # one measure. The alias keeps its pre-#1076 envelope byte-for-byte.
        if (measures and not is_alias and item.fields is None and item.intent.kind == "facts"
                and resource.resource_kind == "aedar_source_grain"):
            update["fields"] = ["measures." + measures[0]]
        return item.model_copy(update=update), family

    @staticmethod
    def _aedar_comparison(conn, item, resource, typequ, measures, family, *,
                          preflight, snapshot_state=None):
        """One comparison dispatch for both AEDAR resources, preflight and read.

        Summary readings (declared summary family or the deprecated alias) and
        per-cell readings use the same snapshot pair; only the selector values
        differ. ``family`` comes from the single address resolver — it is never
        re-inferred from the rewritten key. Returning a work estimate only in
        preflight keeps the two phases on the same path and charges a fixed
        summary comparison for its peer group exactly like the aggregate one.
        """
        from api.aedar_reads import (_aedar_comparison_snapshot,
                                     _aedar_fixed_peer_ids_cached,
                                     _aedar_requested_rank_fields,
                                     _aedar_selected_comparison_snapshot)
        from api.aedar_models import AEDAR_SUMMARY_FAMILY
        aggregate = family == AEDAR_SUMMARY_FAMILY
        kwargs = {"preflight_only": True} if preflight else {}
        if item.intent.kind == "fixed_comparison":
            result = _aedar_comparison_snapshot(
                conn, item.target.type, item.target.id, item.intent.context,
                typequ[0] if typequ else None, measures[0], item.fields,
                resource.measure_facets, snapshot_state=snapshot_state, **kwargs)
            if not preflight:
                return result
            if aggregate and snapshot_state is not None:
                key = (item.target.type, item.target.id, item.intent.context)
                batch = snapshot_state.setdefault("aedar_fixed_aggregates", {}).setdefault(
                    key, {"measures": [], "rank_measures": [], "peer_ids": None})
                if measures[0] not in batch["measures"]:
                    batch["measures"].append(measures[0])
                if _aedar_requested_rank_fields(item.fields, aggregate=True):
                    if measures[0] not in batch["rank_measures"]:
                        batch["rank_measures"].append(measures[0])
            if aggregate or _aedar_requested_rank_fields(item.fields, aggregate=False):
                peer_ids = _aedar_fixed_peer_ids_cached(
                    conn, item.target.type, item.target.id, item.intent.context, snapshot_state)
                if aggregate and snapshot_state is not None:
                    batch = snapshot_state.get("aedar_fixed_aggregates", {}).get(
                        (item.target.type, item.target.id, item.intent.context))
                    if batch is not None:
                        batch["peer_ids"] = peer_ids
                return 1 + len(peer_ids)
            return 1
        result = _aedar_selected_comparison_snapshot(
            conn, item.target.type, item.target.id,
            [(member.type, member.id) for member in item.intent.members],
            typequ, measures, item.fields, resource.measure_facets,
            snapshot_state=snapshot_state, **kwargs)
        if not preflight:
            return result
        if aggregate:
            territory_count = len({member.id for member in item.intent.members} | {item.target.id})
            return territory_count * len(measures) + len(measures)
        return (max(1, len(item.intent.members)) * max(1, len(typequ))
                + max(1, len(typequ)) * max(1, len(measures)))

    @staticmethod
    def _has_dual_scalar_series(resource):
        return (resource.resource_kind == "indicator"
                and "scalar" in resource.shapes and "ordered_series" in resource.shapes)

    @staticmethod
    def _publication_family(resource):
        """Name the publication family from the producer declaration."""
        return family_for_resource(resource)

    def _require_live_publication(self, conn, resource):
        """Apply the one registry gate after grammar identity admission.

        Grammar-known but unpublished resources are publication absence, not an
        unknown identity. Shape readers may repeat this read inside their own
        snapshot contract; none may invent a parallel admission rule.
        """
        registry_id = publication_resource_id(resource)
        if registry_id is None:
            return None
        return live_resource_publication(conn, registry_id, self._publication_family(resource))

    @staticmethod
    def _required_relation_groups(resource):
        """Producer-declared storage relations; a missing group is schema-fatal.

        These are checked only by v2 admission so a missing SQL relation can
        never be reported as an absent publication. Alternative groups cover
        the legacy/owned series compatibility pairs.
        """
        kind = getattr(resource, "resource_kind", "")
        if kind == "aedar_source_grain":
            return [("aedar_territorial_aggregate",)]
        if kind == "aedar_territory_summary":
            return [("aedar_territory_summary",), ("aedar_territorial_aggregate",)]
        shapes = set(getattr(resource, "shapes", ()))
        groups = []
        if "scalar" in shapes:
            groups.append(("scalar_descriptor",))
        if "declared_profile" in shapes:
            groups.append(("profile_descriptor",))
        if "ordered_series" in shapes:
            groups.append(("series_dataset_descriptor", "series_descriptor"))
        if "named_reference" in shapes:
            groups.append(("series_named_reference_descriptor",))
        if "period_detail" in shapes or "anchored_membership" in shapes:
            groups.append(("observed_collection_descriptor",))
        return groups

    @staticmethod
    def _territory_identities(items):
        identities = []
        cohort_targets = {}
        for item in items:
            if item.target.kind == "territory":
                identities.append((item.target.id, item.target.type, "focal"))
            elif item.target.kind == "territory_cohort":
                key = (item.target.type, item.target.department_id, item.target.epci_id)
                cohort_targets[key] = item.target
            if item.intent.kind == "selected_comparison":
                for member in item.intent.members:
                    identities.append((member.id, member.type, "member"))
        return identities, cohort_targets

    @staticmethod
    def _validate_territory_identities(conn, identities, cohort_targets, *, name_member=False):
        if identities:
            ids = sorted({identity for identity, _type, _role in identities})
            rows = conn.execute(
                "SELECT territory_id,territory_type FROM territory_reference WHERE territory_id=ANY(%s)",
                (ids,)).fetchall()
            by_id = {row[0]: row[1] for row in rows}
            for identity, expected_type, role in identities:
                if identity not in by_id:
                    detail = ("Selected comparison territory not found"
                              if role == "member" else "Focal territory not found")
                    if role == "member" and name_member:
                        detail += f": {expected_type}/{identity}"
                    raise HTTPException(404, detail)
                if by_id[identity] != expected_type:
                    detail = ("Selected comparison territory type does not match"
                              if role == "member" else "Focal territory type does not match route")
                    if role == "member" and name_member:
                        detail += f": {expected_type}/{identity}"
                    raise HTTPException(422, detail)
        for target in cohort_targets.values():
            if target.department_id is not None:
                parent = conn.execute("""SELECT 1 FROM territory_reference
                    WHERE territory_id=%s AND territory_type='departement'""",
                    (target.department_id,)).fetchone()
                if not parent:
                    raise HTTPException(422, "Cohort department filter is not a published department")
            if target.epci_id is not None:
                parent = conn.execute("""SELECT 1 FROM territory_reference
                    WHERE territory_id=%s AND territory_type='epci'""",
                    (target.epci_id,)).fetchone()
                if not parent:
                    raise HTTPException(422, "Cohort EPCI filter is not a published EPCI")

    def admit(self, conn, items, catalogue: ResourceCatalogue | None = None, *,
              snapshot_state=None, work_budget=200_000):
        """v2-only identity admission charged to the same request work budget.

        Cheap grammar/identity checks only: declared territory level, focal and
        selected-member identity/type, required relation groups and cohort
        filter identities. Cohort members are not enumerated here; the existing
        preflight resolves them once, within the remaining work budget, and a
        request-local cache reuses that resolution for the same cohort target.
        v1 never calls this method.
        """
        catalogue = catalogue or database_resource_catalogue(conn, default_resource_grammar())
        identities, cohort_targets = self._territory_identities(items)
        relation_groups = []
        for item in items:
            resource = catalogue.resources_by_id.get(item.resource)
            if resource is None:
                raise HTTPException(422, "unknown semantic resource")
            relation_groups.extend(self._required_relation_groups(resource))
            if item.target.kind == "territory" and item.target.type not in resource.allowed_levels:
                raise HTTPException(422, "Territory target type is not declared for this resource")
        relation_checks = len({relation for group in relation_groups for relation in group})
        needs_reference = bool(identities or cohort_targets)
        filter_checks = sum((1 if target.department_id is not None else 0) +
                            (1 if target.epci_id is not None else 0)
                            for target in cohort_targets.values())
        cost = (len(items) + len(identities) + relation_checks +
                (1 if needs_reference else 0) + filter_checks)
        if cost > work_budget:
            raise HTTPException(413, "Resource request exceeds the bounded work limit")
        if isinstance(snapshot_state, dict):
            snapshot_state["v2_admission"] = True
        seen_relations = {}
        for group in relation_groups:
            for relation in group:
                if relation not in seen_relations:
                    seen_relations[relation] = bool(conn.execute(
                        "SELECT to_regclass(%s)", (relation,)).fetchone()[0])
            if not any(seen_relations[relation] for relation in group):
                raise HTTPException(503, "Required publication storage relation is unavailable")
        if needs_reference:
            live_territory_reference_version(conn)
        self._validate_territory_identities(conn, identities, cohort_targets)
        return cost

    @staticmethod
    def _cohort_for_request(conn, target, work_budget, snapshot_state):
        """Resolve a cohort once per v2 request; preflight still charges it."""
        cache = None
        if isinstance(snapshot_state, dict) and snapshot_state.get("v2_admission"):
            cache = snapshot_state.setdefault("cohort_cache", {})
            key = (target.type, target.department_id, target.epci_id)
            if key in cache:
                return cache[key]
        cohort = resolve_territory_cohort(conn, target, work_budget=work_budget)
        if cache is not None:
            cache[key] = cohort
        return cohort

    def _require_dual_series_route(self, conn, resource):
        route = self._owned_series_route(conn, resource.resource_id)
        if not route:
            publication_unavailable("ordered_series",
                "Declared ordered-series facet publication is unavailable or incompatible")
        if route[2] or route[1] != resource.theme_id:
            raise HTTPException(503, "Declared ordered-series facet publication is unavailable or incompatible")

    @staticmethod
    def _scalar_facet_fields(item):
        if item.fields is None:
            return None
        return [field for field in item.fields
                if field in {"value", "support_count", "denominator_count"}]

    @staticmethod
    def _profile_comparison_coordinates(conn, item, resource, *, default_cache=None):
        """Resolve a declared profile comparison point against its fixed cohort.

        The published default point keeps the published fast path. Any other
        declared point resolves the same fixed context and is computed from that
        cohort's committed published cells in the caller's snapshot, exactly as
        an explicit selection would be; it never reinterprets the default facet.
        """
        if ("declared_profile" not in resource.shapes or not item.coordinates
                or item.intent.kind not in {"fixed_comparison", "selected_comparison"}):
            return None
        default = None
        if item.intent.kind == "fixed_comparison":
            if default_cache is not None and item.resource in default_cache:
                default = default_cache[item.resource]
            else:
                default = profile_comparison_default(conn, item.resource)
                if default_cache is not None:
                    default_cache[item.resource] = default
        return profile_comparison_coordinates(item, resource, default)

    def _published_series_axis(self, conn, indicator, resource):
        """The published axis of a live owned-series or named-reference route."""
        family = self._publication_family(resource)
        route = self._owned_series_route(conn, indicator, family=family)
        if route:
            row = conn.execute(
                "SELECT axis_values,axis_numeric_values FROM series_dataset_descriptor "
                "WHERE dataset_id=%s AND indicator_id=%s AND active_read_route",
                (route[0], route[3])).fetchone()
        else:
            row = conn.execute(
                "SELECT axis_values FROM series_descriptor WHERE indicator_id=%s",
                (indicator,)).fetchone()
        if not row:
            publication_unavailable(family, "Series coordinate descriptor is unavailable")
        if not row[0]:
            raise HTTPException(503, "Series coordinate descriptor is unavailable")
        return PublishedSeriesAxis(row[0], row[1] if len(row) > 1 else None)

    def _coordinate_values(self, conn, item, resource, *, ordered=False):
        coordinates = item.coordinates or {}
        domains = {axis: tuple(str(value) for value in values)
                   for axis, values in resource.axis_values}
        requested = set(coordinates)
        indicator = item.resource
        if "declared_profile" in resource.shapes:
            for axis in set(resource.axes) & {"detail", "sex"}:
                rows = conn.execute(
                    "SELECT axis_key FROM profile_axis WHERE indicator_id=%s AND axis_name=%s",
                    (indicator, axis)).fetchall()
                if not rows:
                    publication_unavailable("profile", "Profile coordinate descriptor is unavailable")
                domains[axis] = tuple(str(row[0]) for row in rows)
        if "ordered_series" in resource.shapes or "named_reference" in resource.shapes:
            # A stored duration key addresses a public minute; the request
            # grammar, this domain and discovery all speak the public value.
            axis = resource.axes[0] if resource.axes else "axis"
            domains[axis] = self._published_series_axis(conn, indicator, resource).public
        if "period_detail" in resource.shapes:
            if "detail" in requested or "period" in requested:
                publication = live_resource_publication(
                    conn, publication_resource_id(resource), self._publication_family(resource))
                if publication.storage == "cellule":
                    row = cellule_store.declared_descriptor(conn, indicator)
                    if row is None:
                        publication_unavailable("collection", "Observed collection publication is missing or incompatible")
                    desc = row["descriptor"]
                    if isinstance(desc, str):
                        desc = json.loads(desc)
                    axis = desc.get("detail_axis") or []
                    categories = [(entry["detail"],) for entry in axis]
                    periods = [(value,) for value in cellule_store.distinct_bloc_coordinate_values(
                        conn, indicator, row["content_version"], "observation_period")]
                else:
                    categories = conn.execute(
                        "SELECT detail_key FROM observed_collection_category WHERE indicator_id=%s",
                        (indicator,)).fetchall()
                    periods = conn.execute(
                        "SELECT DISTINCT observation_period FROM period_detail_observation WHERE indicator_id=%s",
                        (indicator,)).fetchall()
                domains["detail"] = tuple(str(row[0]) for row in categories)
                domains["period"] = tuple(str(row[0]) for row in periods)
        if "anchored_membership" in resource.shapes and "membership" in requested:
            publication = live_resource_publication(
                conn, publication_resource_id(resource), self._publication_family(resource))
            if publication.storage == "cellule":
                row = cellule_store.declared_descriptor(conn, indicator)
                if row is None:
                    publication_unavailable("collection", "Observed collection publication is missing or incompatible")
                desc = row["descriptor"]
                if isinstance(desc, str):
                    desc = json.loads(desc)
                axis = desc.get("detail_axis") or []
                categories = [(entry["detail"],) for entry in axis]
            else:
                categories = conn.execute(
                    "SELECT detail_key FROM observed_collection_category WHERE indicator_id=%s",
                    (indicator,)).fetchall()
            domains["membership"] = tuple(str(row[0]) for row in categories)
        for axis, values in coordinates.items():
            # Discovery asks for all declared axes with empty selections so the
            # existing reader lookups run without proposing a coordinate value.
            if not values:
                continue
            domain = domains.get(axis)
            if domain is None:
                raise HTTPException(422, "Coordinate axis has no published descriptor")
            if not set(values) <= set(domain):
                raise HTTPException(422, "Coordinate value is not declared by the published descriptor")
        return domains if ordered else {axis: set(values) for axis, values in domains.items()}

    def preflight(self, conn, item, catalogue: ResourceCatalogue | None = None,
                   *, work_budget: int = 200_000, snapshot_state=None) -> int:
        catalogue = catalogue or database_resource_catalogue(conn, default_resource_grammar())
        resource = catalogue.resources_by_id[item.resource]
        item, aedar_family = self._aedar_resolve(item, resource)
        identities, cohort_targets = self._territory_identities([item])
        self._validate_territory_identities(conn, identities, {}, name_member=True)
        try:
            publication = self._require_live_publication(conn, resource)
        except PublicationUnavailable:
            # A missing publication must not mask an invalid cohort filter. For a
            # live publication the normal cohort resolver performs these checks,
            # so avoid issuing the same parent lookups twice.
            self._validate_territory_identities(conn, identities, cohort_targets, name_member=True)
            raise
        if item.fields and "axis_comparisons" in item.fields:
            from api.series_comparison_projection import preflight_axis_comparisons
            base_fields = [f for f in item.fields if f != "axis_comparisons"]
            base_item = item.model_copy(update={"fields": base_fields or ["status"],
                                                "coordinates": None})
            base_work = self.preflight(conn, base_item, catalogue, work_budget=work_budget)
            return base_work + preflight_axis_comparisons(conn, item, work_budget - base_work)
        profile_coordinates = self._profile_comparison_coordinates(conn, item, resource)
        if resource.resource_kind == "indicator":
            self._coordinate_values(conn, item, resource)
        # Keep the established automatic pooled facet on dual-shape
        # comparisons; the selector only opts into nested scalar projection.
        dual_scalar_series = (self._has_dual_scalar_series(resource)
                              and item.target.kind == "territory")
        if dual_scalar_series:
            self._require_dual_series_route(conn, resource)
        if (resource.resource_kind == "aedar_territory_summary"
                and item.target.kind != "territory_cohort"):
            from api.aedar_reads import _aedar_territory_summary_resource_snapshot
            from api.aedar_models import AEDAR_AGGREGATE_READINGS
            coordinates = item.coordinates or {}
            typequ, measures = coordinates.get("typequ"), coordinates.get("measure")
            if item.intent.kind in {"fixed_comparison", "selected_comparison"}:
                return self._aedar_comparison(
                    conn, item, resource, typequ, measures, aedar_family,
                    preflight=True, snapshot_state=snapshot_state)
            _aedar_territory_summary_resource_snapshot(
                conn, item.target.type, item.target.id, measures, item.fields,
                resource.fields, preflight_only=True)
            return len(AEDAR_AGGREGATE_READINGS if measures is None else measures)
        if item.target.kind == "territory_cohort":
            cohort = self._cohort_for_request(conn, item.target, work_budget, snapshot_state)
            estimate = preflight_cohort(conn, item, resource, cohort,
                item.fields, work_budget, snapshot_state)
            if item.fields and "scalar_facet" in item.fields and self._has_dual_scalar_series(resource):
                from api.cohort_reads import preflight_scalar_cohort
                scalar_item = item.model_copy(update={"fields": ["value"]})
                estimate += preflight_scalar_cohort(conn, scalar_item, resource, cohort,
                    ["value"], max(0, work_budget - estimate))
            self._cohort_scopes[id(item)] = cohort
            return estimate
        if resource.resource_kind == "aedar_source_grain":
            from api.aedar_reads import _aedar_territorial_aggregate_snapshot
            coordinates = item.coordinates or {}
            typequ, measures = coordinates.get("typequ"), coordinates.get("measure")
            if item.intent.kind in {"fixed_comparison", "selected_comparison"}:
                work = self._aedar_comparison(
                    conn, item, resource, typequ, measures, aedar_family,
                    preflight=True, snapshot_state=snapshot_state)
            elif item.intent.kind == "facts":
                _aedar_territorial_aggregate_snapshot(conn, item.target.type,
                    item.target.id, typequ, None, 100, 0, preflight_only=True)
            # Published-descriptor domain check: 422 only once the publication
            # is available and the equipment value is not declared by it.
            if typequ:
                from api import cellule_store
                from api.aedar_reads import _cellule_descriptor, _cellule_store_mode
                if _cellule_store_mode(conn):
                    store_descriptor = _cellule_descriptor(conn)
                    known = cellule_store.bloc_keys_present(
                        conn, "aedar", store_descriptor["content_version"],
                        [f"typequ:{value}" for value in typequ])
                    declared = {f"typequ:{value}" for value in typequ}
                else:
                    known = {row[0] for row in conn.execute(
                        "SELECT DISTINCT typequ FROM aedar_territorial_aggregate WHERE typequ=ANY(%s)",
                        (typequ,)).fetchall()}
                    declared = set(typequ)
                if known != declared:
                    raise HTTPException(422, "Coordinate value is not present in the published AEDAR descriptor")
            if item.intent.kind in {"fixed_comparison", "selected_comparison"}:
                return work
            if item.intent.kind == "facts":
                from api import cellule_store as _cellule
                from api.aedar_reads import _cellule_descriptor as _descriptor, _cellule_store_mode as _store
                if _store(conn):
                    count = _cellule.bloc_count(
                        conn, "aedar", _descriptor(conn)["content_version"],
                        item.target.type, [item.target.id])
                else:
                    count = conn.execute("SELECT count(*) FROM aedar_territorial_aggregate WHERE territory_type=%s AND territory_id=%s AND (%s::text[] IS NULL OR typequ=ANY(%s))",
                        (item.target.type, item.target.id, typequ, typequ)).fetchone()[0]
                return min(count, 100)
        if item.intent.kind in {"fixed_comparison", "selected_comparison"}:
            selection = ([(member.type, member.id) for member in item.intent.members]
                         if item.intent.kind == "selected_comparison" else None)
            requested_comparison_fields = ([field for field in item.fields if field != "scalar_facet"]
                if item.fields else None)
            if requested_comparison_fields == []:
                requested_comparison_fields = ["status"]
            fields = self._comparison_field_selection(requested_comparison_fields)
            focal = conn.execute("SELECT territory_type FROM territory_reference WHERE territory_id=%s",
                                 (item.target.id,)).fetchone()
            if not focal:
                raise HTTPException(404, "Focal territory not found")
            if focal[0] != item.target.type:
                raise HTTPException(422, "Focal territory type does not match route")
            if selection:
                member_ids = [member_id for _, member_id in selection]
                resolved = conn.execute(
                    "SELECT territory_id,territory_type FROM territory_reference WHERE territory_id=ANY(%s)",
                    (member_ids,)).fetchall()
                resolved_by_id = {territory_id: territory_type for territory_id, territory_type in resolved}
                if len(resolved_by_id) != len(selection):
                    raise HTTPException(404, "Selected comparison territory not found")
                if any(resolved_by_id.get(member_id) != member_type
                       for member_type, member_id in selection):
                    raise HTTPException(422, "Selected comparison territory type does not match")
            estimate = self._indicator_comparison_preflight(
                conn, item.target.type, item.target.id, item.resource, selection, fields,
                include_scalar_facet=dual_scalar_series,
                scalar_facet_theme_id=resource.theme_id if dual_scalar_series else None,
                scalar_facet_projection=bool(item.fields and "scalar_facet" in item.fields),
                profile_coordinates=profile_coordinates,
                intent_kind=item.intent.kind,
                comparison_statistic=(
                    item.intent.statistic
                    if item.intent.kind == "selected_comparison" else None),
                require_declared_resource=True,
                publication_family=self._publication_family(resource))
            resource = catalogue.resources_by_id[item.resource]
            members = ([member_id for _, member_id in selection] if selection else
                       list(estimate.get("members", ())) if isinstance(estimate, dict) else [])
            output_axes = 1
            if "ordered_series" in resource.shapes or "declared_profile" in resource.shapes:
                domains = self._coordinate_values(conn, item, resource)
                for axis in resource.axes:
                    output_axes *= max(1, len(domains.get(axis, ())))
            fixed_context = (estimate.get("fixed_context") if isinstance(estimate, dict) else None)
            # Published fixed rows are keyed lookups. A declared non-default
            # profile coordinate is a set-wise read over the same resolved
            # cohort's cells, so it is charged like an explicit selection.
            fixed_lookup = (item.intent.kind == "fixed_comparison"
                            and fixed_context is not None
                            and profile_coordinates is None)
            if fixed_lookup:
                members = [item.target.id]
            work = max(1, len(members)) * output_axes
            if "ordered_series" in resource.shapes:
                route = self._owned_series_route(conn, item.resource)
                if route:
                    from api.snapshot_reads import _execute_comparison_publication_read
                    if fixed_lookup:
                        rows = _execute_comparison_publication_read(conn,"""SELECT count(*) FROM ordered_series_comparison_territory
                            WHERE dataset_id=%s AND indicator_id=%s AND territory_id=%s
                              AND comparison_context=%s AND group_id=%s AND territory_type=%s""",
                            (route[0], route[3], item.target.id, fixed_context[0],
                             fixed_context[1], fixed_context[2])).fetchone()[0]
                        lineage = _execute_comparison_publication_read(conn,"""SELECT count(*) FROM ordered_series_comparison_lineage
                            WHERE dataset_id=%s AND indicator_id=%s AND comparison_context=%s
                              AND group_id=%s AND territory_type=%s""",
                            (route[0], route[3], fixed_context[0], fixed_context[1], fixed_context[2])).fetchone()[0]
                        work = max(1, int(rows) + int(lineage))
                    else:
                        facts = conn.execute("""SELECT count(*) FROM series_dataset_observation
                            WHERE dataset_id=%s AND indicator_id=%s AND territory_id=ANY(%s::text[])""",
                            (route[0], route[3], members)).fetchone()[0]
                        lineage = _execute_comparison_publication_read(conn,"""SELECT count(*) FROM series_observation_provenance
                            WHERE dataset_id=%s AND indicator_id=%s AND territory_id=ANY(%s::text[])""",
                            (route[0], route[3], members)).fetchone()[0]
                        work = max(work, int(facts) + int(lineage))
            elif resource.shapes and "scalar" in resource.shapes and item.intent.kind == "selected_comparison":
                # The registry names the store the estimate counts in; the rows a
                # switch-over left behind are never counted (#1222).
                from api import cellule_store
                if publication is not None and publication.storage == "cellule":
                    facts, lineage = cellule_store.comparison_input_counts(
                        conn, item.resource, publication.content_version, members)
                else:
                    facts = conn.execute("""SELECT count(*) FROM scalar_observation
                        WHERE indicator_id=%s AND territory_id=ANY(%s::text[])""",
                        (item.resource, members)).fetchone()[0]
                    lineage = conn.execute("""SELECT count(*) FROM scalar_observation_source
                        WHERE indicator_id=%s AND territory_id=ANY(%s::text[])""",
                        (item.resource, members)).fetchone()[0]
                work = max(work, int(facts) + int(lineage))
            elif fixed_lookup and resource.shapes and "scalar" in resource.shapes:
                from api.snapshot_reads import _execute_comparison_publication_read
                rows = _execute_comparison_publication_read(conn,"""SELECT count(*) FROM scalar_comparison_territory
                    WHERE indicator_id=%s AND territory_id=%s""",
                    (item.resource, item.target.id)).fetchone()[0]
                lineage = _execute_comparison_publication_read(conn,"""SELECT count(*) FROM comparison_source_lineage
                    WHERE comparison_family='scalar' AND facet_id=%s
                      AND comparison_context=%s AND group_id=%s AND territory_type=%s""",
                    (item.resource, fixed_context[0], fixed_context[1], fixed_context[2])).fetchone()[0]
                work = max(1, int(rows) + int(lineage))
            return work + int((estimate or {}).get("scalar_facet_work_units", 0))

        requested_fields = item.fields
        if item.target.kind == "named_reference":
            route = self._owned_series_route(conn, item.resource, family=self._publication_family(resource))
            if not route:
                publication_unavailable("named_reference", "Named reference publication is unavailable")
            if not route[2]:
                raise HTTPException(503, "Named reference publication is unavailable")
            self._owned_named_reference_snapshot(conn, route, None, None, item.resource,
                fields=requested_fields, preflight_only=True, reference_target_id=item.target.id)
            return max(1, len(catalogue.resources_by_id[item.resource].axis_values[0][1]))

        resource = catalogue.resources_by_id[item.resource]
        if "declared_profile" in resource.shapes:
            descriptor = conn.execute(
                "SELECT allowed_levels FROM profile_descriptor WHERE indicator_id=%s",
                (item.resource,)).fetchone()
            if not descriptor:
                publication_unavailable("profile", "Declared profile publication is unavailable")
            if item.target.type not in descriptor[0]:
                raise HTTPException(422, "Profile is not declared for this territory level")
        estimate = self._indicator_facts_snapshot(
            conn, item.target.type, item.target.id, item.resource,
            requested_fields, preflight_only=True, require_declared_resource=True,
            publication_family=self._publication_family(resource))
        if not isinstance(estimate, dict):
            return 1
        scalar_facet_work = 0
        if dual_scalar_series:
            scalar_estimate = self._indicator_facts_snapshot(conn, item.target.type,
                item.target.id, item.resource, self._scalar_facet_fields(item),
                preflight_only=True, scalar_facet=True, expected_theme_id=resource.theme_id)
            scalar_facet_work = int(scalar_estimate["work_units"])
        declared_cells = 1
        for _axis, values in resource.axis_values:
            declared_cells *= max(1, len(values))
        route = self._owned_series_route(conn, item.resource) if "ordered_series" in resource.shapes else None
        if "ordered_series" in resource.shapes and resource.dynamic_axes:
            if route:
                descriptor = conn.execute("""SELECT axis_values FROM series_dataset_descriptor
                    WHERE dataset_id=%s AND indicator_id=%s AND active_read_route""",
                    (route[0], route[3])).fetchone()
            else:
                descriptor = conn.execute("SELECT axis_values FROM series_descriptor WHERE indicator_id=%s",
                                          (item.resource,)).fetchone()
            if descriptor and descriptor[0]:
                declared_cells = max(declared_cells, len(descriptor[0]))
        if route:
            declared_cells *= self._max_owned_series_provenance_per_point
        return estimate.get("work_units", declared_cells) + scalar_facet_work

    def read(self, conn, item, catalogue: ResourceCatalogue | None = None, *, snapshot_state=None) -> dict:
        catalogue = catalogue or database_resource_catalogue(conn, default_resource_grammar())
        resource = catalogue.resources_by_id[item.resource]
        item, aedar_family = self._aedar_resolve(item, resource)
        if item.fields and "axis_comparisons" in item.fields:
            from api.series_comparison_projection import read_axis_comparisons
            # Preserve an explicitly requested scalar facet and its scalar
            # projection fields for the nested comparison; only remove the
            # separately projected ordered-series axis field.
            base_fields = [f for f in item.fields if f != "axis_comparisons"]
            base_item = item.model_copy(update={"fields": base_fields or ["status"],
                                                "coordinates": None})
            data = self.read(conn, base_item, catalogue, snapshot_state=snapshot_state)
            data["result"]["axis_comparisons"] = read_axis_comparisons(
                conn, item, family=self._publication_family(resource))
            return data
        # A coordinate names a public value; published rows are keyed by the
        # descriptor's stored key. One translation, resolved only when the
        # request actually addresses the series axis.
        series_axis = (self._published_series_axis(conn, item.resource, resource)
                       if (item.coordinates and resource.axes
                           and resource.axes[0] in item.coordinates
                           and {"ordered_series", "named_reference"} & set(resource.shapes))
                       else None)
        if item.target.kind == "territory_cohort":
            cohort = self._cohort_scopes.pop(id(item), None)
            if cohort is None:
                cohort = self._cohort_for_request(conn, item.target, 200_000, snapshot_state)
            data = read_cohort(conn, item, resource, cohort,
                               item.fields, snapshot_state)
            if item.fields and "scalar_facet" in item.fields and self._has_dual_scalar_series(resource):
                from api.cohort_reads import read_scalar_cohort
                scalar_item = item.model_copy(update={"fields": ["value"]})
                data["scalar_facet"] = read_scalar_cohort(conn, scalar_item, resource, cohort, ["value"])
            return data
        if resource.resource_kind in {"aedar_territory_summary", "aedar_source_grain"}:
            from api.aedar_reads import (_aedar_territory_summary_resource_snapshot,
                                         _aedar_territorial_aggregate_snapshot)
            coordinates = item.coordinates or {}
            typequ, measures = coordinates.get("typequ"), coordinates.get("measure")
            if item.intent.kind in {"fixed_comparison", "selected_comparison"}:
                data = self._aedar_comparison(
                    conn, item, resource, typequ, measures, aedar_family,
                    preflight=False, snapshot_state=snapshot_state)
            elif resource.resource_kind == "aedar_territory_summary":
                data = _aedar_territory_summary_resource_snapshot(
                    conn, item.target.type, item.target.id, measures, item.fields,
                    resource.fields)
            else:
                data = _aedar_territorial_aggregate_snapshot(
                    conn, item.target.type, item.target.id, typequ, item.fields, 100, 0)
            return {"resource": item.resource, "target": item.target.model_dump(), **data}
        if item.intent.kind in {"fixed_comparison", "selected_comparison"}:
            selection = ([(member.type, member.id) for member in item.intent.members]
                         if item.intent.kind == "selected_comparison" else None)
            requested_comparison_fields = ([field for field in item.fields if field != "scalar_facet"]
                if item.fields else None)
            if requested_comparison_fields == []:
                requested_comparison_fields = ["status"]
            data = self._indicator_comparison_snapshot(
                conn, item.target.type, item.target.id, item.resource, selection,
                self._comparison_field_selection(requested_comparison_fields),
                include_scalar_facet=(self._has_dual_scalar_series(resource)
                                      and item.target.kind == "territory"),
                scalar_facet_projection=bool(item.fields and "scalar_facet" in item.fields),
                scalar_facet_theme_id=(resource.theme_id if self._has_dual_scalar_series(resource)
                                       and item.target.kind == "territory" else None),
                profile_coordinates=self._profile_comparison_coordinates(conn, item, resource),
                collection_coordinates=item.coordinates if "period_detail" in resource.shapes else None,
                intent_kind=item.intent.kind,
                comparison_statistic=(
                    item.intent.statistic
                    if item.intent.kind == "selected_comparison" else None),
                require_declared_resource=True,
                publication_family=self._publication_family(resource))
            if item.coordinates:
                data = self._filter_coordinates(data, item.coordinates, resource,
                                                series_axis=series_axis)
            return {"resource": item.resource, "target": item.target.model_dump(), **data}

        requested_fields = item.fields
        if item.target.kind == "named_reference":
            route = self._owned_series_route(conn, item.resource, family=self._publication_family(resource))
            if not route:
                publication_unavailable("named_reference", "Named reference publication is unavailable")
            if not route[2]:
                raise HTTPException(503, "Named reference publication is unavailable")
            data = self._owned_named_reference_snapshot(conn, route, None, None, item.resource,
                fields=requested_fields, reference_target_id=item.target.id)
            if item.coordinates:
                data = self._filter_coordinates(data, item.coordinates, resource,
                                                series_axis=series_axis)
            return {"resource": item.resource, "target": item.target.model_dump(), **data}

        resource = catalogue.resources_by_id[item.resource]
        if "declared_profile" in resource.shapes:
            descriptor = conn.execute(
                "SELECT allowed_levels FROM profile_descriptor WHERE indicator_id=%s",
                (item.resource,)).fetchone()
            if not descriptor:
                publication_unavailable("profile", "Declared profile publication is unavailable")
            if item.target.type not in descriptor[0]:
                raise HTTPException(422, "Profile is not declared for this territory level")
            profiles, version = focal_profiles(
                conn, item.target.type, item.target.id, indicator_id=item.resource,
                fields=fact_projection(requested_fields))
            if len(profiles) > 1:
                raise HTTPException(503, "Declared profile publication is unavailable")
            if not profiles:
                publication_unavailable("profile", "Declared profile publication is unavailable")
            profile = profiles[0]
            cells = profile.pop("cells")
            # A focal read's target is the territory the client asked for; the
            # cohort envelope is the only place a published member name travels.
            territory = territory_identity(item.target.id, item.target.type)
            return {"resource": item.resource, "target": item.target.model_dump(),
                    "content_version": version,
                    "reference_content_version": profile["reference_content_version"],
                    "descriptor": profile,
                    "result": [fact_row(territory=territory,
                                        cellule={"detail": cell["detail"], "sex": cell["sex"]},
                                        value=cell.get("value"), value_projected="value" in cell,
                                        status=cell["status"], unit=cell["unit"],
                                        denominator_semantics=cell["denominator_semantics"],
                                        sources=cell["sources"])
                               for cell in cells]}

        data = self._indicator_facts_snapshot(
            conn, item.target.type, item.target.id, item.resource, requested_fields,
            require_declared_resource=True,
            publication_family=self._publication_family(resource))
        if item.coordinates:
            data = self._filter_coordinates(data, item.coordinates, resource,
                                            series_axis=series_axis)
        if (self._has_dual_scalar_series(resource) and item.target.kind == "territory"):
            self._require_dual_series_route(conn, resource)
            data["scalar_facet"] = self._indicator_facts_snapshot(conn, item.target.type,
                item.target.id, item.resource, self._scalar_facet_fields(item),
                scalar_facet=True, expected_theme_id=resource.theme_id)
        return {"resource": item.resource, "target": item.target.model_dump(), **data}

    @staticmethod
    def _filter_coordinates(data, coordinates, resource, series_axis=None):
        if series_axis is not None and resource.axes:
            coordinates = {axis: (series_axis.storage_keys(values)
                                  if axis == resource.axes[0] else values)
                           for axis, values in coordinates.items()}
        rows_found = False
        rows = data.get("result") if isinstance(data, dict) else None
        if isinstance(rows, list):
            rows_found = True
            data["result"] = [row for row in rows
                              if _row_matches(row, coordinates)]
        for group in data.get("named_references") or ():
            if isinstance(group, dict) and isinstance(group.get("points"), list):
                rows_found = True
                group["points"] = [point for point in group["points"]
                                   if _row_matches(point, coordinates)]
        context = data.get("context")
        if isinstance(context, dict) and isinstance(context.get("points"), list):
            rows_found = True
            context["points"] = [point for point in context["points"]
                                 if _row_matches(point, coordinates)]
        if not rows_found and isinstance(data.get("result"), dict):
            result = data["result"]
            curve = result.get("mean_curve")
            if isinstance(curve, dict) and isinstance(curve.get("points"), list):
                # An owned-series comparison transports its mean curve as the
                # rows of the compared axis; the selected point filters them.
                rows_found = True
                curve["points"] = [point for point in curve["points"]
                                   if _row_matches(point, coordinates)]
            if not rows_found and result.get("source_facet") is not None:
                source_facet = result["source_facet"]
                values = None
                if isinstance(source_facet, dict):
                    facet_axes = {"period": "observation_period"}
                    matches = all(str(source_facet.get(facet_axes.get(axis, axis))) in set(values)
                                  for axis, values in coordinates.items())
                else:
                    if "declared_profile" in getattr(resource, "shapes", ()):
                        # A profile may declare a distinct linked scalar
                        # comparison (for example the DPE signature). Its
                        # result is not a comparison of the selected profile bin.
                        rows_found = True
                        matches = True
                    else:
                        axis = resource.axes[0] if resource.axes else "axis"
                        values = coordinates.get(axis)
                        matches = values is not None and str(source_facet) in set(values)
                if (isinstance(source_facet, dict) or values is not None
                        or "declared_profile" in getattr(resource, "shapes", ())):
                    rows_found = True
                    if not matches:
                        for field in ("median", "mean", "rank", "rank_size", "rank_ties",
                                      "focal_value", "mean_curve"):
                            result.pop(field, None)
                        result["status"] = "unavailable"
                        result["reason"] = "selected_coordinate_has_no_comparison_result"
        if not rows_found:
            raise HTTPException(503, "Published resource does not expose its declared coordinate rows")
        return data


class _DescriptorCursor:
    def __init__(self, rows=(), row=None):
        self.rows = list(rows)
        self.row = row

    def fetchone(self):
        return self.row if self.row is not None else (self.rows[0] if self.rows else None)

    def fetchall(self):
        return self.rows


class _BatchedDescriptorConnection:
    """Serve the reader's existing descriptor SQL from one set-based prefetch."""

    def __init__(self, *, series_rows, alias_rows, legacy_series_rows, profile_axis_rows,
                 profile_default_rows, category_rows, period_rows, publication_rows=()):
        self._series_rows = list(series_rows)
        self._alias_rows = list(alias_rows)
        self._legacy_series = {row[0]: row[1] for row in legacy_series_rows}
        self._profile_axes = {}
        for indicator_id, axis_name, axis_key in profile_axis_rows:
            self._profile_axes.setdefault((indicator_id, axis_name), []).append(axis_key)
        self._profile_defaults = {row[0]: row[1:] for row in profile_default_rows}
        self._categories = {}
        for indicator_id, detail_key in category_rows:
            self._categories.setdefault(indicator_id, []).append(detail_key)
        self._periods = {}
        for indicator_id, period in period_rows:
            self._periods.setdefault(indicator_id, []).append(period)
        # rows: (resource_id, shape, content_version, reference_content_version, storage)
        self._publication_rows = list(publication_rows)

    def execute(self, sql, params=None):
        normalized = " ".join(sql.split())
        if normalized.startswith("SELECT to_regclass('series_dataset_descriptor')"):
            return _DescriptorCursor(row=("series_dataset_descriptor",))
        if "SELECT 1 FROM series_dataset_descriptor WHERE indicator_id=%s LIMIT 1" in normalized:
            return _DescriptorCursor(rows=[(1,)] if any(
                row[2] == params[0] for row in self._series_rows) else [])
        if "information_schema.columns" in normalized and "active_read_route" in normalized:
            return _DescriptorCursor(row=(True,))
        if "SELECT dataset_id,theme_id,indicator_id FROM series_dataset_descriptor" in normalized:
            return _DescriptorCursor(rows=[row[:3] for row in self._series_rows
                                           if row[2] == params[0] and row[5]])
        if normalized.startswith("SELECT to_regclass('series_named_reference_descriptor')"):
            return _DescriptorCursor(row=("series_named_reference_descriptor",))
        if "FROM series_named_reference_descriptor d JOIN series_dataset_descriptor s" in normalized:
            return _DescriptorCursor(rows=[row[:4] for row in self._alias_rows
                                           if row[4] == params[0] and row[5]])
        if "SELECT 1 FROM series_named_reference_descriptor" in normalized:
            return _DescriptorCursor(rows=[(1,)] if any(
                row[4] == params[0] for row in self._alias_rows) else [])
        if "SELECT axis_values,axis_numeric_values FROM series_dataset_descriptor" in normalized:
            rows = [(row[3], row[4]) for row in self._series_rows
                    if row[0] == params[0] and row[2] == params[1] and row[5]]
            return _DescriptorCursor(rows=rows)
        if "SELECT axis_values FROM series_descriptor" in normalized:
            values = self._legacy_series.get(params[0])
            return _DescriptorCursor(rows=[] if values is None else [(values,)])
        if "SELECT axis_key FROM profile_axis" in normalized:
            return _DescriptorCursor(rows=[(value,) for value in
                                           self._profile_axes.get((params[0], params[1]), ())])
        if "SELECT detail_key FROM observed_collection_category" in normalized:
            return _DescriptorCursor(rows=[(value,) for value in
                                           self._categories.get(params[0], ())])
        if "SELECT DISTINCT observation_period FROM period_detail_observation" in normalized:
            return _DescriptorCursor(rows=[(value,) for value in
                                           self._periods.get(params[0], ())])
        if "SELECT comparison_detail,comparison_sex,comparison_scalar FROM profile_descriptor" in normalized:
            default = self._profile_defaults.get(params[0])
            return _DescriptorCursor(rows=[] if default is None else [default])
        if "from resource_publication p" in normalized.lower() and "retired=false" in normalized.lower() and "coalesce(to_jsonb(p)->>'storage'" in normalized.lower():
            ids = set(params[0]) if params else set()
            rows = [row for row in self._publication_rows if row[0] in ids]
            return _DescriptorCursor(rows=rows)
        raise AssertionError(f"Unexpected batched descriptor SQL: {normalized}")


class ReaderPublishedAcceptance:
    """Expose the reader's existing published predicates to discovery."""

    def __init__(self, conn, owned_series_route):
        self._conn = conn
        self._descriptor_conn = None
        self._prefetched = False
        self._reader = SemanticResourceReader(
            indicator_facts_snapshot=lambda *args, **kwargs: {"work_units": 1},
            indicator_comparison_preflight=lambda *args, **kwargs: {},
            indicator_comparison_snapshot=lambda *args, **kwargs: {},
            owned_series_route=owned_series_route,
            owned_named_reference_snapshot=lambda *args, **kwargs: {},
            comparison_field_selection=lambda fields: fields,
            max_owned_series_provenance_per_point=1,
        )
        self._domains = {}
        self._profile_defaults = {}

    def prefetch(self, resources):
        """Load the descriptor families the live shapes need, set-based.

        One query per family (at most seven), never one per resource, so the
        catalogue cost does not grow with the number of resources. A family
        absent from the live catalogue is not queried, which also keeps an
        upgrade schema without that family's tables readable.
        """
        if self._prefetched or not resources:
            return
        shapes = set().union(*(resource.shapes for resource in resources))
        series_rows = alias_rows = legacy_series_rows = ()
        profile_axis_rows = profile_default_rows = ()
        category_rows = period_rows = ()
        if shapes & {"ordered_series", "named_reference"}:
            series_rows = self._conn.execute(
                "SELECT dataset_id,theme_id,indicator_id,axis_values,axis_numeric_values,"
                "active_read_route FROM series_dataset_descriptor").fetchall()
            legacy_series_rows = self._conn.execute(
                "SELECT indicator_id,axis_values FROM series_descriptor").fetchall()
        if "named_reference" in shapes:
            alias_rows = self._conn.execute(
                "SELECT d.dataset_id,s.theme_id,d.indicator_id,d.reference_id,"
                "d.reference_indicator_id,d.active_read_route,s.axis_values "
                "FROM series_named_reference_descriptor d "
                "JOIN series_dataset_descriptor s USING(dataset_id,indicator_id)").fetchall()
        if "declared_profile" in shapes:
            profile_axis_rows = self._conn.execute(
                "SELECT indicator_id,axis_name,axis_key FROM profile_axis").fetchall()
            profile_default_rows = self._conn.execute(
                "SELECT indicator_id,comparison_detail,comparison_sex,comparison_scalar "
                "FROM profile_descriptor").fetchall()
        if shapes & {"period_detail", "anchored_membership"}:
            cellule_ids = set()
            if self._conn.execute("SELECT to_regclass('cellule_resource_descriptor')").fetchone()[0]:
                cellule_ids = {r[0] for r in self._conn.execute(
                    """SELECT d.resource_id FROM cellule_resource_descriptor d
                       JOIN resource_publication p ON p.resource_id=d.resource_id AND p.content_version=d.content_version
                       WHERE p.storage='cellule'""").fetchall()}
            if cellule_ids:
                category_rows = list(self._conn.execute(
                    "SELECT indicator_id,detail_key FROM observed_collection_category WHERE NOT (indicator_id = ANY(%s))",
                    (list(cellule_ids),)).fetchall())
            else:
                category_rows = list(self._conn.execute(
                    "SELECT indicator_id,detail_key FROM observed_collection_category").fetchall())
            if self._conn.execute("SELECT to_regclass('cellule_resource_descriptor')").fetchone()[0]:
                cellule_rows = self._conn.execute(
                    """SELECT d.resource_id, d.descriptor
                       FROM cellule_resource_descriptor d
                       JOIN resource_publication p ON p.resource_id = d.resource_id AND p.content_version = d.content_version
                       WHERE p.storage = 'cellule'""").fetchall()
                for resource_id, descriptor in cellule_rows:
                    if isinstance(descriptor, str):
                        descriptor = json.loads(descriptor)
                    kind = (descriptor or {}).get("kind") or (descriptor or {}).get("collection_kind")
                    if kind not in ("anchored_membership", "period_detail"):
                        continue
                    for entry in (descriptor or {}).get("detail_axis") or []:
                        row = (resource_id, entry.get("detail"))
                        if row not in category_rows:
                            category_rows.append(row)
        if "period_detail" in shapes:
            if 'cellule_ids' not in locals():
                cellule_ids = set()
                if self._conn.execute("SELECT to_regclass('cellule_resource_descriptor')").fetchone()[0]:
                    cellule_ids = {r[0] for r in self._conn.execute(
                        """SELECT d.resource_id FROM cellule_resource_descriptor d
                           JOIN resource_publication p ON p.resource_id=d.resource_id AND p.content_version=d.content_version
                           WHERE p.storage='cellule'""").fetchall()}
            if cellule_ids:
                period_rows = list(self._conn.execute(
                    "SELECT DISTINCT indicator_id,observation_period FROM period_detail_observation WHERE NOT (indicator_id = ANY(%s))",
                    (list(cellule_ids),)).fetchall())
            else:
                period_rows = list(self._conn.execute(
                    "SELECT DISTINCT indicator_id,observation_period FROM period_detail_observation"
                ).fetchall())
            if self._conn.execute("SELECT to_regclass('cellule_resource_descriptor')").fetchone()[0]:
                cellule_rows = self._conn.execute(
                    """SELECT d.resource_id, d.content_version
                       FROM cellule_resource_descriptor d
                       JOIN resource_publication p ON p.resource_id = d.resource_id AND p.content_version = d.content_version
                       WHERE p.storage = 'cellule'""").fetchall()
                existing = set(period_rows)
                for resource_id, content_version in cellule_rows:
                    for value in cellule_store.distinct_bloc_coordinate_values(
                            self._conn, resource_id, content_version, "observation_period"):
                        row = (resource_id, value)
                        if row not in existing:
                            period_rows.append(row)
                            existing.add(row)
        self._descriptor_conn = _BatchedDescriptorConnection(
            series_rows=series_rows,
            alias_rows=alias_rows,
            legacy_series_rows=legacy_series_rows,
            profile_axis_rows=profile_axis_rows,
            profile_default_rows=profile_default_rows,
            category_rows=category_rows,
            period_rows=period_rows,
        )
        self._prefetched = True

    def coordinate_domains(self, resource):
        if resource.resource_id not in self._domains:
            axes = tuple(dict.fromkeys((
                *resource.axes, *(axis for axis, _values in resource.axis_values))))
            probe = SimpleNamespace(
                resource=resource.resource_id,
                coordinates={axis: [] for axis in axes} or None)
            try:
                self._domains[resource.resource_id] = self._reader._coordinate_values(
                    self._descriptor_conn or self._conn, probe, resource, ordered=True)
            except PublicationUnavailable:
                # Discovery must remain usable when one resource's typed
                # descriptor is legitimately absent. Advertise no coordinate
                # point for it; its own read keeps the classified 503.
                self._domains[resource.resource_id] = None
        return self._domains[resource.resource_id]

    def profile_coordinates(self, item, resource):
        return self._reader._profile_comparison_coordinates(
            self._descriptor_conn or self._conn, item, resource,
            default_cache=self._profile_defaults)
