# Ressources AEDAR v2 (#1363 PR4) ------------------------------------------------
# Trois ressources tranchées depuis `agregats_aedar` : aedar_part (composable
# %, parts pondérées par n_addresses), aedar_moyenne (composable
# équipements / adresse), aedar_distribution (valeur équipements, 11
# statistiques min/max/deciles). Axes et blocs valides : part/moyenne ont
# typequ (235 + ensemble) × horizon × mode avec ensemble SANS transit_gain ;
# distribution a typequ (235 réels) × horizon × mode × statistique, grille
# complète (valid_combinations NULL). Dérivation `source` aux quatre niveaux
# admin, zonages not_available sans déclaration, provenance par niveau.

aedar_v2_jeu_et_agregat <- function() {
  sq <- pr1_squelette()
  agg <- construire_agregats_aedar(aedar_v2_brut_valide(), sq)
  list(sq = sq, agg = agg, jeu = jeu_mobilite_v2(), vintages = vintages_aedar_v2(),
       brut = aedar_v2_brut_valide())
}

test_that("aedar_part : composable %, blocs valides, Composantes et provenance par niveau", {
  f <- aedar_v2_jeu_et_agregat()
  res <- ressource_aedar_part(f$agg, f$jeu, f$vintages)
  d <- res$descripteur
  jeu <- f$jeu
  registre <- read_aedar_typequ_registry()

  expect_identical(d$resource_id, "aedar_part")
  expect_identical(d$unit, "%")
  expect_true(d$composable)
  expect_identical(names(d), c(
    "resource_id", "unit", "composable", "axes", "valid_combinations",
    "target_set", "reference_version", "sources", "source_sets",
    "derivation"))
  expect_identical(d$axes[[1]]$name, "typequ")
  expect_identical(d$axes[[1]]$keys, c(as.character(registre$TYPEQU),
                                       "ensemble"))
  expect_identical(d$axes[[2]]$keys, c("5", "10", "15", "20"))
  expect_identical(d$axes[[3]]$keys,
                   c("walk", "transit", "transit_gain", "bike_lts2",
                     "bike_lts4", "car"))
  expect_length(d$valid_combinations, 2L)
  expect_identical(d$valid_combinations[[1]]$typequ,
                   as.character(registre$TYPEQU))
  expect_identical(d$valid_combinations[[1]]$mode,
                   c("walk", "transit", "transit_gain", "bike_lts2",
                     "bike_lts4", "car"))
  expect_identical(d$valid_combinations[[2]]$typequ, "ensemble")
  expect_identical(d$valid_combinations[[2]]$mode,
                   c("walk", "transit", "bike_lts2", "bike_lts4", "car"))
  expect_setequal(as.character(d$sources$source_id),
                  paste0("aedar_aggregate_",
                         c("commune", "epci", "departement", "region")))
  attendu_source <- list(mode = "source")
  expect_identical(d$derivation, list(
    commune = attendu_source, epci = attendu_source,
    departement = attendu_source, region = attendu_source))

  cellules <- res$cellules
  expect_true(is.data.frame(cellules))
  expect_identical(names(cellules), c(
    "typequ", "horizon", "mode", "numerateurs", "denominators", "statuts",
    "source_set_indexes"))
  expect_equal(nrow(cellules), 5660L)
  expect_identical(dim(cellules$numerateurs), c(5660L, length(jeu$ordre_cibles)))
  expect_equal(sum(cellules$typequ == "ensemble"), 20L)
  expect_false(any(cellules$typequ == "ensemble" &
                     cellules$mode == "transit_gain"))

  # Commune couverte 22001 : part source × n_addresses, dénominateur 100.
  source_22001 <- f$brut$commune[f$brut$commune$territory_id == "22001", ]
  tq7 <- as.character(registre$TYPEQU[7])
  c7 <- cellule_aedar_v2(res, jeu, "22001", "commune",
                         list(typequ = tq7, horizon = "5", mode = "walk"))
  expect_identical(c7$statut, "measured")
  expect_equal(c7$numerateur, source_22001$count_5_walk_share[7] * 100)
  expect_equal(c7$denominateur, 100)
  expect_identical(
    sources_cellule_aedar_v2(res, jeu, "22001", "commune",
                             list(typequ = tq7, horizon = "5", mode = "walk")),
    "aedar_aggregate_commune")

  # Niveau supérieur : n_addresses de la SOURCE (333 pour la région), pas la
  # somme des communes.
  region <- f$brut$region
  cr <- cellule_aedar_v2(res, jeu, "53", "region",
                         list(typequ = tq7, horizon = "10", mode = "car"))
  expect_identical(cr$statut, "measured")
  expect_equal(cr$denominateur, 333)
  expect_equal(cr$numerateur, region$count_10_car_share[7] * 333)
  expect_identical(
    sources_cellule_aedar_v2(res, jeu, "53", "region",
                             list(typequ = tq7, horizon = "10", mode = "car")),
    "aedar_aggregate_region")

  # Ensemble : numérateur = n_addresses × somme des parts des 235 TYPEQU
  # (drapeau d'ok calculé en couche 1) ; jamais transit_gain.
  ce <- cellule_aedar_v2(res, jeu, "22001", "commune",
                         list(typequ = "ensemble", horizon = "5",
                              mode = "walk"))
  expect_identical(ce$statut, "measured")
  expect_equal(ce$numerateur, 100 * sum(source_22001$count_5_walk_share))
  expect_equal(ce$denominateur, 100)
  ce_reg <- cellule_aedar_v2(res, jeu, "53", "region",
                             list(typequ = "ensemble", horizon = "15",
                                  mode = "bike_lts4"))
  expect_identical(ce_reg$statut, "measured")
  expect_equal(ce_reg$numerateur,
               333 * sum(region$count_15_bike_lts4_share))
  expect_equal(ce_reg$denominateur, 333)
  expect_identical(
    sources_cellule_aedar_v2(res, jeu, "53", "region",
                             list(typequ = "ensemble", horizon = "15",
                                  mode = "bike_lts4")),
    "aedar_aggregate_region")

  # Non couverte (île 29083), absente des agrégats (99999), zonage (aav 042) :
  # not_available sans nombres, jeux de sources fidèles.
  for (cible in list(list("29083", "commune", "aedar_aggregate_commune"),
                     list("99999", "commune", "aedar_aggregate_commune"),
                     list("042", "aav", c("aedar_aggregate_commune",
                       "aedar_aggregate_epci", "aedar_aggregate_departement",
                       "aedar_aggregate_region")))) {
    x <- cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                          list(typequ = tq7, horizon = "5", mode = "walk"))
    expect_identical(x$statut, "not_available", info = cible[[1]])
    expect_true(is.na(x$numerateur), info = cible[[1]])
    expect_true(is.na(x$denominateur), info = cible[[1]])
    expect_identical(
      sources_cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                               list(typequ = tq7, horizon = "5",
                                    mode = "walk")),
      sort(cible[[3]]), info = cible[[1]])
  }
  # Ensemble non couvert/absent/zonage : not_available sans nombres.
  for (cible in list(c("29083", "commune"), c("99999", "commune"),
                     c("042", "aav"))) {
    x <- cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                          list(typequ = "ensemble", horizon = "5",
                               mode = "walk"))
    expect_identical(x$statut, "not_available", info = cible[[1]])
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
  }

  recu <- ronde_aedar_v2(res, jeu)
  expect_equal(recu$lignes, 5660L)
  expect_equal(recu$elements, 5660L * length(jeu$ordre_cibles))
})

