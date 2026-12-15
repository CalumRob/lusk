# test-agregats-mobilite-pr1 ------------------------------------------------------
# Les huit agrégats couche 1 non-AEDAR de la mobilité (#1363) : les comptes
# sommés, les couvertures et les refus bruyants de chaque agrégateur sur le
# squelette canonique. Fixtures : 5 communes dont une île sans EPCI, une
# commune absente de certaines sources (29002), un zéro observé (29001
# offre_tc, 22002 bornes). Depuis #1363 PR5, les preuves d'égalité contre
# les sorties v1 (construire_analytiques_mobilite, agreger_*) ont disparu
# avec leur sujet ; les assertions de builders restent.

test_that("voitures_menage : comptes sommés par squelette, couverture et île respectées, égalité v1", {
  sq <- pr1_squelette()
  ag <- construire_agregats_voitures_menage(pr1_voitures(), sq)
  expect_true(all(c("menages_total", "menages_sans_voiture",
                    "menages_une_voiture", "menages_deux_plus") %in% names(ag)))
  lire <- function(code, col) ag[[col]][ag$code == code]
  # EPCI X = 22001 + 22002 ; 29002 absent de la source reste NA sur sa commune
  expect_equal(lire("200000001", "menages_total"), 400)
  expect_equal(lire("200000001", "menages_sans_voiture"), 70)
  expect_true(is.na(lire("29002", "menages_total")))
  # EPCI Y n'agrège que 29001 (29002 absente) ; l'île n'entre dans aucun EPCI
  expect_equal(lire("200000002", "menages_total"), 200)
  expect_false("29083" %in% ag$code[ag$type == "epci"])
  # département 29 = 29001 + île 29083 ; région = toutes les présentes
  expect_equal(lire("29", "menages_total"), 250)
  expect_equal(lire("53", "menages_total"), 650)
  # identité de comptes (M-D14) sur toutes les lignes non NA
  presentes <- stats::complete.cases(ag[c("menages_total", "menages_sans_voiture",
                                          "menages_une_voiture", "menages_deux_plus")])
  expect_true(all(ag$menages_total[presentes] ==
                    ag$menages_sans_voiture[presentes] +
                    ag$menages_une_voiture[presentes] +
                    ag$menages_deux_plus[presentes]))
})

test_that("reseaux : longueurs t/b/c + population canonique, commune absente = NA, île hors EPCI", {
  sq <- pr1_squelette()
  ag <- construire_agregats_reseaux(
    pr1_lignes(), pr1_amenagements(), pr1_limites(), pr1_population(), sq)
  lire <- function(code, col) ag[[col]][ag$code == code]
  expect_true(all(c("longueur_t", "longueur_b", "longueur_c", "population") %in% names(ag)))
  # 29002 n'a ni ligne OSM ni aménagement : absente des deux tables -> NA
  expect_true(is.na(lire("29002", "longueur_c")))
  # longueurs communales calculées par les builders existants
  expect_equal(lire("22001", "longueur_c"), 1.6)
  expect_equal(lire("22001", "longueur_b"), 1.6)
  # la population vient du dénominateur canonique passé (Q-M9), pas du hub
  expect_equal(lire("53", "population"), 10500)
  # une population canonique absente est un refus bruyant (M-D27)
  expect_error(construire_agregats_reseaux(
    pr1_lignes(), pr1_amenagements(), pr1_limites(),
    pr1_population() %>% dplyr::filter(code != "53"), sq),
    "population canonique")
  # niveau EPCI : EPCI Y n'agrège que 29001 (29002 absente), pas l'île
  attendu_c_epci_y <- calculer_reseaux_communes(pr1_lignes(), pr1_limites()) %>%
    dplyr::filter(commune == "29001") %>% dplyr::pull(longueur_c)
  expect_equal(lire("200000002", "longueur_c"), attendu_c_epci_y)

})

test_that("surface_routiere : surface et aire additives par squelette, égalité v1", {
  sq <- pr1_squelette()
  ag <- construire_agregats_surface_routiere(pr1_ocsge(), pr1_limites(), sq)
  expect_true(all(c("surface_routiere_m2", "aire_m2") %in% names(ag)))
  # 22001 : 400 m² OCS-GE (polygone 20x20 dans la commune) / aire 4e6
  expect_equal(ag$surface_routiere_m2[ag$code == "22001"], 400)
  expect_equal(ag$aire_m2[ag$code == "22001"], 4e6)
  # 29002 et l'île sans polygone US4.1.1 : zéro porté par la géométrie
  expect_equal(ag$surface_routiere_m2[ag$code == "29002"], 0)
  expect_equal(ag$surface_routiere_m2[ag$code == "29083"], 0)
  # ratio recomposé == v1 agreger_surface_reseaux_routiers_territoires
})

