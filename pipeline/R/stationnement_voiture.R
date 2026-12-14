# stationnement_voiture ------------------------------------------------------------
# L'estimation des places de stationnement voiture depuis OSM (issue #140 ;
# extraite d'analytics_mobilite.R par #1363 PR1) : calibration des facteurs
# aire/capacité, parkings polygonaux et lignes taguées, agrégation v1
# transitoire.

# Capacity is calibration data, not a production count. Production estimates
# use polygon area divided by a factor derived from parent polygons carrying a
# plausible positive capacity; these defaults cover types without enough
# calibration observations.
FACTEUR_PLACE_VOITURE_M2 <- c(surface = 25, street_side = 11.5, lane = 25)
CAPACITE_CALIBRATION_MIN_OBSERVATIONS <- 5L
CAPACITE_RATIO_PLAUSIBLE_M2_MIN <- 8
CAPACITE_RATIO_PLAUSIBLE_M2_MAX <- 60

valeur_tag_stationnement <- function(x, cle) {
  direct <- if (cle %in% names(x)) as.character(x[[cle]]) else rep(NA_character_, nrow(x))
  other_tags <- if ("other_tags" %in% names(x)) x$other_tags else rep(NA_character_, nrow(x))
  extrait <- extraire_tag_osm(other_tags, cle)
  ifelse(!is.na(direct) & nzchar(direct), direct, extrait)
}

type_stationnement_voiture <- function(parkings) {
  type <- tolower(trimws(valeur_tag_stationnement(parkings, "parking")))
  type[is.na(type) | !nzchar(type)] <- "surface"
  type
}

calibrer_facteurs_stationnement <- function(parkings, aire_m2, type) {
  facteurs <- FACTEUR_PLACE_VOITURE_M2
  capacite <- suppressWarnings(as.numeric(valeur_tag_stationnement(parkings, "capacity")))
  capacite_cars <- suppressWarnings(as.numeric(valeur_tag_stationnement(parkings, "capacity:cars")))
  capacite <- ifelse(!is.na(capacite) & capacite > 0, capacite, capacite_cars)
  ratio <- aire_m2 / capacite
  utilisables <- is.finite(aire_m2) & aire_m2 > 0 & is.finite(capacite) & capacite > 0 &
    is.finite(ratio) & ratio >= CAPACITE_RATIO_PLAUSIBLE_M2_MIN &
    ratio <= CAPACITE_RATIO_PLAUSIBLE_M2_MAX
  for (kind in unique(type[utilisables])) {
    lignes <- utilisables & type == kind
    if (sum(lignes) >= CAPACITE_CALIBRATION_MIN_OBSERVATIONS)
      facteurs[[kind]] <- sum(aire_m2[lignes]) / sum(capacite[lignes])
  }
  facteurs
}

compter_cotes_stationnement <- function(ligne, colonnes) {
  valeurs <- tolower(trimws(as.character(ligne)))
  actifs <- !is.na(valeurs) & nzchar(valeurs) &
    !valeurs %in% c("no", "no_parking", "no_stopping", "separate", "none", "0")
  if (any(actifs & (grepl("both$", colonnes) | valeurs == "both"))) return(2)
  gauche <- any(actifs & grepl("(left|_left)$", colonnes))
  droite <- any(actifs & grepl("(right|_right)$", colonnes))
  as.numeric(gauche) + as.numeric(droite)
}

compter_cotes_stationnement_vecteur <- function(lignes, colonnes) {
  n <- nrow(lignes)
  if (length(colonnes) == 0) return(rep(0, n))

  gauche <- droite <- both <- rep(FALSE, n)
  for (colonne in colonnes) {
    valeurs <- tolower(trimws(as.character(lignes[[colonne]])))
    actifs <- !is.na(valeurs) & nzchar(valeurs) &
      !valeurs %in% c("no", "no_parking", "no_stopping", "separate", "none", "0")
    both <- both | (actifs & (grepl("both$", colonne) | valeurs == "both"))
    gauche <- gauche | (actifs & grepl("(left|_left)$", colonne))
    droite <- droite | (actifs & grepl("(right|_right)$", colonne))
  }

  ifelse(both, 2, as.numeric(gauche) + as.numeric(droite))
}

