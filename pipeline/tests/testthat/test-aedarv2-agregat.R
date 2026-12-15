# Agrégat AEDAR v2 (#1363 PR4) ------------------------------------------------
# `agregats_aedar` : les faits des quatre niveaux admin joints au squelette
# canonique (une ligne par territoire admin × TYPEQU, 312 mesures), plus la
# table des territoires avec `n_addresses`, `coverage_status` et les 40
# lectures d'ensemble (numérateur + drapeau d'ok) calculées une seule fois en
# couche 1. Refus bruyants : couvert=>fini, non couvert=>NA, n_addresses
# constant par territoire, couverture exacte du squelette.

test_that("construire_agregats_aedar : faits denses, mesures copiées par niveau, 40 lectures d'ensemble", {
  sq <- pr1_squelette()
  brut <- aedar_v2_brut_valide()
  agg <- construire_agregats_aedar(brut, sq)

  expect_identical(names(agg), c("facts", "territoires"))
  faits <- agg$facts
  terr <- agg$territoires
  expect_true(all(c("type", "code", "typequ", "n_addresses", "n_observed",
                    "coverage_status", AEDAR_AGGREGATE_MEASURES) %in%
                    names(faits)))
  expect_equal(nrow(faits), 10L * 235L)
  expect_equal(nrow(terr), 10L)
  expect_identical(names(terr)[1:4],
                   c("type", "code", "n_addresses", "coverage_status"))
  expect_length(grep("^ensemble_", names(terr)), 80L)

  # Chaque territoire admin du squelette porte les 235 TYPEQU du registre.
  registre <- read_aedar_typequ_registry()
  for (level in AEDAR_AGGREGATE_LEVELS) {
    sous <- faits[faits$type == level, , drop = FALSE]
    codes <- sq$code[sq$type == level]
    expect_equal(nrow(sous), length(codes) * 235L, info = level)
    for (code in codes) {
      expect_identical(as.character(sous$typequ[sous$code == code]),
                       as.character(registre$TYPEQU), info = paste(level, code))
    }
  }

  # Dérivation source à tous les niveaux : les dénominateurs des niveaux
  # supérieurs sont ceux de la source, pas les sommes communales.
  adr <- stats::setNames(terr$n_addresses, terr$code)
  expect_equal(unname(adr[["53"]]), 333)
  expect_equal(unname(adr[["200000001"]]), 150)
  expect_equal(unname(adr[["200000002"]]), 900)
  expect_equal(unname(adr[["22"]]), 111)
  expect_equal(unname(adr[["29083"]]), 0)
  expect_true(all(terr$coverage_status[terr$code == "29083"] ==
                    "uncovered_no_bdnb_residential_origins"))
  expect_true(all(terr$coverage_status[terr$code != "29083"] == "covered"))

  # Un territoire couvert : toutes les mesures finies ; l'île sans adresse :
  # aucune mesure (la source est copiée telle quelle).
  couvert <- faits$coverage_status == "covered"
  valeurs <- as.matrix(faits[, AEDAR_AGGREGATE_MEASURES, drop = FALSE])
  expect_true(all(!is.na(valeurs[couvert, , drop = FALSE])))
  expect_true(all(is.finite(valeurs[couvert, , drop = FALSE])))
  expect_true(all(is.na(valeurs[!couvert, , drop = FALSE])))
  # Le partage AEDAR d'un TYPEQU d'un territoire est la valeur source copiée.
  source_22001 <- brut$commune[brut$commune$territory_id == "22001", ]
  row_fait <- faits[faits$type == "commune" & faits$code == "22001" &
                      faits$typequ == registre$TYPEQU[7], ]
  expect_equal(row_fait$count_5_walk_share,
               source_22001$count_5_walk_share[7])
  expect_equal(row_fait$count_20_car_mean,
               source_22001$count_20_car_mean[7])

  # Loi d'ensemble : numérateur = n_addresses × somme sur les 235 TYPEQU ;
  # disponibles pour tout territoire couvert, indisponibles pour l'île.
  part_22001 <- brut$commune[brut$commune$territory_id == "22001", ]
  attendu_part <- 100 * sum(part_22001$count_5_walk_share)
  attendu_moy <- 100 * sum(part_22001$count_5_walk_mean)
  t_22001 <- terr[terr$code == "22001" & terr$type == "commune", ]
  expect_true(t_22001$ensemble_part_5_walk_ok)
  expect_equal(t_22001$ensemble_part_5_walk_numerateur, attendu_part)
  expect_true(t_22001$ensemble_moyenne_5_walk_ok)
  expect_equal(t_22001$ensemble_moyenne_5_walk_numerateur, attendu_moy)
  # Le niveau région a ses propres faits d'ensemble (source 53, 333 adresses).
  region <- brut$region
  t_53 <- terr[terr$code == "53" & terr$type == "region", ]
  expect_equal(t_53$ensemble_part_10_bike_lts4_numerateur,
               333 * sum(region$count_10_bike_lts4_share))
  # Île non couverte : aucun drapeau vrai, aucun numérateur.
  t_ile <- terr[terr$code == "29083" & terr$type == "commune", ]
  drapeaux <- unlist(t_ile[grep("_ok$", names(t_ile))], use.names = FALSE)
  numerateurs <- unlist(t_ile[grep("_numerateur$", names(t_ile))],
                        use.names = FALSE)
  expect_true(all(!drapeaux))
  expect_true(all(is.na(numerateurs)))

  # Aucun transit_gain dans les lectures d'ensemble (5 modes × 4 horizons).
  expect_false(any(grepl("transit_gain", names(terr))))
  expect_equal(length(grep("ensemble_part_.*_ok$", names(terr))), 20L)
  expect_equal(length(grep("ensemble_moyenne_.*_ok$", names(terr))), 20L)
})