test_that("offre_tc : comptes d'adresses et de proches, zéro et commune hors spine", {
  sq <- pr1_squelette()
  brut <- list(korrigo = pr1_stops(), adresses_residentielles = pr1_adresses())
  ag <- construire_agregats_offre_tc(brut, sq)
  expect_true(all(c("n_adresses", "n_proches") %in% names(ag)))
  lire <- function(code, col) ag[[col]][ag$code == code]
  # 22001 : 2 adresses, 1 près ; 29001 : 1 adresse, zéro près (zéro observé)
  expect_equal(lire("22001", "n_adresses"), 2)
  expect_equal(lire("22001", "n_proches"), 1)
  expect_equal(lire("29001", "n_adresses"), 1)
  expect_equal(lire("29001", "n_proches"), 0)
  # 29002 n'a aucune adresse dans le spine : NA commune, exclue des sommes
  expect_true(is.na(lire("29002", "n_adresses")))
  expect_equal(lire("200000001", "n_adresses"), 3)
  expect_equal(lire("200000001", "n_proches"), 2)
  # l'île est dans le département et la région, pas dans un EPCI
  expect_equal(lire("29", "n_adresses"), 2)
  expect_equal(lire("53", "n_adresses"), 5)
  # égalité v1 : la part recomposée est celle de calculer_part_proches_arret_communes
  parts <- calculer_part_proches_arret_communes(pr1_stops(), pr1_adresses())
  for (i in seq_len(nrow(parts))) {
    code <- parts$commune[[i]]
    expect_equal(lire(code, "n_proches") / lire(code, "n_adresses"),
                 parts$part_proche[[i]], tolerance = 1e-12)
  }
})

test_that("offre_cyclable : longueurs protégé/partagé/total, zéro porté, population canonique", {
  sq <- pr1_squelette()
  ag <- construire_agregats_offre_cyclable(
    pr1_amenagements(), pr1_population(), sq)
  lire <- function(code, col) ag[[col]][ag$code == code]
  expect_true(all(c("protege_longueur", "partage_longueur", "total_longueur",
                    "population") %in% names(ag)))
  expect_equal(lire("22001", "protege_longueur"), 1.6)
  expect_equal(lire("29001", "partage_longueur"), 1.0)
  # commune sans aménagement : zéro porté par l'univers du squelette
  expect_equal(lire("29002", "total_longueur"), 0)
  expect_equal(lire("53", "total_longueur"), 1.6 + 1.0 + 1.0 + 1.0)
  expect_equal(lire("53", "population"), 10500)
  # Q-M9 : le dénominateur est la population canonique passée, pas le hub
  pop2 <- pr1_population() %>% dplyr::mutate(population = population * 10)
  ag2 <- construire_agregats_offre_cyclable(pr1_amenagements(), pop2, sq)
  expect_equal(ag2$population[ag2$code == "53"], 105000)
  expect_equal(ag2$protege_longueur[ag2$code == "22001"], 1.6)
})

test_that("stationnement : places vélo (dernier millésime) et voiture estimées, annee par commune", {
  sq <- pr1_squelette()
  ag <- construire_agregats_stationnement(
    pr1_stationnement_velo(), pr1_parkings(), pr1_lignes(), pr1_limites(),
    pr1_population(), sq)
  lire <- function(code, col) ag[[col]][ag$code == code]
  expect_true(all(c("places_velo", "places_voiture", "population", "annee") %in% names(ag)))
  # dernier millésime par commune (2025, pas 2024) ; zéro explicite de 22002
  expect_equal(lire("22001", "places_velo"), 30)
  expect_equal(lire("22001", "annee"), "2025")
  expect_equal(lire("22002", "places_velo"), 0)
  # les niveaux portent le millésime comme NA (pas une statistique territoriale)
  expect_true(is.na(lire("53", "annee")))
  # vélo : somme par EPCI / région ; voiture : zéro porté pour commune sans parking
  expect_equal(lire("200000001", "places_velo"), 30)
  expect_equal(lire("53", "places_velo"), 65)
  expect_true(lire("29002", "places_voiture") == 0)
  expect_true(lire("53", "places_voiture") > 0)
  # population canonique (Q-M9), distincte du hub si on la change
  pop2 <- pr1_population() %>% dplyr::mutate(population = population + 1)
  ag2 <- construire_agregats_stationnement(
    pr1_stationnement_velo(), pr1_parkings(), pr1_lignes(), pr1_limites(),
    pop2, sq)
  expect_equal(ag2$population[ag2$code == "53"], 10501)
  expect_equal(ag2$places_velo[ag2$code == "53"], 65)
})

