# test-split-enaf-artificialisation-transitoire ----------------------------------
# TRANSITOIRE (#1424 S7 P5, à supprimer dans le commit de bascule) : la preuve
# d'extraction des nouveaux bruts/agrégats contre le bundle ENCORE VIVANT
# (construire_donnees_milieux / construire_territoires_milieux dans ocsge.R).
# Chaque nouvel objet est comparé par identical() à la tranche correspondante
# de la sortie du bundle, sur des fixtures couvrant : le fixture sans OCS-GE,
# le fixture territorial OCS-GE complet (patchs compris), la commune île hors
# couverture Cerema au niveau BRUT, la commune absente de la table OCS-GE, la
# couverture (hors-couverture exclue / NA couverte empoisonnante) et les
# bords de la fenêtre du bracket (créneau glissant, fenêtre vide).
# La couverture permanente est redistribuée dans test-consoenaf.R,
# test-brut-consoenaf.R, test-population-bracket.R, test-agregats-enaf.R,
# test-agregats-artificialisation.R et les tests de ressources.

# --- 1. Fixture sans OCS-GE (le chemin archives absentes) ---------------------

test_that("TRANSITOIRE : brut_consoenaf, bracket et agregats_enaf identiques au bundle (fixture sans OCS-GE)", {
  cache <- tempfile("cache-transitoire-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  file.copy(testthat::test_path("fixtures", "consoenaf-fixture.csv"),
            file.path(cache, "conso-com.csv"), overwrite = TRUE)
  copier_fixture_serie_historique(cache)
  local_mocked_bindings(lire_epci = function(chemin) base_epci_milieux,
                        .package = "lusk")

  ancien <- construire_donnees_milieux(cache = cache,
                                       sortie = tempfile(fileext = ".rds"))
  brut_conso <- construire_brut_consoenaf(cache = cache,
                                          sortie = tempfile(fileext = ".rds"))
  bracket <- construire_brut_population_bracket(
    cache = cache, sortie = tempfile(fileext = ".rds"))
  brut_etats <- construire_brut_etats_ocsge(cache = cache,
                                            sortie = tempfile(fileext = ".rds"))

  # le brut consommation = la tranche consommation des communes du bundle
  expect_identical(brut_conso, ancien[, names(brut_conso)])
  # la branche archives absentes : le brut des états = l'identité seule
  expect_identical(brut_etats, ancien[, names(brut_etats)])
  expect_false(any(c("artif_m2", "artif_m3") %in% names(brut_etats)))
  # le bracket = pop/millesimes des communes du bundle (triés par code des
  # deux côtés : l'ordre des lignes n'est pas le contrat, les valeurs si)
  colonnes_bracket <- c("code", "pop_debut", "pop_fin",
                        "millesime_debut", "millesime_fin")
  ancien_trie <- ancien[order(ancien$code), colonnes_bracket]
  bracket_trie <- bracket[order(bracket$code), ]
  rownames(ancien_trie) <- NULL; rownames(bracket_trie) <- NULL
  expect_identical(bracket_trie, ancien_trie)

  squelette <- squelette_canonique_depuis_communes_test(
    ancien, dplyr::coalesce(ancien$naf11art25, 0))
  ancien_agg <- construire_territoires_milieux(ancien, squelette)

  nouvel_enaf <- construire_agregats_enaf(brut_conso, bracket, squelette)
  expect_identical(nouvel_enaf, ancien_agg[, names(nouvel_enaf)])

  nouvel_artif <- construire_agregats_artificialisation(
    brut_etats, bracket, squelette)
  expect_identical(nouvel_artif, ancien_agg[, names(nouvel_artif)])
  expect_false(any(c("artif_m2", "artif_m3") %in% names(nouvel_artif)))
})

# --- 2. Fixture territorial OCS-GE complet ------------------------------------