test_that("construire_agregats_aedar refuse les mesures incohérentes avec la couverture", {
  sq <- pr1_squelette()
  brut <- aedar_v2_brut_valide()
  # Couvert avec une mesure NA : corruption.
  casse <- brut
  i <- which(casse$commune$territory_id == "22001")[1]
  casse$commune$count_5_walk_share[i] <- NA_real_
  expect_error(construire_agregats_aedar(casse, sq),
               "mesure non finie pour un territoire couvert")
  # Non couvert avec une mesure présente : corruption.
  casse <- brut
  i <- which(casse$commune$territory_id == "29083")[1]
  casse$commune$count_5_walk_share[i] <- 0
  expect_error(construire_agregats_aedar(casse, sq),
               "mesure présente pour un territoire non couvert")
})

test_that("construire_agregats_aedar refuse n_addresses incohérent, couverture invalide et squelette décalé", {
  sq <- pr1_squelette()
  brut <- aedar_v2_brut_valide()
  # n_addresses différents entre deux TYPEQU d'un même territoire.
  casse <- brut
  i <- which(casse$region$TYPEQU == read_aedar_typequ_registry()$TYPEQU[2])
  casse$region$n_addresses[i] <- 334
  expect_error(construire_agregats_aedar(casse, sq),
               "n_addresses incohérent")
  # covered avec n_addresses = 0.
  casse <- brut
  casse$commune$coverage_status[casse$commune$territory_id == "29083"] <- "covered"
  expect_error(construire_agregats_aedar(casse, sq),
               "couverture incohérente")
  # Couverture invalide : le refus nomme le code inconnu.
  casse <- brut
  casse$region$coverage_status <- "peut_etre"
  expect_error(construire_agregats_aedar(casse, sq),
               "coverage_status invalide.*peut_etre")
  # Le code non couvert historique des agrégats poolés v1 reste admis,
  # avec la même équivalence non couvert <=> n_addresses == 0.
  casse <- brut
  casse$commune$coverage_status[casse$commune$territory_id == "29083"] <-
    "uncovered_no_address_origins"
  agg <- construire_agregats_aedar(casse, sq)
  expect_true(all(agg$territoires$coverage_status[
    agg$territoires$code == "29083"] == "uncovered_no_address_origins"))
  # Non couvert avec n_addresses > 0 : refusé.
  casse <- brut
  casse$commune$n_addresses[casse$commune$territory_id == "29083"] <- 5
  expect_error(construire_agregats_aedar(casse, sq),
               "couverture incohérente")
  # n_observed > n_addresses.
  casse <- brut
  casse$region$n_observed <- 334
  expect_error(construire_agregats_aedar(casse, sq),
               "n_observed hors")
  # Territoire hors squelette nommé.
  casse <- brut
  casse$epci$territory_id[casse$epci$territory_id == "200000002"] <- "299999999"
  expect_error(construire_agregats_aedar(casse, sq), "299999999")
  # Territoire du squelette absent du niveau, nommé.
  casse <- brut
  casse$departement <- casse$departement[casse$departement$territory_id != "29", ]
  expect_error(construire_agregats_aedar(casse, sq), "29")
  # Brut mal formé ou non validé.
  expect_error(construire_agregats_aedar(list(commune = brut$commune), sq),
               "quatre niveaux")
  expect_error(construire_agregats_aedar(brut, sq[, c("code")]),
               "squelette")
})

test_that("construire_agregats_aedar refuse un axe TYPEQU non dense", {
  sq <- pr1_squelette()
  brut <- aedar_v2_brut_valide()
  registre <- read_aedar_typequ_registry()
  # Une ligne TYPEQU manquante dans le niveau epci (axe non dense).
  casse <- brut
  casse$epci <- casse$epci[!duplicated(casse$epci[c("territory_id", "TYPEQU")]),
                           , drop = FALSE]
  casse$epci <- casse$epci[!(casse$epci$territory_id == "200000001" &
                               casse$epci$TYPEQU == registre$TYPEQU[10]), ]
  expect_error(construire_agregats_aedar(casse, sq), "non dense")
  # Doublon territoire × TYPEQU.
  casse <- brut
  casse$region <- rbind(casse$region,
                        casse$region[casse$region$TYPEQU == registre$TYPEQU[1], ])
  expect_error(construire_agregats_aedar(casse, sq), "doublon")
})
