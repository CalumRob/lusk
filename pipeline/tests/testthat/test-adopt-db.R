# Adoption past-state proofs retired (#1219). The pre-049 adoption success
# proofs (schema fixture, row comparisons and the six guarded cases) were a
# proof about a past state: 049 is applied live, and 052 adds provenance columns
# a pre-049 schema cannot hold. Current behaviour (post-049 adoption refuses
# before reading dropped markers) is covered by test-adoption-post-049.R.
#
# The DB-free scalar-descriptor contract below is current behaviour and stays.

test_that("DPE-like fixture derives its semantic contract from the scalar descriptor", {
  reference <- artefacts_fixture_reference()
  source <- list(descriptor = list(indicator_id = "distribution_dpe", unit = "wrong",
      comparison_direction = "low", levels = "commune"),
    axes = data.frame(axis_name = "detail", axis_key = "d1", label = "D1",
      ordinal = 0L, unit = "wrong", stringsAsFactors = FALSE),
    provenance = data.frame(source_id = "s", vintage_id = "v", stringsAsFactors = FALSE),
    datasets = data.frame(source_id = "s", name = "S", stringsAsFactors = FALSE),
    vintages = data.frame(source_id = "s", vintage_id = "v", version = "v",
      reference_date = as.Date("2020-01-01"), publication_date = as.Date("2021-01-01"),
      stringsAsFactors = FALSE))
  scalar <- data.frame(indicator_id = "part_passoires", unit = "count",
    direction = "high", comparison_facet = "part_passoires",
    allowed_levels = I(list(c("commune", "epci", "departement", "region"))),
    stringsAsFactors = FALSE)
  profile <- .adopt_db_profile_projection(source, "distribution_dpe", reference,
    scalar_version = "facts-v1", comparison_scalar = "part_passoires",
    scalar_descriptor = scalar)
  expect_identical(profile$descriptor$unit, scalar$unit)
  expect_identical(profile$descriptor$comparison_direction, scalar$direction)
  expect_identical(profile$descriptor$comparison_scalar, scalar$comparison_facet)
  expect_true(all(profile$descriptor$levels %in%
    as.character(scalar$allowed_levels[[1L]])))
})