test_that("TRANSITOIRE : brut_etats_ocsge et les deux agregats identiques au bundle (fixture OCS-GE complet)", {
  cache <- cache_ocsge_milieux()
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  local_mocked_bindings(lire_epci = function(chemin) base_epci_milieux_ocsge,
                        .package = "lusk")

  ancien <- construire_donnees_milieux(cache = cache,
                                       sortie = tempfile(fileext = ".rds"))
  brut_conso <- construire_brut_consoenaf(cache = cache,
                                          sortie = tempfile(fileext = ".rds"))
  brut_etats <- construire_brut_etats_ocsge(cache = cache,
                                            sortie = tempfile(fileext = ".rds"))
  bracket <- construire_brut_population_bracket(
    cache = cache, sortie = tempfile(fileext = ".rds"))

  expect_identical(brut_conso, ancien[, names(brut_conso)])
  expect_identical(brut_etats, ancien[, names(brut_etats)])

  colonnes_bracket <- c("code", "pop_debut", "pop_fin",
                        "millesime_debut", "millesime_fin")
  ancien_trie <- ancien[order(ancien$code), colonnes_bracket]
  bracket_trie <- bracket[order(bracket$code), ]
  rownames(ancien_trie) <- NULL; rownames(bracket_trie) <- NULL
  expect_identical(bracket_trie, ancien_trie)

  squelette <- squelette_canonique_depuis_communes_test(
    ancien, dplyr::coalesce(ancien$naf11art25, 0))
  ancien_agg <- construire_territoires_milieux(ancien, squelette)

  nouvel_enaf <- construire_agregats_enaf(brut_conso, bracket, squelette)
  expect_identical(nouvel_enaf, ancien_agg[, names(nouvel_enaf)])

  nouvel_artif <- construire_agregats_artificialisation(
    brut_etats, bracket, squelette)
  expect_identical(nouvel_artif, ancien_agg[, names(nouvel_artif)])
})

# --- 3. Île hors couverture Cerema au niveau brut ------------------------------

test_that("TRANSITOIRE : une commune de la base absente du fichier Cerema — brut_consoenaf identique au bundle (couvert FALSE)", {
  cache <- tempfile("cache-transitoire-ile-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  file.copy(testthat::test_path("fixtures", "consoenaf-fixture.csv"),
            file.path(cache, "conso-com.csv"), overwrite = TRUE)
  copier_fixture_serie_historique(cache)
  # la série couvre l'île (le recensement la mesure) — appendue au fixture
  serie_fichier <- file.path(dossier_extrait_cache(cache),
                             NOM_FICHIER_SERIE_HISTORIQUE)
  cat("COM;22099;_T;_T;POP;A;A;2017;100\nCOM;22099;_T;_T;POP;A;A;2023;120\n",
      file = serie_fichier, append = TRUE)
  base_ile <- dplyr::bind_rows(
    base_epci_milieux,
    tibble::tribble(~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
                    "22099", "Commune Ile", "200000001", "EPCI X", "22", "53"))
  local_mocked_bindings(lire_epci = function(chemin) base_ile,
                        .package = "lusk")

  ancien <- construire_donnees_milieux(cache = cache,
                                       sortie = tempfile(fileext = ".rds"))
  brut_conso <- construire_brut_consoenaf(cache = cache,
                                          sortie = tempfile(fileext = ".rds"))
  expect_identical(brut_conso, ancien[, names(brut_conso)])
  ile <- brut_conso[brut_conso$code == "22099", ]
  expect_equal(nrow(ile), 1L)
  expect_false(ile$consoenaf_couvert)
  expect_true(is.na(ile$naf21art25))
  expect_true(is.na(ile$surfcom2025))
  # l'île est aussi dans le nouveau brut des états (identité seule ici)
  brut_etats <- construire_brut_etats_ocsge(cache = cache,
                                            sortie = tempfile(fileext = ".rds"))
  expect_identical(brut_etats, ancien[, names(brut_etats)])
  expect_true("22099" %in% brut_etats$code)
})

# --- 4. Commune absente de la table OCS-GE agrégée ------------------------------

test_that("TRANSITOIRE : une commune sans polygone d'état garde NA — brut_etats_ocsge identique au bundle", {
  cache <- cache_ocsge_milieux()
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  # le référentiel géométrique du cache perd 29003 : aucun polygone d'état ne
  # peut lui être agrégé — son état doit rester NA (jamais un 0 inventé)
  unlink(file.path(cache, "communes_limites.geojson"))
  codes_sans <- setdiff(names(grille_communes_ocsge), "29003")
  sf::st_write(fixture_limites_ocsge(codes_sans),
               file.path(cache, "communes_limites.geojson"), quiet = TRUE)
  local_mocked_bindings(lire_epci = function(chemin) base_epci_milieux_ocsge,
                        .package = "lusk")

  ancien <- construire_donnees_milieux(cache = cache,
                                       sortie = tempfile(fileext = ".rds"))
  brut_etats <- construire_brut_etats_ocsge(cache = cache,
                                            sortie = tempfile(fileext = ".rds"))
  expect_identical(brut_etats, ancien[, names(brut_etats)])
  ligne <- brut_etats[brut_etats$code == "29003", ]
  expect_equal(nrow(ligne), 1L)
  expect_true(is.na(ligne$artif_m2))
  expect_true(is.na(ligne$artif_m3))
})

