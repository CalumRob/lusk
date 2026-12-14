# offre_tc ------------------------------------------------------------------------
# Le sous-bloc « Offre TC » (issue #140 ; scindé par contenu en #1363 PR1) :
# les lecteurs/normaliseurs PURS des arrêts GTFS Korrigo et du spine d'adresses
# résidentielles AEDAR, le calcul communal des adresses à moins de 500 m d'un
# arrêt, le brut `brut_offre_tc` (liste stops + spine) et l'agrégat v2.
# Les lecteurs bornes et hub vélo vivent dans bornes_recharge.R et
# stationnement_velo.R ; construire_sources_offre_mobilite reste transitoire
# jusqu'au basculement du chaînon v1.

# lire_stops_gtfs ---------------------------------------------------------------
# Le lecteur de la base GTFS Korrigo : le stops.txt EXTRAIT de la cible
# `fichier_korrigo_extrait` (le fichier qui porte les ARRÊTS de la fédération
# — 27 297 arrêts, dont 2 919 du réseau STAR de Rennes ; #1450 PR2 : aucun
# dézipage ici, le chemin extrait parvient en argument). Non testé dans la
# boucle (comme les lecteurs de cache).
lire_stops_gtfs <- function(chemin_extrait) {
  readr::read_csv(chemin_extrait, show_col_types = FALSE, progress = FALSE)
}