test_that("aedar_moyenne : composable équipements / adresse, mêmes blocs, valeurs source × adresses", {
  f <- aedar_v2_jeu_et_agregat()
  res <- ressource_aedar_moyenne(f$agg, f$jeu, f$vintages)
  d <- res$descripteur
  jeu <- f$jeu
  registre <- read_aedar_typequ_registry()
  expect_identical(d$resource_id, "aedar_moyenne")
  expect_identical(d$unit, "équipements / adresse")
  expect_true(d$composable)
  expect_identical(d$axes[[1]]$keys,
                   c(as.character(registre$TYPEQU), "ensemble"))
  expect_identical(d$valid_combinations[[2]]$mode,
                   c("walk", "transit", "bike_lts2", "bike_lts4", "car"))
  expect_equal(nrow(res$cellules), 5660L)
  source_22001 <- f$brut$commune[f$brut$commune$territory_id == "22001", ]
  tq7 <- as.character(registre$TYPEQU[7])
  c7 <- cellule_aedar_v2(res, jeu, "22001", "commune",
                         list(typequ = tq7, horizon = "5", mode = "walk"))
  expect_identical(c7$statut, "measured")
  expect_equal(c7$numerateur, source_22001$count_5_walk_mean[7] * 100)
  expect_equal(c7$denominateur, 100)
  ce <- cellule_aedar_v2(res, jeu, "22001", "commune",
                         list(typequ = "ensemble", horizon = "5",
                              mode = "walk"))
  expect_identical(ce$statut, "measured")
  expect_equal(ce$numerateur, 100 * sum(source_22001$count_5_walk_mean))
  expect_equal(ce$denominateur, 100)
  # Île non couverte : indisponible sans nombres.
  ile <- cellule_aedar_v2(res, jeu, "29083", "commune",
                          list(typequ = tq7, horizon = "5", mode = "walk"))
  expect_identical(ile$statut, "not_available")
  expect_true(is.na(ile$numerateur))
  expect_true(is.na(ile$denominateur))
  recu <- ronde_aedar_v2(res, jeu)
  expect_equal(recu$lignes, 5660L)
})

