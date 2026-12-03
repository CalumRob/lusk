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

# Une valeur de vintage absente (NULL, NA, chaîne vide) n'est PAS une valeur :
# elle ne complète rien et ne peut jamais refuser une valeur portée par
# l'artefact. `source_vintage` non-NULL stockée reste la seule vérité.
.valeur_vintage_chaine <- function(x, colonne) {
  if (length(x) != 1L || is.na(x)) return(NA_character_)
  if (is.character(x) && !nzchar(trimws(x))) return(NA_character_)
  if (colonne %in% c("reference_date", "publication_date")) {
    date <- tryCatch(as.Date(x), error = function(e) NA)
    if (length(date) != 1L || is.na(date)) return(NA_character_)
    return(format(date, "%Y-%m-%d"))
  }
  as.character(x)
}

# `conflict = "nothing"` (adaptateur scalaire, magasin de Cellules) préserve
# toute ligne existante ; `conflict = "update"` (profil, publishers historiques)
# rafraîchit le libellé.
#
# Provenance d'un vintage (`url`,`licence`,`attribution`, plus `version`,
# `reference_date`, `publication_date`) sous `conflict = "nothing"` : UNE seule
# écriture (ici), jamais un second écrivain. Une colonne NULL stockée est
# COMPLÉTÉE quand l'artefact la porte (NULL -> valeur). Une valeur non-NULL
# stockée qui DIFFÈRE d'une valeur non-NULL apportée par l'artefact REFUSE la
# publication avec une erreur, AVANT toute écriture (zéro écriture : la
# transaction de l'appelant annule tout ; le pré-contrôle ne touche rien).
# `conflict = "update"` garde son contrat historique.
.ecrire_sources_serveur <- function(con, datasets, vintages,
                                    conflict = c("nothing", "update")) {
  conflict <- match.arg(conflict)
  provenance <- c("url", "licence", "attribution")
  colonnes_vintage <- c("source_id", "vintage_id", "version", "reference_date",
                        "publication_date")
  if (!is.null(vintages) && all(provenance %in% names(vintages)))
    colonnes_vintage <- c(colonnes_vintage, provenance)
  colonnes_valeur <- setdiff(colonnes_vintage, c("source_id", "vintage_id"))
  # NULL->valeur + refus : UNIQUEMENT la provenance `url`/`licence`/`attribution`
  # (ajoutes par 052). `version`, `reference_date`, `publication_date` sont
  # partages par tous les producteurs via `conflict="nothing"` : laisses
  # intactes, ni completees ni refusees.
  provenance_cols <- intersect(provenance, colonnes_vintage)
  sql_source <- if (identical(conflict, "update"))
    "INSERT INTO source_dataset(source_id,name) VALUES($1,$2) ON CONFLICT(source_id) DO UPDATE SET name=EXCLUDED.name"
  else
    "INSERT INTO source_dataset(source_id,name) VALUES($1,$2) ON CONFLICT(source_id) DO NOTHING"

  # Pré-contrôle (zéro écriture) : un vintage existant portant une valeur
  # non-NULL qui diffère d'une valeur non-NULL apportée refuse.
  if (identical(conflict, "nothing") && length(provenance_cols) &&
      !is.null(vintages) && nrow(vintages)) {
    select_cols <- paste0("s.", provenance_cols, collapse = ",")
    sql_existant <- paste0(
      "SELECT ", select_cols, " FROM source_vintage s ",
      "WHERE s.source_id=$1 AND s.vintage_id=$2")
    for (i in seq_len(nrow(vintages))) {
      v <- vintages[i, , drop = FALSE]
      source_id <- as.character(v$source_id); vintage_id <- as.character(v$vintage_id)
      if (is.na(source_id) || is.na(vintage_id)) next
      existant <- DBI::dbGetQuery(con, sql_existant,
                                  params = list(source_id, vintage_id))
      if (!nrow(existant)) next
      for (col in provenance_cols) {
        apporte <- .valeur_vintage_chaine(v[[col]], col)
        if (is.na(apporte)) next
        stocke <- .valeur_vintage_chaine(existant[[col]][[1L]], col)
        if (!is.na(stocke) && !identical(stocke, apporte))
          stop("source_vintage ", source_id, "/", vintage_id, ": ", col,
               " stored as '", stocke, "' differs from artefact '", apporte,
               "'; refusing with zero writes", call. = FALSE)
      }
    }
  }

  if (identical(conflict, "nothing")) {
    # ON CONFLICT DO NOTHING, puis complétion NULL -> valeur (jamais
    # d'écrasement d'une valeur non-NULL divergente : déjà refusé ci-dessus).
    sql_vintage <- paste0(
      "INSERT INTO source_vintage(", paste(colonnes_vintage, collapse = ","), ") VALUES(",
      in_params(colonnes_vintage), ") ON CONFLICT(source_id,vintage_id) DO NOTHING")
  } else {
    sql_vintage <- paste0(
      "INSERT INTO source_vintage(", paste(colonnes_vintage, collapse = ","), ") VALUES(",
      in_params(colonnes_vintage), ") ON CONFLICT(source_id,vintage_id) DO UPDATE SET ",
      paste(paste0(colonnes_valeur, "=EXCLUDED.", colonnes_valeur), collapse = ","))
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
    if (identical(conflict, "nothing")) {
      source_id <- as.character(v$source_id); vintage_id <- as.character(v$vintage_id)
      if (is.na(source_id) || is.na(vintage_id)) next
      for (col in provenance_cols) {
        apporte <- .valeur_vintage_chaine(v[[col]], col)
        if (is.na(apporte)) next
        sql_completer <- paste0(
          "UPDATE source_vintage SET ", col, "=$1 ",
          "WHERE source_id=$2 AND vintage_id=$3 AND ", col, " IS NULL")
        DBI::dbExecute(con, sql_completer,
                       params = list(apporte, source_id, vintage_id))
      }
    }
  }
  invisible(TRUE)
}
