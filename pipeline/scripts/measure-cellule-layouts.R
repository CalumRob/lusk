#!/usr/bin/env Rscript
# Mesure des dispositions physiques d'une Cellule pour `aedar` (#1254, ADR-0050) --
#
# MESURE SEULE : ce script ne modifie ni le magasin, ni les migrations, ni les
# lecteurs, ni les convertisseurs. Il écrit des tables de mesure dans le schéma
# jetable que `pipeline/scripts/run-volume.ps1` crée et supprime, lit l'artefact
# `aedar` de la recette #1217 EN PLACE (lecture seule) et imprime un JSON de
# résultats sur la sortie standard.
#
# Lancer DEPUIS `pipeline/` via le lanceur de volume (le seul point d'entrée) :
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-volume.ps1 `
#     -Script pipeline/scripts/measure-cellule-layouts.R -ScriptArgs sample
#   ... -ScriptArgs vector-full
#   ... -ScriptArgs legacy-full
#
# Le script reçoit LUSK_VOLUME_DSN et LUSK_VOLUME_SCHEMA du lanceur, refuse tout
# autre serveur que 127.0.0.1/lusk_it_volume, et n'écrit que dans ce schéma.
# Les résultats bruts vont aussi dans LUSK_MEASURE_OUT (défaut
# E:\Temp\opencode\work-1254) ; ce script ne supprime ni ne copie aucun fichier.
#
# Dispositions mesurées (voir docs/cellule-layout-measure-1254.md) :
#   1. `narrow`  — une ligne par Cellule (les tables 050), écrivain COPY en bloc ;
#   2. `vecteur` — une ligne par (ressource, version, cible, bloc de Cellules)
#                  avec `values float8[]` + `statuses smallint[]` sur un axe de
#                  312 mesures déclaré ;
#   3. `vecteur + projection` — 2 plus une table étroite pour les seules mesures
#                  que le descripteur déclare filtrables (6 ici) ;
#   `legacy`     — les tables `aedar_*` réelles, ligne de référence.
#
# Chaque comparaison inter-dispositions est faite SUR LE MÊME ÉCHANTILLON
# plafonné (8 communes) ; les dispositions vectorielles se chargent aussi en
# entier (297 980 lignes). Le `narrow` complet n'est JAMAIS chargé : sa taille
# est extrapolée depuis les octets/ligne de l'échantillon (#1219 : 92,97 M lignes).

suppressPackageStartupMessages(pkgload::load_all(".", quiet = TRUE))

AEDAR_STORE <- "E:/Temp/opencode/rollout-1143/artefacts-1217/aedar/a1c901f85a5e8d598893833126438e75"
DENSITE_STORE <- "E:/Temp/opencode/rollout-1143/artefacts-1217/densite/db972a644ecb7bd828869fd685606666"
AEDAR_VERSION <- "a1c901f85a5e8d598893833126438e75"
FILTRABLE <- paste0("count_10_", c("walk", "transit", "transit_gain", "bike_lts2",
                                    "bike_lts4", "car"), "_share")
FILTRE_TYPEQU <- "A504"          # part des adresses à 10 min à pied, la plus discriminante
FILTRE_MESURE <- "count_10_walk_share"
FILTRE_SEUIL <- 0.5
ECHANTILLON_COMMUNES <- 8L       # plafond propriétaire : quelques territoires, base < 1 Go
ETATS <- c(measured = 1L, suppressed = 2L, not_available = 3L,
           unsupported = 4L, not_published = 5L)

args <- commandArgs(TRUE)
PHASE <- if (length(args)) args[[1L]] else ""
if (!PHASE %in% c("sample", "vector-full", "legacy-full"))
  stop("phase must be one of: sample, vector-full, legacy-full", call. = FALSE)

sortie_dir <- Sys.getenv("LUSK_MEASURE_OUT", "E:/Temp/opencode/work-1254")
if (!dir.exists(sortie_dir)) dir.create(sortie_dir, recursive = TRUE, showWarnings = FALSE)

# ---------------------------------------------------------------- infrastructure

connexion <- function() {
  dsn <- Sys.getenv("LUSK_VOLUME_DSN")
  schema <- Sys.getenv("LUSK_VOLUME_SCHEMA")
  if (!nzchar(dsn) || !nzchar(schema))
    stop("LUSK_VOLUME_DSN/LUSK_VOLUME_SCHEMA absent : passer par run-volume.ps1",
         call. = FALSE)
  m <- regmatches(dsn, regexec("^postgres(?:ql)?://([^@/]+)@([^:/]+):([0-9]+)/([^/?]+)$", dsn))[[1]]
  if (length(m) != 5L || m[[3L]] != "127.0.0.1" || m[[5L]] != "lusk_it_volume")
    stop("refusing: volume experiments target 127.0.0.1/lusk_it_volume only", call. = FALSE)
  if (!grepl("^vol_[0-9]+_[0-9a-f]{8,}$", schema))
    stop("refusing: a vol_<epoch>_<hex> schema is required", call. = FALSE)
  con <- DBI::dbConnect(RPostgres::Postgres(), host = m[[3L]],
                        port = as.integer(m[[4L]]), dbname = m[[5L]],
                        user = m[[2L]], connect_timeout = 10)
  DBI::dbExecute(con, paste0("SET search_path TO ",
                             DBI::dbQuoteIdentifier(con, schema), ", public"))
  identite <- DBI::dbGetQuery(con, "SELECT current_database() AS database, current_user AS utilisateur, current_schema() AS schema")
  if (identite$database != "lusk_it_volume" || identite$schema != schema)
    stop("refusing: connected elsewhere", call. = FALSE)
  con
}

reglages <- function(con) {
  DBI::dbGetQuery(con, paste0(
    "SELECT name, setting, unit FROM pg_settings WHERE name IN ('server_version',",
    "'shared_buffers','work_mem','effective_cache_size','maintenance_work_mem',",
    "'max_parallel_workers_per_gather','jit','default_toast_compression',",
    "'random_page_cost','seq_page_cost','max_wal_size') ORDER BY name"))
}

maintenant_ms <- function() as.numeric(Sys.time()) * 1000

chrono <- function(fun, n = 25L, chauffe = 3L, cible_ms = 2) {
  # Horloge à ~1 µs (proc.time() n'a que ~10 ms sous Windows) et répétition par
  # échantillon pour que chaque mesure dépasse cible_ms.
  invisible(fun())
  for (i in seq_len(max(0L, chauffe - 1L))) invisible(fun())
  debut <- maintenant_ms(); invisible(fun()); estimation <- maintenant_ms() - debut
  reps <- max(1L, min(200L, as.integer(ceiling(cible_ms / max(estimation, 0.05)))))
  ms <- numeric(n)
  dernier <- NULL
  for (i in seq_len(n)) {
    gc(FALSE)
    debut <- maintenant_ms()
    for (j in seq_len(reps)) dernier <- fun()
    ms[[i]] <- (maintenant_ms() - debut) / reps
  }
  list(runs = n, repetitions_per_run = reps, ms = round(ms, 4),
       p50 = round(unname(stats::median(ms)), 4),
       p95 = round(unname(stats::quantile(ms, 0.95, names = FALSE)), 4),
       min = round(min(ms), 4), max = round(max(ms), 4),
       mean = round(mean(ms), 4), dernier = dernier)
}

sans_champs <- function(x, champs) { x[champs] <- NULL; x }

horloge <- function(expr) {
  t0 <- maintenant_ms()
  valeur <- force(expr)
  list(seconds = round((maintenant_ms() - t0) / 1000, 4), value = valeur)
}

plan <- function(con, sql)
  DBI::dbGetQuery(con, paste("EXPLAIN (ANALYZE, BUFFERS)", sql))[[1L]]

vider_analyse <- function(con, tables) {
  for (t in tables) DBI::dbExecute(con, paste("VACUUM (ANALYZE)", DBI::dbQuoteIdentifier(con, t)))
  invisible(TRUE)
}

tailles <- function(con, schema, tables) {
  out <- lapply(tables, function(t) {
    rel <- DBI::dbQuoteString(con, paste0(schema, ".", t))
    q <- sprintf(paste0(
      "SELECT count(*) AS rows, pg_relation_size(%s) AS heap, ",
      "pg_indexes_size(%s) AS indexes, pg_total_relation_size(%s) AS total FROM %s"),
      rel, rel, rel, DBI::dbQuoteIdentifier(con, t))
    d <- DBI::dbGetQuery(con, q)
    d$toast <- d$total - d$heap - d$indexes
    d$bytes_per_row <- round(d$total / pmax(d$rows, 1), 1)
    data.frame(table = t, rows = d$rows, heap = d$heap, toast = d$toast,
               indexes = d$indexes, total = d$total,
               bytes_per_row = d$bytes_per_row, stringsAsFactors = FALSE)
  })
  do.call(rbind, out)
}

inserer_blocs <- function(con, table, df, bloc) {
  # COPY par blocs bornés : chaque appel dbWriteTable est une transaction.
  n <- nrow(df)
  if (!n) return(list(seconds = 0, blocs = 0L, rows = 0L))
  deb <- maintenant_ms()
  blocs <- 0L
  for (start in seq.int(1L, n, by = bloc)) {
    fin <- min(start + bloc - 1L, n)
    DBI::dbWriteTable(con, table, df[start:fin, , drop = FALSE], append = TRUE,
                      row.names = FALSE)
    blocs <- blocs + 1L
  }
  list(seconds = round((maintenant_ms() - deb) / 1000, 4), blocs = blocs, rows = n)
}

litteral_tableau <- function(x, entier = FALSE) {
  if (entier) {
    s <- as.character(as.integer(x))
  } else {
    s <- sprintf("%.17g", as.numeric(x))
    s[is.na(x)] <- "NULL"
  }
  if (entier) s[is.na(x)] <- "NULL"
  paste0("{", paste(s, collapse = ","), "}")
}

# ---------------------------------------------------------------- artefacts

lire_artefact_aedar <- function() {
  faits <- readRDS(file.path(AEDAR_STORE, "facts.rds"))
  stopifnot(identical(faits$measures, AEDAR_AGGREGATE_MEASURES))
  artefact <- list(
    ressource = "aedar", version = AEDAR_VERSION, forme = "aedar",
    contenu = list(faits = faits,
                   provenance = readRDS(file.path(AEDAR_STORE, "provenance.rds")),
                   descriptor = readRDS(file.path(AEDAR_STORE, "descriptor.rds")),
                   comparison = readRDS(file.path(AEDAR_STORE, "comparison.rds"))))
  list(artefact = artefact, projection = projeter_artefact_aedar(artefact)$projection,
       mesures = faits$measures)
}

echantillon_communes <- function(facts, n = ECHANTILLON_COMMUNES) {
  ids <- sort(unique(facts$territory_id[facts$territory_type == "commune"]))
  ids[unique(round(seq(1, length(ids), length.out = n)))]
}

# Axe de mesures déclaré (vecteur) : position 1..312, mêmes noms que l'artefact.
axe_mesures <- function(mesures, version = AEDAR_VERSION) {
  data.frame(resource_id = rep("aedar", length(mesures)),
             content_version = rep(version, length(mesures)),
             position = seq_along(mesures),
             measure = mesures,
             coordinates = paste0('{"measure":"', mesures, '"}'),
             stringsAsFactors = FALSE)
}

# Aedes : une colonne value par Cellule, dans l'ordre de l'axe (typequ majeur,
# puis horizon, mode, statistic), clé compacte « t:<TYPEQU>.h:<h>.m:<m>.s:<s> ».
espace_cellules <- function(typequs) {
  grille <- expand.grid(statistic = c("share", "min", "max", paste0("decile", 1:9), "mean"),
                        mode = c("walk", "transit", "transit_gain", "bike_lts2",
                                 "bike_lts4", "car"),
                        horizon = c("5", "10", "15", "20"),
                        typequ = typequs, stringsAsFactors = FALSE, KEEP.OUT.ATTRS = FALSE)
  grille$key <- paste0("t:", grille$typequ, ".h:", grille$horizon, ".m:", grille$mode,
                       ".s:", grille$statistic)
  grille$coordinates <- paste0('{"t":"', grille$typequ, '","h":"', grille$horizon,
                               '","m":"', grille$mode, '","s":"', grille$statistic, '"}')
  stopifnot(!anyDuplicated(grille$key), max(nchar(grille$key)) <= 64L)
  grille
}

# La sélection d'une Cellule (typequ + une mesure) dans la disposition étroite.
cle_mesure <- function(typequ, mesure) {
  parts <- regmatches(mesure, regexec("^count_([0-9]+)_(.+)_(share|min|max|decile[0-9]+|mean)$", mesure))[[1L]]
  stopifnot(length(parts) == 4L)
  paste0("t:", typequ, ".h:", parts[[2L]], ".m:", parts[[3L]], ".s:", parts[[4L]])
}

# ---------------------------------------------------------------- tables de mesure

ddl_narrow <- function() c(
  "CREATE TABLE mesure_narrow_dimension (
     resource_id text NOT NULL,
     content_version text NOT NULL CHECK (length(content_version) > 0),
     cellule_key text NOT NULL CHECK (cellule_key ~ '^[A-Za-z0-9_.:-]{1,64}$'),
     coordinates jsonb NOT NULL CHECK (jsonb_typeof(coordinates) = 'object'),
     PRIMARY KEY (resource_id, content_version, cellule_key))",
  "CREATE TABLE mesure_narrow_fact (
     resource_id text NOT NULL, content_version text NOT NULL, cellule_key text NOT NULL,
     target_id text NOT NULL CHECK (length(target_id) > 0),
     target_type text NOT NULL CHECK (target_type IN
       ('commune','epci','departement','region','reference')),
     value double precision, value_boolean boolean,
     status text NOT NULL CHECK (status IN
       ('measured','suppressed','not_available','unsupported','not_published')),
     reason text CHECK (reason IS NULL OR length(trim(reason)) > 0),
     support_count bigint CHECK (support_count IS NULL OR support_count >= 0),
     denominator_count bigint CHECK (denominator_count IS NULL OR denominator_count >= 0),
     PRIMARY KEY (resource_id, content_version, target_id, cellule_key),
     FOREIGN KEY (resource_id, content_version, cellule_key)
       REFERENCES mesure_narrow_dimension(resource_id, content_version, cellule_key)
       ON DELETE CASCADE,
     CHECK ((status = 'measured' AND ((value IS NOT NULL) <> (value_boolean IS NOT NULL))
             AND (value IS NULL OR
                  value NOT IN ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8)))
         OR (status <> 'measured' AND value IS NULL AND value_boolean IS NULL)),
     CHECK (denominator_count IS NULL OR support_count IS NULL
         OR denominator_count >= support_count))",
  "CREATE TABLE mesure_narrow_source (
     resource_id text NOT NULL, content_version text NOT NULL, target_id text NOT NULL,
     cellule_key text NOT NULL, source_id text NOT NULL, vintage_id text NOT NULL,
     PRIMARY KEY (resource_id, content_version, target_id, cellule_key, source_id, vintage_id),
     FOREIGN KEY (resource_id, content_version, target_id, cellule_key)
       REFERENCES mesure_narrow_fact(resource_id, content_version, target_id, cellule_key)
       ON DELETE CASCADE,
     FOREIGN KEY (source_id, vintage_id) REFERENCES source_vintage(source_id, vintage_id))",
  "CREATE OR REPLACE FUNCTION mesure_narrow_assert_source() RETURNS trigger
   LANGUAGE plpgsql AS $m1254_narrow$
   DECLARE cle record;
   BEGIN
    IF TG_OP = 'DELETE' THEN cle := OLD; ELSE cle := NEW; END IF;
    IF EXISTS (SELECT 1 FROM mesure_narrow_fact f WHERE
      f.resource_id=cle.resource_id AND f.content_version=cle.content_version
      AND f.target_id=cle.target_id AND f.cellule_key=cle.cellule_key)
      AND NOT EXISTS (SELECT 1 FROM mesure_narrow_source s WHERE
        s.resource_id=cle.resource_id AND s.content_version=cle.content_version
        AND s.target_id=cle.target_id AND s.cellule_key=cle.cellule_key) THEN
      RAISE EXCEPTION 'cellule fact lacks a source-vintage association';
    END IF;
    RETURN NULL;
   END $m1254_narrow$",
  "CREATE CONSTRAINT TRIGGER mesure_narrow_source_required
   AFTER INSERT OR UPDATE ON mesure_narrow_fact DEFERRABLE INITIALLY DEFERRED
   FOR EACH ROW EXECUTE FUNCTION mesure_narrow_assert_source()",
  "CREATE CONSTRAINT TRIGGER mesure_narrow_source_not_empty
   AFTER INSERT OR UPDATE OR DELETE ON mesure_narrow_source DEFERRABLE INITIALLY DEFERRED
   FOR EACH ROW EXECUTE FUNCTION mesure_narrow_assert_source()")

# Index qui rend le filtre « un niveau × un typequ × une mesure » supportable
# dans la disposition étroite (il n'existe PAS dans les tables 050).
ddl_index_narrow <- function() c(
  "CREATE INDEX mesure_narrow_filtre_idx
   ON mesure_narrow_fact(resource_id, content_version, cellule_key)
   INCLUDE (target_id, value)")

ddl_vecteur <- function() c(
  "CREATE TABLE mesure_axe (
     resource_id text NOT NULL, content_version text NOT NULL,
     position smallint NOT NULL CHECK (position BETWEEN 1 AND 512),
     measure text NOT NULL CHECK (length(measure) > 0),
     coordinates jsonb NOT NULL CHECK (jsonb_typeof(coordinates) = 'object'),
     PRIMARY KEY (resource_id, content_version, position),
     UNIQUE (resource_id, content_version, measure))",
  "CREATE OR REPLACE FUNCTION mesure_valeurs_iff_mesure(
     v double precision[], s smallint[]) RETURNS boolean
   LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m1254_vec$
     SELECT cardinality(v) = cardinality(s)
        AND array_position(s, NULL) IS NULL
        AND (SELECT bool_and(CASE WHEN val IS NULL THEN st <> 1::smallint
                                  ELSE st = 1::smallint END)
               FROM (SELECT unnest(v) AS val, unnest(s) AS st) AS z) IS TRUE
   $m1254_vec$",
  # Formulation naïve (generate_subscripts + indice de tableau), conservée pour
  # mesurer son coût : ~11x plus lente par ligne que la forme unnest.
  "CREATE OR REPLACE FUNCTION mesure_valeurs_iff_mesure_lent(
     v double precision[], s smallint[]) RETURNS boolean
   LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m1254_vecl$
     SELECT cardinality(v) = cardinality(s)
        AND array_position(s, NULL) IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM generate_subscripts(v, 1) AS i
          WHERE (v[i] IS NOT NULL) IS DISTINCT FROM (s[i] = 1::smallint))
   $m1254_vecl$",
  "CREATE TABLE mesure_vecteur (
     resource_id text NOT NULL, content_version text NOT NULL,
     target_id text NOT NULL CHECK (length(target_id) > 0),
     target_type text NOT NULL CHECK (target_type IN
       ('commune','epci','departement','region','reference')),
     typequ text NOT NULL CHECK (length(typequ) > 0),
     values double precision[] NOT NULL,
     statuses smallint[] NOT NULL,
     n_addresses bigint, n_observed bigint, coverage_status text,
     PRIMARY KEY (resource_id, content_version, target_type, target_id, typequ),
     CONSTRAINT mesure_vecteur_axe CHECK
       (cardinality(values) = 312 AND cardinality(statuses) = 312),
     CONSTRAINT mesure_vecteur_etats CHECK
       (statuses <@ ARRAY[1,2,3,4,5]::smallint[]),
     CONSTRAINT mesure_vecteur_valeur_iff_mesure CHECK
       (mesure_valeurs_iff_mesure(values, statuses)))",
  "CREATE TABLE mesure_projection (
     resource_id text NOT NULL, content_version text NOT NULL,
     target_id text NOT NULL CHECK (length(target_id) > 0),
     target_type text NOT NULL CHECK (target_type IN
       ('commune','epci','departement','region','reference')),
     typequ text NOT NULL CHECK (length(typequ) > 0),
     measure text NOT NULL CHECK (length(measure) > 0),
     value double precision, status smallint NOT NULL CHECK (status BETWEEN 1 AND 5),
     PRIMARY KEY (resource_id, content_version, target_type, target_id, typequ, measure),
     CHECK ((status = 1 AND value IS NOT NULL)
         OR (status <> 1 AND value IS NULL)))")

ddl_index_vecteur <- function() c(
  "CREATE INDEX mesure_vecteur_typequ_idx
   ON mesure_vecteur(resource_id, content_version, target_type, typequ)",
  "CREATE INDEX mesure_projection_filtre_idx
   ON mesure_projection(resource_id, content_version, target_type, typequ, measure)
   INCLUDE (target_id, value)")

ddl_densite <- function() c(
  "CREATE TABLE mesure_densite_scalaire (
     resource_id text NOT NULL, content_version text NOT NULL, cellule_key text NOT NULL,
     target_id text NOT NULL, target_type text NOT NULL,
     value double precision, value_boolean boolean,
     status text NOT NULL CHECK (status IN
       ('measured','suppressed','not_available','unsupported','not_published')),
     PRIMARY KEY (resource_id, content_version, target_id, cellule_key),
     CHECK ((status = 'measured' AND ((value IS NOT NULL) <> (value_boolean IS NOT NULL)))
         OR (status <> 'measured' AND value IS NULL AND value_boolean IS NULL)))",
  "CREATE TABLE mesure_densite_vecteur (
     resource_id text NOT NULL, content_version text NOT NULL,
     target_id text NOT NULL, target_type text NOT NULL,
     values double precision[] NOT NULL, statuses smallint[] NOT NULL,
     PRIMARY KEY (resource_id, content_version, target_id),
     CONSTRAINT mesure_densite_vecteur_axe CHECK
       (cardinality(values) = 1 AND cardinality(statuses) = 1),
     CONSTRAINT mesure_densite_vecteur_valeur_iff_mesure CHECK
       (mesure_valeurs_iff_mesure(values, statuses)))")

# ---------------------------------------------------------------- lignes par disposition

# Construit les lignes étroites d'un seul territoire (73 320 faits + sources).
lignes_narrow_territoire <- function(facts_terr, grille, version = AEDAR_VERSION) {
  # facts_terr : 235 lignes larges, une par typequ, dans l'ordre de grille$typequ.
  measures <- AEDAR_AGGREGATE_MEASURES
  m <- as.matrix(facts_terr[, measures])
  valeurs <- as.vector(t(m))                    # typequ majeur puis mesure
  stopifnot(length(valeurs) == nrow(grille))
  etats <- ifelse(is.na(valeurs), "not_available", "measured")
  value <- as.numeric(valeurs)
  value[is.na(valeurs)] <- NA_real_
  faits <- data.frame(
    resource_id = rep("aedar", length(valeurs)),
    content_version = rep(version, length(valeurs)),
    cellule_key = grille$key,
    target_id = rep(as.character(facts_terr$territory_id[[1L]]), length(valeurs)),
    target_type = rep(as.character(facts_terr$territory_type[[1L]]), length(valeurs)),
    value = value, value_boolean = rep(NA, length(valeurs)),
    status = etats, reason = rep(NA_character_, length(valeurs)),
    support_count = rep(NA_real_, length(valeurs)),
    denominator_count = rep(NA_real_, length(valeurs)),
    stringsAsFactors = FALSE)
  sources <- data.frame(
    resource_id = rep("aedar", length(valeurs)),
    content_version = rep(version, length(valeurs)),
    target_id = faits$target_id, cellule_key = grille$key,
    source_id = rep("aedar_bretagne", length(valeurs)),
    vintage_id = rep("2026-v1", length(valeurs)), stringsAsFactors = FALSE)
  list(fact = faits, source = sources)
}

# Bloc vectoriel d'un territoire : 235 lignes, chacune 312 valeurs + 312 états.
lignes_vecteur_territoire <- function(facts_terr, version = AEDAR_VERSION) {
  measures <- AEDAR_AGGREGATE_MEASURES
  m <- as.matrix(facts_terr[, measures])
  vals <- lapply(seq_len(nrow(m)), function(i) as.numeric(m[i, ]))
  stats <- lapply(vals, function(v) {
    s <- rep(unname(ETATS[["not_available"]]), length(v))
    s[!is.na(v)] <- unname(ETATS[["measured"]])
    s
  })
  data.frame(
    resource_id = rep("aedar", nrow(m)),
    content_version = rep(version, nrow(m)),
    target_id = as.character(facts_terr$territory_id),
    target_type = as.character(facts_terr$territory_type),
    typequ = as.character(facts_terr$TYPEQU),
    values = vapply(vals, litteral_tableau, character(1)),
    statuses = vapply(stats, litteral_tableau, character(1), entier = TRUE),
    n_addresses = as.numeric(facts_terr$n_addresses),
    n_observed = as.numeric(facts_terr$n_observed),
    coverage_status = as.character(facts_terr$coverage_status),
    stringsAsFactors = FALSE)
}

lignes_projection_territoire <- function(facts_terr, version = AEDAR_VERSION,
                                         mesurables = FILTRABLE) {
  out <- lapply(mesurables, function(mesure) {
    v <- as.numeric(facts_terr[[mesure]])
    data.frame(resource_id = rep("aedar", nrow(facts_terr)),
               content_version = rep(version, nrow(facts_terr)),
               target_id = as.character(facts_terr$territory_id),
               target_type = as.character(facts_terr$territory_type),
               typequ = as.character(facts_terr$TYPEQU),
               measure = rep(mesure, nrow(facts_terr)),
               value = v,
               status = ifelse(is.na(v), unname(ETATS[["not_available"]]),
                               unname(ETATS[["measured"]])),
               stringsAsFactors = FALSE)
  })
  do.call(rbind, out)
}

# Lignes `legacy` (aedar_territorial_aggregate) avec le constructeur du producteur.
lignes_legacy <- function(projection, facts) {
  proj <- list(facts = facts, typequ_metadata = projection$typequ_metadata,
               source = projection$source)
  lignes <- .lignes_aedar_agregat(proj, summary = FALSE)$aedar_territorial_aggregate
  lignes
}

# ---------------------------------------------------------------- lectures

lecture_narrow <- function(con, version, target) DBI::dbGetQuery(con, sprintf(
  "SELECT cellule_key, value, status FROM mesure_narrow_fact
   WHERE resource_id='aedar' AND content_version='%s' AND target_id='%s' ORDER BY cellule_key",
  version, target))

lecture_narrow_typequ <- function(con, version, target, typequ) DBI::dbGetQuery(con, sprintf(
  "SELECT cellule_key, value FROM mesure_narrow_fact
   WHERE resource_id='aedar' AND content_version='%s' AND target_id='%s'
     AND cellule_key >= 't:%s.h' AND cellule_key < 't:%s.i' ORDER BY cellule_key",
  version, target, typequ, typequ))

# Analyse d'un littéral de tableau PostgreSQL unidimensionnel (RPostgres 1.4.10
# rend les colonnes de tableau en TEXTE : l'analyse fait donc partie de la
# lecture mesurée ; psycopg, côté API, analyse en C et irait plus vite).
parse_tableau <- function(z) {
  if (length(z) != 1L || is.na(z)) return(NULL)
  x <- sub("^\\{", "", sub("\\}$", "", z))
  if (!nzchar(x)) return(numeric(0))
  x <- strsplit(x, ",", fixed = TRUE)[[1L]]
  x[x == "NULL"] <- NA_character_
  as.numeric(x)
}

lecture_vecteur <- function(con, version, target) {
  d <- DBI::dbGetQuery(con, sprintf(
    paste0("SELECT typequ, values, statuses FROM mesure_vecteur WHERE resource_id='aedar' ",
           "AND content_version='%s' AND target_type='commune' AND target_id='%s' ORDER BY typequ"),
    version, target))
  d$values <- lapply(d$values, parse_tableau)
  d$statuses <- lapply(d$statuses, parse_tableau)
  d
}

lecture_vecteur_typequ <- function(con, version, target, typequ) {
  d <- DBI::dbGetQuery(con, sprintf(
    paste0("SELECT values, statuses FROM mesure_vecteur WHERE resource_id='aedar' ",
           "AND content_version='%s' AND target_type='commune' AND target_id='%s' AND typequ='%s'"),
    version, target, typequ))
  d$values <- lapply(d$values, parse_tableau)
  d$statuses <- lapply(d$statuses, parse_tableau)
  d
}

lecture_legacy <- function(con, target) DBI::dbGetQuery(con, sprintf(
  "SELECT typequ, measures FROM aedar_territorial_aggregate
   WHERE territory_type='commune' AND territory_id='%s' ORDER BY typequ", target))

lecture_legacy_typequ <- function(con, target, typequ) DBI::dbGetQuery(con, sprintf(
  "SELECT measures FROM aedar_territorial_aggregate
   WHERE territory_type='commune' AND territory_id='%s' AND typequ='%s'", target, typequ))

# Assemblage côté client : 235 × 312 depuis chaque disposition.
assemblage <- function(type, x) {
  fonction <- switch(type,
    narrow = function() matrix(x$value, nrow = 235L, ncol = 312L, byrow = TRUE),
    vecteur = function() do.call(rbind, x$values),
    legacy = function() t(vapply(x$measures, function(z) as.numeric(jsonlite::fromJSON(z)),
                                 numeric(312))))
  chrono(fonction, n = 20L, chauffe = 2L)
}

# ---------------------------------------------------------------- filtres

filtre_attendu <- function(facts, echantillon = NULL, typequ = FILTRE_TYPEQU,
                           mesure = FILTRE_MESURE, seuil = FILTRE_SEUIL) {
  x <- facts[facts$territory_type == "commune" & facts$TYPEQU == typequ, ]
  if (!is.null(echantillon)) x <- x[x$territory_id %in% echantillon, ]
  sort(as.character(x$territory_id[!is.na(x[[mesure]]) & x[[mesure]] > seuil]))
}

sql_filtre_narrow <- function(version, typequ, mesure, seuil)
  sprintf(paste0("SELECT target_id FROM mesure_narrow_fact WHERE resource_id='aedar' ",
    "AND content_version='%s' AND target_type='commune' AND cellule_key='%s' AND value > %s"),
    version, cle_mesure(typequ, mesure), format(seuil))

sql_filtre_vecteur <- function(version, k, typequ, seuil)
  sprintf(paste0("SELECT target_id FROM mesure_vecteur WHERE resource_id='aedar' ",
    "AND content_version='%s' AND target_type='commune' AND typequ='%s' AND values[%d] > %s"),
    version, typequ, k, format(seuil))

sql_filtre_projection <- function(version, typequ, mesure, seuil)
  sprintf(paste0("SELECT target_id FROM mesure_projection WHERE resource_id='aedar' ",
    "AND content_version='%s' AND target_type='commune' AND typequ='%s' ",
    "AND measure='%s' AND value > %s"),
    version, typequ, mesure, format(seuil))

sql_filtre_legacy <- function(typequ, mesure, seuil)
  sprintf(paste0("SELECT territory_id FROM aedar_territorial_aggregate ",
    "WHERE territory_type='commune' AND typequ='%s' ",
    "AND (measures->>'%s')::double precision > %s"), typequ, mesure, format(seuil))

mesure_filtre <- function(con, label, sql, attendu, avec_index = TRUE,
                          n = 15L, planifier = FALSE) {
  if (!avec_index) {
    DBI::dbExecute(con, "SET enable_indexscan = off")
    DBI::dbExecute(con, "SET enable_bitmapscan = off")
    on.exit({
      DBI::dbExecute(con, "RESET enable_indexscan")
      DBI::dbExecute(con, "RESET enable_bitmapscan")
    }, add = TRUE)
  }
  obt <- chrono(function() DBI::dbGetQuery(con, sql), n = n, chauffe = 2L)
  ids <- sort(unique(as.character(obt$dernier[[1L]])))
  res <- list(layout = label, index = avec_index, matched = length(ids),
              p50_ms = obt$p50, p95_ms = obt$p95, min_ms = obt$min, max_ms = obt$max,
              expected = length(attendu),
              same_result_set = identical(ids, attendu))
  if (planifier) res$plan <- plan(con, sql)
  res
}

# ---------------------------------------------------------------- phase sample

phase_sample <- function(con, schema) {
  cat("phase sample: reading artefacts\n")
  a <- lire_artefact_aedar()
  facts <- a$projection$facts
  grille <- espace_cellules(sort(unique(facts$TYPEQU)))
  echantillon <- echantillon_communes(facts)
  cat("sample communes:", paste(echantillon, collapse = ", "), "\n")
  f_ech <- facts[facts$territory_type == "commune" & facts$territory_id %in% echantillon, ]
  f_ech <- f_ech[order(match(f_ech$TYPEQU, sort(unique(facts$TYPEQU)))), ]

  # source_dataset/source_vintage (FK du magasin et des tables legacy)
  DBI::dbExecute(con, "INSERT INTO source_dataset(source_id,name) VALUES('aedar_bretagne','aedar_bretagne')")
  DBI::dbExecute(con, "INSERT INTO source_vintage(source_id,vintage_id,version,reference_date,publication_date) VALUES('aedar_bretagne','2026-v1','2026-v1',NULL,'2026-09-30')")

  for (d in c(ddl_narrow(), ddl_vecteur(), ddl_densite()))
    DBI::dbExecute(con, d)

  # axe + dimension
  DBI::dbWriteTable(con, "mesure_axe", axe_mesures(a$mesures), append = TRUE, row.names = FALSE)
  DBI::dbWriteTable(con, "mesure_narrow_dimension",
                    data.frame(resource_id = rep("aedar", nrow(grille)),
                               content_version = rep(AEDAR_VERSION, nrow(grille)),
                               cellule_key = grille$key,
                               coordinates = grille$coordinates,
                               stringsAsFactors = FALSE),
                    append = TRUE, row.names = FALSE)

  # ---------- écritures
  terrs <- split(f_ech, f_ech$territory_id)
  narrow_avec <- list(seconds = 0, per_territory = list())
  for (id in names(terrs)) {
    lignes <- lignes_narrow_territoire(terrs[[id]], grille)
    r <- horloge(DBI::dbWithTransaction(con, {
      DBI::dbWriteTable(con, "mesure_narrow_fact", lignes$fact, append = TRUE, row.names = FALSE)
      DBI::dbWriteTable(con, "mesure_narrow_source", lignes$source, append = TRUE, row.names = FALSE)
    }))
    narrow_avec$seconds <- narrow_avec$seconds + r$seconds
    narrow_avec$per_territory[[id]] <- r$seconds
    cat("  narrow territory", id, r$seconds, "s\n")
  }
  vider_analyse(con, c("mesure_narrow_dimension", "mesure_narrow_fact", "mesure_narrow_source"))
  tailles_narrow_base <- tailles(con, schema, c("mesure_narrow_dimension", "mesure_narrow_fact",
                                               "mesure_narrow_source"))

  # sans le trigger différé (même volume, même contenu, toujours sans index)
  DBI::dbExecute(con, "TRUNCATE mesure_narrow_source, mesure_narrow_fact")
  DBI::dbExecute(con, "ALTER TABLE mesure_narrow_fact DISABLE TRIGGER mesure_narrow_source_required")
  DBI::dbExecute(con, "ALTER TABLE mesure_narrow_source DISABLE TRIGGER mesure_narrow_source_not_empty")
  narrow_sans <- list(seconds = 0, per_territory = list())
  for (id in names(terrs)) {
    lignes <- lignes_narrow_territoire(terrs[[id]], grille)
    r <- horloge(DBI::dbWithTransaction(con, {
      DBI::dbWriteTable(con, "mesure_narrow_fact", lignes$fact, append = TRUE, row.names = FALSE)
      DBI::dbWriteTable(con, "mesure_narrow_source", lignes$source, append = TRUE, row.names = FALSE)
    }))
    narrow_sans$seconds <- narrow_sans$seconds + r$seconds
    narrow_sans$per_territory[[id]] <- r$seconds
  }
  DBI::dbExecute(con, "ALTER TABLE mesure_narrow_fact ENABLE TRIGGER mesure_narrow_source_required")
  DBI::dbExecute(con, "ALTER TABLE mesure_narrow_source ENABLE TRIGGER mesure_narrow_source_not_empty")
  # recharger avec le trigger pour laisser l'état nominal
  DBI::dbExecute(con, "TRUNCATE mesure_narrow_source, mesure_narrow_fact")
  for (id in names(terrs)) {
    lignes <- lignes_narrow_territoire(terrs[[id]], grille)
    DBI::dbWithTransaction(con, {
      DBI::dbWriteTable(con, "mesure_narrow_fact", lignes$fact, append = TRUE, row.names = FALSE)
      DBI::dbWriteTable(con, "mesure_narrow_source", lignes$source, append = TRUE, row.names = FALSE)
    })
  }
  vider_analyse(con, c("mesure_narrow_fact", "mesure_narrow_source"))
  # l'index de filtre (absent des tables 050) : coût de construction et octets
  idx_narrow <- horloge(for (d in ddl_index_narrow()) DBI::dbExecute(con, d))
  vider_analyse(con, "mesure_narrow_fact")
  tailles_narrow_indexe <- tailles(con, schema, "mesure_narrow_fact")

  # vecteur (échantillon)
  vect <- do.call(rbind, lapply(terrs, lignes_vecteur_territoire))
  exemple <- c(NA_real_, 0, 0.1234567890123456, seq_len(309) / 7)
  t_lit <- horloge({ replicate(1000L, litteral_tableau(exemple)); NULL })
  ecrit_vecteur <- inserer_blocs(con, "mesure_vecteur", vect, 2000L)
  vider_analyse(con, "mesure_vecteur")
  tailles_vecteur_base <- tailles(con, schema, c("mesure_vecteur", "mesure_axe"))
  idx_vecteur <- horloge(DBI::dbExecute(con, ddl_index_vecteur()[[1L]]))
  vider_analyse(con, "mesure_vecteur")
  tailles_vecteur_indexe <- tailles(con, schema, "mesure_vecteur")

  # projection (échantillon)
  proj <- do.call(rbind, lapply(terrs, lignes_projection_territoire))
  ecrit_proj <- inserer_blocs(con, "mesure_projection", proj, 20000L)
  vider_analyse(con, "mesure_projection")
  tailles_proj_base <- tailles(con, schema, "mesure_projection")
  idx_proj <- horloge(DBI::dbExecute(con, ddl_index_vecteur()[[2L]]))
  vider_analyse(con, "mesure_projection")
  tailles_proj_indexe <- tailles(con, schema, "mesure_projection")

  # legacy (échantillon) — le constructeur du producteur, COPY ensuite
  legacy <- lignes_legacy(a$projection, f_ech)
  ecrit_legacy <- inserer_blocs(con, "aedar_territorial_aggregate", legacy, 2000L)
  summary_rows <- project_aedar_territory_summary(f_ech, a$projection$source)
  names(summary_rows)[names(summary_rows) == "vintage"] <- "vintage_id"
  ecrit_summary <- inserer_blocs(con, "aedar_territory_summary", summary_rows, 2000L)
  vider_analyse(con, c("aedar_territorial_aggregate", "aedar_territory_summary"))

  # densite : scalaire vs vecteur de longueur 1
  dens <- readRDS(file.path(DENSITE_STORE, "cellules.rds"))
  dfact <- dens$cellule_fact
  dscal <- data.frame(resource_id = dfact$resource_id, content_version = dfact$content_version,
                      cellule_key = dfact$cellule_key, target_id = dfact$target_id,
                      target_type = dfact$target_type, value = as.numeric(dfact$value),
                      value_boolean = NA, status = as.character(dfact$status),
                      stringsAsFactors = FALSE)
  dvec <- data.frame(resource_id = dfact$resource_id, content_version = dfact$content_version,
                     target_id = dfact$target_id, target_type = dfact$target_type,
                     values = vapply(seq_len(nrow(dfact)), function(i)
                       litteral_tableau(as.numeric(dfact$value[[i]])), character(1)),
                     statuses = vapply(seq_len(nrow(dfact)), function(i)
                       litteral_tableau(unname(ETATS[["measured"]]), entier = TRUE), character(1)),
                     stringsAsFactors = FALSE)
  ecrit_dens_scal <- inserer_blocs(con, "mesure_densite_scalaire", dscal, 50000L)
  ecrit_dens_vec <- inserer_blocs(con, "mesure_densite_vecteur", dvec, 50000L)
  vider_analyse(con, c("mesure_densite_scalaire", "mesure_densite_vecteur"))

  tailles_tout <- tailles(con, schema, c(
    "mesure_narrow_dimension", "mesure_narrow_fact", "mesure_narrow_source",
    "mesure_vecteur", "mesure_projection", "mesure_axe",
    "aedar_territorial_aggregate", "aedar_territory_summary",
    "mesure_densite_scalaire", "mesure_densite_vecteur"))
  tailles_variantes <- list(
    narrow_base = tailles_narrow_base,
    narrow_indexe = tailles_narrow_indexe,
    vecteur_base = tailles_vecteur_base,
    vecteur_indexe = tailles_vecteur_indexe,
    projection_base = tailles_proj_base,
    projection_indexe = tailles_proj_indexe)
  index_builds <- list(narrow_filtre_s = idx_narrow$seconds,
                       vecteur_typequ_s = idx_vecteur$seconds,
                       projection_filtre_s = idx_proj$seconds)

  # ---------- lectures
  cible <- echantillon[[1L]]
  rd <- list(
    narrow_all = sans_champs(chrono(function() lecture_narrow(con, AEDAR_VERSION, cible), 25L), "dernier"),
    narrow_typequ = sans_champs(chrono(function() lecture_narrow_typequ(con, AEDAR_VERSION, cible, FILTRE_TYPEQU), 25L), "dernier"),
    vecteur_all = sans_champs(chrono(function() lecture_vecteur(con, AEDAR_VERSION, cible), 25L), "dernier"),
    vecteur_typequ = sans_champs(chrono(function() lecture_vecteur_typequ(con, AEDAR_VERSION, cible, FILTRE_TYPEQU), 25L), "dernier"),
    legacy_all = sans_champs(chrono(function() lecture_legacy(con, cible), 25L), "dernier"),
    legacy_typequ = sans_champs(chrono(function() lecture_legacy_typequ(con, cible, FILTRE_TYPEQU), 25L), "dernier"),
    projection_all = sans_champs(chrono(function() DBI::dbGetQuery(con, sprintf(
      "SELECT typequ, measure, value FROM mesure_projection WHERE resource_id='aedar' AND content_version='%s' AND target_id='%s'",
      AEDAR_VERSION, cible)), 25L), "dernier"),
    densite_scalaire = sans_champs(chrono(function() DBI::dbGetQuery(con, sprintf(
      "SELECT value FROM mesure_densite_scalaire WHERE target_id='%s'", dfact$target_id[[1L]])), 25L), "dernier"),
    densite_vecteur = sans_champs(chrono(function() DBI::dbGetQuery(con, sprintf(
      "SELECT values[1] AS value FROM mesure_densite_vecteur WHERE target_id='%s'", dfact$target_id[[1L]])), 25L), "dernier"))

  # assemblage client (235 × 312)
  asm <- list(
    narrow = sans_champs(assemblage("narrow", lecture_narrow(con, AEDAR_VERSION, cible)), "dernier"),
    vecteur = sans_champs(assemblage("vecteur", lecture_vecteur(con, AEDAR_VERSION, cible)), "dernier"),
    legacy = sans_champs(assemblage("legacy", lecture_legacy(con, cible)), "dernier"))

  # ---------- filtres (échantillon)
  k <- match(FILTRE_MESURE, AEDAR_AGGREGATE_MEASURES)
  attendu <- filtre_attendu(facts, echantillon)
  filtres <- list(
    narrow_index = mesure_filtre(con, "narrow", sql_filtre_narrow(AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, TRUE, planifier = TRUE),
    narrow_seq = mesure_filtre(con, "narrow", sql_filtre_narrow(AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, FALSE, planifier = TRUE),
    vecteur_index = mesure_filtre(con, "vecteur", sql_filtre_vecteur(AEDAR_VERSION, k, FILTRE_TYPEQU, FILTRE_SEUIL), attendu, TRUE, planifier = TRUE),
    vecteur_seq = mesure_filtre(con, "vecteur", sql_filtre_vecteur(AEDAR_VERSION, k, FILTRE_TYPEQU, FILTRE_SEUIL), attendu, FALSE, planifier = TRUE),
    projection_index = mesure_filtre(con, "projection", sql_filtre_projection(AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, TRUE, planifier = TRUE),
    projection_seq = mesure_filtre(con, "projection", sql_filtre_projection(AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, FALSE, planifier = TRUE),
    legacy_index = mesure_filtre(con, "legacy", sql_filtre_legacy(FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, TRUE, planifier = TRUE),
    legacy_seq = mesure_filtre(con, "legacy", sql_filtre_legacy(FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, FALSE, planifier = TRUE))

  # ---------- plans représentatifs
  plans <- list(
    narrow_all = plan(con, sprintf("SELECT cellule_key, value, status FROM mesure_narrow_fact WHERE resource_id='aedar' AND content_version='%s' AND target_id='%s' ORDER BY cellule_key", AEDAR_VERSION, cible)),
    vecteur_all = plan(con, sprintf("SELECT typequ, values, statuses FROM mesure_vecteur WHERE resource_id='aedar' AND content_version='%s' AND target_type='commune' AND target_id='%s' ORDER BY typequ", AEDAR_VERSION, cible)),
    legacy_all = plan(con, sprintf("SELECT typequ, measures FROM aedar_territorial_aggregate WHERE territory_type='commune' AND territory_id='%s' ORDER BY typequ", cible)))

  # ---------- intégrité par élément (échantillon)
  integrite <- list(
    check_rows = DBI::dbGetQuery(con, "SELECT count(*) AS bad FROM mesure_vecteur WHERE NOT mesure_valeurs_iff_mesure(values, statuses)")$bad,
    check_partiel = DBI::dbGetQuery(con, "SELECT count(*) AS bad FROM mesure_vecteur WHERE NOT mesure_valeurs_iff_mesure(values[1:50], statuses[1:50])")$bad,
    verify_fast = sans_champs(chrono(function() DBI::dbGetQuery(con,
      "SELECT count(*) FROM mesure_vecteur WHERE NOT mesure_valeurs_iff_mesure(values, statuses)"), 15L), "dernier"),
    verify_slow = sans_champs(chrono(function() DBI::dbGetQuery(con,
      "SELECT count(*) FROM mesure_vecteur WHERE NOT mesure_valeurs_iff_mesure_lent(values, statuses)"), 5L, 2L), "dernier"))

  list(phase = "sample", schema = schema, echantillon = echantillon,
       n_territoires = length(echantillon), n_lignes_larges = nrow(f_ech),
       tables = tailles_tout, tailles_variantes = tailles_variantes,
       index_builds = index_builds,
       ecritures = list(
         narrow_avec_trigger = narrow_avec,
         narrow_sans_trigger = narrow_sans,
         vecteur = ecrit_vecteur, projection = ecrit_proj,
         legacy_copy = ecrit_legacy, legacy_summary_copy = ecrit_summary,
         densite_scalaire = ecrit_dens_scal, densite_vecteur = ecrit_dens_vec),
       litteral_312_ms_per_row = round(t_lit$seconds, 3),
       lectures = rd, assemblage = asm, filtres = filtres, plans = plans,
       integrite = integrite)
}

# ---------------------------------------------------------------- phase vector-full

phase_vector_full <- function(con, schema) {
  cat("phase vector-full: reading artefact\n")
  a <- lire_artefact_aedar()
  facts <- a$projection$facts
  ordre <- order(facts$territory_type, facts$territory_id,
                 match(facts$TYPEQU, sort(unique(facts$TYPEQU))))
  facts <- facts[ordre, ]
  for (d in ddl_vecteur()) DBI::dbExecute(con, d)
  DBI::dbWriteTable(con, "mesure_axe", axe_mesures(a$mesures), append = TRUE, row.names = FALSE)

  # ---- vecteur complet : littéraux construits par blocs, COPY borné
  bloc <- 20000L
  n <- nrow(facts)
  charger <- function(with_check) {
    totals <- c(literal = 0, copy = 0)
    for (start in seq.int(1L, n, by = bloc)) {
      fin <- min(start + bloc - 1L, n)
      x <- facts[start:fin, , drop = FALSE]
      t0 <- maintenant_ms()
      df <- lignes_vecteur_territoire(x)
      totals[["literal"]] <- totals[["literal"]] + (maintenant_ms() - t0) / 1000
      t0 <- maintenant_ms()
      DBI::dbWriteTable(con, "mesure_vecteur", df, append = TRUE, row.names = FALSE)
      totals[["copy"]] <- totals[["copy"]] + (maintenant_ms() - t0) / 1000
    }
    totals
  }
  avec <- charger(TRUE)
  cat("  vector loaded:", n, "rows; literals", round(avec[["literal"]], 1),
      "s; copy with check", round(avec[["copy"]], 1), "s\n")
  vider_analyse(con, "mesure_vecteur")
  tailles_vecteur_base <- tailles(con, schema, c("mesure_vecteur", "mesure_axe"))

  # ---- coût du contrôle par élément : recharger sans la contrainte (sans index)
  DBI::dbExecute(con, "TRUNCATE mesure_vecteur")
  DBI::dbExecute(con, "ALTER TABLE mesure_vecteur DROP CONSTRAINT mesure_vecteur_valeur_iff_mesure")
  sans <- charger(FALSE)
  cat("  vector reloaded without per-element check: copy", round(sans[["copy"]], 1), "s\n")
  vider_analyse(con, "mesure_vecteur")
  tailles_sans_check <- tailles(con, schema, "mesure_vecteur")
  idx_vecteur <- horloge(DBI::dbExecute(con, ddl_index_vecteur()[[1L]]))
  vider_analyse(con, "mesure_vecteur")
  tailles_vecteur_indexe <- tailles(con, schema, "mesure_vecteur")
  verif <- function(fonction, n = 10L, chauffe = 2L)
    sans_champs(chrono(function() DBI::dbGetQuery(con, sprintf(
      "SELECT count(*) FROM mesure_vecteur WHERE NOT %s(values, statuses)", fonction)),
      n = n, chauffe = chauffe), "dernier")
  integrite <- list(
    rows_bad = DBI::dbGetQuery(con, "SELECT count(*) AS bad FROM mesure_vecteur WHERE NOT mesure_valeurs_iff_mesure(values, statuses)")$bad,
    element_nul = DBI::dbGetQuery(con, "SELECT count(*) AS n FROM mesure_vecteur WHERE values[3] IS NULL AND typequ='A104'")$n,
    literal_seconds = round(avec[["literal"]], 3),
    copy_sans_check_s = round(sans[["copy"]], 3),
    copy_avec_check_s = round(avec[["copy"]], 3),
    check_per_row_us = round((avec[["copy"]] - sans[["copy"]]) / n * 1e6, 2),
    verify_fast = verif("mesure_valeurs_iff_mesure", 10L, 2L),
    verify_slow = verif("mesure_valeurs_iff_mesure_lent", 2L, 1L))

  # ---- projection filtrante (6 mesures)
  proj <- lignes_projection_territoire(facts)
  ecrit_proj <- inserer_blocs(con, "mesure_projection", proj, 100000L)
  vider_analyse(con, "mesure_projection")
  tailles_proj_base <- tailles(con, schema, "mesure_projection")
  idx_proj <- horloge(DBI::dbExecute(con, ddl_index_vecteur()[[2L]]))
  vider_analyse(con, "mesure_projection")
  tailles_proj_indexe <- tailles(con, schema, "mesure_projection")

  # ---- lectures
  cible <- sort(unique(facts$territory_id[facts$territory_type == "commune"]))[[1L]]
  rd <- list(
    vecteur_all = sans_champs(chrono(function() lecture_vecteur(con, AEDAR_VERSION, cible), 25L), "dernier"),
    vecteur_typequ = sans_champs(chrono(function() lecture_vecteur_typequ(con, AEDAR_VERSION, cible, FILTRE_TYPEQU), 25L), "dernier"),
    projection_all = sans_champs(chrono(function() DBI::dbGetQuery(con, sprintf(
      "SELECT typequ, measure, value FROM mesure_projection WHERE resource_id='aedar' AND content_version='%s' AND target_id='%s'",
      AEDAR_VERSION, cible)), 25L), "dernier"))
  asm <- list(
    vecteur = sans_champs(assemblage("vecteur", lecture_vecteur(con, AEDAR_VERSION, cible)), "dernier"))

  # ---- filtres pleine échelle
  k <- match(FILTRE_MESURE, AEDAR_AGGREGATE_MEASURES)
  attendu <- filtre_attendu(facts)
  filtres <- list(
    vecteur_index = mesure_filtre(con, "vecteur", sql_filtre_vecteur(AEDAR_VERSION, k, FILTRE_TYPEQU, FILTRE_SEUIL), attendu, TRUE),
    vecteur_seq = mesure_filtre(con, "vecteur", sql_filtre_vecteur(AEDAR_VERSION, k, FILTRE_TYPEQU, FILTRE_SEUIL), attendu, FALSE),
    projection_index = mesure_filtre(con, "projection", sql_filtre_projection(AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, TRUE),
    projection_seq = mesure_filtre(con, "projection", sql_filtre_projection(AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, FALSE))
  # plan du filtre indexé (mesure_filtre le calcule pour le premier appel seulement)
  filtres$vecteur_index$index <- TRUE
  filtres$vecteur_index$plan <- plan(con, sql_filtre_vecteur(AEDAR_VERSION, k, FILTRE_TYPEQU, FILTRE_SEUIL))
  filtres$projection_index$plan <- plan(con, sql_filtre_projection(AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL))

  plans <- list(
    vecteur_all = plan(con, sprintf("SELECT typequ, values, statuses FROM mesure_vecteur WHERE resource_id='aedar' AND content_version='%s' AND target_type='commune' AND target_id='%s' ORDER BY typequ", AEDAR_VERSION, cible)),
    vecteur_typequ = plan(con, sql_filtre_vecteur(AEDAR_VERSION, k, FILTRE_TYPEQU, FILTRE_SEUIL)),
    projection = plan(con, sql_filtre_projection(AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL)))

  list(phase = "vector-full", schema = schema, n_rows = n,
       tables = tailles_vecteur_indexe,
       tailles_variantes = list(vecteur_base = tailles_vecteur_base,
                                vecteur_indexe = tailles_vecteur_indexe,
                                vecteur_sans_check = tailles_sans_check,
                                projection_base = tailles_proj_base,
                                projection_indexe = tailles_proj_indexe),
       index_builds = list(vecteur_typequ_s = idx_vecteur$seconds,
                           projection_filtre_s = idx_proj$seconds),
       ecritures = list(
         vecteur_avec_check = list(rows = n, literal_seconds = round(avec[["literal"]], 3),
                                   copy_seconds = round(avec[["copy"]], 3)),
         vecteur_sans_check = list(rows = n, literal_seconds = round(sans[["literal"]], 3),
                                   copy_seconds = round(sans[["copy"]], 3)),
         projection = ecrit_proj),
       integrite = integrite, lectures = rd, assemblage = asm, filtres = filtres,
       plans = plans)
}

# ---------------------------------------------------------------- phase legacy-full

phase_legacy_full <- function(con, schema) {
  cat("phase legacy-full: reading artefact\n")
  a <- lire_artefact_aedar()
  facts <- a$projection$facts
  paires <- unique(facts[c("territory_type", "territory_id")])
  # écrivain réel du producteur (upsert JSON par lots de 2 000, une transaction)
  cat("  publishing through publish_aedar_aggregates()\n")
  t_reel <- horloge(publish_aedar_aggregates(a$projection, con,
    reference_version = "mesure-1254", reference_pairs = paires,
    version = AEDAR_VERSION))
  cat("  legacy writer:", t_reel$seconds, "s\n")
  vider_analyse(con, c("aedar_territorial_aggregate", "aedar_territory_summary"))
  tailles_reel <- tailles(con, schema, c("aedar_territorial_aggregate", "aedar_territory_summary"))

  # ligne de base COPY : mêmes lignes, écrites en bloc
  legacy <- lignes_legacy(a$projection, facts)
  DBI::dbExecute(con, "TRUNCATE aedar_territorial_aggregate")
  ecrit_copy <- inserer_blocs(con, "aedar_territorial_aggregate", legacy, 5000L)
  vider_analyse(con, "aedar_territorial_aggregate")
  tailles_copy <- tailles(con, schema, "aedar_territorial_aggregate")

  cible <- sort(unique(facts$territory_id[facts$territory_type == "commune"]))[[1L]]
  rd <- list(
    legacy_all = sans_champs(chrono(function() lecture_legacy(con, cible), 25L), "dernier"),
    legacy_typequ = sans_champs(chrono(function() lecture_legacy_typequ(con, cible, FILTRE_TYPEQU), 25L), "dernier"),
    summary_all = sans_champs(chrono(function() DBI::dbGetQuery(con, sprintf(
      "SELECT measure, value, status FROM aedar_territory_summary WHERE territory_type='commune' AND territory_id='%s'", cible)), 25L), "dernier"))
  asm <- list(legacy = sans_champs(assemblage("legacy", lecture_legacy(con, cible)), "dernier"))
  attendu <- filtre_attendu(facts)
  filtres <- list(
    legacy_index = mesure_filtre(con, "legacy", sql_filtre_legacy(FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, TRUE),
    legacy_seq = mesure_filtre(con, "legacy", sql_filtre_legacy(FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendu, FALSE))
  filtres$legacy_index$plan <- plan(con, sql_filtre_legacy(FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL))
  plans <- list(
    legacy_all = plan(con, sprintf("SELECT typequ, measures FROM aedar_territorial_aggregate WHERE territory_type='commune' AND territory_id='%s' ORDER BY typequ", cible)),
    legacy_typequ = plan(con, sprintf("SELECT measures FROM aedar_territorial_aggregate WHERE territory_type='commune' AND territory_id='%s' AND typequ='%s'", cible, FILTRE_TYPEQU)))
  list(phase = "legacy-full", schema = schema,
       tables = rbind(tailles_reel[tailles_reel$table == "aedar_territory_summary", ],
                      tailles_copy),
       ecritures = list(real_writer = list(seconds = t_reel$seconds,
                                           result = t_reel$value),
                        copy_baseline = ecrit_copy),
       lectures = rd, assemblage = asm, filtres = filtres, plans = plans)
}

# ---------------------------------------------------------------- main

con <- connexion()
on.exit(DBI::dbDisconnect(con))
schema <- Sys.getenv("LUSK_VOLUME_SCHEMA")
meta <- list(phase = PHASE, schema = schema,
             postgres = reglages(con),
             artefact_aedar = AEDAR_STORE, artefact_densite = DENSITE_STORE,
             version = AEDAR_VERSION, filterable = FILTRABLE,
             filtre = list(typequ = FILTRE_TYPEQU, mesure = FILTRE_MESURE,
                           seuil = FILTRE_SEUIL),
             started_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%S%z"))
cat("connected to", schema, "\n")

res <- switch(PHASE,
  sample = phase_sample(con, schema),
  `vector-full` = phase_vector_full(con, schema),
  `legacy-full` = phase_legacy_full(con, schema))

sortie <- c(meta, list(results = res))
fichier <- file.path(sortie_dir, paste0("phase-", PHASE, ".json"))
jsonlite::write_json(sortie, fichier, auto_unbox = TRUE, pretty = TRUE, digits = 17,
                     null = "null")
cat("written:", fichier, "\n")
cat("MEASURE_PHASE_OK\n")
