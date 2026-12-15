# test-verrou-mobilite-sujets ----------------------------------------------------
# Seams des verrous par sujet de la mobilité (#1363 PR3, revue #1480) sur des
# agrégats synthétiques à la forme réelle (1 268 territoires : 1 202 communes,
# 61 EPCI, 4 départements, 1 région) : tolérance RELATIVE de l'identité des
# comptes voitures (comptes INSEE pondérés fractionnaires), refus des
# longueurs NA dans reseaux et offre_cyclable, et ancres Q-M9 recalculées de
# stationnement (RP 2023).

grille_mobilite_test <- function() {
  speciaux <- c("35238", "29083", "22241", "29084")
  communes <- c(speciaux, setdiff(sprintf("%05d", 10000:11197), speciaux))
  tibble::tibble(
    code = as.character(c(
      communes,
      sprintf("2000000%02d", 1:61),
      c("22", "29", "35", "56"),
      "53")),
    type = c(rep("commune", length(communes)), rep("epci", 61L),
             rep("departement", 4L), "region"))
}

ligne_grille <- function(g, code, type) {
  which(g$code == code & g$type == type)
}

test_that("voitures_menage : identité des comptes à tolérance relative, ancres retenues", {
  g <- grille_mobilite_test()
  agg <- g
  agg$menages_total <- 100
  agg$menages_sans_voiture <- 10
  agg$menages_une_voiture <- 50
  agg$menages_deux_plus <- 40

  # région : comptes pondérés fractionnaires, écart de publication 2,9e-4
  # absolus (mesuré sur les vrais agrégats) = 1,8e-10 relatif
  i_reg <- ligne_grille(g, "53", "region")
  total_reg <- 1630105.83
  sans_reg <- round(total_reg * 0.118268, 2)
  une_reg <- round(total_reg * 0.479502, 2)
  agg$menages_total[i_reg] <- total_reg
  agg$menages_sans_voiture[i_reg] <- sans_reg
  agg$menages_une_voiture[i_reg] <- une_reg
  agg$menages_deux_plus[i_reg] <- total_reg - sans_reg - une_reg - 2.9e-4

  i_ren <- ligne_grille(g, "35238", "commune")
  total_ren <- 230890
  sans_ren <- round(total_ren * 0.319333, 3)
  agg$menages_total[i_ren] <- total_ren
  agg$menages_sans_voiture[i_ren] <- sans_ren
  agg$menages_une_voiture[i_ren] <- round(total_ren * 0.4, 3)
  agg$menages_deux_plus[i_ren] <-
    total_ren - sans_ren - agg$menages_une_voiture[i_ren]

  i_sein <- ligne_grille(g, "29083", "commune")
  total_sein <- 500
  sans_sein <- round(total_sein * 0.603082, 3)
  agg$menages_total[i_sein] <- total_sein
  agg$menages_sans_voiture[i_sein] <- sans_sein
  agg$menages_une_voiture[i_sein] <- 100
  agg$menages_deux_plus[i_sein] <- total_sein - sans_sein - 100

  # cas réel mesuré (commune 22129, 42,57 ménages) : écart RELATIF 2,35e-7
  # (arrondi INSEE à 5 décimales accumulé) — passe la tolérance 1e-6
  i_petite <- ligne_grille(g, "10000", "commune")
  total_petite <- 42.57
  agg$menages_total[i_petite] <- total_petite
  agg$menages_sans_voiture[i_petite] <- 10
  agg$menages_une_voiture[i_petite] <- 20
  agg$menages_deux_plus[i_petite] <-
    total_petite - 30 - 2.35e-7 * total_petite

  expect_invisible(verifier_voitures_menage_reel(agg))

  # un écart relatif de 1e-5 (au-delà de la tolérance 1e-6) casse bruyamment
  casse <- agg
  i_autre <- ligne_grille(g, "10001", "commune")
  casse$menages_total[i_autre] <- 100
  casse$menages_sans_voiture[i_autre] <- 10
  casse$menages_une_voiture[i_autre] <- 20
  casse$menages_deux_plus[i_autre] <- 70 - 1e-5 * 100
  expect_error(verifier_voitures_menage_reel(casse),
               "ne somment pas au total des ménages")
})

