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

# The one closed set of Statut de Cellule (ADR-0050 decision 7, CONTEXT.md): a value
# exists if and only if the status is ``measured``. Every fact read answers with
# exactly these words, whichever store or table serves the resource.
CELLULE_STATUSES = ("measured", "suppressed", "not_available", "unsupported",
                    "not_published")

# The only stored word outside the set: the owned-series tables record a point
# with no value as ``missing`` (api/schema.sql, written by the series publishers).
# A point without a value carries no stronger claim than "not available", so the
# one reader of storage maps it there (#1229, audit § 5 T2); nothing else maps.
_STORED_STATUS_TO_CELLULE = {"missing": "not_available"}


def cellule_status(stored):
    """The Statut de Cellule a stored fact status stands for; unknown words are refused."""
    status = _STORED_STATUS_TO_CELLULE.get(stored, stored)
    if status not in CELLULE_STATUSES:
        raise ValueError(f"Fact status outside the Statut de Cellule set: {stored!r}")
    return status


# The AEDAR territory summary store records its reading as ``available`` /
# ``unavailable`` (its comparison-outcome column, T2b). Read as a fact, that word
# is the reading's Statut de Cellule: a published value is measured, none is not
# available. This is the one place the stored word is mapped; every reader of the
# summary store (resource snapshot and cohort) goes through it.
_SUMMARY_STORE_STATUS = {"available": "measured", "unavailable": "not_available"}


def summary_status(stored):
    """The Statut de Cellule of an AEDAR territory summary reading."""
    if stored not in _SUMMARY_STORE_STATUS:
        raise ValueError(f"AEDAR summary status outside the stored set: {stored!r}")
    return _SUMMARY_STORE_STATUS[stored]


# The Règle d'absence a resource declares (ADR-0050 decision 2): what an absent
# Cellule means. ``missing``: the value is missing, never zero. ``no``: a closed
# membership list, where absence is a declared « non ». Nothing is assumed.
ABSENCE_RULES = ("missing", "no")


def absence_rule(declared):
    """A resource's declared Règle d'absence; an undeclared rule is refused.

    A series descriptor declares its absence reading in ``absence_semantics``
    (``unavailable`` / ``no_record``): both say an absent Cellule is a missing
    value, never a zero and never a « non », so both read as the ``missing`` rule.
    A store that declares the rule itself (``cellule_resource_descriptor``) passes
    it through. A resource that declares nothing emits no rule: the reader never
    invents one.
    """
    if declared in ("unavailable", "no_record"):
        return "missing"
    if declared not in ABSENCE_RULES:
        raise ValueError(f"Règle d'absence outside the declared set: {declared!r}")
    return declared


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


def fact_row(*, territory, status, cellule=None, value=None, label=None,
             unit=None, observation_period=None, availability=None,
             completeness=None, denominator_semantics=None, support_count=None,
             denominator_count=None, state_role=None, missing_reason=None,
             anchor_count=None, anchor=None, relation=None, rider=None,
             sources=(), value_projected=True):
    """One Cellule row with the complete row key set.

    The status is required and must be a Statut de Cellule, and a value exists if
    and only if it is ``measured`` (ADR-0050 decision 7): a measured Cellule with no
    value and a value on any other status are both refused. ``value_projected`` is
    False only when the request's field selection left the value out.
    """
    status = cellule_status(status)
    if value is not None and status != "measured":
        raise ValueError(f"A {status} Cellule carries no value")
    if value is None and status == "measured" and value_projected:
        raise ValueError("A measured Cellule carries its value")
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
