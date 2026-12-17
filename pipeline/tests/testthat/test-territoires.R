# construire_agregats_population ------------------------------------------------------------
# La table interne des territoires (communes + agrégats EPCI / département /
# région). Point 1 : les EPCIs portent leur nom réel (LIBEPCI), jamais leur
# SIREN. Point 6 : un EPCI à cheval sur plusieurs départements est attribué au
# département qui détient la pluralité de sa population (règle documentée,
# décision 2026-08-03).
# Issue #1424 S4 : le squelette vient du canonique — les fixtures le
# bâtissent depuis leurs communes (épingle = population du fixture,
# helper-reference-canonique.R), exactement le squelette historique.
bt_depuis <- function(communes, noms_epci_geo_api = NULL) {
  construire_agregats_population(
    communes,
    squelette_canonique_depuis_communes_test(
      communes, communes$population,
      noms_epci_geo_api = noms_epci_geo_api))
}

test_that("les communes gardent leur nom et leur code", {
  bt <- bt_depuis(load_fixture())
  communes <- bt[bt$type == "commune", ]
  expect_setequal(communes$code, c("22001", "22002", "29001", "29002"))
  expect_setequal(communes$nom, c("Commune A1", "Commune D", "Commune B", "Commune C"))
})

test_that("les EPCIs portent leur LIBEPCI, pas leur SIREN", {
  bt <- bt_depuis(load_fixture())
  epcis <- bt[bt$type == "epci", ]
  # le code reste le SIREN (identifiant), le nom devient le LIBEPCI
  expect_setequal(epcis$code, c("200000001", "200000002"))
  expect_setequal(epcis$nom, c("EPCI X", "EPCI Y"))
  expect_false(any(grepl("^EPCI 200", epcis$nom)))
})

test_that("les EPCIs portent le nom Geo API épinglé quand le mapping est fourni", {
  noms <- c(
    "200000001" = "CA EPCI X",
    "200000002" = "CC EPCI Y"
  )

  bt <- bt_depuis(load_fixture(), noms_epci_geo_api = noms)
  epcis <- bt[bt$type == "epci", ]

  expect_setequal(epcis$nom, c("CA EPCI X", "CC EPCI Y"))
})

test_that("le mapping Geo API refuse un EPCI attendu manquant", {
  noms <- c("200000001" = "CA EPCI X")

  expect_error(
    bt_depuis(load_fixture(), noms_epci_geo_api = noms),
    "absent"
  )
})

test_that("le mapping Geo API refuse un code inattendu", {
  noms <- c(
    "200000001" = "CA EPCI X",
    "200000002" = "CC EPCI Y",
    "200000999" = "CC EPCI Z"
  )

  expect_error(
    bt_depuis(load_fixture(), noms_epci_geo_api = noms),
    "inattendu"
  )
})

test_that("le mapping Geo API refuse les codes dupliqués", {
  noms <- c(
    "200000001" = "CA EPCI X",
    "200000001" = "CA EPCI X bis",
    "200000002" = "CC EPCI Y"
  )

  expect_error(
    bt_depuis(load_fixture(), noms_epci_geo_api = noms),
    "doublon"
  )
})

test_that("le canon Geo API épinglé porte les 61 EPCIs bretons", {
  noms <- lire_noms_epci_geo_api()

  expect_length(noms, 61)
  expect_named(noms)
  expect_identical(unname(noms[["200042174"]]), "CA Lorient Agglomération")
  expect_identical(unname(noms[["243500139"]]), "Rennes Métropole")
})

test_that("le canon Geo API couvre exactement les EPCIs de la référence territoriale publiée", {
  noms <- lire_noms_epci_geo_api()
  # #1507 : la référence territoriale statique v1 (public/data/territoires.json)
  # est retirée ; le masque EPCI publié par le pipeline R (geometrie.R) reste
  # l'artefact de référence vivant consommé par l'app.
  reference <- jsonlite::fromJSON(
    file.path(pkgload::pkg_path(), "..", "public", "data", "epcis.geojson"),
    simplifyVector = FALSE
  )
  codes_attendus <- vapply(reference$features, function(feature) {
    as.character(feature$properties$territoire)
  }, character(1))

  expect_length(codes_attendus, 61L)
  expect_setequal(names(noms), codes_attendus)
})

