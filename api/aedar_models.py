"""Typed response contracts for source-grain AEDAR reads."""

from datetime import date
from functools import lru_cache
import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, field_validator


AEDAR_MEASURE_KEYS = {
    f"count_{duration}_{mode}_{statistic}"
    for duration in (5, 10, 15, 20)
    for mode in ("walk", "transit", "transit_gain", "bike_lts2", "bike_lts4", "car")
    for statistic in ("share", "min", "max", *(f"decile{i}" for i in range(1, 10)), "mean")
}

# Registry-wide aggregate readings: sum the per-type share/mean over the
# complete TYPEQU registry. The 5 displayed mode identities and 4 horizons
# are a projection of the producer's existing measure coordinates; the
# additional transit_gain family is intentionally not a display mode.
AEDAR_AGGREGATE_MODES = ("walk", "transit", "bike_lts2", "bike_lts4", "car")
AEDAR_AGGREGATE_HORIZONS = (5, 10, 15, 20)

def _aedar_aggregate_key(mode, horizon, kind):
    if mode == "car" and horizon == 15:
        return "meanDiversity" if kind == "diversity" else "meanVolume"
    return f"{mode}{horizon}{'Diversity' if kind == 'diversity' else 'Volume'}"

AEDAR_AGGREGATE_READINGS = {
    _aedar_aggregate_key(mode, horizon, kind):
        f"count_{horizon}_{mode}_{'share' if kind == 'diversity' else 'mean'}"
    for mode in AEDAR_AGGREGATE_MODES
    for horizon in AEDAR_AGGREGATE_HORIZONS
    for kind in ("diversity", "volume")
}

# Declared Cellule axes for the two AEDAR families (#1076). They share
# `horizon` and `mode`; `statistic` belongs only to the 312-key aggregate and
# `kind` only to the 40 summary readings. Their product rebuilds the source
# measure vocabulary exactly — no family can satisfy the other's point.
AEDAR_MEASURE_HORIZONS = tuple(str(value) for value in AEDAR_AGGREGATE_HORIZONS)
AEDAR_MEASURE_MODES = ("walk", "transit", "transit_gain", "bike_lts2", "bike_lts4", "car")
AEDAR_MEASURE_STATISTICS = (
    "share", "min", "max", *(f"decile{i}" for i in range(1, 10)), "mean")
AEDAR_SUMMARY_KINDS = ("diversity", "volume")


def aedar_axes_match_registered_measures():
    """The declared aggregate axes reconstruct the registered 312 keys exactly."""
    rebuilt = {
        f"count_{horizon}_{mode}_{statistic}"
        for horizon in AEDAR_MEASURE_HORIZONS
        for mode in AEDAR_MEASURE_MODES
        for statistic in AEDAR_MEASURE_STATISTICS
    }
    return rebuilt == AEDAR_MEASURE_KEYS


# One family vocabulary, shared by discovery declarations, admission and the
# reader. The old ``measure`` union let one selector span both families; a
# declared Cellule resolves to exactly one of these before any read.
AEDAR_PER_CELL_FAMILY = "aedar_per_cell"
AEDAR_SUMMARY_FAMILY = "aedar_summary"

# Declared Cellule axes per resource kind. `typequ` is a real coordinate of the
# aggregate Cellule — equipment × horizon × mode × statistic — not a side list.
AEDAR_CELLULE_AXES = {
    "aedar_source_grain": ("typequ", "horizon", "mode", "statistic"),
    "aedar_territory_summary": ("horizon", "mode", "kind"),
}

# Fixed-comparison contexts are level-native. Discovery and every acceptance
# path use this one declaration; a flat context list cannot authorize a scope
# the published reader refuses.
AEDAR_FIXED_CONTEXT_LEVELS = {
    "density_class": ("commune",),
    "littoral": ("commune",),
    "epci": ("commune",),
    "bretagne": ("commune",),
    "same_level": ("epci", "departement"),
}


def aedar_fixed_context_level_error(context, territory_type):
    """Return the reader's established 422 for an invalid context/level pair."""
    if territory_type in AEDAR_FIXED_CONTEXT_LEVELS.get(context, ()):
        return None
    return {
        "density_class": "Density reference is available for commune scopes only",
        "littoral": "Littoral reference is available for commune scopes only",
        "same_level": "Same-level reference is unavailable for this territory scope",
        "epci": "Commune reference is unavailable for this territory scope",
        "bretagne": "Commune reference is unavailable for this territory scope",
    }.get(context, "AEDAR comparison context is not declared")


class AEDARAddressError(ValueError):
    """A declared AEDAR address is not well formed or crosses family lines."""


