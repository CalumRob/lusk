#!/usr/bin/env Rscript
# Guarded publication of scalar Artefacts de ressource through the stores
# (#1216, #1241, #1222). Not a legacy smoke script: it is a test-only fixture of
# the guarded proof below.
#
# Used by api/tests/integration/test_cellule_store_http.py: the Python guarded
# proof must compare the API answers of the two stores for the SAME artefact, and
# then prove the ROUND TRIP returns byte-identical answers. The publication is
# therefore done by the pipeline's own `apply_publication()`, never by SQL written
# in the test — one step per invocation, so the caller can read the API between
# them:
#   prepare      build the artefacts and apply them to their shapes' tables (legacy)
#   to-cellules  `apply --to-cellules` for the two scalars (#1216 switch-over)
#   to-legacy    `apply --to-legacy` for the same two (#1241: the explicit return)
#
# Three resources, so a store decision is proven across resources and not only in
# isolation (#1222):
#   densite            a scalar nobody else reads;
#   part_passoires     a scalar a declared profile compares through;
#   distribution_dpe   that declared profile (`comparison_scalar`), which stays on
#                      its shape's tables while its dependency moves.
# Nothing here connects to the serving database: the caller passes a guarded
# `it_cellule_*` schema of the disposable `lusk_it_contract` database.
pkgload::load_all(".", quiet = TRUE)
source(file.path("tests", "testthat", "helper-artefacts-ressource.R"))
args <- commandArgs(TRUE)
etapes <- c("prepare", "to-cellules", "to-legacy")
stopifnot(length(args) %in% c(3L, 4L),
  grepl("^it_cellule_[a-f0-9]{20}$", args[[1L]]),
  args[[3L]] %in% etapes,
  identical(Sys.getenv("LUSK_TEST_DATABASE_PREFIX"), "lusk_it_"),
  startsWith(Sys.getenv("LUSK_TEST_DATABASE_NAME"), "lusk_it_"))
schema <- args[[1L]]
root <- args[[2L]]
etape <- args[[3L]]
# Which resources this step moves. The default keeps the scalar-store proof on
# the scalars; the AEDAR proof names `aedar` explicitly. The collection proof
# (#1225) names the two observed collections explicitly. (Migration 050->051
# rehearsal and downgrade proofs are retired; 051/052 are applied live.)
cellules <- if (length(args) == 4L)
  strsplit(args[[4L]], ",", fixed = TRUE)[[1L]] else c("densite", "part_passoires")
stopifnot(length(cellules) > 0L,
  all(cellules %in% c("densite", "part_passoires", "aedar",
    "couverture_programmes", "subventions_par_domaine")))
# The resources the switch-over names; the profile follows its dependency.
# (The step's optional fourth argument narrows this list; see `cellules` above.)

con <- DBI::dbConnect(RPostgres::Postgres(),
  host = Sys.getenv("LUSK_PROFILE_TEST_HOST"),
  port = as.integer(Sys.getenv("LUSK_PROFILE_TEST_PORT")),
  dbname = Sys.getenv("LUSK_PROFILE_TEST_DATABASE"),
  user = Sys.getenv("LUSK_PROFILE_TEST_USER"),
  passfile = normalizePath(Sys.getenv("PGPASSFILE"), winslash = "/", mustWork = TRUE),
  connect_timeout = 10)
