# contenu_app_v2 ------------------------------------------------------------
# La seule implémentation R pour trouver et lire un fichier JSON de contenu
# applicatif (`app/src/contenu/<fichier>`), partagée par `libelles_v2.R` et
# `unites_v2.R` (#1366 Q4/Q8, #1502, #1503).
#
# Résolution du chemin, dans cet ordre :
#   1. un `chemin` explicite fourni par l'appelant (preuve/test) ;
#   2. le dossier désigné par `LUSK_CONTENU_V2_DIR` (couture de test/preuve
#      UNIQUE pour les tables de contenu v2 : les fixtures synthétiques du
#      palier lent y placent `libelles-v2.json` et `unites-v2.json` ; la
#      production ne définit jamais cette variable) ;
#   3. `app/src/contenu/<fichier>` depuis le répertoire courant ou l'un de ses
#      huit parents (le dépôt est au-dessus de pipeline/, et les tests tournent
#      dans pipeline/ ou à la racine).
#
# Lecture JSON unique et bruyante ; la validation de forme de chaque table
# reste dans son lecteur (`lire_libelles_v2`, `lire_unites_v2`).

chemin_contenu_app_json_v2 <- function(fichier, chemin = NULL) {
  if (!is.null(chemin)) return(chemin)
  dossier_env <- Sys.getenv("LUSK_CONTENU_V2_DIR", "")
  if (nzchar(dossier_env)) return(file.path(dossier_env, fichier))
  relatif <- file.path("app", "src", "contenu", fichier)
  actuel <- normalizePath(getwd(), winslash = "/", mustWork = FALSE)
  for (i in seq_len(8L)) {
    candidat <- file.path(actuel, relatif)
    if (file.exists(candidat)) return(candidat)
    parent <- dirname(actuel)
    if (identical(parent, actuel)) break
    actuel <- parent
  }
  relatif
}

lire_contenu_app_json_v2 <- function(fichier, chemin = NULL,
                                     nom_table = fichier,
                                     simplifyVector = FALSE) {
  if (is.null(chemin)) chemin <- chemin_contenu_app_json_v2(fichier)
  if (!file.exists(chemin)) {
    fail_v2("table ", nom_table, " v2 introuvable : ", chemin)
  }
  tryCatch(
    jsonlite::fromJSON(chemin, simplifyVector = simplifyVector),
    error = function(e) {
      fail_v2("table ", nom_table, " v2 illisible (", chemin, ") : ",
              conditionMessage(e))
    })
}
