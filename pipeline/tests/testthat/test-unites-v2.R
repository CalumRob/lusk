# test-unites-v2 ----------------------------------------------------------------
# Table unique des unités v2 (#1366 Q4, owner 2026-12-15) : le fichier
# `app/src/contenu/unites-v2.json`, lu par l'app et par `publish`, et le refus
# bruyant d'une unité absente AVANT toute connexion à la base. Aucun test ici
# n'ouvre de base.

test_that("la table unique des unités v2 porte les échelles attendues", {
  unites <- lire_unites_v2()
  expect_true(all(c("%", "hab/km\u00b2", "\u2030/an", "km / 1 000 hab.",
                    "places / 1 000 hab", "\u20ac/m\u00b2",
                    "types d\u2019\u00e9quipements") %in% names(unites)))
  expect_identical(unname(unites[["%"]]), 100)
  expect_identical(unname(unites[["\u2030/an"]]), 1000)
  expect_identical(unname(unites[["km / 1 000 hab."]]), 1000)
  expect_identical(unname(unites[["places / 1 000 hab"]]), 1000)
  expect_identical(unname(unites[["hab/km\u00b2"]]), 1)
  expect_identical(unname(unites[["\u20ac/m\u00b2"]]), 1)
  expect_identical(unname(unites[["types d\u2019\u00e9quipements"]]), 1)
})

test_that("la garde d'unité accepte une unité de la table et refuse une inconnue", {
  expect_silent(verifier_unite_descripteur_v2(list(resource_id = "x", unit = "%")))
  expect_error(
    verifier_unite_descripteur_v2(list(resource_id = "x", unit = "unités")),
    "unité inconnue")
  expect_error(
    verifier_unite_descripteur_v2(list(resource_id = "x", unit = NULL)),
    "unité inconnue")
})

test_that("publish refuse une unité absente de la table avant toute connexion", {
  # Un port fermé : si `publish` ouvrait une connexion avant la garde d'unité,
  # l'erreur serait une erreur de connexion, pas « unité inconnue ».
  withr::local_envvar(c(LUSK_V2_HOST = "127.0.0.1", LUSK_V2_PORT = "1"))
  repertoire <- tempfile("unites-v2-rep-")
  dossier <- file.path(repertoire, "ressource_inconnue")
  dir.create(dossier, recursive = TRUE)
  hash <- paste(rep("a", 64L), collapse = "")
  writeLines("", file.path(dossier, paste0(hash, ".parquet")))
  descripteur <- list(
    resource_id = "ressource_inconnue",
    unit = "unité-inventée",
    composable = FALSE,
    axes = list(),
    target_set = "tous_territoires",
    sources = list(),
    source_sets = list(1L),
    reference_version = "ref-fixture",
    derivation = list(),
    combinaison = "somme"
  )
  writeLines(
    jsonlite::toJSON(descripteur, auto_unbox = TRUE, null = "null"),
    file.path(dossier, paste0(hash, ".descriptor.json")),
    useBytes = TRUE)
  writeLines(hash, file.path(dossier, "courant.txt"))

  expect_error(
    publier_ressource_v2("ressource_inconnue", repertoire = repertoire),
    "unité inconnue")
  expect_error(
    publier_ressource_v2("ressource_inconnue", repertoire = repertoire,
                         dry_run = TRUE),
    "unité inconnue")
})
