# libelles_v2 --------------------------------------------------------------------
# Le lecteur R de la table unique des libellés v2 (#1366 Q8, #1502), et la
# garde de publication : `publish <resource>` refuse bruyamment quand la table
# (`app/src/contenu/libelles-v2.json`, app content) ne porte pas le libellé de
# la ressource, d'un de ses axes ou d'une de ses clés. Le producteur ne calcule
# rien depuis les libellés : ils ne sont qu'une garde de présentation.

# Cherche la table depuis le répertoire courant ou un parent (le dépôt est
# au-dessus de pipeline/, et les tests tournent dans pipeline/ ou à la racine).
# `LUSK_LIBELLES_V2` permet de désigner un autre fichier pour une preuve.
chemin_libelles_v2 <- function(chemin = NULL) {
  if (!is.null(chemin)) return(chemin)
  env <- Sys.getenv("LUSK_LIBELLES_V2", "")
  if (nzchar(env)) return(env)
  relatif <- file.path("app", "src", "contenu", "libelles-v2.json")
  actuel <- normalizePath(getwd(), winslash = "/", mustWork = FALSE)
  for (i in seq_len(8L)) {
    candidat <- file.path(actuel, relatif)
    if (file.exists(candidat)) return(candidat)
    parent <- dirname(actuel)
    if (identical(parent, actuel)) break
    actuel <- parent
  }
  fail_v2("table des libellés v2 introuvable (", relatif, ")")
}

# Lit le fichier JSON : la liste nommée des ressources de la table.
lire_libelles_v2 <- function(chemin = chemin_libelles_v2()) {
  if (!file.exists(chemin)) {
    fail_v2("table des libellés v2 introuvable : ", chemin)
  }
  brut <- tryCatch(
    jsonlite::fromJSON(chemin, simplifyVector = FALSE),
    error = function(e) {
      fail_v2("table des libellés v2 invalide (", chemin, ") : ",
              conditionMessage(e))
    })
  if (!is.list(brut) || !is.list(brut$ressources)) {
    fail_v2("table des libellés v2 invalide (", chemin,
            ") : objet « ressources » attendu")
  }
  brut$ressources
}

libelle_v2_renseigne <- function(x) {
  is.character(x) && length(x) == 1L && !is.na(x) && nzchar(trimws(x))
}

# Les identifiants manquants d'un descripteur, sous forme lisible :
# « ressource « id » », « axe « nom » », « clé « axe:clé » ». Chaque identifiant
# du descripteur absent de la table (ou sans libellé non vide) est nommé.
identifiants_libelles_manquants_v2 <- function(descripteur, libelles) {
  resource_id <- as.character(descripteur$resource_id)[1L]
  if (is.na(resource_id)) resource_id <- ""
  manquants <- character(0)
  entree <- libelles[[resource_id]]
  if (!is.list(entree) || !libelle_v2_renseigne(entree$libelle)) {
    manquants <- c(manquants, paste0("ressource « ", resource_id, " »"))
  }
  axes_entree <- if (is.list(entree) && is.list(entree$axes)) entree$axes else list()
  axes <- descripteur$axes
  if (is.null(axes)) axes <- list()
  for (axe in axes) {
    if (!is.list(axe)) next
    nom <- as.character(axe$name)[1L]
    if (is.na(nom)) nom <- ""
    entree_axe <- axes_entree[[nom]]
    if (!is.list(entree_axe) || !libelle_v2_renseigne(entree_axe$libelle)) {
      manquants <- c(manquants, paste0("axe « ", nom, " »"))
    }
    cles_entree <- if (is.list(entree_axe) && is.list(entree_axe$cles)) {
      entree_axe$cles
    } else {
      list()
    }
    cles <- as.character(unlist(axe$keys, use.names = FALSE))
    for (cle in cles) {
      if (!is.na(cle) && libelle_v2_renseigne(cles_entree[[cle]])) next
      manquants <- c(manquants, paste0("clé « ", nom, ":", cle, " »"))
    }
  }
  unique(manquants)
}

# Vérifie qu'un descripteur (liste relue du JSON ou descripteur validé) a tous
# ses identifiants dans la table ; refuse en nommant chaque manquant.
verifier_libelles_descripteur_v2 <- function(descripteur,
                                              chemin = chemin_libelles_v2(),
                                              libelles = NULL) {
  if (is.null(libelles)) libelles <- lire_libelles_v2(chemin)
  manquants <- identifiants_libelles_manquants_v2(descripteur, libelles)
  if (length(manquants)) {
    fail_v2("libellés v2 manquants pour « ",
            as.character(descripteur$resource_id)[1L], " » : ",
            paste(manquants, collapse = " ; "),
            " (table : ", chemin, ")")
  }
  invisible(TRUE)
}