# normaliser_stops_gtfs ---------------------------------------------------------
# La normalisation pure des arrêts GTFS : le tibble brut (une ligne par arrêt
# de stops.txt — stop_id, stop_lat, stop_lon…) vers la table du calcul —
# {stop_id, stop_lat, stop_lon} numériques. Gardes : les colonnes requises
# (stop_id, stop_lat, stop_lon), des coordonnées présentes et convertibles
# (une valeur qui refuse la conversion est une corruption, jamais une NA
# silencieuse), l'unicité des stop_id (un doublon est une corruption) et un
# fichier non vide. Le reste du fichier (stop_code, stop_name…) ne sert pas au
# calcul — il tombe. Trié par stop_id — déterministe.
normaliser_stops_gtfs <- function(stops_brut) {
  requis <- c("stop_id", "stop_lat", "stop_lon")
  manquantes <- setdiff(requis, names(stops_brut))
  if (length(manquantes) > 0) {
    stop("Arrêts Mobilité corrompus — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  if (nrow(stops_brut) == 0) {
    stop("Arrêts Mobilité corrompus — le fichier ne porte aucune ligne.",
         call. = FALSE)
  }
  if (anyDuplicated(stops_brut$stop_id)) {
    stop("Arrêts Mobilité corrompus — des stop_id dupliqués.", call. = FALSE)
  }

  lat <- suppressWarnings(as.numeric(stops_brut$stop_lat))
  lon <- suppressWarnings(as.numeric(stops_brut$stop_lon))
  if (any(is.na(lat)) || any(is.na(lon))) {
    stop("Arrêts Mobilité corrompus — une stop_lat/stop_lon non numérique.",
         call. = FALSE)
  }

  tibble::tibble(
    stop_id = stops_brut$stop_id,
    stop_lat = lat,
    stop_lon = lon
  ) %>%
    dplyr::arrange(stop_id)
}

# lire_adresses_residentielles ---------------------------------------------------
# Le lecteur de la population d'adresses résidentielles (le spine AEDAR :
# address_id, code_insee, lon, lat). C'est la population qui remplace la couche
# bâtiments dans le calcul Offre TC (décision propriétaire 2026-11-18) : chaque
# adresse est un point, et le code commune est son appartenance administrative.
# Non testé dans la boucle (comme les autres lecteurs de cache).
lire_adresses_residentielles <- function(chemin) {
  if (!file.exists(chemin)) {
    stop("Population d'adresses résidentielles absente du cache (", chemin,
         ") — le spine AEDAR enregistré est requis par Offre TC.",
         call. = FALSE)
  }
  verifier_pin_aedar_adresses(chemin)
  as.data.frame(nanoparquet::read_parquet(chemin))[
    c("address_id", "code_insee", "lon", "lat")
  ]
}

# normaliser_adresses_residentielles ---------------------------------------------
# La normalisation PURE du spine d'adresses vers la table du calcul : un sf
# POINT en EPSG:2154 (le spine porte lon/lat WGS84, reprojetés) avec
# code_commune_insee en caractères. La projection native du spine est 4326, à la
# différence de la couche BDNB (déjà en 2154). Gardes : colonnes requises,
# fichier non vide, identité unique, code commune au format COG (5 chiffres),
# coordonnées présentes et finies. Trié par code puis identité — déterministe.
normaliser_adresses_residentielles <- function(brut) {
  requis <- c("address_id", "code_insee", "lon", "lat")
  manquantes <- setdiff(requis, names(brut))
  if (length(manquantes) > 0) {
    stop("Population d'adresses corrompue — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  if (nrow(brut) == 0) {
    stop("Population d'adresses corrompue — le fichier ne porte aucune ligne.",
         call. = FALSE)
  }
  if (any(is.na(brut$address_id) | !nzchar(brut$address_id))) {
    stop("Population d'adresses corrompue — un address_id vide.", call. = FALSE)
  }
  if (anyDuplicated(brut$address_id)) {
    stop("Population d'adresses corrompue — des address_id dupliqués.",
         call. = FALSE)
  }
  code <- as.character(brut$code_insee)
  if (any(is.na(code) | !grepl("^[0-9]{5}$", code))) {
    stop("Population d'adresses corrompue — un code_insee hors format COG ",
         "(5 chiffres).", call. = FALSE)
  }
  lon <- as.numeric(brut$lon)
  lat <- as.numeric(brut$lat)
  if (any(!is.finite(lon)) || any(!is.finite(lat))) {
    stop("Population d'adresses corrompue — une coordonnée absente ou non finie.",
         call. = FALSE)
  }
  table <- data.frame(
    address_id = brut$address_id,
    code_commune_insee = code,
    lon = lon,
    lat = lat,
    stringsAsFactors = FALSE
  )
  sf::st_as_sf(table, coords = c("lon", "lat"), crs = 4326) %>%
    sf::st_transform(CRS_OFFRE_MOBILITE) %>%
    dplyr::arrange(code_commune_insee, address_id)
}


# DISTANCE_ARRET_M / CRS_OFFRE_MOBILITE ----------------------------------------
# La DÉCISION DE BUILD verrouillée de l'offre TC (l'item 🔶 du contrat,
# docs/themes/mobilite.md §Open items, documentée dans le manifeste et la
# Méthodes) : la distance « près d'un arrêt » = 500 m à vol d'oiseau
# (straight-line) — le rayon classique « 10 minutes à pied » de l'offre TC (la
# famille du PTAL britannique, du « stop coverage »). La part est la VRAIE
# fraction des adresses résidentielles de la commune à moins de cette distance
# d'un arrêt GTFS (le proxy de superficie communale a été rejeté). Le rayon est
# UNE constante verrouillée, testée. La projection du calcul spatial :
# EPSG:2154 (Lambert-93) — la projection nationale française, adaptée à la
# Bretagne entière, les distances en mètres (le buffer de 500 m y est un vrai
# 500 m). Les arrêts sont en WGS84 (EPSG:4326) et reprojetés au calcul ; le
# spine d'adresses est reprojeté de WGS84 vers 2154 par le normaliseur.
DISTANCE_ARRET_M <- 500
CRS_OFFRE_MOBILITE <- 2154

# calculer_part_proches_arret_communes -----------------------------------------
# L'offre TC COMMUNALE — la VRAIE part des adresses résidentielles près d'un
# arrêt (décision 2026-11-18, issue #1048) : pour chaque commune, la fraction
# de SES adresses (le spine AEDAR : un point par adresse, reprojeté EPSG:2154,
# portant code_commune_insee) à moins de `distance` mètres à vol d'oiseau d'un
# arrêt GTFS (stops.txt Korrigo, WGS84). La mécanique spatiale (sf) : les arrêts
# sont reprojetés en Lambert-93 (CRS_OFFRE_MOBILITE, les distances en mètres),
# tamponnés à `distance`, et les adresses sont intersectées avec les tampons —
# l'INDEX SPATIAL de GEOS (st_intersects), jamais une matrice de distances
# complète (le principe du manifeste). Chaque adresse est « proche » si son
# point tombe dans au moins un tampon ; la part communale est
# n_proches ÷ n_adresses. La géométrie sphérique (s2) est désactivée pour le
# calcul planaire et restaurée après (on.exit) — le calcul ne laisse aucune
# trace d'état global. Sortie : {commune, n_adresses, n_proches, part_proche},
# triée par commune — déterministe (GEOS, même entrée → même sortie).
# Seules les communes à adresses figurent (une commune sans adresse du spine
# n'a pas de part, un fait de la source).
calculer_part_proches_arret_communes <- function(stops, adresses,
                                                 distance = DISTANCE_ARRET_M) {
  if (!all(c("stop_lat", "stop_lon") %in% names(stops))) {
    stop("calculer_part_proches_arret_communes : le tableau des arrêts doit ",
         "porter stop_lat et stop_lon.", call. = FALSE)
  }
  if (!inherits(adresses, "sf") || !"code_commune_insee" %in% names(adresses)) {
    stop("calculer_part_proches_arret_communes : la couche d'adresses doit être ",
         "un sf portant code_commune_insee.", call. = FALSE)
  }

  ancien_s2 <- sf::sf_use_s2(FALSE)
  on.exit(sf::sf_use_s2(ancien_s2), add = TRUE)

  points_arrets <- sf::st_sfc(
    lapply(seq_len(nrow(stops)), function(i) {
      sf::st_point(c(stops$stop_lon[i], stops$stop_lat[i]))
    }),
    crs = 4326
  )
  arrets_proj <- sf::st_transform(points_arrets, CRS_OFFRE_MOBILITE)
  tampons <- sf::st_buffer(arrets_proj, distance)

  proches <- lengths(sf::st_intersects(adresses, tampons)) > 0
  adresses$proche <- proches

  sf::st_drop_geometry(adresses) %>%
    dplyr::group_by(commune = code_commune_insee) %>%
    dplyr::summarise(
      n_adresses = dplyr::n(),
      n_proches = sum(proche),
      .groups = "drop"
    ) %>%
    dplyr::mutate(part_proche = n_proches / n_adresses) %>%
    dplyr::arrange(commune)
}


# construire_sources_offre_mobilite ----------------------------------------------
# L'acte « trouver la donnée » des sources du sous-bloc : chaque source est
# lue dans le cache (le nom de fichier du manifeste par id — jamais un chemin
# codé en dur) puis normalisée. Retourne la liste nommée (la forme que
# construire_donnees_mobilite assemble) : les arrêts GTFS
# (korrigo), le spine d'adresses (adresses_residentielles), les bornes IRVE
# (bornes_recharges) et le hub vélo (stationnement_velo).
construire_sources_offre_mobilite <- function(
    cache = "data/raw",
    fichier_korrigo_extrait = file.path(
      dossier_extrait_cache(cache), "stops.txt")) {
  fichier <- function(id) {
    sources_pour(id)$fichier[[1L]]
  }
  adresses <- normaliser_adresses_residentielles(
    lire_adresses_residentielles(file.path(cache, AEDAR_ADDRESS_ORIGIN_FILE))
  )
  list(
    korrigo = normaliser_stops_gtfs(
      lire_stops_gtfs(fichier_korrigo_extrait)
    ),
    adresses_residentielles = adresses,
    bornes_recharges = normaliser_bornes_recharges(
      lire_bornes_recharges(file.path(cache, fichier("bornes-recharges")))
    ),
    stationnement_velo = normaliser_stationnement_velo(
      lire_stationnement_velo(file.path(cache, fichier("stationnement-velo")))
    )
  )
}

# construire_brut_offre_tc ------------------------------------------------------
# Le brut v2 de l'offre TC (issue #1363 PR1) : les arrêts GTFS lus dans
# l'extraction `fichier_korrigo_extrait` et le spine d'adresses résidentielles
# AEDAR lu dans sa source enregistrée `aedar_adresses` (cible `fichier_aedar_adresses`,
# jamais l'override d'environnement dans le chemin du graphe). Retourne la liste
# des deux tables normalisées — les deux composants de l'ancien brut Mobilité.
construire_brut_offre_tc <- function(
    cache = "data/raw",
    fichier_korrigo_extrait = file.path(
      dossier_extrait_cache(cache), "stops.txt")) {
  list(
    korrigo = normaliser_stops_gtfs(lire_stops_gtfs(fichier_korrigo_extrait)),
    adresses_residentielles = normaliser_adresses_residentielles(
      lire_adresses_residentielles(
        file.path(cache, sources_pour("aedar_adresses")$fichier[[1L]])))
  )
}