test_that("aedar_distribution : valeur équipements, 62 040 combinaisons, grille complète sans ensemble", {
  f <- aedar_v2_jeu_et_agregat()
  res <- ressource_aedar_distribution(f$agg, f$jeu, f$vintages)
  d <- res$descripteur
  jeu <- f$jeu
  registre <- read_aedar_typequ_registry()
  expect_identical(d$resource_id, "aedar_distribution")
  expect_identical(d$unit, "équipements")
  expect_false(d$composable)
  expect_null(d$valid_combinations)
  expect_identical(d$axes[[1]]$keys, as.character(registre$TYPEQU))
  expect_false("ensemble" %in% d$axes[[1]]$keys)
  expect_identical(d$axes[[2]]$keys, c("5", "10", "15", "20"))
  expect_identical(d$axes[[3]]$keys,
                   c("walk", "transit", "transit_gain", "bike_lts2",
                     "bike_lts4", "car"))
  expect_identical(d$axes[[4]]$keys,
                   c("min", "max", "decile1", "decile2", "decile3",
                     "decile4", "decile5", "decile6", "decile7", "decile8",
                     "decile9"))
  expect_identical(d$derivation, list(
    commune = list(mode = "source"), epci = list(mode = "source"),
    departement = list(mode = "source"), region = list(mode = "source")))
  # #1500 : Combinaison par clé de l'axe `statistique` — min exact en
  # minimum, max exact en maximum, déciles (et toute autre clé) par la
  # Moyenne des valeurs.
  expect_identical(d$combinaison, stats::setNames(
    lapply(c("min", "max", paste0("decile", 1:9)), function(stat) {
      if (stat == "min") "minimum"
      else if (stat == "max") "maximum"
      else "moyenne_des_valeurs"
    }),
    c("min", "max", paste0("decile", 1:9))))
  cellules <- res$cellules
  expect_identical(names(cellules), c(
    "typequ", "horizon", "mode", "statistique", "valeurs", "statuts",
    "source_set_indexes"))
  expect_equal(nrow(cellules), 62040L)
  expect_identical(dim(cellules$valeurs), c(62040L, length(jeu$ordre_cibles)))
  expect_false(any(cellules$typequ == "ensemble"))

  source_22001 <- f$brut$commune[f$brut$commune$territory_id == "22001", ]
  tq7 <- as.character(registre$TYPEQU[7])
  for (stat in c("min", "max", "decile5")) {
    x <- cellule_aedar_v2(res, jeu, "22001", "commune",
                          list(typequ = tq7, horizon = "5", mode = "walk",
                               statistique = stat))
    expect_identical(x$statut, "measured")
    expect_equal(x$valeur,
                 source_22001[[paste0("count_5_walk_", stat)]][7])
    expect_identical(
      sources_cellule_aedar_v2(res, jeu, "22001", "commune",
                               list(typequ = tq7, horizon = "5",
                                    mode = "walk", statistique = stat)),
      "aedar_aggregate_commune")
  }
  # transit_gain est un mode ordinaire de la distribution.
  s <- source_22001[[paste0("count_5_transit_gain_", "decile1")]][7]
  tg <- cellule_aedar_v2(res, jeu, "22001", "commune",
                         list(typequ = tq7, horizon = "5",
                              mode = "transit_gain", statistique = "decile1"))
  expect_identical(tg$statut, "measured")
  expect_equal(tg$valeur, s)
  # Non couverte, absente, zonage : not_available sans valeur ; zonage porte
  # le jeu complet des quatre fichiers.
  for (cible in list(list("29083", "commune", "aedar_aggregate_commune"),
                     list("99999", "commune", "aedar_aggregate_commune"),
                     list("042", "aav", c("aedar_aggregate_commune",
                       "aedar_aggregate_epci", "aedar_aggregate_departement",
                       "aedar_aggregate_region")))) {
    x <- cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                          list(typequ = tq7, horizon = "5", mode = "walk",
                               statistique = "min"))
    expect_identical(x$statut, "not_available", info = cible[[1]])
    expect_true(is.na(x$valeur), info = cible[[1]])
    expect_identical(
      sources_cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                               list(typequ = tq7, horizon = "5",
                                    mode = "walk", statistique = "min")),
      sort(cible[[3]]), info = cible[[1]])
  }
  recu <- ronde_aedar_v2(res, jeu)
  expect_equal(recu$lignes, 62040L)
  expect_equal(recu$elements, 62040L * length(jeu$ordre_cibles))
})

