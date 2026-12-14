sha_fixture <- function(x) paste(rep(x, 64), collapse = "")

verrous_fixture <- function(ids, sha = "a") {
  stats::setNames(lapply(ids, function(id) list(source_id = id,
    sha256 = sha_fixture(sha), acquired_at = "2026-11-28")), ids)
}

digests_fixture <- function(ids, sha = "a") {
  stats::setNames(lapply(ids, function(id) list(source_id = id,
    sha256 = sha_fixture(sha), bytes = 10L)), ids)
}

attestation_raccordement_fixture <- function() {
  declaration <- declaration_source_derivee_raccordement()
  list(schema = "lusk-raccordement-sortie-attestation-v1",
    source_id = declaration$source_id,
    pins = as.list(declaration$expected_sha256),
    justification = paste("pins unchanged in Git since 9996c3e2 and ee137ed5",
      "before the sortie build date"))
}

ecrire_attestation_fixture <- function() {
  chemin <- tempfile("attestation-raccordement-", fileext = ".json")
  jsonlite::write_json(attestation_raccordement_fixture(), chemin,
    auto_unbox = TRUE, pretty = TRUE)
  chemin
}

test_that("derived-source declarations are producer-owned and ordered", {
  declarations <- declarations_sources_derivees()
  expect_setequal(names(declarations),
    c("ocsge_reseaux_routiers", "raccordement_gtfs_national", "aedar_bretagne"))
  expect_identical(declarations$ocsge_reseaux_routiers$inputs,
    c("ocsge_artificialisation_22_2025", "ocsge_artificialisation_29_2024",
      "ocsge_artificialisation_35_2023", "ocsge_artificialisation_56_2024",
      "communes_limites", "epci"))
  expect_identical(declarations$raccordement_gtfs_national$inputs,
    c("raccordement_national_envelope", "raccordement_national_matrix",
      "population_raccordement"))
  expect_true(all(c("aedar_aggregate_commune", "aedar_typequ_registry",
    "aedar_comparison_input_content_version") %in%
    declarations$aedar_bretagne$inputs))
})

test_that("an undeclared derived source id refuses without exemption", {
  records <- resoudre_source_derivee("source_derivee_inconnue")
  expect_identical(records[[1L]]$kind, "undeclared")
  expect_error(verifier_empreintes_derivees(records), "source dérivée non déclarée")
})

test_that("the packaged raccordement attestation template matches producer pins", {
  chemin <- system.file("extdata", "attestations",
    "raccordement-kept-sortie.example.json", package = "lusk")
  expect_true(nzchar(chemin))
  expect_silent(lire_attestation_raccordement(chemin))
})

test_that("OCS-GE derived lineage checks every locked leaf and refuses missing or changed evidence", {
  id <- "ocsge_reseaux_routiers"
  inputs <- declaration_source_derivee_ocsge()$inputs
  verrous <- verrous_fixture(inputs)
  digests <- digests_fixture(inputs)
  records <- resoudre_source_derivee(id, digests = digests, verrous = verrous)
  expect_named(records, inputs)
  expect_true(all(vapply(records, function(x) identical(x$derived_id, id), logical(1))))
  expect_silent(verifier_empreintes_derivees(records))

  manquant <- digests[-1L]
  records <- resoudre_source_derivee(id, digests = manquant, verrous = verrous)
  expect_error(verifier_empreintes_derivees(records), "empreinte absente")

  derive <- digests
  derive[[1L]]$sha256 <- sha_fixture("f")
  records <- resoudre_source_derivee(id, digests = derive, verrous = verrous)
  expect_error(verifier_empreintes_derivees(records), "dérive")
})

