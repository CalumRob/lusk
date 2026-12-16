# ressources_aedar ----------------------------------------------------------------
# Les cinq définitions de ressources v2 de l'AEDAR (#1363 PR4, Q-A1 = trois
# ressources, décision owner round 2 ; #1522 sépare les statistiques de
# synthèse en deux ressources propres, décision owner 2026-12-16) : la couche 2
# tranche l'agrégat `agregats_aedar` (admin seulement) en Cellules de Forme
# commune — ni recalcul, ni seconde copie d'un fait, ni comparaison. Contrat
# d'entrée uniforme : agregats, jeu_reference, vintages ; sortie
# list(cellules, descripteur) où `cellules` est un tableau ALIGNÉ (matrices par
# combinaison × cible) — le chemin gros volume de l'écrivain unique, sans table
# longue par cellule (la distribution AEDAR fait 62 040 combinaisons × 1 655
# cibles).
#
#   - `aedar_part` : composable %, axes typequ (235 TYPEQU du registre 2025,
#     sans `ensemble`) × horizon (5/10/15/20) × mode (6 codes source).
#     Composantes d'une part = (part × n_addresses) / n_addresses — la
#     composition pondérée par les adresses de la loi unique de l'app. Grille
#     complète (valid_combinations NULL).
#   - `aedar_moyenne` : composable `équipements / adresse`, mêmes axes et
#     grille complète ; Composantes (moyenne × n_addresses) / n_addresses.
#   - `aedar_volume` : composable `équipements / adresse`, axes horizon × mode
#     (5 modes de synthèse, sans transit_gain), sans typequ — le volume moyen
#     d'équipements accessibles par adresse. Numérateur = n_addresses × Σ sur
#     les 235 TYPEQU du `count_<h>_<mode>_mean` (le total d'équipements
#     joignables depuis les adresses), dénominateur = n_addresses. Identique à
#     l'ancienne cellule `typequ=ensemble` d'`aedar_moyenne`.
#   - `aedar_diversite` : composable `types d’équipements`, mêmes axes
#     horizon × mode ; numérateur = n_addresses × Σ sur les 235 TYPEQU du
#     `count_<h>_<mode>_share` = Σ des adresses joignant chaque type,
#     dénominateur = n_addresses. Identique au ratio stocké de l'ancienne
#     cellule `typequ=ensemble` d'`aedar_part` (le ratio × 100 était lu à tort
#     comme un %).
#   - `aedar_distribution` : valeur `équipements`, axes typequ (235 TYPEQU
#     réels seulement — pas d'ensemble), horizon, mode (6) × statistique (11 :
#     min, max, decile1..decile9). valid_combinations NULL (produit complet).
#
# Statuts : partagés statut_part / statut_valeur. Une part / moyenne perdurable
# suit n_addresses > 0 (un territoire couvert avec 0 adresse ou un zonage
# reste not_available sans nombres) ; une distribution est mesurée ssi la
# valeur source est finie (non couvert => NA => not_available). Les cellules
# d'ensemble viennent des numérateurs + drapeaux d'ok calculés en couche 1
# (jamais redérivés ici) ; un drapeau faux publie not_available sans nombres.
# Provenance fidèle par cible : chaque territoire admin porte SON fichier
# d'agrégat ({aedar_aggregate_<niveau>}) ; un slot zonage (cohérent, non
# rempli en PR4 — cohortes) porte le jeu complet des quatre fichiers. Dérivation
# auditable : `source` aux quatre niveaux admin calculés (la source publie le
# chiffre par territoire) ; les zonages ne portent aucun fait et ne sont pas
# déclarés (loi A).

aedar_ids_sources_agregats <- function() {
  paste0("aedar_aggregate_", AEDAR_AGGREGATE_LEVELS)
}

