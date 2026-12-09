# #1374 : le canon des métadonnées de thème est app-owned. Les tests R qui ont
# encore besoin de ses valeurs lisent l'UNIQUE copie de l'app par ce helper.

racine_metadata_app <- function() {
  file.path(pkgload::pkg_path(), "..", "app", "src", "payload", "theme-metadata")
}

lire_metadata_app <- function(theme) {
  jsonlite::fromJSON(
    file.path(racine_metadata_app(), paste0("theme_", theme, ".json")),
    simplifyVector = FALSE
  )
}

themes_metadata_app <- function() {
  fichiers <- list.files(racine_metadata_app(), pattern = "^theme_.*\\.json$")
  sub("\\.json$", "", sub("^theme_", "", fichiers))
}
