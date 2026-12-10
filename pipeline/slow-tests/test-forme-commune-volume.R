# Slow tier (#1356 PR2): the aligned Forme commune path must scale without
# per-cell R work. Builds a synthetic aligned resource of 7,336 rows x 1,268
# targets = 9,302,048 cells (1/10 of AEDAR: 73,360 x 1,268), in two blocks
# (real TYPEQU x measures, plus an `ensemble` x summary block), writes it,
# reads it back, validates — and, only with LUSK_V2_TEST_DB=1 on the local
# lusk_it_v2, publishes it and reads it back from the database.
# Wall times are printed ([slow-v2] lines) for the receipt. Measured on the
# owner's PC (2026-12-10, PR2 receipt): write 4.3s, file read+validate 3.1s,
# publish 33s, DB read-back 7.9s at this 1/10 scale — full AEDAR extrapolates
# linearly to ~43s / ~31s / ~5.5min / ~1.3min, i.e. minutes, not hours.
# Ceilings below are generous multiples (~5-15x) of those measurements.
# Subject files: pipeline/R/forme_commune.R, pipeline/R/publication_v2.R, pipeline/tests/testthat/helper-reference-v2.R
# Run from pipeline/:
#   Rscript scripts/run-slow-tests.R --for pipeline/R/forme_commune.R pipeline/R/publication_v2.R

