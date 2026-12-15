# Ressource offre_tc en Forme commune (#1363 PR2, ADR-0053/ADR-0054) : la
# part des adresses résidentielles à moins de 500 m d'un arrêt, tranchée
# comme ratio de Composantes (n_proches / n_adresses) de l'agrégat
# `agregats_offre_tc`. Une commune sans adresse dans le spine (les deux îles)
# est `not_available` et ne contribue à aucun niveau (couverture, décision
# owner #1362) ; la dérivation est `repool` grain `address_rows` à tous les
# niveaux calculés, et le jeu de sources porte le spine `aedar_adresses`.

agregats_offre_tc_v2mob <- function() {
  tibble::tribble(
    ~code, ~type, ~n_adresses, ~n_proches,
    "22001", "commune", 100, 50,
    "22002", "commune", 300, 240,
    "29001", "commune", 200, 40,
    "29002", "commune", 400, 0,
    "29083", "commune", NA_real_, NA_real_,
    "200000001", "epci", 400, 290,
    "200000002", "epci", 600, 40,
    "22", "departement", 400, 290,
    "29", "departement", 600, 40,
    "53", "region", 1000, 330
  )
}

test_that("offre_tc : Composantes proches/adresses, jeu {korrigo, spine}, dérivation repool", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_offre_tc(
    agregats_offre_tc_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "offre_tc")
  expect_identical(d$unit, "%")
  expect_true(d$composable)
  expect_length(d$axes, 0L)
  expect_identical(names(d), c(
    "resource_id", "unit", "composable", "axes", "valid_combinations",
    "target_set", "reference_version", "sources", "source_sets",
    "derivation"))
  expect_setequal(d$sources$source_id, c("korrigo", "aedar_adresses"))
  attendu_repool <- list(mode = "repool", grain = "address_rows")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))
  expect_named(res$cellules, c(
    "cible", "type", "numerateur", "denominateur", "statut", "jeu"))

  a <- cellule_mobilite_v2(res, "22001", "commune")
  expect_equal(a$numerateur, 50)
  expect_equal(a$denominateur, 100)
  expect_identical(a$statut, "measured")
  # Zéro couvert (29002 : 400 adresses, aucune proche) : mesuré 0.
  z <- cellule_mobilite_v2(res, "29002", "commune")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  expect_equal(z$denominateur, 400)
  # Couverture : l'île sans adresse du spine reste not_available sans nombres.
  ile <- cellule_mobilite_v2(res, "29083", "commune")
  expect_identical(ile$statut, "not_available")
  expect_true(is.na(ile$numerateur))
  expect_true(is.na(ile$denominateur))
  # Agrégats : ratios des sommes couvertes.
  e <- cellule_mobilite_v2(res, "200000001", "epci")
  expect_equal(e$numerateur, 290)
  expect_equal(e$denominateur, 400)
  expect_identical(e$statut, "measured")
  r <- cellule_mobilite_v2(res, "53", "region")
  expect_equal(r$numerateur, 330)
  expect_equal(r$denominateur, 1000)

  for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                          c("29301", "uu"), c("22001", "bv"))) {
    x <- cellule_mobilite_v2(res, cible_type[1], cible_type[2])
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
    expect_identical(
      sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2]),
      sort(c("korrigo", "aedar_adresses")))
  }
  expect_identical(
    sources_cellule_mobilite_v2(res, "29083", "commune"),
    sort(c("korrigo", "aedar_adresses")))

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 1L)
  expect_equal(recu$elements, length(jeu$ordre_cibles))
})

test_that("offre_tc : dénominateur nul => not_available sans nombres", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_offre_tc_v2mob()
  agg$n_adresses[agg$code == "29002"] <- 0
  agg$n_proches[agg$code == "29002"] <- 0
  res <- ressource_offre_tc(agg, jeu, vintages_mobilite_v2())
  x <- cellule_mobilite_v2(res, "29002", "commune")
  expect_identical(x$statut, "not_available")
  expect_true(is.na(x$numerateur))
  expect_true(is.na(x$denominateur))
})

test_that("offre_tc : codes dupliqués ou hors jeu refusés en nommant le code", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_offre_tc_v2mob()
  doublon <- dplyr::bind_rows(agg, agg[agg$code == "22001", ])
  expect_error(
    ressource_offre_tc(doublon, jeu, vintages_mobilite_v2()),
    "22001")
  hors <- agg
  hors$code[hors$code == "29083"] <- "99998"
  expect_error(
    ressource_offre_tc(hors, jeu, vintages_mobilite_v2()),
    "99998")
})
