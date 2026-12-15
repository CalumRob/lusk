"""v1/v2 fact report for the owner's PC (issue #1365, ADR-0053 decision 7).

Turns facts read from the v1 API (restored production copy, served locally by
``api.main``) and from the v2 API (``api.v2_main``) into one flat fact shape::

    (resource, target_type, target_id, coordinates) ->
        (value, status, unit, canonical sources)

joins them through an explicit committed mapping table
(``fact_report_1365_mapping.json``), lists every difference, and proposes a
class for each difference group through a committed, reviewable rules table
(``fact_report_1365_rules.json``): ``v1 bug`` / ``v2 bug`` / ``intended`` /
``newer vintage``.  A group not covered by a rule lands in the explicit
``unclassified — owner`` class.

The script is read-only: it only issues GET/POST read requests to the two APIs
and writes its report files to ``--out-dir`` (outside the repository).  It
never connects to PostgreSQL itself and never writes to either database.  Raw
API responses are the only evidence used for values, statuses and provenance;
catalogues and the v2 target set are read through the same APIs.

Usage (both APIs running locally)::

    python -m api.scripts.fact_report_v1_v2 \
        --v1-api http://127.0.0.1:18081 \
        --v2-api http://127.0.0.1:18082 \
        --out-dir E:/Temp/opencode/wave1/report-1365
"""

from __future__ import annotations

import argparse
import csv
import fnmatch
import json
import math
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping, Optional, Sequence

import requests

HERE = Path(__file__).resolve().parent
DEFAULT_MAPPING = HERE / "fact_report_1365_mapping.json"
DEFAULT_RULES = HERE / "fact_report_1365_rules.json"
V1_TARGET_TYPES = ("commune", "epci", "departement", "region")
UNCLASSIFIED = "unclassified — owner"
CLASSES = ("v1 bug", "v2 bug", "intended", "newer vintage", UNCLASSIFIED)
DEFAULT_V1_BASIS = (
    "lusk_it_backup_check on 127.0.0.1:5432 (role lusk_it_volume), owner's "
    "restore of E:\\Backups\\lusk\\lusk-20261207-1733.dump, sha256 "
    "15A76E19D7DD80BBF3B0D12F7F2C1BE7B8EE32E9122533CC90FC4EAA7A4E93A7 "
    "(owner's statement); read-only through local API v1"
)
ASSOCIATED_PATHS = ("source_set_indexes",)

# Closed unit table (#1366 law decision 1, owner 2026-12-15).  Every unit
# string present in the v2 catalogue has an entry; a new/typo unit raises
# instead of silently producing a rate off by a factor.  The scale is applied
# to composable values (v2 publishes Composantes, the app law reads the scale
# from the unit text).  Stored convention for "%": both v1 and v2 store a
# fraction of 1 under unit "%" (0.1229 for 12.29 %), so the fact scale is 1
# (the display ×100 is presentation); the "… / 1 000 hab" variants and "‰/an"
# carry ×1000; plain counts/lengths/ratios carry 1.
UNIT_SCALES: dict[str, float] = {
    "%": 1.0,
    "adhésion": 1.0,
    "bornes": 1.0,
    "bornes / 1 000 hab": 1000.0,
    "bornes / station": 1.0,
    "ha": 1.0,
    "hab.": 1.0,
    "hab/km²": 1.0,
    "km": 1.0,
    "km / 1 000 hab": 1000.0,
    "km / 1 000 hab.": 1000.0,
    "m²/hab": 1.0,
    "pers./ménage": 1.0,
    "places / 1 000 hab": 1000.0,
    "places vélo / place voiture": 1.0,
    "salariés": 1.0,
    "stations": 1.0,
    "stations / 1 000 hab": 1000.0,
    "équipements": 1.0,
    "équipements / adresse": 1.0,
    "‰/an": 1000.0,
    "€": 1.0,
    "€/m²": 1.0,
}


def scale_from_unit(unit: Optional[str]) -> float:
    """One function reading the fact scale from the unit text (closed table)."""
    if unit not in UNIT_SCALES:
        raise ValueError(
            f"unknown published unit {unit!r}; add it to UNIT_SCALES only after "
            "an owner decision on its scale (#1366 law decision 1)")
    return UNIT_SCALES[unit]


RATE_RESOURCES = (
    "offre_cyclable_par_habitant",
    "reseaux_par_habitant",
    "places_stationnement_voiture_1000",
    "places_stationnement_velo_1000",
    "bornes_recharge_1000",
    "stations_service_1000",
)


# ---------------------------------------------------------------------------
# Small value helpers


def canonical_coord(coordinates: Mapping[str, Any]) -> tuple[tuple[str, str], ...]:
    """Deterministic coordinate tuple from a JSON coordinate mapping."""
    return tuple(sorted((str(k), str(v)) for k, v in coordinates.items()))


def coord_dict(coordinates: Sequence[tuple[str, str]]) -> dict[str, str]:
    return {k: v for k, v in coordinates}


def coord_text(coordinates: Sequence[tuple[str, str]]) -> str:
    return json.dumps(coord_dict(coordinates), ensure_ascii=False, sort_keys=True)


def _normalise_number(value: Any) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, (int, float)):
        if not math.isfinite(float(value)):
            return None
        return float(value)
    return None


def values_equal(a: Any, b: Any, *, rel: float = 1e-6, abs_tol: float = 1e-9) -> bool:
    """Compare two fact values after boolean/numeric normalisation."""
    na, nb = _normalise_number(a), _normalise_number(b)
    if na is None and nb is None:
        return True
    if na is None or nb is None:
        return False
    return abs(na - nb) <= max(abs_tol, rel * max(abs(na), abs(nb)))


def value_signature(a: Any, b: Any) -> str:
    """Deterministic, reviewable signature of a value difference (group key part)."""
    na, nb = _normalise_number(a), _normalise_number(b)
    if na is None or nb is None:
        return "presence"
    if na == 0:
        return "from_zero" if nb != 0 else "zero_vs_zero"
    if nb == 0:
        return "to_zero"
    ratio = nb / na
    if abs(ratio - 1.0) <= 1e-4:
        return "tiny_relative"
    if abs(ratio - 1.0) <= 0.05:
        return "small_relative_le_5pct"
    return "relative_other"


def normalize_v1_sources(sources: Optional[Sequence[Mapping[str, Any]]]) -> tuple:
    """Canonical v1 provenance tuple: (source_id, vintage, reference_date)."""
    out = []
    for source in sources or []:
        vintage = str(source.get("vintage_id") or "")
        # v1 joined composite vintages with '/', e.g. "2023/2023-01-01";
        # the leading segment is the v2 vintage_id.
        vintage = vintage.split("/")[0]
        out.append((
            str(source.get("source_id") or ""),
            vintage,
            source.get("reference_date"),
        ))
    return tuple(sorted(out))


def normalize_v2_sources(descriptor: Mapping[str, Any], set_index: Optional[int]) -> tuple:
    """Canonical v2 provenance tuple from descriptor source_sets[sets]."""
    if not set_index:
        return ()
    source_sets = descriptor.get("source_sets") or []
    sources = descriptor.get("sources") or []
    if not (1 <= set_index <= len(source_sets)):
        return ()
    out = []
    for source_index in source_sets[set_index - 1]:
        if not (1 <= source_index <= len(sources)):
            continue
        source = sources[source_index - 1]
        out.append((
            str(source.get("source_id") or ""),
            str(source.get("vintage_id") or ""),
            source.get("observation_date"),
        ))
    return tuple(sorted(out))


def sources_text(sources: Sequence) -> str:
    return ";".join(
        f"{sid}@{vintage}@{date if date is not None else ''}"
        for sid, vintage, date in sources
    )


def parse_sources_text(text: str) -> tuple:
    """Inverse used only by tests/inspection on the CSV representation."""
    if not text:
        return ()
    out = []
    for part in text.split(";"):
        sid, vintage, date = part.split("@", 2)
        out.append((sid, vintage, date if date else None))
    return tuple(out)


@dataclass(frozen=True)
class Fact:
    value: Optional[float]
    status: Optional[str]
    unit: Optional[str]
    sources: tuple


# ---------------------------------------------------------------------------
# Mapping table and rules table


def load_json(path: str | Path) -> Any:
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)


def load_mapping(path: str | Path = DEFAULT_MAPPING) -> dict:
    mapping = load_json(path)
    _validate_mapping(mapping)
    return mapping


