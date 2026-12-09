# Diff-skipping file writers (moved out of the deleted v1 publish.R, #1354) ---
# One implementation per operation: the atomic replace is ecrire_atomique()
# (download.R). This file only owns the "skip unchanged bytes" decision for
# Parquet files.

ecrire_parquet_si_modifie <- function(table, fichier) {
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
  ecrire_atomique(
    function(temporaire) nanoparquet::write_parquet(table, temporaire),
    fichier
  )
  invisible(TRUE)
}
