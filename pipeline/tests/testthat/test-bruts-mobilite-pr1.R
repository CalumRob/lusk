# test-bruts-mobilite-pr1 ---------------------------------------------------------
# Les bruts source-family de #1363 PR1 : chacun lit SON fichier / SON
# extraction par le registre des sources et produit EXACTEMENT le composant
# correspondant de l'ancien brut_mobilite (preuve d'égalité avant bascule).

test_that("aedar_adresses : ligne du registre, pin unique, contrat, vintages", {
  frag <- sources_pour("aedar_adresses")
  expect_equal(nrow(frag), 1L)
  expect_true(verifier_contrat_mobilite_aedar_adresses(frag))
  expect_identical(frag$fichier, AEDAR_ADDRESS_ORIGIN_FILE)
  expect_identical(frag$vintage, "2026-v1")
  expect_identical(frag$licence, "odbl")
  expect_true(is.na(frag$date_reference))
  expect_identical(frag$date_publication, "2026-09-30")
  # unique home du pin : la colonne sha256 de la ligne de source
  expect_identical(
    frag$sha256,
    "9f41d38f5ab3e33ef6da40a33d752ed82e0f31e2f19903c2882094025486f71a")
  expect_identical(base_vintage("aedar_adresses"), "declaree")
  # refus nommé sur un fragment altéré
  faux <- frag; faux$fichier <- "autre.parquet"
  expect_error(verifier_contrat_mobilite_aedar_adresses(faux), "fichier")
  faux <- frag; faux$vintage <- "2025-v1"
  expect_error(verifier_contrat_mobilite_aedar_adresses(faux), "vintage")
  faux <- frag; faux$licence <- "lov2"
  expect_error(verifier_contrat_mobilite_aedar_adresses(faux), "licence")
  # le pin est REQUIS : NA, vide, mal formé ou colonne absente refusent
  faux <- frag; faux$sha256 <- NA_character_
  expect_error(verifier_contrat_mobilite_aedar_adresses(faux), "sha256")
  faux <- frag; faux$sha256 <- ""
  expect_error(verifier_contrat_mobilite_aedar_adresses(faux), "sha256")
  faux <- frag; faux$sha256 <- "abc"
  expect_error(verifier_contrat_mobilite_aedar_adresses(faux), "sha256")
  faux <- frag; faux$sha256 <- NULL
  expect_error(verifier_contrat_mobilite_aedar_adresses(faux), "sha256")
})

test_that("le pin SHA-256 du spine est lu dans le registre et refuse divergence ou absence", {
  chemin <- tempfile(fileext = ".parquet")
  on.exit(unlink(chemin), add = TRUE)
  writeBin(charToRaw("spine-aedar-fixture"), chemin)
  sha <- empreinte_fichier(chemin)
  ok <- tibble::tibble(id = "aedar_adresses", sha256 = sha)
  expect_true(verifier_pin_aedar_adresses(chemin, ok))
  # octets divergents : refus bruyant
  faux <- tibble::tibble(id = "aedar_adresses",
                         sha256 = paste(rep("0", 64L), collapse = ""))
  expect_error(verifier_pin_aedar_adresses(chemin, faux), "SHA-256 divergente")
  # pin absent / NA / mal formé : aucun chemin no-op silencieux
  expect_error(verifier_pin_aedar_adresses(
    chemin, tibble::tibble(id = "aedar_adresses", sha256 = NA_character_)),
    "pin SHA-256 absent")
  expect_error(verifier_pin_aedar_adresses(
    chemin, tibble::tibble(id = "aedar_adresses", sha256 = "")),
    "pin SHA-256 absent")
  expect_error(verifier_pin_aedar_adresses(
    chemin, tibble::tibble(id = "aedar_adresses", sha256 = "abc")),
    "pin SHA-256 invalide")
  expect_error(verifier_pin_aedar_adresses(
    chemin, tibble::tibble(id = "autre", sha256 = sha)),
    "absente ou dupliquée")
  # fichier absent : refus bruyant
  expect_error(verifier_pin_aedar_adresses(
    file.path(tempfile(), "absent.parquet"), ok), "absent")
})

test_that("vintages des nouveaux agrégats : offre_tc, surface_routiere, raccordement", {
  vt <- vintages_offre_tc(cache = tempfile("cache-vide-"))
  expect_setequal(vt$id, c("korrigo", "aedar_adresses"))
  vs <- vintages_surface_routiere(cache = tempfile("cache-vide-"))
  expect_setequal(vs$id, c("communes_limites", "ocsge_reseaux_routiers"))
  vr <- vintages_raccordement(cache = tempfile("cache-vide-"))
  expect_setequal(vr$id, c("raccordement_gtfs_national",
                           "population_raccordement"))
  expect_false("matrice_temps_mairies" %in% vr$id)
})

