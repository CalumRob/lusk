# Cellules d'un Artefact de ressource (ADR-0050, #1216, #1262) -----------------
# La conversion forme -> Blocs de Cellules a lieu ICI, à la construction de
# l'Artefact de ressource, et NULLE PART ailleurs (ADR-0050 décision 11). Le
# convertisseur est TEMPORAIRE : il disparaît quand les producteurs émettent des
# Cellules directement (ADR-0049 étape 3). `plan`, `apply`, l'adoption, le lignage,
# la découverte et le lecteur d'API sont génériques : ils ne connaissent que le
# magasin de Blocs, jamais une forme.
#
# Le convertisseur scalaire réutilise `projeter_artefact_scalaire()`, le SEUL
# constructeur de lignes de la forme scalaire : les faits des deux magasins ne
# peuvent donc pas diverger par construction.
#
# Un Bloc de Cellules (ADR-0050 amendement 2026-12-02) est le paquet des Cellules
# d'une cible qui ne diffèrent que le long de l'axe déclaré de la version. Une
# ressource sans axe (une ressource scalaire) stocke des Blocs de longueur 1.

# Le Statut de Cellule, jeu fermé (ADR-0050 décision 7), et son code compact tel
# que le magasin le stocke (les tableaux d'états restent petits).
CELLULE_STATUTS <- c("measured", "suppressed", "not_available", "unsupported",
                     "not_published")
CELLULE_STATUT_CODES <- stats::setNames(seq_along(CELLULE_STATUTS),
                                        CELLULE_STATUTS)

# La Règle d'absence d'une version, close (ADR-0050 décision 2) : « manquante »
# (défaut : inconnu, jamais zéro, jamais faux) ou « non » (une liste fermée de
# membres — un territoire absent n'est pas membre).
CELLULE_REGLES_ABSENCE <- c("missing", "no")

# Le magasin de Blocs, dans l'ordre de suppression (enfants d'abord). Le pointeur
# de registre est écrit dans la même transaction, avant ces lignes.
CELLULE_TABLES <- c("cellule_comparison_source", "cellule_comparison_territory",
                    "cellule_comparison_group", "cellule_bloc_source",
                    "cellule_bloc", "cellule_resource_descriptor")

# Une clé compacte de la grammaire du magasin (ADR-0050 amendement F) :
# `nom:valeur` par coordonnée, `:` entre coordonnée et valeur, `.` entre
# coordonnées. Une ressource sans coordonnée déclare la clé « 0 ». Le défaut
# #1219 (des `;` et des `=` hors grammaire) ne peut plus revenir.
CELLULE_CLE_GRAMMAIRE <- "^[A-Za-z0-9_.:-]{1,64}$"

cle_cellule <- function(coordonnees = list()) {
  if (!length(coordonnees)) return("0")
  noms <- sort(names(coordonnees))
  valeurs <- vapply(noms, function(nom) {
    valeur <- as.character(coordonnees[[nom]])
    if (length(valeur) != 1L || is.na(valeur) || !nzchar(valeur))
      stop("Cellule coordinate ", nom, " must be one non-empty value", call. = FALSE)
    paste0(nom, ":", valeur)
  }, character(1))
  cle <- paste(valeurs, collapse = ".")
  if (!grepl(CELLULE_CLE_GRAMMAIRE, cle, perl = TRUE))
    stop("Cellule key must follow the compact store grammar: ", cle, call. = FALSE)
  cle
}

# La clé d'un Bloc = la clé de Cellule sans la coordonnée packée. Elle est
# construite depuis les COORDONNÉES (jamais en découpant une chaîne de clé : `.`
# est légal dans une valeur, donc une chaîne n'est pas analysable sans ambiguïté).
cle_bloc <- function(coordonnees = list(), coordonnees_packees = character()) {
  gardees <- coordonnees[!names(coordonnees) %in% as.character(coordonnees_packees)]
  cle_cellule(gardees)
}

.cellules_vide <- function(champs, types = rep("character", length(champs))) {
  as.data.frame(stats::setNames(lapply(types, function(type) switch(type,
    character = character(), numeric = numeric(), integer = integer(),
    liste = I(list()))), champs), stringsAsFactors = FALSE)
}

# `cellule_bloc_source` references a Bloc on the (target_type, target_id, ...)
# key: a provenance row names its target type. The type comes from the Blocs
# already built, matching the source row to its Bloc.
with_target_type <- function(sources, blocs) {
  if (!nrow(sources)) {
    sources$target_type <- character(0)
    return(sources)
  }
  if (!"target_type" %in% names(sources)) {
    tipo <- blocs[!duplicated(paste(as.character(blocs$target_type),
                                    as.character(blocs$target_id))), ]
    tipo_map <- stats::setNames(as.character(tipo$target_type),
                                as.character(tipo$target_id))
    sources$target_type <- unname(tipo_map[as.character(sources$target_id)])
  }
  if (anyNA(sources$target_type) || any(!nzchar(as.character(sources$target_type))))
    stop("cellule_bloc_source row has no matching Bloc target type", call. = FALSE)
  sources
}

# Descripteur de la ressource tel que l'artefact le porte, sans la déclaration de
# découverte (publiée séparément dans `resource_publication_descriptor`) et avec
# ses deux champs de listes forcés en tableaux JSON même à un seul élément.
descripteur_cellules <- function(descripteur) {
  ligne <- if (is.data.frame(descripteur)) {
    if (nrow(descripteur) != 1L)
      stop("A resource version declares exactly one descriptor", call. = FALSE)
    as.list(descripteur[1L, , drop = FALSE])
  } else if (is.list(descripteur)) descripteur else
    stop("Artefact de ressource descriptor is invalid", call. = FALSE)
  ligne$discovery <- NULL
  for (champ in c("allowed_levels", "allowed_sources")) {
    if (!is.null(ligne[[champ]]))
      ligne[[champ]] <- I(as.character(unlist(ligne[[champ]], use.names = FALSE)))
  }
  jsonlite::toJSON(ligne, auto_unbox = TRUE, null = "null", digits = 17)
}

# L'axe déclaré de la version : un objet par position, dans l'ordre déclaré. Une
# ressource sans axe déclare UNE position aux coordonnées vides (longueur 1).
axe_packee <- function(coordonnees = list()) {
  if (!length(coordonnees)) return(list(list()))
  list(coordonnees)
}

# La provenance d'un Bloc est partagée par toutes ses Cellules (amendement D) :
# l'écrivain refuse de paquer des Cellules dont la provenance diffère. La table
# reçue porte une ligne par (Cellule, source, vintage) ; chaque Cellule doit avoir
# UN ensemble source/vintage, et toutes les Cellules d'un Bloc le MÊME ensemble.
exiger_provenance_unique <- function(provenance) {
  if (is.null(provenance) || !nrow(provenance)) return(invisible(TRUE))
  groupes <- split(seq_len(nrow(provenance)),
    paste(provenance$target_id, provenance$cellule_key, provenance$bloc_key, sep = "\r"))
  ensembles <- vapply(groupes, function(ix) paste(sort(unique(paste(
    provenance$source_id[ix], provenance$vintage_id[ix], sep = "\r"))),
    collapse = "\n"), character(1))
  cles <- do.call(rbind, strsplit(names(groupes), "\r", fixed = TRUE))
  identite_bloc <- paste(cles[, 1L], cles[, 3L])
  for (bloc in unique(identite_bloc)) {
    if (length(unique(ensembles[identite_bloc == bloc])) > 1L)
      stop("Cellules packed in one Bloc carry different provenance", call. = FALSE)
  }
  invisible(TRUE)
}

convertir_scalaire_cellules <- function(artefact) {
  if (!is.list(artefact) || !identical(as.character(artefact$forme), "scalar") ||
      !is.list(artefact$contenu))
    stop("The scalar Cellule converter requires a scalar Artefact de ressource",
         call. = FALSE)
  id <- as.character(artefact$ressource)
  version <- as.character(artefact$version)
  valider_identite_ressource(id)
  if (!is.character(version) || length(version) != 1L || is.na(version) || !nzchar(version))
    stop("The Cellule converter requires a published resource version", call. = FALSE)
  rows <- projeter_artefact_scalaire(artefact)
  cle <- cle_cellule()
  # La Règle d'absence est déclarée par la version (défaut « manquante ») et doit
  # appartenir au jeu fermé : un convertisseur ne devine jamais ce qu'une absence
  # signifie (ADR-0050 décision 2).
  descripteur_lu <- if (is.data.frame(artefact$contenu$descriptor))
    as.list(artefact$contenu$descriptor[1L, , drop = FALSE]) else
    artefact$contenu$descriptor
  regle_absence <- if (is.list(descripteur_lu) && !is.null(descripteur_lu$absence_rule))
    as.character(descripteur_lu$absence_rule)[[1L]] else "missing"
  if (!identical(regle_absence, "missing") && !identical(regle_absence, "no"))
    stop("Règle d'absence inconnue : ", regle_absence, " (jeu fermé : ",
         paste(CELLULE_REGLES_ABSENCE, collapse = ", "), ")", call. = FALSE)

  observations <- rows$observations
  if (!is.data.frame(observations))
    stop("Scalar artefact is missing its observation grain", call. = FALSE)
  statuts <- as.character(observations$status)
  if (any(!statuts %in% CELLULE_STATUTS))
    stop("Scalar fact status is outside the Statut de Cellule set", call. = FALSE)

  provenance <- rows$provenance
  if (is.null(provenance)) provenance <- data.frame(
    territory_id = character(), source_id = character(), vintage_id = character(),
    stringsAsFactors = FALSE)
  exiger_provenance_unique(if (nrow(provenance)) data.frame(
    target_id = as.character(provenance$territory_id),
    cellule_key = rep(cle, nrow(provenance)),
    bloc_key = rep(cle, nrow(provenance)),
    source_id = as.character(provenance$source_id),
    vintage_id = as.character(provenance$vintage_id),
    stringsAsFactors = FALSE) else NULL)

  n <- nrow(observations)
  # Un Bloc de longueur 1 par cible : valeurs et états sont construits ENSEMBLE.
  bloc <- data.frame(
    resource_id = rep(id, n),
    content_version = rep(version, n),
    bloc_key = rep(cle, n),
    target_id = as.character(observations$territory_id),
    target_type = as.character(observations$territory_type),
    axis_length = rep(1L, n),
    values = I(lapply(as.numeric(observations$value), function(v) v)),
    values_boolean = I(rep(list(NULL), n)),
    statuses = I(lapply(statuts, function(s)
      unname(CELLULE_STATUT_CODES[[s]]))),
    reasons = I(rep(list(NULL), n)),
    support_count = as.numeric(observations$support_count),
    denominator_count = as.numeric(observations$denominator_count),
    stringsAsFactors = FALSE)

  bloc_source <- with_target_type(data.frame(
    resource_id = rep(id, nrow(provenance)),
    content_version = rep(version, nrow(provenance)),
    target_id = as.character(provenance$territory_id),
    bloc_key = rep(cle, nrow(provenance)),
    source_id = as.character(provenance$source_id),
    vintage_id = as.character(provenance$vintage_id),
    stringsAsFactors = FALSE), bloc)

  comparaison <- rows$comparison
  groupes <- if (is.null(comparaison$groups)) .cellules_vide(
    c("comparison_context", "group_id", "cohort_type", "statistic",
      "statistic_values", "member_count", "eligible_count", "missing_count",
      "lineage_source_count", "axis_length"),
    c(rep("character", 4L), "liste", rep("integer", 4L), "integer")) else
    data.frame(
      comparison_context = as.character(comparaison$groups$comparison_context),
      group_id = as.character(comparaison$groups$group_id),
      cohort_type = as.character(comparaison$groups$territory_type),
      statistic = as.character(comparaison$groups$statistic),
      statistic_values = I(lapply(as.numeric(comparaison$groups$median),
                                   function(v) v)),
      member_count = as.integer(comparaison$groups$member_count),
      eligible_count = as.integer(comparaison$groups$eligible_count),
      missing_count = as.integer(comparaison$groups$missing_count),
      lineage_source_count = as.integer(comparaison$groups$lineage_source_count),
      axis_length = rep(1L, nrow(comparaison$groups)),
      stringsAsFactors = FALSE)
  territoires <- if (is.null(comparaison$territories)) .cellules_vide(
    c("comparison_context", "group_id", "cohort_type", "territory_id", "values",
      "statuses", "ranks", "tie_counts", "rank_sizes", "axis_length"),
    c(rep("character", 4L), rep("liste", 5L), "integer")) else
    data.frame(
      comparison_context = as.character(comparaison$territories$comparison_context),
      group_id = as.character(comparaison$territories$group_id),
      cohort_type = as.character(comparaison$territories$territory_type),
      territory_id = as.character(comparaison$territories$territory_id),
      values = I(lapply(as.numeric(comparaison$territories$value), function(v) v)),
      statuses = I(lapply(as.character(comparaison$territories$status),
                          function(s) unname(CELLULE_STATUT_CODES[[s]]))),
      ranks = I(lapply(as.integer(comparaison$territories$rank), function(v) v)),
      tie_counts = I(lapply(as.integer(comparaison$territories$tie_count),
                            function(v) v)),
      rank_sizes = I(lapply(as.integer(comparaison$territories$rank_size),
                            function(v) v)),
      axis_length = rep(1L, nrow(comparaison$territories)),
      stringsAsFactors = FALSE)
  lignage <- if (is.null(comparaison$lineage)) .cellules_vide(
    c("comparison_context", "group_id", "cohort_type", "source_id", "vintage_id")) else
    data.frame(
      comparison_context = as.character(comparaison$lineage$comparison_context),
      group_id = as.character(comparaison$lineage$group_id),
      cohort_type = as.character(comparaison$lineage$territory_type),
      source_id = as.character(comparaison$lineage$source_id),
      vintage_id = as.character(comparaison$lineage$vintage_id),
      stringsAsFactors = FALSE)

  enveloppe <- function(lignes, avec_axe = TRUE) {
    sortie <- cbind(
      data.frame(resource_id = rep(id, nrow(lignes)),
                 content_version = rep(version, nrow(lignes)),
                 bloc_key = rep(cle, nrow(lignes)), stringsAsFactors = FALSE),
      lignes)
    if (!avec_axe) sortie$axis_length <- NULL
    sortie
  }

  list(
    cellule_bloc = bloc,
    cellule_bloc_source = bloc_source,
    cellule_comparison_group = enveloppe(groupes),
    cellule_comparison_territory = enveloppe(territoires),
    cellule_comparison_source = enveloppe(lignage, avec_axe = FALSE),
    cellule_resource_descriptor = data.frame(
      resource_id = id, content_version = version,
      absence_rule = regle_absence,
      descriptor = as.character(descripteur_cellules(rows$descriptor)),
      axis_length = 1L,
      packed_axis = '[{}]',
      filterable_measures = '{}',
      stringsAsFactors = FALSE),
    sources = rows$sources, vintages = rows$vintages)
}

