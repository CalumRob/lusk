# TEST ONLY — bounded synthetic projections for the three #1139 shape adapters.
# They follow the producers' own contracts (validate_*), never a second copy of
# production SQL. Nothing here is called by production code.

# Lignes de référence telles qu'`apply` les lit une fois et les transmet aux
# adaptateurs (lire_reference_live_apply).
adaptateur_reference_rows <- function() {
  reference <- artefacts_fixture_reference()$rows
  cbind(reference,
    littoral_code = rep(NA_character_, nrow(reference)),
    littoral_classement_source = rep(NA_character_, nrow(reference)),
    stringsAsFactors = FALSE)
}

# MÊME référence que celle publiée par le proof (artefacts_fixture_reference) :
# la couverture dense territory × TYPEQU de l'agrégat AEDAR doit correspondre
# exactement aux lignes live que `apply` transmet au validateur.
adaptateur_aedar_reference_rows <- function(with_littoral = FALSE) {
  reference <- artefacts_fixture_reference()$rows
  reference$littoral_classement_source <- rep(NA_character_, nrow(reference))
  if (with_littoral) {
    reference$littoral_code <- ifelse(reference$territory_type == "commune",
      rep(c("C", "NC"), length.out = nrow(reference)), NA_character_)
    reference$littoral_classement_source <- ifelse(reference$territory_type == "commune",
      "fixture", NA_character_)
  } else reference$littoral_code <- rep(NA_character_, nrow(reference))
  reference
}

adaptateur_revision <- function(source_id = "ocsge", vintage_id = "v1") {
  fields <- list(source_id, vintage_id, "OCS GE", "ocsge_dataset", "v1",
                 "2020-01-01", "2021-01-01")
  hash <- series_revision_hash(fields[[1L]], fields[[2L]], fields[[3L]],
    fields[[4L]], fields[[5L]], fields[[6L]], fields[[7L]])
  data.frame(provenance_revision_id = paste0(source_id, "-", vintage_id, "-",
               substr(hash, 1L, 16L)),
    source_id = source_id, vintage_id = vintage_id, source_name = fields[[3L]],
    dataset_name = fields[[4L]], source_version = fields[[5L]],
    reference_date = as.Date(fields[[6L]]), publication_date = as.Date(fields[[7L]]),
    revision_hash = hash, stringsAsFactors = FALSE)
}

# A valid owned-series projection for the OCS-GE `artif_par_habitant` dataset.
# axis_kind = state_role keeps both M2/M3 roles without requiring the full
# declared-detail metadata bundle; the adapter contract is identical.
adaptateur_series_projection <- function(dataset_id = "artif_par_habitant",
                                         value = 10) {
  revision <- adaptateur_revision()
  territories <- artefacts_fixture_territories()
  territories <- territories[territories$territory_type == "commune", , drop = FALSE]
  axes <- c("M2", "M3")
  points <- do.call(rbind, lapply(axes, function(axis) data.frame(
    dataset_id = dataset_id, indicator_id = dataset_id,
    territory_id = territories$territory_id, territory_type = "commune",
    axis_value = axis, observation_period = "2019-2020",
    value = value + if (identical(axis, "M3")) 1 else 0,
    status = "measured", stringsAsFactors = FALSE)))
  projection <- list(dataset_id = dataset_id,
    descriptor = list(dataset_id = dataset_id, indicator_id = dataset_id,
      axis_kind = "state_role", axis_values = axes, completeness = "may_be_missing",
      comparison_point = NULL, label = "Artificialisation", unit = "m2/hab",
      direction = "none", allowed_levels = c("commune", "epci"),
      descriptor_version = "artif-par-habitant-v1", theme_id = "milieux"),
    points = points, provenance = revision,
    point_provenance = unique(data.frame(dataset_id = dataset_id,
      indicator_id = dataset_id, territory_id = points$territory_id,
      axis_value = points$axis_value,
      provenance_revision_id = revision$provenance_revision_id[[1L]],
      stringsAsFactors = FALSE)))
  validate_owned_series_projection(projection)
  projection
}

