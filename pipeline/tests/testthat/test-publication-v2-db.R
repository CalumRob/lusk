# Publication v2 en base (#1356 PR2) — palier 2 opt-in : PostgreSQL LOCAL
# uniquement (127.0.0.1/localhost, base lusk_it_*), activé par LUSK_V2_TEST_DB=1.
# Chaque test crée un schéma v2t_<aléatoire> dans lusk_it_v2, y installe
# v2-schema.sql via installer_schema_v2(), charge la référence fixture par
# charger_reference_v2() (helper-reference-v2.R), publie des Formes communes
# synthétiques construites en test avec l'écrivain, puis exige l'égalité
# exacte fichier ↔ base au sens de la note §7 — forme alignée identique
# (matrices bit-exactes, motifs NA, statuts, jeux de sources), descripteur
# canoniquement égal, hash de contenu égal.
# Sans le drapeau, le fichier saute instantanément dans la suite par défaut
# (sauf les tests purs sans base en tête de fichier).

# --- Tests purs (aucune base) --------------------------------------------------

test_that("formatage matriciel des tableaux PG : nombres exacts, clés échappées", {
  v <- c(0.010752688172043012, 1/3, 2.5, NA_real_, -0.0, 7)
  m <- matrix(v, nrow = 2, byrow = TRUE)
  relue <- matrice_depuis_litteraux(
    vapply(formater_matrice_float8(m), identity, ""), 3L, "test")
  expect_identical(relue, m)
  expect_true(any(grepl("NULL", formater_matrice_float8(m), fixed = TRUE)))
  expect_identical(formater_matrice_texte(matrix(character(0), nrow = 1, ncol = 0)),
                   "{}")
  expect_identical(
    formater_matrice_texte(matrix(c("A104", "a,b", 'x"y', "a\\b"), nrow = 1)),
    '{"A104","a,b","x\\"y","a\\\\b"}')
  expect_identical(formater_matrice_entier(matrix(c(1L, 2L), nrow = 1)), "{1,2}")
})

test_that("égalité canonique des descripteurs : ordre des clés libre", {
  a <- jsonlite::fromJSON('{"b": 1, "a": [1, 2], "c": null}', simplifyVector = FALSE)
  b <- jsonlite::fromJSON('{"a": [1, 2], "c": null, "b": 1}', simplifyVector = FALSE)
  expect_true(descripteurs_forme_egaux(a, b))
  c <- jsonlite::fromJSON('{"a": [1, 2], "c": null, "b": 2}', simplifyVector = FALSE)
  expect_false(descripteurs_forme_egaux(a, c))
})

test_that("le nom de schéma v2 est validé avant tout SQL", {
  expect_identical(valider_nom_schema_v2("v2t_abc123"), "v2t_abc123")
  expect_identical(valider_nom_schema_v2("public"), "public")
  expect_error(valider_nom_schema_v2("x; DROP TABLE y"), "schéma")
  expect_error(valider_nom_schema_v2("Pas-/espace"), "schéma")
  expect_error(valider_nom_schema_v2(""), "schéma")
})

# --- Palier 2 (base locale opt-in) ---------------------------------------------

# Garde locale + connexion de test : helper-garde-v2.R (une implémentation,
# partagée avec le palier lent volume).

v2t_schemas <- list()

nouveau_schema_v2t <- function() {
  v2_garde_locale()
  schema <- paste0("v2t_", gsub("[^a-z0-9]", "",
                                tolower(basename(tempfile("")))))
  admin <- v2_connexion_test("public")
  on.exit(DBI::dbDisconnect(admin))
  DBI::dbExecute(admin, DBI::SQL(paste0("CREATE SCHEMA ",
                                        DBI::dbQuoteIdentifier(admin, schema))))
  con <- v2_connexion_test(schema)
  installer_schema_v2(con)
  charger_reference_v2(con, v2t_territoire(), "test-v1", v2t_ensembles())
  v2t_schemas <<- c(v2t_schemas, list(list(schema = schema, con = con)))
  list(schema = schema, con = con)
}

