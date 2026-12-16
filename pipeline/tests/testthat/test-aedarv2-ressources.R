# Ressources AEDAR v2 (#1363 PR4, #1522) ----------------------------------------
# Cinq ressources tranchées depuis `agregats_aedar` : aedar_part (composable
# %, parts pondérées par n_addresses), aedar_moyenne (composable
# équipements / adresse), aedar_distribution (valeur équipements, 11
# statistiques min/max/deciles), et les deux synthèses séparées aedar_volume
# (composable équipements / adresse, axes horizon × mode) et aedar_diversite
# (composable types d’équipements, axes horizon × mode). Axes et grilles :
# part/moyenne/distribution ont typequ = les 235 TYPEQU réels seulement (plus
# d'ensemble) ; part/moyenne en grille complète horizon × mode ; distribution
# en grille complète × statistique ; volume/diversité en grille complète
# horizon × mode de synthèse (5 modes, sans transit_gain). Dérivation `source`
# aux quatre niveaux admin, zonages not_available sans déclaration, provenance
# par niveau. Preuve d'égalité exacte : aedar_volume == l'ancienne cellule
# `aedar_moyenne[typequ=ensemble]` et aedar_diversite == le ratio stocké de
# l'ancienne cellule `aedar_part[typequ=ensemble]`.

aedar_v2_jeu_et_agregat <- function() {
  sq <- pr1_squelette()
  agg <- construire_agregats_aedar(aedar_v2_brut_valide(), sq)
  list(sq = sq, agg = agg, jeu = jeu_mobilite_v2(), vintages = vintages_aedar_v2(),
       brut = aedar_v2_brut_valide())
}

test_that("aedar_part : composable %, 235 TYPEQU sans ensemble, grille complète, provenance par niveau", {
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
  expect_identical(d$axes[[1]]$keys, as.character(registre$TYPEQU))
  expect_identical(d$axes[[2]]$keys, c("5", "10", "15", "20"))
  expect_identical(d$axes[[3]]$keys,
                   c("walk", "transit", "transit_gain", "bike_lts2",
                     "bike_lts4", "car"))
  expect_null(d$valid_combinations)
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
  expect_equal(nrow(cellules), 5640L)
  expect_identical(dim(cellules$numerateurs), c(5640L, length(jeu$ordre_cibles)))
  expect_false("ensemble" %in% as.character(cellules$typequ))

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

  recu <- ronde_aedar_v2(res, jeu)
  expect_equal(recu$lignes, 5640L)
  expect_equal(recu$elements, 5640L * length(jeu$ordre_cibles))
})

test_that("aedar_moyenne : composable équipements / adresse, 235 TYPEQU sans ensemble, valeurs source × adresses", {
  f <- aedar_v2_jeu_et_agregat()
  res <- ressource_aedar_moyenne(f$agg, f$jeu, f$vintages)
  d <- res$descripteur
  jeu <- f$jeu
  registre <- read_aedar_typequ_registry()
  expect_identical(d$resource_id, "aedar_moyenne")
  expect_identical(d$unit, "équipements / adresse")
  expect_true(d$composable)
  expect_identical(d$axes[[1]]$keys, as.character(registre$TYPEQU))
  expect_null(d$valid_combinations)
  expect_equal(nrow(res$cellules), 5640L)
  expect_false("ensemble" %in% as.character(res$cellules$typequ))
  source_22001 <- f$brut$commune[f$brut$commune$territory_id == "22001", ]
  tq7 <- as.character(registre$TYPEQU[7])
  c7 <- cellule_aedar_v2(res, jeu, "22001", "commune",
                         list(typequ = tq7, horizon = "5", mode = "walk"))
  expect_identical(c7$statut, "measured")
  expect_equal(c7$numerateur, source_22001$count_5_walk_mean[7] * 100)
  expect_equal(c7$denominateur, 100)
  # Île non couverte : indisponible sans nombres.
  ile <- cellule_aedar_v2(res, jeu, "29083", "commune",
                          list(typequ = tq7, horizon = "5", mode = "walk"))
  expect_identical(ile$statut, "not_available")
  expect_true(is.na(ile$numerateur))
  expect_true(is.na(ile$denominateur))
  recu <- ronde_aedar_v2(res, jeu)
  expect_equal(recu$lignes, 5640L)
})

