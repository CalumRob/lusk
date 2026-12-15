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
    tar_errored = function() c("brut_population", "source_logements"),
    .package = "targets"
  )

  expect_false(executer_graphe_cron())
})

test_that("cibles_cron : les 18 formes légères et leurs 5 verrous, par agrégat", {
  # épinglé : les formes des agrégats population/logement/emploi
  # (population, logement_stock/dpe/prix_dvf, les quatre blocs SIRENE/
  # Flores/RP chômage) dans l'ordre du registre des ressources,
  # puis les verrous dont TOUTES les dépendances sont définies par ce run —
  # les quatre verrous de bloc (deps = leur brut + l'extrait EPCI partagé)
  # et verif_serie_historique (ex-verif_milieux_serie_historique, renommé
  # au contenu en #1424 S7 P5)
  # (qui ne lit que fichier_serie_historique, source de l'agrégat population),
  # dans l'ordre du registre des verrous (#1424 S7 P3 : economie_e2e
  # supprimé, remplacé par effectifs_salaries + structure_etablissements).
  expect_identical(cibles_cron(), c(
    paste0("forme_", c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf"))),
    paste0("forme_", ids_ressources_registre("population")),
    paste0("forme_", c(ids_ressources_registre("effectifs_salaries"),
                       ids_ressources_registre("chomage"),
                       ids_ressources_registre("eco_activites"),
                       ids_ressources_registre("structure_etablissements"))),
    "verif_serie_historique",
    "verif_chomage",
    "verif_eco_activites",
    "verif_effectifs_salaries",
    "verif_structure_etablissements"))
  expect_length(cibles_cron(), 23L)

  # un agrégat inconnu est refusé nommément, jamais ignoré.
  expect_error(cibles_cron(agregats = "agregats_inexistant"),
               "agregats_inexistant", fixed = TRUE)
})

# La clôture amont de cette liste dans le graphe complet (137 cibles depuis
# #1424 S7 P3, inchangée en compte en P5 — seul le verrou serie_historique
# est renommé) est épinglée dans test-targets-graphe-complet.R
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

test_that("verifier_cibles_partagees refuse une liste assemblée divergente en nommant les deux listes (revue #1437 D-1)", {
  # Test sensible à la mutation : sans la garde extraite de _targets.R
  # (`verifier_cibles_partagees`), ou si elle devient un no-op, les
  # expect_error ci-dessous échouent — la garde du graphe n'est plus une
  # ligne morte non testée.
  assemblees <- lapply(noms_referentiel_partage()$cibles,
                       function(nom) list(name = nom))
  expect_true(verifier_cibles_partagees(assemblees))

  # un renommage : le refus nomme le nom assemblé fautif ET la constante.
  divergentes <- assemblees
  divergentes[[1]]$name <- "cible_renommee"
  expect_error(verifier_cibles_partagees(divergentes),
               "divergent", fixed = TRUE)
  expect_error(verifier_cibles_partagees(divergentes),
               "cible_renommee", fixed = TRUE)
  expect_error(verifier_cibles_partagees(divergentes),
               "fichier_epci_geo_api", fixed = TRUE)

  # une omission : même refus.
  expect_error(verifier_cibles_partagees(assemblees[-1]),
               "divergent", fixed = TRUE)
  expect_error(verifier_cibles_partagees(assemblees[-1]),
               "fichier_epci_geo_api", fixed = TRUE)
})

test_that("un verrou aux sources légères mais aux deps orphelines refuse bruyamment (revue #1437 S-1)", {
  # Une dérive de nommage (dep renommée) ferait tomber silencieusement le
  # verrou du run léger : cibles_cron refuse en nommant le verrou et la dep.
  fautif <- registre_verrous()
  rang <- match("chomage",
                vapply(fautif, `[[`, character(1), "slug"))
  fautif[[rang]]$deps <- "brut_renomme"
  expect_error(cibles_cron(verrous = fautif), "chomage", fixed = TRUE)
  expect_error(cibles_cron(verrous = fautif), "brut_renomme", fixed = TRUE)
})

test_that("cibles_cron refuse un verrou léger à attribution partielle dont la dep a dérivé (revue #1437 D-2)", {
  # L'attribution gagne une source hors run léger ET la dep est renommée :
  # la forme S6 (toutes les sources dans le run) laissait tomber le verrou
  # en silence ; le verrou consomme le brut léger (`donnees`), il relève du
  # run par construction — refus bruyant nommant slug et dep.
  fautif <- registre_verrous()
  rang <- match("chomage",
                vapply(fautif, `[[`, character(1), "slug"))
  fautif[[rang]]$sources <- c(fautif[[rang]]$sources, "consoenaf")
  fautif[[rang]]$deps <- "brut_renomme"
  expect_error(cibles_cron(verrous = fautif), "chomage", fixed = TRUE)
  expect_error(cibles_cron(verrous = fautif), "brut_renomme", fixed = TRUE)
})

test_that("cibles_cron refuse un verrou léger à sources vidées dont la dep a dérivé (revue #1437 D-2)", {
  # Même dérive, attribution vidée : le brut léger consommé (`donnees`)
  # signe l'intention légère — jamais de chute silencieuse.
  fautif <- registre_verrous()
  rang <- match("effectifs_salaries",
                vapply(fautif, `[[`, character(1), "slug"))
  fautif[[rang]]$sources <- character(0)
  fautif[[rang]]$deps <- c("brut_renomme", "fichier_epci_extrait")
  expect_error(cibles_cron(verrous = fautif), "effectifs_salaries",
               fixed = TRUE)
  expect_error(cibles_cron(verrous = fautif), "brut_renomme", fixed = TRUE)
})

test_that("cibles_cron refuse un verrou sans sources mais à dep définie quand l'autre dep a dérivé (revue #1437 D-2)", {
  # Verrou aux sources vidées : une dep encore définie par le run léger signe
  # un verrou du run dont l'autre dep a dérivé - refus bruyant, plus de chute
  # silencieuse. Depuis #1363 PR3 plus aucun verrou réel n'a de sources vides :
  # la sonde vide les sources du verrou raccordement.
  fautif <- registre_verrous()
  rang <- match("raccordement",
                vapply(fautif, `[[`, character(1), "slug"))
  fautif[[rang]]$sources <- character(0)
  fautif[[rang]]$deps <- c("agregats_renomme", "fichier_epci_extrait")
  expect_error(cibles_cron(verrous = fautif),
               "raccordement", fixed = TRUE)
  expect_error(cibles_cron(verrous = fautif),
               "agregats_renomme", fixed = TRUE)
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
