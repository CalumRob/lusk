# Guarded proof of the Cellule store (#1216, ADR-0050) on the operator-owned
# lusk_it_contract database. NEVER connects to the serving database `lusk`.
# The explicit return of a resource to its shape's tables (`--to-legacy`, #1241)
# and its typed refusals are proven here too.
# Skips before any connection unless the documented test-only DSNs and private
# passfile are present. Creates ONE random private schema per test, applies fresh
# api/schema.sql and always drops only that schema.

.guarded_cellules_config <- function() {
  required <- c("LUSK_SCALAR_TEST_HOST", "LUSK_SCALAR_TEST_DATABASE",
                "LUSK_SCALAR_TEST_USER", "PGPASSFILE")
  env <- Sys.getenv(required, unset = "")
  database <- Sys.getenv("LUSK_SCALAR_TEST_DATABASE", unset = "")
  if (any(!nzchar(env)) || !file.exists(Sys.getenv("PGPASSFILE", unset = "")) ||
      !startsWith(database, "lusk_it_") || identical(database, "lusk") ||
      !identical(database, "lusk_it_contract"))
    testthat::skip("guarded Cellule proof requires explicit lusk_it_* DSNs and private PGPASSFILE")
  if (Sys.getenv("LUSK_SCALAR_TEST_CLEANUP", unset = "") != "1")
    testthat::skip("set LUSK_SCALAR_TEST_CLEANUP=1 for the non-retained Cellule proof")
  list(host = env[["LUSK_SCALAR_TEST_HOST"]],
       port = suppressWarnings(as.integer(Sys.getenv("LUSK_SCALAR_TEST_PORT", "5432"))),
       dbname = database, user = env[["LUSK_SCALAR_TEST_USER"]],
       passfile = normalizePath(Sys.getenv("PGPASSFILE"), winslash = "/", mustWork = TRUE))
}

.guarded_cellules_connect <- function() {
  cfg <- .guarded_cellules_config()
  con <- DBI::dbConnect(RPostgres::Postgres(), dbname = cfg$dbname, host = cfg$host,
                        port = cfg$port, user = cfg$user, passfile = cfg$passfile,
                        connect_timeout = 5)
  identite <- DBI::dbGetQuery(con, "SELECT current_database() AS db, current_user AS usr")
  if (!identical(identite$db[[1L]], "lusk_it_contract") ||
      !identical(identite$usr[[1L]], "lusk_it_contract_pub")) {
    DBI::dbDisconnect(con)
    testthat::skip("guarded Cellule proof requires the lusk_it_contract test role")
  }
  con
}

# The reference is published by the EXISTING reference publisher, exactly as the
# retained path does; `apply` only reads its marker.
.guarded_cellules_schema <- function(con) {
  .guarded_schema_build(con, "it_cellules_", function(schema) {
    base <- artefacts_fixture_reference()$rows
    rows <- data.frame(territory_id = base$territory_id,
      territory_type = base$territory_type, name = base$territory_id,
      department_id = rep(NA_character_, nrow(base)), epci_id = base$epci_id,
      density_class_code = base$density_class_code,
      density_class_label = base$density_class_code,
      littoral_code = rep(NA_character_, nrow(base)),
      littoral_classement_source = rep(NA_character_, nrow(base)),
      stringsAsFactors = FALSE)
    publish_territory_reference_projection(
      list(rows = rows, content_version = artefacts_fixture_reference()$content_version),
      territory_reference_postgres_adapter(con))
    schema
  })$value
}

# ONE scalar artefact (densite by default), built exactly as the splitter builds
# it: the package's bounded scalar projection, the producer's own comparison, and
# the Cellule grain derived by the artefact writer (never by the test).
.guarded_cellules_artefact <- function(root, values = c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30),
                                       id = "densite") {
  source_id <- paste0("src_", id)
  projection <- artefacts_fixture_scalar_indicator(id, source_id, values)
  projection$descriptors$label <- paste("Indicateur", id)
  projection$descriptors$unit <- "hab/km2"
  reference <- artefacts_fixture_reference()
  comparison <- comparaison_scalaire_ressource(projection, id, reference)
  contenu <- contenu_artefact(
    faits_forme(REGISTRE_FORMES_RESSOURCE[["scalar"]], projection),
    projection$descriptors, projection$provenance, comparison)
  digests <- artefacts_fixture_digests(source_id)
  version <- version_artefact(contenu)
  ecrit <- ecrire_artefact_ressource(id, "scalar", contenu,
    digests_lignage = digests_lignage_ressource(source_id, digests),
    root = root, cellules = cellules_artefact(id, "scalar", version, contenu))
  list(version = ecrit$version, reference = reference, projection = projection,
       artefact = lire_artefact_ressource(id, ecrit$version, root = root),
       lock = stats::setNames(list(list(sha256 = paste0("sha256-", source_id),
                                        acquired_at = "2026-01-01")), source_id))
}

.guarded_cellules_nombre <- function(con, sql, ...) {
  params <- list(...)
  valeur <- if (length(params)) DBI::dbGetQuery(con, sql, params = params) else
    DBI::dbGetQuery(con, sql)
  as.numeric(valeur[[1L]][[1L]])
}

# ONE declared profile (structure_age, detail x sex) built exactly as the
# splitter builds it: the dense fixture over the reference communes, the
# producer's own comparison, and the Cellule grain derived by the artefact
# writer. The grain is added to the already written artefact (add-only).
.guarded_profil_artefact <- function(root) {
  reference <- artefacts_fixture_reference()
  communes <- reference$rows[reference$rows$territory_type == "commune",
    c("territory_id", "territory_type")]
  fixture <- artefacts_fixture_profile_artefact(root = root, owner = "structure_age",
    comparison_scalar = NULL, territories = communes, sexes = c("F", "M"),
    label = "Structure par âge")
  cellules <- cellules_artefact(fixture$ressource, "declared_profile",
                               fixture$version, fixture$artefact$contenu)
  ecrire_artefact_ressource(fixture$ressource, "declared_profile",
    fixture$artefact$contenu, digests_lignage = fixture$artefact$digests_lignage,
    root = root, cellules = cellules)
  c(fixture, list(cellules = cellules))
}

