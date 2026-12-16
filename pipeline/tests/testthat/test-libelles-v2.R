# Table des libellés v2 et garde de publication (#1366 Q8, #1502) — palier 1,
# sans base : le lecteur de la table, le refus nommant chaque identifiant
# manquant, et `publier_ressource_v2` qui refuse avant toute connexion.

test_that("la table des libellés v2 couvre les 44 ressources, axes et clés", {
  libelles <- lire_libelles_v2()
  expect_length(libelles, 44L)
  defauts <- character(0)
  for (rid in names(libelles)) {
    entree <- libelles[[rid]]
    if (!libelle_v2_renseigne(entree$libelle)) {
      defauts <- c(defauts, paste0(rid, " (ressource)"))
    }
    axes <- if (is.list(entree$axes)) entree$axes else list()
    for (nom in names(axes)) {
      axe <- axes[[nom]]
      if (!libelle_v2_renseigne(axe$libelle)) {
        defauts <- c(defauts, paste(rid, nom, sep = "."))
      }
      cles <- if (is.list(axe$cles)) axe$cles else list()
      for (cle in names(cles)) {
        if (!libelle_v2_renseigne(cles[[cle]])) {
          defauts <- c(defauts, paste(rid, nom, cle, sep = "."))
        }
      }
    }
  }
  expect_identical(defauts, character(0))
  # Quelques libellés existants repris, et le registre TYPEQU officiel.
  expect_identical(libelles$distribution_dpe$libelle,
                   "Distribution des étiquettes DPE (A à G)")
  expect_identical(libelles$structure_age$axes$tranche$cles[["15_24"]],
                   "15 à 24 ans")
  expect_identical(libelles$aedar_part$axes$typequ$cles[["A104"]],
                   "GENDARMERIE")
  expect_true("ensemble" %in% names(libelles$aedar_moyenne$axes$typequ$cles))
  expect_false("ensemble" %in% names(libelles$aedar_distribution$axes$typequ$cles))
})

test_that("un descripteur complet dont les identifiants sont libellés passe", {
  descripteur <- list(
    resource_id = "distribution_dpe",
    axes = list(list(name = "classe_dpe", keys = LETTERS[1:7])))
  expect_true(verifier_libelles_descripteur_v2(descripteur))
  descripteur_age <- list(
    resource_id = "structure_age",
    axes = list(list(name = "tranche", keys = c("lt15", "80_plus")),
                list(name = "sexe", keys = c("F", "M"))))
  expect_true(verifier_libelles_descripteur_v2(descripteur_age))
})

test_that("le refus nomme la ressource, l'axe et chaque clé manquants", {
  descripteur <- list(
    resource_id = "inconnue_1502",
    axes = list(list(name = "axe_inconnu", keys = c("k1", "k2"))))
  message <- tryCatch(
    verifier_libelles_descripteur_v2(descripteur),
    error = function(e) conditionMessage(e))
  expect_match(message, "libellés v2 manquants", fixed = TRUE)
  expect_match(message, "ressource « inconnue_1502 »", fixed = TRUE)
  expect_match(message, "axe « axe_inconnu »", fixed = TRUE)
  expect_match(message, "clé « axe_inconnu:k1 »", fixed = TRUE)
  expect_match(message, "clé « axe_inconnu:k2 »", fixed = TRUE)
})

test_that("un axe ou une clé sans libellé est refusé, chaque manquant nommé", {
  libelles <- lire_libelles_v2()
  libelles$distribution_dpe$libelle <- " "
  libelles$distribution_dpe$axes$classe_dpe$libelle <- ""
  libelles$distribution_dpe$axes$classe_dpe$cles[["C"]] <- ""
  descripteur <- list(
    resource_id = "distribution_dpe",
    axes = list(list(name = "classe_dpe", keys = c("A", "C"))))
  message <- tryCatch(
    verifier_libelles_descripteur_v2(descripteur, libelles = libelles),
    error = function(e) conditionMessage(e))
  expect_match(message, "ressource « distribution_dpe »", fixed = TRUE)
  expect_match(message, "axe « classe_dpe »", fixed = TRUE)
  expect_match(message, "clé « classe_dpe:C »", fixed = TRUE)
  expect_false(grepl("classe_dpe:A", message, fixed = TRUE))

  # clé absente de la table réelle
  message <- tryCatch(
    verifier_libelles_descripteur_v2(list(
      resource_id = "distribution_dpe",
      axes = list(list(name = "classe_dpe", keys = c("A", "Z"))))),
    error = function(e) conditionMessage(e))
  expect_match(message, "clé « classe_dpe:Z »", fixed = TRUE)
  expect_false(grepl("classe_dpe:A", message, fixed = TRUE))
})

test_that("publish refuse un descripteur dont une clé n'est pas libellée, sans base", {
  repertoire <- tempfile("libelles-v2-rep-")
  dossier <- file.path(repertoire, "distribution_dpe")
  dir.create(dossier, recursive = TRUE)
  hash <- paste(rep("a", 64L), collapse = "")
  writeLines("", file.path(dossier, paste0(hash, ".parquet")))
  descripteur <- list(
    resource_id = "distribution_dpe",
    axes = list(list(name = "classe_dpe", keys = c("A", "Z"))))
  writeLines(
    jsonlite::toJSON(descripteur, auto_unbox = TRUE),
    file.path(dossier, paste0(hash, ".descriptor.json")))
  writeLines(hash, file.path(dossier, "courant.txt"))

  expect_error(
    publier_ressource_v2("distribution_dpe", repertoire = repertoire),
    "classe_dpe:Z", fixed = TRUE)
  expect_error(
    publier_ressource_v2("distribution_dpe", repertoire = repertoire,
                         dry_run = TRUE),
    "libellés v2 manquants", fixed = TRUE)
})
