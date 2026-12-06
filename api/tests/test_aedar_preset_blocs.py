"""DB-free proof that AEDAR presets are group territories read as Blocs (#1300).

A preset pooled aggregate (density class, littoral status) is stored as Blocs of
its group territory and read by the SAME territory Bloc reader as an EPCI or a
région. The comparison-group reader that caused #1294 C is gone, so a preset read
cannot reach `cellule_comparison_group` at all.
"""

from api import aedar_reads, cellule_store

class Boom:
    """A connection that refuses every statement: the read must not need SQL."""

    def execute(self, *args, **_kwargs):
        sql = args[0] if args else ""
        # B: validity computed in SQL (single law) over assembled rows - not a store read.
        if "unnest(" in sql and "AS t(status" in sql:
            params = args[1] if len(args) > 1 else _kwargs.get("params")
            reg, _reg2, statuses, values, n_typequ_arr, n_addresses_arr, n_observed_arr, coverage_arr = params

            def _valid(status, value, n_typequ, n_addresses, n_observed, coverage):
                is_finite = isinstance(value, (int, float)) and value == value and abs(value) != float('inf')
                if status not in ("available", "unavailable"):
                    return False
                if status == "available":
                    if value is None or not is_finite or n_typequ != reg:
                        return False
                    if n_addresses is None or n_addresses <= 0 or n_observed is None or n_observed < 0:
                        return False
                    if n_observed > reg * n_addresses or coverage != "covered":
                        return False
                if status == "unavailable":
                    if value is not None or n_typequ is not None:
                        return False
                    if (n_addresses is not None and n_addresses < 0) or (n_observed is not None and n_observed < 0):
                        return False
                return True

            rows = [(_valid(statuses[i], values[i], n_typequ_arr[i], n_addresses_arr[i], n_observed_arr[i], coverage_arr[i]),)
                    for i in range(len(statuses))]

            class _R:
                def fetchall(self_inner):
                    return rows
            return _R()
        raise AssertionError("a preset read must not execute store SQL directly")


def _summary_descriptor():
    return {
        "content_version": "facts-v1",
        "axis_length": 312,
        "reference_content_version": "facts-v1",
        "packed_axis": [{"measure": "a"}, {"measure": "b"}],
        "descriptor": {"publication": {
            "summary_content_version": "sum-v1",
            "aedar_content_version": "aed-v1",
            "input_content_version": "in-v1"}},
    }


def _summary_version_descriptor():
    return {
        "content_version": "sum-v1",
        "axis_length": 2,
        "packed_axis": [{"measure": "a"}, {"measure": "b"}],
        "descriptor": {},
    }


_PROVENANCE = ("src", "vintage", "Source", "1", "https://example.test", "ODbL",
               "attribution", "2026-01-01", "2026-02-01")


def test_a_preset_summary_is_read_from_its_group_territory_bloc(monkeypatch):
    captured = {}

    def descriptor(_conn, content_version=None):
        return (_summary_version_descriptor() if content_version == "sum-v1"
                else _summary_descriptor())

    def bloc_rows(_conn, resource_id, content_version, target_type=None,
                  target_ids=None, bloc_keys=None):
        captured.update(resource_id=resource_id, content_version=content_version,
                        target_type=target_type, target_ids=target_ids)
        return [cellule_store.PackedBlocRow(
            target_id="6", target_type="density_class", bloc_key="0",
            values=[1.0, 2.0], statuses=[1, 1], n_addresses=100, n_observed=200,
            coverage_status="covered", n_typequ=235)]

    monkeypatch.setattr(aedar_reads, "_cellule_descriptor", descriptor)
    monkeypatch.setattr(cellule_store, "bloc_rows", bloc_rows)
    monkeypatch.setattr(cellule_store, "provenance_rows",
                        lambda *_args, **_kwargs: [_PROVENANCE])

    rows = dict((row[0], row) for row in aedar_reads._cellule_reference_summary_rows(
        Boom(), "density_class", "6", ["a", "b"]))

    # The group territory's Bloc is the source: target_type is the context,
    # target_id the class code, read at the summary version.
    assert captured == {"resource_id": "aedar", "content_version": "sum-v1",
                        "target_type": "density_class", "target_ids": ["6"]}
    # The legacy density-summary row shape is preserved.
    assert rows["a"][1] == 1.0 and rows["a"][2] == "available"
    assert rows["a"][3] == 235 and rows["a"][4] == 100 and rows["a"][5] == 200
    assert rows["a"][6] == "covered"
    assert rows["a"][7:] == ("aed-v1", "facts-v1", "in-v1")
    assert rows["b"][1] == 2.0


def test_a_preset_per_cell_reference_is_read_from_the_territory_bloc(monkeypatch):
    captured = {}

    def position_rows(_conn, resource_id, content_version=None, target_type=None,
                      target_ids=None, bloc_keys=None):
        captured.update(resource_id=resource_id, content_version=content_version,
                        target_type=target_type, target_ids=target_ids,
                        bloc_keys=bloc_keys)
        return [
            cellule_store.PackedPositionRow(
                "6", "density_class", "typequ:A104", "a", 0.5, "measured",
                100, 200, "covered", 235),
            cellule_store.PackedPositionRow(
                "6", "density_class", "typequ:A104", "b", None, "not_available",
                100, 200, "covered", 235),
        ]

    monkeypatch.setattr(aedar_reads, "_cellule_descriptor",
                        lambda _conn, _version=None: _summary_descriptor())
    monkeypatch.setattr(cellule_store, "position_rows", position_rows)

    row = aedar_reads._cellule_direct_reference(
        Boom(), "a", "density_class", "6", "A104")

    assert captured["target_type"] == "density_class"
    assert captured["target_ids"] == ["6"]
    assert captured["bloc_keys"] == ["typequ:A104"]
    assert row.value == 0.5
    assert row.statistic == "pooled"
    assert (row.n_addresses, row.n_observed, row.coverage_status) == (
        100, 200, "covered")
    # The stored Statut de Cellule is the read authority.
    assert row.status == "measured"


def test_the_preset_comparison_group_reader_is_gone():
    # #1300: the second reader (group positions) only served presets and is
    # deleted, with its row counter. A preset can never be read through it.
    assert not hasattr(cellule_store, "group_position_rows")
    assert not hasattr(cellule_store, "comparison_counts")


def test_bloc_count_packed_counts_group_territory_blocs():
    queries = []

    class Capture:
        def execute(self, query, params=None):
            queries.append((" ".join(query.split()), params))
            return type("Result", (), {"fetchone": lambda self: (2, 80, 235)})()

    assert cellule_store.bloc_count(
        Capture(), "aedar", "sum-v1", "density_class", packed=True) == (2, 80, 235)
    query, params = queries[-1]
    assert "FROM cellule_bloc" in query
    assert "target_type=%s" in query
    assert "cellule_comparison_group" not in query
    assert params == ("aedar", "sum-v1", "density_class")