# The scalar shape's OWN serving row sets, indicator-scoped, with the columns a
# writer stamps (never a fact of the version: `published_at`) left out. Two
# publications of the SAME artefact must leave this list identical — that is what
# « the legacy tables hold exactly the facts they held » means for a shape
# adapter, and it is the whole round trip's assertion.
.guarded_cellules_lignes_forme <- function(con, id = "densite") {
  lire <- function(sql) {
    lignes <- DBI::dbGetQuery(con, sql, params = list(id))
    rownames(lignes) <- NULL
    lignes
  }
  list(
    descriptor = lire(paste0(
      "SELECT indicator_id,theme_id,label,unit,direction,comparison_facet,",
      "allowed_levels::text AS allowed_levels,denominator_semantics,completeness,",
      "descriptor_version FROM scalar_descriptor WHERE indicator_id=$1")),
    descriptor_source = lire(paste0(
      "SELECT indicator_id,source_id FROM scalar_descriptor_source ",
      "WHERE indicator_id=$1 ORDER BY source_id")),
    observations = lire(paste0(
      "SELECT indicator_id,territory_id,territory_type,value,status,support_count,",
      "denominator_count FROM scalar_observation WHERE indicator_id=$1 ",
      "ORDER BY territory_id")),
    observation_source = lire(paste0(
      "SELECT indicator_id,territory_id,source_id,vintage_id FROM scalar_observation_source ",
      "WHERE indicator_id=$1 ORDER BY territory_id,source_id,vintage_id")),
    comparison_group = lire(paste0(
      "SELECT comparison_context,group_id,territory_type,indicator_id,statistic,median,",
      "member_count,eligible_count,missing_count,lineage_source_count ",
      "FROM scalar_comparison_group WHERE indicator_id=$1 ",
      "ORDER BY comparison_context,group_id,territory_type")),
    comparison_territory = lire(paste0(
      "SELECT comparison_context,group_id,territory_type,indicator_id,territory_id,value,",
      "status,rank,tie_count,rank_size FROM scalar_comparison_territory ",
      "WHERE indicator_id=$1 ORDER BY comparison_context,group_id,territory_type,territory_id")),
    comparison_lineage = lire(paste0(
      "SELECT comparison_family,comparison_context,group_id,territory_type,facet_id,",
      "source_id,vintage_id,comparison_content_version FROM comparison_source_lineage ",
      "WHERE comparison_family='scalar' AND facet_id=$1 ",
      "ORDER BY comparison_context,group_id,territory_type,source_id,vintage_id")),
    marker = lire(paste0(
      "SELECT indicator_id,content_version,scalar_content_version,",
      "reference_content_version,group_row_count,territory_row_count,lineage_row_count ",
      "FROM scalar_resource_comparison_publication WHERE indicator_id=$1")),
    discovery = lire(paste0(
      "SELECT resource_id,publication_resource_id,content_version,descriptor::text AS descriptor ",
      "FROM resource_publication_descriptor WHERE publication_resource_id=$1"))
  )
}

