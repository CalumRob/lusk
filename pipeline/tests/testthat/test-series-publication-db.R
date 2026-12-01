# Guarded owned-series contracts without typed readings: immutable parent/sibling
# refresh, no-op/rebind, rollback and reader write denial on the current schema.
# The migration-011 parity rehearsal was retired with #1240 (011 is applied live).

.series_db_reference <- function() {
  base <- artefacts_fixture_reference()$rows
  rows <- data.frame(territory_id = base$territory_id,
    territory_type = base$territory_type, name = base$territory_id,
    department_id = rep(NA_character_, nrow(base)), epci_id = base$epci_id,
    density_class_code = base$density_class_code,
    density_class_label = base$density_class_code,
    littoral_code = rep(NA_character_, nrow(base)),
    littoral_classement_source = rep(NA_character_, nrow(base)), stringsAsFactors = FALSE)
  list(rows = rows, content_version = "reference-v1")
}

.series_db_seed_reference <- function(con) {
  reference <- .series_db_reference()
  publish_territory_reference_projection(reference,
    territory_reference_postgres_adapter(con))
  reference
}

.series_db_projection <- function(dataset_id, value) {
  projection <- adaptateur_series_projection(dataset_id, value)
  if (identical(dataset_id, "artif_par_habitant"))
    projection$excluded <- list(region = list(policy = "territory_fiche_only", row_count = 0L))
  projection
}

.series_db_artifact <- function(projection, root) {
  owner <- projection$descriptor$dataset_id
  directory <- file.path(root, owner)
  write_owned_series_artifact(projection, directory, owner)
  read_owned_series_artifact(directory, owner)
}

.series_db_snapshot <- function(con, dataset) {
  list(
    marker = DBI::dbGetQuery(con,
      "SELECT * FROM series_dataset_publication WHERE dataset_id=$1", params = list(dataset)),
    descriptor = DBI::dbGetQuery(con,
      "SELECT * FROM series_dataset_descriptor WHERE dataset_id=$1 ORDER BY indicator_id",
      params = list(dataset)),
    facts = DBI::dbGetQuery(con,
      "SELECT * FROM series_dataset_observation WHERE dataset_id=$1 ORDER BY indicator_id,territory_id,axis_value",
      params = list(dataset)),
    links = DBI::dbGetQuery(con,
      "SELECT * FROM series_observation_provenance WHERE dataset_id=$1 ORDER BY indicator_id,territory_id,axis_value,provenance_revision_id",
      params = list(dataset)))
}