# --- AEDAR ------------------------------------------------------------------
# `aedar` est la première ressource à axe EMPAQUETÉ réel (ADR-0050 amendement
# A–G, #1219). Le convertisseur est le SEUL endroit qui connaît AEDAR : il
# déclare l'axe (horizon × mode × statistique, 312 positions), le second
# identifiant de lecture (les 40 résumés par territoire), les colonnes de
# preuve et la provenance du vintage. Aucun autre code ne connaît AEDAR.
#
# Une cible est un territoire ; l'équipement (TYPEQU) est une COORDONNÉE, donc
# une partie de la clé de Bloc et jamais un statut. Un Bloc = (territoire,
# TYPEQU), ses 312 valeurs/états sont les mesures déclarées de la version.

# L'axe packé des faits : horizon (extérieur), mode, statistique — exactement
# l'ordre de `AEDAR_AGGREGATE_MEASURES`, vérifié position par position.
axe_aedar_faits <- function(measures = AEDAR_AGGREGATE_MEASURES) {
  horizons <- c(5L, 10L, 15L, 20L)
  modes <- c("walk", "transit", "transit_gain", "bike_lts2", "bike_lts4", "car")
  statistiques <- c("share", "min", "max", paste0("decile", 1:9), "mean")
  grille <- expand.grid(statistic = statistiques, mode = modes, horizon = horizons,
                        stringsAsFactors = FALSE)
  attendu <- paste0("count_", grille$horizon, "_", grille$mode, "_", grille$statistic)
  if (!identical(as.character(measures), attendu))
    stop("AEDAR measures are not the declared horizon x mode x statistic axis",
         call. = FALSE)
  lapply(seq_len(nrow(grille)), function(i) list(
    horizon = as.character(grille$horizon[[i]]), mode = as.character(grille$mode[[i]]),
    statistic = as.character(grille$statistic[[i]]), measure = attendu[[i]]))
}

# L'axe packé des résumés : la même grammaire producteur que les lectures
# déclarées (mode, horizon, kind), dans l'ordre du constructeur des lignes.
axe_aedar_resume <- function(bindings = aedar_aggregate_reading_bindings()) {
  modes <- c("walk", "transit", "bike_lts2", "bike_lts4", "car")
  horizons <- c(5L, 10L, 15L, 20L)
  kinds <- c("diversity", "volume")
  grille <- expand.grid(mode = modes, horizon = horizons, kind = kinds,
                        stringsAsFactors = FALSE)
  attendu <- ifelse(
    grille$mode == "car" & grille$horizon == 15L,
    ifelse(grille$kind == "diversity", "meanDiversity", "meanVolume"),
    paste0(grille$mode, grille$horizon,
           ifelse(grille$kind == "diversity", "Diversity", "Volume")))
  if (!identical(as.character(bindings$measure), attendu))
    stop("AEDAR summary readings are not the declared mode x horizon x kind axis",
         call. = FALSE)
  lapply(seq_len(nrow(grille)), function(i) list(
    horizon = as.character(grille$horizon[[i]]), mode = as.character(grille$mode[[i]]),
    kind = as.character(grille$kind[[i]]), measure = attendu[[i]]))
}

.axe_json <- function(axe) jsonlite::toJSON(axe, auto_unbox = TRUE, null = "null")

# Les statuts d'une matrice de valeurs : mesurée ssi la valeur existe, sinon
# « non disponible » (l'artefact AEDAR ne porte aucun statut par mesure).
.stats_mesure_ou_absent <- function(valeurs) {
  ifelse(is.na(valeurs), unname(CELLULE_STATUT_CODES[["not_available"]]),
         unname(CELLULE_STATUT_CODES[["measured"]]))
}

# Une matrice (lignes × axe) -> une liste de vecteurs, une entrée par ligne.
.lignes_matrice <- function(matrice) {
  storage.mode(matrice) <- "double"
  lapply(seq_len(nrow(matrice)), function(i) unname(matrice[i, ]))
}

# Les groupes comparés sont packés sur le même axe : une ligne par groupe et
# par TYPEQU, `statistic_values` et `statuses` dans l'ordre de l'axe (un groupe
# peut publier une position absente au milieu de positions mesurées).
.paquet_groupes_aedar <- function(groupes, axe, cle_de_typequ, mesures, resultat) {
  if (!is.data.frame(groupes) || !nrow(groupes)) return(resultat)
  cles <- paste(groupes$comparison_context, groupes$group_id,
                groupes$territory_type, groupes$typequ, sep = "\r")
  ordre <- unique(cles)
  valeurs <- split(groupes$value, factor(cles, levels = ordre))
  listes <- split(groupes$measure, factor(cles, levels = ordre))
  for (i in seq_along(ordre)) {
    if (!identical(as.character(listes[[i]]), as.character(mesures)))
      stop("AEDAR comparison group does not carry the declared packed axis",
           call. = FALSE)
  }
  premiere <- groupes[match(ordre, cles), , drop = FALSE]
  resultat$cellule_comparison_group <- data.frame(
    resource_id = rep(premiere$resource_id[[1L]], length(ordre)),
    content_version = rep(premiere$content_version[[1L]], length(ordre)),
    bloc_key = vapply(premiere$typequ, cle_de_typequ, character(1)),
    comparison_context = as.character(premiere$comparison_context),
    group_id = as.character(premiere$group_id),
    cohort_type = as.character(premiere$territory_type),
    statistic = as.character(premiere$statistic),
    statistic_values = I(lapply(valeurs, as.numeric)),
    statuses = I(lapply(valeurs, .stats_mesure_ou_absent)),
    member_count = rep(1L, length(ordre)),
    eligible_count = rep(1L, length(ordre)),
    missing_count = rep(0L, length(ordre)),
    lineage_source_count = rep(0L, length(ordre)),
    axis_length = rep(length(axe), length(ordre)),
    n_addresses = as.numeric(premiere$n_addresses),
    n_observed = as.numeric(premiere$n_observed),
    n_typequ = premiere$n_typequ,
    coverage_status = as.character(premiere$coverage_status),
    stringsAsFactors = FALSE)
  resultat
}

# Un preset (classe de densité, statut littoral, et tout futur groupe) est un
# TERRITOIRE DE GROUPE : son agrégat poolé est le même grain qu'un agrégat
# territorial (une ligne par groupe × TYPEQU, les 312 mesures et les preuves), il
# est donc stocké comme les Blocs de CE territoire et lu par le MÊME lecteur de
# Blocs territoriaux (ADR-0050, #1300). La colonne `target_type` porte le
# contexte déclaré ; `target_id` porte le code du groupe.
.paquet_presets_aedar <- function(groupes, axe, mesures, version, id, source) {
  if (!is.data.frame(groupes) || !nrow(groupes)) return(NULL)
  if (any(as.character(groupes$statistic) != "pooled"))
    stop("AEDAR preset reference is not a pooled group statistic", call. = FALSE)
  cles <- paste(groupes$comparison_context, groupes$group_id, groupes$typequ,
                sep = "\r")
  ordre <- unique(cles)
  valeurs <- split(groupes$value, factor(cles, levels = ordre))
  listes <- split(groupes$measure, factor(cles, levels = ordre))
  for (i in seq_along(ordre))
    if (!identical(as.character(listes[[i]]), as.character(mesures)))
      stop("AEDAR preset group does not carry the declared packed axis",
           call. = FALSE)
  premiere <- groupes[match(ordre, cles), , drop = FALSE]
  blocs <- data.frame(
    resource_id = rep(id, length(ordre)),
    content_version = rep(version, length(ordre)),
    bloc_key = paste0("typequ:", as.character(premiere$typequ)),
    target_id = as.character(premiere$group_id),
    target_type = as.character(premiere$comparison_context),
    axis_length = rep(as.integer(length(axe)), length(ordre)),
    values = I(lapply(valeurs, as.numeric)),
    values_boolean = I(rep(list(NULL), length(ordre))),
    statuses = I(lapply(valeurs, .stats_mesure_ou_absent)),
    reasons = I(rep(list(NULL), length(ordre))),
    support_count = rep(NA_real_, length(ordre)),
    denominator_count = rep(NA_real_, length(ordre)),
    n_addresses = as.numeric(premiere$n_addresses),
    n_observed = as.numeric(premiere$n_observed),
    n_typequ = rep(NA_integer_, length(ordre)),
    coverage_status = as.character(premiere$coverage_status),
    stringsAsFactors = FALSE)
  list(
    cellule_bloc = blocs,
    cellule_bloc_source = data.frame(
      resource_id = rep(id, length(ordre)),
      content_version = rep(version, length(ordre)),
      target_type = blocs$target_type,
      target_id = blocs$target_id,
      bloc_key = blocs$bloc_key,
      source_id = rep(as.character(source$source_id), length(ordre)),
      vintage_id = rep(as.character(source$vintage), length(ordre)),
      stringsAsFactors = FALSE))
}

