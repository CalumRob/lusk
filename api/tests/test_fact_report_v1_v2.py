"""Default-suite tests for the #1365 v1/v2 fact report (no database, no network)."""

import json
from pathlib import Path

import pytest

from api.scripts import fact_report_v1_v2 as report


MAPPING = report.load_mapping()


def test_mapping_table_is_complete_and_explicit():
    assert len(MAPPING["resources"]) == 36
    assert set(MAPPING["v1_unmapped"]) == {"raccordement_reference", "raccordement_tc"}
    assert set(MAPPING["v2_only_resources"]) == {
        "convention_valant_ort", "part_surface_consoenaf", "population",
        "structure_etablissements", "taux_solde_migratoire", "taux_solde_naturel",
    }
    v1_to_v2 = report.v1_to_v2_resource_map(MAPPING)
    assert v1_to_v2["evolution_1968"] == ["evolution_population"]
    assert v1_to_v2["offre_cyclable"] == ["offre_cyclable", "offre_cyclable_par_habitant"]
    assert v1_to_v2["aedar_territorial_aggregate"] == [
        "aedar_distribution", "aedar_moyenne", "aedar_part"]
    assert v1_to_v2["aedar_territory_summary"] == [
        "aedar_moyenne", "aedar_part"]
    mapped_v2 = {r for ids in v1_to_v2.values() for r in ids}
    assert not (mapped_v2 & set(MAPPING["v2_only_resources"]))
    assert len(mapped_v2) == 38


def test_source_normalisation_matches_v1_composite_vintage_to_v2():
    v1 = report.normalize_v1_sources([{
        "source_id": "serie_historique", "vintage_id": "2023/2023-01-01",
        "reference_date": "2023-01-01",
    }])
    descriptor = {
        "sources": [{"source_id": "serie_historique", "vintage_id": "2023",
                     "observation_date": "2023-01-01"}],
        "source_sets": [[1]],
    }
    assert v1 == report.normalize_v2_sources(descriptor, 1)
    assert report.sources_text(v1) == "serie_historique@2023@2023-01-01"


def test_scale_from_unit_closed_table_and_unknown_unit_raises():
    # Closed table covers every unit string present in the v2 catalogue.
    assert set(report.UNIT_SCALES) == {
        "%", "adhésion", "bornes", "bornes / 1 000 hab", "bornes / station",
        "ha", "hab.", "hab/km²", "km", "km / 1 000 hab", "km / 1 000 hab.",
        "m²/hab", "pers./ménage", "places / 1 000 hab",
        "places vélo / place voiture", "salariés", "stations",
        "stations / 1 000 hab", "équipements", "équipements / adresse",
        "‰/an", "€", "€/m²",
    }
    # Stored convention: % is a fraction of 1 on both v1 and v2 -> fact scale 1.
    assert report.scale_from_unit("%") == 1.0
    assert report.scale_from_unit("km / 1 000 hab") == 1000.0
    assert report.scale_from_unit("km / 1 000 hab.") == 1000.0
    assert report.scale_from_unit("places / 1 000 hab") == 1000.0
    assert report.scale_from_unit("bornes / 1 000 hab") == 1000.0
    assert report.scale_from_unit("stations / 1 000 hab") == 1000.0
    assert report.scale_from_unit("‰/an") == 1000.0
    assert report.scale_from_unit("hab/km²") == 1.0
    assert report.scale_from_unit("€/m²") == 1.0
    with pytest.raises(ValueError) as caught:
        report.scale_from_unit("km / 1 000 habitants")
    assert "unknown published unit" in str(caught.value)


def test_flatten_v2_composable_applies_unit_scale():
    targets = [{"territory_type": "commune", "territory_id": "22001"}]
    payload = {
        "resource_id": "places_stationnement_voiture_1000",
        "descriptor": {
            "resource_id": "places_stationnement_voiture_1000", "composable": True,
            "unit": "places / 1 000 hab",
            "axes": [],
            "sources": [{"source_id": "osm_reseaux", "vintage_id": "2026-11",
                         "observation_date": "2026-11-16"}],
            "source_sets": [[1]],
        },
        "rows": [{
            "coordinate": {}, "numerators": [119.21404584406699],
            "denominators": [589.0], "statuses": ["measured"],
            "source_set_indexes": [1],
        }],
    }
    facts = report.flatten_v2_values("places_stationnement_voiture_1000", payload, targets)
    value = facts[("places_stationnement_voiture_1000", "commune", "22001", ())].value
    assert value == pytest.approx(119.21404584406699 / 589.0 * 1000.0, rel=1e-12)


