import pytest
from pydantic import ValidationError

from api.resource_catalogue import validate_resource_item
from api.tests.resource_catalogue_fixtures import default_resource_catalogue
from api.resource_requests import ResourceBatchRequest, ResourceReadItem
from api.semantic_resource_reader import SemanticResourceReader


def test_single_and_batch_use_the_same_typed_resource_item_vocabulary():
    item = {
        "resource": "densite",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "fields": ["value"],
        "intent": {"kind": "facts"},
    }

    single = ResourceReadItem.model_validate(item)
    batch = ResourceBatchRequest.model_validate({"items": [{"id": "density", **item}]})
    batch_item = batch.items[0]

    assert batch_item.model_dump(exclude={"id"}) == single.model_dump()
    assert validate_resource_item(single, default_resource_catalogue()).resource_id == "densite"


def test_resource_item_rejects_open_query_shapes_before_storage_access():
    catalogue = default_resource_catalogue()
    base = {
        "resource": "structure_age",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "intent": {"kind": "facts"},
    }
    unknown_axis = ResourceReadItem.model_validate({**base, "coordinates": {"sql": ["anything"]}})
    unknown_field = ResourceReadItem.model_validate({**base, "fields": ["columns.value"]})
    valid_axis = ResourceReadItem.model_validate({
        **base, "coordinates": {"detail": ["<15"], "sex": ["F"]},
        "fields": ["value"],
    })

    with pytest.raises(ValueError, match="coordinate axis"):
        validate_resource_item(unknown_axis, catalogue)
    with pytest.raises(ValueError, match="field"):
        validate_resource_item(unknown_field, catalogue)
    with pytest.raises(ValidationError, match="fields"):
        ResourceReadItem.model_validate({**base, "fields": []})
    assert validate_resource_item(valid_axis, catalogue).resource_id == "structure_age"


def test_batch_item_ids_are_required_unique_and_extra_selectors_forbidden():
    read = {
        "resource": "densite",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "intent": {"kind": "facts"},
    }
    with pytest.raises(ValidationError):
        ResourceBatchRequest.model_validate({"items": [{**read}]})
    with pytest.raises(ValidationError):
        ResourceBatchRequest.model_validate({"items": [
            {"id": "x", **read}, {"id": "x", **read},
        ]})
    with pytest.raises(ValidationError):
        ResourceReadItem.model_validate({**read, "where": {"column": "value"}})


def test_batch_schema_accepts_forty_items_and_still_requires_nonempty_unique_ids():
    read = {
        "resource": "densite",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "intent": {"kind": "facts"},
    }
    request = ResourceBatchRequest.model_validate({"items": [
        {"id": f"read-{index}", **read} for index in range(40)
    ]})
    assert len(request.items) == 40
    with pytest.raises(ValidationError):
        ResourceBatchRequest.model_validate({"items": []})


def test_named_reference_uses_its_producer_declared_non_territory_identity():
    catalogue = default_resource_catalogue()
    resource = catalogue.resources_by_id["raccordement_reference"]
    assert resource.target_kinds == ("named_reference",)
    assert resource.target_ids == ("bretagne_all_assessed_communes_mean",)
    item = ResourceReadItem.model_validate({
        "resource": "raccordement_reference",
        "target": {"kind": "named_reference", "id": resource.target_ids[0]},
        "intent": {"kind": "facts"},
    })
    assert validate_resource_item(item, catalogue) == resource

    wrong = ResourceReadItem.model_validate({
        "resource": "raccordement_reference",
        "target": {"kind": "named_reference", "id": "22001"},
        "intent": {"kind": "facts"},
    })
    with pytest.raises(ValueError, match="identity"):
        validate_resource_item(wrong, catalogue)


@pytest.mark.parametrize("intent", [
    {"kind": "fixed_comparison", "context": "default"},
    {"kind": "selected_comparison", "members": [{"type": "commune", "id": "22002"}]},
])
def test_sparse_membership_is_facts_only(intent):
    catalogue = default_resource_catalogue()
    membership = ResourceReadItem.model_validate({
        "resource": "couverture_programmes",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "intent": intent,
    })
    with pytest.raises(ValueError, match="intent is not declared"):
        validate_resource_item(membership, catalogue)


