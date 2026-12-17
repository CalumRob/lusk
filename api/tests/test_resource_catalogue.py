import json
import shutil
from collections import Counter
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.resource_catalogue import validate_resource_item
from api.tests.resource_catalogue_fixtures import default_resource_catalogue, discover_indicator_resources
from api.tests.producer_paths import THEME_METADATA_DIR, load_theme_metadata
from api.resource_requests import ResourceReadItem
from api import main


METADATA = THEME_METADATA_DIR

# Oracle indépendant du catalogue : les 36 ressources retenues et les 29 ids
# Mobilité retirés, repris du snapshot de revue v1 supprimé avec la publication
# v1 (#1354). C'est une donnée de test figée, jamais dérivée du catalogue
# qu'elle contrôle.
SNAPSHOT_RETAINED = {
    "age_du_bati", "artif_par_habitant", "bornes_ev_par_station_service",
    "bornes_recharge", "bornes_recharge_1000", "chomage", "conso_enaf_annuel",
    "couverture_programmes", "densite", "distribution_dpe", "eco_activites",
    "effectifs_salaries", "evolution_1968", "mix_logements", "offre_cyclable",
    "offre_tc", "part_passoires", "places_stationnement_velo_1000",
    "places_stationnement_voiture_1000", "prix_m2", "raccordement_courbe",
    "raccordement_reference", "raccordement_tc", "reseaux",
    "reseaux_par_habitant", "stationnement_velo_par_voiture", "stations_service",
    "stations_service_1000", "statut", "structure_age", "subventions_annuelles",
    "subventions_par_domaine", "surface_reseaux_routiers", "taille_menages",
    "type", "voitures_menage",
}
SNAPSHOT_RETIRED = {
    "avg_div_b", "avg_div_car", "avg_div_t", "avg_tot_b", "avg_tot_car",
    "avg_tot_t", "iso_administration", "iso_alimentation", "iso_banque",
    "iso_ecole", "iso_sante", "nb_buildings", "share_admin_b", "share_admin_c",
    "share_admin_t", "share_bank_b", "share_bank_c", "share_bank_t",
    "share_food_b", "share_food_c", "share_food_t", "share_health_b",
    "share_health_c", "share_health_t", "share_school_b", "share_school_c",
    "share_school_t", "tot_loss_b", "tot_loss_t",
}


@pytest.mark.parametrize("indicator_id", [
    "densite", "taille_menages", "effectifs_salaries", "chomage", "eco_activites",
    "prix_m2", "part_passoires", "surface_reseaux_routiers", "offre_tc",
    "bornes_recharge", "places_stationnement_velo_1000",
    "places_stationnement_voiture_1000", "stations_service",
    "stations_service_1000", "bornes_recharge_1000", "bornes_ev_par_station_service",
])
def test_regional_scalar_facts_follow_serving_contract_not_indicator_page(indicator_id):
    catalogue = discover_indicator_resources(METADATA)
    resource = catalogue.resources_by_id[indicator_id]
    metadata = load_theme_metadata(resource.theme_id)
    assert "region" not in metadata["indicator_pages"][indicator_id]["levels"]
    assert resource.allowed_levels == tuple(metadata["scalar_contracts"][indicator_id]["allowed_levels"])
    item = ResourceReadItem.model_validate({
        "resource": indicator_id,
        "target": {"kind": "territory", "type": "region", "id": "53"},
        "intent": {"kind": "facts"},
    })
    validate_resource_item(item, catalogue)


def test_only_scalar_serving_levels_replace_page_admission_and_other_capabilities_stay_strict():
    catalogue = discover_indicator_resources(METADATA)
    for resource in catalogue.resources:
        metadata = load_theme_metadata(resource.theme_id)
        page = metadata["indicator_pages"].get(resource.indicator_id)
        if not page:
            continue
        if "scalar" in resource.shapes:
            assert resource.allowed_levels == tuple(metadata["scalar_contracts"][resource.indicator_id]["allowed_levels"])
        else:
            assert resource.allowed_levels == tuple(page.get("levels", page.get("serving_levels", ())))
        assert resource.unit == page.get("unit", "")
        assert resource.direction == page.get("direction", "none")


