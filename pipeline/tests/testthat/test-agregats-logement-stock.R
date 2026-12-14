# agregats_logement_stock / prix_dvf / dpe — sources, vintages, blocs --------
# Issue #1424 S7 P2 : l'ancien producteur habitat est scindé en trois
# agrégats. Ce fichier épingle (a) les sous-ensembles de sources déclarés par
# chaque entrée du registre (l'union égale les 26 ids de l'ancien bundle),
# (b) la forme des tables de vintages directes (stock, prix) — le repli DPE
# réel vit dans test-vintages-dpe.R — et (c) l'égalité octet-pour-octet de
# chaque sous-agrégat avec le bloc de colonnes correspondant de la table
# large historique, reconstruite ici par la jointure manuelle des trois
# blocs conservés (la forme transitoire contre construire_territoires_habitat
# a été supprimée avec lui, preuve faite avant suppression).

test_that("les trois entrées logement/prix/dpe déclarent les fragments, union = ancien bundle", {
  agregats <- registre_agregats()
  m_stock <- sources_pour(agregats[["logement_stock"]]$sources)
  m_prix <- sources_pour(agregats[["prix_dvf"]]$sources)
  m_dpe <- sources_pour(agregats[["dpe"]]$sources)

  expect_identical(agregats[["logement_stock"]]$sources,
                   c("epci", "logements"))
  expect_identical(agregats[["prix_dvf"]]$sources,
                   as.character(MANIFEST_DVF$id))
  expect_identical(agregats[["dpe"]]$sources,
                   as.character(MANIFEST_DPE$id))
  # L'union égale les 26 ids de l'ancien bundle habitat, sans doublon.
  ids_union <- c(agregats[["logement_stock"]]$sources,
                 agregats[["prix_dvf"]]$sources,
                 agregats[["dpe"]]$sources)
  expect_length(ids_union, 26L)
  expect_setequal(ids_union, c("epci", "logements", MANIFEST_DVF$id,
                               MANIFEST_DPE$id))
  expect_identical(anyDuplicated(ids_union), 0L)

  # la source epci réutilise l'id et l'URL du fragment EPCI partagé (le cache
  # idempotent évite le re-téléchargement)
  ligne_epci <- m_stock[m_stock$id == "epci", ]
  ref_epci <- sources_pour(agregats[["population"]]$sources)
  ref_epci <- ref_epci[ref_epci$id == "epci", ]
  expect_equal(ligne_epci$url, ref_epci$url)
  expect_equal(ligne_epci$fichier, ref_epci$fichier)
  # les types et modes des sources sont portés (fichier/api, cron/manuel)
  expect_true(all(m_stock$type[m_stock$id == "epci"] == "fichier"))
  expect_true(all(m_prix$type == "fichier"))
  expect_true(all(m_dpe$type == "api"))
  expect_true(all(m_prix$mode == "manuel"))
  expect_true(all(m_dpe$mode == "manuel"))
  expect_equal(m_stock$mode[m_stock$id == "logements"], "cron")
})

test_that("vintages directes du stock et du prix : une ligne par source déclarée", {
  v_stock <- vintages_depuis_manifest(sources_pour(
    registre_agregats()[["logement_stock"]]$sources))
  expect_named(v_stock, c("id", "source", "version", "licence",
                          "date_reference", "date_publication"))
  expect_setequal(v_stock$id, c("epci", "logements"))
  # RP : millésime annuel 2023
  expect_equal(v_stock$date_reference[v_stock$id == "logements"], "2023-01-01")
  expect_equal(v_stock$date_publication[v_stock$id == "logements"], "2026-06-30")
  expect_equal(v_stock$version[v_stock$id == "logements"], "2023")

  v_prix <- vintages_depuis_manifest(sources_pour(
    registre_agregats()[["prix_dvf"]]$sources))
  expect_length(v_prix$id, 20L)
  expect_setequal(v_prix$id, MANIFEST_DVF$id)
  # le millésime de la fenêtre DVF porte ses deux dates (référence + livraison)
  expect_equal(v_prix$date_reference[v_prix$id == "dvf_2025_dep22"], "2025-12-31")
  expect_equal(v_prix$date_publication[v_prix$id == "dvf_2025_dep22"], "2026-05-18")
  expect_equal(v_prix$version[v_prix$id == "dvf_2021_dep56"], "2021")
})

# Issue #1424 S7 P2 : chaque sous-agrégat vaut le sous-ensemble de colonnes
# correspondant de la table large historique, à l'identique, sur le fixture
# commité. La table large est reconstruite par la jointure manuelle des trois
# blocs conservés — exactement la composition de l'ancien
# construire_territoires_habitat (stock joint sur le squelette, puis blocs
# DVF et DPE joints par code).
test_that("les trois sous-agrégats égalent les blocs de colonnes de la table large historique (identical)", {
  fx <- load_fixture_logement()
  squelette <- squelette_canonique_depuis_communes_test(
    fx$communes, fx$communes$logements)
  large <- agreger_territoires_logement_stock(fx$communes, squelette) %>%
    dplyr::left_join(
      agreger_dvf_par_territoire(fx$transactions, fx$communes), by = "code") %>%
    dplyr::left_join(
      agreger_dpe_par_territoire(fx$dpe, fx$communes), by = "code")
  cols_squelette <- names(squelette)

  stock <- construire_agregats_logement_stock(fx$communes, squelette)
  expect_identical(
    stock,
    large[, c(cols_squelette, COLONNES_LOGEMENT_STOCK), drop = FALSE])

  prix <- construire_agregats_prix_dvf(fx$transactions, squelette)
  colonnes_prix <- setdiff(names(large), c(cols_squelette,
                                           COLONNES_LOGEMENT_STOCK,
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
