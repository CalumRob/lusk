# Écriture du magasin de Cellules (ADR-0050, #1216) ---------------------------
# L'UNIQUE écrivain du magasin, quelle que soit la forme de la ressource : il
# reçoit les Cellules déjà construites avec l'Artefact de ressource et ne
# connaît aucune forme. Une seule transaction couvre le pointeur de registre,
# les lignes de la nouvelle version et la suppression des précédentes
# (ADR-0050 décision 4) : aucun lecteur ne voit un mélange.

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
    for (table in CELLULE_TABLES)
      DBI::dbExecute(con, paste0("DELETE FROM ", table, " WHERE resource_id=$1"),
                     params = list(ressource))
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