def _snapshot_indicator_ids():
    return set(SNAPSHOT_RETAINED), set(SNAPSHOT_RETIRED)


def test_discovery_accounts_for_every_theme_indicator_and_excludes_legacy_source():
    catalogue = discover_indicator_resources(METADATA)
    resources = {resource.resource_id: resource for resource in catalogue.resources}

    declared_pairs = {(metadata["theme"], key)
                      for metadata in (load_theme_metadata(path.stem.removeprefix("theme_"))
                                       for path in sorted(METADATA.glob("theme_*.json")))
                      for key in metadata["indicator_keys"]}
    declared_identities = {(declaration.theme_id, declaration.indicator_id)
                           for declaration in catalogue.declarations}
    # Sets reject swapped identities; the count guard rejects duplicate pairs.
    assert declared_identities == declared_pairs
    assert len(catalogue.declarations) == len(declared_pairs)
    # #1048 slice 2 — the 29 snapshot ids are audit-only retirement receipts in
    # scalar_contracts, no longer excluded declarations. They are tolerated but
    # never discovered; the retained catalogue stays complete.
    assert catalogue.excluded == ()
    # #962 added three Mobility supply scalar pages: stations_service,
    # stations_service_1000 and bornes_recharge_1000 (33 -> 36 retained).
    assert len(resources) == 36
    assert {"bornes_ev_par_station_service", "stations_service",
            "stations_service_1000", "bornes_recharge_1000"} <= set(resources)
    assert "structure_age" in resources
    assert "subventions_annuelles" in resources
    reference = resources["raccordement_reference"]
    assert "named_reference" in reference.shapes
    assert reference.target_kinds == ("named_reference",)
    assert all(not key.startswith("share_") for key in resources)
    assert all(not key.startswith("iso_") for key in resources)

    expected_retained, retired_ids = _snapshot_indicator_ids()
    discovered_ids = {resource.indicator_id for resource in catalogue.resources}
    declared_ids = {declaration.indicator_id for declaration in catalogue.declarations}
    assert discovered_ids == expected_retained
    assert len(retired_ids) == 29
    # The independent snapshot oracle's retired ids must be ABSENT from
    # discovery, not counted as excluded declarations.
    assert discovered_ids.isdisjoint(retired_ids)
    assert declared_ids.isdisjoint(retired_ids)
    # The receipts are still declared by the producer for audit — the
    # tolerance is not implemented by deleting the contract rows.
    mobilite = load_theme_metadata("mobilite")
    receipts = {
        key for key, contract in mobilite["scalar_contracts"].items()
        if contract.get("serving_disposition") == "excluded_legacy_accessibility"
    }
    assert receipts == retired_ids


def test_retirement_receipts_outside_the_roster_do_not_break_discovery():
    """#1048 slice 2 keeps the 29 retired Mobility ids as audit-only receipts.

    They are no longer indicator keys, so runtime discovery must tolerate their
    presence in `scalar_contracts` without advertising them as resources.
    """
    catalogue = discover_indicator_resources(METADATA)
    metadata = load_theme_metadata("mobilite")
    receipts = [
        key for key, contract in metadata["scalar_contracts"].items()
        if contract.get("serving_disposition") == "excluded_legacy_accessibility"
    ]
    assert len(receipts) == 29
    assert all(key not in metadata["indicator_keys"] for key in receipts)
    assert all(key not in {resource.indicator_id for resource in catalogue.resources}
               for key in receipts)


