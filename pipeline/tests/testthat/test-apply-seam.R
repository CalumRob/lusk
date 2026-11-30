# Structural seam enforcement for ADR-0049 step 2 (#1137):
#  (a) a serving dbConnect/configuration_service_postgres outside `apply`
#      (or a documented legacy path) fails;
#  (b) a write to a serving table outside a shape adapter fails.
# The existing helper-provenance-audit.R scanner is EXTENDED, not duplicated.

racine_pipeline <- function() normalizePath(testthat::test_path("..", ".."))

test_that("real repo passes both seam audits (apply guarded, not allowlisted)", {
  racine <- racine_pipeline()
  connexions <- verifier_structure_gel(racine)
  expect_true(nrow(connexions) > 0L)
  expect_equal(nrow(connexions[!connexions$garde & !connexions$autorise, , drop = FALSE]), 0L)
  apply_sites <- connexions[grepl("apply_publication", connexions$fichier), ]
  expect_true(nrow(apply_sites) > 0L)
  # The connection site carries the lineage freeze guard itself; it is NOT
  # exempted through the allowlist.
  expect_true(all(apply_sites$garde))
  expect_false(any(apply_sites$autorise))

  ecritures <- verifier_structure_ecritures_serveur(racine)
  expect_true(nrow(ecritures) > 0L)
  expect_equal(nrow(ecritures[!ecritures$autorise, , drop = FALSE]), 0L)
  # Every shape adapter is an allowlisted writer; apply itself writes none.
  for (adaptateur in c("adaptateur_scalaire", "adaptateur_profil_declare",
                       "adaptateur_series", "adaptateur_collection", "adaptateur_aedar"))
    expect_true(any(grepl(adaptateur, ecritures$fichier)), info = adaptateur)
  expect_false(any(grepl("apply_publication", ecritures$fichier)))
})

test_that("adopt uses the shared serving-session seam and writes no serving table", {
  racine <- racine_pipeline()
  connexions <- verifier_structure_gel(racine)
  nouveaux <- connexions[grepl("/(apply_publication|adoption_publication)\\.R$",
                               connexions$fichier), , drop = FALSE]
  expect_true(nrow(nouveaux) >= 1L)
  expect_true(all(grepl("apply_publication\\.R$", nouveaux$fichier)))
  expect_true(all(nouveaux$garde))
  expect_false(any(nouveaux$autorise))

  for (fichier in c("R/apply_publication.R", "R/adoption_publication.R")) {
    source <- paste(readLines(file.path(racine, fichier), warn = FALSE), collapse = "\n")
    expect_true(grepl("avec_session_service_publication\\(", source), info = fichier)
    expect_true(grepl("preparer_session_service_publication\\(", source), info = fichier)
    if (identical(fichier, "R/adoption_publication.R"))
      expect_false(grepl("SET TRANSACTION ISOLATION LEVEL", source), info = fichier)
    expect_false(grepl("dbConnect\\(", source) && !identical(fichier, "R/apply_publication.R"),
                 info = fichier)
  }
  adopt <- readLines(file.path(racine, "R", "adoption_publication.R"), warn = FALSE)
  expect_false(any(grepl(MOTIF_ECRITURE_SERVEUR, adopt, ignore.case = TRUE)))
  expect_false(any(grepl("\\$remplacer\\s*\\(", adopt)))
})

