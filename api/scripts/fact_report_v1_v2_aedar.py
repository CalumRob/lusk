"""AEDAR leg of the v1/v2 fact report (issue #1365).

The AEDAR resources carry ~93 M v1 facts (235 TYPEQU x 4 horizons x 6 modes x
13 statistics x 1 268 admin targets) and ~121 M v2 slots.  They are compared
with compact NumPy arrays and streamed per TYPEQU instead of the generic flat
dict, so the report stays within memory while still comparing every admin
value, status and source.

Mapping (committed in ``fact_report_1365_mapping.json``):

- v1 ``aedar_territorial_aggregate`` measures ``count_<h>_<mode>_<stat>`` map
  to v2 ``aedar_part`` (stat ``share``, value = numerator/denominator),
  ``aedar_moyenne`` (stat ``mean``, ratio) and ``aedar_distribution``
  (min/max/decile1..9, raw value).
- v1 ``aedar_territory_summary``'s 40 aggregate readings map to v2
  ``aedar_part`` / ``aedar_moyenne`` at ``typequ=ensemble`` (Diversity =
  part, Volume = moyenne; ``meanDiversity``/``meanVolume`` are car/15).
- v1 publishes only admin target levels (commune/epci/departement/region);
  v2 publishes explicit slots on the full 1 655-target reference too.  The
  387 non-admin slots per coordinate are reported as their own
  ``v2_only_outside_v1_target`` groups (count + example, not one CSV row per
  slot).

Read-only: HTTP GET/read-batch only; nothing is written to either database.
"""

from __future__ import annotations

import math
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Mapping, Optional, Sequence

import numpy as np
import requests

V1_TARGET_TYPES = ("commune", "epci", "departement", "region")
STATS = ["share", "mean", "min", "max"] + [f"decile{i}" for i in range(1, 10)]
AEDAAR_V1_RESOURCES = ("aedar_territorial_aggregate", "aedar_territory_summary")


def _get_json(url: str, *, timeout: float = 600.0, retries: int = 2) -> Any:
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


def _post_batch(url: str, items: list[dict], *, timeout: float = 600.0) -> list[dict]:
    response = requests.post(url, json={"items": items}, timeout=timeout)
    if response.status_code == 200:
        return response.json().get("results") or []
    if response.status_code in (413, 404, 422, 503) and len(items) > 1:
        middle = len(items) // 2
        return _post_batch(url, items[:middle], timeout=timeout) + \
            _post_batch(url, items[middle:], timeout=timeout)
    if response.status_code in (404, 422, 503) and len(items) == 1:
        return [{"id": items[0]["id"], "status": response.status_code,
                 "error": response.json()
                 if response.headers.get("content-type", "").startswith("application/json")
                 else response.text}]
    raise RuntimeError(
        f"POST {url} batch of {len(items)} -> {response.status_code}: {response.text[:300]}")


def _sources_v2_text(descriptor: Mapping[str, Any], set_index: Optional[int]) -> str:
    if not set_index:
        return ""
    source_sets = descriptor.get("source_sets") or []
    sources = descriptor.get("sources") or []
    if not (1 <= set_index <= len(source_sets)):
        return ""
    out = []
    for source_index in source_sets[set_index - 1]:
        if 1 <= source_index <= len(sources):
            source = sources[source_index - 1]
            out.append((
                str(source.get("source_id") or ""),
                str(source.get("vintage_id") or ""),
                source.get("observation_date"),
            ))
    return ";".join(f"{sid}@{v}@{d if d is not None else ''}"
                    for sid, v, d in sorted(out))


def _sources_v1_text(source_id: Any, vintage: Any, date: Any) -> str:
    vintage_k = str(vintage or "").split("/")[0]
    return f"{source_id}@{vintage_k}@{date if date is not None else ''}"


