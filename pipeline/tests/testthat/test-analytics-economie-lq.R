# test-analytics-economie-lq ----------------------------------------------------
# Le comptage SIRENE de la couche 1b v2 (#1360 PR3) : le regroupement de la
# dimension tranche (somme `value` par commune × code APE) et le MAPPING A17
# (issue #427 : jointure EXACTE sous_classe = activity_code vers l'artefact
# épinglé, re-somme des n par commune × A17, libellés officiels ; les codes
# non mappables sont EXCLUS et RAPPORTÉS — jamais silencieux). C'est la
# matière des comptes etab_<A17> de construire_agregats_economie.
#
# #1360 PR3 : la chaîne LQ de Balassa (continue, même-échelle), l'Histoire
# top-5, la présence régionale, la matrice M, le plancher comme exclusion
# du calcul et construire_analytique_lq_economie sont supprimés du
# producteur (décision owner Q-E4) — leurs faits survivent côté lecture :
# les parts A17 publiées (test-ressources-economie-v2.R, qui redérive la
# LQ v1 depuis structure_etablissements) et le plancher communal comme
# Statut. Les assertions LQ/top-5/matrice ci-dessous partent donc avec
# leur sujet ; le regroupement et le mapping restent testés ici, à la main.


# La fixture analytique --------------------------------------------------------
# (vivante dans helper-fixture-sirene.R)


# 1. Regroupement de la dimension tranche --------------------------------------
test_that("le regroupement des tranches somme value par commune × code APE", {
  agrege <- agreger_sirene_par_activite(fixture_lq_analytique())

  # une ligne par cellule commune × activité (les tranches sont regroupées)
  expect_equal(nrow(agrege), 13)
  # les totaux attendus (calculés à la main ci-dessus)
  attendus <- tibble::tribble(
    ~commune, ~activity_code, ~n,
    "22001", "00.00Z", 1L,
    "22001", "01.11Z", 2L,
    "22001", "47.11A", 3L,
    "22001", "86.10Z", 5L,
    "29001", "01.11Z", 4L,
    "29001", "47.11A", 1L,
    "29001", "86.10Z", 5L,
    "35001", "01.11Z", 6L,
    "35001", "47.11A", 2L,
    "35001", "86.10Z", 2L,
    "56001", "01.11Z", 1L,
    "56001", "47.11A", 1L,
    "56001", "86.10Z", 1L
  )
  expect_equal(
    agrege[c("commune", "activity_code", "n")] %>%
      dplyr::arrange(commune, activity_code),
    attendus
  )
  # le libellé d'activité est conservé
  expect_true(all(c("commune", "activity_code", "activity_label", "n") %in%
                    names(agrege)))
  # aucune ligne en double (commune × activité)
  expect_equal(anyDuplicated(agrege[c("commune", "activity_code")]), 0L)
})

# 1bis. Le mapping A17 (issue #427) ---------------------------------------------
# La jointure EXACTE à l'artefact épinglé (#426) : sous_classe = activity_code,
# le code A17 remonte à la sous-classe entière ; les n se re-somment par
# commune × A17 ; les libellés deviennent les libellés A17 officiels ; les
# codes non mappables sont exclus et rapportés — jamais silencieux.

test_that("le mapping A17 joint l'artefact épinglé : la somme est conservée, les libellés officiels", {
  agrege <- agreger_sirene_par_activite(fixture_lq_analytique())
  mappe <- mapper_activites_a17(agrege)$mappe

  # la forme du contrat : la même table commune × activité × libellé × n que
  # l'agrégation — au grain A17 désormais
  expect_true(all(c("commune", "activity_code", "activity_label", "n") %in%
                    names(mappe)))
  expect_equal(anyDuplicated(mappe[c("commune", "activity_code")]), 0L)

  # les trois sous-classes de la fixture remontent à LEURS postes officiels
  expect_setequal(unique(mappe$activity_code), c("AZ", "GZ", "OQ"))
  # une ligne par commune × poste — 12 cellules (les 13 agrégées moins l'inconnue)
  expect_equal(nrow(mappe), 12)

  # la somme est CONSERVÉE à travers la jointure : 34 établissements agrégés,
  # 33 mappés (l'inconnue 00.00Z part au rapport) — les 30 restants après le
  # plancher, chaque commune retenue à 10
  expect_equal(sum(agrege$n), 34)
  expect_equal(sum(mappe$n), 33)

  # les libellés sont les LIBELLÉS A17 OFFICIELS portés par l'artefact —
  # jamais un préfixe de chaîne, jamais le libellé APET d'entrée
  libelles <- mappe %>%
    dplyr::distinct(activity_code, activity_label) %>%
    dplyr::arrange(activity_code)
  expect_equal(libelles$activity_label, unname(
    VOCABULAIRE_NA17_OFFICIEL[c("AZ", "GZ", "OQ")]
  ))
  expect_false("Culture de céréales" %in% libelles$activity_label)
})