adaptateur_series_artefact <- function(root, dataset_id = "artif_par_habitant",
                                       value = 10, reference_version = "reference-v1") {
  projection <- adaptateur_series_projection(dataset_id, value)
  projection$descriptor$direction <- "high"
  projection$descriptor$comparison_point <- "M3"
  projection$descriptor$comparison_statistic <- "median"
  projection$descriptor$comparison_levels <- "commune"
  projection$descriptor$comparison_axis_values <- c("M2", "M3")
  reference <- artefacts_fixture_reference(reference_version)
  contenu <- contenu_artefact(
    faits_forme(REGISTRE_FORMES_RESSOURCE[["owned_series"]], projection),
    projection$descriptor, projection$provenance,
    comparaison_series_ressource(projection, dataset_id, reference))
  ecrit <- ecrire_artefact_ressource(dataset_id, "owned_series", contenu,
    digests_lignage = digests_lignage_ressource("ocsge", artefacts_fixture_digests("ocsge")),
    root = root)
  lire_artefact_ressource(dataset_id, ecrit$version, root = root)
}

# A valid period_detail observed-collection projection (acv-like).
adaptateur_collection_projection <- function(indicator = "acv", value = 5) {
  territories <- artefacts_fixture_territories()
  territories <- territories[territories$territory_type == "commune", , drop = FALSE]
  descriptor <- list(indicator_id = indicator, theme_id = "programmes",
    kind = "period_detail", label = "ACV", unit = "count",
    allowed_levels = c("commune", "epci"), comparison_detail = "acv_2023",
    comparison_period = "2023", direction = "high",
    descriptor_version = paste0(indicator, "-v1"))
  categories <- data.frame(indicator_id = indicator, detail_key = c("acv_2022", "acv_2023"),
    label = c("2022", "2023"), ordinal = c(0L, 1L), source_id = "programme_source",
    stringsAsFactors = FALSE)
  facts <- data.frame(indicator_id = indicator, territory_id = territories$territory_id,
    territory_type = "commune", detail_key = "acv_2023", observation_period = "2023",
    value = value, source_id = "programme_source", vintage_id = "v1", stringsAsFactors = FALSE)
  datasets <- data.frame(source_id = "programme_source", name = "Programmes", stringsAsFactors = FALSE)
  vintages <- data.frame(source_id = "programme_source", vintage_id = "v1", version = "v1",
    reference_date = as.Date("2023-01-01"), publication_date = as.Date("2024-01-01"),
    stringsAsFactors = FALSE)
  structure(list(descriptor = descriptor, categories = categories, facts = facts,
    datasets = datasets, vintages = vintages,
    provenance = data.frame(source_id = character(), vintage_id = character(),
      stringsAsFactors = FALSE)), class = "collection-projection")
}

# --- AEDAR -------------------------------------------------------------------
adaptateur_aedar_typequ_fixture <- function() {
  readr::read_csv(testthat::test_path("fixtures", "aedar-region-2026v1-typequ.csv"),
    col_types = readr::cols(.default = readr::col_character()), trim_ws = FALSE,
    show_col_types = FALSE)
}

adaptateur_aedar_metadata <- function() {
  axis <- read_aedar_typequ_registry()
  i <- seq_len(nrow(axis))
  domain <- ((i - 1L) %% 27L) %% 7L + 1L
  data.frame(TYPEQU = axis$TYPEQU, LIB_TYPEQU = axis$LIB_TYPEQU,
    description = paste("Description", i), domain_code = paste0("D", domain),
    domain_label = paste("Domain", domain),
    subdomain_code = paste0("S", ((i - 1L) %% 27L) + 1L),
    subdomain_label = paste("Subdomain", ((i - 1L) %% 27L) + 1L),
    GAMME = c("Proximité", "Hors Gamme", rep(NA_character_, length(i) - 2L)),
    gamme_status = c("classified", "hors_gamme", rep("absent", length(i) - 2L)),
    source_order = i, stringsAsFactors = FALSE)
}

