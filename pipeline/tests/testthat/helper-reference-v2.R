# helper-reference-v2 -----------------------------------------------------------
# Chargeur TEST-ONLY de la Référence territoriale vivante fixture dans un
# schéma v2 jetable (#1356 PR2, palier 2) : reference_info + territory +
# ensembles de cibles ordonnés. La vraie référence est l'affaire du ticket
# #1358 ; ici on consomme la forme : positions 0-based, membres dans l'ordre
# de la référence restreint au jeu. Utilisé par test-publication-v2-db.R et
# par le builder preuve réel (hors dépôt).

charger_reference_v2 <- function(con, territoire, version, ensembles) {
  colonnes <- reference_v2_colonnes()
  if (!all(colonnes %in% names(territoire))) {
    stop("charger_reference_v2 : colonnes territoire manquantes : ",
         paste(setdiff(colonnes, names(territoire)), collapse = ", "),
         call. = FALSE)
  }
  territoire <- territoire[order(territoire$reference_position), , drop = FALSE]
  if (!identical(as.integer(territoire$reference_position),
                 seq.int(0L, nrow(territoire) - 1L)) ||
      anyDuplicated(cle_territoire(territoire$territory_type,
                                    territoire$territory_id))) {
    stop("charger_reference_v2 : positions 0..n-1 uniques et couples ",
         "(type, id) uniques attendus (#1399)",
         call. = FALSE)
  }
  if (as.integer(DBI::dbGetQuery(
    con, "SELECT count(*)::int n FROM target_set")$n) > 0) {
    stop("charger_reference_v2 : le schéma porte déjà des ensembles de cibles",
         call. = FALSE)
  }
  DBI::dbBegin(con)
  ferme <- FALSE
  on.exit(if (!ferme) DBI::dbRollback(con), add = TRUE)
  v2_executer(con, "INSERT INTO reference_info (id, version) VALUES (1, $1)",
              list(version))
  DBI::dbWriteTable(con, "territory", territoire[, colonnes],
                    append = TRUE, row.names = FALSE)
  # Les membres sont des positions de référence (format 2, #1399).
  for (i in seq_along(ensembles)) {
    jeu <- ensembles[[i]]
    membres <- jeu$membres
    if (!is.numeric(membres) || length(membres) < 1L || anyNA(membres) ||
        any(membres != floor(membres)) ||
        any(membres < 0L | membres >= nrow(territoire)) ||
        anyDuplicated(membres)) {
      stop("charger_reference_v2 : membres (positions) invalides ou en ",
           "doublon dans « ", jeu$set_id, " »", call. = FALSE)
    }
    v2_executer(con, "INSERT INTO target_set (target_set_id, set_id) VALUES ($1, $2)",
                list(as.integer(i), jeu$set_id))
    DBI::dbWriteTable(
      con, "target_set_member",
      data.frame(target_set_id = as.integer(i),
                 set_position = seq.int(0L, length(membres) - 1L),
                 reference_position = as.integer(membres),
                 stringsAsFactors = FALSE),
      append = TRUE, row.names = FALSE)
  }
  DBI::dbCommit(con)
  ferme <- TRUE
  invisible(TRUE)
}
