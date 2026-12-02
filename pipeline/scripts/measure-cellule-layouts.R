#!/usr/bin/env Rscript
# Mesure des dispositions physiques d'une Cellule pour `aedar` (#1254, ADR-0050) --
#
# MESURE SEULE : ce script ne modifie ni le magasin, ni les migrations, ni les
# lecteurs, ni les convertisseurs. Il écrit des tables de mesure dans le schéma
# jetable que `pipeline/scripts/run-volume.ps1` crée et supprime, lit l'artefact
# `aedar` de la recette #1217 EN PLACE (lecture seule) et écrit un JSON de
# résultats dans LUSK_MEASURE_OUT (défaut E:/Temp/opencode/work-1254).
#
# Lancer DEPUIS la racine du dépôt, via le lanceur de volume (seul point d'entrée) :
#   powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/scripts/run-volume.ps1 `
#     -Script pipeline/scripts/measure-cellule-layouts.R -ScriptArgs <phase>
# Phases (une invocation du lanceur chacune) :
#   sample       les quatre dispositions sur le MÊME échantillon de 8 communes ;
#   vector-full  les dispositions vectorielles sur l'artefact complet ;
#   legacy-full  les tables `aedar_*` réelles sur l'artefact complet ;
#   checks       tests négatifs de l'intégrité par élément + sondes du planificateur.
#
# Dispositions (voir docs/cellule-layout-measure-1254.md) :
#   narrow       une ligne par Cellule (DDL de la migration 050, TYPEQU en tête de clé),
#                avec sa provenance par Cellule ; JAMAIS chargée en entier (échantillon) ;
#   vecteur      une ligne par (ressource, version, cible, TYPEQU) : `values float8[312]`
#                + `statuses smallint[312]`, plus UNE ligne de provenance par ligne
#                stockée (table `mesure_vecteur_source`, même contrainte différée que 050) ;
#   projection   vecteur + table étroite pour les six mesures de FILTRABLE ;
#   expr         vecteur + un index d'expression par mesure filtrable (`values[k]`) ;
#   legacy       les tables `aedar_*` réelles (ligne de référence).
#
# CE QUI EST CODÉ EN DUR DANS LA MESURE (une forme générique devrait le déclarer) :
#   - FILTRABLE : les six mesures `count_10_*_share` sont fixées ici ; un champ du
#     descripteur est une PROPOSITION, pas un fait existant ;
#   - 312 : la longueur de l'axe figure dans la contrainte CHECK du vecteur ;
#   - la position i de `values`/`statuses` <-> `mesure_axe.position` n'est liée par
#     AUCUNE contrainte : le script relit les positions dans `mesure_axe` et vérifie
#     qu'elles égalent l'ordre de l'artefact ;
#   - un index d'expression exige un indice CONSTANT (`values[79]`) : le lecteur
#     générique devrait résoudre k depuis l'axe puis l'insérer dans le SQL.
#
# Ce script ne supprime ni ne copie aucun fichier ; ses seules écritures hors base
# sont les JSON de résultats.

suppressPackageStartupMessages(pkgload::load_all(".", quiet = TRUE))

AEDAR_STORE <- "E:/Temp/opencode/rollout-1143/artefacts-1217/aedar/a1c901f85a5e8d598893833126438e75"
DENSITE_STORE <- "E:/Temp/opencode/rollout-1143/artefacts-1217/densite/db972a644ecb7bd828869fd685606666"
AEDAR_VERSION <- "a1c901f85a5e8d598893833126438e75"
FILTRABLE <- paste0("count_10_", c("walk", "transit", "transit_gain", "bike_lts2",
                                    "bike_lts4", "car"), "_share")
FILTRE_TYPEQU <- "A504"
FILTRE_MESURE <- "count_10_walk_share"
FILTRE_SEUIL <- 0.5
ECHANTILLON_COMMUNES <- 8L       # plafond propriétaire : quelques territoires, base < 1 Go
RUNS <- 25L                      # >= 20 exigés par le ticket, partout
ETATS <- c(measured = 1L, suppressed = 2L, not_available = 3L,
           unsupported = 4L, not_published = 5L)

args <- commandArgs(TRUE)
PHASE <- if (length(args)) args[[1L]] else ""
if (!PHASE %in% c("sample", "vector-full", "legacy-full", "checks"))
  stop("phase must be one of: sample, vector-full, legacy-full, checks", call. = FALSE)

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

exec <- function(con, sql) DBI::dbExecute(con, sql)
q1 <- function(con, sql) DBI::dbGetQuery(con, sql)
maintenant_ms <- function() as.numeric(Sys.time()) * 1000
sans_champs <- function(x, champs) { x[champs] <- NULL; x }

chrono <- function(fun, n = RUNS, chauffe = 3L, cible_ms = 2) {
  # Horloge à ~1 µs (proc.time() n'a que ~10 ms sous Windows) ; chaque échantillon
  # répète la requête assez de fois pour dépasser cible_ms.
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

horloge <- function(expr) {
  t0 <- maintenant_ms()
  valeur <- force(expr)
  list(seconds = round((maintenant_ms() - t0) / 1000, 4), value = valeur)
}

plan <- function(con, sql)
  DBI::dbGetQuery(con, paste("EXPLAIN (ANALYZE, BUFFERS)", sql))[[1L]]

ms_serveur <- function(lignes_plan) {
  l <- grep("Execution Time", lignes_plan, value = TRUE)
  if (!length(l)) NA_real_ else as.numeric(sub(".*Execution Time: ([0-9.]+) ms.*", "\\1", l[[1L]]))
}

vider_analyse <- function(con, tables) {
  for (t in tables) exec(con, paste("VACUUM (ANALYZE)", DBI::dbQuoteIdentifier(con, t)))
  invisible(TRUE)
}

taille_base <- function(con) as.numeric(q1(con, "SELECT pg_database_size(current_database()) AS b")$b)

tailles <- function(con, schema, tables) {
  out <- lapply(tables, function(t) {
    rel <- DBI::dbQuoteString(con, paste0(schema, ".", t))
    q <- sprintf(paste0(
      "SELECT count(*) AS rows, pg_relation_size(%s) AS heap, ",
      "pg_indexes_size(%s) AS indexes, pg_total_relation_size(%s) AS total FROM %s"),
      rel, rel, rel, DBI::dbQuoteIdentifier(con, t))
    d <- q1(con, q)
    d$toast <- d$total - d$heap - d$indexes
    d$bytes_per_row <- round(d$total / pmax(d$rows, 1), 1)
    data.frame(table = t, rows = d$rows, heap = d$heap, toast = d$toast,
               indexes = d$indexes, total = d$total,
               bytes_per_row = d$bytes_per_row, stringsAsFactors = FALSE)
  })
  do.call(rbind, out)
}

# Taille de CHAQUE index d'une table (PK, index de filtre, index d'expression).
tailles_indexes <- function(con, schema, table) {
  rel <- DBI::dbQuoteString(con, paste0(schema, ".", table))
  q1(con, sprintf(paste0(
    "SELECT i.relname AS index_name, pg_relation_size(i.oid) AS bytes ",
    "FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid ",
    "WHERE x.indrelid = %s::regclass ORDER BY i.relname"), rel))
}

inserer_blocs <- function(con, table, df, bloc) {
  # COPY par blocs bornés : chaque appel dbWriteTable est une transaction.
  # Refuse une table absente : dbWriteTable la créerait sans PK ni contrainte.
  existe <- DBI::dbGetQuery(con, paste0("SELECT to_regclass(",
    DBI::dbQuoteString(con, table), ") IS NOT NULL AS ok"))$ok[[1L]]
  if (!isTRUE(existe))
    stop("refusing: table ", table, " does not exist (its DDL did not run)", call. = FALSE)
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
    s[is.na(x)] <- "NULL"
  } else {
    s <- sprintf("%.17g", as.numeric(x))
    s[is.na(x)] <- "NULL"
  }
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

# Axe de mesures déclaré : position 1..312, mêmes noms et même ordre que l'artefact.
axe_mesures <- function(mesures, version = AEDAR_VERSION) {
  data.frame(resource_id = rep("aedar", length(mesures)),
             content_version = rep(version, length(mesures)),
             position = seq_along(mesures),
             measure = mesures,
             coordinates = paste0('{"measure":"', mesures, '"}'),
             stringsAsFactors = FALSE)
}

# Espace des Cellules : clé compacte « t:<TYPEQU>.h:<h>.m:<m>.s:<s> » (TYPEQU en tête).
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

cle_mesure <- function(typequ, mesure) {
  parts <- regmatches(mesure, regexec("^count_([0-9]+)_(.+)_(share|min|max|decile[0-9]+|mean)$", mesure))[[1L]]
  stopifnot(length(parts) == 4L)
  paste0("t:", typequ, ".h:", parts[[2L]], ".m:", parts[[3L]], ".s:", parts[[4L]])
}

# ---------------------------------------------------------------- DDL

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

# Index de filtre « une Cellule sur tous les territoires » (ABSENT des tables 050).
ddl_index_narrow <- function() c(
  "CREATE INDEX mesure_narrow_filtre_idx
   ON mesure_narrow_fact(resource_id, content_version, cellule_key)
   INCLUDE (target_id, value)")

# Invariant « une valeur existe si et seulement si la Cellule est mesurée », par
# élément, plus parité avec la CHECK 050 (valeur finie). Forme `unnest` appariée.
ddl_fonctions_integrite <- function() c(
  "CREATE OR REPLACE FUNCTION mesure_valeurs_iff_mesure(
     v double precision[], s smallint[]) RETURNS boolean
   LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m1254_vec$
     SELECT cardinality(v) = cardinality(s)
        AND array_position(s, NULL) IS NULL
        AND (SELECT bool_and(CASE WHEN val IS NULL THEN st <> 1::smallint
                                  ELSE st = 1::smallint AND val NOT IN
                                    ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8) END)
               FROM (SELECT unnest(v) AS val, unnest(s) AS st) AS z) IS TRUE
   $m1254_vec$",
  # Forme naïve (generate_subscripts + indice), conservée comme témoin de coût.
  "CREATE OR REPLACE FUNCTION mesure_valeurs_iff_mesure_lent(
     v double precision[], s smallint[]) RETURNS boolean
   LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m1254_vecl$
     SELECT cardinality(v) = cardinality(s)
        AND array_position(s, NULL) IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM generate_subscripts(v, 1) AS i
          WHERE (v[i] IS NOT NULL) IS DISTINCT FROM (s[i] = 1::smallint)
             OR v[i] IN ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8))
   $m1254_vecl$")

