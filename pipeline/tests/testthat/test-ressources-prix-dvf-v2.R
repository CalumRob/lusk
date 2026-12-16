# Ressource prix/m² DVF en Forme commune (#1361 PR1, ADR-0053 ; scindée par
# agrégat en issue #1424 S7 P2) : la définition prix (ressources_prix_dvf.R)
# sur le fixture commité (helper-fixture-logement.R), sans base — valeur
# seule, pool puis années, suppression par coordonnée. Les épingles
# parquet/descripteur transverses vivent dans
# test-ressources-logement-stock-v2.R.

test_that("prix_m2 : valeur seule, pool puis années, suppression par coordonnée", {
  fx <- fixture_ressources_logement()
  res <- ressource_prix_m2(fx$agregats_prix, fx$jeu, fx$vintages_prix)

  expect_false(res$descripteur$composable)
  # #1500 : une médiane par territoire se combine par la Moyenne des valeurs.
  expect_identical(res$descripteur$combinaison, "moyenne_des_valeurs")
  expect_identical(res$descripteur$unit, "€/m²")
  expect_identical(res$descripteur$axes,
                   list(list(name = "annee",
                             keys = c("pool", as.character(ANNEE_DVF)))))
  expect_named(res$cellules, c("cible", "type", "annee", "valeur", "statut", "jeu"))

  pool_a1 <- cellule_logement_v2(res, "22001", "annee", "pool")
  expect_equal(pool_a1$valeur, 525)
  expect_equal(pool_a1$statut, "measured")
  # A1 n'a rien vendu en 2024 : n=0 -> not_available, jamais suppressed.
  expect_equal(cellule_logement_v2(res, "22001", "annee", "2024")$statut,
               "not_available")
  expect_true(is.na(cellule_logement_v2(res, "22001", "annee", "2024")$valeur))
  # B : poolée 750 ≠ 2025 (550) ; 2024 n=4 -> suppressed ; 2025 n=10 mesurée.
  expect_equal(cellule_logement_v2(res, "29001", "annee", "pool")$valeur, 750)
  expect_equal(cellule_logement_v2(res, "29001", "annee", "2025")$valeur, 550)
  expect_equal(cellule_logement_v2(res, "29001", "annee", "2024")$statut,
               "suppressed")
  expect_equal(cellule_logement_v2(res, "29001", "annee", "2025")$statut,
               "measured")
  # D : 3 mutations au total -> poolée suppressed, sans valeur.
  pool_d <- cellule_logement_v2(res, "22002", "annee", "pool")
  expect_equal(pool_d$statut, "suppressed")
  expect_true(is.na(pool_d$valeur))
  # Agrégats et région.
  expect_equal(cellule_logement_v2(res, "200000001", "annee", "pool")$valeur, 550)
  expect_equal(cellule_logement_v2(res, "53", "annee", "pool")$valeur, 550)

  recu <- ronde_logement_v2(res, fx$jeu)
  expect_equal(recu$lignes, 6L)
})

test_that("agregats_prix_dvf : médianes DVF brutes non masquées (#1361 PR3, #1424 S7 P2)", {
  fx <- fixture_ressources_logement()
  agg <- fx$agregats_prix

  # L'intermédiaire porte les médianes NON supprimées avec leurs comptes —
  # le masquage sous le seuil vit dans le builder prix (statut `suppressed`,
  # valeur NA), jamais dans l'agrégat.
  d <- agg[agg$code == "22002", ]
  expect_equal(d$prix_m2_n, 3L)
  expect_equal(d$prix_m2_median, 2000)
  expect_equal(d$prix_m2_2025_median, 1500)
  expect_equal(d$prix_m2_2025_n, 2L)
  expect_equal(d$prix_m2_2024_median, 3000)
  b2024 <- agg[agg$code == "29001", ]
  expect_equal(b2024$prix_m2_2024_median, 2150)
  expect_equal(b2024$prix_m2_2024_n, 4L)
  # Sans transaction sur la coordonnée : compte 0, médiane absente.
  a1 <- agg[agg$code == "22001", ]
  expect_equal(a1$prix_m2_2024_n, 0L)
  expect_true(is.na(a1$prix_m2_2024_median))

  # … et le builder masque bien ces médianes brutes sous le seuil / hors
  # observation : D poolée suppressed sans valeur, B 2024 suppressed.
  prix <- ressource_prix_m2(agg, fx$jeu, fx$vintages_prix)
  expect_equal(cellule_logement_v2(prix, "22002", "annee", "pool")$statut,
               "suppressed")
  expect_true(is.na(cellule_logement_v2(prix, "22002", "annee", "pool")$valeur))
  expect_equal(cellule_logement_v2(prix, "29001", "annee", "2024")$statut,
               "suppressed")
  expect_true(is.na(cellule_logement_v2(prix, "29001", "annee", "2024")$valeur))
})
