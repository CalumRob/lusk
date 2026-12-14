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
# partagée du référentiel. L'ensemble « défini » se construit sur la MÊME
# constante que l'assemblage du graphe (`noms_referentiel_partage()`,
# sources_registre.R — revue #1437 S-1) : jamais une seconde liste à la main.
# Un verrou n'entre dans le run léger que si tout son amont y est défini —
# par exemple `verif_serie_historique`, qui ne lit que
# `fichier_serie_historique` (source de l'agrégat population), y est inclus
# sans aucune étiquette de thème. Refus bruyant (S-1, élargi en S7/D-2) : un
# verrou léger par construction (critère ci-dessous) dont une dépendance n'est
# pas définie ferait sinon tomber le verrou en silence sur une dérive de
# nommage — on refuse en le nommant. Par défaut, les agrégats
# historiques du cron léger (population, logement_stock/prix_dvf/dpe — l'ancien
# habitat scindé en S7 P2 — et les quatre blocs ex-économie scindés en S7 P3).
cibles_cron <- function(agregats = c("agregats_population",
                                     "agregats_logement_stock",
                                     "agregats_prix_dvf",
                                     "agregats_dpe",
                                     "agregats_eco_activites",
                                     "agregats_structure_etablissements",
                                     "agregats_effectifs_salaries",
                                     "agregats_chomage"),
                        verrous = registre_verrous(),
                        agregats_registre = registre_agregats()) {
  noms_agregats <- vapply(
    Filter(function(a) !is.null(a$nom), agregats_registre),
    `[[`, character(1), "nom")
  inconnus <- setdiff(agregats, noms_agregats)
  if (length(inconnus)) {
    stop("cibles_cron — agrégat(s) inconnu(s) : ",
         paste(inconnus, collapse = ", "), ".", call. = FALSE)
  }
  sel <- Filter(function(a) a$nom %in% agregats, agregats_registre)

  ressources <- registre_ressources()
  formes <- paste0("forme_", vapply(
    ressources, `[[`, character(1), "id")[
      vapply(ressources, function(r) r$agregat %in% agregats, logical(1))])

  referentiel <- noms_referentiel_partage()
  ids_sources <- unique(c(
    unlist(lapply(sel, `[[`, "sources"), use.names = FALSE),
    referentiel$ids_sources))
  definies <- c(
    paste0("fichier_", suffixe_source_cible(ids_sources)),
    unlist(lapply(sel, function(a) c(a$brut, a$vintages, a$nom)),
           use.names = FALSE),
    unlist(lapply(sel, function(a) as.character(a$entrees)),
           use.names = FALSE),
    # Les cibles d'extraction déclarées par les agrégats légers (#1450 PR2 :
    # un verrou léger peut dépendre d'une cible `fichier_<id>_extrait` —
    # ex. verif_serie_historique — jamais d'un zip passé en argument).
    unlist(lapply(sel, function(a) {
      if (is.null(a$extractions_brut)) character(0)
      else vapply(a$extractions_brut, as.character, character(1))
    }), use.names = FALSE),
    referentiel$cibles)

  # Refus bruyant, y compris pour une attribution PARTIELLE ou VIDE (issue
  # #1424 S7, carry-over D-2 de la revue #1437) : un verrou est « léger par
  # construction » — donc jamais perdu en silence — s'il consomme le brut
  # d'un agrégat léger (`donnees`), ou s'il n'a pas de `donnees` et lit au
  # moins une source du run léger, ou si ses sources d'attribution sont
  # vides mais qu'une de ses deps est définie par ce run (une dep déjà
  # définie signe un verrou du run léger dont l'autre dep a dérivé).
  # Forme antérieure (S6) : seules les attributions NON VIDES et ENTIÈREMENT
  # légères refusaient — un verrou léger dont l'attribution gagnait une
  # source hors run, ou se vidait, tombait en silence. Restent hors refus,
  # par construction et non par dérive, les verrous sans `donnees`, sans
  # source légère et sans dep définie (mobilite_* : hors run léger de
  # toute façon, leur présence au graphe complet est épinglée ailleurs) —
  # les distinguer d'une dérive y est impossible sans une seconde liste.
  bruts_legers <- unlist(lapply(sel, function(a) {
    c(a$brut, a$vintages, a$nom)
  }), use.names = FALSE)
  for (v in verrous) {
    intention_legere <-
      (!is.null(v$donnees) && v$donnees %in% bruts_legers) ||
      (is.null(v$donnees) && any(v$sources %in% ids_sources)) ||
      (length(v$sources) == 0L && any(v$deps %in% definies))
    if (intention_legere && !all(v$deps %in% definies)) {
      stop("cibles_cron — verrou ", v$slug, " : il relève du run léger ",
           "mais sa ou ses dépendances n'y sont pas définies : ",
           paste(setdiff(v$deps, definies), collapse = ", "),
           " (dérive de nommage ?).", call. = FALSE)
    }
  }

  retenus <- Filter(function(v) all(v$deps %in% definies), verrous)
  c(formes, paste0("verif_", vapply(retenus, `[[`, character(1), "slug")))
}