# Aligne les faits AEDAR (type, code, typequ) sur le jeu de cibles et retourne
# l'index dense (cible × TYPEQU) dans les faits. Refuse bruyamment : cible hors
# jeu, doublon cible × TYPEQU, TYPEQU hors registre 2025.
aedar_aligner_agregats <- function(agregats, jeu_reference, resource_id) {
  if (!is.list(agregats) || is.data.frame(agregats) ||
      !is.data.frame(agregats$facts) || !is.data.frame(agregats$territoires)) {
    fail_ressource_v2("« ", resource_id, " » : l'agrégat AEDAR doit porter ",
                      "facts et territoires (tables).")
  }
  faits <- agregats$facts
  colonnes_requises(faits, c("type", "code", "typequ", "n_addresses",
                             "n_observed", "coverage_status"), resource_id)
  territoires <- lignes_par_cibles(agregats$territoires, jeu_reference)
  cles_jeu <- cle_territoire(jeu_reference$types_cibles,
                             jeu_reference$ordre_cibles)
  codes <- as.character(faits$code)
  types <- as.character(faits$type)
  tq <- as.character(faits$typequ)
  if (anyNA(codes) || anyNA(types) || anyNA(tq)) {
    fail_ressource_v2("« ", resource_id, " » : identité (type, code, typequ) ",
                      "NA dans les faits AEDAR.")
  }
  cles_faits <- cle_territoire(types, codes)
  hors <- setdiff(unique(cles_faits), cles_jeu)
  if (length(hors)) {
    fail_ressource_v2("« ", resource_id, " » : cible(s) hors du jeu dans les ",
                      "faits AEDAR : ",
                      paste(gsub("\r", ":", utils::head(hors, 10L)),
                            collapse = ", "))
  }
  cle <- paste(cles_faits, tq, sep = "\r")
  if (anyDuplicated(cle) > 0L) {
    fautif <- cle[duplicated(cle)][1L]
    fail_ressource_v2("« ", resource_id, " » : doublon territoire × TYPEQU ",
                      "dans les faits AEDAR : ",
                      gsub("\r", ":", fautif, fixed = TRUE))
  }
  registre <- as.character(read_aedar_typequ_registry()$TYPEQU)
  hors_tq <- setdiff(unique(tq), registre)
  if (length(hors_tq)) {
    fail_ressource_v2("« ", resource_id, " » : TYPEQU hors du registre 2025 : ",
                      paste(utils::head(hors_tq, 5L), collapse = ", "))
  }
  n <- length(cles_jeu)
  grille_cles <- paste(rep(cles_jeu, each = length(registre)),
                       rep(registre, times = n), sep = "\r")
  idx <- matrix(match(grille_cles, cle), nrow = n, ncol = length(registre),
                byrow = TRUE)
  list(faits = faits, territoires = territoires, idx = idx,
       registre = registre, n = n)
}

# Les sources et jeux de sources fidèles d'une cible AEDAR : le fichier de
# l'agrégat du niveau pour un territoire admin, le jeu complet des quatre
# fichiers pour un slot zonage (aucun fait en PR4). La table `sources` suit
# l'ordre des niveaux ; les jeux sont dédupliqués par jeux_distincts().
aedar_sources_jeux <- function(jeu_reference, vintages) {
  ids <- aedar_ids_sources_agregats()
  sources <- sources_depuis_vintages(ids, vintages)
  ensembles <- lapply(seq_along(jeu_reference$ordre_cibles), function(i) {
    type <- jeu_reference$types_cibles[[i]]
    if (type %in% AEDAR_AGGREGATE_LEVELS) {
      index_sources(paste0("aedar_aggregate_", type), sources)
    } else {
      index_sources(ids, sources)
    }
  })
  jeux <- jeux_distincts(ensembles)
  list(sources = sources, jeux = jeux)
}

# Les deux ressources composables par type (part / moyenne) partagent la même
# construction ; seule la famille de mesure change (`share` / `mean`) et
# l'unité. Leur axe typequ est les 235 TYPEQU du registre seulement (#1522 :
# `ensemble` sort dans `aedar_volume` / `aedar_diversite`).
aedar_ressource_composable <- function(resource_id, unit, famille, agregats,
                                       jeu_reference, vintages) {
  jeu <- valider_jeu_reference(jeu_reference)
  al <- aedar_aligner_agregats(agregats, jeu, resource_id)
  reels <- al$registre
  n <- al$n
  horizons <- aedar_horizons()
  modes <- aedar_modes()
  axes <- list(
    list(name = "typequ", keys = reels),
    list(name = "horizon", keys = horizons),
    list(name = "mode", keys = modes))
  sources_jeux <- aedar_sources_jeux(jeu, vintages)
  derivation <- derivation_source(
    niveaux_calcules_agregats(agregats$territoires, jeu))
  desc <- descripteur_ressource(
    resource_id, unit, TRUE, axes, jeu, sources_jeux$sources,
    sources_jeux$jeux$source_sets, derivation, valid_combinations = NULL)
  mesures <- character(0)
  for (h in horizons) {
    for (mode in modes) {
      mesures <- c(mesures, paste0("count_", h, "_", mode, "_", famille))
    }
  }
  colonnes_requises(al$faits, mesures, resource_id)
  combos <- combinaisons_forme(desc)
  ncombo <- nrow(combos)
  numerateurs <- matrix(NA_real_, nrow = ncombo, ncol = n)
  denominateurs <- matrix(NA_real_, nrow = ncombo, ncol = n)
  statuts <- matrix("not_available", nrow = ncombo, ncol = n)
  den <- as.numeric(al$territoires$n_addresses)
  den_bloc <- matrix(den, nrow = length(reels), ncol = n, byrow = TRUE)
  faits <- al$faits
  idx <- al$idx
  for (h in horizons) {
    for (mode in modes) {
      col <- paste0("count_", h, "_", mode, "_", famille)
      val_tq <- faits[[col]][idx]
      dim(val_tq) <- c(n, length(reels))
      tv <- t(val_tq)
      st <- statut_part(as.vector(tv * den_bloc), as.vector(den_bloc))
      rows <- which(combos$horizon == h & combos$mode == mode)
      if (length(rows) != length(reels) ||
          !identical(as.character(combos$typequ[rows]), reels)) {
        fail_ressource_v2("« ", resource_id, " » : ordre des combinaisons ",
                          "inattendu pour le mode ", mode, ", horizon ", h)
      }
      numerateurs[rows, ] <- matrix(st$numerateur, nrow = length(reels),
                                    ncol = n)
      denominateurs[rows, ] <- matrix(st$denominateur, nrow = length(reels),
                                      ncol = n)
      statuts[rows, ] <- matrix(st$statut, nrow = length(reels), ncol = n)
    }
  }
  src_idx <- matrix(as.integer(sources_jeux$jeux$jeu), nrow = ncombo,
                    ncol = n, byrow = TRUE)
  cellules <- combos
  cellules$numerateurs <- numerateurs
  cellules$denominators <- denominateurs
  cellules$statuts <- statuts
  cellules$source_set_indexes <- src_idx
  list(cellules = cellules, descripteur = desc)
}

