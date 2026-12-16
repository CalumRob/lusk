# Helper partagé de contenu app (#1502/#1503, #1366) : une seule résolution de
# chemin et lecture JSON pour `libelles-v2.json` et `unites-v2.json`, et une
# seule variable d'override de dossier (`LUSK_CONTENU_V2_DIR`).

test_that("le helper trouve les tables de contenu de l'app depuis le dépôt", {
  chemin_libelles <- chemin_contenu_app_json_v2("libelles-v2.json")
  chemin_unites <- chemin_contenu_app_json_v2("unites-v2.json")
  expect_true(file.exists(chemin_libelles))
  expect_true(file.exists(chemin_unites))
  expect_match(chemin_libelles, "libelles-v2\\.json$")
  expect_match(chemin_unites, "unites-v2\\.json$")
  expect_identical(chemin_contenu_app_json_v2("x.json", chemin = "mon/x.json"),
                   "mon/x.json")
})

test_that("le helper lit un JSON et refuse un fichier absent ou illisible", {
  dossier <- tempfile("contenu-app-v2-")
  dir.create(dossier, recursive = TRUE)
  writeLines('{"a": 1}', file.path(dossier, "ok.json"))
  expect_identical(as.numeric(unlist(lire_contenu_app_json_v2(
    "ok.json", chemin = file.path(dossier, "ok.json"),
    simplifyVector = TRUE))), 1)
  expect_error(lire_contenu_app_json_v2(
    "absent.json", chemin = file.path(dossier, "absent.json")),
    "introuvable")
  writeLines("{pas du json", file.path(dossier, "bad.json"))
  expect_error(lire_contenu_app_json_v2(
    "bad.json", chemin = file.path(dossier, "bad.json")),
    "illisible")
})

test_that("LUSK_CONTENU_V2_DIR est l'unique override de dossier des deux tables", {
  dossier <- tempfile("contenu-app-v2-env-")
  dir.create(dossier, recursive = TRUE)
  writeLines('{"ressources": {"x": {"libelle": "X", "axes": {}}}}',
             file.path(dossier, "libelles-v2.json"))
  writeLines('{"unité": 100}', file.path(dossier, "unites-v2.json"))
  withr::local_envvar(LUSK_CONTENU_V2_DIR = dossier)
  expect_identical(chemin_contenu_app_json_v2("libelles-v2.json"),
                   file.path(dossier, "libelles-v2.json"))
  expect_identical(lire_libelles_v2()$x$libelle, "X")
  expect_identical(unname(lire_unites_v2()[["unité"]]), 100)
})
