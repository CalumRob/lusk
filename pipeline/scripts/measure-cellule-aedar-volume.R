# Volume receipt for aedar in the Bloc layout (#1219, ADR-0050 amendment).
#
# Run ONLY through pipeline/scripts/run-volume.ps1 -Script (the local
# lusk_it_volume database is hard-wired there; this file never names a server).
# It reads the real artefact in place, read-only, converts it to Blocs with the
# one converter, writes it through the one writer, writes the SAME artefact into
# the legacy shape with the producer's own writer, and reports:
#   * store bytes vs legacy bytes,
#   * apply time for each store (budget: today's ~11.5 min legacy apply),
#   * one-territory read p50/p95 over 25 runs, and the server execution time,
#   * a value identity check between the store and the artefact.
# Nothing is copied or deleted; the run schema is the runner's and is dropped by
# the runner in its finally.

options(warn = 1)
pkgload::load_all(".", quiet = TRUE)

artefact_dir <- Sys.getenv("LUSK_AEDAR_ARTEFACT_DIR",
  unset = "E:/Temp/opencode/rollout-1143/artefacts-1217/aedar/a1c901f85a5e8d598893833126438e75")
schema <- Sys.getenv("LUSK_VOLUME_SCHEMA")
dsn <- Sys.getenv("LUSK_VOLUME_DSN")
out <- Sys.getenv("LUSK_MEASURE_OUT", unset = "E:/Temp/opencode/work-1219")
if (!grepl("^vol_[0-9]+_[0-9a-f]{8}$", schema))
  stop("Refusing: LUSK_VOLUME_SCHEMA is not a runner-built vol_ schema", call. = FALSE)
if (!nzchar(dsn)) stop("Refusing: LUSK_VOLUME_DSN is not set by run-volume.ps1", call. = FALSE)
dir.create(out, recursive = TRUE, showWarnings = FALSE)

elapsed <- function(expr) {
  t <- proc.time()[[3L]]
  valeur <- force(expr)
  list(value = valeur, seconds = proc.time()[[3L]] - t)
}

# --- Load the real artefact (read-only) -------------------------------------
manifest <- jsonlite::fromJSON(file.path(artefact_dir, "manifest.json"),
                               simplifyVector = FALSE)
contenu <- list(
  faits = readRDS(file.path(artefact_dir, manifest$files$faits)),
  provenance = readRDS(file.path(artefact_dir, manifest$files$provenance)),
  descriptor = readRDS(file.path(artefact_dir, manifest$files$descripteur)),
  comparison = readRDS(file.path(artefact_dir, manifest$files$comparaison)))

artefact <- list(ressource = manifest$ressource, version = manifest$version,
                 forme = manifest$forme, contenu = contenu)
# The identity territory the read-path timings use (a real commune in the artefact).
territoire <- contenu$faits$facts$territory_id[
  contenu$faits$facts$territory_type == "commune"][[1L]]

conversion_cache <- Sys.getenv("LUSK_AEDAR_CELLULES_RDS", unset = "")
if (nzchar(conversion_cache) && file.exists(conversion_cache)) {
  cellules <- readRDS(conversion_cache)
  conversion_seconds <- NA_real_
  conversion_cached <- TRUE
  cat(sprintf("AEDAR_CONVERT cached=%s blocs=%d groups=%d\n", conversion_cache,
              nrow(cellules$cellule_bloc), nrow(cellules$cellule_comparison_group)))
} else {
  conversion <- elapsed(cellules_artefact(artefact$ressource, artefact$forme,
                                          artefact$version, artefact$contenu))
  cellules <- conversion$value
  conversion_seconds <- conversion$seconds
  conversion_cached <- FALSE
  if (nzchar(conversion_cache)) saveRDS(cellules, conversion_cache)
  cat(sprintf("AEDAR_CONVERT seconds=%.1f blocs=%d groups=%d\n",
              conversion$seconds, nrow(cellules$cellule_bloc),
              nrow(cellules$cellule_comparison_group)))
}

