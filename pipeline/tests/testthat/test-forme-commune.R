# Forme commune (#1356 PR1 + revue) : l'écrivain, le lecteur, sans base.

ordre_mini <- c("22001", "22002", "200000001", "22", "53")

version_prov <- function(source_id, vintage_id, observation_date = NA,
                         publication_date = NA, license = NA_character_,
                         attribution = NA_character_) {
  data.frame(source_id = source_id, vintage_id = vintage_id,
             observation_date = as.Date(observation_date),
             publication_date = as.Date(publication_date),
             license = license, attribution = attribution,
             stringsAsFactors = FALSE)
}

v_dpe <- version_prov("dpe_22", "2026-11", publication_date = "2026-11-17")
v_rp <- version_prov("rp_insee", "2023", observation_date = "2023-01-01")
jeu_dpe_rp <- data.frame(
  source_id = c("dpe_22", "rp_insee"), vintage_id = c("2026-11", "2023"),
  observation_date = as.Date(c(NA, "2023-01-01")),
  publication_date = as.Date(c("2026-11-17", NA)),
  license = NA_character_, attribution = NA_character_,
  stringsAsFactors = FALSE
)

avec_source <- function(df, versions = v_dpe) {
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

test_that("plain value without axis round-trips exactly (densite miniature)", {
  rep <- file.path(tempdir(), "forme-plain")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini,
    valeur = c(10.5, 20.25, 30, NA_real_, 40),
    statut = c("measured", "measured", "measured", "suppressed", "measured")
  ))
  res <- ecrire_forme_commune(cellules, desc_simple(), ordre_mini, rep)
  expect_true(file.exists(res$chemin))
  expect_true(file.exists(res$descripteur_chemin))
  expect_identical(res$lignes, 1L)
  expect_identical(res$elements, 5L)
  attendu <- tibble::tibble(
    cible = c("22001", "22002", "200000001", "22", "53"),
    valeur = c(10.5, 20.25, 30, NA_real_, 40),
    statut = c("measured", "measured", "measured", "suppressed", "measured"),
    provenance = list(v_dpe, v_dpe, v_dpe, v_dpe, v_dpe)
  )
  expect_identical(lire_forme_commune(res$chemin, ordre_mini), attendu)
})

test_that("composable with a real numerator round-trips exactly", {
  rep <- file.path(tempdir(), "forme-composable")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(12.5, 0, NA_real_, 7, 100),
    denominateur = c(50, 30, NA_real_, 35, 1000),
    statut = c("measured", "measured", "suppressed", "measured", "measured")
  ))
  desc <- desc_simple("part_passoires", composable = TRUE)
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, rep)
  attendu <- tibble::tibble(
    cible = c("22001", "22002", "200000001", "22", "53"),
    numerateur = c(12.5, 0, NA_real_, 7, 100),
    denominateur = c(50, 30, NA_real_, 35, 1000),
    statut = c("measured", "measured", "suppressed", "measured", "measured"),
    provenance = list(v_dpe, v_dpe, v_dpe, v_dpe, v_dpe)
  )
  lu <- lire_forme_commune(res$chemin, ordre_mini)
  expect_identical(lu, attendu)
  expect_identical(lu$numerateur[lu$statut == "measured"] /
                     lu$denominateur[lu$statut == "measured"],
                   c(0.25, 0, 0.2, 0.1))
})

test_that("combined sources: a slot can carry a two-source set", {
  rep <- file.path(tempdir(), "forme-sources-combinees")
  cellules <- tibble::tibble(
    cible = ordre_mini,
    numerateur = c(12.5, 0, NA_real_, 7, 100),
    denominateur = c(50, 30, NA_real_, 35, 1000),
    statut = c("measured", "measured", "suppressed", "measured", "measured")
  )
  cellules$provenance <- list(jeu_dpe_rp, jeu_dpe_rp, v_rp, jeu_dpe_rp, jeu_dpe_rp)
  desc <- desc_simple("logements_par_habitant", composable = TRUE)
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, rep)
  attendu <- tibble::tibble(
    cible = c("22001", "22002", "200000001", "22", "53"),
    numerateur = c(12.5, 0, NA_real_, 7, 100),
    denominateur = c(50, 30, NA_real_, 35, 1000),
    statut = c("measured", "measured", "suppressed", "measured", "measured"),
    provenance = list(jeu_dpe_rp, jeu_dpe_rp, v_rp, jeu_dpe_rp, jeu_dpe_rp)
  )
  expect_identical(lire_forme_commune(res$chemin, ordre_mini), attendu)
  desc_json <- jsonlite::fromJSON(res$descripteur_chemin, simplifyVector = FALSE)
  expect_length(desc_json$sources, 2L)
  # les jeux restent des tableaux JSON, même à un seul membre
  expect_true(any(vapply(desc_json$source_sets,
                         function(s) length(unlist(s)) == 2L, TRUE)))
  expect_true(any(vapply(desc_json$source_sets,
                         function(s) is.list(s) && length(s) == 1L, TRUE)))
})

