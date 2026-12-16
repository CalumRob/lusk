# Forme commune (#1356 PR1, refondue alignée PR2) : l'écrivain, le lecteur,
# sans base. Forme canonique = alignée (matrices) ; l'entrée longue déclare
# sa provenance vectoriellement (descripteur$sources + colonne `jeu`).

ordre_mini <- c("22001", "22002", "200000001", "22", "53")

v_source <- function(source_id, vintage_id, observation_date = NA,
                     publication_date = NA, license = NA_character_,
                     attribution = "Fixture",
                     url = "https://example.test/source") {
  data.frame(source_id = source_id, vintage_id = vintage_id,
             observation_date = as.Date(observation_date),
             publication_date = as.Date(publication_date),
             license = license, attribution = attribution, url = url,
             stringsAsFactors = FALSE)
}

v_dpe <- v_source("dpe_22", "2026-11", publication_date = "2026-11-17")
v_rp <- v_source("rp_insee", "2023", observation_date = "2023-01-01")
sources_2 <- rbind(v_dpe, v_rp)
rownames(sources_2) <- NULL
jeux_2 <- list(c(1L, 2L), 1L)

avec_jeu <- function(df, jeu = 1L) {
  df$jeu <- if (length(jeu) == 1L) rep(jeu, nrow(df)) else jeu
  df
}

# Les types des cinq cibles mini (ordre_mini) — le jeu de complétude de la
# dérivation (#1407) se juge contre eux quand l'écrivain les reçoit.
types_mini <- c("commune", "commune", "epci", "departement", "region")

derivation_complete_mini <- list(
  commune = list(mode = "source"), epci = list(mode = "sum"),
  departement = list(mode = "sum"), region = list(mode = "sum"))

desc_simple <- function(resource_id = "densite", composable = FALSE, axes = list(),
                        valid_combinations = NULL, target_set = "tous_territoires",
                        derivation = derivation_complete_mini,
                        combinaison = if (isTRUE(composable)) NULL else "somme") {
  base <- list(resource_id = resource_id, unit = "%", composable = composable,
               axes = axes, valid_combinations = valid_combinations,
               target_set = target_set, reference_version = "test-v1",
               derivation = derivation)
  if (!is.null(combinaison)) base$combinaison <- combinaison
  base
}

desc_complet <- function(base = desc_simple(), sources = v_dpe,
                         source_sets = list(1L)) {
  c(base, list(sources = sources, source_sets = source_sets))
}

long_simple <- function(valeur, statut) {
  avec_jeu(tibble::tibble(cible = ordre_mini, valeur = valeur, statut = statut))
}

mat_attendu <- function(v, ncol = length(ordre_mini)) {
  matrix(v, ncol = ncol, byrow = TRUE)
}

test_that("plain value without axis round-trips exactly (densite miniature)", {
  rep <- file.path(tempdir(), "forme-plain")
  cellules <- long_simple(c(10.5, 20.25, 30, NA_real_, 40),
                          c("measured", "measured", "measured", "suppressed",
                            "measured"))
  res <- ecrire_forme_commune(cellules, desc_complet(), ordre_mini, types_mini, rep)
  expect_true(file.exists(res$chemin))
  expect_true(file.exists(res$descripteur_chemin))
  expect_identical(res$lignes, 1L)
  expect_identical(res$elements, 5L)
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_mini)
  expect_identical(lu$valeurs,
                   mat_attendu(c(10.5, 20.25, 30, NA_real_, 40)))
  expect_identical(lu$statuts, mat_attendu(
    c("measured", "measured", "measured", "suppressed", "measured")))
  expect_identical(lu$source_set_indexes, matrix(1L, 1, 5))
  expect_identical(lu$descripteur$sources, v_dpe)
  expect_identical(lu$descripteur$sources$url, "https://example.test/source")
  expect_identical(lu$descripteur$source_sets, list(1L))
  expect_identical(lu$combos, data.frame(row.names = 1L))
  # dépliage long de contrôle (petit cas seulement)
  lg <- forme_longue(lu)
  expect_identical(lg$cible, ordre_mini)
  expect_identical(lg$valeur, c(10.5, 20.25, 30, NA_real_, 40))
  expect_identical(lg$jeu, rep(1L, 5))
  expect_identical(attr(lg, "sources"), v_dpe)
})

test_that("sources refusent attribution ou url vides et une url non https (#1514)", {
  rep <- file.path(tempdir(), "forme-sources-attribution")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  refus <- function(sources, motif) {
    expect_error(
      ecrire_forme_commune(cellules, desc_complet(sources = sources),
                           ordre_mini, types_mini, rep),
      motif
    )
  }
  refus(v_source("dpe_22", "2026-11", attribution = NA_character_), "attribution")
  refus(v_source("dpe_22", "2026-11", attribution = ""), "attribution")
  refus(v_source("dpe_22", "2026-11", url = NA_character_), "url")
  refus(v_source("dpe_22", "2026-11", url = ""), "url")
  refus(v_source("dpe_22", "2026-11", url = "http://example.test/source"),
        "https://")
  sans_url <- v_dpe
  sans_url$url <- NULL
  refus(sans_url, "url")
})

test_that("composable with a real numerator round-trips exactly", {
  rep <- file.path(tempdir(), "forme-composable")
  cellules <- avec_jeu(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(12.5, 0, NA_real_, 7, 100),
    denominateur = c(50, 30, NA_real_, 35, 1000),
    statut = c("measured", "measured", "suppressed", "measured", "measured")))
  desc <- desc_complet(desc_simple("part_passoires", composable = TRUE))
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, types_mini, rep)
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_mini)
  expect_identical(lu$numerateurs,
                   mat_attendu(c(12.5, 0, NA_real_, 7, 100)))
  expect_identical(lu$denominators,
                   mat_attendu(c(50, 30, NA_real_, 35, 1000)))
  expect_true(is.null(lu$valeurs))
  mesure <- lu$statuts[1, ] == "measured"
  expect_identical(lu$numerateurs[1, mesure] / lu$denominators[1, mesure],
                   c(0.25, 0, 0.2, 0.1))
})