# Empirical decision recorded by the contract: publish the count ratio
# (places vélo / places voiture), not the discarded area proxy.
RATIO_STATIONNEMENT_VELO_DECISION <- "places_velo_par_places_voiture"
# calculer_stationnement_voiture_communes ---------------------------------------
# Les surfaces OSM sont converties en places estimées avec des facteurs calibrés
# sur les capacités déclarées, sans ajouter ces capacités directement. Les objets
# fermés sont dédupliqués par osm_id (ways/relations compris). Les lignes
# contribuent par leurs côtés parking explicitement tagués, mais leur portion
# couverte par un parking parent est retirée pour éviter le double-compte.
calculer_stationnement_voiture_communes <- function(parkings, lignes, limites) {
  if (!inherits(parkings, "sf") || !inherits(lignes, "sf") || !inherits(limites, "sf"))
    stop("Stationnement voiture : parkings, lignes et limites doivent être sf.", call. = FALSE)
  if (any(!sf::st_geometry_type(parkings) %in% c("POLYGON", "MULTIPOLYGON")))
    stop("Stationnement voiture : seuls les ways fermés et relations sont acceptés.", call. = FALSE)
  if (!"code_insee" %in% names(limites)) stop("Stationnement voiture : limites sans code_insee.", call. = FALSE)
  limites <- sf::st_transform(limites, CRS_OFFRE_MOBILITE) %>% sf::st_make_valid()
  if (!"osm_id" %in% names(parkings)) parkings$osm_id <- seq_len(nrow(parkings))
  parkings <- parkings[!duplicated(parkings$osm_id), ]
  parkings <- sf::st_transform(parkings, sf::st_crs(limites))
  parkings$type_stationnement <- type_stationnement_voiture(parkings)
  parkings$aire_m2 <- as.numeric(sf::st_area(parkings))
  facteurs <- calibrer_facteurs_stationnement(
    parkings, parkings$aire_m2, parkings$type_stationnement
  )
  # Attribute once, at the representative point: a large polygon crossing a
  # commune boundary must not be counted once per intersected commune.
  points <- sf::st_point_on_surface(parkings)
  pol <- sf::st_join(points, limites["code_insee"], left = FALSE)
  places_factor <- facteurs[pol$type_stationnement]
  places_factor[is.na(places_factor)] <- facteurs[["surface"]]
  areas <- tibble::tibble(commune = pol$code_insee,
                          places = pol$aire_m2 / as.numeric(places_factor))
  lignes <- lignes[!is.na(lignes$highway) & nzchar(as.character(lignes$highway)), ]
  lane_cols <- grep("^(parking:lane:(left|right|both)|parking:(left|right|both)|parking_lane_(left|right|both))$",
                    names(lignes), value = TRUE)
  linear <- tibble::tibble(commune = character(), places = numeric())
  if (length(lane_cols) > 0) {
    lane_counts <- compter_cotes_stationnement_vecteur(lignes, lane_cols)
    tagged <- which(lane_counts > 0)
    if (length(tagged) > 0) {
      ln <- sf::st_transform(lignes[tagged, , drop = FALSE], sf::st_crs(limites))
      ln$lane_count <- lane_counts[tagged]
      ln$line_length_m <- as.numeric(sf::st_length(ln))
      if (nrow(parkings) > 0) {
        # Restrict the union to polygons that can actually intersect a tagged
        # line. Unioning the whole Bretagne parking layer is needlessly costly
        # and can make a read-only metric calculation look like a failed run.
        candidates <- unique(unlist(sf::st_intersects(ln, parkings)))
        if (length(candidates) > 0) {
          parking_union <- sf::st_union(
            sf::st_make_valid(sf::st_geometry(parkings)[candidates])
          )
          ln$line_id <- seq_len(nrow(ln))
          # line_id is constant for each source line by construction; sf's
          # generic attribute warning is therefore expected for this split.
          overlaps <- suppressWarnings(
            sf::st_intersection(ln["line_id"], parking_union)
          )
          overlap_lengths <- sf::st_drop_geometry(overlaps) %>%
            dplyr::mutate(overlap_m = as.numeric(sf::st_length(overlaps))) %>%
            dplyr::group_by(line_id) %>%
            dplyr::summarise(overlap_m = sum(overlap_m), .groups = "drop")
          ln <- ln %>%
            dplyr::left_join(overlap_lengths, by = "line_id") %>%
            dplyr::mutate(
              line_length_m = pmax(line_length_m - dplyr::coalesce(overlap_m, 0), 0)
            )
        }
      }
      ln <- ln[ln$line_length_m > 0, , drop = FALSE]
      if (nrow(ln) > 0) {
        line_points <- sf::st_sf(
          lane_count = ln$lane_count,
          line_length_m = ln$line_length_m,
          geometry = sf::st_centroid(sf::st_geometry(ln)),
          crs = sf::st_crs(limites)
        )
        line_points <- sf::st_join(line_points, limites["code_insee"], left = FALSE)
        linear <- tibble::tibble(
          commune = line_points$code_insee,
          places = line_points$line_length_m * (line_points$lane_count * 2.3) / 11.5
        )
      }
    }
  }
  dplyr::bind_rows(areas, linear) %>% dplyr::group_by(commune) %>%
    dplyr::summarise(places_voiture = sum(places), .groups = "drop") %>%
    dplyr::arrange(commune)
}

