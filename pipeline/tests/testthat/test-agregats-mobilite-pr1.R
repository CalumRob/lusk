# test-agregats-mobilite-pr1 ------------------------------------------------------
# La scission par calcul #1363 PR1 : les huit agrégats couche 1 non-AEDAR et
# leur égalité avec les sorties v1 encore vivantes (construire_analytiques_mobilite).
# Fixtures : 5 communes dont une île sans EPCI, une commune absente de certaines
# sources (29002), un zéro observé (29001 offre_tc, 22002 bornes).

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
  # égalité v1 : les parts recomposées depuis les comptes = voitures_territoires
  v1 <- agreger_voitures_territoires(
    calculer_voitures_communes(pr1_voitures()), pr1_base_epci())
  attendu <- dplyr::bind_rows(lapply(c("sans_voiture", "une_voiture", "deux_plus"),
    function(detail) {
      col_num <- c(sans_voiture = "menages_sans_voiture",
                   une_voiture = "menages_une_voiture",
                   deux_plus = "menages_deux_plus")[[detail]]
      ag %>%
        dplyr::filter(!is.na(.data$menages_total)) %>%
        dplyr::transmute(code, detail, value = .data[[col_num]] / menages_total)
    })) %>%
    dplyr::arrange(code, detail)
  # seules les lignes présentes dans v1 (les communes absentes n'ont pas de ligne v1)
  attendu_present <- attendu %>%
    dplyr::inner_join(v1 %>% dplyr::distinct(code) %>% dplyr::mutate(present = TRUE),
                      by = "code") %>%
    dplyr::select(-present) %>% dplyr::arrange(code, detail)
  v1_tri <- v1 %>% dplyr::filter(code %in% attendu_present$code) %>%
    dplyr::arrange(code, detail)
  expect_equal(attendu_present$value, v1_tri$value, tolerance = 1e-12)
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

  # égalité v1 : longueurs identiques à agreger_reseaux_territoires
  fusion <- fusionner_reseaux_velo_communes(
    calculer_reseaux_communes(pr1_lignes(), pr1_limites()),
    calculer_reseaux_velo_communes(pr1_amenagements(), pr1_limites()))
  v1 <- agreger_reseaux_territoires(fusion, pr1_base_epci())
  for (detail in c("t_longueur", "b_longueur", "c_longueur")) {
    col <- sub("_longueur$", "", detail); col <- paste0("longueur_", col)
    attendu <- ag %>%
      dplyr::filter(!is.na(.data[[col]])) %>%
      dplyr::transmute(code, value = .data[[col]], detail = detail)
    comp <- v1 %>% dplyr::filter(detail == !!detail)
    comp <- comp[comp$code %in% attendu$code, , drop = FALSE]
    expect_equal(attendu$value[match(comp$code, attendu$code)],
                 comp$value, tolerance = 1e-12, info = detail)
  }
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
  v1 <- agreger_surface_reseaux_routiers_territoires(
    calculer_surface_reseaux_routiers_communes(pr1_ocsge(), pr1_limites()),
    pr1_base_epci())
  attendu <- ag %>%
    dplyr::filter(!is.na(.data$aire_m2) & .data$aire_m2 > 0) %>%
    dplyr::transmute(code, value = surface_routiere_m2 / aire_m2)
  comp <- v1[v1$code %in% attendu$code, , drop = FALSE]
  expect_equal(attendu$value[match(comp$code, attendu$code)], comp$value,
               tolerance = 1e-12)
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