# Les deux ressources de synthèse (volume / diversité, #1522) : axes horizon ×
# mode (5 modes de synthèse, sans transit_gain), une ligne par (h, mode). Elles
# copient les lectures d'ensemble calculées une seule fois en couche 1
# (`ensemble_<famille>_<h>_<mode>_{numerateur,ok}`) — la formule publiée reste
# numérateur = n_addresses × Σ_235 count, dénominateur = n_addresses, et les
# Composantes stockées sont celles de l'ancienne cellule `typequ=ensemble`.
aedar_ressource_resume <- function(resource_id, unit, famille_ensemble,
                                   agregats, jeu_reference, vintages) {
  jeu <- valider_jeu_reference(jeu_reference)
  al <- aedar_aligner_agregats(agregats, jeu, resource_id)
  n <- al$n
  horizons <- aedar_horizons()
  modes <- aedar_modes_ensemble()
  axes <- list(
    list(name = "horizon", keys = horizons),
    list(name = "mode", keys = modes))
  sources_jeux <- aedar_sources_jeux(jeu, vintages)
  derivation <- derivation_source(
    niveaux_calcules_agregats(agregats$territoires, jeu))
  desc <- descripteur_ressource(
    resource_id, unit, TRUE, axes, jeu, sources_jeux$sources,
    sources_jeux$jeux$source_sets, derivation, valid_combinations = NULL)
  colonnes <- character(0)
  for (h in horizons) {
    for (mode in modes) {
      colonnes <- c(
        colonnes,
        paste0("ensemble_", famille_ensemble, "_", h, "_", mode,
               "_numerateur"),
        paste0("ensemble_", famille_ensemble, "_", h, "_", mode, "_ok"))
    }
  }
  colonnes_requises(al$territoires, colonnes, resource_id)
  combos <- combinaisons_forme(desc)
  ncombo <- nrow(combos)
  numerateurs <- matrix(NA_real_, nrow = ncombo, ncol = n)
  denominateurs <- matrix(NA_real_, nrow = ncombo, ncol = n)
  statuts <- matrix("not_available", nrow = ncombo, ncol = n)
  den <- as.numeric(al$territoires$n_addresses)
  for (h in horizons) {
    for (mode in modes) {
      rows <- which(combos$horizon == h & combos$mode == mode)
      if (length(rows) != 1L) {
        fail_ressource_v2("« ", resource_id, " » : ligne de synthèse ",
                          "introuvable (mode ", mode, ", horizon ", h, ").")
      }
      num <- as.numeric(al$territoires[[
        paste0("ensemble_", famille_ensemble, "_", h, "_", mode,
               "_numerateur")]])
      ok <- as.logical(al$territoires[[
        paste0("ensemble_", famille_ensemble, "_", h, "_", mode, "_ok")]])
      if (any(ok %in% TRUE &
                (!is.finite(num) | !is.finite(den) | den <= 0))) {
        fail_ressource_v2("« ", resource_id, " » : lecture de synthèse ",
                          "déclarée disponible sans preuve numérique ",
                          "(mode ", mode, ", horizon ", h, ").")
      }
      num[is.na(ok) | !ok] <- NA_real_
      st <- statut_part(num, den)
      numerateurs[rows, ] <- matrix(st$numerateur, nrow = 1L, ncol = n)
      denominateurs[rows, ] <- matrix(st$denominateur, nrow = 1L, ncol = n)
      statuts[rows, ] <- matrix(st$statut, nrow = 1L, ncol = n)
    }
  }
  src_idx <- matrix(as.integer(sources_jeux$jeux$jeu), nrow = ncombo,
                    ncol = n, byrow = TRUE)
  cellules <- combos
  cellules$numerateurs <- numerateurs
  cellules$denominators <- denominateurs
  cellules$statuts <- statuts
  cellules$source_set_indexes <- src_idx
  list(cellules = cellules, descripteur = desc)
}

