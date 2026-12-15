# Ressources du stationnement en Forme commune (#1363 PR2, ADR-0053/
# ADR-0054) : les trois Composantes du trio tranchées depuis l'agrégat
# `agregats_stationnement` — places vélo du hub (dernier millésime) et places
# voiture estimées depuis OSM, sur la population RP 2023 canonique (Q-M9 :
# `serie_historique`, jamais le hub comme dénominateur). Q-M9 garde
# `stationnement-velo` dans le jeu de `places_stationnement_velo_1000`
# seulement (le hub y est aussi le numérateur). Le ratio vélo/voiture est un
# ratio de comptes (places_velo / places_voiture), dénominateur nul ou absent
# => not_available.

agregats_stationnement_v2mob <- function() {
  tibble::tribble(
    ~code, ~type, ~places_velo, ~places_voiture, ~population, ~annee,
    "22001", "commune", 30, 100, 1000, "2025",
    "22002", "commune", 0, 50, 2000, "2025",
    "29001", "commune", 30, 0, 3000, "2025",
    "29002", "commune", NA_real_, 120, 4000, "2025",
    "29083", "commune", 5, 0, 500, "2025",
    "200000001", "epci", 30, 150, 3000, NA_character_,
    "200000002", "epci", 30, 120, 7000, NA_character_,
    "22", "departement", 30, 150, 3000, NA_character_,
    "29", "departement", 35, 120, 7500, NA_character_,
    "53", "region", 65, 270, 10500, NA_character_
  )
}

test_that("places_stationnement_velo_1000 : Composantes places_velo/population, jeu hub + RP", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_places_stationnement_velo_1000(
    agregats_stationnement_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "places_stationnement_velo_1000")
  expect_identical(d$unit, "places / 1 000 hab")
  expect_true(d$composable)
  expect_length(d$axes, 0L)
  expect_identical(names(d), c(
    "resource_id", "unit", "composable", "axes", "valid_combinations",
    "target_set", "reference_version", "sources", "source_sets",
    "derivation"))
  expect_setequal(d$sources$source_id,
                  c("stationnement-velo", "serie_historique"))
  expect_identical(d$derivation, list(
    commune = list(mode = "source"),
    epci = list(mode = "sum"),
    departement = list(mode = "sum"),
    region = list(mode = "sum")))
  expect_named(res$cellules, c(
    "cible", "type", "numerateur", "denominateur", "statut", "jeu"))

  a <- cellule_mobilite_v2(res, "22001", "commune")
  expect_equal(a$numerateur, 30)
  expect_equal(a$denominateur, 1000)
  expect_identical(a$statut, "measured")
  z <- cellule_mobilite_v2(res, "22002", "commune")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  expect_equal(z$denominateur, 2000)
  r <- cellule_mobilite_v2(res, "53", "region")
  expect_equal(r$numerateur, 65)
  expect_equal(r$denominateur, 10500)
  # Commune absente du hub : numérateur NA => not_available sans nombres.
  absent_hub <- cellule_mobilite_v2(res, "29002", "commune")
  expect_identical(absent_hub$statut, "not_available")
  expect_true(is.na(absent_hub$numerateur))
  expect_true(is.na(absent_hub$denominateur))

  for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                          c("29301", "uu"), c("22001", "bv"))) {
    x <- cellule_mobilite_v2(res, cible_type[1], cible_type[2])
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
    expect_identical(
      sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2]),
      sort(c("stationnement-velo", "serie_historique")))
  }

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 1L)
  expect_equal(recu$elements, length(jeu$ordre_cibles))
})

