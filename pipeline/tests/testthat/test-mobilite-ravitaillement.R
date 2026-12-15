# test-mobilite-ravitaillement -------------------------------------------------
# Le verrou « données réelles » des densités de ravitaillement (issue #953 ;
# retargeté sur les COLONNES DE L'AGRÉGAT #1363 PR3, design §4.1 #12) : la
# preuve est testée sur son SEAM DE VÉRIFICATION avec des entrées synthétiques
# mélangées — le verrou doit s'aligner par clé de territoire (jamais par
# recyclage positionnel d'un vecteur de codes), distinguer un zéro OBSERVÉ
# d'une observation ABSENTE, et refuser un compte régional incohérent ou une
# preuve comptable manquante.

base_ravitaillement_test <- function() {
  tibble::tribble(
    ~CODGEO, ~EPCI, ~DEP,
    "22001", "200000001", "22",
    "22002", "200000001", "22",
    "29001", "200000002", "29",
    "29002", NA_character_, "29"
  )
}

# L'agrégat de ravitaillement synthétique (mêmes colonnes que
# `agregats_ravitaillement`, calqué sur `agreger_sur_squelette_mobilite` +
# `joindre_population_mobilite`) : une ligne par commune, EPCI, département et
# région ; stations-service poison NA (B316), bornes zero-porté, population
# canonique sommée.
agregat_ravitaillement_test <- function(fuel, bornes, population) {
  base <- base_ravitaillement_test() %>%
    dplyr::transmute(
      code = CODGEO, type = "commune", EPCI = EPCI, DEP = DEP,
      stations_service = unname(fuel[CODGEO]),
      nb_bornes = unname(bornes[CODGEO]),
      population = unname(population[CODGEO]))
  resumer <- function(x) {
    data.frame(
      stations_service = if (anyNA(x$stations_service)) NA_real_
                         else sum(x$stations_service),
      nb_bornes = sum(x$nb_bornes),
      population = sum(x$population))
  }
  epcis <- base %>%
    dplyr::filter(!is.na(EPCI)) %>%
    dplyr::group_by(code = EPCI) %>%
    dplyr::group_modify(~resumer(.x)) %>%
    dplyr::ungroup() %>%
    dplyr::mutate(type = "epci")
  deps <- base %>%
    dplyr::group_by(code = DEP) %>%
    dplyr::group_modify(~resumer(.x)) %>%
    dplyr::ungroup() %>%
    dplyr::mutate(type = "departement")
  region <- resumer(base) %>%
    dplyr::mutate(code = "53", type = "region")
  dplyr::bind_rows(
    base[, c("code", "type", "stations_service", "nb_bornes", "population")],
    epcis[, c("code", "type", "stations_service", "nb_bornes", "population")],
    deps[, c("code", "type", "stations_service", "nb_bornes", "population")],
    region[, c("code", "type", "stations_service", "nb_bornes", "population")]
  )
}

population_ravitaillement_test <- function() {
  c("22001" = 1000, "22002" = 3000, "29001" = 2000, "29002" = 4000)
}

test_that("le verrou de ravitaillement s'aligne par code sur un agrégat mélangé multi-territoires (#953)", {
  population <- population_ravitaillement_test()
  fuel <- c("22001" = 0, "22002" = 2, "29001" = 1, "29002" = 3)
  bornes <- c("22001" = 4, "22002" = 2, "29001" = 1, "29002" = 3)
  agregats <- agregat_ravitaillement_test(fuel, bornes, population)

  # l'ordre des lignes ne change rien : l'alignement lit les clés de territoire
  melangee <- agregats[rev(seq_len(nrow(agregats))), ]
  expect_no_error(verifier_ravitaillement_mobilite(melangee))

  # un compte régional de stations-service incohérent échoue fort
  casse <- agregats
  casse$stations_service[casse$type == "region"] <- 99
  expect_error(verifier_ravitaillement_mobilite(casse),
               "stations-service de la région")

  # un compte régional de bornes incohérent échoue fort
  casse <- agregats
  casse$nb_bornes[casse$type == "region"] <- 99
  expect_error(verifier_ravitaillement_mobilite(casse),
               "bornes de recharge de la région")

  # une population communale nulle/non positive est une corruption refusée
  casse <- agregats
  casse$population[casse$code == "29001" & casse$type == "commune"] <- 0
  expect_error(verifier_ravitaillement_mobilite(casse),
               "population communale")
})

