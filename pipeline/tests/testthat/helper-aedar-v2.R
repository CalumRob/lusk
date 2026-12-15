# helper-aedar-v2 ---------------------------------------------------------------
# Fixtures partagées des tests AEDAR v2 de #1363 PR4 : le brut des quatre
# agrégats territoriaux (235 TYPEQU × 10 territoires admin du squelette de
# test, 312 mesures), ses fichiers Parquet épinglés par SHA-256, la table des
# vintages du sujet et le squelette canonique. Les valeurs sont déterministes
# et distinctes par territoire et par TYPEQU ; le territoire 29083 est
# couvert sans adresse du spine (n_addresses = 0, toutes mesures NA). Les
# dénominateurs des niveaux supérieurs sont volontairement distincts des
# sommes communales : l'agrégat AEDAR copie la source de chaque niveau, il ne
# somme pas les communes.

aedar_v2_communes <- function() {
  tibble::tribble(
    ~code, ~departement, ~epci,
    "22001", "22", "200000001",
    "22002", "22", "200000001",
    "29001", "29", "200000002",
    "29002", "29", "200000002",
    "29083", "29", NA_character_
  )
}

aedar_v2_codes <- function() {
  list(
    commune = aedar_v2_communes()$code,
    epci = c("200000001", "200000002"),
    departement = c("22", "29"),
    region = "53"
  )
}

aedar_v2_n_addresses <- function() {
  c("22001" = 100, "22002" = 200, "29001" = 300, "29002" = 400,
    "29083" = 0,
    "200000001" = 150, "200000002" = 900,
    "22" = 111, "29" = 222,
    "53" = 333)
}

aedar_v2_mesures <- function(indice_territoire, couvert = TRUE) {
  mesures <- AEDAR_AGGREGATE_MEASURES
  if (!couvert) {
    return(stats::setNames(
      as.data.frame(matrix(NA_real_, nrow = AEDAR_TYPEQU_REGISTRY_COUNT,
                           ncol = length(mesures),
                           dimnames = list(NULL, mesures)),
                    stringsAsFactors = FALSE),
      mesures))
  }
  q <- seq_len(AEDAR_TYPEQU_REGISTRY_COUNT)
  base <- ((q * 3 + indice_territoire) %% 10) / 10
  stats <- sub(
    "^count_[0-9]+_(walk|transit_gain|transit|bike_lts2|bike_lts4|car)_(.*)$",
    "\\2", mesures)
  valeurs <- matrix(0, nrow = AEDAR_TYPEQU_REGISTRY_COUNT,
                    ncol = length(mesures),
                    dimnames = list(NULL, mesures))
  for (j in seq_along(mesures)) {
    if (stats[[j]] == "share") {
      valeurs[, j] <- (base + j / 1000) / 2
    } else if (stats[[j]] == "mean") {
      valeurs[, j] <- base + j / 1000
    } else {
      valeurs[, j] <- (base + j / 1000) * 10
    }
  }
  as.data.frame(valeurs, stringsAsFactors = FALSE)
}

aedar_v2_brut_inputs <- function() {
  registre <- read_aedar_typequ_registry()
  n_adresses <- aedar_v2_n_addresses()
  communes <- aedar_v2_communes()
  codes <- aedar_v2_codes()
  niveaux <- AEDAR_AGGREGATE_LEVELS
  stats::setNames(lapply(niveaux, function(level) {
    ids <- codes[[level]]
    blocs <- lapply(seq_along(ids), function(t) {
      code <- ids[[t]]
      n_adr <- unname(n_adresses[[code]])
      couvert <- n_adr > 0
      mesures <- aedar_v2_mesures(t, couvert)
      n_obs <- if (couvert) n_adr else 0
      etiquette <- switch(
        level,
        commune = list(
          code_insee = code,
          code_departement = communes$departement[communes$code == code],
          nom_commune = paste0("Commune ", code),
          code_region = "53",
          TYPEQU = registre$TYPEQU,
          epci_code = communes$epci[communes$code == code],
          LIB_TYPEQU = registre$LIB_TYPEQU),
        epci = list(
          epci_code = code,
          code_region = "53",
          TYPEQU = registre$TYPEQU,
          nom_epci = paste0("EPCI ", code),
          LIB_TYPEQU = registre$LIB_TYPEQU),
        departement = list(
          code_departement = code,
          code_region = "53",
          TYPEQU = registre$TYPEQU,
          nom_departement = paste0("Departement ", code),
          LIB_TYPEQU = registre$LIB_TYPEQU),
        region = list(
          code_region = code,
          TYPEQU = registre$TYPEQU,
          nom_region = "Bretagne",
          LIB_TYPEQU = registre$LIB_TYPEQU))
      base <- data.frame(etiquette, stringsAsFactors = FALSE)
      base$n_addresses <- rep(as.numeric(n_adr), nrow(base))
      base$n_observed <- rep(as.numeric(n_obs), nrow(base))
      base$coverage_status <- rep(
        if (couvert) "covered" else "uncovered_no_bdnb_residential_origins",
        nrow(base))
      cbind(base, mesures)
    })
    out <- do.call(rbind, blocs)
    out[, c(AEDAR_AGGREGATE_LEVEL_COLUMNS[[level]],
            AEDAR_AGGREGATE_MEASURES), drop = FALSE]
  }), niveaux)
}

