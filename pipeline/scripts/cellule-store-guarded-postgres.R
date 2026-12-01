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
stopifnot(length(args) == 3L,
  grepl("^it_cellule_[a-f0-9]{20}$", args[[1L]]),
  args[[3L]] %in% etapes,
  identical(Sys.getenv("LUSK_TEST_DATABASE_PREFIX"), "lusk_it_"),
  startsWith(Sys.getenv("LUSK_TEST_DATABASE_NAME"), "lusk_it_"))
schema <- args[[1L]]
root <- args[[2L]]
etape <- args[[3L]]
# The resources the switch-over names; the profile follows its dependency.
cellules <- c("densite", "part_passoires")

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
  # The lineage lock the operator holds for the run: `apply` refuses to publish
  # without the matching digest (ADR-0049 gel de lignage).
  lock <- stats::setNames(lapply(c("src_densite", "src_part_passoires", "profile_source"),
    function(id) list(sha256 = paste0("sha256-", id), acquired_at = "2026-01-01")),
    c("src_densite", "src_part_passoires", "profile_source"))
  ressources <- c("densite", "part_passoires", profile$ressource)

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
    profile$version), ressources)
  for (id in ressources) {
    ligne <- match(id, stored$resource_id)
    stopifnot(identical(as.character(stored$content_version[[ligne]]),
      as.character(versions[[id]])),
      identical(stored$storage[[ligne]],
        if (id %in% profile$ressource) "legacy" else attendu))
  }
  cat(as.character(densite$version), "\n", sep = "")
}, finally = DBI::dbDisconnect(con))
