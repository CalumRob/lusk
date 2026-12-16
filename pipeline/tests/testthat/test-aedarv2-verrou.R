# Verrou AEDAR (#1363 PR4, #1522) -----------------------------------------------
# `verifier_aedar_reel` : invariants des faits bruts épinglés (dense 235,
# couverture exacte de la référence, couvert=>fini, non couvert=>NA,
# n_addresses constant) ET comparaison cellule par cellule des cinq formes
# publiées aux faits bruts, recomposés indépendamment (parts, moyennes,
# distribution copiée, volume = n_addresses × somme des moyennes, diversité =
# n_addresses × somme des parts, statuts séparés, zonages not_available). Le
# seam fixture construit les cinq formes sur le mini-jeu de référence et prouve
# qu'une altération est refusée.

aedar_verrou_fixture_cache <- new.env(parent = emptyenv())

aedar_verrou_fixture <- function() {
  if (exists("fixture", envir = aedar_verrou_fixture_cache, inherits = FALSE)) {
    return(get("fixture", envir = aedar_verrou_fixture_cache, inherits = FALSE))
  }
  # Mini-squelette (2 communes dont l'île non couverte 29083, 1 EPCI, 2
  # départements, la région) : mêmes invariants que le squelette complet,
  # formes de fixture assez petites pour rester dans le budget sérié.
  base <- tibble::tribble(
    ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
    "22001", "Commune A", "200000001", "EPCI X", "22", "53",
    "29083", "Île de Sein", NA_character_, NA_character_, "29", "53")
  sq <- squelette_canonique_depuis_base_test(base, poids = c(1000, 500))
  ref <- reference_v2_minimale_test(sq, repertoire = tempfile("ref-aedar-verrou-"))
  brut <- aedar_v2_brut_valide()
  garder <- list(commune = c("22001", "29083"), epci = "200000001",
                 departement = c("22", "29"), region = "53")
  for (level in names(garder)) {
    brut[[level]] <- brut[[level]][
      brut[[level]]$territory_id %in% garder[[level]], , drop = FALSE]
  }
  agg <- construire_agregats_aedar(brut, sq)
  jeu <- lire_reference_v2_jeu(ref$chemin)
  vint <- vintages_aedar_v2()
  formes <- list(
    aedar_part = ressource_aedar_part(agg, jeu, vint),
    aedar_moyenne = ressource_aedar_moyenne(agg, jeu, vint),
    aedar_distribution = ressource_aedar_distribution(agg, jeu, vint),
    aedar_volume = ressource_aedar_volume(agg, jeu, vint),
    aedar_diversite = ressource_aedar_diversite(agg, jeu, vint))
  chemins <- stats::setNames(lapply(names(formes), function(id) {
    ecrire_forme_commune(
      formes[[id]]$cellules, formes[[id]]$descripteur, jeu$ordre_cibles,
      repertoire = tempfile("formes-aedar-verrou-"),
      types_cibles = jeu$types_cibles)$chemin
  }), names(formes))
  fixture <- list(
    sq = sq, brut = brut, agg = agg, jeu = jeu,
    reference = ref$chemin, chemins = chemins)
  assign("fixture", fixture, envir = aedar_verrou_fixture_cache)
  fixture
}

aedar_verrou_appel <- function(fixture, brut = fixture$brut,
                               chemins = fixture$chemins) {
  verifier_aedar_reel(
    brut, fixture$reference,
    chemins[["aedar_part"]], chemins[["aedar_moyenne"]],
    chemins[["aedar_distribution"]], chemins[["aedar_volume"]],
    chemins[["aedar_diversite"]])
}

# Réécrit une forme altérée dans un répertoire temporaire.
aedar_verrou_alterer <- function(fixture, id, alterer) {
  f <- lire_forme_commune(
    fixture$chemins[[id]], fixture$jeu$ordre_cibles,
    fixture$jeu$types_cibles)
  f <- alterer(f)
  recu <- ecrire_forme_commune(
    f, repertoire = tempfile("formes-aedar-alterees-"),
    types_cibles = fixture$jeu$types_cibles)
  recu$chemin
}

test_that("verifier_aedar_reel : les cinq formes publiées passent sur le fixture cohérent", {
  fixture <- aedar_verrou_fixture()
  expect_true(verifier_aedar_reel(
    fixture$brut, fixture$reference,
    fixture$chemins[["aedar_part"]],
    fixture$chemins[["aedar_moyenne"]],
    fixture$chemins[["aedar_distribution"]],
    fixture$chemins[["aedar_volume"]],
    fixture$chemins[["aedar_diversite"]]))
  # La référence de fixture porte bien les trois zonages dormants (slots vides).
  expect_true(any(!fixture$jeu$types_cibles %in% AEDAR_AGGREGATE_LEVELS))
})