def _validate_mapping(mapping: dict) -> None:
    resources = mapping.get("resources") or {}
    unmapped = mapping.get("v1_unmapped") or {}
    v2_only = mapping.get("v2_only_resources") or {}
    overlap = set(unmapped) & set(resources)
    if overlap:
        raise ValueError(f"v1 resources both mapped and unmapped: {sorted(overlap)}")
    for v1_id, entry in resources.items():
        if not isinstance(entry, dict):
            raise ValueError(f"mapping entry for {v1_id!r} must be an object")
        flatten = entry.get("flatten")
        if not flatten:
            raise ValueError(f"mapping entry for {v1_id!r} has no flatten kind")
        if flatten not in {"result", "result_state_role", "profile_split",
                           "anchored_membership", "aedar_aggregate", "aedar_summary"}:
            raise ValueError(f"mapping entry for {v1_id!r} has unknown flatten {flatten!r}")
    if set(v2_only) & {v for e in resources.values()
                       for v in mapped_v2_resources(e)}:
        raise ValueError("a v2 resource is both mapped and declared v2-only")
    for v2_id, entry in v2_only.items():
        if not isinstance(entry, dict) or not entry.get("reason"):
            raise ValueError(f"v2_only_resources[{v2_id!r}] needs a reason")


def mapped_v2_resources(entry: Mapping[str, Any]) -> list[str]:
    flatten = entry["flatten"]
    if flatten == "profile_split":
        return sorted({route["resource"] for route in entry["splits"]["detail"].values()})
    if flatten == "aedar_aggregate":
        return sorted({v["resource"] for v in entry["statistic_resources"].values()})
    if flatten == "aedar_summary":
        return sorted({v["resource"] for v in entry["family_resources"].values()})
    return [entry["v2_resource"]]


def v1_to_v2_resource_map(mapping: Mapping[str, Any]) -> dict[str, list[str]]:
    return {v1_id: mapped_v2_resources(entry)
            for v1_id, entry in (mapping.get("resources") or {}).items()}


def v2_to_v1_resource_map(mapping: Mapping[str, Any]) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for v1_id, v2_ids in v1_to_v2_resource_map(mapping).items():
        for v2_id in v2_ids:
            out.setdefault(v2_id, []).append(v1_id)
    return {k: sorted(v) for k, v in out.items()}


def load_rules(path: str | Path = DEFAULT_RULES) -> dict:
    if not Path(path).exists():
        return {"version": 1, "issue": "#1365", "rules": []}
    rules = load_json(path)
    if not isinstance(rules.get("rules"), list):
        raise ValueError("rules table must contain a 'rules' list")
    for rule in rules["rules"]:
        if rule.get("class") not in CLASSES:
            raise ValueError(f"rule {rule.get('group')!r} has unknown class {rule.get('class')!r}")
        if not rule.get("group") or not rule.get("reason"):
            raise ValueError(f"rule {rule!r} needs group and reason")
    return rules


def _source_vintage_ids(sources_text: Optional[str]) -> set[str]:
    return {s[1] for s in parse_sources_text(sources_text or "") if len(s) > 1 and s[1]}


def _sources_same_vintage(v1_sources_text: Optional[str], v2_sources_text: Optional[str]) -> bool:
    v1 = _source_vintage_ids(v1_sources_text)
    v2 = _source_vintage_ids(v2_sources_text)
    return bool(v1) and v1 == v2


def _equal_vintage_pair_in_counts(vintage_pairs: Optional[Mapping[Any, int]]) -> Optional[tuple]:
    """Return the first counted vintage pair with equal v1/v2 vintage ids."""
    for pair, count in (vintage_pairs or {}).items():
        if count <= 0:
            continue
        try:
            v1_ids, v2_ids = pair
        except (TypeError, ValueError):
            continue
        if set(v1_ids) and set(v1_ids) == set(v2_ids):
            return tuple(v1_ids), tuple(v2_ids)
    return None


def classify_group(group_key: str, rules: Mapping[str, Any], *,
                   examples: Optional[Sequence[Mapping[str, Any]]] = None,
                   vintage_pairs: Optional[Mapping[Any, int]] = None) -> dict:
    """Exact group match first, then ordered glob patterns; else unclassified.

    Guard: a "newer vintage" rule is refused when any fact of the group carries
    the same source vintage id on both sides (a different observation or
    reference date alone is provenance presentation, never a newer vintage).
    ``vintage_pairs`` holds the group's counted vintage-id pairs, covering
    aggregated count+example-only groups as well as recorded rows.
    """
    def result(rule: Mapping[str, Any], rule_name: str) -> dict:
        info = {"class": rule["class"], "decision": rule.get("decision"),
                "reason": rule["reason"], "evidence": rule.get("evidence"),
                "rule": rule_name}
        if info["class"] == "newer vintage":
            equal_pair = _equal_vintage_pair_in_counts(vintage_pairs)
            if equal_pair is not None:
                raise ValueError(
                    f"rule {rule_name!r} classifies {group_key!r} as newer vintage "
                    f"but the source vintage ids are equal (counted pair {equal_pair!r})")
            for example in examples or []:
                if _sources_same_vintage(example.get("v1_sources"),
                                         example.get("v2_sources")):
                    raise ValueError(
                        f"rule {rule_name!r} classifies {group_key!r} as newer vintage "
                        f"but the source vintage ids are equal "
                        f"({example.get('v1_sources')!r} vs {example.get('v2_sources')!r})")
        return info

    entries = rules.get("rules") or []
    for rule in entries:
        if rule["group"] == group_key:
            return result(rule, rule["group"])
    for rule in entries:
        pattern = rule["group"]
        if any(ch in pattern for ch in "*?[") and fnmatch.fnmatchcase(group_key, pattern):
            return result(rule, pattern)
    return {
        "class": UNCLASSIFIED,
        "decision": None,
        "reason": "no rule in fact_report_1365_rules.json covers this group",
        "evidence": None,
        "rule": None,
    }


# ---------------------------------------------------------------------------
# v1 flattening


def _row_fact(row: Mapping[str, Any]) -> Fact:
    return Fact(
        value=row.get("value"),
        status=row.get("status"),
        unit=row.get("unit"),
        sources=normalize_v1_sources(row.get("sources")),
    )


def _map_axis_coordinates(cell: Mapping[str, Any], entry: Mapping[str, Any]) -> dict:
    coordinates: dict[str, str] = dict(entry.get("fixed") or {})
    axes = entry.get("axes") or {}
    for v1_key, v1_value in (cell or {}).items():
        if v1_value is None:
            continue
        if v1_key not in axes:
            raise ValueError(
                f"unmapped v1 coordinate {v1_key!r}={v1_value!r} for entry {entry!r}")
        spec = axes[v1_key]
        mapped_key = (spec.get("keys") or {}).get(v1_value, v1_value)
        coordinates[spec["axis"]] = str(mapped_key)
    return coordinates


