# Offline adoption preflight (#1189) -------------------------------------------
executer_preflight_sortie <- function(args, ...) {
  usage <- paste0("Usage: Rscript scripts/verifier-sortie-adoptable.R <sortie> ",
    "[--attestation <file>] (from pipeline/)")
  if (!is.character(args) || !length(args) %in% c(1L, 3L) ||
      (length(args) == 3L && !identical(args[[2L]], "--attestation")))
    stop(usage, call. = FALSE)
  attestation <- if (length(args) == 3L) args[[3L]] else NULL
  resultat <- verifier_sortie_adoptable(args[[1L]], attestation = attestation, ...)
  if (resultat$ok) 0L else 1L
}

# Split a kept sortie into a temporary Artefact de ressource store, then run the
# SAME per-resource lineage freeze used by plan/apply/adopt. No serving database
# connection, no live listing and no write to the kept sortie.
verifier_sortie_adoptable <- function(sortie, root = NULL, lock = NULL,
                                      registre = NULL, projections = NULL,
                                      reference = NULL, digests = NULL,
                                      metadata_directory = NULL, attestation = NULL,
                                      out = stdout()) {
  if (!is.character(sortie) || length(sortie) != 1L || is.na(sortie) ||
      !nzchar(sortie) || !dir.exists(sortie))
    stop("Preflight requires one existing sortie directory", call. = FALSE)
  racine_temporaire <- is.null(root)
  if (racine_temporaire) root <- tempfile("sortie-adoptable-")
  on.exit(if (racine_temporaire && dir.exists(root)) unlink(root, recursive = TRUE),
          add = TRUE)

  if (is.null(registre)) registre <- lire_lock(lock)
  attestation <- normaliser_attestation_raccordement(attestation)
  builds <- splitter_sortie(sortie, root = root, projections = projections,
    reference = reference, digests = digests, metadata_directory = metadata_directory,
    verrous = registre, attestation = attestation)

  artefacts <- if (nrow(builds)) charger_artefacts_construits(builds, root) else list()
  if (!nrow(builds)) {
    resultat <- data.frame(ressource = "<sortie>", forme = "<split>",
      version = NA_character_, statut = "REFUSED", raison = "aucune_ressource",
      detail = "Aucune ressource produite par le splitter.", stringsAsFactors = FALSE)
  } else {
    lignes <- lapply(seq_len(nrow(builds)), function(i) {
      id <- as.character(builds$ressource[[i]])
      artefact <- artefacts[[id]]
      verdict <- tryCatch({
        verifier_gel_lignage_ressource(artefact, registre = registre,
          sortie = sortie, attestation = attestation)
        list(statut = "OK", raison = "", detail = "")
      }, error = function(e) list(statut = "REFUSED",
        raison = raison_erreur_gel(e), detail = conditionMessage(e)))
      data.frame(ressource = id, forme = as.character(builds$forme[[i]]),
        version = as.character(builds$version[[i]]), statut = verdict$statut,
        raison = verdict$raison, detail = verdict$detail, stringsAsFactors = FALSE)
    })
    resultat <- do.call(rbind, lignes)
    rownames(resultat) <- NULL
  }

  # Reuse adoption's typed AEDAR and closed-inventory refusals; never report a
  # false green when an expected resource was omitted.
  attendues <- attr(builds, "inventaire_attendu")
  if (is.null(attendues) && !is.null(projections))
    attendues <- inventaire_ressources_projections(projections)
  refus <- Filter(Negate(is.null), list(
    refus_inventaire_adoption(builds, attendues),
    refus_aedar_adoption(builds, artefacts)))
  if (length(refus)) {
    refuse <- do.call(rbind, refus)
    resultat <- rbind(resultat, data.frame(ressource = refuse$ressource,
      forme = refuse$forme, version = refuse$version, statut = "REFUSED",
      raison = refuse$motif, detail = refuse$parties, stringsAsFactors = FALSE))
    rownames(resultat) <- NULL
  }

  for (i in seq_len(nrow(resultat))) {
    ligne <- resultat[i, , drop = FALSE]
    suffixe <- if (identical(ligne$statut, "REFUSED"))
      paste0(" raison=", ligne$raison, " detail=", ligne$detail) else ""
    cat(sprintf("ressource=%s forme=%s version=%s statut=%s%s\n",
      ligne$ressource, ligne$forme, ligne$version, ligne$statut, suffixe), file = out)
  }
  formes <- names(REGISTRE_FORMES_RESSOURCE)[names(REGISTRE_FORMES_RESSOURCE) %in%
    unique(resultat$forme)]
  par_forme <- do.call(rbind, lapply(formes, function(forme) {
    lignes <- resultat[resultat$forme == forme, , drop = FALSE]
    data.frame(forme = forme, ok = sum(lignes$statut == "OK"),
      refused = sum(lignes$statut == "REFUSED"), stringsAsFactors = FALSE)
  }))
  for (i in seq_len(nrow(par_forme)))
    cat(sprintf("forme=%s OK=%d REFUSED=%d\n", par_forme$forme[[i]],
      par_forme$ok[[i]], par_forme$refused[[i]]), file = out)
  ok <- nrow(resultat) > 0L && all(resultat$statut == "OK")
  cat(sprintf("preflight=%s OK=%d REFUSED=%d zero_database=true\n",
    if (ok) "OK" else "REFUSED", sum(resultat$statut == "OK"),
    sum(resultat$statut == "REFUSED")), file = out)
  invisible(list(ok = ok, ressources = resultat, par_forme = par_forme))
}