def test_declared_docker_payload_loads_grammar_without_theme_metadata(monkeypatch, tmp_path):
    """The API image carries shape grammar, never the producer resource inventory."""
    root = Path(__file__).parents[2]
    source = root / "pipeline/inst/extdata"
    dockerfile = (root / "api/deploy/Dockerfile").read_text(encoding="utf-8")
    assert "theme-metadata" not in dockerfile
    assert "COPY pipeline/inst/extdata/semantic-resource-contracts.json /app/pipeline/inst/extdata/semantic-resource-contracts.json" in dockerfile
    assert "COPY pipeline/inst/extdata/aedar-typequ-universe.json /app/pipeline/inst/extdata/aedar-typequ-universe.json" in dockerfile
    image_payload = tmp_path / "pipeline/inst/extdata"
    image_payload.mkdir(parents=True)
    shutil.copy2(source / "semantic-resource-contracts.json", image_payload)
    shutil.copy2(source / "aedar-typequ-universe.json", image_payload)
    monkeypatch.setenv("LUSK_PRODUCER_METADATA_DIR", str(image_payload))

    from api.resource_catalogue import default_resource_grammar

    grammar = default_resource_grammar.__wrapped__()
    assert set(grammar.semantic_by_id) == {
        "aedar_territorial_aggregate", "aedar_territory_summary"}
    assert grammar.semantic_by_id["aedar_territorial_aggregate"]["publication_resource_id"] == "aedar"
    assert (image_payload / "aedar-typequ-universe.json").is_file()
    assert not (image_payload / "theme-metadata").exists()
    # #1374 : les métadonnées de thème ne sont plus cherchées sous
    # LUSK_PRODUCER_METADATA_DIR ; les fixtures de test API v1 vivent dans
    # api/tests/fixtures/theme-metadata ; la garde « aucun fichier de thème »
    # se prouve sur un répertoire vide.
    with pytest.raises(ValueError, match="No producer theme metadata"):
        discover_indicator_resources(tmp_path)


def test_discovery_preserves_multiple_producer_declared_shapes_and_axes():
    catalogue = discover_indicator_resources(METADATA)
    resources = {resource.resource_id: resource for resource in catalogue.resources}

    assert resources["prix_m2"].shapes == ("scalar", "ordered_series")
    assert resources["prix_m2"].counts_available is True
    assert resources["structure_age"].counts_available is False
    assert resources["offre_tc"].map_eligible is True
    assert resources["raccordement_tc"].map_eligible is True
    assert resources["raccordement_courbe"].map_eligible is False
    assert resources["raccordement_reference"].map_eligible is False
    age = resources["structure_age"]
    assert age.shapes == ("declared_profile",)
    assert age.axes == ("detail", "sex")
    assert resources["couverture_programmes"].shapes == ("anchored_membership",)
    assert resources["couverture_programmes"].intents == ("facts",)
    assert resources["subventions_par_domaine"].shapes == ("period_detail",)
    assert resources["subventions_annuelles"].shapes == ("ordered_series",)
    assert "fixed_comparison" in resources["subventions_par_domaine"].intents
    assert "selected_comparison" in resources["subventions_annuelles"].intents


def test_scalar_discovery_exposes_all_producer_declared_vintage_source_identities():
    catalogue = default_resource_catalogue.__wrapped__()
    scalar = catalogue.resources_by_id["part_passoires"]

    assert set(scalar.sources) == {"dpe_22", "dpe_29", "dpe_35", "dpe_56"}


def test_discovery_exposes_every_retained_profile_page_and_its_declared_axes():
    catalogue = discover_indicator_resources(METADATA)
    resources = {resource.resource_id: resource for resource in catalogue.resources
                 if "declared_profile" in resource.shapes}
    expected = {}
    families = Counter()
    for path in METADATA.glob("theme_*.json"):
        metadata = load_theme_metadata(path.stem.removeprefix("theme_"))
        profile_ids = set(metadata.get("profile_contracts", {}))
        profile_ids.update(
            indicator for indicator, page in (metadata.get("indicator_pages") or {}).items()
            if (page.get("pyramid") or {}).get("dimensions")
        )
        for indicator in profile_ids:
            page = metadata["indicator_pages"][indicator]
            expected[indicator] = (metadata["theme"], page["family"])
            families[page["family"]] += 1

    assert set(resources) == set(expected)
    assert len(resources) == 10
    assert families == Counter({"composition": 6, "list": 2, "distribution": 1, "pyramid": 1})
    for indicator, (theme, _family) in expected.items():
        resource = resources[indicator]
        assert resource.theme_id == theme
        assert resource.axes == tuple(axis for axis, _values in resource.axis_values)
        assert resource.axes
        assert all(resource.axis_values)
        public = next(entry for entry in catalogue.discovery_payload()["resources"]
                      if entry["resource_id"] == indicator)
        assert public["axes"] == resource.axes
        assert public["axis_values"] == resource.axis_values


