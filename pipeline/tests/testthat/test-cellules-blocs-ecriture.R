# Loi par élément de l'écrivain des Blocs de Cellules (ADR-0050 amendement C,
# #1262) — tests sans base. Porte les cas d'écrivain de #1254 qui s'appliquent
# (valeur/statut, statut hors jeu, longueur d'axe, non-fini, membre, motif).
# La provenance mixte est refusée par l'ÉCRIVAIN SEUL : le SQL voit l'union des
# lignes de source d'un Bloc et ne peut pas savoir quelles Cellules les portaient.

.bloc_ok <- function(n = 2L, longueur = 4L) {
  values <- I(replicate(n, rep(0.5, longueur), simplify = FALSE))
  membres <- I(replicate(n, NULL, simplify = FALSE))
  etats <- I(replicate(n, rep(1L, longueur), simplify = FALSE))
  motifs <- I(replicate(n, NULL, simplify = FALSE))
  list(values = values, values_boolean = membres, statuses = etats,
       reasons = motifs, axis_length = rep(longueur, n))
}

.verifier <- function(blocs) verifier_blocs_cellules(
  blocs$values, blocs$values_boolean, blocs$statuses, blocs$reasons,
  blocs$axis_length)

test_that("l'écrivain accepte un Bloc mesuré et un Bloc explicitement absent", {
  expect_true(.verifier(.bloc_ok()))
  absent <- .bloc_ok()
  absent$values[[1L]][2L] <- NA_real_
  absent$statuses[[1L]][2L] <- unname(CELLULE_STATUT_CODES[["not_available"]])
  expect_true(.verifier(absent))
})

test_that("l'écrivain refuse les deux mauvaises directions valeur/statut", {
  valeur_sur_absent <- .bloc_ok()
  valeur_sur_absent$statuses[[1L]][1L] <- unname(CELLULE_STATUT_CODES[["not_available"]])
  expect_error(.verifier(valeur_sur_absent), "value must exist if and only if")

  absent_sur_mesure <- .bloc_ok()
  absent_sur_mesure$values[[1L]][1L] <- NA_real_
  expect_error(.verifier(absent_sur_mesure), "value must exist if and only if")
})

test_that("l'écrivain refuse un statut hors du jeu fermé ou absent", {
  hors_jeu <- .bloc_ok()
  hors_jeu$values[[1L]] <- rep(NA_real_, 4L)
  hors_jeu$statuses[[1L]] <- rep(9L, 4L)
  expect_error(.verifier(hors_jeu), "Statut de Cellule")

  statut_na <- .bloc_ok()
  statut_na$statuses[[1L]][1L] <- NA_integer_
  expect_error(.verifier(statut_na), "Statut de Cellule")
})

test_that("l'écrivain refuse une longueur différente de l'axe déclaré", {
  mauvais <- .bloc_ok()
  mauvais$values[[1L]] <- rep(0.5, 3L)
  expect_error(.verifier(mauvais), "length differs from the declared axis")

  valeurs_seules <- .bloc_ok()
  valeurs_seules$statuses[[1L]] <- rep(1L, 3L)
  expect_error(.verifier(valeurs_seules), "length differs from the declared axis")
})

test_that("l'écrivain refuse une valeur mesurée non finie", {
  for (mauvaise in c(NaN, Inf, -Inf)) {
    blocs <- .bloc_ok()
    blocs$values[[1L]][1L] <- mauvaise
    expect_error(.verifier(blocs), "finite")
  }
})

test_that("l'écrivain refuse deux tableaux typés à la fois, et un membre non mesuré", {
  deux <- .bloc_ok()
  deux$values_boolean[[1L]] <- rep(TRUE, 4L)
  expect_error(.verifier(deux), "exactly one typed value array")

  aucun <- .bloc_ok()
  aucun$values[1L] <- list(NULL)
  expect_error(.verifier(aucun), "exactly one typed value array")

  membre <- .bloc_ok()
  membre$values[1L] <- list(NULL)
  membre$values_boolean[[1L]] <- c(TRUE, NA, TRUE, TRUE)
  membre$statuses[[1L]] <- c(1L, 1L, 1L, 1L)
  expect_error(.verifier(membre), "value must exist if and only if")
})

test_that("l'écrivain refuse un motif blanc, jamais un motif absent", {
  blanc <- .bloc_ok()
  blanc$reasons[[1L]] <- c(NA_character_, "  ", NA_character_, NA_character_)
  expect_error(.verifier(blanc), "non-blank")
})

