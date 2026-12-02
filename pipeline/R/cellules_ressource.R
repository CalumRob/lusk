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

# La clé d'un Bloc = la clé de Cellule sans la coordonnée packée. Pour un Bloc de
# longueur 1 sans axe, c'est la clé de la Cellule elle-même.
cle_bloc <- function(cle, coordonnees_packees = character()) {
  if (!length(coordonnees_packees)) return(cle)
  morceaux <- strsplit(cle, ".", fixed = TRUE)[[1L]]
  gardes <- morceaux[!vapply(morceaux, function(m)
    any(startsWith(m, paste0(coordonnees_packees, ":"))), logical(1))]
  if (!length(gardes)) return("0")
  bloc <- paste(gardes, collapse = ".")
  if (!grepl(CELLULE_CLE_GRAMMAIRE, bloc, perl = TRUE))
    stop("Bloc key must follow the compact store grammar: ", bloc, call. = FALSE)
  bloc
}

.cellules_vide <- function(champs, types = rep("character", length(champs))) {
  as.data.frame(stats::setNames(lapply(types, function(type) switch(type,
    character = character(), numeric = numeric(), integer = integer(),
    liste = I(list()))), champs), stringsAsFactors = FALSE)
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

  bloc_source <- data.frame(
    resource_id = rep(id, nrow(provenance)),
    content_version = rep(version, nrow(provenance)),
    target_id = as.character(provenance$territory_id),
    bloc_key = rep(cle, nrow(provenance)),
    source_id = as.character(provenance$source_id),
    vintage_id = as.character(provenance$vintage_id),
    stringsAsFactors = FALSE)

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

# Une entrée par forme, quand sa conversion existe. Ajouter une ressource à ce
# magasin = ajouter son convertisseur ici ; rien d'autre ne change.
CONVERTISSEURS_CELLULES <- list(scalar = convertir_scalaire_cellules)

# Les Blocs d'un artefact, ou NULL quand la forme n'a pas encore de convertisseur
# (les ressources restent alors dans leurs tables de forme).
cellules_artefact <- function(ressource, forme, version, contenu) {
  convertisseur <- CONVERTISSEURS_CELLULES[[as.character(forme)]]
  if (is.null(convertisseur)) return(NULL)
  convertisseur(list(ressource = as.character(ressource),
                     version = as.character(version),
                     forme = as.character(forme), contenu = contenu))
}