test_that("guarded: owned series keeps immutable parent and sibling rows through refresh, rollback and reader denial", {
  con <- .adopt_db_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE, after = FALSE)
  schema <- .guarded_schema_build(con, "it_series_", function(schema) {
    .series_db_seed_reference(con)
    schema
  })$value
  on.exit(DBI::dbExecute(con, paste0('DROP SCHEMA IF EXISTS "', schema, '" CASCADE')),
          add = TRUE, after = FALSE)
  root <- tempfile("series-db-artifacts-")
  on.exit(unlink(root, recursive = TRUE), add = TRUE, after = FALSE)

  parent <- .series_db_artifact(.series_db_projection("artif_par_habitant", 10), root)
  sibling <- .series_db_artifact(.series_db_projection("conso_enaf_annuel", 20), root)
  expect_identical(parent$provenance$provenance_revision_id,
                   sibling$provenance$provenance_revision_id)
  adapter <- owned_series_postgres_adapter(con)
  expect_true(publish_owned_series_projection(parent, adapter)$changed)
  expect_true(publish_owned_series_projection(sibling, adapter)$changed)
  parent_before <- .series_db_snapshot(con, "artif_par_habitant")
  sibling_before <- .series_db_snapshot(con, "conso_enaf_annuel")
  provenance_before <- DBI::dbGetQuery(con,
    "SELECT * FROM series_provenance_revision ORDER BY provenance_revision_id")

  noop <- publish_owned_series_projection(parent, adapter)
  expect_false(noop$changed)
  expect_false(noop$rebound)
  expect_identical(.series_db_snapshot(con, "artif_par_habitant"), parent_before)

  changed <- parent
  changed$points$value <- changed$points$value + 1
  expect_true(publish_owned_series_projection(changed, adapter)$changed)
  expect_identical(.series_db_snapshot(con, "conso_enaf_annuel"), sibling_before)
  expect_identical(DBI::dbGetQuery(con,
    "SELECT * FROM series_provenance_revision ORDER BY provenance_revision_id"), provenance_before)
  parent_changed <- .series_db_snapshot(con, "artif_par_habitant")

  DBI::dbExecute(con,
    "UPDATE table_publication SET content_version='reference-v2' WHERE table_name='territory_reference'")
  rebound <- publish_owned_series_projection(changed, adapter)
  expect_false(rebound$changed)
  expect_true(rebound$rebound)
  expect_identical(.series_db_snapshot(con, "conso_enaf_annuel"), sibling_before)
  expect_identical(.series_db_snapshot(con, "artif_par_habitant")$marker$content_version,
                   parent_changed$marker$content_version)
  DBI::dbExecute(con,
    "UPDATE table_publication SET content_version='reference-v1' WHERE table_name='territory_reference'")
  expect_true(publish_owned_series_projection(changed, adapter)$rebound)

  before_failure <- .series_db_snapshot(con, "artif_par_habitant")
  DBI::dbExecute(con, "CREATE FUNCTION reject_series_db_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'injected owned-series refresh failure'; END $$")
  DBI::dbExecute(con, "CREATE TRIGGER reject_series_db_refresh BEFORE INSERT ON series_dataset_observation
    FOR EACH ROW EXECUTE FUNCTION reject_series_db_refresh()")
  failed <- tryCatch({ publish_owned_series_projection(parent, adapter); NULL }, error = identity)
  expect_match(conditionMessage(failed), "injected owned-series refresh failure", fixed = TRUE)
  expect_identical(.series_db_snapshot(con, "artif_par_habitant"), before_failure)
  expect_identical(.series_db_snapshot(con, "conso_enaf_annuel"), sibling_before)
  expect_identical(DBI::dbGetQuery(con,
    "SELECT * FROM series_provenance_revision ORDER BY provenance_revision_id"), provenance_before)
  DBI::dbExecute(con, "DROP TRIGGER reject_series_db_refresh ON series_dataset_observation")
  DBI::dbExecute(con, "DROP FUNCTION reject_series_db_refresh()")

  immutable <- tryCatch({
    DBI::dbExecute(con, "UPDATE series_provenance_revision SET source_name='mutated'")
    NULL
  }, error = identity)
  expect_match(conditionMessage(immutable), "series provenance revisions are immutable", fixed = TRUE)

  cfg <- .adopt_db_config()
  reader <- DBI::dbConnect(RPostgres::Postgres(), dbname = cfg$dbname, host = cfg$host,
    port = cfg$port, user = "lusk_it_contract_read", passfile = cfg$passfile,
    connect_timeout = 5)
  on.exit(DBI::dbDisconnect(reader), add = TRUE, after = FALSE)
  DBI::dbExecute(reader, paste0("SET search_path TO ", DBI::dbQuoteIdentifier(reader, schema)))
  DBI::dbExecute(con, paste0("GRANT USAGE ON SCHEMA ", DBI::dbQuoteIdentifier(con, schema),
    " TO ", DBI::dbQuoteIdentifier(con, "lusk_it_contract_read")))
  DBI::dbExecute(con, paste0("GRANT SELECT ON ALL TABLES IN SCHEMA ",
    DBI::dbQuoteIdentifier(con, schema), " TO ", DBI::dbQuoteIdentifier(con, "lusk_it_contract_read")))
  reader_identity <- DBI::dbGetQuery(reader,
    "SELECT current_database() AS db,current_user AS usr,current_schema() AS schema")
  expect_identical(reader_identity$db[[1L]], "lusk_it_contract")
  expect_identical(reader_identity$usr[[1L]], "lusk_it_contract_read")
  expect_identical(reader_identity$schema[[1L]], schema)
  denied <- tryCatch({
    DBI::dbExecute(reader, "UPDATE series_provenance_revision SET source_name='forbidden'")
    NULL
  }, error = identity)
  expect_s3_class(denied, "error")
})