test_that("construire_brut_voitures_menage ≡ ancien composant voitures", {
  vu <- new.env()
  fixture <- tibble::tibble(commune = "22001", menages_total = 100,
                            menages_sans_voiture = 10,
                            menages_une_voiture = 70,
                            menages_deux_plus = 20)
  local_mocked_bindings(
    lire_voitures_communes = function(chemin) { vu$chemin <- chemin; fixture },
    .package = "lusk")
  res <- construire_brut_voitures_menage(cache = "cache-test")
  expect_identical(res, fixture)
  expect_equal(vu$chemin, file.path(dossier_extrait_cache("cache-test"),
                                    "DS_RP_LOGEMENT_PRINC_2023_data.csv"))
})

test_that("construire_brut_communes_limites ≡ ancien composant limites", {
  vu <- new.env()
  fixture <- sf::st_sf(code_insee = "22001",
                       geometry = sf::st_sfc(sf::st_point(c(0, 0)), crs = 2154))
  local_mocked_bindings(
    lire_communes_limites = function(chemin) { vu$chemin <- chemin; fixture },
    .package = "lusk")
  # Issue #1462 : le chemin résolu du référentiel est un argument (le graphe le
  # fige en littéral depuis le registre) — le builder ne le résout plus.
  chemin_limites <- file.path("cache-test", "communes_limites.geojson")
  expect_identical(
    construire_brut_communes_limites(cache = "cache-test",
                                     fichier_communes_limites = chemin_limites),
    fixture)
  expect_equal(vu$chemin, chemin_limites)
})

test_that("construire_brut_reseaux_osm et brut_parkings_osm ≡ anciens composants OSM", {
  vu <- new.env()
  lignes <- sf::st_sf(osm_id = "1", highway = "residential",
                      geometry = sf::st_sfc(sf::st_linestring(rbind(c(0, 0), c(1, 0))),
                                            crs = 2154))
  parkings <- sf::st_sf(osm_id = "p1", amenity = "parking",
                        geometry = sf::st_sfc(sf::st_polygon(list(rbind(
                          c(0, 0), c(1, 0), c(1, 1), c(0, 1), c(0, 0)))), crs = 2154))
  local_mocked_bindings(
    lire_lignes_osm = function(chemin) { vu$lignes <- chemin; lignes },
    lire_parkings_osm = function(chemin) { vu$parkings <- chemin; parkings },
    .package = "lusk")
  attendu <- file.path("cache-test", "bretagne-latest.osm.pbf")
  expect_identical(
    construire_brut_reseaux_osm(cache = "cache-test",
                                fichier_osm_reseaux = attendu), lignes)
  expect_identical(
    construire_brut_parkings_osm(cache = "cache-test",
                                 fichier_osm_reseaux = attendu), parkings)
  expect_equal(vu$lignes, attendu)
  expect_equal(vu$parkings, attendu)
})

test_that("construire_brut_stations_service ≡ normaliser_bpe_b316(lire_bpe_b316(...))", {
  vu <- new.env()
  fixture <- tibble::tibble(GEO = c("22001", "29001"),
                            FACILITIES = c("B316", "B316"),
                            NB_EQUIP = c(2, 1))
  local_mocked_bindings(
    lire_bpe_b316 = function(chemin) { vu$chemin <- chemin; fixture },
    .package = "lusk")
  chemin_bpe <- file.path("cache-test", "BPE25.parquet")
  res <- construire_brut_stations_service(cache = "cache-test",
                                          fichier_bpe_b316 = chemin_bpe)
  expect_equal(vu$chemin, chemin_bpe)
  expect_identical(res, normaliser_bpe_b316(fixture))
})

test_that("construire_brut_surface_routiere ≡ ancien composant OCS-GE (mêmes chemins extraits)", {
  vu <- new.env()
  fixture <- sf::st_sf(code_us = "US4.1.1", aire_m2 = 10, millesime = 2024L,
                       departement = "22",
                       geometry = sf::st_sfc(sf::st_point(c(0, 0)), crs = 2154))
  local_mocked_bindings(
    construire_donnees_ocsge_reseaux_routiers = function(
        cache, manifest, gpkgs_ocsge) {
      vu$cache <- cache; vu$manifest <- manifest; vu$gpkgs <- gpkgs_ocsge
      fixture
    }, .package = "lusk")
  # Issue #1462 : le manifeste courant (id + fichier) est un fait du registre
  # figé par le graphe et passé en argument — plus de sources_pour() ici.
  manifeste <- sources_pour(IDS_OCSGE_ARTIFICIALISATION_COURANTS)
  args <- list(
    fichier_ocsge_artificialisation_22_2025_extrait = "g22.gpkg",
    fichier_ocsge_artificialisation_29_2024_extrait = "g29.gpkg",
    fichier_ocsge_artificialisation_35_2023_extrait = "g35.gpkg",
    fichier_ocsge_artificialisation_56_2024_extrait = "g56.gpkg",
    manifest_ocsge_courant = manifeste)
  res <- do.call(construire_brut_surface_routiere,
                 c(list(cache = "cache-test"), args))
  expect_identical(res, fixture)
  expect_identical(vu$cache, "cache-test")
  expect_identical(vu$manifest, manifeste)
  expect_identical(vu$gpkgs,
                   c(ocsge_artificialisation_22_2025 = "g22.gpkg",
                     ocsge_artificialisation_29_2024 = "g29.gpkg",
                     ocsge_artificialisation_35_2023 = "g35.gpkg",
                     ocsge_artificialisation_56_2024 = "g56.gpkg"))
})

