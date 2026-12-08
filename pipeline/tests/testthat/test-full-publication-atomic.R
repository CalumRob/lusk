# #1126 / #1340: the full (unscoped) retained publication publishes atomically
# with an advisory lock; no profile scalar-binding refresh remains after #1340.

full_publication_sortie <- function() {
  sortie <- tempfile("full-publication-")
  dir.create(file.path(sortie, "scalar-serving"), recursive = TRUE,
             showWarnings = FALSE)
  dir.create(file.path(sortie, "profile-serving", "distribution_dpe"),
             recursive = TRUE, showWarnings = FALSE)
  sortie
}

# Both sides of the cross-reference: the full branch CALLS the snapshot
# publisher with the atomic/companion flags, and that publisher DECLARES and
# HONOURS them. A future refactor that drops either side fails this test.
test_that("full-path flags are declared and honoured by the snapshot publisher", {
  root <- normalizePath(testthat::test_path("..", ".."))
  cfg <- paste(readLines(file.path(root, "R", "publish_postgres_configuration.R"),
                         warn = FALSE), collapse = "\n")
  snap <- paste(readLines(file.path(root, "R", "publish_retained_scalar_snapshot.R"),
                          warn = FALSE), collapse = "\n")
  branch <- sub("^.*\\} else \\{", "", cfg)
  expect_match(branch, "atomic=TRUE", fixed = TRUE)
  expect_match(branch, "companion_profiles=TRUE", fixed = TRUE)
  expect_match(branch, "pg_advisory_lock\\(594, 1\\)")
  expect_match(snap, "atomic = FALSE", fixed = TRUE)
  expect_match(snap, "companion_profiles = FALSE", fixed = TRUE)
  expect_match(snap, "if \\(isTRUE\\(atomic\\)\\) with_publication_transaction")
  expect_match(snap, "if \\(isTRUE\\(companion_profiles\\)\\)")
})

test_that("the full path publishes atomically under advisory lock", {
  sortie <- full_publication_sortie()
  withr::defer(unlink(sortie, recursive = TRUE))
  recorded <- list(sql = character(), publish = NULL)
  con <- structure(list(id = "full"), class = "fake_full_pub_con")
  withr::local_envvar(LUSK_SCALAR_SCOPE = "", LUSK_SCALAR_BASELINE_SORTIE = "")
  testthat::local_mocked_bindings(
    verifier_gel_release = function(...) invisible(TRUE),
    configuration_service_postgres = function() list(host = "h", port = 5432L,
      dbname = "d", user = "u", passfile = "p"),
    publish_retained_backend_snapshot = function(con, sortie,
                                                  atomic = FALSE, companion_profiles = FALSE) {
      recorded$publish <<- list(con = con, sortie = sortie,
                                atomic = atomic, companion_profiles = companion_profiles)
      invisible(NULL)
    }
  )
  testthat::local_mocked_bindings(
    dbConnect = function(...) con,
    dbGetQuery = function(con, sql, ...) {
      recorded$sql <<- c(recorded$sql, sql)
      if (grepl("to_regclass", sql, fixed = TRUE))
        return(data.frame(scalaire = TRUE, profil = TRUE))
      data.frame(v = 1L)
    },
    dbDisconnect = function(...) invisible(TRUE),
    .package = "DBI"
  )
  result <- publish_retained_backend_from_parquet(sortie)
  expect_null(result)
  expect_identical(recorded$publish$sortie, sortie)
  expect_true(isTRUE(recorded$publish$atomic))
  expect_true(isTRUE(recorded$publish$companion_profiles))
  expect_true(any(grepl("pg_advisory_lock\\(594, 1\\)", recorded$sql)))
  expect_true(any(grepl("pg_advisory_unlock\\(594, 1\\)", recorded$sql)))
})
