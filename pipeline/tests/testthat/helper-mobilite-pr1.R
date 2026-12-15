# helper-mobilite-pr1 -------------------------------------------------------------
# Fixtures partagées des tests de la scission #1363 PR1 (bruts source-family,
# agrégats couche 1 non-AEDAR, égalité avec les sorties v1 encore vivantes).
# Cinq communes dont une île sans EPCI (29083) : couvre commune couverte,
# commune absente d'une source (29002), zéro observé, et île hors EPCI.

pr1_base_epci <- function() {
  tibble::tribble(
    ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
    "22001", "Commune A", "200000001", "EPCI X", "22", "53",
    "22002", "Commune B", "200000001", "EPCI X", "22", "53",
    "29001", "Commune C", "200000002", "EPCI Y", "29", "53",
    "29002", "Commune D", "200000002", "EPCI Y", "29", "53",
    "29083", "Île de Sein", NA_character_, NA_character_, "29", "53"
  )
}

pr1_squelette <- function() {
  squelette_canonique_depuis_base_test(
    pr1_base_epci(), poids = c(1000, 2000, 3000, 4000, 500))
}

pr1_population <- function() {
  tibble::tribble(
    ~code, ~population,
    "22001", 1000, "22002", 2000, "29001", 3000, "29002", 4000,
    "29083", 500,
    "200000001", 3000, "200000002", 7000,
    "22", 3000, "29", 7500, "53", 10500
  ) %>% dplyr::mutate(code = as.character(code),
                      population = as.numeric(population))
}

# --- demande ---------------------------------------------------------------
pr1_voitures <- function() {
  tibble::tribble(
    ~commune, ~menages_total, ~menages_sans_voiture, ~menages_une_voiture,
    ~menages_deux_plus,
    "22001", 100, 10, 70, 20,
    "22002", 300, 60, 150, 90,
    "29001", 200, 80, 80, 40,
    "29083", 50, 10, 20, 20
  )
}

# --- géométries (EPSG:2154) -----------------------------------------------
pr1_limites <- function() {
  carre <- function(x0, y0) {
    sf::st_polygon(list(rbind(
      c(x0, y0), c(x0 + 2000, y0), c(x0 + 2000, y0 + 2000),
      c(x0, y0 + 2000), c(x0, y0))))
  }
  sf::st_sf(
    code_insee = c("22001", "22002", "29001", "29002", "29083"),
    geometry = sf::st_sfc(
      carre(0, 0), carre(2000, 0), carre(0, 2000), carre(2000, 2000),
      carre(4000, 0)),
    crs = 2154
  )
}

pr1_lignes <- function() {
  sf::st_sf(
    osm_id = c("L1", "L2", "L3", "L4"),
    highway = c("residential", "residential", "footway", "service"),
    parking_lane_right = c(NA_character_, NA_character_, NA_character_,
                           "parallel"),
    geometry = sf::st_sfc(
      sf::st_linestring(rbind(c(200, 200), c(1800, 200))),   # 22001
      sf::st_linestring(rbind(c(2200, 200), c(3800, 200))),  # 22002
      sf::st_linestring(rbind(c(200, 2200), c(1800, 2200))), # 29001
      sf::st_linestring(rbind(c(4200, 200), c(5800, 200)))   # 29083 (île)
    ),
    crs = 2154
  )
}

pr1_amenagements <- function() {
  sf::st_sf(
    id_local = c("S1", "S2", "S3", "S4"),
    code_com_d = c("22001", "22002", "29083", "29001"),
    code_com_g = c("22001", "22002", "29083", "29001"),
    ame_d = c("PISTE CYCLABLE", "BANDE CYCLABLE", "VOIE VERTE", "AUCUN"),
    ame_g = c("AUCUN", "AUCUN", "AUCUN", "BANDE CYCLABLE"),
    sens_d = c("BIDIRECTIONNEL", "UNIDIRECTIONNEL", NA, NA),
    sens_g = c("BIDIRECTIONNEL", "UNIDIRECTIONNEL", NA, NA),
    geometry = sf::st_sfc(
      sf::st_linestring(rbind(c(200, 500), c(1800, 500))),   # 1.6 km 22001
      sf::st_linestring(rbind(c(2200, 500), c(3200, 500))),  # 1.0 km 22002
      sf::st_linestring(rbind(c(4200, 500), c(5200, 500))),  # 1.0 km 29083
      sf::st_linestring(rbind(c(500, 2200), c(1500, 2200))), # 1.0 km 29001 (partagé)
      crs = 2154
    ),
    crs = 2154
  )
}

# --- OCS-GE surface routière ------------------------------------------------
pr1_ocsge <- function() {
  carre <- function(x0, y0, cote) {
    sf::st_polygon(list(rbind(
      c(x0, y0), c(x0 + cote, y0), c(x0 + cote, y0 + cote),
      c(x0, y0 + cote), c(x0, y0))))
  }
  sf::st_sf(
    code_us = c("US4.1.1", "US4.1.1", "US1.1.1"),
    aire_m2 = c(400, 900, 100),
    departement = c("22", "29", "29"),
    geometry = sf::st_sfc(
      carre(0, 0, 20), carre(0, 2000, 30), carre(4000, 0, 10)),
    crs = 2154
  )
}