test_that("guarded: apply publishes the artefact into the Cellule store, fact for fact", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_cellules_artefact(root)
  expect_true(is.list(fixture$artefact$cellules))

  apply_publication("densite", root = root, registre = fixture$lock, con = con,
                    to_cellules = "densite")

  registre <- DBI::dbGetQuery(con, paste0(
    "SELECT shape,storage,content_version,reference_content_version,retired ",
    "FROM resource_publication WHERE resource_id='densite'"))
  expect_identical(registre$shape[[1L]], "scalar")
  expect_identical(registre$storage[[1L]], "cellule")
  expect_identical(registre$content_version[[1L]], fixture$version)
  expect_identical(registre$reference_content_version[[1L]],
                   fixture$reference$content_version)
  expect_false(registre$retired[[1L]])

  # The declared packed axis: one position for a resource with no axis, and the
  # Bloc's cardinality references it (the foreign key makes another length
  # impossible at rest).
  descripteur_axe <- DBI::dbGetQuery(con, paste0(
    "SELECT axis_length,packed_axis::text AS packed_axis,",
    "filterable_measures::text AS filterable_measures FROM cellule_resource_descriptor ",
    "WHERE resource_id='densite'"))
  expect_identical(descripteur_axe$axis_length[[1L]], 1L)
  expect_identical(descripteur_axe$packed_axis[[1L]], "[{}]")
  expect_identical(descripteur_axe$filterable_measures[[1L]], "{}")
  expect_equal(.guarded_cellules_nombre(con, paste0(
    "SELECT count(*) FROM cellule_bloc f WHERE f.resource_id='densite' AND NOT EXISTS ",
    "(SELECT 1 FROM cellule_resource_descriptor d WHERE d.resource_id=f.resource_id ",
    "AND d.content_version=f.content_version AND d.axis_length=f.axis_length)")), 0)

  # Facts: exactly the shape adapter's own rows, at position 1 of each Bloc.
  rows <- projeter_artefact_scalaire(fixture$artefact)
  faits <- DBI::dbGetQuery(con, paste0(
    "SELECT target_id,target_type,values[1] AS value,",
    "cellule_statut_nom(statuses[1]) AS status,reasons,",
    "support_count,denominator_count ",
    "FROM cellule_bloc WHERE resource_id='densite' AND content_version=$1 ",
    "ORDER BY target_type,target_id"), params = list(fixture$version))
  attendus <- rows$observations[order(rows$observations$territory_type,
                                      rows$observations$territory_id), , drop = FALSE]
  rownames(attendus) <- NULL
  expect_equal(nrow(faits), nrow(attendus))
  expect_identical(faits$target_id, as.character(attendus$territory_id))
  expect_identical(faits$target_type, as.character(attendus$territory_type))
  expect_equal(faits$value, as.numeric(attendus$value))
  expect_identical(faits$status, as.character(attendus$status))
  expect_true(all(is.na(faits$reasons)))
  expect_equal(as.numeric(faits$support_count), as.numeric(attendus$support_count))
  expect_equal(as.numeric(faits$denominator_count),
               as.numeric(attendus$denominator_count))

  # Provenance: per Bloc, many-to-many, exactly the artefact's own pairs.
  sources <- DBI::dbGetQuery(con, paste0(
    "SELECT target_id,source_id,vintage_id FROM cellule_bloc_source ",
    "WHERE resource_id='densite' ORDER BY target_id,source_id,vintage_id"))
  attendues <- rows$provenance[order(rows$provenance$territory_id), , drop = FALSE]
  expect_equal(nrow(sources), nrow(attendues))
  expect_identical(sources$target_id, as.character(attendues$territory_id))
  expect_identical(sources$source_id, as.character(attendues$source_id))
  expect_identical(sources$vintage_id, as.character(attendues$vintage_id))
  # A Bloc never exists without a source vintage.
  expect_equal(.guarded_cellules_nombre(con, paste0(
    "SELECT count(*) FROM cellule_bloc f WHERE f.resource_id='densite' AND NOT EXISTS ",
    "(SELECT 1 FROM cellule_bloc_source s WHERE s.resource_id=f.resource_id ",
    "AND s.content_version=f.content_version AND s.target_id=f.target_id ",
    "AND s.bloc_key=f.bloc_key)")), 0)

  # The producer-computed comparison, packed at position 1.
  groupes <- DBI::dbGetQuery(con, paste0(
    "SELECT comparison_context,group_id,cohort_type,statistic,",
    "statistic_values[1] AS statistic_value,",
    "member_count,eligible_count,missing_count,lineage_source_count ",
    "FROM cellule_comparison_group WHERE resource_id='densite' ",
    "ORDER BY comparison_context,group_id,cohort_type"))
  groupes_attendus <- rows$comparison$groups[order(rows$comparison$groups$comparison_context,
    rows$comparison$groups$group_id, rows$comparison$groups$territory_type), , drop = FALSE]
  rownames(groupes_attendus) <- NULL
  expect_equal(nrow(groupes), nrow(groupes_attendus))
  expect_identical(groupes$comparison_context,
                   as.character(groupes_attendus$comparison_context))
  expect_identical(groupes$group_id, as.character(groupes_attendus$group_id))
  expect_identical(groupes$cohort_type, as.character(groupes_attendus$territory_type))
  expect_identical(groupes$statistic, as.character(groupes_attendus$statistic))
  expect_equal(groupes$statistic_value, as.numeric(groupes_attendus$median))
  expect_equal(groupes$member_count, as.integer(groupes_attendus$member_count))
  expect_equal(groupes$eligible_count, as.integer(groupes_attendus$eligible_count))
  expect_equal(groupes$missing_count, as.integer(groupes_attendus$missing_count))
  expect_equal(groupes$lineage_source_count,
               as.integer(groupes_attendus$lineage_source_count))

  territoires <- DBI::dbGetQuery(con, paste0(
    "SELECT comparison_context,group_id,cohort_type,territory_id,",
    "values[1] AS value,cellule_statut_nom(statuses[1]) AS status,",
    "ranks[1] AS rank,tie_counts[1] AS tie_count,rank_sizes[1] AS rank_size ",
    "FROM cellule_comparison_territory WHERE resource_id='densite' ",
    "ORDER BY comparison_context,group_id,cohort_type,territory_id"))
  territoires_attendus <- rows$comparison$territories[order(
    rows$comparison$territories$comparison_context,
    rows$comparison$territories$group_id, rows$comparison$territories$territory_type,
    rows$comparison$territories$territory_id), , drop = FALSE]
  rownames(territoires_attendus) <- NULL
  expect_equal(nrow(territoires), nrow(territoires_attendus))
  expect_identical(territoires$territory_id,
                   as.character(territoires_attendus$territory_id))
  expect_equal(territoires$value, as.numeric(territoires_attendus$value))
  expect_identical(territoires$status, as.character(territoires_attendus$status))
  expect_equal(territoires$rank, as.integer(territoires_attendus$rank))
  expect_equal(territoires$tie_count, as.integer(territoires_attendus$tie_count))
  expect_equal(territoires$rank_size, as.integer(territoires_attendus$rank_size))

  lignage <- DBI::dbGetQuery(con, paste0(
    "SELECT comparison_context,group_id,cohort_type,source_id,vintage_id ",
    "FROM cellule_comparison_source WHERE resource_id='densite' ",
    "ORDER BY comparison_context,group_id,cohort_type,source_id,vintage_id"))
  expect_equal(nrow(lignage), nrow(rows$comparison$lineage))

  # The descriptor the reader projects is the artefact's own descriptor grain,
  # with the version's declared Règle d'absence.
  descripteur <- DBI::dbGetQuery(con, paste0(
    "SELECT descriptor->>'label' AS label,descriptor->>'unit' AS unit,",
    "descriptor->>'descriptor_version' AS version,descriptor->>'theme_id' AS theme,",
    "absence_rule FROM cellule_resource_descriptor WHERE resource_id='densite'"))
  expect_identical(descripteur$label[[1L]], "Indicateur densite")
  expect_identical(descripteur$unit[[1L]], "hab/km2")
  expect_identical(descripteur$version[[1L]], "densite-descriptor-v1")
  expect_identical(descripteur$theme[[1L]], "demographie")
  expect_identical(descripteur$absence_rule[[1L]], "missing")

  # The grain is add-only: two extra files, and the content manifest never lists
  # them (ADR-0049 §5).
  dossier <- file.path(root, "densite", fixture$version)
  expect_true(file.exists(file.path(dossier, "cellules.rds")))
  expect_true(file.exists(file.path(dossier, "cellules-manifest.json")))
  expect_false("cellules.rds" %in% unlist(jsonlite::fromJSON(
    file.path(dossier, "manifest.json"), simplifyVector = FALSE)$files))

  # The shape's tables stay empty: the registry decided the store.
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM scalar_observation"), 0)
  expect_equal(nrow(DBI::dbGetQuery(con,
    "SELECT * FROM resource_publication_event WHERE resource_id='densite'")), 1L)
})

