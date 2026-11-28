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
    c("ocsge_reseaux_22_2025", "ocsge_reseaux_29_2024",
      "ocsge_reseaux_35_2023", "ocsge_reseaux_56_2024",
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

test_that("global and per-resource freezes share the derived-source resolver", {
  inputs <- declaration_source_derivee_ocsge()$inputs
  verrous <- verrous_fixture(inputs)
  digests <- digests_fixture(inputs)
  sortie <- tempfile("sortie-gel-derive-"); dir.create(sortie)
  lock <- tempfile("lock-derive-", fileext = ".json")
  on.exit(unlink(c(sortie, lock), recursive = TRUE), add = TRUE)
  ecrire_lock(verrous, lock)
  ecrire_digests_source(unname(digests), file.path(sortie, NOM_DIGESTS))
  expect_true(verifier_gel_release(sortie, lock = lock))

  lignage <- digests_lignage_ressource("ocsge_reseaux_routiers",
    digests = digests, verrous = verrous, sortie = sortie)
  artefact <- list(ressource = "surface_reseaux_routiers", digests_lignage = lignage)
  expect_silent(verifier_gel_lignage_ressource(artefact, registre = verrous,
    sortie = sortie))

  derive <- digests; derive[[1L]]$sha256 <- sha_fixture("f")
  ecrire_digests_source(unname(derive), file.path(sortie, NOM_DIGESTS))
  expect_error(verifier_gel_release(sortie, lock = lock), "dérive")
})

test_that("changing a producer pin constant refuses an older resolved sidecar", {
  declaration <- declaration_source_derivee_raccordement()
  observed <- stats::setNames(lapply(declaration$inputs, function(input) {
    list(source_id = input, kind = "package_pin",
      sha256 = declaration$expected_sha256[[input]], bytes = 10L)
  }), declaration$inputs)
  records <- resoudre_source_derivee("raccordement_gtfs_national", digests = observed)
  modifiee <- declaration
  modifiee$expected_sha256[[1L]] <- sha_fixture("f")
  local_mocked_bindings(declaration_source_derivee_raccordement = function() modifiee,
    .package = "lusk")
  expect_error(verifier_empreintes_derivees(records), "dérive")
})

test_that("global freeze accepts recorded raccordement pins without lock entries", {
  declaration <- declaration_source_derivee_raccordement()
  digests <- stats::setNames(lapply(declaration$inputs, function(input) {
    list(source_id = input, kind = "package_pin",
      sha256 = declaration$expected_sha256[[input]], bytes = 10L)
  }), declaration$inputs)
  sortie <- tempfile("sortie-gel-racc-"); dir.create(sortie)
  lock <- tempfile("lock-racc-", fileext = ".json")
  on.exit(unlink(c(sortie, lock), recursive = TRUE), add = TRUE)
  temoin <- digests_fixture("temoin")
  ecrire_lock(verrous_fixture("temoin"), lock)
  ecrire_digests_source(unname(c(temoin, digests)), file.path(sortie, NOM_DIGESTS))
  expect_true(verifier_gel_release(sortie, lock = lock))
  dir.create(file.path(sortie, "series-serving", "raccordement_courbe"),
    recursive = TRUE)
  ecrire_digests_source(unname(temoin), file.path(sortie, NOM_DIGESTS))
  expect_error(verifier_gel_release(sortie, lock = lock), "empreinte absente")
})

test_that("an explicit raccordement attestation is retained as receipt lineage", {
  chemin <- ecrire_attestation_fixture()
  on.exit(unlink(chemin), add = TRUE)
  attestation <- lire_attestation_raccordement(chemin)
  artefact <- list(contenu = list(provenance = data.frame(
    source_id = "raccordement_gtfs_national", vintage_id = "2026-10-21")),
    digests_lignage = list(raccordement_gtfs_national = list(
      source_id = "raccordement_gtfs_national", sha256 = NA_character_, absent = TRUE)))
  enrichi <- enrichir_lignage_attestation(list(raccordement_tc = artefact),
    attestation)$raccordement_tc
  records <- Filter(function(x) identical(x$kind, "attestation"),
    enrichi$digests_lignage)
  expect_length(records, 1L)
  expect_identical(records[[1L]]$content, attestation$content)
  expect_identical(records[[1L]]$sha256, attestation$sha256)
  expect_silent(verifier_gel_lignage_ressource(enrichi, registre = list()))
})

test_that("derived lineage changes the sidecar but not artefact content or version", {
  reference <- artefacts_fixture_reference()
  projections <- list(
    surface_reseaux_routiers = artefacts_fixture_scalar_indicator(
      "surface_reseaux_routiers", "ocsge_reseaux_routiers", seq_len(nrow(reference$rows))),
    raccordement_tc = artefacts_fixture_scalar_indicator(
      "raccordement_tc", "raccordement_gtfs_national", seq_len(nrow(reference$rows))),
    raccordement_courbe = list(
      descriptor = list(dataset_id = "raccordement_courbe"),
      facts = data.frame(dataset_id = "raccordement_courbe", value = 1),
      provenance = data.frame(source_id = "raccordement_gtfs_national",
        vintage_id = "2026-10-21")),
    aedar = list(
      descriptor = list(indicator_id = "aedar"),
      facts = data.frame(territory_id = "c1", value = 1),
      source = list(source_id = "aedar_bretagne", vintage = "2026-v1")))
  for (forme in names(REGISTRE_FORMES_RESSOURCE)) {
    projections[[forme]] <- switch(forme,
      scalar = projections[c("surface_reseaux_routiers", "raccordement_tc")],
      owned_series = list(raccordement_courbe = projections$raccordement_courbe),
      aedar = list(aedar = projections$aedar),
      NULL)
  }
  projections$scalar$surface_reseaux_routiers$datasets <-
    data.frame(source_id = "ocsge_reseaux_routiers", name = "OCS-GE")
  projections$scalar$surface_reseaux_routiers$vintages <-
    data.frame(source_id = "ocsge_reseaux_routiers", vintage_id = "2023-2025")
  projections$scalar$raccordement_tc$datasets <-
    data.frame(source_id = "raccordement_gtfs_national", name = "GTFS national")
  projections$scalar$raccordement_tc$vintages <-
    data.frame(source_id = "raccordement_gtfs_national", vintage_id = "2026-10-21")
  projections <- projections[c("scalar", "owned_series", "aedar")]

  digests_ocsge <- digests_fixture(declaration_source_derivee_ocsge()$inputs)
  verrous_ocsge <- verrous_fixture(declaration_source_derivee_ocsge()$inputs)
  attestation <- lire_attestation_raccordement(ecrire_attestation_fixture())
  on.exit(unlink(attestation$chemin), add = TRUE)
  sortie <- tempfile("sortie-identite-"); dir.create(sortie)
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  root_avant <- tempfile("artefacts-avant-"); root_apres <- tempfile("artefacts-apres-")
  on.exit(unlink(c(root_avant, root_apres), recursive = TRUE), add = TRUE)

  for (forme in names(projections)) for (id in names(projections[[forme]])) {
    projection <- projections[[forme]][[id]]
    handler <- REGISTRE_FORMES_RESSOURCE[[forme]]
    descripteur <- attacher_declaration_ressource(
      projection[[handler$champ_descripteur]], id)
    provenance <- projection[[handler$champ_provenance]]
    faits <- faits_forme(handler, projection)
    comparaison <- if (forme == "scalar")
      comparaison_scalaire_ressource(projection, id, reference) else NULL
    contenu <- contenu_artefact(faits, descripteur, provenance, comparaison)
    source_id <- sources_provenance_ressource(provenance)[[1L]]
    avant <- ecrire_artefact_ressource(id, forme, contenu,
      digests_lignage = stats::setNames(list(list(source_id = source_id,
        sha256 = NA_character_, absent = TRUE)), source_id), root = root_avant)
    apres <- ecrire_artefact_ressource(id, forme, contenu,
      digests_lignage = digests_lignage_ressource(source_id,
        digests = if (identical(source_id, "ocsge_reseaux_routiers")) digests_ocsge else list(),
        verrous = if (identical(source_id, "ocsge_reseaux_routiers")) verrous_ocsge else list(),
        sortie = sortie, attestation = attestation), root = root_apres)
    expect_identical(apres$version, avant$version, info = id)
    contenu_avant <- lire_artefact_ressource(id, avant$version,
      root = root_avant)$contenu
    contenu_apres <- lire_artefact_ressource(id, apres$version,
      root = root_apres)$contenu
    expect_identical(serialize(contenu_apres, NULL), serialize(contenu_avant, NULL), info = id)
    expect_false(identical(lire_artefact_ressource(id, avant$version,
      root = root_avant)$digests_lignage, lire_artefact_ressource(id, apres$version,
      root = root_apres)$digests_lignage), info = id)
  }
})
