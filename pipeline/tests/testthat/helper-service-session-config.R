# Give the production service-connection seam the guarded harness's test-only
# DSNs. The runner clears LUSK_PUBLISH_*; tests restore them from the same
# LUSK_SCALAR_TEST_* variables and private PGPASSFILE it supplied. No credential
# is read or copied into the repository.
.service_session_config <- function() {
  cfg <- .adopt_db_config()
  envir <- parent.frame()
  vars <- c(LUSK_PUBLISH_HOST = cfg$host, LUSK_PUBLISH_PORT = as.character(cfg$port),
    LUSK_PUBLISH_DATABASE = cfg$dbname, LUSK_PUBLISH_USER = cfg$user,
    PGPASSFILE = cfg$passfile)
  old <- Sys.getenv(names(vars), unset = NA_character_)
  do.call(Sys.setenv, as.list(vars))
  withr::defer({
    for (name in names(vars)) {
      if (is.na(old[[name]])) Sys.unsetenv(name) else do.call(Sys.setenv, setNames(list(old[[name]]), name))
    }
  }, envir = envir)
  cfg
}

# Bind a production-owned connection to an existing private fixture schema.
# PGOPTIONS is process-scoped (withr::local_envvar), never a persistent variable.
.service_session_schema <- function(schema) {
  if (!is.character(schema) || length(schema) != 1L ||
      !grepl("^it_[A-Za-z0-9_]+_[a-z0-9]{12}$", schema))
    stop("Service-session proof requires a guarded it_* schema", call. = FALSE)
  envir <- parent.frame()
  old <- Sys.getenv("PGOPTIONS", unset = NA_character_)
  Sys.setenv(PGOPTIONS = paste0("-c search_path=\"", schema, "\""))
  withr::defer({
    if (is.na(old)) Sys.unsetenv("PGOPTIONS") else Sys.setenv(PGOPTIONS = old)
  }, envir = envir)
  invisible(schema)
}
