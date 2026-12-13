# graphe_cron ------------------------------------------------------------------
# Le seam d'entrée du build cron : il invoque le graphe targets sur la liste
# du run léger et signale l'échec par son retour (TRUE = run propre,
# FALSE = au moins une cible en échec). L'appelant traduit le retour en code
# de sortie. L'écriture du rapport de run dans le home v1 est retirée avec la
# publication statique (#1354) : le rapport n'a plus de cible.
#
# Issue #1424 S6 (décision Q7) : la liste du run léger vit EN CODE, jamais en
# variable d'environnement — le graphe définit toujours toutes les cibles et
# le cron nomme les siennes : les formes des agrégats légers + leurs verrous.
# L'amont (sources, bruts, agrégats, référence) suit par dépendance, comme un
# `tar_make(names = …)` ordinaire.
executer_graphe_cron <- function(noms = cibles_cron()) {
  targets::tar_make(names = noms, callr_function = NULL)
  erreurs <- targets::tar_errored()
  invisible(length(erreurs) == 0)
}

# cibles_cron ------------------------------------------------------------------
# La liste du run léger, dérivée des registres par AGRÉGAT (issue #1424 S6) :
# les formes des agrégats nommés + les verrous dont TOUTES les dépendances
# déclarées sont définies par ce run — leurs sources (`fichier_<id>` des
# agrégats nommés et du référentiel partagé), leurs bruts, tables des
# vintages, agrégats et relais déclarés (les entrées tracées), et la chaîne
# partagée du référentiel (base EPCI, squelette canonique, classifications,
# appartenances, référence et sa forme). C'est la même dérivation que
# grappe_verrous (S5) : un verrou n'entre dans le run léger que si tout son
# amont y est défini — par exemple `verif_milieux_serie_historique`, qui ne
# lit que `fichier_serie_historique` (source de l'agrégat population), y est
# inclus sans aucune étiquette de thème. Par défaut, les trois agrégats
# historiques du cron léger (démographie, habitat, économie).
cibles_cron <- function(agregats = c("agregats_demographie",
                                     "agregats_habitat",
                                     "agregats_economie")) {
  registre_agregats <- registre_agregats()
  noms_agregats <- vapply(
    Filter(function(a) !is.null(a$nom), registre_agregats),
    `[[`, character(1), "nom")
  inconnus <- setdiff(agregats, noms_agregats)
  if (length(inconnus)) {
    stop("cibles_cron — agrégat(s) inconnu(s) : ",
         paste(inconnus, collapse = ", "), ".", call. = FALSE)
  }
  sel <- Filter(function(a) a$nom %in% agregats, registre_agregats)

  ressources <- registre_ressources()
  formes <- paste0("forme_", vapply(
    ressources, `[[`, character(1), "id")[
      vapply(ressources, function(r) r$agregat %in% agregats, logical(1))])

  ids_sources <- unique(c(
    unlist(lapply(sel, `[[`, "sources"), use.names = FALSE),
    "epci", MANIFEST_CLASSES_DENSITE$id, MANIFEST_CLASSES_LITTORAL$id,
    MANIFEST_APPARTENANCES$id))
  definies <- c(
    paste0("fichier_", suffixe_source_cible(ids_sources)),
    unlist(lapply(sel, function(a) c(a$brut, a$vintages, a$nom)),
           use.names = FALSE),
    unlist(lapply(sel, function(a) as.character(a$entrees)),
           use.names = FALSE),
    c("fichier_epci_extrait", "fichier_epci_geo_api", "base_epci",
      "squelette_canonique", "classes_densite", "classes_littoral",
      "appartenances_geographiques", "zones_appartenances",
      "reference_canonique", "forme_reference_territoires"))

  verrous <- Filter(function(v) all(v$deps %in% definies), registre_verrous())
  c(formes, paste0("verif_", vapply(verrous, `[[`, character(1), "slug")))
}
