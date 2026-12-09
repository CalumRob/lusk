# Profil déclaré -> Blocs de Cellules (ADR-0050, #1223 PR A) -------------------
# Sans base : la conversion est pure et déterministe, et la comparaison packée
# est celle du projecteur existant, une fois par position, jamais une seconde
# statistique ni une seconde loi de rang.

profil_fixture <- function(..., sexes = character()) {
  reference <- artefacts_fixture_reference()
  communes <- reference$rows[reference$rows$territory_type == "commune",
    c("territory_id", "territory_type")]
  artefacts_fixture_profile_artefact(owner = "distribution_dpe",
    comparison_scalar = NULL, territories = communes, sexes = sexes, ...)
}

positions_profil <- function(contenu) {
  axes <- contenu$faits$axes
  details <- axes[axes$axis_name == "detail", , drop = FALSE]
  details <- details[order(details$ordinal), , drop = FALSE]
  sexes <- axes[axes$axis_name == "sex", , drop = FALSE]
  sexes <- sexes[order(sexes$ordinal), , drop = FALSE]
  if (!nrow(sexes))
    return(lapply(as.character(details$axis_key), function(d) list(detail = d)))
  do.call(c, lapply(as.character(details$axis_key), function(d)
    lapply(as.character(sexes$axis_key), function(s) list(detail = d, sex = s))))
}

# La comparaison du projecteur existant, position par position, sur la VRAIE
# référence : la même fonction que le convertisseur, jamais un second calcul.
runs_profil <- function(contenu, reference = artefacts_fixture_reference()) {
  lapply(positions_profil(contenu), function(point) {
    descripteur <- contenu$descriptor
    descripteur$comparison_detail <- point$detail
    descripteur$comparison_sex <- if (!is.null(point$sex)) point$sex else NA_character_
    project_declared_profile_comparisons(
      list(list(descriptor = descripteur, facts = contenu$faits$facts,
                provenance = contenu$provenance)),
      reference$rows, "faits-v1", "reference-v1")
  })
}

cle_groupe <- function(x)
  paste(x$comparison_context, x$group_id,
        if ("territory_type" %in% names(x)) x$territory_type else x$cohort_type,
        sep = "\r")

cle_territoire_compare <- function(x)
  paste(x$comparison_context, x$group_id,
        if ("territory_type" %in% names(x)) x$territory_type else x$cohort_type,
        x$territory_id, sep = "\r")

test_that("un profil est un Bloc par territoire sur l'axe déclaré, dans l'ordre", {
  fx <- profil_fixture()
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  contenu <- fx$artefact$contenu
  cellules <- cellules_artefact(fx$ressource, "declared_profile", fx$version, contenu)

  expect_identical(names(cellules), c(
    "cellule_bloc", "cellule_bloc_source", "cellule_comparison_group",
    "cellule_comparison_territory", "cellule_comparison_source",
    "cellule_resource_descriptor", "sources", "vintages"))

  blocs <- cellules$cellule_bloc
  expect_equal(nrow(blocs), length(unique(contenu$faits$facts$territory_id)))
  expect_identical(blocs$bloc_key, rep("0", nrow(blocs)))
  expect_equal(blocs$axis_length, rep(2L, nrow(blocs)))
  expect_setequal(blocs$target_id, contenu$faits$facts$territory_id)
  expect_true(all(blocs$target_type == "commune"))
  expect_true(all(vapply(blocs$values_boolean, is.null, logical(1))))
  expect_true(all(vapply(blocs$reasons, is.null, logical(1))))

  positions <- positions_profil(contenu)
  for (i in seq_len(nrow(blocs))) {
    faits <- contenu$faits$facts[contenu$faits$facts$territory_id == blocs$target_id[[i]], ,
                                 drop = FALSE]
    cle <- paste(faits$detail, faits$sex, sep = "\r")
    ordre <- match(vapply(positions, function(p) paste(p$detail, p$sex %||% "", sep = "\r"),
                          character(1)), cle)
    expect_equal(blocs$values[[i]], as.numeric(faits$value[ordre]))
    expect_identical(blocs$statuses[[i]],
                     unname(as.integer(CELLULE_STATUT_CODES[faits$status[ordre]])))
  }

  # Provenance par Bloc, appariée aux lignes de l'artefact.
  sources <- cellules$cellule_bloc_source
  expect_setequal(paste(sources$target_id, sources$source_id, sources$vintage_id),
                  unique(paste(contenu$provenance$territory_id, contenu$provenance$source_id,
                               contenu$provenance$vintage_id)))

  # L'axe packé est déclaré dans le descripteur, une entrée par position.
  descripteur <- cellules$cellule_resource_descriptor
  expect_identical(descripteur$axis_length, 2L)
  expect_identical(descripteur$absence_rule, "missing")
  axe <- jsonlite::fromJSON(as.character(descripteur$packed_axis), simplifyVector = FALSE)
  expect_identical(axe, list(list(detail = "d1"), list(detail = "d2")))
  lu <- jsonlite::fromJSON(as.character(descripteur$descriptor))
  expect_identical(lu$detail_axis$detail, c("d1", "d2"))
  expect_identical(as.integer(lu$detail_axis$ordinal), 0:1)
  expect_null(lu$sex_axis)
  expect_null(lu$details)
  expect_null(lu$sexes)
  expect_null(lu$discovery)
})

