#!/usr/bin/env Rscript
# Guarded measurement of the Cellule store's cost for an AEDAR-sized grain
# (#1219, ADR-0050). NOT a test: it is an opt-in receipt generator, and it
# refuses anything that is not an explicit disposable test schema.
#
# It writes a synthetic grain through the store's OWN writer
# (`remplacer_cellules()`, the single implementation of every statement the
# store issues), then times the minimum generic read of one territory's facts.
# The row counts it is meant to be projected onto are the real artefact's
# (section 1 of docs/cellule-1219-aedar-volume.md).
#
# Run FROM pipeline/, against a disposable schema of the guarded test database:
#   $env:PGPASSFILE = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
#   $env:LUSK_PROFILE_TEST_HOST = '192.168.1.120'   # port/database/user likewise
#   Rscript scripts/measure-cellule-aedar-volume.R <it_schema> [territories]
#
# The schema must already exist (a clone of api/schema.sql) and its Cellule
# tables must be empty; the script truncates the Cellule tables at the end.
pkgload::load_all(".", quiet = TRUE)
args <- commandArgs(TRUE)
schema <- args[[1L]]
n_territories <- if (length(args) >= 2L) as.integer(args[[2L]]) else 1L
if (is.na(n_territories) || n_territories < 1L || n_territories > 5L)
  stop("territories must be 1..5 (more crashed the guarded host at 1.47M facts; see the doc)", call. = FALSE)
if (!grepl("^it_[a-z0-9_]+$", schema))
  stop("an explicit disposable it_* test schema is required", call. = FALSE)
if (!nzchar(Sys.getenv("LUSK_PROFILE_TEST_HOST")))
  stop("LUSK_PROFILE_TEST_HOST is not set", call. = FALSE)

con <- DBI::dbConnect(RPostgres::Postgres(),
  host = Sys.getenv("LUSK_PROFILE_TEST_HOST"),
  port = as.integer(Sys.getenv("LUSK_PROFILE_TEST_PORT")),
  dbname = Sys.getenv("LUSK_PROFILE_TEST_DATABASE"),
  user = Sys.getenv("LUSK_PROFILE_TEST_USER"),
  passfile = normalizePath(Sys.getenv("PGPASSFILE"), winslash = "/", mustWork = TRUE),
  connect_timeout = 10)
on.exit(DBI::dbDisconnect(con))
DBI::dbExecute(con, paste("SET search_path TO", DBI::dbQuoteIdentifier(con, schema)))
if (DBI::dbGetQuery(con, "SELECT count(*) FROM cellule_fact")[[1L]] > 0)
  stop("refusing a schema whose Cellule store already holds rows", call. = FALSE)

horizons <- c("5", "10", "15", "20")
modes <- c("walk", "transit", "transit_gain", "bike_lts2", "bike_lts4", "car")
statistics <- c("share", "min", "max", paste0("decile", 1:9), "mean")
typequs <- sprintf("T%03d", 1:235)
version <- paste(rep("a", 32), collapse = "")
space <- expand.grid(typequ = typequs, horizon = horizons, mode = modes,
                     statistic = statistics, stringsAsFactors = FALSE, KEEP.OUT.ATTRS = FALSE)
n_cellules <- nrow(space)
keys <- paste0("h:", space$horizon, ".m:", space$mode, ".s:", space$statistic, ".t:", space$typequ)
stopifnot(max(nchar(keys)) <= 64L)

cellules_vide <- function(champs, types) as.data.frame(
  stats::setNames(lapply(types, function(type) switch(type,
    character = character(), numeric = numeric(), integer = integer())), champs),
  stringsAsFactors = FALSE)
