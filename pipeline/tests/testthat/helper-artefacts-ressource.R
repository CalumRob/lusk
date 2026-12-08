# TEST ONLY — fixtures for the ADR-0049 « Artefact de ressource » slice (#1135).
# Nothing here is called by production code: the reference, scalar, profile,
# series, collection and AEDAR payloads are bounded synthetic projections whose
# shape follows the producers' own contracts.

artefacts_fixture_root <- function() tempfile("artefacts-ressource-")

artefacts_fixture_reference <- function(version = "reference-v1") {
  territories <- data.frame(
    territory_id = c("c1", "c2", "c3", "c4", "c5", "e1", "e2", "d1", "d2", "r1"),
    territory_type = c(rep("commune", 5), "epci", "epci", "departement", "departement", "region"),
    epci_id = c("e1", "e1", "e2", NA, "e2", NA, NA, NA, NA, NA),
    density_class_code = c("A", "A", "B", "A", "B", NA, NA, NA, NA, NA),
    stringsAsFactors = FALSE
  )
  list(rows = territories, content_version = version)
}

artefacts_fixture_territories <- function(reference = artefacts_fixture_reference()) {
  ids <- reference$rows$territory_id
  types <- reference$rows$territory_type
  data.frame(territory_id = ids, territory_type = types, stringsAsFactors = FALSE)
}

artefacts_fixture_scalar_indicator <- function(indicator_id, source_id, values) {
  eligible <- artefacts_fixture_territories()
  facts <- data.frame(
    indicator_id = rep(indicator_id, nrow(eligible)),
    territory_id = eligible$territory_id,
    territory_type = eligible$territory_type,
    value = values,
    status = ifelse(is.na(values), "not_available", "measured"),
    support_count = NA_integer_,
    denominator_count = NA_integer_,
    stringsAsFactors = FALSE
  )
  descriptors <- data.frame(
    indicator_id = indicator_id, theme_id = "demographie",
    allowed_sources = I(list(source_id)), label = indicator_id, unit = "count",
    direction = "high", comparison_facet = indicator_id,
    allowed_levels = I(list(c("commune", "epci", "departement", "region"))),
    denominator_semantics = "count", completeness = "sparse",
    descriptor_version = paste0(indicator_id, "-descriptor-v1"),
    stringsAsFactors = FALSE
  )
  provenance <- data.frame(
    indicator_id = rep(indicator_id, nrow(eligible)),
    territory_id = eligible$territory_id,
    source_id = source_id,
    vintage_id = "2020",
    stringsAsFactors = FALSE
  )
  list(facts = facts, descriptors = descriptors, provenance = provenance,
       eligible_territories = eligible)
}

artefacts_fixture_scalar_projections <- function() {
  a <- artefacts_fixture_scalar_indicator("densite", "census_densite",
    c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30))
  b <- artefacts_fixture_scalar_indicator("offre_tc", "bpe_offer",
    c(2, 4, 6, 8, 10, 20, 40, 1, 2, 3))
  stats::setNames(list(a, b), c("densite", "offre_tc"))
}

artefacts_fixture_profile_projections <- function(reference_version = "reference-v1") {
  communes <- c("c1", "c2", "c3", "c4", "c5")
  facts <- data.frame(indicator_id = rep("distribution_dpe", length(communes) * 2L),
    territory_id = rep(communes, each = 2L),
    territory_type = rep("commune", length(communes) * 2L),
    detail = rep(c("A", "B"), length(communes)), sex = rep("", length(communes) * 2L),
    value = as.numeric(seq_len(length(communes) * 2L)), status = rep("measured", length(communes) * 2L),
    stringsAsFactors = FALSE)
  projection <- list(
    # Modélisé sur le profil déclaré réel : distribution_dpe est désormais un
    # profil détail-porté ordinaire (ADR-0050 amendement K, #1340).
    descriptor = list(indicator_id = "distribution_dpe", theme_id = "habitat",
      label = "DPE distribution", unit = "kWh", direction = "none",
      comparison_direction = "high", levels = c("commune"), completeness = "dense_complete",
      descriptor_version = "distribution_dpe-descriptor-v1",
      comparison_detail = "A", comparison_sex = NA_character_,
      denominator_semantics = "count", detail_units_required = FALSE,
      sexes = character(), source = "profile_source"),
    facts = facts,
    provenance = data.frame(indicator_id = rep("distribution_dpe", nrow(facts)),
      territory_id = facts$territory_id, detail_key = facts$detail,
      sex_key = facts$sex, source_id = rep("profile_source", nrow(facts)),
      vintage_id = rep("v1", nrow(facts)), stringsAsFactors = FALSE),
    comparison = NULL)
  # Compute real detail-backed comparison tokens/content (no scalar dependency).
  ref <- artefacts_fixture_reference(reference_version)
  projection$comparison <- comparaison_profil_ressource(projection, "distribution_dpe", ref)
  list(distribution_dpe = projection)
}

