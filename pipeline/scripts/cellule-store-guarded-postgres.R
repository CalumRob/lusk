#!/usr/bin/env Rscript
# Guarded publication of ONE scalar Artefact de ressource into BOTH stores (#1216).
# Not a legacy smoke script: it is a test-only fixture of the guarded proof below.
#
# Used by api/tests/integration/test_cellule_store_http.py: the Python guarded
# proof must compare the API answers of the two stores for the SAME artefact, so
# the publication itself is done by the pipeline's own code, never by SQL
# written in the test. The script:
#   1. builds the densite artefact from the package's bounded scalar projection
#      (with the producer's real discovery declaration attached),
#   2. publishes it through the scalar shape adapter (legacy tables),
#   3. publishes the same artefact through the generic Cellule writer, which
#      points the registry at the Cellule store.
# Nothing here connects to the serving database: the caller passes a guarded
# `it_cellule_*` schema of the disposable `lusk_it_contract` database.
pkgload::load_all(".", quiet = TRUE)
source(file.path("tests", "testthat", "helper-artefacts-ressource.R"))
args <- commandArgs(TRUE)
stopifnot(length(args) == 2L,
  grepl("^it_cellule_[a-f0-9]{20}$", args[[1L]]),
  identical(Sys.getenv("LUSK_TEST_DATABASE_PREFIX"), "lusk_it_"),
  startsWith(Sys.getenv("LUSK_TEST_DATABASE_NAME"), "lusk_it_"))
schema <- args[[1L]]
root <- args[[2L]]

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
  artefact <- lire_artefact_ressource("densite", ecrit$version, root = root)
  stopifnot(is.list(artefact$cellules))

  # 1. The legacy tables, through the shape adapter and its registry row.
  remplacer_scalaire(con, "densite", projeter_artefact_scalaire(artefact),
    ecrit$version, reference_content_version = reference$content_version)
  # 2. The same artefact into the Cellule store, through the ONE generic writer;
  #    it switches the registry pointer to that store in the same transaction.
  remplacer_cellules(con, "densite", artefact$cellules, ecrit$version,
    forme = "scalar", reference_content_version = reference$content_version)
  stored <- DBI::dbGetQuery(con,
    "SELECT storage,content_version FROM resource_publication WHERE resource_id='densite'")
  stopifnot(identical(stored$storage[[1L]], "cellule"),
    identical(stored$content_version[[1L]], ecrit$version))
  cat(ecrit$version, "\n", sep = "")
}, finally = DBI::dbDisconnect(con))
