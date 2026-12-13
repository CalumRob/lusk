# test-graphe-cron -------------------------------------------------------------
# Le seam d'entrée du build cron (issue #1424 S6, décision Q7) : la liste du
# run léger vit EN CODE (`cibles_cron()`), dérivée des registres par agrégat —
# plus aucune variable d'environnement de sélection. Le graphe définit
# toujours toutes les cibles ; le cron nomme les siennes et l'amont suit par
# dépendance. L'écriture du rapport de run et la boucle de re-téléchargement
# des manifestes ont été retirées avec la publication statique (#1354) ; les
# tests correspondants sont supprimés avec leur sujet.

test_that("executer_graphe_cron passe exactement cibles_cron() au graphe, en session", {
  appels <- new.env(parent = emptyenv())
  appels$n <- 0L
  local_mocked_bindings(
    tar_make = function(names = NULL, callr_function = NULL) {
      appels$n <- appels$n + 1L
      appels$names <- names
      appels$callr_function <- callr_function
      invisible(NULL)
    },
    tar_errored = function() character(0),
    .package = "targets"
  )

  expect_true(executer_graphe_cron())
  expect_identical(appels$n, 1L)
  # la liste par défaut est celle du run léger, et l'exécution est en session
  # (callr_function = NULL — l'équivalence UNVERIFIED 10 du design #1424,
  # éprouvée exécutée ci-dessous sur le mini-graphe).
  expect_identical(appels$names, cibles_cron())
  expect_null(appels$callr_function)
})

test_that("une cible en échec est signalée par le retour", {
  local_mocked_bindings(
    tar_make = function(names = NULL, callr_function = NULL) invisible(NULL),
    tar_errored = function() c("brut_demographie", "source_logements"),
    .package = "targets"
  )

  expect_false(executer_graphe_cron())
})

test_that("cibles_cron : les 18 formes légères et leurs 4 verrous, par agrégat", {
  # épinglé : les formes des agrégats population/logement/emploi
  # (démographie, habitat, économie) dans l'ordre du registre des ressources,
  # puis les verrous dont TOUTES les dépendances sont définies par ce run —
  # les trois verrous économie (brut économie) et verif_milieux_serie_historique
  # (qui ne lit que fichier_serie_historique, source de l'agrégat population),
  # dans l'ordre du registre des verrous.
  expect_identical(cibles_cron(), c(
    paste0("forme_", ids_ressources_registre("habitat")),
    paste0("forme_", ids_ressources_registre("demographie")),
    paste0("forme_", ids_ressources_registre("economie")),
    "verif_milieux_serie_historique",
    "verif_economie_chomage",
    "verif_economie_eco_activites",
    "verif_economie_e2e"))
  expect_length(cibles_cron(), 22L)

  # un agrégat inconnu est refusé nommément, jamais ignoré.
  expect_error(cibles_cron(agregats = "agregats_inexistant"),
               "agregats_inexistant", fixed = TRUE)
})

# La clôture amont de cette liste dans le graphe complet (= l'ancien run
# restreint, 123 cibles) est épinglée dans test-targets-graphe-cinq-themes.R
# (lecture réseau mémoïsée partagée — budget série par test).

test_that("noms_referentiel_partage : la source unique des ids et cibles partagées (revue #1437 S-1)", {
  ref <- noms_referentiel_partage()
  expect_identical(ref$ids_sources,
                   c("epci", MANIFEST_CLASSES_DENSITE$id,
                     MANIFEST_CLASSES_LITTORAL$id,
                     MANIFEST_APPARTENANCES$id))
  expect_identical(ref$cibles,
                   c("fichier_epci_geo_api", "fichier_epci_extrait",
                     "base_epci", "squelette_canonique", "classes_densite",
                     "classes_littoral", "appartenances_geographiques",
                     "zones_appartenances", "reference_canonique",
                     "forme_reference_territoires"))
})

test_that("un verrou aux sources légères mais aux deps orphelines refuse bruyamment (revue #1437 S-1)", {
  # Une dérive de nommage (dep renommée) ferait tomber silencieusement le
  # verrou du run léger : cibles_cron refuse en nommant le verrou et la dep.
  fautif <- registre_verrous()
  rang <- match("economie_chomage",
                vapply(fautif, `[[`, character(1), "slug"))
  fautif[[rang]]$deps <- "brut_renomme"
  expect_error(cibles_cron(verrous = fautif), "economie_chomage", fixed = TRUE)
  expect_error(cibles_cron(verrous = fautif), "brut_renomme", fixed = TRUE)
})

test_that("tar_make(names = …) + callr_function = NULL ne construit que la clôture nommée (#1424 S6)", {
  # L'équivalence consommée par executer_graphe_cron (UNVERIFIED 10 du design
  # #1424) : sur le mini-graphe plurithème, un build ciblé en session ne tire
  # que la clôture de la cible nommée — l'autre thème n'est jamais construit.
  projet <- installer_mini_projet_multi()
  withr::local_dir(projet)

  targets::tar_make(names = "brut_toy", callr_function = NULL)
  expect_identical(targets::tar_read(brut_toy)$base, c(1L, 2L, 3L))
  expect_error(targets::tar_read(brut_toy2))
})