test_that("shared service setup orders isolation, lock, reference and operation guard", {
  appels <- character()
  con <- structure(list(), class = "mock")
  local_mocked_bindings(
    dbExecute = function(con, statement, ...) {
      appels <<- c(appels, statement)
      0L
    },
    dbGetQuery = function(con, statement, ...) {
      appels <<- c(appels, statement)
      if (grepl("pg_advisory_xact_lock", statement, fixed = TRUE))
        return(data.frame(pg_advisory_xact_lock = "593,1"))
      if (grepl("FROM territory_reference", statement, fixed = TRUE))
        return(data.frame(territory_id = "22001", territory_type = "commune",
          epci_id = NA_character_, density_class_code = NA_character_,
          littoral_code = NA_character_, littoral_classement_source = NA_character_))
      if (grepl("FROM table_publication", statement, fixed = TRUE))
        return(data.frame(content_version = NA_character_))
      stop("Unexpected service-setup query: ", statement)
    }, .package = "DBI")
  local_mocked_bindings(
    verifier_reference_live_apply = function(...) {
      appels <<- c(appels, "reference_preflight")
      invisible(TRUE)
    })
  garde <- function(con) {
    expect_identical(con, mock_con)
    appels <<- c(appels, "schema_guard")
    invisible(TRUE)
  }
  mock_con <- con
  reference <- preparer_session_service_publication(con, list(), character(),
    operation = "adopt", garde_schema = garde)
  expect_identical(reference$version, NA_character_)
  expect_identical(appels, c("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ",
    "SELECT pg_advisory_xact_lock(593, 1)",
    "SELECT content_version FROM table_publication WHERE table_name='territory_reference'",
    "SELECT territory_id,territory_type,epci_id,density_class_code,littoral_code,littoral_classement_source FROM territory_reference",
    "reference_preflight", "schema_guard"))

  # The same order remains mandatory without an operation-specific guard.
  appels <- character()
  preparer_session_service_publication(con, list(), character())
  expect_identical(appels, c("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ",
    "SELECT pg_advisory_xact_lock(593, 1)",
    "SELECT content_version FROM table_publication WHERE table_name='territory_reference'",
    "SELECT territory_id,territory_type,epci_id,density_class_code,littoral_code,littoral_classement_source FROM territory_reference",
    "reference_preflight"))
})

test_that("publication errors leave transaction completion to the single DBI wrapper", {
  for (fichier in c("R/apply_publication.R", "R/adoption_publication.R")) {
    source <- paste(readLines(file.path(racine_pipeline(), fichier), warn = FALSE),
                    collapse = "\n")
    expect_false(grepl("DBI::db(Commit|Rollback)|dbExecute\\s*\\([^\\n]*\\b(COMMIT|ROLLBACK)\\b",
                       source, ignore.case = TRUE), info = fichier)
  }
  etat <- getFromNamespace(".publication_transaction_state", "lusk")
  etat$connection <- NULL
  appels <- 0L
  local_mocked_bindings(dbWithTransaction = function(con, expr) {
    appels <<- appels + 1L
    force(expr)
  }, .package = "DBI")
  expect_error(with_publication_transaction(structure(list(), class = "fake"),
    stop("copy failure")), "copy failure")
  expect_identical(appels, 1L)
  expect_null(etat$connection)
})