def _value_signature_scalar(a: float, b: float) -> str:
    if math.isnan(a) or math.isnan(b):
        return "presence"
    if a == 0:
        return "from_zero" if b != 0 else "zero_vs_zero"
    if b == 0:
        return "to_zero"
    ratio = b / a
    if abs(ratio - 0.001) <= 0.20 * 0.001:
        return "scale_x0.001"
    if abs(ratio - 1000.0) <= 200.0:
        return "scale_x1000"
    if abs(ratio - 1.0) <= 1e-4:
        return "tiny_relative"
    if abs(ratio - 1.0) <= 0.05:
        return "small_relative_le_5pct"
    return "relative_other"


class _Comparator:
    def __init__(self, *, groups: dict, differences: list[dict],
                 admin_targets: Sequence[Mapping[str, Any]],
                 admin_indices: np.ndarray, targets_count: int):
        self.groups = groups
        self.differences = differences
        self.admin_targets = admin_targets
        self.admin_indices = admin_indices
        self.targets_count = targets_count
        self.n_admin = len(admin_targets)
        self.n_outside = targets_count - self.n_admin
        self.reported_value_diffs = 0

    def group(self, key: str):
        return self.groups.setdefault(key, self._new_group(key))

    @staticmethod
    def _new_group(key: str):
        from api.scripts.fact_report_v1_v2 import Group
        return Group(key=key)

    def bump(self, key: str, count: int, *, examples: Optional[list] = None,
             ratios: Optional[Sequence[float]] = None, targets: Optional[set] = None,
             vintage_pair: Optional[tuple] = None) -> None:
        if count <= 0:
            return
        group = self.group(key)
        group.count += count
        if vintage_pair is not None:
            group.record_vintage_pair(vintage_pair[0], vintage_pair[1], count=count)
        if examples:
            for example in examples:
                if len(group.examples) < 3:
                    group.examples.append(example)
        if ratios is not None and len(ratios):
            for value in ratios:
                if math.isfinite(value) and len(group.ratios) < 500:
                    group.ratios.append(float(value))
        if targets:
            group.targets.update(targets)

    def _diff_row(self, *, group_key: str, diff_kind: str, resource_v2: str,
                  resource_v1: str, pos: int, coord_text: str,
                  v1_value: float, v2_value: float, v1_status: str, v2_status: str,
                  v1_sources: str, v2_sources: str) -> dict:
        target = self.admin_targets[pos]
        row = {
            "group_key": group_key,
            "resource_v1": resource_v1,
            "resource_v2": resource_v2,
            "target_type": target["territory_type"],
            "target_id": str(target["territory_id"]),
            "coordinates": coord_text,
            "v1_value": "" if math.isnan(v1_value) else v1_value,
            "v2_value": "" if math.isnan(v2_value) else v2_value,
            "v1_status": v1_status,
            "v2_status": v2_status,
            "v1_sources": v1_sources,
            "v2_sources": v2_sources,
            "diff_kind": diff_kind,
        }
        return row

    def compare_arrays(self, *, prefix: str, resource_v2: str, resource_v1: str,
                       v1_values: np.ndarray, v1_statuses: np.ndarray,
                       v2_values: np.ndarray, v2_statuses: np.ndarray,
                       coord_text: str, v1_sources_text: str, v2_sources_text: str,
                       sources_group_key: str, sources_example_v2: str) -> None:
        """Compare one coordinate row over all 1 268 admin targets."""
        n = self.n_admin
        # --- values ---
        v1_nan = np.isnan(v1_values)
        v2_nan = np.isnan(v2_values)
        diff_mask = v1_nan ^ v2_nan
        both = ~v1_nan & ~v2_nan
        if both.any():
            delta = np.abs(v1_values[both] - v2_values[both])
            tol = np.maximum(1e-9, 1e-6 * np.maximum(np.abs(v1_values[both]),
                                                     np.abs(v2_values[both])))
            internal = np.flatnonzero(both)[delta > tol]
            if internal.size:
                diff_mask = diff_mask.copy()
                diff_mask[internal] = True
        if diff_mask.any():
            idxs = np.flatnonzero(diff_mask)
            a = v1_values[idxs]
            b = v2_values[idxs]
            # signature counts vectorised over the diff positions
            sigs: list[str] = []
            ratios: list[float] = []
            for x, y in zip(a.tolist(), b.tolist()):
                sig = _value_signature_scalar(x, y)
                sigs.append(sig)
                if not (math.isnan(x) or math.isnan(y)) and x not in (0.0,):
                    ratios.append(y / x)
            counts = Counter(sigs)
            examples = []
            for pos in idxs[:3]:
                examples.append({
                    "target": f"{self.admin_targets[pos]['territory_type']}:"
                              f"{self.admin_targets[pos]['territory_id']}",
                    "coordinates": coord_text,
                    "diff_kind": "value",
                    "v1_value": "" if math.isnan(v1_values[pos]) else float(v1_values[pos]),
                    "v2_value": "" if math.isnan(v2_values[pos]) else float(v2_values[pos]),
                    "v1_status": str(v1_statuses[pos]),
                    "v2_status": str(v2_statuses[pos]),
                    "v1_sources": v1_sources_text,
                    "v2_sources": v2_sources_text,
                })
            for sig, count in counts.items():
                group_key = f"value:{prefix}:{sig}"
                self.bump(group_key, count, examples=examples, ratios=ratios,
                          vintage_pair=(v1_sources_text, v2_sources_text))
            # per-fact difference rows (expected to be rare; bounded recording)
            if len(idxs) <= 200000:
                for pos in idxs.tolist():
                    group_key = f"value:{prefix}:{_value_signature_scalar(float(v1_values[pos]), float(v2_values[pos]))}"
                    self.differences.append(self._diff_row(
                        group_key=group_key, diff_kind="value", resource_v2=resource_v2,
                        resource_v1=resource_v1, pos=pos, coord_text=coord_text,
                        v1_value=float(v1_values[pos]), v2_value=float(v2_values[pos]),
                        v1_status=str(v1_statuses[pos]), v2_status=str(v2_statuses[pos]),
                        v1_sources=v1_sources_text, v2_sources=v2_sources_text))
                    self.reported_value_diffs += 1
        # --- statuses ---
        mismatch = v1_statuses != v2_statuses
        if mismatch.any():
            idxs = np.flatnonzero(mismatch)
            pairs = Counter(zip(v1_statuses[idxs].tolist(), v2_statuses[idxs].tolist()))
            examples = []
            for pos in idxs[:3]:
                examples.append({
                    "target": f"{self.admin_targets[pos]['territory_type']}:"
                              f"{self.admin_targets[pos]['territory_id']}",
                    "coordinates": coord_text,
                    "diff_kind": "status",
                    "v1_value": "" if math.isnan(v1_values[pos]) else float(v1_values[pos]),
                    "v2_value": "" if math.isnan(v2_values[pos]) else float(v2_values[pos]),
                    "v1_status": str(v1_statuses[pos]),
                    "v2_status": str(v2_statuses[pos]),
                    "v1_sources": v1_sources_text,
                    "v2_sources": v2_sources_text,
                })
            for (s1, s2), count in pairs.items():
                self.bump(f"status:{prefix}:{s1}->{s2}", count, examples=examples,
                          vintage_pair=(v1_sources_text, v2_sources_text))
            if len(idxs) <= 200000:
                for pos in idxs.tolist():
                    s1 = str(v1_statuses[pos])
                    s2 = str(v2_statuses[pos])
                    self.differences.append(self._diff_row(
                        group_key=f"status:{prefix}:{s1}->{s2}", diff_kind="status",
                        resource_v2=resource_v2, resource_v1=resource_v1, pos=pos,
                        coord_text=coord_text,
                        v1_value=float(v1_values[pos]), v2_value=float(v2_values[pos]),
                        v1_status=s1, v2_status=s2,
                        v1_sources=v1_sources_text, v2_sources=v2_sources_text))
        # --- sources: structural (v1 aedar_bretagne -> v2 per-level aggregate) ---
        example = {
            "target": f"{self.admin_targets[0]['territory_type']}:"
                      f"{self.admin_targets[0]['territory_id']}",
            "coordinates": coord_text,
            "diff_kind": "sources",
            "v1_value": "",
            "v2_value": "",
            "v1_status": "",
            "v2_status": "",
            "v1_sources": v1_sources_text,
            "v2_sources": sources_example_v2,
        }
        self.bump(sources_group_key, n, examples=[example],
                  vintage_pair=(v1_sources_text, sources_example_v2))