test_that("combined sources: a cell can carry a two-source set (jeu column)", {
  rep <- file.path(tempdir(), "forme-sources-combinees")
  cellules <- avec_jeu(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(12.5, 0, NA_real_, 7, 100),
    denominateur = c(50, 30, NA_real_, 35, 1000),
    statut = c("measured", "measured", "suppressed", "measured", "measured")),
    jeu = c(1L, 1L, 2L, 1L, 1L))
  desc <- desc_complet(desc_simple("logements_par_habitant", composable = TRUE),
                       sources = sources_2, source_sets = list(1L, c(1L, 2L)))
  res <- ecrire_forme_commune(cellules, desc, ordre_mini, types_mini, rep)
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_mini)
  expect_identical(lu$descripteur$sources, sources_2)
  # ordre canonique : première apparition en lecture par ligne (jeu 1 d'abord)
  expect_identical(lu$descripteur$source_sets, list(1L, c(1L, 2L)))
  expect_identical(as.vector(lu$source_set_indexes), c(1L, 1L, 2L, 1L, 1L))
  desc_json <- jsonlite::fromJSON(res$descripteur_chemin, simplifyVector = FALSE)
  expect_length(desc_json$sources, 2L)
  expect_true(any(vapply(desc_json$source_sets,
                         function(s) length(unlist(s)) == 2L, TRUE)))
  expect_true(any(vapply(desc_json$source_sets,
                         function(s) is.list(s) && length(s) == 1L, TRUE)))
})

test_that("one-axis distribution round-trips exactly (classes A-C)", {
  rep <- file.path(tempdir(), "forme-distribution")
  axes <- list(list(name = "classe_dpe", keys = c("A", "B", "C")))
  cellules <- avec_jeu(tibble::tibble(
    cible = rep(ordre_mini, 3),
    classe_dpe = rep(c("A", "B", "C"), each = 5),
    valeur = c(1, 2, 3, 4, 5, 6, NA_real_, 8, 9, 10, 11, 12, 13, 14, 15),
    statut = c(rep("measured", 6), "not_available", rep("measured", 8))))
  res <- ecrire_forme_commune(cellules,
                              desc_complet(desc_simple("distribution_dpe", axes = axes)),
                              ordre_mini, types_mini, rep)
  expect_identical(res$lignes, 3L)
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_mini)
  expect_identical(lu$combos$classe_dpe, c("A", "B", "C"))
  expect_identical(lu$valeurs, mat_attendu(
    c(1, 2, 3, 4, 5, 6, NA_real_, 8, 9, 10, 11, 12, 13, 14, 15), ncol = 5))
})

test_that("annual series round-trips exactly (annees 2022-2024)", {
  rep <- file.path(tempdir(), "forme-serie")
  axes <- list(list(name = "annee", keys = c("2022", "2023", "2024")))
  v_conso <- v_source("consoenaf", "2025", observation_date = "2025-01-01")
  cellules <- avec_jeu(tibble::tibble(
    cible = rep(ordre_mini, 3),
    annee = rep(c("2022", "2023", "2024"), each = 5),
    valeur = as.numeric(1:15),
    statut = rep("measured", 15)))
  d <- desc_simple("conso_enaf_annuel", axes = axes); d$unit <- "ha"
  res <- ecrire_forme_commune(cellules,
                              desc_complet(d, sources = v_conso),
                              ordre_mini, types_mini, rep)
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_mini)
  expect_identical(lu$combos$annee, c("2022", "2023", "2024"))
  expect_identical(lu$valeurs, mat_attendu(as.numeric(1:15), ncol = 5))
  expect_identical(lu$descripteur$sources, v_conso)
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
  cellules <- avec_jeu(tibble::tibble(
    cible = rep(ordre_mini, 6),
    typequ = rep(vapply(combos, `[[`, "", 1), each = 5),
    measure = rep(vapply(combos, `[[`, "", 2), each = 5),
    valeur = as.numeric(1:30),
    statut = rep("measured", 30)))
  d <- desc_simple("aedar", axes = axes, valid_combinations = blocs)
  d$unit <- "count"
  res <- ecrire_forme_commune(cellules, desc_complet(d), ordre_mini, types_mini, rep)
  expect_identical(res$lignes, 6L)
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_mini)
  expect_identical(lu$combos$typequ,
                   c("A104", "A104", "B201", "B201", "ensemble", "ensemble"))
  expect_identical(lu$combos$measure, c("m1", "m2", "m1", "m2", "s1", "s2"))
  expect_identical(lu$valeurs, mat_attendu(as.numeric(1:30), ncol = 5))
  desc_json <- jsonlite::fromJSON(res$descripteur_chemin, simplifyVector = FALSE)
  expect_identical(desc_json$axes[[1]]$keys, list("A104", "B201", "ensemble"))
  expect_identical(desc_json$valid_combinations[[2]]$typequ, list("ensemble"))
  expect_identical(desc_json$valid_combinations[[2]]$measure, list("s1", "s2"))
})

