# Ressources DPE en Forme commune (#1361 PR1, ADR-0053 ; scindées par
# agrégat en issue #1424 S7 P2) : les définitions DPE (ressources_dpe.R) sur
# le fixture commité (helper-fixture-logement.R), sans base — part_passoires
# et distribution_dpe, numérateur ET dénominateur vérifiés séparément, plus
# le Statut de Cellule de chaque cellule. Les épingles parquet/descripteur
# transverses vivent dans test-ressources-logement-stock-v2.R.

test_that("part_passoires : numérateur F+G, dénominateur dpe_n, suppression < 30", {
  fx <- fixture_ressources_logement()
  res <- ressource_part_passoires(fx$agregats_dpe, fx$jeu, fx$vintages_dpe)

  expect_named(res$cellules,
               c("cible", "type", "numerateur", "denominateur", "statut", "jeu"))
  expect_length(res$descripteur$axes, 0L)
  expect_true(res$descripteur$composable)

  a1 <- cellule_logement_v2(res, "22001")
  expect_equal(a1$numerateur, 2)
  expect_equal(a1$denominateur, 33)
  expect_equal(a1$statut, "measured")
  b <- cellule_logement_v2(res, "29001")
  expect_equal(b$numerateur, 12)
  expect_equal(b$denominateur, 33)
  region <- cellule_logement_v2(res, "53")
  expect_equal(region$numerateur, 52)
  expect_equal(region$denominateur, 239)

  # Commune D : dpe_n = 6 < 30 -> suppressed, aucun nombre publié.
  d <- cellule_logement_v2(res, "22002")
  expect_equal(d$statut, "suppressed")
  expect_true(is.na(d$numerateur))
  expect_true(is.na(d$denominateur))

  ronde_logement_v2(res, fx$jeu)
})

test_that("distribution_dpe : composantes par niveau A-G, même suppression", {
  fx <- fixture_ressources_logement()
  res <- ressource_distribution_dpe(fx$agregats_dpe, fx$jeu, fx$vintages_dpe)

  expect_identical(res$descripteur$axes,
                   list(list(name = "classe_dpe",
                             keys = c("A", "B", "C", "D", "E", "F", "G"))))
  # A1 : E=30, B/F/G=1, A/C/D=0 — sur le dénominateur total 33, répété.
  attendu <- c(A = 0, B = 1, C = 0, D = 0, E = 30, F = 1, G = 1)
  for (cle in names(attendu)) {
    cell <- cellule_logement_v2(res, "22001", "classe_dpe", cle)
    expect_equal(cell$numerateur, attendu[[cle]], info = cle)
    expect_equal(cell$denominateur, 33, info = cle)
    expect_equal(cell$statut, "measured", info = cle)
  }
  # Région : F=36, G=16 sur 239.
  expect_equal(cellule_logement_v2(res, "53", "classe_dpe", "F")$numerateur, 36)
  expect_equal(cellule_logement_v2(res, "53", "classe_dpe", "G")$numerateur, 16)
  expect_equal(cellule_logement_v2(res, "53", "classe_dpe", "F")$denominateur, 239)

  # Commune D (n=6) : les sept niveaux suppressed, sans nombres.
  d <- res$cellules[res$cellules$cible == "22002", ]
  expect_equal(nrow(d), 7L)
  expect_true(all(d$statut == "suppressed"))
  expect_true(all(is.na(d$numerateur)))
  expect_true(all(is.na(d$denominateur)))

  # part_abc est dérivable des composantes (extraction #1374, §3 de la
  # note) : A+B+C numérateur sur le dénominateur commun.
  abc <- function(cible) {
    bloc <- res$cellules[res$cellules$cible == cible &
                           res$cellules$classe_dpe %in% c("A", "B", "C"), ]
    sum(bloc$numerateur) / bloc$denominateur[1]
  }
  expect_equal(abc("22001"), 1 / 33)
  expect_equal(abc("22003"), 98 / 100)

  recu <- ronde_logement_v2(res, fx$jeu)
  expect_equal(recu$lignes, 7L)
})