test_that("les départements portent leur vrai nom INSEE (issue #115), la région son étiquette", {
  bt <- bt_depuis(load_fixture())
  expect_equal(bt$nom[bt$type == "departement"], c("Côtes-d'Armor", "Finistère"))
  expect_false(any(grepl("^Département ", bt$nom[bt$type == "departement"])))
  expect_equal(bt$nom[bt$type == "region"], "Bretagne")
})

test_that("nom_departement : les quatre départements bretons portent leur nom INSEE (issue #115)", {
  # le mapping partagé du squelette — jamais l'étiquette fonctionnelle
  # « Département XX » ; un code hors carte garde l'étiquette (défensif : le
  # squelette nomme ce qu'il connaît, ne casse pas ce qu'il ne connaît pas)
  expect_equal(nom_departement("22"), "Côtes-d'Armor")
  expect_equal(nom_departement("29"), "Finistère")
  expect_equal(nom_departement("35"), "Ille-et-Vilaine")
  expect_equal(nom_departement("56"), "Morbihan")
  expect_equal(nom_departement("99"), "Département 99")
})

test_that("les EPCIs n'appartiennent à aucun EPCI — la colonne epci ne concerne que les communes", {
  # issue #32 : la colonne epci de la table des territoires porte l'EPCI
  # (SIREN) de chaque commune ; les lignes EPCI / département / région portent
  # NA (miroir de `departement`). Sans l'écrasement explicite, le
  # group_by(epci) ferait « s'appartenir » chaque EPCI à lui-même.
  bt <- bt_depuis(load_fixture())
  expect_equal(bt$epci[bt$type == "commune"],
               c("200000001", "200000001", "200000002", "200000002"))
  expect_true(all(is.na(bt$epci[bt$type != "commune"])))
})

test_that("un EPCI à cheval sur deux départements prend la pluralité de population (point 6)", {
  # mini-table : l'EPCI Z réunit une commune du 22 (1000 hab.) et une du 29
  # (2000 hab.) — la pluralité de population est le 29.
  mini <- tibble::tibble(
    code = c("22003", "29003"),
    nom = c("Commune E", "Commune F"),
    departement = c("22", "29"),
    epci = c("200000003", "200000003"),
    nom_epci = c("EPCI Z", "EPCI Z"),
    population = c(1000, 2000),
    population_1968 = c(800, 1500),
    population_precedente = c(900, 1800),
    superficie_km2 = c(10, 20),
    naissances = c(50, 80),
    deces = c(30, 60),
    age_lt15 = c(200, 400), age_15_24 = c(100, 300),
    age_25_39 = c(200, 400), age_40_54 = c(200, 400),
    age_55_64 = c(150, 200), age_65_79 = c(100, 200),
    age_80_plus = c(50, 100),
    # les tranches par sexe (issue #390) : F + M = la tranche totale — le
    # schéma COMPLET du thème, exigé par all_of(colonnes_population())
    age_lt15_F = c(100, 200), age_15_24_F = c(50, 150),
    age_25_39_F = c(100, 200), age_40_54_F = c(100, 200),
    age_55_64_F = c(75, 100), age_65_79_F = c(50, 100),
    age_80_plus_F = c(25, 50),
    age_lt15_M = c(100, 200), age_15_24_M = c(50, 150),
    age_25_39_M = c(100, 200), age_40_54_M = c(100, 200),
    age_55_64_M = c(75, 100), age_65_79_M = c(50, 100),
    age_80_plus_M = c(25, 50),
    population_menages = c(980, 1950), menages = c(420, 900)
  )
  bt <- bt_depuis(mini)
  epci_z <- bt[bt$type == "epci" & bt$code == "200000003", ]
  expect_equal(epci_z$departement, "29")
})