test_that("aligned forme at 1/10 AEDAR scale: write, read, publish, read back", {
  ncombo <- 7336L
  nb <- 1268L
  ncells <- ncombo * nb
  ordre <- sprintf("t%04d", seq_len(nb))
  typequs <- sprintf("T%02d", 1:23)
  mesures <- sprintf("m%03d", 1:304)
  synthese <- sprintf("s%03d", 1:344)
  combos <- data.frame(
    typequ = c(rep(typequs, each = length(mesures)), rep("ensemble", length(synthese))),
    measure = c(rep(mesures, times = length(typequs)), synthese),
    stringsAsFactors = FALSE)
  expect_identical(nrow(combos), ncombo)
  valeurs <- matrix(rep(c(0, 1, 2.5, 7), length.out = ncells),
                    nrow = ncombo, ncol = nb)
  statuts <- matrix(rep("measured", ncells), nrow = ncombo, ncol = nb)
  # ~0,1 % de cellules supprimées, motifs vectoriels (jamais par cellule)
  idx_supp <- seq.int(1L, ncells, by = 997L)
  valeurs[idx_supp] <- NA_real_
  statuts[idx_supp] <- "suppressed"
  indexes <- matrix(1L, nrow = ncombo, ncol = nb)
  indexes[seq.int(1L, ncells, by = 89L)] <- 2L
  sources <- data.frame(
    source_id = c("aedar_bretagne", "serie_historique"),
    vintage_id = c("2026-v1", "2023/2023-01-01"),
    observation_date = as.Date(c(NA, "2023-01-01")),
    publication_date = as.Date(c("2026-09-30", "2026-06-30")),
    license = c("ODbL", NA_character_),
    attribution = c(NA_character_, NA_character_),
    stringsAsFactors = FALSE)
  descripteur <- list(
    resource_id = "aedar_dixieme", unit = "count", composable = FALSE,
    axes = list(list(name = "typequ", keys = c(typequs, "ensemble")),
                list(name = "measure", keys = c(mesures, synthese))),
    valid_combinations = list(
      list(typequ = typequs, measure = mesures),
      list(typequ = "ensemble", measure = synthese)),
    target_set = "tous_territoires", reference_version = "slow-v1")
  forme <- list(
    descripteur = c(descripteur,
                    list(sources = sources, source_sets = list(1L, c(1L, 2L)))),
    combos = combos, valeurs = valeurs, statuts = statuts,
    source_set_indexes = indexes, ordre_cibles = ordre)

  chronometre <- function(libelle, expr) {
    t0 <- proc.time()[["elapsed"]]
    valeur <- expr
    duree <- proc.time()[["elapsed"]] - t0
    cat(sprintf("[slow-v2] %s : %.2fs\n", libelle, duree))
    list(valeur = valeur, duree = duree)
  }

  repertoire <- file.path(tempdir(), "forme-volume")
  t_ecriture <- chronometre("écriture (aligné direct)",
                     ecrire_forme_commune(forme, repertoire = repertoire))
  res <- t_ecriture$valeur
  expect_identical(res$lignes, ncombo)
  expect_identical(as.numeric(res$elements), as.numeric(ncells))
  expect_lt(t_ecriture$duree, 60)

  t_lecture <- chronometre("relecture fichier + validation",
                    lire_forme_commune(res$chemin, ordre))
  lu <- t_lecture$valeur
  expect_identical(lu, res$forme)
  expect_lt(t_lecture$duree, 60)

  # --- Base locale opt-in -----------------------------------------------------
  testthat::skip_if_not(identical(Sys.getenv("LUSK_V2_TEST_DB"), "1"),
                        "palier lent DB : LUSK_V2_TEST_DB=1 requis")
  hote <- Sys.getenv("LUSK_V2_HOST", "127.0.0.1")
  base <- Sys.getenv("LUSK_V2_DB", "lusk_it_v2")
  if (!hote %in% c("127.0.0.1", "localhost") || !grepl("^lusk_it_", base)) {
    stop("Refus palier lent DB : hôte local et base lusk_it_* requis, reçu ",
         hote, "/", base, call. = FALSE)
  }
  Sys.setenv(LUSK_V2_HOST = hote, LUSK_V2_PORT = Sys.getenv("LUSK_V2_PORT", "5432"),
             LUSK_V2_DB = base, LUSK_V2_USER = Sys.getenv("LUSK_V2_USER", "lusk_it_v2"))
  candidats_helper <- c("tests/testthat/helper-reference-v2.R",
                        "../tests/testthat/helper-reference-v2.R",
                        file.path("pipeline", "tests", "testthat",
                                  "helper-reference-v2.R"))
  helper <- candidats_helper[file.exists(candidats_helper)][1]
  if (is.na(helper)) stop("helper-reference-v2.R introuvable", call. = FALSE)
  source(helper)

  schema <- paste0("v2t_slow",
                   gsub("[^a-z0-9]", "", tolower(basename(tempfile("")))))
  Sys.setenv(LUSK_V2_SCHEMA = "public")
  admin <- connexion_v2()
  on.exit(try(DBI::dbDisconnect(admin), silent = TRUE))
  DBI::dbExecute(admin, DBI::SQL(paste0(
    "CREATE SCHEMA ", DBI::dbQuoteIdentifier(admin, schema))))
  Sys.setenv(LUSK_V2_SCHEMA = schema)
  con <- connexion_v2()
  installer_schema_v2(con)
  territoire <- data.frame(
    reference_position = seq.int(0L, nb - 1L),
    territory_type = "commune", territory_id = ordre,
    name = paste("Territoire", seq_len(nb)),
    department_id = "22", epci_id = NA_character_,
    density_class_code = NA_character_, littoral_code = NA_character_,
    stringsAsFactors = FALSE)
  charger_reference_v2(con, territoire, "slow-v1",
                       list(list(set_id = "tous_territoires", membres = ordre)))
  t_publish <- chronometre("publish en base (une transaction)",
                      publier_forme_v2(con, res$chemin, hash_attendu = res$hash))
  expect_lt(t_publish$duree, 180)
  t_lu_db <- chronometre("relecture base (forme alignée)",
                       lire_ressource_v2(con, "aedar_dixieme"))
  lu_db <- t_lu_db$valeur
  expect_identical(lu_db$forme, lu)
  expect_identical(lu_db$content_hash, res$hash)
  expect_lt(t_lu_db$duree, 180)

  DBI::dbDisconnect(con)
  DBI::dbExecute(admin, DBI::SQL(paste0(
    "DROP SCHEMA ", DBI::dbQuoteIdentifier(admin, schema), " CASCADE")))
  restants <- as.integer(DBI::dbGetQuery(admin, paste0(
    "SELECT count(*)::int n FROM information_schema.schemata ",
    "WHERE schema_name = '", schema, "'"))$n[[1]])
  expect_identical(restants, 0L)
})