def aedar_measure_family(measures):
    """Name the one family a legacy ``measure`` selector belongs to, or None.

    Used only by the deprecated alias and by internal diagnostics. The declared
    address never contains a measure-key string.
    """
    requested = set(measures)
    if not requested:
        return None
    if requested <= AEDAR_MEASURE_KEYS:
        return AEDAR_PER_CELL_FAMILY
    if requested <= set(AEDAR_AGGREGATE_READINGS):
        return AEDAR_SUMMARY_FAMILY
    return None


# Deprecated: the pre-#1076 union selector is kept as a published symbol and as
# the semantics of the deprecated ``measure`` address alias. Both are removed
# by #1098, when the fiche migrates to declared Cellule coordinates.
AEDAR_COMPARISON_MEASURE_KEYS = frozenset(AEDAR_MEASURE_KEYS) | frozenset(AEDAR_AGGREGATE_READINGS)


def resolve_aedar_address(resource_kind, coordinates):
    """Translate a *declared* Cellule address to the internal read selectors.

    Returns ``(typequ, measures, family)``. ``typequ`` and ``measures`` are what
    the snapshot readers consume; ``measures`` is ``None`` for a measure-free,
    ``typequ``-scoped facts read, which addresses no Cellule and keeps returning
    every published measure of that equipment type. Family separation is
    enforced here: a summary point is not an aggregate point and vice versa.
    """
    coords = coordinates or {}
    if "measure" in coords:
        raise AEDARAddressError(
            "measure is not an AEDAR Cellule address; declare horizon, mode and "
            "statistic (per-cell) or horizon, mode and kind (summary)")
    axes = AEDAR_CELLULE_AXES[resource_kind]
    if resource_kind == "aedar_source_grain" and "kind" in coords:
        raise AEDARAddressError("summary Cellule coordinates are not declared for the AEDAR per-cell family")
    if (resource_kind == "aedar_territory_summary"
            and {"typequ", "statistic"} & set(coords)):
        raise AEDARAddressError("per-cell Cellule coordinates are not declared for the AEDAR summary family")
    unknown = set(coords) - set(axes)
    if unknown:
        raise AEDARAddressError(f"coordinate axis is not declared for AEDAR: {sorted(unknown)}")

    def one(axis):
        values = coords.get(axis)
        if not isinstance(values, (list, tuple)) or len(values) != 1 or not values[0]:
            raise AEDARAddressError(f"an AEDAR Cellule names exactly one {axis}")
        return str(values[0])

    if resource_kind == "aedar_source_grain":
        if {"horizon", "mode", "statistic"} & set(coords):
            missing = {"horizon", "mode", "statistic"} - set(coords)
            if missing:
                raise AEDARAddressError(
                    f"per-cell Cellule is missing {sorted(missing)} coordinate(s)")
            if not coords.get("typequ"):
                raise AEDARAddressError("a per-cell AEDAR Cellule requires its typequ coordinate")
            measure = f"count_{one('horizon')}_{one('mode')}_{one('statistic')}"
            if measure not in AEDAR_MEASURE_KEYS:
                raise AEDARAddressError("coordinate combination does not name a declared per-cell measure")
            return coords.get("typequ"), [measure], AEDAR_PER_CELL_FAMILY
        # Measure-free, typequ-scoped read of every measure: not a Cellule.
        return coords.get("typequ"), None, AEDAR_PER_CELL_FAMILY

    if {"horizon", "mode", "kind"} & set(coords):
        missing = {"horizon", "mode", "kind"} - set(coords)
        if missing:
            raise AEDARAddressError(
                f"summary Cellule is missing {sorted(missing)} coordinate(s)")
        mode, horizon, kind = one("mode"), one("horizon"), one("kind")
        if (mode not in AEDAR_AGGREGATE_MODES or horizon not in AEDAR_MEASURE_HORIZONS
                or kind not in AEDAR_SUMMARY_KINDS):
            raise AEDARAddressError("coordinate combination does not name a declared AEDAR summary")
        reading = _aedar_aggregate_key(mode, int(horizon), kind)
        if reading not in AEDAR_AGGREGATE_READINGS:
            raise AEDARAddressError("coordinate combination does not name a declared AEDAR summary")
        return None, [reading], AEDAR_SUMMARY_FAMILY
    return None, None, AEDAR_SUMMARY_FAMILY