test_that("le verrou distingue un zéro observé d'une observation BPE absente (#953)", {
  population <- population_ravitaillement_test()
  bornes <- c("22001" = 4, "22002" = 2, "29001" = 1, "29002" = 3)

  # zéro OBSERVÉ : la commune couverte sans station publie 0 (compte et taux
  # recomposé), la région reste la somme des parties
  fuel_zero <- c("22001" = 0, "22002" = 2, "29001" = 1, "29002" = 3)
  agregats_zero <- agregat_ravitaillement_test(fuel_zero, bornes, population)
  expect_no_error(verifier_ravitaillement_mobilite(agregats_zero))
  lire <- function(ag, code, type, colonne) {
    ag[[colonne]][ag$code == code & ag$type == type]
  }
  expect_equal(lire(agregats_zero, "22001", "commune", "stations_service"), 0)
  expect_equal(lire(agregats_zero, "53", "region", "stations_service"), 6)

  # observation ABSENTE : 29002 n'est pas couverte par la BPE — son compte et
  # tous les agrégats qui la contiennent restent absents, jamais un zéro
  fuel_absent <- c("22001" = 0, "22002" = 2, "29001" = 1)
  agregats_absent <- agregat_ravitaillement_test(fuel_absent, bornes, population)
  expect_true(is.na(lire(agregats_absent, "29002", "commune",
                         "stations_service")))
  expect_true(is.na(lire(agregats_absent, "29", "departement",
                         "stations_service")))
  expect_true(is.na(lire(agregats_absent, "53", "region",
                         "stations_service")))
  expect_no_error(verifier_ravitaillement_mobilite(agregats_absent))

  # un zéro INVENTÉ pour l'observation absente est refusé (compte régional
  # amputé en silence)
  invente <- agregats_absent
  invente$stations_service[invente$type == "region"] <- 0
  expect_error(verifier_ravitaillement_mobilite(invente), "BPE incomplète")
})

test_that("le verrou porte les preuves comptables du ratio EV/fuel (#1363 PR3)", {
  population <- population_ravitaillement_test()
  bornes <- c("22001" = 4, "22002" = 2, "29001" = 1, "29002" = 3)
  fuel_absent <- c("22001" = 0, "22002" = 2, "29001" = 1)
  agregats <- agregat_ravitaillement_test(fuel_absent, bornes, population)
  expect_no_error(verifier_ravitaillement_mobilite(agregats))

  # une preuve comptable non finie pour un ratio EV/fuel publié est refusée
  casse <- agregat_ravitaillement_test(
    c("22001" = 0, "22002" = 2, "29001" = 1, "29002" = 3),
    bornes, population)
  casse$nb_bornes[casse$code == "22002" & casse$type == "commune"] <- Inf
  casse$nb_bornes[casse$type == "region"] <- Inf
  expect_error(verifier_ravitaillement_mobilite(casse),
               "preuve comptable manque pour un ratio EV/fuel publié")
})