supprimer_schema_v2t <- function(s) {
  try(DBI::dbDisconnect(s$con), silent = TRUE)
  admin <- v2_connexion_test("public")
  on.exit(DBI::dbDisconnect(admin))
  DBI::dbExecute(admin, DBI::SQL(paste0(
    "DROP SCHEMA IF EXISTS ",
    DBI::dbQuoteIdentifier(admin, s$schema), " CASCADE")))
  invisible(TRUE)
}

v2t_territoire <- function() {
  data.frame(
    reference_position = 0:5,
    territory_type = c("commune", "commune", "commune", "epci",
                       "departement", "region"),
    territory_id = c("22001", "22002", "29001", "200000001", "22", "53"),
    name = c("Allineuc", "Andel", "Brest", "CC Test", "Côtes-d'Armor", "Bretagne"),
    department_id = c("22", "22", "29", "22", "22", NA_character_),
    epci_id = c("200067460", "200067460", "242900074", NA_character_,
                NA_character_, NA_character_),
    density_class_code = c("7", "5", "1", NA_character_, NA_character_,
                           NA_character_),
    littoral_code = c("NC", "NC", "C", NA_character_, NA_character_,
                      NA_character_),
    stringsAsFactors = FALSE)
}

v2t_tous <- c("22001", "22002", "29001", "200000001", "22", "53")
v2t_communes <- c("22001", "22002", "29001")

v2t_ensembles <- function() {
  list(list(set_id = "tous_territoires", membres = v2t_tous),
       list(set_id = "communes", membres = v2t_communes))
}

v2t_version <- function(source_id, vintage_id, observation_date = NA,
                        publication_date = NA, license = NA_character_,
                        attribution = NA_character_) {
  data.frame(source_id = source_id, vintage_id = vintage_id,
             observation_date = as.Date(observation_date),
             publication_date = as.Date(publication_date),
             license = license, attribution = attribution,
             stringsAsFactors = FALSE)
}

v2t_dpe <- v2t_version("dpe_22", "2026-11", publication_date = "2026-11-17")
v2t_rp <- v2t_version("rp_insee", "2023", observation_date = "2023-01-01")
v2t_sources2 <- rbind(v2t_dpe, v2t_rp)
rownames(v2t_sources2) <- NULL

v2t_avec_jeu <- function(df, jeu = 1L) {
  df$jeu <- if (length(jeu) == 1L) rep(jeu, nrow(df)) else jeu
  df
}

v2t_desc <- function(resource_id = "densite", composable = FALSE,
                     axes = list(), valid_combinations = NULL,
                     target_set = "tous_territoires",
                     reference_version = "test-v1", unit = "%") {
  list(resource_id = resource_id, unit = unit, composable = composable,
       axes = axes, valid_combinations = valid_combinations,
       target_set = target_set, reference_version = reference_version)
}

v2t_desc_complet <- function(base = v2t_desc(), sources = v2t_dpe,
                             source_sets = list(1L)) {
  c(base, list(sources = sources, source_sets = source_sets))
}

v2t_repertoire <- function() {
  file.path(tempdir(), paste0("v2t-formes-", sub("[^a-z0-9]", "",
          tolower(basename(tempfile(""))))))
}

# Égalité §7 : forme alignée du fichier contre forme alignée relue en base —
# identical() sur la forme entière, descripteur canoniquement égal, hash égal.
v2t_verifier <- function(con, res, ordre) {
  attendu <- lire_forme_commune(res$chemin, ordre)
  lu <- lire_ressource_v2(con, res$resource_id)
  expect_identical(lu$forme, attendu)
  desc_fichier <- jsonlite::fromJSON(res$descripteur_chemin,
                                     simplifyVector = FALSE)
  expect_true(descripteurs_forme_egaux(lu$descripteur, desc_fichier))
  expect_identical(lu$content_hash, res$hash)
  expect_identical(lu$reference_version, desc_fichier$reference_version)
  invisible(lu)
}