# Les 40 lectures d'un preset suivent la même règle : une version de lecture
# (l'empreinte canonique du résumé) porte les Blocs de résumé des territoires de
# groupe, sur le même axe que les résumés territoriaux.
.paquet_presets_resume_aedar <- function(references, axe, mesures, version, id,
                                         source) {
  blocs <- list(); provenances <- list()
  for (contexte in names(references)) {
    reference <- references[[contexte]]
    if (is.null(reference) || !nrow(reference)) next
    ordre <- unique(as.character(reference$group_id))
    for (groupe in ordre) {
      lignes <- reference[as.character(reference$group_id) == groupe, ,
                          drop = FALSE]
      if (!identical(as.character(lignes$measure), as.character(mesures)))
        stop("AEDAR preset summary does not carry the declared packed axis",
             call. = FALSE)
      valeurs <- as.numeric(lignes$value)
      # La colonne `status` déclarée fait autorité (pas une recalcul depuis la
      # valeur) : `available` ssi mesurée, sinon non disponible.
      statuts <- ifelse(as.character(lignes$status) == "available",
                        unname(CELLULE_STATUT_CODES[["measured"]]),
                        unname(CELLULE_STATUT_CODES[["not_available"]]))
      unique_or_na <- function(x, type) {
        x <- unique(x[!is.na(x)])
        if (length(x) > 1L)
          stop("AEDAR preset summary evidence is not uniform", call. = FALSE)
        if (!length(x)) type(1L)[NA_integer_] else x[[1L]]
      }
      blocs[[length(blocs) + 1L]] <- data.frame(
        resource_id = id, content_version = version, bloc_key = "0",
        target_id = as.character(groupe), target_type = contexte,
        axis_length = as.integer(length(axe)),
        values = I(list(valeurs)),
        values_boolean = I(list(NULL)),
        statuses = I(list(unname(as.integer(statuts)))),
        reasons = I(list(NULL)),
        support_count = NA_real_, denominator_count = NA_real_,
        n_addresses = as.numeric(unique_or_na(lignes$n_addresses, numeric)),
        n_observed = as.numeric(unique_or_na(lignes$n_observed, numeric)),
        n_typequ = as.integer(unique_or_na(lignes$n_typequ, integer)),
        coverage_status = as.character(unique_or_na(lignes$coverage_status,
                                                    character)),
        stringsAsFactors = FALSE)
      provenances[[length(provenances) + 1L]] <- data.frame(
        resource_id = id, content_version = version,
        target_type = contexte, target_id = as.character(groupe), bloc_key = "0",
        source_id = as.character(source$source_id),
        vintage_id = as.character(source$vintage),
        stringsAsFactors = FALSE)
    }
  }
  if (!length(blocs)) return(NULL)
  list(cellule_bloc = do.call(rbind, blocs),
       cellule_bloc_source = do.call(rbind, provenances))
}

# Les groupes de comparaison non-presets (same_level : médianes des territoires
# de même niveau, déjà non lues par l'API depuis #768/#859). Un preset n'en fait
# plus partie : il est un Bloc de territoire de groupe.
groupes_comparaison_aedar_vides <- function() {
  .cellules_vide(
    c("resource_id", "content_version", "bloc_key", "comparison_context",
      "group_id", "cohort_type", "statistic", "statistic_values", "statuses",
      "member_count", "eligible_count", "missing_count", "lineage_source_count",
      "axis_length", "n_addresses", "n_observed", "n_typequ", "coverage_status"),
    c(rep("character", 7L), "liste", "liste", rep("integer", 5L), "numeric",
      "numeric", "integer", "character"))
}