test_that("guarded: apply publishes a declared profile into the Cellule store, position for position", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_profil_artefact(root)
  expect_true(is.list(fixture$cellules))

  apply_publication("structure_age", root = root, registre = fixture$lock, con = con,
                    to_cellules = "structure_age")

  registre <- DBI::dbGetQuery(con, paste0(
    "SELECT shape,storage,content_version FROM resource_publication ",
    "WHERE resource_id='structure_age'"))
  expect_identical(registre$shape[[1L]], "declared_profile")
  expect_identical(registre$storage[[1L]], "cellule")
  expect_identical(registre$content_version[[1L]], fixture$version)

  # The declared packed axis: detail x sex, one entry per position.
  descripteur <- DBI::dbGetQuery(con, paste0(
    "SELECT axis_length,packed_axis::text AS packed_axis,descriptor::text AS descriptor ",
    "FROM cellule_resource_descriptor WHERE resource_id='structure_age'"))
  expect_identical(descripteur$axis_length[[1L]], 4L)
  axe <- jsonlite::fromJSON(descripteur$packed_axis[[1L]], simplifyVector = FALSE)
  expect_identical(axe, list(list(detail = "d1", sex = "F"),
    list(detail = "d1", sex = "M"), list(detail = "d2", sex = "F"),
    list(detail = "d2", sex = "M")))
  lu <- jsonlite::fromJSON(descripteur$descriptor[[1L]])
  expect_identical(lu$detail_axis$detail, c("d1", "d2"))
  expect_identical(lu$sex_axis$sex, c("F", "M"))

  # Every Bloc position is written, exactly as the converter built it.
  blocs_db <- DBI::dbGetQuery(con, paste0(
    "SELECT f.target_id,f.target_type,f.bloc_key,f.axis_length,e.ord::int AS position,",
    "e.value,cellule_statut_nom(e.code) AS status FROM cellule_bloc f ",
    "CROSS JOIN LATERAL unnest(f.values,f.statuses) WITH ORDINALITY AS e(value,code,ord) ",
    "WHERE f.resource_id='structure_age' ORDER BY f.target_id,position"))
  blocs <- fixture$cellules$cellule_bloc
  blocs_attendus <- do.call(rbind, lapply(seq_len(nrow(blocs)), function(i)
    data.frame(target_id = blocs$target_id[[i]], target_type = blocs$target_type[[i]],
      bloc_key = blocs$bloc_key[[i]], axis_length = blocs$axis_length[[i]],
      position = seq_along(blocs$values[[i]]),
      value = as.numeric(blocs$values[[i]]),
      status = names(CELLULE_STATUT_CODES)[as.integer(blocs$statuses[[i]])],
      stringsAsFactors = FALSE)))
  blocs_attendus <- blocs_attendus[order(blocs_attendus$target_id,
                                        blocs_attendus$position), , drop = FALSE]
  rownames(blocs_attendus) <- NULL
  rownames(blocs_db) <- NULL
  expect_identical(blocs_db$target_id, blocs_attendus$target_id)
  expect_identical(blocs_db$target_type, blocs_attendus$target_type)
  expect_identical(blocs_db$bloc_key, blocs_attendus$bloc_key)
  expect_equal(blocs_db$axis_length, blocs_attendus$axis_length)
  expect_equal(blocs_db$value, blocs_attendus$value)
  expect_identical(blocs_db$status, blocs_attendus$status)

  # Every group position is written (statistic array per declared position).
  groupes_db <- DBI::dbGetQuery(con, paste0(
    "SELECT g.comparison_context,g.group_id,g.cohort_type,e.ord::int AS position,",
    "e.value,g.member_count,g.eligible_count,g.missing_count,g.lineage_source_count ",
    "FROM cellule_comparison_group g ",
    "CROSS JOIN LATERAL unnest(g.statistic_values) WITH ORDINALITY AS e(value,ord) ",
    "WHERE g.resource_id='structure_age' ",
    "ORDER BY g.comparison_context,g.group_id,g.cohort_type,position"))
  groupes <- fixture$cellules$cellule_comparison_group
  groupes_attendus <- do.call(rbind, lapply(seq_len(nrow(groupes)), function(i)
    data.frame(comparison_context = groupes$comparison_context[[i]],
      group_id = groupes$group_id[[i]], cohort_type = groupes$cohort_type[[i]],
      position = seq_along(groupes$statistic_values[[i]]),
      value = as.numeric(groupes$statistic_values[[i]]),
      member_count = groupes$member_count[[i]],
      eligible_count = groupes$eligible_count[[i]],
      missing_count = groupes$missing_count[[i]],
      lineage_source_count = groupes$lineage_source_count[[i]])))
  groupes_attendus <- groupes_attendus[order(groupes_attendus$comparison_context,
    groupes_attendus$group_id, groupes_attendus$cohort_type,
    groupes_attendus$position), , drop = FALSE]
  rownames(groupes_attendus) <- NULL
  rownames(groupes_db) <- NULL
  expect_identical(groupes_db$comparison_context, groupes_attendus$comparison_context)
  expect_identical(groupes_db$group_id, groupes_attendus$group_id)
  expect_identical(groupes_db$cohort_type, groupes_attendus$cohort_type)
  expect_identical(groupes_db$position, groupes_attendus$position)
  expect_equal(groupes_db$value, groupes_attendus$value)
  expect_equal(groupes_db$member_count, groupes_attendus$member_count)
  expect_equal(groupes_db$eligible_count, groupes_attendus$eligible_count)
  expect_equal(groupes_db$missing_count, groupes_attendus$missing_count)
  expect_equal(groupes_db$lineage_source_count, groupes_attendus$lineage_source_count)

  # Every territory position is written, all five arrays aligned.
  territoires_db <- DBI::dbGetQuery(con, paste0(
    "SELECT t.comparison_context,t.group_id,t.cohort_type,t.territory_id,",
    "e.ord::int AS position,e.value,cellule_statut_nom(e.code) AS status,e.rank,",
    "e.tie_count,e.rank_size FROM cellule_comparison_territory t ",
    "CROSS JOIN LATERAL unnest(t.values,t.statuses,t.ranks,t.tie_counts,t.rank_sizes) ",
    "WITH ORDINALITY AS e(value,code,rank,tie_count,rank_size,ord) ",
    "WHERE t.resource_id='structure_age' ",
    "ORDER BY t.comparison_context,t.group_id,t.cohort_type,t.territory_id,position"))
  territoires <- fixture$cellules$cellule_comparison_territory
  territoires_attendus <- do.call(rbind, lapply(seq_len(nrow(territoires)), function(i)
    data.frame(comparison_context = territoires$comparison_context[[i]],
      group_id = territoires$group_id[[i]], cohort_type = territoires$cohort_type[[i]],
      territory_id = territoires$territory_id[[i]],
      position = seq_along(territoires$values[[i]]),
      value = as.numeric(territoires$values[[i]]),
      status = names(CELLULE_STATUT_CODES)[as.integer(territoires$statuses[[i]])],
      rank = as.integer(territoires$ranks[[i]]),
      tie_count = as.integer(territoires$tie_counts[[i]]),
      rank_size = as.integer(territoires$rank_sizes[[i]]))))
  ordre <- order(territoires_attendus$comparison_context, territoires_attendus$group_id,
    territoires_attendus$cohort_type, territoires_attendus$territory_id,
    territoires_attendus$position)
  territoires_attendus <- territoires_attendus[ordre, , drop = FALSE]
  rownames(territoires_attendus) <- NULL
  rownames(territoires_db) <- NULL
  expect_identical(territoires_db$territory_id, territoires_attendus$territory_id)
  expect_identical(territoires_db$position, territoires_attendus$position)
  expect_equal(territoires_db$value, territoires_attendus$value)
  expect_identical(territoires_db$status, territoires_attendus$status)
  expect_equal(territoires_db$rank, territoires_attendus$rank)
  expect_equal(territoires_db$tie_count, territoires_attendus$tie_count)
  expect_equal(territoires_db$rank_size, territoires_attendus$rank_size)

  # Lineage is stored per Bloc, one row per source/vintage.
  lignage_db <- DBI::dbGetQuery(con, paste0(
    "SELECT comparison_context,group_id,cohort_type,source_id,vintage_id ",
    "FROM cellule_comparison_source WHERE resource_id='structure_age'"))
  lignage <- fixture$cellules$cellule_comparison_source
  expect_setequal(paste(lignage_db$comparison_context, lignage_db$group_id,
                        lignage_db$cohort_type, lignage_db$source_id,
                        lignage_db$vintage_id),
                  paste(lignage$comparison_context, lignage$group_id,
                        lignage$cohort_type, lignage$source_id, lignage$vintage_id))

  # The registry decided the store: the profile's legacy tables stay empty.
  for (table in c("profile_descriptor", "profile_descriptor_source", "profile_axis",
                  "profile_observation", "profile_observation_source",
                  "profile_comparison_group", "profile_comparison_territory",
                  "profile_resource_comparison_publication"))
    expect_equal(.guarded_cellules_nombre(con,
      paste0("SELECT count(*) FROM ", table)), 0, info = table)
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM comparison_source_lineage WHERE comparison_family='profile'"), 0)
})

