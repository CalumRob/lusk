# La part de passoires thermiques et la distribution A–G (DPE, issue #17) :
# des parts PONDÉRÉES par le poids d'équivalent-logement (immeubles), avec la
# suppression n < 30 (n = la somme des poids) et la colonne `n` publiée.

test_that("part_passoires : la part F/G pondérée, n = somme des poids", {
  p <- payload_habitat()
  v <- valeur_payload(p, "29001", "part_passoires")
  # B : IMM-B1 (20 C) + IMM-B2 (10 - 1 = 9 F) + FLAT-B1 (1 A) + 3 maisons
  # (G, G, F) = 33 équivalents ; F/G = 9 + 1 + 1 + 1 = 12
  expect_equal(v$value, 12 / 33)
  expect_equal(v$n, 33)
})

test_that("part_passoires : l'immeuble pondéré compte pour son poids (poids > 1)", {
  p <- payload_habitat()
  # A1 : IMM-A1 porte 30 équivalents à lui seul (une seule ligne) — si le poids
  # était ignoré, la part F/G serait de 2/3 au lieu de 2/33
  v <- valeur_payload(p, "22001", "part_passoires")
  expect_equal(v$value, 2 / 33)
  expect_equal(v$n, 33)
})

test_that("part_passoires : la suppression n < 30 — commune D toute supprimée, n publié", {
  p <- payload_habitat()
  v <- valeur_payload(p, "22002", "part_passoires")
  # D n'a que 6 équivalents (< 30) : valeur NA, n publié
  expect_true(is.na(v$value))
  expect_equal(unique(v$n), 6)
})

test_that("distribution_dpe : les parts A–G, la donnée du graphique", {
  p <- payload_habitat()
  v <- valeur_payload(p, "22001", "distribution_dpe")

  expect_equal(nrow(v), 7)
  expect_setequal(v$detail, c("A", "B", "C", "D", "E", "F", "G"))
  expect_equal(unique(v$unit), "%")
  # A1 : E = 30/33, B/F/G = 1/33 chacune, A/C/D = 0
  expect_equal(v$value[v$detail == "E"], 30 / 33)
  expect_equal(v$value[v$detail == "B"], 1 / 33)
  expect_equal(v$value[v$detail == "F"], 1 / 33)
  expect_equal(v$value[v$detail == "G"], 1 / 33)
  expect_equal(v$value[v$detail == "A"], 0)
  expect_equal(unique(v$n), 33) # le n est répété sur les 7 lignes
})

test_that("distribution_dpe : les agrégats et la région", {
  p <- payload_habitat()
  # EPCI-Y (B + C) : C = 20/65, D = 28/65, F = 10/65, G = 3/65, A = 2/65
  v <- valeur_payload(p, "200000002", "distribution_dpe")
  expect_equal(v$value[v$detail == "C"], 20 / 65)
  expect_equal(v$value[v$detail == "D"], 28 / 65)
  expect_equal(v$value[v$detail == "A"], 2 / 65)
  expect_equal(unique(v$n), 65)
  # la région : 239 équivalents (A1 + D + B + C + E + F), F = 36/239, G = 16/239
  vr <- valeur_payload(p, "53", "distribution_dpe")
  expect_equal(unique(vr$n), 239)
  expect_equal(vr$value[vr$detail == "F"], 36 / 239)
  expect_equal(vr$value[vr$detail == "G"], 16 / 239)
})

test_that("distribution_dpe : la suppression suit part_passoires (n < 30)", {
  p <- payload_habitat()
  v <- valeur_payload(p, "22002", "distribution_dpe")
  expect_true(all(is.na(v$value)))
  expect_equal(unique(v$n), 6)
})

test_that("agreger_dpe_par_territoire publie dpe_fg_n (Σ poids F+G, #1356 PR2)", {
  donnees <- load_fixture_habitat()
  agg <- agreger_dpe_par_territoire(donnees$dpe, donnees$communes)
  expect_true("dpe_fg_n" %in% names(agg))
  fg <- function(code) agg$dpe_fg_n[agg$code == code]
  # mêmes comptes que les tests part_passoires ci-dessus : poids F+G bruts,
  # indépendamment de la suppression de la part (n < 30 laisse la part NA).
  expect_equal(fg("22001"), 2)
  expect_equal(fg("29001"), 12)
  expect_equal(fg("53"), 52) # région : F = 36 + G = 16
  mesure <- agg[!is.na(agg$part_fg), ]
  expect_equal(mesure$part_fg, mesure$dpe_fg_n / mesure$dpe_n)
})

test_that("agreger_dpe_par_territoire publie les poids bruts par niveau (dpe_poids_*, #1361 PR1)", {
  donnees <- load_fixture_habitat()
  agg <- agreger_dpe_par_territoire(donnees$dpe, donnees$communes)
  poids <- paste0("dpe_poids_", c("A", "B", "C", "D", "E", "F", "G"))
  expect_true(all(poids %in% names(agg)))
  # Σ des sept niveaux = dpe_n, partout (poids bruts : la suppression ne
  # touche que les parts, jamais les poids).
  expect_equal(rowSums(agg[, poids]), agg$dpe_n)
  # F + G = dpe_fg_n (le numérateur composable de part_passoires).
  expect_equal(agg$dpe_poids_F + agg$dpe_poids_G, agg$dpe_fg_n)
  # Comptes du fixture : A1 (E=30, B/F/G=1), région (F=36, G=16, n=239).
  a1 <- agg[agg$code == "22001", ]
  expect_equal(as.numeric(a1[poids]), c(0, 1, 0, 0, 30, 1, 1))
  expect_equal(a1$dpe_n, 33)
  region <- agg[agg$code == "53", ]
  expect_equal(region$dpe_poids_F, 36)
  expect_equal(region$dpe_poids_G, 16)
  expect_equal(region$dpe_n, 239)
  # Les parts mesurées somment toujours à 1 (comportement v1 inchangé).
  mesure <- agg[!is.na(agg$part_fg), ]
  expect_equal(
    rowSums(mesure[, paste0("dpe_share_", c("A", "B", "C", "D", "E", "F", "G"))]),
    rep(1, nrow(mesure)))
})

test_that("distribution_dpe : le dédoublonnage du fixture change la distribution", {
  p <- payload_habitat()
  # C : M-C1 (F, 2023) et M-C2 (B, 2025) partagent le même logement (RNB-C1) —
  # le nettoyage (nettoyer_dpe, #16) garde le plus récent : seul M-C2 compte.
  # Si le F de 2023 était compté, la part F/G de C serait de 2/32 au lieu de 1/32.
  v <- valeur_payload(p, "29002", "part_passoires")
  expect_equal(v$value, 1 / 32)
  expect_equal(v$n, 32)
  # et aucun poids F sur C
  expect_equal(valeur_payload(p, "29002", "distribution_dpe")$value[
    valeur_payload(p, "29002", "distribution_dpe")$detail == "F"], 0)
})
