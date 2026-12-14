# test-bascule-mobilite-pr1 -------------------------------------------------------
# Preuve d'égalité AVANT la bascule de `construire_donnees_mobilite` sur les
# bruts source-family (#1363 PR1) : le même fixture mocked produit la liste
# `brut_mobilite` et les analytiques v1 identiques, avant et après.

test_that("construire_donnees_mobilite + analytiques v1 : identical() avant/après bascule", {
  base_epci <- pr1_base_epci()
  amenagements <- pr1_amenagements()
  ocsge <- pr1_ocsge()

  # forme attendue de l'ancien brut_mobilite (ordre des clés conservé)
  donnees_attendu <- list(
    voitures_communes = pr1_voitures(),
    communes_limites = pr1_limites(),
    lignes_osm = pr1_lignes(),
    ocsge_reseaux_routiers = ocsge,
    parkings_osm = pr1_parkings(),
    stations_service = pr1_stations_service(),
    amenagements_cyclables = amenagements,
    couverture = NULL,
    korrigo = pr1_stops(),
    adresses_residentielles = pr1_adresses(),
    bornes_recharges = pr1_bornes(),
    stationnement_velo = pr1_stationnement_velo()
  )

  # mocks de l'ANCIEN chemin (lecteurs bas niveau + orchestrateur)
  sources_offre <- list(
    korrigo = pr1_stops(),
    adresses_residentielles = pr1_adresses(),
    bornes_recharges = pr1_bornes(),
    stationnement_velo = pr1_stationnement_velo(),
    parkings_osm = pr1_parkings(),
    stations_service = pr1_stations_service()
  )
  # mocks du NOUVEAU chemin (les bruts source-family)
  local_mocked_bindings(
    lire_voitures_communes = function(...) pr1_voitures(),
    lire_communes_limites = function(...) pr1_limites(),
    lire_lignes_osm = function(...) pr1_lignes(),
    construire_donnees_ocsge_reseaux_routiers = function(...) ocsge,
    construire_mappe_cog_bretagne = function(...) tibble::tibble(
      code_2022 = "22001", code_2025 = "22001"),
    construire_amenagements_cyclables = function(chemin_parquet, ...) {
      list(vintage = "2026-08-07", table = amenagements, couverture = NULL)
    },
    construire_sources_offre_mobilite = function(...) sources_offre,
    construire_brut_voitures_menage = function(...) pr1_voitures(),
    construire_brut_communes_limites = function(...) pr1_limites(),
    construire_brut_reseaux_osm = function(...) pr1_lignes(),
    construire_brut_surface_routiere = function(...) ocsge,
    construire_brut_parkings_osm = function(...) pr1_parkings(),
    construire_brut_stations_service = function(...) pr1_stations_service(),
    construire_brut_amenagements_cyclables = function(...) amenagements,
    construire_brut_offre_tc = function(...) list(
      korrigo = pr1_stops(), adresses_residentielles = pr1_adresses()),
    construire_brut_bornes = function(...) pr1_bornes(),
    construire_brut_stationnement = function(...) pr1_stationnement_velo(),
    .package = "lusk"
  )

  donnees <- construire_donnees_mobilite(
    cache = "cache-test",
    fichier_ocsge_artificialisation_22_2025_extrait = "g22.gpkg",
    fichier_ocsge_artificialisation_29_2024_extrait = "g29.gpkg",
    fichier_ocsge_artificialisation_35_2023_extrait = "g35.gpkg",
    fichier_ocsge_artificialisation_56_2024_extrait = "g56.gpkg")

  expect_identical(names(donnees), names(donnees_attendu))
  expect_identical(donnees, donnees_attendu)

  sortie1 <- tempfile("bascule-a-"); sortie2 <- tempfile("bascule-b-")
  on.exit(unlink(c(sortie1, sortie2), recursive = TRUE), add = TRUE)
  ana1 <- construire_analytiques_mobilite(donnees, base_epci, sortie = sortie1)
  ana2 <- construire_analytiques_mobilite(donnees_attendu, base_epci,
                                          sortie = sortie2)
  expect_identical(ana1, ana2)
})