test_that("un profil avec sexes packe détail puis sexe, dans l'ordre des ordinaux", {
  fx <- profil_fixture(sexes = c("F", "M"))
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  contenu <- fx$artefact$contenu
  cellules <- cellules_artefact(fx$ressource, "declared_profile", fx$version, contenu)
  blocs <- cellules$cellule_bloc

  expect_equal(blocs$axis_length, rep(4L, nrow(blocs)))
  axe <- jsonlite::fromJSON(
    as.character(cellules$cellule_resource_descriptor$packed_axis),
    simplifyVector = FALSE)
  expect_identical(axe, list(
    list(detail = "d1", sex = "F"), list(detail = "d1", sex = "M"),
    list(detail = "d2", sex = "F"), list(detail = "d2", sex = "M")))
  lu <- jsonlite::fromJSON(as.character(cellules$cellule_resource_descriptor$descriptor))
  expect_identical(lu$sex_axis$sex, c("F", "M"))
  expect_identical(as.integer(lu$sex_axis$ordinal), 0:1)

  for (i in seq_len(nrow(blocs))) {
    faits <- contenu$faits$facts[contenu$faits$facts$territory_id == blocs$target_id[[i]], ,
                                 drop = FALSE]
    cle <- paste(faits$detail, faits$sex, sep = "\r")
    ordre <- match(vapply(axe, function(p) paste(p$detail, p$sex, sep = "\r"),
                          character(1)), cle)
    expect_equal(blocs$values[[i]], as.numeric(faits$value[ordre]))
  }
})

test_that("des provenances différentes dans un territoire vont dans des Blocs séparés", {
  fx <- profil_fixture()
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  contenu <- fx$artefact$contenu
  # c1 : d1 porte deux sources, d2 une seule. Les positions de c1 se répartissent
  # donc sur deux Blocs (amendement D).
  provenance <- contenu$provenance
  ajout <- provenance[provenance$territory_id == "c1" & provenance$detail_key == "d1", ,
                      drop = FALSE][1L, , drop = FALSE]
  ajout$vintage_id <- "v2"
  provenance <- rbind(provenance, ajout)
  projection <- c(contenu$faits, list(descriptor = contenu$descriptor,
    provenance = provenance))
  comparaison <- comparaison_profil_ressource(projection, fx$ressource,
    artefacts_fixture_reference())
  nouveau <- contenu_artefact(contenu$faits, contenu$descriptor, provenance,
    comparaison)
  artefact <- list(ressource = fx$ressource, forme = "declared_profile",
                   version = version_artefact(nouveau), contenu = nouveau)

  cellules <- cellules_artefact(fx$ressource, "declared_profile", artefact$version,
                               nouveau)
  blocs <- cellules$cellule_bloc
  blocs_c1 <- blocs[blocs$target_id == "c1", , drop = FALSE]
  expect_equal(nrow(blocs_c1), 2L)
  expect_identical(nrow(blocs[blocs$target_id != "c1", , drop = FALSE]),
                   length(unique(contenu$faits$facts$territory_id)) - 1L)
  expect_false(any(blocs_c1$bloc_key == "0"))

  # Chaque Bloc possède ses positions ; les autres sont « non publiées ».
  mesure <- unname(CELLULE_STATUT_CODES[["measured"]])
  non_publie <- unname(CELLULE_STATUT_CODES[["not_published"]])
  possede <- lapply(blocs_c1$statuses, function(etats)
    which(as.integer(etats) == mesure))
  expect_setequal(unlist(possede), 1:2)
  for (i in seq_len(nrow(blocs_c1))) {
    expect_true(all(as.integer(blocs_c1$statuses[[i]])[-possede[[i]]] == non_publie))
    expect_true(all(is.na(blocs_c1$values[[i]][-possede[[i]]])))
  }

  # La provenance suit son Bloc, jamais mélangée.
  sources <- cellules$cellule_bloc_source[cellules$cellule_bloc_source$target_id == "c1", ,
                                          drop = FALSE]
  for (i in seq_len(nrow(blocs_c1))) {
    cle <- blocs_c1$bloc_key[[i]]
    detail <- vapply(possede[[i]], function(p) c("d1", "d2")[[p]], character(1))
    expect_length(unique(detail), 1L)
    attendues <- unique(paste(provenance$source_id, provenance$vintage_id)[
      provenance$territory_id == "c1" & provenance$detail_key == detail[[1L]]])
    paires <- sources[sources$bloc_key == cle, , drop = FALSE]
    expect_setequal(paste(paires$source_id, paires$vintage_id), attendues)
  }
})

