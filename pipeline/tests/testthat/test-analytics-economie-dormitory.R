# test-analytics-economie-dormitory ---------------------------------------------
# #1360 PR3 : du module dortoir ne survit que `agreger_effectifs_travail`
# (la somme Flores A88 au lieu de travail qui nourrit la ressource v2
# `effectifs_salaries`, décision Q-E2 : aucun plancher sur le total, une
# cellule K propage NA). Le ratio dortoir, sa classification en queues, le
# plancher gate D comme suppression de classification, le rapport de
# suppression et la persistance sont supprimés avec la chaîne (décision
# owner Q-E5) — leurs assertions partent avec leur sujet ; la perspective
# résidente (rp_emploi) a quitté le thème, et les lectures dortoir seront
# explorées dans leur propre ticket (#1412).
#
# Le fixture lieu de travail (forme flores_a88) couvre le périmètre :
# mesure effectifs_salaries seule, secteurs ≠ _T, cellule K → NA.

# Le fixture côté lieu de travail (forme flores_a88) ----------------------------
fixture_flores_dortoir <- function() {
  tibble::tribble(
    ~commune, ~departement, ~activity_code, ~measure, ~value, ~statut_observation,
    # 22001 : 10 + 5 = 15 salariés (le _T = 15 et la mesure etablissements = 3
    # sont EXCLUS du calcul)
    "22001", "22", "01", "effectifs_salaries", 10, "A",
    "22001", "22", "35", "effectifs_salaries", 5, "A",
    "22001", "22", "_T", "effectifs_salaries", 15, "A",
    "22001", "22", "01", "etablissements", 3, "A",
    # 22002 : 100 + 60 = 160 salariés
    "22002", "22", "01", "effectifs_salaries", 100, "A",
    "22002", "22", "45", "effectifs_salaries", 60, "A",
    "22002", "22", "_T", "effectifs_salaries", 160, "A",
    # 22003 : 15 salariés -> ratio exactement 0.15 (borne basse)
    "22003", "22", "01", "effectifs_salaries", 15, "A",
    "22003", "22", "_T", "effectifs_salaries", 15, "A",
    # 22004 : 150 salariés -> ratio exactement 1.5 (borne haute)
    "22004", "22", "01", "effectifs_salaries", 150, "A",
    "22004", "22", "_T", "effectifs_salaries", 150, "A",
    # 22005 : 20 + 30 = 50 salariés -> ratio 0.5 (le milieu)
    "22005", "22", "01", "effectifs_salaries", 20, "A",
    "22005", "22", "35", "effectifs_salaries", 30, "A",
    "22005", "22", "_T", "effectifs_salaries", 50, "A",
    # 22006 : 4 salariés < 5 -> commune SOUS le plancher gate D
    "22006", "22", "01", "effectifs_salaries", 4, "A",
    "22006", "22", "_T", "effectifs_salaries", 4, "A",
    # 22007 : 10 salariés, mais zéro actif résident -> ratio non défini
    "22007", "22", "01", "effectifs_salaries", 10, "A",
    "22007", "22", "_T", "effectifs_salaries", 10, "A",
    # 22008 : présente côté travail, ABSENTE côté résidence -> perspective absente
    "22008", "22", "01", "effectifs_salaries", 8, "A",
    "22008", "22", "_T", "effectifs_salaries", 8, "A",
    # 22009 : une cellule NON DIFFUSÉE (statut K, valeur NA) -> la somme devient
    # NA, jamais convertie en zéro observé (le contrat du reshape)
    "22009", "22", "01", "effectifs_salaries", 5, "A",
    "22009", "22", "35", "effectifs_salaries", NA, "K",
    "22009", "22", "_T", "effectifs_salaries", NA, "K"
  )
}

test_that("agreger_effectifs_travail : mesure effectifs_salaries, secteurs ≠ _T, somme par commune", {
  w <- agreger_effectifs_travail(fixture_flores_dortoir())

  # la somme EXCLUT la ligne _T et la mesure etablissements
  expect_equal(w$workplace[w$commune == "22001"], 15)
  expect_equal(w$workplace[w$commune == "22002"], 160)
  expect_equal(w$workplace[w$commune == "22005"], 50)
  # une cellule non diffusée (K, valeur NA) propage NA — jamais un zéro observé
  expect_true(is.na(w$workplace[w$commune == "22009"]))
})
