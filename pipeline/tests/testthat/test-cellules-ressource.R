# Cellules d'un Artefact de ressource (ADR-0050, #1216, #1262) — tests sans base.
# La conversion forme -> Blocs de Cellules a lieu à la construction de l'artefact ;
# ces tests la prouvent pure, déterministe et sans second constructeur de lignes.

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

test_that("la clé de Cellule suit la grammaire compacte du magasin (#1219)", {
  expect_identical(cle_cellule(), "0")
  expect_identical(cle_cellule(list(h = "10", m = "walk", s = "share")),
                   "h:10.m:walk.s:share")
  # Un ordre stable, jamais des `;` ni des `=` hors grammaire.
  expect_identical(cle_cellule(list(s = "share", h = "10")), "h:10.s:share")
  expect_match(cle_cellule(list(t = "A504", h = "10", m = "walk", s = "share")),
               "^[A-Za-z0-9_.:-]{1,64}$")
  expect_error(cle_cellule(list(h = c("10", "15"))), "one non-empty value")
  expect_error(cle_cellule(list(h = "")) , "one non-empty value")
  # La clé de Bloc retire la coordonnée packée des COORDONNÉES (jamais d'un
  # découpage de chaîne : `.` est légal dans une valeur). Une clé vide retombe
  # sur « 0 ».
  coords <- list(t = "A.1", h = "10", m = "walk", s = "share")
  expect_identical(cle_bloc(coords, "h"), "m:walk.s:share.t:A.1")
  expect_identical(cle_bloc(coords, c("h", "m", "s")), "t:A.1")
  expect_identical(cle_bloc(coords), cle_cellule(coords))
  expect_identical(cle_bloc(list()), "0")
  expect_identical(cle_bloc(coords, names(coords)), "0")
})

test_that("le convertisseur scalaire projette les lignes de la forme dans les Blocs", {
  fixture <- .cellules_projection()
  artefact <- .cellules_artefact(fixture)
  cellules <- cellules_artefact("densite", "scalar", artefact$version, artefact$contenu)
  rows <- projeter_artefact_scalaire(artefact)

  # Un Bloc de longueur 1 par cible, une seule disposition.
  expect_identical(names(cellules), c(
    "cellule_bloc", "cellule_bloc_source",
    "cellule_comparison_group", "cellule_comparison_territory",
    "cellule_comparison_source", "cellule_resource_descriptor",
    "sources", "vintages"))

  # Les Blocs sont EXACTEMENT les lignes du constructeur de la forme.
  blocs <- cellules$cellule_bloc
  expect_equal(nrow(blocs), nrow(rows$observations))
  expect_identical(blocs$bloc_key, rep("0", nrow(blocs)))
  expect_identical(blocs$target_id, as.character(rows$observations$territory_id))
  expect_identical(blocs$target_type, as.character(rows$observations$territory_type))
  expect_equal(blocs$axis_length, rep(1L, nrow(blocs)))
  expect_equal(vapply(blocs$values, length, integer(1)), rep(1L, nrow(blocs)))
  expect_equal(vapply(blocs$values, function(v) as.numeric(v), numeric(1)),
               as.numeric(rows$observations$value))
  expect_equal(vapply(blocs$statuses, as.integer, integer(1)),
               unname(CELLULE_STATUT_CODES[as.character(rows$observations$status)]))
  expect_true(all(vapply(blocs$reasons, is.null, logical(1))))
  expect_true(all(vapply(blocs$values_boolean, is.null, logical(1))))
  expect_equal(as.numeric(blocs$support_count), as.numeric(rows$observations$support_count))
  expect_true(all(blocs$resource_id == "densite"))
  expect_true(all(blocs$content_version == artefact$version))

  # La provenance est par Bloc, appariée à la source et à son vintage.
  expect_equal(nrow(cellules$cellule_bloc_source), nrow(rows$provenance))
  expect_identical(cellules$cellule_bloc_source$source_id,
                   as.character(rows$provenance$source_id))
  expect_identical(cellules$cellule_bloc_source$vintage_id,
                   as.character(rows$provenance$vintage_id))

  # La comparaison publiée garde son identité de groupe et sa statistique packée.
  groupes <- cellules$cellule_comparison_group
  expect_equal(nrow(groupes), nrow(rows$comparison$groups))
  expect_identical(groupes$cohort_type,
                   as.character(rows$comparison$groups$territory_type))
  expect_identical(groupes$statistic, as.character(rows$comparison$groups$statistic))
  expect_equal(vapply(groupes$statistic_values, as.numeric, numeric(1)),
               as.numeric(rows$comparison$groups$median))
  expect_equal(groupes$member_count, as.integer(rows$comparison$groups$member_count))
  territoires <- cellules$cellule_comparison_territory
  expect_equal(nrow(territoires), nrow(rows$comparison$territories))
  expect_equal(vapply(territoires$ranks, as.integer, integer(1)),
               as.integer(rows$comparison$territories$rank))
  expect_equal(nrow(cellules$cellule_comparison_source), nrow(rows$comparison$lineage))

  # Toutes les lignes de comparaison référencent le Bloc déclaré.
  for (table in c("cellule_comparison_group", "cellule_comparison_territory",
                  "cellule_comparison_source"))
    expect_true(all(cellules[[table]]$bloc_key == "0"), info = table)

  # Le descripteur déclare l'axe packé (une position vide) et les mesures
  # filtrables (aucune par défaut), en plus du grain de l'artefact.
  descripteur <- cellules$cellule_resource_descriptor
  expect_identical(descripteur$axis_length, 1L)
  expect_identical(as.character(descripteur$packed_axis), "[{}]")
  expect_identical(as.character(descripteur$filterable_measures), "{}")
  lu <- jsonlite::fromJSON(as.character(descripteur$descriptor))
  expect_identical(lu$label, "Densité de population")
  expect_identical(lu$unit, "hab/km2")
  expect_identical(lu$allowed_levels, c("commune", "epci", "departement", "region"))
  expect_null(lu$discovery)
  # La Règle d'absence de la version est déclarée, close, et « manquante » par défaut.
  expect_identical(descripteur$absence_rule, "missing")

  # Aucun état hors du Statut de Cellule ne peut entrer dans le magasin.
  hors_jeu <- fixture
  hors_jeu$projection$facts$status <- rep("inconnu", nrow(hors_jeu$projection$facts))
  expect_error(cellules_artefact("densite", "scalar", artefact$version,
    .cellules_contenu(hors_jeu)), "Statut de Cellule")

  # Aucune Règle d'absence hors du jeu fermé n'est acceptée.
  regle_inconnue <- .cellules_contenu(fixture)
  regle_inconnue$descriptor$absence_rule <- "peut_etre"
  expect_error(cellules_artefact("densite", "scalar", artefact$version, regle_inconnue),
    "Règle d'absence inconnue")
  regle_non <- .cellules_contenu(fixture)
  regle_non$descriptor$absence_rule <- "no"
  expect_identical(cellules_artefact("densite", "scalar", artefact$version,
    regle_non)$cellule_resource_descriptor$absence_rule, "no")
})