test_that("one-axis distribution round-trips exactly (classes A-C)", {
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
  expect_identical(res$lignes, 3L)
  attendu <- tibble::tibble(
    cible = rep(c("22001", "22002", "200000001", "22", "53"), 3),
    classe_dpe = rep(c("A", "B", "C"), each = 5),
    valeur = c(1, 2, 3, 4, 5, 6, NA_real_, 8, 9, 10, 11, 12, 13, 14, 15),
    statut = c(rep("measured", 6), "not_available", rep("measured", 8)),
    provenance = list(v_dpe, v_dpe, v_dpe, v_dpe, v_dpe, v_dpe, v_dpe, v_dpe,
                      v_dpe, v_dpe, v_dpe, v_dpe, v_dpe, v_dpe, v_dpe)
  )
  expect_identical(lire_forme_commune(res$chemin, ordre_mini), attendu)
})

test_that("annual series round-trips exactly (annees 2022-2024)", {
  rep <- file.path(tempdir(), "forme-serie")
  axes <- list(list(name = "annee", keys = c("2022", "2023", "2024")))
  v_conso <- version_prov("consoenaf", "2025", observation_date = "2025-01-01")
  cellules <- avec_source(
    tibble::tibble(
      cible = rep(ordre_mini, 3),
      annee = rep(c("2022", "2023", "2024"), each = 5),
      valeur = as.numeric(1:15),
      statut = rep("measured", 15)
    ),
    versions = v_conso
  )
  desc <- desc_simple("conso_enaf_annuel", axes = axes)
  desc$unit <- "ha"
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, rep)
  attendu <- tibble::tibble(
    cible = rep(c("22001", "22002", "200000001", "22", "53"), 3),
    annee = rep(c("2022", "2023", "2024"), each = 5),
    valeur = as.numeric(1:15),
    statut = rep("measured", 15),
    provenance = lapply(seq_len(15), function(i) v_conso)
  )
  expect_identical(lire_forme_commune(res$chemin, ordre_mini), attendu)
})

test_that("two-block combinations round-trip exactly (AEDAR miniature)", {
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
  expect_identical(res$lignes, 6L)
  brut <- nanoparquet::read_parquet(res$chemin)
  expect_identical(sort(unique(brut$typequ)), c("A104", "B201", "ensemble"))
  expect_identical(sort(unique(brut$measure)), c("m1", "m2", "s1", "s2"))
  attendu <- tibble::tibble(
    cible = rep(c("22001", "22002", "200000001", "22", "53"), 6),
    typequ = rep(c("A104", "A104", "B201", "B201", "ensemble", "ensemble"), each = 5),
    measure = rep(c("m1", "m2", "m1", "m2", "s1", "s2"), each = 5),
    valeur = as.numeric(1:30),
    statut = rep("measured", 30),
    provenance = lapply(seq_len(30), function(i) v_dpe)
  )
  expect_identical(lire_forme_commune(res$chemin, ordre_mini), attendu)
  # JSON : axes, clés et sous-ensembles de blocs restent des tableaux
  desc_json <- jsonlite::fromJSON(res$descripteur_chemin, simplifyVector = FALSE)
  expect_identical(desc_json$axes[[1]]$keys, list("A104", "B201", "ensemble"))
  expect_identical(desc_json$valid_combinations[[2]]$typequ, list("ensemble"))
  expect_identical(desc_json$valid_combinations[[2]]$measure, list("s1", "s2"))
})

test_that("same input gives the same hash, shuffled input too, existing kept", {
  rep1 <- file.path(tempdir(), "forme-determinisme-1")
  rep2 <- file.path(tempdir(), "forme-determinisme-2")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini, valeur = c(1, 2, 3, 4, 5), statut = rep("measured", 5)))
  desc <- desc_simple("densite")
  r1 <- ecrire_forme_commune(cellules, desc, ordre_mini, rep1)
  octets1 <- readBin(r1$chemin, "raw", file.info(r1$chemin)$size)
  r1bis <- ecrire_forme_commune(cellules, desc, ordre_mini, rep1)
  expect_identical(r1bis$hash, r1$hash)
  expect_identical(readBin(r1$chemin, "raw", file.info(r1$chemin)$size), octets1)
  expect_identical(length(list.files(dirname(r1$chemin), pattern = "\\.parquet$")), 1L)
  melange <- cellules[c(3, 1, 5, 2, 4), ]
  r2 <- ecrire_forme_commune(melange, desc, ordre_mini, rep2)
  expect_identical(r2$hash, r1$hash)
  expect_identical(readLines(file.path(rep1, "densite", "courant.txt"))[[1]], r1$hash)
})

