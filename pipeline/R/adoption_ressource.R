# Adoption d'une Ressource semantique de service (ADR-0049 step 2, #1142).
# La comparaison est exacte sur les lignes projetees par l'adaptateur de forme.
# Elle ne connait aucune table et ne contient aucune branche par forme.

# PostgreSQL dates, integer64 counts and numeric SQL values must compare by
# value, not by an R storage class chosen by the driver. Row order is not data.
normaliser_valeur_adoption <- function(x) {
  # Zero-row frames legitimately have different empty column types on the two
  # sides (logical() from a writer, character() from an empty DB fetch). No
  # datum is lost by normalising an empty non-list column to character().
  if (!length(x) && !is.list(x)) return(character())
  if (length(x) && !is.list(x) && all(is.na(x))) return(rep(NA_character_, length(x)))
  if (inherits(x, "integer64")) x <- as.integer(as.character(x))
  if (inherits(x, "Date")) x <- as.character(x)
  if (inherits(x, "POSIXt")) x <- format(x, "%Y-%m-%dT%H:%M:%OS6", tz = "UTC")
  if (is.numeric(x)) x <- as.numeric(x)
  x
}

.normaliser_colonnes_adoption <- function(x) {
  x <- as.data.frame(lapply(x, normaliser_valeur_adoption), stringsAsFactors = FALSE,
                     optional = TRUE)
  rownames(x) <- NULL
  x
}

# Whole-column ordering replaces the former per-row paste(serialize(row)). List
# columns (decoded jsonb) cannot be ordered directly. When the ordinary columns
# already identify every row they need no tie-breaker. Otherwise each tied JSON
# cell is encoded once to raw and match() assigns ONE shared, type-exact value code
# across both tables. This is never a whole persisted row and never a pasted key;
# exact identical() below remains the final authority.
.cles_adoption <- function(attendu, live) {
  listes <- names(attendu)[vapply(attendu, is.list, logical(1))]
  atomiques <- setdiff(names(attendu), listes)
  a <- attendu[, atomiques, drop = FALSE]
  b <- live[, atomiques, drop = FALSE]
  if (nrow(attendu) > 1L &&
      (!length(atomiques) || anyDuplicated(a) || anyDuplicated(b))) {
    for (colonne in listes) {
      valeurs <- lapply(c(attendu[[colonne]], live[[colonne]]),
                        function(value) serialize(value, NULL))
      codes <- match(valeurs, valeurs)
      a[[colonne]] <- codes[seq_len(nrow(attendu))]
      b[[colonne]] <- codes[nrow(attendu) + seq_len(nrow(live))]
    }
  }
  list(a = .cle_manquant_adoption(a), b = .cle_manquant_adoption(b))
}

# order() treats NA and NaN as tied missing values while identical() does not.
# Add a vectorised missing-kind key only for a column that contains both.
.cle_manquant_adoption <- function(x) {
  for (colonne in names(x)[vapply(x, is.numeric, logical(1))]) {
    valeurs <- x[[colonne]]
    if (any(is.na(valeurs)) && any(is.nan(valeurs))) {
      nom <- paste0(".adoption_missing_", colonne)
      while (nom %in% names(x)) nom <- paste0(nom, "_")
      x[[nom]] <- ifelse(is.na(valeurs), ifelse(is.nan(valeurs), 2L, 1L), 0L)
    }
  }
  x
}

.ordonner_adoption <- function(x, cles = x) {
  if (nrow(x) > 1L && ncol(cles) > 0L) {
    ordre <- do.call(order, c(unname(cles), list(method = "radix")))
    x <- x[ordre, , drop = FALSE]
  }
  rownames(x) <- NULL
  x
}

normaliser_adoption <- function(x) {
  if (is.data.frame(x)) {
    x <- .normaliser_colonnes_adoption(x)
    return(.ordonner_adoption(x, .cles_adoption(x, x)$a))
  }
  if (is.list(x)) {
    # Never drop a NULL / single-NA entry: an explicit absence is data, and
    # dropping it could turn a mismatch into a match.
    return(lapply(x, normaliser_adoption))
  }
  normaliser_valeur_adoption(x)
}