test_that("l'écrivain construit des littéraux de tableau en bloc", {
  expect_identical(.litteral_nombres(c(0.5, NA)), "{0.5,null}")
  expect_identical(.litteral_entiers(c(1L, NA)), "{1,null}")
  expect_identical(.litteral_logiques(c(TRUE, NA, FALSE)), "{true,null,false}")
  expect_identical(.litteral_textes(c(NA, 'secret "stat"')), '{NULL,"secret \\"stat\\""}')
  expect_true(is.na(.litteral_nombres(NULL)))
  # La forme vectorisée (un seul formatage pour tous les Blocs) rend exactement
  # la même sortie que la forme unitaire.
  nombres <- list(c(0.5, NA), c(1, 2), NULL)
  expect_identical(.litteraux_nombres(nombres),
                   vapply(nombres, .litteral_nombres, character(1)))
  entiers <- list(c(1L, NA), c(2L, 3L), NULL)
  expect_identical(.litteraux_entiers(entiers),
                   vapply(entiers, .litteral_entiers, character(1)))
  logiques <- list(c(TRUE, NA), c(FALSE), NULL)
  expect_identical(.litteraux_logiques(logiques),
                   vapply(logiques, .litteral_logiques, character(1)))
  textes <- list(c(NA, "a"), c("b.c"), NULL)
  expect_identical(.litteraux_textes(textes),
                   vapply(textes, .litteral_textes, character(1)))
})

test_that("les colonnes de preuve ne sont écrites que si la ressource les publie", {
  blocs <- .bloc_ok()
  blocs$resource_id <- rep("densite", 2L)
  blocs$content_version <- rep("v1", 2L)
  blocs$bloc_key <- rep("0", 2L)
  blocs$target_id <- c("c1", "c2")
  blocs$target_type <- rep("commune", 2L)
  blocs$support_count <- c(1, 2)
  blocs$denominator_count <- c(3, 4)
  lignes <- .lignes_blocs(blocs)
  expect_equal(nrow(lignes), 2L)
  expect_false(any(c("n_addresses", "n_observed", "n_typequ",
                     "coverage_status") %in% names(lignes)))
  # Une ressource qui publie les preuves les porte, sans changer les autres.
  blocs$n_addresses <- c(10, 20)
  blocs$n_observed <- c(8, 18)
  blocs$n_typequ <- c(235L, NA_integer_)
  blocs$coverage_status <- c("covered", "covered")
  avec <- .lignes_blocs(blocs)
  expect_equal(avec$n_addresses, c(10, 20))
  expect_true(is.na(avec$n_typequ[[2L]]))
  expect_identical(avec$coverage_status, c("covered", "covered"))
})

test_that("l'écrivain refuse de paquer des Cellules de provenance différente", {
  provenance <- data.frame(
    target_id = c("c1", "c1", "c2", "c2"),
    cellule_key = c("0", "0", "0", "0"),
    bloc_key = c("0", "0", "0", "0"),
    source_id = c("a", "a", "a", "b"),
    vintage_id = c("2020", "2020", "2020", "2020"),
    stringsAsFactors = FALSE)
  expect_invisible(exiger_provenance_unique(provenance))
  # Same target, two Cellules packed in one Bloc, different source sets.
  melange <- data.frame(
    target_id = c("c1", "c1"), cellule_key = c("h:10", "h:15"),
    bloc_key = c("0", "0"), source_id = c("a", "b"),
    vintage_id = c("2020", "2020"), stringsAsFactors = FALSE)
  expect_error(exiger_provenance_unique(melange), "different provenance")
})

.groupe_ok <- function(n = 2L, longueur = 3L) {
  data.frame(
    statistic_values = I(replicate(n, rep(0.5, longueur), simplify = FALSE)),
    statuses = I(replicate(n, rep(1L, longueur), simplify = FALSE)),
    axis_length = rep(longueur, n),
    stringsAsFactors = FALSE)
}

test_that("l'écrivain applique la loi par élément aux statuts de groupe", {
  expect_true(verifier_groupes_cellules(.groupe_ok()))
  # Une position absente dans un groupe mesuré reste valide.
  partiel <- .groupe_ok()
  partiel$statistic_values[[1L]][2L] <- NA_real_
  partiel$statuses[[1L]][2L] <- unname(CELLULE_STATUT_CODES[["not_available"]])
  expect_true(verifier_groupes_cellules(partiel))
  # Un groupe sans statuts garde le contrat 051 (valeurs seules) : rien à vérifier.
  sans <- .groupe_ok()
  sans$statuses <- I(rep(list(NULL), nrow(sans)))
  expect_true(verifier_groupes_cellules(sans))
})

test_that("l'écrivain refuse un statut de groupe mal formé", {
  longueur <- .groupe_ok()
  longueur$statuses[[1L]] <- longueur$statuses[[1L]][-1L]
  expect_error(verifier_groupes_cellules(longueur), "declared axis")
  valeur_sur_absent <- .groupe_ok()
  valeur_sur_absent$statistic_values[[1L]][1L] <- NA_real_
  expect_error(verifier_groupes_cellules(valeur_sur_absent),
               "value must exist if and only if")
  absent_avec_valeur <- .groupe_ok()
  absent_avec_valeur$statuses[[1L]][1L] <-
    unname(CELLULE_STATUT_CODES[["not_available"]])
  expect_error(verifier_groupes_cellules(absent_avec_valeur),
               "value must exist if and only if")
  hors_jeu <- .groupe_ok()
  hors_jeu$statuses[[1L]][1L] <- 9L
  expect_error(verifier_groupes_cellules(hors_jeu), "Statut de Cellule set")
  non_fini <- .groupe_ok()
  non_fini$statistic_values[[1L]][1L] <- Inf
  expect_error(verifier_groupes_cellules(non_fini), "must be finite")
})
