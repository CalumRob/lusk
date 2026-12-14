# agregats_effectifs_salaries — bloc effectifs, brut Flores --------------------
# Issue #1424 S7 P3 : les comptes épinglés du bloc effectifs portés des
# tests du bundle (fixture partagé helper-fixture-agregats.R : _T et mesure
# etablissements hors somme D5, K -> drapeau propagé Q-E3, commune absente
# -> NA jamais 0), le refus de la colonne de statut muette, et le brut
# `brut_effectifs_salaries` (les deux tables Flores — flores_a38 parsée
# sans consommateur v2, décision owner #1360).

test_that("construire_agregats_effectifs_salaries : les comptes effectifs et le drapeau K (Q-E3)", {
  donnees <- donnees_agregats_fixture()
  squelette <- squelette_agregats_fixture()
  agregats <- construire_agregats_effectifs_salaries(
    donnees, base_epci_fixture, squelette = squelette)

  expect_named(agregats, c("code", "type", "epci", "departement",
                           "effectifs_salaries",
                           "effectifs_salaries_k_contamine"))
  expect_identical(agregats$code,
                   c("22001", "22002", "29001", "29002", "200000001",
                     "200000002", "22", "29", "53"))

  # Effectifs : 22001 = 1 + 1 = 2 (le _T = 999 et la mesure etablissements
  # = 50 sont hors somme — D5) ; 29001 = 15.
  expect_equal(valeur_agregats_fixture(agregats, "22001",
                                       "effectifs_salaries"), 2)
  expect_equal(valeur_agregats_fixture(agregats, "29001",
                                       "effectifs_salaries"), 15)
  # 22002 absente de Flores : NA avec drapeau K nul — jamais un 0 deviné.
  expect_true(is.na(valeur_agregats_fixture(agregats, "22002",
                                            "effectifs_salaries")))
  expect_equal(valeur_agregats_fixture(agregats, "22002",
                                       "effectifs_salaries_k_contamine"), 0)
  # 29002 : la cellule K rend la somme NA et lève le drapeau.
  expect_true(is.na(valeur_agregats_fixture(agregats, "29002",
                                            "effectifs_salaries")))
  expect_equal(valeur_agregats_fixture(agregats, "29002",
                                       "effectifs_salaries_k_contamine"), 1)
  # Q-E3/D2 : un membre manquant empoisonne ses agrégats — jamais de somme
  # partielle. EPCI X (22002 absente) : NA, drapeau 0. EPCI Y (29002 en K) :
  # NA, drapeau 1. La région hérite des deux causes : NA, drapeau propagé.
  expect_true(is.na(valeur_agregats_fixture(agregats, "200000001",
                                            "effectifs_salaries")))
  expect_equal(valeur_agregats_fixture(agregats, "200000001",
                                       "effectifs_salaries_k_contamine"), 0)
  expect_true(is.na(valeur_agregats_fixture(agregats, "200000002",
                                            "effectifs_salaries")))
  expect_equal(valeur_agregats_fixture(agregats, "200000002",
                                       "effectifs_salaries_k_contamine"), 1)
  expect_equal(valeur_agregats_fixture(agregats, "53",
                                       "effectifs_salaries_k_contamine"), 1)
})

test_that("le builder effectifs consomme le bloc bout-en-bout (K = suppressed, absent = not_available)", {
  donnees <- donnees_agregats_fixture()
  agregats <- construire_agregats_effectifs_salaries(
    donnees, base_epci_fixture, squelette = squelette_agregats_fixture())
  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")
  eff <- ressource_effectifs_salaries(
    agregats, jeu, vintages_agregats_bloc("flores_a88"))
  expect_equal(cellule_agregats_fixture(eff, "22001")$valeur, 2)
  expect_equal(cellule_agregats_fixture(eff, "22001")$statut, "measured")
  expect_equal(cellule_agregats_fixture(eff, "22002")$statut, "not_available")
  expect_equal(cellule_agregats_fixture(eff, "29002")$statut, "suppressed")
  expect_equal(cellule_agregats_fixture(eff, "200000001")$statut,
               "not_available")
  expect_equal(cellule_agregats_fixture(eff, "200000002")$statut, "suppressed")
  # Région : deux causes (absente + K) — le K l'emporte (suppressed).
  expect_equal(cellule_agregats_fixture(eff, "53")$statut, "suppressed")
  expect_equal(cellule_agregats_fixture(eff, "22")$statut, "not_available")
  expect_equal(cellule_agregats_fixture(eff, "29")$statut, "suppressed")
})