con <- (function() {
  m <- regmatches(dsn, regexec("^postgres(?:ql)?://([^@/]+)@([^:/]+):([0-9]+)/([^/?]+)$", dsn))[[1]]
  if (length(m) != 5L || m[[3L]] != "127.0.0.1" || m[[5L]] != "lusk_it_volume")
    stop("Refusing: volume experiments target 127.0.0.1/lusk_it_volume only",
         call. = FALSE)
  DBI::dbConnect(RPostgres::Postgres(), host = m[[3L]],
                 port = as.integer(m[[4L]]), dbname = m[[5L]],
                 user = m[[2L]], connect_timeout = 10)
})()
on.exit(DBI::dbDisconnect(con), add = TRUE)
DBI::dbExecute(con, paste0("SET search_path TO ",
                           DBI::dbQuoteIdentifier(con, schema)))
DBI::dbExecute(con, "SET statement_timeout = 0")

bytes <- function(tables) {
  sum(vapply(tables, function(t) {
    valeur <- DBI::dbGetQuery(con,
      "SELECT pg_total_relation_size(to_regclass($1)) AS n", params = list(t))$n[[1L]]
    if (is.null(valeur) || is.na(valeur)) 0 else as.numeric(valeur)
  }, numeric(1)))
}

legacy_tables <- c("aedar_territorial_aggregate", "aedar_territory_summary",
                   "aedar_comparison_group", "aedar_density_class_summary",
                   "aedar_littoral_summary")
store_tables <- c("cellule_bloc", "cellule_bloc_source",
                  "cellule_comparison_group", "cellule_comparison_territory",
                  "cellule_comparison_source", "cellule_resource_descriptor")

# --- Legacy layout, written by the producer's own writer --------------------
projection <- projeter_artefact_aedar(artefact)$projection
pairs <- unique(contenu$faits$facts[c("territory_type", "territory_id")])
# La référence territoriale est un pré-requis de la publication historique : la
# comparaison est liée à sa version et les lectures vérifient le territoire. Le
# schéma de volume est vide ; on publie donc la référence minimale de l'artefact
# (identité des territoires), sans aucune valeur de lecture.
reference_rows <- unique(contenu$faits$facts[c("territory_type", "territory_id")])
DBI::dbWriteTable(con, "territory_reference", data.frame(
  territory_id = as.character(reference_rows$territory_id),
  territory_type = as.character(reference_rows$territory_type),
  name = as.character(reference_rows$territory_id), stringsAsFactors = FALSE),
  append = TRUE, row.names = FALSE)
DBI::dbExecute(con, paste0(
  "INSERT INTO table_publication(table_name,content_version,row_count,published_at) ",
  "VALUES('territory_reference',$1,$2,now()) ON CONFLICT(table_name) DO UPDATE ",
  "SET content_version=EXCLUDED.content_version,row_count=EXCLUDED.row_count"),
  params = list(contenu$comparison$reference_content_version, nrow(reference_rows)))

legacy <- elapsed({
  publie <- publish_aedar_aggregates(
    projection, con,
    reference_version = contenu$comparison$reference_content_version,
    reference_pairs = pairs,
    version = contenu$comparison$aedar_content_version)
  # Le chemin historique complet : l'adaptateur écrit aussi la comparaison
  # publiée et ses résumés de référence, dans SA transaction (les FK de
  # comparaison sont différées jusqu'au COMMIT). Sans eux la comparaison de
  # taille et de temps serait incomplète.
  DBI::dbBegin(con)
  tryCatch({
    ecrire_aedar_comparaison_rows(con, contenu$comparison, contenu$comparison$groups,
                                  contenu$comparison$density_rows,
                                  contenu$comparison$littoral_rows)
    DBI::dbCommit(con)
  }, error = function(erreur) {
    DBI::dbRollback(con)
    stop(erreur)
  })
  publie
})
legacy_bytes <- bytes(legacy_tables)
cat(sprintf("AEDAR_LEGACY_APPLY seconds=%.1f bytes=%s\n", legacy$seconds, legacy_bytes))

