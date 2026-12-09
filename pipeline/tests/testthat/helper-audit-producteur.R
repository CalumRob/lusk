# Producer-side structural audits (kept from helper-provenance-audit.R, #1354).
# The serving-DB audits were deleted with the v1 R publication code; the
# network-read and WFS-envelope audits still guard producer code and stay
# here with their tests (test-network-provenance.R, test-wfs-digest.R).

relatif_sous <- function(chemin, racine) {
  p <- normalizePath(chemin, winslash = "/", mustWork = TRUE)
  r <- normalizePath(racine, winslash = "/", mustWork = TRUE)
  sub(paste0("^", r, "/"), "", p)
}


AUTORISATIONS_RESEAU <- list(
  list(fichier = "^R/download\\.R$", motif = "utils::download\\.file\\(",
       raison = "resoudre_source() hache et enregistre un digest par source de manifeste",
       couvert = TRUE),
  list(fichier = "^R/manifest_habitat_dpe\\.R$", motif = "httr2::(request|req_perform)\\(",
       raison = "pull api DPE : tirer_api() -> resoudre_source() enregistre le digest .rds",
       couvert = TRUE),
  list(fichier = "^R/geometrie\\.R$", motif = "httr2::(request|req_perform)\\(",
       raison = "acquisition geometrie (httr2) : aucun digest depuis la suppression de publier_geometrie (#1354) - #1358 decide du sort de la geometrie",
       couvert = FALSE),
  list(fichier = "^R/aedar_aggregates\\.R$", motif = "utils::download\\.file",
       raison = "acquisition AEDAR content-pinned by sha1 in AEDAR_SOURCE_RESOURCES / by sha256 in AEDAR_TYPEQU_METADATA_RESOURCES — artefact separe, hors run des sept themes",
       couvert = FALSE)
)

FONCTIONS_RESEAU <- c(
  "download.file", "req_perform", "GET", "request", "curl_fetch",
  "url", "st_read", "read_csv", "fromJSON"
)
FONCTIONS_RESEAU_URL <- c("url", "st_read", "read_csv", "fromJSON")

auditer_appels_reseau <- function(racine, autorisations = AUTORISATIONS_RESEAU) {
  fichiers <- fichiers_structure(racine, motif = paste(FONCTIONS_RESEAU, collapse = "|"))
  trousses <- list()
  noms <- FONCTIONS_RESEAU
  for (f in fichiers) {
    rel <- relatif_sous(f, racine)
    source <- source_structure(f)
    appels <- appels_structure(source)
    sites <- appels[appels$fonction %in% noms, , drop = FALSE]
    sites <- sites[vapply(seq_len(nrow(sites)), function(i) {
      if (!sites$fonction[[i]] %in% FONCTIONS_RESEAU_URL) return(TRUE)
      grepl("https?://", appel_texte(sites[i, , drop = FALSE], source))
    }, logical(1)), , drop = FALSE]

    # A default such as `download = utils::download.file` is an audited network
    # seam even though it is a function reference, not a call. `fetch` and
    # `download_file` defaults remain excluded exactly as before.
    references <- references_structure(source, noms)
    references <- references[vapply(references$id, function(id) {
      ligne <- source$lignes[[references$line1[references$id == id][[1L]]]]
      if (grepl("(fetch|download_file)\\s*=", ligne)) return(FALSE)
      if (grepl("(^|,)\\s*download\\s*=", ligne)) return(TRUE)
      ancetres <- appels_ancetres(id, source)
      do_call <- ancetres[ancetres$fonction == "do.call", , drop = FALSE]
      if (!nrow(do_call)) return(FALSE)
      any(vapply(do_call$id, function(appel_id) {
        argument <- premier_argument_appel(appel_id, source)
        !is.na(argument) && appel_descendant_de(id, argument, source)
      }, logical(1)))
    }, logical(1)), , drop = FALSE]
    sites <- rbind(sites, references)
    sites <- sites[!duplicated(paste(sites$fonction, sites$line1, sites$col1)), ,
                   drop = FALSE]

    for (i in seq_len(nrow(sites))) {
      appel <- sites[i, , drop = FALSE]
      couvert <- FALSE; raison <- NA_character_
      ligne <- appel_ligne(appel, source)
      for (a in autorisations) {
        if (grepl(a$fichier, rel) && grepl(a$motif, ligne)) {
          couvert <- isTRUE(a$couvert)
          raison <- a$raison
          break
        }
      }
      trousses[[length(trousses) + 1L]] <- data.frame(
        fichier = rel, ligne = appel$line1[[1L]], couvert = couvert,
        autorise = !is.na(raison),
        raison = if (is.na(raison)) "" else raison,
        source = ligne, stringsAsFactors = FALSE
      )
    }
  }
  if (!length(trousses)) {
    return(data.frame(fichier = character(), ligne = integer(), couvert = logical(),
                      autorise = logical(), raison = character(), source = character()))
  }
  do.call(rbind, trousses)
}