test_that("apply/adopt writers leave transaction completion to the single DBI wrapper", {
  # A failed apply logged "there is no transaction in progress": an extra
  # COMMIT/ROLLBACK after the outer DBI wrapper had already rolled back. Audit
  # the whole write path statically, then prove at runtime with a recording mock
  # that ONE boundary is used on both the success and the failure path.
  racine <- racine_pipeline()
  fichiers <- list.files(file.path(racine, "R"), full.names = TRUE,
    pattern = paste0("^(apply_publication|adoption_publication|publication_protocol|",
      "registre_ressource|ecriture_sources_serveur|adaptateur_[a-z_]+|",
      "publish_observed_collections|publish_series|publish_scalar|publish_profile|",
      "aedar_aggregates)\\.R$"))
  expect_true(length(fichiers) >= 10L)
  for (fichier in fichiers) {
    source <- paste(readLines(fichier, warn = FALSE), collapse = "\n")
    expect_false(grepl("DBI::db(Commit|Rollback|Begin)\\s*\\(", source, ignore.case = TRUE),
                 info = basename(fichier))
    # ROLLBACK TO SAVEPOINT is a within-transaction operation, not a boundary.
    sql <- gsub("ROLLBACK\\s+TO\\s+SAVEPOINT\\s+\\S+", "", source, ignore.case = TRUE)
    expect_false(grepl("dbExecute\\s*\\([^\\n]*\\b(COMMIT|ROLLBACK|BEGIN|END)\\b",
                       sql, ignore.case = TRUE), info = basename(fichier))
  }

  etat <- getFromNamespace(".publication_transaction_state", "lusk")
  etat$connection <- NULL
  enregistre <- character()
  local_mocked_bindings(
    dbWithTransaction = function(con, expr) {
      enregistre <<- c(enregistre, "dbWithTransaction"); force(expr)
    },
    dbBegin = function(con, ...) { enregistre <<- c(enregistre, "dbBegin"); invisible(TRUE) },
    dbCommit = function(con, ...) { enregistre <<- c(enregistre, "dbCommit"); invisible(TRUE) },
    dbRollback = function(con, ...) { enregistre <<- c(enregistre, "dbRollback"); invisible(TRUE) },
    dbExecute = function(con, sql, ...) {
      if (grepl("^\\s*(COMMIT|ROLLBACK|BEGIN|END)\\b", sql, ignore.case = TRUE))
        enregistre <<- c(enregistre, trimws(sql))
      invisible(TRUE)
    },
    .package = "DBI")
  con <- structure(list(), class = "mock")
  valeur <- with_publication_transaction(con, {
    publication_transaction(con,
      DBI::dbExecute(con, "DELETE FROM t WHERE id=$1", params = list(1L)))
    "ok"
  })
  expect_identical(valeur, "ok")
  expect_identical(enregistre, "dbWithTransaction")
  expect_null(etat$connection)

  enregistre <- character()
  erreur <- tryCatch(with_publication_transaction(con, {
    publication_transaction(con, stop("writer failed"))
  }), error = identity)
  expect_match(conditionMessage(erreur), "writer failed")
  expect_identical(enregistre, "dbWithTransaction")
  expect_null(etat$connection)
})

test_that("allowlists name exact files — no broad regex can admit a new file", {
  motifs <- c(vapply(AUTORISATIONS_DB, function(a) a$fichier, character(1)),
              vapply(AUTORISATIONS_ECRITURE_SERVEUR, function(a) a$fichier, character(1)))
  expect_false(any(grepl("\\.\\*", motifs)))
  # A brand-new file whose name resembles a legacy publisher must still fail.
  d <- tempfile("seam-exact-")
  dir.create(file.path(d, "R"), recursive = TRUE)
  on.exit(unlink(d, recursive = TRUE), add = TRUE)
  writeLines(c("foo <- function(con) {",
               "  con <- DBI::dbConnect(RPostgres::Postgres(), dbname='lusk')",
               "}"), file.path(d, "R", "publish_new_trick.R"))
  expect_error(verifier_structure_gel(d), "serving-DB call site")
  writeLines(c("foo <- function(con) {",
               "  DBI::dbExecute(con, 'DELETE FROM scalar_observation')",
               "}"), file.path(d, "R", "publish_new_trick.R"))
  expect_error(verifier_structure_ecritures_serveur(d), "outside a shape adapter")
})

test_that("legacy writers carry the step-4 retirement reason", {
  for (a in AUTORISATIONS_ECRITURE_SERVEUR) {
    if (grepl("publish|aggregates|scripts", a$fichier))
      expect_match(a$raison, "retire in ADR-0049 step 4", fixed = TRUE)
  }
  db_legacy <- Filter(function(a) grepl("publish|smoke|bridge", a$fichier), AUTORISATIONS_DB)
  expect_true(length(db_legacy) > 0L)
  for (a in db_legacy)
    expect_match(a$raison, "retire in ADR-0049 step 4", fixed = TRUE)
})