comparer_valeur_adoption <- function(attendu, live, ignore = character()) {
  # A missing side equals the other ONLY when that other side carries no row:
  # an artefact comparison with rows is never equal to a missing live one.
  if (is.null(attendu) || is.null(live))
    return(absence_comparaison(attendu) && absence_comparaison(live))
  if (is.data.frame(attendu) || is.data.frame(live)) {
    if (!is.data.frame(attendu) || !is.data.frame(live)) return(FALSE)
    if (length(setdiff(names(live), c(names(attendu), ignore)))) return(FALSE)
    # Extra built columns are real artefact content and must not disappear.
    if (length(setdiff(names(attendu), c(names(live), ignore)))) return(FALSE)
    colonnes <- intersect(names(live), names(attendu))
    colonnes <- setdiff(colonnes, ignore)
    attendu <- attendu[, colonnes, drop = FALSE]
    live <- live[, colonnes, drop = FALSE]
    if (nrow(attendu) != nrow(live)) return(FALSE)
    attendu <- .normaliser_colonnes_adoption(attendu)
    live <- .normaliser_colonnes_adoption(live)
    if (!identical(vapply(attendu, is.list, logical(1)),
                   vapply(live, is.list, logical(1)))) return(FALSE)
    cles <- .cles_adoption(attendu, live)
    return(identical(.ordonner_adoption(attendu, cles$a),
                     .ordonner_adoption(live, cles$b)))
  }
  if (absence_comparaison(attendu) && absence_comparaison(live)) return(TRUE)
  identical(normaliser_adoption(attendu), normaliser_adoption(live))
}

# NULL comparison and an empty comparison row set are the same absence. AEDAR's
# littoral sibling uses NULL before the extension and a zero-row frame after a
# current publication; neither contains a fact. Anything that carries a row, at
# any depth, is NOT an absence: the test is recursive and never true for rows.
absence_comparaison <- function(x) {
  if (is.null(x)) return(TRUE)
  if (is.data.frame(x)) return(nrow(x) == 0L)
  if (!is.list(x)) return(length(x) == 0L)
  all(vapply(x, absence_comparaison, logical(1)))
}

# Decode a jsonb column in byte-bounded parser calls. PostgreSQL object key order
# is not data; the historical top-level key canonicalisation is retained, while
# unnamed arrays keep their order instead of collapsing to an empty list.
.decoder_json_adoption <- function(x, limite_octets = 64 * 1024^2) {
  if (!length(x)) return(I(list()))
  if (length(limite_octets) != 1L || !is.finite(limite_octets) || limite_octets <= 0)
    stop("Adoption JSON chunk limit must be one positive finite byte count", call. = FALSE)
  x <- as.character(x)
  # The former per-cell jsonlite decoder refused SQL NULL and empty/whitespace
  # cells. Preserve that typed refusal instead of letting the batch turn NA into
  # invalid JSON text or an empty cell into a valid JSON empty string.
  invalides <- is.na(x) | !nzchar(trimws(x))
  if (any(invalides)) {
    premier <- which(invalides)[[1L]]
    stop(if (is.na(x[[premier]])) "missing value where TRUE/FALSE needed" else
           "parse error: premature EOF", call. = FALSE)
  }
  # cumsum() must be numeric: real AEDAR jsonb columns exceed R's integer range.
  tailles <- cumsum(as.numeric(nchar(x, type = "bytes")))
  resultats <- vector("list", length(x))
  debut <- 1L
  base <- 0
  while (debut <= length(x)) {
    # Greedy whole-cell chunks. A cell larger than the cap has no earlier boundary
    # and is decoded alone, so progress is always guaranteed.
    fin <- findInterval(base + limite_octets, tailles)
    if (fin < debut) fin <- debut
    lot <- x[debut:fin]
    valeurs <- jsonlite::fromJSON(paste0("[", paste(lot, collapse = ","), "]"),
                                  simplifyVector = FALSE)
    if (!is.list(valeurs) || length(valeurs) != length(lot))
      stop("Adoption JSON column did not decode one value per persisted row", call. = FALSE)
    noms <- lapply(valeurs, names)
    if (length(noms) && !all(vapply(noms, is.null, logical(1)))) {
      cles <- sort(unique(unlist(noms, use.names = FALSE)), method = "radix")
      if (length(cles)) {
        if (identical(noms, rep(list(noms[[1L]]), length(noms)))) {
          # The common case (including jsonb's own stable key order): no per-row
          # sort is needed when the first row already carries sorted keys.
          if (!identical(noms[[1L]], cles))
            valeurs <- lapply(valeurs, function(value) value[cles])
        } else if (all(vapply(seq_along(valeurs), function(i)
          is.list(valeurs[[i]]) && length(valeurs[[i]]) == length(cles) &&
            setequal(noms[[i]], cles), logical(1)))) {
          valeurs <- lapply(valeurs, function(value) value[cles])
        } else {
          # Heterogeneous JSON stays exact. Sort only named objects; x[NULL] would
          # incorrectly empty every unnamed JSON array.
          valeurs <- lapply(valeurs, function(value) {
            if (is.list(value) && !is.null(names(value)))
              value[sort(names(value), method = "radix")] else value
          })
        }
      }
    }
    resultats[debut:fin] <- valeurs
    base <- tailles[[fin]]
    debut <- fin + 1L
  }
  I(resultats)
}

