# Ressources du ravitaillement en Forme commune (#1363 PR2, ADR-0053/
# ADR-0054) : les cinq ressources tranchées depuis l'agrégat
# `agregats_ravitaillement` — deux comptes (bornes IRVE, stations-service
# B316), deux taux sur la population RP 2023 canonique (Q-M9 : `serie_historique`)
# et le ratio bornes/stations. Les nombres à la main migrent de
# test-mobilite-ravitaillement.R et test-mobilite.R (zéro observé 22001,
# stations 6 en région, bornes 4/2/1/3, ratio indisponible sans station).
# B316 : une observation absente (NA) reste absente et se propage aux
# niveaux (règle poison M-D6 portée par l'agrégat) ; un bornes zéro reste un
# fait mesuré.

agregats_ravitaillement_v2mob <- function() {
  tibble::tribble(
    ~code, ~type, ~nb_bornes, ~stations_service, ~population,
    "22001", "commune", 4, 0, 1000,
    "22002", "commune", 2, 2, 2000,
    "29001", "commune", 1, 1, 3000,
    "29002", "commune", 3, 3, 4000,
    "29083", "commune", 0, 0, 500,
    "200000001", "epci", 6, 2, 3000,
    "200000002", "epci", 4, 4, 7000,
    "22", "departement", 6, 2, 3000,
    "29", "departement", 4, 4, 7500,
    "53", "region", 10, 6, 10500
  )
}

test_that("bornes_recharge et bornes_recharge_1000 : valeur et Composantes, repool irve", {
  jeu <- jeu_mobilite_v2()
  vint <- vintages_mobilite_v2()
  val <- ressource_bornes_recharge(
    agregats_ravitaillement_v2mob(), jeu, vint)
  d <- val$descripteur
  expect_identical(d$resource_id, "bornes_recharge")
  expect_identical(d$unit, "bornes")
  expect_false(d$composable)
  # #1500 : un compte de bornes s'additionne exactement sur une Cohorte.
  expect_identical(d$combinaison, "somme")
  expect_length(d$axes, 0L)
  expect_identical(d$sources$source_id, "bornes-recharges")
  attendu_repool <- list(mode = "repool", grain = "irve_stations")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))
  expect_named(val$cellules,
               c("cible", "type", "valeur", "statut", "jeu"))
  expect_equal(cellule_mobilite_v2(val, "22001", "commune")$valeur, 4)
  expect_identical(cellule_mobilite_v2(val, "22001", "commune")$statut,
                   "measured")
  z <- cellule_mobilite_v2(val, "29083", "commune")
  expect_identical(z$statut, "measured")
  expect_equal(z$valeur, 0)
  expect_equal(cellule_mobilite_v2(val, "53", "region")$valeur, 10)
  for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                          c("29301", "uu"), c("22001", "bv"))) {
    x <- cellule_mobilite_v2(val, cible_type[1], cible_type[2])
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$valeur))
    expect_identical(
      sources_cellule_mobilite_v2(val, cible_type[1], cible_type[2]),
      "bornes-recharges")
  }
  ronde_mobilite_v2(val, jeu)

  taux <- ressource_bornes_recharge_1000(
    agregats_ravitaillement_v2mob(), jeu, vint)
  d <- taux$descripteur
  expect_identical(d$resource_id, "bornes_recharge_1000")
  expect_identical(d$unit, "bornes / 1 000 hab")
  expect_true(d$composable)
  expect_length(d$axes, 0L)
  expect_setequal(d$sources$source_id,
                  c("bornes-recharges", "serie_historique"))
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))
  expect_named(taux$cellules, c(
    "cible", "type", "numerateur", "denominateur", "statut", "jeu"))
  a <- cellule_mobilite_v2(taux, "22001", "commune")
  expect_equal(a$numerateur, 4)
  expect_equal(a$denominateur, 1000)
  expect_identical(a$statut, "measured")
  z <- cellule_mobilite_v2(taux, "29083", "commune")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  expect_equal(z$denominateur, 500)
  r <- cellule_mobilite_v2(taux, "53", "region")
  expect_equal(r$numerateur, 10)
  expect_equal(r$denominateur, 10500)
  expect_identical(
    sources_cellule_mobilite_v2(taux, "99999", "commune"),
    sort(c("bornes-recharges", "serie_historique")))
  ronde_mobilite_v2(taux, jeu)
})