def test_float_tolerance_and_value_signature_buckets():
    assert report.values_equal(0.12292123938879457, 0.12292123730184656)
    assert not report.values_equal(1.0, 1.01)
    assert report.values_equal(None, None)
    assert not report.values_equal(None, 0.0)
    # scale detectors were removed once scale_from_unit fixed composable rates;
    # a residual relative difference is grouped by its relative bucket, not a scale.
    assert report.value_signature(0.4608905341495569, 0.4604547823222976029) == "small_relative_le_5pct"
    assert report.value_signature(10.93465658414569, 10.990350930075126) == "small_relative_le_5pct"
    assert report.value_signature(1.0, 0.001) == "relative_other"
    assert report.value_signature(0.22821171037599447, 0.22821171037599500) == "tiny_relative"
    assert report.value_signature(1.0, 2.0) == "relative_other"
    assert report.value_signature(1.0, None) == "presence"


def test_flatten_v2_composable_and_non_composable():
    targets = [
        {"territory_type": "commune", "territory_id": "22001"},
        {"territory_type": "commune", "territory_id": "22002"},
    ]
    descriptor = {
        "resource_id": "structure_age", "composable": True, "unit": "%",
        "axes": [{"name": "tranche", "keys": ["lt15"]}, {"name": "sexe", "keys": ["F"]}],
        "sources": [{"source_id": "age_detail", "vintage_id": "2023",
                     "observation_date": "2023-01-01"}],
        "source_sets": [[1]],
    }
    payload = {
        "resource_id": "structure_age", "descriptor": descriptor,
        "rows": [{
            "coordinate": {"tranche": "lt15", "sexe": "F"},
            "numerators": [10.0, None],
            "denominators": [100.0, 100.0],
            "statuses": ["measured", "not_available"],
            "source_set_indexes": [1, 1],
        }],
    }
    facts = report.flatten_v2_values("structure_age", payload, targets)
    key1 = ("structure_age", "commune", "22001", (("sexe", "F"), ("tranche", "lt15")))
    key2 = ("structure_age", "commune", "22002", (("sexe", "F"), ("tranche", "lt15")))
    assert facts[key1].value == pytest.approx(0.1)
    assert facts[key1].sources == (("age_detail", "2023", "2023-01-01"),)
    assert facts[key2].value is None
    assert facts[key2].status == "not_available"

    payload_nc = {
        "resource_id": "subventions_annuelles",
        "descriptor": {
            "resource_id": "subventions_annuelles", "composable": False, "unit": "€",
            "axes": [{"name": "annee", "keys": ["2025"]}],
            "sources": [{"source_id": "subventions_scdl", "vintage_id": "2026-08-05",
                         "observation_date": "2026-08-05"}],
            "source_sets": [[1]],
        },
        "rows": [{
            "coordinate": {"annee": "2025"}, "values": [1600.0, 0.0],
            "statuses": ["measured", "measured"], "source_set_indexes": [1, 1],
        }],
    }
    facts_nc = report.flatten_v2_values("subventions_annuelles", payload_nc, targets)
    assert facts_nc[("subventions_annuelles", "commune", "22001",
                     (("annee", "2025"),))].value == 1600.0


def _entry(v1_id):
    return MAPPING["resources"][v1_id]


def test_flatten_v1_scalar_sources_and_fixed_coordinate():
    payload = {
        "result": [{
            "cellule": {}, "value": -0.208333, "status": "measured",
            "unit": "%", "sources": [{"source_id": "serie_historique",
                                      "vintage_id": "2023/2023-01-01",
                                      "reference_date": "2023-01-01"}],
        }],
    }
    facts = report.flatten_v1_item(_entry("evolution_1968"), payload, "commune", "22001")
    key = ("evolution_population", "commune", "22001", (("periode", "1968_2023"),))
    assert facts[key].value == pytest.approx(-0.208333)
    assert facts[key].sources == (("serie_historique", "2023", "2023-01-01"),)


