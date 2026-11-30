# Opt-in real-volume AEDAR diagnosis (#1197). Normal suites skip before DB access.
# Run through the guarded runner with LUSK_AEDAR_PROFILE=1 and an external
# LUSK_AEDAR_PROFILE_DIR; the runner supplies the guarded lusk_it_contract config.

test_that("AEDAR real-volume write profile separates R building, statements and commit", {
  skip_if(Sys.getenv("LUSK_AEDAR_PROFILE", unset = "") != "1",
    "set LUSK_AEDAR_PROFILE=1 for the real-volume AEDAR diagnosis")
  profile_dir <- Sys.getenv("LUSK_AEDAR_PROFILE_DIR", unset = tempdir())
  dir.create(profile_dir, recursive = TRUE, showWarnings = FALSE)
  profile_dir <- normalizePath(profile_dir, winslash = "/", mustWork = TRUE)

  n_communes <- 1265L
  axis <- read_aedar_typequ_registry()
  measures <- AEDAR_AGGREGATE_MEASURES
  territory_ids <- c(sprintf("%06d", seq_len(n_communes)), "E1", "22", "53")
  territory_types <- c(rep("commune", n_communes), "epci", "departement", "region")
  n_territories <- length(territory_ids)
  n_facts <- n_territories * nrow(axis)
  stopifnot(n_facts == 297980L, n_territories * 40L == 50720L)

  density_codes <- as.character(registre_classes_densite()$classe_densite_code)
  density_codes <- head(density_codes, 7L)
  littoral_codes <- ifelse(territory_types == "commune",
    rep(c("C", "NC"), length.out = n_communes), NA_character_)
  reference <- data.frame(
    territory_id = territory_ids,
    territory_type = territory_types,
    name = territory_ids,
    department_id = ifelse(territory_types == "departement", territory_ids, "22"),
    epci_id = ifelse(territory_types == "epci", territory_ids, "E1"),
    density_class_code = ifelse(territory_types == "commune",
      rep(density_codes, length.out = n_communes), NA_character_),
    density_class_label = ifelse(territory_types == "commune",
      rep(density_codes, length.out = n_communes), NA_character_),
    littoral_code = littoral_codes,
    littoral_classement_source = ifelse(territory_types == "commune" &
      littoral_codes == "C", "Mer", NA_character_),
    stringsAsFactors = FALSE)

  fact_values <- as.data.frame(matrix(rep(c(0, NA_real_, 1/3, 9.9999999999999998e-13),
    length.out = n_facts * length(measures)), nrow = n_facts,
    dimnames = list(NULL, measures)))
  facts <- data.frame(
    territory_type = rep(territory_types, each = nrow(axis)),
    territory_id = rep(territory_ids, each = nrow(axis)),
    code_insee = rep(ifelse(territory_types == "commune", territory_ids, "22001"), each = nrow(axis)),
    code_departement = rep(ifelse(territory_types == "departement", territory_ids, "22"), each = nrow(axis)),
    nom_commune = rep(ifelse(territory_types == "commune", territory_ids, "Commune"), each = nrow(axis)),
    code_region = rep(ifelse(territory_types == "region", territory_ids, "53"), each = nrow(axis)),
    TYPEQU = rep(axis$TYPEQU, times = n_territories),
    epci_code = rep(ifelse(territory_types == "epci", territory_ids, "E1"), each = nrow(axis)),
    LIB_TYPEQU = rep(axis$LIB_TYPEQU, times = n_territories),
    n_addresses = 2L,
    n_observed = 1L,
    coverage_status = "covered",
    nom_epci = rep(ifelse(territory_types == "epci", territory_ids, "EPCI"), each = nrow(axis)),
    nom_departement = rep(ifelse(territory_types == "departement", territory_ids, "Département"), each = nrow(axis)),
    nom_region = rep(ifelse(territory_types == "region", territory_ids, "Bretagne"), each = nrow(axis)),
    stringsAsFactors = FALSE)
  facts <- cbind(facts, fact_values)
  rm(fact_values); gc(TRUE)

  source <- list(source_id = "aedar_bretagne", name = "AEDAR profile",
    vintage = "2026-v1", url = "https://example.test/aedar", licence = "ODbL",
    attribution = "AEDAR profile", reference_date = NA_character_,
    publication_date = "2026-09-30")
  projection <- list(facts = facts, typequ_metadata = make_aedar_test_typequ_metadata(),
    source = source, descriptor = list(indicator_id = "aedar", theme_id = "mobilite"))

  scopes <- data.frame(
    comparison_context = c(rep("density_class", 7L), rep("littoral", 2L),
      "same_level", "same_level"),
    group_id = c(density_codes, "C", "NC", "53", "53"),
    territory_type = c(rep("commune", 9L), "epci", "departement"),
    stringsAsFactors = FALSE)
  groups <- do.call(rbind, lapply(seq_len(nrow(scopes)), function(i) {
    pooled <- scopes$comparison_context[[i]] != "same_level"
    data.frame(comparison_context = scopes$comparison_context[[i]],
      group_id = scopes$group_id[[i]], territory_type = scopes$territory_type[[i]],
      typequ = rep(axis$TYPEQU, times = length(measures)),
      measure = rep(measures, each = nrow(axis)),
      statistic = if (pooled) "pooled" else "median",
      value = 1, n_addresses = if (pooled) 1000L else NA_integer_,
      n_observed = if (pooled) nrow(axis) else NA_integer_,
      coverage_status = if (pooled) "covered" else NA_character_,
      stringsAsFactors = FALSE)
  }))
  rownames(groups) <- NULL
  stopifnot(nrow(groups) == 806520L)

  reading_measures <- aedar_aggregate_reading_bindings()$measure
  summary_rows <- function(ids) do.call(rbind, lapply(ids, function(id) data.frame(
    group_id = id, measure = reading_measures, value = NA_real_, status = "unavailable",
    n_typequ = NA_integer_, n_addresses = 1000L, n_observed = nrow(axis),
    coverage_status = "covered", source_id = source$source_id, vintage = source$vintage,
    source_url = source$url, licence = source$licence, attribution = source$attribution,
    reference_date = as.Date(NA), publication_date = as.Date(source$publication_date),
    stringsAsFactors = FALSE)))
  density_rows <- summary_rows(density_codes)
  littoral_rows <- summary_rows(c("C", "NC"))
  comparison <- list(content_version = paste(rep("a", 64L), collapse = ""),
    aedar_content_version = paste(rep("b", 64L), collapse = ""),
    reference_content_version = "reference-v1",
    input_content_version = paste(rep("c", 64L), collapse = ""),
    input_identity = '{"synthetic":"aedar-volume-profile"}',
    source_snapshot_id = "2026-v1", publication_mode = "reference_only",
    group_row_count = nrow(groups), territory_row_count = 0L,
    groups = groups, territories = data.frame(),
    density_rows = density_rows, littoral_rows = littoral_rows,
    density_class_summaries = list(class_count = 7L, measure_count = 40L,
      typequ_count = nrow(axis), row_count = nrow(density_rows)),
    littoral_summaries = list(status_count = 2L, measure_count = 40L,
      row_count = nrow(littoral_rows)))
  artefact <- list(ressource = "aedar", forme = "aedar",
    version = paste(rep("d", 64L), collapse = ""),
    contenu = list(faits = projection, descriptor = projection$descriptor,
      provenance = source, comparison = comparison),
    digests_lignage = list())

  con <- .adopt_db_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_schema_build(con, "it_aedar_profile_", function(schema) {
    sql <- paste(readLines(testthat::test_path("..", "..", "..", "api", "schema.sql"),
      warn = FALSE), collapse = "\n")
    for (statement in split_postgres_sql(sql)) DBI::dbExecute(con, statement)
    DBI::dbWriteTable(con, "territory_reference", reference, append = TRUE, row.names = FALSE)
    DBI::dbExecute(con, "INSERT INTO table_publication(table_name,content_version,row_count,reference_content_version,published_at) VALUES('territory_reference','reference-v1',$1,'reference-v1',now())", params = list(nrow(reference)))
    schema
  })$schema
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
    add = TRUE, after = FALSE)

  rows_profile <- file.path(profile_dir, "aedar-lignes-persistees.rprof")
  Rprof(rows_profile, interval = 0.02)
  rows_elapsed <- system.time({
    persisted <- lignes_aedar_persistees(artefact)
    persisted_counts <- vapply(persisted, nrow, integer(1))
  })[["elapsed"]]
  Rprof(NULL)
  expect_identical(unname(persisted_counts[["aedar_territorial_aggregate"]]), n_facts)
  expect_identical(unname(persisted_counts[["aedar_territory_summary"]]), 50720L)
  expect_identical(unname(persisted_counts[["aedar_comparison_group"]]), 806520L)
  rm(persisted); gc(TRUE)

  state <- new.env(parent = emptyenv())
  state$statements <- list()
  state$aggregate_seconds <- NA_real_
  state$comparison_seconds <- NA_real_
  original_execute <- DBI::dbExecute
  original_write <- DBI::dbWriteTable
  original_query <- DBI::dbGetQuery
  original_commit <- DBI::dbCommit
  original_begin <- DBI::dbBegin
  record <- function(kind, target, rows, elapsed) {
    state$statements[[length(state$statements) + 1L]] <- data.frame(
      kind = kind, target = target, rows = rows, elapsed = elapsed,
      stringsAsFactors = FALSE)
  }
  local_mocked_bindings(
    dbExecute = function(con, sql, params = NULL, ...) {
      started <- proc.time()[[3L]]
      value <- if (is.null(params)) original_execute(con, sql, ...) else
        original_execute(con, sql, params = params, ...)
      record("execute", substr(gsub("\\s+", " ", trimws(sql)), 1L, 160L), NA_integer_,
        proc.time()[[3L]] - started)
      value
    },
    dbWriteTable = function(con, name, value, ...) {
      started <- proc.time()[[3L]]
      result <- original_write(con, name, value, ...)
      record("write", name, nrow(value), proc.time()[[3L]] - started)
      result
    },
    dbGetQuery = function(con, sql, params = NULL, ...) {
      started <- proc.time()[[3L]]
      value <- if (is.null(params)) original_query(con, sql, ...) else
        original_query(con, sql, params = params, ...)
      record("query", substr(gsub("\\s+", " ", trimws(sql)), 1L, 160L), NA_integer_,
        proc.time()[[3L]] - started)
      value
    },
    dbBegin = function(con, ...) {
      started <- proc.time()[[3L]]
      value <- original_begin(con, ...)
      record("begin", "BEGIN", NA_integer_, proc.time()[[3L]] - started)
      value
    },
    dbCommit = function(con, ...) {
      started <- proc.time()[[3L]]
      value <- original_commit(con, ...)
      record("commit", "COMMIT", NA_integer_, proc.time()[[3L]] - started)
      value
    }, .package = "DBI")
  original_aggregate <- publish_aedar_aggregates
  original_comparison <- ecrire_aedar_comparaison_rows
  local_mocked_bindings(
    publish_aedar_aggregates = function(...) {
      started <- proc.time()[[3L]]
      value <- original_aggregate(...)
      state$aggregate_seconds <- proc.time()[[3L]] - started
      value
    },
    ecrire_aedar_comparaison_rows = function(...) {
      started <- proc.time()[[3L]]
      value <- original_comparison(...)
      state$comparison_seconds <- proc.time()[[3L]] - started
      value
    }, .package = "lusk")

  write_profile <- file.path(profile_dir, "aedar-write.rprof")
  Rprof(write_profile, interval = 0.02)
  write_elapsed <- system.time(with_publication_transaction(con,
    remplacer_aedar(con, "aedar", projeter_artefact_aedar(artefact), artefact$version,
      reference_content_version = "reference-v1",
      reference_rows = reference[c("territory_id", "territory_type")])))[["elapsed"]]
  Rprof(NULL)

  counts <- DBI::dbGetQuery(con, paste0("SELECT ",
    "(SELECT count(*) FROM \"", schema, "\".aedar_territorial_aggregate) aggregate_rows,",
    "(SELECT count(*) FROM \"", schema, "\".aedar_territory_summary) summary_rows,",
    "(SELECT count(*) FROM \"", schema, "\".aedar_comparison_group) group_rows"))
  expect_identical(as.integer(counts$aggregate_rows[[1L]]), n_facts)
  expect_identical(as.integer(counts$summary_rows[[1L]]), 50720L)
  expect_identical(as.integer(counts$group_rows[[1L]]), 806520L)

  statements <- do.call(rbind, state$statements)
  utils::write.csv(statements, file.path(profile_dir, "aedar-statements.csv"), row.names = FALSE)
  summary_lines <- c(
    sprintf("schema=%s", schema),
    sprintf("lignes_aedar_persistees_seconds=%.3f", rows_elapsed),
    sprintf("aggregate_writer_seconds=%.3f", state$aggregate_seconds),
    sprintf("comparison_writer_seconds=%.3f", state$comparison_seconds),
    sprintf("whole_apply_transaction_seconds=%.3f", write_elapsed),
    sprintf("statement_seconds=%.3f", sum(statements$elapsed)),
    sprintf("commit_seconds=%.3f", sum(statements$elapsed[statements$kind == "commit"])),
    sprintf("rows=%d summary_rows=%d comparison_groups=%d", n_facts, 50720L, 806520L))
  writeLines(summary_lines, file.path(profile_dir, "aedar-profile-summary.txt"))
  cat(paste(summary_lines, collapse = "\n"), "\n")
  print(summaryRprof(rows_profile)$by.self[1:15, , drop = FALSE])
  print(summaryRprof(write_profile)$by.self[1:20, , drop = FALSE])
})