test_that("raccordement requires observed pin evidence or an explicit matching attestation", {
  id <- "raccordement_gtfs_national"
  declaration <- declaration_source_derivee_raccordement()
  observed <- stats::setNames(lapply(declaration$inputs, function(input) {
    list(source_id = input, sha256 = declaration$expected_sha256[[input]], bytes = 10L)
  }), declaration$inputs)
  records <- resoudre_source_derivee(id, digests = observed)
  expect_named(records, declaration$inputs)
  expect_silent(verifier_empreintes_derivees(records))

  records <- resoudre_source_derivee(id, digests = list())
  expect_error(verifier_empreintes_derivees(records), "empreinte absente")

  chemin <- ecrire_attestation_fixture()
  on.exit(unlink(chemin), add = TRUE)
  attestation <- lire_attestation_raccordement(chemin)
  records <- resoudre_source_derivee(id, digests = list(), attestation = attestation)
  expect_silent(verifier_empreintes_derivees(records))
  attestations <- Filter(function(x) identical(x$kind, "attestation"), records)
  expect_length(attestations, 1L)
  expect_identical(attestations[[1L]]$sha256, attestation$sha256)
  expect_identical(attestations[[1L]]$content, attestation$content)

  changed <- observed
  changed[[1L]]$sha256 <- sha_fixture("f")
  records <- resoudre_source_derivee(id, digests = changed,
    attestation = attestation)
  expect_error(verifier_empreintes_derivees(records), "dérive")
})

test_that("AEDAR derived lineage records producer pins and validates the manifest input identity", {
  id <- "aedar_bretagne"
  declaration <- declaration_source_derivee_aedar()
  hashes <- stats::setNames(rep(sha_fixture("a"),
    length(c(paste0("mode:", AEDAR_ADDRESS_SOURCE_MODES), "address_origins",
      "density_reference", "density_artifact",
      "density_aggregate_content_version", "density_reference_identity",
      "density_reference_sha256", "density_reference_vintage"))),
    c(paste0("mode:", AEDAR_ADDRESS_SOURCE_MODES), "address_origins",
      "density_reference", "density_artifact",
      "density_aggregate_content_version", "density_reference_identity",
      "density_reference_sha256", "density_reference_vintage"))
  hashes[["density_reference_identity"]] <- MANIFEST_CLASSES_DENSITE$id[[1L]]
  hashes[["density_reference_sha256"]] <- MANIFEST_CLASSES_DENSITE$sha256[[1L]]
  hashes[["density_reference_vintage"]] <- MANIFEST_CLASSES_DENSITE$vintage[[1L]]
  identity <- as.character(jsonlite::toJSON(as.list(hashes), auto_unbox = TRUE))
  version <- paste(as.character(openssl::sha256(charToRaw(identity))), collapse = "")
  manifest <- list(input_identity = identity, input_content_version = version,
    reference_content_version = "reference-v1", littoral_summaries = list(row_count = 0L))
  records <- resoudre_source_derivee(id, evidence = list(aedar_manifest = manifest))
  expect_true(all(declaration$inputs %in% names(records)))
  expect_silent(verifier_empreintes_derivees(records))
  expect_identical(records[["aedar_comparison_input_content_version"]]$sha256, version)

  records <- resoudre_source_derivee(id, evidence = list())
  expect_error(verifier_empreintes_derivees(records), "empreinte absente")
})


test_that("la détection du run OCS-GE dérivé suit la signature Mobilité (#1424 S2)", {
  # Les ids courants sont canoniques et partagés avec Milieux : un run
  # Milieux seul (digests OCS-GE sans `communes_limites`) ne construit pas la
  # source dérivée Mobilité ; la conjonction avec l'entrée mobilité-only la
  # signale.
  digests_milieux <- digests_fixture(IDS_OCSGE_ARTIFICIALISATION_COURANTS)
  expect_false("ocsge_reseaux_routiers" %in%
                 ids_sources_derivees_run(tempfile("sortie-"), digests_milieux))

  digests_mobilite <- digests_fixture(
    c(IDS_OCSGE_ARTIFICIALISATION_COURANTS, "communes_limites"))
  expect_true("ocsge_reseaux_routiers" %in%
                ids_sources_derivees_run(tempfile("sortie-"), digests_mobilite))
})