test_that("a changed descriptor gives a new hash (hash covers both files)", {
  rep <- file.path(tempdir(), "forme-hash-descripteur")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini, valeur = c(1, 2, 3, 4, 5), statut = rep("measured", 5)))
  d1 <- desc_simple("densite")
  r1 <- ecrire_forme_commune(cellules, d1, ordre_mini, rep)
  d2 <- d1; d2$unit <- "pour mille"
  r2 <- ecrire_forme_commune(cellules, d2, ordre_mini, rep)
  expect_false(identical(r2$hash, r1$hash))
  expect_true(file.exists(r1$chemin))
  expect_true(file.exists(r2$chemin))
  expect_identical(readLines(file.path(rep, "densite", "courant.txt"))[[1]], r2$hash)
})

test_that("no staging file survives a refusal on an inconsistent existing file", {
  rep <- file.path(tempdir(), "forme-staging")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini, valeur = c(1, 2, 3, 4, 5), statut = rep("measured", 5)))
  r1 <- ecrire_forme_commune(cellules, desc_simple("densite"), ordre_mini, rep)
  # corrompt le fichier publié dans le répertoire temporaire de test
  writeBin(charToRaw("corrompu"), r1$chemin)
  expect_error(ecrire_forme_commune(cellules, desc_simple("densite"), ordre_mini, rep),
               "incohérent")
  restants <- list.files(dirname(r1$chemin), all.files = TRUE)
  expect_false(any(grepl("temporaire|ecriture|staging", restants)))
  expect_identical(sort(setdiff(restants, c(".", ".."))),
                   sort(c(basename(r1$chemin), basename(r1$descripteur_chemin),
                          "courant.txt")))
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
  d <- desc_simple(axes = list(list(name = "a", keys = "x\ry")))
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
  # provenance incohérente pour un même (source, vintage) : date, puis licence
  c1 <- base
  v1 <- base$provenance[[1]]; v1$observation_date <- as.Date("2026-01-01")
  v2 <- v1; v2$observation_date <- as.Date("2026-02-02")
  c1$provenance <- list(v1, v2, v1, v1, v1)
  refus_attendu(c1, desc, "incohérente")
  c1 <- base
  v1 <- base$provenance[[1]]; v1$license <- "ODbL"
  v2 <- v1; v2$license <- "Etalab"
  c1$provenance <- list(v1, v2, v1, v1, v1)
  refus_attendu(c1, desc, "incohérente")
  # XOR des colonnes numériques, dans les deux sens
  c1 <- base; c1$numerateur <- 1; refus_attendu(c1, desc_simple(composable = TRUE), "numerateur")
  c2 <- avec_source(tibble::tibble(
    cible = ordre_mini, numerateur = rep(1, 5), denominateur = rep(2, 5),
    statut = rep("measured", 5)))
  refus_attendu(c2, desc, "inconnue")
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
  hors2 <- hors
  hors2$typequ <- rep(c("ZZZ", "ensemble"), each = 5)
  refus_attendu(hors2, desc_simple("aedar", axes = axes, valid_combinations = blocs), "clés")
})

test_that("NaN is refused everywhere; a measured ratio must be finite", {
  desc <- desc_simple()
  base <- avec_source(tibble::tibble(
    cible = ordre_mini, valeur = c(1, 2, 3, 4, 5), statut = rep("measured", 5)))
  c1 <- base; c1$valeur[1] <- NaN; refus_attendu(c1, desc, "NaN")
  c1 <- base; c1$statut[1] <- "suppressed"; c1$valeur[1] <- NaN
  refus_attendu(c1, desc, "NaN")
  desc_c <- desc_simple("part_passoires", composable = TRUE)
  comp <- avec_source(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(1e308, 1, 1, 1, 1),
    denominateur = c(1e-308, 2, 2, 2, 2),
    statut = rep("measured", 5)))
  refus_attendu(comp, desc_c, "ratio")
  comp2 <- avec_source(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(NaN, 1, 1, 1, 1),
    denominateur = c(2, 2, NA_real_, 2, 2),
    statut = c("measured", "measured", "suppressed", "measured", "measured")))
  refus_attendu(comp2, desc_c, "NaN")
})