def test_comparison_capabilities_remain_declared_for_comparable_shapes():
    catalogue = default_resource_catalogue()
    for resource_id in ("densite", "structure_age", "subventions_annuelles",
                        "subventions_par_domaine"):
        resource = catalogue.resources_by_id[resource_id]
        assert "fixed_comparison" in resource.intents
        assert "selected_comparison" in resource.intents
    assert catalogue.resources_by_id["raccordement_reference"].intents == ("facts",)
    # The AEDAR source-grain family is in scope for request-time selected
    # comparisons (#768/#859): it cannot be silently omitted from the inventory.
    aedar = catalogue.resources_by_id["aedar_territorial_aggregate"]
    assert "fixed_comparison" in aedar.intents
    assert "selected_comparison" in aedar.intents


def test_dynamic_series_coordinates_defer_value_membership_to_published_descriptor():
    catalogue = default_resource_catalogue()
    resource = catalogue.resources_by_id["subventions_annuelles"]
    assert resource.axes == ("year",)
    assert resource.dynamic_axes == ("year",)
    item = ResourceReadItem.model_validate({
        "resource": "subventions_annuelles",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "coordinates": {"year": ["2024"]},
        "intent": {"kind": "facts"},
    })
    assert validate_resource_item(item, catalogue) == resource


def test_declared_projection_fields_come_from_the_producer_contract_not_the_shape():
    """A resource advertises the fact keys its producer contract carries.

    The per-shape field table is gone: discovery, admission and the readers now
    share the declared projection (a scalar contract carries its counts, an
    anchored-membership collection its membership columns, every other fact
    read its value).
    """
    catalogue = default_resource_catalogue()
    assert catalogue.resources_by_id["densite"].fields == (
        "value", "support_count", "denominator_count")
    # The dual scalar/series resource declares its scalar counts, one facet of
    # the same published resource.
    assert catalogue.resources_by_id["prix_m2"].fields == (
        "value", "support_count", "denominator_count")
    assert catalogue.resources_by_id["structure_age"].fields == ("value",)
    assert catalogue.resources_by_id["subventions_annuelles"].fields == ("value",)
    assert catalogue.resources_by_id["couverture_programmes"].fields == (
        "detail", "label", "rider", "anchor_count", "availability")


def test_provenance_and_status_are_mandatory_not_selectable_fields():
    catalogue = default_resource_catalogue()
    scalar = ResourceReadItem.model_validate({
        "resource": "densite",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "fields": ["sources"],
        "intent": {"kind": "facts"},
    })
    with pytest.raises(ValueError, match="field"):
        validate_resource_item(scalar, catalogue)

    dual = ResourceReadItem.model_validate({
        "resource": "prix_m2",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "fields": ["sources"],
        "intent": {"kind": "facts"},
    })
    with pytest.raises(ValueError, match="field"):
        validate_resource_item(dual, catalogue)

    series = ResourceReadItem.model_validate({
        "resource": "conso_enaf_annuel",
        "target": {"kind": "territory", "type": "commune", "id": "22001"},
        "fields": ["status"],
        "intent": {"kind": "facts"},
    })
    with pytest.raises(ValueError, match="field"):
        validate_resource_item(series, catalogue)


def test_comparison_intents_are_closed_and_share_item_grammar():
    catalogue = default_resource_catalogue()
    target = {"kind": "territory", "type": "commune", "id": "22001"}
    fixed = ResourceReadItem.model_validate({
        "resource": "densite", "target": target,
        "fields": ["median", "eligible_count"],
        "intent": {"kind": "fixed_comparison", "context": "default"},
    })
    selected = ResourceReadItem.model_validate({
        "resource": "densite", "target": target,
        "intent": {"kind": "selected_comparison", "members": [
            {"type": "commune", "id": "22002"},
            {"type": "commune", "id": "22003"},
        ]},
    })
    assert validate_resource_item(fixed, catalogue).resource_id == "densite"
    assert validate_resource_item(selected, catalogue).resource_id == "densite"
    with pytest.raises(ValueError, match="comparison context"):
        validate_resource_item(ResourceReadItem.model_validate({
            "resource": "densite", "target": target,
            "intent": {"kind": "fixed_comparison", "context": "arbitrary-sql"},
        }), catalogue)
    with pytest.raises(ValidationError, match="unique"):
        ResourceReadItem.model_validate({
            "resource": "densite", "target": target,
            "intent": {"kind": "selected_comparison", "members": [
                {"type": "commune", "id": "22002"},
                {"type": "commune", "id": "22002"},
            ]},
        })