test_that("aligned direct input gives the same hash as the long pivot", {
  rep1 <- file.path(tempdir(), "forme-na-long")
  rep2 <- file.path(tempdir(), "forme-na-align")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  r1 <- ecrire_forme_commune(cellules, desc_complet(), ordre_mini, types_mini, rep1)
  lu <- lire_forme_commune(r1$chemin, ordre_mini, types_mini)
  r2 <- ecrire_forme_commune(lu, types_cibles = types_mini, repertoire = rep2)
  expect_identical(r2$hash, r1$hash)
  expect_identical(lire_forme_commune(r2$chemin, ordre_mini, types_mini), lu)
  # tableau aligné (colonnes matricielles) : même forme canonique
  tab <- data.frame(row.names = 1L, stringsAsFactors = FALSE)
  tab$valeurs <- I(lu$valeurs)
  tab$statuts <- I(lu$statuts)
  tab$source_set_indexes <- I(lu$source_set_indexes)
  r3 <- ecrire_forme_commune(tab, lu$descripteur, ordre_mini, types_mini,
                             file.path(tempdir(), "forme-na-tab"))
  expect_identical(r3$hash, r1$hash)
})

test_that("same input gives the same hash, shuffled long input too, existing kept", {
  rep1 <- file.path(tempdir(), "forme-determinisme-1")
  rep2 <- file.path(tempdir(), "forme-determinisme-2")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  r1 <- ecrire_forme_commune(cellules, desc_complet(desc_simple("densite")),
                             ordre_mini, types_mini, rep1)
  octets1 <- readBin(r1$chemin, "raw", file.info(r1$chemin)$size)
  r1bis <- ecrire_forme_commune(cellules, desc_complet(desc_simple("densite")),
                                ordre_mini, types_mini, rep1)
  expect_identical(r1bis$hash, r1$hash)
  expect_identical(readBin(r1$chemin, "raw", file.info(r1$chemin)$size), octets1)
  expect_identical(length(list.files(dirname(r1$chemin), pattern = "\\.parquet$")), 1L)
  melange <- cellules[c(3, 1, 5, 2, 4), ]
  r2 <- ecrire_forme_commune(melange, desc_complet(desc_simple("densite")),
                             ordre_mini, types_mini, rep2)
  expect_identical(r2$hash, r1$hash)
  expect_identical(readLines(file.path(rep1, "densite", "courant.txt"))[[1]], r1$hash)
})

test_that("a changed descriptor gives a new hash (hash covers both files)", {
  rep <- file.path(tempdir(), "forme-hash-descripteur")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  d1 <- desc_simple("densite")
  r1 <- ecrire_forme_commune(cellules, desc_complet(d1), ordre_mini, types_mini, rep)
  d2 <- d1; d2$unit <- "pour mille"
  r2 <- ecrire_forme_commune(cellules, desc_complet(d2), ordre_mini, types_mini, rep)
  expect_false(identical(r2$hash, r1$hash))
  expect_true(file.exists(r1$chemin))
  expect_true(file.exists(r2$chemin))
  expect_identical(readLines(file.path(rep, "densite", "courant.txt"))[[1]], r2$hash)
})

test_that("no staging file survives a refusal on an inconsistent existing file", {
  rep <- file.path(tempdir(), "forme-staging")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  r1 <- ecrire_forme_commune(cellules, desc_complet(desc_simple("densite")),
                             ordre_mini, types_mini, rep)
  writeBin(charToRaw("corrompu"), r1$chemin)
  expect_error(ecrire_forme_commune(cellules, desc_complet(desc_simple("densite")),
                                    ordre_mini, types_mini, rep),
               "incohérent")
  restants <- list.files(dirname(r1$chemin), all.files = TRUE)
  expect_identical(sort(setdiff(restants, c(".", ".."))),
                   sort(c(basename(r1$chemin), basename(r1$descripteur_chemin),
                          "courant.txt")))
})

complet_si_absent <- function(d) {
  if (!is.null(d$sources)) return(d)
  c(d, list(sources = v_dpe, source_sets = list(1L)))
}
refus_attendu <- function(cellules, desc, motif) {
  expect_error(
    ecrire_forme_commune(cellules, complet_si_absent(desc), ordre_mini, types_mini,
                         file.path(tempdir(), "forme-refus")),
    motif
  )
}

