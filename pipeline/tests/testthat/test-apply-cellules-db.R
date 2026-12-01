# Guarded proof of the Cellule store (#1216, ADR-0050) on the operator-owned
# lusk_it_contract database. NEVER connects to the serving database `lusk`.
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
    sql <- paste(readLines(testthat::test_path("..", "..", "..", "api", "schema.sql"),
                           warn = FALSE), collapse = "\n")
    for (statement in split_postgres_sql(sql)) DBI::dbExecute(con, statement)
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

# ONE densite artefact, built exactly as the splitter builds it: the package's
# bounded scalar projection, the producer's own comparison, and the Cellule grain
# derived by the artefact writer (never by the test).
.guarded_cellules_artefact <- function(root, values = c(10, 10, 5, 3, NA, 100, 50, 8, 8, 30)) {
  projection <- artefacts_fixture_scalar_indicator("densite", "src_densite", values)
  projection$descriptors$label <- "Densité de population"
  projection$descriptors$unit <- "hab/km2"
  reference <- artefacts_fixture_reference()
  comparison <- comparaison_scalaire_ressource(projection, "densite", reference)
  contenu <- contenu_artefact(
    faits_forme(REGISTRE_FORMES_RESSOURCE[["scalar"]], projection),
    projection$descriptors, projection$provenance, comparison)
  digests <- artefacts_fixture_digests("src_densite")
  version <- version_artefact(contenu)
  ecrit <- ecrire_artefact_ressource("densite", "scalar", contenu,
    digests_lignage = digests_lignage_ressource("src_densite", digests),
    root = root, cellules = cellules_artefact("densite", "scalar", version, contenu))
  list(version = ecrit$version, reference = reference, projection = projection,
       artefact = lire_artefact_ressource("densite", ecrit$version, root = root),
       lock = stats::setNames(list(list(sha256 = "sha256-src_densite",
                                        acquired_at = "2026-01-01")), "src_densite"))
}