ddl_vecteur <- function() c(
  "CREATE TABLE mesure_axe (
     resource_id text NOT NULL, content_version text NOT NULL,
     position smallint NOT NULL CHECK (position BETWEEN 1 AND 512),
     measure text NOT NULL CHECK (length(measure) > 0),
     coordinates jsonb NOT NULL CHECK (jsonb_typeof(coordinates) = 'object'),
     PRIMARY KEY (resource_id, content_version, position),
     UNIQUE (resource_id, content_version, measure))",
  ddl_fonctions_integrite(),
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
  # Provenance : UNE ligne de source/millésime par ligne stockée (les 312 éléments
  # d'une ligne partagent la même source : vrai pour aedar, hypothèse de conception),
  # mêmes clés, même FK vers source_vintage, même contrainte différée que la 050.
  "CREATE TABLE mesure_vecteur_source (
     resource_id text NOT NULL, content_version text NOT NULL,
     target_type text NOT NULL, target_id text NOT NULL, typequ text NOT NULL,
     source_id text NOT NULL, vintage_id text NOT NULL,
     PRIMARY KEY (resource_id, content_version, target_type, target_id, typequ,
                  source_id, vintage_id),
     FOREIGN KEY (resource_id, content_version, target_type, target_id, typequ)
       REFERENCES mesure_vecteur(resource_id, content_version, target_type, target_id, typequ)
       ON DELETE CASCADE,
     FOREIGN KEY (source_id, vintage_id) REFERENCES source_vintage(source_id, vintage_id))",
  "CREATE OR REPLACE FUNCTION mesure_vecteur_assert_source() RETURNS trigger
   LANGUAGE plpgsql AS $m1254_vsrc$
   DECLARE cle record;
   BEGIN
    IF TG_OP = 'DELETE' THEN cle := OLD; ELSE cle := NEW; END IF;
    IF EXISTS (SELECT 1 FROM mesure_vecteur f WHERE
      f.resource_id=cle.resource_id AND f.content_version=cle.content_version
      AND f.target_type=cle.target_type AND f.target_id=cle.target_id
      AND f.typequ=cle.typequ)
      AND NOT EXISTS (SELECT 1 FROM mesure_vecteur_source s WHERE
        s.resource_id=cle.resource_id AND s.content_version=cle.content_version
        AND s.target_type=cle.target_type AND s.target_id=cle.target_id
        AND s.typequ=cle.typequ) THEN
      RAISE EXCEPTION 'vector row lacks a source-vintage association';
    END IF;
    RETURN NULL;
   END $m1254_vsrc$",
  "CREATE CONSTRAINT TRIGGER mesure_vecteur_source_required
   AFTER INSERT OR UPDATE ON mesure_vecteur DEFERRABLE INITIALLY DEFERRED
   FOR EACH ROW EXECUTE FUNCTION mesure_vecteur_assert_source()",
  "CREATE CONSTRAINT TRIGGER mesure_vecteur_source_not_empty
   AFTER INSERT OR UPDATE OR DELETE ON mesure_vecteur_source DEFERRABLE INITIALLY DEFERRED
   FOR EACH ROW EXECUTE FUNCTION mesure_vecteur_assert_source()")

# Témoin du coût de la contrainte par élément : même table, mêmes autres contraintes,
# sans `mesure_vecteur_valeur_iff_mesure`, sans provenance.
ddl_vecteur_sans_check <- function() c(
  "CREATE TABLE mesure_vecteur_sans_check (
     resource_id text NOT NULL, content_version text NOT NULL,
     target_id text NOT NULL CHECK (length(target_id) > 0),
     target_type text NOT NULL CHECK (target_type IN
       ('commune','epci','departement','region','reference')),
     typequ text NOT NULL CHECK (length(typequ) > 0),
     values double precision[] NOT NULL,
     statuses smallint[] NOT NULL,
     n_addresses bigint, n_observed bigint, coverage_status text,
     PRIMARY KEY (resource_id, content_version, target_type, target_id, typequ),
     CONSTRAINT mesure_vecteur_sans_check_axe CHECK
       (cardinality(values) = 312 AND cardinality(statuses) = 312),
     CONSTRAINT mesure_vecteur_sans_check_etats CHECK
       (statuses <@ ARRAY[1,2,3,4,5]::smallint[]))")

