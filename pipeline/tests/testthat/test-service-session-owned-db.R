# Operator-entry-point proofs (#1193). The old guarded adopt/apply tests inject
# a connection already inside .adopt_db_begin_rollback()'s REPEATABLE READ
# transaction; that harness also suppresses later SET TRANSACTION statements
# (helper-adopt-db-fixture.R:375-385). They therefore cannot observe a first
# snapshot-taking query on a freshly owned session. These tests omit `con` and
# let avec_session_service_publication() open it from the guarded configuration.
#
# The pre-049 adopt-session proof is retired (#1219): 049 is applied live and
# 052 adds provenance columns a pre-049 schema cannot hold. Current post-049
# adoption behaviour is covered by test-adoption-post-049.R. The apply and
# listing session proofs below are current behaviour and stay.

.guarded_owned_session_fixture <- function() {
  owner <- .adopt_db_connect()
  prefix <- "it_owned_apply_"
  build <- function(con, schema) {
    base <- artefacts_fixture_reference()$rows
    rows <- data.frame(territory_id = base$territory_id,
      territory_type = base$territory_type, name = base$territory_id,
      department_id = rep(NA_character_, nrow(base)), epci_id = base$epci_id,
      density_class_code = base$density_class_code,
      density_class_label = base$density_class_code,
      littoral_code = rep(NA_character_, nrow(base)),
      littoral_classement_source = rep(NA_character_, nrow(base)),
      stringsAsFactors = FALSE)
    projection <- list(rows = rows,
      content_version = artefacts_fixture_reference()$content_version)
    publish_territory_reference_projection(projection,
      territory_reference_postgres_adapter(con))
    root <- artefacts_fixture_root()
    values <- c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30)
    scalar <- artefacts_fixture_scalar_indicator("a", "src_a", values)
    comparison <- comparaison_scalaire_ressource(scalar, "a",
      artefacts_fixture_reference())
    handler <- REGISTRE_FORMES_RESSOURCE[["scalar"]]
    digests <- artefacts_fixture_digests("src_a")
    written <- ecrire_artefact_ressource("a", "scalar", contenu_artefact(
      faits_forme(handler, scalar), scalar$descriptors, scalar$provenance, comparison),
      digests_lignage = digests_lignage_ressource("src_a", digests), root = root)
    lock <- stats::setNames(list(list(sha256 = paste0("sha256-src_a"),
      acquired_at = "2026-01-01")), "src_a")
    list(root = root, artefact = list(version = written$version, lock = lock),
      digest = list(.adopt_db_digest(con), .adopt_db_registry_digest(con)))
  }
  built <- .guarded_schema_build(owner, prefix, function(schema) {
    value <- build(owner, schema)
    list(root = value$root, value = value)
  }, template = TRUE)
  list(owner = owner, schema = built$schema,
    root = built$value$root, value = built$value$value)
}

.guarded_owned_session_cleanup <- function(fixture, envir) {
  withr::defer({
    unlink(fixture$root, recursive = TRUE)
    try(DBI::dbExecute(fixture$owner, paste0('DROP SCHEMA IF EXISTS "',
      fixture$schema, '" CASCADE')), silent = TRUE)
    try(DBI::dbDisconnect(fixture$owner), silent = TRUE)
  }, envir = envir)
  invisible(fixture)
}

.guarded_owned_session_config <- function(schema, envir) {
  # Set the environment in the CALLING test, not this helper's transient frame:
  # production functions run later in that test and must see the guarded DSNs.
  .service_session_config_at(envir)
  .service_session_schema_at(schema, envir)
  invisible(NULL)
}

test_that("guarded: real apply CLI owns a fresh session and reaches its writer", {
  fixture <- .guarded_owned_session_fixture()
  .guarded_owned_session_cleanup(fixture, parent.frame())
  .guarded_owned_session_config(fixture$schema, parent.frame())
  # Real operator command, real owned connection and real serving writers. It
  # publishes the matching fixture artefact in ONE transaction; the registry,
  # receipt and serving-row assertions prove the write path was reached.
  result <- executer_commande_publication(c("apply", "a"),
    root = fixture$value$root, registre = fixture$value$artefact$lock,
    out = nullfile())
  expect_identical(result$applied, "a")
  expect_length(result$receipts, 1L)
  expect_equal(nrow(DBI::dbGetQuery(fixture$owner,
    "SELECT * FROM scalar_observation WHERE indicator_id='a'")), 10L)
  expect_equal(nrow(DBI::dbGetQuery(fixture$owner,
    "SELECT * FROM resource_publication WHERE resource_id='a' AND NOT retired")), 1L)
  expect_equal(nrow(DBI::dbGetQuery(fixture$owner,
    "SELECT * FROM resource_publication_event WHERE resource_id='a' AND operation='apply'")), 1L)
})

test_that("guarded: real listing CLI owns a read-only session", {
  fixture <- .guarded_owned_session_fixture()
  .guarded_owned_session_cleanup(fixture, parent.frame())
  # Register one row on the owner connection, then have a DIFFERENT, owned
  # service session read it. No transaction or connection is injected.
  ecrire_registre_ressource(fixture$owner, "a", "scalar", "fixture-version",
    reference_content_version = artefacts_fixture_reference()$content_version)
  avant <- list(.adopt_db_digest(fixture$owner),
    .adopt_db_registry_digest(fixture$owner))
  .guarded_owned_session_config(fixture$schema, parent.frame())
  fichier <- tempfile(fileext = ".json")
  on.exit(unlink(fichier), add = TRUE)
  output <- character()
  tc <- textConnection("output", "w", local = TRUE)
  on.exit(close(tc), add = TRUE)
  listing <- executer_commande_publication(c("listing", "--output", fichier), out = tc)
  flush(tc)
  expect_identical(listing$ressource, "a")
  expect_identical(listing$version, "fixture-version")
  # stdout carries only the one-line confirmation; the FILE is exactly the JSON
  # `plan` reads (#1205).
  expect_length(output, 1L)
  expect_match(output, "^listing=.* resources=1$")
  expect_identical(jsonlite::fromJSON(fichier)$ressource, listing$ressource)
  expect_identical(lire_listing_live_fichier(fichier)$version, "fixture-version")
  expect_identical(list(.adopt_db_digest(fixture$owner),
    .adopt_db_registry_digest(fixture$owner)), avant)
})