def test_selected_comparison_explicit_statistic_is_declared_for_profiles_only():
    catalogue = default_resource_catalogue()
    target = {"kind": "territory", "type": "commune", "id": "22001"}
    members = [{"type": "commune", "id": "22002"}, {"type": "commune", "id": "22003"}]

    def read(resource, statistic, kind="selected_comparison"):
        intent = ({"kind": kind, "members": members, "statistic": statistic}
                  if kind == "selected_comparison" else
                  {"kind": kind, "context": "default", "statistic": statistic})
        return ResourceReadItem.model_validate({
            "resource": resource, "target": target, "intent": intent})

    # A detail-backed declared profile declares both statistics; median is the
    # unchanged default and mean is the owner-approved equal-weight aggregate.
    for statistic in ("median", "mean"):
        item = read("offre_cyclable", statistic)
        assert validate_resource_item(item, catalogue).resource_id == "offre_cyclable"

    # A statistic selector is not a general query language: scalar, series and
    # fixed intents reject it instead of silently computing another statistic.
    for resource in ("densite", "subventions_annuelles"):
        with pytest.raises(ValueError, match="statistic"):
            validate_resource_item(read(resource, "mean"), catalogue)
    with pytest.raises(ValidationError):
        read("densite", "mean", kind="fixed_comparison")
    with pytest.raises(ValidationError):
        read("offre_cyclable", "mode")


def test_cohort_target_is_closed_and_facts_only():
    catalogue = default_resource_catalogue()
    item = ResourceReadItem.model_validate({
        "resource": "densite",
        "target": {"kind": "territory_cohort", "type": "commune",
                   "department_id": "29", "epci_id": "E29"},
        "fields": ["value"],
        "intent": {"kind": "facts"},
    })
    assert validate_resource_item(item, catalogue).resource_id == "densite"

    with pytest.raises(ValidationError):
        ResourceReadItem.model_validate({
            "resource": "densite",
            "target": {"kind": "territory_cohort", "type": "epci", "department_id": "29"},
            "intent": {"kind": "facts"},
        })
    with pytest.raises(ValidationError):
        ResourceReadItem.model_validate({
            "resource": "densite",
            "target": {"kind": "territory_cohort", "type": "commune", "ids": ["22001"]},
            "intent": {"kind": "facts"},
        })
    for intent in (
        {"kind": "fixed_comparison", "context": "default"},
        {"kind": "selected_comparison", "members": []},
    ):
        request = ResourceReadItem.model_validate({
            "resource": "densite",
            "target": {"kind": "territory_cohort", "type": "commune"},
            "intent": intent,
        })
        with pytest.raises(ValueError, match="facts-only"):
            validate_resource_item(request, catalogue)


def test_cohort_capabilities_follow_declared_native_shapes_not_a_scalar_allowlist():
    catalogue = default_resource_catalogue()
    for resource_id in (
        "densite", "structure_age", "conso_enaf_annuel", "subventions_par_domaine",
        "couverture_programmes",
    ):
        resource = catalogue.resources_by_id[resource_id]
        assert "territory_cohort" in resource.target_kinds
        request = ResourceReadItem.model_validate({
            "resource": resource_id,
            "target": {"kind": "territory_cohort", "type": "commune"},
            "intent": {"kind": "facts"},
        })
        assert validate_resource_item(request, catalogue) == resource

    # #1078: both AEDAR families declare the whole-level cohort target.
    for aedar_id, coordinates in (
        ("aedar_territorial_aggregate", {
            "typequ": ["A104"], "horizon": ["15"], "mode": ["walk"], "statistic": ["share"]}),
        ("aedar_territory_summary", {"horizon": ["15"], "mode": ["car"], "kind": ["diversity"]}),
    ):
        aedar = catalogue.resources_by_id[aedar_id]
        assert "territory_cohort" in aedar.target_kinds
        aedar_cohort = ResourceReadItem.model_validate({
            "resource": aedar_id,
            "target": {"kind": "territory_cohort", "type": "commune"},
            "coordinates": coordinates,
            "intent": {"kind": "facts"},
        })
        assert validate_resource_item(aedar_cohort, catalogue).resource_id == aedar_id

    reference = catalogue.resources_by_id["raccordement_reference"]
    assert "territory_cohort" not in reference.target_kinds
