# Diff-skipping file writers (moved out of the deleted v1 publish.R, #1354) ---
# Same-directory rename avoids touching a written file whose bytes have not
# changed. The old file is kept as a rollback candidate on platforms where
# rename cannot replace an existing destination (notably Windows).

remplacer_fichier_si_modifie <- function(temporaire, fichier) {
  if (file.exists(fichier) &&
      identical(unname(tools::md5sum(temporaire)), unname(tools::md5sum(fichier)))) {
    return(invisible(FALSE))
  }
  precedent <- NULL
  if (file.exists(fichier)) {
    precedent <- tempfile(".previous-", tmpdir = dirname(fichier))
    if (!file.rename(fichier, precedent)) {
      stop("Publication impossible : ", fichier, call. = FALSE)
    }
  }
  if (!file.rename(temporaire, fichier)) {
    if (!is.null(precedent) && !file.rename(precedent, fichier)) {
      stop("Publication et restauration impossibles : ", fichier, call. = FALSE)
    }
    stop("Publication impossible : ", fichier, call. = FALSE)
  }
  if (!is.null(precedent)) unlink(precedent)
  invisible(TRUE)
}

ecrire_json_si_modifie <- function(objet, fichier, ...) {
  temporaire <- tempfile(".publish-", tmpdir = dirname(fichier), fileext = ".json")
  on.exit(unlink(temporaire), add = TRUE)
  jsonlite::write_json(objet, temporaire, ...)
  remplacer_fichier_si_modifie(temporaire, fichier)
}

ecrire_parquet_si_modifie <- function(table, fichier) {
  temporaire <- tempfile(".publish-", tmpdir = dirname(fichier),
                         fileext = ".parquet")
  on.exit(unlink(temporaire), add = TRUE)
  if (file.exists(fichier)) {
    existant <- tryCatch(nanoparquet::read_parquet(fichier), error = function(e) NULL)
    memes_colonnes <- !is.null(existant) &&
      identical(names(existant), names(table)) && nrow(existant) == nrow(table)
    memes_valeurs <- memes_colonnes && all(vapply(names(table), function(nom) {
      identical(class(existant[[nom]]), class(table[[nom]])) &&
        identical(unname(existant[[nom]]), unname(table[[nom]]))
    }, logical(1)))
    if (memes_valeurs) {
      return(invisible(FALSE))
    }
  }
  nanoparquet::write_parquet(table, temporaire)
  remplacer_fichier_si_modifie(temporaire, fichier)
}
