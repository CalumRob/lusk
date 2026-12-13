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

test_that("la clôture du run léger égale l'ancien run restreint (123 cibles, S6)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  # la clôture amont de la liste cron dans le graphe COMPLET (même lecture
  # que la sélection chirurgicale de test-targets-graphe-cinq-themes) :
  # c'est exactement l'ensemble que construisait l'ancien run restreint aux
  # trois thèmes légers — formes, verrous, sources, bruts, agrégats, relais
  # économie et chaîne du référentiel partagé, rien de Mobilité, Milieux
  # (hors le verrou série historique) ni Programmes.
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  amont <- function(cibles) {
    vus <- cibles
    file <- cibles
    while (length(file)) {
      suivants <- setdiff(unique(aretes$from[aretes$to %in% file]), vus)
      vus <- c(vus, suivants)
      file <- suivants
    }
    intersect(vus, stems)
  }
  cloture <- amont(cibles_cron())
  expect_length(cloture, 123L)
  expect_true(all(cibles_cron() %in% cloture))
  expect_false(any(c("brut_milieux", "agregats_milieux",
                     "vintages_table_milieux", "brut_mobilite",
                     "vintages_table_mobilite", "raccordement_mobilite",
                     "brut_programmes", "agregats_programmes",
                     "vintages_table_programmes",
                     "conventions_subventions_programmes",
                     "source_cog_passage", "fichier_cog_passage",
                     "source_consoenaf", "fichier_consoenaf",
                     "source_acv", "fichier_acv",
                     "pins_raccordement") %in% cloture))
  expect_false(any(grepl("^pin_", cloture)))
  expect_setequal(grep("^verif_", cloture, value = TRUE),
                  c("verif_milieux_serie_historique",
                    "verif_economie_chomage",
                    "verif_economie_eco_activites",
                    "verif_economie_e2e"))
  # les sources tirées sont exactement celles des trois agrégats légers et du
  # référentiel partagé (plus les fichiers épinglés des relais économie et du
  # référentiel lui-même).
  agregats <- registre_agregats()
  ids_legers <- unique(c(
    agregats$demographie$sources, agregats$habitat$sources,
    agregats$economie$sources, "epci", MANIFEST_CLASSES_DENSITE$id,
    MANIFEST_CLASSES_LITTORAL$id, MANIFEST_APPARTENANCES$id))
  sources_attendues <- c(
    paste0("source_", suffixe_cible_source(ids_legers)),
    paste0("fichier_", suffixe_cible_source(ids_legers)),
    "fichier_epci_geo_api", "fichier_epci_extrait",
    "fichier_egss_economie", "fichier_naf_a17_economie")
  expect_setequal(grep("^(source_|fichier_)", cloture, value = TRUE),
                  sources_attendues)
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
