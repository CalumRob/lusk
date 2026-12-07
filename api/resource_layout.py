"""Resolve once which store presents a resource's Cellules.

ADR-0050 decouples the answer from the store: a resource is read from the
Cellule store because ``resource_publication.storage`` says so, and from a
retained legacy table only while the migration has not reached it yet. The
readers therefore never ask "which shape is this?" by probing serving tables in
several places: they ask this module once.

The producer/registry shape word (``scalar``, ``declared_profile``,
``ordered_series``, ``period_detail``, ``anchored_membership``,
``named_reference``) is the read layout's name. It is the one shape vocabulary:
the storage table names are an implementation detail of the legacy layouts
below and never reach a response, and the response carries no shape word at
all.
"""

from dataclasses import dataclass

from fastapi import HTTPException

from api import cellule_store
from api.observed_collections import collection_descriptors
from api.publication_outcomes import family_for_resource, publication_unavailable

# The retained legacy store layouts, in the order their descriptors are probed.
# This tuple is the only place a serving table name selects a read layout.
_LEGACY_LAYOUTS = (
    ("scalar_descriptor", "scalar"),
    ("profile_descriptor", "declared_profile"),
    ("series_descriptor", "legacy_series"),
)

_DECLARED_ALIASES = {"legacy_series": "ordered_series"}

CELLULE = "cellule"
OWNED_SERIES = "owned_series"
COLLECTION = "collection"
SCALAR = "scalar"
DECLARED_PROFILE = "declared_profile"
LEGACY_SERIES = "legacy_series"


@dataclass(frozen=True)
class ReadLayout:
    """The one store layout that answers a resource, and its declared shape."""

    store: str
    shape: str
    route: tuple | None = None
    collection: dict | None = None


def declared_shape(shape, resource):
    """Refuse a published layout its producer declaration does not carry."""
    declared = _DECLARED_ALIASES.get(shape, shape)
    if declared not in resource.shapes:
        raise HTTPException(503, "Published storage shape differs from its producer declaration")
    return shape


def _legacy_layouts(conn, resource_id):
    """The legacy descriptor rows one resource has, probed once."""
    layouts = []
    for relation, shape in _LEGACY_LAYOUTS:
        if conn.execute("SELECT to_regclass(%s)", (relation,)).fetchone()[0] and conn.execute(
                f"SELECT 1 FROM {relation} WHERE indicator_id=%s", (resource_id,)).fetchone():
            layouts.append(shape)
    return layouts


def layout_shapes(conn, resource_id):
    """The stores a resource's facts live in, as ``(relation, layout)`` rows.

    The registry decides first: a resource it places in the Cellule store never
    falls back to a legacy table. The rows use the declared layout names this
    module owns; no caller probes a serving table of its own.
    """
    state = cellule_store.resource_state(conn, resource_id)
    if state is not None and state[0] == "cellule":
        return ([(cellule_store.DESCRIPTOR_RELATION, state[1])]
                if cellule_store.descriptor_for(conn, resource_id, state[1]) else [])
    found = _legacy_layouts(conn, resource_id)
    return [(relation, shape) for relation, shape in _LEGACY_LAYOUTS if shape in found]


def read_layout(conn, item, resource):
    """Which layout answers this resource's facts, and its route metadata."""
    from api.snapshot_reads import _owned_series_route

    # The registry names the store; a resource it places in the Cellule store
    # never falls back to a legacy layout.
    state = cellule_store.resource_state(conn, item.resource)
    if state is not None and state[0] == "cellule":
        if state[1] in ("collection", "observed_collection"):
            collections = collection_descriptors(conn, indicator_id=item.resource)
            if not collections:
                publication_unavailable("collection", "Observed collection publication is missing or incompatible")
            return ReadLayout(COLLECTION, declared_shape(collections[0]["kind"], resource),
                              collection=collections[0])
        return ReadLayout(CELLULE, declared_shape(state[1], resource))
    route = (_owned_series_route(conn, item.resource)
             if "ordered_series" in resource.shapes else None)
    if route and not route[2]:
        return ReadLayout(OWNED_SERIES, "ordered_series", route=route)
    collections = collection_descriptors(conn, indicator_id=item.resource)
    if collections:
        if layout_shapes(conn, item.resource):
            raise HTTPException(503, "Indicator has ambiguous collection/storage declarations")
        return ReadLayout(COLLECTION, collections[0]["kind"], collection=collections[0])
    layouts = _legacy_layouts(conn, item.resource)
    if not layouts:
        publication_unavailable(family_for_resource(resource),
            "Indicator has ambiguous or unavailable published storage shapes")
    if len(layouts) != 1:
        raise HTTPException(503, "Indicator has ambiguous or unavailable published storage shapes")
    return ReadLayout(layouts[0], declared_shape(layouts[0], resource))
