test_that("a dual scalar/owned-series indicator splits under two publication identities", {
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  projections <- artefacts_fixture_all_projections()
  projections$scalar$prix_m2 <- artefacts_fixture_scalar_indicator(
    "prix_m2", "series_source", seq_len(nrow(artefacts_fixture_territories())))
  serie <- projections$owned_series$prix_m2
  serie$dataset_id <- "dvf_prix_m2"
  serie$descriptor$dataset_id <- "dvf_prix_m2"
  serie$facts$dataset_id <- "dvf_prix_m2"
  projections$owned_series$prix_m2 <- serie

  builds <- splitter_sortie(tempfile("sortie-dual-"), root = root,
    projections = projections, reference = artefacts_fixture_reference(),
    digests = artefacts_fixture_all_digests())

  expect_identical(anyDuplicated(builds$ressource), 0L)
  expect_setequal(builds$ressource, c("densite", "offre_tc", "distribution_dpe",
    "prix_m2", "dvf_prix_m2", "acv", "aedar"))
  attendu <- builds[builds$ressource == "dvf_prix_m2", , drop = FALSE]
  expect_identical(attendu$forme, "owned_series")
  artefact <- lire_artefact_ressource("dvf_prix_m2", attendu$version, root = root)
  expect_identical(artefact$contenu$descriptor$indicator_id, "prix_m2")
  expect_identical(artefact$contenu$descriptor$dataset_id, "dvf_prix_m2")
  expect_identical(names(extraire_declaration_ressource(artefact$contenu$descriptor)),
    "prix_m2")

  scalaire <- builds[builds$ressource == "prix_m2" & builds$forme == "scalar", , drop = FALSE]
  artefact_scalaire <- lire_artefact_ressource("prix_m2", scalaire$version, root = root)
  expect_identical(extraire_declaration_ressource(artefact_scalaire$contenu$descriptor), list())
})

test_that("owned-series identity comes from the descriptor, never an indicator prefix", {
  projection <- list(descriptor = list(dataset_id = "transactions_median",
    indicator_id = "price_indicator"))
  expect_identical(identites_publication_ressource(
    REGISTRE_FORMES_RESSOURCE$owned_series, projection, "price_indicator"),
    list(publication = "transactions_median", decouverte = "price_indicator"))
})

test_that("dataset re-addressing leaves every artefact grain and version byte-identical", {
  root_legacy <- artefacts_fixture_root()
  root <- artefacts_fixture_root()
  on.exit(unlink(c(root_legacy, root), recursive = TRUE), add = TRUE)
  projections <- artefacts_fixture_all_projections()
  projections$scalar$prix_m2 <- artefacts_fixture_scalar_indicator(
    "prix_m2", "series_source", seq_len(nrow(artefacts_fixture_territories())))
  serie <- projections$owned_series$prix_m2
  serie$dataset_id <- "dvf_prix_m2"
  serie$descriptor$dataset_id <- "dvf_prix_m2"
  serie$facts$dataset_id <- "dvf_prix_m2"
  projections$owned_series$prix_m2 <- serie
  arguments <- list(sortie = tempfile("sortie-byte-"), projections = projections,
    reference = artefacts_fixture_reference(), digests = artefacts_fixture_all_digests())

  legacy <- with_mocked_bindings(
    code = do.call(splitter_sortie, c(arguments, list(root = root_legacy))),
    identites_publication_ressource = function(handler, projection, ressource)
      list(publication = ressource, decouverte = ressource), .package = "lusk")
  courant <- do.call(splitter_sortie, c(arguments, list(root = root)))

  autres <- setdiff(legacy$ressource, "prix_m2")
  for (id in autres) {
    ancienne <- legacy[legacy$ressource == id, , drop = FALSE]
    nouvelle <- courant[courant$ressource == id, , drop = FALSE]
    expect_identical(ancienne$version[[1L]], nouvelle$version[[1L]], info = id)
    avant <- list.files(file.path(root_legacy, id, ancienne$version[[1L]]), full.names = TRUE)
    apres <- list.files(file.path(root, id, nouvelle$version[[1L]]), full.names = TRUE)
    expect_identical(unname(tools::md5sum(avant)), unname(tools::md5sum(apres)), info = id)
  }

  ancienne <- legacy[legacy$ressource == "prix_m2" & legacy$forme == "owned_series", ,
    drop = FALSE]
  nouvelle <- courant[courant$ressource == "dvf_prix_m2", , drop = FALSE]
  expect_identical(ancienne$version[[1L]], nouvelle$version[[1L]])
  grains <- function(root, id, version) stats::setNames(
    file.path(root, id, version, ARTEFACTES_GRAINS_HACHES), ARTEFACTES_GRAINS_HACHES)
  expect_identical(unname(tools::md5sum(grains(root_legacy, "prix_m2", ancienne$version[[1L]]))),
    unname(tools::md5sum(grains(root, "dvf_prix_m2", nouvelle$version[[1L]]))))
  manifeste_avant <- jsonlite::fromJSON(file.path(root_legacy, "prix_m2",
    ancienne$version[[1L]], "manifest.json"), simplifyVector = FALSE)
  manifeste_apres <- jsonlite::fromJSON(file.path(root, "dvf_prix_m2",
    nouvelle$version[[1L]], "manifest.json"), simplifyVector = FALSE)
  expect_identical(manifeste_avant$ressource, "prix_m2")
  expect_identical(manifeste_apres$ressource, "dvf_prix_m2")
  expect_identical(manifeste_avant$version, manifeste_apres$version)
  expect_identical(manifeste_avant$forme, manifeste_apres$forme)
  expect_identical(manifeste_avant$files, manifeste_apres$files)
  expect_identical(manifeste_avant$hashes, manifeste_apres$hashes)
})