test_that("descriptor refusals: shape, axes, blocks", {
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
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

test_that("derivation round-trips verbatim and is served in the descriptor JSON (#1407)", {
  rep <- file.path(tempdir(), "forme-derivation-rt")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  derivation <- list(
    commune = list(mode = "source"),
    epci = list(mode = "weighted_mean", weight = "population"),
    departement = list(mode = "repool", grain = "dvf_transactions"),
    region = list(mode = "sum"))
  res <- ecrire_forme_commune(cellules,
                              desc_complet(desc_simple(derivation = derivation)),
                              ordre_mini, types_mini, repertoire = rep)
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_cibles = types_mini)
  expect_identical(lu$descripteur$derivation, derivation)
  desc_json <- jsonlite::fromJSON(res$descripteur_chemin, simplifyVector = FALSE)
  expect_identical(desc_json$derivation$epci$mode, "weighted_mean")
  expect_identical(desc_json$derivation$epci$weight, "population")
  expect_identical(desc_json$derivation$departement$grain, "dvf_transactions")
  expect_null(desc_json$derivation$commune$weight)
  expect_null(desc_json$derivation$region$grain)
})

test_that("derivation completeness: a filled level without declaration is refused (#1407)", {
  rep <- file.path(tempdir(), "forme-derivation-completude")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  # epci rempli mais non déclaré : refus nommant le niveau — aucun défaut.
  d <- desc_simple(derivation = derivation_complete_mini[c("commune", "departement", "region")])
  expect_error(ecrire_forme_commune(cellules, desc_complet(d), ordre_mini, types_mini, repertoire = rep),
               "epci")
  # Un jeu qui ne remplit que le niveau commune ne déclare que lui — la
  # complétude se juge contre le jeu réel, jamais devinée depuis les codes.
  d_communes <- desc_simple(derivation = list(commune = list(mode = "source")))
  res <- ecrire_forme_commune(cellules, desc_complet(d_communes), ordre_mini, rep("commune", 5), repertoire = rep)
  expect_identical(res$elements, 5L)
  # Niveau déclaré hors du jeu : refus symétrique.
  d2 <- desc_simple(derivation = c(derivation_complete_mini,
                                  list(aav = list(mode = "sum"))))
  expect_error(ecrire_forme_commune(cellules, desc_complet(d2), ordre_mini, types_mini, repertoire = rep),
               "hors du jeu")
  # Types incohérents avec l'ordre : refus.
  expect_error(ecrire_forme_commune(cellules, desc_complet(), ordre_mini, types_mini[-1], repertoire = rep),
               "types_cibles")
})

test_that("loi A (#1399) : un niveau zonage non rempli n'exige aucune déclaration", {
  rep <- file.path(tempdir(), "forme-loi-a")
  # Jeu étendu : la cible bv 22001 partage son code nu avec la commune.
  ordre_bv <- c(ordre_mini, "22001")
  types_bv <- c(types_mini, "bv")
  cellules_na <- avec_jeu(tibble::tibble(
    cible = ordre_bv, type = types_bv,
    valeur = c(1, 2, 3, NA_real_, 5, NA_real_),
    statut = c("measured", "measured", "measured", "suppressed",
               "measured", "not_available")))
  # bv entièrement not_available et non déclaré : ACCEPTÉ (aucun fait).
  res <- ecrire_forme_commune(cellules_na, desc_complet(), ordre_bv,
                              types_bv, repertoire = rep)
  expect_identical(res$elements, 6L)
  # bv déclaré mais vide : ACCEPTÉ aussi (la règle existe, donnée absente).
  d_bv <- desc_simple(derivation = c(derivation_complete_mini,
                                     list(bv = list(mode = "sum"))))
  expect_no_error(ecrire_forme_commune(cellules_na, desc_complet(d_bv),
                                       ordre_bv, types_bv, repertoire = rep))
  # bv rempli (un fait) sans déclaration : REFUSÉ, nommant le niveau.
  cellules_fait <- cellules_na
  cellules_fait$valeur[6] <- 9
  cellules_fait$statut[6] <- "measured"
  expect_error(ecrire_forme_commune(cellules_fait, desc_complet(),
                                    ordre_bv, types_bv, repertoire = rep),
               "bv")
  # Le même fait déclaré passe.
  expect_no_error(ecrire_forme_commune(cellules_fait, desc_complet(d_bv),
                                       ordre_bv, types_bv, repertoire = rep))
  # Couple (type, cible) en doublon dans l'ordre : refus — le code nu
  # répété sous un AUTRE type (ci-dessus) est lui accepté.
  cellules_doublon <- cellules_na
  cellules_doublon$type[6] <- "commune"
  expect_error(ecrire_forme_commune(
    cellules_doublon, desc_complet(), ordre_bv,
    c(types_mini, "commune"), repertoire = rep),
    "doublon")
})

test_that("pivot long (#1399) : la colonne type désambiguïse les codes répétés", {
  rep <- file.path(tempdir(), "forme-pivot-type")
  ordre_bv <- c(ordre_mini, "22001")
  types_bv <- c(types_mini, "bv")
  cellules <- avec_jeu(tibble::tibble(
    cible = ordre_bv, type = types_bv,
    valeur = c(1, 2, 3, 4, 5, 6),
    statut = rep("measured", 6)))
  d_bv <- desc_simple(derivation = c(derivation_complete_mini,
                                     list(bv = list(mode = "sum"))))
  res <- ecrire_forme_commune(cellules, desc_complet(d_bv), ordre_bv,
                              types_bv, repertoire = rep)
  lu <- lire_forme_commune(res$chemin, ordre_bv, types_bv)
  expect_identical(as.vector(lu$valeurs), c(1, 2, 3, 4, 5, 6))
  # Sans colonne type, le même ordre répété rend la cible ambiguë : refus.
  expect_error(ecrire_forme_commune(cellules[, names(cellules) != "type"],
                                    desc_complet(d_bv), ordre_bv, types_bv,
                                    repertoire = rep),
               "colonne « type » requise")
  # Le dépliage long porte le type de chaque cible.
  lg <- forme_longue(lu)
  expect_identical(lg$type, types_bv)
  expect_identical(lg$cible, ordre_bv)
})

test_that("derivation vocabulary is closed: invented mode, missing weight/grain, forbidden extras (#1407)", {
  rep <- file.path(tempdir(), "forme-derivation-vocabulaire")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  avec_mode <- function(entree) {
    d <- derivation_complete_mini; d$epci <- entree; desc_simple(derivation = d)
  }
  # Terme inventé : refus.
  expect_error(ecrire_forme_commune(cellules, desc_complet(avec_mode(list(mode = "magic"))),
                                    ordre_mini, types_mini, rep), "mode")
  # weighted_mean sans poids déclaré : refus ; repool sans grain : refus.
  expect_error(ecrire_forme_commune(cellules, desc_complet(avec_mode(list(mode = "weighted_mean"))),
                                    ordre_mini, types_mini, rep), "weight")
  expect_error(ecrire_forme_commune(cellules, desc_complet(avec_mode(list(mode = "repool"))),
                                    ordre_mini, types_mini, rep), "grain")
  # Poids sur un sum, grain sur une source : refus (déclaration mensongère).
  expect_error(ecrire_forme_commune(cellules, desc_complet(avec_mode(list(mode = "sum", weight = "population"))),
                                    ordre_mini, types_mini, rep), "weight")
  expect_error(ecrire_forme_commune(cellules, desc_complet(avec_mode(list(mode = "source", grain = "dvf_transactions"))),
                                    ordre_mini, types_mini, rep), "grain")
  # Champ inconnu dans l'entrée : refus.
  expect_error(ecrire_forme_commune(cellules, desc_complet(avec_mode(list(mode = "sum", commentaire = "x"))),
                                    ordre_mini, types_mini, rep), "inconnu")
  # Niveau sans nom / en double : refus.
  d_sans_nom <- derivation_complete_mini; d_sans_nom$epci <- NULL
  d_sans_nom[[length(d_sans_nom) + 1L]] <- list(mode = "sum")
  expect_error(ecrire_forme_commune(cellules, desc_complet(desc_simple(derivation = d_sans_nom)),
                                    ordre_mini, types_mini, rep), "nommer")
  # Derivation absente du descripteur : refus (champ requis, aucun défaut).
  d_absente <- desc_simple(); d_absente$derivation <- NULL
  expect_error(ecrire_forme_commune(cellules, desc_complet(d_absente), ordre_mini, types_mini, rep),
               "derivation")
})

test_that("combinaison round-trips verbatim: single term and per-key map normalised to its axis (#1500)", {
  rep <- file.path(tempdir(), "forme-combinaison-rt")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  res <- ecrire_forme_commune(
    cellules, desc_complet(desc_simple(combinaison = "moyenne_des_valeurs")),
    ordre_mini, types_mini, rep)
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_mini)
  expect_identical(lu$descripteur$combinaison, "moyenne_des_valeurs")
  desc_json <- jsonlite::fromJSON(res$descripteur_chemin, simplifyVector = FALSE)
  expect_identical(desc_json$combinaison, "moyenne_des_valeurs")

  # Carte par clé d'un axe déclaré : normalisée dans l'ordre des clés de
  # l'axe, même si le JSON stocké en base ne préserve pas l'ordre des clés.
  rep_map <- file.path(tempdir(), "forme-combinaison-carte")
  axes <- list(list(name = "statistique", keys = c("min", "max", "decile1")))
  comb <- list(decile1 = "moyenne_des_valeurs", min = "minimum",
               max = "maximum")
  cellules_map <- avec_jeu(tibble::tibble(
    cible = rep(ordre_mini, 3),
    statistique = rep(c("min", "max", "decile1"), each = 5),
    valeur = as.numeric(1:15),
    statut = rep("measured", 15)))
  res_map <- ecrire_forme_commune(
    cellules_map,
    desc_complet(desc_simple("dist_test", axes = axes, combinaison = comb)),
    ordre_mini, types_mini, rep_map)
  lu_map <- lire_forme_commune(res_map$chemin, ordre_mini, types_mini)
  attendu <- list(min = "minimum", max = "maximum",
                  decile1 = "moyenne_des_valeurs")
  expect_identical(lu_map$descripteur$combinaison, attendu)
  desc_map_json <- jsonlite::fromJSON(res_map$descripteur_chemin,
                                      simplifyVector = FALSE)
  expect_identical(desc_map_json$combinaison, attendu)
})