# Comparable form = named persisted tables. A missing/extra table is a
# mismatch; within a table only writer-produced columns are supplied by the
# registry's lignes_persistees(), and storage-only columns are ignored here.
comparer_lignes_persistees <- function(attendu, live, handler, ignorer_liaisons = list()) {
  if (!is.list(attendu) || !is.list(live) || !length(attendu) ||
      !setequal(names(attendu), names(live)))
    return(list(identique = FALSE,
                parties = c(setdiff(names(attendu), names(live)),
                            setdiff(names(live), names(attendu)))))
  parties <- names(attendu)[!vapply(names(attendu), function(table) {
    # Storage-only columns, plus the columns a VERIFIED global-token chain lets
    # this comparison ignore (handler$liaisons_globales); nothing else.
    ignore <- unique(c(as.character(handler$colonnes_stockage[[table]] %||% character()),
                       as.character(ignorer_liaisons[[table]] %||% character())))
    a <- attendu[[table]]; b <- live[[table]]
    for (colonne in as.character(handler$colonnes_json[[table]] %||% character())) {
      a[[colonne]] <- .decoder_json_adoption(a[[colonne]])
      b[[colonne]] <- .decoder_json_adoption(b[[colonne]])
    }
    comparer_valeur_adoption(a, b, ignore)
  }, logical(1))]
  list(identique = !length(parties), parties = unique(parties))
}

comparer_ressource_adoptation <- function(attendu, live, handler) {
  if (!is.list(attendu) || !is.list(live) || !is.list(handler))
    stop("Adoption comparison requires projected live and artefact rows", call. = FALSE)
  parties <- character()
  for (champ in handler$champs_live) {
    a <- attendu[[champ]]
    b <- live[[champ]]
    if (identical(champ, "comparison")) {
      if (absence_comparaison(a) && absence_comparaison(b)) next
      if (absence_comparaison(a) || absence_comparaison(b)) {
        parties <- c(parties, "comparison")
        next
      }
      for (partie in handler$champs_comparaison) {
        ignore <- as.character(handler$colonnes_comparaison[[partie]] %||% character())
        if (!comparer_valeur_adoption(a[[partie]], b[[partie]], ignore))
          parties <- c(parties, paste0("comparison.", partie))
      }
      next
    }
    ignore <- as.character(handler$colonnes_stockage[[champ]] %||% character())
    if (!comparer_valeur_adoption(a, b, ignore))
      parties <- c(parties, if (identical(champ, "projection")) "facts" else champ)
  }
  list(identique = !length(parties), parties = unique(parties))
}
