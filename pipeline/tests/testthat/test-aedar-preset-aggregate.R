# One AEDAR preset builder (#1307). The historical density and littoral pool
# builders live only in helper-aedar-legacy-builders.R as the equivalence
# reference; production has a single build_aedar_preset_aggregate().

aedar_preset_fixture <- function() {
  dir <- tempfile("aedar-preset-fixture-")
  dir.create(dir)
  origins_path <- file.path(dir, "origins.parquet")
  nanoparquet::write_parquet(data.frame(
    address_id = c("a", "b", "c", "d", "e"),
    code_insee = c("c1", "c1", "c2", "c3", "c3"),
    lon = 1:5, lat = 1:5, stringsAsFactors = FALSE), origins_path)
  keys <- list(
    walk = data.frame(
      code_insee = c("c1", "c1", "c2", "c3", "c3"),
      cle_interop_adr = c("a", "b", "c", "d", "e"),
      TYPEQU = c("A104", "A104", "A104", "A105", "A105"),
      v5 = c(1, 3, 9, 2, 4), v10 = c(2, 4, 10, 3, 5),
      v15 = c(0, 2, 8, 1, 3), v20 = c(1, 1, 7, 2, 2), stringsAsFactors = FALSE),
    transit_gain = data.frame(
      code_insee = c("c1", "c2", "c3"),
      cle_interop_adr = c("a", "c", "d"),
      TYPEQU = c("A104", "A104", "A105"),
      v5 = c(-4, 0, 3), v10 = c(-5, 1, 4),
      v15 = c(-6, 2, 5), v20 = c(-7, 3, 6), stringsAsFactors = FALSE),
    transit = data.frame(
      code_insee = c("c1", "c3"), cle_interop_adr = c("b", "e"),
      TYPEQU = c("A104", "A105"),
      v5 = c(2, 1), v10 = c(3, 2), v15 = c(4, 3), v20 = c(5, 4),
      stringsAsFactors = FALSE),
    car = data.frame(code_insee = "c2", cle_interop_adr = "c",
      TYPEQU = "A104", v5 = 5, v10 = 6, v15 = 7, v20 = 8, stringsAsFactors = FALSE),
    bike_lts4 = data.frame(code_insee = "c1", cle_interop_adr = "a",
      TYPEQU = "A105", v5 = 7, v10 = 8, v15 = 9, v20 = 10, stringsAsFactors = FALSE),
    bike_lts2 = data.frame(code_insee = character(), cle_interop_adr = character(),
      TYPEQU = character(), v5 = numeric(), v10 = numeric(),
      v15 = numeric(), v20 = numeric(), stringsAsFactors = FALSE))
  mode_paths <- stats::setNames(vapply(AEDAR_ADDRESS_SOURCE_MODES, function(mode) {
    x <- keys[[mode]][, c("code_insee", "cle_interop_adr", "TYPEQU")]
    values <- keys[[mode]][, c("v5", "v10", "v15", "v20")]
    for (i in seq_along(AEDAR_ADDRESS_SOURCE_COLUMNS[[mode]]))
      x[[AEDAR_ADDRESS_SOURCE_COLUMNS[[mode]][[i]]]] <- values[[i]]
    path <- file.path(dir, paste0(mode, ".parquet"))
    nanoparquet::write_parquet(x, path)
    path
  }, character(1)), AEDAR_ADDRESS_SOURCE_MODES)
  density_crosswalk <- data.frame(
    code_insee = c("c1", "c2", "c3", "c4"),
    density_class_code = c("g1", "g1", "g2", "empty"),
    density_class_label = c("Groupe 1", "Groupe 1", "Groupe 2", "Vide"),
    stringsAsFactors = FALSE)
  littoral_crosswalk <- data.frame(
    code_insee = c("c1", "c2", "c3", "c4"),
    littoral_code = c("C", "C", "C", "NC"),
    littoral_label = c("Littoral", "Littoral", "Littoral", "Non littoral"),
    stringsAsFactors = FALSE)
  list(dir = dir, origins_path = origins_path, mode_paths = mode_paths,
    density_crosswalk = density_crosswalk, littoral_crosswalk = littoral_crosswalk,
    density_ref = list(crosswalk = density_crosswalk, identity = "fixture_density",
      sha256 = paste(rep("a", 64), collapse = ""), vintage = "fixture-vintage"),
    littoral_ref = list(crosswalk = littoral_crosswalk, identity = "fixture_littoral",
      sha256 = paste(rep("b", 64), collapse = ""), vintage = "fixture-vintage"))
}

aedar_read_bytes <- function(path) readBin(path, "raw", n = file.info(path)$size)

aedar_fixture_axis <- function() {
  data.frame(TYPEQU = c("A104", "A105"),
    LIB_TYPEQU = c("Label A104", "Label A105"), stringsAsFactors = FALSE)
}