def test_cohort_capability_is_derived_from_supported_fact_families():
    catalogue = default_resource_catalogue.__wrapped__()
    resources = catalogue.resources_by_id

    assert "territory_cohort" in resources["densite"].target_kinds
    assert "territory_cohort" in resources["structure_age"].target_kinds
    assert "territory_cohort" in resources["prix_m2"].target_kinds
    assert "territory_cohort" in resources["subventions_par_domaine"].target_kinds
    assert "territory_cohort" in resources["couverture_programmes"].target_kinds
    assert "economie_selected_reading" not in resources
    # #1078: AEDAR Cellules read as bounded whole-level cohorts on their
    # declared coordinates, beside every other cohort family.
    assert "territory_cohort" in resources["aedar_territorial_aggregate"].target_kinds
    assert "territory_cohort" in resources["aedar_territory_summary"].target_kinds
    assert resources["raccordement_reference"].target_kinds == ("named_reference",)

    aedar_cohort = ResourceReadItem.model_validate({
        "resource": "aedar_territorial_aggregate",
        "target": {"kind": "territory_cohort", "type": "commune"},
        "coordinates": {"typequ": ["A104"], "horizon": ["15"], "mode": ["walk"],
                        "statistic": ["share"]},
        "intent": {"kind": "facts"},
    })
    assert validate_resource_item(aedar_cohort, catalogue).resource_id == "aedar_territorial_aggregate"

    named_reference_cohort = ResourceReadItem.model_validate({
        "resource": "raccordement_reference",
        "target": {"kind": "territory_cohort", "type": "commune"},
        "intent": {"kind": "facts"},
    })
    with pytest.raises(ValueError, match="target kind is not declared"):
        validate_resource_item(named_reference_cohort, catalogue)

    comparison_cohort = ResourceReadItem.model_validate({
        "resource": "densite",
        "target": {"kind": "territory_cohort", "type": "commune"},
        "intent": {"kind": "fixed_comparison", "context": "default"},
    })
    with pytest.raises(ValueError, match="facts-only"):
        validate_resource_item(comparison_cohort, catalogue)


def test_member_ranks_are_projectable_for_scalar_comparisons_and_selected_profiles_only():
    catalogue = default_resource_catalogue.__wrapped__()
    selected = ResourceReadItem.model_validate({
        "resource": "structure_age",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "fields": ["member_ranks"],
        "intent": {"kind": "selected_comparison", "members": [
            {"type": "commune", "id": "22001"}, {"type": "commune", "id": "22002"},
        ]},
    })
    assert validate_resource_item(selected, catalogue).resource_id == "structure_age"

    scalar = ResourceReadItem.model_validate({
        "resource": "densite",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "fields": ["member_ranks"],
        "intent": {"kind": "selected_comparison", "members": [
            {"type": "commune", "id": "22001"}, {"type": "commune", "id": "22002"},
        ]},
    })
    assert validate_resource_item(scalar, catalogue).resource_id == "densite"

    fixed = ResourceReadItem.model_validate({
        "resource": "structure_age",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "fields": ["member_ranks"],
        "intent": {"kind": "fixed_comparison", "context": "default"},
    })
    with pytest.raises(ValueError, match="field is not declared"):
        validate_resource_item(fixed, catalogue)

    scalar_fixed = ResourceReadItem.model_validate({
        "resource": "densite",
        "target": {"kind": "territory", "type": "epci", "id": "200000001"},
        "fields": ["member_ranks"],
        "intent": {"kind": "fixed_comparison", "context": "default"},
    })
    assert validate_resource_item(scalar_fixed, catalogue).resource_id == "densite"

    non_comparable = ResourceReadItem.model_validate({
        "resource": "structure_age",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "fields": ["member_ranks"],
        "intent": {"kind": "facts"},
    })
    with pytest.raises(ValueError, match="field is not declared"):
        validate_resource_item(non_comparable, catalogue)

    scalar_facts = ResourceReadItem.model_validate({
        "resource": "densite",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "fields": ["member_ranks"],
        "intent": {"kind": "facts"},
    })
    with pytest.raises(ValueError, match="field is not declared"):
        validate_resource_item(scalar_facts, catalogue)


