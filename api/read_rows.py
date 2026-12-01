"""The one read row of the semantic resource contract (ADR-0050, #1228).

Every intent answers with a single ``result`` container:

* the ``facts`` and ``cohort`` intents answer with ``result``: a list of
  Cellule rows in the layout below, whatever store serves the resource;
* the ``comparison`` intent answers with ``result``: its one comparison
  result, already resource-shape agnostic.

A row is a Cellule: the territory it is about, its declared coordinate values,
the value with its status, and its provenance. The row is the read counterpart
of ADR-0050 decision 1 — the resource's declared dimension names the
coordinates; the reader never invents a row layout per storage shape.

No shape word appears in a response. The layout that serves a resource is a
storage concern resolved once per request (``resource_layout``); it is not part
of the answer.
"""

# One row, one key set. Every reader emits exactly these keys so a client can
# validate a row without knowing which resource produced it; a key with no
# meaning for this Cellule is null (or an empty list for provenance).
FACT_ROW_KEYS = (
    "territory", "cellule", "value", "status", "label", "unit",
    "observation_period", "availability", "completeness",
    "denominator_semantics", "support_count", "denominator_count",
    "state_role", "missing_reason", "anchor_count", "anchor", "relation",
    "rider", "sources",
)

# The one provenance record: a source dataset identity, its vintage, the
# version the publication recorded, and its dates. A store that also publishes
# lineage (revision identity, dataset name, content hash) adds those keys; a
# store whose source is a citation adds its own. The five shared names never
# change, so ``name``/``source_name`` and ``version``/``source_version`` stop
# being two vocabularies for one fact.
SOURCE_KEYS = ("source_id", "name", "vintage_id", "version",
               "reference_date", "publication_date")

# A single fact row projects its value and status; the declared counts belong to
# the resource's scalar facet, never to a series or profile point. A projection
# that selects only facet fields still asks the row for its status.
FACT_PROJECTION_FIELDS = ("value", "status")


def fact_projection(fields):
    """The declared fields a single fact row can project."""
    if fields is None:
        return None
    selected = [field for field in fields if field in FACT_PROJECTION_FIELDS]
    return selected or ["status"]


def territory_identity(territory_id, territory_type, name=None):
    """The row's target identity, in the one territory vocabulary."""
    return {"id": territory_id, "type": territory_type, "name": name}


def source_record(*, source_id, name=None, vintage_id=None, version=None,
                  reference_date=None, publication_date=None, **lineage):
    """One provenance record in the shared source/vintage vocabulary."""
    record = {"source_id": source_id, "name": name, "vintage_id": vintage_id,
              "version": version, "reference_date": reference_date,
              "publication_date": publication_date}
    record.update(lineage)
    return record


def fact_row(*, territory, cellule=None, value=None, status=None, label=None,
             unit=None, observation_period=None, availability=None,
             completeness=None, denominator_semantics=None, support_count=None,
             denominator_count=None, state_role=None, missing_reason=None,
             anchor_count=None, anchor=None, relation=None, rider=None,
             sources=()):
    """One Cellule row with the complete row key set."""
    return {
        "territory": territory,
        "cellule": dict(cellule or {}),
        "value": value,
        "status": status,
        "label": label,
        "unit": unit,
        "observation_period": observation_period,
        "availability": availability,
        "completeness": completeness,
        "denominator_semantics": denominator_semantics,
        "support_count": support_count,
        "denominator_count": denominator_count,
        "state_role": state_role,
        "missing_reason": missing_reason,
        "anchor_count": anchor_count,
        "anchor": anchor,
        "relation": relation,
        "rider": rider,
        "sources": list(sources),
    }