build_density_fixture <- function(f, output_path, batch = 1000L,
    mode_paths = f$mode_paths) {
  build_aedar_preset_aggregate(mode_paths, f$origins_path, f$density_crosswalk,
    "density_class", f$density_ref$identity, f$density_ref$sha256,
    f$density_ref$vintage, output_path, typequ_batch_size = batch,
    reference_prefix = "density", verify_hashes = FALSE)
}

build_littoral_fixture <- function(f, output_path, batch = 1000L) {
  build_aedar_preset_aggregate(f$mode_paths, f$origins_path, f$littoral_crosswalk,
    "littoral", f$littoral_ref$identity, f$littoral_ref$sha256,
    f$littoral_ref$vintage, output_path, typequ_batch_size = batch,
    verify_hashes = FALSE)
}

test_that("preset builder reproduces the historical density builder", {
  skip_if_not_installed("nanoparquet")
  skip_if_not_installed("arrow")
  f <- aedar_preset_fixture()
  on.exit(unlink(f$dir, recursive = TRUE), add = TRUE)
  testthat::local_mocked_bindings(read_aedar_typequ_registry = aedar_fixture_axis)

  old_path <- file.path(f$dir, "old-density.parquet")
  old <- build_aedar_density_aggregate(f$mode_paths, f$origins_path,
    f$density_crosswalk, f$density_ref$identity, f$density_ref$sha256,
    f$density_ref$vintage, old_path, verify_hashes = FALSE)
  new_path <- file.path(f$dir, "new-density.parquet")
  new <- build_density_fixture(f, new_path)
  expect_identical(new, old)
  expect_identical(new$content_version, old$content_version)
  expect_identical(aedar_read_bytes(new_path), aedar_read_bytes(old_path))
})

test_that("preset builder reproduces the historical littoral builder", {
  skip_if_not_installed("nanoparquet")
  skip_if_not_installed("arrow")
  f <- aedar_preset_fixture()
  on.exit(unlink(f$dir, recursive = TRUE), add = TRUE)
  testthat::local_mocked_bindings(read_aedar_typequ_registry = aedar_fixture_axis)

  old_path <- file.path(f$dir, "old-littoral.parquet")
  old <- build_aedar_littoral_aggregate(f$mode_paths, f$origins_path,
    f$littoral_crosswalk, f$littoral_ref$identity, f$littoral_ref$sha256,
    f$littoral_ref$vintage, old_path, verify_hashes = FALSE)
  new_path <- file.path(f$dir, "new-littoral.parquet")
  new <- build_littoral_fixture(f, new_path)
  expect_identical(new, old)
  expect_identical(new$content_version, old$content_version)
  expect_identical(aedar_read_bytes(new_path), aedar_read_bytes(old_path))
})

test_that("batch size 1 and the unbounded batch give identical preset output", {
  skip_if_not_installed("nanoparquet")
  skip_if_not_installed("arrow")
  f <- aedar_preset_fixture()
  on.exit(unlink(f$dir, recursive = TRUE), add = TRUE)
  compared_measures <- grep("_(walk|transit_gain)_", AEDAR_AGGREGATE_MEASURES,
    value = TRUE)
  testthat::local_mocked_bindings(
    read_aedar_typequ_registry = aedar_fixture_axis,
    AEDAR_ADDRESS_SOURCE_MODES = c("walk", "transit_gain"),
    AEDAR_ADDRESS_SOURCE_COLUMNS = list(
      walk = c("count_5_walk", "count_10_walk", "count_15_walk", "count_20_walk"),
      transit_gain = c("count_5_transit_gain_p1", "count_10_transit_gain_p1",
        "count_15_transit_gain_p1", "count_20_transit_gain_p1")),
    AEDAR_AGGREGATE_MEASURES = compared_measures)
  modes <- c("walk", "transit_gain")
  one <- build_density_fixture(f, file.path(f$dir, "batch-1.parquet"), 1L,
    f$mode_paths[modes])
  all <- build_density_fixture(f, file.path(f$dir, "batch-all.parquet"), 1000L,
    f$mode_paths[modes])
  expect_identical(one, all)
  expect_equal(nrow(one), 3L * nrow(aedar_fixture_axis()))
  expect_setequal(unique(one$TYPEQU), aedar_fixture_axis()$TYPEQU)
})

