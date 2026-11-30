"""One shape-agnostic discovery projection over the reader's acceptance seams."""

from dataclasses import replace

from fastapi import HTTPException

from api.aedar_models import aedar_fixed_context_level_error
from api.resource_catalogue import ResourceCatalogue, validate_resource_item
from api.resource_requests import ResourceReadItem


class PublishedResourceAcceptance:
    """Keep only advertised values accepted by the reader's own predicates."""

    def __init__(self, reader_acceptance):
        self._reader_acceptance = reader_acceptance

    def coordinate_domains(self, resource):
        return self._reader_acceptance.coordinate_domains(resource)

    def accepts(self, resource, item):
        """Apply the same grammar and published predicates used by read preflight."""
        try:
            validate_resource_item(item, ResourceCatalogue((), (resource,), ()))
            domains = self.coordinate_domains(resource)
            for axis, values in (item.coordinates or {}).items():
                if axis in domains and not set(values) <= set(domains[axis]):
                    return False
            self._reader_acceptance.profile_coordinates(item, resource)
            if (item.intent.kind == "fixed_comparison"
                    and item.intent.context != "default"
                    and aedar_fixed_context_level_error(item.intent.context, item.target.type)):
                return False
        except ValueError:
            return False
        except HTTPException as error:
            if error.status_code == 422:
                return False
            raise
        return True

    @staticmethod
    def _filtered_cellule(resource, domains):
        if not resource.cellule:
            return None
        cellule = dict(resource.cellule)
        coordinates = []
        for coordinate in cellule.get("coordinates", ()):
            axis = coordinate.get("name")
            values = coordinate.get("values", ())
            if axis in domains:
                allowed = set(domains[axis])
                values = [value for value in values if str(value.get("value")) in allowed]
            coordinates.append({**coordinate, "values": list(values)})
        combinations = []
        for point in cellule.get("valid_combinations", ()):
            if all(axis not in domains or str(value) in set(domains[axis])
                   for axis, value in point.items()):
                combinations.append(dict(point))
        default = cellule.get("default_point")
        if default is not None and not all(
                axis not in domains or str(value) in set(domains[axis])
                for axis, value in default.items()):
            default = None
        return {**cellule, "coordinates": coordinates,
                "valid_combinations": combinations, "default_point": default}

    @staticmethod
    def _representative_point(resource):
        cellule = resource.cellule or {}
        point = dict(cellule.get("default_point") or {})
        if not point:
            combinations = cellule.get("valid_combinations") or []
            if combinations:
                point = dict(combinations[0])
        for coordinate in cellule.get("coordinates", ()):
            values = coordinate.get("values") or []
            if coordinate.get("name") not in point and values:
                point[coordinate["name"]] = values[0]["value"]
        if not point:
            for axis, values in resource.axis_values:
                if values:
                    point[axis] = values[0]
        return {axis: [str(value)] for axis, value in point.items()} or None

    @staticmethod
    def _item(resource, *, target_kind, level, intent_kind, context, coordinates):
        if target_kind == "named_reference":
            target = {"kind": "named_reference", "id": resource.target_ids[0]}
        else:
            target = {"kind": "territory", "type": level, "id": "discovery-probe"}
        intent = {"kind": intent_kind}
        if intent_kind == "fixed_comparison":
            intent["context"] = context
        elif intent_kind == "selected_comparison":
            intent["members"] = [{"type": level, "id": "discovery-probe"}]
        return ResourceReadItem.model_validate({
            "resource": resource.resource_id,
            "target": target,
            "coordinates": coordinates,
            "intent": intent,
        })

    def project(self, resource):
        """Keep only advertised values accepted by the reader's own predicates."""
        domains = self.coordinate_domains(resource)
        axis_values = tuple((axis, domains.get(axis, ()))
                            for axis, _values in resource.axis_values)
        candidate = replace(
            resource,
            axis_values=axis_values,
            cellule=self._filtered_cellule(resource, domains),
        )
        point = self._representative_point(candidate)
        territory_levels = tuple(level for level in resource.allowed_levels
                                 if "territory" in resource.target_kinds)
        has_named_reference = "named_reference" in resource.target_kinds

        facts_accepted = True
        if territory_levels:
            facts_accepted = all(self.accepts(candidate, self._item(
                candidate, target_kind="territory", level=level, intent_kind="facts",
                context=None, coordinates=point)) for level in territory_levels)
        if has_named_reference:
            facts_accepted = facts_accepted and self.accepts(candidate, self._item(
                candidate, target_kind="named_reference", level=resource.allowed_levels[0],
                intent_kind="facts", context=None, coordinates=point))

        selected_accepted = bool(territory_levels) and all(self.accepts(
            candidate, self._item(candidate, target_kind="territory", level=level,
                                  intent_kind="selected_comparison", context=None,
                                  coordinates=point)) for level in territory_levels)

        contexts_by_level = {}
        fixed_accepted = False
        if territory_levels:
            for level in territory_levels:
                contexts = tuple(resource.context_values or ("default",))
                accepted = tuple(context for context in contexts if self.accepts(
                    candidate, self._item(candidate, target_kind="territory", level=level,
                                          intent_kind="fixed_comparison", context=context,
                                          coordinates=point)))
                contexts_by_level[level] = accepted
                fixed_accepted = fixed_accepted or bool(accepted)

        intents = tuple(
            intent for intent in resource.intents
            if (intent == "facts" and facts_accepted)
            or (intent == "selected_comparison" and selected_accepted)
            or (intent == "fixed_comparison" and fixed_accepted)
        )
        context_values = resource.context_values
        level_contexts = {}
        if context_values and "fixed_comparison" in intents:
            level_contexts = contexts_by_level
            context_values = tuple(
                context for context in context_values
                if any(context in contexts for contexts in contexts_by_level.values()))
        return replace(
            candidate,
            intents=intents,
            context_values=context_values,
            context_values_by_level=level_contexts,
        )