convertir_aedar_cellules <- function(artefact) {
  if (!identical(as.character(artefact$forme), "aedar") || !is.list(artefact$contenu))
    stop("The AEDAR Cellule converter requires an aedar Artefact de ressource",
         call. = FALSE)
  # Un artefact SANS comparaison liée n'est pas publiable (l'adaptateur de la
  # forme le refuse aussi) : il ne porte aucun Bloc, et `apply --to-cellules`
  # refuse alors avec `cellules_absentes` au lieu d'écrire un magasin incomplet.
  comparaison_brute <- artefact$contenu$comparison
  if (!is.list(comparaison_brute) || !is.data.frame(comparaison_brute$groups) ||
      is.null(comparaison_brute$reference_content_version))
    return(NULL)
  id <- as.character(artefact$ressource)
  version <- as.character(artefact$version)
  valider_identite_ressource(id)
  if (!identical(id, "aedar"))
    stop("AEDAR is a single resource named aedar", call. = FALSE)
  if (!is.character(version) || length(version) != 1L || is.na(version) || !nzchar(version))
    stop("The Cellule converter requires a published resource version", call. = FALSE)

  # La projection canonique de la forme : une seule construction des faits.
  rows <- projeter_artefact_aedar(artefact)
  faits <- rows$projection$facts
  source <- rows$projection$source
  mesures <- as.character(rows$projection$measures %||% AEDAR_AGGREGATE_MEASURES)
  axe <- axe_aedar_faits(mesures)
  longueur <- length(axe)

  if (!is.data.frame(faits) || !nrow(faits) ||
      !all(c("territory_id", "territory_type", "TYPEQU") %in% names(faits)) ||
      !all(mesures %in% names(faits)))
    stop("AEDAR facts are missing their declared grain or measures", call. = FALSE)
  if (anyNA(faits[c("territory_id", "territory_type", "TYPEQU")]))
    stop("AEDAR facts have an incomplete target coordinate", call. = FALSE)

  matrice <- as.matrix(faits[mesures])
  storage.mode(matrice) <- "double"
  valeurs <- .lignes_matrice(matrice)

  # La provenance d'un Bloc est partagée par ses Cellules (amendement D) : ici
  # un seul ensemble source/vintage pour toute la ressource.
  provenance <- data.frame(
    source_id = rep(as.character(source$source_id), nrow(faits)),
    vintage_id = rep(as.character(source$vintage), nrow(faits)),
    stringsAsFactors = FALSE)
  exiger_provenance_unique(data.frame(
    target_id = as.character(faits$territory_id),
    cellule_key = paste0("typequ:", faits$TYPEQU),
    bloc_key = paste0("typequ:", faits$TYPEQU),
    source_id = provenance$source_id, vintage_id = provenance$vintage_id,
    stringsAsFactors = FALSE))

  blocs <- data.frame(
    resource_id = rep(id, nrow(faits)),
    content_version = rep(version, nrow(faits)),
    bloc_key = paste0("typequ:", as.character(faits$TYPEQU)),
    target_id = as.character(faits$territory_id),
    target_type = as.character(faits$territory_type),
    axis_length = rep(as.integer(longueur), nrow(faits)),
    values = I(valeurs),
    values_boolean = I(rep(list(NULL), nrow(faits))),
    statuses = I(lapply(valeurs, .stats_mesure_ou_absent)),
    reasons = I(rep(list(NULL), nrow(faits))),
    support_count = rep(NA_real_, nrow(faits)),
    denominator_count = rep(NA_real_, nrow(faits)),
    n_addresses = as.numeric(faits$n_addresses),
    n_observed = as.numeric(faits$n_observed),
    n_typequ = rep(NA_integer_, nrow(faits)),
    coverage_status = as.character(faits$coverage_status),
    stringsAsFactors = FALSE)

  # Un preset est un territoire de groupe : son agrégat poolé (une ligne par
  # groupe × TYPEQU, les mêmes 312 mesures et preuves qu'un EPCI) est stocké
  # comme les Blocs de CE territoire, sur la version des faits. Un preset est un
  # groupe dont `statistic == "pooled"`, pas une liste de noms codée ici.
  groupes_publies <- if (is.data.frame(rows$comparison$groups))
    rows$comparison$groups else NULL
  es_pooled <- if (is.null(groupes_publies)) logical(0) else
    (!is.na(groupes_publies$statistic) & as.character(groupes_publies$statistic) == "pooled")
  presets_faits <- .paquet_presets_aedar(
    if (is.null(groupes_publies)) NULL else groupes_publies[es_pooled, , drop = FALSE],
    axe, mesures, version, id, source)
  groupes_faits <- if (is.null(groupes_publies)) NULL else
    groupes_publies[!es_pooled, , drop = FALSE]
  contextes_pooled <- if (is.null(groupes_publies)) character() else
    unique(as.character(groupes_publies$comparison_context[es_pooled]))
  faits_sources <- data.frame(
    resource_id = rep(id, nrow(faits)),
    content_version = rep(version, nrow(faits)),
    target_type = as.character(faits$territory_type),
    target_id = as.character(faits$territory_id),
    bloc_key = blocs$bloc_key,
    source_id = provenance$source_id,
    vintage_id = provenance$vintage_id,
    stringsAsFactors = FALSE)

  resultat <- list(
    faits = list(
      cellule_bloc = if (is.null(presets_faits)) blocs else
        rbind(blocs, presets_faits$cellule_bloc),
      cellule_bloc_source = if (is.null(presets_faits)) faits_sources else
        rbind(faits_sources, presets_faits$cellule_bloc_source),
      # Les presets ne sont plus des groupes de comparaison : la table ne garde
      # que les groupes non-presets (same_level), déjà non lus par l'API.
      cellule_comparison_group = groupes_comparaison_aedar_vides()),
    resume = NULL)

  # --- Le second identifiant de lecture : les 40 résumés par territoire -----
  # Une ligne par territoire (ADR-0050 décision 9 : un identifiant de lecture =
  # une ressource stockée). La version est l'empreinte du résumé, celle que la
  # publication historique écrit dans `table_publication`.
  resume_faits <- project_aedar_territory_summary(faits, source)
  resume_version <- empreinte_resume_canonique(resume_faits)
  axe_resume <- axe_aedar_resume()
  mesures_resume <- as.character(aedar_aggregate_reading_bindings()$measure)
  cles_territoire <- paste(resume_faits$territory_type, resume_faits$territory_id, sep = "\r")
  ordre <- unique(cles_territoire)
  par_territoire <- split(seq_len(nrow(resume_faits)), factor(cles_territoire, levels = ordre))
  for (indices in par_territoire)
    if (!identical(as.character(resume_faits$measure[indices]), mesures_resume))
      stop("AEDAR territory summary does not carry the declared packed axis",
           call. = FALSE)
  valeurs_resume <- lapply(par_territoire, function(indices)
    as.numeric(resume_faits$value[indices]))
  premiere <- resume_faits[vapply(par_territoire, `[[`, integer(1), 1L), , drop = FALSE]
  n_typequ <- vapply(par_territoire, function(indices) {
    valeurs <- unique(resume_faits$n_typequ[indices])
    valeurs <- valeurs[!is.na(valeurs)]
    if (!length(valeurs)) return(NA_integer_)
    if (length(valeurs) != 1L) stop("AEDAR summary TYPEQU count is not uniform", call. = FALSE)
    as.integer(valeurs[[1L]])
  }, integer(1))
  blocs_resume <- data.frame(
    resource_id = rep(id, length(ordre)),
    content_version = rep(resume_version, length(ordre)),
    bloc_key = rep("0", length(ordre)),
    target_id = as.character(premiere$territory_id),
    target_type = as.character(premiere$territory_type),
    axis_length = rep(as.integer(length(axe_resume)), length(ordre)),
    values = I(valeurs_resume),
    values_boolean = I(rep(list(NULL), length(ordre))),
    statuses = I(lapply(valeurs_resume, .stats_mesure_ou_absent)),
    reasons = I(rep(list(NULL), length(ordre))),
    support_count = rep(NA_real_, length(ordre)),
    denominator_count = rep(NA_real_, length(ordre)),
    n_addresses = as.numeric(premiere$n_addresses),
    n_observed = as.numeric(premiere$n_observed),
    n_typequ = n_typequ,
    coverage_status = as.character(premiere$coverage_status),
    stringsAsFactors = FALSE)

  # Les références fixes publiées (presets poolés) sont les Blocs de résumé
  # de leurs territoires de groupe, sur le même axe que les résumés
  # territoriaux. Les slots de résumé sont nommés ; un preset futur fournit
  # un slot de résumé pour son contexte (voir doc). Un preset poolé déclaré
  # sans résumé échoue fort, jamais en silence.
  references_resume <- list()
  if (!is.null(rows$comparison$density_rows))
    references_resume$density_class <- rows$comparison$density_rows
  if (!is.null(rows$comparison$littoral_rows))
    references_resume$littoral <- rows$comparison$littoral_rows
  # un preset poolé déclaré sans résumé échoue fort
  for (contexte_pooled in contextes_pooled) {
    reference <- references_resume[[contexte_pooled]]
    if (is.null(reference) || !nrow(reference))
      stop("AEDAR pooled preset '", contexte_pooled,
           "' has no summary rows", call. = FALSE)
  }
  presets_resume <- .paquet_presets_resume_aedar(
    references_resume, axe_resume, mesures_resume, resume_version, id, source)

  resume_sources <- data.frame(
    resource_id = rep(id, length(ordre)),
    content_version = rep(resume_version, length(ordre)),
    target_type = as.character(premiere$territory_type),
    target_id = as.character(premiere$territory_id),
    bloc_key = rep("0", length(ordre)),
    source_id = rep(as.character(source$source_id), length(ordre)),
    vintage_id = rep(as.character(source$vintage), length(ordre)),
    stringsAsFactors = FALSE)

  resultat$resume <- list(
    cellule_bloc = if (is.null(presets_resume)) blocs_resume else
      rbind(blocs_resume, presets_resume$cellule_bloc),
    cellule_bloc_source = if (is.null(presets_resume)) resume_sources else
      rbind(resume_sources, presets_resume$cellule_bloc_source))

  # Les groupes de la comparaison publiée (faits) : même axe, même clé de Bloc.
  # Un preset n'en fait plus partie : il est un Bloc de territoire de groupe,
  # jamais une ligne de `cellule_comparison_group`. Un preset est un groupe
  # `statistic == "pooled"`, pas une liste de noms codée ici.
  if (is.data.frame(groupes_faits) && nrow(groupes_faits))
    resultat$faits <- .paquet_groupes_aedar(
      transform(groupes_faits,
        resource_id = id, content_version = version,
        n_typequ = NA_integer_),
      axe, function(typequ) paste0("typequ:", as.character(typequ)), mesures,
      resultat$faits)

  descripteur <- function(contenu_version, longueur, axe, principale) data.frame(
    resource_id = id, content_version = contenu_version,
    absence_rule = "missing",
    descriptor = as.character({
      lu <- jsonlite::fromJSON(descripteur_cellules({
        ligne <- rows$projection$descriptor
        if (is.data.frame(ligne)) as.list(ligne[1L, , drop = FALSE]) else ligne
      }), simplifyVector = FALSE)
      # L'identité de publication relie les versions de lecture stockées à la
      # seule ligne de registre (`resource_publication`).
      lu$publication_resource_id <- id
      # Les métadonnées TYPEQU sont une référence de la ressource, pas une
      # Cellule : le descripteur de la version les porte, et le lecteur générique
      # les joint sans table AEDAR.
      if (principale && is.data.frame(rows$projection$typequ_metadata))
        lu$typequ_metadata <- {
          metadonnees <- rows$projection$typequ_metadata
          # Le libellé publié de la ligne de fait (distinct du libellé de la
          # hiérarchie officielle) voyage avec la référence TYPEQU.
          publie <- vapply(as.character(metadonnees$TYPEQU), function(code) {
            valeurs <- unique(as.character(faits$LIB_TYPEQU[faits$TYPEQU == code]))
            if (length(valeurs) != 1L)
              stop("AEDAR TYPEQU published label is not uniform", call. = FALSE)
            valeurs[[1L]]
          }, character(1))
          metadonnees$PUBLISHED_LIB_TYPEQU <- unname(publie)
          jsonlite::fromJSON(jsonlite::toJSON(
            metadonnees, dataframe = "rows", na = "null",
            digits = 17), simplifyVector = FALSE)
        }
      # La grammaire de la clé de Bloc et les clés de la référence de cible :
      # le lecteur générique sait où trouver la coordonnée non packée et son
      # attribut, sans connaître la ressource.
      if (principale) lu$bloc_reference <- list(
        coordinate_separator = ":", packed_separator = ".",
        coordinate = "typequ", attribute_source = "typequ_metadata",
        attribute_key = "TYPEQU")
      if (principale) lu$target_reference <- list(
        type_key = "territory_type", id_key = "territory_id",
        attribute_source = "target_metadata")
      # L'identité d'une cible est une référence de la ressource : le
      # descripteur la porte telle que la forme l'écrivait, jamais une
      # reconstruction côté lecture.
      if (principale) {
        identites <- lapply(AEDAR_AGGREGATE_LEVELS, function(niveau) {
          x <- faits[faits$territory_type == niveau, , drop = FALSE]
          if (!nrow(x)) return(NULL)
          x <- x[!duplicated(x$territory_id), , drop = FALSE]
          colonnes <- setdiff(AEDAR_AGGREGATE_LEVEL_COLUMNS[[niveau]],
                              c("TYPEQU", "LIB_TYPEQU", "n_addresses",
                                "n_observed", "coverage_status"))
          data.frame(territory_type = niveau,
                     territory_id = as.character(x$territory_id),
                     identity = as.character(serialize_aedar_json_rows(
                       as.data.frame(x[colonnes], stringsAsFactors = FALSE))),
                     stringsAsFactors = FALSE)
        })
        lu$target_metadata <- jsonlite::fromJSON(jsonlite::toJSON(
          do.call(rbind, Filter(Negate(is.null), identites)), dataframe = "rows",
          na = "null", digits = 17), simplifyVector = FALSE)
      }
      # Les jetons de publication de la version voyagent avec le descripteur :
      # le lecteur générique les rend sans reconstruire une table AEDAR.
      nombre_publie <- function(section, cle) {
        valeur <- section[[cle]]
        if (is.null(valeur) || !length(valeur)) NA_integer_ else as.integer(valeur)
      }
      if (principale) lu$publication <- list(
        content_version = as.character(rows$comparison$aedar_content_version),
        comparison_content_version = as.character(rows$comparison$content_version),
        aedar_content_version = as.character(rows$comparison$aedar_content_version),
        source_snapshot_id = as.character(rows$comparison$source_snapshot_id),
        input_content_version = as.character(rows$comparison$input_content_version),
        input_identity = as.character(rows$comparison$input_identity),
        publication_mode = as.character(rows$comparison$publication_mode),
        group_row_count = as.integer(rows$comparison$group_row_count),
        territory_row_count = as.integer(rows$comparison$territory_row_count),
        row_count = as.integer(nrow(faits)),
        summary_content_version = resume_version,
        summary_row_count = as.integer(nrow(resume_faits)),
        summary_measure_count = as.integer(length(axe_resume)),
        density_class_count = nombre_publie(
          rows$comparison$density_class_summaries, "class_count"),
        density_measure_count = nombre_publie(
          rows$comparison$density_class_summaries, "measure_count"),
        density_row_count = nombre_publie(
          rows$comparison$density_class_summaries, "row_count"),
        density_typequ_count = nombre_publie(
          rows$comparison$density_class_summaries, "typequ_count"),
        littoral_status_count = nombre_publie(
          rows$comparison$littoral_summaries, "status_count"),
        littoral_measure_count = nombre_publie(
          rows$comparison$littoral_summaries, "measure_count"),
        littoral_row_count = nombre_publie(
          rows$comparison$littoral_summaries, "row_count"))
      jsonlite::toJSON(lu, auto_unbox = TRUE, null = "null", digits = 17)
    }),
    axis_length = as.integer(longueur),
    packed_axis = as.character(.axe_json(axe)),
    filterable_measures = "{}",
    stringsAsFactors = FALSE)

  # La provenance publiée par les lectures (URL, licence, attribution) est un
  # fait du VINTAGE, pas une copie AEDAR dans le descripteur.
  vintages <- data.frame(
    source_id = as.character(source$source_id),
    vintage_id = as.character(source$vintage),
    version = as.character(source$vintage),
    reference_date = as.Date(source$reference_date),
    publication_date = as.Date(source$publication_date),
    url = as.character(source$url),
    licence = as.character(source$licence),
    attribution = as.character(source$attribution),
    stringsAsFactors = FALSE)

  list(
    cellule_bloc = rbind(resultat$faits$cellule_bloc, resultat$resume$cellule_bloc),
    cellule_bloc_source = rbind(resultat$faits$cellule_bloc_source,
                                resultat$resume$cellule_bloc_source),
    cellule_comparison_group = resultat$faits$cellule_comparison_group,
    cellule_comparison_territory = .cellules_vide(
      c("resource_id", "content_version", "bloc_key", "comparison_context", "group_id",
        "cohort_type", "territory_id", "values", "statuses", "ranks", "tie_counts",
        "rank_sizes", "axis_length"),
      c(rep("character", 7L), rep("liste", 5L), "integer")),
    cellule_comparison_source = .cellules_vide(
      c("resource_id", "content_version", "bloc_key", "comparison_context", "group_id",
        "cohort_type", "source_id", "vintage_id")),
    cellule_resource_descriptor = rbind(
      descripteur(version, longueur, axe, TRUE),
      descripteur(resume_version, length(axe_resume), axe_resume, FALSE)),
    sources = data.frame(source_id = as.character(source$source_id),
                         name = as.character(source$name), stringsAsFactors = FALSE),
    vintages = vintages)
}

# --- Declared profiles -------------------------------------------------------
# Un profil déclaré est une grille DENSE territoire x détail x sexe. L'axe packé
# de la version est le produit déclaré détail x sexe (le sexe seulement quand le
# profil déclare des sexes), dans l'ordre des `ordinal` : le détail varie le plus
# lentement, le sexe le plus vite. Un Bloc de territoire porte donc une valeur et
# un état par position déclarée.
#
# Un Bloc = un territoire, sauf quand les positions d'un même territoire n'ont
# pas la même provenance : l'amendement D refuse de les paquer ensemble. Elles
# vont alors dans des Blocs séparés (clés `bloc:<n>`), chacun complet sur l'axe,
# les positions qu'il ne possède pas étant « non publiées » : une position n'est
# mesurée que dans un seul Bloc.
#
# La comparaison est celle du projecteur EXISTANT, une fois par position
# (`project_declared_profile_comparisons`), packée sur le même axe : aucune
# seconde statistique ni loi de rang n'est écrite ici. Le point de comparaison
# déclaré est PROUVÉ : le paquet y est identique à la comparaison que l'artefact
# porte déjà, sinon la conversion s'arrête.

.profil_axe <- function(axes, nom) {
  x <- axes[as.character(axes$axis_name) == nom, , drop = FALSE]
  if (!nrow(x)) return(x)
  x <- x[order(as.integer(x$ordinal)), , drop = FALSE]
  rownames(x) <- NULL
  if (!identical(as.integer(x$ordinal), seq_len(nrow(x)) - 1L) ||
      anyNA(x$axis_key) || any(!nzchar(as.character(x$axis_key))) ||
      anyDuplicated(as.character(x$axis_key)))
    stop("Profile ", nom, " axis is not a declared ordered list", call. = FALSE)
  x
}