test_that("valeur simple et composable : aller-retour exact en base", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  plain <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, valeur = c(10.5, 20.25, 30, NA_real_, 40, 1/3),
    statut = c("measured", "measured", "measured", "suppressed",
               "measured", "measured")))
  r1 <- ecrire_forme_commune(plain, v2t_desc_complet(v2t_desc(unit = "hab/km²")),
                             v2t_tous, rep)
  publier_forme_v2(s$con, r1$chemin, hash_attendu = r1$hash)
  v2t_verifier(s$con, r1, v2t_tous)

  comp <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous,
    numerateur = c(12.5, 0, NA_real_, NA_real_, 7, 100),
    denominateur = c(50, 30, NA_real_, NA_real_, 35, 1000),
    statut = c("measured", "measured", "suppressed", "not_available",
               "measured", "measured")))
  r2 <- ecrire_forme_commune(
    comp, v2t_desc_complet(v2t_desc("part_passoires", composable = TRUE)),
    v2t_tous, rep)
  publier_forme_v2(s$con, r2$chemin)
  lu <- v2t_verifier(s$con, r2, v2t_tous)
  mesure <- lu$forme$statuts[1, ] == "measured"
  expect_identical(lu$forme$numerateurs[1, mesure] /
                     lu$forme$denominators[1, mesure],
                   c(0.25, 0, 0.2, 0.1))
})

test_that("axe préfixé en base, jeu de sources combiné, sous-ensemble", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  axes <- list(list(name = "classe_dpe", keys = c("A", "B", "C")))
  dist <- tibble::tibble(
    cible = rep(v2t_tous, 3),
    classe_dpe = rep(c("A", "B", "C"), each = length(v2t_tous)),
    valeur = c(as.numeric(1:17), NA_real_),
    statut = c(rep("measured", 17), "not_available"))
  dist <- v2t_avec_jeu(dist, jeu = c(rep(2L, 17), 1L))
  r <- ecrire_forme_commune(
    dist,
    v2t_desc_complet(v2t_desc("distribution_dpe", axes = axes),
                     sources = v2t_sources2,
                     source_sets = list(c(1L, 2L), 1L)),
    v2t_tous, rep)
  publier_forme_v2(s$con, r$chemin)
  v2t_verifier(s$con, r, v2t_tous)
  coord <- DBI::dbGetQuery(s$con,
    "SELECT coordinate::text AS c FROM cell WHERE resource_id = 'distribution_dpe' ORDER BY c")
  expect_identical(as.character(coord$c),
                   c("{classe_dpe:A}", "{classe_dpe:B}", "{classe_dpe:C}"))
  # le jeu combiné (2 sources) est revenu dans les index du descripteur
  lu_base <- lire_ressource_v2(s$con, "distribution_dpe")
  expect_identical(lu_base$forme$descripteur$source_sets,
                   list(1L, c(1L, 2L)))
  expect_identical(lu_base$forme$source_set_indexes[3, 6], 2L)
  expect_identical(lu_base$forme$descripteur$sources, v2t_sources2)

  sous <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_communes, valeur = c(1.5, 2.5, 3.5),
    statut = rep("measured", 3)))
  r2 <- ecrire_forme_commune(
    sous,
    v2t_desc_complet(v2t_desc("densite_communes", target_set = "communes")),
    v2t_communes, rep)
  publier_forme_v2(s$con, r2$chemin)
  v2t_verifier(s$con, r2, v2t_communes)
  card <- DBI::dbGetQuery(s$con,
    "SELECT cardinality(statuses) n FROM cell WHERE resource_id = 'densite_communes'")
  expect_identical(as.integer(card$n), 3L)
})