# The API timings read through the registry: declare the live legacy publication
# exactly as `apply` would (the one shared registry writer), then time the API's
# own read functions.
ecrire_registre_ressource(con, "aedar", "aedar",
  contenu$comparison$aedar_content_version,
  reference_content_version = contenu$comparison$reference_content_version,
  retired = FALSE, storage = "legacy")

api_reads <- function(mode) {
  script <- normalizePath(file.path("..", "api", "scripts",
                                    "measure_aedar_read_path.py"), mustWork = TRUE)
  racine <- normalizePath("..")
  previous <- Sys.getenv("PYTHONPATH", unset = NA_character_)
  Sys.setenv(PYTHONPATH = racine)
  on.exit(if (is.na(previous)) Sys.unsetenv("PYTHONPATH")
          else Sys.setenv(PYTHONPATH = previous), add = TRUE)
  sortie <- system2("python",
    args = c(shQuote(script), shQuote(dsn), shQuote(schema),
             shQuote(territoire), mode),
    stdout = TRUE, stderr = TRUE)
  if (!is.null(attr(sortie, "status")) && attr(sortie, "status") != 0L)
    stop(paste(sortie, collapse = "\n"), call. = FALSE)
  lignes <- sortie[startsWith(trimws(sortie), "{")]
  if (!length(lignes))
    stop(paste("No JSON result from the read-path measurement:", paste(sortie, collapse = "\n")),
         call. = FALSE)
  jsonlite::fromJSON(lignes[[length(lignes)]], simplifyVector = FALSE)
}
legacy_api_reads <- api_reads("legacy")
log_api <- function(label, x) {
  cat(sprintf(paste0("AEDAR_%s_API facts total=%.2f/%.2f sql=%.2f/%.2f ",
    "assembly=%.2f/%.2f trips=%.1f http=%.2f/%.2f warm_catalogue=%.2f/%.2f ms\n"), label,
    x$facts$total_ms[[1L]], x$facts$total_ms[[2L]],
    x$facts$sql_ms[[1L]], x$facts$sql_ms[[2L]],
    x$facts$assembly_ms[[1L]], x$facts$assembly_ms[[2L]],
    x$facts$round_trips[[1L]],
    if (!is.null(x$http_facts_ms)) x$http_facts_ms[[1L]] else NA_real_,
    if (!is.null(x$http_facts_ms)) x$http_facts_ms[[2L]] else NA_real_,
    if (!is.null(x$http_facts_warm_catalogue_ms)) x$http_facts_warm_catalogue_ms[[1L]] else NA_real_,
    if (!is.null(x$http_facts_warm_catalogue_ms)) x$http_facts_warm_catalogue_ms[[2L]] else NA_real_))
  cat(sprintf(paste0("AEDAR_%s_API summary total=%.2f/%.2f sql=%.2f/%.2f ",
    "assembly=%.2f/%.2f trips=%.1f http=%.2f/%.2f warm_catalogue=%.2f/%.2f ms\n"), label,
    x$summary$total_ms[[1L]], x$summary$total_ms[[2L]],
    x$summary$sql_ms[[1L]], x$summary$sql_ms[[2L]],
    x$summary$assembly_ms[[1L]], x$summary$assembly_ms[[2L]],
    x$summary$round_trips[[1L]],
    if (!is.null(x$http_summary_ms)) x$http_summary_ms[[1L]] else NA_real_,
    if (!is.null(x$http_summary_ms)) x$http_summary_ms[[2L]] else NA_real_,
    if (!is.null(x$http_summary_warm_catalogue_ms)) x$http_summary_warm_catalogue_ms[[1L]] else NA_real_,
    if (!is.null(x$http_summary_warm_catalogue_ms)) x$http_summary_warm_catalogue_ms[[2L]] else NA_real_))
}
log_api("LEGACY", legacy_api_reads)