def test_flatten_v1_profile_axis_key_mapping_and_split():
    payload = {
        "result": [
            {"cellule": {"detail": "<15", "sex": "F"}, "value": 0.12,
             "status": "measured", "sources": []},
            {"cellule": {"detail": "80+", "sex": "M"}, "value": 0.02,
             "status": "measured", "sources": []},
        ],
    }
    facts = report.flatten_v1_item(_entry("structure_age"), payload, "commune", "22001")
    key = ("structure_age", "commune", "22001",
           (("sexe", "F"), ("tranche", "lt15")))
    assert facts[key].value == 0.12
    assert ("structure_age", "commune", "22001",
            (("sexe", "M"), ("tranche", "80_plus"))) in facts

    offre = {
        "result": [
            {"cellule": {"detail": "protege_longueur", "sex": None}, "value": 5.0,
             "status": "measured", "unit": "km", "sources": []},
            {"cellule": {"detail": "protege_km_1000", "sex": None}, "value": 9.0,
             "status": "measured", "unit": "km / 1 000 hab.", "sources": []},
        ],
    }
    facts_offre = report.flatten_v1_item(_entry("offre_cyclable"), offre, "commune", "22001")
    assert ("offre_cyclable", "commune", "22001", (("mesure", "protege"),)) in facts_offre
    assert ("offre_cyclable_par_habitant", "commune", "22001",
            (("mesure", "protege"),)) in facts_offre


def test_flatten_v1_state_role_and_ignored_placeholders():
    payload = {
        "result": [
            {"cellule": {"axis": "M2"}, "value": None, "status": "not_available",
             "sources": []},
            {"cellule": {"axis": "M3"}, "value": None, "status": "not_available",
             "sources": []},
            {"cellule": {"axis": "2020"}, "value": None, "status": "not_available",
             "sources": []},
            {"cellule": {"axis": "2021"}, "value": 2508.7, "status": "measured",
             "state_role": "M2", "sources": []},
            {"cellule": {"axis": "2025"}, "value": 2606.0, "status": "measured",
             "state_role": "M3", "sources": []},
        ],
    }
    stats = {}
    facts = report.flatten_v1_item(_entry("artif_par_habitant"), payload, "commune", "22001",
                                   stats)
    assert facts[("artif_par_habitant", "commune", "22001",
                  (("etat", "M2"),))].value == 2508.7
    assert facts[("artif_par_habitant", "commune", "22001",
                  (("etat", "M3"),))].value == 2606.0
    assert stats["v1_ignored_rows"] == 1


def test_flatten_v1_anchored_membership_maps_anchor_rows_and_covering_parent():
    payload = {
        "result": [
            {"cellule": {"detail": "CRTE"}, "value": True, "status": "measured",
             "unit": "adhésion", "relation": "covering_parent",
             "anchor": {"id": "200067460", "type": "epci"}, "sources": []},
            {"cellule": {"detail": "PVD"}, "value": True, "status": "measured",
             "unit": "adhésion", "relation": "member_anchor",
             "anchor": {"id": "22136", "type": "commune"}, "sources": []},
        ],
    }
    facts = report.flatten_v1_item(_entry("couverture_programmes"), payload, "epci", "200067460")
    # covering_parent row stays on the requested target
    assert facts[("couverture_programmes", "epci", "200067460",
                  (("programme", "CRTE"),))].value == 1.0
    # member_anchor row is the anchor territory's own fact, not the EPCI's
    assert ("couverture_programmes", "commune", "22136",
            (("programme", "PVD"),)) in facts
    assert ("couverture_programmes", "epci", "200067460",
            (("programme", "PVD"),)) not in facts


