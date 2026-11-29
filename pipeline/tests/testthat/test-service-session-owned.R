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
        digest = .adopt_db_digest(con), registry = .adopt_db_registry_digest(con))
    }
  } else {
    owner <- .guarded_apply_connect()
    build <- function(con, schema) {
      sql <- paste(readLines(testthat::test_path("..", "..", "..", "api", "schema.sql"),
                             warn = FALSE), collapse = "\n")
      for (statement in split_postgres_sql(sql)) DBI::dbExecute(con, statement)
      .guarded_apply_publish_reference(con)
      root <- artefacts_fixture_root()
      a <- .guarded_apply_artefact(root, "a", c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30))
      list(root = root, artefact = a, digest = .guarded_apply_schema_digest(con))
    }
  }
  built <- .guarded_schema_build(owner, prefix, function(schema) build(owner, schema))
  list(shape = shape, owner = owner, schema = built$schema, value = built$value)
}

.guarded_owned_session_cleanup <- function(fixture, envir) {
  withr::defer({
    if (!is.null(fixture$value$root)) unlink(fixture$value$root, recursive = TRUE)
    if (identical(fixture$shape, "adopt")) unlink(c(fixture$value$fixture$sortie,
      fixture$value$fixture$root, fixture$value$fixture$aedar_dir,
      fixture$value$fixture$base_metadata), recursive = TRUE)
    try(DBI::dbExecute(fixture$owner, paste0('DROP SCHEMA IF EXISTS "',
      fixture$schema, '" CASCADE')), silent = TRUE)
    try(DBI::dbDisconnect(fixture$owner), silent = TRUE)
  }, envir = envir)
  invisible(fixture)
}

.guarded_owned_session_config <- function(schema) {
  .service_session_config()
  .service_session_schema(schema)
  invisible(NULL)
}

test_that("guarded: real adopt CLI owns a fresh pre-049 session and writes nothing", {
  fixture <- .guarded_owned_session_fixture("adopt")
  .guarded_owned_session_cleanup(fixture, parent.frame())
  .guarded_owned_session_config(fixture$schema)
  sortie <- fixture$value$fixture$sortie
  root <- fixture$value$fixture$root
  lock <- fixture$value$fixture$lock
  projections <- fixture$value$fixture$projections
  reference <- fixture$value$fixture$reference
  metadata <- fixture$value$fixture$metadata_directory
  .adopt_db_reuse_artefacts(list(builds = fixture$value$builds,
    artefacts = fixture$value$artefacts))
  avant <- list(fixture$value$digest, fixture$value$registry)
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
  .adopt_db_begin_rollback(fixture$owner)
  migration <- readLines(testthat::test_path("..", "..", "..", "api", "migrations",
    "049_retire_typed_readings.sql"), warn = FALSE)
  migration <- migration[!trimws(migration) %in% c("BEGIN;", "COMMIT;")]
  for (statement in split_postgres_sql(paste(migration, collapse = "\n")))
    DBI::dbExecute(fixture$owner, statement)
  avant_post049 <- list(.adopt_db_digest(fixture$owner),
    .adopt_db_registry_digest(fixture$owner))
  for (args in list(character(), "--dry-run")) {
    err <- tryCatch(cli(c("adopt", sortie, args))$result, error = identity)
    expect_s3_class(err, "erreur_adoption")
    expect_identical(err$refus, "adoption_globale_retiree")
    expect_match(conditionMessage(err), "migration 049", fixed = TRUE)
    expect_identical(list(.adopt_db_digest(fixture$owner),
      .adopt_db_registry_digest(fixture$owner)), avant_post049)
  }
})

test_that("guarded: real apply CLI owns a fresh session and refuses before writes", {
  fixture <- .guarded_owned_session_fixture("apply")
  .guarded_owned_session_cleanup(fixture, parent.frame())
  .guarded_owned_session_config(fixture$schema)
  avant <- fixture$value$digest
  # The fixture's artefact is bound to reference-v1 while the live reference is
  # the fixture reference identity: a real no-write apply reaches the shared
  # isolation/advisory-lock/reference setup, then refuses with its typed reason.
  err <- tryCatch(executer_commande_publication(c("apply", "a"),
    root = fixture$value$root, registre = fixture$value$artefact$lock,
    out = nullfile()), error = identity)
  expect_s3_class(err, "erreur_apply")
  expect_identical(err$refus, "reference_divergente")
  expect_identical(.guarded_apply_schema_digest(fixture$owner), avant)
})

test_that("guarded: real listing CLI owns a read-only session", {
  fixture <- .guarded_owned_session_fixture("apply")
  .guarded_owned_session_cleanup(fixture, parent.frame())
  .guarded_owned_session_config(fixture$schema)
  avant <- fixture$value$digest
  # Register one row on the owner connection, then have a DIFFERENT, owned
  # service session read it. No transaction or connection is injected.
  ecrire_registre_ressource(fixture$owner, "a", "scalar", "fixture-version",
    reference_content_version = artefacts_fixture_reference()$content_version)
  avant <- .guarded_apply_schema_digest(fixture$owner)
  output <- character()
  tc <- textConnection("output", "w", local = TRUE)
  on.exit(close(tc), add = TRUE)
  listing <- executer_commande_publication(c("listing"), out = tc)
  flush(tc)
  expect_identical(listing$ressource, "a")
  expect_identical(listing$version, "fixture-version")
  expect_length(output, 1L)
  expect_identical(jsonlite::fromJSON(output)$ressource, listing$ressource)
  expect_identical(.guarded_apply_schema_digest(fixture$owner), avant)
})
