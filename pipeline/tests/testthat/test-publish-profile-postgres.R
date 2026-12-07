habitat_profile_payload <- function() {
  payload <- payload_habitat()
  list(indicateurs = payload$indicateurs, territoires = payload$territoires)
}

# Declared-profile Postgres publication (ADR-0044) — no scalar-backed DPE binding.
# distribution_dpe is an ordinary detail-backed declared profile (#1340): it
# publishes with per-level comparisons and no scalar dependency/binding.

profile_postgres_fake_state <- function() {
  state <- new.env(parent = emptyenv())
  state$last_sql <- character()
  state$writes <- character()
  state$counts <- list(profile_observation = 4L)
  state$descriptor_writes <- list()
  state$comparison_writes <- list()
  state$comparison_publication <- data.frame()
  state$marker <- "stale"
  state
}

empty_profile_comparisons <- function() {
  list(groups = data.frame(), territories = data.frame(), lineage = data.frame())
}

# Dedicated DBI handle for the read-vs-write boundary.
fake_profile_connection <- function() structure(list(id = "profile"), class = "profile_fake_conn")

.fake_profile_get_query <- function(con, sql, params = NULL) {
  state <- attr(con, "state", exact = TRUE)
  if (!is.null(state) && grepl("count\\(\\*\\)", sql)) {
    for (name in names(state$counts)) {
      if (grepl(paste0("FROM ", name, "\\b"), sql)) {
        return(data.frame(n = as.integer(state$counts[[name]])))
      }
    }
  }
  data.frame()
}

.fake_profile_execute <- function(con, sql, params = NULL) {
  state <- attr(con, "state", exact = TRUE)
  if (!is.null(state)) {
    state$last_sql <- c(state$last_sql, as.character(sql))
    if (grepl("^INSERT INTO profile_resource_comparison_publication", sql)) {
      state$comparison_publication <- data.frame(
        indicator_id = as.character(params[[1L]]),
        profile_content_version = as.character(params[[2L]]),
        reference_content_version = as.character(params[[3L]]),
        content_version = as.character(params[[4L]]),
        source_facet = NA_character_,
        reference_table_version = as.character(params[[6L]]),
        group_row_count = as.integer(params[[7L]]),
        territory_row_count = as.integer(params[[8L]]),
        stringsAsFactors = FALSE
      )
    }
  }
  0L
}

.fake_profile_write_table <- function(conn, name, value, append = FALSE, row.names = FALSE, ...) {
  state <- attr(conn, "state", exact = TRUE)
  if (!is.null(state)) {
    state$writes <- c(state$writes, as.character(name))
    if (identical(as.character(name), "profile_descriptor")) state$descriptor_writes[[length(state$descriptor_writes) + 1L]] <- value
    if (identical(as.character(name), "profile_comparison_group")) state$comparison_writes[[length(state$comparison_writes) + 1L]] <- value
  }
  nrow(value)
}

with_profile_postgres_mocks <- function(state, expr) {
  con <- fake_profile_connection()
  attr(con, "state") <- state
  local_mocked_bindings(
    dbGetQuery = .fake_profile_get_query,
    dbExecute = .fake_profile_execute,
    dbWriteTable = .fake_profile_write_table,
    .package = "DBI"
  )
  local_mocked_bindings(
    db_connect = function() con,
    publish_table_as_resource = function(con, table_name, content_version, reference_content_version = NA_character_,
                                         source_facet = NA_character_, source_content_version = NA_character_) {
      state$last_sql <- c(state$last_sql, paste("marker", table_name))
      state$marker <- content_version
      data.frame(table_name = table_name, content_version = content_version, stringsAsFactors = FALSE)
    },
    db_disconnect = function(con) invisible(NULL),
    read_declared_profile_publication_state = function(con) list(published = character()),
    read_profile_comparison_publication = function(con) state$comparison_publication
  )
  force(expr)
}

seed_declared_profile_postgres_artifacts <- function(root) {
  metadata <- lire_theme_metadata("habitat")
  payload <- habitat_profile_payload()
  suppressMessages(materialize_theme_profile_artifacts(payload, metadata, NULL, "habitat", root))
}

declared_profile_postgres_version <- function(root, owners = c("distribution_dpe")) {
  profiles <- read_profile_serving_profiles(root, owners)
  descriptor_versions <- vapply(owners, function(owner) {
    descriptor <- profiles[[owner]]$descriptor
    value <- descriptor[["descriptor_version"]]
    if (is.null(value) || length(value) != 1L || is.na(value)) "" else as.character(value)
  }, character(1))
  profile_descriptor_content_version(owners, descriptor_versions)
}

test_that("declared profile publication publishes DPE as ordinary profile with no scalar binding (#1340)", {
  state <- profile_postgres_fake_state()
  root <- tempfile("profile-postgres-"); dir.create(root)
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  seed_declared_profile_postgres_artifacts(root)

  owners <- c("distribution_dpe")
  out <- with_profile_postgres_mocks(state, {
    expect_message(res <- publier_declared_profiles_postgres(root, owners,
      con = fake_profile_connection()), "Declared profile Postgres")
    expect_identical(res$profile, owners)
    expect_identical(state$marker, declared_profile_postgres_version(root, owners))
    expect_true("profile_descriptor" %in% state$writes)
    expect_true("profile_resource_comparison_publication" %in% state$last_sql |
                any(grepl("INSERT INTO profile_resource_comparison_publication", state$last_sql)))
    res
  })
  expect_s3_class(out, "data.frame")
})

test_that("declared profile publication ignores stale scalar binding fields (#1340)", {
  state <- profile_postgres_fake_state()
  root <- tempfile("profile-postgres-"); dir.create(root)
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  seed_declared_profile_postgres_artifacts(root)

  owners <- c("distribution_dpe")
  expect_no_error(with_profile_postgres_mocks(state, {
    publier_declared_profiles_postgres(root, owners, con = fake_profile_connection())
  }))
  expect_identical(state$marker, declared_profile_postgres_version(root, owners))
})