test_that("aedar_volume : composable équipements / adresse, axes horizon × mode, 20 synthèses", {
  f <- aedar_v2_jeu_et_agregat()
  res <- ressource_aedar_volume(f$agg, f$jeu, f$vintages)
  d <- res$descripteur
  jeu <- f$jeu
  registre <- read_aedar_typequ_registry()

  expect_identical(d$resource_id, "aedar_volume")
  expect_identical(d$unit, "équipements / adresse")
  expect_true(d$composable)
  expect_identical(names(d), c(
    "resource_id", "unit", "composable", "axes", "valid_combinations",
    "target_set", "reference_version", "sources", "source_sets",
    "derivation"))
  expect_identical(d$axes[[1]], list(name = "horizon",
                                     keys = c("5", "10", "15", "20")))
  expect_identical(d$axes[[2]], list(
    name = "mode",
    keys = c("walk", "transit", "bike_lts2", "bike_lts4", "car")))
  expect_null(d$valid_combinations)
  expect_setequal(as.character(d$sources$source_id),
                  paste0("aedar_aggregate_",
                         c("commune", "epci", "departement", "region")))
  attendu_source <- list(mode = "source")
  expect_identical(d$derivation, list(
    commune = attendu_source, epci = attendu_source,
    departement = attendu_source, region = attendu_source))

  cellules <- res$cellules
  expect_identical(names(cellules), c(
    "horizon", "mode", "numerateurs", "denominators", "statuts",
    "source_set_indexes"))
  expect_equal(nrow(cellules), 20L)
  expect_identical(dim(cellules$numerateurs), c(20L, length(jeu$ordre_cibles)))
  expect_false("typequ" %in% names(cellules))

  # Preuve d'égalité exacte : volume == ancienne cellule aedar_moyenne[ensemble].
  # Formule : numérateur = n_addresses × Σ_235 count_<h>_<mode>_mean,
  # dénominateur = n_addresses (valeur = volume moyen d'équipements par adresse).
  for (cible in list(list("22001", "commune", 100),
                     list("53", "region", 333),
                     list("200000001", "epci", 150))) {
    brut_niveau <- f$brut[[cible[[2]]]]
    source <- brut_niveau[brut_niveau$territory_id == cible[[1]], ]
    for (h in c("5", "10", "15", "20")) {
      for (mode in c("walk", "transit", "bike_lts2", "bike_lts4", "car")) {
        x <- cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                              list(horizon = h, mode = mode))
        attendu_num <- cible[[3]] *
          sum(source[[paste0("count_", h, "_", mode, "_mean")]])
        expect_identical(x$statut, "measured", info = paste(cible[[1]], h, mode))
        expect_equal(x$numerateur, attendu_num, tolerance = 0,
                     info = paste(cible[[1]], h, mode))
        expect_equal(x$denominateur, cible[[3]], tolerance = 0,
                     info = paste(cible[[1]], h, mode))
        # Le stockage reproduit exactement la colonne de synthèse couche 1.
        terr <- f$agg$territoires
        ligne <- terr[terr$type == cible[[2]] & terr$code == cible[[1]], ]
        expect_identical(x$numerateur,
                         unname(ligne[[paste0("ensemble_moyenne_", h, "_",
                                              mode, "_numerateur")]]))
        expect_identical(x$statut, "measured")
      }
    }
  }
  expect_identical(
    sources_cellule_aedar_v2(res, jeu, "22001", "commune",
                             list(horizon = "5", mode = "walk")),
    "aedar_aggregate_commune")
  expect_identical(
    sources_cellule_aedar_v2(res, jeu, "53", "region",
                             list(horizon = "15", mode = "car")),
    "aedar_aggregate_region")
  # Île non couverte, territoire absent, zonage : not_available sans nombres.
  for (cible in list(list("29083", "commune", "aedar_aggregate_commune"),
                     list("99999", "commune", "aedar_aggregate_commune"),
                     list("042", "aav", c("aedar_aggregate_commune",
                       "aedar_aggregate_epci", "aedar_aggregate_departement",
                       "aedar_aggregate_region")))) {
    x <- cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                          list(horizon = "5", mode = "walk"))
    expect_identical(x$statut, "not_available", info = cible[[1]])
    expect_true(is.na(x$numerateur), info = cible[[1]])
    expect_true(is.na(x$denominateur), info = cible[[1]])
    expect_identical(
      sources_cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                               list(horizon = "5", mode = "walk")),
      sort(cible[[3]]), info = cible[[1]])
  }
  recu <- ronde_aedar_v2(res, jeu)
  expect_equal(recu$lignes, 20L)
  expect_equal(recu$elements, 20L * length(jeu$ordre_cibles))
  expect_length(registre$TYPEQU, 235L)
})