aedar_v2_brut_valide <- function() {
  validate_aedar_aggregates(aedar_v2_brut_inputs())
}

# Écrit les quatre fichiers Parquet du brut dans un répertoire temporaire et
# rend chemins + pins SHA-256 (les pins sha1 producteur ne sont pas ceux des
# fixtures : les tests passent verify_hashes = FALSE, le seam du brut).
aedar_v2_fichiers_brut <- function() {
  repertoire <- tempfile("aedar-v2-brut-")
  dir.create(repertoire, recursive = TRUE)
  inputs <- aedar_v2_brut_inputs()
  niveaux <- AEDAR_AGGREGATE_LEVELS
  paths <- stats::setNames(file.path(
    repertoire, paste0("aggregates-", niveaux, "-53-2026v1.parquet")), niveaux)
  for (level in niveaux) {
    nanoparquet::write_parquet(inputs[[level]], paths[[level]])
  }
  pins <- stats::setNames(vapply(paths, empreinte_fichier, character(1)), niveaux)
  list(repertoire = repertoire, paths = paths, pins = pins)
}

# Appel du brut avec les formels de faits attendus par le graphe
# (fichier_<id>/pin_<id>), dans l'ordre des niveaux.
aedar_v2_appel_brut <- function(fichiers, verify_hashes = FALSE) {
  args <- list(cache = dirname(fichiers$paths[[1L]]),
               verify_hashes = verify_hashes)
  for (level in AEDAR_AGGREGATE_LEVELS) {
    args[[paste0("fichier_aedar_aggregate_", level)]] <- fichiers$paths[[level]]
    args[[paste0("pin_aedar_aggregate_", level)]] <- fichiers$pins[[level]]
  }
  do.call(construire_brut_aedar_agregats, args)
}

vintages_aedar_v2 <- function() {
  vintages_aedar(cache = tempfile("cache-vide-"))
}

# Index de la ligne de combinaison (axes donnés) dans le descripteur aligné.
aedar_combo_row <- function(desc, axes = list()) {
  cb <- combinaisons_forme(desc)
  sel <- rep(TRUE, nrow(cb))
  for (nm in names(axes)) sel <- sel & cb[[nm]] == axes[[nm]]
  stopifnot(sum(sel) == 1L)
  which(sel)
}

aedar_col_cible <- function(jeu, cible, type) {
  cle <- cle_territoire(type, cible)
  pos <- match(cle, cle_territoire(jeu$types_cibles, jeu$ordre_cibles))
  stopifnot(!is.na(pos))
  pos
}

# La cellule d'une cible (et d'axes éventuels) dans un résultat aligné AEDAR.
cellule_aedar_v2 <- function(res, jeu, cible, type, axes = list()) {
  row <- aedar_combo_row(res$descripteur, axes)
  col <- aedar_col_cible(jeu, cible, type)
  cell <- list(
    statut = unname(res$cellules$statuts[row, col]),
    jeu = unname(res$cellules$source_set_indexes[row, col]))
  if (isTRUE(res$descripteur$composable)) {
    cell$numerateur <- unname(res$cellules$numerateurs[row, col])
    cell$denominateur <- unname(res$cellules$denominators[row, col])
  } else {
    cell$valeur <- unname(res$cellules$valeurs[row, col])
  }
  cell
}

sources_cellule_aedar_v2 <- function(res, jeu, cible, type, axes = list()) {
  cell <- cellule_aedar_v2(res, jeu, cible, type, axes)
  idx <- res$descripteur$source_sets[[cell$jeu]]
  sort(as.character(res$descripteur$sources$source_id[idx]))
}

ronde_aedar_v2 <- function(res, jeu) {
  recu <- ecrire_forme_commune(
    res$cellules, res$descripteur, jeu$ordre_cibles,
    repertoire = tempfile("formes-aedar-"),
    types_cibles = jeu$types_cibles)
  testthat::expect_identical(
    lire_forme_commune(recu$chemin, jeu$ordre_cibles, jeu$types_cibles),
    recu$forme)
  recu
}