tryCatch({
  identity <- DBI::dbGetQuery(con,
    "SELECT current_database() AS database,current_user AS username")
  stopifnot(identical(identity$database[[1L]], Sys.getenv("LUSK_TEST_DATABASE_NAME")),
    identical(identity$username[[1L]], Sys.getenv("LUSK_PROFILE_TEST_USER")))
  DBI::dbExecute(con, paste("SET search_path TO", DBI::dbQuoteIdentifier(con, schema)))

  reference <- artefacts_fixture_reference()
  # ONE scalar artefact, built exactly as the splitter builds it: the package's
  # bounded scalar projection, the producer's own comparison, and the Cellule
  # grain derived by the artefact writer (never by the test).
  scalaire <- function(id, source_id, values, theme, label, unit) {
    projection <- artefacts_fixture_scalar_indicator(id, source_id, values)
    projection$descriptors$theme_id <- theme
    projection$descriptors$label <- label
    projection$descriptors$unit <- unit
    # The producer comparison is computed from the SHAPE projection; the discovery
    # declaration joins the artefact descriptor afterwards, exactly as the splitter
    # does it (it is not a field of the validated scalar projection).
    comparison <- comparaison_scalaire_ressource(projection, id, reference)
    descripteur <- attacher_declaration_ressource(projection$descriptors, id)
    contenu <- contenu_artefact(
      faits_forme(REGISTRE_FORMES_RESSOURCE[["scalar"]], projection),
      descripteur, projection$provenance, comparison)
    digests <- artefacts_fixture_digests(source_id)
    version <- version_artefact(contenu)
    ecrit <- ecrire_artefact_ressource(id, "scalar", contenu,
      digests_lignage = digests_lignage_ressource(source_id, digests),
      root = root, cellules = cellules_artefact(id, "scalar", version, contenu))
    stopifnot(identical(ecrit$version, version))
    list(version = version, faits = version_faits_ressource(
      REGISTRE_FORMES_RESSOURCE[["scalar"]], projection))
  }
  densite <- scalaire("densite", "src_densite",
    c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30), "demographie",
    "Densité de population", "hab/km2")
  # `part_passoires` declares its own comparison facet, as the profile producer
  # requires: the dependency the profile records is a producer declaration.
  part_passoires <- scalaire("part_passoires", "src_part_passoires",
    c(0.9, 0.8, 0.5, 0.4, NA, 0.3, 0.2, 0.1, 0.1, 0.5), "habitat",
    "Part de passoires énergétiques", "kWh")
  # The declared profile is bound at BUILD time to the facts version of the
  # scalar it compares through (`lier_dependance_faits_profil`'s token, #1138).
  profile <- artefacts_fixture_profile_artefact(root = root,
    owner = "distribution_dpe", comparison_scalar = "part_passoires",
    required_scalar_version = part_passoires$faits, discovery = TRUE)
  # --- AEDAR: one small complete artefact (10 reference territories x the 235
  # TYPEQU registry), built exactly as the producer's canonical shapes. Its
  # packed axis (312) and its 40 summary readings are what the guarded proof
  # compares between the legacy tables and the Bloc store. Opt-in: only a step
  # that names `aedar` builds it, so the historical 3-argument callers are
  # unchanged.
  construire_aedar <- "aedar" %in% cellules
  aedar <- if (!construire_aedar) NULL else (function() {
    axe <- read_aedar_typequ_registry()
    metadata <- make_aedar_test_typequ_metadata()
    source <- utils::modifyList(aedar_littoral_test_source(),
      list(source_id = "aedar_fixture",
           name = "Accès aux équipements — fixture"))
    reference <- artefacts_fixture_reference()
    niveaux <- list(
      commune = function(ids) data.frame(code_insee = ids$territory_id,
        code_departement = "22", nom_commune = paste0("Commune ", ids$territory_id),
        code_region = "53", epci_code = ids$epci_id, stringsAsFactors = FALSE),
      epci = function(ids) data.frame(epci_code = ids$territory_id,
        code_region = "53", nom_epci = paste0("EPCI ", ids$territory_id),
        stringsAsFactors = FALSE),
      departement = function(ids) data.frame(code_departement = ids$territory_id,
        code_region = "53", nom_departement = paste0("Département ", ids$territory_id),
        stringsAsFactors = FALSE),
      region = function(ids) data.frame(code_region = ids$territory_id,
        nom_region = paste0("Région ", ids$territory_id), stringsAsFactors = FALSE))
    required <- unique(c("territory_type", "territory_id",
      unlist(AEDAR_AGGREGATE_LEVEL_COLUMNS), AEDAR_AGGREGATE_MEASURES))
    faits <- do.call(rbind, lapply(AEDAR_AGGREGATE_LEVELS, function(niveau) {
      ids <- reference$rows[reference$rows$territory_type == niveau, , drop = FALSE]
      grille <- expand.grid(territory_id = ids$territory_id, TYPEQU = axe$TYPEQU,
                            stringsAsFactors = FALSE)
      identite <- niveaux[[niveau]](ids)
      x <- as.data.frame(stats::setNames(
        replicate(length(required), rep(NA, nrow(grille)), simplify = FALSE),
        required), stringsAsFactors = FALSE)
      x$territory_type <- niveau
      x$territory_id <- grille$territory_id
      x$TYPEQU <- grille$TYPEQU
      for (colonne in names(identite)) {
        index <- match(grille$territory_id, ids$territory_id)
        x[[colonne]] <- identite[[colonne]][index]
      }
      x$LIB_TYPEQU <- axe$LIB_TYPEQU[match(grille$TYPEQU, axe$TYPEQU)]
      x$n_addresses <- 5L
      x$n_observed <- 4L
      x$coverage_status <- "covered"
      for (i in seq_along(AEDAR_AGGREGATE_MEASURES))
        x[[AEDAR_AGGREGATE_MEASURES[[i]]]] <-
          ((seq_len(nrow(x)) + i) %% 7 + 1) / 10
      x[required]
    }))
    bindings <- aedar_aggregate_reading_bindings()
    typequ <- axe$TYPEQU[[1L]]
    groupes <- do.call(rbind, lapply(list(
      c("density_class", "A"), c("density_class", "B"),
      c("littoral", "C"), c("littoral", "NC")), function(groupe)
      data.frame(comparison_context = groupe[[1L]], group_id = groupe[[2L]],
        territory_type = "commune", typequ = typequ,
        measure = AEDAR_AGGREGATE_MEASURES, statistic = "pooled", value = 0.5,
        n_addresses = 1000, n_observed = 200, coverage_status = "covered",
        stringsAsFactors = FALSE)))
    resume <- function(groupes_reference) do.call(rbind, lapply(groupes_reference,
      function(groupe) data.frame(group_id = groupe, measure = bindings$measure,
        value = 1, status = "available", n_typequ = 235L, n_addresses = 100L,
        n_observed = 200L, coverage_status = "covered",
        source_id = source$source_id, vintage = source$vintage,
        source_url = source$url, licence = source$licence,
        attribution = source$attribution, reference_date = source$reference_date,
        publication_date = source$publication_date, stringsAsFactors = FALSE)))
    comparaison <- list(content_version = paste(rep("c", 64L), collapse = ""),
      aedar_content_version = paste(rep("a", 64L), collapse = ""),
      reference_content_version = "reference-v1",
      input_content_version = paste(rep("b", 64L), collapse = ""),
      input_identity = "{}",
      source_snapshot_id = "2026-v1", publication_mode = "reference_only",
      group_row_count = nrow(groupes), territory_row_count = 0L,
      groups = groupes, density_rows = resume(c("A", "B")),
      littoral_rows = resume(c("C", "NC")),
      density_class_summaries = list(row_count = 80L, class_count = 2L,
        measure_count = 40L, typequ_count = 235L),
      littoral_summaries = list(row_count = 80L, status_count = 2L,
        measure_count = 40L, typequ_count = 235L))
    descripteur <- attacher_declaration_ressource(list(indicator_id = "aedar",
      semantic_resources = c("aedar_territorial_aggregate",
                             "aedar_territory_summary"),
      source_id = source$source_id, vintage = source$vintage), "aedar",
      forme = "aedar")
    contenu <- contenu_artefact(
      list(facts = faits, typequ_metadata = metadata,
           measures = AEDAR_AGGREGATE_MEASURES),
      descripteur, source, comparaison)
    version <- version_artefact(contenu)
    digests <- artefacts_fixture_digests("aedar_fixture")
    ecrit <- ecrire_artefact_ressource("aedar", "aedar", contenu,
      digests_lignage = digests_lignage_ressource("aedar_fixture", digests),
      root = root,
      cellules = cellules_artefact("aedar", "aedar", version, contenu))
    stopifnot(identical(ecrit$version, version))
    list(version = version)
  })()
  # --- Observed collections (#1225): built through the real publisher path
  # (registry projector + comparaison_collection_ressource + ecrire_artefact_ressource
  # + apply_publication), never hand-rolled SQL. Territories match
  # artefacts_fixture_reference() so the comparison/reference are valid.
  construire_collections <- any(c("couverture_programmes", "subventions_par_domaine") %in% cellules)
  collections <- if (!construire_collections) list() else (function() {
    source(file.path("tests", "testthat", "helper-programmes-scdl.R"))
    metadata <- lire_theme_metadata("programmes")
    vintages <- vintages_depuis_manifest(MANIFEST_PROGRAMMES_COMPLET)
    stamp <- function(id) vintages[vintages$id == id, , drop = FALSE]
    grant <- stamp("subventions_scdl")
    labels <- unlist(metadata$indicator_pages$subventions_par_domaine$list$categories)[1:2]
    # The published fixed comparison reads ONE facet (comparison detail x period).
    # Two communes carry a value there, so the fixed comparison is genuinely
    # comparable (eligible > 0, a median, ranks): a parity proof over an empty
    # facet could not tell a Cellule answer from a stale legacy one.
    facette <- metadata$indicator_pages$subventions_par_domaine$comparison
    stopifnot(!(facette$detail %in% labels))
    grants <- data.frame(territoire = c("c1", "c1", "c1", "c2"), type = "commune",
      annee = as.integer(metadata$indicator_pages$subventions_annuelles$comparison$dimension),
      programme_libl = c(labels, facette$detail, facette$detail),
      montant = c(100, 200, 300, 500), vintage_source = grant$source,
      vintage_version = grant$version, vintage_date_reference = grant$date_reference,
      vintage_date_publication = grant$date_publication)
    stopifnot(identical(as.character(unique(grants$annee)), as.character(facette$dimension)))
    acv <- stamp("acv"); ort <- stamp("ort"); crte <- stamp("crte")
    ort$version <- format(as.Date("2025-11-10"), "%Y-%m")
    vintages$version[vintages$id == "ort"] <- ort$version
    # Include both relations for the anchor-set parity proof (#1225):
    # - e1 (EPCI) holds CRTE (epci-anchored contract) -> read from commune c1 as covering_parent.
    # - c1/c2 (communes) hold ACV/ORT -> read from e1 and d1 as member_anchor.
    members <- data.frame(territoire = c("c1", "c2", "e1"),
      type = c("commune", "commune", "epci"),
      sigle = c("ACV", "ORT", "CRTE"),
      convention_valant_ort = c(TRUE, FALSE, FALSE),
      vintage_source = c(acv$source, ort$source, crte$source),
      vintage_version = c(acv$version, ort$version, crte$version),
      vintage_date_reference = c(as.character(acv$date_reference), "2025-11-10",
                                 as.character(crte$date_reference)),
      vintage_date_publication = c(as.character(acv$date_publication), NA_character_,
                                   as.character(crte$date_publication)))
    canonical <- list(programmes = list(membres = members, subventions = grants),
      vintages = vintages, territoires = data.frame(territoire = c("c1","c2"),
        type = "commune", epci = "e1", stringsAsFactors = FALSE))
    fixture <- list(metadata = metadata, canonical = canonical)
    registry <- register_programme_observed_collections(fixture$metadata)
    ref <- artefacts_fixture_reference()
    ids <- intersect(c("couverture_programmes", "subventions_par_domaine"), cellules)
    out <- list()
    for (id in ids) {
      proj <- registry[[id]]$project(fixture$canonical)
      comparison <- comparaison_collection_ressource(proj, id, ref)
      descripteur <- attacher_declaration_ressource(proj$descriptor, id,
        forme = "observed_collection")
      contenu <- contenu_artefact(
        faits_forme(REGISTRE_FORMES_RESSOURCE[["observed_collection"]], proj),
        descripteur, proj$provenance, comparison)
      version <- version_artefact(contenu)
      digests <- artefacts_fixture_digests(paste0("src_", id))
      ecrit <- ecrire_artefact_ressource(id, "observed_collection", contenu,
        digests_lignage = digests_lignage_ressource(paste0("src_", id), digests),
        root = root,
        cellules = cellules_artefact(id, "observed_collection", version, contenu))
      stopifnot(identical(ecrit$version, version))
      out[[id]] <- list(version = version)
    }
    out
  })()

  # The lineage lock the operator holds for the run: `apply` refuses to publish
  # without the matching digest (ADR-0049 gel de lignage).
  lock_ids <- c("src_densite", "src_part_passoires", "profile_source", "aedar_fixture")
  if (construire_collections) lock_ids <- c(lock_ids, paste0("src_", names(collections)))
  lock <- stats::setNames(lapply(
    lock_ids,
    function(id) list(sha256 = paste0("sha256-", id), acquired_at = "2026-01-01")),
    lock_ids)
  ressources <- c("densite", "part_passoires", profile$ressource)
  if (construire_aedar) ressources <- c(ressources, "aedar")
  if (construire_collections) ressources <- c(ressources, names(collections))

  if (identical(etape, "prepare")) {
    apply_publication(ressources, root = root, registre = lock, con = con)
  } else if (identical(etape, "to-cellules")) {
    apply_publication(ressources, root = root, registre = lock, con = con,
                      to_cellules = cellules)
  } else {
    apply_publication(ressources, root = root, registre = lock, con = con,
                      to_legacy = cellules)
  }
  stored <- DBI::dbGetQuery(con, paste0(
    "SELECT resource_id,storage,content_version FROM resource_publication"))
  stopifnot(setequal(sort(stored$resource_id), sort(ressources)))
  attendu <- switch(etape, prepare = "legacy", `to-cellules` = "cellule",
                    `to-legacy` = "legacy")
  versions <- stats::setNames(list(densite$version, part_passoires$version,
    profile$version), c("densite", "part_passoires", profile$ressource))
  if (construire_aedar) versions <- c(versions, list(aedar = aedar$version))
  if (construire_collections) {
    for (id in names(collections)) versions[[id]] <- collections[[id]]$version
  }
  for (id in ressources) {
    ligne <- match(id, stored$resource_id)
    expected <- if (id %in% profile$ressource || !(id %in% cellules)) "legacy" else attendu
    stopifnot(identical(as.character(stored$content_version[[ligne]]),
      as.character(versions[[id]])),
      identical(stored$storage[[ligne]], expected))
  }
  cat(as.character(densite$version), "\n", sep = "")
}, finally = DBI::dbDisconnect(con))