test_that("guarded: only the live version is stored", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  premier <- .guarded_cellules_artefact(root)
  apply_publication("densite", root = root, registre = premier$lock, con = con,
                    to_cellules = "densite")
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM cellule_bloc"), nrow(premier$projection$facts))

  second <- .guarded_cellules_artefact(root, c(11, 11, 6, 4, NA, 101, 51, 9, 9, 31))
  expect_false(identical(second$version, premier$version))
  # Une ressource déjà déplacée y RESTE : sans le drapeau, `apply` garde son magasin.
  apply_publication("densite", root = root, registre = second$lock, con = con)
  expect_identical(DBI::dbGetQuery(con,
    "SELECT storage FROM resource_publication WHERE resource_id='densite'")$storage[[1L]],
    "cellule")

  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(DISTINCT content_version) FROM cellule_bloc"), 1)
  expect_equal(.guarded_cellules_nombre(con, paste0(
    "SELECT count(*) FROM cellule_bloc WHERE content_version<>$1"),
    second$version), 0)
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM cellule_bloc"), nrow(second$projection$facts))
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(DISTINCT content_version) FROM cellule_comparison_group"), 1)
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(DISTINCT content_version) FROM cellule_resource_descriptor"), 1)

  # Retirement removes the rows and keeps the append-only receipt.
  apply_publication("densite", retire = TRUE, root = root, registre = second$lock,
                    con = con)
  for (table in CELLULE_TABLES)
    expect_equal(.guarded_cellules_nombre(con,
      paste0("SELECT count(*) FROM ", table)), 0, info = table)
  expect_true(DBI::dbGetQuery(con, paste0(
    "SELECT retired FROM resource_publication WHERE resource_id='densite'"))$retired[[1L]])
  expect_true(.guarded_cellules_nombre(con, paste0(
    "SELECT count(*) FROM resource_publication_event ",
    "WHERE resource_id='densite' AND operation='retire'")) >= 1)
})