def flatten_v1_item(entry: Mapping[str, Any], payload: Mapping[str, Any],
                    target_type: str, target_id: str,
                    stats: Optional[dict] = None) -> dict:
    """Flatten one v1 semantic read payload into v2-keyed facts."""
    flatten = entry["flatten"]
    facts: dict[tuple, Fact] = {}

    def key(resource: str, coords: Mapping[str, Any]) -> tuple:
        return (resource, target_type, target_id, canonical_coord(coords))

    if flatten == "result":
        for row in payload.get("result") or []:
            cell = row.get("cellule") or {}
            coordinates = _map_axis_coordinates(cell, entry)
            obs_axis = entry.get("observation_period_axis")
            if obs_axis and row.get("observation_period") is not None:
                coordinates[obs_axis] = str(row["observation_period"])
            fact = _row_fact(row)
            facts[key(entry["v2_resource"], coordinates)] = fact
            if stats is not None:
                stats["v1_rows"] = stats.get("v1_rows", 0) + 1
        scalar_facet = entry.get("scalar_facet")
        if scalar_facet and isinstance(payload.get("scalar_facet"), Mapping):
            observation = payload["scalar_facet"].get("observation")
            if isinstance(observation, Mapping):
                coordinates = dict(scalar_facet.get("coordinates") or {})
                fact = _row_fact(observation)
                if not fact.unit:
                    facet_descriptor = payload["scalar_facet"].get("descriptor") or {}
                    unit = facet_descriptor.get("unit") if isinstance(facet_descriptor, Mapping) else None
                    if unit:
                        fact = Fact(fact.value, fact.status, unit, fact.sources)
                facts[key(entry["v2_resource"], coordinates)] = fact
                if stats is not None:
                    stats["v1_rows"] = stats.get("v1_rows", 0) + 1
        return facts

    if flatten == "result_state_role":
        state_field = entry.get("state_field", "state_role")
        axis_map = entry["axes"]["axis"]
        fallback_keys = set(entry.get("fallback_keys") or [])
        fallback_needed: dict[str, Fact] = {}
        state = {"resolved": set()}
        for row in payload.get("result") or []:
            cell = row.get("cellule") or {}
            v1_key = cell.get("axis")
            role = row.get(state_field)
            if role is not None:
                coordinates = dict(entry.get("fixed") or {})
                coordinates[axis_map["axis"]] = str((axis_map.get("keys") or {}).get(role, role))
                facts[key(entry["v2_resource"], coordinates)] = _row_fact(row)
                state["resolved"].add(str(role))
                if stats is not None:
                    stats["v1_rows"] = stats.get("v1_rows", 0) + 1
            elif v1_key in fallback_keys:
                fallback_needed.setdefault(str(v1_key), _row_fact(row))
            else:
                if stats is not None:
                    stats["v1_ignored_rows"] = stats.get("v1_ignored_rows", 0) + 1
                    reasons = stats.setdefault("v1_ignored_reasons", {})
                    reasons[entry.get("ignored_reason", "ignored row")] = (
                        reasons.get(entry.get("ignored_reason", "ignored row"), 0) + 1)
        for v1_key, fact in fallback_needed.items():
            if v1_key in state["resolved"]:
                continue
            coordinates = dict(entry.get("fixed") or {})
            coordinates[axis_map["axis"]] = str((axis_map.get("keys") or {}).get(v1_key, v1_key))
            facts[key(entry["v2_resource"], coordinates)] = fact
            if stats is not None:
                stats["v1_rows"] = stats.get("v1_rows", 0) + 1
        return facts

    if flatten == "profile_split":
        split_field = next(iter(entry["splits"]))
        routes = entry["splits"][split_field]
        for row in payload.get("result") or []:
            cell = row.get("cellule") or {}
            detail = cell.get(split_field)
            if detail not in routes:
                if stats is not None:
                    stats["v1_ignored_rows"] = stats.get("v1_ignored_rows", 0) + 1
                continue
            route = routes[detail]
            coordinates = dict(entry.get("fixed") or {})
            coordinates.update(route.get("axes") or {})
            facts[key(route["resource"], coordinates)] = _row_fact(row)
            if stats is not None:
                stats["v1_rows"] = stats.get("v1_rows", 0) + 1
        return facts

    if flatten == "anchored_membership":
        axes = entry["axes"]
        detail_spec = axes["detail"]
        for row in payload.get("result") or []:
            cell = row.get("cellule") or {}
            programme = cell.get("detail")
            if programme is None:
                continue
            mapped_programme = (detail_spec.get("keys") or {}).get(programme, programme)
            relation = row.get("relation")
            anchor = row.get("anchor")
            if relation == "member_anchor" and isinstance(anchor, Mapping) and anchor.get("id"):
                fact_target_type, fact_target_id = str(anchor.get("type")), str(anchor.get("id"))
            else:
                fact_target_type, fact_target_id = target_type, target_id
            coordinates = {detail_spec["axis"]: str(mapped_programme)}
            coordinates.update(entry.get("fixed") or {})
            fact = _row_fact(row)
            if isinstance(fact.value, bool):
                fact = Fact(1.0 if fact.value else 0.0, fact.status, fact.unit, fact.sources)
            facts[(entry["v2_resource"], fact_target_type, fact_target_id,
                   canonical_coord(coordinates))] = fact
            if stats is not None:
                stats["v1_rows"] = stats.get("v1_rows", 0) + 1
                if relation == "member_anchor":
                    stats["v1_member_anchor_rows"] = stats.get("v1_member_anchor_rows", 0) + 1
                elif relation == "covering_parent":
                    stats["v1_covering_parent_rows"] = stats.get("v1_covering_parent_rows", 0) + 1
        return facts

    raise ValueError(f"unsupported flatten in flatten_v1_item: {flatten!r}")


# ---------------------------------------------------------------------------
# v2 flattening


def flatten_v2_values(resource_id: str, payload: Mapping[str, Any],
                      targets: Sequence[Mapping[str, Any]],
                      stats: Optional[dict] = None) -> dict:
    """Flatten one v2 values body into flat facts for every target slot."""
    descriptor = payload["descriptor"]
    composable = bool(descriptor.get("composable"))
    unit_scale = scale_from_unit(descriptor.get("unit")) if composable else 1.0
    facts: dict[tuple, Fact] = {}
    for row in payload.get("rows") or []:
        coordinates = canonical_coord(row.get("coordinate") or {})
        numerators = row.get("numerators")
        denominators = row.get("denominators")
        values = row.get("values")
        statuses = row.get("statuses") or []
        set_indexes = row.get(ASSOCIATED_PATHS[0]) or []
        for index, target in enumerate(targets):
            target_type = str(target["territory_type"])
            target_id = str(target["territory_id"])
            status = statuses[index] if index < len(statuses) else None
            set_index = set_indexes[index] if index < len(set_indexes) else None
            value: Optional[float]
            if composable:
                numerator = numerators[index] if numerators is not None and index < len(numerators) else None
                denominator = denominators[index] if denominators is not None and index < len(denominators) else None
                if numerator is not None and denominator not in (None, 0) and math.isfinite(float(denominator)):
                    value = float(numerator) / float(denominator) * unit_scale
                else:
                    value = None
            else:
                value = values[index] if values is not None and index < len(values) else None
            fact = Fact(
                value=value,
                status=status,
                unit=descriptor.get("unit"),
                sources=normalize_v2_sources(descriptor, set_index),
            )
            facts[(resource_id, target_type, target_id, coordinates)] = fact
            if stats is not None:
                stats["v2_elements"] = stats.get("v2_elements", 0) + 1
    return facts


# ---------------------------------------------------------------------------
# HTTP pulls (read-only, no database access)


def _get_json(url: str, *, timeout: float = 300.0, retries: int = 2) -> Any:
    last = None
    for attempt in range(retries + 1):
        try:
            response = requests.get(url, timeout=timeout)
            if response.status_code == 200:
                return response.json()
            raise RuntimeError(f"GET {url} -> {response.status_code}: {response.text[:300]}")
        except requests.RequestException as exc:
            last = exc
            if attempt < retries:
                time.sleep(1.0 + attempt)
    raise RuntimeError(f"GET {url} failed: {last}")


def _post_read_batch(url: str, items: list[dict], *, timeout: float = 300.0) -> list[dict]:
    """POST one read-batch; split recursively on 413/404/422 atomic failures."""
    payload = {"items": items}
    response = requests.post(url, json=payload, timeout=timeout)
    if response.status_code == 200:
        return response.json().get("results") or []
    if response.status_code in (413, 404, 422, 503) and len(items) > 1:
        middle = len(items) // 2
        return _post_read_batch(url, items[:middle], timeout=timeout) + \
            _post_read_batch(url, items[middle:], timeout=timeout)
    if response.status_code in (404, 422, 503) and len(items) == 1:
        return [{"id": items[0]["id"], "error": response.json()
                 if response.headers.get("content-type", "").startswith("application/json")
                 else response.text, "status": response.status_code}]
    raise RuntimeError(
        f"POST {url} batch of {len(items)} -> {response.status_code}: {response.text[:300]}")


def fetch_v2_catalogue(api: str) -> dict:
    return _get_json(api.rstrip("/") + "/api/v2/catalogue")


def fetch_v2_targets(api: str, set_id: str = "tous_territoires") -> dict:
    return _get_json(api.rstrip("/") + f"/api/v2/targets/{set_id}")


def fetch_v2_values(api: str, resource_id: str, set_id: str = "tous_territoires") -> dict:
    return _get_json(api.rstrip("/") + f"/api/v2/values/{resource_id}?set={set_id}")


def fetch_v1_catalogue(api: str) -> dict:
    return _get_json(api.rstrip("/") + "/api/resources")


def _v1_batch_size(resource_id: str, flatten: str) -> int:
    if flatten == "aedar_aggregate":
        return 1
    if resource_id == "raccordement_courbe":
        return 12
    if resource_id in {"structure_age", "couverture_programmes", "conso_enaf_annuel",
                       "subventions_par_domaine"}:
        return 30
    return 80


def fetch_v1_resource_facts(api: str, v1_resource: Mapping[str, Any],
                            entry: Mapping[str, Any], targets: Sequence[Mapping[str, Any]],
                            workers: int, stats: dict) -> tuple[dict, dict]:
    """Read every v1 target declared for this resource through read-batch."""
    allowed = set(v1_resource.get("allowed_levels") or [])
    eligible = [t for t in targets
                if t["territory_type"] in allowed
                and t["territory_type"] in V1_TARGET_TYPES]
    flatten = entry["flatten"]
    batch_size = _v1_batch_size(v1_resource["resource_id"], flatten)
    # aedar special batches handled by the aedar driver; here non-aedar only
    groups = [eligible[i:i + batch_size] for i in range(0, len(eligible), batch_size)]

    def make_item(index: int, target: Mapping[str, Any]) -> dict:
        return {
            "id": f"t{index}",
            "resource": v1_resource["resource_id"],
            "target": {"kind": "territory", "type": target["territory_type"],
                       "id": str(target["territory_id"])},
            "intent": {"kind": "facts"},
        }

    def run_group(group: list[Mapping[str, Any]]):
        items = [make_item(i, t) for i, t in enumerate(group)]
        return group, _post_read_batch(api.rstrip("/") + "/api/resources/read-batch", items)

    facts: dict[tuple, Fact] = {}
    errors = []
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        futures = [pool.submit(run_group, group) for group in groups]
        for future in as_completed(futures):
            group, results = future.result()
            for index, result in enumerate(results):
                if "error" in result:
                    target = group[index] if index < len(group) else None
                    errors.append({"target": target, "error": result["error"]})
                    continue
                data = result.get("data") or {}
                target = data.get("target") or {}
                target_type = str(target.get("type") or group[index]["territory_type"])
                target_id = str(target.get("id") or group[index]["territory_id"])
                local = flatten_v1_item(entry, data, target_type, target_id, stats)
                for key, fact in local.items():
                    if key in facts:
                        stats["v1_duplicate_facts"] = stats.get("v1_duplicate_facts", 0) + 1
                        if facts[key] != fact:
                            stats["v1_conflicting_duplicates"] = (
                                stats.get("v1_conflicting_duplicates", 0) + 1)
                    else:
                        facts[key] = fact
                        stats["v1_unique_facts"] = stats.get("v1_unique_facts", 0) + 1
    stats.setdefault("v1_targets_requested", 0)
    stats["v1_targets_requested"] += len(eligible)
    return facts, {"errors": errors, "eligible_targets": len(eligible)}