def test_flatten_v1_prix_m2_scalar_facet_maps_to_pool_coordinate():
    payload = {
        "result": [
            {"cellule": {"axis": "2022"}, "value": 1145.83, "status": "measured",
             "sources": [{"source_id": "dvf_2025_dep22", "vintage_id": "2025/2025-12-31",
                          "reference_date": "2025-12-31"}]},
        ],
        "scalar_facet": {
            "descriptor": {"unit": "€/m²"},
            "observation": {
                "territory_id": "22001", "territory_type": "commune",
                "value": 1084.19, "status": "measured",
                "sources": [{"source_id": "dvf_2025_dep22", "vintage_id": "2025/2025-12-31",
                             "reference_date": "2025-12-31"}],
            },
        },
    }
    facts = report.flatten_v1_item(_entry("prix_m2"), payload, "commune", "22001")
    assert facts[("prix_m2", "commune", "22001", (("annee", "2022"),))].value == 1145.83
    pool_fact = facts[("prix_m2", "commune", "22001", (("annee", "pool"),))]
    assert pool_fact.value == 1084.19
    assert pool_fact.unit == "€/m²"


def _fact(resource, ttype, tid, coord, value, status="measured", sources=()):
    return (resource, ttype, tid, report.canonical_coord(coord)), report.Fact(
        value=value, status=status, unit="%", sources=tuple(sources))


def test_join_lists_value_status_source_and_unmatched_groups():
    v1 = {}
    v2 = {}
    key, fact = _fact("offre_cyclable_par_habitant", "commune", "22001",
                      {"mesure": "protege"}, 0.5, sources=(("a", "1", "d"),))
    v1[key] = fact
    key2, fact2 = _fact("offre_cyclable_par_habitant", "commune", "22001",
                        {"mesure": "protege"}, 0.495, sources=(("b", "2", "d"),))
    v2[key2] = fact2
    key3, fact3 = _fact("densite", "commune", "22001", {}, 10.0)
    v1[key3] = fact3
    v2[key3] = report.Fact(10.0, "measured", "hab/km²", ())
    # v1-only and v2-only facts
    key4, fact4 = _fact("densite", "commune", "22002", {}, 11.0)
    v1[key4] = fact4
    key5, fact5 = _fact("densite", "commune", "22003", {}, None, status="not_available")
    v2[key5] = fact5
    key6, fact6 = _fact("structure_age", "commune", "22001",
                        {"tranche": "lt15"}, 0.1)
    v1[key6] = fact6
    key7, fact7 = _fact("structure_age", "aav", "013", {"tranche": "lt15"}, None,
                        status="not_available")
    v2[key7] = fact7
    key8, fact8 = _fact("convention_valant_ort", "commune", "22001",
                        {"programme": "ACV"}, 1.0)
    v2[key8] = fact8

    differences, groups = report.compare_facts(v1, v2, MAPPING)
    assert "value:offre_cyclable_par_habitant:small_relative_le_5pct" in groups
    assert "sources:offre_cyclable_par_habitant:source_ids_changed" in groups
    assert "v1_only:densite:measured" in groups
    assert "v2_only:densite:commune:not_available:none" in groups
    assert "v2_only_outside_v1_target:structure_age" in groups
    assert groups["v2_only_outside_v1_target:structure_age"].count == 1
    assert "v2_only_resource:convention_valant_ort" in groups
    # outside-v1-target slots are summarised as a group, not one CSV row per slot
    assert not any(row["group_key"].startswith("v2_only_outside_v1_target")
                   for row in differences)


def test_classifier_exact_glob_and_unclassified():
    rules = {"rules": [
        {"group": "value:offre_cyclable_par_habitant:*", "class": "v2 bug",
         "decision": "Q-M9", "reason": "unit scale mismatch"},
        {"group": "v2_only_outside_v1_target:structure_age", "class": "intended",
         "decision": "ADR-0053 d1", "reason": "explicit slots"},
    ]}
    assert report.classify_group(
        "value:offre_cyclable_par_habitant:small_relative_le_5pct", rules)["class"] == "v2 bug"
    assert report.classify_group(
        "v2_only_outside_v1_target:structure_age", rules)["class"] == "intended"
    unknown = report.classify_group("something:else", rules)
    assert unknown["class"] == report.UNCLASSIFIED
    assert unknown["decision"] is None


def test_rules_table_classes_are_closed():
    rules = report.load_rules()
    assert rules["issue"] == "#1365"
    assert all(rule["class"] in report.CLASSES for rule in rules["rules"])