test_that("Q-M9 : population canonique ≠ hub — agrégats et v1 gardent chacun leur dénominateur", {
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

  # --- v1 analytiques : toujours la population du hub, inchangés (jusqu'à PR5) ---
  donnees <- list(
    adresses_residentielles = pr1_adresses(),
    voitures_communes = pr1_voitures(),
    communes_limites = pr1_limites(),
    lignes_osm = pr1_lignes(),
    ocsge_reseaux_routiers = pr1_ocsge(),
    amenagements_cyclables = pr1_amenagements(),
    korrigo = pr1_stops(),
    bornes_recharges = pr1_bornes(),
    stationnement_velo = hub,
    parkings_osm = pr1_parkings(),
    stations_service = pr1_stations_service()
  )
  sortie <- tempfile("mob-qm9-")
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  v1 <- construire_analytiques_mobilite(donnees, base_epci, sortie = sortie)
  expect_equal(v1$stationnement_velo_communes$population[
    v1$stationnement_velo_communes$commune == "22001"], 900)

  lire_v1 <- function(key, detail = NA_character_, code = "22001") {
    ref <- v1$offre_territoires[v1$offre_territoires$key == key &
      v1$offre_territoires$code == code, ]
    if (!is.na(detail)) ref <- ref[ref$detail == detail, ]
    ref$value
  }
  # les taux v1 dérivent du hub : 22001 = 30 places / 900 hab × 1 000 (et non
  # 30 / 1 000), 29001 = 1,0 km partagé / 2 500 hab × 1 000 (et non 3 000)
  expect_equal(lire_v1("places_stationnement_velo_1000"), 30 / 900 * 1000,
               tolerance = 1e-12)
  expect_equal(lire_v1("offre_cyclable", "protege_km_1000"),
               1.6 / 900 * 1000, tolerance = 1e-12)
  expect_equal(lire_v1("offre_cyclable", "partage_km_1000", code = "29001"),
               1 / 2500 * 1000, tolerance = 1e-12)
  expect_equal(lire_v1("bornes_recharge_1000"), 2 / 900 * 1000,
               tolerance = 1e-12)
  expect_equal(lire_v1("stations_service_1000"), 2 / 900 * 1000,
               tolerance = 1e-12)
  # les agrégats v2, eux, recomposent les mêmes longueurs avec la canonique
  expect_equal(ag_c$protege_longueur[ag_c$code == "22001"] /
                 ag_c$population[ag_c$code == "22001"] * 1000,
               1.6 / 1000 * 1000, tolerance = 1e-12)
  expect_equal(ag_c$partage_longueur[ag_c$code == "29001"] /
                 ag_c$population[ag_c$code == "29001"] * 1000,
               1 / 3000 * 1000, tolerance = 1e-12)
  # la canonique aurait donné un autre taux : le fixture discrimine bien le hub
  expect_false(isTRUE(all.equal(lire_v1("places_stationnement_velo_1000"),
                                30 / 1000 * 1000)))
  expect_false(isTRUE(all.equal(
    lire_v1("offre_cyclable", "partage_km_1000", code = "29001"),
    1 / 3000 * 1000)))
})

