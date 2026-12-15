# aedar_agregats -----------------------------------------------------------------
# #1363 PR4 : la chaîne couche 1 de l'AEDAR v2 (admin seulement ; les zonages
# sont des cohortes, décision owner round 2) — le brut des quatre agrégats
# territoriaux épinglés par SHA-256, l'agrégat `agregats_aedar` sur le
# squelette canonique et la table des vintages du sujet. Les fonctions
# historiques du producteur AEDAR (validation, projections, presets) restent
# dans aedar_aggregates.R jusqu'à la retraite PR5.

# vintages_aedar -----------------------------------------------------------------
# La table des vintages du sujet AEDAR : les quatre agrégats territoriaux
# enregistrés dans MANIFEST_AEDAR, projetés depuis le registre des sources.
vintages_aedar <- function(cache = "data/raw") {
  vintages_depuis_manifest(
    sources_pour(as.character(MANIFEST_AEDAR$id)), cache = cache)
}

# construire_brut_aedar_agregats --------------------------------------------------
# Le brut v2 `brut_aedar_agregats` (#1363 PR4) : les QUATRE agrégats
# territoriaux AEDAR épinglés par SHA-256. Les chemins résolus et les pins
# arrivent en ARGUMENTS (faits du registre figés par le graphe,
# `faits_registre_brut()`, issue #1462) — le builder ne lit jamais
# `sources_pour()` ni un fragment MANIFEST. Chaque fichier est vérifié par
# `verifier_format_sha256()` + `verifier_empreinte_fichier()` (pin absent,
# mal formé, fichier absent ou octets divergents refusent bruyamment), puis
# lu par `lire_aedar_agregats_parquets()` — UN SEUL pin par fichier sur le
# chemin graphe, le SHA-256 du registre ; les pins sha1 producteur restent
# au téléchargeur script-side (`read_aedar_aggregate_inputs()`) — et validé
# par `validate_aedar_aggregates()` (schéma/axe TYPEQU 235 dense, dénominateurs).
# Axes et libellés constants de l'AEDAR v2 (littéraux auto-portants : la règle
# d'ordre de chargement interdit de dériver un objet d'un autre fichier au
# chargement). Les 235 TYPEQU viennent de `read_aedar_typequ_registry()` à
# l'appel.
AEDAR_MODES <- c("walk", "transit", "transit_gain", "bike_lts2", "bike_lts4",
                 "car")
AEDAR_MODES_ENSEMBLE <- c("walk", "transit", "bike_lts2", "bike_lts4", "car")
AEDAR_HORIZONS <- c("5", "10", "15", "20")
AEDAR_STATISTIQUES <- c("min", "max", "decile1", "decile2", "decile3",
                        "decile4", "decile5", "decile6", "decile7",
                        "decile8", "decile9")
AEDAR_TYPEQU_ENSEMBLE <- "ensemble"

# construire_brut_aedar_agregats --------------------------------------------------
construire_brut_aedar_agregats <- function(
    cache = "data/raw",
    fichier_aedar_aggregate_commune,
    pin_aedar_aggregate_commune,
    fichier_aedar_aggregate_epci,
    pin_aedar_aggregate_epci,
    fichier_aedar_aggregate_departement,
    pin_aedar_aggregate_departement,
    fichier_aedar_aggregate_region,
    pin_aedar_aggregate_region) {
  paths <- c(
    commune = fichier_aedar_aggregate_commune,
    epci = fichier_aedar_aggregate_epci,
    departement = fichier_aedar_aggregate_departement,
    region = fichier_aedar_aggregate_region)
  pins <- c(
    commune = pin_aedar_aggregate_commune,
    epci = pin_aedar_aggregate_epci,
    departement = pin_aedar_aggregate_departement,
    region = pin_aedar_aggregate_region)
  for (level in AEDAR_AGGREGATE_LEVELS) {
    pin <- verifier_format_sha256(
      pins[[level]],
      champ = paste0("pin SHA-256 de la source aedar_aggregate_", level),
      contexte = "Agrégat territorial AEDAR")
    chemin <- paths[[level]]
    if (!is.character(chemin) || length(chemin) != 1L || is.na(chemin) ||
        !nzchar(chemin) || !file.exists(chemin)) {
      stop("Agrégat territorial AEDAR absent : ",
           if (length(chemin) == 1L && !is.na(chemin)) chemin else "<non renseigné>",
           ".", call. = FALSE)
    }
    if (!verifier_empreinte_fichier(chemin, pin)) {
      observe <- empreinte_fichier(chemin)
      stop("Agrégat territorial AEDAR — empreinte SHA-256 divergente pour ",
           basename(chemin), " (attendu ", pin,
           ", observé ", if (is.null(observe)) "<absent>" else observe, ").",
           call. = FALSE)
    }
  }
  inputs <- lire_aedar_agregats_parquets(paths)
  validate_aedar_aggregates(inputs)
}

