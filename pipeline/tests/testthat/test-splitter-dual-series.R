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
