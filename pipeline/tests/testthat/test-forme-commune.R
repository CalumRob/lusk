# Forme commune (#1356 PR1): l'écrivain, le lecteur, sans base de données.
# Mini-référence synthétique : 2 communes, 1 EPCI, 1 département, la région.

ordre_mini <- c("22001", "22002", "200000001", "22", "53")

# Une version de source, telle qu'elle entre dans la colonne `provenance`.
version_prov <- function(source_id, vintage_id, observation_date = NA,
                         date_publication = NA, licence = NA_character_,
                         attribution = NA_character_) {
  data.frame(source_id = source_id, vintage_id = vintage_id,
             observation_date = as.Date(observation_date),
             date_publication = as.Date(date_publication),
             licence = licence, attribution = attribution,
             stringsAsFactors = FALSE)
}

normaliser_prov <- function(el) {
  el <- as.data.frame(el)
  if (!"date_publication" %in% names(el)) el$date_publication <- as.Date(NA)
  if (!"licence" %in% names(el)) el$licence <- NA_character_
  if (!"attribution" %in% names(el)) el$attribution <- NA_character_
  el$observation_date <- as.Date(el$observation_date)
  el$date_publication <- as.Date(el$date_publication)
  el <- el[order(el$source_id, el$vintage_id, method = "radix"), , drop = FALSE]
  el <- unique(el)
  rownames(el) <- NULL
  el[, c("source_id", "vintage_id", "observation_date", "date_publication",
         "licence", "attribution"), drop = FALSE]
}

# Normalise un jeu de cellules d'entrée dans la forme exacte que rend
# lire_forme_commune() : colonnes optionnelles présentes, dates en Date,
# lignes triées par combinaison (ordre des clés déclarées) puis par cible.
normaliser_attendu <- function(cellules, descripteur, ordre) {
  out <- cellules
  out$provenance <- lapply(out$provenance, normaliser_prov)
  out$cible <- as.character(out$cible)
  clefs <- list()
  for (axe in descripteur$axes) {
    out[[axe$name]] <- as.character(out[[axe$name]])
    clefs[[axe$name]] <- match(out[[axe$name]], axe$keys)
  }
  clefs$cible <- match(out$cible, ordre)
  out <- out[do.call(order, clefs), , drop = FALSE]
  attendues <- c("cible", vapply(descripteur$axes, `[[`, "", "name"),
                 if (isTRUE(descripteur$composable)) c("numerateur", "denominateur") else "valeur",
                 "statut", "provenance")
  out <- out[, attendues, drop = FALSE]
  rownames(out) <- NULL
  tibble::as_tibble(out)
}

# versions : un tableau-version unique pour toutes les lignes, ou une liste
# d'éléments provenance (un par ligne).
avec_source <- function(df, versions = version_prov(
  "dpe_22", "2026-11", date_publication = "2026-11-17")) {
  if (is.data.frame(versions)) versions <- rep(list(versions), nrow(df))
  df$provenance <- versions
  df
}

desc_simple <- function(resource_id = "densite", composable = FALSE, axes = list(),
                        valid_combinations = NULL, target_set = "tous_territoires") {
  list(resource_id = resource_id, unit = "%", composable = composable,
       axes = axes, valid_combinations = valid_combinations,
       target_set = target_set, reference_version = "test-v1")
}

test_that("plain value without axis round-trips (densite miniature)", {
  rep <- file.path(tempdir(), "forme-plain")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini,
    valeur = c(10.5, 20.25, 30, NA_real_, 40),
    statut = c("measured", "measured", "measured", "suppressed", "measured")
  ))
  desc <- desc_simple()
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, rep)
  expect_true(file.exists(res$chemin))
  expect_true(file.exists(res$descriptor_chemin))
  expect_equal(res$lignes, 1L)
  expect_equal(res$elements, 5L)
  lu <- lire_forme_commune(res$chemin, ordre_mini)
  expect_equal(lu, normaliser_attendu(cellules, desc, ordre_mini))
})

test_that("composable with a real numerator round-trips (part_passoires miniature)", {
  rep <- file.path(tempdir(), "forme-composable")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(12.5, 0, NA_real_, 7, 100),
    denominateur = c(50, 30, NA_real_, 35, 1000),
    statut = c("measured", "measured", "suppressed", "measured", "measured")
  ))
  desc <- desc_simple("part_passoires", composable = TRUE)
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, rep)
  lu <- lire_forme_commune(res$chemin, ordre_mini)
  expect_equal(lu, normaliser_attendu(cellules, desc, ordre_mini))
  expect_equal(lu$numerateur[lu$statut == "measured"] /
                 lu$denominateur[lu$statut == "measured"],
               c(0.25, 0, 0.2, 0.1))
})