target <- rep(paste0("c", seq_len(n_territories)), each = n_cellules)
keycol <- rep(keys, times = n_territories)
n_facts <- length(target)
rows <- list(
  cellule_dimension = data.frame(resource_id = rep("aedar", n_cellules),
    content_version = rep(version, n_cellules), cellule_key = keys,
    coordinates = rep('{"t":1}', n_cellules), stringsAsFactors = FALSE),
  cellule_fact = data.frame(resource_id = rep("aedar", n_facts),
    content_version = rep(version, n_facts), cellule_key = keycol,
    target_id = target, target_type = rep("commune", n_facts),
    value = as.numeric(seq_len(n_facts) %% 1000) / 1000,
    value_boolean = rep(NA, n_facts), status = rep("measured", n_facts),
    reason = rep(NA_character_, n_facts),
    support_count = rep(10, n_facts), denominator_count = rep(100, n_facts),
    stringsAsFactors = FALSE),
  cellule_fact_source = data.frame(resource_id = rep("aedar", n_facts),
    content_version = rep(version, n_facts), target_id = target,
    cellule_key = keycol, source_id = rep("aedar_bretagne", n_facts),
    vintage_id = rep("2026-v1", n_facts), stringsAsFactors = FALSE),
  cellule_comparison_group = cellules_vide(
    c("comparison_context", "group_id", "cohort_type", "cellule_key", "statistic",
      "statistic_value", "member_count", "eligible_count", "missing_count",
      "lineage_source_count", "resource_id", "content_version"),
    c(rep("character", 5L), "numeric", rep("integer", 4L), "character", "character")),
  cellule_comparison_territory = cellules_vide(
    c("comparison_context", "group_id", "cohort_type", "cellule_key", "territory_id",
      "value", "status", "rank", "tie_count", "rank_size", "resource_id",
      "content_version"),
    c(rep("character", 6L), "numeric", rep("character", 1L), rep("integer", 3L),
      rep("character", 2L))),
  cellule_comparison_source = cellules_vide(
    c("comparison_context", "group_id", "cohort_type", "cellule_key", "source_id",
      "vintage_id", "resource_id", "content_version"),
    rep("character", 8L)),
  cellule_resource_descriptor = data.frame(resource_id = "aedar",
    content_version = version, absence_rule = "missing",
    descriptor = '{"probe":true}', stringsAsFactors = FALSE),
  sources = data.frame(source_id = "aedar_bretagne", name = "AEDAR",
    stringsAsFactors = FALSE),
  vintages = data.frame(source_id = "aedar_bretagne", vintage_id = "2026-v1",
    version = "2026-v1", reference_date = as.Date(NA),
    publication_date = as.Date("2026-09-30"), stringsAsFactors = FALSE))

t0 <- Sys.time()
remplacer_cellules(con, "aedar", rows = rows, version = version, forme = "aedar",
                   reference_content_version = "ref")
t_apply <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
cat("apply s:", round(t_apply, 2), " rows/s:", round(n_facts / t_apply), "\n")

DBI::dbExecute(con, "VACUUM ANALYZE cellule_fact")
DBI::dbExecute(con, "VACUUM ANALYZE cellule_fact_source")
sizes <- DBI::dbGetQuery(con, paste0(
  "SELECT c.relname,pg_total_relation_size(c.oid) AS total
   FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='", schema, "' AND c.relname IN
     ('cellule_dimension','cellule_fact','cellule_fact_source')"))
size_of <- function(relation) sizes$total[sizes$relname == relation] / n_facts
reconstruct <- function() DBI::dbGetQuery(con, "
  SELECT split_part(f.cellule_key, '.t:', 2) AS typequ,
         jsonb_object_agg('count_'||split_part(split_part(f.cellule_key,'h:',2),'.m:',1)||'_'||
             split_part(split_part(f.cellule_key,'.m:',2),'.s:',1)||'_'||
             split_part(split_part(f.cellule_key,'.s:',2),'.t:',1), to_jsonb(f.value)) AS measures
  FROM cellule_fact f
  WHERE f.resource_id='aedar' AND f.content_version=$1 AND f.target_id=$2
  GROUP BY 1", params = list(version, "c1"))
times <- numeric(7)
for (i in seq_len(7)) {
  DBI::dbBegin(con)
  t0 <- Sys.time()
  out <- reconstruct()
  times[[i]] <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
  DBI::dbCommit(con)
}
receipt <- list(
  schema = schema, territories = n_territories,
  cellules_per_version = n_cellules, fact_rows = n_facts,
  apply_seconds = round(t_apply, 2),
  seconds_per_million_facts = round(1e6 / (n_facts / t_apply), 1),
  bytes_per_fact_total = round(size_of("cellule_fact"), 1),
  bytes_per_source_total = round(size_of("cellule_fact_source"), 1),
  read_reconstruct_median_ms = round(median(times) * 1000, 1),
  read_rows = nrow(out))
DBI::dbExecute(con, paste0("TRUNCATE cellule_comparison_source, cellule_comparison_territory, ",
  "cellule_comparison_group, cellule_fact_source, cellule_fact, cellule_dimension"))
cat(jsonlite::toJSON(receipt, auto_unbox = TRUE, pretty = TRUE), "\n", sep = "")
