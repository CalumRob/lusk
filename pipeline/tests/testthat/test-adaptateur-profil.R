# Declared-profile shape adapter — ADR-0049 step 2 (#1138), updated by #1340.
# `projeter` and `remplacer` are FIELDS of REGISTRE_FORMES_RESSOURCE$declared_profile.
# The adapter replaces ONE profile's descriptor, axes, facts, provenance and
# comparison through the shared per-table writers. Borrowed scalar rankings were
# deleted (#1340): a declared profile carries its own detail-backed comparison and
# no dependency-facts verification.

fixture_profil_unitaire <- function(root = artefacts_fixture_root(),
                                    owner = "distribution_dpe",
                                    comparison_detail = "d1",
                                    source_id = "profile_source") {
  fx <- artefacts_fixture_profile_artefact(root = root, owner = owner,
    comparison_detail = comparison_detail, source_id = source_id)
  list(root = root, version = fx$version, ressource = fx$ressource,
       artefact = fx$artefact, lock = fx$lock)
}

# Return the DBI mock FUNCTIONS (not the bindings): local_mocked_bindings must
# be called from the test frame so the mocks stay active for the whole test.
fixture_dbi_capture <- function(capture, marqueur = NULL, count = 4L) {
  list(
    dbWithTransaction = function(con, expr) force(expr),
    dbExecute = function(con, sql, params = list()) {
      capture$appels[[length(capture$appels) + 1L]] <<- list(sql = sql, params = params); 0L
    },
    dbWriteTable = function(con, name, value, ...) {
      capture$ecritures[[length(capture$ecritures) + 1L]] <<- name; nrow(value)
    },
    dbGetQuery = function(con, sql, params = list()) {
      if (grepl("scalar_resource_comparison_publication", sql, fixed = TRUE))
        return(if (is.null(marqueur)) data.frame() else
          data.frame(scalar_content_version = marqueur))
      if (grepl("count\\(\\*\\)", sql)) return(data.frame(n = as.integer(count)))
      data.frame()
    },
    dbQuoteString = function(con, x) paste0("'", gsub("'", "''", as.character(x)), "'"))
}

params_descriptor <- function(appels) {
  appels[vapply(appels, function(x)
    grepl("INSERT INTO profile_descriptor\\(", x$sql), logical(1))]
}

test_that("declared-profile adapter is a field of the shape registry", {
  handler <- REGISTRE_FORMES_RESSOURCE[["declared_profile"]]
  expect_true(is.function(handler$projeter))
  expect_true(is.function(handler$remplacer))
  expect_identical(handler$projeter, projeter_artefact_profil_declare)
  expect_identical(handler$remplacer, remplacer_profil_declare)
})

test_that("projeter keeps only this profile's grains and its detail-backed comparison", {
  fx <- fixture_profil_unitaire()
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  rows <- projeter_artefact_profil_declare(fx$artefact)
  expect_identical(rows$ressource, "distribution_dpe")
  expect_identical(rows$forme, "declared_profile")
  expect_identical(rows$version, fx$version)
  expect_identical(rows$descriptor$comparison_detail, "d1")
  expect_null(rows$descriptor[["comparison_scalar"]])
  expect_null(rows$descriptor[["required_scalar_version"]])
  expect_true(all(as.character(rows$facts$territory_id) %in% c("c1", "c2", "c3", "c4", "c5")))
  expect_true(all(as.character(rows$provenance$indicator_id) == "distribution_dpe"))
  expect_true(all(as.character(rows$comparison$groups$indicator_id) == "distribution_dpe"))
  for (col in c("indicator_id", "theme_id", "label", "unit", "levels",
                "completeness", "descriptor_version", "comparison_detail", "source"))
    expect_true(col %in% names(rows$descriptor), info = col)
  for (col in c("source_id", "vintage_id", "version", "reference_date", "publication_date"))
    expect_true(col %in% names(rows$vintages), info = col)
})

test_that("projeter refuses a non-profile artefact", {
  fx <- fixture_profil_unitaire()
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  artefact <- fx$artefact
  artefact$forme <- "scalar"
  expect_error(projeter_artefact_profil_declare(artefact), "declared_profile")
})

test_that("remplacer writes scoped rows for a detail-backed profile with no dependency check", {
  fx <- fixture_profil_unitaire()
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  rows <- projeter_artefact_profil_declare(fx$artefact)
  capture <- new.env(parent = emptyenv())
  capture$appels <- list(); capture$ecritures <- list()
  mocks <- fixture_dbi_capture(capture, NULL, count = 10L)
  local_mocked_bindings(
    dbWithTransaction = mocks$dbWithTransaction,
    dbExecute = mocks$dbExecute,
    dbWriteTable = mocks$dbWriteTable,
    dbGetQuery = mocks$dbGetQuery,
    dbQuoteString = mocks$dbQuoteString,
    .package = "DBI")
  # No dependency artefact and no live scalar marker: DPE is an ordinary profile (#1340).
  remplacer_profil_declare(structure(list(), class = "mock"), "distribution_dpe",
    rows, rows$version)
  appels <- capture$appels
  executes <- vapply(appels, `[[`, character(1), "sql")
  deletes <- executes[grepl("^DELETE", executes)]
  expect_true(length(deletes) >= 7L)
  expect_true(all(grepl("\\$1", deletes)))
  expect_false(any(grepl("DELETE FROM profile_observation$", deletes)))
  desc <- params_descriptor(appels)
  expect_length(desc, 1L)
  expect_true(any(grepl("INSERT INTO profile_resource_comparison_publication", executes)))
  expect_true(any(grepl("INSERT INTO resource_publication", executes)))
  for (g in c("table_publication", "profile_comparison_publication"))
    expect_false(any(grepl(paste0("(DELETE FROM|INSERT INTO|UPDATE) ", g, "\\b"),
                           executes, perl = TRUE)))
  expect_true(all(c("profile_axis", "profile_observation", "profile_observation_source",
                    "profile_comparison_group", "profile_comparison_territory",
                    "comparison_source_lineage") %in% capture$ecritures))
  expect_true(all(vapply(appels, function(x) is.null(x$params) || length(x$params) == 0L ||
    is.null(names(x$params)) || all(names(x$params) == ""), logical(1))))
  # No scalar marker query and no dependency verification.
  expect_false(any(grepl("scalar_resource_comparison_publication", executes)))
})