def test_every_v1_bug_and_newer_vintage_rule_cites_specific_evidence():
    rules = report.load_rules()
    flagged = [rule for rule in rules["rules"]
               if rule["class"] in ("v1 bug", "newer vintage")]
    assert flagged
    for rule in flagged:
        assert rule.get("decision"), rule["group"]
        assert rule.get("evidence"), rule["group"]
        # specific evidence names a file line, issue, API error or source date,
        # not just a restatement of the class name
        assert rule["evidence"] != rule.get("reason"), rule["group"]


def test_newer_vintage_rule_refuses_equal_source_vintage_ids():
    rules = {"rules": [{
        "group": "sources:x:*", "class": "newer vintage",
        "decision": "d", "reason": "r",
    }]}
    equal_vintages = [{
        "v1_sources": "ort@2026-10@2026-03-10",
        "v2_sources": "ort@2026-10@2026-10-20",
    }]
    with pytest.raises(ValueError, match="vintage ids are equal"):
        report.classify_group("sources:x:same_ids_different_provenance", rules,
                              examples=equal_vintages)
    newer_vintages = [{
        "v1_sources": "ort@2025@2025-01-01",
        "v2_sources": "ort@2026-10@2026-10-20",
    }]
    assert report.classify_group("sources:x:same_ids_different_provenance", rules,
                                 examples=newer_vintages)["class"] == "newer vintage"


def test_newer_vintage_guard_checks_counted_vintage_pairs_of_aggregated_group(tmp_path):
    rules = {"rules": [{
        "group": "v2_only_outside_v1_target:x", "class": "newer vintage",
        "decision": "d", "reason": "r",
    }]}
    group = report.Group(key="v2_only_outside_v1_target:x", count=5000)
    # The stored example looks like a genuine newer vintage...
    group.example({
        "target_type": "aav", "target_id": "1",
        "coordinates": "multiple coordinates", "diff_kind": "v2_only",
        "v1_value": "", "v2_value": "", "v1_status": "", "v2_status": "not_available",
        "v1_sources": "ort@2025@2025-01-01", "v2_sources": "ort@2026-10@2026-10-20",
    })
    # ...but the counted vintage pairs (all facts of the aggregated group) show equal vintages.
    group.record_vintage_pair("ort@2026-10@2026-03-10", "ort@2026-10@2026-10-20", count=4999)
    group.record_vintage_pair("ort@2025@2025-01-01", "ort@2025@2025-12-31", count=1)
    assert sum(group.vintage_pairs.values()) == group.count
    with pytest.raises(ValueError, match="vintage ids are equal"):
        report.classify_group(group.key, rules, examples=group.examples,
                              vintage_pairs=group.vintage_pairs)
    # Aggregated record_row=False groups have no CSV rows; write_outputs still refuses.
    with pytest.raises(ValueError, match="vintage ids are equal"):
        report.write_outputs(tmp_path, differences=[], groups={group.key: group},
                             rules=rules, mapping=MAPPING, metadata={})


