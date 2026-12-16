# Slow tier (#1356 PR2): the aligned Forme commune path must scale without
# per-cell R work. Builds a synthetic aligned resource of 7,336 rows x 1,268
# targets = 9,302,048 cells (1/10 of AEDAR: 73,360 x 1,268), in two blocks
# (real TYPEQU x measures, plus an `ensemble` x summary block), writes it,
# reads it back, validates — and, only with LUSK_V2_TEST_DB=1 on the local
# lusk_it_v2, publishes it and reads it back from the database.
# Wall times are printed ([slow-v2] lines) for the receipt. Measured on the
# owner's PC (official run): write 8.0s, file read+validate 6.3s, publish
# 42.1s, DB read-back 16.8s at this 1/10 scale (quieter iteration: 4.3 / 3.1 /
# 33 / 7.9s). Ceilings below are ~2.5x the official run: 20 / 20 / 110 / 45s.
# They allow a full-AEDAR extrapolation (x10) of <= 200s / 200s / ~18min /
# 450s; measured values extrapolate to ~80s / 63s / ~7min / ~2.8min —
# minutes, not hours.
# Subject files: pipeline/R/forme_commune.R, pipeline/R/publication_v2.R, pipeline/tests/testthat/helper-reference-v2.R
# Run from pipeline/:
#   Rscript scripts/run-slow-tests.R --for pipeline/R/forme_commune.R pipeline/R/publication_v2.R

