# Slow tier (#1197): the AEDAR payload builder must handle real-volume row counts
# without the quadratic growing textConnection used by the legacy stream writer.
# Subject files: pipeline/R/aedar_aggregates.R
# Run from pipeline/: Rscript scripts/run-slow-tests.R --for pipeline/R/aedar_aggregates.R

test_that("AEDAR payload builder serializes 300000 synthetic rows in under 30 seconds", {
  rows <- 300000L
  axis <- read_aedar_typequ_registry()
  measures <- as.data.frame(matrix(rep(c(0, NA_real_, 1, 2),
    length.out = rows * length(AEDAR_AGGREGATE_MEASURES)), nrow = rows,
    dimnames = list(NULL, AEDAR_AGGREGATE_MEASURES)))
  facts <- data.frame(territory_type = "commune",
    territory_id = sprintf("%06d", seq_len(rows)),
    code_insee = sprintf("%06d", seq_len(rows)),
    code_departement = "22", nom_commune = paste("Commune", seq_len(rows)),
    code_region = "53", TYPEQU = rep(axis$TYPEQU, length.out = rows),
    LIB_TYPEQU = rep(axis$LIB_TYPEQU, length.out = rows),
    epci_code = sprintf("E%05d", seq_len(rows)), n_addresses = 2L,
    n_observed = 1L, coverage_status = "covered", stringsAsFactors = FALSE)
  facts <- cbind(facts, measures)
  projection <- list(facts = facts,
    typequ_metadata = make_aedar_test_typequ_metadata(),
    source = list(source_id = "aedar_bretagne", vintage = "2026-v1",
      url = "https://example.test/aedar", licence = "ODbL",
      attribution = "AEDAR fixture", reference_date = NA_character_,
      publication_date = "2026-09-30"))

  elapsed <- system.time(payload <- .lignes_aedar_agregat(projection,
    summary = FALSE)$aedar_territorial_aggregate)[["elapsed"]]
  expect_equal(nrow(payload), rows)
  expect_gt(sum(nchar(payload$measures)), 800000000)
  expect_lt(elapsed, 30)
})

test_that("AEDAR territory summary handles 297980 facts without rescanning per territory", {
  rows <- 297980L
  territories <- 1268L
  axis <- read_aedar_typequ_registry()
  stopifnot(rows == territories * nrow(axis))
  measures <- as.data.frame(matrix(rep(c(0, NA_real_, 1, 2),
    length.out = rows * length(AEDAR_AGGREGATE_MEASURES)), nrow = rows,
    dimnames = list(NULL, AEDAR_AGGREGATE_MEASURES)))
  facts <- data.frame(territory_type = "commune",
    territory_id = sprintf("%06d", rep(seq_len(territories), each = nrow(axis))),
    TYPEQU = rep(axis$TYPEQU, times = territories),
    n_addresses = 2L, n_observed = 1L, coverage_status = "covered",
    stringsAsFactors = FALSE)
  facts <- cbind(facts, measures)
  source <- list(source_id = "aedar_bretagne", vintage = "2026-v1",
    url = "https://example.test/aedar", licence = "ODbL",
    attribution = "AEDAR fixture", reference_date = NA_character_,
    publication_date = "2026-09-30")

  elapsed <- system.time(summary <- project_aedar_territory_summary(facts,
    source))[["elapsed"]]
  expect_equal(nrow(summary), 50720L)
  expect_lt(elapsed, 15)
})

