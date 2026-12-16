# Table des libellés v2 et garde de publication (#1366 Q8, #1502) — palier 1,
# sans base : le lecteur de la table, le refus nommant chaque identifiant
# manquant, et `publier_forme_v2` / `publier_ressource_v2` qui refusent avant
# toute écriture ou connexion.

test_that("la table des libellés v2 couvre les 46 ressources, axes et clés", {
  libelles <- lire_libelles_v2()
  expect_length(libelles, 46L)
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
  expect_false("ensemble" %in%
                 names(libelles$aedar_moyenne$axes$typequ$cles))
  expect_false("ensemble" %in%
                 names(libelles$aedar_part$axes$typequ$cles))
  expect_false("ensemble" %in% names(libelles$aedar_distribution$axes$typequ$cles))
  # #1522 : les deux synthèses portent leurs libellés et axes horizon × mode.
  expect_identical(libelles$aedar_volume$libelle,
                   "Volume d’équipements accessibles")
  expect_identical(libelles$aedar_diversite$libelle,
                   "Diversité des équipements accessibles")
  expect_identical(names(libelles$aedar_volume$axes), c("horizon", "mode"))
  expect_identical(names(libelles$aedar_diversite$axes), c("horizon", "mode"))
  expect_false("transit_gain" %in%
                 names(libelles$aedar_volume$axes$mode$cles))
  expect_false("transit_gain" %in%
                 names(libelles$aedar_diversite$axes$mode$cles))
})

test_that("les libellés A17 reprennent le vocabulaire officiel INSEE", {
  libelles <- lire_libelles_v2()
  cles <- libelles$structure_etablissements$axes$activite$cles
  expect_identical(names(cles), names(VOCABULAIRE_NA17_OFFICIEL))
  normaliser <- function(x) {
    gsub("'", "’", gsub("[[:space:]]+", " ", trimws(x)))
  }
  attendu <- stats::setNames(normaliser(unname(VOCABULAIRE_NA17_OFFICIEL)),
                             names(VOCABULAIRE_NA17_OFFICIEL))
  expect_identical(vapply(cles, identity, ""), attendu)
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
  # Un resource_id absent ou mal formé est un refus bruyant, pas un id vide.
  expect_error(verifier_libelles_descripteur_v2(list(axes = list())),
               "resource_id", fixed = TRUE)
  expect_error(verifier_libelles_descripteur_v2(list(resource_id = NULL)),
               "resource_id", fixed = TRUE)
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
  # Avec une table fournie en mémoire, aucun chemin de fichier n'est cité.
  expect_false(grepl("libelles-v2.json", message, fixed = TRUE))

  # clé absente de la table réelle
  message <- tryCatch(
    verifier_libelles_descripteur_v2(list(
      resource_id = "distribution_dpe",
      axes = list(list(name = "classe_dpe", keys = c("A", "Z"))))),
    error = function(e) conditionMessage(e))
  expect_match(message, "clé « classe_dpe:Z »", fixed = TRUE)
  expect_false(grepl("classe_dpe:A", message, fixed = TRUE))
})

# Un descripteur JSON complet et valide pour la lecture PR1 (non composable).
descripteur_fixture_json <- function(resource_id = "distribution_dpe",
                                     axes = list(list(name = "classe_dpe",
                                                      keys = c("A", "Z")))) {
  list(
    resource_id = resource_id, unit = "%", composable = FALSE, axes = axes,
    valid_combinations = NULL, target_set = "tous_territoires",
    reference_version = "test-v1",
    derivation = list(commune = list(mode = "source"),
                      epci = list(mode = "sum"),
                      departement = list(mode = "sum"),
                      region = list(mode = "sum")),
    combinaison = "somme",
    sources = list(list(source_id = "source_fixture", vintage_id = "v1",
                        observation_date = NULL, publication_date = NULL,
                        license = NULL, attribution = "Fixture",
                        url = "https://example.test/source")),
    source_sets = list(1L))
}

ecrire_forme_fixture_libelles <- function(descripteur) {
  dossier <- tempfile("libelles-v2-forme-")
  dir.create(dossier, recursive = TRUE)
  parquet <- file.path(dossier, "forme.parquet")
  writeBin(as.raw(1:4), parquet)
  writeLines(jsonlite::toJSON(descripteur, auto_unbox = TRUE, null = "null"),
             file.path(dossier, "forme.descriptor.json"))
  parquet
}

test_that("publier_forme_v2 et publish refusent avant toute connexion", {
  # `publier_forme_v2` est le chemin commun : descripteur invalide ou libellé
  # manquant refusent avant la transaction (con NULL ne peut pas être touché).
  chemin <- ecrire_forme_fixture_libelles(descripteur_fixture_json())
  expect_error(publier_forme_v2(NULL, chemin), "classe_dpe:Z", fixed = TRUE)
  expect_error(publier_forme_v2(NULL, chemin),
               "libellés v2 manquants", fixed = TRUE)

  sans_id <- descripteur_fixture_json()
  sans_id$resource_id <- NULL
  chemin <- ecrire_forme_fixture_libelles(sans_id)
  expect_error(publier_forme_v2(NULL, chemin), "resource_id", fixed = TRUE)

  id_vide <- descripteur_fixture_json(resource_id = "")
  chemin <- ecrire_forme_fixture_libelles(id_vide)
  expect_error(publier_forme_v2(NULL, chemin), "resource_id", fixed = TRUE)

  id_vecteur <- descripteur_fixture_json()
  id_vecteur$resource_id <- c("densite", "autre")
  chemin <- ecrire_forme_fixture_libelles(id_vecteur)
  expect_error(publier_forme_v2(NULL, chemin), "resource_id", fixed = TRUE)

  id_invalide <- descripteur_fixture_json(resource_id = "PAS UN SLUG")
  chemin <- ecrire_forme_fixture_libelles(id_invalide)
  expect_error(publier_forme_v2(NULL, chemin), "resource_id", fixed = TRUE)

  # L'id demandé doit être celui du descripteur.
  chemin <- ecrire_forme_fixture_libelles(
    descripteur_fixture_json(resource_id = "distribution_dpe",
                             axes = list(list(name = "classe_dpe",
                                              keys = letters[1:7]))))
  expect_error(
    publier_forme_v2(NULL, chemin, resource_id_attendu = "densite"),
    "le descripteur annonce", fixed = TRUE)

  # `publier_ressource_v2` (CLI `publish` / `--dry-run`) refuse son chemin
  # dédié sans base également (le dossier n'a qu'un .parquet factice).
  repertoire <- tempfile("libelles-v2-rep-")
  dossier <- file.path(repertoire, "distribution_dpe")
  dir.create(dossier, recursive = TRUE)
  hash <- paste(rep("a", 64L), collapse = "")
  writeBin(as.raw(1:4), file.path(dossier, paste0(hash, ".parquet")))
  writeLines(
    jsonlite::toJSON(descripteur_fixture_json(), auto_unbox = TRUE,
                     null = "null"),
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