test_that("aedar_diversite : composable types d’équipements, axes horizon × mode, égal au ratio stocké d'aedar_part[ensemble]", {
  f <- aedar_v2_jeu_et_agregat()
  res <- ressource_aedar_diversite(f$agg, f$jeu, f$vintages)
  d <- res$descripteur
  jeu <- f$jeu

  expect_identical(d$resource_id, "aedar_diversite")
  expect_identical(d$unit, "types d’équipements")
  expect_true(d$composable)
  expect_identical(d$axes, list(
    list(name = "horizon", keys = c("5", "10", "15", "20")),
    list(name = "mode",
         keys = c("walk", "transit", "bike_lts2", "bike_lts4", "car"))))
  expect_null(d$valid_combinations)
  attendu_source <- list(mode = "source")
  expect_identical(d$derivation, list(
    commune = attendu_source, epci = attendu_source,
    departement = attendu_source, region = attendu_source))
  cellules <- res$cellules
  expect_identical(names(cellules), c(
    "horizon", "mode", "numerateurs", "denominators", "statuts",
    "source_set_indexes"))
  expect_equal(nrow(cellules), 20L)

  # Preuve d'égalité exacte : diversité == ratio stocké de l'ancienne cellule
  # aedar_part[typequ=ensemble] (et non sa valeur × 100 sous l'unité %).
  # Formule : numérateur = Σ_235 adresses joignant le type = n_addresses ×
  # Σ_235 count_<h>_<mode>_share, dénominateur = n_addresses ; le ratio stocké
  # vaut donc Σ_235 count_<h>_<mode>_share (moyenne du nombre de types joints).
  for (cible in list(list("22001", "commune", 100),
                     list("53", "region", 333),
                     list("200000001", "epci", 150))) {
    brut_niveau <- f$brut[[cible[[2]]]]
    source <- brut_niveau[brut_niveau$territory_id == cible[[1]], ]
    terr <- f$agg$territoires
    ligne <- terr[terr$type == cible[[2]] & terr$code == cible[[1]], ]
    for (h in c("5", "10", "15", "20")) {
      for (mode in c("walk", "transit", "bike_lts2", "bike_lts4", "car")) {
        x <- cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                              list(horizon = h, mode = mode))
        somme_parts <- sum(source[[paste0("count_", h, "_", mode, "_share")]])
        attendu_num <- cible[[3]] * somme_parts
        # L'ancienne cellule d'ensemble d'aedar_part portait exactement ces
        # Composantes (numérateur = n_addresses × somme, dénominateur =
        # n_addresses) et son ratio stocké valait la somme des parts.
        ancien_num <- unname(ligne[[paste0("ensemble_part_", h, "_", mode,
                                           "_numerateur")]])
        expect_identical(x$statut, "measured", info = paste(cible[[1]], h, mode))
        expect_equal(x$numerateur, attendu_num, tolerance = 0,
                     info = paste(cible[[1]], h, mode))
        expect_identical(x$numerateur, ancien_num,
                         info = paste(cible[[1]], h, mode))
        expect_equal(x$denominateur, cible[[3]], tolerance = 0)
        # Le ratio stocké est exactement celui de l'ancienne cellule
        # d'ensemble d'aedar_part (mêmes numérateur et dénominateur).
        expect_identical(x$numerateur / x$denominateur,
                         ancien_num / cible[[3]],
                         info = paste(cible[[1]], h, mode))
        expect_equal(x$numerateur / x$denominateur, somme_parts,
                     tolerance = 1e-12, info = paste(cible[[1]], h, mode))
        # Un type de plus qu'un pourcentage : la valeur se lit sous l'unité
        # « types d’équipements » (échelle 1), jamais × 100.
        expect_true(x$numerateur / x$denominateur < 235)
      }
    }
  }
  expect_identical(
    sources_cellule_aedar_v2(res, jeu, "22001", "commune",
                             list(horizon = "5", mode = "walk")),
    "aedar_aggregate_commune")
  for (cible in list(list("29083", "commune", "aedar_aggregate_commune"),
                     list("99999", "commune", "aedar_aggregate_commune"),
                     list("042", "aav", c("aedar_aggregate_commune",
                       "aedar_aggregate_epci", "aedar_aggregate_departement",
                       "aedar_aggregate_region")))) {
    x <- cellule_aedar_v2(res, jeu, cible[[1]], cible[[2]],
                          list(horizon = "5", mode = "walk"))
    expect_identical(x$statut, "not_available", info = cible[[1]])
    expect_true(is.na(x$numerateur), info = cible[[1]])
    expect_true(is.na(x$denominateur), info = cible[[1]])
  }
  recu <- ronde_aedar_v2(res, jeu)
  expect_equal(recu$lignes, 20L)
  expect_equal(recu$elements, 20L * length(jeu$ordre_cibles))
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
  # Colonne d'ensemble absente de territoires : refus nommant la colonne.
  agg3 <- f$agg
  agg3$territoires$ensemble_moyenne_5_walk_numerateur <- NULL
  expect_error(ressource_aedar_volume(agg3, f$jeu, f$vintages),
               "ensemble_moyenne_5_walk_numerateur")
  agg4 <- f$agg
  agg4$territoires$ensemble_part_10_car_ok <- NULL
  expect_error(ressource_aedar_diversite(agg4, f$jeu, f$vintages),
               "ensemble_part_10_car_ok")
  # Agrégat non conforme.
  expect_error(ressource_aedar_part(list(), f$jeu, f$vintages),
               "facts")
  expect_error(ressource_aedar_volume(list(), f$jeu, f$vintages),
               "facts")
})