def aedar_resolve(resource_kind, coordinates, intent_kind):
    """The single AEDAR address resolver: declared address or deprecated alias.

    Returns ``(typequ, measures, family, is_alias)``. Declared coordinates keep
    family separation; a ``measure`` alias keeps its frozen pre-#1076 semantics
    (including a summary reading on the aggregate resource) until #1098.
    Intent shape rules live here so admission, preflight and read share one path.
    """
    coords = coordinates or {}
    is_alias = "measure" in coords
    if is_alias:
        # Frozen pre-#1076 axes and domains. The aggregate accepted only
        # `typequ`/`measure` (plus the intent `context`), the summary only
        # `measure`; no declared coordinate may ride along and be discarded.
        allowed_axes = {"typequ", "measure"} if resource_kind == "aedar_source_grain" else {"measure"}
        unknown = set(coords) - allowed_axes
        if unknown:
            raise AEDARAddressError(
                f"deprecated measure alias accepts no other coordinate: {sorted(unknown)}")
        measures = list(coords["measure"])
        domain = (AEDAR_COMPARISON_MEASURE_KEYS if resource_kind == "aedar_source_grain"
                  else set(AEDAR_AGGREGATE_READINGS))
        if not measures or not set(measures) <= domain:
            raise AEDARAddressError("measure is not declared for this AEDAR resource")
        family = aedar_measure_family(measures)
        if family is None:
            raise AEDARAddressError(
                "Coordinate measure mixes aggregate readings with per-cell measures")
        typequ = coords.get("typequ")
    else:
        typequ, measures, family = resolve_aedar_address(resource_kind, coords)

    aggregate_reading = family == AEDAR_SUMMARY_FAMILY
    if intent_kind == "facts":
        if aggregate_reading and resource_kind == "aedar_source_grain":
            raise AEDARAddressError("Aggregate readings are comparison facets, not facts")
    if intent_kind in {"fixed_comparison", "selected_comparison"}:
        if not coords:
            raise AEDARAddressError("an AEDAR comparison requires its Cellule coordinates")
        if not measures:
            raise AEDARAddressError("an AEDAR comparison requires a measure")
        if aggregate_reading and typequ:
            raise AEDARAddressError("Aggregate readings are registry-wide and take no typequ coordinate")
        if not aggregate_reading and not typequ:
            raise AEDARAddressError("a per-cell AEDAR Cellule requires its typequ coordinate")
        if intent_kind == "fixed_comparison" and len(measures) != 1:
            raise AEDARAddressError("AEDAR comparison requires one measure coordinate")
    return typequ, measures, family, is_alias


def aedar_cohort_cellule(resource_kind, coordinates, intent_kind="facts"):
    """The one guard for a declared Cellule used as a whole-level cohort address.

    Returns ``(typequ, measure, family)``. The deprecated ``measure`` alias keeps
    its frozen pre-#1076 meaning until #1098 and is never a cohort address; a
    measure-free, ``typequ``-scoped read names no Cellule. Admission, preflight
    and read all call this helper so those rules cannot drift apart.
    """
    typequ, measures, family, is_alias = aedar_resolve(
        resource_kind, coordinates, intent_kind)
    if is_alias:
        raise AEDARAddressError("measure is not an AEDAR Cellule address")
    if not measures or len(measures) != 1:
        raise AEDARAddressError("an AEDAR cohort requires one declared Cellule")
    return typequ, measures[0], family


@lru_cache(maxsize=1)
def aedar_typequ_registry_size() -> int:
    """The producer-declared TYPEQU BPE registry count — one source of truth.

    This is the ``registry_count`` of the producer's typequ universe declaration,
    mirrored as the aggregate Cellule's ``registry_count`` in discovery. Readers
    take the number from here rather than hardcoding a domain fact.
    """
    path = Path(__file__).resolve().parents[1] / "pipeline/inst/extdata/aedar-typequ-universe.json"
    payload = json.loads(path.read_text(encoding="utf-8"))
    count = payload.get("registry_count")
    if not isinstance(count, int) or isinstance(count, bool) or count < 1:
        raise ValueError("typequ universe: registry count is missing")
    return count


class ThemeTerritorySelection(BaseModel):
    territory_type: Literal["commune", "epci", "departement", "region"]
    territory_id: str = Field(min_length=1, max_length=32)


class AEDARFactResponse(BaseModel):
    territory_id: str
    territory_type: Literal["commune", "epci", "departement", "region"]
    typequ: str
    typequ_label: str
    typequ_hierarchy_label: str
    typequ_description: str
    typequ_domain_code: str
    typequ_domain_label: str
    typequ_subdomain_code: str
    typequ_subdomain_label: str
    typequ_gamme: str | None
    typequ_gamme_status: Literal["classified", "hors_gamme", "absent"]
    typequ_source_order: int = Field(ge=1, le=235)
    identity: dict[str, str | None]
    n_addresses: int = Field(ge=0)
    n_observed: int = Field(ge=0)
    coverage_status: str
    measures: dict[str, float | None]
    source_id: str
    vintage_id: str
    source_url: str
    licence: str
    attribution: str
    reference_date: date | None
    publication_date: date | None

    @field_validator("measures")
    @classmethod
    def exact_aedar_measure_schema(cls, value):
        if not set(value) <= AEDAR_MEASURE_KEYS:
            raise ValueError("AEDAR fact contains an unregistered measure")
        return value


class AEDARTerritorialAggregateResponse(BaseModel):
    territory: ThemeTerritorySelection
    content_version: str
    reference_content_version: str
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0, le=10000)
    result: list[AEDARFactResponse]