@pytest.mark.parametrize("intent", [
    {"kind": "selected_comparison", "members": [
        {"type": "commune", "id": "29001"}, {"type": "commune", "id": "29002"},
    ]},
    {"kind": "fixed_comparison", "context": "default"},
])
def test_member_ranks_do_not_project_from_dual_shape_scalar_series_resources(intent):
    catalogue = default_resource_catalogue.__wrapped__()
    item = ResourceReadItem.model_validate({
        "resource": "prix_m2",
        "target": {"kind": "territory", "type": "commune", "id": "29001"},
        "fields": ["member_ranks"],
        "intent": intent,
    })

    with pytest.raises(ValueError, match="field is not declared"):
        validate_resource_item(item, catalogue)


def test_dual_scalar_series_member_ranks_require_an_explicit_nested_scalar_projection():
    catalogue = default_resource_catalogue.__wrapped__()
    fields = ["axis_comparisons", "scalar_facet", "median", "rank", "rank_size",
        "rank_ties", "selected_member_count", "eligible_count", "missing_count", "member_ranks"]
    selected = ResourceReadItem.model_validate({
        "resource": "prix_m2",
        "target": {"kind": "territory", "type": "commune", "id": "29001"},
        "fields": fields,
        "intent": {"kind": "selected_comparison", "members": [
            {"type": "commune", "id": "29001"}, {"type": "commune", "id": "29002"},
        ]},
    })
    assert validate_resource_item(selected, catalogue).resource_id == "prix_m2"

    for missing_selector in ("scalar_facet", "axis_comparisons"):
        invalid = ResourceReadItem.model_validate({
            "resource": "prix_m2",
            "target": {"kind": "territory", "type": "commune", "id": "29001"},
            "fields": [field for field in fields if field != missing_selector],
            "intent": selected.intent,
        })
        with pytest.raises(ValueError, match="field is not declared"):
            validate_resource_item(invalid, catalogue)


@pytest.mark.parametrize("intent", [
    {"kind": "selected_comparison", "members": [
        {"type": "commune", "id": "29001"}, {"type": "commune", "id": "29002"},
    ]},
    {"kind": "fixed_comparison", "context": "default"},
])
def test_dual_shape_member_rank_projection_fails_before_opening_the_reader(intent):
    from contextlib import contextmanager
    from types import SimpleNamespace

    class NoConnectionPool:
        @contextmanager
        def connection(self):
            raise AssertionError("invalid dual-shape member-rank projection must fail during preflight")
            yield

    catalogue = default_resource_catalogue.__wrapped__()
    previous_catalogue = main.app.dependency_overrides.get(main.get_resource_catalogue)
    previous_repository = main.app.dependency_overrides.get(main.get_repository)
    main.app.dependency_overrides[main.get_resource_catalogue] = lambda: catalogue
    main.app.dependency_overrides[main.get_repository] = lambda: SimpleNamespace(connections=NoConnectionPool())
    try:
        response = TestClient(main.app).post("/api/resources/read", json={
            "resource": "prix_m2",
            "target": {"kind": "territory", "type": "commune", "id": "29001"},
            "fields": ["member_ranks"], "intent": intent,
        })
        assert response.status_code == 422
        assert "field is not declared" in response.json()["detail"]
    finally:
        if previous_catalogue is None:
            main.app.dependency_overrides.pop(main.get_resource_catalogue, None)
        else:
            main.app.dependency_overrides[main.get_resource_catalogue] = previous_catalogue
        if previous_repository is None:
            main.app.dependency_overrides.pop(main.get_repository, None)
        else:
            main.app.dependency_overrides[main.get_repository] = previous_repository