def test_split_couverture_programmes_to_zero_uses_v2_programme_facts():
    v2 = {}

    def add(resource, target_type, target_id, coordinates, value):
        key = (resource, target_type, target_id, report.canonical_coord(coordinates))
        v2[key] = report.Fact(value=value, status="measured", unit="adhésion", sources=())

    # labelled via couverture_programmes PVD
    add("couverture_programmes", "commune", "22020", {"programme": "PVD"}, 1.0)
    add("couverture_programmes", "commune", "22020", {"programme": "ORT"}, 0.0)
    add("couverture_programmes", "epci", "200068989", {"programme": "ORT"}, 1.0)
    # labelled via convention_valant_ort
    add("convention_valant_ort", "commune", "22021", {"programme": "ACV"}, 1.0)
    add("couverture_programmes", "commune", "22021", {"programme": "ORT"}, 0.0)
    # ORT only at the EPCI anchor
    add("couverture_programmes", "commune", "22003", {"programme": "ORT"}, 0.0)
    # neither condition
    add("couverture_programmes", "commune", "22999", {"programme": "ORT"}, 0.0)
    targets = [
        {"territory_type": "commune", "territory_id": "22020", "epci_id": "200068989"},
        {"territory_type": "commune", "territory_id": "22021", "epci_id": "200068988"},
        {"territory_type": "commune", "territory_id": "22003", "epci_id": "200068989"},
        {"territory_type": "commune", "territory_id": "22999", "epci_id": "200068987"},
    ]
    differences = []
    for target_id in ("22020", "22021", "22003", "22999"):
        differences.append({
            "group_key": report.COUVERTURE_TO_ZERO_GROUP,
            "diff_kind": "value", "resource_v1": "couverture_programmes",
            "resource_v2": "couverture_programmes", "target_type": "commune",
            "target_id": target_id, "coordinates": '{"programme": "ORT"}',
            "v1_value": 1.0, "v2_value": 0.0, "v1_status": "measured",
            "v2_status": "measured",
            "v1_sources": "ort@2026-10@2026-03-10",
            "v2_sources": "ort@2026-10@2026-10-20",
        })
    original = report.Group(key=report.COUVERTURE_TO_ZERO_GROUP)
    original.count = len(differences)
    groups = {report.COUVERTURE_TO_ZERO_GROUP: original}
    report.split_couverture_programmes_to_zero(differences, groups, v2, targets)

    q_p1 = report.COUVERTURE_TO_ZERO_GROUP + ":" + report.PROGRAMME_Q_P1_B
    q_p2 = report.COUVERTURE_TO_ZERO_GROUP + ":" + report.PROGRAMME_Q_P2
    assert set(groups) == {q_p1, q_p2, report.COUVERTURE_TO_ZERO_GROUP}
    assert groups[q_p1].count == 2
    assert groups[q_p2].count == 1
    assert groups[report.COUVERTURE_TO_ZERO_GROUP].count == 1
    assert {row["target_id"]: row["group_key"] for row in differences} == {
        "22020": q_p1, "22021": q_p1, "22003": q_p2, "22999": report.COUVERTURE_TO_ZERO_GROUP,
    }
    rules = report.load_rules()
    assert report.classify_group(q_p1, rules)["class"] == "intended"
    assert report.classify_group(q_p2, rules)["class"] == "intended"
    assert report.classify_group(report.COUVERTURE_TO_ZERO_GROUP, rules)["class"] == report.UNCLASSIFIED


def test_aedar_summary_helper_has_forty_readings():
    pytest.importorskip("numpy")
    from api.scripts import fact_report_v1_v2_aedar as aedar
    names = aedar._summary_names(
        ["walk", "transit", "transit_gain", "bike_lts2", "bike_lts4", "car"],
        ["5", "10", "15", "20"])
    assert len(names) == 40
    assert "meanDiversity" in names and "meanVolume" in names
    assert "walk5Diversity" in names and "car20Volume" in names
    assert "transit_gain5Diversity" not in names


def test_outputs_written_to_outside_dir(tmp_path):
    differences, groups = report.compare_facts(
        {}, {("densite", "commune", "22001", ()): report.Fact(
            1.0, "measured", "hab/km²", ())}, MAPPING)
    metadata = {
        "issue": "#1365", "run_utc": "2026-12-15T00:00:00+00:00", "duration_s": 0.1,
        "v1_api": "v1", "v2_api": "v2", "v2_reference_version": "ref",
        "v1_basis": "basis", "v1_resources_total": 38, "v1_resources_mapped": 36,
        "v1_resources_unmapped": 2, "v2_resources_total": 44,
        "v2_resources_mapped": 38, "v2_resources_only": 6,
        "target_counts": {"commune": 1}, "v1_target_universe": 1,
        "v2_resource_hashes": [], "comparison_intents": [],
    }
    outputs = report.write_outputs(tmp_path, differences=differences, groups=groups,
                                   rules={"rules": []}, mapping=MAPPING,
                                   metadata=metadata)
    report_text = Path(outputs["report"]).read_text(encoding="utf-8")
    assert "Unclassified" in report_text
    assert "Reconciliation:" in report_text
    assert Path(outputs["differences"]).exists()
    assert Path(outputs["groups"]).exists()
    assert Path(outputs["metadata"]).exists()
    written = (tmp_path / "differences.csv").read_text(encoding="utf-8")
    assert "v2_only:densite:commune:measured:one" in written
