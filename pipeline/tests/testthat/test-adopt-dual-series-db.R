# Guarded dual-shape adoption proof (#1191). The scalar and owned series share
# semantic indicator `prix_m2` but publish under distinct registry identities.
# Every serving row is written by the real projectors/publishers; no SQL seed.

local({
  etat <- new.env(parent = emptyenv())

  on.exit({
    if (!is.null(etat$fixture)) unlink(c(etat$fixture$sortie, etat$fixture$root,
      etat$fixture$aedar_dir, etat$fixture$base_metadata, etat$receipts,
      etat$preflight_root), recursive = TRUE)
    if (!is.null(etat$con) && !is.null(etat$schema))
      try(DBI::dbExecute(etat$con, paste0('DROP SCHEMA IF EXISTS "', etat$schema,
        '" CASCADE')), silent = TRUE)
    if (!is.null(etat$con)) try(DBI::dbDisconnect(etat$con), silent = TRUE)
  }, add = TRUE)

  test_that("guarded: operator CLI listing reads the live registry on an owned session", {
  etat$con <- .adopt_db_connect()
  bati <- .guarded_schema_build(etat$con, "it_adopt_dual_", function(schema) {
    fixture <- NULL
    complete <- FALSE
    on.exit(if (!complete && !is.null(fixture)) unlink(c(fixture$sortie,
      fixture$root, fixture$aedar_dir, fixture$base_metadata), recursive = TRUE),
      add = TRUE)
    .adopt_db_initialize_schema(etat$con, schema)
    fixture <- .adopt_db_fixture(dual_prix_m2 = TRUE)
    builds <- splitter_sortie(fixture$sortie, root = fixture$root,
      projections = fixture$projections, reference = fixture$reference,
      metadata_directory = fixture$metadata_directory)
    artefacts <- charger_artefacts_construits(builds, fixture$root)
    .adopt_db_publish_all(etat$con, fixture)
    complete <- TRUE
    list(fixture = fixture, builds = builds, artefacts = artefacts)
  })
  etat$schema <- bati$schema
  etat$fixture <- bati$value$fixture
  etat$builds <- bati$value$builds
  etat$artefacts <- bati$value$artefacts
  etat$receipts <- tempfile("adopt-dual-receipts-")
  etat$preflight_root <- tempfile("adopt-dual-preflight-")
  con <- etat$con
  fixture <- etat$fixture
  avant <- .adopt_db_digest(con)
  registre_avant <- .adopt_db_registry_digest(con)

  # Same operator dispatcher, same production-owned connection seam; the
  # registry fixture is selected only through process-scoped PGOPTIONS.
  .service_session_config()
  .service_session_schema(etat$schema)
  sortie <- character()
  tc <- textConnection("sortie", "w", local = TRUE)
  on.exit(close(tc), add = TRUE)
  listing <- executer_commande_publication(c("listing"), registre = fixture$lock, out = tc)
  flush(tc)
  expect_setequal(listing$ressource, unique(etat$builds$ressource))
  expect_length(sortie, 1L)
  expect_identical(jsonlite::fromJSON(sortie)$ressource, listing$ressource)
  expect_identical(.adopt_db_digest(con), avant)
  expect_identical(.adopt_db_registry_digest(con), registre_avant)
})

test_that("guarded: dual prix_m2 adopts, lists, plans and applies its dataset identity", {
    etat$con <- .adopt_db_connect()
    bati <- .guarded_schema_build(etat$con, "it_adopt_dual_", function(schema) {
      fixture <- NULL
      complete <- FALSE
      on.exit(if (!complete && !is.null(fixture)) unlink(c(fixture$sortie,
        fixture$root, fixture$aedar_dir, fixture$base_metadata), recursive = TRUE),
        add = TRUE)
      .adopt_db_initialize_schema(etat$con, schema)
      fixture <- .adopt_db_fixture(dual_prix_m2 = TRUE)
      builds <- splitter_sortie(fixture$sortie, root = fixture$root,
        projections = fixture$projections, reference = fixture$reference,
        metadata_directory = fixture$metadata_directory)
      artefacts <- charger_artefacts_construits(builds, fixture$root)
      .adopt_db_publish_all(etat$con, fixture)
      complete <- TRUE
      list(fixture = fixture, builds = builds, artefacts = artefacts)
    })
    etat$schema <- bati$schema
    etat$fixture <- bati$value$fixture
    etat$builds <- bati$value$builds
    etat$artefacts <- bati$value$artefacts
    etat$receipts <- tempfile("adopt-dual-receipts-")
    etat$preflight_root <- tempfile("adopt-dual-preflight-")
    con <- etat$con
    fixture <- etat$fixture

    expect_identical(fixture$projections$owned_series$prix_m2$descriptor$indicator_id,
      "prix_m2")
    expect_identical(fixture$projections$owned_series$prix_m2$descriptor$dataset_id,
      "dvf_prix_m2")
    expect_true("prix_m2" %in% names(fixture$projections$scalar))

    .adopt_db_begin_rollback(con)
    avant <- .adopt_db_digest(con)
    adopter <- function(dry_run) adopter_ressources(fixture$sortie, dry_run = dry_run,
      root = fixture$root, registre = fixture$lock, projections = fixture$projections,
      reference = fixture$reference, metadata_directory = fixture$metadata_directory,
      con = con, receipts_dir = etat$receipts, commit_sha = "1191-fixture")

    sec <- adopter(TRUE)
    expect_identical(sec$adopted, character())
    expect_true(all(sec$comparaisons$identique))
    expect_identical(.adopt_db_digest(con), avant)
    expect_equal(nrow(DBI::dbGetQuery(con, "SELECT * FROM resource_publication")), 0L)

    resultat <- adopter(FALSE)
    attendus <- c("densite", "part_passoires", "prix_m2", "structure_age",
      "distribution_dpe", "artif_par_habitant", "dvf_prix_m2",
      "subventions_par_domaine", "couverture_programmes", "aedar")
    expect_setequal(resultat$adopted, attendus)
    expect_identical(.adopt_db_digest(con), avant)

    pub <- DBI::dbGetQuery(con,
      "SELECT resource_id,shape,content_version FROM resource_publication ORDER BY resource_id")
    expect_setequal(pub$resource_id, attendus)
    expect_identical(pub$shape[match("prix_m2", pub$resource_id)], "scalar")
    expect_identical(pub$shape[match("dvf_prix_m2", pub$resource_id)], "owned_series")

    descripteur <- DBI::dbGetQuery(con, paste0(
      "SELECT d.resource_id,d.publication_resource_id,d.content_version,p.shape ",
      "FROM resource_publication_descriptor d JOIN resource_publication p ",
      "ON p.resource_id=d.publication_resource_id AND p.content_version=d.content_version ",
      "WHERE d.resource_id='prix_m2'"))
    expect_identical(nrow(descripteur), 1L)
    expect_identical(descripteur$publication_resource_id, "dvf_prix_m2")
    expect_identical(descripteur$shape, "owned_series")
    expect_identical(descripteur$content_version,
      pub$content_version[match("dvf_prix_m2", pub$resource_id)])
    expect_equal(nrow(DBI::dbGetQuery(con, paste0(
      "SELECT * FROM resource_publication_descriptor ",
      "WHERE resource_id='prix_m2' AND publication_resource_id='prix_m2'"))), 0L)

    listing <- lister_registre_publication(registre = fixture$lock, con = con)
    expect_setequal(listing$ressource, attendus)
    plan <- plan_publication(root = fixture$root, builds = etat$builds, live = listing,
      registre = fixture$lock)
    expect_setequal(plan$ressources$ressource, attendus)
    expect_false(any(plan$ressources$change))
    expect_true(all(plan$ressources$drift_nb == 0L))

    preflight <- capture.output(verifier_sortie_adoptable(fixture$sortie,
      root = etat$preflight_root, registre = fixture$lock,
      projections = fixture$projections, reference = fixture$reference,
      metadata_directory = fixture$metadata_directory))
    expect_true(any(grepl("forme=owned_series OK=2 REFUSED=0", preflight, fixed = TRUE)))
    expect_true(any(grepl("ressource=dvf_prix_m2 forme=owned_series", preflight, fixed = TRUE)))

    scalaire_avant <- DBI::dbGetQuery(con,
      "SELECT * FROM resource_publication WHERE resource_id='prix_m2'")
    apply_publication("dvf_prix_m2", root = fixture$root, registre = fixture$lock,
      con = con, receipts_dir = etat$receipts, commit_sha = "1191-fixture")
    expect_identical(DBI::dbGetQuery(con,
      "SELECT * FROM resource_publication WHERE resource_id='prix_m2'"), scalaire_avant)
    expect_identical(nrow(DBI::dbGetQuery(con, paste0(
      "SELECT * FROM resource_publication_descriptor ",
      "WHERE resource_id='prix_m2' AND publication_resource_id='dvf_prix_m2'"))), 1L)
  })
})