test_that("places_stationnement_voiture_1000 : Composantes places_voiture/population, repool parkings", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_places_stationnement_voiture_1000(
    agregats_stationnement_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "places_stationnement_voiture_1000")
  expect_identical(d$unit, "places / 1 000 hab")
  expect_true(d$composable)
  expect_length(d$axes, 0L)
  expect_setequal(d$sources$source_id, c(
    "osm_reseaux", "communes_limites", "serie_historique"))
  expect_false("stationnement-velo" %in% d$sources$source_id)
  attendu_repool <- list(mode = "repool", grain = "parkings_osm")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))

  a <- cellule_mobilite_v2(res, "22001", "commune")
  expect_equal(a$numerateur, 100)
  expect_equal(a$denominateur, 1000)
  expect_identical(a$statut, "measured")
  z <- cellule_mobilite_v2(res, "29001", "commune")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  expect_equal(z$denominateur, 3000)
  r <- cellule_mobilite_v2(res, "53", "region")
  expect_equal(r$numerateur, 270)
  expect_equal(r$denominateur, 10500)

  for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                          c("29301", "uu"), c("22001", "bv"))) {
    x <- cellule_mobilite_v2(res, cible_type[1], cible_type[2])
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
    expect_identical(
      sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2]),
      sort(c("osm_reseaux", "communes_limites", "serie_historique")))
  }

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 1L)
})

test_that("stationnement_velo_par_voiture : ratio de comptes, dénominateur 0 ou absent => not_available", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_stationnement_velo_par_voiture(
    agregats_stationnement_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "stationnement_velo_par_voiture")
  expect_identical(d$unit, "places vélo / place voiture")
  expect_true(d$composable)
  expect_length(d$axes, 0L)
  expect_setequal(d$sources$source_id, c(
    "stationnement-velo", "osm_reseaux", "communes_limites"))
  attendu_repool <- list(mode = "repool", grain = "parkings_osm")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))

  a <- cellule_mobilite_v2(res, "22001", "commune")
  expect_equal(a$numerateur, 30)
  expect_equal(a$denominateur, 100)
  expect_identical(a$statut, "measured")
  z <- cellule_mobilite_v2(res, "22002", "commune")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  expect_equal(z$denominateur, 50)
  # Dénominateur nul (aucune place voiture estimée) : not_available.
  d0 <- cellule_mobilite_v2(res, "29001", "commune")
  expect_identical(d0$statut, "not_available")
  expect_true(is.na(d0$numerateur))
  expect_true(is.na(d0$denominateur))
  # Numérateur absent (commune hors hub) : not_available.
  n0 <- cellule_mobilite_v2(res, "29002", "commune")
  expect_identical(n0$statut, "not_available")
  r <- cellule_mobilite_v2(res, "53", "region")
  expect_equal(r$numerateur, 65)
  expect_equal(r$denominateur, 270)

  for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                          c("29301", "uu"), c("22001", "bv"))) {
    x <- cellule_mobilite_v2(res, cible_type[1], cible_type[2])
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
    expect_identical(
      sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2]),
      sort(c("stationnement-velo", "osm_reseaux", "communes_limites")))
  }

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 1L)
})

test_that("stationnement : dénominateur population nul => not_available", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_stationnement_v2mob()
  agg$population[agg$code == "29002"] <- 0
  res_v <- ressource_places_stationnement_velo_1000(
    agg, jeu, vintages_mobilite_v2())
  res_c <- ressource_places_stationnement_voiture_1000(
    agg, jeu, vintages_mobilite_v2())
  for (res in list(res_v, res_c)) {
    x <- cellule_mobilite_v2(res, "29002", "commune")
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
  }
})

test_that("stationnement : codes dupliqués ou hors jeu refusés en nommant le code", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_stationnement_v2mob()
  doublon <- dplyr::bind_rows(agg, agg[agg$code == "22001", ])
  expect_error(
    ressource_places_stationnement_velo_1000(
      doublon, jeu, vintages_mobilite_v2()),
    "22001")
  hors <- agg
  hors$code[hors$code == "29083"] <- "99998"
  expect_error(
    ressource_places_stationnement_voiture_1000(
      hors, jeu, vintages_mobilite_v2()),
    "99998")
})