test_that("faits extraits de l'ancienne Histoire : part_passoires et part_abc dérivables (#1374, #1361 PR3)", {
  fx <- fixture_ressources_logement()
  pp <- ressource_part_passoires(fx$agregats_dpe, fx$jeu, fx$vintages_dpe)
  dist <- ressource_distribution_dpe(fx$agregats_dpe, fx$jeu, fx$vintages_dpe)

  ratio_pp <- function(code) {
    cell <- cellule_logement_v2(pp, code)
    cell$numerateur / cell$denominateur
  }
  abc <- function(code) {
    bloc <- dist$cellules[dist$cellules$cible == code &
                          dist$cellules$classe_dpe %in% c("A", "B", "C"), ]
    sum(bloc$numerateur) / bloc$denominateur[1]
  }

  # Anciennes « parts de justification » de test-histoires-habitat.R, relues
  # comme ratios de Composantes (la classification des quatre lectures est
  # supprimée avec le payload — elle n'a pas d'équivalent ressource).
  expect_equal(ratio_pp("22003"), 2 / 100);  expect_equal(abc("22003"), 98 / 100)
  expect_equal(ratio_pp("22004"), 30 / 35);  expect_equal(abc("22004"), 3 / 35)
  expect_equal(ratio_pp("29001"), 12 / 33);  expect_equal(abc("29001"), 21 / 33)
  expect_equal(ratio_pp("22001"), 2 / 33);   expect_equal(abc("22001"), 1 / 33)
  expect_equal(ratio_pp("29002"), 1 / 32);   expect_equal(abc("29002"), 3 / 32)
  expect_equal(ratio_pp("200000001"), 39 / 174); expect_equal(abc("200000001"), 103 / 174)
  expect_equal(ratio_pp("200000002"), 13 / 65);  expect_equal(abc("200000002"), 24 / 65)
  expect_equal(ratio_pp("22"), 39 / 174);    expect_equal(abc("22"), 103 / 174)
  expect_equal(ratio_pp("29"), 13 / 65);     expect_equal(abc("29"), 24 / 65)
  expect_equal(ratio_pp("53"), 52 / 239);    expect_equal(abc("53"), 127 / 239)

  # Dédoublonnage DPE du fixture : C (29002) ne compte que le logement le
  # plus récent — aucun poids F, part_passoires 1/32 (ci-dessus).
  expect_equal(cellule_logement_v2(dist, "29002", "classe_dpe", "F")$numerateur, 0)
  # Distribution d'EPCI-Y : C = 20/65, D = 28/65, A = 2/65.
  expect_equal(cellule_logement_v2(dist, "200000002", "classe_dpe", "C")$numerateur, 20)
  expect_equal(cellule_logement_v2(dist, "200000002", "classe_dpe", "D")$numerateur, 28)
  expect_equal(cellule_logement_v2(dist, "200000002", "classe_dpe", "A")$numerateur, 2)
  expect_equal(cellule_logement_v2(dist, "200000002", "classe_dpe", "C")$denominateur, 65)
  # 22002 reste suppressed partout (le `n_dpe = 6` publié de v1 n'a pas
  # d'équivalent v2 : le dénominateur supprimé n'est jamais publié, #1356 Q2).
  expect_equal(cellule_logement_v2(pp, "22002")$statut, "suppressed")
  expect_true(all(dist$cellules$statut[dist$cellules$cible == "22002"] ==
                    "suppressed"))
})

test_that("agregats_dpe : poids bruts DPE, aucune part publiée (#1361 PR3, #1424 S7 P2)", {
  fx <- fixture_ressources_logement()
  agg <- fx$agregats_dpe

  # L'intermédiaire ne porte plus les parts v1 (`part_fg`, `dpe_share_*`) :
  # seuls les poids bruts voyagent, la part se dérive côté app des
  # Composantes. La suppression ne vit plus que dans le Statut de Cellule
  # des builders.
  expect_false(any(c("part_fg", paste0("dpe_share_",
                                       c("A", "B", "C", "D", "E", "F", "G"))) %in%
                     names(agg)))

  poids <- paste0("dpe_poids_", c("A", "B", "C", "D", "E", "F", "G"))
  expect_true(all(poids %in% names(agg)))
  expect_equal(rowSums(agg[, poids]), agg$dpe_n)
  expect_equal(agg$dpe_poids_F + agg$dpe_poids_G, agg$dpe_fg_n)
  fg <- function(code) agg$dpe_fg_n[agg$code == code]
  expect_equal(fg("22001"), 2)
  expect_equal(fg("29001"), 12)
  expect_equal(fg("53"), 52)
})