test_that("reseaux : longueurs NA refusées et compte de complétude 3 × 1 268", {
  g <- grille_mobilite_test()
  agg <- g
  agg$population <- 1000
  agg$longueur_t <- 10
  agg$longueur_b <- 5
  agg$longueur_c <- 20
  i_reg <- ligne_grille(g, "53", "region")
  agg$population[i_reg] <- 100000
  agg$longueur_t[i_reg] <- 46851.523
  agg$longueur_b[i_reg] <- 4913.233
  agg$longueur_c[i_reg] <- 93739.119
  i_sein <- ligne_grille(g, "29083", "commune")
  agg$longueur_b[i_sein] <- 0

  expect_invisible(verifier_reseaux_reel(agg))

  casse <- agg
  casse$longueur_c[which(g$type == "commune")[1]] <- NA_real_
  expect_error(verifier_reseaux_reel(casse),
               "longueur de réseau absente ou négative")
})

test_that("offre_cyclable : longueurs NA refusées, identité et ancres retenues", {
  g <- grille_mobilite_test()
  agg <- g
  agg$population <- 1000
  agg$protege_longueur <- 4
  agg$partage_longueur <- 6
  agg$total_longueur <- 10
  i_reg <- ligne_grille(g, "53", "region")
  agg$protege_longueur[i_reg] <- 3290.494
  agg$partage_longueur[i_reg] <- 1622.739
  agg$total_longueur[i_reg] <- 4913.233
  i_ren <- ligne_grille(g, "35238", "commune")
  agg$protege_longueur[i_ren] <- 263.108
  agg$partage_longueur[i_ren] <- 0
  agg$total_longueur[i_ren] <- 263.108
  i_mol <- ligne_grille(g, "29084", "commune")
  agg$protege_longueur[i_mol] <- 0
  agg$partage_longueur[i_mol] <- 7.239
  agg$total_longueur[i_mol] <- 7.239
  # 437 communes à total zéro : Plumieux et l'île de Sein + 435 autres
  deja_zero <- c(ligne_grille(g, "22241", "commune"),
                 ligne_grille(g, "29083", "commune"))
  autres <- which(g$type == "commune" &
                    !g$code %in% c("35238", "29084", "22241", "29083"))
  zero_idx <- c(deja_zero, utils::head(autres, 435L))
  agg$protege_longueur[zero_idx] <- 0
  agg$partage_longueur[zero_idx] <- 0
  agg$total_longueur[zero_idx] <- 0

  expect_invisible(verifier_offre_cyclable_reel(agg))

  casse <- agg
  casse$protege_longueur[which(g$type == "commune")[1]] <- NA_real_
  expect_error(verifier_offre_cyclable_reel(casse),
               "longueur cyclable absente ou négative")
})

test_that("stationnement : ancres Q-M9 recalculées sur la population RP 2023", {
  g <- grille_mobilite_test()
  agg <- g
  agg$places_velo <- 1
  agg$places_voiture <- 2
  agg$population <- 100
  agg$annee <- ifelse(g$type == "commune", "2025", NA_character_)
  i_reg <- ligne_grille(g, "53", "region")
  agg$places_velo[i_reg] <- 63319
  agg$population[i_reg] <- 3449370
  i_ren <- ligne_grille(g, "35238", "commune")
  agg$places_velo[i_ren] <- 16587
  agg$population[i_ren] <- 230890
  brut <- data.frame(x = seq_len(4808L))

  expect_invisible(verifier_stationnement_reel(agg, brut))

  # une ancre v1 (ancien dénominateur hub) ne passe plus
  casse <- agg
  casse$places_velo[i_reg] <- 63319 * 18.4989 / 18.3567
  expect_error(verifier_stationnement_reel(casse, brut),
               "stationnement vélo de la région")
})
