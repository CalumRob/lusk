# theme_habitat / manifeste / table des indicateurs / vintages -----------------
# Le producteur Habitat (issue #17) : tout ce que la machinerie partagée doit
# savoir pour faire tourner Habitat sans jamais nommer le thème (pièces du
# graphe déclarées par le registre des agrégats depuis #1424 S6).

test_that("Sources Habitat du registre : les trois fragments + la base des EPCI partagée", {
  m <- sources_pour(registre_agregats()[["habitat"]]$sources)

  # le registre lie les trois fragments (#14/#15/#16) et la
  # source « epci » partagée (le référentiel commune -> EPCI -> département)
  expect_setequal(m$id, c("epci", "logements", MANIFEST_DVF$id,
                          MANIFEST_DPE$id))
  # une ligne par source, jamais de doublon
  expect_equal(nrow(m), length(unique(m$id)))
  # la source epci réutilise l'id et l'URL du fragment EPCI partagé (le cache
  # idempotent évite le re-téléchargement)
  ligne_epci <- m[m$id == "epci", ]
  ref_epci <- sources_pour(registre_agregats()[["population"]]$sources)[sources_pour(registre_agregats()[["population"]]$sources)$id == "epci", ]
  expect_equal(ligne_epci$url, ref_epci$url)
  expect_equal(ligne_epci$fichier, ref_epci$fichier)
  # les types et modes des sources sont portés (fichier/api, cron/manuel)
  expect_true(all(m$type[m$id == "epci"] == "fichier"))
  expect_true(all(m$type[grepl("^dvf_", m$id)] == "fichier"))
  expect_true(all(m$type[grepl("^dpe_", m$id)] == "api"))
  expect_true(all(m$mode[grepl("^dvf_|^dpe_", m$id)] == "manuel"))
  expect_equal(m$mode[m$id == "logements"], "cron")
})

# #1361 PR3 : l'ancienne table INDICATEURS_HABITAT (clés, multiplicités,
# source de référence unique) est supprimée avec le payload v1. Ses faits
# vivent désormais dans le registre des ressources (ressources_registre.R) et les descripteurs
# v2 (sources par cellule, axes) — assertés dans
# test-ressources-habitat-v2.R ; les multiplicités y sont relues comme
# nombres de lignes par cible sur la grille dense.

test_that("vintages_habitat : une ligne par source, dates de référence DVF", {
  v <- vintages_habitat()
  expect_equal(nrow(v), nrow(sources_pour(registre_agregats()[["habitat"]]$sources)))
  expect_named(v, c("id", "source", "version", "licence",
                    "date_reference", "date_publication"))
  expect_true(all(v$licence == "lov2"))
  # le millésime de la fenêtre DVF porte ses deux dates (référence + livraison)
  expect_equal(v$date_reference[v$id == "dvf_2025_dep22"], "2025-12-31")
  expect_equal(v$date_publication[v$id == "dvf_2025_dep22"], "2026-05-18")
  expect_equal(v$version[v$id == "dvf_2021_dep56"], "2021")
  # RP : millésime annuel 2023
  expect_equal(v$date_reference[v$id == "logements"], "2023-01-01")
  expect_equal(v$date_publication[v$id == "logements"], "2026-06-30")
})

test_that("vintages_habitat : les DPE (base roulante) portent l'horloge du run sans pull (#408)", {
  v <- vintages_habitat()
  # base roulante : version = date du pull (écrite sur le cache au pull). Sans
  # pull (le cas des tests), l'horloge de publication est celle du RUN — la
  # règle des deux horloges (#408) interdit une ligne sans AUCUNE date ; la
  # référence reste NA, la sémantique roulante d'ADR-0009 intacte.
  for (id in MANIFEST_DPE$id) {
    # Issue #1114 : la version suit le format dérivé YYYY-MM ; l'horloge complète
    # reste dans date_publication (jamais un jour dans `version`).
    expect_equal(v$version[v$id == id], lire_lock()[[id]]$vintage, info = id)
    expect_equal(v$date_publication[v$id == id], lire_lock()[[id]]$acquired_at, info = id)
  }
})

# Issue #1424 S7 P2 : chaque sous-agrégat vaut le sous-ensemble de colonnes
# correspondant de la table large historique, à l'identique, sur le fixture
# commité. Écrit AVANT la suppression de construire_territoires_habitat —
# la preuve est ensuite reportée sur la jointure manuelle des trois blocs
# conservés (agreger_territoires_* / agreger_dvf_par_territoire /
# agreger_dpe_par_territoire), dans le même fichier.
colonnes_squelette_test <- function(squelette) names(squelette)

test_that("P2 : les trois sous-agrégats égalent les blocs de colonnes de la table large historique (identical)", {
  fx <- load_fixture_habitat()
  squelette <- squelette_canonique_depuis_communes_test(
    fx$communes, fx$communes$logements)
  large <- construire_territoires_habitat(fx, squelette = squelette)
  cols_squelette <- colonnes_squelette_test(squelette)

  stock <- construire_agregats_logement_stock(fx$communes, squelette)
  expect_identical(
    stock,
    large[, c(cols_squelette, COLONNES_HABITAT_RP), drop = FALSE])

  prix <- construire_agregats_prix_dvf(fx$transactions, squelette)
  colonnes_prix <- setdiff(names(large), c(cols_squelette,
                                           COLONNES_HABITAT_RP,
                                           grep("^dpe_", names(large),
                                                value = TRUE)))
  expect_identical(
    prix,
    large[, c(cols_squelette, colonnes_prix), drop = FALSE])

  dpe <- construire_agregats_dpe(fx$dpe, squelette)
  colonnes_dpe <- grep("^dpe_", names(large), value = TRUE)
  expect_identical(
    dpe,
    large[, c(cols_squelette, colonnes_dpe), drop = FALSE])
})