test_that("combined sources: a slot can carry a two-source set", {
  rep <- file.path(tempdir(), "forme-sources-combinees")
  v_num <- version_prov("dpe_22", "2026-11", date_publication = "2026-11-17")
  v_den <- version_prov("rp_insee", "2023", observation_date = "2023-01-01")
  jeu2 <- rbind(v_den, v_num)  # l'ordre d'entrée ne compte pas
  cellules <- tibble::tibble(
    cible = ordre_mini,
    numerateur = c(12.5, 0, NA_real_, 7, 100),
    denominateur = c(50, 30, NA_real_, 35, 1000),
    statut = c("measured", "measured", "suppressed", "measured", "measured")
  )
  cellules$provenance <- list(jeu2, jeu2, v_den, jeu2, jeu2)
  desc <- desc_simple("logements_par_habitant", composable = TRUE)
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, rep)
  lu <- lire_forme_commune(res$chemin, ordre_mini)
  expect_equal(lu, normaliser_attendu(cellules, desc, ordre_mini))
  expect_equal(nrow(lu$provenance[[1]]), 2L)
  expect_equal(nrow(lu$provenance[[3]]), 1L)
  desc_json <- jsonlite::fromJSON(res$descriptor_chemin, simplifyVector = FALSE)
  expect_length(desc_json$sources, 2L)
  expect_true(any(vapply(desc_json$source_sets,
                         function(s) length(unlist(s)) == 2L, TRUE)))
  brut <- nanoparquet::read_parquet(res$chemin)
  expect_length(unique(brut$source_set_indexes[[1]]), 2L)
})

test_that("one-axis distribution round-trips (classes A-C miniature)", {
  rep <- file.path(tempdir(), "forme-distribution")
  axes <- list(list(name = "classe_dpe", keys = c("A", "B", "C")))
  cellules <- avec_source(tibble::tibble(
    cible = rep(ordre_mini, 3),
    classe_dpe = rep(c("A", "B", "C"), each = 5),
    valeur = c(1, 2, 3, 4, 5, 6, NA_real_, 8, 9, 10, 11, 12, 13, 14, 15),
    statut = c(rep("measured", 6), "not_available", rep("measured", 8))
  ))
  desc <- desc_simple("distribution_dpe", axes = axes)
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, rep)
  expect_equal(res$lignes, 3L)
  lu <- lire_forme_commune(res$chemin, ordre_mini)
  expect_equal(lu, normaliser_attendu(cellules, desc, ordre_mini))
})

test_that("annual series round-trips (annees 2022-2024 miniature)", {
  rep <- file.path(tempdir(), "forme-serie")
  axes <- list(list(name = "annee", keys = c("2022", "2023", "2024")))
  cellules <- avec_source(
    tibble::tibble(
      cible = rep(ordre_mini, 3),
      annee = rep(c("2022", "2023", "2024"), each = 5),
      valeur = as.numeric(1:15),
      statut = rep("measured", 15)
    ),
    versions = version_prov("consoenaf", "2025", observation_date = "2025-01-01")
  )
  desc <- desc_simple("conso_enaf_annuel", axes = axes)
  desc$unit <- "ha"
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, rep)
  lu <- lire_forme_commune(res$chemin, ordre_mini)
  expect_equal(lu, normaliser_attendu(cellules, desc, ordre_mini))
})