test_that("les builders AEDAR refusent colonne absente, cible hors jeu, doublon et source manquante", {
  f <- aedar_v2_jeu_et_agregat()
  # Colonne de mesure absente.
  agg <- f$agg
  agg$facts$count_5_walk_share <- NULL
  expect_error(ressource_aedar_part(agg, f$jeu, f$vintages),
               "count_5_walk_share")
  agg2 <- f$agg
  agg2$facts$count_5_walk_min <- NULL
  expect_error(ressource_aedar_distribution(agg2, f$jeu, f$vintages),
               "count_5_walk_min")
  # Doublon territoire × TYPEQU dans les faits.
  agg <- f$agg
  agg$facts <- rbind(agg$facts,
                     agg$facts[agg$facts$type == "region" &
                                 agg$facts$typequ == "A104", ][1, ])
  expect_error(ressource_aedar_part(agg, f$jeu, f$vintages), "doublon")
  # Cible hors jeu dans les faits (nommée).
  agg <- f$agg
  agg$facts$code[agg$facts$type == "epci"] <- "299999999"
  expect_error(ressource_aedar_part(agg, f$jeu, f$vintages), "299999999")
  # TYPEQU hors registre.
  agg <- f$agg
  agg$facts$typequ[1] <- "Z999"
  expect_error(ressource_aedar_distribution(agg, f$jeu, f$vintages), "Z999")
  # Table des vintages amputée d'un niveau : refus nommant la source.
  vint <- f$vintages
  vint <- vint[vint$id != "aedar_aggregate_region", ]
  expect_error(ressource_aedar_part(f$agg, f$jeu, vint),
               "aedar_aggregate_region")
  # Agrégat non conforme.
  expect_error(ressource_aedar_part(list(), f$jeu, f$vintages),
               "facts")
})