def test_aedar_cohort_alias_is_rejected_by_public_http_before_opening_a_connection(monkeypatch):
    # #1078: a declared AEDAR Cellule cohort is admitted. The deprecated
    # measure alias is not a cohort address and is refused by name, before any
    # snapshot connection is opened.
    from contextlib import contextmanager
    from types import SimpleNamespace

    class NoConnectionPool:
        @contextmanager
        def connection(self):
            raise AssertionError("invalid cohort address must fail before opening a connection")
            yield

    catalogue = default_resource_catalogue.__wrapped__()
    previous_catalogue = main.app.dependency_overrides.get(main.get_resource_catalogue)
    previous_repository = main.app.dependency_overrides.get(main.get_repository)
    main.app.dependency_overrides[main.get_resource_catalogue] = lambda: catalogue
    main.app.dependency_overrides[main.get_repository] = lambda: SimpleNamespace(
        connections=NoConnectionPool())
    try:
        response = TestClient(main.app).post("/api/resources/read", json={
            "resource": "aedar_territorial_aggregate",
            "target": {"kind": "territory_cohort", "type": "commune"},
            "coordinates": {"measure": ["count_15_walk_share"]},
            "intent": {"kind": "facts"},
        })
    finally:
        if previous_catalogue is None:
            main.app.dependency_overrides.pop(main.get_resource_catalogue, None)
        else:
            main.app.dependency_overrides[main.get_resource_catalogue] = previous_catalogue
        if previous_repository is None:
            main.app.dependency_overrides.pop(main.get_repository, None)
        else:
            main.app.dependency_overrides[main.get_repository] = previous_repository

    assert response.status_code == 422
    assert "measure is not an AEDAR Cellule address" in response.json()["detail"]


def test_discovery_fails_closed_on_unaccounted_producer_declaration(tmp_path):
    source = load_theme_metadata("demographie")
    source["indicator_keys"].append("new_unclassified_indicator")
    source["sources"]["new_unclassified_indicator"] = "new_source"
    source["indicator_pages"]["new_unclassified_indicator"] = {
        "indicator": "new_unclassified_indicator", "label": "New", "unit": "x",
        "direction": "none", "levels": ["commune"], "sources": ["new_source"]
    }
    (tmp_path / "theme_demographie.json").write_text(json.dumps(source), encoding="utf-8")
    for metadata_path in METADATA.glob("theme_*.json"):
        theme = metadata_path.stem.removeprefix("theme_")
        if metadata_path.name != "theme_demographie.json":
            (tmp_path / metadata_path.name).write_text(json.dumps(load_theme_metadata(theme)), encoding="utf-8")

    with pytest.raises(ValueError, match="unclassified producer indicator"):
        discover_indicator_resources(tmp_path)


def test_legacy_public_discovery_override_is_producer_derived():
    catalogue = discover_indicator_resources(METADATA)
    main.app.dependency_overrides[main.get_resource_catalogue] = lambda: catalogue
    try:
        response = TestClient(main.app).get("/api/resources")
    finally:
        main.app.dependency_overrides.clear()

    assert response.status_code == 200
    payload = response.json()
    assert payload["contract"] == "semantic-resource-catalogue-v1"
    # The public payload is exactly the discovered catalogue: no silent drop
    # or extra resource (36 producer indicators after #962).
    ids = {resource["resource_id"] for resource in payload["resources"]}
    assert ids == {resource.resource_id for resource in catalogue.resources}
    assert "bornes_ev_par_station_service" in ids
    assert {"stations_service", "stations_service_1000",
            "bornes_recharge_1000"} <= ids
    passoires = next(resource for resource in payload["resources"]
                     if resource["resource_id"] == "part_passoires")
    assert set(passoires["sources"]) == {"dpe_22", "dpe_29", "dpe_35", "dpe_56"}
    offers = {resource["resource_id"]: resource for resource in payload["resources"]}
    assert offers["offre_tc"]["map_eligible"] is True
    assert offers["raccordement_tc"]["map_eligible"] is True
    assert offers["raccordement_courbe"]["map_eligible"] is False
    assert offers["raccordement_reference"]["map_eligible"] is False
    assert offers["prix_m2"]["counts_available"] is True
    assert offers["structure_age"]["counts_available"] is False
    assert not any(resource.startswith("share_") for resource in ids)


