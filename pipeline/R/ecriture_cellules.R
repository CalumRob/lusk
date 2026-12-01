# Écriture du magasin de Cellules (ADR-0050, #1216) ---------------------------
# L'UNIQUE écrivain du magasin, quelle que soit la forme de la ressource : il
# reçoit les Cellules déjà construites avec l'Artefact de ressource et ne
# connaît aucune forme. Une seule transaction couvre le pointeur de registre,
# les lignes de la nouvelle version et la suppression des précédentes
# (ADR-0050 décision 4) : aucun lecteur ne voit un mélange. Il possède aussi la
# SUPPRESSION des lignes d'une ressource qui quitte le magasin (`apply
# --to-legacy`, #1241), dans la transaction de l'appelant.

.ecrire_cellules_dimension <- function(con, dimension) {
  for (i in seq_len(nrow(dimension)))
    DBI::dbExecute(con, paste0(
      "INSERT INTO cellule_dimension(resource_id,content_version,cellule_key,coordinates) ",
      "VALUES($1,$2,$3,$4::jsonb)"),
      params = list(as.character(dimension$resource_id[[i]]),
                    as.character(dimension$content_version[[i]]),
                    as.character(dimension$cellule_key[[i]]),
                    as.character(dimension$coordinates[[i]])))
  invisible(TRUE)
}

.ecrire_cellules_descripteur <- function(con, descripteur) {
  for (i in seq_len(nrow(descripteur)))
    DBI::dbExecute(con, paste0(
      "INSERT INTO cellule_resource_descriptor(resource_id,content_version,",
      "absence_rule,descriptor) VALUES($1,$2,$3,$4::jsonb)"),
      params = list(as.character(descripteur$resource_id[[i]]),
                    as.character(descripteur$content_version[[i]]),
                    as.character(descripteur$absence_rule[[i]]),
                    as.character(descripteur$descriptor[[i]])))
  invisible(TRUE)
}

# La SEULE suppression des lignes du magasin pour une ressource : le remplacement
# de la version vivante et le retour de la ressource vers les tables de sa forme
# (#1241) passent tous deux par ici. Aucun autre code n'écrit un DELETE sur ces
# tables.
.supprimer_lignes_cellules <- function(con, ressource) {
  for (table in CELLULE_TABLES)
    DBI::dbExecute(con, paste0("DELETE FROM ", table, " WHERE resource_id=$1"),
                   params = list(ressource))
  invisible(TRUE)
}

# Le retour d'une ressource vers les tables de sa forme (`apply --to-legacy`,
# #1241) supprime ses Cellules DANS LA TRANSACTION de l'appelant : le pointeur de
# registre est écrit par le magasin qui sert désormais la ressource (l'adaptateur
# de la forme), jamais ici. Aucun retour implicite : `apply` n'appelle cette
# fonction que pour une ressource nommée par l'opérateur avec --to-legacy.
supprimer_cellules <- function(con, ressource) {
  valider_identite_ressource(ressource)
  publication_transaction(con, .supprimer_lignes_cellules(con, ressource))
}

remplacer_cellules <- function(con, ressource, rows = NULL, version = NULL,
                               retire = FALSE, forme = NULL,
                               reference_content_version = NULL, ...) {
  valider_identite_ressource(ressource)
  if (!is.character(forme) || length(forme) != 1L || is.na(forme) ||
      !forme %in% names(REGISTRE_FORMES_RESSOURCE))
    stop("The Cellule writer requires the resource's declared shape", call. = FALSE)
  if (!is.character(version) || length(version) != 1L || is.na(version) ||
      !nzchar(version))
    stop("The Cellule writer requires a published resource version", call. = FALSE)
  publication_transaction(con, {
    # Pointeur d'abord : la dimension référence la ligne de registre, et le
    # basculement du pointeur fait partie de cette transaction.
    ecrire_registre_ressource(con, ressource, forme, version,
      reference_content_version = reference_content_version,
      retired = isTRUE(retire), storage = "cellule")
    .supprimer_lignes_cellules(con, ressource)
    if (isTRUE(retire))
      return(invisible(list(ressource = ressource, operation = "retire")))
    if (!is.list(rows) || !all(CELLULE_TABLES %in% names(rows)))
      stop("Cellule rows are incomplete", call. = FALSE)
    for (table in CELLULE_TABLES) {
      lignes <- rows[[table]]
      if (!is.data.frame(lignes) || !nrow(lignes)) next
      if (!"resource_id" %in% names(lignes) ||
          !all(as.character(lignes$resource_id) == ressource))
        stop("Cellule rows do not match the requested resource", call. = FALSE)
    }
    .ecrire_sources_serveur(con, rows$sources, rows$vintages, conflict = "nothing")
    .ecrire_cellules_dimension(con, rows$cellule_dimension)
    for (table in rev(CELLULE_TABLES)) {
      if (identical(table, "cellule_dimension")) next
      lignes <- rows[[table]]
      if (!nrow(lignes)) next
      if (identical(table, "cellule_resource_descriptor")) {
        .ecrire_cellules_descripteur(con, lignes)
      } else {
        DBI::dbWriteTable(con, table, lignes, append = TRUE, row.names = FALSE)
      }
    }
    invisible(list(ressource = ressource, operation = "apply", version = version))
  })
}
