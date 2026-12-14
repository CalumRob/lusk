# test-graphe-mobilite-pr1 --------------------------------------------------------
# Le câblage de la scission #1363 PR1 dans le graphe : chaque nouveau brut et
# agrégat est présent une fois, avec SES dépendances exactes (sources lues,
# extractions, relais partagés, squelette, population canonique), et le run
# léger (cron) n'est pas touché (mobilité n'y entre pas).

test_that("registre_agregats : les huit entrées de la scission portent leurs faits exacts", {
  a <- registre_agregats()
  attendus <- list(
    voitures_menage = list(
      brut = "brut_voitures_menage",
      agregateur = "construire_agregats_voitures_menage",
      sources = "logements",
      sources_brut = character(0),
      extractions = list(logements = symbole_extraction("logements")),
      entrees = "squelette",
      brut_builder = "construire_brut_voitures_menage",
      vintages_builder = NULL, raccordement = FALSE),
    reseaux = list(
      brut = "brut_reseaux_osm",
      agregateur = "construire_agregats_reseaux",
      sources = c("osm_reseaux", "amenagements_cyclables", "communes_limites",
                  "cog_passage", "serie_historique"),
      sources_brut = "osm_reseaux",
      extractions = NULL,
      entrees = c("amenagements", "limites", "population", "squelette"),
      brut_builder = "construire_brut_reseaux_osm",
      vintages_builder = NULL, raccordement = FALSE),
    surface_routiere = list(
      brut = "brut_surface_routiere",
      agregateur = "construire_agregats_surface_routiere",
      sources = c("communes_limites", IDS_OCSGE_ARTIFICIALISATION_COURANTS),
      sources_brut = character(0),
      extractions = stats::setNames(
        lapply(IDS_OCSGE_ARTIFICIALISATION_COURANTS, symbole_extraction),
        IDS_OCSGE_ARTIFICIALISATION_COURANTS),
      entrees = c("limites", "squelette"),
      brut_builder = "construire_brut_surface_routiere",
      vintages_builder = "vintages_surface_routiere", raccordement = FALSE),
    offre_tc = list(
      brut = "brut_offre_tc",
      agregateur = "construire_agregats_offre_tc",
      sources = c("korrigo", "aedar_adresses"),
      sources_brut = "aedar_adresses",
      extractions = list(korrigo = symbole_extraction("korrigo")),
      entrees = "squelette",
      brut_builder = "construire_brut_offre_tc",
      vintages_builder = "vintages_offre_tc", raccordement = FALSE),
    offre_cyclable = list(
      brut = "brut_amenagements_cyclables",
      agregateur = "construire_agregats_offre_cyclable",
      sources = c("amenagements_cyclables", "cog_passage", "serie_historique"),
      sources_brut = "amenagements_cyclables",
      extractions = list(cog_passage = symbole_extraction("cog_passage")),
      entrees = c("population", "squelette"),
      brut_builder = "construire_brut_amenagements_cyclables",
      vintages_builder = NULL, raccordement = FALSE),
    stationnement = list(
      brut = "brut_stationnement",
      agregateur = "construire_agregats_stationnement",
      sources = c("stationnement-velo", "osm_reseaux", "communes_limites",
                  "serie_historique"),
      sources_brut = "stationnement-velo",
      extractions = NULL,
      entrees = c("parkings", "osm", "limites", "population", "squelette"),
      brut_builder = "construire_brut_stationnement",
      vintages_builder = NULL, raccordement = FALSE),
    ravitaillement = list(
      brut = "brut_bornes",
      agregateur = "construire_agregats_ravitaillement",
      sources = c("bornes-recharges", "bpe_b316", "serie_historique"),
      sources_brut = "bornes-recharges",
      extractions = NULL,
      entrees = c("stations_service", "population", "squelette"),
      brut_builder = "construire_brut_bornes",
      vintages_builder = NULL, raccordement = FALSE),
    raccordement = list(
      brut = "brut_raccordement",
      agregateur = "construire_agregats_raccordement",
      sources = c("sncf_voyageurs", "dila_bdl"),
      sources_brut = character(0),
      extractions = NULL,
      entrees = "squelette",
      brut_builder = "construire_brut_raccordement",
      vintages_builder = "vintages_raccordement", raccordement = TRUE)
  )
  for (slug in names(attendus)) {
    e <- a[[slug]]
    att <- attendus[[slug]]
    expect_identical(e$slug, slug, info = slug)
    expect_identical(e$nom, paste0("agregats_", slug), info = slug)
    expect_identical(e$brut, att$brut, info = slug)
    expect_identical(e$agregateur, att$agregateur, info = slug)
    expect_identical(e$vintages, paste0("vintages_table_", slug), info = slug)
    expect_identical(e$sources, as.character(att$sources), info = slug)
    expect_identical(e$sources_brut, as.character(att$sources_brut), info = slug)
    expect_identical(e$extractions_brut, att$extractions, info = slug)
    expect_identical(names(e$entrees), att$entrees, info = slug)
    expect_identical(e$brut_builder, att$brut_builder, info = slug)
    expect_identical(e$vintages_builder, att$vintages_builder, info = slug)
    expect_identical(e$raccordement, att$raccordement, info = slug)
  }
  expect_true(isTRUE(verifier_contrat_registre_agregats(a)))
})