adaptateur_aedar_projection <- function() {
  axis <- adaptateur_aedar_typequ_fixture()
  reference <- artefacts_fixture_reference()$rows
  ids <- stats::setNames(lapply(AEDAR_AGGREGATE_LEVELS, function(level) {
    unique(as.character(reference$territory_id[reference$territory_type == level]))
  }), AEDAR_AGGREGATE_LEVELS)
  inputs <- stats::setNames(lapply(AEDAR_AGGREGATE_LEVELS, function(level) {
    unlist(lapply(ids[[level]], function(id) {
      x <- as.data.frame(matrix(0, nrow = nrow(axis), ncol = length(AEDAR_AGGREGATE_MEASURES),
        dimnames = list(NULL, AEDAR_AGGREGATE_MEASURES)))
      x$code_insee <- id; x$epci_code <- id
      x$code_departement <- id; x$code_region <- id
      x$nom_commune <- id; x$nom_epci <- id
      x$nom_departement <- id; x$nom_region <- id
      x$TYPEQU <- axis$TYPEQU; x$LIB_TYPEQU <- axis$LIB_TYPEQU
      x$n_addresses <- 2L; x$n_observed <- 1L; x$coverage_status <- "covered"
      x$count_5_walk_share <- NA_real_
      x <- x[, c(AEDAR_AGGREGATE_LEVEL_COLUMNS[[level]], AEDAR_AGGREGATE_MEASURES), drop = FALSE]
      rownames(x) <- NULL
      list(x)
    }), recursive = FALSE)
  }), AEDAR_AGGREGATE_LEVELS)
  inputs <- lapply(inputs, function(parts) {
    out <- do.call(rbind, parts); rownames(out) <- NULL; out
  })
  project_aedar_aggregates(inputs, adaptateur_aedar_metadata())
}

# Materialized density aggregate for a REAL canonical comparison manifest
# (including its tempfile generation paths), following the producer's contract.
adaptateur_aedar_density_source <- function() {
  axis <- read_aedar_typequ_registry()
  reference <- artefacts_fixture_reference()$rows
  communes <- reference[reference$territory_type == "commune", , drop = FALSE]
  codes <- unique(as.character(communes$density_class_code))
  ref <- list(crosswalk = data.frame(code_insee = communes$territory_id,
    density_class_code = communes$density_class_code,
    density_class_label = communes$density_class_code,
    stringsAsFactors = FALSE),
    identity = MANIFEST_CLASSES_DENSITE[["id"]][[1L]],
    sha256 = MANIFEST_CLASSES_DENSITE[["sha256"]][[1L]],
    vintage = MANIFEST_CLASSES_DENSITE[["vintage"]][[1L]])
  grid <- expand.grid(density_class_code = codes, TYPEQU = axis$TYPEQU, stringsAsFactors = FALSE)
  density <- data.frame(territory_type = "density_class",
    territory_id = grid$density_class_code, density_class_code = grid$density_class_code,
    density_class_label = ref$crosswalk$density_class_label[
      match(grid$density_class_code, ref$crosswalk$density_class_code)],
    TYPEQU = grid$TYPEQU, LIB_TYPEQU = axis$LIB_TYPEQU[match(grid$TYPEQU, axis$TYPEQU)],
    n_addresses = 1L, n_observed = 1L, coverage_status = "covered",
    source_snapshot_id = AEDAR_AGGREGATE_VINTAGE,
    density_reference_identity = ref$identity,
    density_reference_sha256 = ref$sha256,
    density_reference_vintage = ref$vintage,
    input_content_version = "", input_identity = "",
    content_version = paste(rep("b", 64), collapse = ""), stringsAsFactors = FALSE)
  for (measure in AEDAR_AGGREGATE_MEASURES) density[[measure]] <- 1
  hashes <- c(stats::setNames(rep(paste(rep("1", 64), collapse = ""),
    length(AEDAR_ADDRESS_SOURCE_MODES)), paste0("mode:", AEDAR_ADDRESS_SOURCE_MODES)),
    address_origins = paste(rep("2", 64), collapse = ""), density_reference = ref$sha256)
  density$input_identity <- as.character(jsonlite::toJSON(as.list(hashes), auto_unbox = TRUE))
  density$input_content_version <- paste(as.character(openssl::sha256(
    charToRaw(density$input_identity[[1L]]))), collapse = "")
  colonnes <- c("territory_type", "territory_id", "density_class_code",
    "density_class_label", "TYPEQU", "LIB_TYPEQU", "n_addresses", "n_observed",
    "coverage_status", AEDAR_AGGREGATE_MEASURES, "source_snapshot_id",
    "density_reference_identity", "density_reference_sha256",
    "density_reference_vintage", "input_content_version", "input_identity")
  density$content_version <- paste(as.character(openssl::sha256(
    serialize(density[colonnes], NULL))), collapse = "")
  list(facts = density, density_reference = ref, input_hashes = hashes,
    crosswalk = ref$crosswalk,
    input_content_version = density$input_content_version[[1L]],
    content_version = density$content_version[[1L]],
    artifact_sha256 = paste(rep("c", 64), collapse = ""),
    source_snapshot_id = AEDAR_AGGREGATE_VINTAGE)
}