test_that("reader refusals on tampered files and wrong target order", {
  rep <- file.path(tempdir(), "forme-tampered")
  cellules <- avec_source(tibble::tibble(
    cible = ordre_mini, valeur = c(1, 2, 3, 4, 5), statut = rep("measured", 5)))
  res <- ecrire_forme_commune(cellules, desc_simple(), ordre_mini, rep)
  expect_error(lire_forme_commune(res$chemin, ordre_mini[-1]), "alignées")
  expect_error(lire_forme_commune(file.path(rep, "absent.parquet"), ordre_mini), "introuvable")

  copie_tampered <- function(nom, modifier_parquet = NULL, modifier_desc = NULL) {
    dir <- file.path(tempdir(), nom); dir.create(dir, showWarnings = FALSE)
    brut <- as.data.frame(nanoparquet::read_parquet(res$chemin))
    if (!is.null(modifier_parquet)) brut <- modifier_parquet(brut)
    for (nm in names(brut)) if (is.list(brut[[nm]])) brut[[nm]] <- I(brut[[nm]])
    p <- file.path(dir, "tampered.parquet")
    nanoparquet::write_parquet(brut, p)
    desc <- jsonlite::fromJSON(res$descripteur_chemin, simplifyVector = FALSE)
    if (!is.null(modifier_desc)) desc <- modifier_desc(desc)
    jsonlite::write_json(desc, file.path(dir, "tampered.descriptor.json"),
                         auto_unbox = TRUE, na = "null", pretty = TRUE)
    p
  }
  p <- copie_tampered("tamper-extra", function(b) { b$colonne_en_trop <- "x"; b })
  expect_error(lire_forme_commune(p, ordre_mini), "en trop")
  p <- copie_tampered("tamper-longueur", function(b) {
    b$values[[1]] <- b$values[[1]][-1]; b })
  expect_error(lire_forme_commune(p, ordre_mini), "alignées")
  p <- copie_tampered("tamper-index", function(b) {
    b$source_set_indexes[[1]][1] <- 99L; b })
  expect_error(lire_forme_commune(p, ordre_mini), "jeux")
  p <- copie_tampered("tamper-statut", function(b) {
    b$statuses[[1]][1] <- "bogus"; b })
  expect_error(lire_forme_commune(p, ordre_mini), "Statut")
  p <- copie_tampered("tamper-descripteur", modifier_desc = function(d) {
    d$unit <- NULL; d })
  expect_error(lire_forme_commune(p, ordre_mini), "incomplet")
})

test_that("v2-schema.sql seeds cellule_status and declares the §1 tables", {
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
  expect_true(grepl("typequ:A104", sql, fixed = TRUE))
  # exactement une forme par ligne de cellule
  expect_true(grepl("values IS NOT NULL AND numerators IS NULL AND denominators IS NULL", sql, fixed = TRUE))
  expect_true(grepl("values IS NULL AND numerators IS NOT NULL AND denominators IS NOT NULL", sql, fixed = TRUE))
  # les graines de statuts, dans l'ordre de l'app, sont le vocabulaire R
  bloc <- regmatches(sql, regexpr("(?s)INSERT INTO cellule_status.*?;",
                                  sql, perl = TRUE))
  paires <- regmatches(bloc, gregexpr("\\([0-9]+,\\s*'[a-z_]+'\\)", bloc))[[1]]
  codes <- as.integer(sub("\\(([0-9]+),.*", "\\1", paires))
  mots <- sub("\\([0-9]+,\\s*'([a-z_]+)'\\)", "\\1", paires)
  expect_identical(codes, 1:5)
  expect_identical(mots, STATUTS_DE_CELLULE)
})

test_that("R's status words are the app's CELLULE_STATUSES", {
  candidats <- c("app/src/payload/celluleStatus.ts",
                 "../app/src/payload/celluleStatus.ts",
                 "../../app/src/payload/celluleStatus.ts",
                 "../../../app/src/payload/celluleStatus.ts")
  chemin <- candidats[file.exists(candidats)][1]
  expect_true(!is.na(chemin) && nzchar(chemin))
  txt <- paste(readLines(chemin, warn = FALSE), collapse = "\n")
  bloc <- regmatches(txt, regexpr("CELLULE_STATUSES\\s*=\\s*\\[[^]]+\\]", txt))
  mots <- regmatches(bloc, gregexpr("'[^']+'", bloc))[[1]]
  mots <- gsub("^'|'","", mots)
  expect_identical(mots, STATUTS_DE_CELLULE)
})
