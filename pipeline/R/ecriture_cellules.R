# Écriture du magasin de Blocs de Cellules (ADR-0050, #1216/#1262) -------------
# L'UNIQUE écrivain du magasin, quelle que soit la forme de la ressource : il
# reçoit les Blocs déjà construits avec l'Artefact de ressource et ne connaît
# aucune forme. Une seule transaction couvre le pointeur de registre, les lignes
# de la nouvelle version et la suppression des précédentes (ADR-0050 décision 4) :
# aucun lecteur ne voit un mélange. Il possède aussi la SUPPRESSION des lignes
# d'une ressource qui quitte le magasin (`apply --to-legacy`, #1241), dans la
# transaction de l'appelant.
#
# La loi par élément (« une valeur ssi mesurée », statut dans le jeu fermé,
# longueurs = cardinalité de l'axe, valeur finie) est vérifiée ICI, sur les
# matrices, AVANT toute sérialisation (ADR-0050 amendement C). Le COPY reste
# groupé : un littéral de tableau par Bloc, jamais un formatage par élément.

# Littéraux PostgreSQL construits en bloc depuis les listes du convertisseur.
# Le formatage des éléments est fait UNE fois sur le vecteur aplati de tous les
# Blocs ; seule la mise entre accolades reste par Bloc. Jamais un `sprintf` par
# élément dans une boucle R (ADR-0050 amendement C, #1254).
.litteraux_groupes <- function(xs, formater) {
  longueurs <- lengths(xs)
  sortie <- rep(NA_character_, length(xs))
  garnis <- which(longueurs > 0L)
  if (!length(garnis)) return(sortie)
  aplati <- unlist(xs[garnis], use.names = FALSE)
  texte <- formater(aplati)
  fins <- cumsum(longueurs[garnis])
  debuts <- fins - longueurs[garnis] + 1L
  sortie[garnis] <- vapply(seq_along(garnis), function(i)
    paste0("{", paste(texte[debuts[[i]]:fins[[i]]], collapse = ","), "}"),
    character(1))
  sortie
}

.litteraux_nombres <- function(xs) .litteraux_groupes(xs, function(v)
  ifelse(is.na(v), "NULL", sprintf("%.17g", as.numeric(v))))

.litteraux_logiques <- function(xs) .litteraux_groupes(xs, function(v)
  ifelse(is.na(v), "NULL", ifelse(as.logical(v), "true", "false")))

.litteraux_entiers <- function(xs) .litteraux_groupes(xs, function(v)
  ifelse(is.na(v), "NULL", as.character(as.integer(v))))

.litteraux_textes <- function(xs) .litteraux_groupes(xs, function(v)
  ifelse(is.na(v), "NULL",
         paste0('"', gsub('(["\\\\])', '\\\\\\1', as.character(v)), '"')))

# Une entrée (un Bloc) : même sortie que les précédents littéraux unitaires.
.litteral_nombres <- function(x) .litteraux_nombres(list(x))[[1L]]
.litteral_logiques <- function(x) .litteraux_logiques(list(x))[[1L]]
.litteral_entiers <- function(x) .litteraux_entiers(list(x))[[1L]]
.litteral_textes <- function(x) .litteraux_textes(list(x))[[1L]]

# L'invariant par élément. `valeurs`/`membres` sont des listes de vecteurs,
# `etats` une liste de codes, `motifs` une liste (ou NULL). Une longueur nulle
# n'est jamais un Bloc : chaque entrée doit avoir `axis_length` éléments.
verifier_blocs_cellules <- function(valeurs, membres, etats, motifs, axis_length) {
  n <- length(etats)
  if (length(valeurs) != n || length(membres) != n || length(motifs) != n)
    stop("Bloc layers must have the same number of rows", call. = FALSE)
  for (i in seq_len(n)) {
    statuts <- etats[[i]]
    if (anyNA(statuts) || any(!statuts %in% CELLULE_STATUT_CODES))
      stop("Bloc status is outside the Statut de Cellule set", call. = FALSE)
    nombre <- valeurs[[i]]
    membre <- membres[[i]]
    if (is.null(nombre) == is.null(membre))
      stop("A Bloc carries exactly one typed value array", call. = FALSE)
    element <- if (!is.null(nombre)) nombre else membre
    if (length(element) != axis_length[[i]] || length(statuts) != axis_length[[i]])
      stop("Bloc values/statuses length differs from the declared axis", call. = FALSE)
    if (is.null(membre) && any(is.nan(element) | !is.finite(element) & !is.na(element)))
      stop("A measured value must be finite", call. = FALSE)
    mesure <- statuts == unname(CELLULE_STATUT_CODES[["measured"]])
    if (any(is.na(element) != !mesure))
      stop("A value must exist if and only if the Cellule is measured", call. = FALSE)
    if (!is.null(motifs[[i]])) {
      if (length(motifs[[i]]) != length(statuts))
        stop("Bloc reasons length differs from the declared axis", call. = FALSE)
      if (any(!is.na(motifs[[i]]) & !nzchar(trimws(motifs[[i]]))))
        stop("A Bloc reason must be non-blank", call. = FALSE)
    }
  }
  invisible(TRUE)
}