# A declared-profile artefact with the FULL serving projection shape (descriptor,
# axes, facts, provenance, datasets, vintages and one comparison) so the shape
# adapter can be exercised up to the DBI boundary. Test-only, synthetic.
artefacts_fixture_profile_artefact <- function(root = artefacts_fixture_root(),
                                               owner = "distribution_dpe",
                                               comparison_detail = "d1",
                                               reference_version = "reference-v1",
                                               label = "DPE distribution",
                                               source_id = "profile_source",
                                               discovery = FALSE,
                                               producer_comparison = FALSE) {
  descriptor <- list(indicator_id = owner, theme_id = "habitat", label = label,
    unit = "kWh", direction = "none", comparison_direction = "high",
    levels = c("commune"), completeness = "dense_complete",
    descriptor_version = paste0(owner, "-descriptor-v1"),
    comparison_detail = comparison_detail,
    comparison_sex = NA_character_,
    denominator_semantics = "count", detail_units_required = FALSE,
    sexes = character(), source = source_id)
  if (isTRUE(discovery)) {
    # The producer's discovery declaration, attached exactly as the splitter does
    # it: the API admits a semantic identity from it (never from a shape table).
    descriptor <- attacher_declaration_ressource(descriptor, owner)
  }
  axes <- data.frame(axis_name = c("detail", "detail"), axis_key = c("d1", "d2"),
    label = c("D1", "D2"), ordinal = c(0L, 1L), unit = c("kWh", "kWh"),
    stringsAsFactors = FALSE)
  communes <- c("c1", "c2", "c3", "c4", "c5")
  facts <- data.frame(territory_id = rep(communes, each = 2L),
    territory_type = rep("commune", length(communes) * 2L),
    detail = rep(c("d1", "d2"), length(communes)),
    sex = rep("", length(communes) * 2L),
    value = as.numeric(seq_len(length(communes) * 2L)),
    status = rep("measured", length(communes) * 2L),
    stringsAsFactors = FALSE)
  provenance <- data.frame(indicator_id = rep(owner, nrow(facts)),
    territory_id = facts$territory_id, detail_key = facts$detail,
    sex_key = facts$sex, source_id = rep(source_id, nrow(facts)),
    vintage_id = rep("v1", nrow(facts)), stringsAsFactors = FALSE)
  datasets <- data.frame(source_id = source_id, name = "Profile source",
    stringsAsFactors = FALSE)
  vintages <- data.frame(source_id = source_id, vintage_id = "v1",
    version = "2020", reference_date = NA_character_,
    publication_date = NA_character_, stringsAsFactors = FALSE)
  faits <- list(facts = facts, axes = axes, datasets = datasets, vintages = vintages,
    eligible_territories = artefacts_fixture_territories())
  cmp_content <- "profile-cmp-v1"
  cmp_facts <- "profile-facts-v1"
  groups <- data.frame(comparison_context = "same_level", group_id = "g1",
    territory_type = "commune", indicator_id = owner, detail_key = "d1",
    sex_key = "", statistic = "median", median = 5, member_count = 5L,
    eligible_count = 5L, missing_count = 0L, lineage_source_count = 1L,
    profile_content_version = cmp_facts,
    reference_content_version = reference_version, stringsAsFactors = FALSE)
  territories <- data.frame(
    comparison_context = rep("same_level", 5L), group_id = rep("g1", 5L),
    territory_type = rep("commune", 5L), indicator_id = rep(owner, 5L),
    detail_key = rep("d1", 5L), sex_key = rep("", 5L),
    territory_id = communes, value = c(1, 3, 5, 7, 9),
    status = rep("measured", 5L),
    rank = c(1L, 2L, 3L, 4L, 5L), tie_count = rep(1L, 5L), rank_size = rep(5L, 5L),
    profile_content_version = rep(cmp_facts, 5L),
    reference_content_version = rep(reference_version, 5L),
    stringsAsFactors = FALSE)
  lineage <- data.frame(comparison_context = "same_level", group_id = "g1",
    territory_type = "commune", facet_id = owner, source_id = source_id,
    vintage_id = "v1", stringsAsFactors = FALSE)
  comparison <- list(content_version = cmp_content,
    profile_content_version = cmp_facts,
    reference_content_version = reference_version,
    groups = groups, territories = territories, lineage = lineage)
  if (isTRUE(producer_comparison)) {
    projection <- list(descriptor = descriptor, facts = faits$facts, axes = axes,
      provenance = provenance, datasets = datasets, vintages = vintages,
      eligible_territories = artefacts_fixture_territories())
    comparison <- comparaison_profil_ressource(projection, owner,
      artefacts_fixture_reference(reference_version))
  }
  contenu <- contenu_artefact(faits, descriptor, provenance, comparison)
  digests <- artefacts_fixture_digests(source_id)
  ecrit <- ecrire_artefact_ressource(owner, "declared_profile", contenu,
    digests_lignage = digests_lignage_ressource(source_id, digests), root = root)
  artefact <- lire_artefact_ressource(owner, ecrit$version, root = root)
  lock <- stats::setNames(list(list(sha256 = paste0("sha256-", source_id),
    acquired_at = "2026-01-01")), source_id)
  list(root = root, ressource = owner, version = ecrit$version,
       artefact = artefact, lock = lock)
}

