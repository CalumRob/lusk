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
  local_mocked_bindings(refus_aedar_adoption = function(...) NULL)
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
    # Fixes the #1329 regression: the collection Cellule converter requires a category descriptor.
    categories = data.frame(indicator_id = "collection_sans_provenance",
      detail_key = "ACV", ordinal = 1L, label = "ACV",
      source_id = "acv", stringsAsFactors = FALSE),
    datasets = data.frame(source_id = "acv", name = "ACV", stringsAsFactors = FALSE),
    vintages = data.frame(source_id = "acv", vintage_id = "2025", version = "2025",
      stringsAsFactors = FALSE),
    provenance = data.frame(source_id = character(), vintage_id = character(),
      stringsAsFactors = FALSE))
  digests <- artefacts_fixture_digests("src_ok")
  sortie <- tempfile("sortie-preflight-")
  dir.create(sortie)
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  local_mocked_bindings(refus_aedar_adoption = function(...) NULL)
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

test_that("preflight accepts an attestation only as an explicit argument", {
  vu <- NULL
  local_mocked_bindings(verifier_sortie_adoptable = function(sortie, attestation = NULL, ...) {
    vu <<- list(sortie = sortie, attestation = attestation)
    list(ok = TRUE)
  })
  expect_identical(executer_preflight_sortie(c("/sortie", "--attestation", "/att.json")), 0L)
  expect_identical(vu$attestation, "/att.json")
  expect_error(executer_preflight_sortie(c("/sortie", "--attestation")), "Usage")
})

test_that("kept raccordement sortie passes preflight only with explicit attestation", {
  sortie <- tempfile("sortie-racc-preflight-"); dir.create(sortie)
  attestation <- tempfile("attestation-preflight-", fileext = ".json")
  on.exit(unlink(c(sortie, attestation), recursive = TRUE), add = TRUE)
  declaration <- declaration_source_derivee_raccordement()
  jsonlite::write_json(list(schema = "lusk-raccordement-sortie-attestation-v1",
    source_id = declaration$source_id, pins = as.list(declaration$expected_sha256),
    justification = "pins unchanged in Git before the sortie build date"),
    attestation, auto_unbox = TRUE)
  reference <- artefacts_fixture_reference()
  projection <- artefacts_fixture_scalar_indicator("raccordement_tc",
    "raccordement_gtfs_national", seq_len(nrow(reference$rows)))
  projection$datasets <- data.frame(source_id = "raccordement_gtfs_national",
    name = "GTFS national")
  projection$vintages <- data.frame(source_id = "raccordement_gtfs_national",
    vintage_id = "2026-10-21")
  projections <- list(scalar = list(raccordement_tc = projection))
  local_mocked_bindings(refus_aedar_adoption = function(...) NULL)

  refuse <- capture_sortie_preflight(function(out)
    verifier_sortie_adoptable(sortie, registre = list(), projections = projections,
      reference = reference, digests = list(), out = out))
  expect_false(refuse$resultat$ok)
  expect_identical(refuse$resultat$ressources$raison, "empreinte_absente")

  ok <- capture_sortie_preflight(function(out)
    verifier_sortie_adoptable(sortie, registre = list(), projections = projections,
      reference = reference, digests = list(), attestation = attestation, out = out))
  expect_true(ok$resultat$ok)
  expect_match(ok$sortie, "preflight=OK", fixed = TRUE)
})

test_that("preflight refuses a sortie whose expected AEDAR resource is absent", {
  sortie <- artefacts_fixture_sortie_scalaire()
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  digests <- lire_digests_source(file.path(sortie, NOM_DIGESTS))
  capture <- capture_sortie_preflight(function(out)
    verifier_sortie_adoptable(sortie, registre = digests, out = out))
  expect_false(capture$resultat$ok)
  aedar <- capture$resultat$ressources[capture$resultat$ressources$ressource == "aedar", ]
  expect_identical(aedar$raison, "aedar_canonique_absent")
  expect_match(capture$sortie, "preflight=REFUSED", fixed = TRUE)
})

test_that("preflight refuses when the split inventory loses an expected resource", {
  sortie <- tempfile("sortie-inventaire-preflight-"); dir.create(sortie)
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  reference <- artefacts_fixture_reference()
  projections <- list(scalar = list(
    a = artefacts_fixture_scalar_indicator("a", "src_a", seq_len(nrow(reference$rows))),
    b = artefacts_fixture_scalar_indicator("b", "src_b", seq_len(nrow(reference$rows)))))
  builds <- data.frame(ressource = "a", forme = "scalar", version = "va",
    stringsAsFactors = FALSE)
  artefacts <- list(a = list(ressource = "a", forme = "scalar", version = "va",
    digests_lignage = list(src_a = list(source_id = "src_a",
      sha256 = "sha256-src_a", absent = FALSE))))
  registre <- list(src_a = list(sha256 = "sha256-src_a"))
  local_mocked_bindings(
    lire_projections_sortie = function(...) projections,
    splitter_sortie = function(...) builds,
    charger_artefacts_construits = function(...) artefacts,
    refus_aedar_adoption = function(...) NULL)
  capture <- capture_sortie_preflight(function(out)
    verifier_sortie_adoptable(sortie, registre = registre, projections = projections,
      reference = reference, digests = list(), out = out))
  expect_false(capture$resultat$ok)
  expect_identical(capture$resultat$ressources$raison[capture$resultat$ressources$ressource == "b"],
    "ressource_attendue_absente")
})

test_that("operator command returns zero on OK and non-zero on refusal without a database", {
  sortie <- artefacts_fixture_sortie_scalaire()
  lock <- tempfile("preflight-lock-", fileext = ".json")
  on.exit(unlink(c(sortie, lock), recursive = TRUE), add = TRUE)
  digests <- lire_digests_source(file.path(sortie, NOM_DIGESTS))
  ecrire_lock(digests, lock)
  local_mocked_bindings(refus_aedar_adoption = function(...) NULL)

  ok <- capture_sortie_preflight(function(out)
    executer_preflight_sortie(sortie, lock = lock, out = out))
  expect_identical(ok$resultat, 0L)
  expect_match(ok$sortie, "preflight=OK", fixed = TRUE)

  derive <- digests
  derive[[1L]]$sha256 <- paste(rep("f", 64), collapse = "")
  ecrire_lock(derive, lock)
  refuse <- capture_sortie_preflight(function(out)
    executer_preflight_sortie(sortie, lock = lock, out = out))
  expect_identical(refuse$resultat, 1L)
  expect_match(refuse$sortie, "preflight=REFUSED", fixed = TRUE)

  script <- normalizePath(testthat::test_path("..", "..", "scripts",
    "verifier-sortie-adoptable.R"), winslash = "/", mustWork = TRUE)
  code <- paste(readLines(script, warn = FALSE), collapse = "\n")
  expect_true(grepl("executer_preflight_sortie(args)", code, fixed = TRUE))
  expect_true(grepl("quit(save = \"no\", status = statut)", code, fixed = TRUE))
  expect_false(grepl("dbConnect|DBI::|RPostgres", code))
})