test_that("verifier_aedar_reel : tamper une cellule de forme est refusé (valeur, statut, zonage)", {
  fixture <- aedar_verrou_fixture()
  # (a) aedar_part : un numérateur mesuré altéré -> refus valeur divergente.
  chemin_part <- aedar_verrou_alterer(fixture, "aedar_part", function(f) {
    i <- which(f$statuts == "measured")[1L]
    f$numerateurs[i] <- f$numerateurs[i] + 1
    f
  })
  chemins <- fixture$chemins
  chemins[["aedar_part"]] <- chemin_part
  expect_error(aedar_verrou_appel(fixture, chemins = chemins),
               "numérateurs|valeur divergente")
  # (b) aedar_moyenne : un statut non mesuré requalifié en un autre mot non
  # mesuré (nombres restent NA) — le verrou compare les statuts séparément.
  chemin_moy <- aedar_verrou_alterer(fixture, "aedar_moyenne", function(f) {
    i <- which(f$statuts == "not_available")[1L]
    f$statuts[i] <- "suppressed"
    f
  })
  chemins <- fixture$chemins
  chemins[["aedar_moyenne"]] <- chemin_moy
  expect_error(aedar_verrou_appel(fixture, chemins = chemins),
               "statut divergent")
  # (c) aedar_distribution : une valeur mesurée altérée.
  chemin_dist <- aedar_verrou_alterer(fixture, "aedar_distribution", function(f) {
    i <- which(f$statuts == "measured")[1L]
    f$valeurs[i] <- f$valeurs[i] + 5
    f
  })
  chemins <- fixture$chemins
  chemins[["aedar_distribution"]] <- chemin_dist
  expect_error(aedar_verrou_appel(fixture, chemins = chemins),
               "valeurs|valeur divergente")
  # (c bis) aedar_volume : un numérateur mesuré altéré.
  chemin_vol <- aedar_verrou_alterer(fixture, "aedar_volume", function(f) {
    i <- which(f$statuts == "measured")[1L]
    f$numerateurs[i] <- f$numerateurs[i] + 1
    f
  })
  chemins <- fixture$chemins
  chemins[["aedar_volume"]] <- chemin_vol
  expect_error(aedar_verrou_appel(fixture, chemins = chemins),
               "numérateurs|valeur divergente")
  # (c ter) aedar_diversite : une cellule mesurée altérée.
  chemin_div <- aedar_verrou_alterer(fixture, "aedar_diversite", function(f) {
    i <- which(f$statuts == "measured")[1L]
    f$numerateurs[i] <- f$numerateurs[i] + 0.5
    f
  })
  chemins <- fixture$chemins
  chemins[["aedar_diversite"]] <- chemin_div
  expect_error(aedar_verrou_appel(fixture, chemins = chemins),
               "numérateurs|valeur divergente")
  # (d) une cellule de zonage remplie dans une forme est refusée.
  chemin_zonage <- aedar_verrou_alterer(fixture, "aedar_part", function(f) {
    cols <- which(!fixture$jeu$types_cibles %in% AEDAR_AGGREGATE_LEVELS)
    f$statuts[1L, cols[1L]] <- "measured"
    f$numerateurs[1L, cols[1L]] <- 25
    f$denominators[1L, cols[1L]] <- 50
    # Déclarer le niveau zonage pour que l'écrivain (loi A) accepte ce
    # remplissage : c'est le verrou qui doit ensuite le refuser.
    f$descripteur$derivation$aav <- list(mode = "source")
    f$descripteur$derivation <- f$descripteur$derivation[
      names(f$descripteur$derivation) %in% c(
        "commune", "epci", "departement", "region", "aav")]
    f
  })
  chemins <- fixture$chemins
  chemins[["aedar_part"]] <- chemin_zonage
  expect_error(aedar_verrou_appel(fixture, chemins = chemins),
               "slot zonage")
})

test_that("verifier_aedar_reel : tamper les faits bruts est refusé (couverture, densité, territoires)", {
  fixture <- aedar_verrou_fixture()
  # Mesure NA sur un territoire couvert.
  brut <- fixture$brut
  i <- which(brut$commune$territory_id == "22001")[1L]
  brut$commune$count_5_walk_share[i] <- NA_real_
  expect_error(aedar_verrou_appel(fixture, brut = brut),
               "mesure count_5_walk_share incohérente")
  # Mesure présente sur un territoire non couvert.
  brut <- fixture$brut
  i <- which(brut$commune$territory_id == "29083")[1L]
  brut$commune$count_5_walk_share[i] <- 0
  expect_error(aedar_verrou_appel(fixture, brut = brut),
               "mesure count_5_walk_share incohérente")
  # n_addresses incohérent entre TYPEQU d'un même territoire.
  brut <- fixture$brut
  i <- which(brut$region$TYPEQU == read_aedar_typequ_registry()$TYPEQU[2L])
  brut$region$n_addresses[i] <- 334
  expect_error(aedar_verrou_appel(fixture, brut = brut),
               "n_addresses incohérent")
  # Territoire absent de la référence publiée.
  brut <- fixture$brut
  brut$epci$territory_id[brut$epci$territory_id == "200000001"] <- "299999999"
  expect_error(aedar_verrou_appel(fixture, brut = brut),
               "territoires du niveau epci")
  # Code de couverture hors du vocabulaire fermé : refus nommant le code.
  brut <- fixture$brut
  brut$commune$coverage_status[brut$commune$territory_id == "22001"] <-
    "peut_etre"
  expect_error(aedar_verrou_appel(fixture, brut = brut),
               "coverage_status invalide.*peut_etre")
  # Code historique des agrégats poolés v1 : refusé aussi, nommé.
  brut <- fixture$brut
  brut$commune$coverage_status[brut$commune$territory_id == "29083"] <-
    "uncovered_no_address_origins"
  expect_error(aedar_verrou_appel(fixture, brut = brut),
               "coverage_status invalide.*uncovered_no_address_origins")
  # Non couvert avec n_addresses > 0 : couverture incohérente.
  brut <- fixture$brut
  brut$commune$n_addresses[brut$commune$territory_id == "29083"] <- 5
  expect_error(aedar_verrou_appel(fixture, brut = brut),
               "couverture incohérente")
  # Niveau manquant / brut non conforme.
  brut <- fixture$brut
  brut$region <- NULL
  expect_error(aedar_verrou_appel(fixture, brut = brut),
               "quatre niveaux")
})