test_that("refus : référence, jeu inconnu, hash, statut, mot absent de la base", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  base <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, valeur = as.numeric(1:6),
    statut = rep("measured", 6)))
  nb_ressources <- function() {
    as.integer(DBI::dbGetQuery(s$con,
                               "SELECT count(*)::int n FROM resource")$n)
  }
  r <- ecrire_forme_commune(
    base,
    v2t_desc_complet(v2t_desc(reference_version = "test-vX")),
    v2t_tous, rep)
  expect_error(publier_forme_v2(s$con, r$chemin), "référence")
  expect_equal(nb_ressources(), 0)
  r <- ecrire_forme_commune(
    base,
    v2t_desc_complet(v2t_desc("inconnu_set", target_set = "pas_un_jeu")),
    v2t_tous, rep)
  expect_error(publier_forme_v2(s$con, r$chemin), "Ensemble de cibles inconnu")
  expect_equal(nb_ressources(), 0)
  r <- ecrire_forme_commune(base, v2t_desc_complet(), v2t_tous, rep)
  expect_error(publier_forme_v2(s$con, r$chemin,
                                hash_attendu = paste(rep("0", 64), collapse = "")),
               "hash")
  expect_equal(nb_ressources(), 0)
  expect_error(publier_ressource_v2("absente", repertoire = rep), "courant|introuvable")
  expect_error(publier_forme_v2(s$con, file.path(rep, "absent.parquet")),
               "introuvable")
  recu <- publier_forme_v2(s$con, r$chemin, dry_run = TRUE)
  expect_true(isTRUE(recu$dry_run))
  expect_equal(nb_ressources(), 0)
  brut <- as.data.frame(nanoparquet::read_parquet(r$chemin))
  brut$statuses[[1]][1] <- "bogus"
  for (nm in names(brut)) if (is.list(brut[[nm]])) brut[[nm]] <- I(brut[[nm]])
  forge <- file.path(rep, "forge.parquet")
  dir.create(dirname(forge), recursive = TRUE, showWarnings = FALSE)
  nanoparquet::write_parquet(brut, forge)
  file.copy(r$descripteur_chemin,
            file.path(rep, "forge.descriptor.json"), overwrite = TRUE)
  expect_error(publier_forme_v2(s$con, forge), "Statut")
  expect_equal(nb_ressources(), 0)

  s2 <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s2), add = TRUE)
  DBI::dbExecute(s2$con, "DELETE FROM cellule_status WHERE label = 'suppressed'")
  supp <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, valeur = c(1, 2, NA_real_, 4, 5, 6),
    statut = c("measured", "measured", "suppressed", "measured",
               "measured", "measured")))
  r2 <- ecrire_forme_commune(supp, v2t_desc_complet(), v2t_tous, v2t_repertoire())
  expect_error(publier_forme_v2(s2$con, r2$chemin), "cellule_status|Statut")
})

test_that("chemin rapide idempotent, et rollback par republication", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  mk <- function(valeurs) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, valeur = valeurs, statut = rep("measured", 6)))
  r1 <- ecrire_forme_commune(mk(as.numeric(1:6)), v2t_desc_complet(), v2t_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  avant <- DBI::dbGetQuery(s$con,
    "SELECT content_hash, published_at::text p FROM resource WHERE resource_id = 'densite'")
  recu <- publier_forme_v2(s$con, r1$chemin)
  expect_true(isTRUE(recu$deja_publie))
  apres <- DBI::dbGetQuery(s$con,
    "SELECT content_hash, published_at::text p FROM resource WHERE resource_id = 'densite'")
  expect_identical(as.character(apres$p), as.character(avant$p))
  v2t_verifier(s$con, r1, v2t_tous)

  r2 <- ecrire_forme_commune(mk(as.numeric(101:106)), v2t_desc_complet(), v2t_tous, rep)
  publier_ressource_v2("densite", hash = r2$hash, repertoire = rep, con = s$con)
  v2t_verifier(s$con, r2, v2t_tous)
  publier_ressource_v2("densite", hash = r1$hash, repertoire = rep, con = s$con)
  v2t_verifier(s$con, r1, v2t_tous)
  publier_ressource_v2("densite", repertoire = rep, con = s$con)
  v2t_verifier(s$con, r2, v2t_tous)
})