# construire_agregats_aedar -------------------------------------------------------
# L'agrégat couche 1 `agregats_aedar` (#1363 PR4, admin seulement) : les faits
# bruts des quatre niveaux joints au squelette canonique admin — une ligne par
# (territoire admin × TYPEQU) portant `n_addresses`, `n_observed`,
# `coverage_status` et les 312 mesures, plus `territoires` (une ligne par
# territoire admin : `n_addresses`, `coverage_status` et les numérateurs +
# drapeaux d'ok des 40 lectures d'ensemble, calculés UNE fois ici par la loi
# de disponibilité v1, jamais redérivés par les builders).
# Refus bruyants ajoutés au-delà de `validate_aedar_aggregates()` :
#   - `n_addresses` constant par territoire (et `coverage_status` cohérent :
#     `covered` ssi `n_addresses > 0`, deux valeurs admises) ;
#   - territoire couvert => toutes ses mesures finies ; non couvert => toutes
#     NA (la loi du validateur density/littoral) ;
#   - couverture EXACTE du squelette admin : un territoire hors squelette ou
#     absent du niveau est refusé en le nommant (S9).
# Ensemble : pour chaque mode hors transit_gain × horizon × famille (part =
# partages, moyenne = moyennes), la lecture est disponible ssi les 235 TYPEQU
# sont complets, tous couverts, `n_addresses` > 0 commun, `n_observed` fini
# dans [0, n_addresses], et toutes les valeurs sous-jacentes finies, ≥ 0 (et
# ≤ 1 pour un partage) ; le numérateur publié est `n_addresses × somme`.
construire_agregats_aedar <- function(brut_aedar_agregats, squelette) {
  manquer <- function(...) stop("Agrégats AEDAR — ", ..., call. = FALSE)
  if (!is.data.frame(squelette) ||
      !all(c("code", "type") %in% names(squelette))) {
    manquer("le squelette doit porter code et type")
  }
  sq <- data.frame(code = as.character(squelette$code),
                   type = as.character(squelette$type),
                   stringsAsFactors = FALSE)
  if (anyNA(sq$code) || anyNA(sq$type) || any(!nzchar(sq$code))) {
    manquer("squelette : code/type NA ou vide")
  }
  if (anyDuplicated(cle_territoire(sq$type, sq$code)) > 0L) {
    manquer("squelette : couple (type, code) dupliqué")
  }
  types_hors <- setdiff(unique(sq$type), AEDAR_AGGREGATE_LEVELS)
  if (length(types_hors)) {
    manquer("le squelette porte des types hors niveaux AEDAR admin : ",
            paste(types_hors, collapse = ", "))
  }
  if (!is.list(brut_aedar_agregats) ||
      !setequal(names(brut_aedar_agregats), AEDAR_AGGREGATE_LEVELS)) {
    manquer("le brut doit porter exactement les quatre niveaux AEDAR")
  }
  registre <- read_aedar_typequ_registry()
  typequ_axis <- as.character(registre$TYPEQU)
  types_requis <- c("territory_id", "territory_type", "TYPEQU", "n_addresses",
                    "n_observed", "coverage_status", AEDAR_AGGREGATE_MEASURES)
  faits <- list()
  territoires <- list()
  for (level in AEDAR_AGGREGATE_LEVELS) {
    x <- brut_aedar_agregats[[level]]
    if (!is.data.frame(x) || !all(types_requis %in% names(x))) {
      manquer("brut du niveau ", level, " non validé ou incomplet")
    }
    if (any(as.character(x$territory_type) != level)) {
      manquer("brut du niveau ", level, " : territory_type incohérent")
    }
    codes_sq <- sq$code[sq$type == level]
    if (!length(codes_sq)) {
      manquer("squelette sans territoire de niveau ", level)
    }
    ids <- as.character(x$territory_id)
    tq <- as.character(x$TYPEQU)
    if (anyNA(ids) || anyNA(tq)) {
      manquer("niveau ", level, " : identité territoire/TYPEQU NA")
    }
    hors <- setdiff(unique(ids), codes_sq)
    if (length(hors)) {
      manquer("territoire(s) hors squelette (", level, ") : ",
              paste(utils::head(hors, 10L), collapse = ", "))
    }
    absents <- setdiff(codes_sq, ids)
    if (length(absents)) {
      manquer("territoire(s) du squelette absent(s) du niveau ", level,
              " : ", paste(utils::head(absents, 10L), collapse = ", "))
    }
    rang_tq <- match(tq, typequ_axis)
    if (anyNA(rang_tq)) {
      manquer("niveau ", level, " : TYPEQU hors du registre 2025 : ",
              paste(utils::head(tq[is.na(rang_tq)], 5L), collapse = ", "))
    }
    cle <- paste(ids, tq, sep = "\r")
    if (anyDuplicated(cle) > 0L) {
      manquer("niveau ", level, " : doublon territoire × TYPEQU")
    }
    ordre <- order(match(ids, codes_sq), rang_tq)
    x <- x[ordre, , drop = FALSE]
    n_terr <- length(codes_sq)
    if (nrow(x) != n_terr * AEDAR_TYPEQU_REGISTRY_COUNT ||
        !identical(as.character(x$TYPEQU),
                   rep(typequ_axis, times = n_terr))) {
      manquer("niveau ", level, " : axe TYPEQU non dense (235 par territoire)")
    }
    mat_adr <- matrix(as.numeric(x$n_addresses),
                      nrow = n_terr, byrow = TRUE)
    if (any(vapply(seq_len(n_terr), function(i)
      length(unique(mat_adr[i, ])) != 1L, logical(1)))) {
      manquer("niveau ", level, " : n_addresses incohérent entre TYPEQU ",
              "d'un même territoire")
    }
    adr <- mat_adr[, 1L]
    mat_cov <- matrix(as.character(x$coverage_status),
                      nrow = n_terr, byrow = TRUE)
    if (any(vapply(seq_len(n_terr), function(i)
      length(unique(mat_cov[i, ])) != 1L, logical(1)))) {
      manquer("niveau ", level, " : coverage_status incohérent entre TYPEQU ",
              "d'un même territoire")
    }
    couverture <- mat_cov[, 1L]
    couvert <- couverture == "covered"
    if (!all(couverture %in% AEDAR_COVERAGE_STATUSES)) {
      manquer("niveau ", level, " : coverage_status invalide : ",
              paste(unique(couverture[!couverture %in%
                  AEDAR_COVERAGE_STATUSES]), collapse = ", "),
              " (codes admis : ",
              paste(AEDAR_COVERAGE_STATUSES, collapse = ", "), ")")
    }
    if (any((adr > 0) != couvert) || any((adr == 0) != !couvert) ||
        any(!is.finite(adr)) || any(adr < 0)) {
      manquer("niveau ", level, " : couverture incohérente avec n_addresses")
    }
    mat_obs <- matrix(as.numeric(x$n_observed),
                      nrow = n_terr, byrow = TRUE)
    if (any(!is.finite(mat_obs)) || any(mat_obs < 0) ||
        any(mat_obs > mat_adr)) {
      manquer("niveau ", level, " : n_observed hors [0, n_addresses]")
    }
    couvert_lignes <- rep(couvert,
                          each = AEDAR_TYPEQU_REGISTRY_COUNT)
    for (mesure in AEDAR_AGGREGATE_MEASURES) {
      v <- as.numeric(x[[mesure]])
      if (any(!is.finite(v[couvert_lignes]))) {
        i <- which(couvert_lignes & !is.finite(v))[1L]
        manquer("niveau ", level, " : mesure non finie pour un territoire ",
                "couvert — ", mesure, " (territoire ", ids[ordre][i], ")")
      }
      if (any(!is.na(v[!couvert_lignes]))) {
        i <- which(!couvert_lignes & !is.na(v))[1L]
        manquer("niveau ", level, " : mesure présente pour un territoire ",
                "non couvert — ", mesure, " (territoire ",
                ids[ordre][i], ")")
      }
    }
    # Table des faits du niveau (une ligne par territoire × TYPEQU).
    bloc <- data.frame(
      type = rep(level, nrow(x)),
      code = as.character(x$territory_id),
      typequ = as.character(x$TYPEQU),
      n_addresses = as.numeric(x$n_addresses),
      n_observed = as.numeric(x$n_observed),
      coverage_status = as.character(x$coverage_status),
      stringsAsFactors = FALSE)
    for (mesure in AEDAR_AGGREGATE_MEASURES) {
      bloc[[mesure]] <- as.numeric(x[[mesure]])
    }
    faits[[level]] <- bloc
    # Loi d'ensemble calculée UNE fois, par territoire du niveau.
    observe_ok <- vapply(seq_len(n_terr), function(i)
      all(is.finite(mat_obs[i, ]) & mat_obs[i, ] >= 0 &
            mat_obs[i, ] <= mat_adr[i, ]), logical(1))
    commun <- couvert & is.finite(adr) & adr > 0 & observe_ok
    terr <- data.frame(
      type = rep(level, n_terr), code = codes_sq,
      n_addresses = adr, coverage_status = couverture,
      stringsAsFactors = FALSE)
    for (mode in AEDAR_MODES_ENSEMBLE) {
      for (h in AEDAR_HORIZONS) {
        col_part <- paste0("count_", h, "_", mode, "_share")
        col_moy <- paste0("count_", h, "_", mode, "_mean")
        part <- matrix(as.numeric(x[[col_part]]), nrow = n_terr, byrow = TRUE)
        moy <- matrix(as.numeric(x[[col_moy]]), nrow = n_terr, byrow = TRUE)
        ok_part <- commun & vapply(seq_len(n_terr), function(i)
          all(is.finite(part[i, ])) && all(part[i, ] >= 0) &&
            all(part[i, ] <= 1), logical(1))
        num_part <- rep(NA_real_, n_terr)
        if (any(ok_part)) {
          num_part[ok_part] <- adr[ok_part] * rowSums(part[ok_part, ,
                                                          drop = FALSE])
        }
        ok_moy <- commun & vapply(seq_len(n_terr), function(i)
          all(is.finite(moy[i, ])) && all(moy[i, ] >= 0), logical(1))
        num_moy <- rep(NA_real_, n_terr)
        if (any(ok_moy)) {
          num_moy[ok_moy] <- adr[ok_moy] * rowSums(moy[ok_moy, , drop = FALSE])
        }
        terr[[paste0("ensemble_part_", h, "_", mode, "_numerateur")]] <- num_part
        terr[[paste0("ensemble_part_", h, "_", mode, "_ok")]] <- ok_part
        terr[[paste0("ensemble_moyenne_", h, "_", mode, "_numerateur")]] <- num_moy
        terr[[paste0("ensemble_moyenne_", h, "_", mode, "_ok")]] <- ok_moy
      }
    }
    territoires[[level]] <- terr
  }
  list(facts = do.call(rbind, unname(faits)),
       territoires = do.call(rbind, unname(territoires)))
}