test_that("la comparaison est packée pour chaque position avec le projecteur existant", {
  fx <- profil_fixture()
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  contenu <- fx$artefact$contenu
  cellules <- cellules_artefact(fx$ressource, "declared_profile", fx$version, contenu)
  runs <- runs_profil(contenu)
  noms <- names(CELLULE_STATUT_CODES)

  groupes <- cellules$cellule_comparison_group
  expect_true(nrow(groupes) > 0L)
  expect_true(all(groupes$axis_length == length(runs)))
  for (k in seq_len(nrow(groupes))) {
    cle <- cle_groupe(groupes[k, , drop = FALSE])
    medianes <- vapply(runs, function(r)
      as.numeric(r$groups$median[match(cle, cle_groupe(r$groups))]), numeric(1))
    expect_equal(as.numeric(groupes$statistic_values[[k]]), medianes)
    expect_identical(as.integer(groupes$statuses[[k]]),
                     unname(as.integer(ifelse(is.na(medianes),
                       CELLULE_STATUT_CODES[["not_available"]],
                       CELLULE_STATUT_CODES[["measured"]]))))
    expect_identical(groupes$member_count[[k]],
                     as.integer(runs[[1L]]$groups$member_count[match(cle, cle_groupe(runs[[1L]]$groups))]))
  }

  territoires <- cellules$cellule_comparison_territory
  expect_true(nrow(territoires) > 0L)
  for (k in seq_len(nrow(territoires))) {
    cle <- cle_territoire_compare(territoires[k, , drop = FALSE])
    valeurs <- vapply(runs, function(r)
      as.numeric(r$territories$value[match(cle, cle_territoire_compare(r$territories))]),
      numeric(1))
    rangs <- vapply(runs, function(r)
      as.integer(r$territories$rank[match(cle, cle_territoire_compare(r$territories))]),
      integer(1))
    expect_equal(as.numeric(territoires$values[[k]]), valeurs)
    expect_identical(as.integer(territoires$ranks[[k]]), rangs)
  }

  lignage <- cellules$cellule_comparison_source
  attendu <- unique(do.call(rbind, lapply(runs, function(r) r$lineage)))
  expect_setequal(
    paste(lignage$comparison_context, lignage$group_id, lignage$cohort_type,
          lignage$source_id, lignage$vintage_id, sep = "\r"),
    paste(attendu$comparison_context, attendu$group_id, attendu$territory_type,
          attendu$source_id, attendu$vintage_id, sep = "\r"))
})

test_that("le point déclaré est prouvé, et une comparaison falsifiée est refusée", {
  fx <- profil_fixture()
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  contenu <- fx$artefact$contenu
  # La conversion réussit : le paquet égale la comparaison portée au point déclaré.
  cellules <- cellules_artefact(fx$ressource, "declared_profile", fx$version, contenu)
  runs <- runs_profil(contenu)
  point <- contenu$descriptor$comparison_detail
  pos0 <- match(point, vapply(positions_profil(contenu),
    function(p) p$detail, character(1)))
  groupes <- cellules$cellule_comparison_group
  for (k in seq_len(nrow(groupes))) {
    cle <- cle_groupe(groupes[k, , drop = FALSE])
    expect_identical(as.numeric(groupes$statistic_values[[k]][[pos0]]),
                     as.numeric(runs[[pos0]]$groups$median[match(cle, cle_groupe(runs[[pos0]]$groups))]))
  }

  falsifie <- contenu
  falsifie$comparison$groups$median[[1L]] <- falsifie$comparison$groups$median[[1L]] + 1
  expect_error(cellules_artefact(fx$ressource, "declared_profile", fx$version, falsifie),
               "groups")

  falsifie <- contenu
  falsifie$comparison$territories$rank[[1L]] <- falsifie$comparison$territories$rank[[1L]] + 1L
  expect_error(cellules_artefact(fx$ressource, "declared_profile", fx$version, falsifie),
               "territories")

  falsifie <- contenu
  falsifie$comparison$lineage <- falsifie$comparison$lineage[0, , drop = FALSE]
  expect_error(cellules_artefact(fx$ressource, "declared_profile", fx$version, falsifie),
               "lineage")
})

test_that("un profil emprunté n'écrit aucun Bloc jusqu'à sa comparaison propre", {
  fx <- artefacts_fixture_profile_artefact()
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  expect_true(!is.null(fx$artefact$contenu$descriptor$comparison_scalar))
  expect_null(cellules_artefact(fx$ressource, "declared_profile", fx$version,
                               fx$artefact$contenu))
})
