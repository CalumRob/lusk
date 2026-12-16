# unites_v2 ---------------------------------------------------------------------
# Le lecteur R de la table unique des unités v2 (décision propriétaire
# 2026-12-15, #1366 Q4) : `app/src/contenu/unites-v2.json` porte, pour chaque
# texte d'unité publié, son échelle. L'application lit le même fichier
# (`app/src/comparaison/loi.ts`, `echelleUnite`). `publish <resource>` refuse
# bruyamment, AVANT toute connexion à la base, un descripteur dont l'unité
# n'est pas dans cette liste fermée — jamais de défaut à 1. La résolution de
# chemin et la lecture JSON viennent de `contenu_app_v2.R` (une seule
# implémentation, avec `libelles_v2.R` ; la variable d'override unique
# `LUSK_CONTENU_V2_DIR` y est documentée).

chemin_unites_v2 <- function(chemin = NULL) {
  chemin_contenu_app_json_v2("unites-v2.json", chemin)
}

# Lit la table JSON : un vecteur numérique nommé unité -> échelle. Chaque
# échelle doit être un nombre fini strictement positif.
lire_unites_v2 <- function(chemin = chemin_unites_v2()) {
  brut <- lire_contenu_app_json_v2("unites-v2.json", chemin,
                                   nom_table = "des unités",
                                   simplifyVector = TRUE)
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
                                          chemin = NULL,
                                          unites = NULL) {
  if (is.null(unites)) {
    if (is.null(chemin)) chemin <- chemin_unites_v2()
    unites <- lire_unites_v2(chemin)
  }
  unite <- descripteur$unit
  if (!is.character(unite) || length(unite) != 1L || is.na(unite) ||
      !(unite %in% names(unites))) {
    ressource <- descripteur$resource_id
    if (is.null(ressource) || !length(ressource)) ressource <- "?"
    emplacement <- if (!is.null(chemin)) paste0(" (", chemin, ")") else ""
    fail_v2("unité inconnue pour « ", as.character(ressource)[1L],
            " » : « ", paste(unite, collapse = ", "),
            " » absente de la table des unités v2", emplacement)
  }
  invisible(unites[[unite]])
}
