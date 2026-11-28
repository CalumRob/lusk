# Declared derived sources (#1189, owner option c) ----------------------------
# A derived editorial source id is never exempted and never replaced by a
# surrogate raw id. Its producer declares the ordered inputs; the shared freeze
# resolver reads each fingerprint where it already lives and records each leaf.

declarations_sources_derivees <- function() stats::setNames(list(
  ocsge_reseaux_routiers = declaration_source_derivee_ocsge(),
  raccordement_gtfs_national = declaration_source_derivee_raccordement(),
  aedar_bretagne = declaration_source_derivee_aedar()),
  c("ocsge_reseaux_routiers", "raccordement_gtfs_national", "aedar_bretagne"))

lire_attestation_raccordement <- function(chemin) {
  if (!is.character(chemin) || length(chemin) != 1L || is.na(chemin) ||
      !nzchar(chemin) || !file.exists(chemin))
    stop("Raccordement attestation file is missing", call. = FALSE)
  content <- tryCatch(jsonlite::fromJSON(chemin, simplifyVector = FALSE),
    error = function(e) stop("Raccordement attestation is not valid JSON", call. = FALSE))
  declaration <- declaration_source_derivee_raccordement()
  if (!identical(content$schema, "lusk-raccordement-sortie-attestation-v1") ||
      !identical(content$source_id, declaration$source_id) ||
      !is.list(content$pins) || !setequal(names(content$pins), declaration$inputs) ||
      !is.character(content$justification) || length(content$justification) != 1L ||
      is.na(content$justification) || !nzchar(trimws(content$justification)))
    stop("Raccordement attestation schema, source id, pins or justification is invalid",
         call. = FALSE)
  observed <- vapply(content$pins, function(x) as.character(x)[[1L]], character(1))
  expected <- declaration$expected_sha256[declaration$inputs]
  if (anyNA(observed) || !identical(observed, expected))
    stop("Raccordement attestation pins differ from the producer constants",
         call. = FALSE)
  list(content = content, sha256 = empreinte_fichier(chemin),
       chemin = normalizePath(chemin, winslash = "/", mustWork = TRUE))
}

normaliser_attestation_raccordement <- function(attestation) {
  if (is.null(attestation)) return(NULL)
  if (is.list(attestation) && !is.null(attestation$content) &&
      !is.null(attestation$sha256)) return(attestation)
  lire_attestation_raccordement(attestation)
}

ligne_source_derivee <- function(derived_id, input, kind, algorithm = "sha256",
                                 expected = NA_character_, observed = NA_character_,
                                 absent = FALSE, ...) {
  scalaire <- function(x) {
    valeur <- as.character(x)
    if (length(valeur) != 1L) NA_character_ else valeur
  }
  expected <- scalaire(expected); observed <- scalaire(observed)
  list(source_id = input, derived_id = derived_id, kind = kind,
    algorithm = algorithm, expected = expected, observed = observed,
    digest = observed,
    sha256 = if (identical(algorithm, "sha256")) observed else NA_character_,
    sha1 = if (identical(algorithm, "sha1")) observed else NA_character_,
    absent = isTRUE(absent), ...)
}

resoudre_source_derivee_verrouillee <- function(declaration, digests, verrous) {
  records <- lapply(declaration$inputs, function(input) {
    digest <- digests[[input]]
    verrou <- verrous[[input]]
    ligne_source_derivee(declaration$source_id, input, "locked",
      expected = verrou$sha256, observed = digest$sha256,
      absent = is.null(digest) || is.null(verrou))
  })
  stats::setNames(records, declaration$inputs)
}

resoudre_source_derivee_raccordement <- function(declaration, digests,
                                                 attestation = NULL) {
  attestation <- normaliser_attestation_raccordement(attestation)
  records <- lapply(declaration$inputs, function(input) {
    digest <- digests[[input]]
    observed <- digest$sha256
    kind <- "observed"
    absent <- is.null(digest)
    if (absent && !is.null(attestation) &&
        identical(attestation$content$source_id, declaration$source_id)) {
      observed <- attestation$content$pins[[input]]
      kind <- "attested_pin"
      absent <- FALSE
    }
    ligne_source_derivee(declaration$source_id, input, kind,
      expected = declaration$expected_sha256[[input]], observed = observed,
      absent = absent, attestation_sha256 = attestation$sha256)
  })
  records <- stats::setNames(records, declaration$inputs)
  if (!is.null(attestation) && any(vapply(records, function(x)
    identical(x$kind, "attested_pin"), logical(1)))) {
    records[[paste0("attestation:", declaration$source_id)]] <-
      ligne_source_derivee(declaration$source_id,
        paste0("attestation:", declaration$source_id), "attestation",
        expected = attestation$sha256, observed = attestation$sha256,
        content = attestation$content, chemin = attestation$chemin)
  }
  records
}