test_that("combinaison refusals: missing, on composable, unknown term, incomplete or ambiguous map (#1500)", {
  rep <- file.path(tempdir(), "forme-combinaison-refus")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  cellules_comp <- avec_jeu(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(1, 1, 1, 1, 1),
    denominateur = c(2, 2, 2, 2, 2),
    statut = rep("measured", 5)))

  # Non composable sans combinaison : refus (champ requis, aucun défaut).
  expect_error(ecrire_forme_commune(
    cellules, desc_complet(desc_simple(combinaison = NULL)),
    ordre_mini, types_mini, rep), "combinaison")

  # Composable avec combinaison : refus (elle se lit par la Moyenne poolée).
  expect_error(ecrire_forme_commune(
    cellules_comp,
    desc_complet(desc_simple("part_passoires", composable = TRUE,
                             combinaison = "somme")),
    ordre_mini, types_mini, rep), "interdit pour une ressource composable")

  # Terme hors du vocabulaire fermé : refus.
  expect_error(ecrire_forme_commune(
    cellules, desc_complet(desc_simple(combinaison = "agregation")),
    ordre_mini, types_mini, rep), "terme de Combinaison inconnu")

  axes <- list(list(name = "statistique", keys = c("min", "max", "decile1")))
  desc_map <- function(comb, axes_utilises = axes) {
    desc_complet(desc_simple("dist_test", axes = axes_utilises,
                             combinaison = comb))
  }
  # Carte incomplète (clé de l'axe manquante) : refus.
  expect_error(ecrire_forme_commune(
    cellules, desc_map(list(min = "minimum", max = "maximum")),
    ordre_mini, types_mini, rep), "couvrir exactement")
  # Carte avec une clé hors de l'axe : refus.
  expect_error(ecrire_forme_commune(
    cellules, desc_map(list(min = "minimum", max = "maximum",
                            decile1 = "moyenne_des_valeurs", autre = "somme")),
    ordre_mini, types_mini, rep), "couvrir exactement")
  # Terme inconnu dans une carte : refus.
  expect_error(ecrire_forme_commune(
    cellules, desc_map(list(min = "plus_petit", max = "maximum",
                            decile1 = "moyenne_des_valeurs")),
    ordre_mini, types_mini, rep), "terme de Combinaison inconnu")
  # Carte couvrant les clés de deux axes déclarés : ambigu, refus.
  axes_ambigus <- list(
    list(name = "axe_a", keys = c("min", "max")),
    list(name = "axe_b", keys = c("min", "max")))
  expect_error(ecrire_forme_commune(
    cellules, desc_map(list(min = "minimum", max = "maximum"), axes_ambigus),
    ordre_mini, types_mini, rep), "plusieurs axes")
})