test_that("remplacer --retire removes only this profile and keeps the registry receipt", {
  executes <- character()
  local_mocked_bindings(
    dbWithTransaction = function(con, expr) force(expr),
    dbExecute = function(con, sql, params = list()) { executes <<- c(executes, sql); 0L },
    dbWriteTable = function(con, name, ...) 0L,
    dbGetQuery = function(con, sql, params = list()) data.frame(),
    .package = "DBI")
  remplacer_profil_declare(structure(list(), class = "mock"), "distribution_dpe",
    retire = TRUE, version = "v1")
  expect_true(all(grepl("^DELETE", executes[grepl("^DELETE", executes)])))
  expect_false(any(grepl("INSERT INTO profile_descriptor|INSERT INTO profile_observation",
                         executes)))
  expect_true(any(grepl("INSERT INTO resource_publication", executes)))
  expect_true(any(grepl("retired=EXCLUDED.retired", executes)))
})

test_that("a comparison without a recorded token refuses with a typed reason and zero writes", {
  fx <- fixture_profil_unitaire()
  on.exit(unlink(fx$root, recursive = TRUE), add = TRUE)
  rows <- projeter_artefact_profil_declare(fx$artefact)
  for (jeton in c("content_version", "profile_content_version")) {
    sans <- rows
    sans$comparison[[jeton]] <- NULL
    capture <- new.env(parent = emptyenv())
    capture$appels <- list(); capture$ecritures <- list()
    mocks <- fixture_dbi_capture(capture, NULL)
    local_mocked_bindings(
      dbWithTransaction = mocks$dbWithTransaction, dbExecute = mocks$dbExecute,
      dbWriteTable = mocks$dbWriteTable, dbGetQuery = mocks$dbGetQuery,
      dbQuoteString = mocks$dbQuoteString, .package = "DBI")
    err <- tryCatch(remplacer_profil_declare(structure(list(), class = "mock"),
      "distribution_dpe", sans, sans$version), error = identity)
    expect_s3_class(err, "erreur_apply")
    expect_identical(err$refus, "comparaison_incomplete", info = jeton)
    expect_match(conditionMessage(err), jeton, fixed = TRUE)
    # Refused BEFORE the first statement: no DELETE, no INSERT, no write.
    expect_length(capture$appels, 0L)
    expect_length(capture$ecritures, 0L)
  }
})

test_that("the build verifier checks the minted profile tokens, not only the scalar ones", {
  reference <- artefacts_fixture_reference()
  profile <- artefacts_fixture_profile_artefact()$artefact$contenu
  projection <- list(descriptor = profile$descriptor, facts = profile$faits$facts,
    axes = profile$faits$axes, provenance = profile$provenance,
    datasets = profile$faits$datasets, vintages = profile$faits$vintages)
  handler <- REGISTRE_FORMES_RESSOURCE[["declared_profile"]]
  bon <- comparaison_profil_ressource(projection, "distribution_dpe", reference)
  expect_true(verifier_jetons_comparaison(handler, projection, "distribution_dpe", reference, bon))
  for (cas in list(
    list(champ = "profile_content_version", valeur = "autre-faits"),
    list(champ = "reference_content_version", valeur = "autre-reference"),
    list(champ = "content_version", valeur = NA_character_))) {
    mauvais <- bon
    mauvais[[cas$champ]] <- cas$valeur
    expect_error(verifier_jetons_comparaison(handler, projection, "distribution_dpe",
      reference, mauvais), "Profile comparison", info = cas$champ)
  }
  mauvais <- bon; mauvais$content_version <- NULL
  expect_error(verifier_jetons_comparaison(handler, projection, "distribution_dpe",
    reference, mauvais), "content_version")
})

test_that("the splitter records BOTH comparison tokens for a detail-backed declared profile", {
  reference <- artefacts_fixture_reference()
  profile <- artefacts_fixture_profile_artefact()$artefact$contenu
  base <- list(descriptor = profile$descriptor, facts = profile$faits$facts,
    axes = profile$faits$axes, provenance = profile$provenance,
    datasets = profile$faits$datasets, vintages = profile$faits$vintages)
  # Declared detail-backed comparison (no scalar dependency) — #1340.
  declare <- comparaison_profil_ressource(base, "distribution_dpe", reference)
  local_mocked_bindings(project_declared_profile_comparisons = function(profiles, rows,
      profile_content_version, reference_content_version)
    list(groups = data.frame(), territories = data.frame(), lineage = data.frame(),
         profile_content_version = profile_content_version,
         reference_content_version = reference_content_version))
  calcule <- comparaison_profil_ressource(base, "distribution_dpe", reference)
  for (comparaison in list(declare, calcule)) {
    expect_true(is.character(comparaison$content_version) && nzchar(comparaison$content_version))
    expect_true(is.character(comparaison$profile_content_version) &&
                nzchar(comparaison$profile_content_version))
    expect_identical(comparaison$reference_content_version, reference$content_version)
    # The version is the producer's own function of the comparison, never the
    # resource version.
    sans <- comparaison; sans$content_version <- NULL
    expect_identical(comparaison$content_version, profile_content_version(sans))
  }
})