localiser_aedar_sortie_gel <- function(sortie) {
  for (candidat in c(file.path(sortie, "aedar"),
                     file.path(sortie, "aedar", "canonical"),
                     file.path(sortie, "data", "processed", "aedar")))
    if (all(file.exists(file.path(candidat, AEDAR_CANONICAL_FILES)))) return(candidat)
  NULL
}

manifeste_aedar_evidence <- function(sortie, evidence) {
  if (!is.null(evidence$aedar_manifest)) return(evidence$aedar_manifest)
  if (is.null(sortie)) return(NULL)
  directory <- localiser_aedar_sortie_gel(sortie)
  if (is.null(directory)) return(NULL)
  path <- file.path(directory, NOM_MANIFESTE_COMPARAISON_AEDAR)
  if (!file.exists(path)) return(NULL)
  validate_aedar_comparison_manifest_file(path, directory, verify_parts = FALSE)
}

resoudre_source_derivee_aedar <- function(declaration, sortie = NULL,
                                          evidence = list()) {
  records <- lapply(declaration$inputs, function(input) {
    expected <- declaration$expected[[input]]
    if (identical(input, "aedar_comparison_input_content_version")) return(NULL)
    ligne_source_derivee(declaration$source_id, input, "producer_pin",
      algorithm = expected$algorithm, expected = expected$digest,
      observed = expected$digest)
  })
  records <- Filter(Negate(is.null), records)
  manifest <- manifeste_aedar_evidence(sortie, evidence)
  valid <- FALSE
  observed <- NA_character_
  detail <- "AEDAR comparison manifest is missing"
  if (!is.null(manifest)) {
    observed <- as.character(manifest$input_content_version)[[1L]]
    valid <- isTRUE(tryCatch({
      validate_aedar_comparison_input_identity(manifest$input_identity,
        manifest$input_content_version,
        reference_content_version = manifest$reference_content_version,
        require_littoral = is.list(manifest$littoral_summaries) &&
          isTRUE(manifest$littoral_summaries$row_count > 0L))
      TRUE
    }, error = function(e) { detail <<- conditionMessage(e); FALSE }))
    if (valid) detail <- ""
  }
  records[["aedar_comparison_input_content_version"]] <-
    ligne_source_derivee(declaration$source_id,
      "aedar_comparison_input_content_version", "manifest_input",
      expected = observed, observed = observed, absent = !valid, valid = valid,
      detail = detail)
  stats::setNames(records, declaration$inputs)
}

resoudre_source_derivee <- function(source_id, digests = list(), verrous = list(),
                                    sortie = NULL, attestation = NULL,
                                    evidence = list()) {
  declarations <- declarations_sources_derivees()
  declaration <- declarations[[source_id]]
  if (is.null(declaration)) return(stats::setNames(list(
    ligne_source_derivee(source_id, source_id, "undeclared", absent = TRUE)), source_id))
  records <- switch(declaration$kind,
    locked = resoudre_source_derivee_verrouillee(declaration, digests, verrous),
    package = resoudre_source_derivee_raccordement(declaration, digests, attestation),
    aedar = resoudre_source_derivee_aedar(declaration, sortie, evidence),
    stop("Unknown derived source kind", call. = FALSE))
  stats::setNames(records, names(records))
}