test_that("égalité globale : les huit agrégats recomposent construire_analytiques_mobilite", {
  sq <- pr1_squelette()
  base_epci <- pr1_base_epci()
  donnees <- list(
    adresses_residentielles = pr1_adresses(),
    voitures_communes = pr1_voitures(),
    communes_limites = pr1_limites(),
    lignes_osm = pr1_lignes(),
    ocsge_reseaux_routiers = pr1_ocsge(),
    amenagements_cyclables = pr1_amenagements(),
    korrigo = pr1_stops(),
    bornes_recharges = pr1_bornes(),
    stationnement_velo = pr1_stationnement_velo(),
    parkings_osm = pr1_parkings(),
    stations_service = pr1_stations_service()
  )
  sortie <- tempfile("mob-analytiques-pr1-")
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  v1 <- construire_analytiques_mobilite(donnees, base_epci, sortie = sortie)
  pop <- pr1_population()

  # --- voitures ---
  ag_v <- construire_agregats_voitures_menage(pr1_voitures(), sq)
  for (detail in c("sans_voiture", "une_voiture", "deux_plus")) {
    col <- c(sans_voiture = "menages_sans_voiture",
             une_voiture = "menages_une_voiture",
             deux_plus = "menages_deux_plus")[[detail]]
    rec <- ag_v %>%
      dplyr::filter(!is.na(.data$menages_total)) %>%
      dplyr::transmute(code, value = .data[[col]] / menages_total)
    ref <- v1$voitures_territoires[v1$voitures_territoires$detail == detail &
                                     v1$voitures_territoires$code %in% rec$code, ]
    expect_equal(rec$value[match(ref$code, rec$code)], ref$value,
                 tolerance = 1e-12, info = detail)
  }
  # --- réseaux ---
  ag_r <- construire_agregats_reseaux(
    pr1_lignes(), pr1_amenagements(), pr1_limites(), pop, sq)
  for (detail in c("t_longueur", "b_longueur", "c_longueur")) {
    col <- paste0("longueur_", sub("_longueur$", "", detail))
    rec <- ag_r %>% dplyr::filter(!is.na(.data[[col]])) %>%
      dplyr::transmute(code, value = .data[[col]])
    ref <- v1$reseaux_territoires[v1$reseaux_territoires$detail == detail &
                                    v1$reseaux_territoires$code %in% rec$code, ]
    expect_equal(rec$value[match(ref$code, rec$code)], ref$value,
                 tolerance = 1e-12, info = detail)
  }
  for (detail in c("t_km_1000", "b_km_1000", "c_km_1000")) {
    mode <- sub("_km_1000$", "", detail)
    rec <- ag_r %>%
      dplyr::filter(!is.na(.data[[paste0("longueur_", mode)]])) %>%
      dplyr::transmute(code,
                       value = .data[[paste0("longueur_", mode)]] / population * 1000)
    ref <- v1$reseaux_par_habitant_territoires[
      v1$reseaux_par_habitant_territoires$detail == detail &
        v1$reseaux_par_habitant_territoires$code %in% rec$code, ]
    expect_equal(rec$value[match(ref$code, rec$code)], ref$value,
                 tolerance = 1e-12, info = detail)
  }
  # --- surface ---
  ag_s <- construire_agregats_surface_routiere(pr1_ocsge(), pr1_limites(), sq)
  rec <- ag_s %>% dplyr::filter(!is.na(.data$aire_m2) & .data$aire_m2 > 0) %>%
    dplyr::transmute(code, value = surface_routiere_m2 / aire_m2)
  ref <- v1$surface_reseaux_routiers_territoires[
    v1$surface_reseaux_routiers_territoires$code %in% rec$code, ]
  expect_equal(rec$value[match(ref$code, rec$code)], ref$value,
               tolerance = 1e-12)
  # --- offre TC ---
  ag_t <- construire_agregats_offre_tc(
    list(korrigo = pr1_stops(), adresses_residentielles = pr1_adresses()), sq)
  rec <- ag_t %>% dplyr::filter(!is.na(.data$n_adresses)) %>%
    dplyr::transmute(code, value = n_proches / n_adresses)
  ref <- v1$offre_territoires[v1$offre_territoires$key == "offre_tc" &
                                v1$offre_territoires$code %in% rec$code, ]
  expect_equal(rec$value[match(ref$code, rec$code)], ref$value,
               tolerance = 1e-12)
  # --- offre cyclable ---
  ag_c <- construire_agregats_offre_cyclable(pr1_amenagements(), pop, sq)
  for (detail in c("protege_longueur", "partage_longueur", "total_longueur")) {
    rec <- ag_c %>% dplyr::transmute(code, value = .data[[detail]])
    ref <- v1$offre_territoires[v1$offre_territoires$key == "offre_cyclable" &
                                  v1$offre_territoires$detail == detail &
                                  v1$offre_territoires$code %in% rec$code, ]
    expect_equal(rec$value[match(ref$code, rec$code)], ref$value,
                 tolerance = 1e-12, info = detail)
  }
  for (detail in c("protege_km_1000", "partage_km_1000")) {
    mode <- sub("_km_1000$", "", detail)
    rec <- ag_c %>% dplyr::filter(!is.na(.data$population)) %>%
      dplyr::transmute(code,
                       value = .data[[paste0(mode, "_longueur")]] /
                         population * 1000)
    ref <- v1$offre_territoires[
      v1$offre_territoires$key == "offre_cyclable" &
        v1$offre_territoires$detail == detail &
        v1$offre_territoires$code %in% rec$code, ]
    expect_equal(rec$value[match(ref$code, rec$code)], ref$value,
                 tolerance = 1e-12, info = detail)
  }
  # --- stationnement ---
  ag_st <- construire_agregats_stationnement(
    pr1_stationnement_velo(), pr1_parkings(), pr1_lignes(), pr1_limites(), pop, sq)
  rec <- ag_st %>% dplyr::filter(!is.na(.data$population)) %>%
    dplyr::transmute(code, value = places_velo / population * 1000)
  ref <- v1$offre_territoires[
    v1$offre_territoires$key == "places_stationnement_velo_1000" &
      v1$offre_territoires$code %in% rec$code, ]
  expect_equal(rec$value[match(ref$code, rec$code)], ref$value,
               tolerance = 1e-12)
  rec <- ag_st %>% dplyr::filter(!is.na(.data$population)) %>%
    dplyr::transmute(code, value = places_voiture / population * 1000)
  ref <- v1$offre_territoires[
    v1$offre_territoires$key == "places_stationnement_voiture_1000" &
      v1$offre_territoires$code %in% rec$code, ]
  attendu <- rec$value[match(ref$code, rec$code)]
  ok <- !is.na(ref$value)
  expect_equal(attendu[ok], ref$value[ok], tolerance = 1e-9)
  rec <- ag_st %>% dplyr::filter(!is.na(.data$places_voiture) & places_voiture > 0) %>%
    dplyr::transmute(code, value = places_velo / places_voiture)
  ref <- v1$offre_territoires[
    v1$offre_territoires$key == "stationnement_velo_par_voiture" &
      v1$offre_territoires$code %in% rec$code, ]
  ok <- !is.na(ref$value)
  expect_equal(rec$value[match(ref$code, rec$code)][ok], ref$value[ok],
               tolerance = 1e-9)
  # --- ravitaillement ---
  ag_ra <- construire_agregats_ravitaillement(
    pr1_bornes(), pr1_stations_service(), pop, sq)
  for (key in c("bornes_recharge", "stations_service")) {
    col <- if (key == "bornes_recharge") "nb_bornes" else "stations_service"
    rec <- ag_ra %>% dplyr::filter(!is.na(.data[[col]])) %>%
      dplyr::transmute(code, value = .data[[col]])
    ref <- v1$offre_territoires[v1$offre_territoires$key == key &
                                  v1$offre_territoires$code %in% rec$code, ]
    expect_equal(rec$value[match(ref$code, rec$code)], ref$value,
                 tolerance = 1e-12, info = key)
  }
  for (key in c("bornes_recharge_1000", "stations_service_1000")) {
    col <- if (key == "bornes_recharge_1000") "nb_bornes" else "stations_service"
    recruit <- ag_ra %>% dplyr::filter(!is.na(.data[[col]]) & !is.na(.data$population)) %>%
      dplyr::transmute(code, value = .data[[col]] / population * 1000)
    ref <- v1$offre_territoires[v1$offre_territoires$key == key &
                                  v1$offre_territoires$code %in% recruit$code, ]
    ok <- !is.na(ref$value)
    expect_equal(recruit$value[match(ref$code, recruit$code)][ok], ref$value[ok],
                 tolerance = 1e-12, info = key)
  }
  rec <- ag_ra %>% dplyr::filter(!is.na(.data$stations_service) &
                                   stations_service > 0) %>%
    dplyr::transmute(code, value = nb_bornes / stations_service)
  ref <- v1$offre_territoires[
    v1$offre_territoires$key == "bornes_ev_par_station_service" &
      v1$offre_territoires$code %in% rec$code, ]
  ok <- !is.na(ref$value)
  expect_equal(rec$value[match(ref$code, rec$code)][ok], ref$value[ok],
               tolerance = 1e-12)
})
