# AEDAR dans la disposition en Blocs de Cellules (#1219, ADR-0050 amendements
# A–G) — tests sans base. Le convertisseur est le SEUL endroit qui connaît AEDAR :
# axe empaqueté déclaré, second identifiant de lecture, preuves, provenance du
# vintage.

.aedar_source <- function() list(
  source_id = "aedar_bretagne", name = "Accès aux équipements",
  vintage = "2026-v1", url = "https://example.test/aedar", licence = "ODbL",
  attribution = "© contributeurs", reference_date = NA_character_,
  publication_date = "2026-09-30")

.aedar_faits <- function(territoires = c("c1", "c2"),
                         typequ = sprintf("T%03d", 1:235),
                         mesures = AEDAR_AGGREGATE_MEASURES) {
  grille <- expand.grid(territory_id = territoires, TYPEQU = typequ,
                        stringsAsFactors = FALSE)
  valeurs <- matrix(0, nrow(grille), length(mesures),
                    dimnames = list(NULL, mesures))
  # Une valeur absente par position (toutes les autres sont mesurées).
  valeurs[1L, 3L] <- NA_real_
  faits <- data.frame(
    territory_id = grille$territory_id,
    territory_type = rep("commune", nrow(grille)),
    TYPEQU = grille$TYPEQU,
    code_insee = grille$territory_id,
    code_departement = rep("22", nrow(grille)),
    nom_commune = paste0("Commune ", grille$territory_id),
    code_region = rep("53", nrow(grille)),
    epci_code = rep("200000001", nrow(grille)),
    LIB_TYPEQU = paste0("Équipement ", grille$TYPEQU),
    n_addresses = rep(10, nrow(grille)),
    n_observed = rep(8, nrow(grille)),
    coverage_status = rep("covered", nrow(grille)),
    stringsAsFactors = FALSE)
  faits[mesures] <- as.data.frame(valeurs)
  faits
}

.aedar_groupes <- function(typequ = c("A104", "A105"),
                           mesures = AEDAR_AGGREGATE_MEASURES) {
  grille <- expand.grid(comparison_context = c("density_class", "littoral"),
                        group_id = c("1", "NC"), territory_type = "commune",
                        typequ = typequ, mesure = mesures,
                        stringsAsFactors = FALSE)
  data.frame(
    comparison_context = grille$comparison_context, group_id = grille$group_id,
    territory_type = grille$territory_type, typequ = grille$typequ,
    measure = grille$mesure, statistic = "pooled", value = 0.5,
    n_addresses = 100, n_observed = 120, coverage_status = "covered",
    stringsAsFactors = FALSE)
}

.aedar_reference <- function(typequ = c("A104", "A105")) {
  bindings <- aedar_aggregate_reading_bindings()
  grille <- expand.grid(group_id = c("1", "6"), measure = bindings$measure,
                        stringsAsFactors = FALSE)
  data.frame(group_id = grille$group_id, measure = grille$measure,
             value = 1, status = "available", n_typequ = 235L,
             n_addresses = 1000L, n_observed = 2000L, coverage_status = "covered",
             source_id = "aedar_bretagne", vintage = "2026-v1",
             source_url = "https://example.test/aedar", licence = "ODbL",
             attribution = "© contributeurs", reference_date = NA_character_,
             publication_date = "2026-09-30", stringsAsFactors = FALSE)
}

.aedar_littoral_reference <- function(group_id = "NC") {
  bindings <- aedar_aggregate_reading_bindings()
  data.frame(group_id = group_id, measure = bindings$measure,
             value = 1, status = "available", n_typequ = 235L,
             n_addresses = 1000L, n_observed = 2000L, coverage_status = "covered",
             source_id = "aedar_bretagne", vintage = "2026-v1",
             source_url = "https://example.test/aedar", licence = "ODbL",
             attribution = "(c) contributeurs", reference_date = NA_character_,
             publication_date = "2026-09-30", stringsAsFactors = FALSE)
}

.aedar_metadata <- function(typequ = sprintf("T%03d", 1:235)) {
  data.frame(TYPEQU = typequ, LIB_TYPEQU = paste0("Équipement ", typequ),
             description = paste0("Description ", typequ), domain_code = "A",
             domain_label = "Domaine", subdomain_code = "A1",
             subdomain_label = "Sous-domaine", GAMME = NA_character_,
             gamme_status = "absent", source_order = seq_along(typequ),
             stringsAsFactors = FALSE)
}

.aedar_artefact <- function() {
  faits <- .aedar_faits()
  groupes <- .aedar_groupes()
  comparison <- list(
    reference_content_version = "reference-v1", content_version = "compare-v1",
    aedar_content_version = "aedar-v1", input_content_version = "input-v1",
    input_identity = "{}", source_snapshot_id = "2026-v1",
    publication_mode = "reference_only", group_row_count = nrow(groupes),
    territory_row_count = 0L,
    groups = groupes, density_rows = .aedar_reference(),
    littoral_rows = .aedar_littoral_reference())
  contenu <- list(
    faits = list(facts = faits, typequ_metadata = .aedar_metadata(),
                 measures = AEDAR_AGGREGATE_MEASURES),
    provenance = .aedar_source(),
    descriptor = list(indicator_id = "aedar",
                      semantic_resources = c("aedar_territorial_aggregate",
                                            "aedar_territory_summary"),
                      source_id = "aedar_bretagne", vintage = "2026-v1"),
    comparison = comparison)
  list(ressource = "aedar", forme = "aedar", version = "artefact-v1",
       contenu = contenu)
}