# ---------------------------------------------------------------------------
# Comparison


def _example_value(value: Any) -> Any:
    if isinstance(value, str) and value != "":
        try:
            return float(value)
        except ValueError:
            return value
    return value


@dataclass
class Group:
    key: str
    count: int = 0
    examples: list = field(default_factory=list)
    ratios: list = field(default_factory=list)
    targets: set = field(default_factory=set)
    vintage_pairs: dict = field(default_factory=dict)

    def record_vintage_pair(self, v1_sources_text: Optional[str],
                            v2_sources_text: Optional[str], count: int = 1) -> None:
        if count <= 0:
            return
        v1_ids = tuple(sorted(_source_vintage_ids(v1_sources_text)))
        v2_ids = tuple(sorted(_source_vintage_ids(v2_sources_text)))
        if not v1_ids and not v2_ids:
            return
        pair = (v1_ids, v2_ids)
        self.vintage_pairs[pair] = self.vintage_pairs.get(pair, 0) + count

    def example(self, row: Mapping[str, Any]) -> None:
        if len(self.examples) < 3:
            self.examples.append({
                "target": f"{row.get('target_type')}:{row.get('target_id')}",
                "coordinates": row.get("coordinates"),
                "diff_kind": row.get("diff_kind"),
                "v1_value": _example_value(row.get("v1_value")),
                "v2_value": _example_value(row.get("v2_value")),
                "v1_status": row.get("v1_status"),
                "v2_status": row.get("v2_status"),
                "v1_sources": row.get("v1_sources"),
                "v2_sources": row.get("v2_sources"),
            })


def _source_diff_signature(v1_sources: tuple, v2_sources: tuple) -> str:
    """Coarse, reviewable source-difference signature (group key part)."""
    ids1 = {s[0] for s in v1_sources}
    ids2 = {s[0] for s in v2_sources}
    if not ids1 and ids2:
        return "v1_no_source_v2_has_source"
    if not ids2 and ids1:
        return "v2_no_source_v1_has_source"
    if ids1 == ids2:
        return "same_ids_different_provenance"
    if ids1 < ids2:
        return "v2_adds_only"
    if ids2 < ids1:
        return "v1_adds_only"
    return "source_ids_changed"


COUVERTURE_TO_ZERO_GROUP = "value:couverture_programmes:to_zero"
PROGRAMME_Q_P1_B = "q_p1_b_labelled_signed_ort"
PROGRAMME_Q_P2 = "q_p2_epci_ort_anchor"


def _is_one(value: Any) -> bool:
    return value is True or value == 1


def programmes_context(v2_facts: Mapping[tuple, Fact],
                       targets: Optional[Sequence[Mapping[str, Any]]] = None) -> dict:
    """Index the v2 programme anchors used to split the ORT to_zero rows."""
    epci_by_commune: dict[str, str] = {}
    for target in targets or []:
        if str(target.get("territory_type")) == "commune" and target.get("epci_id") is not None:
            epci_by_commune[str(target["territory_id"])] = str(target["epci_id"])
    labelled_communes: set[str] = set()
    epci_ort: set[str] = set()
    for (resource, target_type, target_id, coordinates), fact in v2_facts.items():
        if not _is_one(fact.value):
            continue
        coordinate = dict(coordinates)
        if resource == "couverture_programmes" and target_type == "commune":
            if coordinate.get("programme") in ("ACV", "PVD"):
                labelled_communes.add(str(target_id))
        elif resource == "convention_valant_ort" and target_type == "commune":
            labelled_communes.add(str(target_id))
        elif (resource == "couverture_programmes" and target_type == "epci"
              and coordinate.get("programme") == "ORT"):
            epci_ort.add(str(target_id))
    return {"epci_by_commune": epci_by_commune,
            "labelled_communes": labelled_communes,
            "epci_ort": epci_ort}


def couverture_ort_bucket(target_type: str, target_id: str, context: Mapping[str, Any]) -> Optional[str]:
    if target_type != "commune":
        return None
    target_id = str(target_id)
    if target_id in context["labelled_communes"]:
        return PROGRAMME_Q_P1_B
    epci = context["epci_by_commune"].get(target_id)
    if epci is not None and epci in context["epci_ort"]:
        return PROGRAMME_Q_P2
    return None


def _row_ratio(row: Mapping[str, Any]) -> Optional[float]:
    try:
        v1_value = float(row.get("v1_value"))
        v2_value = float(row.get("v2_value"))
    except (TypeError, ValueError):
        return None
    if v1_value == 0:
        return None
    ratio = v2_value / v1_value
    return ratio if math.isfinite(ratio) else None


def split_couverture_programmes_to_zero(differences: list[dict], groups: dict[str, Group],
                                        v2_facts: Mapping[tuple, Fact],
                                        targets: Optional[Sequence[Mapping[str, Any]]] = None) -> dict[str, Group]:
    """Split the ORT `to_zero` group by the v2 programme facts (#1364 Q-P1=B / Q-P2).

    Rows matching neither condition keep the base group key, which has no rule
    and therefore lands in `unclassified — owner`.
    """
    if COUVERTURE_TO_ZERO_GROUP not in groups:
        return groups
    rows = [row for row in differences if row.get("group_key") == COUVERTURE_TO_ZERO_GROUP]
    if not rows:
        return groups
    if len(rows) != groups[COUVERTURE_TO_ZERO_GROUP].count:
        raise ValueError("to_zero group count does not match recorded difference rows")
    del groups[COUVERTURE_TO_ZERO_GROUP]
    context = programmes_context(v2_facts, targets)
    for row in rows:
        try:
            coordinates = json.loads(row.get("coordinates") or "{}")
        except (TypeError, ValueError):
            coordinates = {}
        bucket = None
        if (row.get("resource_v2") == "couverture_programmes"
                and coordinates.get("programme") == "ORT"):
            bucket = couverture_ort_bucket(str(row.get("target_type")),
                                           str(row.get("target_id")), context)
        group_key = (f"{COUVERTURE_TO_ZERO_GROUP}:{bucket}" if bucket
                     else COUVERTURE_TO_ZERO_GROUP)
        row["group_key"] = group_key
        group = groups.setdefault(group_key, Group(key=group_key))
        group.count += 1
        group.example(row)
        group.record_vintage_pair(row.get("v1_sources"), row.get("v2_sources"))
        ratio = _row_ratio(row)
        if ratio is not None and len(group.ratios) < 500:
            group.ratios.append(ratio)
        group.targets.add((row.get("target_type"), str(row.get("target_id"))))
    return groups


