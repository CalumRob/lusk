# Give the production service-connection seam the guarded harness's test-only
# DSNs. The runner clears LUSK_PUBLISH_*; tests restore them from the same
# LUSK_SCALAR_TEST_* variables and private PGPASSFILE it supplied. No credential
# is read or copied into the repository.
.service_session_config <- function() {
  cfg <- .adopt_db_config()
  withr::local_envvar(c(LUSK_PUBLISH_HOST = cfg$host,
    LUSK_PUBLISH_PORT = as.character(cfg$port), LUSK_PUBLISH_DATABASE = cfg$dbname,
    LUSK_PUBLISH_USER = cfg$user, PGPASSFILE = cfg$passfile))
  cfg
}

# Bind a production-owned connection to an existing private fixture schema.
# PGOPTIONS is process-scoped (withr::local_envvar), never a persistent variable.
.service_session_schema <- function(schema) {
  if (!is.character(schema) || length(schema) != 1L ||
      !grepl("^it_[A-Za-z0-9_]+_[a-z0-9]{12}$", schema))
    stop("Service-session proof requires a guarded it_* schema", call. = FALSE)
  withr::local_envvar(PGOPTIONS = paste0("-c search_path=\"", schema, "\""))
  invisible(schema)
}