test_that("guarded: the store enforces the per-element law of a Bloc", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')), add = TRUE,
          after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_cellules_artefact(root)
  apply_publication("densite", root = root, registre = fixture$lock, con = con,
                    to_cellules = "densite")
  version <- fixture$version
  # RPostgres warns when a statement after a failed one opens a new result set;
  # the refusal itself is what this test asserts.
  refus <- function(sql) suppressWarnings(DBI::dbExecute(con, sql, params = list(version)))
  ins <- function(id, colonnes) paste0(
    "INSERT INTO cellule_bloc(resource_id,content_version,bloc_key,target_id,",
    "target_type,axis_length,", colonnes, ") VALUES('densite',$1,'0','", id,
    "','commune',1,")

  # Lengths equal the declared packed-axis cardinality (axis_length = 1).
  expect_error(refus(paste0(ins("c9", "values,statuses"),
    "ARRAY[1,2]::double precision[],ARRAY[1,1]::smallint[] )")),
    "violates check constraint")
  # A value exists if and only if the Cellule is measured.
  expect_error(refus(paste0(ins("c9", "values,statuses"),
    "ARRAY[NULL]::double precision[],ARRAY[1]::smallint[] )")),
    "violates check constraint")
  expect_error(refus(paste0(ins("c9", "values,statuses"),
    "ARRAY[12]::double precision[],ARRAY[3]::smallint[] )")),
    "violates check constraint")
  # Non-finite measured values are refused (NULL value + measured already above).
  expect_error(refus(paste0(ins("c9", "values,statuses"),
    "ARRAY['NaN'::float8],ARRAY[1]::smallint[] )")),
    "violates check constraint")
  expect_error(refus(paste0(ins("c9", "values,statuses"),
    "ARRAY['Infinity'::float8],ARRAY[1]::smallint[] )")),
    "violates check constraint")
  # The Statut de Cellule is one closed set, with no NULL element.
  expect_error(refus(paste0(ins("c9", "values,statuses"),
    "ARRAY[NULL]::double precision[],ARRAY[9]::smallint[] )")),
    "violates check constraint")
  expect_error(refus(paste0(ins("c9", "values,statuses"),
    "ARRAY[NULL]::double precision[],ARRAY[NULL]::smallint[] )")),
    "violates check constraint")
  # Exactly one typed value array.
  expect_error(refus(paste0(ins("c9", "values,values_boolean,statuses"),
    "ARRAY[12]::double precision[],ARRAY[true]::boolean[],ARRAY[1]::smallint[] )")),
    "violates check constraint")
  # A membership is a boolean value, and it is accepted (with its source vintage).
  suppressWarnings(DBI::dbWithTransaction(con, {
    DBI::dbExecute(con, paste0(ins("c10", "values_boolean,statuses"),
      "ARRAY[true]::boolean[],ARRAY[1]::smallint[] )"), params = list(version))
    DBI::dbExecute(con, paste0(
      "INSERT INTO cellule_bloc_source(resource_id,content_version,target_type,target_id,bloc_key,",
      "source_id,vintage_id) VALUES('densite',$1,'commune','c10','0','src_densite','2020')"),
      params = list(version))
  }))
  expect_true(suppressWarnings(DBI::dbGetQuery(con, paste0(
    "SELECT values_boolean[1] AS membre FROM cellule_bloc WHERE resource_id='densite' ",
    "AND target_id='c10'")))$membre[[1L]])

  # A reason must be non-blank and one per position.
  expect_error(refus(paste0(ins("c9", "values,statuses,reasons"),
    "ARRAY[NULL]::double precision[],ARRAY[2]::smallint[],ARRAY['  ']::text[] )")),
    "violates check constraint")

  # The Règle d'absence is a closed, typed column on the version's descriptor.
  expect_error(suppressWarnings(DBI::dbExecute(con, paste0(
    "UPDATE cellule_resource_descriptor SET absence_rule='peut_etre' ",
    "WHERE resource_id='densite'"))), "violates check constraint")

  # A Bloc that exists carries at least one source vintage: the constraint
  # trigger is deferred, so it fires when the writing transaction commits.
  expect_error(suppressWarnings(DBI::dbWithTransaction(con, DBI::dbExecute(con, paste0(
    ins("c9", "values,statuses"),
    "ARRAY[12]::double precision[],ARRAY[1]::smallint[] )"),
    params = list(version)))), "source-vintage")

  # An explicit status may carry a reason, and an absent value stays absent.
  DBI::dbWithTransaction(con, {
    DBI::dbExecute(con, paste0(ins("c9", "values,statuses,reasons"),
      "ARRAY[NULL]::double precision[],ARRAY[2]::smallint[],",
      "ARRAY['secret statistique']::text[] )"), params = list(version))
    DBI::dbExecute(con, paste0(
      "INSERT INTO cellule_bloc_source(resource_id,content_version,target_type,target_id,bloc_key,",
      "source_id,vintage_id) VALUES('densite',$1,'commune','c9','0','src_densite','2020')"),
      params = list(version))
  })
  motif <- suppressWarnings(DBI::dbGetQuery(con, paste0(
    "SELECT cellule_statut_nom(statuses[1]) AS status,reasons[1] AS reason,",
    "values[1] AS value FROM cellule_bloc WHERE resource_id='densite' ",
    "AND target_id='c9'")))
  expect_identical(motif$status[[1L]], "suppressed")
  expect_identical(motif$reason[[1L]], "secret statistique")
  expect_true(is.na(motif$value[[1L]]))
})

test_that("guarded: the switch-over is an explicit per-resource decision", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  a <- .guarded_cellules_artefact(root, id = "indicateur_a")
  b <- .guarded_cellules_artefact(root, c(2, 4, 6, 8, 10, 20, 40, 1, 2, 3),
                                  id = "indicateur_b")
  registre <- c(a$lock, b$lock)

  # Two scalars, the flag for ONE of them: only that one moves.
  apply_publication(c("indicateur_a", "indicateur_b"), root = root,
                    registre = registre, con = con, to_cellules = "indicateur_a")
  etat <- DBI::dbGetQuery(con, paste0(
    "SELECT resource_id,storage FROM resource_publication ORDER BY resource_id"))
  expect_identical(etat$resource_id, c("indicateur_a", "indicateur_b"))
  expect_identical(etat$storage, c("cellule", "legacy"))
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM cellule_bloc WHERE resource_id='indicateur_b'"), 0)
  expect_true(.guarded_cellules_nombre(con, paste0(
    "SELECT count(*) FROM scalar_observation WHERE indicator_id='indicateur_b'")) > 0)

  # Re-publishing WITHOUT the flag keeps each resource where it is.
  a2 <- .guarded_cellules_artefact(root, c(1, 1, 1, 1, NA, 1, 1, 1, 1, 1),
                                   id = "indicateur_a")
  b2 <- .guarded_cellules_artefact(root, c(3, 5, 7, 9, 11, 21, 41, 2, 3, 4),
                                   id = "indicateur_b")
  apply_publication(c("indicateur_a", "indicateur_b"), root = root,
                    registre = c(a2$lock, b2$lock), con = con)
  apres <- DBI::dbGetQuery(con, paste0(
    "SELECT resource_id,storage FROM resource_publication ORDER BY resource_id"))
  expect_identical(apres$storage, c("cellule", "legacy"))
  expect_identical(DBI::dbGetQuery(con, paste0(
    "SELECT content_version FROM resource_publication WHERE resource_id='indicateur_a'"))
      $content_version[[1L]], a2$version)
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM cellule_bloc WHERE resource_id='indicateur_a'"),
    nrow(a2$projection$facts))

  # A flag on a resource whose artefact has no Cellule grain refuses, with zero writes.
  projection <- artefacts_fixture_scalar_indicator("indicateur_c", "src_c", 1:10)
  contenu_c <- contenu_artefact(
    faits_forme(REGISTRE_FORMES_RESSOURCE[["scalar"]], projection),
    projection$descriptors, projection$provenance,
    comparaison_scalaire_ressource(projection, "indicateur_c",
                                   artefacts_fixture_reference()))
  sans_grain <- ecrire_artefact_ressource("indicateur_c", "scalar", contenu_c,
    digests_lignage = artefacts_fixture_digests("src_c"), root = root)
  expect_false(file.exists(file.path(root, "indicateur_c", sans_grain$version,
                                     "cellules.rds")))
  err <- tryCatch(apply_publication("indicateur_c", root = root,
    registre = stats::setNames(list(list(sha256 = "sha256-src_c",
                                         acquired_at = "2026-01-01")), "src_c"),
    con = con, to_cellules = "indicateur_c"), error = identity)
  expect_s3_class(err, "erreur_apply")
  expect_identical(err$refus, "cellules_absentes")
  expect_equal(.guarded_cellules_nombre(con, paste0(
    "SELECT count(*) FROM resource_publication WHERE resource_id='indicateur_c'")), 0)
})