test_that("construire_brut_offre_tc ≡ anciens composants korrigo + spine", {
  vu <- new.env()
  stops <- tibble::tibble(stop_id = "ST1", stop_lat = 48, stop_lon = -1)
  adresses <- sf::st_sf(address_id = "A1", code_commune_insee = "22001",
                        geometry = sf::st_sfc(sf::st_point(c(0, 0)), crs = 2154))
  local_mocked_bindings(
    lire_stops_gtfs = function(chemin) { vu$stops <- chemin; stops },
    normaliser_stops_gtfs = function(x) { vu$norm_stops <- x; x },
    lire_adresses_residentielles = function(chemin, pin) {
      vu$spine <- chemin; vu$pin <- pin; adresses
    },
    normaliser_adresses_residentielles = function(x) { vu$norm_spine <- x; x },
    .package = "lusk")
  # Issue #1462 : chemin du spine et pin SHA-256 sont des arguments figés par
  # le graphe depuis le registre.
  spine <- sources_pour("aedar_adresses")
  res <- construire_brut_offre_tc(
    cache = "cache-test",
    fichier_aedar_adresses =
      file.path("cache-test", spine$fichier[[1L]]),
    pin_aedar_adresses = spine$sha256[[1L]])
  expect_identical(res, list(korrigo = stops,
                             adresses_residentielles = adresses))
  expect_equal(vu$stops, file.path(dossier_extrait_cache("cache-test"),
                                   "stops.txt"))
  expect_equal(vu$spine,
               file.path("cache-test", "aedar-address-origins-2026v1.parquet"))
  expect_identical(vu$pin, spine$sha256[[1L]])
  expect_identical(vu$norm_stops, stops)
  expect_identical(vu$norm_spine, adresses)
})

test_that("construire_brut_bornes / brut_stationnement ≡ anciens composants", {
  vu <- new.env()
  bornes <- tibble::tibble(code_insee_commune = c("22001", "29001"),
                           id_station_itinerance = c("S1", "S2"))
  velo <- tibble::tibble(geocode_commune = "22001", annee = "2025",
                         places = 10, population = 1000, places_1000 = 10)
  local_mocked_bindings(
    lire_bornes_recharges = function(chemin) { vu$bornes <- chemin; bornes },
    normaliser_bornes_recharges = function(x) { vu$norm_bornes <- x; x },
    lire_stationnement_velo = function(chemin) { vu$velo <- chemin; velo },
    normaliser_stationnement_velo = function(x) { vu$norm_velo <- x; x },
    .package = "lusk")
  chemin_bornes <- file.path("cache-test", "bornes-recharges.csv")
  chemin_velo <- file.path("cache-test", "stationnement-velo-commune.csv")
  expect_identical(
    construire_brut_bornes(cache = "cache-test",
                           fichier_bornes_recharges = chemin_bornes), bornes)
  expect_identical(
    construire_brut_stationnement(
      cache = "cache-test", fichier_stationnement_velo = chemin_velo), velo)
  expect_equal(vu$bornes, chemin_bornes)
  expect_equal(vu$velo, chemin_velo)
})

test_that("construire_brut_raccordement : reçoit la cible du trait ou résout l'épingle", {
  vu <- new.env()
  fixture <- list(calculation = list())
  local_mocked_bindings(
    lire_artefact_raccordement_national = function(chemin_enveloppe) {
      vu$chemins <- c(vu$chemins, chemin_enveloppe); fixture
    }, .package = "lusk")
  expect_identical(construire_brut_raccordement(
    cache = "cache-test", raccordement_raccordement = "pin-trait.rds"),
    fixture)
  expect_identical(construire_brut_raccordement(cache = "cache-test"),
                   fixture)
  expect_equal(vu$chemins,
               c("pin-trait.rds", chemin_artefact_raccordement_national()))
})
