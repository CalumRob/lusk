capture_sortie_preflight <- function(code) {
  sortie <- character()
  con <- textConnection("sortie", "w", local = TRUE)
  on.exit(close(con), add = TRUE)
  resultat <- code(con)
  flush(con)
  list(resultat = resultat, sortie = paste(sortie, collapse = "\n"))
}

test_that("offline preflight splits a real fixture sortie and accepts its lineage", {
  sortie <- artefacts_fixture_sortie_scalaire()
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  digests <- lire_digests_source(file.path(sortie, NOM_DIGESTS))
  capture <- capture_sortie_preflight(function(out) verifier_sortie_adoptable(
    sortie, registre = digests, out = out))

  expect_true(capture$resultat$ok)
  expect_identical(capture$resultat$ressources$statut, "OK")
  expect_identical(capture$resultat$ressources$forme, "scalar")
  expect_match(capture$sortie, "statut=OK", fixed = TRUE)
  expect_match(capture$sortie, "forme=scalar OK=1 REFUSED=0", fixed = TRUE)
  expect_match(capture$sortie, "preflight=OK", fixed = TRUE)
})

test_that("preflight reports one OK and one refusal for each lineage cause", {
  reference <- artefacts_fixture_reference()
  valeurs <- seq_len(nrow(reference$rows))
  ok <- artefacts_fixture_scalar_indicator("ressource_ok", "src_ok", valeurs)
  derivee <- artefacts_fixture_scalar_indicator("surface_reseaux_routiers",
    "ocsge_reseaux_routiers", valeurs)
  collection <- list(
    descriptor = list(indicator_id = "collection_sans_provenance",
      theme_id = "programmes", kind = "anchored_membership"),
    facts = data.frame(indicator_id = "collection_sans_provenance",
      territory_id = "c1", territory_type = "commune", detail_key = "ACV",
      convention_valant_ort = FALSE, source_id = "acv", vintage_id = "2025",
      stringsAsFactors = FALSE),
    categories = data.frame(indicator_id = "collection_sans_provenance",
      detail_key = "ACV", source_id = "acv", stringsAsFactors = FALSE),
    datasets = data.frame(source_id = "acv", name = "ACV", stringsAsFactors = FALSE),
    vintages = data.frame(source_id = "acv", vintage_id = "2025", version = "2025",
      stringsAsFactors = FALSE),
    provenance = data.frame(source_id = character(), vintage_id = character(),
      stringsAsFactors = FALSE))
  digests <- artefacts_fixture_digests("src_ok")
  sortie <- tempfile("sortie-preflight-")
  dir.create(sortie)
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  capture <- capture_sortie_preflight(function(out) verifier_sortie_adoptable(
    sortie, registre = digests, out = out,
    projections = list(scalar = list(ressource_ok = ok,
      surface_reseaux_routiers = derivee),
      observed_collection = list(collection_sans_provenance = collection)),
    reference = reference, digests = digests))

  resultat <- capture$resultat$ressources
  expect_false(capture$resultat$ok)
  expect_setequal(resultat$ressource, c("ressource_ok", "surface_reseaux_routiers",
    "collection_sans_provenance"))
  expect_identical(resultat$statut[resultat$ressource == "ressource_ok"], "OK")
  expect_identical(resultat$raison[resultat$ressource == "surface_reseaux_routiers"],
    "empreinte_absente")
  expect_identical(resultat$raison[resultat$ressource == "collection_sans_provenance"],
    "digests_absents")
  expect_match(capture$sortie, "forme=scalar OK=1 REFUSED=1", fixed = TRUE)
  expect_match(capture$sortie, "forme=observed_collection OK=0 REFUSED=1", fixed = TRUE)
  expect_match(capture$sortie, "preflight=REFUSED", fixed = TRUE)
})

test_that("operator script exits zero on OK and non-zero on refusal without a database", {
  sortie <- artefacts_fixture_sortie_scalaire()
  lock <- tempfile("preflight-lock-", fileext = ".json")
  on.exit(unlink(c(sortie, lock), recursive = TRUE), add = TRUE)
  digests <- lire_digests_source(file.path(sortie, NOM_DIGESTS))
  ecrire_lock(digests, lock)
  script <- normalizePath(testthat::test_path("..", "..", "scripts",
    "verifier-sortie-adoptable.R"), winslash = "/", mustWork = TRUE)
  env <- c(LUSK_SOURCES_LOCK = normalizePath(lock, winslash = "/", mustWork = TRUE))
  pipeline <- normalizePath(testthat::test_path("..", ".."), winslash = "/")

  ok <- withr::with_dir(pipeline, withr::with_envvar(env,
    suppressWarnings(system2("Rscript", c(shQuote(script), shQuote(sortie)),
      stdout = TRUE, stderr = TRUE))))
  expect_identical(attr(ok, "status") %||% 0L, 0L,
    info = paste(ok, collapse = " | "))
  expect_true(any(grepl("preflight=OK", ok, fixed = TRUE)))

  derive <- digests
  derive[[1L]]$sha256 <- paste(rep("f", 64), collapse = "")
  ecrire_lock(derive, lock)
  refuse <- withr::with_dir(pipeline, withr::with_envvar(env,
    suppressWarnings(system2("Rscript", c(shQuote(script), shQuote(sortie)),
      stdout = TRUE, stderr = TRUE))))
  expect_identical(attr(refuse, "status"), 1L)
  expect_true(any(grepl("preflight=REFUSED", refuse, fixed = TRUE)))

  code <- paste(readLines(script, warn = FALSE), collapse = "\n")
  expect_false(grepl("dbConnect|DBI::|RPostgres", code))
})
