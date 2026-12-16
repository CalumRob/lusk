# Ressource raccordement_courbe en Forme commune (#1363 PR2, ADR-0053/
# ADR-0054) : la courbe des 73 points `duree` t0000…t0360 (grille épinglée du
# modèle national) tranchée depuis l'agrégat `agregats_raccordement`. Q-M6 :
# une seule ressource courbe (le t0090 est sa clé, la région son slot). Q-M7 :
# dérivation `repool` grain `raccordement_journeys` à tous les niveaux, la
# courbe venant des lignes OD épinglées (moyenne égale des courbes communales
# au-dessus). Les zéros structurels restent des courbes mesurées 0 ; une
# commune absente des courbes et les zonages sont not_available sans nombres.

agregats_raccordement_v2mob <- function() {
  grille <- grille_raccordement_national()
  minutes <- as.integer(sub("^t", "", grille))
  lignes <- list(
    list("22001", "commune", 0.2, 0.001),
    list("22002", "commune", 0.1, 0.002),
    list("29001", "commune", 0, 0),
    list("29083", "commune", 0, 0),
    list("200000001", "epci", 0.15, 0.0015),
    list("200000002", "epci", 0.05, 0.001),
    list("22", "departement", 0.15, 0.0015),
    list("29", "departement", 0.02, 0.0005),
    list("53", "region", 0.1, 0.0005)
  )
  tab <- data.frame(
    code = vapply(lignes, `[[`, "", 1L),
    type = vapply(lignes, `[[`, "", 2L),
    stringsAsFactors = FALSE)
  for (g in grille) {
    depart <- vapply(lignes, `[[`, numeric(1), 3L)
    pente <- vapply(lignes, `[[`, numeric(1), 4L)
    tab[[paste0("share_", g)]] <- depart + pente * minutes[
      match(g, grille)]
  }
  tab$zero_structurel <- tab$code == "29001"
  tab
}

test_that("raccordement_courbe : 73 clés duree, valeurs mesurées dont zéro structurel, repool journeys", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_raccordement_courbe(
    agregats_raccordement_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur
  grille <- grille_raccordement_national()

  expect_identical(d$resource_id, "raccordement_courbe")
  expect_identical(d$unit, "%")
  expect_false(d$composable)
  expect_identical(d$axes, list(list(name = "duree", keys = grille)))
  expect_length(grille, 73L)
  expect_identical(grille[1L], "t0000")
  expect_identical(grille[length(grille)], "t0360")
  expect_null(d$valid_combinations)
  expect_identical(names(d), c(
    "resource_id", "unit", "composable", "axes", "valid_combinations",
    "target_set", "reference_version", "sources", "source_sets",
    "derivation", "combinaison"))
  # #1500 : un point de courbe (%) se combine par la Moyenne des valeurs.
  expect_identical(d$combinaison, "moyenne_des_valeurs")
  expect_setequal(d$sources$source_id,
                  c("raccordement_gtfs_national", "population_raccordement"))
  attendu_repool <- list(mode = "repool", grain = "raccordement_journeys")
  expect_identical(d$derivation, list(
    commune = attendu_repool, epci = attendu_repool,
    departement = attendu_repool, region = attendu_repool))
  expect_named(res$cellules,
               c("cible", "type", "duree", "valeur", "statut", "jeu"))
  expect_equal(nrow(res$cellules), 73L * length(jeu$ordre_cibles))

  lire <- function(cible, type, duree) {
    cellule_mobilite_v2(res, cible, type, list(duree = duree))
  }
  # Commune : la courbe complète, mesurée à chaque point.
  a0 <- lire("22001", "commune", "t0000")
  expect_equal(a0$valeur, 0.2)
  expect_identical(a0$statut, "measured")
  expect_equal(lire("22001", "commune", "t0090")$valeur, 0.29)
  expect_equal(lire("22001", "commune", "t0360")$valeur, 0.56)
  # Zéro structurel : une courbe mesurée 0, jamais not_available.
  z <- lire("29001", "commune", "t0090")
  expect_identical(z$statut, "measured")
  expect_equal(z$valeur, 0)
  # Agrégats : courbes portées par l'intermédiaire.
  expect_equal(lire("200000001", "epci", "t0090")$valeur, 0.285)
  expect_equal(lire("29", "departement", "t0000")$valeur, 0.02)
  expect_equal(lire("53", "region", "t0090")$valeur, 0.145)

  # Commune absente des courbes (29002), cible absente (99999) et zonages :
  # les 73 clés not_available sans nombres, jeu {pin, population} fidèle.
  for (cible_type in list(c("29002", "commune"), c("99999", "commune"),
                          c("042", "aav"), c("29301", "uu"),
                          c("22001", "bv"))) {
    for (duree in c("t0000", "t0090", "t0360")) {
      x <- lire(cible_type[1], cible_type[2], duree)
      expect_identical(x$statut, "not_available")
      expect_true(is.na(x$valeur))
      expect_identical(
        sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2],
                                    list(duree = duree)),
        sort(c("raccordement_gtfs_national",
               "population_raccordement")))
    }
  }
  expect_identical(
    sources_cellule_mobilite_v2(res, "22001", "commune",
                                list(duree = "t0090")),
    sort(c("raccordement_gtfs_national", "population_raccordement")))

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 73L)
  expect_equal(recu$elements, 73L * length(jeu$ordre_cibles))
})

test_that("raccordement_courbe : colonne de courbe absente et codes fautifs refusés", {
  jeu <- jeu_mobilite_v2()
  vint <- vintages_mobilite_v2()
  incomplet <- agregats_raccordement_v2mob()
  incomplet[["share_t0090"]] <- NULL
  expect_error(
    ressource_raccordement_courbe(incomplet, jeu, vint),
    "share_t0090")
  agg <- agregats_raccordement_v2mob()
  doublon <- dplyr::bind_rows(agg, agg[agg$code == "22001", ])
  expect_error(
    ressource_raccordement_courbe(doublon, jeu, vint),
    "22001")
  hors <- agg
  hors$code[hors$code == "29083"] <- "99998"
  expect_error(
    ressource_raccordement_courbe(hors, jeu, vint),
    "99998")
})