agreger_stationnement_voiture_territoires <- function(voiture_communes,
                                                       velo_communes, base_epci) {
  ref <- base_epci[c("CODGEO", "EPCI", "DEP")]
  ctx <- tibble::tibble(commune = sort(unique(as.character(ref$CODGEO)))) %>%
    dplyr::left_join(voiture_communes, by = "commune") %>%
    dplyr::mutate(places_voiture = dplyr::coalesce(places_voiture, 0)) %>%
    dplyr::left_join(velo_communes[c("commune", "population")], by = "commune") %>%
    dplyr::left_join(ref, by = c("commune" = "CODGEO"))
  calc <- function(g) {
    x <- ctx
    dplyr::bind_rows(
      x %>% dplyr::transmute(code = commune, places = places_voiture,
                              population = population),
      x %>% dplyr::filter(!is.na(EPCI)) %>% dplyr::group_by(code = EPCI) %>%
        dplyr::summarise(places = sum(places_voiture), population = sum(population), .groups = "drop"),
      x %>% dplyr::group_by(code = DEP) %>% dplyr::summarise(places = sum(places_voiture), population = sum(population), .groups = "drop"),
      x %>% dplyr::summarise(code = "53", places = sum(places_voiture), population = sum(population))
    )
  }
  # Decision recorded in the contract: compare counts, not area proxies.  The
  # ratio below is the only candidate published (the rejected area candidate
  # must not survive as an unowned computation).
  out <- calc("EPCI") %>% dplyr::mutate(value = places / population * 1000,
                                        key = "places_stationnement_voiture_1000") %>%
    dplyr::select(code, key, value)
  # The readable ratio is places vélo / places voiture.  Aggregate its two
  # counts before dividing; never average commune ratios.
  ratio_ctx <- tibble::tibble(commune = sort(unique(as.character(ref$CODGEO)))) %>%
    dplyr::left_join(velo_communes %>% dplyr::select(commune, places_velo = places), by = "commune") %>%
    dplyr::left_join(voiture_communes %>% dplyr::select(commune, places_voiture), by = "commune") %>%
    dplyr::mutate(places_voiture = dplyr::coalesce(places_voiture, 0)) %>%
    dplyr::left_join(ref, by = c("commune" = "CODGEO"))
  ratio_agg <- function(group = NULL) {
    x <- ratio_ctx
    if (!is.null(group)) x <- x %>% dplyr::filter(!is.na(.data[[group]]))
    if (is.null(group)) {
      x %>% dplyr::summarise(code = "53", pv = sum(places_velo), pc = sum(places_voiture))
    } else {
      x %>% dplyr::group_by(code = .data[[group]]) %>%
        dplyr::summarise(pv = sum(places_velo), pc = sum(places_voiture), .groups = "drop")
    }
  }
  ratio <- dplyr::bind_rows(
    ratio_ctx %>% dplyr::transmute(code = commune, pv = places_velo, pc = places_voiture),
    ratio_agg("EPCI"), ratio_agg("DEP"), ratio_agg()
  ) %>% dplyr::transmute(code, key = "stationnement_velo_par_voiture",
                         detail = NA_character_, value = dplyr::if_else(pc > 0, pv / pc, NA_real_))
  dplyr::bind_rows(out, ratio)
}

