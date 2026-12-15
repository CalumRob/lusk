# stationnement_velo ---------------------------------------------------------------
# Le hub Ecolab de stationnement vélo (issue #140 ; lecteurs déplacés de
# sources_offre_mobilite.R et calculer_stationnement_velo_communes déplacé de
# analytics_mobilite.R en #1363 PR1) : lecteur, normaliseur pur (commune ×
# millésime), sélection du millésime le plus récent et brut `brut_stationnement`.

# lire_stationnement_velo -------------------------------------------------------
# Le lecteur du fichier réel du hub Ecolab (stationnement-velo-commune.csv,
# délimiteur « , »). Les colonnes numériques (numerateur, denominateur,
# valeur) sont lues numériques, la date de mesure en caractères (l'année est
# extraite par le normaliseur). Non testé dans la boucle.
lire_stationnement_velo <- function(chemin) {
  readr::read_delim(
    chemin, delim = ",",
    col_types = readr::cols(
      date_mesure = readr::col_character(),
      geocode_commune = readr::col_character(),
      libelle_commune = readr::col_character(),
      type_accroche = readr::col_character(),
      numerateur = readr::col_double(),
      denominateur = readr::col_double(),
      valeur = readr::col_double()
    ),
    show_col_types = FALSE, progress = FALSE,
    locale = readr::locale(encoding = "UTF-8")
  )
}

# TYPES_ACCRoche_STATIONNEMENT_VELO ---------------------------------------------
# Les quatre types d'accroche du hub Ecolab (l'axe du fichier) : une ligne par
# (commune × millésime × type). La somme sur les quatre types = le nombre
# total de places de la commune (le calcul du hub, vérifié contre son fichier
# région : « summable: false » ne porte que sur les TAUX, jamais sur les
# places). Un type inconnu est une évolution de la source — le normaliseur
# s'arrête (le contrat du hub a changé, à re-vérifier).
TYPES_ACCRCHE_STATIONNEMENT_VELO <- c("roue", "cadre", "cadre et roue",
                                      "sans accroche")

# normaliser_stationnement_velo -------------------------------------------------
# La normalisation pure du hub stationnement vélo : le tibble brut (une ligne
# par commune × millésime × type d'accroche) vers la table du calcul — une
# ligne par (commune × millésime) : {geocode_commune, annee, places (la somme
# des numerateur sur les quatre types), population (le dénominateur, un seul
# par commune × millésime — vérifié : un dénominateur divergent par commune ×
# millésime est une corruption). L'indicateur est PRIS TEL QUEL du hub
# (décision 2026-08-04) : la recomposition (somme des places ÷ population ×
# 1 000) est EXACTEMENT le calcul du hub — vérifié contre son fichier région
# (Bretagne 2025 : 18,499 places/1 000 hab, identique à la recomposition
# communale). La couverture bretonne est vérifiée ICI : les lignes hors
# départements 22/29/35/56 tombent (le fichier est France entière).
normaliser_stationnement_velo <- function(velo_brut) {
  requis <- c("geocode_commune", "date_mesure", "type_accroche",
              "numerateur", "denominateur")
  manquantes <- setdiff(requis, names(velo_brut))
  if (length(manquantes) > 0) {
    stop("Stationnement vélo corrompu — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  if (nrow(velo_brut) == 0) {
    stop("Stationnement vélo corrompu — le fichier ne porte aucune ligne.",
         call. = FALSE)
  }
  if (!all(velo_brut$type_accroche %in% TYPES_ACCRCHE_STATIONNEMENT_VELO)) {
    stop("Stationnement vélo corrompu — un type d'accroche inconnu du contrat ",
         "du hub (roue / cadre / cadre et roue / sans accroche).",
         call. = FALSE)
  }
  annee <- substr(velo_brut$date_mesure, 1, 4)
  if (any(!grepl("^[0-9]{4}$", annee))) {
    stop("Stationnement vélo corrompu — une date_mesure hors format ISO.",
         call. = FALSE)
  }

  # la garde Bretagne (le fichier est France entière) — les lignes bretonnes
  # seules. La garde du format COG s'applique au sous-ensemble breton : le
  # fichier complet porte des codes hors COG numérique (la Corse 2Axxx, les
  # DOM) qui sont hors sujet, jamais une corruption.
  breton <- velo_brut[substr(velo_brut$geocode_commune, 1, 2) %in%
                        DEPT_BRETAGNE, ]
  if (nrow(breton) == 0) {
    stop("Stationnement vélo corrompu — aucune ligne bretonne (22/29/35/56).",
         call. = FALSE)
  }
  if (any(!grepl("^[0-9]{5}$", breton$geocode_commune))) {
    stop("Stationnement vélo corrompu — un geocode_commune breton hors format ",
         "COG (5 chiffres).", call. = FALSE)
  }

  # une ligne par (commune × millésime) : la somme des places sur les types
  # d'accroche, UN dénominateur par groupe (un dénominateur divergent = une
  # corruption — la population d'une commune × millésime est une seule valeur)
  agrege <- breton %>%
    dplyr::mutate(annee = substr(date_mesure, 1, 4)) %>%
    dplyr::group_by(geocode_commune, annee) %>%
    dplyr::summarise(
      places = sum(numerateur),
      population = dplyr::first(denominateur),
      n_types = dplyr::n(),
      n_denominateurs = length(unique(denominateur)),
      .groups = "drop"
    )
  if (any(agrege$n_types != length(TYPES_ACCRCHE_STATIONNEMENT_VELO))) {
    stop("Stationnement vélo corrompu — un (commune × millésime) ne porte pas ",
         "les quatre types d'accroche du contrat du hub.", call. = FALSE)
  }
  if (any(agrege$n_denominateurs > 1)) {
    stop("Stationnement vélo corrompu — des dénominateurs divergents pour un ",
         "même (commune × millésime).", call. = FALSE)
  }
  agrege %>%
    dplyr::mutate(
      places_1000 = places / population * 1000
    ) %>%
    dplyr::select(geocode_commune, annee, places, population, places_1000) %>%
    dplyr::arrange(geocode_commune, annee)
}


# calculer_stationnement_velo_communes ------------------------------------------
# Le stationnement vélo COMMUNAL : les places / 1 000 hab du hub Ecolab, PRIS
# TEL QUEL (décision 2026-08-04) — la valeur du millésime le PLUS RÉCENT par
# commune (le hub est annuel, 2022-2025 ; la table normalisée porte une ligne
# par commune × millésime avec les places, la population et le taux). La
# table porte places + population en plus du taux : l'agrégation des niveaux
# recompose Σ places ÷ Σ population × 1 000 (jamais la moyenne des taux).
# Trié par commune — déterministe.
calculer_stationnement_velo_communes <- function(velo) {
  velo %>%
    dplyr::group_by(geocode_commune) %>%
    dplyr::slice_max(annee, with_ties = FALSE) %>%
    dplyr::ungroup() %>%
    dplyr::rename(commune = geocode_commune) %>%
    dplyr::select(commune, annee, places, population, places_1000) %>%
    dplyr::arrange(commune)
}

# construire_brut_stationnement ------------------------------------------------
# Le brut v2 du hub stationnement vélo (issue #1363 PR1) : le fichier direct
# lu et normalisé en une ligne par (commune × millésime) — identique à l'ancien
# composant stationnement_velo du brut Mobilité (la sélection du dernier
# millésime est l'affaire de l'agrégat).
construire_brut_stationnement <- function(cache = "data/raw",
                                          fichier_stationnement_velo) {
  normaliser_stationnement_velo(
    lire_stationnement_velo(fichier_stationnement_velo))
}