.ecrire_cellules_descripteur <- function(con, descripteur) {
  for (i in seq_len(nrow(descripteur)))
    DBI::dbExecute(con, paste0(
      "INSERT INTO cellule_resource_descriptor(resource_id,content_version,",
      "absence_rule,descriptor,axis_length,packed_axis,filterable_measures) ",
      "VALUES($1,$2,$3,$4::jsonb,$5::smallint,$6::jsonb,$7::text[])"),
      params = list(as.character(descripteur$resource_id[[i]]),
                    as.character(descripteur$content_version[[i]]),
                    as.character(descripteur$absence_rule[[i]]),
                    as.character(descripteur$descriptor[[i]]),
                    as.integer(descripteur$axis_length[[i]]),
                    as.character(descripteur$packed_axis[[i]]),
                    as.character(descripteur$filterable_measures[[i]])))
  invisible(TRUE)
}

# Un COPY par table : les littéraux de tableau sont construits en bloc, une ligne
# par Bloc (jamais un INSERT par élément).
.lignes_blocs <- function(blocs) {
  lignes <- data.frame(
    resource_id = as.character(blocs$resource_id),
    content_version = as.character(blocs$content_version),
    bloc_key = as.character(blocs$bloc_key),
    target_id = as.character(blocs$target_id),
    target_type = as.character(blocs$target_type),
    axis_length = as.integer(blocs$axis_length),
    values = .litteraux_nombres(blocs$values),
    values_boolean = .litteraux_logiques(blocs$values_boolean),
    statuses = .litteraux_entiers(blocs$statuses),
    reasons = .litteraux_textes(blocs$reasons),
    support_count = blocs$support_count,
    denominator_count = blocs$denominator_count,
    stringsAsFactors = FALSE)
  # Les colonnes de preuve n'existent que pour une ressource qui les publie ;
  # un `NULL` dans `data.frame()` n'est pas une colonne absente mais une
  # colonne de longueur zéro (le scalaire n'en publie aucune).
  for (colonne in c("n_addresses", "n_observed", "n_typequ", "coverage_status"))
    if (!is.null(blocs[[colonne]])) lignes[[colonne]] <- blocs[[colonne]]
  lignes
}

.ecrire_blocs <- function(con, blocs) {
  verifier_blocs_cellules(blocs$values, blocs$values_boolean, blocs$statuses,
                          blocs$reasons, blocs$axis_length)
  lignes <- .lignes_blocs(blocs)
  DBI::dbWriteTable(con, "cellule_bloc", lignes, append = TRUE, row.names = FALSE)
  invisible(TRUE)
}

.ecrire_cellules_blocs <- function(con, rows) {
  if (!nrow(rows$cellule_bloc_source)) return(invisible(TRUE))
  DBI::dbWriteTable(con, "cellule_bloc_source", rows$cellule_bloc_source,
                    append = TRUE, row.names = FALSE)
  invisible(TRUE)
}

.ecrire_cellules_comparaison <- function(con, rows) {
  groupes <- rows$cellule_comparison_group
  if (nrow(groupes)) {
    groupes$statistic_values <- .litteraux_nombres(groupes$statistic_values)
    if ("statuses" %in% names(groupes))
      groupes$statuses <- .litteraux_entiers(groupes$statuses)
    DBI::dbWriteTable(con, "cellule_comparison_group", groupes, append = TRUE,
                      row.names = FALSE)
  }
  territoires <- rows$cellule_comparison_territory
  if (nrow(territoires)) {
    limites <- c(values = .litteraux_nombres, statuses = .litteraux_entiers,
                 ranks = .litteraux_entiers, tie_counts = .litteraux_entiers,
                 rank_sizes = .litteraux_entiers)
    for (colonne in names(limites))
      territoires[[colonne]] <- limites[[colonne]](territoires[[colonne]])
    DBI::dbWriteTable(con, "cellule_comparison_territory", territoires,
                      append = TRUE, row.names = FALSE)
  }
  lignage <- rows$cellule_comparison_source
  if (nrow(lignage))
    DBI::dbWriteTable(con, "cellule_comparison_source", lignage, append = TRUE,
                      row.names = FALSE)
  invisible(TRUE)
}