# Les positions de l'axe, dans l'ordre déclaré : détail (ordinal), puis sexe
# (ordinal) pour chaque détail.
.profil_positions <- function(details, sexes) {
  if (!nrow(sexes))
    return(lapply(as.character(details$axis_key), function(d) list(detail = d)))
  do.call(c, lapply(as.character(details$axis_key), function(d)
    lapply(as.character(sexes$axis_key), function(s) list(detail = d, sex = s))))
}

# Une entrée d'axe publiée : sa clé, son libellé, son ordinal et son unité.
.profil_entree_axe <- function(x, champ, i) {
  entree <- list()
  entree[[champ]] <- as.character(x$axis_key[[i]])
  label <- if ("label" %in% names(x)) x$label[[i]] else NA_character_
  entree$label <- if (is.na(label)) as.character(x$axis_key[[i]]) else as.character(label)
  entree$ordinal <- as.integer(x$ordinal[[i]])
  if ("unit" %in% names(x) && !is.na(x$unit[[i]])) entree$unit <- as.character(x$unit[[i]])
  entree
}

.profil_blocs_vides <- function() .cellules_vide(
  c("resource_id", "content_version", "bloc_key", "target_id", "target_type",
    "axis_length", "values", "values_boolean", "statuses", "reasons",
    "support_count", "denominator_count"),
  c(rep("character", 5L), "integer", rep("liste", 4L), rep("numeric", 2L)))

.profil_bloc_sources_vides <- function() .cellules_vide(
  c("resource_id", "content_version", "target_type", "target_id", "bloc_key",
    "source_id", "vintage_id"))

.profil_groupes_vides <- function() .cellules_vide(
  c("resource_id", "content_version", "bloc_key", "comparison_context", "group_id",
    "cohort_type", "statistic", "statistic_values", "statuses", "member_count",
    "eligible_count", "missing_count", "lineage_source_count", "axis_length"),
  c(rep("character", 7L), "liste", "liste", rep("integer", 5L)))

.profil_territoires_comparaison_vides <- function() .cellules_vide(
  c("resource_id", "content_version", "bloc_key", "comparison_context", "group_id",
    "cohort_type", "territory_id", "values", "statuses", "ranks", "tie_counts",
    "rank_sizes", "axis_length"),
  c(rep("character", 7L), rep("liste", 5L), "integer"))

.profil_lignage_vide <- function() .cellules_vide(
  c("resource_id", "content_version", "bloc_key", "comparison_context", "group_id",
    "cohort_type", "source_id", "vintage_id"))

# La référence territoriale n'est pas un grain de l'Artefact de ressource : le
# projecteur existant la lit pour dériver l'appartenance aux cohortes de
# comparaison. On la reconstruit depuis la SEULE chose que l'artefact en garde :
# la comparaison qu'il porte (ses groupes, leurs membres et leurs positions).
# Chaque groupe nomme son contexte et ses membres, donc epci, classe de densité
# et statut littoral sont exactement ceux que la publication a utilisés. Une
# comparaison portée qui ne se reconstruit pas est refusée, jamais devinée.
.reference_depuis_comparaison_profil <- function(comparaison) {
  groupes <- comparaison$groups
  territoires <- comparaison$territories
  if (!is.data.frame(groupes) || !nrow(groupes)) return(NULL)
  if (!is.data.frame(territoires) || !nrow(territoires))
    stop("Profile comparison carries groups without territory positions", call. = FALSE)
  cle <- paste(groupes$comparison_context, groupes$group_id,
               groupes$territory_type, sep = "\r")
  cle_t <- paste(territoires$comparison_context, territoires$group_id,
                 territoires$territory_type, sep = "\r")
  if (any(!cle_t %in% cle))
    stop("Profile comparison territory position names an unknown group", call. = FALSE)
  membres <- split(as.character(territoires$territory_id),
                   factor(cle_t, levels = unique(cle)))
  if (any(!lengths(membres)))
    stop("Profile comparison group has no territory positions", call. = FALSE)
  contexte <- as.character(groupes$comparison_context)
  cohorte <- as.character(groupes$territory_type)
  groupe <- as.character(groupes$group_id)
  region <- unique(groupe[contexte %in% c("bretagne", "same_level")])
  if (length(region) != 1L)
    stop("Profile comparison does not name exactly one region", call. = FALSE)
  lignes <- do.call(rbind, lapply(seq_along(membres), function(i) data.frame(
    contexte = contexte[[i]], groupe = groupe[[i]], cohorte = cohorte[[i]],
    territory_id = as.character(membres[[i]]), stringsAsFactors = FALSE)))
  attribut <- function(ctx) {
    x <- lignes[lignes$contexte == ctx, , drop = FALSE]
    if (!nrow(x)) return(stats::setNames(character(), character()))
    if (anyDuplicated(x$territory_id))
      stop("Profile comparison puts a territory in several ", ctx, " groups",
           call. = FALSE)
    stats::setNames(as.character(x$groupe), as.character(x$territory_id))
  }
  epci <- attribut("epci")
  densite <- attribut("density_class")
  littoral <- attribut("littoral")
  communes <- unique(lignes$territory_id[lignes$cohorte == "commune"])
  autres <- unique(lignes[lignes$cohorte != "commune", c("cohorte", "territory_id")])
  reference <- rbind(
    data.frame(territory_id = communes, territory_type = "commune",
      epci_id = unname(epci[communes]),
      density_class_code = unname(densite[communes]), stringsAsFactors = FALSE),
    data.frame(territory_id = as.character(autres$territory_id),
      territory_type = as.character(autres$cohorte),
      epci_id = rep(NA_character_, nrow(autres)),
      density_class_code = rep(NA_character_, nrow(autres)),
      stringsAsFactors = FALSE),
    data.frame(territory_id = region, territory_type = "region",
      epci_id = NA_character_, density_class_code = NA_character_,
      stringsAsFactors = FALSE))
  if (length(littoral)) {
    reference$littoral_code <- NA_character_
    reference$littoral_code[match(communes, reference$territory_id)] <-
      unname(littoral[communes])
    reference$littoral_classement_source <- NA_character_
  }
  reference
}

# Les groupes de comparaison sont packés sur l'axe : une ligne par groupe et
# par Bloc, `statistic_values` et `statuses` dans l'ordre de l'axe. Les comptes
# scalaires de la ligne sont ceux du point de comparaison déclaré (le seul que
# la preuve couvre) ; les positions non mesurées portent un statut explicite.
.paquet_groupes_profil <- function(projections, longueur, pos0, id, version) {
  cle_de <- function(p) if (is.data.frame(p$groups) && nrow(p$groups))
    paste(p$groups$comparison_context, p$groups$group_id,
          p$groups$territory_type, sep = "\r") else character()
  cles <- lapply(projections, cle_de)
  for (i in seq_along(cles)) if (!identical(cles[[i]], cles[[1L]]))
    stop("Profile comparison groups differ between packed positions", call. = FALSE)
  if (!length(cles[[1L]])) return(.profil_groupes_vides())
  lignes <- lapply(seq_along(cles[[1L]]), function(k) {
    a <- lapply(projections, function(p) p$groups[match(cles[[1L]][[k]],
      cle_de(p)), , drop = FALSE])
    medianes <- vapply(a, function(x) as.numeric(x$median[[1L]]), numeric(1))
    statistiques <- unique(vapply(a, function(x) as.character(x$statistic[[1L]]),
                                 character(1)))
    membres <- unique(vapply(a, function(x) as.integer(x$member_count[[1L]]),
                             integer(1)))
    if (length(statistiques) != 1L || length(membres) != 1L)
      stop("Profile comparison group differs between packed positions", call. = FALSE)
    data.frame(
      resource_id = id, content_version = version, bloc_key = "0",
      comparison_context = as.character(a[[1L]]$comparison_context[[1L]]),
      group_id = as.character(a[[1L]]$group_id[[1L]]),
      cohort_type = as.character(a[[1L]]$territory_type[[1L]]),
      statistic = statistiques,
      statistic_values = I(list(unname(medianes))),
      statuses = I(list(unname(ifelse(is.na(medianes),
        CELLULE_STATUT_CODES[["not_available"]],
        CELLULE_STATUT_CODES[["measured"]])))),
      member_count = membres,
      eligible_count = as.integer(a[[pos0]]$eligible_count[[1L]]),
      missing_count = as.integer(a[[pos0]]$missing_count[[1L]]),
      lineage_source_count = as.integer(a[[pos0]]$lineage_source_count[[1L]]),
      axis_length = as.integer(longueur), stringsAsFactors = FALSE)
  })
  do.call(rbind, lignes)
}

.paquet_territoires_profil <- function(projections, longueur, pos0, id, version) {
  cle_de <- function(p) if (is.data.frame(p$territories) && nrow(p$territories))
    paste(p$territories$comparison_context, p$territories$group_id,
          p$territories$territory_type, p$territories$territory_id,
          sep = "\r") else character()
  cles <- lapply(projections, cle_de)
  for (i in seq_along(cles)) if (!identical(cles[[i]], cles[[1L]]))
    stop("Profile comparison territory positions differ between packed positions",
         call. = FALSE)
  if (!length(cles[[1L]])) return(.profil_territoires_comparaison_vides())
  lignes <- lapply(seq_along(cles[[1L]]), function(k) {
    a <- lapply(projections, function(p) p$territories[match(cles[[1L]][[k]],
      cle_de(p)), , drop = FALSE])
    valeurs <- vapply(a, function(x) as.numeric(x$value[[1L]]), numeric(1))
    statuts <- vapply(a, function(x) as.character(x$status[[1L]]), character(1))
    if (any(!statuts %in% CELLULE_STATUTS))
      stop("Profile comparison status is outside the Statut de Cellule set",
           call. = FALSE)
    rangs <- vapply(a, function(x) as.integer(x$rank[[1L]]), integer(1))
    exaequo <- vapply(a, function(x) as.integer(x$tie_count[[1L]]), integer(1))
    tailles <- vapply(a, function(x) as.integer(x$rank_size[[1L]]), integer(1))
    mesure <- statuts == "measured"
    if (any(mesure != !is.na(valeurs)) || any(mesure != !is.na(rangs)) ||
        any(mesure != !is.na(exaequo)) || any(mesure != !is.na(tailles)))
      stop("Profile comparison position violates the Cellule position law",
           call. = FALSE)
    data.frame(
      resource_id = id, content_version = version, bloc_key = "0",
      comparison_context = as.character(a[[1L]]$comparison_context[[1L]]),
      group_id = as.character(a[[1L]]$group_id[[1L]]),
      cohort_type = as.character(a[[1L]]$territory_type[[1L]]),
      territory_id = as.character(a[[1L]]$territory_id[[1L]]),
      values = I(list(unname(valeurs))),
      statuses = I(list(unname(as.integer(CELLULE_STATUT_CODES[statuts])))),
      ranks = I(list(unname(rangs))),
      tie_counts = I(list(unname(exaequo))),
      rank_sizes = I(list(unname(tailles))),
      axis_length = as.integer(longueur), stringsAsFactors = FALSE)
  })
  do.call(rbind, lignes)
}

