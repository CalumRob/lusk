# Ressource surface_reseaux_routiers en Forme commune (#1363 PR2,
# ADR-0053/ADR-0054) : la part de la surface communale sous OCS-GE US4.1.1,
# tranchée comme ratio de Composantes (surface_routiere_m2 / aire_m2) de
# l'agrégat `agregats_surface_routiere` — jamais un taux pré-calculé.
# Dérivation repool grain ocsge_polygons à tous les niveaux calculés
# (l'intersection des polygones OCS-GE avec les limites est un repool).

agregats_surface_v2mob <- function() {
  tibble::tribble(
    ~code, ~type, ~surface_routiere_m2, ~aire_m2,
    "22001", "commune", 400, 4000000,
    "22002", "commune", 900, 4000000,
    "29001", "commune", 0, 4000000,
    "29002", "commune", 100, 2000000,
    "29083", "commune", 250, 1000000,
    "200000001", "epci", 1300, 8000000,
    "200000002", "epci", 100, 6000000,
    "22", "departement", 1300, 8000000,
    "29", "departement", 350, 7000000,
    "53", "region", 1650, 15000000
  )
}

test_that("surface_reseaux_routiers : Composantes surface/aire, dérivation repool", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_surface_reseaux_routiers(
    agregats_surface_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "surface_reseaux_routiers")
  expect_identical(d$unit, "%")
  expect_true(d$composable)
  expect_length(d$axes, 0L)
  expect_null(d$valid_combinations)
  expect_identical(d$target_set, "tous_territoires")
  expect_identical(names(d), c(
    "resource_id", "unit", "composable", "axes", "valid_combinations",
    "target_set", "reference_version", "sources", "source_sets",
    "derivation"))
  expect_setequal(d$sources$source_id,
                  c("ocsge_reseaux_routiers", "communes_limites"))
  attendu_repool <- list(mode = "repool", grain = "ocsge_polygons")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))
  expect_named(res$cellules, c(
    "cible", "type", "numerateur", "denominateur", "statut", "jeu"))

  a <- cellule_mobilite_v2(res, "22001", "commune")
  expect_equal(a$numerateur, 400)
  expect_equal(a$denominateur, 4000000)
  expect_identical(a$statut, "measured")
  z <- cellule_mobilite_v2(res, "29001", "commune")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  epci <- cellule_mobilite_v2(res, "200000001", "epci")
  expect_equal(epci$numerateur, 1300)
  expect_equal(epci$denominateur, 8000000)
  expect_true(epci$statut == "measured")
  reg <- cellule_mobilite_v2(res, "53", "region")
  expect_equal(reg$numerateur, 1650)
  expect_equal(reg$denominateur, 15000000)

  for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                          c("29301", "uu"), c("22001", "bv"))) {
    x <- cellule_mobilite_v2(res, cible_type[1], cible_type[2])
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
    expect_identical(
      sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2]),
      sort(c("ocsge_reseaux_routiers", "communes_limites")))
  }
  expect_identical(
    sources_cellule_mobilite_v2(res, "22001", "commune"),
    sort(c("ocsge_reseaux_routiers", "communes_limites")))

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 1L)
  expect_equal(recu$elements, length(jeu$ordre_cibles))
})

test_that("surface_reseaux_routiers : dénominateur nul => not_available sans nombres", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_surface_v2mob()
  agg$aire_m2[agg$code == "29002"] <- 0
  res <- ressource_surface_reseaux_routiers(
    agg, jeu, vintages_mobilite_v2())
  x <- cellule_mobilite_v2(res, "29002", "commune")
  expect_identical(x$statut, "not_available")
  expect_true(is.na(x$numerateur))
  expect_true(is.na(x$denominateur))
})

test_that("surface_reseaux_routiers : codes dupliqués ou hors jeu refusés en nommant le code", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_surface_v2mob()
  doublon <- dplyr::bind_rows(agg, agg[agg$code == "22001", ])
  expect_error(
    ressource_surface_reseaux_routiers(
      doublon, jeu, vintages_mobilite_v2()),
    "22001")
  hors <- agg
  hors$code[hors$code == "29083"] <- "99998"
  expect_error(
    ressource_surface_reseaux_routiers(
      hors, jeu, vintages_mobilite_v2()),
    "99998")
})