test_that("un échec en pleine transaction laisse les lignes vivantes intactes", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  mk <- function(valeurs) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, valeur = valeurs, statut = rep("measured", 6)))
  r1 <- ecrire_forme_commune(mk(as.numeric(1:6)), v2t_desc_complet(), v2t_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  # r2 exige une NOUVELLE version de source : si la transaction échoue, ses
  # entrées de dictionnaire ne doivent pas survivre au rollback.
  nouvelle <- v2t_version("nouvelle_source", "v1")
  r2 <- ecrire_forme_commune(mk(as.numeric(201:206)),
                             v2t_desc_complet(sources = nouvelle),
                             v2t_tous, rep)
  nb_versions <- function() as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM source_version")$n)
  nb_sets <- function() as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM source_set")$n)
  versions_avant <- nb_versions(); sets_avant <- nb_sets()
  DBI::dbExecute(s$con, paste(
    "CREATE OR REPLACE FUNCTION v2t_boum() RETURNS trigger AS $$",
    "BEGIN RAISE EXCEPTION 'sabotage test'; END; $$ LANGUAGE plpgsql"))
  DBI::dbExecute(s$con, paste(
    "CREATE TRIGGER v2t_sabotage BEFORE INSERT ON cell",
    "FOR EACH ROW EXECUTE FUNCTION v2t_boum()"))
  expect_error(publier_forme_v2(s$con, r2$chemin), "sabotage test")
  DBI::dbExecute(s$con, "DROP TRIGGER IF EXISTS v2t_sabotage ON cell")
  DBI::dbExecute(s$con, "DROP FUNCTION IF EXISTS v2t_boum()")
  expect_identical(nb_versions(), versions_avant)
  expect_identical(nb_sets(), sets_avant)
  expect_identical(as.integer(DBI::dbGetQuery(s$con, paste0(
    "SELECT count(*)::int n FROM source_version ",
    "WHERE source_id = 'nouvelle_source'"))$n), 0L)
  v2t_verifier(s$con, r1, v2t_tous)
})

test_that("chemin rapide exige aussi target_set_id et reference_version égaux", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  cellules <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, valeur = as.numeric(1:6),
    statut = rep("measured", 6)))
  r1 <- ecrire_forme_commune(cellules, v2t_desc_complet(), v2t_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  # Même hash et même descripteur, mais ligne resource falsifiée en base :
  # le chemin rapide ne doit pas court-circuiter.
  DBI::dbExecute(s$con, paste0(
    "UPDATE resource SET reference_version = 'falsifiee' ",
    "WHERE resource_id = 'densite'"))
  recu <- publier_forme_v2(s$con, r1$chemin)
  expect_false(isTRUE(recu$deja_publie))
  v2t_verifier(s$con, r1, v2t_tous)
  DBI::dbExecute(s$con, paste0(
    "UPDATE resource SET target_set_id = ",
    "(SELECT target_set_id FROM target_set WHERE set_id = 'communes') ",
    "WHERE resource_id = 'densite'"))
  recu <- publier_forme_v2(s$con, r1$chemin)
  expect_false(isTRUE(recu$deja_publie))
  lu <- v2t_verifier(s$con, r1, v2t_tous)
  expect_identical(lu$reference_version, "test-v1")
})

test_that("un jeu orphelin sans membre ne fait jamais réutiliser son id", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  mk <- function(valeurs) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, valeur = valeurs, statut = rep("measured", 6)))
  r1 <- ecrire_forme_commune(mk(as.numeric(1:6)), v2t_desc_complet(), v2t_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  # Jeu orphelin (aucun membre) au prochain id libre vu depuis les membres :
  # l'ancien calcul (max sur la jointure des membres) le réallouerait.
  orphelin <- as.integer(DBI::dbGetQuery(s$con, paste0(
    "SELECT COALESCE(max(source_set_id), 0) + 1 AS n FROM source_set"))$n)
  DBI::dbExecute(s$con, sprintf("INSERT INTO source_set VALUES (%d)", orphelin))
  r2 <- ecrire_forme_commune(
    mk(as.numeric(11:16)),
    v2t_desc_complet(v2t_desc("autre_ressource"), sources = v2t_sources2,
                     source_sets = list(c(1L, 2L))),
    v2t_tous, rep)
  publier_forme_v2(s$con, r2$chemin)
  v2t_verifier(s$con, r2, v2t_tous)
  reste <- as.integer(DBI::dbGetQuery(s$con, sprintf(
    "SELECT count(*)::int n FROM source_set WHERE source_set_id = %d", orphelin))$n)
  expect_identical(reste, 1L)
})

test_that("bords float8 : -0, 5e-324, xmax, 1e308, 1/3 identiques après base", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  bords <- c(-0.0, 5e-324, .Machine$double.xmax, 1e308, 1/3, 2.5)
  cellules <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, valeur = bords, statut = rep("measured", 6)))
  r1 <- ecrire_forme_commune(cellules, v2t_desc_complet(v2t_desc("bords_float")),
                             v2t_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  lu <- v2t_verifier(s$con, r1, v2t_tous)
  expect_identical(lu$forme$valeurs[1, ], bords)
})