test_that("a composable descriptor emits no combinaison key and a tampered value descriptor without it is refused (#1500)", {
  rep <- file.path(tempdir(), "forme-combinaison-composable")
  cellules_comp <- avec_jeu(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(1, 1, 1, 1, 1),
    denominateur = c(2, 2, 2, 2, 2),
    statut = rep("measured", 5)))
  res <- ecrire_forme_commune(
    cellules_comp,
    desc_complet(desc_simple("part_passoires", composable = TRUE)),
    ordre_mini, types_mini, rep)
  desc_json <- jsonlite::fromJSON(res$descripteur_chemin, simplifyVector = FALSE)
  expect_false("combinaison" %in% names(desc_json))
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_mini)
  expect_null(lu$descripteur$combinaison)

  # Lecteur : un descripteur de valeur dont la combinaison a disparu est refusé.
  rep_val <- file.path(tempdir(), "forme-combinaison-lecteur")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  res_val <- ecrire_forme_commune(
    cellules, desc_complet(desc_simple(combinaison = "somme")),
    ordre_mini, types_mini, rep_val)
  desc_val <- jsonlite::fromJSON(res_val$descripteur_chemin,
                                 simplifyVector = FALSE)
  desc_val$combinaison <- NULL
  writeLines(jsonlite::toJSON(desc_val, auto_unbox = TRUE, na = "null",
                              pretty = TRUE),
             res_val$descripteur_chemin)
  expect_error(lire_forme_commune(res_val$chemin, ordre_mini, types_mini),
               "combinaison")
})

test_that("types_cibles is required at every entry point: omitting it fails loudly (#1407 fix)", {
  rep <- file.path(tempdir(), "forme-types-requis")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  # Aucun défaut : un appelant qui omet le contexte obtient un refus
  # bruyant (argument manquant), jamais un passage silencieux.
  expect_error(ecrire_forme_commune(cellules, desc_complet(), ordre_mini, rep),
               "types_cibles")
  res <- ecrire_forme_commune(cellules, desc_complet(), ordre_mini, types_mini, rep)
  expect_error(lire_forme_commune(res$chemin, ordre_mini), "types_cibles")
  expect_error(valider_forme_commune(res$forme, res$forme$descripteur,
                                     ordre_mini),
               "types_cibles")
})

