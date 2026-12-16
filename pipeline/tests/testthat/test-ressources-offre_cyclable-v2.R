# Ressources offre_cyclable et offre_cyclable_par_habitant en Forme commune
# (#1363 PR2, ADR-0053/ADR-0054) : les longueurs protégé / partagé / total
# de l'agrégat `agregats_offre_cyclable` — la première en valeurs km (trois
# clés mesure), la seconde en Composantes km / 1 000 hab. (deux clés mesure,
# total étant la somme app-side) ; Q-M8 sépare les deux par unité et
# composabilité, Q-M9 donne la population RP 2023 canonique au dénominateur
# (`serie_historique`, jamais le hub). Les nombres à la main migrent de
# test-mobilite.R (agreger_offre_territoires : 22001 3/2/5, 29001 zéro porté,
# EPCI X 4/3/7, région 6/7/13 — population x10 ici).

agregats_offre_cyclable_v2mob <- function() {
  tibble::tribble(
    ~code, ~type, ~protege_longueur, ~partage_longueur, ~total_longueur,
    ~population,
    "22001", "commune", 3.0, 2.0, 5.0, 1000,
    "22002", "commune", 1.0, 1.0, 2.0, 3000,
    "29001", "commune", 0, 0, 0, 2000,
    "29002", "commune", 2.0, 4.0, 6.0, 4000,
    "29083", "commune", 1.0, 0, 1.0, 500,
    "200000001", "epci", 4.0, 3.0, 7.0, 4000,
    "200000002", "epci", 2.0, 4.0, 6.0, 6000,
    "22", "departement", 4.0, 3.0, 7.0, 4000,
    "29", "departement", 3.0, 4.0, 7.0, 6500,
    "53", "region", 7.0, 7.0, 14.0, 10500
  )
}

test_that("offre_cyclable : valeurs km par mesure, jeu {amenagements, cog}", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_offre_cyclable(
    agregats_offre_cyclable_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "offre_cyclable")
  expect_identical(d$unit, "km")
  expect_false(d$composable)
  expect_identical(d$axes, list(list(
    name = "mesure", keys = c("protege", "partage", "total"))))
  expect_identical(names(d), c(
    "resource_id", "unit", "composable", "axes", "valid_combinations",
    "target_set", "reference_version", "sources", "source_sets",
    "derivation", "combinaison"))
  # #1500 : des longueurs en km s'additionnent exactement sur une Cohorte.
  expect_identical(d$combinaison, "somme")
  expect_setequal(d$sources$source_id,
                  c("amenagements_cyclables", "cog_passage"))
  attendu_repool <- list(mode = "repool", grain = "reseaux_segments")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))
  expect_named(res$cellules, c("cible", "type", "mesure", "valeur", "statut", "jeu"))

  lire <- function(cible, type, mesure) {
    cellule_mobilite_v2(res, cible, type, list(mesure = mesure))
  }
  expect_equal(lire("22001", "commune", "protege")$valeur, 3.0)
  expect_equal(lire("22001", "commune", "partage")$valeur, 2.0)
  expect_equal(lire("22001", "commune", "total")$valeur, 5.0)
  expect_identical(lire("22001", "commune", "total")$statut, "measured")
  # Zéro porté par l'univers : la commune sans aménagement est mesurée 0.
  z <- lire("29001", "commune", "total")
  expect_identical(z$statut, "measured")
  expect_equal(z$valeur, 0)
  expect_equal(lire("200000001", "epci", "protege")$valeur, 4.0)
  expect_equal(lire("200000001", "epci", "partage")$valeur, 3.0)
  expect_equal(lire("200000001", "epci", "total")$valeur, 7.0)
  expect_equal(lire("53", "region", "total")$valeur, 14.0)

  for (mesure in c("protege", "partage", "total")) {
    expect_identical(
      sources_cellule_mobilite_v2(res, "22001", "commune",
                                  list(mesure = mesure)),
      sort(c("amenagements_cyclables", "cog_passage")))
    for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                            c("29301", "uu"), c("22001", "bv"))) {
      x <- lire(cible_type[1], cible_type[2], mesure)
      expect_identical(x$statut, "not_available")
      expect_true(is.na(x$valeur))
      expect_identical(
        sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2],
                                    list(mesure = mesure)),
        sort(c("amenagements_cyclables", "cog_passage")))
    }
  }

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 3L)
  expect_equal(recu$elements, 3L * length(jeu$ordre_cibles))
})