test_that("a new unallowlisted serving connection fails the audit (proof)", {
  d <- tempfile("seam-connect-")
  dir.create(file.path(d, "R"), recursive = TRUE)
  on.exit(unlink(d, recursive = TRUE), add = TRUE)
  writeLines(c("foo <- function() {",
               "  con <- DBI::dbConnect(RPostgres::Postgres(), dbname='lusk')",
               "}"), file.path(d, "R", "parallel_path.R"))
  expect_error(verifier_structure_gel(d), "serving-DB call site")
})

test_that("a new unallowlisted serving-table write fails the audit (proof)", {
  d <- tempfile("seam-write-")
  dir.create(file.path(d, "R"), recursive = TRUE)
  on.exit(unlink(d, recursive = TRUE), add = TRUE)
  writeLines(c("foo <- function(con) {",
               "  DBI::dbExecute(con, 'DELETE FROM scalar_observation')",
               "}"), file.path(d, "R", "parallel_path.R"))
  sites <- auditer_ecritures_serveur(d)
  expect_true(any(grepl("parallel_path\\.R", sites$fichier)))
  expect_true(any(!sites$autorise))
  expect_error(verifier_structure_ecritures_serveur(d), "outside a shape adapter")
})

test_that("a planted write to any new shape's serving table fails (proof)", {
  d <- tempfile("seam-shapes-write-")
  dir.create(file.path(d, "R"), recursive = TRUE)
  on.exit(unlink(d, recursive = TRUE), add = TRUE)
  ecritures <- c("series_dataset_observation", "ordered_series_comparison_group",
                 "observed_collection_publication", "period_detail_observation",
                 "aedar_comparison_publication", "aedar_littoral_summary",
                 "resource_publication", "resource_publication_descriptor")
  writeLines(c("foo <- function(con) {",
    vapply(ecritures, function(t) paste0("  DBI::dbExecute(con, 'DELETE FROM ", t, "')"),
           character(1)),
    "}"), file.path(d, "R", "parallel_new_shape.R"))
  sites <- auditer_ecritures_serveur(d)
  expect_true(all(vapply(ecritures, function(t)
    any(grepl(paste0("DELETE FROM ", t), sites$source, fixed = TRUE)), logical(1))))
  expect_true(all(!sites$autorise))
  expect_error(verifier_structure_ecritures_serveur(d), "outside a shape adapter")
})

test_that("profile serving tables are covered by the serving-write audit", {
  d <- tempfile("seam-profile-write-")
  dir.create(file.path(d, "R"), recursive = TRUE)
  on.exit(unlink(d, recursive = TRUE), add = TRUE)
  writeLines(c(
    "f <- function(con) {",
    "  DBI::dbExecute(con, 'DELETE FROM profile_observation')",
    "  DBI::dbWriteTable(con, 'profile_axis', data.frame())",
    "}"
  ), file.path(d, "R", "profile_writer.R"))
  sites <- auditer_ecritures_serveur(d)
  expect_equal(nrow(sites), 2L)
  expect_true(all(!sites$autorise))
  expect_error(verifier_structure_ecritures_serveur(d), "outside a shape adapter")
})

test_that("plan and apply share ONE closure-verdict function", {
  racine <- racine_pipeline()
  lignes_apply <- readLines(file.path(racine, "R", "apply_publication.R"), warn = FALSE)
  lignes_plan <- readLines(file.path(racine, "R", "plan_publication.R"), warn = FALSE)
  src_apply <- paste(lignes_apply, collapse = "\n")
  src_plan <- paste(lignes_plan, collapse = "\n")
  # Defined once, in plan_publication.R, and called by BOTH.
  expect_equal(sum(grepl("^verdict_fermetures\\s*<-", lignes_plan)), 1L)
  expect_equal(sum(grepl("^verdict_fermetures\\s*<-", lignes_apply)), 0L)
  expect_true(grepl("verdict_fermetures\\(", src_apply))
  expect_true(grepl("verdict_fermetures\\(", src_plan))
  # apply construit neither causes nor a second graph traversal: it seeds the
  # full connected-component preflight with plan's own cascade function.
  expect_false(grepl("cause_ligne\\s*<-", src_apply))
  expect_false(grepl("dependances_apply\\s*<-", src_apply))
  expect_equal(sum(grepl("^composantes_cascade\\s*<-", lignes_plan)), 1L)
  expect_equal(sum(grepl("^composantes_cascade\\s*<-", lignes_apply)), 0L)
  expect_true(grepl("composantes_cascade\\(", src_apply))
  expect_true(grepl("composantes_cascade\\(", src_plan))
})

