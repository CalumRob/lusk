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

build_density_fixture <- function(f, output_path, batch = 1000L) {
  build_aedar_preset_aggregate(f$mode_paths, f$origins_path, f$density_crosswalk,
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

test_that("batch size 1 and batch size 10 give identical preset output", {
  skip_if_not_installed("nanoparquet")
  skip_if_not_installed("arrow")
  f <- aedar_preset_fixture()
  on.exit(unlink(f$dir, recursive = TRUE), add = TRUE)
  testthat::local_mocked_bindings(read_aedar_typequ_registry = aedar_fixture_axis)
  one <- build_density_fixture(f, file.path(f$dir, "batch-1.parquet"), 1L)
  ten <- build_density_fixture(f, file.path(f$dir, "batch-10.parquet"), 10L)
  expect_identical(one, ten)
  expect_equal(nrow(one), 3L * nrow(aedar_fixture_axis()))
  expect_setequal(unique(one$TYPEQU), aedar_fixture_axis()$TYPEQU)
})

test_that("batch size 10 and the unbounded batch give identical preset output", {
  skip_if_not_installed("nanoparquet")
  skip_if_not_installed("arrow")
  f <- aedar_preset_fixture()
  on.exit(unlink(f$dir, recursive = TRUE), add = TRUE)
  testthat::local_mocked_bindings(read_aedar_typequ_registry = aedar_fixture_axis)
  ten <- build_density_fixture(f, file.path(f$dir, "batch-10.parquet"), 10L)
  all <- build_density_fixture(f, file.path(f$dir, "batch-all.parquet"), 1000L)
  expect_identical(ten, all)
})

test_that("a missing preset artifact fails loudly and is not a pre-extension generation", {
  missing_density <- tempfile(fileext = ".parquet")
  expect_error(read_aedar_density_aggregate(missing_density,
    list(crosswalk = data.frame())), "missing or empty")
  missing_littoral <- tempfile(fileext = ".parquet")
  expect_error(read_aedar_littoral_aggregate(missing_littoral,
    list(crosswalk = data.frame())), "missing or empty")

  script <- paste(readLines(testthat::test_path("..", "..", "scripts",
    "publish-aedar-aggregates.R"), warn = FALSE), collapse = "\n")
  expect_false(grepl("if(file.exists(littoral_path))", script, fixed = TRUE))
  expect_match(script, "read_aedar_littoral_aggregate\\(littoral_path,littoral_reference\\)")
  expect_match(script, "file.path\\(canonical_dir,\"aedar_littoral_aggregate.parquet\"\\)")
  expect_match(script, "file.path\\(canonical_dir,\"aedar_density_aggregate.parquet\"\\)")
})
