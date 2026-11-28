# Slow tier (#1172): builds the full adopt fixture once (payload profiles and
# AEDAR canonical manifest, ~22 s) and proves every resource artefact has an
# attested lineage whose lock leaves, producer pins and manifest inputs each
# carry a declared, observed fingerprint under the owner's option (c) contract.
# It really calls: .adopt_db_fixture() (builds every producer projection and the sortie
# on disk), splitter_sortie(), charger_artefacts_construits() and
# verifier_gel_lignage_ressource(); it never calls adopter_*, apply, the registry
# readers/writers or any connection, so those are NOT subjects.
# The runner reads ONLY this one line (scripts/run-slow-tests.R takes the first match).
# Subject files: pipeline/R/splitter_ressources.R, pipeline/R/artefact_ressource.R, pipeline/R/source_digests.R, pipeline/R/source_derivees.R, pipeline/R/sortie_adoptable.R, pipeline/R/release_freeze.R, pipeline/R/theme_mobilite.R, pipeline/R/apply_publication.R, pipeline/R/plan_publication.R, pipeline/R/publish_scalar.R, pipeline/R/publish_profile.R, pipeline/R/publish_profile_artifact.R, pipeline/R/aedar_aggregates.R, pipeline/tests/testthat/helper-adopt-db-fixture.R, pipeline/tests/testthat/helper-adaptateurs-formes.R, pipeline/tests/testthat/helper-artefacts-ressource.R
# Run explicitly with testthat::test_file(..., package="lusk") from pipeline/.

local({
  withr::local_dir(file.path(pkgload::pkg_path(), "tests", "testthat"))
  for (helper in list.files(file.path(pkgload::pkg_path(), "tests", "testthat"),
                            pattern = "^helper.*\\.R$", full.names = TRUE))
    source(helper, local = environment())

test_that("adopt fixture gives every resource a strict declared leaf lineage", {
  fixture <- .adopt_db_fixture()
  on.exit(unlink(c(fixture$sortie, fixture$root, fixture$aedar_dir,
    fixture$base_metadata), recursive = TRUE), add = TRUE)
  builds <- splitter_sortie(fixture$sortie, root = fixture$root,
    projections = fixture$projections, reference = fixture$reference,
    metadata_directory = fixture$metadata_directory, verrous = fixture$lock)
  artefacts <- charger_artefacts_construits(builds, fixture$root)
  declarations <- declarations_sources_derivees()
  kinds <- c("observed_read", "locked", "producer_pin", "manifest_input",
             "attested_pin", "attestation")
  expect_true(nrow(builds) >= 8L)
  expect_setequal(names(artefacts), as.character(builds$ressource))
  for (id in names(artefacts)) {
    lignage <- artefacts[[id]]$digests_lignage
    expect_true(is.list(lignage) && length(lignage) > 0L, info = id)
    for (source in names(lignage)) {
      entree <- lignage[[source]]
      info <- paste(id, source)
      expect_identical(as.character(entree$source_id), source, info = info)
      expect_false(isTRUE(entree$absent), info = info)
      expect_true(is.character(entree$digest) && length(entree$digest) == 1L &&
                    !is.na(entree$digest) && nzchar(entree$digest), info = info)
      expect_true(entree$algorithm %in% c("sha256", "sha1"), info = info)
      expect_identical(entree$observed, entree$expected, info = info)
      expect_true(entree$kind %in% kinds, info = info)

      if (entree$kind %in% c("observed_read", "locked")) {
        expect_true(source %in% names(fixture$lock), info = info)
        expect_true(is.character(entree$sha256) && length(entree$sha256) == 1L &&
                      !is.na(entree$sha256) && nzchar(entree$sha256), info = info)
      }
      if (entree$kind %in% c("producer_pin", "manifest_input", "attested_pin")) {
        expect_true(entree$derived_id %in% names(declarations), info = info)
        expect_true(source %in% declarations[[entree$derived_id]]$inputs, info = info)
      }
      if (identical(entree$kind, "attestation")) {
        expect_true(is.character(entree$sha256) && length(entree$sha256) == 1L &&
                      !is.na(entree$sha256) && nzchar(entree$sha256), info = info)
        expect_true(is.list(entree$content) &&
                      identical(entree$content$source_id, entree$derived_id) &&
                      is.list(entree$content$pins) &&
                      is.character(entree$content$justification) &&
                      length(entree$content$justification) == 1L &&
                      nzchar(entree$content$justification), info = info)
      }
    }
    acceptable <- tryCatch({
      verifier_gel_lignage_ressource(artefacts[[id]], registre = fixture$lock)
      TRUE
    }, error = function(e) FALSE)
    expect_true(acceptable, info = id)
  }
})
})