test_that("long cell refusals: targets, grid, statuses, numerics, jeu/sources", {
  base <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  desc <- desc_simple()
  c1 <- base; c1$cible[1] <- "99999"; refus_attendu(c1, desc, "hors de l'ordre")
  c1 <- base[-1, ]; refus_attendu(c1, desc, "grille")
  c1 <- rbind(base, base[1, ]); refus_attendu(c1, desc, "doublon")
  c1 <- base; c1$statut[2] <- "mesure"; refus_attendu(c1, desc, "Statut")
  c1 <- base; c1$statut[2] <- NA_character_; refus_attendu(c1, desc, "Statut")
  c1 <- base; c1$valeur[1] <- NA_real_; refus_attendu(c1, desc, "measured")
  c1 <- base; c1$valeur[1] <- Inf; refus_attendu(c1, desc, "measured")
  c1 <- base; c1$statut[1] <- "suppressed"; refus_attendu(c1, desc, "non mesuré")
  c1 <- base; c1$jeu <- NULL; refus_attendu(c1, desc, "manquante")
  c1 <- base; c1$jeu <- NA_integer_; refus_attendu(c1, desc, "jeu")
  c1 <- base; c1$jeu <- 99L; refus_attendu(c1, desc, "jeu")
  c1 <- base; c1$colonne_inconnue <- 1; refus_attendu(c1, desc, "inconnue")
  # provenance déclarée : absente, version en double, jeu vide, index hors sources
  expect_error(ecrire_forme_commune(base, desc_simple(), ordre_mini, types_mini,
                                    file.path(tempdir(), "forme-refus-sans-src")),
               "sources")
  d2 <- desc_complet(sources = rbind(v_dpe, v_dpe))
  refus_attendu(base, d2, "double")
  d3 <- desc_complet(source_sets = list(integer(0)))
  refus_attendu(base, d3, "non vide")
  d4 <- desc_complet(source_sets = list(99L))
  refus_attendu(base, d4, "hors du dictionnaire")
  # XOR des colonnes numériques (long)
  c1 <- base; c1$numerateur <- 1; refus_attendu(c1, desc_simple(composable = TRUE), "manquante|numerateur")
  c2 <- avec_jeu(tibble::tibble(
    cible = ordre_mini, numerateur = rep(1, 5), denominateur = rep(2, 5),
    statut = rep("measured", 5)))
  refus_attendu(c2, desc, "inconnue")
  comp <- avec_jeu(tibble::tibble(
    cible = ordre_mini, numerateur = rep(1, 5), denominateur = c(2, 0, 2, 2, 2),
    statut = rep("measured", 5)))
  refus_attendu(comp, desc_simple("part_passoires", composable = TRUE), "dénominateur")
  # combinaison hors des blocs valides (AEDAR miniature)
  axes <- list(list(name = "typequ", keys = c("A104", "ensemble")),
               list(name = "measure", keys = c("m1", "s1")))
  blocs <- list(list(typequ = "A104", measure = "m1"),
                list(typequ = "ensemble", measure = "s1"))
  hors <- avec_jeu(tibble::tibble(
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
  base <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  c1 <- base; c1$valeur[1] <- NaN; refus_attendu(c1, desc, "NaN")
  c1 <- base; c1$statut[1] <- "suppressed"; c1$valeur[1] <- NaN
  refus_attendu(c1, desc, "NaN")
  desc_c <- desc_simple("part_passoires", composable = TRUE)
  comp <- avec_jeu(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(1e308, 1, 1, 1, 1),
    denominateur = c(1e-308, 2, 2, 2, 2),
    statut = rep("measured", 5)))
  refus_attendu(comp, desc_c, "ratio")
  comp2 <- avec_jeu(tibble::tibble(
    cible = ordre_mini,
    numerateur = c(NaN, 1, 1, 1, 1),
    denominateur = c(2, 2, NA_real_, 2, 2),
    statut = c("measured", "measured", "suppressed", "measured", "measured")))
  refus_attendu(comp2, desc_c, "NaN")
})

test_that("aligned refusals: duplicate/missing combination, words, numerics", {
  rep <- file.path(tempdir(), "forme-align-refus")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  r1 <- ecrire_forme_commune(cellules, desc_complet(), ordre_mini, types_mini, rep)
  lu <- lire_forme_commune(r1$chemin, ordre_mini, types_mini)
  ecrire_refus <- function(modifier, motif) {
    f <- modifier(lu)
    expect_error(ecrire_forme_commune(f, types_cibles = types_mini, repertoire = file.path(
      tempdir(), "forme-align-refus-w")), motif)
  }
  # doublon : deux lignes de combinaisonidentiques (sans axe, grille = 1 ligne)
  ecrire_refus(function(f) {
    f$valeurs <- rbind(f$valeurs, f$valeurs)
    f$statuts <- rbind(f$statuts, f$statuts)
    f$source_set_indexes <- rbind(f$source_set_indexes, f$source_set_indexes)
    f
  }, "lignes incohérentes|grille")
  # mot invalide, mesuré sans valeur, non-mesuré avec valeur, NaN
  ecrire_refus(function(f) { f$statuts[1, 1] <- "bogus"; f }, "Statut")
  ecrire_refus(function(f) { f$valeurs[1, 1] <- NA_real_; f }, "measured")
  ecrire_refus(function(f) {
    f$statuts[1, 1] <- "suppressed"; f
  }, "non mesuré")
  ecrire_refus(function(f) { f$valeurs[1, 1] <- NaN; f }, "NaN")
  # index de jeu hors descripteur
  ecrire_refus(function(f) { f$source_set_indexes[1, 1] <- 99L; f }, "jeux")
})

test_that("named source sets: jeu as character names (long input)", {
  rep <- file.path(tempdir(), "forme-jeux-nommes")
  cellules <- avec_jeu(long_simple(c(1, 2, 3, 4, 5), rep("measured", 5)),
                       jeu = c("a", "b", "a", "b", "a"))
  cellules$jeu <- c("a", "b", "a", "b", "a")
  d <- desc_complet(sources = sources_2,
                    source_sets = list(a = 1L, b = c(1L, 2L)))
  res <- ecrire_forme_commune(cellules, d, ordre_mini, types_mini, rep)
  lu <- lire_forme_commune(res$chemin, ordre_mini, types_mini)
  expect_identical(as.vector(lu$source_set_indexes), c(1L, 2L, 1L, 2L, 1L))
  expect_identical(lu$descripteur$source_sets, list(1L, c(1L, 2L)))
})

test_that("reader refusals on tampered files and wrong target order", {
  rep <- file.path(tempdir(), "forme-tampered")
  cellules <- long_simple(c(1, 2, 3, 4, 5), rep("measured", 5))
  res <- ecrire_forme_commune(cellules, desc_complet(), ordre_mini, types_mini, rep)
  expect_error(lire_forme_commune(res$chemin, ordre_mini[-1], types_mini[-1]), "alignées")
  expect_error(lire_forme_commune(file.path(rep, "absent.parquet"), ordre_mini, types_mini), "introuvable")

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
  expect_error(lire_forme_commune(p, ordre_mini, types_mini), "en trop")
  p <- copie_tampered("tamper-longueur", function(b) {
    b$values[[1]] <- b$values[[1]][-1]; b })
  expect_error(lire_forme_commune(p, ordre_mini, types_mini), "alignées")
  p <- copie_tampered("tamper-index", function(b) {
    b$source_set_indexes[[1]][1] <- 99L; b })
  expect_error(lire_forme_commune(p, ordre_mini, types_mini), "jeux")
  p <- copie_tampered("tamper-statut", function(b) {
    b$statuses[[1]][1] <- "bogus"; b })
  expect_error(lire_forme_commune(p, ordre_mini, types_mini), "Statut")
  p <- copie_tampered("tamper-descripteur", modifier_desc = function(d) {
    d$unit <- NULL; d })
  expect_error(lire_forme_commune(p, ordre_mini, types_mini), "incomplet")
})

# --- Garde « le SQL n'énumère ni types ni Ensembles » (#1399 PR2, revue S1) --
# Normalisation préalable : commentaires -- retirés, blancs collapsés,
# minuscules — un CHECK multi-lignes (style des CHECK de `cell`), un
# ALTER ... ADD CHECK ou un INSERT en milieu de ligne ne peuvent pas
# échapper au motif. Verdict : un CHECK (inline ou ALTER) mentionnant
# territory_type ou la colonne slug set_id (mot entier : source_set_ids
# ne compte pas), ou un INSERT semant territory/target_set n'importe où.
sql_v2_normalise <- function(sql) {
  sans_commentaires <- gsub("--[^\n]*", "", sql, perl = TRUE)
  tolower(gsub("\\s+", " ", sans_commentaires, perl = TRUE))
}

sql_v2_check_interdit <- function(sql_normalise) {
  positions <- gregexpr("\\bcheck\\b", sql_normalise, perl = TRUE)[[1]]
  if (length(positions) == 1L && positions[[1]] == -1L) return(FALSE)
  caracteres <- strsplit(sql_normalise, "", fixed = TRUE)[[1]]
  for (pos in positions) {
    suite <- caracteres[seq.int(pos, length(caracteres))]
    ouvrante_rel <- match("(", suite)
    if (is.na(ouvrante_rel)) next
    debut <- pos + ouvrante_rel - 1L
    profondeur <- 0L
    fin <- length(caracteres)
    for (i in seq.int(debut, length(caracteres))) {
      if (caracteres[[i]] == "(") profondeur <- profondeur + 1L
      if (caracteres[[i]] == ")") {
        profondeur <- profondeur - 1L
        if (profondeur == 0L) { fin <- i; break }
      }
    }
    expression <- substr(sql_normalise, debut, fin)
    if (grepl("territory_type|\\bset_id\\b", expression, perl = TRUE)) {
      return(TRUE)
    }
  }
  FALSE
}

sql_v2_interdit_liste <- function(sql) {
  norm <- sql_v2_normalise(sql)
  grepl("\\binsert into (territory|target_set)\\b", norm, perl = TRUE) ||
    sql_v2_check_interdit(norm)
}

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
  expect_true(grepl("values IS NOT NULL AND numerators IS NULL AND denominators IS NULL", sql, fixed = TRUE))
  expect_true(grepl("values IS NULL AND numerators IS NOT NULL AND denominators IS NOT NULL", sql, fixed = TRUE))
  bloc <- regmatches(sql, regexpr("(?s)INSERT INTO cellule_status.*?;",
                                  sql, perl = TRUE))
  paires <- regmatches(bloc, gregexpr("\\([0-9]+,\\s*'[a-z_]+'\\)", bloc))[[1]]
  codes <- as.integer(sub("\\(([0-9]+),.*", "\\1", paires))
  mots <- sub("\\([0-9]+,\\s*'([a-z_]+)'\\)", "\\1", paires)
  expect_identical(codes, 1:5)
  expect_identical(mots, STATUTS_DE_CELLULE)
})