ressource_aedar_part <- function(agregats, jeu_reference, vintages) {
  aedar_ressource_composable(
    "aedar_part", "%", "share", agregats, jeu_reference, vintages)
}

ressource_aedar_moyenne <- function(agregats, jeu_reference, vintages) {
  aedar_ressource_composable(
    "aedar_moyenne", "équipements / adresse", "mean", agregats,
    jeu_reference, vintages)
}

ressource_aedar_volume <- function(agregats, jeu_reference, vintages) {
  aedar_ressource_resume(
    "aedar_volume", "équipements / adresse", "moyenne", agregats,
    jeu_reference, vintages)
}

ressource_aedar_diversite <- function(agregats, jeu_reference, vintages) {
  aedar_ressource_resume(
    "aedar_diversite", "types d’équipements", "part", agregats,
    jeu_reference, vintages)
}

ressource_aedar_distribution <- function(agregats, jeu_reference, vintages) {
  resource_id <- "aedar_distribution"
  jeu <- valider_jeu_reference(jeu_reference)
  al <- aedar_aligner_agregats(agregats, jeu, resource_id)
  reels <- al$registre
  n <- al$n
  horizons <- aedar_horizons()
  modes <- aedar_modes()
  statistiques <- aedar_statistiques()
  axes <- list(
    list(name = "typequ", keys = reels),
    list(name = "horizon", keys = horizons),
    list(name = "mode", keys = modes),
    list(name = "statistique", keys = statistiques))
  sources_jeux <- aedar_sources_jeux(jeu, vintages)
  derivation <- derivation_source(
    niveaux_calcules_agregats(agregats$territoires, jeu))
  # La Combinaison est déclarée par clé de l'axe `statistique` (#1500) : un
  # minimum s'exacte en minimum des minima, un maximum en maximum des
  # maxima ; un décile (ou toute autre clé) n'est pas récupérable des
  # membres et se combine par la Moyenne des valeurs.
  combinaison_statistique <- stats::setNames(
    lapply(statistiques, function(stat) {
      if (identical(stat, "min")) "minimum"
      else if (identical(stat, "max")) "maximum"
      else "moyenne_des_valeurs"
    }),
    statistiques)
  desc <- descripteur_ressource(
    resource_id, "équipements", FALSE, axes, jeu, sources_jeux$sources,
    sources_jeux$jeux$source_sets, derivation, valid_combinations = NULL,
    combinaison = combinaison_statistique)
  mesures <- character(0)
  for (h in horizons) {
    for (mode in modes) {
      for (stat in statistiques) {
        mesures <- c(mesures, paste0("count_", h, "_", mode, "_", stat))
      }
    }
  }
  colonnes_requises(al$faits, mesures, resource_id)
  combos <- combinaisons_forme(desc)
  ncombo <- nrow(combos)
  valeurs <- matrix(NA_real_, nrow = ncombo, ncol = n)
  statuts <- matrix("not_available", nrow = ncombo, ncol = n)
  faits <- al$faits
  idx <- al$idx
  for (h in horizons) {
    for (mode in modes) {
      for (stat in statistiques) {
        col <- paste0("count_", h, "_", mode, "_", stat)
        val_tq <- faits[[col]][idx]
        dim(val_tq) <- c(n, length(reels))
        st <- statut_valeur(as.vector(t(val_tq)))
        rows <- which(combos$horizon == h & combos$mode == mode &
                        combos$statistique == stat)
        if (length(rows) != length(reels) ||
            !identical(as.character(combos$typequ[rows]), reels)) {
          fail_ressource_v2("« ", resource_id, " » : ordre des combinaisons ",
                            "inattendu (", mode, ", ", h, ", ", stat, ")")
        }
        valeurs[rows, ] <- matrix(st$valeur, nrow = length(reels), ncol = n)
        statuts[rows, ] <- matrix(st$statut, nrow = length(reels), ncol = n)
      }
    }
  }
  src_idx <- matrix(as.integer(sources_jeux$jeux$jeu), nrow = ncombo,
                    ncol = n, byrow = TRUE)
  cellules <- combos
  cellules$valeurs <- valeurs
  cellules$statuts <- statuts
  cellules$source_set_indexes <- src_idx
  list(cellules = cellules, descripteur = desc)
}