# Le lignage d'un groupe est partagé par l'axe (la table n'a pas de position) :
# c'est l'union des sources/vintages de toutes les positions, exactement ce que
# la forme historique écrivait déjà en unique.
.paquet_lignage_profil <- function(projections, id, version) {
  lignes <- Filter(function(x) is.data.frame(x) && nrow(x),
    lapply(projections, function(p) p$lineage))
  if (!length(lignes)) return(.profil_lignage_vide())
  lignage <- unique(do.call(rbind, lapply(lignes, function(x) x[
    c("comparison_context", "group_id", "territory_type", "facet_id",
      "source_id", "vintage_id")])))
  data.frame(
    resource_id = rep(id, nrow(lignage)),
    content_version = rep(version, nrow(lignage)),
    bloc_key = rep("0", nrow(lignage)),
    comparison_context = as.character(lignage$comparison_context),
    group_id = as.character(lignage$group_id),
    cohort_type = as.character(lignage$territory_type),
    source_id = as.character(lignage$source_id),
    vintage_id = as.character(lignage$vintage_id),
    stringsAsFactors = FALSE)
}

# La preuve : au point de comparaison déclaré, le paquet est identique à la
# comparaison que l'artefact porte déjà (groupe, comptes, positions, lignage).
.preuve_point_declare_profil <- function(comparaison, groupes, territoires,
                                        lignage, pos0, point, id) {
  echec <- function(partie)
    stop("Packed profile comparison at the declared point differs from the ",
         "comparison the artefact carries (", partie, "): ", id, call. = FALSE)
  attendus <- comparaison$groups
  if (is.data.frame(attendus) && nrow(attendus)) {
    if (any(as.character(attendus$detail_key) != point$detail) ||
        any(attendus$sex_key != point$sex))
      echec("declared point")
    cles <- paste(attendus$comparison_context, attendus$group_id,
                  attendus$territory_type, sep = "\r")
    paquet <- groupes[match(cles, paste(groupes$comparison_context,
      groupes$group_id, groupes$cohort_type, sep = "\r")), , drop = FALSE]
    if (anyNA(paquet$group_id) || anyDuplicated(cles) ||
        nrow(groupes) != length(unique(cles)) ||
        !identical(as.character(attendus$statistic), as.character(paquet$statistic)) ||
        !identical(as.numeric(attendus$median),
                   vapply(paquet$statistic_values, function(v) as.numeric(v[[pos0]]),
                          numeric(1))) ||
        !identical(as.integer(attendus$member_count), as.integer(paquet$member_count)) ||
        !identical(as.integer(attendus$eligible_count), as.integer(paquet$eligible_count)) ||
        !identical(as.integer(attendus$missing_count), as.integer(paquet$missing_count)) ||
        !identical(as.integer(attendus$lineage_source_count),
                   as.integer(paquet$lineage_source_count)))
      echec("groups")
  } else if (nrow(groupes)) echec("groups")
  attendus <- comparaison$territories
  if (is.data.frame(attendus) && nrow(attendus)) {
    if (any(as.character(attendus$detail_key) != point$detail) ||
        any(attendus$sex_key != point$sex))
      echec("declared point")
    cles <- paste(attendus$comparison_context, attendus$group_id,
                  attendus$territory_type, attendus$territory_id, sep = "\r")
    paquet <- territoires[match(cles, paste(territoires$comparison_context,
      territoires$group_id, territoires$cohort_type, territoires$territory_id,
      sep = "\r")), , drop = FALSE]
    extraire <- function(colonne, type) vapply(paquet[[colonne]],
      function(v) type(v[[pos0]]), type(1))
    if (anyNA(paquet$territory_id) || anyDuplicated(cles) ||
        nrow(territoires) != length(unique(cles)) ||
        !identical(as.numeric(attendus$value), extraire("values", as.numeric)) ||
        !identical(as.character(attendus$status),
                   CELLULE_STATUTS[extraire("statuses", as.integer)]) ||
        !identical(as.integer(attendus$rank), extraire("ranks", as.integer)) ||
        !identical(as.integer(attendus$tie_count), extraire("tie_counts", as.integer)) ||
        !identical(as.integer(attendus$rank_size), extraire("rank_sizes", as.integer)))
      echec("territories")
  } else if (nrow(territoires)) echec("territories")
  attendus <- comparaison$lineage
  cles_attendues <- if (is.data.frame(attendus) && nrow(attendus))
    paste(attendus$comparison_context, attendus$group_id, attendus$territory_type,
          attendus$facet_id, attendus$source_id, attendus$vintage_id, sep = "\r") else
    character()
  cles_paquet <- paste(lignage$comparison_context, lignage$group_id,
                       lignage$cohort_type, id, lignage$source_id,
                       lignage$vintage_id, sep = "\r")
  if (!setequal(cles_attendues, cles_paquet) || anyDuplicated(cles_paquet))
    echec("lineage")
  invisible(TRUE)
}

convertir_profil_cellules <- function(artefact) {
  if (!is.list(artefact) ||
      !identical(as.character(artefact$forme), "declared_profile") ||
      !is.list(artefact$contenu))
    stop("The declared-profile Cellule converter requires a declared_profile ",
         "Artefact de ressource", call. = FALSE)
  id <- as.character(artefact$ressource)
  version <- as.character(artefact$version)
  valider_identite_ressource(id)
  if (!is.character(version) || length(version) != 1L || is.na(version) || !nzchar(version))
    stop("The Cellule converter requires a published resource version", call. = FALSE)
  contenu <- artefact$contenu
  descripteur <- .profil_liste(contenu$descriptor, id)
  # Un profil emprunté n'a pas de comparaison propre : il ne porte aucun Bloc,
  # comme une forme sans convertisseur, et `apply --to-cellules` le refuse alors
  # avec `cellules_absentes` au lieu d'écrire un magasin incomplet. Le DPE est
  # traité par PR C (#1340), jamais stocké en emprunt.
  emprunt <- descripteur$comparison_scalar
  if (length(emprunt) && !is.na(emprunt[[1L]]) && nzchar(as.character(emprunt[[1L]])))
    return(NULL)

  faits_artefact <- contenu$faits
  if (!is.list(faits_artefact) || !is.data.frame(faits_artefact$facts) ||
      !is.data.frame(faits_artefact$axes))
    stop("Declared profile artefact is missing its facts or axes grain",
         call. = FALSE)
  facts <- faits_artefact$facts
  requis <- c("territory_id", "territory_type", "detail", "sex", "value", "status")
  if (!all(requis %in% names(facts)))
    stop("Declared profile facts are missing: ",
         paste(setdiff(requis, names(facts)), collapse = ", "), call. = FALSE)
  details <- .profil_axe(faits_artefact$axes, "detail")
  sexes <- .profil_axe(faits_artefact$axes, "sex")
  if (!nrow(details)) stop("Declared profile declares no detail axis", call. = FALSE)
  autres <- setdiff(unique(as.character(faits_artefact$axes$axis_name)),
                    c("detail", "sex"))
  if (length(autres))
    stop("Declared profile axis is neither detail nor sex: ",
         paste(autres, collapse = ", "), call. = FALSE)
  positions <- .profil_positions(details, sexes)
  longueur <- length(positions)
  position_detail <- vapply(positions, function(p) as.character(p$detail), character(1))
  position_sexe <- vapply(positions, function(p) as.character(p$sex %||% ""), character(1))
  position_cle <- paste(position_detail, position_sexe, sep = "\r")
  if (anyDuplicated(position_cle))
    stop("Declared profile axis repeats a position", call. = FALSE)
  position_cellule <- vapply(positions, cle_cellule, character(1))

  facts$territory_id <- as.character(facts$territory_id)
  facts$territory_type <- as.character(facts$territory_type)
  facts$detail <- as.character(facts$detail)
  facts$sex <- as.character(facts$sex)
  if (anyNA(facts[c("territory_id", "territory_type", "detail", "sex")]))
    stop("Declared profile fact has an incomplete coordinate", call. = FALSE)
  if (any(!facts$detail %in% position_detail))
    stop("Declared profile fact refers to an undeclared detail", call. = FALSE)
  if (any(!facts$sex %in% (if (nrow(sexes)) position_sexe else "")))
    stop("Declared profile fact refers to an undeclared sex", call. = FALSE)
  statuts <- as.character(facts$status)
  if (anyNA(statuts) || any(!statuts %in% CELLULE_STATUTS))
    stop("Profile fact status is outside the Statut de Cellule set", call. = FALSE)
  if (any((statuts == "measured") != !is.na(facts$value)))
    stop("A profile value must exist if and only if the Cellule is measured",
         call. = FALSE)
  position_de <- match(paste(facts$detail, facts$sex, sep = "\r"), position_cle)
  # Grille dense : chaque territoire porte EXACTEMENT une ligne par position.
  cle_territoire <- paste(facts$territory_type, facts$territory_id, sep = "\r")
  par_territoire <- split(seq_len(nrow(facts)), cle_territoire)
  for (indices in par_territoire) {
    if (length(indices) != longueur ||
        !setequal(position_de[indices], seq_len(longueur)))
      stop("Dense profile has missing or extra coordinates for territory ",
           facts$territory_id[[indices[[1L]]]], call. = FALSE)
  }

  provenance <- contenu$provenance
  if (!is.data.frame(provenance) ||
      !all(c("indicator_id", "territory_id", "detail_key", "sex_key",
             "source_id", "vintage_id") %in% names(provenance)))
    stop("Declared profile artefact is missing its provenance grain",
         call. = FALSE)
  provenance_par_cellule <- split(
    paste(provenance$source_id, provenance$vintage_id, sep = "\r"),
    paste(provenance$territory_id, provenance$detail_key, provenance$sex_key,
          sep = "\r"))

  blocs <- list(); sources_blocs <- list(); verif_provenance <- list()
  for (indices in par_territoire) {
    indices <- indices[order(position_de[indices])]
    signature <- vapply(indices, function(i) {
      paires <- provenance_par_cellule[[paste(facts$territory_id[[i]],
        facts$detail[[i]], facts$sex[[i]], sep = "\r")]]
      if (is.null(paires) || !length(paires))
        stop("Declared profile Cellule has no provenance: ",
             facts$territory_id[[i]], call. = FALSE)
      paste(sort(unique(paires)), collapse = "\n")
    }, character(1))
    ensembles <- unique(signature)
    for (g in seq_along(ensembles)) {
      possedes <- which(signature == ensembles[[g]])
      bloc_key <- if (length(ensembles) == 1L) "0" else
        cle_cellule(list(bloc = as.character(g)))
      valeurs <- rep(NA_real_, longueur)
      etats <- rep(unname(CELLULE_STATUT_CODES[["not_published"]]), longueur)
      for (pos in possedes) {
        i <- indices[[pos]]
        valeurs[[pos]] <- as.numeric(facts$value[[i]])
        etats[[pos]] <- unname(CELLULE_STATUT_CODES[[statuts[[i]]]])
      }
      blocs[[length(blocs) + 1L]] <- data.frame(
        resource_id = id, content_version = version, bloc_key = bloc_key,
        target_id = facts$territory_id[[indices[[1L]]]],
        target_type = facts$territory_type[[indices[[1L]]]],
        axis_length = as.integer(longueur),
        values = I(list(valeurs)),
        values_boolean = I(list(NULL)),
        statuses = I(list(unname(as.integer(etats)))),
        reasons = I(list(NULL)),
        support_count = NA_real_, denominator_count = NA_real_,
        stringsAsFactors = FALSE)
      paires <- strsplit(ensembles[[g]], "\n", fixed = TRUE)[[1L]]
      sources_blocs[[length(sources_blocs) + 1L]] <- data.frame(
        resource_id = id, content_version = version,
        target_type = facts$territory_type[[indices[[1L]]]],
        target_id = facts$territory_id[[indices[[1L]]]],
        bloc_key = bloc_key,
        source_id = sub("\r.*$", "", paires),
        vintage_id = sub("^.*\r", "", paires),
        stringsAsFactors = FALSE)
      for (pos in possedes) verif_provenance[[length(verif_provenance) + 1L]] <-
        data.frame(target_id = facts$territory_id[[indices[[pos]]]],
          cellule_key = position_cellule[[pos]], bloc_key = bloc_key,
          source_id = sub("\r.*$", "", provenance_par_cellule[[paste(
            facts$territory_id[[indices[[pos]]]], facts$detail[[indices[[pos]]]],
            facts$sex[[indices[[pos]]]], sep = "\r")]]),
          vintage_id = sub("^.*\r", "", provenance_par_cellule[[paste(
            facts$territory_id[[indices[[pos]]]], facts$detail[[indices[[pos]]]],
            facts$sex[[indices[[pos]]]], sep = "\r")]]),
          stringsAsFactors = FALSE)
    }
  }
  exiger_provenance_unique(if (length(verif_provenance)) do.call(rbind, verif_provenance) else NULL)
  cellule_bloc <- if (length(blocs)) do.call(rbind, blocs) else .profil_blocs_vides()
  cellule_bloc_source <- if (length(sources_blocs)) do.call(rbind, sources_blocs) else
    .profil_bloc_sources_vides()

  comparaison <- contenu$comparison
  if (!is.list(comparaison))
    stop("Declared profile artefact carries no comparison", call. = FALSE)
  point_detail <- if (length(descripteur$comparison_detail) == 1L)
    as.character(descripteur$comparison_detail) else NA_character_
  point_sexe <- if (!nrow(sexes)) "" else if (length(descripteur$comparison_sex) == 1L)
    as.character(descripteur$comparison_sex) else NA_character_
  pos0 <- if (is.na(point_detail) || is.na(point_sexe)) NA_integer_ else
    match(paste(point_detail, point_sexe, sep = "\r"), position_cle)
  reference <- .reference_depuis_comparaison_profil(comparaison)
  if (is.null(reference)) {
    groupes <- .profil_groupes_vides()
    territoires_comp <- .profil_territoires_comparaison_vides()
    lignage <- .profil_lignage_vide()
  } else {
    if (is.na(pos0))
      stop("Declared profile comparison point is not a declared axis position",
           call. = FALSE)
    projections <- lapply(seq_len(longueur), function(pos) {
      desc <- descripteur
      desc$comparison_detail <- position_detail[[pos]]
      desc$comparison_sex <- if (nrow(sexes)) position_sexe[[pos]] else NA_character_
      project_declared_profile_comparisons(
        list(list(descriptor = desc, facts = facts, provenance = provenance)),
        reference,
        profile_content_version = as.character(
          comparaison$profile_content_version %||% NA_character_),
        reference_content_version = as.character(
          comparaison$reference_content_version %||% NA_character_))
    })
    groupes <- .paquet_groupes_profil(projections, longueur, pos0, id, version)
    territoires_comp <- .paquet_territoires_profil(projections, longueur, pos0,
                                                  id, version)
    lignage <- .paquet_lignage_profil(projections, id, version)
    .preuve_point_declare_profil(comparaison, groupes, territoires_comp, lignage,
      pos0, list(detail = point_detail, sex = point_sexe), id)
  }

  detail_axis <- lapply(seq_len(nrow(details)),
    function(i) .profil_entree_axe(details, "detail", i))
  sex_axis <- if (nrow(sexes)) lapply(seq_len(nrow(sexes)),
    function(i) .profil_entree_axe(sexes, "sex", i)) else NULL
  descripteur_publie <- descripteur
  # Les axes publiés remplacent leurs copies dans le descripteur : rien de
  # spécifique au profil dans le magasin.
  descripteur_publie$details <- NULL
  descripteur_publie$sexes <- NULL
  descripteur_publie$detail_axis <- detail_axis
  if (!is.null(sex_axis)) descripteur_publie$sex_axis <- sex_axis
  axe <- lapply(seq_len(longueur), function(pos) {
    entree <- list(detail = position_detail[[pos]])
    if (nrow(sexes)) entree$sex <- position_sexe[[pos]]
    entree
  })
  cellule_resource_descriptor <- data.frame(
    resource_id = id, content_version = version, absence_rule = "missing",
    descriptor = as.character(descripteur_cellules(descripteur_publie)),
    axis_length = as.integer(longueur),
    packed_axis = as.character(.axe_json(axe)),
    filterable_measures = "{}", stringsAsFactors = FALSE)

  list(
    cellule_bloc = cellule_bloc,
    cellule_bloc_source = cellule_bloc_source,
    cellule_comparison_group = groupes,
    cellule_comparison_territory = territoires_comp,
    cellule_comparison_source = lignage,
    cellule_resource_descriptor = cellule_resource_descriptor,
    sources = faits_artefact$datasets,
    vintages = faits_artefact$vintages)
}