test_that("graphe complet : cibles des bruts, vintages et agrégats présentes une fois, pas de forme mobilité", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  manifeste <- manifeste_graphe()
  noms <- manifeste$name
  a <- registre_agregats()
  slugs <- c("voitures_menage", "reseaux", "surface_routiere", "offre_tc",
             "offre_cyclable", "stationnement", "ravitaillement", "raccordement")
  for (slug in slugs) {
    for (cible in c(a[[slug]]$brut, a[[slug]]$vintages, a[[slug]]$nom)) {
      expect_identical(sum(noms == cible), 1L, info = cible)
    }
  }
  # relais partagés, chacun une fois
  for (cible in c("brut_communes_limites", "brut_parkings_osm",
                  "brut_stations_service")) {
    expect_identical(sum(noms == cible), 1L, info = cible)
  }
  # trait raccordement renommé par le slug de l'entrée (§2.5)
  expect_true("raccordement_raccordement" %in% noms)
  expect_true("raccordement_mobilite" %in% noms) # ancien trait encore PR1
  # aucune nouvelle forme tant que PR2 n'est pas là ; les 25 formes restent
  expect_false(any(c("forme_offre_cyclable", "forme_reccordement_courbe",
                     "forme_voitures_menage") %in% noms))
  expect_identical(anyDuplicated(noms), 0L)
})