ddl_projection <- function() c(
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

IDX_VECTEUR_TYPEQU <- "CREATE INDEX mesure_vecteur_typequ_idx
   ON mesure_vecteur(resource_id, content_version, target_type, typequ)"
IDX_PROJECTION <- "CREATE INDEX mesure_projection_filtre_idx
   ON mesure_projection(resource_id, content_version, target_type, typequ, measure)
   INCLUDE (target_id, value)"
# Variante : mesure puis valeur en tête (sert « tous les typequ » par intervalle sur value).
IDX_PROJECTION_VALEUR <- "CREATE INDEX mesure_projection_valeur_idx
   ON mesure_projection(resource_id, content_version, target_type, measure, value)
   INCLUDE (typequ, target_id)"
# Index d'expression, NON partiel (la table de la mesure ne contient que aedar ; un
# index partiel n'a pas de statistiques d'expression sans CREATE STATISTICS : phase checks).
# A : typequ avant l'expression (un typequ = une recherche ; tous les typequ = saut d'index).
idx_expr_a <- function(k) sprintf(paste0("CREATE INDEX mesure_vecteur_expr_a_%d_idx ON ",
  "mesure_vecteur(resource_id, content_version, target_type, typequ, (values[%d]))"), k, k)
# B : expression avant typequ (tous les typequ = une recherche ; un typequ = filtre d'index).
idx_expr_b <- function(k) sprintf(paste0("CREATE INDEX mesure_vecteur_expr_b_%d_idx ON ",
  "mesure_vecteur(resource_id, content_version, target_type, (values[%d]), typequ)"), k, k)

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

# L'invariant « valeur ssi mesurée » côté ÉCRIVAIN : construit sur les matrices
# (lignes x axe) AVANT toute sérialisation ; une violation arrête le chargement.
assert_paires <- function(valeurs, etats) {
  if (!identical(dim(valeurs), dim(etats)))
    stop("values/statuses length mismatch", call. = FALSE)
  if (anyNA(etats) || any(!etats %in% ETATS))
    stop("status outside the closed set", call. = FALSE)
  if (any(is.na(valeurs) != (etats != ETATS[["measured"]])))
    stop("a value must exist if and only if the Cellule is measured", call. = FALSE)
  if (any(!is.finite(valeurs[!is.na(valeurs)])))
    stop("a measured value must be finite", call. = FALSE)
  invisible(TRUE)
}

# Lignes étroites d'un territoire (73 320 faits + 73 320 sources).
lignes_narrow_territoire <- function(facts_terr, grille, version = AEDAR_VERSION) {
  m <- as.matrix(facts_terr[, AEDAR_AGGREGATE_MEASURES])
  valeurs <- as.vector(t(m))                    # typequ majeur puis mesure
  stopifnot(length(valeurs) == nrow(grille))
  n <- length(valeurs)
  faits <- data.frame(
    resource_id = rep("aedar", n), content_version = rep(version, n),
    cellule_key = grille$key,
    target_id = rep(as.character(facts_terr$territory_id[[1L]]), n),
    target_type = rep(as.character(facts_terr$territory_type[[1L]]), n),
    value = as.numeric(valeurs), value_boolean = rep(NA, n),
    status = ifelse(is.na(valeurs), "not_available", "measured"),
    reason = rep(NA_character_, n), support_count = rep(NA_real_, n),
    denominator_count = rep(NA_real_, n), stringsAsFactors = FALSE)
  sources <- data.frame(
    resource_id = rep("aedar", n), content_version = rep(version, n),
    target_id = faits$target_id, cellule_key = grille$key,
    source_id = rep("aedar_bretagne", n), vintage_id = rep("2026-v1", n),
    stringsAsFactors = FALSE)
  list(fact = faits, source = sources)
}

# Lignes vectorielles : 312 valeurs + 312 états par ligne, construits ENSEMBLE.
lignes_vecteur_territoire <- function(facts_terr, version = AEDAR_VERSION) {
  m <- as.matrix(facts_terr[, AEDAR_AGGREGATE_MEASURES])
  et <- matrix(ifelse(is.na(m), ETATS[["not_available"]], ETATS[["measured"]]),
               nrow = nrow(m))
  t0 <- maintenant_ms()
  assert_paires(m, et)
  t_assert <- (maintenant_ms() - t0) / 1000
  df <- data.frame(
    resource_id = rep("aedar", nrow(m)),
    content_version = rep(version, nrow(m)),
    target_id = as.character(facts_terr$territory_id),
    target_type = as.character(facts_terr$territory_type),
    typequ = as.character(facts_terr$TYPEQU),
    values = vapply(seq_len(nrow(m)), function(i) litteral_tableau(m[i, ]), character(1)),
    statuses = vapply(seq_len(nrow(m)), function(i) litteral_tableau(et[i, ], entier = TRUE),
                      character(1)),
    n_addresses = as.numeric(facts_terr$n_addresses),
    n_observed = as.numeric(facts_terr$n_observed),
    coverage_status = as.character(facts_terr$coverage_status),
    stringsAsFactors = FALSE)
  attr(df, "assert_s") <- t_assert
  df
}

lignes_source_vecteur <- function(df)
  data.frame(resource_id = df$resource_id, content_version = df$content_version,
             target_type = df$target_type, target_id = df$target_id, typequ = df$typequ,
             source_id = rep("aedar_bretagne", nrow(df)),
             vintage_id = rep("2026-v1", nrow(df)), stringsAsFactors = FALSE)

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

lignes_legacy <- function(projection, facts) {
  proj <- list(facts = facts, typequ_metadata = projection$typequ_metadata,
               source = projection$source)
  .lignes_aedar_agregat(proj, summary = FALSE)$aedar_territorial_aggregate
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

# Provenance d'un territoire : les (source, millésime) distincts de ses Cellules.
lecture_narrow_prov <- function(con, version, target) DBI::dbGetQuery(con, sprintf(
  "SELECT DISTINCT source_id, vintage_id FROM mesure_narrow_source
   WHERE resource_id='aedar' AND content_version='%s' AND target_id='%s'", version, target))

lecture_vecteur_prov <- function(con, version, target) DBI::dbGetQuery(con, sprintf(
  "SELECT DISTINCT source_id, vintage_id FROM mesure_vecteur_source
   WHERE resource_id='aedar' AND content_version='%s' AND target_type='commune'
     AND target_id='%s'", version, target))

# RPostgres 1.4.10 rend les colonnes de tableau en TEXTE : l'analyse fait partie de la
# lecture mesurée (psycopg, côté API, analyse en C et irait plus vite).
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

lecture_projection <- function(con, version, target) DBI::dbGetQuery(con, sprintf(
  "SELECT typequ, measure, value FROM mesure_projection WHERE resource_id='aedar'
   AND content_version='%s' AND target_type='commune' AND target_id='%s'", version, target))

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
  sans_champs(chrono(fonction, n = RUNS, chauffe = 2L), "dernier")
}

# ---------------------------------------------------------------- filtres

# « un typequ » : territoires d'un niveau pour UN typequ et UNE mesure > seuil.
attendu_un <- function(facts, echantillon = NULL, typequ = FILTRE_TYPEQU,
                       mesure = FILTRE_MESURE, seuil = FILTRE_SEUIL) {
  x <- facts[facts$territory_type == "commune" & facts$TYPEQU == typequ, ]
  if (!is.null(echantillon)) x <- x[x$territory_id %in% echantillon, ]
  sort(as.character(x$territory_id[!is.na(x[[mesure]]) & x[[mesure]] > seuil]))
}

# « tous les typequ » : couples (territoire, typequ) d'un niveau pour UNE mesure > seuil.
attendu_tous <- function(facts, echantillon = NULL, mesure = FILTRE_MESURE,
                         seuil = FILTRE_SEUIL) {
  x <- facts[facts$territory_type == "commune", ]
  if (!is.null(echantillon)) x <- x[x$territory_id %in% echantillon, ]
  ok <- !is.na(x[[mesure]]) & x[[mesure]] > seuil
  sort(paste(x$territory_id[ok], x$TYPEQU[ok], sep = "|"))
}

sql_un <- function(layout, version, typequ, mesure, seuil, k = NULL) {
  s <- format(seuil)
  switch(layout,
    narrow = sprintf(paste0("SELECT target_id FROM mesure_narrow_fact WHERE resource_id='aedar' ",
      "AND content_version='%s' AND target_type='commune' AND cellule_key='%s' AND value > %s"),
      version, cle_mesure(typequ, mesure), s),
    vecteur = sprintf(paste0("SELECT target_id FROM mesure_vecteur WHERE resource_id='aedar' ",
      "AND content_version='%s' AND target_type='commune' AND typequ='%s' AND values[%d] > %s"),
      version, typequ, k, s),
    projection = sprintf(paste0("SELECT target_id FROM mesure_projection WHERE resource_id='aedar' ",
      "AND content_version='%s' AND target_type='commune' AND typequ='%s' ",
      "AND measure='%s' AND value > %s"), version, typequ, mesure, s),
    legacy = sprintf(paste0("SELECT territory_id FROM aedar_territorial_aggregate ",
      "WHERE territory_type='commune' AND typequ='%s' ",
      "AND (measures->>'%s')::double precision > %s"), typequ, mesure, s))
}

sql_tous <- function(layout, version, mesure, seuil, k = NULL) {
  s <- format(seuil)
  switch(layout,
    # La clé étroite ne porte pas la mesure comme colonne : « tous les typequ » est un
    # motif de suffixe, que l'index (resource, version, cellule_key) ne peut pas servir.
    narrow = sprintf(paste0("SELECT target_id, substring(cellule_key from '^t:([^.]+)[.]') AS typequ ",
      "FROM mesure_narrow_fact WHERE resource_id='aedar' AND content_version='%s' ",
      "AND target_type='commune' AND cellule_key LIKE '%%%s' AND value > %s"),
      version, sub("^t:[^.]+", "", cle_mesure("X", mesure)), s),
    vecteur = sprintf(paste0("SELECT target_id, typequ FROM mesure_vecteur WHERE resource_id='aedar' ",
      "AND content_version='%s' AND target_type='commune' AND values[%d] > %s"),
      version, k, s),
    projection = sprintf(paste0("SELECT target_id, typequ FROM mesure_projection WHERE resource_id='aedar' ",
      "AND content_version='%s' AND target_type='commune' AND measure='%s' AND value > %s"),
      version, mesure, s),
    legacy = sprintf(paste0("SELECT territory_id, typequ FROM aedar_territorial_aggregate ",
      "WHERE territory_type='commune' AND (measures->>'%s')::double precision > %s"),
      mesure, s))
}

mesure_filtre <- function(con, label, sql, attendu, avec_index = TRUE, n = RUNS) {
  if (!avec_index) {
    exec(con, "SET enable_indexscan = off")
    exec(con, "SET enable_bitmapscan = off")
    exec(con, "SET enable_indexonlyscan = off")
    on.exit({
      exec(con, "RESET enable_indexscan")
      exec(con, "RESET enable_bitmapscan")
      exec(con, "RESET enable_indexonlyscan")
    }, add = TRUE)
  }
  obt <- chrono(function() DBI::dbGetQuery(con, sql), n = n, chauffe = 2L)
  d <- obt$dernier
  ids <- sort(unique(do.call(paste, c(unname(as.list(d)), sep = "|"))))
  pl <- plan(con, sql)
  list(layout = label, index = avec_index, matched = length(ids), runs = obt$runs,
       p50_ms = obt$p50, p95_ms = obt$p95, min_ms = obt$min, max_ms = obt$max,
       server_ms = ms_serveur(pl), expected = length(attendu),
       same_result_set = identical(ids, sort(attendu)), plan = pl)
}

# Plan par défaut du planificateur ET balayage séquentiel forcé, mêmes requêtes.
filtre_paire <- function(con, label, sql, attendu, n = RUNS)
  list(defaut = mesure_filtre(con, label, sql, attendu, TRUE, n),
       seq = mesure_filtre(con, label, sql, attendu, FALSE, n))

# ---------------------------------------------------------------- famille vectorielle

# Chargement, tailles, lectures et filtres des dispositions vecteur / projection /
# expression sur `facts` (échantillon OU artefact complet) : MÊME code dans les deux cas.
famille_vecteur <- function(con, schema, a, facts, cible, attendus, bloc) {
  nom <- function(...) cat("  [vecteur]", ..., "\n")
  db_bytes <- list()
  for (d in ddl_vecteur()) exec(con, d)
  for (d in ddl_vecteur_sans_check()) exec(con, d)
  for (d in ddl_projection()) exec(con, d)
  DBI::dbWriteTable(con, "mesure_axe", axe_mesures(a$mesures), append = TRUE, row.names = FALSE)
  # Positions relues dans l'axe déclaré (le SQL d'index/filtre en a besoin) et vérifiées.
  pos <- vapply(FILTRABLE, function(m) as.integer(q1(con, sprintf(
    "SELECT position FROM mesure_axe WHERE resource_id='aedar' AND content_version='%s' AND measure='%s'",
    AEDAR_VERSION, m))$position), integer(1))
  stopifnot(identical(unname(pos), match(FILTRABLE, AEDAR_AGGREGATE_MEASURES)))
  k <- pos[[FILTRE_MESURE]]

  # ---- chargement : une transaction par bloc = lignes + provenance, contrainte
  # différée évaluée au COMMIT ; la table sans contrainte par élément reçoit le même df.
  ordre <- order(facts$territory_type, facts$territory_id,
                 match(facts$TYPEQU, sort(unique(facts$TYPEQU))))
  facts <- facts[ordre, ]
  n <- nrow(facts)
  t <- c(literal = 0, assert = 0, vec = 0, src = 0, commit = 0, sans_check = 0)
  for (start in seq.int(1L, n, by = bloc)) {
    fin <- min(start + bloc - 1L, n)
    t0 <- maintenant_ms()
    df <- lignes_vecteur_territoire(facts[start:fin, , drop = FALSE])
    t[["literal"]] <- t[["literal"]] + (maintenant_ms() - t0) / 1000
    t[["assert"]] <- t[["assert"]] + attr(df, "assert_s")
    attr(df, "assert_s") <- NULL
    src <- lignes_source_vecteur(df)
    DBI::dbBegin(con)
    t0 <- maintenant_ms()
    DBI::dbWriteTable(con, "mesure_vecteur", df, append = TRUE, row.names = FALSE)
    t[["vec"]] <- t[["vec"]] + (maintenant_ms() - t0) / 1000
    t0 <- maintenant_ms()
    DBI::dbWriteTable(con, "mesure_vecteur_source", src, append = TRUE, row.names = FALSE)
    t[["src"]] <- t[["src"]] + (maintenant_ms() - t0) / 1000
    t0 <- maintenant_ms()
    DBI::dbCommit(con)
    t[["commit"]] <- t[["commit"]] + (maintenant_ms() - t0) / 1000
    t0 <- maintenant_ms()
    DBI::dbWriteTable(con, "mesure_vecteur_sans_check", df, append = TRUE, row.names = FALSE)
    t[["sans_check"]] <- t[["sans_check"]] + (maintenant_ms() - t0) / 1000
  }
  nom("loaded", n, "rows; literals", round(t[["literal"]], 1), "s; vector copy",
      round(t[["vec"]], 1), "s; source copy", round(t[["src"]], 1), "s; commit",
      round(t[["commit"]], 1), "s; without check", round(t[["sans_check"]], 1), "s")
  vider_analyse(con, c("mesure_vecteur", "mesure_vecteur_source", "mesure_vecteur_sans_check"))
  tailles_base <- tailles(con, schema, c("mesure_vecteur", "mesure_vecteur_source",
                                         "mesure_vecteur_sans_check", "mesure_axe"))
  index_base <- list(vecteur = tailles_indexes(con, schema, "mesure_vecteur"),
                     source = tailles_indexes(con, schema, "mesure_vecteur_source"))
  db_bytes$apres_chargement <- taille_base(con)

  verif <- function(fonction, nn, chauffe)
    sans_champs(chrono(function() q1(con, sprintf(
      "SELECT count(*) FROM mesure_vecteur WHERE NOT %s(values, statuses)", fonction)),
      n = nn, chauffe = chauffe), "dernier")
  integrite <- list(
    rows_bad = q1(con, "SELECT count(*) AS bad FROM mesure_vecteur WHERE NOT mesure_valeurs_iff_mesure(values, statuses)")$bad,
    element_nul = q1(con, "SELECT count(*) AS n FROM mesure_vecteur WHERE values[3] IS NULL AND typequ='A104'")$n,
    literal_seconds = round(t[["literal"]], 3), assert_r_seconds = round(t[["assert"]], 4),
    copy_avec_check_s = round(t[["vec"]], 3), copy_sans_check_s = round(t[["sans_check"]], 3),
    check_per_row_us = round((t[["vec"]] - t[["sans_check"]]) / n * 1e6, 2),
    verify_fast = verif("mesure_valeurs_iff_mesure", RUNS, 2L),
    verify_slow = verif("mesure_valeurs_iff_mesure_lent", 5L, 1L))
  exec(con, "DROP TABLE mesure_vecteur_sans_check")

  exec(con, IDX_VECTEUR_TYPEQU)
  vider_analyse(con, "mesure_vecteur")
  tailles_typequ <- tailles(con, schema, "mesure_vecteur")

  # ---- projection (six mesures de FILTRABLE)
  proj <- lignes_projection_territoire(facts)
  ecrit_proj <- inserer_blocs(con, "mesure_projection", proj, 100000L)
  rm(proj)
  vider_analyse(con, "mesure_projection")
  tailles_proj_base <- tailles(con, schema, "mesure_projection")
  idx_proj <- horloge(exec(con, IDX_PROJECTION))
  vider_analyse(con, "mesure_projection")
  tailles_proj_indexe <- tailles(con, schema, "mesure_projection")
  db_bytes$apres_projection <- taille_base(con)

  # ---- lectures (un territoire)
  lectures <- list(
    vecteur_all = sans_champs(chrono(function() lecture_vecteur(con, AEDAR_VERSION, cible)), "dernier"),
    vecteur_typequ = sans_champs(chrono(function() lecture_vecteur_typequ(con, AEDAR_VERSION, cible, FILTRE_TYPEQU)), "dernier"),
    vecteur_prov = sans_champs(chrono(function() lecture_vecteur_prov(con, AEDAR_VERSION, cible)), "dernier"),
    projection_all = sans_champs(chrono(function() lecture_projection(con, AEDAR_VERSION, cible)), "dernier"))
  assemblage_v <- assemblage("vecteur", lecture_vecteur(con, AEDAR_VERSION, cible))

  # ---- filtres : sans index d'expression
  filtres <- list(un = list(), tous = list())
  filtres$un$vecteur <- filtre_paire(con, "vecteur", sql_un("vecteur", AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL, k), attendus$un)
  filtres$un$projection <- filtre_paire(con, "projection", sql_un("projection", AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendus$un)
  filtres$tous$vecteur <- filtre_paire(con, "vecteur", sql_tous("vecteur", AEDAR_VERSION, FILTRE_MESURE, FILTRE_SEUIL, k), attendus$tous)
  filtres$tous$projection <- filtre_paire(con, "projection", sql_tous("projection", AEDAR_VERSION, FILTRE_MESURE, FILTRE_SEUIL), attendus$tous)

  # ---- projection : index à mesure puis valeur en tête, SEUL (l'autre est supprimé)
  exec(con, "DROP INDEX mesure_projection_filtre_idx")
  idx_proj_val <- horloge(exec(con, IDX_PROJECTION_VALEUR))
  vider_analyse(con, "mesure_projection")
  tailles_proj_valeur <- tailles(con, schema, "mesure_projection")
  filtres$un$projection_valeur <- filtre_paire(con, "projection (index mesure,valeur)", sql_un("projection", AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendus$un)
  filtres$tous$projection_valeur <- filtre_paire(con, "projection (index mesure,valeur)", sql_tous("projection", AEDAR_VERSION, FILTRE_MESURE, FILTRE_SEUIL), attendus$tous)

  # ---- un index d'expression par mesure filtrable, variante A (typequ avant l'expression)
  idx_a <- list()
  for (m in FILTRABLE) {
    idx_a[[m]] <- horloge(exec(con, idx_expr_a(pos[[m]]))) $seconds
  }
  vider_analyse(con, "mesure_vecteur")
  tailles_expr_a <- tailles(con, schema, "mesure_vecteur")
  index_expr_a <- tailles_indexes(con, schema, "mesure_vecteur")
  db_bytes$apres_expr_a <- taille_base(con)
  filtres$un$expr_a <- filtre_paire(con, "vecteur + index d'expression A", sql_un("vecteur", AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL, k), attendus$un)
  filtres$tous$expr_a <- filtre_paire(con, "vecteur + index d'expression A", sql_tous("vecteur", AEDAR_VERSION, FILTRE_MESURE, FILTRE_SEUIL, k), attendus$tous)

  # ---- variante B pour la mesure testée seule (A de cette mesure supprimé)
  exec(con, sprintf("DROP INDEX mesure_vecteur_expr_a_%d_idx", k))
  idx_b <- horloge(exec(con, idx_expr_b(k)))
  vider_analyse(con, "mesure_vecteur")
  index_expr_b <- tailles_indexes(con, schema, "mesure_vecteur")
  filtres$un$expr_b <- filtre_paire(con, "vecteur + index d'expression B", sql_un("vecteur", AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL, k), attendus$un)
  filtres$tous$expr_b <- filtre_paire(con, "vecteur + index d'expression B", sql_tous("vecteur", AEDAR_VERSION, FILTRE_MESURE, FILTRE_SEUIL, k), attendus$tous)
  db_bytes$fin <- taille_base(con)

  plans <- list(
    vecteur_all = plan(con, sprintf("SELECT typequ, values, statuses FROM mesure_vecteur WHERE resource_id='aedar' AND content_version='%s' AND target_type='commune' AND target_id='%s' ORDER BY typequ", AEDAR_VERSION, cible)))

  list(rows = n, position_filtre = k, positions = as.list(pos),
       ecritures = list(
         vecteur = list(rows = n, literal_s = round(t[["literal"]], 3),
                        assert_r_s = round(t[["assert"]], 4),
                        vector_copy_s = round(t[["vec"]], 3),
                        source_copy_s = round(t[["src"]], 3),
                        commit_trigger_s = round(t[["commit"]], 3),
                        sans_check_copy_s = round(t[["sans_check"]], 3),
                        db_total_with_provenance_s = round(t[["vec"]] + t[["src"]] + t[["commit"]], 3),
                        projection = ecrit_proj),
       index_builds = list(vecteur_typequ_s = NA_real_, projection_filtre_s = idx_proj$seconds,
                           projection_valeur_s = idx_proj_val$seconds,
                           expr_a_s = idx_a, expr_b_s = idx_b$seconds)),
       tailles = list(base = tailles_base, typequ = tailles_typequ,
                      projection_base = tailles_proj_base, projection_indexe = tailles_proj_indexe,
                      projection_valeur = tailles_proj_valeur, expr_a = tailles_expr_a),
       index_sizes = list(base = index_base, expr_a = index_expr_a, expr_b = index_expr_b),
       integrite = integrite, lectures = lectures, assemblage = assemblage_v,
       filtres = filtres, plans = plans, db_bytes = db_bytes)
}

# ---------------------------------------------------------------- phase sample

charger_narrow <- function(con, terrs, grille) {
  r <- list(per_territory = list(), t_fact = 0, t_src = 0, t_commit = 0)
  for (id in names(terrs)) {
    lignes <- lignes_narrow_territoire(terrs[[id]], grille)
    DBI::dbBegin(con)
    t0 <- maintenant_ms()
    DBI::dbWriteTable(con, "mesure_narrow_fact", lignes$fact, append = TRUE, row.names = FALSE)
    tf <- (maintenant_ms() - t0) / 1000
    t0 <- maintenant_ms()
    DBI::dbWriteTable(con, "mesure_narrow_source", lignes$source, append = TRUE, row.names = FALSE)
    ts <- (maintenant_ms() - t0) / 1000
    t0 <- maintenant_ms()
    DBI::dbCommit(con)
    tc <- (maintenant_ms() - t0) / 1000
    r$t_fact <- r$t_fact + tf; r$t_src <- r$t_src + ts; r$t_commit <- r$t_commit + tc
    r$per_territory[[id]] <- list(fact = round(tf, 3), source = round(ts, 3), commit = round(tc, 3))
    cat("  narrow territory", id, round(tf + ts + tc, 2), "s (commit", round(tc, 2), ")\n")
  }
  r$seconds <- round(r$t_fact + r$t_src + r$t_commit, 4)
  r
}

phase_sample <- function(con, schema) {
  cat("phase sample: reading artefacts\n")
  a <- lire_artefact_aedar()
  facts <- a$projection$facts
  grille <- espace_cellules(sort(unique(facts$TYPEQU)))
  echantillon <- echantillon_communes(facts)
  cat("sample communes:", paste(echantillon, collapse = ", "), "\n")
  f_ech <- facts[facts$territory_type == "commune" & facts$territory_id %in% echantillon, ]
  f_ech <- f_ech[order(match(f_ech$TYPEQU, sort(unique(facts$TYPEQU)))), ]
  cible <- echantillon[[1L]]
  attendus <- list(un = attendu_un(facts, echantillon), tous = attendu_tous(facts, echantillon))
  db_bytes <- list()

  exec(con, "INSERT INTO source_dataset(source_id,name) VALUES('aedar_bretagne','aedar_bretagne')")
  exec(con, "INSERT INTO source_vintage(source_id,vintage_id,version,reference_date,publication_date) VALUES('aedar_bretagne','2026-v1','2026-v1',NULL,'2026-09-30')")
  for (d in ddl_narrow()) exec(con, d)
  DBI::dbWriteTable(con, "mesure_narrow_dimension",
                    data.frame(resource_id = rep("aedar", nrow(grille)),
                               content_version = rep(AEDAR_VERSION, nrow(grille)),
                               cellule_key = grille$key, coordinates = grille$coordinates,
                               stringsAsFactors = FALSE),
                    append = TRUE, row.names = FALSE)
  terrs <- split(f_ech, f_ech$territory_id)

  # ---------- narrow : sans la contrainte différée, puis (état nominal) avec elle
  exec(con, "ALTER TABLE mesure_narrow_fact DISABLE TRIGGER mesure_narrow_source_required")
  exec(con, "ALTER TABLE mesure_narrow_source DISABLE TRIGGER mesure_narrow_source_not_empty")
  narrow_sans <- charger_narrow(con, terrs, grille)
  exec(con, "ALTER TABLE mesure_narrow_fact ENABLE TRIGGER mesure_narrow_source_required")
  exec(con, "ALTER TABLE mesure_narrow_source ENABLE TRIGGER mesure_narrow_source_not_empty")
  exec(con, "TRUNCATE mesure_narrow_source, mesure_narrow_fact")
  narrow_avec <- charger_narrow(con, terrs, grille)
  vider_analyse(con, c("mesure_narrow_dimension", "mesure_narrow_fact", "mesure_narrow_source"))
  tailles_narrow_base <- tailles(con, schema, c("mesure_narrow_dimension", "mesure_narrow_fact",
                                               "mesure_narrow_source"))
  index_narrow_base <- list(fact = tailles_indexes(con, schema, "mesure_narrow_fact"),
                            source = tailles_indexes(con, schema, "mesure_narrow_source"),
                            dimension = tailles_indexes(con, schema, "mesure_narrow_dimension"))
  idx_narrow <- horloge(for (d in ddl_index_narrow()) exec(con, d))
  vider_analyse(con, "mesure_narrow_fact")
  tailles_narrow_indexe <- tailles(con, schema, "mesure_narrow_fact")
  index_narrow_filtre <- tailles_indexes(con, schema, "mesure_narrow_fact")
  db_bytes$apres_narrow <- taille_base(con)

  # ---------- legacy (COPY des lignes du constructeur du producteur)
  legacy <- lignes_legacy(a$projection, f_ech)
  ecrit_legacy <- inserer_blocs(con, "aedar_territorial_aggregate", legacy, 2000L)
  summary_rows <- project_aedar_territory_summary(f_ech, a$projection$source)
  names(summary_rows)[names(summary_rows) == "vintage"] <- "vintage_id"
  ecrit_summary <- inserer_blocs(con, "aedar_territory_summary", summary_rows, 2000L)
  vider_analyse(con, c("aedar_territorial_aggregate", "aedar_territory_summary"))
  tailles_legacy <- tailles(con, schema, c("aedar_territorial_aggregate", "aedar_territory_summary"))

  # ---------- famille vectorielle (même code que vector-full)
  vec <- famille_vecteur(con, schema, a, f_ech, cible, attendus, 2000L)
  exemple <- c(NA_real_, 0, 0.1234567890123456, seq_len(309) / 7)
  t_lit <- horloge({ replicate(1000L, litteral_tableau(exemple)); NULL })

  # ---------- densite : scalaire vs vecteur de longueur 1
  for (d in ddl_densite()) exec(con, d)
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
  tailles_dens <- tailles(con, schema, c("mesure_densite_scalaire", "mesure_densite_vecteur"))

  # ---------- lectures (même territoire, mêmes requêtes) pour narrow / legacy / densite
  lectures <- list(
    narrow_all = sans_champs(chrono(function() lecture_narrow(con, AEDAR_VERSION, cible)), "dernier"),
    narrow_typequ = sans_champs(chrono(function() lecture_narrow_typequ(con, AEDAR_VERSION, cible, FILTRE_TYPEQU)), "dernier"),
    narrow_prov = sans_champs(chrono(function() lecture_narrow_prov(con, AEDAR_VERSION, cible)), "dernier"),
    legacy_all = sans_champs(chrono(function() lecture_legacy(con, cible)), "dernier"),
    legacy_typequ = sans_champs(chrono(function() lecture_legacy_typequ(con, cible, FILTRE_TYPEQU)), "dernier"),
    densite_scalaire = sans_champs(chrono(function() DBI::dbGetQuery(con, sprintf(
      "SELECT value FROM mesure_densite_scalaire WHERE target_id='%s'", dfact$target_id[[1L]]))), "dernier"),
    densite_vecteur = sans_champs(chrono(function() DBI::dbGetQuery(con, sprintf(
      "SELECT values[1] AS value FROM mesure_densite_vecteur WHERE target_id='%s'", dfact$target_id[[1L]]))), "dernier"))
  asm <- list(
    narrow = assemblage("narrow", lecture_narrow(con, AEDAR_VERSION, cible)),
    legacy = assemblage("legacy", lecture_legacy(con, cible)))

  # ---------- filtres narrow / legacy (les autres sont dans `vec`)
  filtres <- list(un = list(), tous = list())
  filtres$un$narrow <- filtre_paire(con, "narrow", sql_un("narrow", AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendus$un)
  filtres$tous$narrow <- filtre_paire(con, "narrow", sql_tous("narrow", AEDAR_VERSION, FILTRE_MESURE, FILTRE_SEUIL), attendus$tous)
  filtres$un$legacy <- filtre_paire(con, "legacy", sql_un("legacy", AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendus$un)
  filtres$tous$legacy <- filtre_paire(con, "legacy", sql_tous("legacy", AEDAR_VERSION, FILTRE_MESURE, FILTRE_SEUIL), attendus$tous)

  plans <- list(
    narrow_all = plan(con, sprintf("SELECT cellule_key, value, status FROM mesure_narrow_fact WHERE resource_id='aedar' AND content_version='%s' AND target_id='%s' ORDER BY cellule_key", AEDAR_VERSION, cible)),
    legacy_all = plan(con, sprintf("SELECT typequ, measures FROM aedar_territorial_aggregate WHERE territory_type='commune' AND territory_id='%s' ORDER BY typequ", cible)))
  db_bytes$fin <- taille_base(con)

  list(phase = "sample", schema = schema, echantillon = echantillon,
       n_territoires = length(echantillon), n_lignes_larges = nrow(f_ech),
       tailles = list(narrow_base = tailles_narrow_base, narrow_indexe = tailles_narrow_indexe,
                      legacy = tailles_legacy, densite = tailles_dens),
       index_sizes = list(narrow_base = index_narrow_base, narrow_filtre = index_narrow_filtre),
       index_builds = list(narrow_filtre_s = idx_narrow$seconds),
       ecritures = list(narrow_avec_trigger = narrow_avec, narrow_sans_trigger = narrow_sans,
                        legacy_copy = ecrit_legacy, legacy_summary_copy = ecrit_summary,
                        densite_scalaire = ecrit_dens_scal, densite_vecteur = ecrit_dens_vec),
       litteral_312_ms_per_row = round(t_lit$seconds, 3),
       vecteur = vec, lectures = lectures, assemblage = asm, filtres = filtres,
       plans = plans, db_bytes = db_bytes)
}

# ---------------------------------------------------------------- phase vector-full

phase_vector_full <- function(con, schema) {
  cat("phase vector-full: reading artefact\n")
  a <- lire_artefact_aedar()
  facts <- a$projection$facts
  cible <- sort(unique(facts$territory_id[facts$territory_type == "commune"]))[[1L]]
  attendus <- list(un = attendu_un(facts), tous = attendu_tous(facts))
  exec(con, "INSERT INTO source_dataset(source_id,name) VALUES('aedar_bretagne','aedar_bretagne')")
  exec(con, "INSERT INTO source_vintage(source_id,vintage_id,version,reference_date,publication_date) VALUES('aedar_bretagne','2026-v1','2026-v1',NULL,'2026-09-30')")
  vec <- famille_vecteur(con, schema, a, facts, cible, attendus, 20000L)
  list(phase = "vector-full", schema = schema, n_rows = vec$rows, vecteur = vec)
}

# ---------------------------------------------------------------- phase legacy-full

phase_legacy_full <- function(con, schema) {
  cat("phase legacy-full: reading artefact\n")
  a <- lire_artefact_aedar()
  facts <- a$projection$facts
  paires <- unique(facts[c("territory_type", "territory_id")])
  attendus <- list(un = attendu_un(facts), tous = attendu_tous(facts))

  # Ligne de base COPY : mêmes lignes dans un CLONE de la table (LIKE … INCLUDING
  # ALL : mêmes colonnes, contraintes et index), puis le clone est supprimé. Le
  # script n'écrit donc AUCUNE table de service lui-même : la table réelle n'est
  # remplie que par l'écrivain du producteur, plus bas.
  cat("  COPY baseline into a LIKE clone of aedar_territorial_aggregate\n")
  exec(con, "CREATE TABLE mesure_legacy_copy (LIKE aedar_territorial_aggregate INCLUDING ALL)")
  legacy <- lignes_legacy(a$projection, facts)
  ecrit_copy <- inserer_blocs(con, "mesure_legacy_copy", legacy, 5000L)
  vider_analyse(con, "mesure_legacy_copy")
  tailles_copy <- tailles(con, schema, "mesure_legacy_copy")
  exec(con, "DROP TABLE mesure_legacy_copy")

  # écrivain réel du producteur (upsert JSON par lots de 2 000, une transaction)
  # sur la table vide : c'est un premier `apply`.
  cat("  publishing through publish_aedar_aggregates()\n")
  t_reel <- horloge(publish_aedar_aggregates(a$projection, con,
    reference_version = "mesure-1254", reference_pairs = paires,
    version = AEDAR_VERSION))
  cat("  legacy writer:", t_reel$seconds, "s\n")
  vider_analyse(con, c("aedar_territorial_aggregate", "aedar_territory_summary"))
  tailles_reel <- tailles(con, schema, c("aedar_territorial_aggregate", "aedar_territory_summary"))

  cible <- sort(unique(facts$territory_id[facts$territory_type == "commune"]))[[1L]]
  rd <- list(
    legacy_all = sans_champs(chrono(function() lecture_legacy(con, cible)), "dernier"),
    legacy_typequ = sans_champs(chrono(function() lecture_legacy_typequ(con, cible, FILTRE_TYPEQU)), "dernier"),
    summary_all = sans_champs(chrono(function() DBI::dbGetQuery(con, sprintf(
      "SELECT measure, value, status FROM aedar_territory_summary WHERE territory_type='commune' AND territory_id='%s'", cible))), "dernier"))
  asm <- list(legacy = assemblage("legacy", lecture_legacy(con, cible)))
  filtres <- list(un = list(), tous = list())
  filtres$un$legacy <- filtre_paire(con, "legacy", sql_un("legacy", AEDAR_VERSION, FILTRE_TYPEQU, FILTRE_MESURE, FILTRE_SEUIL), attendus$un)
  filtres$tous$legacy <- filtre_paire(con, "legacy", sql_tous("legacy", AEDAR_VERSION, FILTRE_MESURE, FILTRE_SEUIL), attendus$tous)
  plans <- list(
    legacy_all = plan(con, sprintf("SELECT typequ, measures FROM aedar_territorial_aggregate WHERE territory_type='commune' AND territory_id='%s' ORDER BY typequ", cible)),
    legacy_typequ = plan(con, sprintf("SELECT measures FROM aedar_territorial_aggregate WHERE territory_type='commune' AND territory_id='%s' AND typequ='%s'", cible, FILTRE_TYPEQU)))
  list(phase = "legacy-full", schema = schema,
       tables = tailles_reel,
       copy_baseline = list(seconds = ecrit_copy$seconds, rows = ecrit_copy$rows,
                            blocs = ecrit_copy$blocs, tables = tailles_copy),
       ecritures = list(real_writer = list(seconds = t_reel$seconds, result = t_reel$value)),
       lectures = rd, assemblage = asm, filtres = filtres, plans = plans)
}

# ---------------------------------------------------------------- phase checks

# Tentative d'écriture : accepté / rejeté, contrainte nommée dans le message.
tenter <- function(con, sql) tryCatch({
  exec(con, sql)
  list(accepted = TRUE, message = "")
}, error = function(e) list(accepted = FALSE, message = substr(gsub("\\s+", " ", conditionMessage(e)), 1L, 220L)))

contrainte_de <- function(msg) {
  m <- regmatches(msg, regexec('constraint "([^"]+)"', msg))[[1L]]
  if (length(m) == 2L) m[[2L]] else if (grepl("lacks a source-vintage", msg)) "source_required" else ""
}

phase_checks <- function(con, schema) {
  cat("phase checks: negative tests of the per-element invariant\n")
  exec(con, "INSERT INTO source_dataset(source_id,name) VALUES('aedar_bretagne','aedar_bretagne')")
  exec(con, "INSERT INTO source_vintage(source_id,vintage_id,version,reference_date,publication_date) VALUES('aedar_bretagne','2026-v1','2026-v1',NULL,'2026-09-30')")
  for (d in ddl_vecteur()) exec(con, d)
  for (d in ddl_densite()) exec(con, d)

  n312 <- function(x, avec = 312L) sprintf("(SELECT array_agg(%s) FROM generate_series(1,%d))", x, avec)
  v_ok <- n312("0.5::float8"); s_ok <- n312("1::smallint")
  pre <- function(premier, x, n = 311L) sprintf("(ARRAY[%s] || %s)", premier, n312(x, n))
  ins <- function(id, v, s) sprintf(paste0("INSERT INTO mesure_vecteur(resource_id, content_version, target_id, ",
    "target_type, typequ, values, statuses) VALUES ('aedar','chk','%s','commune','T',%s,%s)"), id, v, s)
  casos <- list(
    list(nom = "valid: 312 measured values", sql = ins("t01", v_ok, s_ok), attendu = "accepted", contrainte = ""),
    list(nom = "valid: NULL value with status not_available", sql = ins("t02", pre("NULL::float8", "0.5::float8"), pre("3::smallint", "1::smallint")), attendu = "accepted", contrainte = ""),
    list(nom = "bad: a value with a non-measured status (not_available)", sql = ins("t03", v_ok, pre("3::smallint", "1::smallint")), attendu = "rejected", contrainte = "mesure_vecteur_valeur_iff_mesure"),
    list(nom = "bad: a NULL value with status measured", sql = ins("t04", pre("NULL::float8", "0.5::float8"), s_ok), attendu = "rejected", contrainte = "mesure_vecteur_valeur_iff_mesure"),
    list(nom = "bad: a NULL status element", sql = ins("t05", v_ok, pre("NULL::smallint", "1::smallint")), attendu = "rejected", contrainte = "mesure_vecteur_etats"),
    list(nom = "bad: out-of-domain status 9 (value NULL)", sql = ins("t06", pre("NULL::float8", "0.5::float8"), pre("9::smallint", "1::smallint")), attendu = "rejected", contrainte = "mesure_vecteur_etats"),
    list(nom = "bad: out-of-domain status 0 (value NULL)", sql = ins("t07", pre("NULL::float8", "0.5::float8"), pre("0::smallint", "1::smallint")), attendu = "rejected", contrainte = "mesure_vecteur_etats"),
    list(nom = "bad: length mismatch, values 312 vs statuses 311", sql = ins("t08", v_ok, n312("1::smallint", 311L)), attendu = "rejected", contrainte = "mesure_vecteur_axe"),
    list(nom = "bad: length mismatch, values 311 vs statuses 311 (axis is 312)", sql = ins("t09", n312("0.5::float8", 311L), n312("1::smallint", 311L)), attendu = "rejected", contrainte = "mesure_vecteur_axe"),
    list(nom = "bad: NaN with status measured", sql = ins("t10", pre("'NaN'::float8", "0.5::float8"), s_ok), attendu = "rejected", contrainte = "mesure_vecteur_valeur_iff_mesure"),
    list(nom = "bad: Infinity with status measured", sql = ins("t11", pre("'Infinity'::float8", "0.5::float8"), s_ok), attendu = "rejected", contrainte = "mesure_vecteur_valeur_iff_mesure"),
    list(nom = "densite length-1: valid ({0.5},{1})", sql = "INSERT INTO mesure_densite_vecteur VALUES ('densite','chk','d01','commune','{0.5}','{1}')", attendu = "accepted", contrainte = ""),
    list(nom = "densite length-1: bad value with status 3", sql = "INSERT INTO mesure_densite_vecteur VALUES ('densite','chk','d02','commune','{0.5}','{3}')", attendu = "rejected", contrainte = "mesure_densite_vecteur_valeur_iff_mesure"),
    list(nom = "densite length-1: bad length 2", sql = "INSERT INTO mesure_densite_vecteur VALUES ('densite','chk','d03','commune','{0.5,0.6}','{1,1}')", attendu = "rejected", contrainte = "mesure_densite_vecteur_axe"))
  resultats <- lapply(casos, function(cas) {
    r <- tenter(con, cas$sql)
    contrainte <- if (r$accepted) "" else contrainte_de(r$message)
    list(test = cas$nom, expected = cas$attendu,
         outcome = if (r$accepted) "accepted" else "rejected",
         constraint = contrainte, expected_constraint = cas$contrainte,
         ok = identical(cas$attendu, if (r$accepted) "accepted" else "rejected") &&
              identical(cas$contrainte, contrainte),
         message = r$message)
  })

  # Provenance : une ligne vectorielle sans source est refusée au COMMIT ; avec source, acceptée.
  prov_sans <- tryCatch({
    DBI::dbBegin(con)
    exec(con, ins("p01", v_ok, s_ok))
    DBI::dbCommit(con)
    list(accepted = TRUE, message = "")
  }, error = function(e) {
    try(DBI::dbRollback(con), silent = TRUE)
    list(accepted = FALSE, message = substr(gsub("\\s+", " ", conditionMessage(e)), 1L, 220L))
  })
  prov_avec <- tryCatch({
    DBI::dbBegin(con)
    exec(con, ins("p02", v_ok, s_ok))
    exec(con, "INSERT INTO mesure_vecteur_source VALUES ('aedar','chk','commune','p02','T','aedar_bretagne','2026-v1')")
    DBI::dbCommit(con)
    list(accepted = TRUE, message = "")
  }, error = function(e) {
    try(DBI::dbRollback(con), silent = TRUE)
    list(accepted = FALSE, message = substr(gsub("\\s+", " ", conditionMessage(e)), 1L, 220L))
  })
  fk_inconnu <- tenter(con, "INSERT INTO mesure_vecteur_source VALUES ('aedar','chk','commune','p02','T','aedar_bretagne','inconnu')")
  ajout <- function(nom, r, attendu, contrainte) {
    sortie <- if (r$accepted) "accepted" else "rejected"
    cn <- if (r$accepted) "" else contrainte_de(r$message)
    list(test = nom, expected = attendu, outcome = sortie, constraint = cn,
         expected_constraint = contrainte, ok = identical(attendu, sortie) && identical(contrainte, cn),
         message = r$message)
  }
  resultats[[length(resultats) + 1L]] <- ajout("provenance: a vector row committed WITHOUT a source row", prov_sans, "rejected", "source_required")
  resultats[[length(resultats) + 1L]] <- ajout("provenance: the same row committed WITH its source row", prov_avec, "accepted", "")
  resultats[[length(resultats) + 1L]] <- ajout("provenance: a source row naming an unknown vintage", fk_inconnu, "rejected", "mesure_vecteur_source_source_id_vintage_id_fkey")

  # ---- côté écrivain R : l'assertion refuse les mêmes erreurs avant toute sérialisation
  ok_m <- matrix(0.5, 2, 4); ok_s <- matrix(1L, 2, 4)
  essai_r <- function(nom, valeurs, etats, doit_echouer) {
    r <- tryCatch({ assert_paires(valeurs, etats); "accepted" }, error = function(e) "rejected")
    list(test = nom, expected = if (doit_echouer) "rejected" else "accepted", outcome = r,
         ok = identical(r, if (doit_echouer) "rejected" else "accepted"))
  }
  val_na <- ok_m; val_na[1, 2] <- NA_real_
  et3 <- ok_s; et3[1, 2] <- 3L
  et9 <- et3; et9[1, 2] <- 9L
  et_na <- ok_s; et_na[1, 1] <- NA_integer_
  val_inf <- ok_m; val_inf[1, 1] <- Inf
  writer <- list(
    essai_r("writer: all measured", ok_m, ok_s, FALSE),
    essai_r("writer: NA value with status not_available", val_na, et3, FALSE),
    essai_r("writer: a value with a non-measured status", ok_m, et3, TRUE),
    essai_r("writer: an NA value with status measured", val_na, ok_s, TRUE),
    essai_r("writer: out-of-domain status 9", val_na, et9, TRUE),
    essai_r("writer: an NA status", ok_m, et_na, TRUE),
    essai_r("writer: values/statuses dimension mismatch", ok_m, ok_s[, 1:3], TRUE),
    essai_r("writer: a non-finite measured value", val_inf, ok_s, TRUE))

  # ---- sondes du planificateur sur une table synthétique, données DÉTERMINISTES
  # (aucun random() : mêmes valeurs à chaque exécution, quel que soit l'ordre
  # d'évaluation ; ~20 % de valeurs non nulles réparties sur [0,1)).
  cat("phase checks: planner probes on a synthetic 141,000-row table (deterministic data)\n")
  exec(con, "CREATE TABLE sonde (resource_id text, content_version text, target_type text, target_id text, typequ text, values double precision[], PRIMARY KEY (resource_id, content_version, target_type, target_id, typequ))")
  exec(con, paste0(
    "INSERT INTO sonde SELECT 'aedar','v1','commune','c'||t,'T'||q, ",
    "ARRAY(SELECT CASE WHEN ((t*17 + q*31 + i*7) % 5) = 0 ",
    "THEN (((t*13 + q*11 + i*97) % 1000)::float8 / 1000) ELSE 0 END ",
    "FROM generate_series(1,312) AS i) ",
    "FROM generate_series(1,600) t, generate_series(1,235) q"))
  vider_analyse(con, "sonde")
  qtous <- "SELECT target_id, typequ FROM sonde WHERE resource_id='aedar' AND content_version='v1' AND target_type='commune' AND values[79] > 0.9"
  qun <- "SELECT target_id FROM sonde WHERE resource_id='aedar' AND content_version='v1' AND target_type='commune' AND typequ='T7' AND values[79] > 0.5"
  sonde <- function(nom, sql) {
    pl <- plan(con, sql)
    list(probe = nom, server_ms = ms_serveur(pl),
         rows_found = nrow(DBI::dbGetQuery(con, sql)), plan = pl)
  }
  sondes <- list()
  exec(con, "CREATE INDEX sonde_a ON sonde (resource_id, content_version, target_type, typequ, (values[79]))")
  exec(con, "ANALYZE sonde")
  sondes[[1L]] <- sonde("A (typequ before the expression), non-partial: all typequ", qtous)
  sondes[[2L]] <- sonde("A, non-partial: one typequ", qun)
  exec(con, "DROP INDEX sonde_a")
  exec(con, "CREATE INDEX sonde_b ON sonde (resource_id, content_version, target_type, (values[79]), typequ)")
  exec(con, "ANALYZE sonde")
  sondes[[3L]] <- sonde("B (expression before typequ), non-partial: all typequ", qtous)
  sondes[[4L]] <- sonde("B, non-partial: one typequ", qun)
  exec(con, "DROP INDEX sonde_b")
  exec(con, "CREATE INDEX sonde_p ON sonde (resource_id, content_version, target_type, (values[79]), typequ) WHERE resource_id='aedar'")
  exec(con, "ANALYZE sonde")
  sondes[[5L]] <- sonde("B PARTIAL (WHERE resource_id='aedar'), no extended statistics: all typequ", qtous)
  exec(con, "CREATE STATISTICS sonde_s ON (values[79]) FROM sonde")
  exec(con, "ANALYZE sonde")
  sondes[[6L]] <- sonde("B PARTIAL + CREATE STATISTICS ON (values[79]): all typequ", qtous)

  list(phase = "checks", schema = schema,
       tests_sql = resultats, tests_writer = writer, probes = sondes,
       all_ok = all(vapply(resultats, `[[`, logical(1), "ok")) && all(vapply(writer, `[[`, logical(1), "ok")))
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
             runs = RUNS, started_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%S%z"))
cat("connected to", schema, "\n")

res <- switch(PHASE,
  sample = phase_sample(con, schema),
  `vector-full` = phase_vector_full(con, schema),
  `legacy-full` = phase_legacy_full(con, schema),
  checks = phase_checks(con, schema))

sortie <- c(meta, list(results = res))
fichier <- file.path(sortie_dir, paste0("phase-", PHASE, ".json"))
jsonlite::write_json(sortie, fichier, auto_unbox = TRUE, pretty = TRUE, digits = 17,
                     null = "null")
cat("written:", fichier, "\n")
if (identical(PHASE, "checks") && !isTRUE(res$all_ok)) {
  cat("CHECKS FAILED\n")
  quit(status = 1L)
}
cat("MEASURE_PHASE_OK\n")