# --- offre TC (stops GTFS + spine) -----------------------------------------
pr1_wgs84 <- function(x, y) {
  ll <- sf::st_coordinates(sf::st_transform(
    sf::st_sfc(sf::st_point(c(x, y)), crs = 2154), 4326))
  c(lon = ll[[1]], lat = ll[[2]])
}

pr1_stops <- function() {
  p1 <- pr1_wgs84(200, 200)
  p2 <- pr1_wgs84(2200, 200)
  p3 <- pr1_wgs84(4200, 200)
  tibble::tibble(
    stop_id = c("ST1", "ST2", "ST3"),
    stop_lat = c(p1[["lat"]], p2[["lat"]], p3[["lat"]]),
    stop_lon = c(p1[["lon"]], p2[["lon"]], p3[["lon"]])
  )
}

pr1_adresses <- function() {
  sf::st_sf(
    address_id = c("A1", "A2", "A3", "A4", "A5"),
    code_commune_insee = c("22001", "22001", "22002", "29001", "29083"),
    geometry = sf::st_sfc(
      sf::st_point(c(200, 200)),    # près ST1
      sf::st_point(c(1500, 1500)),  # loin ST1
      sf::st_point(c(2200, 200)),   # près ST2
      sf::st_point(c(1500, 3500)),  # loin de tout arrêt (zéro)
      sf::st_point(c(4200, 200)),   # près ST3
      crs = 2154)
  )
}

# --- stationnement ----------------------------------------------------------
pr1_parkings <- function() {
  carre <- function(x0, y0) {
    sf::st_polygon(list(rbind(
      c(x0, y0), c(x0 + 100, y0), c(x0 + 100, y0 + 100),
      c(x0, y0 + 100), c(x0, y0))))
  }
  sf::st_sf(
    osm_id = c("P1", "P2"),
    amenity = c("parking", "parking"),
    parking = c("surface", "surface"),
    capacity = c("100", "100"),
    geometry = sf::st_sfc(carre(500, 500), carre(2500, 500)),
    crs = 2154
  )
}

pr1_stationnement_velo <- function() {
  tibble::tribble(
    ~geocode_commune, ~annee, ~places, ~population, ~places_1000,
    "22001", "2024", 10, 900, 11.111,
    "22001", "2025", 30, 1000, 30,
    "22002", "2025", 0, 2000, 0,
    "29001", "2025", 30, 3000, 10,
    "29083", "2025", 5, 500, 10,
    "29002", "2025", 0, 4000, 0
  )
}

# Fixture Q-M9 : le hub porte SA population (dénominateur des taux v1 encore
# vivants), volontairement distincte de la population RP 2023 canonique de
# pr1_population() sur 22001 (900 vs 1 000), 29001 (2 500 vs 3 000) et l'île
# 29083 (600 vs 500). Les comptes de places sont inchangés : seul le
# dénominateur discrimine.
pr1_stationnement_velo_hub_divergent <- function() {
  tibble::tribble(
    ~geocode_commune, ~annee, ~places, ~population,
    "22001", "2024", 10, 800,
    "22001", "2025", 30, 900,
    "22002", "2025", 0, 2000,
    "29001", "2025", 30, 2500,
    "29083", "2025", 5, 600,
    "29002", "2025", 0, 4000
  ) %>%
    dplyr::mutate(places_1000 = places / population * 1000) %>%
    dplyr::select(geocode_commune, annee, places, population, places_1000)
}

# --- ravitaillement ---------------------------------------------------------
pr1_bornes <- function() {
  tibble::tribble(
    ~code_insee_commune, ~id_station_itinerance,
    "22001", "S1",
    "22001", "S1",
    "22001", "S2",
    "29001", "S3",
    "99999", "S4"
  )
}

pr1_stations_service <- function() {
  tibble::tribble(
    ~commune, ~fuel,
    "22001", 2, "22002", 0, "29001", 1, "29002", 0, "29083", 0
  )
}

# --- raccordement (sortie du lecteur canonique, forme calculation) ----------
pr1_raccordement <- function() {
  grille <- seq.int(0L, 360L, by = 5L)
  grille_c <- paste0("t", sprintf("%04d", grille))
  courbe <- function(code, depart, pente) {
    data.frame(
      code = rep(code, length(grille)),
      minute = grille,
      share = pmin(1, pmax(0, depart + pente * grille)),
      stringsAsFactors = FALSE)
  }
  courbes <- dplyr::bind_rows(
    courbe("22001", 0.2, 0.001),
    courbe("29001", 0, 0),
    courbe("29083", 0, 0)
  )
  agregees <- dplyr::bind_rows(
    data.frame(level = "epci", group_code = "200000001", minute = grille,
               share_mean = pmin(1, 0.2 + 0.001 * grille)),
    data.frame(level = "department", group_code = "22", minute = grille,
               share_mean = pmin(1, 0.2 + 0.001 * grille)),
    data.frame(level = "region", group_code = "53", minute = grille,
               share_mean = pmin(1, 0.1 + 0.0005 * grille)),
    data.frame(level = "density_class", group_code = "D1", minute = grille,
               share_mean = rep(0.5, length(grille)))
  )
  scalaires <- data.frame(
    code = c("22001", "29001", "29083"),
    origin_search_completed = c(TRUE, FALSE, FALSE),
    stringsAsFactors = FALSE)
  list(calculation = list(
    commune_curves = courbes,
    commune_scalars = scalaires,
    aggregate_curves = agregees))
}