test_that("publishes concurrents sérialisés : le second attend le verrou, les deux réussissent", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  mk <- function(valeurs) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, valeur = valeurs, statut = rep("measured", 6)))
  rA <- ecrire_forme_commune(mk(as.numeric(1:6)), v2t_desc_complet(), v2t_tous, rep)
  src_b <- v2t_version("source_concurrente", "v2")
  rB <- ecrire_forme_commune(
    mk(as.numeric(21:26)),
    v2t_desc_complet(v2t_desc("concurrente_b"), sources = src_b),
    v2t_tous, rep)
  # Connexion 1 : transaction ouverte qui tient le verrou de publication.
  con1 <- v2_connexion_test(s$schema)
  on.exit(try(DBI::dbDisconnect(con1), silent = TRUE), add = TRUE)
  DBI::dbBegin(con1)
  DBI::dbExecute(con1, sprintf("SELECT pg_advisory_xact_lock(%d)",
                               cle_verrou_publication_v2()))
  candidats_pipeline <- c(".", "..", "../..",
                          file.path(testthat::test_path(), "..", ".."))
  dossier_pipeline <- normalizePath(
    candidats_pipeline[file.exists(file.path(
      candidats_pipeline, "R", "publication_v2.R"))][1], winslash = "/")
  marqueur <- tempfile(pattern = "v2t-bg-")
  bg <- callr::r_bg(
    function(pipeline_dir, schema, chemin, hash, marqueur) {
      pkgload::load_all(pipeline_dir, quiet = TRUE)
      Sys.setenv(LUSK_V2_HOST = "127.0.0.1", LUSK_V2_PORT = "5432",
                 LUSK_V2_DB = "lusk_it_v2", LUSK_V2_USER = "lusk_it_v2",
                 LUSK_V2_SCHEMA = schema)
      writeLines("pret", marqueur)
      con <- connexion_v2()
      on.exit(DBI::dbDisconnect(con))
      publier_forme_v2(con, chemin, hash_attendu = hash)
      TRUE
    },
    args = list(pipeline_dir = dossier_pipeline, schema = s$schema,
                chemin = rB$chemin, hash = rB$hash, marqueur = marqueur),
    env = c(RENV_PATHS_LIBRARY = Sys.getenv("RENV_PATHS_LIBRARY"),
            PGPASSFILE = Sys.getenv("PGPASSFILE")))
  on.exit(if (bg$is_alive()) bg$kill(), add = TRUE)
  # Attendre que le processus d'arrière-plan soit prêt à publier...
  attente <- 0
  while (!file.exists(marqueur) && attente < 90) {
    Sys.sleep(0.2); attente <- attente + 0.2
  }
  expect_true(file.exists(marqueur))
  Sys.sleep(3)
  # ...alors qu'il doit encore attendre le verrou tenu par con1.
  expect_true(bg$is_alive())
  expect_identical(as.integer(DBI::dbGetQuery(s$con, paste0(
    "SELECT count(*)::int n FROM resource ",
    "WHERE resource_id = 'concurrente_b'"))$n), 0L)
  DBI::dbCommit(con1)
  attente <- 0
  while (bg$is_alive() && attente < 120) {
    Sys.sleep(0.5); attente <- attente + 0.5
  }
  expect_false(bg$is_alive())
  expect_true(isTRUE(bg$get_result()))
  v2t_verifier(s$con, rB, v2t_tous)
  publier_forme_v2(s$con, rA$chemin, hash_attendu = rA$hash)
  v2t_verifier(s$con, rA, v2t_tous)
})

test_that("installer_schema_v2 refuse une seconde installation", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  expect_error(installer_schema_v2(s$con))
})

test_that("aucun schéma v2t_* ne survit au fichier", {
  v2_garde_locale()
  admin <- v2_connexion_test("public")
  on.exit(DBI::dbDisconnect(admin))
  restants <- DBI::dbGetQuery(admin, paste(
    "SELECT schema_name FROM information_schema.schemata",
    "WHERE schema_name LIKE 'v2t\\_%' ESCAPE '\\'"))$schema_name
  expect_identical(as.character(restants), character(0))
})