test_that("graphe complet : dépendances exactes des nouveaux agrégats et bruts", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])
  manifeste <- manifeste_graphe()
  commande <- function(nom) gsub("\\s+", "", manifeste$command[manifeste$name == nom])

  agregats_attendus <- list(
    agregats_voitures_menage = c("brut_voitures_menage", "squelette_canonique"),
    agregats_reseaux = c("brut_reseaux_osm", "brut_amenagements_cyclables",
                         "brut_communes_limites", "agregats_population",
                         "squelette_canonique"),
    agregats_surface_routiere = c("brut_surface_routiere", "brut_communes_limites",
                                  "squelette_canonique"),
    agregats_offre_tc = c("brut_offre_tc", "squelette_canonique"),
    agregats_offre_cyclable = c("brut_amenagements_cyclables",
                                "agregats_population", "squelette_canonique"),
    agregats_stationnement = c("brut_stationnement", "brut_parkings_osm",
                               "brut_reseaux_osm", "brut_communes_limites",
                               "agregats_population", "squelette_canonique"),
    agregats_ravitaillement = c("brut_bornes", "brut_stations_service",
                                "agregats_population", "squelette_canonique"),
    agregats_raccordement = c("brut_raccordement", "squelette_canonique")
  )
  for (cible in names(agregats_attendus)) {
    expect_true(all(agregats_attendus[[cible]] %in% dependances(cible)),
                info = paste(cible, "deps"))
    expect_false(any(grepl("^forme_", dependances(cible))), info = cible)
  }

  bruts_attendus <- list(
    brut_voitures_menage = "fichier_logements_extrait",
    brut_communes_limites = "fichier_communes_limites",
    brut_reseaux_osm = "fichier_osm_reseaux",
    brut_parkings_osm = "fichier_osm_reseaux",
    brut_amenagements_cyclables = c("fichier_amenagements_cyclables",
                                    "fichier_cog_passage_extrait"),
    brut_surface_routiere = paste0("fichier_",
      c("ocsge_artificialisation_22_2025", "ocsge_artificialisation_29_2024",
        "ocsge_artificialisation_35_2023",
        "ocsge_artificialisation_56_2024"), "_extrait"),
    brut_offre_tc = c("fichier_korrigo_extrait", "fichier_aedar_adresses"),
    brut_stationnement = "fichier_stationnement_velo",
    brut_bornes = "fichier_bornes_recharges",
    brut_stations_service = "fichier_bpe_b316",
    brut_raccordement = "raccordement_raccordement"
  )
  for (brut in names(bruts_attendus)) {
    deps <- dependances(brut)
    expect_true(all(bruts_attendus[[brut]] %in% deps),
                info = paste(brut, "deps"))
    # aucun zip lu directement : les archives passent par les extractions
    for (interdit in c("fichier_logements", "fichier_cog_passage",
                       "fichier_korrigo")) {
      expect_false(interdit %in% deps,
                   info = paste(brut, "dépend du zip", interdit))
    }
  }
  # le brut raccordement reçoit le trait en argument nommé (traçabilité)
  expect_true(grepl("raccordement_raccordement=raccordement_raccordement",
                    commande("brut_raccordement"), fixed = TRUE))
  expect_true(grepl("construire_brut_raccordement(",
                    commande("brut_raccordement"), fixed = TRUE))
  # appel par symbole des agrégateurs sur leur brut + entrées nommées
  expect_true(grepl("construire_agregats_voitures_menage(brut_voitures_menage,squelette=squelette_canonique)",
                    commande("agregats_voitures_menage"), fixed = TRUE))
  expect_true(grepl("construire_agregats_raccordement(brut_raccordement,squelette=squelette_canonique)",
                    commande("agregats_raccordement"), fixed = TRUE))
  # tables des vintages : les trois builders réels reçoivent le cache ; les
  # autres projettent directement le registre
  for (v in c("vintages_table_surface_routiere", "vintages_table_offre_tc",
              "vintages_table_raccordement")) {
    expect_true(grepl("vintages_", commande(v), fixed = TRUE), info = v)
    expect_true(grepl("cache=", commande(v), fixed = TRUE), info = v)
    expect_true(grepl("verifier_vintages_attestees(", commande(v), fixed = TRUE),
                info = v)
  }
  for (v in c("vintages_table_voitures_menage", "vintages_table_reseaux",
              "vintages_table_offre_cyclable", "vintages_table_stationnement",
              "vintages_table_ravitaillement")) {
    expect_true(grepl("vintages_depuis_manifest(sources_pour(", commande(v),
                      fixed = TRUE), info = v)
  }
})

test_that("cron : la clôture du run léger n'inclut aucun target de la scission mobilité", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  amont <- function(cibles) {
    vus <- cibles; file <- cibles
    while (length(file)) {
      suivants <- setdiff(unique(aretes$from[aretes$to %in% file]), vus)
      vus <- c(vus, suivants); file <- suivants
    }
    intersect(vus, stems)
  }
  cloture <- amont(cibles_cron())
  expect_length(cloture, 148L)
  exclus <- c("brut_voitures_menage", "brut_reseaux_osm",
              "brut_amenagements_cyclables", "brut_surface_routiere",
              "brut_offre_tc", "brut_stationnement", "brut_bornes",
              "brut_raccordement", "brut_communes_limites",
              "brut_parkings_osm", "brut_stations_service",
              paste0("agregats_", c("voitures_menage", "reseaux",
                "surface_routiere", "offre_tc", "offre_cyclable",
                "stationnement", "ravitaillement", "raccordement")),
              paste0("vintages_table_", c("voitures_menage", "reseaux",
                "surface_routiere", "offre_tc", "offre_cyclable",
                "stationnement", "ravitaillement", "raccordement")),
              "raccordement_raccordement", "fichier_aedar_adresses",
              "source_aedar_adresses")
  expect_false(any(exclus %in% cloture))
})