# --- Observed collections ---------------------------------------------------
# Two observed collections (ADR-0050, #1225): memberships are yes-valued
# Cellules with absence rule "no" (a territory not listed is not a member);
# period/detail values are coordinates. Conversion goes through the canonical
# shape projection (projeter_artefact_collection), the single source of facts.

.collection_detail_axis <- function(categories) {
  if (!is.data.frame(categories) || !nrow(categories))
    stop("Observed collection is missing its category descriptor", call. = FALSE)
  categories <- categories[order(as.integer(categories$ordinal)), , drop = FALSE]
  details <- as.character(categories$detail_key)
  if (anyNA(details) || any(!nzchar(details)) || anyDuplicated(details))
    stop("Observed collection categories are invalid", call. = FALSE)
  lapply(seq_len(nrow(categories)), function(i) {
    entree <- list(detail = details[[i]], ordinal = as.integer(categories$ordinal[[i]]))
    if ("label" %in% names(categories)) entree$label <- as.character(categories$label[[i]])
    if ("anchor_levels" %in% names(categories))
      entree$anchor_levels <- as.character(categories$anchor_levels[[i]])
    if ("rider_label" %in% names(categories)) {
      rider <- categories$rider_label[[i]]
      if (!is.na(rider) && nzchar(as.character(rider))) entree$rider_label <- as.character(rider)
    }
    if ("clock_policy" %in% names(categories))
      entree$clock_policy <- as.character(categories$clock_policy[[i]])
    entree
  })
}

.collection_detail_bloc_key <- function(ordinal) {
  cle_cellule(list(detail = as.character(as.integer(ordinal))))
}

.collection_detail_bloc_keys <- function(ordinals) {
  vapply(as.integer(ordinals), .collection_detail_bloc_key, character(1))
}

.collection_descriptor_publie <- function(descripteur, kind, detail_axis,
                                          period_axis = NULL, extra = list()) {
  lu <- if (is.data.frame(descripteur)) as.list(descripteur[1L, , drop = FALSE])
    else if (is.list(descripteur)) descripteur else
      stop("Observed collection descriptor is invalid", call. = FALSE)
  lu$discovery <- NULL
  lu$collection_kind <- NULL
  lu$kind <- as.character(kind)
  lu$detail_axis <- detail_axis
  if (!is.null(period_axis)) lu$period_axis <- period_axis
  for (nom in names(extra)) lu[[nom]] <- extra[[nom]]
  for (champ in c("allowed_levels", "allowed_sources")) {
    if (!is.null(lu[[champ]]))
      lu[[champ]] <- I(as.character(unlist(lu[[champ]], use.names = FALSE)))
  }
  jsonlite::toJSON(lu, auto_unbox = TRUE, null = "null", digits = 17)
}

# --- Anchored membership (couverture_programmes) ----------------------------
# Each membership is a yes-valued Cellule (value_boolean=true, measured). A
# territory absent from the list is not a member: absence rule "no".
#
# Decision (evidence): convention_valant_ort is its OWN Cellule (a second
# position in the packed axis), NOT a coordinate. Evidence: it is a boolean
# attribute per membership row (territory x detail), carried by the same source
# as the membership (same vintage), and it does not identify the membership
# (identity is territory+detail). Making it a coordinate would conflate "which
# membership" with "which attribute". It applies only to categories declaring a
# rider_label (ACV, PVD); for others it is false. Both positions share the row's
# provenance, so they belong in the same Bloc (amendment D). An absent cellule
# means "no" (rule); inside a present Bloc we also store false.
convertir_collection_membres_cellules <- function(artefact, rows) {
  id <- as.character(artefact$ressource)
  version <- as.character(artefact$version)
  projection <- rows$projection
  faits <- projection$facts
  detail_axis <- .collection_detail_axis(projection$categories)
  detail_ordre <- stats::setNames(seq_along(detail_axis) - 1L,
    vapply(detail_axis, function(x) as.character(x$detail), character(1)))
  if (!is.data.frame(faits) || !nrow(faits))
    faits <- data.frame(indicator_id=character(), territory_id=character(),
      territory_type=character(), detail_key=character(),
      convention_valant_ort=logical(), source_id=character(),
      vintage_id=character(), stringsAsFactors = FALSE)
  requis <- c("territory_id", "territory_type", "detail_key",
              "convention_valant_ort", "source_id", "vintage_id")
  manquants <- setdiff(requis, names(faits))
  if (length(manquants))
    stop("Anchored membership facts are missing: ", paste(manquants, collapse = ", "), call. = FALSE)
  if (nrow(faits)) {
    if (anyNA(faits[c("territory_id","territory_type","detail_key","source_id","vintage_id")]))
      stop("Anchored membership facts have an incomplete target/detail/source", call. = FALSE)
    inconnus <- setdiff(as.character(faits$detail_key), names(detail_ordre))
    if (length(inconnus)) stop("Anchored membership fact refers to an undeclared detail", call. = FALSE)
  }
  axe <- list(list(attr = "member"), list(attr = "convention_valant_ort"))
  n <- nrow(faits)
  ord <- unname(detail_ordre[as.character(faits$detail_key)])
  blocs <- data.frame(
    resource_id = rep(id, n), content_version = rep(version, n),
    bloc_key = .collection_detail_bloc_keys(ord),
    target_id = as.character(faits$territory_id),
    target_type = as.character(faits$territory_type),
    axis_length = rep(2L, n),
    values = I(lapply(seq_len(n), function(i) c(1, as.numeric(isTRUE(faits$convention_valant_ort[[i]]))))),
    values_boolean = I(rep(list(NULL), n)),
    statuses = I(rep(list(as.integer(c(unname(CELLULE_STATUT_CODES[["measured"]]),
                                        unname(CELLULE_STATUT_CODES[["measured"]])))), n)),
    reasons = I(rep(list(NULL), n)),
    support_count = rep(NA_real_, n), denominator_count = rep(NA_real_, n),
    n_addresses = rep(NA_real_, n), n_observed = rep(NA_real_, n),
    n_typequ = rep(NA_integer_, n), coverage_status = rep(NA_character_, n),
    stringsAsFactors = FALSE)
  if (n) {
    ordre <- order(blocs$target_type, blocs$target_id, ord)
    blocs <- blocs[ordre, , drop = FALSE]
    faits <- faits[ordre, , drop = FALSE]
  }
  bloc_source <- if (!nrow(faits)) .cellules_vide(
    c("resource_id","content_version","target_type","target_id","bloc_key","source_id","vintage_id")
  ) else data.frame(
    resource_id = blocs$resource_id, content_version = blocs$content_version,
    target_type = blocs$target_type, target_id = blocs$target_id,
    bloc_key = blocs$bloc_key,
    source_id = as.character(faits$source_id), vintage_id = as.character(faits$vintage_id),
    stringsAsFactors = FALSE)

  list(
    cellule_bloc = blocs,
    cellule_bloc_source = bloc_source,
    cellule_comparison_group = .cellules_vide(
      c("resource_id","content_version","bloc_key","comparison_context","group_id","cohort_type","statistic","statistic_values","statuses","member_count","eligible_count","missing_count","lineage_source_count","axis_length","n_addresses","n_observed","n_typequ","coverage_status"),
      c(rep("character",7L), "liste","liste", rep("integer",5L), "numeric","numeric","integer","character")),
    cellule_comparison_territory = .cellules_vide(
      c("resource_id","content_version","bloc_key","comparison_context","group_id","cohort_type","territory_id","values","statuses","ranks","tie_counts","rank_sizes","axis_length"),
      c(rep("character",7L), rep("liste",5L), "integer")),
    cellule_comparison_source = .cellules_vide(
      c("resource_id","content_version","bloc_key","comparison_context","group_id","cohort_type","source_id","vintage_id")),
    cellule_resource_descriptor = data.frame(
      resource_id = id, content_version = version, absence_rule = "no",
      descriptor = as.character(.collection_descriptor_publie(
        rows$projection$descriptor, "anchored_membership", detail_axis,
        extra = list(packed_axis_kind = "membership_attributes",
                     attributes = lapply(axe, function(x) x$attr),
                     publication_resource_id = id))),
      axis_length = 2L, packed_axis = as.character(.axe_json(axe)),
      filterable_measures = "{}", stringsAsFactors = FALSE),
    sources = rows$projection$datasets, vintages = rows$projection$vintages)
}