test_that("AEDAR aggregate writer stages 297980 rows and performs bounded parameter-free upserts", {
  rows <- 297980L
  territories <- 1268L
  axis <- read_aedar_typequ_registry()
  stopifnot(rows == territories * nrow(axis))
  ids <- c(sprintf("%06d", seq_len(territories - 3L)), "E1", "22", "53")
  types <- c(rep("commune", territories - 3L), "epci", "departement", "region")
  measures <- as.data.frame(matrix(rep(c(0, NA_real_, 1, 2),
    length.out = rows * length(AEDAR_AGGREGATE_MEASURES)), nrow = rows,
    dimnames = list(NULL, AEDAR_AGGREGATE_MEASURES)))
  facts <- data.frame(territory_type = rep(types, each = nrow(axis)),
    territory_id = rep(ids, each = nrow(axis)),
    code_insee = rep(ifelse(types == "commune", ids, "22001"), each = nrow(axis)),
    code_departement = rep(ifelse(types == "departement", ids, "22"), each = nrow(axis)),
    nom_commune = rep(ifelse(types == "commune", ids, "Commune"), each = nrow(axis)),
    code_region = rep(ifelse(types == "region", ids, "53"), each = nrow(axis)),
    TYPEQU = rep(axis$TYPEQU, times = territories),
    epci_code = rep(ifelse(types == "epci", ids, "E1"), each = nrow(axis)),
    LIB_TYPEQU = rep(axis$LIB_TYPEQU, times = territories),
    n_addresses = 2L, n_observed = 1L, coverage_status = "covered",
    nom_epci = rep(ifelse(types == "epci", ids, "EPCI"), each = nrow(axis)),
    nom_departement = rep(ifelse(types == "departement", ids, "Département"), each = nrow(axis)),
    nom_region = rep(ifelse(types == "region", ids, "Bretagne"), each = nrow(axis)),
    stringsAsFactors = FALSE)
  facts <- cbind(facts, measures)
  source <- list(source_id = "aedar_bretagne", vintage = "2026-v1",
    url = "https://example.test/aedar", licence = "ODbL",
    attribution = "AEDAR fixture", reference_date = NA_character_,
    publication_date = "2026-09-30")
  source$name <- "AEDAR fixture"
  projection <- list(facts = facts,
    typequ_metadata = make_aedar_test_typequ_metadata(), source = source)
  reference <- unique(facts[c("territory_type", "territory_id")])
  executes <- list(); staged_rows <- 0L; summary_rows <- 0L
  local_mocked_bindings(
    dbWithTransaction = function(con, expr) force(expr),
    dbExecute = function(con, sql, params = list(), ...) {
      executes[[length(executes) + 1L]] <<- list(sql = sql, params = params)
      if (grepl("^DELETE", sql)) 0L else 1L
    },
    dbWriteTable = function(con, name, value, ...) {
      if (identical(name, "aedar_territorial_aggregate_stage"))
        staged_rows <<- staged_rows + nrow(value)
      if (identical(name, "aedar_territory_summary"))
        summary_rows <<- summary_rows + nrow(value)
      nrow(value)
    },
    dbGetQuery = function(con, sql, params = NULL, ...) {
      if (grepl("FROM source_vintage WHERE", sql, fixed = TRUE))
        return(data.frame(version = "2026-v1", reference_date = as.Date(NA),
                          publication_date = as.Date("2026-09-30")))
      data.frame()
    }, .package = "DBI")

  elapsed <- system.time(publish_aedar_aggregates(projection,
    structure(list(), class = "mock"), reference_version = "reference-v1",
    reference_pairs = reference, version = "facts-v1"))[["elapsed"]]
  upserts <- Filter(function(call) grepl("INSERT INTO aedar_territorial_aggregate",
    call$sql, fixed = TRUE), executes)
  expect_equal(staged_rows, rows)
  expect_equal(summary_rows, 50720L)
  expect_equal(length(upserts), ceiling(rows / 2000L))
  expect_true(all(vapply(upserts, function(call)
    grepl("FROM aedar_territorial_aggregate_stage", call$sql, fixed = TRUE), logical(1))))
  expect_true(all(vapply(upserts, function(call)
    length(call$params) == 1L && is.numeric(call$params[[1L]]) &&
      length(call$params[[1L]]) == 1L, logical(1))))
  expect_false(any(vapply(executes, function(call)
    grepl("jsonb_to_recordset", call$sql, fixed = TRUE), logical(1))))
  expect_lt(elapsed, 60)
})