test_that("une forme sans convertisseur ne produit aucun Bloc", {
  expect_null(cellules_artefact("prix_m2", "owned_series", "v1", list()))
  expect_null(cellules_artefact("distribution_dpe", "declared_profile", "v1", list()))
})

test_that("l'artefact porte ses Blocs sans changer la Version de ressource publiée", {
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  fixture <- .cellules_projection()
  contenu <- .cellules_contenu(fixture)
  version <- version_artefact(contenu)
  cellules <- cellules_artefact("densite", "scalar", version, contenu)

  # Une version construite SANS le grain reste lisible : elle n'a pas de Blocs.
  sans <- ecrire_artefact_ressource("densite", "scalar", contenu, root = root)
  expect_identical(sans$version, version)
  expect_null(lire_artefact_ressource("densite", version, root = root)$cellules)

  # Reconstruire la même version AVEC le grain l'AJOUTE : deux fichiers neufs,
  # ni le manifeste de contenu ni les grains existants ne sont réécrits.
  dossier <- file.path(root, "densite", version)
  avant <- tools::md5sum(file.path(dossier, unname(ARTEFACTES_GRAINS_HACHES)))
  avec <- ecrire_artefact_ressource("densite", "scalar", contenu, root = root,
    cellules = cellules)
  expect_identical(avec$version, version)
  expect_identical(tools::md5sum(file.path(dossier, unname(ARTEFACTES_GRAINS_HACHES))), avant)
  expect_true(file.exists(file.path(dossier, "cellules.rds")))
  expect_true(file.exists(file.path(dossier, "cellules-manifest.json")))
  # Le manifeste de contenu ne liste JAMAIS le grain : il est add-only.
  expect_false("cellules.rds" %in% unlist(jsonlite::fromJSON(
    file.path(dossier, "manifest.json"), simplifyVector = FALSE)$files))

  lu <- lire_artefact_ressource("densite", version, root = root)
  expect_identical(lu$cellules, cellules)
  expect_identical(lu$contenu$faits, contenu$faits)

  # Un grain qui ne correspond pas au contenu est refusé à l'écriture.
  expect_error(ecrire_artefact_ressource("densite", "scalar", contenu, root = root,
    cellules = list(cellule_bloc = data.frame())), "Cellules")

  # Le grain est vérifié par SON empreinte, jamais re-dérivé : sans convertisseur,
  # un artefact qui porte ses Blocs reste lisible (le convertisseur est temporaire).
  stub <- function(...) NULL
  testthat::with_mocked_bindings(
    expect_identical(lire_artefact_ressource("densite", version, root = root)$cellules,
                     cellules),
    cellules_artefact = stub, .package = "lusk")
  # Une falsification du grain est refusée.
  saveRDS(list(cellule_bloc = data.frame()), file.path(dossier, "cellules.rds"), version = 3)
  expect_error(lire_artefact_ressource("densite", version, root = root),
               "checksum mismatch")
})
test_that("une collection observee produit des Blocs (convertisseur enregistre)", {
  fixture <- programme_collection_fixture()
  registry <- register_programme_observed_collections(fixture$metadata)
  proj <- registry$subventions_par_domaine$project(fixture$canonical)
  reference <- list(rows = data.frame(
    territory_id = c("C_TEST", "C_ORT", "E_TEST", "D_TEST", "BZH"),
    territory_type = c("commune", "commune", "epci", "departement", "region"),
    epci_id = c("E_TEST", "E_TEST", NA, NA, NA),
    density_class_code = c("d", "d", NA, NA, NA),
    stringsAsFactors = FALSE), content_version = "collection-reference-v1")
  comparison <- comparaison_collection_ressource(proj, "subventions_par_domaine", reference)
  contenu <- contenu_artefact(faits_forme(REGISTRE_FORMES_RESSOURCE[["observed_collection"]], proj),
    proj$descriptor, proj$provenance, comparison)
  artefact <- list(version = version_artefact(contenu), contenu = contenu)
  expect_false(is.null(cellules_artefact("subventions_par_domaine", "observed_collection",
    artefact$version, artefact$contenu)))
})
