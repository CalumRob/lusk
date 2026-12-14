# agregats_structure_etablissements — bloc structure A17 -----------------------
# Issue #1424 S7 P3 : les comptes épinglés du bloc structure portés des
# tests du bundle (fixture partagé helper-fixture-agregats.R, D6 : le total
# mappé est distinct du dénominateur éco).

test_that("construire_agregats_structure_etablissements : les comptes A17 par territoire (D6)", {
  donnees <- donnees_agregats_fixture()
  squelette <- squelette_agregats_fixture()
  agregats <- construire_agregats_structure_etablissements(
    donnees$sirene_snapshot, base_epci_fixture, squelette = squelette)

  colonnes_etab <- paste0("etab_", names(VOCABULAIRE_NA17_OFFICIEL))
  expect_named(agregats, c("code", "type", "epci", "departement",
                           colonnes_etab, "etab_total_mappe"))
  expect_identical(agregats$code,
                   c("22001", "22002", "29001", "29002", "200000001",
                     "200000002", "22", "29", "53"))

  # Structure (D6) : 22001 total MAPPÉ = 9 (le 00.00Z est exclu), distinct
  # du dénominateur éco 10 ; 37.00Z -> DE (4), 47.11A -> GZ (5), AZ = 0.
  expect_equal(valeur_agregats_fixture(agregats, "22001", "etab_DE"), 4)
  expect_equal(valeur_agregats_fixture(agregats, "22001", "etab_GZ"), 5)
  expect_equal(valeur_agregats_fixture(agregats, "22001", "etab_AZ"), 0)
  expect_equal(valeur_agregats_fixture(agregats, "22001", "etab_total_mappe"),
               9)
  expect_equal(valeur_agregats_fixture(agregats, "22002", "etab_total_mappe"),
               4)
  expect_equal(valeur_agregats_fixture(agregats, "29002", "etab_total_mappe"),
               0)
  expect_equal(valeur_agregats_fixture(agregats, "200000001",
                                       "etab_total_mappe"), 13)
  expect_equal(valeur_agregats_fixture(agregats, "53", "etab_DE"), 15)
  expect_equal(valeur_agregats_fixture(agregats, "53", "etab_total_mappe"),
               23)
  # Σ des 17 colonnes = le total mappé, partout.
  totaux <- rowSums(agregats[, colonnes_etab, drop = FALSE])
  expect_equal(unname(totaux), agregats$etab_total_mappe)
})

test_that("le builder structure consomme le bloc bout-en-bout (plancher sur le total mappé)", {
  donnees <- donnees_agregats_fixture()
  agregats <- construire_agregats_structure_etablissements(
    donnees$sirene_snapshot, base_epci_fixture,
    squelette = squelette_agregats_fixture())
  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")
  str <- ressource_structure_etablissements(
    agregats, jeu, vintages_agregats_bloc("sirene_snapshot"))
  expect_equal(
    cellule_agregats_fixture(str, "22001", "activite", "DE")$numerateur, 4)
  expect_equal(
    cellule_agregats_fixture(str, "22001", "activite", "DE")$denominateur, 9)
  expect_equal(
    cellule_agregats_fixture(str, "22001", "activite", "AZ")$statut,
    "measured") # 0 mesuré sur total 9
  bloc <- str$cellules[str$cellules$cible == "22002", ]
  expect_true(all(bloc$statut == "suppressed")) # total mappé 4 < plancher
  bloc <- str$cellules[str$cellules$cible == "29002", ]
  expect_true(all(bloc$statut == "not_available")) # total mappé 0
  expect_equal(
    cellule_agregats_fixture(str, "200000001", "activite", "DE")$numerateur,
    5)
  expect_equal(
    cellule_agregats_fixture(str, "200000001", "activite",
                             "DE")$denominateur, 13)
})

test_that("commune aux seuls établissements non mappés : structure sans total mappé (D6, côté structure)", {
  # 6 établissements 00.00Z seuls : la structure n'a AUCUN établissement
  # mappé (table mappée vide) — total 0, donc not_available partout, jamais
  # un dénominateur 6 emprunté à l'éco (le côté éco, mesuré 0/6, est
  # épinglé dans test-agregats-eco-activites.R).
  sirene <- tibble::tibble(
    commune = "22001", activity_code = "00.00Z",
    activity_label = "Activité inconnue", value = 6L)
  agregats <- construire_agregats_structure_etablissements(
    sirene, base_epci_fixture, squelette = squelette_agregats_fixture())
  expect_equal(valeur_agregats_fixture(agregats, "22001", "etab_total_mappe"),
               0)
  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")
  str <- ressource_structure_etablissements(
    agregats, jeu, vintages_agregats_bloc("sirene_snapshot"))
  bloc <- str$cellules[str$cellules$cible == "22001", ]
  expect_true(all(bloc$statut == "not_available"))
})

test_that("construire_agregats_structure_etablissements : base et squelette en arguments (Q-E6/S4)", {
  expect_true("base_epci" %in%
                names(formals(construire_agregats_structure_etablissements)))
  expect_true("squelette" %in%
                names(formals(construire_agregats_structure_etablissements)))
  # Une commune de source hors de la base passée en argument : refus
  # nommant le code (via la complétion partagée).
  donnees <- donnees_agregats_fixture()
  sirene_hors <- dplyr::bind_rows(
    donnees$sirene_snapshot,
    tibble::tibble(commune = "99999", activity_code = "37.00Z",
                   activity_label = "Fantôme", value = 1L))
  expect_error(construire_agregats_structure_etablissements(
    sirene_hors, base_epci_fixture,
    squelette = squelette_agregats_fixture()), "99999")
})