test_that("le convertisseur AEDAR déclare l'axe horizon x mode x statistique", {
  axe <- axe_aedar_faits()
  expect_length(axe, 312L)
  expect_identical(axe[[1L]], list(horizon = "5", mode = "walk", statistic = "share",
                                   measure = "count_5_walk_share"))
  expect_identical(axe[[312L]],
                   list(horizon = "20", mode = "car", statistic = "mean",
                        measure = "count_20_car_mean"))
  expect_error(axe_aedar_faits(rev(AEDAR_AGGREGATE_MEASURES)), "declared")
})

test_that("le convertisseur AEDAR construit un Bloc par (territoire, TYPEQU)", {
  cellules <- convertir_aedar_cellules(.aedar_artefact())
  blocs <- cellules$cellule_bloc[cellules$cellule_bloc$axis_length == 312L, ]
  # 2 territoires × 235 TYPEQU + 8 Blocs d'agrégat preset (2 contextes × 2
  # groupes × 2 TYPEQU) ; l'équipement est une coordonnée, pas un statut.
  expect_equal(nrow(blocs), 478L)
  territoriaux <- blocs[blocs$target_type == "commune", ]
  expect_equal(nrow(territoriaux), 470L)
  expect_true(all(grepl("^typequ:T[0-9]{3}$", territoriaux$bloc_key)))
  expect_equal(territoriaux$axis_length, rep(312L, 470L))
  expect_true(all(vapply(territoriaux$values, length, integer(1)) == 312L))
  # Valeur ssi mesurée ; l'absence de l'artefact est « non disponible ».
  expect_identical(territoriaux$statuses[[1L]][3L],
                   unname(CELLULE_STATUT_CODES[["not_available"]]))
  expect_true(is.na(territoriaux$values[[1L]][3L]))
  # Les preuves publiées par les lectures sont des colonnes du magasin.
  expect_equal(territoriaux$n_addresses, rep(10, 470L))
  expect_equal(territoriaux$n_observed, rep(8, 470L))
  expect_identical(territoriaux$coverage_status, rep("covered", 470L))
  # Un Bloc = une provenance ; la ressource n'a qu'un vintage.
  expect_equal(nrow(cellules$cellule_bloc_source), 483L)
  expect_true(all(cellules$cellule_bloc_source$source_id == "aedar_bretagne"))
})

test_that("un preset est un Bloc d'un territoire de groupe, pas un groupe comparé", {
  cellules <- convertir_aedar_cellules(.aedar_artefact())
  blocs <- cellules$cellule_bloc[cellules$cellule_bloc$axis_length == 312L, ]
  presets <- blocs[blocs$target_type != "commune", ]
  # 2 contextes (density_class, littoral) × 2 groupes (1, NC) × 2 TYPEQU.
  expect_equal(nrow(presets), 8L)
  expect_setequal(unique(presets$target_type), c("density_class", "littoral"))
  expect_setequal(unique(presets$target_id), c("1", "NC"))
  expect_true(all(grepl("^typequ:A10[45]$", presets$bloc_key)))
  expect_true(all(vapply(presets$values, length, integer(1)) == 312L))
  expect_true(all(presets$n_addresses == 100))
  expect_true(all(presets$n_observed == 120))
  expect_identical(unique(presets$coverage_status), "covered")
  # Aucun preset ne reste un groupe de comparaison.
  expect_equal(nrow(cellules$cellule_comparison_group), 0L)
})


