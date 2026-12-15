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

test_that("le verrou porte les règles du ratio EV/fuel et du poison B316 au taux (#1363 PR3)", {
  population <- population_ravitaillement_test()
  bornes <- c("22001" = 4, "22002" = 2, "29001" = 1, "29002" = 3)

  # poison B316 : le compte absent propage NA à son taux (stations_service_1000)
  fuel_absent <- c("22001" = 0, "22002" = 2, "29001" = 1)
  agregats <- agregat_ravitaillement_test(fuel_absent, bornes, population)
  taux <- agregats$stations_service / agregats$population * 1000
  expect_true(all(is.na(taux) == is.na(agregats$stations_service)))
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
