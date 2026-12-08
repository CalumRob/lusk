# Cascade/dependency seam (#1138) updated by #1340.
# distribution_dpe is an ordinary detail-backed declared profile: applying
# part_passoires does NOT cascade to it, and the reverse. No scalar-backed
# dependency facts version is recorded or verified.

fixture_cascade_magasin <- function(root) {
  projection <- artefacts_fixture_scalar_indicator(
    "part_passoires", "dpe_22", c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30))
  reference <- artefacts_fixture_reference()
  handler <- REGISTRE_FORMES_RESSOURCE[["scalar"]]
  comparaison <- comparaison_scalaire_ressource(projection, "part_passoires", reference)
  contenu <- contenu_artefact(faits_forme(handler, projection), projection$descriptors,
                              projection$provenance, comparaison)
  digests <- artefacts_fixture_digests("dpe_22")
  scalar <- ecrire_artefact_ressource("part_passoires", "scalar", contenu,
    digests_lignage = digests_lignage_ressource("dpe_22", digests), root = root)
  profil <- artefacts_fixture_profile_artefact(root = root)
  list(
    builds = data.frame(ressource = c("part_passoires", "distribution_dpe"),
      forme = c("scalar", "declared_profile"),
      version = c(scalar$version, profil$version), stringsAsFactors = FALSE),
    lock = c(stats::setNames(list(list(sha256 = "sha256-dpe_22",
      acquired_at = "2026-01-01")), "dpe_22"), profil$lock),
    versions = c(part_passoires = scalar$version, distribution_dpe = profil$version))
}

fixture_cascade_apply <- function(root, ids, magasin) {
  appels <- list(); transactions <- 0L
  registry <- REGISTRE_FORMES_RESSOURCE
  registry$scalar$remplacer <- function(con, ressource, rows, version, ..., artefacts = NULL) {
    appels[[length(appels) + 1L]] <<- list(forme = "scalar", ressource = ressource,
      version = version, artefacts = artefacts)
    invisible(NULL)
  }
  registry$declared_profile$remplacer <- function(con, ressource, rows, version, ..., artefacts = NULL) {
    appels[[length(appels) + 1L]] <<- list(forme = "declared_profile", ressource = ressource,
      version = version, artefacts = artefacts)
    invisible(NULL)
  }
  local_mocked_bindings(
    lire_listing_live_registre = function(con) data.frame(ressource = character(),
      version = character()),
    ecrire_recette_ressource = function(...) invisible(TRUE),
    ecrire_recette_locale = function(recette, dir = NULL) "x.json",
    REGISTRE_FORMES_RESSOURCE = registry)
  local_mocked_bindings(
    dbWithTransaction = function(con, expr) { transactions <<- transactions + 1L; force(expr) },
    dbExecute = function(con, sql, params = list()) 1L,
    dbGetQuery = function(con, sql, params = list()) {
      if (grepl("information_schema.columns", sql, fixed = TRUE))
        return(data.frame(installed = 1L))
      if (grepl("table_publication WHERE table_name='territory_reference'", sql, fixed = TRUE))
        return(data.frame(content_version = "reference-v1"))
      data.frame()
    }, .package = "DBI")
  resultat <- apply_publication(ids, root = root, registre = magasin$lock,
                                con = structure(list(), class = "mock"))
  list(appels = appels, transactions = transactions, resultat = resultat)
}

test_that("apply part_passoires does not cascade to the DPE profile (#1340)", {
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  magasin <- fixture_cascade_magasin(root)
  r <- fixture_cascade_apply(root, "part_passoires", magasin)
  expect_identical(r$transactions, 1L)
  expect_identical(vapply(r$appels, `[[`, character(1), "ressource"), "part_passoires")
  expect_identical(r$resultat$cascade, "part_passoires")
  expect_false(any(vapply(r$appels, `[[`, character(1), "forme") == "declared_profile"))
})

test_that("applying an independent scalar never touches the DPE profile", {
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  magasin <- fixture_cascade_magasin(root)
  # A second scalar with no dependent profile.
  projection <- artefacts_fixture_scalar_indicator("densite", "census_densite", rep(1L, 10))
  handler <- REGISTRE_FORMES_RESSOURCE[["scalar"]]
  contenu <- contenu_artefact(faits_forme(handler, projection), projection$descriptors,
                              projection$provenance, NULL)
  ecrire_artefact_ressource("densite", "scalar", contenu,
    digests_lignage = digests_lignage_ressource("census_densite",
      artefacts_fixture_digests("census_densite")), root = root)
  magasin$lock <- c(magasin$lock, stats::setNames(list(list(sha256 = "sha256-census_densite",
    acquired_at = "2026-01-01")), "census_densite"))
  r <- fixture_cascade_apply(root, "densite", magasin)
  expect_identical(vapply(r$appels, `[[`, character(1), "ressource"), "densite")
  expect_false(any(vapply(r$appels, `[[`, character(1), "forme") == "declared_profile"))
})

test_that("splitter builds DPE as an ordinary detail-backed profile with no scalar dependency (#1340)", {
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  scalaire <- artefacts_fixture_scalar_indicator(
    "part_passoires", "dpe_22", c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30))
  profils <- artefacts_fixture_profile_projections()
  projections <- list(scalar = list(part_passoires = scalaire),
                      declared_profile = profils)
  resultat <- splitter_sortie(tempdir(), root = root, projections = projections,
    reference = artefacts_fixture_reference(), digests = artefacts_fixture_all_digests())
  version <- resultat$version[resultat$ressource == "distribution_dpe"]
  artefact <- lire_artefact_ressource("distribution_dpe", version, root = root)
  expect_null(artefact$contenu$descriptor[["comparison_scalar"]])
  expect_null(artefact$contenu$descriptor[["required_scalar_version"]])
  expect_identical(artefact$contenu$descriptor$comparison_detail, "A")
})

test_that("applying a profile with no scalar dependency touches only that profile", {
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  profil <- artefacts_fixture_profile_artefact(root = root, owner = "reseaux",
    comparison_detail = "d1")
  r <- fixture_cascade_apply(root, "reseaux",
    list(lock = profil$lock, versions = c(reseaux = profil$version)))
  expect_identical(vapply(r$appels, `[[`, character(1), "ressource"), "reseaux")
  expect_identical(vapply(r$appels, `[[`, character(1), "forme"), "declared_profile")
  expect_identical(r$transactions, 1L)
})