# Fixture complète du verrou à données réelles (1 268 territoires, 1 202
# communes, 1 202 lignes B316, 7 805 lignes IRVE) produite par le VRAI builder
# d'agrégat, la VRAIE référence publiée et les VRAIS builders de ressources :
# permet de tester le verrou `ravitaillement` sur ses formes publiées, sans
# base de données ni cache réel.
fixture_ravitaillement_formes_test <- function() {
  autres <- sprintf("%05d", 10000:11199)
  communes <- c("35238", "29083", autres) # Rennes, île de Sein
  n <- length(communes)
  dep <- rep(c("22", "29", "35", "56"), length.out = n)
  dep[1] <- "35"
  dep[2] <- "29"
  epci <- rep(sprintf("2000000%02d", 1:60), length.out = n)
  epci[1] <- "242900314"
  epci[2] <- NA_character_
  base_epci <- tibble::tibble(
    CODGEO = communes,
    LIBGEO = paste0("Commune ", communes),
    EPCI = epci,
    LIBEPCI = ifelse(is.na(epci), NA_character_, paste0("EPCI ", epci)),
    DEP = dep,
    REG = "53")
  squelette <- squelette_canonique_depuis_base_test(
    base_epci, poids = rep(100, n))

  # Population canonique RP 2023 : 100 par commune, sommée par le vrai join.
  pop_table <- agreger_sur_squelette_mobilite(
    tibble::tibble(code = communes, population = rep(100, n)),
    squelette, "population")

  # B316 brut : 1 202 communes couvertes, 349 avec B316, 567 équipements ;
  # Rennes (35238) couverte positive, l'île de Sein (29083) zéro observé.
  positives_b316 <- which(communes != "29083")[seq_len(349L)]
  fuel <- numeric(n)
  fuel[positives_b316] <- 1
  fuel[positives_b316[seq_len(218L)]] <- 2
  stations <- tibble::tibble(commune = communes, fuel = fuel)

  # Bornes IRVE : 692 communes positives, 1 736 bornes en région, 580 dans
  # le département 35 ; 7 805 lignes brutes (paires dupliquées comprises).
  idx35 <- which(dep == "35")
  positifs <- c(idx35, utils::head(
    setdiff(seq_len(n), c(idx35, 2L)), 692L - length(idx35)))
  bornes_i <- integer(n)
  bornes_i[idx35] <- 1L
  bornes_i[idx35[1L]] <- bornes_i[idx35[1L]] + 580L - length(idx35)
  autres_positifs <- setdiff(positifs, idx35)
  bornes_i[autres_positifs] <- 1L
  bornes_i[autres_positifs[1L]] <- bornes_i[autres_positifs[1L]] +
    1736L - 580L - length(autres_positifs)
  paires <- do.call(rbind, lapply(positifs, function(i) {
    data.frame(code_insee_commune = communes[i],
               id_station_itinerance = paste0("S", seq_len(bornes_i[i])),
               stringsAsFactors = FALSE)
  }))
  brut_bornes <- rbind(
    paires, paires[rep(1L, 7805L - nrow(paires)), , drop = FALSE])
  rownames(brut_bornes) <- NULL

  agregats <- construire_agregats_ravitaillement(
    brut_bornes, stations, pop_table, squelette)

  rep <- tempfile("ravitaillement-formes-")
  f_ref <- reference_v2_minimale_test(squelette, repertoire = rep)
  jeu <- lire_reference_v2_jeu(f_ref$chemin)
  vintages <- vintages_mobilite_v2()
  res_ratio <- ressource_bornes_ev_par_station_service(
    agregats, jeu, vintages)
  res_taux <- ressource_stations_service_1000(agregats, jeu, vintages)
  recu_ratio <- ecrire_forme_commune(
    res_ratio$cellules, res_ratio$descripteur, jeu$ordre_cibles,
    types_cibles = jeu$types_cibles, repertoire = rep)
  recu_taux <- ecrire_forme_commune(
    res_taux$cellules, res_taux$descripteur, jeu$ordre_cibles,
    types_cibles = jeu$types_cibles, repertoire = rep)
  list(agregats = agregats, brut_bornes = brut_bornes,
       stations = stations, reference = f_ref$chemin,
       jeu = jeu, res_ratio = res_ratio, res_taux = res_taux,
       recu_ratio = recu_ratio, recu_taux = recu_taux)
}

test_that("le verrou ravitaillement confronte les formes publiées à l'agrégat — une forme altérée échoue (#1480 delta)", {
  f <- fixture_ravitaillement_formes_test()
  appeler <- function(ratio = f$recu_ratio$chemin,
                      taux = f$recu_taux$chemin) {
    verifier_ravitaillement_reel(
      f$agregats, f$brut_bornes, f$stations, f$reference, ratio, taux)
  }
  expect_no_error(appeler())

  # numérateur publié du ratio EV/fuel faux : le verrou refuse
  cellules <- f$res_ratio$cellules
  i <- which(cellules$cible == "35238" & cellules$type == "commune")
  expect_length(i, 1L)
  cellules$numerateur[i] <- cellules$numerateur[i] + 1
  ratio_faux <- ecrire_forme_commune(
    cellules, f$res_ratio$descripteur, f$jeu$ordre_cibles,
    types_cibles = f$jeu$types_cibles,
    repertoire = tempfile("ravitaillement-ratio-faux-"))
  expect_error(appeler(ratio = ratio_faux$chemin),
               "numérateur publié de bornes_ev_par_station_service")

  # statut publié du taux faux (mesuré -> not_available sans nombres)
  cellules <- f$res_taux$cellules
  j <- which(cellules$cible == "35238" & cellules$type == "commune")
  expect_length(j, 1L)
  cellules$statut[j] <- "not_available"
  cellules$numerateur[j] <- NA_real_
  cellules$denominateur[j] <- NA_real_
  taux_faux <- ecrire_forme_commune(
    cellules, f$res_taux$descripteur, f$jeu$ordre_cibles,
    types_cibles = f$jeu$types_cibles,
    repertoire = tempfile("ravitaillement-taux-faux-"))
  expect_error(appeler(taux = taux_faux$chemin),
               "statut publié de stations_service_1000")

  # poison B316 : stations_service NA exige not_available au taux publié
  agr_poison <- f$agregats
  agr_poison$stations_service[
    agr_poison$type == "commune" & agr_poison$code == "29083"] <- NA_real_
  expect_error(
    verifier_formes_ravitaillement_publiees(
      agr_poison, f$reference, f$recu_ratio$chemin, f$recu_taux$chemin),
    "statut publié de stations_service_1000 ne suit pas le poison B316")
})
