# Ressources reseaux et reseaux_par_habitant en Forme commune (#1363 PR2,
# ADR-0053/ADR-0054) : les longueurs t/b/c de l'agrégat `agregats_reseaux`
# publiées en valeurs km (axes mode) et en Composantes km / population pour
# le taux. Les nombres à la main migrent de test-mobilite.R
# (agreger_reseaux_territoires : EPCI X c 5.8, b 6.7, t 2.8 ; région b 7.7 ;
# population du fixture v1 100/200/50 multipliée par 10 ici).

agregats_reseaux_v2mob <- function() {
  tibble::tribble(
    ~code, ~type, ~longueur_t, ~longueur_b, ~longueur_c, ~population,
    "22001", "commune", 0.8, 5.6, 2.0, 1000,
    "22002", "commune", 2.0, 1.1, 3.8, 2000,
    "29001", "commune", 1.0, 1.0, 0, 3000,
    "29002", "commune", 0, 0, 0, 4000,
    "29083", "commune", 0.5, 0, 0, 500,
    "200000001", "epci", 2.8, 6.7, 5.8, 3000,
    "200000002", "epci", 1.0, 1.0, 0, 7000,
    "22", "departement", 2.8, 6.7, 5.8, 3000,
    "29", "departement", 1.5, 1.0, 0, 7500,
    "53", "region", 4.3, 7.7, 5.8, 10500
  )
}

sources_attendues_reseaux_v2mob <- function(mode, par_habitant = FALSE) {
  base <- if (mode == "b") {
    c("amenagements_cyclables", "cog_passage", "communes_limites")
  } else {
    c("osm_reseaux", "communes_limites")
  }
  sort(c(base, if (par_habitant) "serie_historique"))
}

test_that("reseaux : valeurs km par mode, jeux fidèles par mode, dérivation repool", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_reseaux(
    agregats_reseaux_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "reseaux")
  expect_identical(d$unit, "km")
  expect_false(d$composable)
  expect_identical(d$axes, list(list(name = "mode", keys = c("t", "b", "c"))))
  expect_null(d$valid_combinations)
  expect_identical(d$target_set, "tous_territoires")
  expect_identical(names(d), c(
    "resource_id", "unit", "composable", "axes", "valid_combinations",
    "target_set", "reference_version", "sources", "source_sets",
    "derivation", "combinaison"))
  # #1500 : des longueurs en km s'additionnent exactement sur une Cohorte.
  expect_identical(d$combinaison, "somme")
  expect_setequal(d$sources$source_id, c(
    "osm_reseaux", "amenagements_cyclables", "communes_limites",
    "cog_passage"))
  attendu_repool <- list(mode = "repool", grain = "reseaux_segments")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))
  expect_named(res$cellules, c("cible", "type", "mode", "valeur", "statut", "jeu"))

  lire <- function(cible, type, mode) {
    cellule_mobilite_v2(res, cible, type, list(mode = mode))
  }
  # Communes : longueurs mesurées, zéro couvert mesuré.
  expect_equal(lire("22001", "commune", "c")$valeur, 2.0)
  expect_equal(lire("22001", "commune", "b")$valeur, 5.6)
  expect_equal(lire("22001", "commune", "t")$valeur, 0.8)
  expect_identical(lire("22001", "commune", "c")$statut, "measured")
  z <- lire("29001", "commune", "c")
  expect_identical(z$statut, "measured")
  expect_equal(z$valeur, 0)
  # Agrégats : sommes portées par l'intermédiaire.
  expect_equal(lire("200000001", "epci", "c")$valeur, 5.8)
  expect_equal(lire("200000001", "epci", "b")$valeur, 6.7)
  expect_equal(lire("200000001", "epci", "t")$valeur, 2.8)
  expect_equal(lire("53", "region", "b")$valeur, 7.7)

  # Jeux par mode : {osm, limites} pour t/c, {amenagements, cog, limites}
  # pour b — fidèles aussi sur les cellules vides (absent, zonage).
  for (mode in c("t", "b", "c")) {
    expect_identical(
      sources_cellule_mobilite_v2(res, "22001", "commune", list(mode = mode)),
      sources_attendues_reseaux_v2mob(mode))
    for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                            c("29301", "uu"), c("22001", "bv"))) {
      x <- lire(cible_type[1], cible_type[2], mode)
      expect_identical(x$statut, "not_available")
      expect_true(is.na(x$valeur))
      expect_identical(
        sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2],
                                    list(mode = mode)),
        sources_attendues_reseaux_v2mob(mode))
    }
  }

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 3L)
  expect_equal(recu$elements, 3L * length(jeu$ordre_cibles))
})

