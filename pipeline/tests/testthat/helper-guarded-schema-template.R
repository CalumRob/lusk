# One guarded schema template per R run, cloned per test (#1240).
#
# The guarded target is the shared lusk_it_contract database, so the template is
# a private schema (never a database TEMPLATE) named lusk_tpl_*: the guarded
# lifetime checks only police it_* schemas, and the template connection is
# closed with an exit finalizer that drops the schema, keeping
# "Leftover schemas: none". The clone itself is the catalog-driven SQL shared
# with the Python layer (api/tests/integration/schema_clone.sql).

.guarded_template_state <- new.env(parent = emptyenv())

.guarded_template_identifier <- function(value) {
  if (!is.character(value) || length(value) != 1L || !grepl("^[A-Za-z0-9_]+$", value))
    stop("Guarded schema template requires a simple identifier", call. = FALSE)
  value
}

.guarded_template_connect <- function() {
  required <- c("LUSK_SCALAR_TEST_HOST", "LUSK_SCALAR_TEST_DATABASE",
                "LUSK_SCALAR_TEST_USER", "PGPASSFILE")
  env <- Sys.getenv(required, unset = "")
  if (any(!nzchar(env)) || !file.exists(Sys.getenv("PGPASSFILE", unset = "")))
    testthat::skip("guarded schema template requires explicit lusk_it_* DSNs and private PGPASSFILE")
  DBI::dbConnect(RPostgres::Postgres(),
    dbname = env[["LUSK_SCALAR_TEST_DATABASE"]],
    host = env[["LUSK_SCALAR_TEST_HOST"]],
    port = suppressWarnings(as.integer(Sys.getenv("LUSK_SCALAR_TEST_PORT", "5432"))),
    user = env[["LUSK_SCALAR_TEST_USER"]],
    passfile = normalizePath(Sys.getenv("PGPASSFILE"), winslash = "/", mustWork = TRUE),
    connect_timeout = 5)
}

.guarded_template_created_epoch <- function(name) {
  if (!startsWith(name, "lusk_tpl_")) return(NA_real_)
  head <- strsplit(sub("^lusk_tpl_", "", name), "_", fixed = TRUE)[[1L]][[1L]]
  if (!grepl("^[0-9]+$", head)) return(NA_real_)
  as.numeric(head)
}

.guarded_template_sweep_stale <- function(con, now = as.numeric(Sys.time())) {
  names <- DBI::dbGetQuery(con,
    "SELECT nspname FROM pg_namespace WHERE nspname LIKE 'lusk\\_tpl\\_%'")$nspname
  dropped <- character()
  for (name in names) {
    created <- .guarded_template_created_epoch(name)
    if (is.na(created) || now - created < 12 * 3600) next
    DBI::dbExecute(con, sprintf('DROP SCHEMA IF EXISTS "%s" CASCADE', name))
    dropped <- c(dropped, name)
  }
  dropped
}

.guarded_schema_template <- function() {
  if (!is.null(.guarded_template_state$schema))
    return(.guarded_template_state$schema)
  con <- .guarded_template_connect()
  keep <- FALSE
  on.exit(if (!keep) try(DBI::dbDisconnect(con), silent = TRUE), add = TRUE)
  .guarded_template_sweep_stale(con)
  schema <- paste0("lusk_tpl_", as.integer(Sys.time()), "_",
    paste(sample(c(letters, 0:9), 8, TRUE), collapse = ""))
  DBI::dbExecute(con, sprintf('CREATE SCHEMA "%s"', schema))
  DBI::dbExecute(con, sprintf('SET search_path TO "%s"', schema))
  sql <- paste(readLines(testthat::test_path("..", "..", "..", "api", "schema.sql"),
                         warn = FALSE), collapse = "\n")
  applied <- tryCatch({
    DBI::dbExecute(con, sql); TRUE
  }, error = function(error) FALSE)
  if (!applied) {
    for (statement in split_postgres_sql(sql)) DBI::dbExecute(con, statement)
  }
  .guarded_template_state$schema <- schema
  .guarded_template_state$con <- con
  keep <- TRUE
  reg.finalizer(.guarded_template_state, function(state) {
    if (!is.null(state$con)) {
      if (!is.null(state$schema))
        try(DBI::dbExecute(state$con, sprintf('DROP SCHEMA IF EXISTS "%s" CASCADE',
                                              state$schema)), silent = TRUE)
      try(DBI::dbDisconnect(state$con), silent = TRUE)
    }
  }, onexit = TRUE)
  schema
}

.guarded_clone_script <- function(template, destination) {
  .guarded_template_identifier(template)
  .guarded_template_identifier(destination)
  if (is.null(.guarded_template_state$clone_sql)) {
    .guarded_template_state$clone_sql <- paste(readLines(
      testthat::test_path("..", "..", "..", "api", "tests", "integration",
                          "schema_clone.sql"), warn = FALSE), collapse = "\n")
  }
  list(
    definition = .guarded_template_state$clone_sql,
    call = sprintf("SELECT pg_temp.lusk_clone_schema('%s', '%s');", template, destination)
  )
}

.guarded_clone_schema <- function(con, destination) {
  script <- .guarded_clone_script(.guarded_schema_template(), destination)
  # Two statements: RPostgres does not guarantee multi-statement dbExecute.
  DBI::dbExecute(con, script$definition)
  DBI::dbExecute(con, script$call)
  DBI::dbExecute(con, sprintf('SET search_path TO "%s"', destination))
  invisible(destination)
}