test_that("v2-schema.sql territory carries reference_v2_colonnes() (#1397 PR2)", {
  chemin <- system.file("extdata", "v2-schema.sql", package = "lusk")
  if (!nzchar(chemin)) chemin <- file.path("inst", "extdata", "v2-schema.sql")
  sql <- paste(readLines(chemin, warn = FALSE), collapse = "\n")
  bloc <- regmatches(sql, regexpr("(?s)CREATE TABLE territory \\(.*?\\);",
                                  sql, perl = TRUE))
  expect_length(bloc, 1L)
  # EXACTEMENT les colonnes de la référence, dans l'ordre (forme-commune.md :
  # « Ce sont exactement les colonnes de la table `territory` ») : ni colonne
  # en trop ni manquante dans le DDL. Analyse : le corps de la table, la
  # contrainte UNIQUE retirée (sa virgule interne fausserait le découpage),
  # puis une entrée par colonne — premier mot = nom, reste = définition.
  corps <- sub("(?s).*CREATE TABLE territory \\(", "",
               sub("\\);\\s*$", "", bloc), perl = TRUE)
  corps <- sub("UNIQUE\\s*\\([^)]*\\)", "", corps, perl = TRUE)
  entrees <- trimws(strsplit(corps, ",", fixed = TRUE)[[1]])
  entrees <- entrees[nzchar(entrees)]
  noms_ddl <- sub("\\s+.*$", "", entrees)
  expect_identical(noms_ddl, reference_v2_colonnes())
  # Types : position entière (PK), le reste en text — et les sept
  # appartenances sont NULLABLE (aucun NOT NULL), sans CHECK nulle part
  # dans le bloc : le validateur R est le seul propriétaire du contrat,
  # comme densité/littoral.
  expect_true(grepl("^reference_position\\s+int\\b", entrees[[1]],
                    perl = TRUE))
  for (entree in entrees[-1]) {
    expect_true(grepl("\\s+text(\\s|$)", entree, perl = TRUE),
                info = entree)
  }
  for (colonne in COLONNES_APPARTENANCES) {
    definition <- entrees[noms_ddl == colonne]
    expect_length(definition, 1L)
    expect_false(grepl("\\bNOT\\s+NULL\\b", definition, perl = TRUE),
                 info = colonne)
  }
  expect_false(grepl("\\bCHECK\\b", bloc))
  # La tranche appartenances vient de l'unique déclaration (#1397).
  expect_identical(reference_v2_colonnes()[-(1:8)], COLONNES_APPARTENANCES)
  # #1399 PR2 : le SQL n'énumère ni les types ni les Ensembles — la liste
  # fermée vit dans REFERENCE_V2_TYPES / REFERENCE_V2_SETS_REQUIS (R), le
  # schéma porte le couple UNIQUE et des colonnes libres. Une liste SQL
  # serait une seconde copie à garder égale ; ce contrôle la refuse.
  expect_true(grepl("UNIQUE (territory_type, territory_id)", sql,
                    fixed = TRUE))
  # Garde durcie (revue S1) : texte normalisé (commentaires retirés,
  # blancs collapsés, minuscules), tout CHECK — inline ou ALTER — sur le
  # type ou le slug, et tout INSERT de territoires/Ensembles, refusés.
  expect_false(sql_v2_interdit_liste(sql))
})

test_that("la garde SQL types/Ensembles attrape ses contournements (revue S1)", {
  # CHECK multi-lignes (le style des CHECK de `cell`) :
  expect_true(sql_v2_interdit_liste(paste0(
    "CREATE TABLE territory (territory_type text,\n",
    "  CHECK (territory_type IN ('aav', 'uu')));")))
  # ALTER ... ADD CHECK en minuscules :
  expect_true(sql_v2_interdit_liste(
    "alter table target_set add constraint x check (set_id <> '');"))
  # INSERT en milieu de ligne, minuscules ou non :
  expect_true(sql_v2_interdit_liste(
    "select 1; insert into territory values (0, 'aav');"))
  expect_true(sql_v2_interdit_liste(
    "INSERT INTO target_set (target_set_id, set_id) VALUES (1, 'aav');"))
  # Contrôles négatifs : source_set_ids n'est pas la colonne slug, et un
  # commentaire nommant le motif ne compte pas (retiré à la normalisation).
  expect_false(sql_v2_interdit_liste(paste0(
    "CREATE TABLE cell (source_set_ids smallint[],\n",
    "  CHECK (cardinality(source_set_ids) >= 1));")))
  expect_false(sql_v2_interdit_liste(paste0(
    "-- CHECK (territory_type IN ('aav')) interdit ici\n",
    "CREATE TABLE t (a text);")))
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