# --- Bloc layout, through the one writer ------------------------------------
bloc <- elapsed(remplacer_cellules(
  con, "aedar", cellules, artefact$version, forme = "aedar",
  reference_content_version = contenu$comparison$reference_content_version))
store_bytes <- bytes(store_tables)
cat(sprintf("AEDAR_BLOC_APPLY seconds=%.1f bytes=%s\n", bloc$seconds, store_bytes))
DBI::dbExecute(con, paste0("ANALYZE ", paste(store_tables, collapse = ", ")))
bloc_api_reads <- api_reads("cellule")
log_api("BLOC", bloc_api_reads)
cat(sprintf(paste0("AEDAR_BLOC_API_STEPS marker=%.2f descriptor=%.2f ",
                   "catalogue=%.2f warm=%.2f descriptor_bytes=%s http_preflight=%.2f http_read=%.2f\n"),
            bloc_api_reads$steps_ms$marker, bloc_api_reads$steps_ms$descriptor,
            bloc_api_reads$steps_ms$catalogue, bloc_api_reads$steps_ms$catalogue_warm,
            if (is.null(bloc_api_reads$descriptor_bytes)) "NA"
            else bloc_api_reads$descriptor_bytes,
            if (is.null(bloc_api_reads$http_steps_ms)) NA_real_
            else bloc_api_reads$http_steps_ms$preflight,
            if (is.null(bloc_api_reads$http_steps_ms)) NA_real_
            else bloc_api_reads$http_steps_ms$read))

# --- Value identity: store arrays vs the artefact ---------------------------
verite <- contenu$faits$facts[contenu$faits$facts$territory_type == "commune" &
                                contenu$faits$facts$territory_id == territoire, ]
verite <- verite[order(verite$TYPEQU), ]
lignes_store <- DBI::dbGetQuery(con, paste0(
  "SELECT bloc_key,array_to_json(values) AS values_json,",
  "array_to_json(statuses) AS statuses_json FROM cellule_bloc ",
  "WHERE resource_id='aedar' AND content_version=$1 AND target_type='commune' ",
  "AND target_id=$2 ORDER BY bloc_key"),
  params = list(artefact$version, territoire))
if (nrow(lignes_store) != nrow(verite))
  stop("store/artefact row count differs for the identity territory", call. = FALSE)
stocke <- do.call(rbind, lapply(lignes_store$values_json, jsonlite::fromJSON))
attendu <- as.matrix(verite[AEDAR_AGGREGATE_MEASURES])
stocke[is.na(stocke)] <- NA_real_
if (!isTRUE(all.equal(stocke, attendu, tolerance = 0, check.attributes = FALSE)))
  stop("store values differ from the artefact for the identity territory", call. = FALSE)
mesure <- unname(jsonlite::fromJSON(lignes_store$statuses_json[[1L]]) ==
  unname(CELLULE_STATUT_CODES[["measured"]]))
mesure_attendue <- unname(!is.na(attendu[1L, ]))
if (!identical(mesure, mesure_attendue))
  stop("store statuses disagree with the artefact's measured positions", call. = FALSE)

