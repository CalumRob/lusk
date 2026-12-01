# Cellules d'un Artefact de ressource (ADR-0050, #1216) — tests sans base.
# La conversion forme -> Cellules a lieu à la construction de l'artefact ; ces
# tests la prouvent pure, déterministe et sans second constructeur de lignes.

.cellules_projection <- function(values = c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30)) {
  projection <- artefacts_fixture_scalar_indicator("densite", "src_densite", values)
  projection$descriptors$label <- "Densité de population"
  projection$descriptors$unit <- "hab/km2"
  reference <- artefacts_fixture_reference()
  list(projection = projection, reference = reference,
       comparison = comparaison_scalaire_ressource(projection, "densite", reference))
}

.cellules_contenu <- function(fixture) contenu_artefact(
  faits_forme(REGISTRE_FORMES_RESSOURCE[["scalar"]], fixture$projection),
  fixture$projection$descriptors, fixture$projection$provenance, fixture$comparison)

.cellules_artefact <- function(fixture, contenu = .cellules_contenu(fixture)) {
  list(ressource = "densite", forme = "scalar",
       version = version_artefact(contenu), contenu = contenu)
}

test_that("le convertisseur scalaire projette les lignes de la forme dans le magasin", {
  fixture <- .cellules_projection()
  artefact <- .cellules_artefact(fixture)
  cellules <- cellules_artefact("densite", "scalar", artefact$version, artefact$contenu)
  rows <- projeter_artefact_scalaire(artefact)

  # Une ressource sans axe déclare UNE Cellule, de coordonnées vides.
  expect_identical(names(cellules), c(
    "cellule_dimension", "cellule_fact", "cellule_fact_source",
    "cellule_comparison_group", "cellule_comparison_territory",
    "cellule_comparison_source", "cellule_resource_descriptor",
    "sources", "vintages"))
  expect_equal(nrow(cellules$cellule_dimension), 1L)
  expect_identical(cellules$cellule_dimension$cellule_key, "0")
  expect_identical(as.character(cellules$cellule_dimension$coordinates), "{}")

  # Les faits sont EXACTEMENT les lignes du constructeur de la forme.
  faits <- cellules$cellule_fact
  expect_equal(nrow(faits), nrow(rows$observations))
  expect_identical(faits$target_id, as.character(rows$observations$territory_id))
  expect_identical(faits$target_type, as.character(rows$observations$territory_type))
  expect_equal(faits$value, as.numeric(rows$observations$value))
  expect_identical(faits$status, as.character(rows$observations$status))
  expect_true(all(is.na(faits$reason)))
  expect_equal(as.numeric(faits$support_count), as.numeric(rows$observations$support_count))
  expect_true(all(faits$resource_id == "densite"))
  expect_true(all(faits$content_version == artefact$version))

  # La provenance est par Cellule, appariée à la source et à son vintage.
  expect_equal(nrow(cellules$cellule_fact_source), nrow(rows$provenance))
  expect_identical(cellules$cellule_fact_source$source_id,
                   as.character(rows$provenance$source_id))
  expect_identical(cellules$cellule_fact_source$vintage_id,
                   as.character(rows$provenance$vintage_id))

  # La comparaison publiée garde son identité de groupe et sa statistique.
  groupes <- cellules$cellule_comparison_group
  expect_equal(nrow(groupes), nrow(rows$comparison$groups))
  expect_identical(groupes$cohort_type,
                   as.character(rows$comparison$groups$territory_type))
  expect_identical(groupes$statistic, as.character(rows$comparison$groups$statistic))
  expect_equal(groupes$statistic_value, as.numeric(rows$comparison$groups$median))
  expect_equal(groupes$member_count, as.integer(rows$comparison$groups$member_count))
  territoires <- cellules$cellule_comparison_territory
  expect_equal(nrow(territoires), nrow(rows$comparison$territories))
  expect_equal(territoires$rank, as.integer(rows$comparison$territories$rank))
  expect_equal(nrow(cellules$cellule_comparison_source), nrow(rows$comparison$lineage))

  # Toutes les lignes de comparaison référencent la Cellule déclarée.
  for (table in c("cellule_comparison_group", "cellule_comparison_territory",
                  "cellule_comparison_source"))
    expect_true(all(cellules[[table]]$cellule_key == "0"), info = table)

  # Le descripteur est le grain de l'artefact, avec ses listes en tableaux JSON
  # même à un seul élément, et sans la déclaration de découverte (publiée à part).
  descripteur <- jsonlite::fromJSON(as.character(cellules$cellule_resource_descriptor$descriptor))
  expect_identical(descripteur$label, "Densité de population")
  expect_identical(descripteur$unit, "hab/km2")
  expect_identical(descripteur$allowed_levels,
                   c("commune", "epci", "departement", "region"))
  expect_null(descripteur$discovery)

  # Aucun état hors du Statut de Cellule ne peut entrer dans le magasin.
  hors_jeu <- fixture
  hors_jeu$projection$facts$status <- rep("inconnu", nrow(hors_jeu$projection$facts))
  expect_error(cellules_artefact("densite", "scalar", artefact$version,
    .cellules_contenu(hors_jeu)), "Statut de Cellule")
})

test_that("une forme sans convertisseur ne produit aucune Cellule", {
  expect_null(cellules_artefact("aedar", "aedar", "v1", list()))
  expect_null(cellules_artefact("prix_m2", "owned_series", "v1", list()))
  expect_null(cellules_artefact("distribution_dpe", "declared_profile", "v1", list()))
  # Le magasin d'une ressource est une propriété de son artefact, jamais de sa forme.
  expect_identical(stockage_artefact(list(forme = "scalar")), "legacy")
  expect_identical(stockage_artefact(list(forme = "scalar", cellules = list())), "cellule")
})

test_that("l'artefact porte ses Cellules sans changer la Version de ressource publiée", {
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  fixture <- .cellules_projection()
  contenu <- .cellules_contenu(fixture)
  version <- version_artefact(contenu)
  cellules <- cellules_artefact("densite", "scalar", version, contenu)

  sans <- ecrire_artefact_ressource("densite", "scalar", contenu, root = root)
  avec <- ecrire_artefact_ressource("densite", "scalar", contenu, root = root,
    cellules = cellules)
  expect_identical(avec$version, version)
  expect_identical(sans$version, version)

  lu <- lire_artefact_ressource("densite", version, root = root)
  expect_identical(lu$cellules, cellules)
  # Le grain est vérifié : un contenu falsifié est refusé à la relecture.
  expect_error(ecrire_artefact_ressource("densite", "scalar", contenu, root = root,
    cellules = list(cellule_fact = data.frame())), "Cellules")
  # Un artefact antérieur au grain reste lisible : il n'a simplement pas de Cellules.
  expect_true("cellules" %in% names(jsonlite::fromJSON(
    file.path(root, "densite", version, "manifest.json"), simplifyVector = FALSE)$files))
  expect_identical(lu$contenu$faits, contenu$faits)
})