# La SEULE suppression des lignes du magasin pour une ressource : le remplacement
# de la version vivante et le retour de la ressource vers les tables de sa forme
# (#1241) passent tous deux par ici. Aucun autre code n'écrit un DELETE sur ces
# tables.
#
# Une ressource stockée peut porter plusieurs identifiants de lecture (ADR-0050
# décision 9) : le sien et ceux de ses identités déclarées, rattachés par
# `descriptor->>'publication_resource_id'`. Tous ses Blocs partent ensemble.
.ressources_magasin <- function(con, ressource) {
  lignes <- DBI::dbGetQuery(con, paste0(
    "SELECT DISTINCT resource_id FROM cellule_resource_descriptor ",
    "WHERE resource_id=$1 OR descriptor->>'publication_resource_id'=$1"),
    params = list(as.character(ressource)))
  sort(unique(c(as.character(ressource),
                if (is.data.frame(lignes) && nrow(lignes)) as.character(lignes$resource_id))))
}

.supprimer_lignes_cellules <- function(con, ressource) {
  for (identifiant in .ressources_magasin(con, ressource))
    for (table in CELLULE_TABLES)
      DBI::dbExecute(con, paste0("DELETE FROM ", table, " WHERE resource_id=$1"),
                     params = list(identifiant))
  invisible(TRUE)
}

# Le retour d'une ressource vers les tables de sa forme (`apply --to-legacy`,
# #1241) supprime ses Blocs DANS LA TRANSACTION de l'appelant : le pointeur de
# registre est écrit par le magasin qui sert désormais la ressource (l'adaptateur
# de la forme), jamais ici. Aucun retour implicite : `apply` n'appelle cette
# fonction que pour une ressource nommée par l'opérateur avec --to-legacy.
supprimer_cellules <- function(con, ressource) {
  valider_identite_ressource(ressource)
  verifier_magasin_blocs(con, "apply --to-legacy")
  publication_transaction(con, .supprimer_lignes_cellules(con, ressource))
}

remplacer_cellules <- function(con, ressource, rows = NULL, version = NULL,
                               retire = FALSE, forme = NULL,
                               reference_content_version = NULL, ...) {
  valider_identite_ressource(ressource)
  verifier_magasin_blocs(con, "apply --to-cellules")
  if (!is.character(forme) || length(forme) != 1L || is.na(forme) ||
      !forme %in% names(REGISTRE_FORMES_RESSOURCE))
    stop("The Cellule writer requires the resource's declared shape", call. = FALSE)
  if (!is.character(version) || length(version) != 1L || is.na(version) ||
      !nzchar(version))
    stop("The Cellule writer requires a published resource version", call. = FALSE)
  publication_transaction(con, {
    # Pointeur d'abord : le descripteur référence la ligne de registre, et le
    # basculement du pointeur fait partie de cette transaction.
    ecrire_registre_ressource(con, ressource, forme, version,
      reference_content_version = reference_content_version,
      retired = isTRUE(retire), storage = "cellule")
    .supprimer_lignes_cellules(con, ressource)
    if (isTRUE(retire))
      return(invisible(list(ressource = ressource, operation = "retire")))
    if (!is.list(rows) || !all(CELLULE_TABLES %in% names(rows)))
      stop("Cellule rows are incomplete", call. = FALSE)
    identifiants <- character()
    for (table in CELLULE_TABLES) {
      lignes <- rows[[table]]
      if (!is.data.frame(lignes) || !nrow(lignes)) next
      if (!"resource_id" %in% names(lignes) ||
          anyNA(lignes$resource_id) || any(!nzchar(as.character(lignes$resource_id))))
        stop("Cellule rows must name their stored resource", call. = FALSE)
      identifiants <- c(identifiants, as.character(lignes$resource_id))
    }
    # Une ressource stockée peut publier plusieurs identifiants de lecture ; elle
    # doit toujours être l'un d'eux (jamais un magasin orphelin de son registre).
    if (!ressource %in% identifiants)
      stop("Cellule rows do not match the requested resource", call. = FALSE)
    .ecrire_sources_serveur(con, rows$sources, rows$vintages, conflict = "nothing")
    .ecrire_cellules_descripteur(con, rows$cellule_resource_descriptor)
    .ecrire_blocs(con, rows$cellule_bloc)
    .ecrire_cellules_blocs(con, rows)
    .ecrire_cellules_comparaison(con, rows)
    invisible(list(ressource = ressource, operation = "apply", version = version))
  })
}