verifier_structure_reseau <- function(racine, autorisations = AUTORISATIONS_RESEAU) {
  sites <- auditer_appels_reseau(racine, autorisations = autorisations)
  fautes <- sites[!sites$autorise, , drop = FALSE]
  if (nrow(fautes)) {
    stop(
      "Structural network-read audit — ", nrow(fautes),
      " undeclared network read(s):\n",
      paste0("  ", fautes$fichier, ":", fautes$ligne, "  ", fautes$source,
             collapse = "\n"),
      call. = FALSE
    )
  }
  invisible(sites)
}

# Hachage d'enveloppes WFS (issue #1119) ----------------------------------------
# Une réponse GetFeature porte un `timeStamp` volatile : la hacher rend le gel
# de release (ADR-0048) permanent. Le scanner repère toute sérialisation JSON
# hachée dont l'entrée ressemble à une réponse/enveloppe WFS entière ; seul le
# helper canonique (wfs_digest.R) est autorisé à hacher des features WFS.
MOTIF_HASH_JSON <- "sha256\\s*\\(.*toJSON\\s*\\("
MOTIF_ENVELOPPE_WFS <- "toJSON\\s*\\(\\s*(brut|reponse|response|collection|limites|enveloppe|collection_wfs)\\b"

enveloppe_wfs <- function(id, source, noms_enveloppe) {
  appels <- appels_structure(source)
  json <- appels[vapply(appels$id, function(appel_id) {
    appel_descendant_de(appel_id, id, source)
  }, logical(1)) & appels$fonction == "toJSON", , drop = FALSE]
  for (j in seq_len(nrow(json))) {
    argument <- premier_argument_appel(json$id[[j]], source)
    if (is.na(argument)) next
    texte <- trimws(noeud_texte(argument, source))
    if (grepl(paste0("^(", noms_enveloppe, ")\\b"), texte)) return(TRUE)
  }
  FALSE
}

auditer_hachages_wfs <- function(racine) {
  fichiers <- fichiers_structure(racine, motif = "sha256")
  trousses <- list()
  noms_enveloppe <- "brut|reponse|response|collection|limites|enveloppe|collection_wfs"
  for (f in fichiers) {
    rel <- relatif_sous(f, racine)
    source <- source_structure(f)
    appels <- appels_structure(source)
    hachages <- appels[appels$fonction == "sha256", , drop = FALSE]
    references <- references_do_call(source, "sha256")
    hachages <- rbind(hachages, references)
    for (i in seq_len(nrow(hachages))) {
      hachage <- hachages[i, , drop = FALSE]
      racine_hachage <- hachage$id
      if (!hachage$id %in% appels$id) {
        do_call <- appels_ancetres(hachage$id, source)
        do_call <- do_call[do_call$fonction == "do.call", , drop = FALSE]
        if (nrow(do_call)) racine_hachage <- do_call$id[[1L]]
      }
      enveloppe <- enveloppe_wfs(racine_hachage, source, noms_enveloppe)
      autorise <- !enveloppe || grepl("^R/wfs_digest\\.R$", rel)
      trousses[[length(trousses) + 1L]] <- data.frame(
        fichier = rel, ligne = hachage$line1[[1L]], enveloppe = enveloppe,
        autorise = autorise, source = appel_ligne(hachage, source),
        stringsAsFactors = FALSE
      )
    }
  }
  if (!length(trousses)) {
    return(data.frame(fichier = character(), ligne = integer(),
                      enveloppe = logical(), autorise = logical(),
                      source = character(), stringsAsFactors = FALSE))
  }
  do.call(rbind, trousses)
}

verifier_structure_hachages_wfs <- function(racine) {
  sites <- auditer_hachages_wfs(racine)
  fautes <- sites[sites$enveloppe & !sites$autorise, , drop = FALSE]
  if (nrow(fautes)) {
    stop(
      "Structural WFS-hash audit — ", nrow(fautes),
      " raw GetFeature envelope(s) hashed outside the canonical helper:\n",
      paste0("  ", fautes$fichier, ":", fautes$ligne, "  ", trimws(fautes$source),
             collapse = "\n"),
      call. = FALSE
    )
  }
  invisible(sites)
}

# Paramètres DBI positionnels (revue #1170) -----------------------------------
# RPostgres refuse une liste `params` nommée (« `params` must not be named »).
# Un test avec DBI mocké ne le voit pas : les appels dbExecute/dbGetQuery/
# dbSendQuery sont lus dans le parse data partagé et exigent des paramètres
# positionnels : `list(a, b)` ou `unname(as.list(x))`, jamais `list(nom = ...)`
# ni `as.list(...)` dont les noms viennent du data.frame.