test_that("two-block combinations round-trip (AEDAR miniature with ensemble)", {
  rep <- file.path(tempdir(), "forme-aedar-mini")
  axes <- list(
    list(name = "typequ", keys = c("A104", "B201", "ensemble")),
    list(name = "measure", keys = c("m1", "m2", "s1", "s2"))
  )
  blocs <- list(
    list(typequ = c("A104", "B201"), measure = c("m1", "m2")),
    list(typequ = "ensemble", measure = c("s1", "s2"))
  )
  combos <- list(c("A104", "m1"), c("A104", "m2"), c("B201", "m1"),
                 c("B201", "m2"), c("ensemble", "s1"), c("ensemble", "s2"))
  cellules <- avec_source(tibble::tibble(
    cible = rep(ordre_mini, 6),
    typequ = rep(vapply(combos, `[[`, "", 1), each = 5),
    measure = rep(vapply(combos, `[[`, "", 2), each = 5),
    valeur = as.numeric(1:30),
    statut = rep("measured", 30)
  ))
  desc <- desc_simple("aedar", axes = axes, valid_combinations = blocs)
  desc$unit <- "count"
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, rep)
  expect_equal(res$lignes, 6L)
  # dans le Parquet, les colonnes d'axes portent la clé nue (sans préfixe)
  brut <- nanoparquet::read_parquet(res$chemin)
  expect_equal(sort(unique(brut$typequ)), c("A104", "B201", "ensemble"))
  expect_equal(sort(unique(brut$measure)), c("m1", "m2", "s1", "s2"))
  lu <- lire_forme_commune(res$chemin, ordre_mini)
  expect_equal(lu, normaliser_attendu(cellules, desc, ordre_mini))
  # le descripteur JSON conserve les blocs tels que déclarés
  desc_json <- jsonlite::fromJSON(res$descriptor_chemin, simplifyVector = FALSE)
  expect_equal(desc_json$valid_combinations[[2]]$typequ, "ensemble")
  expect_equal(unlist(desc_json$valid_combinations[[2]]$measure), c("s1", "s2"))
})

test_that("same input gives the same hash, shuffled input too, existing file kept", {
  rep1 <- file.path(tempdir(), "forme-determinisme-1")
  rep2 <- file.path(tempdir(), "forme-determinisme-2")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini,
    valeur = c(1, 2, 3, 4, 5),
    statut = rep("measured", 5)
  ))
  desc <- desc_simple("densite")
  r1 <- ecrire_forme_commune(cellules, desc, ordre_mini, rep1)
  octets1 <- readBin(r1$chemin, "raw", file.info(r1$chemin)$size)
  r1bis <- ecrire_forme_commune(cellules, desc, ordre_mini, rep1)
  expect_equal(r1bis$hash, r1$hash)
  expect_equal(readBin(r1$chemin, "raw", file.info(r1$chemin)$size), octets1)
  expect_equal(length(list.files(dirname(r1$chemin), pattern = "\\.parquet$")), 1L)
  melange <- cellules[c(3, 1, 5, 2, 4), ]
  r2 <- ecrire_forme_commune(melange, desc, ordre_mini, rep2)
  expect_equal(r2$hash, r1$hash)
  expect_equal(readLines(file.path(rep1, "densite", "courant.txt"))[[1]], r1$hash)
})

refus_attendu <- function(cellules, desc, motif) {
  expect_error(
    ecrire_forme_commune(cellules, desc, ordre_mini, file.path(tempdir(), "forme-refus")),
    motif
  )
}

test_that("descriptor refusals: shape, axes, blocks", {
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini, valeur = 1:5, statut = rep("measured", 5)))
  d <- desc_simple(); d$composable <- NA; refus_attendu(cellules, d, "composable")
  d <- desc_simple(); d$inconnu <- 1; refus_attendu(cellules, d, "inconnu")
  d <- desc_simple(resource_id = "PAS UN SLUG"); refus_attendu(cellules, d, "resource_id")
  d <- desc_simple(axes = list(list(name = "valeur", keys = "x")))
  refus_attendu(cellules, d, "réservé")
  d <- desc_simple(axes = list(list(name = "a", keys = c("x", "x"))))
  refus_attendu(cellules, d, "doublon")
  d <- desc_simple(axes = list(list(name = "a", keys = "x:y")))
  refus_attendu(cellules, d, "axe:")
  d <- desc_simple(axes = list(list(name = "a", keys = "x"),
                                list(name = "a", keys = "y")))
  refus_attendu(cellules, d, "doublon")
  d <- desc_simple(axes = list(list(name = "a", keys = "x")),
                   valid_combinations = list(list(b = "x")))
  refus_attendu(cellules, d, "bloc")
  d <- desc_simple(axes = list(list(name = "a", keys = "x")),
                   valid_combinations = list(list(a = "z")))
  refus_attendu(cellules, d, "bloc")
  d <- desc_simple(axes = list(list(name = "a", keys = "x")),
                   valid_combinations = list(list(a = character(0))))
  refus_attendu(cellules, d, "bloc")
  d <- desc_simple(valid_combinations = list(list()))
  refus_attendu(cellules, d, "aucun axe")
})