test_that("construire_agregats_effectifs_salaries : refus bruyants (a88 absente, K muet)", {
  donnees <- donnees_agregats_fixture()
  squelette <- squelette_agregats_fixture()

  # Sans l'élément a88 du brut : refus le nommant (flores_a38 seule ne
  # suffit pas — elle n'est d'ailleurs pas requise, voir le test brut).
  sans_a88 <- donnees[names(donnees) != "flores_a88"]
  expect_error(construire_agregats_effectifs_salaries(
    sans_a88, base_epci_fixture, squelette = squelette), "flores_a88")

  # Sans la colonne de statut d'observation, un K serait invisible : refus
  # nommant la colonne, jamais une absence devinée.
  sans_statut <- donnees
  sans_statut$flores_a88$statut_observation <- NULL
  expect_error(construire_agregats_effectifs_salaries(
    sans_statut, base_epci_fixture, squelette = squelette),
    "statut_observation")

  # La base et le squelette viennent des ARGUMENTS (Q-E6/S4).
  expect_true("base_epci" %in%
                names(formals(construire_agregats_effectifs_salaries)))
  expect_true("squelette" %in%
                names(formals(construire_agregats_effectifs_salaries)))
})

test_that("construire_brut_flores : les deux tables du builder de source, a38 portée sans consommateur", {
  # La couture : le builder de source MOCKÉ (jamais de réseau, jamais de
  # fichiers réels dans la boucle de test). Le brut porte a38 ET a88 — a38
  # n'a aucun consommateur v2 (décision owner #1360) mais reste parsée
  # dans le brut ; l'agrégat exige a88 et ignore a38, comme l'ancien bundle
  # (épinglé par le test de refus ci-dessus).
  table_a38 <- tibble::tibble(commune = "22001", value = 2)
  table_a88 <- tibble::tibble(commune = "22001", value = 3)
  appels <- new.env()
  local_mocked_bindings(
    construire_donnees_brut_flores = function(
        cache, fichier_epci_extrait, fichier_flores_a38_extrait,
        fichier_flores_a88_extrait) {
      appels$cache <- cache
      appels$fichier_epci_extrait <- fichier_epci_extrait
      appels$fichier_flores_a38_extrait <- fichier_flores_a38_extrait
      appels$fichier_flores_a88_extrait <- fichier_flores_a88_extrait
      list(flores_a38 = list(table = table_a38),
           flores_a88 = list(table = table_a88))
    },
    .package = "lusk"
  )

  # #1450 PR1/PR2 : les chemins extraits (EPCI + Flores a38/a88) sont passés
  # tels quels au builder de source — le brut ne dézipe plus rien lui-même.
  brut <- construire_brut_flores(cache = "cache-test",
                                 fichier_epci_extrait = "chemin-epci-test.xlsx",
                                 fichier_flores_a38_extrait = c(a38 = "a38.csv"),
                                 fichier_flores_a88_extrait = c(a88 = "a88.csv"))

  expect_named(brut, c("flores_a38", "flores_a88"))
  expect_identical(brut$flores_a38, table_a38)
  expect_identical(brut$flores_a88, table_a88)
  expect_equal(appels$cache, "cache-test")
  expect_identical(appels$fichier_epci_extrait, "chemin-epci-test.xlsx")
  expect_identical(appels$fichier_flores_a38_extrait, c(a38 = "a38.csv"))
  expect_identical(appels$fichier_flores_a88_extrait, c(a88 = "a88.csv"))
})