test_that("le mapping A17 re-somme les sous-classes qui remontent au MÊME poste", {
  # 01.12Z remonte à AZ comme 01.11Z (la correspondance officielle) : leurs n
  # fusionnent en UNE cellule commune × AZ
  agrege <- agreger_sirene_par_activite(fixture_lq_analytique()) %>%
    dplyr::bind_rows(tibble::tibble(
      commune = "22001", activity_code = "01.12Z",
      activity_label = "Culture de légumes", n = 7L
    ))
  mappe <- mapper_activites_a17(agrege)$mappe

  az_22001 <- mappe$n[mappe$commune == "22001" &
                        mappe$activity_code == "AZ"]
  expect_equal(az_22001, 9)  # 2 (01.11Z) + 7 (01.12Z)
})

test_that("le code inconnu 00.00Z est EXCLU et RAPPORTÉ — jamais silencieux", {
  res <- mapper_activites_a17(agreger_sirene_par_activite(fixture_lq_analytique()))

  # exclu du calcul...
  expect_false("00.00Z" %in% res$mappe$activity_code)
  # ...et RAPPORTÉ : le code, son n, ses communes concernées, le motif qui
  # nomme l'artefact — jamais une suppression silencieuse
  expect_equal(nrow(res$exclusions), 1)
  excl <- res$exclusions[res$exclusions$activity_code == "00.00Z", ]
  expect_equal(excl$n, 1)
  expect_equal(excl$n_communes, 1)
  expect_equal(excl$communes, "22001")
  expect_match(excl$motif, "naf2_na17_2008")
})

test_that("un code non mappable AUTRE que l'inconnue est exclu-et-rapporté aussi (le rapport EST le mécanisme)", {
  # « 99.99Z » : bien formé NN.NNL mais absent de la correspondance officielle —
  # aucun devinement, aucun repli par préfixe de chaîne : il sort du calcul et
  # entre au rapport, comme l'inconnue
  agrege <- agreger_sirene_par_activite(fixture_lq_analytique()) %>%
    dplyr::bind_rows(tibble::tibble(
      commune = "35001", activity_code = "99.99Z",
      activity_label = "Fantôme", n = 4L
    ))
  res <- mapper_activites_a17(agrege)

  expect_false("99.99Z" %in% res$mappe$activity_code)
  expect_false("Fantôme" %in% res$mappe$activity_label)
  expect_equal(nrow(res$exclusions), 2)
  fantome <- res$exclusions[res$exclusions$activity_code == "99.99Z", ]
  expect_equal(fantome$n, 4)
  expect_equal(fantome$n_communes, 1)
  expect_equal(fantome$communes, "35001")
})

test_that("le rapport d'exclusion est déterministe (même entrée → même rapport)", {
  res1 <- mapper_activites_a17(agreger_sirene_par_activite(fixture_lq_analytique()))
  res2 <- mapper_activites_a17(agreger_sirene_par_activite(fixture_lq_analytique()))

  expect_identical(res1$exclusions, res2$exclusions)
  expect_identical(res1$mappe, res2$mappe)
})

# 2. Plancher de commune gate D ------------------------------------------------

test_that("une correspondance corrompue injectée échoue FORT en nommant l'artefact et la règle de jointure", {
  # le paramètre d'injection de mapper_activites_a17 permet aux tests de
  # passer une copie corrompue — le contrat de l'artefact est vérifié AVANT
  # tout calcul : un artefact cassé s'arrête bruyamment (#1360 PR3 : le
  # test visait construire_analytique_lq_economie, supprimé ; le mapping
  # seul reste, même contrat)
  corrompue <- artefact_naf_a17()
  corrompue$table$sous_classe[1] <- "01.11"  # la lettre finale manque

  agrege <- agreger_sirene_par_activite(fixture_lq_analytique())
  expect_error(mapper_activites_a17(agrege, corrompue), "naf2_na17_2008")
  expect_error(mapper_activites_a17(agrege, corrompue), "jointure")
})