test_that("cell refusals: targets, grid, statuses, numerics, sources", {
  base <- avec_source(tibble::tibble(
    cible = ordre_mini, valeur = c(1, 2, 3, 4, 5), statut = rep("measured", 5)))
  desc <- desc_simple()
  c1 <- base; c1$cible[1] <- "99999"; refus_attendu(c1, desc, "hors de l'ordre")
  c1 <- base[-1, ]; refus_attendu(c1, desc, "grille")
  c1 <- rbind(base, base[1, ]); refus_attendu(c1, desc, "doublon")
  c1 <- base; c1$statut[2] <- "mesure"; refus_attendu(c1, desc, "Statut")
  c1 <- base; c1$statut[2] <- NA_character_; refus_attendu(c1, desc, "Statut")
  c1 <- base; c1$valeur[1] <- NA_real_; refus_attendu(c1, desc, "measured")
  c1 <- base; c1$valeur[1] <- Inf; refus_attendu(c1, desc, "measured")
  c1 <- base; c1$statut[1] <- "suppressed"; refus_attendu(c1, desc, "non mesuré")
  c1 <- base
  mauvais <- base$provenance[[1]]; mauvais$source_id <- NA_character_
  c1$provenance[[1]] <- mauvais; refus_attendu(c1, desc, "source_id")
  c1 <- base; c1$provenance[[2]] <- base$provenance[[1]][0, ]
  refus_attendu(c1, desc, "non vide")
  c1 <- base; c1$provenance <- NULL; refus_attendu(c1, desc, "provenance")
  c1 <- base; c1$colonne_inconnue <- 1; refus_attendu(c1, desc, "inconnue")
  # provenance incohérente pour un même (source, vintage)
  c1 <- base
  v1 <- base$provenance[[1]]; v1$observation_date <- as.Date("2026-01-01")
  v2 <- v1; v2$observation_date <- as.Date("2026-02-02")
  c1$provenance <- list(v1, v2, v1, v1, v1)
  refus_attendu(c1, desc, "incohérente")
  # XOR des colonnes numériques
  c1 <- base; c1$numerateur <- 1; refus_attendu(c1, desc_simple(composable = TRUE), "numerateur")
  # dénominateur nul en composable mesuré
  comp <- avec_source(tibble::tibble(
    cible = ordre_mini, numerateur = rep(1, 5), denominateur = c(2, 0, 2, 2, 2),
    statut = rep("measured", 5)))
  refus_attendu(comp, desc_simple("part_passoires", composable = TRUE), "dénominateur")
  # combinaison hors des blocs valides (AEDAR miniature)
  axes <- list(list(name = "typequ", keys = c("A104", "ensemble")),
               list(name = "measure", keys = c("m1", "s1")))
  blocs <- list(list(typequ = "A104", measure = "m1"),
                list(typequ = "ensemble", measure = "s1"))
  hors <- avec_source(tibble::tibble(
    cible = rep(ordre_mini, 2), typequ = rep(c("A104", "ensemble"), each = 5),
    measure = rep(c("s1", "m1"), each = 5), valeur = 1:10,
    statut = rep("measured", 10)))
  refus_attendu(hors, desc_simple("aedar", axes = axes, valid_combinations = blocs), "grille")
  # valeur d'axe hors des clés déclarées
  hors2 <- hors
  hors2$typequ <- rep(c("ZZZ", "ensemble"), each = 5)
  refus_attendu(hors2, desc_simple("aedar", axes = axes, valid_combinations = blocs), "clés")
})

test_that("reader refuses a wrong target order length", {
  rep <- file.path(tempdir(), "forme-lecteur")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini, valeur = 1:5, statut = rep("measured", 5)))
  res <- ecrire_forme_commune(cellules, desc_simple(), ordre_mini, rep)
  expect_error(lire_forme_commune(res$chemin, ordre_mini[-1]), "alignées")
  expect_error(lire_forme_commune(file.path(rep, "absent.parquet"), ordre_mini), "introuvable")
})

test_that("v2-schema.sql declares the §1 tables and no v1 storage names", {
  chemin <- system.file("extdata", "v2-schema.sql", package = "lusk")
  if (!nzchar(chemin)) chemin <- file.path("inst", "extdata", "v2-schema.sql")
  expect_true(file.exists(chemin))
  sql <- paste(readLines(chemin, warn = FALSE), collapse = "\n")
  for (table in c("reference_info", "territory", "cellule_status", "source_version",
                  "source_set", "source_set_member",
                  "target_set", "target_set_member", "resource", "cell")) {
    expect_true(grepl(paste0("CREATE TABLE ", table, "\\b"), sql), info = table)
  }
  expect_false(grepl("cellule_bloc|scalar_observation|profile_observation|ordered_series", sql))
  # clés de coordonnées préfixées par l'axe, documentées dans le schéma
  expect_true(grepl("typequ:A104", sql, fixed = TRUE))
})