test_that("every DBI params list in R/ is positional (RPostgres contract)", {
  racine <- racine_pipeline()
  expect_equal(nrow(auditer_params_dbi(racine)), 0L)
  expect_silent(verifier_params_dbi_positionnels(racine))
})

test_that("the DBI named-params audit fails on both named forms (proof)", {
  d <- tempfile("seam-params-")
  dir.create(file.path(d, "R"), recursive = TRUE)
  on.exit(unlink(d, recursive = TRUE), add = TRUE)
  writeLines(c(
    "f <- function(con) {",
    "  DBI::dbExecute(con, 'SELECT 1', params = list(name = 1))",
    "  DBI::dbGetQuery(con, 'SELECT 2', params = as.list(c('a', 'b')))",
    "}" ), file.path(d, "R", "named.R"))
  fautes <- auditer_params_dbi(d)
  expect_equal(nrow(fautes), 2L)
  expect_error(verifier_params_dbi_positionnels(d), "named `params`")
})

test_that("one neutral writer owns source_dataset/source_vintage SQL (#1138 review)", {
  racine <- racine_pipeline()
  fichiers <- list.files(file.path(racine, "R"), pattern = "\\.R$", full.names = TRUE)
  definitions <- function(motif) {
    unlist(lapply(fichiers, function(f) {
      l <- readLines(f, warn = FALSE)
      trouvees <- l[grepl(motif, l)]
      if (length(trouvees)) paste0(basename(f), ": ", trimws(trouvees)) else character()
    }), use.names = FALSE)
  }
  ecritures <- definitions("^\\.ecrire_sources[A-Za-z_]*\\s*<-")
  expect_length(ecritures, 1L)
  expect_match(ecritures, "\\.ecrire_sources_serveur")
  expect_match(ecritures, "ecriture_sources_serveur\\.R")
  citations <- definitions("^\\.quoter_sql[A-Za-z_]*\\s*<-")
  expect_length(citations, 1L)
  expect_match(citations, "\\.quoter_sql_serveur")
  expect_match(citations, "ecriture_sources_serveur\\.R")
  # No caller reimplements the INSERT SQL: only the shared module owns it.
  sql_sites <- unlist(lapply(fichiers, function(f) {
    l <- readLines(f, warn = FALSE)
    if (any(grepl("INSERT INTO source_(dataset|vintage)", l))) basename(f) else character()
  }), use.names = FALSE)
  expect_identical(sql_sites, "ecriture_sources_serveur.R")
})

test_that("apply delegates every serving write to the shape adapter", {
  racine <- racine_pipeline()
  lignes <- readLines(file.path(racine, "R", "apply_publication.R"), warn = FALSE)
  source <- paste(lignes, collapse = "\n")
  # No direct serving-table SQL and no shape switch in apply: dispatch goes
  # through REGISTRE_FORMES_RESSOURCE[[forme]]$remplacer only.
  expect_false(any(grepl(MOTIF_ECRITURE_SERVEUR, lignes, ignore.case = TRUE)))
  expect_true(any(grepl("REGISTRE_FORMES_RESSOURCE\\[\\[", lignes)))
  expect_false(any(grepl("switch\\s*\\(\\s*forme|if\\s*\\(\\s*(identical\\s*\\(\\s*)?forme\\s*(==|!=)",
                         lignes)))
})