test_that("un EPCI à cheval ex æquo prend le plus petit département (règle v1)", {
  # les deux départements pèsent le même poids : le plus petit code gagne
  mini <- tibble::tibble(
    code = c("22004", "29004"),
    nom = c("Commune G", "Commune H"),
    departement = c("22", "29"),
    epci = c("200000004", "200000004"),
    nom_epci = c("EPCI W", "EPCI W"),
    population = c(1000, 1000),
    population_1968 = c(800, 800),
    population_precedente = c(900, 900),
    superficie_km2 = c(10, 10),
    naissances = c(50, 50),
    deces = c(30, 30),
    age_lt15 = c(200, 200), age_15_24 = c(100, 100),
    age_25_39 = c(200, 200), age_40_54 = c(200, 200),
    age_55_64 = c(150, 150), age_65_79 = c(100, 100),
    age_80_plus = c(50, 50),
    # les tranches par sexe (issue #390) : F + M = la tranche totale
    age_lt15_F = c(100, 100), age_15_24_F = c(50, 50),
    age_25_39_F = c(100, 100), age_40_54_F = c(100, 100),
    age_55_64_F = c(75, 75), age_65_79_F = c(50, 50),
    age_80_plus_F = c(25, 25),
    age_lt15_M = c(100, 100), age_15_24_M = c(50, 50),
    age_25_39_M = c(100, 100), age_40_54_M = c(100, 100),
    age_55_64_M = c(75, 75), age_65_79_M = c(50, 50),
    age_80_plus_M = c(25, 25),
    population_menages = c(980, 980), menages = c(420, 420)
  )
  bt <- bt_depuis(mini)
  epci_w <- bt[bt$type == "epci" & bt$code == "200000004", ]
  expect_equal(epci_w$departement, "22")
})

# Le fix « Sans objet » (issue #131, décision 2026-08-06) ----------------------
# La base INSEE code les communes sans EPCI par « ZZZZZZZZZ » (libellé
# « Sans objet ») : normalisé en NA à la lecture (lire_epci), le squelette
# partagé doit REFUSER de fabriquer un EPCI fantôme depuis ces communes — les
# trois îles (22016, 29083, 29155) vivent commune / département / région.

test_that("lire_epci normalise le code « ZZZZZZZZZ » en NA (jamais un EPCI fantôme)", {
  base <- tibble::tribble(
    ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
    "22001", "Commune A1", "200000001", "EPCI X", "22", "53",
    "22016", "Île-de-Bréhat", "ZZZZZZZZZ", "Sans objet", "22", "53",
    "29083", "Île-de-Sein", "ZZZZZZZZZ", "Sans objet", "29", "53"
  )
  norm <- normaliser_epci_manquants(base)

  # les deux îles : EPCI → NA ET libellé → NA (la commune n'appartient à
  # aucun EPCI, son nom d'EPCI n'existe pas)
  expect_true(all(is.na(norm$EPCI[norm$CODGEO %in% c("22016", "29083")])))
  expect_true(all(is.na(norm$LIBEPCI[norm$CODGEO %in% c("22016", "29083")])))
  # la commune à EPCI réel reste intouchée
  expect_equal(norm$EPCI[norm$CODGEO == "22001"], "200000001")
  expect_equal(norm$LIBEPCI[norm$CODGEO == "22001"], "EPCI X")
})

test_that("squelette_territoires ne fabrique AUCUN EPCI depuis des communes sans EPCI", {
  mini <- tibble::tibble(
    code = c("22001", "22016", "29001"),
    nom = c("Commune A1", "Île-de-Bréhat", "Commune B"),
    departement = c("22", "22", "29"),
    epci = c("200000001", NA_character_, "200000002"),
    nom_epci = c("EPCI X", NA_character_, "EPCI Y"),
    population = c(1000, 200, 3000)
  )
  bt <- squelette_territoires(mini)

  # les deux EPCIs réels sont construits — AUCUN EPCI fantôme « Sans objet »
  expect_setequal(bt$code[bt$type == "epci"], c("200000001", "200000002"))
  expect_false(any(grepl("ZZZ|Sans objet", bt$nom, ignore.case = TRUE)))
  # l'île reste une commune sans EPCI, vivante aux niveaux département/région
  expect_equal(bt$code[bt$type == "commune"], c("22001", "22016", "29001"))
  expect_true(all(is.na(bt$epci[bt$code == "22016"])))
  expect_true("22" %in% bt$code[bt$type == "departement"])
  expect_true("53" %in% bt$code[bt$type == "region"])
})

test_that("squelette_territoires REFUSE un libellé d'EPCI sans SIREN (garde, pas un skip silencieux)", {
  # une commune porte un libellé d'EPCI (« Sans objet ») mais pas de SIREN :
  # c'est la donnée corrompue que lire_epci aurait dû normaliser — le
  # squelette refuse de fabriquer l'EPCI fantôme, bruyamment
  mini <- tibble::tibble(
    code = c("22001", "22016"),
    nom = c("Commune A1", "Île-de-Bréhat"),
    departement = c("22", "22"),
    epci = c("200000001", NA_character_),
    nom_epci = c("EPCI X", "Sans objet"),
    population = c(1000, 200)
  )
  expect_error(squelette_territoires(mini), "SIREN")
})