# An artefact-bound comparison structure. Built in memory from the aggregate
# projection and a versioned territory reference — never from a live DB read.
adaptateur_aedar_comparaison <- function(projection, with_littoral = FALSE,
                                          reference_version = "reference-v1") {
  # La référence porte exactement les identités de la projection agrégate
  # (commune / epci / departement / region), comme le producteur l'exige.
  reference <- adaptateur_aedar_reference_rows(with_littoral)
  axes <- read_aedar_typequ_registry()$TYPEQU
  littoral_facts <- if (with_littoral) {
    statuts <- unique(as.character(reference$littoral_code[
      reference$territory_type == "commune"]))
    statuts <- statuts[!is.na(statuts) & nzchar(statuts)]
    grouped <- do.call(rbind, lapply(statuts, function(statut) {
      g <- data.frame(territory_id = statut, TYPEQU = axes, n_addresses = 2,
        n_observed = 1, coverage_status = "covered", stringsAsFactors = FALSE)
      for (measure in AEDAR_AGGREGATE_MEASURES) g[[measure]] <- 1
      g
    }))
    grouped
  } else NULL
  x <- project_aedar_fixed_comparisons(projection$facts, reference,
    aedar_aggregate_content_version(projection), reference_version,
    density_group_facts = NULL, input_hashes = c(artefact = "aedar-fixture"),
    littoral_group_facts = littoral_facts)
  # Le contrat DB ne porte que les colonnes de grain (les jetons de version
  # vivent dans les colonnes dédiées de la table de publication).
  x$groups <- as.data.frame(x$groups[, AEDAR_COMPARISON_GROUP_COLUMNS, drop = FALSE],
    stringsAsFactors = FALSE)
  names(x$groups)[names(x$groups) == "TYPEQU"] <- "typequ"
  rownames(x$groups) <- NULL
  mesures <- aedar_aggregate_reading_bindings()$measure
 groupes_du_contexte <- function(context)
    unique(x$groups$group_id[x$groups$comparison_context == context])
  classes <- groupes_du_contexte("density_class")
  summariser <- function(ids) {
    do.call(rbind, lapply(ids, function(id) do.call(rbind, lapply(mesures,
      function(mesure) data.frame(group_id = id, measure = mesure, value = NA_real_,
        status = "unavailable", n_typequ = NA_integer_, n_addresses = NA_integer_,
        n_observed = NA_integer_, coverage_status = "unavailable",
        source_id = projection$source$source_id, vintage = projection$source$vintage,
        source_url = projection$source$url, licence = projection$source$licence,
        attribution = projection$source$attribution,
        reference_date = as.Date(projection$source$reference_date),
        publication_date = as.Date(projection$source$publication_date),
        stringsAsFactors = FALSE)))))
  }
  density <- summariser(classes)
  littoral <- if (with_littoral) summariser(groupes_du_contexte("littoral")) else NULL
  x$density_rows <- density
  x$littoral_rows <- littoral
  x$density_class_summaries <- list(class_count = length(classes),
    measure_count = length(mesures), typequ_count = length(read_aedar_typequ_registry()$TYPEQU),
    row_count = nrow(density))
  # One summary row per (littoral status, measure): the marker's measure_count
  # is the number of measures, not 1, or the deferred DB trigger's
  # row_count = status_count * measure_count contract fails at commit.
  x$littoral_summaries <- list(status_count = if (with_littoral) length(groupes_du_contexte("littoral")) else 0L,
    measure_count = if (with_littoral) length(mesures) else 0L,
    row_count = if (with_littoral) nrow(littoral) else 0L)
  x$publication_mode <- "reference_only"
  x$source_snapshot_id <- AEDAR_AGGREGATE_VINTAGE
  x$group_row_count <- nrow(x$groups)
  x$territory_row_count <- 0L
  x
}