def compare_facts(v1_facts: dict, v2_facts: dict, mapping: Mapping[str, Any],
                  *, v1_target_types: Sequence[str] = V1_TARGET_TYPES) -> tuple[list[dict], dict]:
    """Join flat facts and return (difference rows, groups)."""
    v2_only_resources = set(mapping.get("v2_only_resources") or {})
    mapped_v2 = set()
    for entry in (mapping.get("resources") or {}).values():
        mapped_v2.update(mapped_v2_resources(entry))
    v1_target_type_set = set(v1_target_types)
    v1_to_v2 = [None]

    differences: list[dict] = []
    groups: dict[str, Group] = {}
    reverse_v1 = v2_to_v1_resource_map(mapping)

    def add(group_key: str, row: dict, *, ratio=None, target=None,
            record_row: bool = True) -> None:
        group = groups.setdefault(group_key, Group(key=group_key))
        group.count += 1
        group.example(row)
        group.record_vintage_pair(row.get("v1_sources"), row.get("v2_sources"))
        if ratio is not None and isinstance(ratio, (int, float)) and math.isfinite(ratio):
            if len(group.ratios) < 500:
                group.ratios.append(float(ratio))
        if target is not None:
            group.targets.add(target)
        row["group_key"] = group_key
        if record_row:
            differences.append(row)

    all_keys = set(v1_facts) | set(v2_facts)
    # only compare resources mapped in the table (or declared v2-only)
    all_keys = {k for k in all_keys
                if k[0] in mapped_v2 or k[0] in v2_only_resources}
    for key in sorted(all_keys):
        resource, target_type, target_id, coordinates = key
        v1 = v1_facts.get(key)
        v2 = v2_facts.get(key)
        base_row = {
            "resource_v1": ",".join(reverse_v1.get(resource, [])) or "",
            "resource_v2": resource,
            "target_type": target_type,
            "target_id": target_id,
            "coordinates": coord_text(coordinates),
            "v1_value": "" if v1 is None else ("" if v1.value is None else v1.value),
            "v2_value": "" if v2 is None else ("" if v2.value is None else v2.value),
            "v1_status": "" if v1 is None or v1.status is None else v1.status,
            "v2_status": "" if v2 is None or v2.status is None else v2.status,
            "v1_sources": "" if v1 is None else sources_text(v1.sources),
            "v2_sources": "" if v2 is None else sources_text(v2.sources),
        }
        if v2 is None:
            if resource not in mapped_v2:
                continue
            status = v1.status if v1 is not None else "none"
            group_key = f"v1_only:{resource}:{status}"
            row = dict(base_row, diff_kind="v1_only")
            add(group_key, row)
            continue
        if v1 is None:
            if resource in v2_only_resources:
                group_key = f"v2_only_resource:{resource}"
                record_row = True
            elif target_type not in v1_target_type_set:
                group_key = f"v2_only_outside_v1_target:{resource}"
                # Structural slots on target types v1 never serves (uu/bv/aav):
                # reported as one group per resource (count + examples), not
                # one CSV row per explicit slot (ADR-0053 decision 1).
                record_row = False
            else:
                value = v2.value
                kind = ("none" if value is None else
                        "zero" if value == 0 else
                        "one" if value == 1 else "other")
                group_key = f"v2_only:{resource}:{target_type}:{v2.status}:{kind}"
                record_row = True
            row = dict(base_row, diff_kind="v2_only")
            add(group_key, row, record_row=record_row)
            continue

        # both sides present: compare value, status, sources independently
        if not values_equal(v1.value, v2.value):
            sig = value_signature(v1.value, v2.value)
            ratio = None
            if v1.value not in (None, 0) and v2.value is not None:
                try:
                    ratio = float(v2.value) / float(v1.value)
                except (TypeError, ValueError, ZeroDivisionError):
                    ratio = None
            group_key = f"value:{resource}:{sig}"
            row = dict(base_row, diff_kind="value")
            add(group_key, row, ratio=ratio, target=(target_type, target_id))
        if (v1.status or "") != (v2.status or ""):
            group_key = f"status:{resource}:{v1.status}->{v2.status}"
            row = dict(base_row, diff_kind="status")
            add(group_key, row, target=(target_type, target_id))
        if v1.sources != v2.sources:
            sig = _source_diff_signature(v1.sources, v2.sources)
            group_key = f"sources:{resource}:{sig}"
            row = dict(base_row, diff_kind="sources")
            add(group_key, row, target=(target_type, target_id))
    return differences, groups


# ---------------------------------------------------------------------------
# Report writing


def _fmt_num(value: Any, digits: int = 6) -> str:
    if value is None or value == "":
        return ""
    if isinstance(value, float):
        return f"{value:.{digits}g}"
    return str(value)