def _copy_theme_metadata(destination):
    for metadata_path in METADATA.glob("theme_*.json"):
        theme = metadata_path.stem.removeprefix("theme_")
        (destination / metadata_path.name).write_text(json.dumps(load_theme_metadata(theme)), encoding="utf-8")


def test_discovery_capabilities_follow_mutated_producer_declarations(tmp_path):
    _copy_theme_metadata(tmp_path)
    mobility_path = tmp_path / "theme_mobilite.json"
    mobility = json.loads(mobility_path.read_text(encoding="utf-8"))
    mobility["map_layers"]["offre_tc"] = False
    mobility["map_layers"]["raccordement_courbe"] = True
    mobility["map_layers"]["raccordement_reference"] = True
    mobility_path.write_text(json.dumps(mobility), encoding="utf-8")

    habitat_path = tmp_path / "theme_habitat.json"
    habitat = json.loads(habitat_path.read_text(encoding="utf-8"))
    habitat["scalar_contracts"]["prix_m2"]["counts_available"] = False
    habitat_path.write_text(json.dumps(habitat), encoding="utf-8")

    demographic_path = tmp_path / "theme_demographie.json"
    demographic = json.loads(demographic_path.read_text(encoding="utf-8"))
    demographic["scalar_contracts"]["densite"]["counts_available"] = True
    demographic["indicator_pages"]["structure_age"]["counts_available"] = True
    demographic_path.write_text(json.dumps(demographic), encoding="utf-8")

    catalogue = discover_indicator_resources(tmp_path)
    resources = catalogue.resources_by_id

    assert resources["offre_tc"].map_eligible is False
    assert resources["raccordement_courbe"].map_eligible is True
    assert resources["raccordement_courbe"].shapes == ("ordered_series",)
    assert resources["raccordement_reference"].map_eligible is True
    assert resources["raccordement_reference"].shapes == ("named_reference",)
    assert resources["offre_cyclable"].map_eligible is True
    assert resources["densite"].map_eligible is True
    assert resources["prix_m2"].counts_available is False
    assert resources["densite"].counts_available is True
    assert resources["structure_age"].counts_available is False

    public = {resource["resource_id"]: resource
              for resource in catalogue.discovery_payload()["resources"]}
    assert public["offre_tc"]["map_eligible"] is False
    assert public["densite"]["counts_available"] is True
    assert public["structure_age"]["counts_available"] is False


@pytest.mark.parametrize(("theme", "capability", "invalid_value", "message"), [
    ("mobilite", "unknown_map_layer", False, "Unknown producer map layer indicator"),
    ("mobilite", "malformed_map_layer", "false", "Invalid producer map-layer capability"),
    ("demographie", "malformed_counts", "false", "Invalid scalar counts capability"),
])
def test_discovery_rejects_unknown_or_malformed_capabilities(
        tmp_path, theme, capability, invalid_value, message):
    _copy_theme_metadata(tmp_path)
    path = tmp_path / f"theme_{theme}.json"
    metadata = dict(json.loads(path.read_text(encoding="utf-8")))
    if capability == "unknown_map_layer":
        metadata["map_layers"]["unknown_indicator"] = invalid_value
    elif capability == "malformed_map_layer":
        metadata["map_layers"]["offre_tc"] = invalid_value
    else:
        metadata["scalar_contracts"]["densite"]["counts_available"] = invalid_value
    path.write_text(json.dumps(metadata), encoding="utf-8")

    with pytest.raises(ValueError, match=message):
        discover_indicator_resources(tmp_path)