# --- 5. Tables à la main : couverture et NA couverte ----------------------------

# La même table de communes découpée en trois bruts à la main ; la colonne
# conso_fenetre de l'ancien est posée à la somme de fenêtre des annuels
# (naf17art18 seul annuel de la fenêtre 2017-2023 parmi les colonnes).
transitoire_tables_main <- function(communes) {
  list(
    brut_conso = communes[, c("code", "nom", "departement", "epci", "nom_epci",
                              "consoenaf_couvert", "naf11art12", "naf17art18",
                              "naf11art25", "naf21art25", "surfcom2025")],
    bracket = communes[, c("code", "pop_debut", "pop_fin",
                           "millesime_debut", "millesime_fin")],
    brut_etats = communes[, c("code", "nom", "departement", "epci", "nom_epci",
                              "artif_m2", "artif_m3")]
  )
}

test_that("TRANSITOIRE : agregats identiques au bundle sur tables a la main — ile hors couverture exclue des sommes conso", {
  ancien <- tibble::tibble(
    code = c("22001", "22099", "29001"),
    nom = c("Commune A1", "Commune Ile", "Commune B"),
    departement = c("22", "22", "29"),
    epci = c("200000001", "200000001", "200000002"),
    nom_epci = c("EPCI X", "EPCI X", "EPCI Y"),
    consoenaf_couvert = c(TRUE, FALSE, TRUE),
    naf11art12 = c(10, NA_real_, 20),
    naf17art18 = c(400, NA_real_, 800),
    naf11art25 = c(1000, NA_real_, 2000),
    naf21art25 = c(100, NA_real_, 200),
    surfcom2025 = c(1000000, NA_real_, 2000000),
    conso_fenetre = c(400, NA_real_, 800),
    pop_debut = c(1000, 100, 2000),
    pop_fin = c(1100, 120, 2100),
    millesime_debut = 2017L, millesime_fin = 2023L,
    artif_m2 = c(200, 50, 400), artif_m3 = c(300, 60, 500)
  )
  tables <- transitoire_tables_main(ancien)
  squelette <- squelette_canonique_depuis_communes_test(
    ancien, dplyr::coalesce(ancien$naf11art25, 0))
  ancien_agg <- construire_territoires_milieux(ancien, squelette)

  nouvel_enaf <- construire_agregats_enaf(
    tables$brut_conso, tables$bracket, squelette)
  expect_identical(nouvel_enaf, ancien_agg[, names(nouvel_enaf)])

  nouvel_artif <- construire_agregats_artificialisation(
    tables$brut_etats, tables$bracket, squelette)
  expect_identical(nouvel_artif, ancien_agg[, names(nouvel_artif)])
})

test_that("TRANSITOIRE : agregats identiques au bundle sur tables a la main — NA couverte empoisonne son niveau", {
  ancien <- tibble::tibble(
    code = c("22001", "22002", "29001"),
    nom = c("Commune A1", "Commune NA", "Commune B"),
    departement = c("22", "22", "29"),
    epci = c("200000001", "200000001", "200000002"),
    nom_epci = c("EPCI X", "EPCI X", "EPCI Y"),
    consoenaf_couvert = c(TRUE, TRUE, TRUE),
    naf11art12 = c(10, NA_real_, 20),
    naf17art18 = c(400, NA_real_, 800),
    naf11art25 = c(1000, NA_real_, 2000),
    naf21art25 = c(100, NA_real_, 200),
    surfcom2025 = c(1000000, 500000, 2000000),
    conso_fenetre = c(400, NA_real_, 800),
    pop_debut = c(1000, 500, 2000),
    pop_fin = c(1100, 550, 2100),
    millesime_debut = 2017L, millesime_fin = 2023L,
    artif_m2 = c(200, 70, 400), artif_m3 = c(300, 80, 500)
  )
  tables <- transitoire_tables_main(ancien)
  squelette <- squelette_canonique_depuis_communes_test(
    ancien, dplyr::coalesce(ancien$naf11art25, 0))
  ancien_agg <- construire_territoires_milieux(ancien, squelette)

  nouvel_enaf <- construire_agregats_enaf(
    tables$brut_conso, tables$bracket, squelette)
  expect_identical(nouvel_enaf, ancien_agg[, names(nouvel_enaf)])

  nouvel_artif <- construire_agregats_artificialisation(
    tables$brut_etats, tables$bracket, squelette)
  expect_identical(nouvel_artif, ancien_agg[, names(nouvel_artif)])
})

