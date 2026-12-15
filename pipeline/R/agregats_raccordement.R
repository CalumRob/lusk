# agregats_raccordement ----------------------------------------------------------
# Agrégat couche 1 v2 du raccordement national (issue #1363 PR1) : les 73
# points de courbe par territoire du squelette canonique (courbes communales
# `commune_curves` et courbes agrégées epci/département/région
# `aggregate_curves`, le niveau density_class n'est pas un niveau de cible et
# est écarté) au format large `share_t0000`…`share_t0360`, plus la marque
# `zero_structurel` (communes sans origine éligible routée, lock-only). Le
# brut `brut_raccordement` est la sortie du lecteur canonique de l'artefact
# épinglé (§2.5) ; aucune valeur n'est recalculée ici.

# construire_brut_raccordement --------------------------------------------------
# Le brut du raccordement (issue #1363 PR1, §2.5) : reçoit la cible du trait
# `raccordement_raccordement` (chemin de l'épingle rendu par le graphe) et rend
# la sortie du lecteur canonique `lire_artefact_raccordement_national`. Hors
# graphe (défaut NULL), résout l'épingle du paquet par le même résolveur.
construire_brut_raccordement <- function(cache = "data/raw",
                                         raccordement_raccordement = NULL) {
  chemin <- if (is.null(raccordement_raccordement)) {
    chemin_artefact_raccordement_national()
  } else {
    raccordement_raccordement
  }
  lire_artefact_raccordement_national(chemin_enveloppe = chemin)
}

# vintages_raccordement ---------------------------------------------------------
# La table des vintages du raccordement v2 (issue #1363 PR1) : les deux lignes
# épinglées du modèle national (population RP 2023 et matrice GTFS nationale
# figée) — la ligne historique mairie `matrice_temps_mairies` meurt avec la
# chaîne mairie (Q-M11, retrait au slice suivant). Les sources d'attestation
# restent sncf_voyageurs et dila_bdl (déclarées au registre).
vintages_raccordement <- function(cache = "data/raw") {
  VINTAGES_RACCORDEMENT %>%
    dplyr::filter(id != "matrice_temps_mairies")
}

# construire_agregats_raccordement ----------------------------------------------
# Une ligne par territoire du squelette canonique fourni + les 73 colonnes
# `share_t<minute>` + `zero_structurel` (communes évaluées : TRUE ssi zéro
# structurel du modèle, NA hors commune). Une commune absente des courbes
# évaluées garde ses 73 parts NA.
construire_agregats_raccordement <- function(brut_raccordement, squelette) {
  manquer <- function(detail) {
    stop("construire_agregats_raccordement — ", detail, ".", call. = FALSE)
  }
  if (!is.list(brut_raccordement) || is.null(brut_raccordement$calculation)) {
    manquer("le brut doit exposer calculation")
  }
  calcul <- brut_raccordement$calculation
  grille <- grille_raccordement_national()
  colonnes <- paste0("share_", grille)
  large <- function(courbes, code_col, valeur_col, nom_colonne) {
    if (!is.data.frame(courbes) ||
        !all(c(code_col, "minute", valeur_col) %in% names(courbes))) {
      manquer(paste0("courbes incomplètes : ", code_col, ", minute, ",
                     valeur_col, " attendus"))
    }
    if (anyDuplicated(courbes[c(code_col, "minute")])) {
      manquer(paste0("couple (", code_col, ", minute) dupliqué"))
    }
    tab <- courbes %>%
      dplyr::transmute(code = as.character(.data[[code_col]]),
                       colonne = .data[[nom_colonne]],
                       valeur = as.numeric(.data[[valeur_col]])) %>%
      tidyr::pivot_wider(id_cols = code, names_from = colonne,
                         values_from = valeur)
    for (col in setdiff(colonnes, names(tab))) tab[[col]] <- NA_real_
    tab %>% dplyr::select(dplyr::all_of(c("code", colonnes)))
  }
  courbes_communes <- calcul$commune_curves
  if (is.null(courbes_communes)) manquer("commune_curves absent")
  courbes_communes <- courbes_communes %>%
    dplyr::mutate(.colonne = paste0("share_t", sprintf("%04d", as.integer(minute))))
  communes <- large(courbes_communes, "code", "share", ".colonne")
  courbes_agregees <- calcul$aggregate_curves
  if (is.null(courbes_agregees)) manquer("aggregate_curves absent")
  niveaux <- c(epci = "epci", department = "departement", region = "region")
  courbes_agregees <- courbes_agregees[
    as.character(courbes_agregees$level) %in% names(niveaux), , drop = FALSE]
  if (nrow(courbes_agregees) > 0L) {
    courbes_agregees <- courbes_agregees %>%
      dplyr::mutate(.colonne = paste0("share_t", sprintf("%04d", as.integer(minute))))
    agregees <- large(courbes_agregees, "group_code", "share_mean", ".colonne")
    mesures <- dplyr::bind_rows(communes, agregees)
  } else {
    mesures <- communes
  }
  table <- dplyr::left_join(squelette, mesures, by = "code")
  scalaires <- calcul$commune_scalars
  if (!is.data.frame(scalaires) ||
      !all(c("code", "origin_search_completed") %in% names(scalaires))) {
    manquer("commune_scalars incomplet (code, origin_search_completed)")
  }
  zero <- scalaires %>%
    dplyr::transmute(code = as.character(code),
                     zero_structurel = !as.logical(origin_search_completed))
  dplyr::left_join(table, zero, by = "code")
}
