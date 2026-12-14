# agregats_chomage — bloc chômage RP, brut RP ---------------------------------
# Issue #1424 S7 P3 : les comptes épinglés du bloc chômage portés des tests
# du bundle (fixture partagé helper-fixture-agregats.R : dénominateur =
# ligne publiée 1T2, D7 ; commune absente du RP -> NA qui empoisonne
# Q-E3), et le brut `brut_chomage`.

test_that("construire_agregats_chomage : les comptes publiés par territoire (D7)", {
  donnees <- donnees_agregats_fixture()
  squelette <- squelette_agregats_fixture()
  agregats <- construire_agregats_chomage(
    donnees$rp_chomage, base_epci_fixture, squelette = squelette)

  expect_named(agregats, c("code", "type", "epci", "departement",
                           "chomeurs", "population_active"))
  expect_false("actifs_occupes" %in% names(agregats))
  expect_identical(agregats$code,
                   c("22001", "22002", "29001", "29002", "200000001",
                     "200000002", "22", "29", "53"))

  # Chômage : les comptes publiés, actifs_occupes jamais porté (D7).
  expect_equal(valeur_agregats_fixture(agregats, "22001", "chomeurs"), 2)
  expect_equal(valeur_agregats_fixture(agregats, "22001",
                                       "population_active"), 10)
  # 29001 : population_active publiée (1T2) = 11 ≠ actifs_occupés (7) +
  # chômeurs (3) = 10 — l'écart d'arrondi INSEE est le fait (D7).
  expect_equal(valeur_agregats_fixture(agregats, "29001",
                                       "population_active"), 11)
  expect_equal(valeur_agregats_fixture(agregats, "200000001", "chomeurs"), 3)
  expect_equal(valeur_agregats_fixture(agregats, "200000001",
                                       "population_active"), 20)
  # 29002 absente du RP chômage : NA, et EPCI Y / région NA (Q-E3).
  expect_true(is.na(valeur_agregats_fixture(agregats, "29002", "chomeurs")))
  expect_true(is.na(valeur_agregats_fixture(agregats, "200000002",
                                            "chomeurs")))
  expect_true(is.na(valeur_agregats_fixture(agregats, "53",
                                            "population_active")))
})

test_that("le builder chômage consomme le bloc bout-en-bout (D7 : dénominateur publié 1T2)", {
  donnees <- donnees_agregats_fixture()
  agregats <- construire_agregats_chomage(
    donnees$rp_chomage, base_epci_fixture,
    squelette = squelette_agregats_fixture())
  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")
  cho <- ressource_chomage(agregats, jeu,
                           vintages_agregats_bloc("rp_chomage"))
  x <- cellule_agregats_fixture(cho, "200000001")
  expect_equal(x$numerateur, 3); expect_equal(x$denominateur, 20)
  # D7 : le dénominateur de 29001 est la ligne publiée 1T2 (11), jamais
  # actifs_occupés + chômeurs (10).
  expect_equal(cellule_agregats_fixture(cho, "29001")$denominateur, 11)
  expect_equal(cellule_agregats_fixture(cho, "200000002")$statut,
               "not_available")
})

test_that("construire_agregats_chomage : refus bruyants (colonne absente, bases en arguments)", {
  donnees <- donnees_agregats_fixture()
  # Sans la colonne value : refus la nommant, jamais un pivot deviné.
  sans_value <- donnees$rp_chomage
  sans_value$value <- NULL
  expect_error(construire_agregats_chomage(
    sans_value, base_epci_fixture,
    squelette = squelette_agregats_fixture()), "value")

  # La base et le squelette viennent des ARGUMENTS (Q-E6/S4).
  expect_true("base_epci" %in% names(formals(construire_agregats_chomage)))
  expect_true("squelette" %in% names(formals(construire_agregats_chomage)))
})

test_that("construire_brut_rp_chomage : la table du builder de source, réduite à sa table", {
  # La couture : le builder de source MOCKÉ (jamais de réseau, jamais de
  # fichiers réels dans la boucle de test).
  table_chomage <- tibble::tibble(commune = "22001", value = 5)
  appels <- new.env()
  local_mocked_bindings(
    construire_donnees_brut_chomage = function(cache, fichier_epci_extrait,
                                               fichier_rp_chomage_extrait) {
      appels$cache <- cache
      appels$fichier_epci_extrait <- fichier_epci_extrait
      appels$fichier_rp_chomage_extrait <- fichier_rp_chomage_extrait
      list(table = table_chomage, exclusions = tibble::tibble())
    },
    .package = "lusk"
  )

  # #1450 PR1/PR2 : les chemins extraits (EPCI + RP chômage) sont passés tels
  # quels au builder de source — le brut ne dézipe plus rien lui-même.
  brut <- construire_brut_rp_chomage(cache = "cache-test",
                                     fichier_epci_extrait = "chemin-epci-test.xlsx",
                                     fichier_rp_chomage_extrait = "chemin-rp-test.csv")

  expect_identical(brut, table_chomage)
  expect_equal(appels$cache, "cache-test")
  expect_identical(appels$fichier_epci_extrait, "chemin-epci-test.xlsx")
  expect_identical(appels$fichier_rp_chomage_extrait, "chemin-rp-test.csv")
})