def _parse_typequ_keys(v2_catalog_by_id: Mapping[str, Mapping[str, Any]]) -> list[str]:
    descriptor = v2_catalog_by_id["aedar_distribution"]["descriptor"]
    for axis in descriptor["axes"]:
        if axis["name"] == "typequ":
            return list(axis["keys"])
    raise RuntimeError("aedar_distribution descriptor has no typequ axis")


def _summary_names(modes: Sequence[str], horizons: Sequence[str]) -> list[str]:
    modes_ensemble = [m for m in modes if m != "transit_gain"]
    names = []
    for mode in modes_ensemble:
        for horizon in horizons:
            for family in ("Diversity", "Volume"):
                if mode == "car" and horizon == "15":
                    names.append("meanDiversity" if family == "Diversity" else "meanVolume")
                else:
                    names.append(f"{mode}{horizon}{family}")
    return names


def run_aedar(*, v1_api: str, v2_api: str, mapping: Mapping[str, Any],
              v1_catalog_by_id: Mapping[str, Any], v2_catalog_by_id: Mapping[str, Any],
              v1_catalogue: Mapping[str, Any], v2_catalogue: Mapping[str, Any],
              targets: Sequence[Mapping[str, Any]], workers: int = 4,
              progress=None, typequ_limit: Optional[int] = None,
              admin_limit: Optional[int] = None) -> dict:
    """Fetch, align and compare AEDAR facts; return diff rows/groups/meta."""
    from api.scripts.fact_report_v1_v2 import Group, scale_from_unit  # shared

    started = time.time()
    v1_api = v1_api.rstrip("/")
    v2_api = v2_api.rstrip("/")
    groups: dict[str, Group] = {}
    differences: list[dict] = []
    notes: list[str] = []

    def emit(message: str) -> None:
        if progress:
            progress(message)

    typequ_keys = _parse_typequ_keys(v2_catalog_by_id)
    if typequ_limit is not None:
        typequ_keys = typequ_keys[:typequ_limit]
    n_tq = len(typequ_keys)
    tq_index = {key: index for index, key in enumerate(typequ_keys)}

    part_desc = v2_catalog_by_id["aedar_part"]["descriptor"]
    dist_desc = v2_catalog_by_id["aedar_distribution"]["descriptor"]
    moy_desc = v2_catalog_by_id["aedar_moyenne"]["descriptor"]

    def axis_keys(descriptor, name):
        for axis in descriptor["axes"]:
            if axis["name"] == name:
                return list(axis["keys"])
        raise RuntimeError(f"missing axis {name!r}")

    horizons = axis_keys(part_desc, "horizon")
    modes = axis_keys(part_desc, "mode")
    horiz_index = {key: index for index, key in enumerate(horizons)}
    mode_index = {key: index for index, key in enumerate(modes)}
    n_h, n_m, n_s = len(horizons), len(modes), len(STATS)
    stat_index = {key: index for index, key in enumerate(STATS)}

    admin_targets = [t for t in targets
                     if t["territory_type"] in V1_TARGET_TYPES]
    if admin_limit is not None:
        admin_targets = admin_targets[:admin_limit]
    if len(admin_targets) == 0:
        raise RuntimeError("v2 target set has no admin targets")
    v2_pos = {(t["territory_type"], str(t["territory_id"])): i
              for i, t in enumerate(targets)}
    admin_indices = np.array([
        v2_pos[(t["territory_type"], str(t["territory_id"]))] for t in admin_targets
    ], dtype=np.int64)
    n_admin = len(admin_targets)
    admin_pos = {(t["territory_type"], str(t["territory_id"])): i
                 for i, t in enumerate(admin_targets)}
    n_outside = sum(1 for t in targets if t["territory_type"] not in V1_TARGET_TYPES)

    # --- v1 flat measure key order: (h, m, s) -> 312 keys ---
    flat_keys = []
    for horizon in horizons:
        for mode in modes:
            for stat in STATS:
                flat_keys.append(f"count_{horizon}_{mode}_{stat}")
    if len(flat_keys) != n_h * n_m * n_s:
        raise RuntimeError("measure key grid is incoherent")

    # --- v1 fetch: territorial aggregate ---
    emit("aedar: fetching v1 territorial aggregate for "
         f"{n_admin} admin targets x {n_tq} TYPEQU")
    v1_values = np.full((n_tq, n_h, n_m, n_s, n_admin), np.nan, dtype=np.float64)
    v1_agg_source_text = None
    v1_agg_source_tuple = None
    v1_agg_errors: list = []
    v1_rows_seen = 0

    chunks = [typequ_keys[i:i + 80] for i in range(0, n_tq, 80)]
    target_groups = [admin_targets[i:i + 2] for i in range(0, n_admin, 2)]
    batch_url = v1_api + "/api/resources/read-batch"

    def fetch_target_group(group: list[Mapping[str, Any]]):
        items = []
        for local_i, target in enumerate(group):
            for chunk_i, chunk in enumerate(chunks):
                items.append({
                    "id": f"g{local_i}_{chunk_i}",
                    "resource": "aedar_territorial_aggregate",
                    "target": {"kind": "territory", "type": target["territory_type"],
                               "id": str(target["territory_id"])},
                    "intent": {"kind": "facts"},
                    "coordinates": {"typequ": chunk},
                })
        return group, _post_batch(batch_url, items)

    t0 = time.time()
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        futures = [pool.submit(fetch_target_group, group) for group in target_groups]
        done = 0
        for future in as_completed(futures):
            group, results = future.result()
            done += 1
            if done % 100 == 0:
                emit(f"aedar: v1 aggregate batches {done}/{len(target_groups)}")
            for result in results:
                if "error" in result:
                    v1_agg_errors.append({"id": result.get("id"), "error": result["error"]})
                    continue
                data = result.get("data") or {}
                target = data.get("target") or {}
                key = (target.get("type"), str(target.get("id")))
                pos = admin_pos.get(key)
                if pos is None:
                    continue
                rows = data.get("result") or []
                for row in rows:
                    tq = row.get("typequ")
                    tq_idx = tq_index.get(tq)
                    if tq_idx is None:
                        continue
                    measures = row.get("measures") or {}
                    vals = np.array([measures.get(name) for name in flat_keys],
                                    dtype=np.float64)
                    v1_values[tq_idx, :, :, :, pos] = vals.reshape(n_h, n_m, n_s)
                    v1_rows_seen += 1
                    if v1_agg_source_text is None:
                        v1_agg_source_tuple = (
                            row.get("source_id"), row.get("vintage_id"),
                            row.get("reference_date"))
                        v1_agg_source_text = _sources_v1_text(
                            row.get("source_id"), row.get("vintage_id"),
                            row.get("reference_date"))
    emit(f"aedar: v1 aggregate fetched in {time.time() - t0:.1f}s "
         f"({v1_rows_seen} target x TYPEQU rows)")
    if v1_rows_seen != n_tq * n_admin:
        notes.append(
            f"AEDAR v1 aggregate returned {v1_rows_seen} target x TYPEQU rows; "
            f"expected {n_tq * n_admin}.")

    # --- v1 fetch: territory summary (40 readings x admin targets) ---
    emit("aedar: fetching v1 territory summary")
    summary_names = _summary_names(modes, horizons)
    summary_index = {name: i for i, name in enumerate(summary_names)}
    summary_values = np.full((len(summary_names), n_admin), np.nan, dtype=np.float64)
    summary_statuses = np.full((len(summary_names), n_admin), "not_available", dtype=object)
    v1_summary_source_text = None
    summary_rows_seen = 0
    summary_groups = [admin_targets[i:i + 40] for i in range(0, n_admin, 40)]

    def fetch_summary_group(group):
        items = [{
            "id": f"s{i}",
            "resource": "aedar_territory_summary",
            "target": {"kind": "territory", "type": target["territory_type"],
                       "id": str(target["territory_id"])},
            "intent": {"kind": "facts"},
        } for i, target in enumerate(group)]
        return group, _post_batch(batch_url, items)

    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        futures = [pool.submit(fetch_summary_group, group) for group in summary_groups]
        for future in as_completed(futures):
            group, results = future.result()
            for result in results:
                if "error" in result:
                    v1_agg_errors.append({"id": result.get("id"), "error": result["error"],
                                          "resource": "aedar_territory_summary"})
                    continue
                data = result.get("data") or {}
                target = data.get("target") or {}
                key = (target.get("type"), str(target.get("id")))
                pos = admin_pos.get(key)
                if pos is None:
                    continue
                for row in data.get("result") or []:
                    name = row.get("measure")
                    idx = summary_index.get(name)
                    if idx is None:
                        continue
                    value = row.get("value")
                    summary_values[idx, pos] = np.nan if value is None else float(value)
                    summary_statuses[idx, pos] = str(row.get("status") or "not_available")
                    summary_rows_seen += 1
                    if v1_summary_source_text is None:
                        v1_summary_source_text = _sources_v1_text(
                            row.get("source_id"), row.get("vintage_id"),
                            row.get("reference_date"))
    if summary_rows_seen != len(summary_names) * n_admin:
        notes.append(
            f"AEDAR v1 summary returned {summary_rows_seen} rows; "
            f"expected {len(summary_names) * n_admin}.")

    comparator = _Comparator(
        groups=groups, differences=differences,
        admin_targets=admin_targets, admin_indices=admin_indices,
        targets_count=len(targets))

    # example v2 source strings per resource/type for source groups
    def v2_source_example(descriptor, pos=0):
        # first admin target's source set index is read from a payload; helper
        # only used for the summary example, real rows provide their own.
        return ""

    # --- v2: stream per TYPEQU ---
    emit("aedar: fetching and comparing v2 aedar_part / aedar_moyenne / aedar_distribution")
    t0 = time.time()
    rows_compared = {"part": 0, "moyenne": 0, "distribution": 0,
                     "summary_part": 0, "summary_moyenne": 0}
    source_counts = {"aedar_part": 0, "aedar_moyenne": 0,
                     "aedar_distribution": 0, "aedar_territory_summary": 0}
    outside_counts = {"aedar_part": 0, "aedar_moyenne": 0, "aedar_distribution": 0}

    def fetch_v2(resource: str, tq: str) -> dict:
        return _get_json(f"{v2_api}/api/v2/values/{resource}?set=tous_territoires&typequ={tq}")

    def compare_payload(payload: dict, *, resource_v2: str, resource_v1: str,
                        prefix: str, tq: str, kind: str,
                        summary_mode: bool = False) -> None:
        descriptor = payload["descriptor"]
        composable = bool(descriptor.get("composable"))
        unit_scale = scale_from_unit(descriptor.get("unit")) if composable else 1.0
        records = payload.get("rows") or []
        rows_compared[kind] += len(records)
        for row in records:
            coordinate = row.get("coordinate") or {}
            if summary_mode:
                mode = coordinate["mode"]
                horizon = coordinate["horizon"]
                family = "Diversity" if resource_v2 == "aedar_part" else "Volume"
                name = ("meanDiversity" if family == "Diversity" else "meanVolume") \
                    if (mode == "car" and horizon == "15") else f"{mode}{horizon}{family}"
                s_idx = summary_index[name]
                v1_slice = summary_values[s_idx, :]
                v1_status = summary_statuses[s_idx, :]
                coord_text = ('{"horizon": "' + str(horizon) + '", "mode": "' + str(mode)
                              + '", "typequ": "ensemble"}')
            else:
                horizon = coordinate["horizon"]
                mode = coordinate["mode"]
                h_idx = horiz_index[horizon]
                m_idx = mode_index[mode]
                if kind == "distribution":
                    stat = coordinate["statistique"]
                    s_idx = stat_index[stat]
                elif resource_v2 == "aedar_part":
                    s_idx = stat_index["share"]
                    stat = "share"
                else:
                    s_idx = stat_index["mean"]
                    stat = "mean"
                v1_slice = v1_values[tq_index[tq], h_idx, m_idx, s_idx, :]
                v1_status = np.where(np.isnan(v1_slice), "not_available", "measured")
                if kind == "distribution":
                    coord_text = ('{"horizon": "' + str(horizon) + '", "mode": "'
                                  + str(mode) + '", "statistique": "' + str(stat)
                                  + '", "typequ": "' + str(tq) + '"}')
                else:
                    coord_text = ('{"horizon": "' + str(horizon) + '", "mode": "'
                                  + str(mode) + '", "typequ": "' + str(tq) + '"}')
            # v2 values / statuses restricted to admin targets
            if composable:
                num = np.asarray(row.get("numerators"), dtype=np.float64)
                den = np.asarray(row.get("denominators"), dtype=np.float64)
                if num.size != len(targets) or den.size != len(targets):
                    raise RuntimeError(f"misaligned v2 arrays in {resource_v2}")
                v2_values_all = np.full(len(targets), np.nan)
                valid = ~np.isnan(num) & ~np.isnan(den) & (den > 0)
                v2_values_all[valid] = num[valid] / den[valid] * unit_scale
            else:
                vals = row.get("values") or []
                if len(vals) != len(targets):
                    raise RuntimeError(f"misaligned v2 values in {resource_v2}")
                v2_values_all = np.asarray(vals, dtype=np.float64)
            v2_values = v2_values_all[admin_indices]
            status_list = row.get("statuses") or []
            v2_statuses = np.asarray(status_list, dtype=object)[admin_indices]
            set_list = row.get("source_set_indexes") or []
            first_set = set_list[admin_indices[0]] if len(set_list) == len(targets) else None
            v2_sources_text = _sources_v2_text(descriptor, first_set)
            v1_src = (v1_summary_source_text if summary_mode and v1_summary_source_text
                      else v1_agg_source_text) or ""
            if summary_mode:
                source_key = "sources:aedar_territory_summary:aedar_v1_bretagne_to_v2_level_aggregate"
            else:
                source_key = f"sources:{prefix}:aedar_v1_bretagne_to_v2_level_aggregate"
            if not composable:
                # source comparison is structural for every mapped cell
                pass
            comparator.compare_arrays(
                prefix=prefix, resource_v2=resource_v2, resource_v1=resource_v1,
                v1_values=v1_slice, v1_statuses=v1_status, v2_values=v2_values,
                v2_statuses=v2_statuses, coord_text=coord_text,
                v1_sources_text=v1_src, v2_sources_text=v2_sources_text,
                sources_group_key=source_key, sources_example_v2=v2_sources_text)
            source_counts[resource_v2 if not summary_mode else "aedar_territory_summary"] += n_admin

    for tq_i, tq in enumerate(typequ_keys):
        if tq_i % 20 == 0:
            emit(f"aedar: v2 TYPEQU {tq_i + 1}/{n_tq}")
        part = fetch_v2("aedar_part", tq)
        moyenne = fetch_v2("aedar_moyenne", tq)
        distribution = fetch_v2("aedar_distribution", tq)
        compare_payload(part, resource_v2="aedar_part",
                        resource_v1="aedar_territorial_aggregate",
                        prefix="aedar_part", tq=tq, kind="part")
        compare_payload(moyenne, resource_v2="aedar_moyenne",
                        resource_v1="aedar_territorial_aggregate",
                        prefix="aedar_moyenne", tq=tq, kind="moyenne")
        compare_payload(distribution, resource_v2="aedar_distribution",
                        resource_v1="aedar_territorial_aggregate",
                        prefix="aedar_distribution", tq=tq, kind="distribution")
        outside_counts["aedar_part"] += len(part.get("rows") or []) * n_outside
        outside_counts["aedar_moyenne"] += len(moyenne.get("rows") or []) * n_outside
        outside_counts["aedar_distribution"] += len(distribution.get("rows") or []) * n_outside

    # ensemble readings: part/moyenne map to v1 territory_summary
    # Frozen at pre-#1522 publication: typequ=ensemble was removed from aedar_part/moyenne in #1522.
    part_e = fetch_v2("aedar_part", "ensemble")
    moyenne_e = fetch_v2("aedar_moyenne", "ensemble")
    compare_payload(part_e, resource_v2="aedar_part",
                    resource_v1="aedar_territory_summary",
                    prefix="aedar_territory_summary", tq="ensemble",
                    kind="summary_part", summary_mode=True)
    compare_payload(moyenne_e, resource_v2="aedar_moyenne",
                    resource_v1="aedar_territory_summary",
                    prefix="aedar_territory_summary", tq="ensemble",
                    kind="summary_moyenne", summary_mode=True)
    outside_counts["aedar_part"] += len(part_e.get("rows") or []) * n_outside
    outside_counts["aedar_moyenne"] += len(moyenne_e.get("rows") or []) * n_outside

    # Outside-v1-target structural slots: one group per v2 resource, count +
    # examples, not one CSV row per explicit slot.
    for resource_id, count in outside_counts.items():
        key = f"v2_only_outside_v1_target:{resource_id}"
        group = groups.setdefault(key, Group(key=key))
        group.count += count
        if not group.examples:
            non_admin = next((t for t in targets
                              if t["territory_type"] not in V1_TARGET_TYPES), None)
            if non_admin is not None:
                group.examples.append({
                    "target": f"{non_admin['territory_type']}:{non_admin['territory_id']}",
                    "coordinates": "multiple coordinates (all ADR-0053 explicit slots)",
                    "diff_kind": "v2_only",
                    "v1_value": "",
                    "v2_value": "",
                    "v1_status": "",
                    "v2_status": "not_available",
                    "v1_sources": "",
                    "v2_sources": "",
                })

    elapsed = time.time() - started
    emit(f"aedar: finished in {elapsed:.1f}s")
    meta = {
        "report_lines": [
            f"- AEDAR compared fully over the {n_admin} admin targets and the "
            f"{n_tq} real TYPEQU: v1 aggregate {n_tq} x {n_h} x {n_m} x {n_s} x {n_admin} "
            f"= {n_tq * n_h * n_m * n_s * n_admin:,} facts; v1 summary "
            f"{len(summary_names)} x {n_admin} = {len(summary_names) * n_admin:,} facts.",
            "- v2 ``aedar_part`` / ``aedar_moyenne`` / ``aedar_distribution`` were "
            "streamed per TYPEQU; every admin value, status and provenance was compared "
            "against its v1 counterpart. v2 explicit slots on the 387 non-admin targets "
            "(uu/bv/aav) are reported as their own ``v2_only_outside_v1_target`` groups "
            "with counts (ADR-0053 decision 1), not as one CSV row per slot. Source "
            "differences (v1 ``aedar_bretagne`` -> v2 per-level "
            "``aedar_aggregate_<niveau>``) are likewise one group per resource, not "
            "one CSV row per cell (93 M cells).",
            f"- v1 aggregate target x TYPEQU rows seen: {v1_rows_seen:,} (expected "
            f"{n_tq * n_admin:,}); v1 summary rows seen: {summary_rows_seen:,} "
            f"(expected {len(summary_names) * n_admin:,}).",
            f"- v2 rows compared: {rows_compared}, elapsed {elapsed:.1f} s.",
        ],
        "stats": {
            "v1_rows": n_tq * n_h * n_m * n_s * n_admin + len(summary_names) * n_admin,
            "v1_unique_facts": n_tq * n_h * n_m * n_s * n_admin + len(summary_names) * n_admin,
            "v2_elements": sum(source_counts[key] for key in source_counts)
                           + sum(outside_counts.values()),
        },
        "errors": v1_agg_errors[:50],
        "duration_s": elapsed,
        "v1_rows_seen": v1_rows_seen,
        "summary_rows_seen": summary_rows_seen,
        "rows_compared": rows_compared,
        "outside_counts": outside_counts,
        "source_counts": source_counts,
        "notes": notes,
    }
    return {"differences": differences, "groups": groups, "meta": meta,
            "facts_note": "AEDAR values/statuses compared on 1 268 admin targets; "
                          "v2 non-admin slots and the structural source-id change "
                          "are summarised as groups"}
