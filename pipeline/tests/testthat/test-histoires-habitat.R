# #1361 PR3 : la classification des Histoires habitat (« L'état énergétique
# du parc », issue #18) est supprimée avec le payload v1 — ses faits
# (part_passoires, part A+B+C dérivable, suppression n < 30) sont relus
# comme ratios de Composantes dans test-ressources-habitat-v2.R (« faits
# extraits de l'ancienne Histoire »). Ce fichier ne garde que l'assertion
# Démographie qui y partageait l'espace ; elle déménagera avec la migration
# du thème Démographie (#1359), elle n'est pas supprimée ici.

test_that("l'Histoire Démographie n'est pas touchée", {
  theme <- theme_demographie()
  p <- theme$compute_histoires(theme$construire_territoires(load_fixture()))
  expect_true(all(p$story_key == "trajectoire-demographique"))
  expect_true(all(!is.na(p$classification)))
})