test_that("offre_cyclable_par_habitant : deux clés mesure composables, dénominateur RP 2023", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_offre_cyclable_par_habitant(
    agregats_offre_cyclable_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "offre_cyclable_par_habitant")
  expect_identical(d$unit, "km / 1 000 hab")
  expect_true(d$composable)
  expect_identical(d$axes, list(list(
    name = "mesure", keys = c("protege", "partage"))))
  expect_setequal(d$sources$source_id, c(
    "amenagements_cyclables", "cog_passage", "serie_historique"))
  expect_false("stationnement-velo" %in% d$sources$source_id)
  attendu_repool <- list(mode = "repool", grain = "reseaux_segments")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))
  expect_named(res$cellules, c(
    "cible", "type", "mesure", "numerateur", "denominateur", "statut", "jeu"))

  lire <- function(cible, type, mesure) {
    cellule_mobilite_v2(res, cible, type, list(mesure = mesure))
  }
  x <- lire("22001", "commune", "protege")
  expect_equal(x$numerateur, 3.0)
  expect_equal(x$denominateur, 1000)
  expect_identical(x$statut, "measured")
  y <- lire("200000001", "epci", "protege")
  expect_equal(y$numerateur, 4.0)
  expect_equal(y$denominateur, 4000)
  expect_equal(lire("200000001", "epci", "partage")$numerateur, 3.0)
  r <- lire("53", "region", "partage")
  expect_equal(r$numerateur, 7.0)
  expect_equal(r$denominateur, 10500)
  z <- lire("29001", "commune", "protege")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  expect_equal(z$denominateur, 2000)

  for (mesure in c("protege", "partage")) {
    expect_identical(
      sources_cellule_mobilite_v2(res, "22001", "commune",
                                  list(mesure = mesure)),
      sort(c("amenagements_cyclables", "cog_passage", "serie_historique")))
    for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                            c("29301", "uu"), c("22001", "bv"))) {
      x <- lire(cible_type[1], cible_type[2], mesure)
      expect_identical(x$statut, "not_available")
      expect_true(is.na(x$numerateur))
      expect_true(is.na(x$denominateur))
      expect_identical(
        sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2],
                                    list(mesure = mesure)),
        sort(c("amenagements_cyclables", "cog_passage", "serie_historique")))
    }
  }

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 2L)
  expect_equal(recu$elements, 2L * length(jeu$ordre_cibles))
})

test_that("offre_cyclable_par_habitant : dénominateur nul => not_available", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_offre_cyclable_v2mob()
  agg$population[agg$code == "29002"] <- 0
  res <- ressource_offre_cyclable_par_habitant(
    agg, jeu, vintages_mobilite_v2())
  for (mesure in c("protege", "partage")) {
    x <- cellule_mobilite_v2(res, "29002", "commune", list(mesure = mesure))
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
  }
})

test_that("offre_cyclable : codes dupliqués ou hors jeu refusés en nommant le code", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_offre_cyclable_v2mob()
  doublon <- dplyr::bind_rows(agg, agg[agg$code == "22001", ])
  expect_error(
    ressource_offre_cyclable(doublon, jeu, vintages_mobilite_v2()),
    "22001")
  hors <- agg
  hors$code[hors$code == "29083"] <- "99998"
  expect_error(
    ressource_offre_cyclable(hors, jeu, vintages_mobilite_v2()),
    "99998")
})
