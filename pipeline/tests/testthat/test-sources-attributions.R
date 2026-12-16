# test-sources-attributions ------------------------------------------------------
# La table unique des attributions et pages publiques des sources v2 (#1514) :
# couverture du registre, des sources hors registre et de la référence, contrat
# de forme, corrections propriétaire et projection par `sources_depuis_vintages`.

test_that("sources_attributions couvre registre, hors registre et référence", {
  table <- sources_attributions()
  hors_registre <- c("ocsge_reseaux_routiers", "raccordement_gtfs_national",
                     "population_raccordement", "aedar_bretagne")
  expect_true(all(sources_registre()$id %in% table$source_id))
  expect_true(all(hors_registre %in% table$source_id))
  expect_true(all(ids_sources_reference_v2() %in% table$source_id))
  expect_identical(anyDuplicated(table$source_id), 0L)
  expect_identical(nrow(table),
                   nrow(sources_registre()) + length(hors_registre) + 2L)
})

test_that("chaque attribution et chaque URL respecte le contrat approuvé", {
  table <- sources_attributions()
  expect_true(all(!is.na(table$attribution) & nzchar(table$attribution)))
  expect_true(all(!is.na(table$url) & grepl("^https://", table$url)))
  expect_false(any(grepl("\u2014", table$attribution)))
  expect_true(all(!grepl("[\r\n]", table$attribution)))
  expect_true(all(!grepl("[\r\n]", table$url)))
})

test_that("les corrections propriétaire sont portées par la table unique", {
  attribution <- function(id) sources_attributions(id)$attribution
  url <- function(id) sources_attributions(id)$url
  for (id in c("serie_historique", "menages", "age_detail", "logements",
               "rp_chomage", "population_raccordement")) {
    expect_identical(attribution(id), "INSEE, RP", info = id)
  }
  expect_identical(attribution("bornes-recharges"), "Etalab")
  expect_identical(attribution("osm_reseaux"),
                   "© les contributeurs d’OpenStreetMap")
  expect_identical(attribution("dvf_2025_dep35"),
                   "DGFiP, DVF géolocalisées par Etalab")
  aedar <- "Lusk, d’après la BPE (INSEE), © les contributeurs d’OpenStreetMap"
  for (id in c("aedar_adresses", "aedar_aggregate_commune",
               "aedar_aggregate_epci", "aedar_aggregate_departement",
               "aedar_aggregate_region", "aedar_bretagne")) {
    expect_identical(attribution(id), aedar, info = id)
  }
  expect_identical(
    attribution("raccordement_gtfs_national"),
    "Lusk, d’après Korrigo (Bretagne Mobilité) et SNCF Voyageurs, © les contributeurs d’OpenStreetMap")
  expect_identical(url("cog_passage"),
                   "https://www.insee.fr/fr/information/7671867")
  expect_identical(url("population_raccordement"),
                   "https://www.insee.fr/fr/metadonnees/source/serie/s1321")
  expect_identical(url("bpe_b316"),
                   "https://www.insee.fr/fr/metadonnees/source/serie/s1161")
  expect_identical(url("communes_limites"),
                   "https://www.data.gouv.fr/datasets/admin-express")
  expect_identical(url("dpe_22"),
                   "https://data.ademe.fr/datasets/dpe03existant")
  expect_identical(url("ocsge_reseaux_routiers"),
                   "https://www.data.gouv.fr/datasets/ocs-ge")
})

test_that("sources_attributions refuse un id inconnu", {
  expect_error(sources_attributions("source_inconnue_1514"),
               "sans attribution approuvée", fixed = TRUE)
})

test_that("sources_depuis_vintages remplit attribution et url depuis la table", {
  vintages <- tibble::tibble(
    id = c("dpe_22", "ocsge_reseaux_routiers"),
    source = "Fixture",
    version = c("2026-11", "2023–2025"),
    licence = c("lov2", "lov2"),
    date_reference = c(NA_character_, "2023-01-01"),
    date_publication = c("2026-11-17", "2026-07-03")
  )
  res <- sources_depuis_vintages(c("dpe_22", "ocsge_reseaux_routiers"), vintages)
  attendu <- sources_attributions(c("dpe_22", "ocsge_reseaux_routiers"))
  expect_identical(res$attribution, attendu$attribution)
  expect_identical(res$url, attendu$url)
  expect_true(all(grepl("^https://", res$url)))
})

test_that("la table des 78 sources est figée (digest canonique)", {
  table <- sources_attributions()
  expect_identical(nrow(table), 78L)
  table <- table[order(table$source_id), , drop = FALSE]
  lignes <- paste(table$source_id, table$attribution, table$url, sep = "|")
  empreinte <- as.character(openssl::sha256(charToRaw(enc2utf8(
    paste(lignes, collapse = "\n")
  ))))
  expect_identical(
    empreinte,
    "b827208635880e043ab69d1c4269aa261b3ca09c5703efc82616e3daf62a6204"
  )
})
