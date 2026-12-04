# Écriture partagée des sources et vintages de service (ADR-0049 step 2,
# #1137/#1138 review). UNE seule écriture par table : `source_dataset` et
# `source_vintage` sont écrits ICI, jamais dupliqués dans un adaptateur de forme
# ou un publisher historique. Tout `params` est positionnel et sans nom
# (RPostgres refuse une liste nommée) ; tout guillemetage passe par
# DBI::dbQuoteString — aucun littéral SQL fabriqué à la main.

# PostgreSQL array literal for DBI COPY/parameters. NULL, NA and empty vectors
# are SQL NULL (never '{}'): absent arrays must not masquerade as an empty
# array. Values in these contracts are closed enums/numbers, but quote/escape
# defensively so no list/raw column can reach COPY as bytea.
litteral_tableau_postgres <- function(x) {
  if (is.null(x)) return(NA_character_)
  if (length(x) == 1L && is.character(x) && !is.na(x) &&
      startsWith(x, "{") && endsWith(x, "}")) return(x)
  x <- as.character(unlist(x, use.names = FALSE))
  if (!length(x) || anyNA(x)) return(NA_character_)
  besoin <- grepl('[^[:alnum:]_.:-]', x)
  x[besoin] <- paste0('"', gsub('\\', '\\\\', x[besoin], fixed = TRUE),
                     gsub('"', '\\"', x[besoin], fixed = TRUE), '"')
  paste0("{", paste(x, collapse = ","), "}")
}

.quoter_sql_serveur <- function(con, x) {
  if (length(x) == 1L && is.na(x)) return("NULL")
  as.character(DBI::dbQuoteString(con, as.character(x)))
}

# Une valeur de provenance absente (`NA`) n'est PAS une valeur : elle ne
# complète rien et ne peut jamais refuser une valeur portée par l'artefact.
# `enc2utf8` des deux côtés de la comparaison : une simple marque d'encodage ne
# doit pas faire refuser une ré-application légitime. Une chaîne vide reste une
# valeur (seul `NA` est NULL).
.valeur_provenance <- function(x) {
  if (length(x) != 1L || is.na(x)) return(NA_character_)
  enc2utf8(as.character(x))
}

# `conflict = "nothing"` (adaptateur scalaire, magasin de Cellules) préserve
# toute ligne existante ; `conflict = "update"` (profil, publishers historiques)
# rafraîchit le libellé.
#
# Sous `conflict = "nothing"`, UNIQUEMENT la provenance du vintage (`url`,
# `licence`, `attribution`, les colonnes ajoutées par 052) est complétée ou
# refusée : une colonne NULL stockée est COMPLÉTÉE quand l'artefact la porte
# (NULL -> valeur) ; une valeur non-NULL stockée qui DIFFÈRE d'une valeur
# non-NULL apportée refuse la publication, AVANT toute écriture (zéro écriture :
# la transaction de l'appelant annule tout). `version`, `reference_date` et
# `publication_date` sont partagés par tous les producteurs et restent
# intacts (ni complétés ni refusés). `conflict = "update"` garde son contrat
# historique. Une seule passe sur vintages × colonnes décide refus et
# complétions ; les écritures suivent.
.ecrire_sources_serveur <- function(con, datasets, vintages,
                                    conflict = c("nothing", "update")) {
  conflict <- match.arg(conflict)
  provenance <- c("url", "licence", "attribution")
  colonnes_vintage <- c("source_id", "vintage_id", "version", "reference_date",
                        "publication_date")
  if (!is.null(vintages) && all(provenance %in% names(vintages)))
    colonnes_vintage <- c(colonnes_vintage, provenance)
  colonnes_valeur <- setdiff(colonnes_vintage, c("source_id", "vintage_id"))
  provenance_cols <- intersect(provenance, colonnes_vintage)
  sql_source <- if (identical(conflict, "update"))
    "INSERT INTO source_dataset(source_id,name) VALUES($1,$2) ON CONFLICT(source_id) DO UPDATE SET name=EXCLUDED.name"
  else
    "INSERT INTO source_dataset(source_id,name) VALUES($1,$2) ON CONFLICT(source_id) DO NOTHING"
  sql_vintage <- if (identical(conflict, "nothing"))
    paste0(
      "INSERT INTO source_vintage(", paste(colonnes_vintage, collapse = ","), ") VALUES(",
      in_params(colonnes_vintage), ") ON CONFLICT(source_id,vintage_id) DO NOTHING")
  else paste0(
    "INSERT INTO source_vintage(", paste(colonnes_vintage, collapse = ","), ") VALUES(",
    in_params(colonnes_vintage), ") ON CONFLICT(source_id,vintage_id) DO UPDATE SET ",
    paste(paste0(colonnes_valeur, "=EXCLUDED.", colonnes_valeur), collapse = ","))

  # Une passe sur vintages × colonnes de provenance : refus si une valeur
  # non-NULL stockée diffère d'une valeur non-NULL apportée (avant toute
  # écriture), sinon complétion décidée pour une colonne stockée NULL.
  completions <- list()
  if (identical(conflict, "nothing") && length(provenance_cols) &&
      !is.null(vintages) && nrow(vintages)) {
    sql_existant <- paste0(
      "SELECT ", paste0("s.", provenance_cols, collapse = ","),
      " FROM source_vintage s WHERE s.source_id=$1 AND s.vintage_id=$2")
    for (i in seq_len(nrow(vintages))) {
      v <- vintages[i, , drop = FALSE]
      source_id <- as.character(v$source_id); vintage_id <- as.character(v$vintage_id)
      if (is.na(source_id) || is.na(vintage_id)) next
      existant <- DBI::dbGetQuery(con, sql_existant,
                                  params = list(source_id, vintage_id))
      if (!nrow(existant)) next
      for (col in provenance_cols) {
        apporte <- .valeur_provenance(v[[col]])
        if (is.na(apporte)) next
        stocke <- .valeur_provenance(existant[[col]][[1L]])
        if (!is.na(stocke) && !identical(stocke, apporte))
          stop("source_vintage ", source_id, "/", vintage_id, ": ", col,
               " stored as '", stocke, "' differs from artefact '", apporte,
               "'; refusing with zero writes", call. = FALSE)
        if (is.na(stocke))
          completions[[length(completions) + 1L]] <-
            list(source_id = source_id, vintage_id = vintage_id,
                 col = col, val = apporte)
      }
    }
  }

  if (!is.null(datasets)) for (i in seq_len(nrow(datasets))) {
    d <- datasets[i, , drop = FALSE]
    DBI::dbExecute(con, sql_source,
                   params = unname(as.list(d[c("source_id", "name")])))
  }
  if (!is.null(vintages)) for (i in seq_len(nrow(vintages))) {
    v <- vintages[i, , drop = FALSE]
    DBI::dbExecute(con, sql_vintage,
                   params = unname(as.list(v[colonnes_vintage])))
  }
  for (completion in completions)
    DBI::dbExecute(con, paste0(
      "UPDATE source_vintage SET ", completion$col, "=$1 ",
      "WHERE source_id=$2 AND vintage_id=$3 AND ", completion$col, " IS NULL"),
      params = list(completion$val, completion$source_id, completion$vintage_id))
  invisible(TRUE)
}
