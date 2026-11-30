# Slow tier (#1196): real adoption volumes make per-row R serialization dominate
# dry-run time. This synthetic persisted table has 500,000 rows and a jsonb column;
# fixture construction is outside the measured comparison. Both sides carry the
# same rows in different row/column orders and different jsonb object key orders.
# Subject files: pipeline/R/adoption_ressource.R, pipeline/slow-tests/test-adoption-comparison-volume.R
# Run explicitly with testthat::test_file(..., package="lusk") from pipeline/.

local({
  withr::local_dir(file.path(pkgload::pkg_path(), "tests", "testthat"))
  for (helper in list.files(file.path(pkgload::pkg_path(), "tests", "testthat"),
                            pattern = "^helper.*\\.R$", full.names = TRUE))
    source(helper, local = environment())

  test_that("adoption compares 500000 persisted rows with jsonb in under ten seconds", {
    n <- 500000L
    id <- seq_len(n)
    cle_json <- id %% 97L
    attendu <- data.frame(id = id, value = as.numeric(id) / 1000,
      payload = paste0('{"a":', id, ',"b":', cle_json, '}'), stringsAsFactors = FALSE)
    live <- data.frame(payload = paste0('{"b":', cle_json, ',"a":', id, '}'),
      value = as.numeric(id) / 1000, id = id, stringsAsFactors = FALSE)
    live <- live[rev(seq_len(n)), , drop = FALSE]
    handler <- list(colonnes_stockage = list(),
      colonnes_json = list(facts = "payload"))
    gc()
    debut <- Sys.time()
    resultat <- comparer_lignes_persistees(list(facts = attendu), list(facts = live), handler)
    duree <- as.numeric(difftime(Sys.time(), debut, units = "secs"))
    cat(sprintf("adoption comparison: %d rows | %.3f s\n", n, duree))
    expect_true(resultat$identique)
    expect_length(resultat$parties, 0L)
    expect_lt(duree, 10)
  })
})
