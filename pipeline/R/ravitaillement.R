# ravitaillement ------------------------------------------------------------------
# Le bloc ravitaillement (issue #953 ; extrait d'analytics_mobilite.R par
# #1363 PR1) : les ratios mobilité et le calcul du bloc v1 bornes /
# stations-service (la somme des comptes et le poison BPE restent dans le
# chaînon v1 jusqu'à #1363 PR6).

calculer_ratios_mobilite <- function(bornes, fuel, velo, voiture) {
  # fuel is a count table; callers must not pass a table already joined to it.
  x <- bornes %>% dplyr::full_join(fuel, by = "code") %>%
    dplyr::full_join(velo, by = "code") %>% dplyr::full_join(voiture, by = "code") %>%
    dplyr::mutate(
      bornes_ev_par_station_service = dplyr::if_else(!is.na(fuel) & fuel > 0, bornes / fuel, NA_real_),
      rider = dplyr::case_when(is.na(fuel) ~ "Donnée stations-service indisponible",
        fuel > 0 ~ NA_character_, bornes > 0 ~
        "Aucune station-service sur le territoire", TRUE ~ "Aucune borne ni station-service")
      )
    x
}

calculer_fuel_communes <- function(fuel) {
  if (!all(c("commune", "fuel") %in% names(fuel)))
    stop("BPE B316 normalisée : commune et fuel requis.", call. = FALSE)
  fuel %>% dplyr::transmute(code = commune, fuel = fuel)
}


# agreger_ravitaillement_territoires --------------------------------------------
# Le bloc de ravitaillement (issue #953) ISOLÉ de l'agrégation d'offre : le
# compte des bornes IRVE et son taux / 1 000 hab, le compte B316 des
# stations-service et son taux, et leur ratio bornes / station. C'est le seam
# PARTAGÉ entre la génération
# complète du thème Mobilité (agreger_offre_territoires) et la matérialisation
# scalaire ciblée (#989) : les deux chemins exécutent CE code — une seule
# arithmétique, jamais une seconde implémentation à maintenir en parallèle.
#
# Les règles sont celles du bloc historique, inchangées :
#   - `bornes` : la SOMME des stations distinctes par commune, avec le ZÉRO
#     porté par toute commune du référentiel partagé (base_epci) ;
#   - les taux : Σ compte ÷ Σ population × 1 000, RECOMPOSÉS depuis les
#     parties à chaque niveau (jamais une moyenne de taux communaux). La
#     population du dénominateur est celle du hub stationnement vélo ;
#   - BPE absente : NA propagé (jamais un zéro inventé) ; le zéro OBSERVÉ
#     d'une commune sans station reste un fait ;
#   - les communes sans EPCI (les îles) n'agrègent à aucun niveau EPCI.
#
# Une entrée `fuel_communes` NULL (aucune source BPE déclarée) ne produit
# aucune ligne stations-service : `$stations` vaut NULL, jamais un NA inventé.
agreger_ravitaillement_territoires <- function(bornes_communes, velo_communes,
                                                fuel_communes, ref) {
  communes_univers <- sort(unique(as.character(ref$CODGEO)))
  ctx_b <- tibble::tibble(
    commune = communes_univers,
    nb_bornes = 0L
  ) %>%
    dplyr::rows_update(
      bornes_communes %>% dplyr::mutate(nb_bornes = as.integer(nb_bornes)),
      by = "commune"
    ) %>%
    dplyr::rename(value = nb_bornes) %>%
    dplyr::left_join(ref, by = c("commune" = "CODGEO")) %>%
    # la population du dénominateur des taux / 1 000 hab est celle du hub
    # stationnement vélo — le même dénominateur que les densités de parking
    dplyr::left_join(velo_communes[c("commune", "population")],
                     by = "commune")
  bornes <- dplyr::bind_rows(
    ctx_b %>% dplyr::transmute(code = commune, value),
    ctx_b %>% dplyr::filter(!is.na(EPCI)) %>%
      dplyr::group_by(code = EPCI) %>%
      dplyr::summarise(value = sum(value), .groups = "drop"),
    ctx_b %>% dplyr::group_by(code = DEP) %>%
      dplyr::summarise(value = sum(value), .groups = "drop"),
    ctx_b %>% dplyr::summarise(code = "53", value = sum(value),
                               .groups = "drop")
  ) %>%
    dplyr::mutate(key = "bornes_recharge", detail = NA_character_)
  bornes_1000 <- dplyr::bind_rows(
    ctx_b %>% dplyr::transmute(code = commune,
                               value = value / population * 1000),
    ctx_b %>% dplyr::filter(!is.na(EPCI)) %>%
      dplyr::group_by(code = EPCI) %>%
      dplyr::summarise(value = sum(value) / sum(population) * 1000,
                       .groups = "drop"),
    ctx_b %>% dplyr::group_by(code = DEP) %>%
      dplyr::summarise(value = sum(value) / sum(population) * 1000,
                       .groups = "drop"),
    ctx_b %>% dplyr::summarise(
      code = "53",
      value = sum(value) / sum(population) * 1000,
      .groups = "drop")
  ) %>%
    dplyr::mutate(key = "bornes_recharge_1000", detail = NA_character_)

  stations <- NULL
  ratio <- NULL
  if (!is.null(fuel_communes)) {
    ctx_r <- ctx_b %>%
      dplyr::left_join(
        fuel_communes %>% dplyr::rename(fuel_value = fuel),
        by = c("commune" = "code")
      )
    agreger_compte <- function(g) {
      ctx_r %>% dplyr::filter(!is.na(.data[[g]])) %>%
        dplyr::group_by(code = .data[[g]]) %>% dplyr::summarise(
          population = sum(population),
          # A missing BPE observation means unavailable, not zero. A group is
          # unavailable when any of its members is unavailable.
          fuel = if (anyNA(fuel_value)) NA_real_ else sum(fuel_value),
          .groups = "drop")
    }
    stations_ctx <- dplyr::bind_rows(
      ctx_r %>% dplyr::transmute(code = commune, stations = fuel_value,
                                 population = population),
      agreger_compte("EPCI") %>% dplyr::transmute(code, stations = fuel,
                                                  population = population),
      agreger_compte("DEP") %>% dplyr::transmute(code, stations = fuel,
                                                 population = population),
      ctx_r %>% dplyr::summarise(
        code = "53",
        stations = if (anyNA(fuel_value)) NA_real_ else sum(fuel_value),
        population = sum(population))
    )
    stations <- dplyr::bind_rows(
      stations_ctx %>%
        dplyr::transmute(code, key = "stations_service",
                         detail = NA_character_, value = stations),
      stations_ctx %>%
        dplyr::transmute(code, key = "stations_service_1000",
                         detail = NA_character_,
                          value = stations / population * 1000)
    )
    # Same owner rule as the complete offer: divide aggregated counts, never
    # average commune ratios; absent BPE and a zero denominator stay unavailable.
    ratio <- calculer_ratios_mobilite(
      bornes %>% dplyr::transmute(code, bornes = value),
      stations_ctx %>% dplyr::transmute(code, fuel = stations),
      tibble::tibble(code = bornes$code, places_velo = NA_real_),
      tibble::tibble(code = bornes$code, places_voiture = NA_real_)) %>%
      dplyr::transmute(code, key = "bornes_ev_par_station_service",
                       detail = NA_character_,
                       value = bornes_ev_par_station_service, rider)
  }
  list(bornes = bornes, bornes_1000 = bornes_1000, stations = stations,
       ratio = ratio)
}