def write_outputs(out_dir: str | Path, *, differences: list[dict], groups: dict[str, Group],
                  rules: Mapping[str, Any], mapping: Mapping[str, Any], metadata: dict) -> dict:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    classes = {key: classify_group(key, rules, examples=groups[key].examples,
                                   vintage_pairs=groups[key].vintage_pairs)
               for key in groups}
    for row in differences:
        info = classes[row["group_key"]]
        if info["class"] == "newer vintage" and _sources_same_vintage(
                row.get("v1_sources"), row.get("v2_sources")):
            raise ValueError(
                f"group {row['group_key']!r} is classified newer vintage but its "
                f"source vintage ids are equal ({row.get('v1_sources')!r} vs "
                f"{row.get('v2_sources')!r})")

    differences_path = out / "differences.csv"
    fields = ["group_key", "class", "decision", "reason", "diff_kind",
              "resource_v1", "resource_v2", "target_type", "target_id",
              "coordinates", "v1_value", "v2_value", "v1_status", "v2_status",
              "v1_sources", "v2_sources"]
    with open(differences_path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in differences:
            info = classes[row["group_key"]]
            writer.writerow({
                "group_key": row["group_key"],
                "class": info["class"],
                "decision": info.get("decision") or "",
                "reason": info["reason"],
                "diff_kind": row.get("diff_kind", ""),
                "resource_v1": row.get("resource_v1", ""),
                "resource_v2": row.get("resource_v2", ""),
                "target_type": row.get("target_type", ""),
                "target_id": row.get("target_id", ""),
                "coordinates": row.get("coordinates", ""),
                "v1_value": row.get("v1_value", ""),
                "v2_value": row.get("v2_value", ""),
                "v1_status": row.get("v1_status", ""),
                "v2_status": row.get("v2_status", ""),
                "v1_sources": row.get("v1_sources", ""),
                "v2_sources": row.get("v2_sources", ""),
            })

    groups_path = out / "groups.csv"
    with open(groups_path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=[
            "group_key", "class", "decision", "reason", "fact_count",
            "target_count", "ratio_min", "ratio_max", "example_1", "example_2", "example_3"])
        writer.writeheader()
        for key in sorted(groups):
            group = groups[key]
            info = classes[key]
            writer.writerow({
                "group_key": key,
                "class": info["class"],
                "decision": info.get("decision") or "",
                "reason": info["reason"],
                "fact_count": group.count,
                "target_count": len(group.targets),
                "ratio_min": min(group.ratios) if group.ratios else "",
                "ratio_max": max(group.ratios) if group.ratios else "",
                "example_1": json.dumps(group.examples[0], ensure_ascii=False) if group.examples else "",
                "example_2": json.dumps(group.examples[1], ensure_ascii=False) if len(group.examples) > 1 else "",
                "example_3": json.dumps(group.examples[2], ensure_ascii=False) if len(group.examples) > 2 else "",
            })

    metadata = dict(metadata)
    metadata["group_count"] = len(groups)
    metadata["difference_row_count"] = len(differences)
    metadata["class_counts"] = {}
    for key, info in classes.items():
        metadata["class_counts"].setdefault(info["class"], 0)
        metadata["class_counts"][info["class"]] += groups[key].count
    metadata["unclassified_groups"] = sorted(
        key for key, info in classes.items() if info["class"] == UNCLASSIFIED)
    metadata_path = out / "metadata.json"
    metadata_path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")

    report_path = out / "report.md"
    report_path.write_text(
        render_report(differences=differences, groups=groups, classes=classes,
                      metadata=metadata, mapping=mapping),
        encoding="utf-8")
    return {"differences": str(differences_path), "groups": str(groups_path),
            "metadata": str(metadata_path), "report": str(report_path),
            "differences_rows": len(differences), "groups_rows": len(groups),
            "classes": classes}


def _md_escape(text: Any) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def render_report(*, differences: list[dict], groups: dict[str, Group],
                  classes: dict, metadata: dict, mapping: Mapping[str, Any]) -> str:
    lines = []
    lines.append("# Lusk — v1/v2 fact report (#1365)")
    lines.append("")
    lines.append(f"- Run UTC: {metadata['run_utc']}")
    lines.append(f"- Run duration: {metadata['duration_s']:.1f} s")
    lines.append(f"- v1 basis: {metadata['v1_basis']}")
    lines.append(f"- v1 API: `{metadata['v1_api']}` — v1 catalogue {metadata['v1_resources_total']} resources")
    lines.append(f"- v2 API: `{metadata['v2_api']}` — reference_version "
                 f"`{metadata['v2_reference_version']}`; v2 catalogue {metadata['v2_resources_total']} resources")
    lines.append("- v1 is not an authority. Every class below is a **proposal** for owner sign-off; "
                 "classes are produced only by `api/scripts/fact_report_1365_rules.json` "
                 "(group key -> class + cited decision), never by hand-labelled rows.")
    lines.append("")
    lines.append("## Method")
    lines.append("")
    lines.append("- Facts are read only through the APIs: v1 `GET /api/resources` + "
                 "`POST /api/resources/read-batch` (`intent: facts`) on every target level the v1 "
                 "catalogue allows; v2 `GET /api/v2/catalogue`, `GET /api/v2/targets/tous_territoires` "
                 "and `GET /api/v2/values/{resource}?set=tous_territoires`.")
    lines.append("- Flat fact shape: `(resource, target_type, target_id, coordinates)` -> "
                 "`(value, status, unit, source set)`. For v2 composable resources the value is "
                 "`numerator / denominator * scale_from_unit(unit)` (the #1366 law decision 1: the "
                 "scale lives in the unit text, read by one function over the closed table below; "
                 "an unknown unit raises); for non-composable resources it is the published `value`.")
    lines.append("- Mapping table: `api/scripts/fact_report_1365_mapping.json` (explicit v1 resource/axis/image -> "
                 "v2 resource/axis/key entries, plus v1-unmapped and v2-only lists with reasons).")
    lines.append("- Normalisation: " + "; ".join(
        f"{k}: {v}" for k, v in (mapping.get("normalisation") or {}).items()) + ".")
    lines.append("- Value comparison tolerance: values equal when both null, or "
                 "`abs(a-b) <= max(1e-9, 1e-6 * max(|a|, |b|))`. Value-difference group keys use a "
                 "deterministic ratio bucket (`tiny_relative` <=1e-4, `small_relative_le_5pct` <=5%, "
                 "`relative_other` beyond 5%).")
    lines.append("")
    lines.append("### Units and scales")
    lines.append("")
    lines.append("One closed table `UNIT_SCALES` covers every unit string present in the v2 "
                 "catalogue (`scale_from_unit` in `api/scripts/fact_report_v1_v2.py`, #1366 law "
                 "decision 1); any unknown unit raises. Stored convention for `%`: both v1 and v2 "
                 "store a fraction of 1 (0.1229 for 12.29 %), so its fact scale is 1 (the ×100 is "
                 "display formatting); the `… / 1 000 hab` variants and `‰/an` scale by ×1000; "
                 "plain counts, lengths and ratios scale by 1. The scale is applied to v2 "
                 "composable values only (v1 values already arrive at their published scale).")
    lines.append("")
    lines.append("| Unit string | scale_from_unit |")
    lines.append("| --- | ---: |")
    for unit in sorted(UNIT_SCALES):
        lines.append(f"| {_md_escape(unit)} | {_fmt_num(UNIT_SCALES[unit])} |")
    lines.append("")
    unit_pairs = metadata.get("unit_pairs") or []
    if unit_pairs:
        lines.append("Declared unit strings observed on joined facts (v1 unit -> v2 unit, count). "
                     "Every different unit pairing is visible here rather than silently converted.")
        lines.append("")
        lines.append("| v1 unit | v2 unit | facts |")
        lines.append("| --- | --- | ---: |")
        for pair in unit_pairs:
            lines.append(f"| {_md_escape(pair['v1_unit'])} | {_md_escape(pair['v2_unit'])} | {pair['count']} |")
    else:
        lines.append("No joined unit pair was observed.")
    lines.append("")
    rate_residuals = metadata.get("rate_residuals") or []
    if rate_residuals:
        lines.append("### Per-1,000 rate resources after unit scaling (Q-M9 residual)")
        lines.append("")
        lines.append("The six rate resources have `scale_from_unit(unit) = 1000` applied to v2 "
                     "composable ratios. Any remaining value differences are the Q-M9 change from "
                     "v1's population denominator to the canonical RP 2023 population; the table "
                     "reports the observed relative difference `|v2/v1 - 1|` per resource.")
        lines.append("")
        lines.append("| Resource | Residual value diffs | Median relative | Max relative |")
        lines.append("| --- | ---: | ---: | ---: |")
        for entry in rate_residuals:
            lines.append(f"| `{entry['resource']}` | {entry['count']} | "
                         f"{entry['median_relative']:.6g} | {entry['max_relative']:.6g} |")
        lines.append("")
    lines.append("### Target universe")
    lines.append("")
    counts = metadata.get("target_counts", {})
    lines.append("- v2 target set `tous_territoires`: " + ", ".join(
        f"{k} {v}" for k, v in sorted(counts.items())))
    lines.append("- v1 reads were issued only for the v1-declared target levels "
                 "(commune / epci / departement / region): "
                 f"{metadata.get('v1_target_universe', 0)} targets. v2 facts on uu / bv / aav are "
                 "listed as v2-only facts on targets outside the v1 target types.")
    if metadata.get("v1_target_errors"):
        concise = []
        for error in metadata["v1_target_errors"][:10]:
            target = error.get("target") or {}
            t_type = target.get("type") or target.get("territory_type")
            t_id = target.get("id") or target.get("territory_id")
            concise.append(f"{error.get('resource')} on {t_type}:{t_id}: {error.get('error')}")
        lines.append("- v1 target read errors (" + str(len(metadata["v1_target_errors"])) + "): "
                     + "; ".join(concise))
    lines.append("")
    lines.append("### Mapping coverage")
    lines.append("")
    lines.append(f"- v1 resources: {metadata['v1_resources_total']} total, "
                 f"{metadata['v1_resources_mapped']} mapped, "
                 f"{metadata['v1_resources_unmapped']} unmapped.")
    lines.append(f"- v2 resources: {metadata['v2_resources_total']} total, "
                 f"{metadata['v2_resources_mapped']} reached by a v1 mapping, "
                 f"{metadata['v2_resources_only']} v2-only.")
    lines.append(f"- v1 flattened facts: {metadata.get('v1_unique_facts', 0)} unique "
                 f"(from {metadata.get('v1_rows', 0)} response rows; "
                 f"{metadata.get('v1_duplicate_facts', 0)} duplicate rows collapsed, "
                 f"{metadata.get('v1_conflicting_duplicates', 0)} conflicting duplicates; "
                 f"{metadata.get('v1_ignored_rows', 0)} shape rows not mapped as coordinates, with reason in mapping table).")
    lines.append(f"- v2 flattened facts: {metadata.get('v2_elements', 0)} elements.")
    lines.append("")
    lines.append("#### v1 unmapped resources")
    lines.append("")
    if mapping.get("v1_unmapped"):
        lines.append("| v1 resource | reason | decision cited |")
        lines.append("| --- | --- | --- |")
        for rid, info in sorted(mapping["v1_unmapped"].items()):
            lines.append(f"| `{rid}` | {_md_escape(info.get('reason'))} | {_md_escape(info.get('decision'))} |")
    else:
        lines.append("None.")
    lines.append("")
    lines.append("#### v2-only resources (no v1 counterpart)")
    lines.append("")
    if mapping.get("v2_only_resources"):
        lines.append("| v2 resource | reason | decision cited | facts (rows in CSV) |")
        lines.append("| --- | --- | --- | --- |")
        for rid, info in sorted(mapping["v2_only_resources"].items()):
            key = f"v2_only_resource:{rid}"
            count = groups[key].count if key in groups else 0
            lines.append(f"| `{rid}` | {_md_escape(info.get('reason'))} | "
                         f"{_md_escape(info.get('decision'))} | {count} |")
    else:
        lines.append("None.")
    lines.append("")
    if metadata.get("v1_ignored_reasons"):
        lines.append("#### v1 shape rows not mapped as coordinates")
        lines.append("")
        for reason, count in metadata["v1_ignored_reasons"].items():
            lines.append(f"- {count} rows — {reason}")
        lines.append("")
    lines.append("## Difference groups")
    lines.append("")
    lines.append("Counts are difference events (one fact can contribute a value, a status and a "
                 "source difference, each listed in its own group). `decision` cites the committed "
                 "decision or producer evidence for the proposed class. Full per-fact rows are in "
                 "`differences.csv`; the same group table is in `groups.csv`.")
    row_counts: dict[str, int] = {}
    for row in differences:
        key = row.get("group_key")
        row_counts[key] = row_counts.get(key, 0) + 1
    total_counted = sum(group.count for group in groups.values())
    aggregated = sorted(
        (key, group.count, row_counts.get(key, 0))
        for key, group in groups.items()
        if row_counts.get(key, 0) < group.count)
    if aggregated:
        names = ", ".join(
            f"`{key}` ({count} counted, {rows} CSV rows)"
            for key, count, rows in aggregated)
        lines.append(
            f"Reconciliation: `differences.csv` has {len(differences)} data rows against "
            f"{total_counted} counted difference facts; "
            f"{total_counted - len(differences)} facts are held in {len(aggregated)} "
            f"count+example-only groups without per-fact CSV rows: {names}.")
    else:
        lines.append(
            f"Reconciliation: `differences.csv` has {len(differences)} data rows against "
            f"{total_counted} counted difference facts (one row per fact).")
    lines.append("")
    lines.append("| Group | Class proposed | Facts | Decision cited | Reason / evidence |")
    lines.append("| --- | --- | ---: | --- | --- |")
    for key in sorted(groups, key=lambda k: (-groups[k].count, k)):
        group = groups[key]
        info = classes[key]
        evidence = []
        if group.ratios:
            evidence.append(f"ratio v2/v1 min={min(group.ratios):.6g}, max={max(group.ratios):.6g}")
        if group.examples:
            ex = group.examples[0]
            evidence.append(
                f"e.g. {ex.get('target')} {ex.get('coordinates')} "
                f"v1={_fmt_num(ex.get('v1_value'))} v2={_fmt_num(ex.get('v2_value'))} "
                f"status {ex.get('v1_status') or '∅'}->{ex.get('v2_status') or '∅'}")
        reason = info["reason"]
        if evidence and not any(e in reason for e in evidence):
            reason = reason + " — " + "; ".join(evidence)
        lines.append(
            f"| `{_md_escape(key)}` | {_md_escape(info['class'])} | {group.count} | "
            f"{_md_escape(info.get('decision') or '—')} | {_md_escape(reason)} |")
    lines.append("")
    evidence_groups = sorted(
        key for key in groups
        if classes[key].get("evidence")
        or classes[key]["class"] in ("v1 bug", "newer vintage"))
    lines.append("## Evidence and examples for groups with cited evidence")
    lines.append("")
    if not evidence_groups:
        lines.append("No group carries cited evidence.")
    else:
        lines.append("One concrete example row per group, with the specific code line or source/issue "
                     "evidence the owner can check without opening the CSV.")
        lines.append("")
        for key in evidence_groups:
            group = groups[key]
            info = classes[key]
            example = group.examples[0] if group.examples else None
            lines.append(f"### `{key}` — {info['class']} ({group.count} facts)")
            lines.append("")
            lines.append(f"- Decision / issue cited: {info.get('decision') or '—'}")
            lines.append(f"- Specific evidence: {info.get('evidence') or info.get('reason')}")
            if example:
                lines.append(f"- Example target: `{example.get('target')}`, coordinates "
                             f"`{example.get('coordinates')}`")
                lines.append(f"  - v1: value={_fmt_num(example.get('v1_value'))}, "
                             f"status={example.get('v1_status') or '∅'}, sources=`{example.get('v1_sources') or ''}`")
                lines.append(f"  - v2: value={_fmt_num(example.get('v2_value'))}, "
                             f"status={example.get('v2_status') or '∅'}, sources=`{example.get('v2_sources') or ''}`")
            lines.append("")
    lines.append("")
    lines.append("## Unclassified — owner")
    lines.append("")
    unclassified = sorted(key for key, info in classes.items() if info["class"] == UNCLASSIFIED)
    if not unclassified:
        lines.append("No group is unclassified: every observed difference group is covered by a rule "
                     "in `api/scripts/fact_report_1365_rules.json`.")
    else:
        lines.append(f"{len(unclassified)} group(s) have no evidence-backed rule yet and need the owner's decision:")
        lines.append("")
        lines.append("| Group | Facts | Examples |")
        lines.append("| --- | ---: | --- |")
        for key in unclassified:
            group = groups[key]
            examples = "; ".join(
                f"{ex.get('target')} {ex.get('coordinates')} "
                f"v1={_fmt_num(ex.get('v1_value'))} v2={_fmt_num(ex.get('v2_value'))} "
                f"{ex.get('v1_status') or '∅'}->{ex.get('v2_status') or '∅'}"
                for ex in group.examples)
            lines.append(f"| `{_md_escape(key)}` | {group.count} | {_md_escape(examples)} |")
    lines.append("")
    # explicit unmatched sections
    lines.append("## v1 facts with no v2 counterpart")
    lines.append("")
    v1_only = sorted(k for k in groups if k.startswith("v1_only:"))
    if not v1_only:
        lines.append("None.")
    else:
        lines.append("| Group | Facts | Class proposed | Decision cited |")
        lines.append("| --- | ---: | --- | --- |")
        for key in v1_only:
            info = classes[key]
            lines.append(f"| `{_md_escape(key)}` | {groups[key].count} | "
                         f"{_md_escape(info['class'])} | {_md_escape(info.get('decision') or '—')} |")
    lines.append("")
    lines.append("## v2 facts with no v1 counterpart")
    lines.append("")
    v2_only = sorted(k for k in groups if k.startswith("v2_only"))
    if not v2_only:
        lines.append("None.")
    else:
        lines.append("| Group | Facts | Class proposed | Decision cited |")
        lines.append("| --- | ---: | --- | --- |")
        for key in v2_only:
            info = classes[key]
            lines.append(f"| `{_md_escape(key)}` | {groups[key].count} | "
                         f"{_md_escape(info['class'])} | {_md_escape(info.get('decision') or '—')} |")
    lines.append("")
    lines.append("## Comparisons published by v1 but left to the app in v2 — not compared")
    lines.append("")
    lines.append("v2 API v2 serves facts only (ADR-0053 decision 3: the app computes group statistics "
                 "and ranks by one JavaScript law). v1 published comparison results; they are not "
                 "recomputed here and no second implementation of the app law is built. One line per "
                 "v1 resource/intent:")
    lines.append("")
    for item in metadata.get("comparison_intents", []):
        lines.append(f"- `{item['resource']}` `{item['intent']}`: app-computed in v2, not compared.")
    lines.append("")
    lines.append("## v2 resource hashes (from the v2 catalogue API, backed by the DB `resource` table)")
    lines.append("")
    lines.append("| v2 resource | content_hash | reference_version | target_set | rows | elements | published_at |")
    lines.append("| --- | --- | --- | --- | ---: | ---: | --- |")
    for entry in metadata.get("v2_resource_hashes", []):
        lines.append(
            f"| `{entry['resource_id']}` | `{entry['content_hash']}` | "
            f"`{entry['reference_version']}` | `{entry['target_set']}` | "
            f"{entry['row_count']} | {entry['element_count']} | {entry.get('published_at')} |")
    lines.append("")
    if metadata.get("aedar"):
        lines.append("## AEDAR")
        lines.append("")
        for line in metadata["aedar"].get("report_lines", []):
            lines.append(line)
        lines.append("")
    if metadata.get("notes"):
        lines.append("## Notes / stopped checks")
        lines.append("")
        for note in metadata["notes"]:
            lines.append(f"- {note}")
        lines.append("")
    lines.append("## Output files")
    lines.append("")
    lines.append(f"- `differences.csv` — {len(differences)} difference events")
    lines.append(f"- `groups.csv` — {len(groups)} difference groups")
    lines.append("- `metadata.json` — machine-readable run metadata (bases, hashes, mapping coverage)")
    lines.append("- `report.md` — this report")
    lines.append("")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Orchestration


def build_metadata(*, v1_api: str, v2_api: str, mapping: Mapping[str, Any],
                   v1_catalogue: dict, v2_catalogue: dict, targets: list[dict],
                   v1_stats: dict, v2_stats: dict, v1_errors: list,
                   v1_basis: str, started: float) -> dict:
    v1_to_v2 = v1_to_v2_resource_map(mapping)
    mapped_v2 = {v2_id for ids in v1_to_v2.values() for v2_id in ids}
    v2_only_declared = set(mapping.get("v2_only_resources") or {})
    v2_ids = sorted(e["descriptor"]["resource_id"] for e in v2_catalogue["resources"])
    target_counts: dict[str, int] = {}
    for target in targets:
        target_counts[target["territory_type"]] = target_counts.get(target["territory_type"], 0) + 1
    v1_target_universe = sum(target_counts.get(t, 0) for t in V1_TARGET_TYPES)
    comparison_intents = []
    for resource in sorted(v1_catalogue["resources"], key=lambda r: r["resource_id"]):
        rid = resource["resource_id"]
        if rid not in v1_to_v2:
            continue
        for intent in sorted(set(resource.get("intents") or []) - {"facts"}):
            comparison_intents.append({"resource": rid, "intent": intent})
    hashes = []
    for entry in sorted(v2_catalogue["resources"], key=lambda e: e["descriptor"]["resource_id"]):
        descriptor = entry["descriptor"]
        hashes.append({
            "resource_id": descriptor["resource_id"],
            "content_hash": entry.get("content_hash"),
            "reference_version": entry.get("reference_version"),
            "target_set": entry.get("target_set"),
            "row_count": entry.get("row_count"),
            "element_count": entry.get("element_count"),
            "published_at": entry.get("published_at"),
        })
    merged = {
        "issue": "#1365",
        "run_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "duration_s": time.time() - started,
        "v1_api": v1_api,
        "v2_api": v2_api,
        "v1_basis": v1_basis,
        "v1_resources_total": len(v1_catalogue["resources"]),
        "v1_resources_mapped": len(v1_to_v2),
        "v1_resources_unmapped": len(mapping.get("v1_unmapped") or {}),
        "v2_resources_total": len(v2_ids),
        "v2_resources_mapped": len([r for r in v2_ids if r in mapped_v2]),
        "v2_resources_only": len([r for r in v2_ids if r in v2_only_declared]),
        "v2_reference_version": v2_catalogue.get("reference_version"),
        "target_counts": target_counts,
        "v1_target_universe": v1_target_universe,
        "v1_target_errors": v1_errors[:50],
        "comparison_intents": comparison_intents,
        "v2_resource_hashes": hashes,
        **{k: v for k, v in v1_stats.items()},
        **{k: v for k, v in v2_stats.items() if k not in {"v1_rows", "v1_ignored_rows"}},
        "v1_ignored_reasons": v1_stats.get("v1_ignored_reasons", {}),
    }
    for key in ("v1_duplicate_facts", "v1_conflicting_duplicates", "v1_ignored_rows",
                "v1_unique_facts", "v1_rows", "v2_elements"):
        merged.setdefault(key, 0)
    return merged


def run_report(*, v1_api: str, v2_api: str, out_dir: str | Path,
               mapping_path: str | Path = DEFAULT_MAPPING,
               rules_path: str | Path = DEFAULT_RULES,
               workers: int = 4, v1_basis: str = DEFAULT_V1_BASIS,
               skip_aedar: bool = False, resources_filter: Optional[list[str]] = None) -> dict:
    started = time.time()
    mapping = load_mapping(mapping_path)
    rules = load_rules(rules_path)
    v1_catalogue = fetch_v1_catalogue(v1_api)
    v2_catalogue = fetch_v2_catalogue(v2_api)
    targets_payload = fetch_v2_targets(v2_api)
    targets = targets_payload["members"]
    v1_catalog_by_id = {r["resource_id"]: r for r in v1_catalogue["resources"]}
    v2_catalog_by_id = {e["descriptor"]["resource_id"]: e for e in v2_catalogue["resources"]}

    v1_to_v2 = v1_to_v2_resource_map(mapping)
    v2_only_declared = set(mapping.get("v2_only_resources") or {})
    mapped_v2 = {v2_id for ids in v1_to_v2.values() for v2_id in ids}

    # completeness check of the catalogue mapping
    missing_v1 = sorted(set(v1_catalog_by_id) - set(v1_to_v2) - set(mapping.get("v1_unmapped") or {}))
    if missing_v1:
        raise RuntimeError(f"v1 catalogue resources absent from the mapping table: {missing_v1}")
    missing_v2 = sorted(set(v2_catalog_by_id) - mapped_v2 - v2_only_declared)
    if missing_v2:
        raise RuntimeError(f"v2 catalogue resources absent from the mapping table: {missing_v2}")

    aedar_v1 = {"aedar_territorial_aggregate", "aedar_territory_summary"}
    aedar_v2 = {"aedar_part", "aedar_moyenne", "aedar_distribution"}

    v1_facts: dict[tuple, Fact] = {}
    v1_stats: dict[str, Any] = {}
    v1_errors: list = []
    v2_facts: dict[tuple, Fact] = {}
    v2_stats: dict[str, Any] = {}

    # --- pull v1 mapped resources (non-AEDAR here) ---
    for v1_id, entry in sorted((mapping["resources"]).items()):
        if resources_filter and v1_id not in resources_filter:
            continue
        if entry["flatten"] in {"aedar_aggregate", "aedar_summary"}:
            continue
        facts, info = fetch_v1_resource_facts(
            v1_api, v1_catalog_by_id[v1_id], entry, targets, workers, v1_stats)
        v1_facts.update(facts)
        for error in info["errors"]:
            v1_errors.append({"resource": v1_id, **error})

    # --- pull v2 non-AEDAR values ---
    wanted_v2 = None
    if resources_filter:
        wanted_v2 = set(resources_filter)
        for v1_id in resources_filter:
            wanted_v2.update(v1_to_v2.get(v1_id, []))
    for v2_id in sorted(v2_catalog_by_id):
        if wanted_v2 is not None and v2_id not in wanted_v2:
            continue
        if v2_id in aedar_v2:
            continue
        entry = v2_catalog_by_id[v2_id]
        payload = fetch_v2_values(v2_api, v2_id, "tous_territoires")
        if payload.get("reference_version") != v2_catalogue.get("reference_version"):
            raise RuntimeError(f"v2 values of {v2_id} returned a different reference_version")
        if payload.get("content_hash") != entry.get("content_hash"):
            raise RuntimeError(f"v2 values of {v2_id} returned a different content_hash")
        v2_facts.update(flatten_v2_values(v2_id, payload, targets, v2_stats))

    notes: list[str] = []
    aedar_meta = None
    aedar_differences: list[dict] = []
    aedar_groups: dict[str, Group] = {}
    aedar_stats: dict[str, Any] = {}
    if not skip_aedar:
        from api.scripts import fact_report_v1_v2_aedar as aedar_module
        aedar_result = aedar_module.run_aedar(
            v1_api=v1_api, v2_api=v2_api, mapping=mapping,
            v1_catalog_by_id=v1_catalog_by_id, v2_catalog_by_id=v2_catalog_by_id,
            v1_catalogue=v1_catalogue, v2_catalogue=v2_catalogue,
            targets=targets, workers=workers,
            progress=lambda message: print(message, flush=True))
        aedar_differences = aedar_result.get("differences") or []
        aedar_groups = aedar_result.get("groups") or {}
        aedar_meta = aedar_result.get("meta")
        aedar_stats = aedar_meta.get("stats", {}) if aedar_meta else {}
        if aedar_result.get("differences"):
            notes.append(f"AEDAR differences are included in the same join ({aedar_result.get('facts_note', '')}).")
        for note in (aedar_meta or {}).get("notes", []):
            notes.append(note)
        for error in (aedar_meta or {}).get("errors", []):
            v1_errors.append({"resource": "aedar", **error})
    else:
        notes.append("AEDAR resources were skipped (--skip-aedar); no AEDAR comparison is reported.")

    unit_pairs = []
    pair_counts: dict[tuple, int] = {}
    for key in set(v1_facts) & set(v2_facts):
        v1_fact, v2_fact = v1_facts[key], v2_facts[key]
        pair = (v1_fact.unit or "", v2_fact.unit or "")
        pair_counts[pair] = pair_counts.get(pair, 0) + 1
    for (u1, u2), count in sorted(pair_counts.items(), key=lambda item: -item[1])[:40]:
        unit_pairs.append({"v1_unit": u1, "v2_unit": u2, "count": count})

    differences, groups = compare_facts(v1_facts, v2_facts, mapping)
    split_couverture_programmes_to_zero(differences, groups, v2_facts, targets)
    if aedar_groups:
        differences.extend(aedar_differences)
        for key, group in aedar_groups.items():
            if key in groups:
                existing = groups[key]
                existing.count += group.count
                existing.examples.extend(
                    group.examples[:max(0, 3 - len(existing.examples))])
                existing.ratios.extend(group.ratios)
                existing.targets.update(group.targets)
                for pair, count in group.vintage_pairs.items():
                    existing.vintage_pairs[pair] = existing.vintage_pairs.get(pair, 0) + count
            else:
                groups[key] = group
    for key in ("v1_rows", "v1_unique_facts"):
        if key in aedar_stats:
            v1_stats[key] = v1_stats.get(key, 0) + aedar_stats[key]
    if "v2_elements" in aedar_stats:
        v2_stats["v2_elements"] = v2_stats.get("v2_elements", 0) + aedar_stats["v2_elements"]

    metadata = build_metadata(
        v1_api=v1_api, v2_api=v2_api, mapping=mapping,
        v1_catalogue=v1_catalogue, v2_catalogue=v2_catalogue, targets=targets,
        v1_stats=v1_stats, v2_stats=v2_stats, v1_errors=v1_errors,
        v1_basis=v1_basis, started=started)
    if aedar_meta is not None:
        metadata["aedar"] = aedar_meta
    metadata["unit_pairs"] = unit_pairs
    rate_values: dict[str, list[float]] = {}
    for row in differences:
        if row.get("diff_kind") != "value" or row.get("resource_v2") not in RATE_RESOURCES:
            continue
        try:
            v1_value = float(row.get("v1_value"))
            v2_value = float(row.get("v2_value"))
        except (TypeError, ValueError):
            continue
        if v1_value == 0:
            continue
        relative = abs(v2_value / v1_value - 1.0)
        if math.isfinite(relative):
            rate_values.setdefault(row["resource_v2"], []).append(relative)
    rate_residuals = []
    for resource in RATE_RESOURCES:
        values = sorted(rate_values.get(resource, []))
        if not values:
            rate_residuals.append({"resource": resource, "count": 0,
                                   "median_relative": 0.0, "max_relative": 0.0})
            continue
        middle = len(values) // 2
        median = (values[middle] if len(values) % 2 else
                  (values[middle - 1] + values[middle]) / 2.0)
        rate_residuals.append({
            "resource": resource,
            "count": len(values),
            "median_relative": median,
            "max_relative": max(values),
        })
    metadata["rate_residuals"] = rate_residuals
    if notes:
        metadata["notes"] = notes
    outputs = write_outputs(out_dir, differences=differences, groups=groups,
                            rules=rules, mapping=mapping, metadata=metadata)
    return outputs


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--v1-api", default="http://127.0.0.1:18081")
    parser.add_argument("--v2-api", default="http://127.0.0.1:18082")
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--mapping", default=str(DEFAULT_MAPPING))
    parser.add_argument("--rules", default=str(DEFAULT_RULES))
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--v1-basis", default=DEFAULT_V1_BASIS)
    parser.add_argument("--skip-aedar", action="store_true")
    parser.add_argument("--resources", nargs="*",
                        help="optional restriction to a list of v1/v2 resource ids (development only)")
    args = parser.parse_args(argv)
    outputs = run_report(
        v1_api=args.v1_api, v2_api=args.v2_api, out_dir=args.out_dir,
        mapping_path=args.mapping, rules_path=args.rules, workers=args.workers,
        v1_basis=args.v1_basis, skip_aedar=args.skip_aedar,
        resources_filter=args.resources)
    print(json.dumps({
        "report": outputs["report"],
        "differences": outputs["differences"],
        "groups": outputs["groups"],
        "differences_rows": outputs["differences_rows"],
        "groups_rows": outputs["groups_rows"],
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