artefacts_fixture_series_projections <- function() {
  list(prix_m2 = list(
    dataset_id = "prix_m2",
    descriptor = list(dataset_id = "prix_m2", indicator_id = "prix_m2"),
    facts = data.frame(dataset_id = "prix_m2", axis_value = "2020", value = 10,
      stringsAsFactors = FALSE),
    provenance = data.frame(source_id = "series_source", vintage_id = "v1",
      stringsAsFactors = FALSE)))
}

# Fixes the #1329 regression: the collection Cellule converter requires a category descriptor.
artefacts_fixture_collection_projections <- function() {
  list(acv = list(
    descriptor = list(indicator_id = "acv", theme_id = "programmes", kind = "anchored_membership"),
    categories = data.frame(detail_key = "ACV", ordinal = 1L, label = "ACV",
      stringsAsFactors = FALSE),
    facts = data.frame(indicator_id = "acv", territory_id = "c1", territory_type = "commune",
      detail_key = "ACV", convention_valant_ort = FALSE, source_id = "collection_source",
      vintage_id = "v1", stringsAsFactors = FALSE),
    provenance = data.frame(source_id = "collection_source", vintage_id = "v1",
      stringsAsFactors = FALSE)))
}

artefacts_fixture_aedar_projection <- function() {
  list(aedar = list(
    descriptor = list(indicator_id = "aedar", theme_id = "mobilite"),
    facts = data.frame(territory_id = "c1", territory_type = "commune",
      n_addresses = 5, stringsAsFactors = FALSE),
    source = data.frame(source_id = "aedar_source", vintage = "2026-v1",
      stringsAsFactors = FALSE),
    comparison = NULL))
}

artefacts_fixture_all_projections <- function(reference_version = "reference-v1") {
  list(
    scalar = artefacts_fixture_scalar_projections(),
    declared_profile = artefacts_fixture_profile_projections(reference_version),
    owned_series = artefacts_fixture_series_projections(),
    observed_collection = artefacts_fixture_collection_projections(),
    aedar = artefacts_fixture_aedar_projection()
  )
}

artefacts_fixture_digests <- function(ids) {
  records <- lapply(as.character(ids), function(id)
    list(source_id = id, sha256 = paste0("sha256-", id), bytes = 10L))
  stats::setNames(records, as.character(ids))
}

artefacts_fixture_all_digests <- function() {
  artefacts_fixture_digests(c("census_densite", "bpe_offer", "profile_source",
    "series_source", "collection_source", "aedar_source", "unrelated_source"))
}

# Une sortie minimale RÉELLE (artefact scalaire de producteur + référence
# territoriale + digests de run) pour le test de bout en bout de la commande.
artefacts_fixture_sortie_scalaire <- function() {
  sortie <- tempfile("sortie-scalaire-")
  dir.create(sortie, recursive = TRUE)
  payload <- compute_payload_test(load_fixture())
  metadata <- jsonlite::fromJSON(testthat::test_path("..", "..", "inst", "extdata",
    "theme-metadata", "theme_demographie.json"), simplifyVector = FALSE)
  projection <- project_fixture_scalar(payload, metadata, completeness = "dense_complete",
    indicator_id = "densite")
  write_scalar_serving_artifact(projection,
    file.path(sortie, "scalar-serving", "demographie"))
  nanoparquet::write_parquet(as.data.frame(payload$territoires),
    file.path(sortie, "territoires.parquet"))
  source_id <- metadata$indicator_pages$densite$sources[[1L]]
  jsonlite::write_json(list(list(source_id = source_id, sha256 = "sha256-fixture",
    bytes = 10L)), file.path(sortie, "source-digests.json"), auto_unbox = TRUE)
  sortie
}