verifier_empreintes_derivees <- function(records, verrous = list()) {
  declarations <- declarations_sources_derivees()
  for (record in records) {
    if (is.null(record$derived_id)) next
    if (identical(record$kind, "undeclared"))
      stop(erreur_gel_release("source_derivee_non_declaree", paste0(
        "Gel de release : source dérivée non déclarée '", record$derived_id,
        "' — publication refusée, zéro écriture.")))
    if (identical(record$kind, "attestation")) {
      if (record$absent || is.na(record$observed) || !nzchar(record$observed) ||
          is.null(record$content) || is.null(record$content$justification))
        stop(erreur_gel_release("attestation_invalide", paste0(
          "Gel de release : attestation invalide pour '", record$derived_id,
          "' — publication refusée, zéro écriture.")))
      declaration <- declarations[[record$derived_id]]
      if (!is.null(declaration) && identical(declaration$kind, "package")) {
        observe <- vapply(record$content$pins, function(x) as.character(x)[[1L]],
          character(1))
        attendu <- declaration$expected_sha256[declaration$inputs]
        if (!identical(observe, attendu))
          stop(erreur_gel_release("derive", paste0(
            "Gel de release : dérive de l'attestation '", record$derived_id,
            "' — publication refusée, zéro écriture.")))
      }
      next
    }
    if (record$absent)
      stop(erreur_gel_release("empreinte_absente", paste0(
        "Gel de release : empreinte absente pour ", record$source_id,
        " (source dérivée ", record$derived_id, ") — publication refusée, zéro écriture.")))
    if (identical(record$kind, "manifest_input")) {
      if (!isTRUE(record$valid))
        stop(erreur_gel_release("empreinte_absente", paste0(
          "Gel de release : ", record$detail, " (source dérivée ",
          record$derived_id, ") — publication refusée, zéro écriture.")))
      next
    }
    declaration <- declarations[[record$derived_id]]
    expected <- record$expected
    if (identical(record$kind, "locked") && !is.null(verrous[[record$source_id]]))
      expected <- verrous[[record$source_id]]$sha256
    if (!is.null(declaration) && identical(declaration$kind, "package") &&
        record$source_id %in% declaration$inputs)
      expected <- declaration$expected_sha256[[record$source_id]]
    if (!is.null(declaration) && identical(declaration$kind, "aedar") &&
        identical(record$kind, "producer_pin"))
      expected <- declaration$expected[[record$source_id]]$digest
    if (is.na(expected) || !nzchar(expected))
      stop(erreur_gel_release("sans_reference", paste0(
        "Gel de release : aucune référence pour '", record$source_id,
        "' (source dérivée ", record$derived_id,
        ") — publication refusée, zéro écriture.")))
    if (!identical(expected, record$observed))
      stop(erreur_gel_release("derive", paste0(
        "Gel de release : dérive de '", record$source_id, "' (source dérivée ",
        record$derived_id, ") — publication refusée, zéro écriture (attendu ",
        expected, ", observé ", record$observed, ").")))
  }
  invisible(TRUE)
}

ids_sources_derivees_run <- function(sortie, digests) {
  declarations <- declarations_sources_derivees()
  ids <- character()
  for (id in names(declarations)) {
    declaration <- declarations[[id]]
    present <- switch(declaration$kind,
      locked = any(grepl("^ocsge_reseaux_[0-9]{2}_[0-9]{4}$", names(digests))),
      package = any(declaration$inputs %in% names(digests)) ||
        dir.exists(file.path(sortie, "series-serving", "raccordement_courbe")),
      aedar = !is.null(localiser_aedar_sortie_gel(sortie)), FALSE)
    if (present) ids <- c(ids, id)
  }
  ids
}

enrichir_lignage_attestation <- function(artefacts, attestation = NULL) {
  attestation <- normaliser_attestation_raccordement(attestation)
  if (is.null(attestation)) return(artefacts)
  lapply(artefacts, function(artefact) {
    if (!is.list(artefact) || !is.list(artefact$contenu)) return(artefact)
    ids <- sources_provenance_ressource(artefact$contenu$provenance)
    if (!"raccordement_gtfs_national" %in% ids) return(artefact)
    lignage <- artefact$digests_lignage %||% list()
    inputs <- declaration_source_derivee_raccordement()$inputs
    observed <- any(vapply(lignage, function(x) is.list(x) &&
      identical(x$kind, "observed") && x$source_id %in% inputs &&
      !isTRUE(x$absent), logical(1)))
    if (!observed) {
      lignage <- lignage[!vapply(lignage, function(x) is.list(x) &&
        (identical(x$source_id, "raccordement_gtfs_national") ||
         x$source_id %in% inputs ||
         identical(x$kind, "attestation")), logical(1))]
      artefact$digests_lignage <- c(lignage,
        resoudre_source_derivee("raccordement_gtfs_national",
          attestation = attestation))
    }
    artefact
  })
}

digests_avec_sources_derivees <- function(digests, sortie, verrous = list(),
                                          attestation = NULL) {
  for (id in ids_sources_derivees_run(sortie, digests)) {
    records <- resoudre_source_derivee(id, digests = digests, verrous = verrous,
      sortie = sortie, attestation = attestation)
    digests <- c(digests, records)
  }
  deduper_digests(digests)
}
