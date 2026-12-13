# test-graphe-cron -------------------------------------------------------------
# Le seam d'entrée du build cron : il invoque le graphe targets et signale
# l'échec par son retour (TRUE = run propre, FALSE = au moins une cible en
# échec). L'écriture du rapport de run et la boucle de re-téléchargement des
# manifestes ont été retirées avec la publication statique (#1354) ; les tests
# correspondants sont supprimés avec leur sujet.

test_that("aucune cible en échec : succès et invocation unique du graphe", {
  appels_make <- 0
  local_mocked_bindings(
    tar_make = function(callr_function = NULL) {
      appels_make <<- appels_make + 1
      invisible(NULL)
    },
    tar_errored = function() character(0),
    .package = "targets"
  )

  expect_true(executer_graphe_cron())
  expect_equal(appels_make, 1)
})

test_that("une cible en échec est signalée par le retour", {
  local_mocked_bindings(
    tar_make = function(callr_function = NULL) invisible(NULL),
    tar_errored = function() c("brut_demographie", "source_logements"),
    .package = "targets"
  )

  expect_false(executer_graphe_cron())
})