test_that("stations_service et stations_service_1000 : valeur et Composantes, source/sum, poison B316", {
  jeu <- jeu_mobilite_v2()
  vint <- vintages_mobilite_v2()
  val <- ressource_stations_service(
    agregats_ravitaillement_v2mob(), jeu, vint)
  d <- val$descripteur
  expect_identical(d$resource_id, "stations_service")
  expect_identical(d$unit, "stations")
  expect_false(d$composable)
  # #1500 : un compte de stations-service s'additionne exactement.
  expect_identical(d$combinaison, "somme")
  expect_length(d$axes, 0L)
  expect_identical(d$sources$source_id, "bpe_b316")
  attendu_somme <- list(
    commune = list(mode = "source"), epci = list(mode = "sum"),
    departement = list(mode = "sum"), region = list(mode = "sum"))
  expect_identical(d$derivation, attendu_somme)
  expect_named(val$cellules,
               c("cible", "type", "valeur", "statut", "jeu"))
  # Zéro observé (22001, 29083) : un fait mesuré, jamais une absence.
  z <- cellule_mobilite_v2(val, "22001", "commune")
  expect_identical(z$statut, "measured")
  expect_equal(z$valeur, 0)
  expect_equal(cellule_mobilite_v2(val, "22002", "commune")$valeur, 2)
  expect_equal(cellule_mobilite_v2(val, "53", "region")$valeur, 6)
  for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                          c("29301", "uu"), c("22001", "bv"))) {
    x <- cellule_mobilite_v2(val, cible_type[1], cible_type[2])
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$valeur))
    expect_identical(
      sources_cellule_mobilite_v2(val, cible_type[1], cible_type[2]),
      "bpe_b316")
  }
  ronde_mobilite_v2(val, jeu)

  taux <- ressource_stations_service_1000(
    agregats_ravitaillement_v2mob(), jeu, vint)
  d <- taux$descripteur
  expect_identical(d$resource_id, "stations_service_1000")
  expect_identical(d$unit, "stations / 1 000 hab")
  expect_true(d$composable)
  expect_length(d$axes, 0L)
  expect_setequal(d$sources$source_id, c("bpe_b316", "serie_historique"))
  expect_identical(d$derivation, attendu_somme)
  z <- cellule_mobilite_v2(taux, "22001", "commune")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  expect_equal(z$denominateur, 1000)
  e <- cellule_mobilite_v2(taux, "200000001", "epci")
  expect_equal(e$numerateur, 2)
  expect_equal(e$denominateur, 3000)
  r <- cellule_mobilite_v2(taux, "53", "region")
  expect_equal(r$numerateur, 6)
  expect_equal(r$denominateur, 10500)
  expect_identical(
    sources_cellule_mobilite_v2(taux, "99999", "commune"),
    sort(c("bpe_b316", "serie_historique")))
  ronde_mobilite_v2(taux, jeu)
})

