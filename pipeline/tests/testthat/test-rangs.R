# Les rangs-en-contexte (ADR-0015, ADR-0021) : l'ORDINAL directionnel « Xᵉ / Y »
# — 1 = meilleur, la taille du groupe toujours portée, un SEUL groupe par type
# de territoire (commune → les communes de son EPCI ; sans EPCI → les communes
# de la région ; EPCI → tous les EPCIs bretons ; département → les
# départements). Ex æquo : rang partagé, rang suivant sauté (1, 1, 3).
#
# #1359 PR3 : les blocs payload Démographie (densité, évolution, structure
# d'âge classée par les moins de 20 ans, taille des ménages) sont supprimés
# avec le payload v1 — les producteurs v2 ne calculent aucune comparaison
# (ADR-0053 : les rangs sont lus côté app des Composantes/valeurs publiées
# par la loi partagée). Les rangs-en-contexte du payload Milieux restent
# couverts par test-rangs-milieux.R ; ce fichier garde les unités de la
# machinerie générique (rang_ordinal_par_groupe, taille_groupe).

test_that("rangs : l'unité — competition ranking, ex æquo partagés, rang sauté", {
  # low-is-good : la plus petite valeur est la meilleure
  expect_equal(rang_ordinal_par_groupe(c(1, 1, 2), c("a", "a", "a"), "low"),
               c(1, 1, 3))
  # high-is-good : la plus grande valeur est la meilleure
  expect_equal(rang_ordinal_par_groupe(c(1, 1, 2), c("a", "a", "a"), "high"),
               c(2, 2, 1))
  # un groupe à un seul membre donne 1
  expect_equal(rang_ordinal_par_groupe(c(5), c("a"), "high"), 1)
  # une valeur NA n'a pas de rang et n'empoisonne pas son groupe (point 2) :
  # le dénominateur exclut les NA, la valeur NA elle-même est NA
  expect_equal(rang_ordinal_par_groupe(c(1, 2, NA, 4), c("a", "a", "a", "a"), "high"),
               c(3, 2, NA, 1))
})

test_that("rangs : la taille du groupe — le dénominateur des non-NA, porté à côté du rang", {
  expect_equal(taille_groupe(c(1, 2, NA, 4), c("a", "a", "a", "a")), c(3, 3, NA, 3))
  # sans groupe de comparaison à ce niveau : NA
  expect_equal(taille_groupe(c(1, 2), c(NA, NA)), c(NA_real_, NA_real_))
  expect_equal(taille_groupe(c(1, 2), c("a", NA)), c(1, NA))
})

test_that("rangs : une valeur NA n'empoisonne pas son groupe (unitaire)", {
  # high-is-good : 4 > 2 > 1 -> rangs 3, 2, NA, 1 ; la taille du groupe exclut
  # la valeur NA (n = 3) et le territoire NA ne porte ni rang ni taille
  r <- rang_ordinal_par_groupe(c(1, 2, NA, 4), c("a", "a", "a", "a"), "high")
  expect_true(is.na(r[3]))
  expect_equal(r[1], 3)      # 1 < {2, 4} : 2 meilleures + 1
  expect_equal(r[2], 2)
  expect_equal(r[4], 1)
  expect_equal(taille_groupe(c(1, 2, NA, 4), c("a", "a", "a", "a")), c(3, 3, NA, 3))
})
