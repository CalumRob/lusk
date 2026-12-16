# unites_v2 ---------------------------------------------------------------------
# Le lecteur R de la table unique des unités v2 (décision propriétaire
# 2026-12-15, #1366 Q4) : `app/src/contenu/unites-v2.json` porte, pour chaque
# texte d'unité publié, son échelle. L'application lit le même fichier
# (`app/src/comparaison/loi.ts`, `echelleUnite`). `publish <resource>` refuse
# bruyamment, AVANT toute connexion à la base, un descripteur dont l'unité
# n'est pas dans cette liste fermée — jamais de défaut à 1.

# Cherche la table depuis le répertoire courant ou un parent (le dépôt est
# au-dessus de pipeline/, et les tests tournent dans pipeline/ ou à la racine).
# `LUSK_UNITES_V2` permet de désigner un autre fichier pour une preuve.
chemin_unites_v2 <- function(chemin = NULL) {
  if (!is.null(chemin)) return(chemin)
  env <- Sys.getenv("LUSK_UNITES_V2", "")
  if (nzchar(env)) return(env)
  relatif <- file.path("app", "src", "contenu", "unites-v2.json")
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

# Lit la table JSON : un vecteur numérique nommé unité -> échelle. Chaque
# échelle doit être un nombre fini strictement positif.
lire_unites_v2 <- function(chemin = chemin_unites_v2()) {
  if (!file.exists(chemin)) {
    fail_v2("table des unités v2 introuvable : ", chemin)
  }
  brut <- tryCatch(
    jsonlite::fromJSON(chemin, simplifyVector = TRUE),
    error = function(e) fail_v2("table des unités v2 illisible (", chemin, ") : ",
                                conditionMessage(e))
  )
  if (!is.list(brut) && !is.atomic(brut)) {
    fail_v2("table des unités v2 invalide : ", chemin)
  }
  valeurs <- unlist(brut, use.names = TRUE)
  if (!is.numeric(valeurs) || is.null(names(valeurs)) || any(!nzchar(names(valeurs)))) {
    fail_v2("table des unités v2 invalide (objet nommé unité -> échelle attendu) : ", chemin)
  }
  if (anyNA(valeurs) || any(!is.finite(valeurs)) || any(valeurs <= 0)) {
    fail_v2("table des unités v2 invalide : échelles finies strictement positives attendues")
  }
  stats::setNames(as.numeric(valeurs), names(valeurs))
}

# Vérifie que l'unité du descripteur est sur la liste fermée. Refus bruyant,
# nommant la ressource et l'unité ; jamais de repli sur une échelle de 1.
verifier_unite_descripteur_v2 <- function(descripteur,
                                          chemin = chemin_unites_v2(),
                                          unites = NULL) {
  if (is.null(unites)) unites <- lire_unites_v2(chemin)
  unite <- descripteur$unit
  if (!is.character(unite) || length(unite) != 1L || is.na(unite) ||
      !(unite %in% names(unites))) {
    ressource <- descripteur$resource_id
    if (is.null(ressource) || !length(ressource)) ressource <- "?"
    fail_v2("unité inconnue pour « ", as.character(ressource)[1L],
            " » : « ", paste(unite, collapse = ", "),
            " » absente de la table des unités v2 (", chemin, ")")
  }
  invisible(unites[[unite]])
}