adaptateur_aedar_manifest_evidence <- function(reference_version = "reference-v1") {
  noms <- c(paste0("mode:", AEDAR_ADDRESS_SOURCE_MODES), "address_origins",
    "density_reference", "density_artifact", "density_aggregate_content_version",
    "density_reference_identity", "density_reference_sha256",
    "density_reference_vintage")
  hashes <- stats::setNames(rep(paste(rep("a", 64), collapse = ""), length(noms)), noms)
  hashes[["density_reference_identity"]] <- MANIFEST_CLASSES_DENSITE$id[[1L]]
  hashes[["density_reference_sha256"]] <- MANIFEST_CLASSES_DENSITE$sha256[[1L]]
  hashes[["density_reference_vintage"]] <- MANIFEST_CLASSES_DENSITE$vintage[[1L]]
  identity <- as.character(jsonlite::toJSON(as.list(hashes), auto_unbox = TRUE))
  list(input_identity = identity,
    input_content_version = paste(as.character(openssl::sha256(charToRaw(identity))),
      collapse = ""), reference_content_version = reference_version,
    littoral_summaries = list(row_count = 0L))
}

adaptateur_aedar_artefact <- function(root, with_littoral = FALSE) {
  projection <- adaptateur_aedar_projection()
  comparaison <- adaptateur_aedar_comparaison(projection, with_littoral)
  faits <- faits_forme(REGISTRE_FORMES_RESSOURCE[["aedar"]], projection)
  contenu <- contenu_artefact(faits, projection$descriptor,
    projection$source, comparaison)
  ecrit <- ecrire_artefact_ressource("aedar", "aedar", contenu,
    digests_lignage = digests_lignage_ressource("aedar_bretagne",
      evidence = list(aedar_manifest = adaptateur_aedar_manifest_evidence(
        comparaison$reference_content_version))), root = root)
  lire_artefact_ressource("aedar", ecrit$version, root = root)
}

adaptateur_collection_artefact <- function(root, indicator = "acv", value = 5) {
  projection <- adaptateur_collection_projection(indicator, value)
  contenu <- contenu_artefact(
    faits_forme(REGISTRE_FORMES_RESSOURCE[["observed_collection"]], projection),
    projection$descriptor, projection$provenance,
    comparaison_collection_ressource(projection, indicator, artefacts_fixture_reference()))
  ecrit <- ecrire_artefact_ressource(indicator, "observed_collection", contenu,
    digests_lignage = digests_lignage_ressource("programme_source",
      artefacts_fixture_digests("programme_source")), root = root)
  lire_artefact_ressource(indicator, ecrit$version, root = root)
}