test_that("ravitaillement : bornes zéro-porté et B316 poison, population canonique", {
  sq <- pr1_squelette()
  ag <- construire_agregats_ravitaillement(
    pr1_bornes(), pr1_stations_service(), pr1_population(), sq)
  lire <- function(code, col) ag[[col]][ag$code == code]
  expect_true(all(c("nb_bornes", "stations_service", "population") %in% names(ag)))
  # bornes : stations distinctes par commune, zéro porté par l'univers
  expect_equal(lire("22001", "nb_bornes"), 2)
  expect_equal(lire("29002", "nb_bornes"), 0)
  expect_equal(lire("53", "nb_bornes"), 3)
  # B316 : zéro observé conservé, sommes par niveau
  expect_equal(lire("22002", "stations_service"), 0)
  expect_equal(lire("53", "stations_service"), 3)
  expect_equal(lire("53", "population"), 10500)

  # commune absente du fichier BPE : poison NA à tous les niveaux ancêtres (M-D6)
  incomplet <- pr1_stations_service() %>% dplyr::filter(commune != "29002")
  ag_poison <- construire_agregats_ravitaillement(
    pr1_bornes(), incomplet, pr1_population(), sq)
  lire2 <- function(code, col) ag_poison[[col]][ag_poison$code == code]
  expect_true(is.na(lire2("200000002", "stations_service")))
  expect_true(is.na(lire2("29", "stations_service")))
  expect_true(is.na(lire2("53", "stations_service")))
  expect_equal(lire2("200000001", "stations_service"), 2)
})

test_that("raccordement : courbes au format large, zero_structurel, densité écartée", {
  sq <- pr1_squelette()
  ag <- construire_agregats_raccordement(pr1_raccordement(), sq)
  grille <- grille_raccordement_national()
  expect_true(all(paste0("share_", grille) %in% names(ag)))
  expect_true("zero_structurel" %in% names(ag))
  expect_equal(nrow(ag), nrow(sq))
  expect_equal(ag$share_t0000[ag$code == "22001"], 0.2)
  expect_equal(ag$share_t0090[ag$code == "22001"], 0.2 + 90 * 0.001)
  expect_true(isTRUE(ag$zero_structurel[ag$code == "29001"]))
  expect_true(isFALSE(ag$zero_structurel[ag$code == "22001"]))
  # commune absente des courbes : 73 parts NA, zero_structurel NA
  expect_true(all(is.na(unlist(ag[ag$code == "29002", paste0("share_", grille)]))))
  expect_true(is.na(ag$zero_structurel[ag$code == "29002"]))
  # niveau densité (D1) écarté : aucun code D1 dans le résultat
  expect_false("D1" %in% ag$code)
  # niveau epci / département / région présent
  expect_equal(ag$share_t0000[ag$code == "200000001"], 0.2)
  expect_equal(ag$share_t0000[ag$code == "53"], 0.1)
})

test_that("Q-M9 : la population canonique RP 2023 porte le dénominateur des agrégats", {
  sq <- pr1_squelette()
  base_epci <- pr1_base_epci()
  pop <- pr1_population()
  hub <- pr1_stationnement_velo_hub_divergent()

  # précondition du fixture : le hub diffère de la canonique sur 22001, 29001
  # et 29083
  hub_latest <- calculer_stationnement_velo_communes(hub)
  expect_equal(hub_latest$population[hub_latest$commune == "22001"], 900)
  expect_equal(hub_latest$population[hub_latest$commune == "29001"], 2500)
  expect_equal(hub_latest$population[hub_latest$commune == "29083"], 600)
  expect_equal(pop$population[pop$code == "22001"], 1000)
  expect_equal(pop$population[pop$code == "29001"], 3000)
  expect_equal(pop$population[pop$code == "29083"], 500)

  # --- agrégats v2 : la population portée est la canonique RP 2023 (Q-M9) ---
  ag_st <- construire_agregats_stationnement(
    hub, pr1_parkings(), pr1_lignes(), pr1_limites(), pop, sq)
  expect_equal(ag_st$population[ag_st$code == "22001"], 1000)
  expect_equal(ag_st$population[ag_st$code == "29083"], 500)
  expect_equal(ag_st$population[ag_st$code == "53"], 10500)
  ag_c <- construire_agregats_offre_cyclable(pr1_amenagements(), pop, sq)
  expect_equal(ag_c$population[ag_c$code == "22001"], 1000)
  expect_equal(ag_c$population[ag_c$code == "29001"], 3000)
  expect_equal(ag_c$partage_longueur[ag_c$code == "29001"], 1)
  ag_ra <- construire_agregats_ravitaillement(
    pr1_bornes(), pr1_stations_service(), pop, sq)
  expect_equal(ag_ra$population[ag_ra$code == "22001"], 1000)
  ag_r <- construire_agregats_reseaux(
    pr1_lignes(), pr1_amenagements(), pr1_limites(), pop, sq)
  expect_equal(ag_r$population[ag_r$code == "22001"], 1000)
})