test_that("les 40 résumés sont une seconde version de lecture du même magasin", {
  cellules <- convertir_aedar_cellules(.aedar_artefact())
  resume <- cellules$cellule_bloc[cellules$cellule_bloc$axis_length == 40L, ]
  # 2 résumés territoriaux + 3 Blocs de résumé preset (density 1/6, littoral NC).
  expect_equal(nrow(resume), 5L)
  expect_equal(resume$resource_id, rep("aedar", 5L))
  expect_true(all(resume$content_version != "artefact-v1"))
  expect_true(all(vapply(resume$values, length, integer(1)) == 40L))
  expect_equal(resume$n_typequ, rep(235L, 5L))
  presets <- resume[resume$target_type != "commune", ]
  expect_equal(nrow(presets), 3L)
  expect_setequal(unique(presets$target_type), c("density_class", "littoral"))
  expect_setequal(presets$target_id, c("1", "6", "NC"))
  descripteur <- cellules$cellule_resource_descriptor
  # Un seul identifiant stocké, deux versions de lecture (le résumé a sa
  # propre empreinte de contenu, comme la publication historique).
  expect_identical(descripteur$resource_id, c("aedar", "aedar"))
  expect_equal(descripteur$axis_length, c(312L, 40L))
  expect_identical(sort(descripteur$content_version),
                   sort(c("artefact-v1", resume$content_version[[1L]])))
  resume_axe <- jsonlite::fromJSON(as.character(
    descripteur$packed_axis[descripteur$axis_length == 40L]),
    simplifyVector = FALSE)
  expect_length(resume_axe, 40L)
  expect_true(all(c("horizon", "mode", "kind") %in% names(resume_axe[[1L]])))
  # L'identité de publication relie les deux versions à une seule ligne.
  for (i in seq_len(nrow(descripteur)))
    expect_identical(jsonlite::fromJSON(as.character(descripteur$descriptor[[i]]))$
                       publication_resource_id, "aedar")
  # La version porte les références que les lectures publient : métadonnées
  # TYPEQU, identité des cibles, jetons de publication et version du résumé.
  lu <- jsonlite::fromJSON(as.character(
    descripteur$descriptor[descripteur$axis_length == 312L]), simplifyVector = FALSE)
  expect_length(lu$typequ_metadata, 235L)
  expect_length(lu$target_metadata, 2L)
  expect_true(all(c("territory_type", "territory_id", "identity") %in%
                    names(lu$target_metadata[[1L]])))
  expect_identical(lu$publication$publication_mode[[1L]], "reference_only")
  expect_equal(lu$publication$summary_measure_count[[1L]], 40L)
  expect_match(lu$publication$summary_content_version[[1L]], "^[0-9a-f]{64}$")
})

test_that("la provenance publiée vit au vintage, jamais dans le descripteur", {
  cellules <- convertir_aedar_cellules(.aedar_artefact())
  expect_identical(cellules$vintages$url, "https://example.test/aedar")
  expect_identical(cellules$vintages$licence, "ODbL")
  expect_identical(cellules$vintages$attribution, "© contributeurs")
  expect_false(grepl("ODbL", as.character(
    cellules$cellule_resource_descriptor$descriptor[[1L]])))
  # Le chemin historique écrit la même provenance au vintage : le défaut #1219
  # est corrigé avant tout basculement.
  heritage <- lignes_aedar_persistees(.aedar_artefact())
  expect_identical(heritage$source_vintage$url, "https://example.test/aedar")
  expect_identical(heritage$source_vintage$licence, "ODbL")
  expect_identical(heritage$source_vintage$attribution, "© contributeurs")
})

test_that("un Bloc de preset partiellement absent porte un statut par position", {
  artefact <- .aedar_artefact()
  artefact$contenu$comparison$groups$value[1L] <- NA_real_
  cellules <- convertir_aedar_cellules(artefact)
  presets <- cellules$cellule_bloc[cellules$cellule_bloc$target_type != "commune" &
                                     cellules$cellule_bloc$axis_length == 312L, ]
  expect_true(is.na(presets$values[[1L]][1L]))
  expect_identical(presets$statuses[[1L]][1L],
                   unname(CELLULE_STATUT_CODES[["not_available"]]))
  expect_true(all(presets$statuses[[1L]][-1L] ==
                  unname(CELLULE_STATUT_CODES[["measured"]])))
})


test_that("un preset poolé déclaré sans résumé échoue fort", {
  artefact <- .aedar_artefact()
  artefact$contenu$comparison$littoral_rows <- NULL
  # un preset `littoral` poolé est déclaré, sans slot de résumé
  expect_error(convertir_aedar_cellules(artefact), "summary|littoral|preset",
               ignore.case = TRUE)
})

test_that("un groupe same_level reste un groupe comparé, un preset non", {
  artefact <- .aedar_artefact()
  n <- length(AEDAR_AGGREGATE_MEASURES)
  same_level <- data.frame(
    comparison_context = "same_level", group_id = "53",
    territory_type = "epci", typequ = "A104",
    measure = AEDAR_AGGREGATE_MEASURES, statistic = "median", value = 0.4,
    n_addresses = NA_real_, n_observed = NA_real_, coverage_status = NA_character_,
    stringsAsFactors = FALSE)
  artefact$contenu$comparison$groups <-
    rbind(artefact$contenu$comparison$groups, same_level)
  cellules <- convertir_aedar_cellules(artefact)
  groupes <- cellules$cellule_comparison_group
  # same_level est une médiane différente, restée dans `cellule_comparison_group`
  expect_equal(nrow(groupes), 1L)
  expect_identical(groupes$comparison_context, "same_level")
  expect_identical(groupes$cohort_type, "epci")
  expect_identical(groupes$group_id, "53")
  expect_identical(groupes$statistic, "median")
  expect_false(any(groupes$comparison_context %in% c("density_class", "littoral")))
  # les presets poolés sont des Blocs de territoire de groupe
  blocs <- cellules$cellule_bloc
  expect_true(any(blocs$target_type == "density_class"))
  expect_true(any(blocs$target_type == "littoral"))
  expect_false(any(groupes$group_id == "1" & groupes$comparison_context == "density_class"))
})