test_that("guarded: apply refuses a schema without migration 050", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_cellules_artefact(root)
  # A serving schema that predates migration 050: no store column, no store.
  DBI::dbExecute(con, "ALTER TABLE resource_publication DROP COLUMN storage")
  DBI::dbExecute(con, "DROP TABLE cellule_bloc_source, cellule_bloc,
    cellule_comparison_source, cellule_comparison_territory, cellule_comparison_group,
    cellule_resource_descriptor")
  avant <- DBI::dbGetQuery(con,
    "SELECT resource_id,shape,content_version,retired FROM resource_publication")
  err <- tryCatch(apply_publication("densite", root = root, registre = fixture$lock,
                                    con = con), error = identity)
  expect_s3_class(err, "erreur_apply")
  expect_identical(err$refus, "migration_050_absente")
  # Zero writes.
  expect_identical(DBI::dbGetQuery(con,
    "SELECT resource_id,shape,content_version,retired FROM resource_publication"), avant)
  expect_equal(.guarded_cellules_nombre(con, "SELECT count(*) FROM scalar_observation"), 0)
})

test_that("guarded: apply refuses a schema with the store column but no Bloc layout", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_cellules_artefact(root)
  # 050 is present (the storage column exists) but the Bloc layout is not.
  DBI::dbExecute(con, "DROP TABLE cellule_bloc_source, cellule_bloc CASCADE")
  avant <- DBI::dbGetQuery(con,
    "SELECT resource_id,shape,content_version,storage,retired FROM resource_publication")
  err <- tryCatch(apply_publication("densite", root = root, registre = fixture$lock,
                                    con = con, to_cellules = "densite"), error = identity)
  expect_s3_class(err, "erreur_apply")
  expect_identical(err$refus, "migration_051_absente")
  expect_identical(DBI::dbGetQuery(con,
    "SELECT resource_id,shape,content_version,storage,retired FROM resource_publication"),
    avant)
  expect_equal(.guarded_cellules_nombre(con, "SELECT count(*) FROM scalar_observation"), 0)
})

# The round trip of #1241: `--to-cellules` then `--to-legacy` must return a
# resource to the EXACT facts its shape's tables held, at the SAME version, with
# no Cellule left behind. This is the whole return statement of ADR-0050
# « Migration » (« switch-over ... must leave every fact identical »), read
# backwards.
test_that("guarded: --to-legacy returns densite to its shape's tables, fact for fact", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_cellules_artefact(root)

  # 1. The reference state: densite served by its shape's tables, as it has been
  #    since before the store existed.
  apply_publication("densite", root = root, registre = fixture$lock, con = con)
  avant <- .guarded_cellules_lignes_forme(con)
  expect_equal(nrow(avant$observations), 10L)
  expect_true(nrow(avant$comparison_group) > 0L)
  expect_equal(.guarded_cellules_nombre(con, "SELECT count(*) FROM cellule_bloc"), 0)

  # 2. The explicit switch-over (#1216), for THIS resource only.
  apply_publication("densite", root = root, registre = fixture$lock, con = con,
                    to_cellules = "densite")
  expect_identical(DBI::dbGetQuery(con, paste0(
    "SELECT storage FROM resource_publication WHERE resource_id='densite'"))$storage[[1L]],
    "cellule")
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM cellule_bloc WHERE resource_id='densite'"),
    nrow(avant$observations))

  # Make the abandoned shape rows observably NOT the artefact's facts, so the
  # return must REPLACE them rather than find them already in place: a silent
  # no-op has to fail this test. (ADR-0050 « Migration » also has the switch-over
  # delete its old rows; this ticket must not add a per-shape delete seam —
  # AGENTS.md « Resource-shape freeze » — so the stale rows are made here.)
  DBI::dbExecute(con, paste0(
    "UPDATE scalar_observation SET value=-1 ",
    "WHERE indicator_id='densite' AND status='measured'"))
  DBI::dbExecute(con, "DELETE FROM scalar_comparison_group WHERE indicator_id='densite'")

  # 3. The explicit return.
  apply_publication("densite", root = root, registre = fixture$lock, con = con,
                    to_legacy = "densite")

  registre <- DBI::dbGetQuery(con, paste0(
    "SELECT shape,storage,content_version,reference_content_version,retired ",
    "FROM resource_publication WHERE resource_id='densite'"))
  expect_identical(registre$shape[[1L]], "scalar")
  expect_identical(registre$storage[[1L]], "legacy")
  # The SAME artefact, at the SAME version: a return is not a republication.
  expect_identical(registre$content_version[[1L]], fixture$version)
  expect_identical(registre$reference_content_version[[1L]],
                   fixture$reference$content_version)
  expect_false(registre$retired[[1L]])

  # The shape's tables hold exactly the facts they held before the first switch.
  apres <- .guarded_cellules_lignes_forme(con)
  for (partie in names(avant)) expect_identical(apres[[partie]], avant[[partie]], info = partie)

  # The Cellule store holds NOTHING of densite: no dimension, fact, provenance,
  # comparison row or descriptor survives the return.
  for (table in CELLULE_TABLES)
    expect_equal(.guarded_cellules_nombre(con,
      paste0("SELECT count(*) FROM ", table, " WHERE resource_id='densite'")), 0,
      info = table)

  # Every step is a receipt: three applies, one version throughout.
  evenements <- DBI::dbGetQuery(con, paste0(
    "SELECT operation,old_content_version,new_content_version ",
    "FROM resource_publication_event WHERE resource_id='densite' ORDER BY event_id"))
  expect_identical(evenements$operation, rep("apply", 3L))
  expect_identical(evenements$new_content_version, rep(fixture$version, 3L))
})