.guarded_cellules_nombre <- function(con, sql, ...) {
  params <- list(...)
  valeur <- if (length(params)) DBI::dbGetQuery(con, sql, params = params) else
    DBI::dbGetQuery(con, sql)
  as.numeric(valeur[[1L]][[1L]])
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

  apply_publication("densite", root = root, registre = fixture$lock, con = con)

  registre <- DBI::dbGetQuery(con, paste0(
    "SELECT shape,storage,content_version,reference_content_version,retired ",
    "FROM resource_publication WHERE resource_id='densite'"))
  expect_identical(registre$shape[[1L]], "scalar")
  expect_identical(registre$storage[[1L]], "cellule")
  expect_identical(registre$content_version[[1L]], fixture$version)
  expect_identical(registre$reference_content_version[[1L]],
                   fixture$reference$content_version)
  expect_false(registre$retired[[1L]])

  # The declared dimension: one Cellule for a resource with no axes, and every
  # fact references it (the foreign key makes any other key impossible).
  dimension <- DBI::dbGetQuery(con, paste0(
    "SELECT cellule_key,coordinates::text AS coordinates FROM cellule_dimension ",
    "WHERE resource_id='densite'"))
  expect_equal(nrow(dimension), 1L)
  expect_identical(dimension$coordinates[[1L]], "{}")
  expect_equal(.guarded_cellules_nombre(con, paste0(
    "SELECT count(*) FROM cellule_fact f WHERE f.resource_id='densite' AND NOT EXISTS ",
    "(SELECT 1 FROM cellule_dimension d WHERE d.resource_id=f.resource_id ",
    "AND d.content_version=f.content_version AND d.cellule_key=f.cellule_key)")), 0)

  # Facts: exactly the shape adapter's own rows, keyed by target.
  rows <- projeter_artefact_scalaire(fixture$artefact)
  faits <- DBI::dbGetQuery(con, paste0(
    "SELECT target_id,target_type,value,status,reason,support_count,denominator_count ",
    "FROM cellule_fact WHERE resource_id='densite' AND content_version=$1 ",
    "ORDER BY target_type,target_id"), params = list(fixture$version))
  attendus <- rows$observations[order(rows$observations$territory_type,
                                      rows$observations$territory_id), , drop = FALSE]
  rownames(attendus) <- NULL
  expect_equal(nrow(faits), nrow(attendus))
  expect_identical(faits$target_id, as.character(attendus$territory_id))
  expect_identical(faits$target_type, as.character(attendus$territory_type))
  expect_equal(faits$value, as.numeric(attendus$value))
  expect_identical(faits$status, as.character(attendus$status))
  expect_true(all(is.na(faits$reason)))
  expect_equal(as.numeric(faits$support_count), as.numeric(attendus$support_count))
  expect_equal(as.numeric(faits$denominator_count),
               as.numeric(attendus$denominator_count))

  # Provenance: per Cellule, many-to-many, exactly the artefact's own pairs.
  sources <- DBI::dbGetQuery(con, paste0(
    "SELECT target_id,source_id,vintage_id FROM cellule_fact_source ",
    "WHERE resource_id='densite' ORDER BY target_id,source_id,vintage_id"))
  attendues <- rows$provenance[order(rows$provenance$territory_id), , drop = FALSE]
  expect_equal(nrow(sources), nrow(attendues))
  expect_identical(sources$target_id, as.character(attendues$territory_id))
  expect_identical(sources$source_id, as.character(attendues$source_id))
  expect_identical(sources$vintage_id, as.character(attendues$vintage_id))
  # A Cellule never exists without a source vintage.
  expect_equal(.guarded_cellules_nombre(con, paste0(
    "SELECT count(*) FROM cellule_fact f WHERE f.resource_id='densite' AND NOT EXISTS ",
    "(SELECT 1 FROM cellule_fact_source s WHERE s.resource_id=f.resource_id ",
    "AND s.content_version=f.content_version AND s.target_id=f.target_id ",
    "AND s.cellule_key=f.cellule_key)")), 0)

  # The producer-computed comparison, keyed the same way.
  groupes <- DBI::dbGetQuery(con, paste0(
    "SELECT comparison_context,group_id,cohort_type,statistic,statistic_value,",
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
    "SELECT comparison_context,group_id,cohort_type,territory_id,value,status,rank,",
    "tie_count,rank_size FROM cellule_comparison_territory WHERE resource_id='densite' ",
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

  # The descriptor the reader projects is the artefact's own descriptor grain.
  descripteur <- DBI::dbGetQuery(con, paste0(
    "SELECT descriptor->>'label' AS label,descriptor->>'unit' AS unit,",
    "descriptor->>'descriptor_version' AS version,descriptor->>'theme_id' AS theme ",
    "FROM cellule_resource_descriptor WHERE resource_id='densite'"))
  expect_identical(descripteur$label[[1L]], "Densité de population")
  expect_identical(descripteur$unit[[1L]], "hab/km2")
  expect_identical(descripteur$version[[1L]], "densite-descriptor-v1")
  expect_identical(descripteur$theme[[1L]], "demographie")

  # The shape's tables stay empty: the registry decided the store.
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM scalar_observation"), 0)
  expect_equal(nrow(DBI::dbGetQuery(con,
    "SELECT * FROM resource_publication_event WHERE resource_id='densite'")), 1L)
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
  apply_publication("densite", root = root, registre = premier$lock, con = con)
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM cellule_fact"), nrow(premier$projection$facts))

  second <- .guarded_cellules_artefact(root, c(11, 11, 6, 4, NA, 101, 51, 9, 9, 31))
  expect_false(identical(second$version, premier$version))
  apply_publication("densite", root = root, registre = second$lock, con = con)

  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(DISTINCT content_version) FROM cellule_fact"), 1)
  expect_equal(.guarded_cellules_nombre(con, paste0(
    "SELECT count(*) FROM cellule_fact WHERE content_version<>$1"),
    second$version), 0)
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(*) FROM cellule_fact"), nrow(second$projection$facts))
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(DISTINCT content_version) FROM cellule_comparison_group"), 1)
  expect_equal(.guarded_cellules_nombre(con,
    "SELECT count(DISTINCT content_version) FROM cellule_dimension"), 1)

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

test_that("guarded: the store refuses an undeclared Cellule, a value without mesurée and an unknown status", {
  con <- .guarded_cellules_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  schema <- .guarded_cellules_schema(con)
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)
  fixture <- .guarded_cellules_artefact(root)
  apply_publication("densite", root = root, registre = fixture$lock, con = con)
  version <- fixture$version
  # RPostgres warns when a statement after a failed one opens a new result set;
  # the refusal itself is what this test asserts.
  refus <- function(sql) suppressWarnings(DBI::dbExecute(con, sql, params = list(version)))

  # A fact can only reference a declared Cellule.
  expect_error(refus(paste0(
    "INSERT INTO cellule_fact(resource_id,content_version,cellule_key,target_id,",
    "target_type,value,status) VALUES('densite',$1,'inconnue','c1','commune',1,'measured')")),
    "violates foreign key constraint")

  # A value exists if and only if the Cellule is measured.
  expect_error(refus(paste0(
    "INSERT INTO cellule_fact(resource_id,content_version,cellule_key,target_id,",
    "target_type,value,status) VALUES('densite',$1,'0','c9','commune',NULL,'measured')")),
    "violates check constraint")
  expect_error(refus(paste0(
    "INSERT INTO cellule_fact(resource_id,content_version,cellule_key,target_id,",
    "target_type,value,status) VALUES('densite',$1,'0','c9','commune',12,'not_available')")),
    "violates check constraint")

  # The Statut de Cellule is one closed set.
  expect_error(refus(paste0(
    "INSERT INTO cellule_fact(resource_id,content_version,cellule_key,target_id,",
    "target_type,value,status) VALUES('densite',$1,'0','c9','commune',NULL,'inconnu')")),
    "violates check constraint")

  # A Cellule that exists carries at least one source vintage: the constraint
  # trigger is deferred, so it fires when the writing transaction commits.
  expect_error(suppressWarnings(DBI::dbWithTransaction(con, DBI::dbExecute(con, paste0(
    "INSERT INTO cellule_fact(resource_id,content_version,cellule_key,target_id,",
    "target_type,value,status) VALUES('densite',$1,'0','c9','commune',12,'measured')"),
    params = list(version)))), "source-vintage")

  # An explicit status may carry a reason, and an absent value stays absent.
  DBI::dbWithTransaction(con, {
    DBI::dbExecute(con, paste0(
      "INSERT INTO cellule_fact(resource_id,content_version,cellule_key,target_id,",
      "target_type,value,status,reason) VALUES('densite',$1,'0','c9','commune',NULL,",
      "'suppressed','secret statistique')"), params = list(version))
    DBI::dbExecute(con, paste0(
      "INSERT INTO cellule_fact_source(resource_id,content_version,target_id,cellule_key,",
      "source_id,vintage_id) VALUES('densite',$1,'c9','0','src_densite','2020')"),
      params = list(version))
  })
  motif <- suppressWarnings(DBI::dbGetQuery(con, paste0(
    "SELECT status,reason,value FROM cellule_fact WHERE resource_id='densite' ",
    "AND target_id='c9'")))
  expect_identical(motif$status[[1L]], "suppressed")
  expect_identical(motif$reason[[1L]], "secret statistique")
  expect_true(is.na(motif$value[[1L]]))
})