test_that("stations_service : observation B316 absente propagée en not_available (poison M-D6)", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_ravitaillement_v2mob()
  # La commune 29002 n'est pas couverte par la BPE : son compte et tous les
  # agrégats qui la contiennent sont NA dans l'agrégat (règle poison).
  for (code in c("29002", "200000002", "29", "53")) {
    agg$stations_service[agg$code == code] <- NA_real_
  }
  vint <- vintages_mobilite_v2()
  stations <- ressource_stations_service(agg, jeu, vint)
  stations_1000 <- ressource_stations_service_1000(agg, jeu, vint)
  ratio <- ressource_bornes_ev_par_station_service(agg, jeu, vint)
  bornes <- ressource_bornes_recharge(agg, jeu, vint)
  bornes_1000 <- ressource_bornes_recharge_1000(agg, jeu, vint)
  for (code_type in list(c("29002", "commune"), c("200000002", "epci"),
                         c("29", "departement"), c("53", "region"))) {
    x <- cellule_mobilite_v2(stations, code_type[1], code_type[2])
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$valeur))
    y <- cellule_mobilite_v2(stations_1000, code_type[1], code_type[2])
    expect_identical(y$statut, "not_available")
    expect_true(is.na(y$numerateur))
    expect_true(is.na(y$denominateur))
    z <- cellule_mobilite_v2(ratio, code_type[1], code_type[2])
    expect_identical(z$statut, "not_available")
    expect_true(is.na(z$numerateur))
    expect_true(is.na(z$denominateur))
  }
  # Les densités de bornes restent calculables (aucun poison sur IRVE).
  b <- cellule_mobilite_v2(bornes_1000, "53", "region")
  expect_identical(b$statut, "measured")
  expect_equal(b$numerateur, 10)
  expect_equal(b$denominateur, 10500)
  expect_identical(
    cellule_mobilite_v2(bornes, "200000002", "epci")$statut, "measured")
  # Les autres communes observées gardent leur fait.
  o <- cellule_mobilite_v2(stations, "29001", "commune")
  expect_identical(o$statut, "measured")
  expect_equal(o$valeur, 1)
})

test_that("bornes_ev_par_station_service : ratio des comptes, dénominateur nul => not_available", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_bornes_ev_par_station_service(
    agregats_ravitaillement_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur
  expect_identical(d$resource_id, "bornes_ev_par_station_service")
  expect_identical(d$unit, "bornes / station")
  expect_true(d$composable)
  expect_length(d$axes, 0L)
  expect_setequal(d$sources$source_id, c("bornes-recharges", "bpe_b316"))
  attendu_repool <- list(mode = "repool", grain = "irve_stations")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))

  a <- cellule_mobilite_v2(res, "22002", "commune")
  expect_equal(a$numerateur, 2)
  expect_equal(a$denominateur, 2)
  expect_identical(a$statut, "measured")
  e <- cellule_mobilite_v2(res, "200000001", "epci")
  expect_equal(e$numerateur, 6)
  expect_equal(e$denominateur, 2)
  r <- cellule_mobilite_v2(res, "53", "region")
  expect_equal(r$numerateur, 10)
  expect_equal(r$denominateur, 6)
  # Dénominateur nul (aucune station-service) : not_available sans nombres.
  for (code in c("22001", "29083")) {
    z <- cellule_mobilite_v2(res, code, "commune")
    expect_identical(z$statut, "not_available")
    expect_true(is.na(z$numerateur))
    expect_true(is.na(z$denominateur))
  }
  for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                          c("29301", "uu"), c("22001", "bv"))) {
    x <- cellule_mobilite_v2(res, cible_type[1], cible_type[2])
    expect_identical(x$statut, "not_available")
    expect_identical(
      sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2]),
      sort(c("bornes-recharges", "bpe_b316")))
  }
  ronde_mobilite_v2(res, jeu)
})

test_that("ravitaillement : dénominateur population nul => taux not_available", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_ravitaillement_v2mob()
  agg$population[agg$code == "29002"] <- 0
  vint <- vintages_mobilite_v2()
  for (res in list(
    ressource_bornes_recharge_1000(agg, jeu, vint),
    ressource_stations_service_1000(agg, jeu, vint))) {
    x <- cellule_mobilite_v2(res, "29002", "commune")
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
  }
  # Les comptes (valeur) restent des faits.
  expect_identical(
    cellule_mobilite_v2(ressource_bornes_recharge(agg, jeu, vint),
                        "29002", "commune")$statut, "measured")
  expect_identical(
    cellule_mobilite_v2(ressource_stations_service(agg, jeu, vint),
                        "29002", "commune")$statut, "measured")
})

test_that("ravitaillement : codes dupliqués ou hors jeu refusés en nommant le code", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_ravitaillement_v2mob()
  doublon <- dplyr::bind_rows(agg, agg[agg$code == "22001", ])
  expect_error(
    ressource_bornes_recharge(doublon, jeu, vintages_mobilite_v2()),
    "22001")
  hors <- agg
  hors$code[hors$code == "29083"] <- "99998"
  expect_error(
    ressource_bornes_ev_par_station_service(
      hors, jeu, vintages_mobilite_v2()),
    "99998")
})