test_that("aligned forme at 1/10 AEDAR scale: write, read, publish, read back", {
  ncombo <- 7336L
  nb <- 1268L
  ncells <- ncombo * nb
  ordre <- sprintf("t%04d", seq_len(nb))
  typequs <- sprintf("T%02d", 1:23)
  mesures <- sprintf("m%03d", 1:304)
  synthese <- sprintf("s%03d", 1:344)
  combos <- data.frame(
    typequ = c(rep(typequs, each = length(mesures)), rep("ensemble", length(synthese))),
    measure = c(rep(mesures, times = length(typequs)), synthese),
    stringsAsFactors = FALSE)
  expect_identical(nrow(combos), ncombo)
  valeurs <- matrix(rep(c(0, 1, 2.5, 7), length.out = ncells),
                    nrow = ncombo, ncol = nb)
  statuts <- matrix(rep("measured", ncells), nrow = ncombo, ncol = nb)
  # ~0,1 % de cellules supprimées, motifs vectoriels (jamais par cellule)
  idx_supp <- seq.int(1L, ncells, by = 997L)
  valeurs[idx_supp] <- NA_real_
  statuts[idx_supp] <- "suppressed"
  indexes <- matrix(1L, nrow = ncombo, ncol = nb)
  indexes[seq.int(1L, ncells, by = 89L)] <- 2L
  sources <- data.frame(
    source_id = c("aedar_bretagne", "serie_historique"),
    vintage_id = c("2026-v1", "2023/2023-01-01"),
    observation_date = as.Date(c(NA, "2023-01-01")),
    publication_date = as.Date(c("2026-09-30", "2026-06-30")),
    license = c("ODbL", NA_character_),
    attribution = c("Fixture", "Fixture"),
    url = c("https://example.test/source", "https://example.test/source"),
    stringsAsFactors = FALSE)
  descripteur <- list(
    resource_id = "aedar_dixieme", unit = "count", composable = FALSE,
    axes = list(list(name = "typequ", keys = c(typequs, "ensemble")),
                list(name = "measure", keys = c(mesures, synthese))),
    valid_combinations = list(
      list(typequ = typequs, measure = mesures),
      list(typequ = "ensemble", measure = synthese)),
    target_set = "tous_territoires", reference_version = "slow-v1",
    # Dérivation (#1407) : les 1 268 cibles synthétiques sont toutes des
    # communes (cf. territory_type plus bas) — repool depuis les lignes
    # d'adresses au seul niveau rempli.
    derivation = list(commune = list(mode = "repool", grain = "address_rows")),
    # Combinaison (#1500) : ressource valeur, requise.
    combinaison = "somme")
  forme <- list(
    descripteur = c(descripteur,
                    list(sources = sources, source_sets = list(1L, c(1L, 2L)))),
    combos = combos, valeurs = valeurs, statuts = statuts,
    source_set_indexes = indexes, ordre_cibles = ordre)

  chronometre <- function(libelle, expr) {
    t0 <- proc.time()[["elapsed"]]
    valeur <- expr
    duree <- proc.time()[["elapsed"]] - t0
    cat(sprintf("[slow-v2] %s : %.2fs\n", libelle, duree))
    list(valeur = valeur, duree = duree)
  }

  repertoire <- file.path(tempdir(), "forme-volume")
  types_cibles <- rep("commune", nb)
  t_ecriture <- chronometre("écriture (aligné direct)",
                     ecrire_forme_commune(forme, types_cibles = types_cibles,
                                          repertoire = repertoire))
  res <- t_ecriture$valeur
  expect_identical(res$lignes, ncombo)
  expect_identical(as.numeric(res$elements), as.numeric(ncells))
  expect_lt(t_ecriture$duree, 20)

  t_lecture <- chronometre("relecture fichier + validation",
                    lire_forme_commune(res$chemin, ordre, types_cibles))
  lu <- t_lecture$valeur
  expect_identical(lu, res$forme)
  expect_lt(t_lecture$duree, 20)

  # --- Base locale opt-in -----------------------------------------------------
  # Garde locale partagée (helper-garde-v2.R, même implémentation que le
  # palier 2) : drapeau, hôte local, base lusk_it_*.
  candidats_helper <- c("tests/testthat/helper-garde-v2.R",
                        "../tests/testthat/helper-garde-v2.R",
                        file.path("pipeline", "tests", "testthat",
                                  "helper-garde-v2.R"))
  helper_garde <- candidats_helper[file.exists(candidats_helper)][1]
  if (is.na(helper_garde)) stop("helper-garde-v2.R introuvable", call. = FALSE)
  source(helper_garde)
  v2_garde_locale()
  candidats_ref <- c("tests/testthat/helper-reference-v2.R",
                     "../tests/testthat/helper-reference-v2.R",
                     file.path("pipeline", "tests", "testthat",
                               "helper-reference-v2.R"))
  helper_ref <- candidats_ref[file.exists(candidats_ref)][1]
  if (is.na(helper_ref)) stop("helper-reference-v2.R introuvable", call. = FALSE)
  source(helper_ref)

  schema <- paste0("v2t_slow",
                   gsub("[^a-z0-9]", "", tolower(basename(tempfile("")))))
  con <- NULL
  admin <- v2_connexion_test("public")
  # Un seul on.exit, évalué en fin de test (succès comme échec) : il ferme
  # les connexions et supprime le schéma (nom toujours cité, jamais en
  # concaténation nue). Le DROP explicite de fin de test reste vérifié.
  on.exit({
    if (!is.null(con)) try(DBI::dbDisconnect(con), silent = TRUE)
    try(DBI::dbExecute(admin, DBI::SQL(paste0(
      "DROP SCHEMA IF EXISTS ",
      DBI::dbQuoteIdentifier(admin, schema), " CASCADE"))), silent = TRUE)
    try(DBI::dbDisconnect(admin), silent = TRUE)
  })
  DBI::dbExecute(admin, DBI::SQL(paste0(
    "CREATE SCHEMA ", DBI::dbQuoteIdentifier(admin, schema))))
  con <- v2_connexion_test(schema)
  installer_schema_v2(con)
  # Format 2 (#1399 revue) : les sept colonnes d'appartenance sont
  # présentes (le chargeur écrit la table territory entière) ; les lignes
  # synthétiques portent NA — ce fixture ne passe pas par le validateur de
  # fichier, il charge la base pour la publication. Les lignes admin et
  # zonage ajoutées après les 1 268 communes ne sont PAS dans
  # `tous_territoires` : le volume mesuré reste 1 268 cibles, inchangé.
  territoire <- data.frame(
    reference_position = seq.int(0L, nb - 1L),
    territory_type = "commune", territory_id = ordre,
    name = paste("Territoire", seq_len(nb)),
    department_id = "22", epci_id = NA_character_,
    density_class_code = NA_character_, littoral_code = NA_character_,
    aav_id = NA_character_, aav_category_code = "30",
    uu_id = NA_character_, uu_category_code = "H",
    bv_id = NA_character_, bv_category_code = NA_character_,
    ze_id = NA_character_,
    stringsAsFactors = FALSE)
  lignes_extra <- data.frame(
    reference_position = nb + seq.int(0L, 8L),
    territory_type = c("epci", "departement", "region", "aav", "aav",
                       "uu", "uu", "bv", "bv"),
    territory_id = c("200000001", "22", "53", "042", "520", "29301",
                     "22351", "22001", "29019"),
    name = paste("Territoire annexe", seq_len(9L)),
    department_id = c("22", "22", rep(NA_character_, 7L)),
    epci_id = NA_character_,
    density_class_code = NA_character_, littoral_code = NA_character_,
    aav_id = NA_character_, aav_category_code = NA_character_,
    uu_id = NA_character_, uu_category_code = NA_character_,
    bv_id = NA_character_, bv_category_code = NA_character_,
    ze_id = NA_character_,
    stringsAsFactors = FALSE)
  territoire <- rbind(territoire, lignes_extra)
  # Les huit jeux, membres en POSITIONS (format 2) ; `tous_territoires`
  # porte les seules 1 268 cibles de la forme volume.
  charger_reference_v2(con, territoire, "slow-v1", list(
    list(set_id = "tous_territoires", membres = seq.int(0L, nb - 1L)),
    list(set_id = "communes", membres = seq.int(0L, nb - 1L)),
    list(set_id = "epci", membres = nb),
    list(set_id = "departements", membres = nb + 1L),
    list(set_id = "region", membres = nb + 2L),
    list(set_id = "aav", membres = nb + 3L:4L),
    list(set_id = "uu", membres = nb + 5L:6L),
    list(set_id = "bv", membres = nb + 7L:8L)))
  # Tables de contenu fixture (couture de test LUSK_CONTENU_V2_DIR, documentée
  # dans contenu_app_v2.R) : la table d'app ne couvre que les 44 ressources
  # réelles, cette ressource de volume est synthétique. On restaure la variable
  # à la fin du test.
  contenu_fixture <- tempfile("contenu-v2-slow-")
  dir.create(contenu_fixture, recursive = TRUE)
  cles_typequ <- c(typequs, "ensemble")
  cles_mesure <- c(mesures, synthese)
  writeLines(jsonlite::toJSON(list(ressources = list(aedar_dixieme = list(
    libelle = "Ressource de volume synthétique",
    axes = list(
      typequ = list(libelle = "Équipement",
                    cles = structure(as.list(rep("Équipement", length(cles_typequ))),
                                     names = cles_typequ)),
      measure = list(libelle = "Mesure",
                     cles = structure(as.list(rep("Mesure", length(cles_mesure))),
                                      names = cles_mesure)))))), auto_unbox = TRUE),
             file.path(contenu_fixture, "libelles-v2.json"))
  writeLines('{"count": 1}', file.path(contenu_fixture, "unites-v2.json"))
  ancien_contenu <- Sys.getenv("LUSK_CONTENU_V2_DIR", unset = NA_character_)
  Sys.setenv(LUSK_CONTENU_V2_DIR = contenu_fixture)
  on.exit({
    if (is.na(ancien_contenu)) Sys.unsetenv("LUSK_CONTENU_V2_DIR")
    else Sys.setenv(LUSK_CONTENU_V2_DIR = ancien_contenu)
  }, add = TRUE)
  t_publish <- chronometre("publish en base (une transaction)",
                      publier_forme_v2(con, res$chemin, hash_attendu = res$hash))
  expect_lt(t_publish$duree, 110)
  t_lu_db <- chronometre("relecture base (forme alignée)",
                       lire_ressource_v2(con, "aedar_dixieme"))
  lu_db <- t_lu_db$valeur
  expect_identical(lu_db$forme, lu)
  expect_identical(lu_db$content_hash, res$hash)
  expect_lt(t_lu_db$duree, 45)

  DBI::dbDisconnect(con)
  con <- NULL
  DBI::dbExecute(admin, DBI::SQL(paste0(
    "DROP SCHEMA ", DBI::dbQuoteIdentifier(admin, schema), " CASCADE")))
  restants <- as.integer(v2_lire(admin, paste0(
    "SELECT count(*)::int n FROM information_schema.schemata ",
    "WHERE schema_name = $1"), list(schema))$n[[1]])
  expect_identical(restants, 0L)
})