# --- Period/detail (subventions_par_domaine) --------------------------------
# One fact = (territory, detail, period) -> numeric value. Detail and period
# are coordinates (in the Bloc key, compact grammar). Absence = "missing"
# (sparse observed: no record, never zero). Axis length 1 (no packed axis):
# both coordinates vary and comparison carries per-detail counts.
convertir_collection_periode_detail_cellules <- function(artefact, rows) {
  id <- as.character(artefact$ressource)
  version <- as.character(artefact$version)
  projection <- rows$projection
  faits <- projection$facts
  detail_axis <- .collection_detail_axis(projection$categories)
  detail_ordre <- stats::setNames(seq_along(detail_axis) - 1L,
    vapply(detail_axis, function(x) as.character(x$detail), character(1)))
  if (!is.data.frame(faits) || !nrow(faits))
    faits <- data.frame(indicator_id=character(), territory_id=character(),
      territory_type=character(), detail_key=character(),
      observation_period=character(), value=numeric(),
      source_id=character(), vintage_id=character(), stringsAsFactors = FALSE)
  requis <- c("territory_id","territory_type","detail_key","observation_period","value","source_id","vintage_id")
  manquants <- setdiff(requis, names(faits))
  if (length(manquants)) stop("Period/detail facts are missing: ", paste(manquants, collapse = ", "), call. = FALSE)
  if (nrow(faits)) {
    if (anyNA(faits[c("territory_id","territory_type","detail_key","observation_period","source_id","vintage_id")]))
      stop("Period/detail facts have an incomplete coordinate/source", call. = FALSE)
    inconnus <- setdiff(as.character(faits$detail_key), names(detail_ordre))
    if (length(inconnus)) stop("Period/detail fact refers to an undeclared detail", call. = FALSE)
    if (any(!is.finite(as.numeric(faits$value)))) stop("Period/detail fact value is not finite", call. = FALSE)
  }

  axe <- axe_packee()
  n <- nrow(faits)
  bloc_keys <- if (n) vapply(seq_len(n), function(i)
    cle_cellule(list(detail = as.character(as.integer(detail_ordre[[as.character(faits$detail_key[[i]])]])),
                     observation_period = as.character(faits$observation_period[[i]]))), character(1)) else character()
  blocs <- data.frame(
    resource_id = rep(id, n), content_version = rep(version, n), bloc_key = bloc_keys,
    target_id = as.character(faits$territory_id), target_type = as.character(faits$territory_type),
    axis_length = rep(1L, n),
    values = I(lapply(as.numeric(faits$value), function(v) v)),
    values_boolean = I(rep(list(NULL), n)),
    statuses = I(rep(list(unname(CELLULE_STATUT_CODES[["measured"]])), n)),
    reasons = I(rep(list(NULL), n)),
    support_count = rep(NA_real_, n), denominator_count = rep(NA_real_, n),
    n_addresses = rep(NA_real_, n), n_observed = rep(NA_real_, n),
    n_typequ = rep(NA_integer_, n), coverage_status = rep(NA_character_, n),
    stringsAsFactors = FALSE)
  bloc_source <- if (!n) .cellules_vide(
    c("resource_id","content_version","target_type","target_id","bloc_key","source_id","vintage_id")
  ) else data.frame(
    resource_id = blocs$resource_id, content_version = blocs$content_version,
    target_type = blocs$target_type, target_id = blocs$target_id, bloc_key = blocs$bloc_key,
    source_id = as.character(faits$source_id), vintage_id = as.character(faits$vintage_id),
    stringsAsFactors = FALSE)

  comparaison <- rows$comparison
  groupes <- .cellules_vide(
    c("resource_id","content_version","bloc_key","comparison_context","group_id","cohort_type","statistic","statistic_values","statuses","member_count","eligible_count","missing_count","lineage_source_count","axis_length","n_addresses","n_observed","n_typequ","coverage_status"),
    c(rep("character",7L), "liste","liste", rep("integer",5L), "numeric","numeric","integer","character"))
  territoires_comp <- .cellules_vide(
    c("resource_id","content_version","bloc_key","comparison_context","group_id","cohort_type","territory_id","values","statuses","ranks","tie_counts","rank_sizes","axis_length"),
    c(rep("character",7L), rep("liste",5L), "integer"))
  sources_comp <- .cellules_vide(
    c("resource_id","content_version","bloc_key","comparison_context","group_id","cohort_type","source_id","vintage_id"))
  bloc_key_comparaison <- function(detail, period) {
    cle_cellule(list(detail = as.character(as.integer(detail_ordre[[as.character(detail)]])),
                     observation_period = as.character(period)))
  }
  if (is.list(comparaison) && is.data.frame(comparaison$groups) && nrow(comparaison$groups)) {
    g <- comparaison$groups
    groupes <- data.frame(
      resource_id = rep(id, nrow(g)), content_version = rep(version, nrow(g)),
      bloc_key = vapply(seq_len(nrow(g)), function(i) bloc_key_comparaison(g$detail_key[[i]], g$observation_period[[i]]), character(1)),
      comparison_context = as.character(g$comparison_context), group_id = as.character(g$group_id),
      cohort_type = as.character(g$territory_type), statistic = as.character(g$statistic),
      statistic_values = I(lapply(as.numeric(g$median), function(v) v)),
      statuses = I(lapply(as.numeric(g$median), function(v) unname(CELLULE_STATUT_CODES[[if (is.na(v)) "not_available" else "measured"]]))),
      member_count = as.integer(g$member_count), eligible_count = as.integer(g$eligible_count),
      missing_count = as.integer(g$missing_count), lineage_source_count = as.integer(g$lineage_source_count),
      axis_length = rep(1L, nrow(g)), n_addresses = rep(NA_real_, nrow(g)), n_observed = rep(NA_real_, nrow(g)),
      n_typequ = rep(NA_integer_, nrow(g)), coverage_status = rep(NA_character_, nrow(g)), stringsAsFactors = FALSE)
  }
  if (is.list(comparaison) && is.data.frame(comparaison$territories) && nrow(comparaison$territories)) {
    t <- comparaison$territories
    statuts_t <- as.character(t$status)
    if (any(!statuts_t %in% CELLULE_STATUTS)) stop("Collection comparison status is outside the Statut de Cellule set", call. = FALSE)
    territoires_comp <- data.frame(
      resource_id = rep(id, nrow(t)), content_version = rep(version, nrow(t)),
      bloc_key = vapply(seq_len(nrow(t)), function(i) bloc_key_comparaison(t$detail_key[[i]], t$observation_period[[i]]), character(1)),
      comparison_context = as.character(t$comparison_context), group_id = as.character(t$group_id),
      cohort_type = as.character(t$territory_type), territory_id = as.character(t$territory_id),
      values = I(lapply(as.numeric(t$value), function(v) v)),
      statuses = I(lapply(statuts_t, function(s) unname(CELLULE_STATUT_CODES[[s]]))),
      ranks = I(lapply(as.integer(t$rank), function(v) v)),
      tie_counts = I(lapply(as.integer(t$tie_count), function(v) v)),
      rank_sizes = I(lapply(as.integer(t$rank_size), function(v) v)),
      axis_length = rep(1L, nrow(t)), stringsAsFactors = FALSE)
  }
  if (is.list(comparaison) && is.data.frame(comparaison$lineage) && nrow(comparaison$lineage)) {
    l <- comparaison$lineage
    sources_comp <- data.frame(
      resource_id=rep(id, nrow(l)), content_version=rep(version, nrow(l)),
      bloc_key=vapply(seq_len(nrow(l)), function(i) bloc_key_comparaison(l$detail_key[[i]], l$observation_period[[i]]), character(1)),
      comparison_context=as.character(l$comparison_context), group_id=as.character(l$group_id),
      cohort_type=as.character(l$territory_type), source_id=as.character(l$source_id),
      vintage_id=as.character(l$vintage_id), stringsAsFactors = FALSE)
  }

  list(
    cellule_bloc = blocs,
    cellule_bloc_source = bloc_source,
    cellule_comparison_group = groupes,
    cellule_comparison_territory = territoires_comp,
    cellule_comparison_source = sources_comp,
    cellule_resource_descriptor = data.frame(
      resource_id = id, content_version = version, absence_rule = "missing",
      descriptor = as.character(.collection_descriptor_publie(
        rows$projection$descriptor, "period_detail", detail_axis,
        period_axis = sort(unique(as.character(faits$observation_period))),
        extra = list(publication_resource_id = id))),
      axis_length = 1L, packed_axis = "[{}]",
      filterable_measures = "{}", stringsAsFactors = FALSE),
    sources = rows$projection$datasets, vintages = rows$projection$vintages)
}

convertir_collection_cellules <- function(artefact) {
  if (!is.list(artefact) || !identical(as.character(artefact$forme), "observed_collection") ||
      !is.list(artefact$contenu))
    stop("The observed-collection Cellule converter requires an observed_collection Artefact de ressource", call. = FALSE)
  id <- as.character(artefact$ressource)
  version <- as.character(artefact$version)
  valider_identite_ressource(id)
  if (!is.character(version) || length(version) != 1L || is.na(version) || !nzchar(version))
    stop("The Cellule converter requires a published resource version", call. = FALSE)
  rows <- projeter_artefact_collection(artefact)
  kind <- as.character(rows$projection$descriptor$kind %||% "")
  if (identical(kind, "anchored_membership")) return(convertir_collection_membres_cellules(artefact, rows))
  if (identical(kind, "period_detail")) return(convertir_collection_periode_detail_cellules(artefact, rows))
  stop("Unknown observed collection kind: ", kind, call. = FALSE)
}

# Une entrée par forme, quand sa conversion existe. Ajouter une ressource à ce
# magasin = ajouter son convertisseur ici ; rien d'autre ne change.
CONVERTISSEURS_CELLULES <- list(scalar = convertir_scalaire_cellules,
                                declared_profile = convertir_profil_cellules,
                                aedar = convertir_aedar_cellules,
                                observed_collection = convertir_collection_cellules)

# Les Blocs d'un artefact, ou NULL quand la forme n'a pas encore de convertisseur
# (les ressources restent alors dans leurs tables de forme).
cellules_artefact <- function(ressource, forme, version, contenu) {
  convertisseur <- CONVERTISSEURS_CELLULES[[as.character(forme)]]
  if (is.null(convertisseur)) return(NULL)
  convertisseur(list(ressource = as.character(ressource),
                     version = as.character(version),
                     forme = as.character(forme), contenu = contenu))
}
