# bornes_recharge -----------------------------------------------------------------
# Les bornes de recharge IRVE (issue #140/#953 ; lecteurs déplacés de
# sources_offre_mobilite.R et calculer_bornes_communes déplacé de
# analytics_mobilite.R en #1363 PR1) : lecteur, normaliseur pur, comptage
# communal des stations distinctes et brut `brut_bornes`.

# lire_bornes_recharges ---------------------------------------------------------
# Le lecteur du fichier réel bornes-recharges.csv (l'export ODS, « ; », tout
# en caractères — les codes restent textuels). Non testé dans la boucle.
lire_bornes_recharges <- function(chemin) {
  readr::read_delim(
    chemin, delim = ";",
    col_types = readr::cols(.default = readr::col_character()),
    show_col_types = FALSE, progress = FALSE,
    locale = readr::locale(encoding = "UTF-8")
  )
}

# normaliser_bornes_recharges ---------------------------------------------------
# La normalisation pure des bornes IRVE : le tibble brut vers la table du
# calcul — {code_insee_commune, id_station_itinerance}. Gardes : les colonnes
# requises, et tout code commune NON VIDE au format COG (5 chiffres). Caveat
# SOURCE documenté (le fichier lui-même le dit : « certaines stations sont mal
# géolocalisées ») : ~un quart des lignes ne porte aucun code_insee_commune —
# elles restent dans la table avec un code NA, et le COMPTEUR (le builder
# calculer_bornes_communes) les écarte du comptage communal. Un code vide
# n'est jamais une corruption — c'est la limite déclarée de la source.
normaliser_bornes_recharges <- function(bornes_brut) {
  requis <- c("code_insee_commune", "id_station_itinerance")
  manquantes <- setdiff(requis, names(bornes_brut))
  if (length(manquantes) > 0) {
    stop("Bornes IRVE corrompues — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  if (nrow(bornes_brut) == 0) {
    stop("Bornes IRVE corrompues — le fichier ne porte aucune ligne.",
         call. = FALSE)
  }
  codes <- bornes_brut$code_insee_commune
  codes_presents <- !is.na(codes) & nzchar(codes)
  if (any(!grepl("^[0-9]{5}$", codes[codes_presents]))) {
    stop("Bornes IRVE corrompues — un code_insee_commune hors format COG ",
         "(5 chiffres).", call. = FALSE)
  }
  tibble::tibble(
    code_insee_commune = ifelse(codes_presents, codes, NA_character_),
    id_station_itinerance = bornes_brut$id_station_itinerance
  )
}


# calculer_bornes_communes ------------------------------------------------------
# Les bornes de recharge COMMUNALES : le nombre de STATIONS IRVE distinctes
# (id_station_itinerance) par commune — « bornes » = stations, jamais les
# points de charge (une station porte plusieurs prises). Deux caveats SOURCE
# (documentés dans le manifeste et la Méthodes) appliqués ici : les stations
# sans code commune (les lignes mal géolocalisées du fichier) n'entrent dans
# aucun comptage, et le champ code_insee_commune du fichier consolidé porte
# des valeurs HORS référentiel (des codes postaux comme 22100, des codes
# départementaux comme 22000, « 99999 », des communes hors Bretagne) — seules
# les communes du RÉFÉRENTIEL partagé (base_epci : CODGEO) sont comptées, le
# reste tombe. Une commune sans station n'a pas de ligne ici (le zéro est
# porté par l'agrégation). Trié par commune — déterministe.
calculer_bornes_communes <- function(bornes, base_epci) {
  communes_valides <- sort(unique(as.character(base_epci$CODGEO)))
  bornes %>%
    dplyr::filter(!is.na(code_insee_commune),
                  code_insee_commune %in% communes_valides) %>%
    dplyr::distinct(code_insee_commune, id_station_itinerance) %>%
    dplyr::count(code_insee_commune, name = "nb_bornes") %>%
    dplyr::rename(commune = code_insee_commune) %>%
    dplyr::arrange(commune)
}

# construire_brut_bornes ---------------------------------------------------------
# Le brut v2 des bornes de recharge (issue #1363 PR1) : le fichier IRVE direct
# lu et normalisé en la table contrat {code_insee_commune, id_station_itinerance}
# — identique à l'ancien composant bornes_recharges du brut Mobilité.
construire_brut_bornes <- function(cache = "data/raw",
                                   fichier_bornes_recharges) {
  normaliser_bornes_recharges(lire_bornes_recharges(fichier_bornes_recharges))
}