# --- 6. Bords de la fenêtre du bracket ------------------------------------------

test_that("TRANSITOIRE : fenetre glissante — agregats_enaf identique au bundle quand conso_fenetre est posee sur la somme de fenetre", {
  # bracket 2019-2023 : seuls naf19art20 et naf22art23 entrent (2017 avant,
  # 2023 hors [debut, fin)) ; les décompositions art19hab20 ne comptent pas.
  ancien <- tibble::tibble(
    code = c("22001", "22099"),
    nom = c("Commune A1", "Commune Ile"),
    departement = c("22", "22"),
    epci = c("200000001", "200000001"),
    nom_epci = c("EPCI X", "EPCI X"),
    consoenaf_couvert = c(TRUE, FALSE),
    naf17art18 = c(1000, NA_real_),
    naf19art20 = c(10, NA_real_),
    art19hab20 = c(4, NA_real_),
    naf22art23 = c(20, NA_real_),
    naf23art24 = c(9999, NA_real_),
    naf21art25 = c(500, NA_real_),
    surfcom2025 = c(1000000, NA_real_),
    conso_fenetre = c(30, NA_real_),
    pop_debut = c(1000, 100),
    pop_fin = c(1100, 120),
    millesime_debut = 2019L, millesime_fin = 2023L,
    artif_m2 = c(200, 50), artif_m3 = c(300, 60)
  )
  brut_conso <- ancien[, c("code", "nom", "departement", "epci", "nom_epci",
                           "consoenaf_couvert", "naf17art18", "naf19art20",
                           "art19hab20", "naf22art23", "naf23art24",
                           "naf21art25", "surfcom2025")]
  bracket <- ancien[, c("code", "pop_debut", "pop_fin",
                        "millesime_debut", "millesime_fin")]
  squelette <- squelette_canonique_depuis_communes_test(
    ancien, dplyr::coalesce(ancien$naf21art25, 0))
  ancien_agg <- construire_territoires_milieux(ancien, squelette)

  nouvel_enaf <- construire_agregats_enaf(brut_conso, bracket, squelette)
  expect_identical(nouvel_enaf, ancien_agg[, names(nouvel_enaf)])
  expect_equal(nouvel_enaf$conso_fenetre[nouvel_enaf$code == "22001"], 30)
  expect_true(is.na(nouvel_enaf$conso_fenetre[nouvel_enaf$code == "22099"]))
})

test_that("TRANSITOIRE : fenetre sans annuel — couvert a 0, hors couverture a NA, identique au bundle", {
  # bracket 2017-2017 : aucun annuel ne tombe dans [2017, 2017)
  ancien <- tibble::tibble(
    code = c("22001", "22099"),
    nom = c("Commune A1", "Commune Ile"),
    departement = c("22", "22"),
    epci = c("200000001", "200000001"),
    nom_epci = c("EPCI X", "EPCI X"),
    consoenaf_couvert = c(TRUE, FALSE),
    naf11art12 = c(10, NA_real_),
    naf21art25 = c(100, NA_real_),
    surfcom2025 = c(1000000, NA_real_),
    conso_fenetre = c(0, NA_real_),
    pop_debut = c(1000, 100),
    pop_fin = c(1000, 100),
    millesime_debut = 2017L, millesime_fin = 2017L,
    artif_m2 = c(200, 50), artif_m3 = c(300, 60)
  )
  brut_conso <- ancien[, c("code", "nom", "departement", "epci", "nom_epci",
                           "consoenaf_couvert", "naf11art12", "naf21art25",
                           "surfcom2025")]
  bracket <- ancien[, c("code", "pop_debut", "pop_fin",
                        "millesime_debut", "millesime_fin")]
  squelette <- squelette_canonique_depuis_communes_test(
    ancien, dplyr::coalesce(ancien$naf21art25, 0))
  ancien_agg <- construire_territoires_milieux(ancien, squelette)

  nouvel_enaf <- construire_agregats_enaf(brut_conso, bracket, squelette)
  expect_identical(nouvel_enaf, ancien_agg[, names(nouvel_enaf)])
  expect_equal(nouvel_enaf$conso_fenetre[nouvel_enaf$code == "22001"], 0)
  expect_true(is.na(nouvel_enaf$conso_fenetre[nouvel_enaf$code == "22099"]))
  # le niveau EPCI X somme la seule commune couverte : 0 fini, jamais NA
  expect_equal(nouvel_enaf$conso_fenetre[nouvel_enaf$code == "200000001"], 0)
})
