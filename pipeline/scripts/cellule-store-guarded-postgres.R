#!/usr/bin/env Rscript
# Guarded publication of ONE scalar Artefact de ressource through the stores
# (#1216, #1241). Not a legacy smoke script: it is a test-only fixture of the
# guarded proof below.
#
# Used by api/tests/integration/test_cellule_store_http.py: the Python guarded
# proof must compare the API answers of the two stores for the SAME artefact, and
# then prove the ROUND TRIP returns byte-identical answers. The publication is
# therefore done by the pipeline's own `apply_publication()`, never by SQL written
# in the test — one step per invocation, so the caller can read the API between
# them:
#   prepare      build the artefact and apply it to its shape's tables (legacy)
#   to-cellules  `apply --to-cellules densite` (the #1216 switch-over)
#   to-legacy    `apply --to-legacy densite` (#1241: the explicit return)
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

  projection <- artefacts_fixture_scalar_indicator("densite", "src_densite",
    c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30))
  projection$descriptors$label <- "Densité de population"
  projection$descriptors$unit <- "hab/km2"
  reference <- artefacts_fixture_reference()
  # The producer comparison is computed from the SHAPE projection; the discovery
  # declaration joins the artefact descriptor afterwards, exactly as the splitter
  # does it (it is not a field of the validated scalar projection).
  comparison <- comparaison_scalaire_ressource(projection, "densite", reference)
  descripteur <- attacher_declaration_ressource(projection$descriptors, "densite")
  contenu <- contenu_artefact(
    faits_forme(REGISTRE_FORMES_RESSOURCE[["scalar"]], projection),
    descripteur, projection$provenance, comparison)
  digests <- artefacts_fixture_digests("src_densite")
  version <- version_artefact(contenu)
  ecrit <- ecrire_artefact_ressource("densite", "scalar", contenu,
    digests_lignage = digests_lignage_ressource("src_densite", digests),
    root = root, cellules = cellules_artefact("densite", "scalar", version, contenu))
  stopifnot(identical(ecrit$version, version))
  # The lineage lock the operator holds for the run: `apply` refuses to publish
  # without the matching digest (ADR-0049 gel de lignage).
  lock <- stats::setNames(list(list(sha256 = paste0("sha256-src_densite"),
                                    acquired_at = "2026-01-01")), "src_densite")

  if (identical(etape, "prepare")) {
    apply_publication("densite", root = root, registre = lock, con = con)
  } else if (identical(etape, "to-cellules")) {
    apply_publication("densite", root = root, registre = lock, con = con,
                      to_cellules = "densite")
  } else {
    apply_publication("densite", root = root, registre = lock, con = con,
                      to_legacy = "densite")
  }
  stored <- DBI::dbGetQuery(con, paste0(
    "SELECT storage,content_version FROM resource_publication ",
    "WHERE resource_id='densite'"))
  stopifnot(identical(stored$content_version[[1L]], version))
  attendu <- switch(etape, prepare = "legacy", `to-cellules` = "cellule",
                    `to-legacy` = "legacy")
  stopifnot(identical(stored$storage[[1L]], attendu))
  cat(version, "\n", sep = "")
}, finally = DBI::dbDisconnect(con))