# --- Read timings: 25 warm runs, p50/p95 ------------------------------------
chrono <- function(sql, params = NULL, repetitions = 20L) {
  for (i in seq_len(3L)) DBI::dbGetQuery(con, sql, params = params)
  temps <- numeric(25L)
  for (i in seq_len(25L)) {
    t <- proc.time()[[3L]]
    for (j in seq_len(repetitions))
      DBI::dbGetQuery(con, sql, params = params)
    temps[[i]] <- (proc.time()[[3L]] - t) * 1000 / repetitions
  }
  quantile(temps, c(0.5, 0.95), names = FALSE)
}
serveur <- function(sql, params = NULL) {
  plan <- DBI::dbGetQuery(con, paste0("EXPLAIN (ANALYZE, FORMAT JSON) ", sql),
                          params = params)[[1L]]
  if (is.character(plan)) {
    plan <- jsonlite::fromJSON(plan, simplifyVector = FALSE)
  } else {
    plan <- jsonlite::fromJSON(jsonlite::toJSON(plan, auto_unbox = TRUE),
                               simplifyVector = FALSE)
  }
  as.numeric(plan[[1L]]$"Execution Time")
}
lecture_store_bloc <- chrono(paste0(
  "SELECT bloc_key,values,statuses FROM cellule_bloc WHERE resource_id='aedar' ",
  "AND content_version=$1 AND target_type='commune' AND target_id=$2"),
  list(artefact$version, territoire))
lecture_store_resume <- chrono(paste0(
  "SELECT bloc_key,values,statuses FROM cellule_bloc ",
  "WHERE resource_id='aedar' AND axis_length=40 AND target_type='commune' ",
  "AND target_id=$1"),
  list(territoire))
lecture_legacy <- chrono(paste0(
  "SELECT territory_id,typequ,measures,n_addresses,n_observed,coverage_status ",
  "FROM aedar_territorial_aggregate WHERE territory_type='commune' AND territory_id=$1"),
  list(territoire))
lecture_legacy_resume <- chrono(paste0(
  "SELECT measure,value,status,n_typequ FROM aedar_territory_summary ",
  "WHERE territory_type='commune' AND territory_id=$1"), list(territoire))
srv_store <- serveur(paste0(
  "SELECT bloc_key,values,statuses FROM cellule_bloc WHERE resource_id='aedar' ",
  "AND content_version=$1 AND target_type='commune' AND target_id=$2"),
  list(artefact$version, territoire))
srv_store_resume <- serveur(paste0(
  "SELECT bloc_key,values,statuses FROM cellule_bloc ",
  "WHERE resource_id='aedar' AND axis_length=40 AND target_type='commune' ",
  "AND target_id=$1"),
  list(territoire))
srv_legacy <- serveur(paste0(
  "SELECT territory_id,typequ,measures,n_addresses,n_observed,coverage_status ",
  "FROM aedar_territorial_aggregate WHERE territory_type='commune' AND territory_id=$1"),
  list(territoire))
srv_legacy_resume <- serveur(paste0(
  "SELECT measure,value,status,n_typequ FROM aedar_territory_summary ",
  "WHERE territory_type='commune' AND territory_id=$1"), list(territoire))

resultat <- list(
  artefact_version = artefact$version,
  rows = list(blocs = nrow(cellules$cellule_bloc),
              facts_blocs = sum(cellules$cellule_bloc$axis_length == 312L),
              summary_blocs = sum(cellules$cellule_bloc$axis_length == 40L),
              groups = nrow(cellules$cellule_comparison_group)),
  conversion_seconds = conversion_seconds,
  conversion_cached = conversion_cached,
  apply = list(legacy_seconds = legacy$seconds, bloc_seconds = bloc$seconds,
               legacy_bytes = legacy_bytes, bloc_bytes = store_bytes,
               budget_seconds = 685.1),
  read_one_territory_ms = list(
    store_bloc = lecture_store_bloc, store_summary = lecture_store_resume,
    legacy_facts = lecture_legacy, legacy_summary = lecture_legacy_resume),
  api_read_one_territory_ms = list(legacy = legacy_api_reads,
                                   bloc = bloc_api_reads),
  server_execution_ms = list(store_bloc = srv_store, store_summary = srv_store_resume,
                             legacy_facts = srv_legacy, legacy_summary = srv_legacy_resume),
  identity_territory = territoire)
jsonlite::write_json(resultat, file.path(out, "phase-aedar.json"),
                     auto_unbox = TRUE, pretty = TRUE, digits = 17)
cat("AEDAR_VOLUME_RESULT written\n")
