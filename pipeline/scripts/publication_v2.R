#!/usr/bin/env Rscript
# publication_v2.R — CLI mince de publication v2 (#1356 PR2, #1358 PR2), à
# lancer depuis pipeline/ : toute la logique vit dans R/publication_v2.R.
#
#   Rscript scripts/publication_v2.R install-schema
#   Rscript scripts/publication_v2.R publish <resource_id> [--hash=<sha256>] [--dry-run]
#   Rscript scripts/publication_v2.R publish-reference [--hash=<sha256>] [--dry-run] [--repertoire=<dossier>]
#
# Connexion : LUSK_V2_HOST/PORT/DB/USER/SCHEMA (mot de passe par libpq/
# PGPASSFILE uniquement). install-schema est le seul applier de
# inst/extdata/v2-schema.sql ; publish-reference exige le schéma déjà
# installé et refuse sinon (jamais de DDL). La référence se résout comme
# les ressources : hash explicite ou courant.txt sous
# <repertoire>/reference_territoires/.
pkgload::load_all(".", quiet = TRUE)

args <- commandArgs(trailingOnly = TRUE)
usage <- paste0(
  "Usage : Rscript scripts/publication_v2.R install-schema\n",
  "        Rscript scripts/publication_v2.R publish <resource_id> ",
  "[--hash=<sha256>] [--dry-run] [--repertoire=<dossier>]\n",
  "        Rscript scripts/publication_v2.R publish-reference ",
  "[--hash=<sha256>] [--dry-run] [--repertoire=<dossier>]\n",
  "Connexion : LUSK_V2_HOST/PORT/DB/USER/SCHEMA, mot de passe par libpq ")

if (!length(args)) stop(usage, call. = FALSE)

if (identical(args[[1]], "install-schema")) {
  if (length(args) != 1L) stop(usage, call. = FALSE)
  con <- connexion_v2()
  on.exit(DBI::dbDisconnect(con))
  installer_schema_v2(con)
  cat("install-schema : schéma v2 installé dans ",
      attr(con, "schema_v2"), " (base ",
      DBI::dbGetQuery(con, "SELECT current_database() AS d")$d[[1]],
      ")\n", sep = "")
} else if (identical(args[[1]], "publish")) {
  if (length(args) < 2L) stop(usage, call. = FALSE)
  resource_id <- args[[2]]
  reste <- args[-c(1L, 2L)]
  hash <- NULL
  dry_run <- FALSE
  repertoire <- repertoire_formes_v2()
  i <- 1L
  while (i <= length(reste)) {
    a <- reste[[i]]
    if (startsWith(a, "--hash=")) {
      hash <- sub("^--hash=", "", a)
    } else if (identical(a, "--hash") && i < length(reste)) {
      i <- i + 1L; hash <- reste[[i]]
    } else if (identical(a, "--dry-run")) {
      dry_run <- TRUE
    } else if (startsWith(a, "--repertoire=")) {
      repertoire <- sub("^--repertoire=", "", a)
    } else {
      stop("option inconnue : ", a, "\n", usage, call. = FALSE)
    }
    i <- i + 1L
  }
  publier_ressource_v2(resource_id, hash = hash, repertoire = repertoire,
                       dry_run = dry_run)
} else if (identical(args[[1]], "publish-reference")) {
  reste <- args[-1L]
  hash <- NULL
  dry_run <- FALSE
  repertoire <- repertoire_formes_v2()
  i <- 1L
  while (i <= length(reste)) {
    a <- reste[[i]]
    if (startsWith(a, "--hash=")) {
      hash <- sub("^--hash=", "", a)
    } else if (identical(a, "--hash") && i < length(reste)) {
      i <- i + 1L; hash <- reste[[i]]
    } else if (identical(a, "--dry-run")) {
      dry_run <- TRUE
    } else if (startsWith(a, "--repertoire=")) {
      repertoire <- sub("^--repertoire=", "", a)
    } else {
      stop("option inconnue : ", a, "\n", usage, call. = FALSE)
    }
    i <- i + 1L
  }
  res <- resoudre_reference_v2(hash = hash, repertoire = repertoire)
  con <- connexion_v2()
  on.exit(DBI::dbDisconnect(con))
  publier_reference_v2(con, res$chemin, res$descripteur_chemin,
                       hash_attendu = res$hash, dry_run = dry_run)
} else {
  stop("sous-commande inconnue : ", args[[1]], "\n", usage, call. = FALSE)
}