test_that("an uncovered group never enters the shared preset quantile curve", {
  hist <- data.frame(
    .group_code = c("covered1", "covered1", "covered2", "uncovered"),
    TYPEQU = rep("A104", 4L),
    value = c(1, 3, 5, 9),
    n = c(1, 2, 3, 4), stringsAsFactors = FALSE)
  denominators <- c("covered1\rA104" = 4, "covered2\rA104" = 6,
    "uncovered\rA104" = 0)
  suffixes <- c("share", "min", "max", paste0("decile", 1:9), "mean")
  legacy_stats <- function(hist, denominators, keys) {
    out <- matrix(NA_real_, nrow = length(keys), ncol = 13L,
      dimnames = list(keys, paste0("m_", suffixes)))
    probs <- seq(.1, .9, .1)
    for (key in keys) {
      rows <- paste(hist$.group_code, hist$TYPEQU, sep = "\r") == key
      n <- denominators[[key]]
      if (!n) next
      vals <- as.numeric(hist$value[rows]); weights <- as.numeric(hist$n[rows])
      zeros <- n - sum(weights); allv <- c(0, vals); allw <- c(zeros, weights)
      ord <- order(allv); allv <- allv[ord]; cumulative <- cumsum(allw[ord])
      at <- function(rank) allv[which(cumulative >= rank)[[1L]]]
      quant <- vapply(probs, function(p) {
        h <- 1 + (n - 1) * p; lo <- floor(h); fraction <- h - lo
        a <- at(lo)
        if (!fraction || lo == n) a else a + fraction * (at(lo + 1L) - a)
      }, numeric(1))
      out[key, ] <- c(sum(weights * (vals > 0)) / n,
        if (zeros > 0) 0 else min(vals),
        if (zeros > 0) max(c(0, vals)) else max(vals),
        quant, sum(vals * weights) / n)
    }
    out
  }
  full <- .aedar_preset_histogram_statistics(hist, ".group_code", "m",
    denominators, suffixes, FALSE)
  reduced <- .aedar_preset_histogram_statistics(
    hist[hist$.group_code != "uncovered", , drop = FALSE], ".group_code", "m",
    denominators, suffixes, FALSE)
  covered <- c("covered1\rA104", "covered2\rA104")
  expect_true(all(is.na(full$stats[match("uncovered\rA104", full$key), ])))
  expect_equal(full$stats[match(covered, full$key), , drop = FALSE],
    reduced$stats[match(covered, reduced$key), , drop = FALSE], tolerance = 0)
  legacy <- legacy_stats(hist, denominators, covered)
  rownames(legacy) <- NULL
  expect_equal(full$stats[match(covered, full$key), , drop = FALSE],
    legacy, tolerance = 0)
})

test_that("the publication preset loader fails loudly when a preset is missing", {
  reference <- list(crosswalk = data.frame())
  present_density <- tempfile("aedar_density_aggregate_", fileext = ".parquet")
  missing_littoral <- tempfile("aedar_littoral_aggregate_", fileext = ".parquet")
  present_littoral <- tempfile("aedar_littoral_aggregate_", fileext = ".parquet")
  missing_density <- tempfile("aedar_density_aggregate_", fileext = ".parquet")
  file.create(present_density, present_littoral)
  on.exit(unlink(c(present_density, present_littoral)), add = TRUE)

  expect_error(
    read_aedar_publication_presets(present_density, missing_littoral,
      reference, reference),
    "aedar_littoral_aggregate_.*parquet")
  expect_error(
    read_aedar_publication_presets(missing_density, present_littoral,
      reference, reference),
    "aedar_density_aggregate_.*parquet")
})

test_that("the live littoral comparison accepts identical cells and rejects drift", {
  measures <- c("measure_one", "measure_two")
  rebuilt <- data.frame(littoral_code = "C", TYPEQU = "A104",
    n_addresses = 2L, n_observed = 1L, coverage_status = "covered",
    measure_one = 1.5, measure_two = 2, stringsAsFactors = FALSE)
  comparison <- list(groups = data.frame(comparison_context = "littoral",
    group_id = "C", typequ = "A104", measure = measures,
    value = c(1.5, 2), n_addresses = 2L, n_observed = 1L,
    coverage_status = "covered", stringsAsFactors = FALSE))
  testthat::local_mocked_bindings(AEDAR_AGGREGATE_MEASURES = measures)

  identical <- compare_aedar_littoral_comparison(rebuilt, comparison)
  expect_true(identical$identical)
  expect_true(identical$keys_match)
  expect_equal(identical$matched, 2L)
  expect_equal(identical$total, 2L)

  comparison$groups$value[[1L]] <- 1.6
  drifted <- compare_aedar_littoral_comparison(rebuilt, comparison)
  expect_false(drifted$identical)
  expect_equal(drifted$matched, 1L)
  expect_equal(drifted$max_value, 0.1, tolerance = 1e-12)

  extra <- comparison$groups[1L, , drop = FALSE]
  extra$typequ <- "A105"
  comparison$groups <- rbind(comparison$groups, extra)
  missing_key <- compare_aedar_littoral_comparison(rebuilt, comparison)
  expect_false(missing_key$identical)
  expect_false(missing_key$keys_match)
  expect_equal(missing_key$matched, 2L)
  expect_equal(missing_key$total, 3L)
})