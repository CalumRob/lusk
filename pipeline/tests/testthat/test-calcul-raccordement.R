# test-calcul-raccordement --------------------------------------------------------
# La population ?pingl?e du raccordement national (#486/#728) : transcription RP
# 2023 des 1 202 communes bretonnes, W = 3 449 370, empreinte sha256 recalcul?e
# sur le disque. Le calcul historique mairie-?-mairie est retir? avec sa cha?ne
# (Q-M11, #1363 PR5) ; le calcul et l'artefact nationaux vivent dans
# test-raccordement-national.R.

# LA POPULATION ÉPINGLÉE ---------------------------------------------------------
# Le dénominateur RP 2023 transcrit de la recherche vérifiée (W = 3 449 370),
# artefact de code épinglé sous inst/extdata — le même pattern que la matrice
# (#485). Le contrat refuse tout substitut : empreinte recalculée SUR LE DISQUE.

test_that("la population épinglée passe son contrat (W verrouillé)", {
  pop <- lire_population_raccordement()
  expect_invisible(verifier_contrat_population_raccordement(pop))
  expect_equal(nrow(pop), 1202L)
  expect_equal(sum(pop$population), 3449370L)
  expect_setequal(unique(substr(pop$code_commune, 1, 2)),
                  c("22", "29", "35", "56"))
  expect_false(anyNA(pop$population))
  expect_true(all(pop$population >= 0))
  expect_equal(anyDuplicated(pop$code_commune), 0L)
})

test_that("TRIPWIRE — une population substituée (deux habitants échangés) est refusée par l'empreinte", {
  source <- system.file("extdata", POPULATION_RACCORDEMENT_FICHIER,
                        package = "lusk")
  stopifnot(nzchar(source))
  faux <- lire_population_raccordement()
  # l'échange garde la somme (le verrou W ne crie pas) : seule l'EMPREINTE
  # des octets relus sur le disque convainct le substitut
  faux$population[c(1, 2)] <- faux$population[c(2, 1)]
  expect_invisible(verifier_contrat_population_raccordement(faux))

  chemin <- tempfile("population-octet-", fileext = ".csv")
  on.exit(unlink(chemin), add = TRUE)
  write.csv(faux, chemin, row.names = FALSE)
  expect_error(verifier_contrat_population_raccordement(
    lire_population_raccordement(), chemin = chemin), "sha256")
})