test_that("reseaux_par_habitant : Composantes longueur/population, dénominateur RP 2023 (Q-M9)", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_reseaux_par_habitant(
    agregats_reseaux_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "reseaux_par_habitant")
  expect_identical(d$unit, "km / 1 000 hab.")
  expect_true(d$composable)
  expect_identical(d$axes, list(list(name = "mode", keys = c("t", "b", "c"))))
  expect_setequal(d$sources$source_id, c(
    "osm_reseaux", "amenagements_cyclables", "communes_limites",
    "cog_passage", "serie_historique"))
  expect_false("stationnement-velo" %in% d$sources$source_id)
  attendu_repool <- list(mode = "repool", grain = "reseaux_segments")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))
  expect_named(res$cellules, c(
    "cible", "type", "mode", "numerateur", "denominateur", "statut", "jeu"))

  lire <- function(cible, type, mode) {
    cellule_mobilite_v2(res, cible, type, list(mode = mode))
  }
  x <- lire("22001", "commune", "c")
  expect_equal(x$numerateur, 2.0)
  expect_equal(x$denominateur, 1000)
  expect_identical(x$statut, "measured")
  y <- lire("200000001", "epci", "t")
  expect_equal(y$numerateur, 2.8)
  expect_equal(y$denominateur, 3000)
  expect_identical(y$statut, "measured")
  r <- lire("53", "region", "b")
  expect_equal(r$numerateur, 7.7)
  expect_equal(r$denominateur, 10500)
  z <- lire("29001", "commune", "c")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  expect_equal(z$denominateur, 3000)

  for (mode in c("t", "b", "c")) {
    expect_identical(
      sources_cellule_mobilite_v2(res, "22001", "commune", list(mode = mode)),
      sources_attendues_reseaux_v2mob(mode, par_habitant = TRUE))
    for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                            c("29301", "uu"), c("22001", "bv"))) {
      x <- lire(cible_type[1], cible_type[2], mode)
      expect_identical(x$statut, "not_available")
      expect_true(is.na(x$numerateur))
      expect_true(is.na(x$denominateur))
      expect_identical(
        sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2],
                                    list(mode = mode)),
        sources_attendues_reseaux_v2mob(mode, par_habitant = TRUE))
    }
  }

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 3L)
})

test_that("reseaux_par_habitant : dénominateur nul => not_available sans nombres", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_reseaux_v2mob()
  agg$population[agg$code == "29002"] <- 0
  res <- ressource_reseaux_par_habitant(
    agg, jeu, vintages_mobilite_v2())
  for (mode in c("t", "b", "c")) {
    x <- cellule_mobilite_v2(res, "29002", "commune", list(mode = mode))
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
  }
})

test_that("reseaux : codes dupliqués ou hors jeu refusés en nommant le code", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_reseaux_v2mob()
  doublon <- dplyr::bind_rows(agg, agg[agg$code == "22002", ])
  expect_error(
    ressource_reseaux(doublon, jeu, vintages_mobilite_v2()),
    "22002")
  hors <- agg
  hors$code[hors$code == "29083"] <- "99998"
  expect_error(
    ressource_reseaux(hors, jeu, vintages_mobilite_v2()),
    "99998")
})