test_that("guarded: --to-legacy populates shape tables that never held the resource", {
  # The rollback case #1241 exists for: a resource switched over before it was
  # ever published to its shape's tables must still come back fact for fact; the
  # return cannot rely on rows that survived the switch.
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_cellules_artefact(root)

  apply_publication("densite", root = root, registre = fixture$lock, con = con,
                    to_cellules = "densite")
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM scalar_observation"), 0)

  apply_publication("densite", root = root, registre = fixture$lock, con = con,
                    to_legacy = "densite")

  registre <- DBI::dbGetQuery(con, paste0(
    "SELECT storage,content_version FROM resource_publication ",
    "WHERE resource_id='densite'"))
  expect_identical(registre$storage[[1L]], "legacy")
  expect_identical(registre$content_version[[1L]], fixture$version)
  # The adapter's own rows, exactly as `apply` to the legacy store writes them.
  rows <- projeter_artefact_scalaire(fixture$artefact)$observations
  observations <- DBI::dbGetQuery(con, paste0(
    "SELECT territory_id,value,status FROM scalar_observation ",
    "WHERE indicator_id='densite' ORDER BY territory_id"))
  attendus <- rows[order(rows$territory_id), , drop = FALSE]
  rownames(attendus) <- NULL
  expect_identical(observations$territory_id, as.character(attendus$territory_id))
  expect_equal(observations$value, as.numeric(attendus$value))
  expect_identical(observations$status, as.character(attendus$status))
  for (table in CELLULE_TABLES)
    expect_equal(.guarded_cellules_nombre(con,
      paste0("SELECT count(*) FROM ", table, " WHERE resource_id='densite'")), 0,
      info = table)
})

test_that("guarded: --to-legacy refuses a resource already served by its shape's tables", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_cellules_artefact(root)
  apply_publication("densite", root = root, registre = fixture$lock, con = con)
  avant <- .guarded_cellules_lignes_forme(con)
  registre_avant <- DBI::dbGetQuery(con,
    "SELECT resource_id,shape,content_version,storage,retired FROM resource_publication")
  evenements_avant <- .guarded_cellules_nombre(con,
    "SELECT count(*) FROM resource_publication_event")

  # An already-legacy resource is a refused no-op, never a silent one.
  err <- tryCatch(apply_publication("densite", root = root, registre = fixture$lock,
                                    con = con, to_legacy = "densite"), error = identity)
  expect_s3_class(err, "erreur_apply")
  expect_identical(err$refus, "deja_legacy")
  expect_match(conditionMessage(err), "--to-legacy densite", fixed = TRUE)

  # Zero writes: not one row, not one receipt.
  expect_identical(.guarded_cellules_lignes_forme(con), avant)
  expect_identical(DBI::dbGetQuery(con,
    "SELECT resource_id,shape,content_version,storage,retired FROM resource_publication"),
    registre_avant)
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM resource_publication_event"), evenements_avant)
})

test_that("guarded: apply --to-cellules issues no ANALYZE and no permission warning for a non-owner role (#1320)", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_cellules_artefact(root)

  # Reproduce the live condition (#1320): tables are owned by the role that
  # built the schema (postgres in production), while apply runs as a different
  # role that can write but does not own them. Before the fix, apply ANALYZEd
  # rewritten tables and PostgreSQL refused with WARNING "permission denied to
  # analyze ..., skipping it" while apply still reported success.
  DBI::dbExecute(con, sprintf('GRANT USAGE ON SCHEMA "%s" TO lusk_it_contract_read', schema))
  DBI::dbExecute(con, sprintf(
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "%s" TO lusk_it_contract_read',
    schema))
  DBI::dbExecute(con, sprintf(
    'GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA "%s" TO lusk_it_contract_read',
    schema))

  cfg <- .guarded_cellules_config()
  con_pub <- DBI::dbConnect(RPostgres::Postgres(), dbname = cfg$dbname, host = cfg$host,
                            port = cfg$port, user = "lusk_it_contract_read",
                            passfile = cfg$passfile, connect_timeout = 5)
  on.exit(try(DBI::dbDisconnect(con_pub), silent = TRUE), add = TRUE)
  DBI::dbExecute(con_pub, sprintf('SET search_path TO "%s"', schema))

  analyse_avant <- as.numeric(DBI::dbGetQuery(con,
    "SELECT coalesce(sum(analyze_count), 0) AS n FROM pg_stat_user_tables WHERE schemaname = $1",
    params = list(schema))$n[[1]])

  avertissements <- character()
  withCallingHandlers(
    apply_publication("densite", root = root, registre = fixture$lock,
                      con = con_pub, to_cellules = "densite"),
    warning = function(w) {
      avertissements <<- c(avertissements, conditionMessage(w))
      invokeRestart("muffleWarning")
    },
    message = function(m) {
      if (grepl("permission denied to analyze|skipping it", conditionMessage(m)))
        avertissements <<- c(avertissements, conditionMessage(m))
    }
  )

  expect_false(any(grepl("permission denied to analyze|skipping it", avertissements)),
               info = paste(avertissements, collapse = " | "))

  analyse_apres <- as.numeric(DBI::dbGetQuery(con,
    "SELECT coalesce(sum(analyze_count), 0) AS n FROM pg_stat_user_tables WHERE schemaname = $1",
    params = list(schema))$n[[1]])
  expect_identical(analyse_apres, analyse_avant)

  registre <- DBI::dbGetQuery(con,
    "SELECT storage, content_version FROM resource_publication WHERE resource_id='densite'")
  expect_identical(registre$storage[[1L]], "cellule")
  expect_identical(registre$content_version[[1L]], fixture$version)
})
