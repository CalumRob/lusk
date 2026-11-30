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
