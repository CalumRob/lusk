# Operator-entry-point proofs (#1193). The old guarded adopt/apply tests inject
# a connection already inside .adopt_db_begin_rollback()'s REPEATABLE READ
# transaction; that harness also suppresses later SET TRANSACTION statements
# (helper-adopt-db-fixture.R:375-385). They therefore cannot observe a first
# snapshot-taking query on a freshly owned session. These tests omit `con` and
# let avec_session_service_publication() open it from the guarded configuration.

.guarded_owned_session_fixture <- function(shape = "adopt") {
  prefix <- switch(shape, adopt = "it_owned_adopt_", apply = "it_owned_apply_")
  if (identical(shape, "adopt")) {
    owner <- .adopt_db_connect()
    build <- function(con, schema) {
      .adopt_db_initialize_schema(con, schema)
      fixture <- .adopt_db_fixture()
      builds <- splitter_sortie(fixture$sortie, root = fixture$root,
        projections = fixture$projections, reference = fixture$reference,
        metadata_directory = fixture$metadata_directory)
      artefacts <- charger_artefacts_construits(builds, fixture$root)
      .adopt_db_publish_all(con, fixture)
      list(fixture = fixture, builds = builds, artefacts = artefacts,
        digest = .adopt_db_digest(con), registry = .adopt_db_registry_digest(con),
        statement_timeout = DBI::dbGetQuery(con,
          "SHOW statement_timeout")$statement_timeout[[1L]],
        dbi_transaction = DBI::dbWithTransaction,
        dbi_execute = DBI::dbExecute)
    }
  } else {
    owner <- .adopt_db_connect()
    build <- function(con, schema) {
      sql <- paste(readLines(testthat::test_path("..", "..", "..", "api", "schema.sql"),
                             warn = FALSE), collapse = "\n")
      for (statement in split_postgres_sql(sql)) DBI::dbExecute(con, statement)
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
  }
  built <- .guarded_schema_build(owner, prefix, function(schema) {
    value <- build(owner, schema)
    list(root = if (identical(shape, "adopt")) value$fixture$root else value$root,
      value = value)
  })
  list(shape = shape, owner = owner, schema = built$schema,
    root = built$value$root, value = built$value$value)
}

.guarded_owned_session_cleanup <- function(fixture, envir) {
  withr::defer({
    unlink(fixture$root, recursive = TRUE)
    if (identical(fixture$shape, "adopt")) unlink(c(fixture$value$fixture$sortie,
      fixture$value$fixture$root, fixture$value$fixture$aedar_dir,
      fixture$value$fixture$base_metadata), recursive = TRUE)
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

test_that("guarded: real adopt CLI owns a fresh pre-049 session and writes nothing", {
  fixture <- .guarded_owned_session_fixture("adopt")
  .guarded_owned_session_cleanup(fixture, parent.frame())
  sortie <- fixture$value$fixture$sortie
  root <- fixture$value$fixture$root
  lock <- fixture$value$fixture$lock
  projections <- fixture$value$fixture$projections
  reference <- fixture$value$fixture$reference
  metadata <- fixture$value$fixture$metadata_directory
  .adopt_db_reuse_artefacts(list(builds = fixture$value$builds,
    artefacts = fixture$value$artefacts))
  avant <- list(fixture$value$digest, fixture$value$registry)
  .guarded_owned_session_config(fixture$schema, parent.frame())
  expect_identical(Sys.getenv("PGOPTIONS"), paste0("-c search_path=\"",
    fixture$schema, "\""))
  cli <- function(args) {
    output <- character()
    tc <- textConnection("output", "w", local = TRUE)
    on.exit(close(tc), add = TRUE)
    result <- executer_commande_publication(args, root = root, registre = lock,
      projections = projections, reference = reference, metadata_directory = metadata,
      out = tc)
    flush(tc)
    list(result = result, output = output)
  }
  sec <- cli(c("adopt", sortie, "--dry-run"))
  expect_identical(sec$result$adopted, character())
  expect_true(all(sec$result$comparaisons$identique))
  expect_true("adoption=match adopted= zero_data_writes=true" %in% sec$output)
  expect_identical(list(.adopt_db_digest(fixture$owner),
    .adopt_db_registry_digest(fixture$owner)), avant)

  # Same production-owned connection path after the actual 049 migration: the
  # operation guard runs after session setup but before any dropped-marker read.
  # The rollback harness's savepoint replacements must end with its owner call.
  .adopt_db_begin_rollback(fixture$owner)
  migration <- readLines(testthat::test_path("..", "..", "..", "api", "migrations",
    "049_retire_typed_readings.sql"), warn = FALSE)
  migration <- migration[!trimws(migration) %in% c("BEGIN;", "COMMIT;")]
  for (statement in split_postgres_sql(paste(migration, collapse = "\n")))
    DBI::dbExecute(fixture$owner, statement)
  avant_post049 <- list(.adopt_db_digest(fixture$owner),
    .adopt_db_registry_digest(fixture$owner))
  for (args in list(character(), "--dry-run")) {
    cat("OWNED POST-049 BEFORE ", paste(args, collapse = " "),
      " timeout=", fixture$value$statement_timeout, " pgoptions=", Sys.getenv("PGOPTIONS"), "\n")
    flush.console()
    err <- tryCatch(cli(c("adopt", sortie, args))$result, error = identity)
    cat("OWNED POST-049 ERROR ", paste(class(err), collapse = " "), ":",
      if (inherits(err, "error")) conditionMessage(err) else "none", "\n")
    flush.console()
    cat("FIXTURE DBI dbWithTransaction:\n")
    print(fixture$value$dbi_transaction)
    cat("CURRENT DBI dbWithTransaction:\n")
    print(DBI::dbWithTransaction)
    cat("FIXTURE DBI dbExecute:\n")
    print(fixture$value$dbi_execute)
    cat("CURRENT DBI dbExecute:\n")
    print(DBI::dbExecute)
    expect_s3_class(err, "erreur_adoption")
    expect_identical(err$refus, "adoption_globale_retiree", info = conditionMessage(err))
    expect_match(conditionMessage(err), "migration 049", fixed = TRUE)
    expect_identical(list(.adopt_db_digest(fixture$owner),
      .adopt_db_registry_digest(fixture$owner)), avant_post049)
  }
})

test_that("guarded: real apply CLI owns a fresh session and reaches its writer", {
  fixture <- .guarded_owned_session_fixture("apply")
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
  fixture <- .guarded_owned_session_fixture("apply")
  .guarded_owned_session_cleanup(fixture, parent.frame())
  # Register one row on the owner connection, then have a DIFFERENT, owned
  # service session read it. No transaction or connection is injected.
  ecrire_registre_ressource(fixture$owner, "a", "scalar", "fixture-version",
    reference_content_version = artefacts_fixture_reference()$content_version)
  avant <- list(.adopt_db_digest(fixture$owner),
    .adopt_db_registry_digest(fixture$owner))
  .guarded_owned_session_config(fixture$schema, parent.frame())
  output <- character()
  tc <- textConnection("output", "w", local = TRUE)
  on.exit(close(tc), add = TRUE)
  listing <- executer_commande_publication(c("listing"), out = tc)
  flush(tc)
  expect_identical(listing$ressource, "a")
  expect_identical(listing$version, "fixture-version")
  expect_length(output, 1L)
  expect_identical(jsonlite::fromJSON(output)$ressource, listing$ressource)
  expect_identical(list(.adopt_db_digest(fixture$owner),
    .adopt_db_registry_digest(fixture$owner)), avant)
})
