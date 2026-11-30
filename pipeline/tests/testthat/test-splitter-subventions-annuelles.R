# Splitter — les subventions annuelles du thème Programmes (#1207) --------------
# L'ancienne publication Programmes (~`--programme-publish`) projette TROIS
# ressources depuis les mêmes entrées : `subventions_annuelles` (série
# annuelle possédée, projetée par `register_programme_series_publishers`) et
# les deux collections observées. Seules les collections entraient dans le
# split, donc la série annuelle n'était jamais adoptée ni découverte.
#
# Le correctif la fait entrer par la MÊME couture de lecture que le split et
# l'inventaire attendu (`lire_projections_sortie()` →
# `REGISTRE_FORMES_RESSOURCE$owned_series$lire`), en réutilisant la projection
# DU PRODUCTEUR — jamais un second calcul.

# Une sortie RÉELLE bornée portant les entrées canoniques Programmes : les
# mêmes parquets que le publisher des tables écrit, plus la référence
# territoriale de la sortie (colonnes complètes exigées par
# project_territory_reference).
sortie_programmes_fixture <- function() {
  sortie <- tempfile("sortie-programmes-")
  dir.create(sortie, recursive = TRUE)
  fixture <- programme_collection_fixture()
  territoires <- fixture$canonical$territoires
  territoires$nom <- paste0("Commune ", territoires$territoire)
  territoires$departement <- "22"
  # La référence territoriale canonique de la sortie porte la région Bretagne
  # unique qu'exigent les comparaisons de collection.
  territoires <- rbind(territoires, data.frame(territoire = "53", type = "region",
    epci = NA_character_, nom = "Bretagne", departement = NA_character_,
    stringsAsFactors = FALSE))
  nanoparquet::write_parquet(fixture$canonical$programmes$membres,
    file.path(sortie, "programmes_membres.parquet"))
  nanoparquet::write_parquet(fixture$canonical$programmes$subventions,
    file.path(sortie, "programmes_subventions.parquet"))
  nanoparquet::write_parquet(fixture$canonical$vintages,
    file.path(sortie, "vintages.parquet"))
  nanoparquet::write_parquet(territoires, file.path(sortie, "territoires.parquet"))
  sortie
}

test_that("le split projette subventions_annuelles avec la projection du producteur (#1207)", {
  # Les scripts de publication tournent depuis pipeline/ : le canon Programmes
  # épinglé y est lu par son chemin relatif producteur.
  withr::local_dir(testthat::test_path("..", ".."))
  sortie <- sortie_programmes_fixture()
  root <- artefacts_fixture_root()
  on.exit(unlink(c(sortie, root), recursive = TRUE), add = TRUE)

  inputs <- read_programme_serving_inputs(sortie)
  producteur <- register_programme_series_publishers(list(), inputs$metadata)
  attendu <- producteur$subventions_annuelles_owned$project(inputs$canonical)
  # La projection du producteur définit l'identité de la ressource.
  expect_identical(attendu$descriptor$dataset_id, "subventions_annuelles")

  builds <- splitter_sortie(sortie, root = root, digests = artefacts_fixture_digests(
    c("acv", "ort", "subventions_scdl")))
  ligne <- builds[builds$ressource == "subventions_annuelles", , drop = FALSE]
  expect_identical(nrow(ligne), 1L)
  expect_identical(ligne$forme, "owned_series")

  artefact <- lire_artefact_ressource("subventions_annuelles", ligne$version, root = root)
  expect_identical(artefact$contenu$descriptor$dataset_id, "subventions_annuelles")
  expect_identical(artefact$contenu$descriptor$indicator_id, "subventions_annuelles")
  # Les faits persistés sont EXACTEMENT ceux de la projection producteur : le
  # splitter ne recalcule ni ne réécrit la série annuelle.
  expect_equal(artefact$contenu$faits$points, attendu$points)
  expect_equal(artefact$contenu$faits$point_provenance, attendu$point_provenance)
  expect_equal(artefact$contenu$faits$context_parent_policy, attendu$context_parent_policy)
  expect_equal(artefact$contenu$provenance, attendu$provenance)
  # La comparaison de la série est matérialisée dans l'artefact, liée à la
  # référence territoriale de la sortie.
  expect_identical(artefact$contenu$comparison$reference_content_version,
    lire_reference_sortie(sortie)$content_version)
})

test_that("l'inventaire attendu et le split incluent tous deux subventions_annuelles (#1207)", {
  withr::local_dir(testthat::test_path("..", ".."))
  sortie <- sortie_programmes_fixture()
  root <- artefacts_fixture_root()
  on.exit(unlink(c(sortie, root), recursive = TRUE), add = TRUE)

  attendues <- inventaire_attendu_sortie(sortie)
  builds <- splitter_sortie(sortie, root = root)
  attendues_build <- attr(builds, "inventaire_attendu")

  expect_true("subventions_annuelles" %in% attendues$ressource)
  expect_identical(attendues, attendues_build)
  # Le split produit EXACTEMENT l'inventaire qu'il annonce : adopt ne peut ni
  # refuser `ressource_inattendue`, ni manquer la série annuelle.
  expect_setequal(builds$ressource, attendues$ressource)
  expect_null(refus_inventaire_adoption(builds, attendues))
  expect_identical(attendues$forme[attendues$ressource == "subventions_annuelles"],
    "owned_series")

  # adopt compare l'artefact aux lignes live via le constructeur de lignes de
  # la forme owned-series : la ressource entre dans la preuve SANS exemption.
  ligne <- builds[builds$ressource == "subventions_annuelles", , drop = FALSE]
  artefact <- lire_artefact_ressource("subventions_annuelles", ligne$version, root = root)
  lignes <- lignes_series_persistees(artefact)
  expect_equal(nrow(lignes$series_dataset_observation), nrow(artefact$contenu$faits$points))
  expect_identical(unique(lignes$series_dataset_observation$dataset_id), "subventions_annuelles")
})

test_that("le splitter réutilise la projection du producteur Programmes, sans fork (#1207)", {
  code <- paste(readLines(testthat::test_path("..", "..", "R", "splitter_ressources.R"),
    warn = FALSE), collapse = "\n")
  expect_true(grepl("read_programme_series_projections(sortie)", code, fixed = TRUE))
  expect_false(grepl("project_annual_grants_owned_series", code, fixed = TRUE))
})
