# test-bascule-mobilite-pr1 -------------------------------------------------------
# Preuve de CÂBLAGE de la bascule de `construire_donnees_mobilite` sur les
# bruts source-family (#1363 PR1) : les bruts mockés sont assemblés dans la
# liste `brut_mobilite` attendue (mêmes clés, même ordre) et les analytiques
# v1 rendent `identical()` sur les deux chemins nourris par les mêmes fixtures.
# L'égalité brut par brut avec les anciens lecteurs est prouvée séparément par
# test-bruts-mobilite-pr1.R (qui mocke les lecteurs bas niveau).

test_that("construire_donnees_mobilite + analytiques v1 : identical() avant/après bascule", {
  # item 7 : aucune injection `sources=` résiduelle — un seul chemin (les bruts)
  expect_false("sources" %in% names(formals(construire_donnees_mobilite)))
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

  # Issue #1462 : les faits du registre (chemins résolus, pin AEDAR, manifeste
  # OCS-GE courant) sont passés comme le graphe les fige. Lus AVANT les mocks
  # (le contrat du registre inspecte les formals des builders réels).
  # #1363 PR3 : l'entrée `mobilite` du registre est supprimée ; le seam v1
  # hors graphe garde sa liste de sources explicite (mêmes faits figés).
  entree_mobilite_v1 <- list(
    sources = as.character(c(
      "logements", MANIFEST_OSM_RESEAUX$id,
      IDS_OCSGE_ARTIFICIALISATION_COURANTS,
      MANIFEST_AMENAGEMENTS_CYCLABLES$id, MANIFEST_COMMUNES_LIMITES$id,
      MANIFEST_KORRIGO$id, MANIFEST_BORNES$id,
      MANIFEST_STATIONNEMENT_VELO$id, MANIFEST_BPE_B316$id,
      MANIFEST_COG_PASSAGE$id, MANIFEST_SNCF_VOYAGEURS$id,
      MANIFEST_DILA_BDL$id)),
    sources_brut = as.character(c(
      MANIFEST_OSM_RESEAUX$id,
      MANIFEST_AMENAGEMENTS_CYCLABLES$id, MANIFEST_COMMUNES_LIMITES$id,
      MANIFEST_BORNES$id,
      MANIFEST_STATIONNEMENT_VELO$id, MANIFEST_BPE_B316$id,
      MANIFEST_AEDAR_ADRESSES$id)),
    extractions_brut = NULL)
  faits <- faits_registre_brut(entree_mobilite_v1,
                               cache = "cache-test")

  # mocks des bruts source-family : le seam v1 n'a plus qu'un seul chemin de
  # lecture, celui des bruts (aucune injection `sources=` ni lecture réelle)
  local_mocked_bindings(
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

  donnees <- do.call(construire_donnees_mobilite,
    c(list(cache = "cache-test",
           fichier_ocsge_artificialisation_22_2025_extrait = "g22.gpkg",
           fichier_ocsge_artificialisation_29_2024_extrait = "g29.gpkg",
           fichier_ocsge_artificialisation_35_2023_extrait = "g35.gpkg",
           fichier_ocsge_artificialisation_56_2024_extrait = "g56.gpkg"),
      faits))

  expect_identical(names(donnees), names(donnees_attendu))
  expect_identical(donnees, donnees_attendu)

  sortie1 <- tempfile("bascule-a-"); sortie2 <- tempfile("bascule-b-")
  on.exit(unlink(c(sortie1, sortie2), recursive = TRUE), add = TRUE)
  ana1 <- construire_analytiques_mobilite(donnees, base_epci, sortie = sortie1)
  ana2 <- construire_analytiques_mobilite(donnees_attendu, base_epci,
                                          sortie = sortie2)
  expect_identical(ana1, ana2)
})
