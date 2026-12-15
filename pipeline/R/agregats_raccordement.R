# agregats_raccordement ----------------------------------------------------------
# Agrégat couche 1 v2 du raccordement national (issue #1363 PR1) : les 73
# points de courbe par territoire du squelette canonique (courbes communales
# `commune_curves` et courbes agrégées epci/département/région
# `aggregate_curves`, le niveau density_class n'est pas un niveau de cible et
# est écarté) au format large `share_t0000`…`share_t0360`, plus la marque
# `zero_structurel` (communes sans origine éligible routée, lock-only). Le
# brut `brut_raccordement` est la sortie du lecteur canonique de l'artefact
# épinglé (§2.5) ; aucune valeur n'est recalculée ici.

# VINTAGES_RACCORDEMENT -----------------------------------------------------------
# Les DEUX faits de vintage CONSTRUITS du raccordement national (#486, #728) :
# la matrice GTFS nationale figée et la population RP 2023 épinglées sous
# inst/extdata ne sont PAS des sources téléchargées — elles n'ont pas de ligne
# de manifeste — mais ce sont des données VERSIONNÉES (la recette figée et les
# empreintes sha256 de artefact_raccordement_national.R / calcul_raccordement.R).
# La ligne historique mairie `matrice_temps_mairies` est morte avec sa chaîne
# (Q-M11, #1363 PR5). Les sources d'attestation restent sncf_voyageurs et
# dila_bdl (déclarées au registre).
VINTAGES_RACCORDEMENT <- tibble::tribble(
  ~id, ~source, ~version, ~licence, ~date_reference, ~date_publication,
  "population_raccordement",
  paste0("INSEE — Recensement de la population 2023 : la population totale ",
         "des 1 202 communes bretonnes COG 2025 (le dénominateur W = ",
         "3 449 370), transcription épinglée du run de recherche vérifié ",
         "(calcul_raccordement.R, issue #486)"),
  "2023", "lov2", "2023-01-01", "2026-08-26",
  "raccordement_gtfs_national",
  paste0("Lusk — matrice nationale GTFS de raccordement, trajets planifiés ",
    "aller simples par arrêts communaux (Korrigo v80630 + SNCF national ",
    "acquis le 2026-10-10 ; mesure le 2026-10-21)"),
  "2026-10-21", "odbl", "2026-10-10", "2026-10-10"
)

RACCORDEMENT_NATIONAL_PIN_IDS <- c(
  "raccordement_national_envelope", "raccordement_national_matrix",
  "population_raccordement")
# Fonction à l'appel (revue #1439, règle d'ordre de chargement) : les trois
# empreintes épinglées vivent dans artefact_raccordement_national.R.
raccordement_national_pin_sha256 <- function() {
  c(
    raccordement_national_envelope = RACCORDEMENT_NATIONAL_ENVELOPPE_SHA256,
    raccordement_national_matrix = MATRICE_RACCORDEMENT_NATIONAL_SHA256,
    population_raccordement = POPULATION_RACCORDEMENT_SHA256)
}

# The national curve is derived from these three byte-pinned package inputs.
# Going forward their observed hashes travel in source-digests.json; a pre-existing
# kept sortie requires the explicit operator attestation accepted by the owner.
declaration_source_derivee_raccordement <- function() list(
  source_id = "raccordement_gtfs_national", kind = "package",
  inputs = RACCORDEMENT_NATIONAL_PIN_IDS,
  expected_sha256 = raccordement_national_pin_sha256())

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
  VINTAGES_RACCORDEMENT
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
