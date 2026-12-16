# Publication v2 en base (#1356 PR2) — palier 2 opt-in : PostgreSQL LOCAL
# uniquement (127.0.0.1/localhost, base lusk_it_*), activé par LUSK_V2_TEST_DB=1.
# Chaque test crée un schéma v2t_1407_<aléatoire> dans lusk_it_v2, y installe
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

test_that("v2_prochain_id refuse les couples hors liste fermée, NULL compris", {
  expect_error(v2_prochain_id(NULL, NULL, "target_set_id"), "allocation")
  expect_error(v2_prochain_id(NULL, NA_character_, "target_set_id"),
               "allocation")
  expect_error(v2_prochain_id(NULL, "target_set", NULL), "allocation")
  expect_error(v2_prochain_id(NULL, "inconnue", "target_set_id"), "allocation")
  expect_error(v2_prochain_id(NULL, "target_set", "source_set_id"),
               "allocation")
  expect_error(v2_prochain_id(NULL, c("target_set", "source_set"),
                              "target_set_id"), "allocation")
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

nouveau_schema_v2t <- function(avec_fixture = TRUE) {
  v2_garde_locale()
  schema <- paste0("v2t_1407_", gsub("[^a-z0-9]", "",
                                tolower(basename(tempfile("")))))
  admin <- v2_connexion_test("public")
  on.exit(DBI::dbDisconnect(admin))
  DBI::dbExecute(admin, DBI::SQL(paste0("CREATE SCHEMA ",
                                        DBI::dbQuoteIdentifier(admin, schema))))
  con <- v2_connexion_test(schema)
  installer_schema_v2(con)
  # Les tests publish-reference (#1358 PR2) partent d'un schéma installé
  # mais sans référence fixture : ils publient par le vrai chemin.
  if (isTRUE(avec_fixture)) {
    charger_reference_v2(con, v2t_territoire(), "test-v1", v2t_ensembles())
  }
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
  territoire <- data.frame(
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
  # Les sept appartenances (#1397 PR2), composées depuis l'unique
  # déclaration : 22002 est hors AAV/UU (codes NA, catégories 30/H),
  # les non-communes portent NA partout.
  appartenances <- stats::setNames(list(
    c("520", NA_character_, "042", NA_character_, NA_character_,
      NA_character_),
    c("11", "30", "20", NA_character_, NA_character_, NA_character_),
    c("22351", NA_character_, "29301", NA_character_, NA_character_,
      NA_character_),
    c("B", "H", "C", NA_character_, NA_character_, NA_character_),
    c("22001", "22119", "29019", NA_character_, NA_character_,
      NA_character_),
    c("11", "20", "00", NA_character_, NA_character_, NA_character_),
    c("5305", "5305", "5303", NA_character_, NA_character_,
      NA_character_)), COLONNES_APPARTENANCES)
  for (colonne_app in COLONNES_APPARTENANCES) {
    territoire[[colonne_app]] <- appartenances[[colonne_app]]
  }
  # #1399 revue : les lignes zonage des codes portés par les communes
  # ci-dessus — dont le bv 22001, même code nu que la commune 22001
  # (l'identité est le couple (type, id)). NULL partout ailleurs.
  zones <- data.frame(
    reference_position = 6:12,
    territory_type = c("aav", "aav", "uu", "uu", "bv", "bv", "bv"),
    territory_id = c("042", "520", "22351", "29301", "22001", "22119",
                     "29019"),
    name = c("Aire de Brest (fixture tier-2)", "Aire de Lamballe (fixture tier-2)",
             "Unité de Lamballe (fixture tier-2)", "Unité de Brest (fixture tier-2)",
             "Bassin d'Allineuc (fixture tier-2)", "Bassin de Lamballe (fixture tier-2)",
             "Bassin de Brest (fixture tier-2)"),
    department_id = NA_character_, epci_id = NA_character_,
    density_class_code = NA_character_, littoral_code = NA_character_,
    stringsAsFactors = FALSE)
  for (colonne_app in COLONNES_APPARTENANCES) {
    zones[[colonne_app]] <- NA_character_
  }
  rbind(territoire, zones)
}

v2t_tous <- c("22001", "22002", "29001", "200000001", "22", "53",
              "042", "520", "22351", "29301", "22001", "22119", "29019")
v2t_communes <- c("22001", "22002", "29001")

# Les types alignés sur v2t_tous (l'écrivain les exige désormais, #1407 fix).
v2t_types_tous <- c("commune", "commune", "commune", "epci",
                    "departement", "region", "aav", "aav", "uu", "uu",
                    "bv", "bv", "bv")
v2t_types_pour <- function(ordre) {
  if (identical(ordre, v2t_tous)) return(v2t_types_tous)
  if (identical(ordre, v2t_communes)) return(rep("commune", 3L))
  stop("v2t_types_pour : ordre hors des jeux du fixture tier-2")
}

# Les huit jeux du fixture, membres en POSITIONS (format 2, #1399).
v2t_ensembles <- function() {
  list(list(set_id = "tous_territoires", membres = 0:12),
       list(set_id = "communes", membres = 0:2),
       list(set_id = "epci", membres = 3L),
       list(set_id = "departements", membres = 4L),
       list(set_id = "region", membres = 5L),
       list(set_id = "aav", membres = 6:7),
       list(set_id = "uu", membres = 8:9),
       list(set_id = "bv", membres = 10:12))
}

v2t_version <- function(source_id, vintage_id, observation_date = NA,
                        publication_date = NA, license = NA_character_,
                        attribution = "Fixture",
                        url = "https://example.test/source") {
  data.frame(source_id = source_id, vintage_id = vintage_id,
             observation_date = as.Date(observation_date),
             publication_date = as.Date(publication_date),
             license = license, attribution = attribution, url = url,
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
                     reference_version = "test-v1", unit = "%",
                     derivation = NULL,
                     combinaison = if (isTRUE(composable)) NULL else "somme") {
  # Dérivation par défaut (#1407) : complète pour le jeu nommé — un jeu
  # communal seul ne déclare que le niveau commune.
  if (is.null(derivation)) {
    derivation <- if (identical(target_set, "communes")) {
      list(commune = list(mode = "source"))
    } else {
      list(commune = list(mode = "source"), epci = list(mode = "sum"),
           departement = list(mode = "sum"), region = list(mode = "sum"))
    }
  }
  base <- list(resource_id = resource_id, unit = unit,
               composable = composable,
               axes = axes, valid_combinations = valid_combinations,
               target_set = target_set, reference_version = reference_version,
               derivation = derivation)
  if (!is.null(combinaison)) base$combinaison <- combinaison
  base
}

v2t_desc_complet <- function(base = v2t_desc(), sources = v2t_dpe,
                             source_sets = list(1L)) {
  c(base, list(sources = sources, source_sets = source_sets))
}

v2t_repertoire <- function() {
  file.path(tempdir(), paste0("v2t-formes-", sub("[^a-z0-9]", "",
          tolower(basename(tempfile(""))))))
}

# Tables de contenu fixture pour les descripteurs synthétiques d'un test :
# `LUSK_CONTENU_V2_DIR` (couture documentée dans contenu_app_v2.R) pointe sur
# ce dossier, dont `libelles-v2.json` et `unites-v2.json` couvrent exactement
# les identifiants des descripteurs fournis. La table réelle d'app n'est
# jamais modifiée pour faire passer un fixture.
v2t_contenu_fixture <- function(descripteurs) {
  dossier <- tempfile("v2t-contenu-")
  dir.create(dossier, recursive = TRUE)
  ressources <- list()
  unites <- list()
  for (desc in descripteurs) {
    id <- desc$resource_id
    unite <- desc$unit
    if (!is.character(id) || length(id) != 1L || is.na(id) || !nzchar(id)) {
      stop("v2t_contenu_fixture : resource_id invalide", call. = FALSE)
    }
    if (!is.character(unite) || length(unite) != 1L || is.na(unite) ||
        !nzchar(unite)) {
      stop("v2t_contenu_fixture : unité invalide pour ", id, call. = FALSE)
    }
    axes <- list()
    for (axe in desc$axes) {
      cles <- as.character(axe$keys)
      axes[[axe$name]] <- list(
        libelle = paste0("Libellé ", axe$name),
        cles = stats::setNames(
          as.list(rep(paste0("Clé ", axe$name), length(cles))), cles))
    }
    ressources[[id]] <- list(libelle = paste0("Ressource ", id), axes = axes)
    unites[[unite]] <- 1
  }
  writeLines(jsonlite::toJSON(list(ressources = ressources),
                              auto_unbox = TRUE),
             file.path(dossier, "libelles-v2.json"))
  writeLines(jsonlite::toJSON(unites, auto_unbox = TRUE),
             file.path(dossier, "unites-v2.json"))
  dossier
}

# Égalité §7 : forme alignée du fichier contre forme alignée relue en base —
# identical() sur la forme entière, descripteur canoniquement égal, hash égal.
v2t_verifier <- function(con, res, ordre, types_cibles = NULL, info = NULL) {
  if (is.null(types_cibles)) types_cibles <- v2t_types_pour(ordre)
  attendu <- lire_forme_commune(res$chemin, ordre, types_cibles)
  lu <- lire_ressource_v2(con, res$resource_id)
  expect_identical(lu$forme, attendu, info = info)
  desc_fichier <- jsonlite::fromJSON(res$descripteur_chemin,
                                     simplifyVector = FALSE)
  expect_true(descripteurs_forme_egaux(lu$descripteur, desc_fichier),
              info = info)
  expect_identical(lu$content_hash, res$hash, info = info)
  expect_identical(lu$reference_version, desc_fichier$reference_version,
                   info = info)
  invisible(lu)
}

# #1399 PR2 : les slots zonage d'une forme publiée existent (le jeu les
# porte) mais restent `not_available` sans nombre et SANS entrée de
# dérivation (loi A : rempli = porte un fait ; déclaré-vide serait admis,
# les producteurs actuels ne déclarent pas les zonages non calculés).
# Les types zonage viennent du descripteur des zonages (niveau non NA),
# jamais d'une liste recopiée ici.
v2t_types_zonage <- vapply(
  Filter(function(d) !is.na(d$niveau), ZONAGES_APPARTENANCE),
  `[[`, "", "niveau")

v2t_non_rempli_zonages <- function(lu, types_cibles) {
  for (type_zonage in v2t_types_zonage) {
    expect_true(type_zonage %in% types_cibles,
                info = paste0("jeu sans cible ", type_zonage))
  }
  cols <- which(types_cibles %in% v2t_types_zonage)
  expect_gt(length(cols), 0L)
  expect_true(all(lu$forme$statuts[, cols, drop = FALSE] ==
                    "not_available"))
  for (champ in c("valeurs", "numerateurs", "denominators")) {
    matrice <- lu$forme[[champ]]
    if (!is.null(matrice)) {
      expect_true(all(is.na(matrice[, cols, drop = FALSE])),
                  info = champ)
    }
  }
  expect_false(any(names(lu$forme$descripteur$derivation) %in%
                     v2t_types_zonage))
  invisible(lu)
}

# --- publish-reference (#1358 PR2) ---------------------------------------------
# Fichier synthétique construit avec l'écrivain PR1 depuis l'adaptateur
# (8 territoires : une île sans EPCI, un EPCI de pluralité « 29 » portée
# telle quelle par le producteur — l'adaptateur ne recalcule rien).
v2t_reference_mini <- function(nom_22001 = "Allineuc") {
  mini_base <- tibble::tibble(
    territoire = c("29001", "53", "22002", "29", "29083",
                   "200000001", "22001", "22"),
    type = c("commune", "region", "commune", "departement", "commune",
             "epci", "commune", "departement"),
    nom = c("Brest", "Bretagne", "Andel", "Finistère", "Île-de-Sein",
            "CC Test", "Allineuc", "Côtes-d'Armor"),
    departement = c("29", NA, "22", "29", "29", "29", "22", "22"),
    epci = c("200000001", NA, "200000001", NA, NA, NA, "200000001", NA),
    classe_densite_code = c("1", NA, "5", NA, "7", NA, "7", NA),
    littoral_code = c("C", NA, "NC", NA, "C", NA, "NC", NA),
    # #1397 PR1 : les sept appartenances géographiques (communes seulement).
    aav_id = c("042", NA, NA, NA, NA, NA, "520", NA),
    aav_category_code = c("20", NA, "30", NA, "30", NA, "11", NA),
    uu_id = c("29301", NA, NA, NA, NA, NA, "22351", NA),
    uu_category_code = c("C", NA, "H", NA, "H", NA, "B", NA),
    bv_id = c("29019", NA, "22119", NA, "29083", NA, "22001", NA),
    bv_category_code = c("00", NA, "20", NA, "00", NA, "11", NA),
    ze_id = c("5303", NA, "5305", NA, "5303", NA, "5305", NA)
  )
  # #1399 revue : les lignes zonage des codes portés par les communes —
  # dont le bv 22001, même code nu que la commune 22001.
  lignes_zones <- tibble::tibble(
    territoire = c("042", "520", "29301", "22351",
                   "29019", "22119", "22001", "29083"),
    type = c("aav", "aav", "uu", "uu", "bv", "bv", "bv", "bv"),
    nom = paste0("Zonage fixture tier-2 ", territoire),
    departement = NA_character_, epci = NA_character_,
    classe_densite_code = NA_character_,
    littoral_code = NA_character_,
    aav_id = NA_character_, aav_category_code = NA_character_,
    uu_id = NA_character_, uu_category_code = NA_character_,
    bv_id = NA_character_, bv_category_code = NA_character_,
    ze_id = NA_character_)
  dplyr::bind_rows(mini_base, lignes_zones)
}

v2t_fichier_reference <- function(repertoire, nom_22001 = "Allineuc") {
  mini <- v2t_reference_mini(nom_22001)
  mini$nom[mini$territoire == "22001" & mini$type == "commune"] <- nom_22001
  ecrire_reference_v2(reference_v2_depuis_canonique(mini),
                      repertoire = repertoire)
}

# La forme du fichier privée de `sources` : elles vivent dans le sidecar
# seul, jamais en base — c'est à cette forme que le lecteur publié doit
# être identique (territoires, ensembles, version).
v2t_reference_attendue <- function(chemin) {
  attendu <- lire_reference_v2(chemin)
  attendu$descripteur$sources <- NULL
  attendu
}

# Dump brut des tables de la référence vivante (+ resource) : la preuve
# « inchangée » des refus, y compris quand l'état vivant ne respecte pas
# le contrat du lecteur publié (slug supplémentaire en base).
v2t_dump_reference <- function(con) {
  list(
    info = DBI::dbGetQuery(con, paste0(
      "SELECT id, version FROM reference_info ORDER BY id")),
    territoires = DBI::dbGetQuery(con, paste0(
      "SELECT ", paste(reference_v2_colonnes(), collapse = ", "), " ",
      "FROM territory ORDER BY reference_position")),
    jeux = DBI::dbGetQuery(con, paste0(
      "SELECT target_set_id, set_id FROM target_set ",
      "ORDER BY target_set_id")),
    membres = DBI::dbGetQuery(con, paste0(
      "SELECT target_set_id, set_position, reference_position ",
      "FROM target_set_member ORDER BY target_set_id, set_position")),
    ressources = DBI::dbGetQuery(con, paste0(
      "SELECT resource_id, target_set_id, content_hash, ",
      "reference_version, row_count, element_count FROM resource ",
      "ORDER BY resource_id"))
  )
}

# Paire falsifiée au hash recalculé : seuls les contrôles de contenu du
# lecteur PR1 peuvent la refuser (le hash de nom, lui, est cohérent).
v2t_fichier_reference_falsifie <- function(recu, modif, repertoire) {
  dir.create(repertoire, recursive = TRUE, showWarnings = FALSE)
  desc <- jsonlite::fromJSON(recu$descripteur_chemin, simplifyVector = FALSE)
  desc <- modif(desc)
  p <- file.path(repertoire, "forme.parquet")
  d <- file.path(repertoire, "forme.descriptor.json")
  file.copy(recu$chemin, p, overwrite = TRUE)
  writeLines(jsonlite::toJSON(desc, auto_unbox = TRUE, na = "null",
                              pretty = TRUE), d)
  h <- sha256_fichier(c(p, d))
  p2 <- file.path(repertoire, paste0(h, ".parquet"))
  d2 <- file.path(repertoire, paste0(h, ".descriptor.json"))
  file.rename(p, p2)
  file.rename(d, d2)
  list(chemin = p2, descripteur_chemin = d2, hash = h)
}

test_that("valeur simple et composable : aller-retour exact en base", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  desc_plain <- v2t_desc_complet(v2t_desc(unit = "hab/km²"))
  desc_part <- v2t_desc_complet(v2t_desc("part_passoires", composable = TRUE))
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(list(desc_plain, desc_part)))
  plain <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(10.5, 20.25, 30, NA_real_, 40, 1/3, rep(NA_real_, 7)),
    statut = c("measured", "measured", "measured", "suppressed",
               "measured", "measured", rep("not_available", 7))))
  r1 <- ecrire_forme_commune(plain, desc_plain,
                             v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, r1$chemin, hash_attendu = r1$hash)
  v2t_verifier(s$con, r1, v2t_tous)

  comp <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    numerateur = c(12.5, 0, NA_real_, NA_real_, 7, 100, rep(NA_real_, 7)),
    denominateur = c(50, 30, NA_real_, NA_real_, 35, 1000, rep(NA_real_, 7)),
    statut = c("measured", "measured", "suppressed", "not_available",
               "measured", "measured", rep("not_available", 7))))
  r2 <- ecrire_forme_commune(
    comp, desc_part, v2t_tous, v2t_types_tous, rep)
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
  desc_dist <- v2t_desc_complet(v2t_desc("distribution_dpe", axes = axes),
                                sources = v2t_sources2,
                                source_sets = list(c(1L, 2L), 1L))
  desc_densite <- v2t_desc_complet(v2t_desc("densite", target_set = "communes"))
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(list(desc_dist, desc_densite)))
  dist <- tibble::tibble(
    cible = rep(v2t_tous, 3),
    type = rep(v2t_types_tous, 3),
    classe_dpe = rep(c("A", "B", "C"), each = length(v2t_tous)),
    valeur = c(as.numeric(1:6), rep(NA_real_, 7),
               as.numeric(7:12), rep(NA_real_, 7),
               as.numeric(13:17), NA_real_, rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7),
               rep("measured", 6), rep("not_available", 7),
               rep("measured", 5), "not_available",
               rep("not_available", 7)))
  dist <- v2t_avec_jeu(dist, jeu = c(rep(2L, 31), 1L, rep(2L, 7)))
  r <- ecrire_forme_commune(
    dist,
    desc_dist,
    v2t_tous, v2t_types_tous, rep)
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
    desc_densite,
    v2t_communes, v2t_types_pour(v2t_communes), rep)
  publier_forme_v2(s$con, r2$chemin)
  v2t_verifier(s$con, r2, v2t_communes)
  card <- DBI::dbGetQuery(s$con,
    "SELECT cardinality(statuses) n FROM cell WHERE resource_id = 'densite'")
  expect_identical(as.integer(card$n), 3L)
})

test_that("refus : référence, jeu inconnu, hash, statut, mot absent de la base", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  desc_base <- v2t_desc_complet()
  desc_ref <- v2t_desc_complet(v2t_desc(reference_version = "test-vX"))
  desc_set <- v2t_desc_complet(v2t_desc("densite", target_set = "pas_un_jeu"))
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(list(desc_base, desc_ref, desc_set)))
  base <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(as.numeric(1:6), rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  nb_ressources <- function() {
    as.integer(DBI::dbGetQuery(s$con,
                               "SELECT count(*)::int n FROM resource")$n)
  }
  r <- ecrire_forme_commune(
    base,
    desc_ref,
    v2t_tous, v2t_types_tous, rep)
  expect_error(publier_forme_v2(s$con, r$chemin), "référence")
  expect_equal(nb_ressources(), 0)
  r <- ecrire_forme_commune(
    base,
    desc_set,
    v2t_tous, v2t_types_tous, rep)
  expect_error(publier_forme_v2(s$con, r$chemin), "Ensemble de cibles inconnu")
  expect_equal(nb_ressources(), 0)
  r <- ecrire_forme_commune(base, desc_base, v2t_tous, v2t_types_tous, rep)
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
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(1, 2, NA_real_, 4, 5, 6, rep(NA_real_, 7)),
    statut = c("measured", "measured", "suppressed", "measured",
               "measured", "measured", rep("not_available", 7))))
  r2 <- ecrire_forme_commune(supp, desc_base, v2t_tous, v2t_types_tous, v2t_repertoire())
  expect_error(publier_forme_v2(s2$con, r2$chemin), "cellule_status|Statut")
})

test_that("chemin rapide idempotent, et rollback par republication", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  desc_base <- v2t_desc_complet()
  withr::local_envvar(LUSK_CONTENU_V2_DIR = v2t_contenu_fixture(list(desc_base)))
  mk <- function(valeurs) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(valeurs, rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  r1 <- ecrire_forme_commune(mk(as.numeric(1:6)), desc_base, v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  avant <- DBI::dbGetQuery(s$con,
    "SELECT content_hash, published_at::text p FROM resource WHERE resource_id = 'densite'")
  recu <- publier_forme_v2(s$con, r1$chemin)
  expect_true(isTRUE(recu$deja_publie))
  apres <- DBI::dbGetQuery(s$con,
    "SELECT content_hash, published_at::text p FROM resource WHERE resource_id = 'densite'")
  expect_identical(as.character(apres$p), as.character(avant$p))
  v2t_verifier(s$con, r1, v2t_tous)

  r2 <- ecrire_forme_commune(mk(as.numeric(101:106)), desc_base, v2t_tous, v2t_types_tous, rep)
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
  desc_base <- v2t_desc_complet()
  nouvelle <- v2t_version("nouvelle_source", "v1")
  desc_new <- v2t_desc_complet(sources = nouvelle)
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(list(desc_base, desc_new)))
  mk <- function(valeurs) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(valeurs, rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  r1 <- ecrire_forme_commune(mk(as.numeric(1:6)), desc_base, v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  # r2 exige une NOUVELLE version de source : si la transaction échoue, ses
  # entrées de dictionnaire ne doivent pas survivre au rollback.
  r2 <- ecrire_forme_commune(mk(as.numeric(201:206)),
                             desc_new,
                             v2t_tous, v2t_types_tous, rep)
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

test_that("édition publiée : licence et attribution corrigées, reçu et autres ressources intacts", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  src_x <- v2t_version("source_partagee", "2024-01",
                       observation_date = "2024-01-01",
                       publication_date = "2024-01-15",
                       license = "Licence A", attribution = "Attribution A")
  src_y <- v2t_version("source_partagee", "2024-01",
                       observation_date = "2024-01-01",
                       publication_date = "2024-01-15",
                       license = "Licence A", attribution = "Attribution B")
  src_z <- v2t_version("source_partagee", "2024-01",
                       observation_date = "2024-01-01",
                       publication_date = "2024-01-15",
                       license = "Licence C", attribution = "Attribution B")
  desc_a_x <- v2t_desc_complet(v2t_desc("densite"), sources = src_x)
  desc_a_y <- v2t_desc_complet(v2t_desc("densite"), sources = src_y)
  desc_a_z <- v2t_desc_complet(v2t_desc("densite"), sources = src_z)
  desc_b_x <- v2t_desc_complet(v2t_desc("part_passoires", composable = TRUE),
                               sources = src_x)
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(list(desc_a_x, desc_a_y, desc_a_z, desc_b_x)))
  mk <- function(valeurs) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(valeurs, rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  mk_comp <- function(nums) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    numerateur = c(nums, rep(NA_real_, 7)),
    denominateur = c(rep(10, 6), rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  rA <- ecrire_forme_commune(mk(as.numeric(1:6)), desc_a_x,
                             v2t_tous, v2t_types_tous, rep)
  rB <- ecrire_forme_commune(mk_comp(as.numeric(11:16)), desc_b_x,
                             v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, rA$chemin, hash_attendu = rA$hash)
  publier_forme_v2(s$con, rB$chemin, hash_attendu = rB$hash)
  ligne_edition <- function() DBI::dbGetQuery(s$con, paste0(
    "SELECT source_version_id, source_id, vintage_id, ",
    "observation_date::text AS od, publication_date::text AS pd, ",
    "license, attribution FROM source_version"))
  avant_edition <- ligne_edition()
  expect_identical(nrow(avant_edition), 1L)
  avant_b <- lire_ressource_v2(s$con, "part_passoires")
  avant_b_ligne <- DBI::dbGetQuery(s$con,
    "SELECT * FROM resource WHERE resource_id = 'part_passoires'")

  # Attribution seule changée sur l'édition partagée par les deux ressources.
  rA_y <- ecrire_forme_commune(mk(as.numeric(1:6)), desc_a_y,
                               v2t_tous, v2t_types_tous, rep)
  sortie <- capture.output(
    recu_y <- publier_forme_v2(s$con, rA_y$chemin, hash_attendu = rA_y$hash))
  expect_false(isTRUE(recu_y$deja_publie))
  expect_identical(nrow(recu_y$editions_corrigees), 1L)
  expect_identical(recu_y$editions_corrigees$source_id, "source_partagee")
  expect_identical(recu_y$editions_corrigees$vintage_id, "2024-01")
  expect_true(any(grepl("(source_partagee, 2024-01)", sortie, fixed = TRUE)))
  apres_edition <- ligne_edition()
  expect_identical(nrow(apres_edition), 1L)
  expect_identical(as.integer(apres_edition$source_version_id),
                   as.integer(avant_edition$source_version_id))
  expect_identical(as.character(apres_edition$license), "Licence A")
  expect_identical(as.character(apres_edition$attribution), "Attribution B")
  expect_identical(as.character(apres_edition$od), "2024-01-01")
  expect_identical(as.character(apres_edition$pd), "2024-01-15")
  v2t_verifier(s$con, rA_y, v2t_tous)
  expect_identical(lire_ressource_v2(s$con, "part_passoires"), avant_b)
  expect_identical(DBI::dbGetQuery(s$con,
    "SELECT * FROM resource WHERE resource_id = 'part_passoires'"),
    avant_b_ligne)

  # Licence seule changée ensuite sur la même édition.
  rA_z <- ecrire_forme_commune(mk(as.numeric(1:6)), desc_a_z,
                               v2t_tous, v2t_types_tous, rep)
  recu_z <- publier_forme_v2(s$con, rA_z$chemin, hash_attendu = rA_z$hash)
  expect_false(isTRUE(recu_z$deja_publie))
  expect_identical(nrow(recu_z$editions_corrigees), 1L)
  expect_identical(as.character(ligne_edition()$license), "Licence C")
  expect_identical(as.character(ligne_edition()$attribution), "Attribution B")
  v2t_verifier(s$con, rA_z, v2t_tous)

  # Republier la même forme à jour : aucun changement, reçu sans édition.
  recu_z2 <- publier_forme_v2(s$con, rA_z$chemin, hash_attendu = rA_z$hash)
  expect_true(isTRUE(recu_z2$deja_publie))
  expect_identical(nrow(recu_z2$editions_corrigees), 0L)
})

test_that("édition publiée : dates différentes = refus bruyant et rollback des corrections", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  base_src <- rbind(
    v2t_version("alpha_source", "2024-01", observation_date = "2024-01-01",
                publication_date = "2024-01-15", license = "Licence A",
                attribution = "Attribution A"),
    v2t_version("beta_source", "2024-01", observation_date = "2024-02-01",
                publication_date = "2024-02-15", license = "Licence A",
                attribution = "Attribution A"))
  modif_attr <- base_src
  modif_attr$attribution[1] <- "Attribution B"
  obs_diff <- modif_attr
  obs_diff$observation_date[2] <- as.Date("2024-03-01")
  pub_diff <- modif_attr
  pub_diff$publication_date[2] <- as.Date("2024-03-15")
  desc_base <- v2t_desc_complet(v2t_desc("densite"), sources = base_src,
                                source_sets = list(c(1L, 2L)))
  desc_obs <- v2t_desc_complet(v2t_desc("densite"), sources = obs_diff,
                               source_sets = list(c(1L, 2L)))
  desc_pub <- v2t_desc_complet(v2t_desc("densite"), sources = pub_diff,
                               source_sets = list(c(1L, 2L)))
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(list(desc_base, desc_obs, desc_pub)))
  cellules <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(as.numeric(1:6), rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  r0 <- ecrire_forme_commune(cellules, desc_base, v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, r0$chemin, hash_attendu = r0$hash)
  lire_editions <- function() DBI::dbGetQuery(s$con, paste0(
    "SELECT source_id, vintage_id, observation_date::text AS od, ",
    "publication_date::text AS pd, license, attribution ",
    "FROM source_version ORDER BY source_id"))
  avant_editions <- lire_editions()
  expect_identical(as.character(avant_editions$od),
                   c("2024-01-01", "2024-02-01"))
  avant_resource <- DBI::dbGetQuery(s$con,
    "SELECT * FROM resource WHERE resource_id = 'densite'")

  # La première source serait corrigée, la seconde a une date d'observation
  # différente : le refus annule aussi la correction de la première.
  r_obs <- ecrire_forme_commune(
    cellules, desc_obs, v2t_tous, v2t_types_tous, rep)
  expect_error(publier_forme_v2(s$con, r_obs$chemin),
               "source_version incohérente")
  expect_error(publier_forme_v2(s$con, r_obs$chemin, dry_run = TRUE),
               "source_version incohérente")
  expect_identical(lire_editions(), avant_editions)
  expect_identical(DBI::dbGetQuery(s$con,
    "SELECT * FROM resource WHERE resource_id = 'densite'"), avant_resource)
  v2t_verifier(s$con, r0, v2t_tous)

  # Même refus pour une date de publication différente.
  r_pub <- ecrire_forme_commune(
    cellules, desc_pub, v2t_tous, v2t_types_tous, rep)
  expect_error(publier_forme_v2(s$con, r_pub$chemin),
               "source_version incohérente")
  expect_identical(lire_editions(), avant_editions)
  expect_identical(DBI::dbGetQuery(s$con,
    "SELECT * FROM resource WHERE resource_id = 'densite'"), avant_resource)
  v2t_verifier(s$con, r0, v2t_tous)
})

test_that("dry-run d'une correction d'édition annonce les corrections sans rien écrire", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  src_x <- v2t_version("source_dry", "2024-01", observation_date = "2024-01-01",
                       license = "Licence A", attribution = "Attribution A")
  src_y <- v2t_version("source_dry", "2024-01", observation_date = "2024-01-01",
                       license = "Licence B", attribution = "Attribution B")
  desc_x <- v2t_desc_complet(v2t_desc("densite"), sources = src_x)
  desc_y <- v2t_desc_complet(v2t_desc("densite"), sources = src_y)
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(list(desc_x, desc_y)))
  cellules <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(as.numeric(1:6), rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  r_x <- ecrire_forme_commune(cellules, desc_x, v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, r_x$chemin, hash_attendu = r_x$hash)
  etat <- function() list(
    versions = DBI::dbGetQuery(s$con, paste0(
      "SELECT source_version_id, source_id, vintage_id, ",
      "observation_date::text AS od, publication_date::text AS pd, ",
      "license, attribution FROM source_version ORDER BY source_version_id")),
    ressources = DBI::dbGetQuery(s$con, paste0(
      "SELECT resource_id, target_set_id, content_hash, reference_version, ",
      "row_count, element_count FROM resource ORDER BY resource_id")),
    cellules = DBI::dbGetQuery(s$con, paste0(
      "SELECT resource_id, target_set_id, coordinate::text AS c, ",
      "\"values\"::text AS v, statuses::text AS s, ",
      "source_set_ids::text AS ids FROM cell ORDER BY resource_id, c")),
    jeux = DBI::dbGetQuery(s$con, paste0(
      "SELECT source_set_id, source_version_id FROM source_set_member ",
      "ORDER BY 1, 2")))
  avant <- etat()
  r_y <- ecrire_forme_commune(cellules, desc_y, v2t_tous, v2t_types_tous, rep)
  sortie <- capture.output(
    recu <- publier_forme_v2(s$con, r_y$chemin, dry_run = TRUE))
  expect_true(isTRUE(recu$dry_run))
  expect_false(isTRUE(recu$deja_publie))
  expect_identical(nrow(recu$editions_corrigees), 1L)
  expect_identical(recu$editions_corrigees$source_id, "source_dry")
  expect_identical(recu$editions_corrigees$vintage_id, "2024-01")
  expect_true(any(grepl("(source_dry, 2024-01)", sortie, fixed = TRUE)))
  expect_identical(etat(), avant)
  # La publication réelle applique ensuite exactement cette correction.
  recu2 <- publier_forme_v2(s$con, r_y$chemin, hash_attendu = r_y$hash)
  expect_identical(nrow(recu2$editions_corrigees), 1L)
  expect_identical(as.character(DBI::dbGetQuery(s$con, paste0(
    "SELECT license FROM source_version WHERE source_id = 'source_dry'"))$license),
    "Licence B")
  expect_identical(as.character(DBI::dbGetQuery(s$con, paste0(
    "SELECT attribution FROM source_version ",
    "WHERE source_id = 'source_dry'"))$attribution), "Attribution B")
  v2t_verifier(s$con, r_y, v2t_tous)
})

test_that("chemin rapide exige aussi target_set_id et reference_version égaux", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  desc_base <- v2t_desc_complet()
  withr::local_envvar(LUSK_CONTENU_V2_DIR = v2t_contenu_fixture(list(desc_base)))
  cellules <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(as.numeric(1:6), rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  r1 <- ecrire_forme_commune(cellules, desc_base, v2t_tous, v2t_types_tous, rep)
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
  desc_base <- v2t_desc_complet()
  desc_part <- v2t_desc_complet(v2t_desc("part_passoires"),
                                sources = v2t_sources2,
                                source_sets = list(c(1L, 2L)))
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(list(desc_base, desc_part)))
  mk <- function(valeurs) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(valeurs, rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  r1 <- ecrire_forme_commune(mk(as.numeric(1:6)), desc_base, v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  # Jeu orphelin (aucun membre) au prochain id libre vu depuis les membres :
  # l'ancien calcul (max sur la jointure des membres) le réallouerait.
  orphelin <- as.integer(DBI::dbGetQuery(s$con, paste0(
    "SELECT COALESCE(max(source_set_id), 0) + 1 AS n FROM source_set"))$n)
  DBI::dbExecute(s$con, sprintf("INSERT INTO source_set VALUES (%d)", orphelin))
  r2 <- ecrire_forme_commune(
    mk(as.numeric(11:16)),
    desc_part,
    v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, r2$chemin)
  v2t_verifier(s$con, r2, v2t_tous)
  reste <- as.integer(DBI::dbGetQuery(s$con, sprintf(
    "SELECT count(*)::int n FROM source_set WHERE source_set_id = %d", orphelin))$n)
  expect_identical(reste, 1L)
})

test_that("bords float8 : -0, 5e-324, xmax, 1e308, 1/3 identiques après base", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  desc_densite <- v2t_desc_complet(v2t_desc("densite"))
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(list(desc_densite)))
  bords <- c(-0.0, 5e-324, .Machine$double.xmax, 1e308, 1/3, 2.5)
  cellules <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(bords, rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  r1 <- ecrire_forme_commune(cellules, desc_densite,
                             v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  lu <- v2t_verifier(s$con, r1, v2t_tous)
  expect_identical(lu$forme$valeurs[1, ], c(bords, rep(NA_real_, 7)))
})

test_that("la table réelle des libellés refuse un identifiant de fixture absent", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  # Aucune table fixture : la garde lit la table réelle d'app.
  withr::local_envvar(LUSK_CONTENU_V2_DIR = NA)
  desc <- v2t_desc_complet(v2t_desc(
    "distribution_dpe",
    axes = list(list(name = "classe_dpe", keys = c("A", "Z")))))
  cellules <- v2t_avec_jeu(tibble::tibble(
    cible = rep(v2t_tous, 2), type = rep(v2t_types_tous, 2),
    classe_dpe = rep(c("A", "Z"), each = length(v2t_tous)),
    valeur = c(as.numeric(1:6), rep(NA_real_, 7),
               as.numeric(7:12), rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7),
               rep("measured", 6), rep("not_available", 7))))
  r <- ecrire_forme_commune(cellules, desc, v2t_tous, v2t_types_tous, rep)
  expect_error(publier_forme_v2(s$con, r$chemin),
               "clé « classe_dpe:Z »", fixed = TRUE)
  expect_identical(as.integer(DBI::dbGetQuery(s$con,
    "SELECT count(*)::int n FROM resource")$n), 0L)
})

test_that("publishes concurrents sérialisés : le second attend le verrou, les deux réussissent", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  src_b <- v2t_version("source_concurrente", "v2")
  desc_a <- v2t_desc_complet()
  desc_b <- v2t_desc_complet(v2t_desc("part_passoires"), sources = src_b)
  contenu <- v2t_contenu_fixture(list(desc_a, desc_b))
  withr::local_envvar(LUSK_CONTENU_V2_DIR = contenu)
  mk <- function(valeurs) v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(valeurs, rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  rA <- ecrire_forme_commune(mk(as.numeric(1:6)), desc_a, v2t_tous, v2t_types_tous, rep)
  rB <- ecrire_forme_commune(
    mk(as.numeric(21:26)),
    desc_b,
    v2t_tous, v2t_types_tous, rep)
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
            PGPASSFILE = Sys.getenv("PGPASSFILE"),
            LUSK_CONTENU_V2_DIR = contenu))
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
    "WHERE resource_id = 'part_passoires'"))$n), 0L)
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

test_that("publish-reference : aller-retour exact, dry-run, chemin rapide", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  f1 <- v2t_fichier_reference(rep)
  attendu <- v2t_reference_attendue(f1$chemin)

  # Dry-run : lectures et gardes sous le verrou, puis annulation — le
  # schéma installé reste sans référence.
  recu_sec <- publier_reference_v2(s$con, f1$chemin, f1$descripteur_chemin,
                                  hash_attendu = f1$hash, dry_run = TRUE)
  expect_true(isTRUE(recu_sec$dry_run))
  expect_false(isTRUE(recu_sec$deja_publie))
  expect_identical(as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM reference_info")$n), 0L)
  expect_identical(as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM territory")$n), 0L)
  expect_identical(as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM target_set")$n), 0L)
  expect_identical(as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM target_set_member")$n), 0L)

  recu <- publier_reference_v2(s$con, f1$chemin, f1$descripteur_chemin,
                              hash_attendu = f1$hash)
  expect_false(isTRUE(recu$deja_publie))
  expect_identical(recu$reference_version, attendu$descripteur$reference_version)
  expect_identical(recu$ressources_perimees, 0L)

  lu <- lire_reference_publiee_v2(s$con)
  expect_identical(lu, attendu)
  expect_identical(lu$territoires, attendu$territoires)
  expect_identical(lu$descripteur$sets, attendu$descripteur$sets)
  expect_true(is.na(lu$territoires$epci_id[
    lu$territoires$territory_id == "29083" &
      lu$territoires$territory_type == "commune"]))
  # Les sept appartenances (#1397 PR2) : aller-retour fichier ↔ base
  # identique, tranche comprise — commune codée, commune hors AAV/UU
  # (codes NA, catégories portées), non-commune à NA partout.
  expect_identical(names(lu$territoires), reference_v2_colonnes())
  for (colonne_app in COLONNES_APPARTENANCES) {
    expect_identical(lu$territoires[[colonne_app]],
                     attendu$territoires[[colonne_app]])
  }
  hors <- lu$territoires[lu$territoires$territory_id == "22002", ]
  expect_true(is.na(hors$aav_id) && identical(hors$aav_category_code, "30") &&
              is.na(hors$uu_id) && identical(hors$uu_category_code, "H"))

  # Singleton reference_info + comptes cohérents avec le fichier.
  info <- DBI::dbGetQuery(s$con, "SELECT id, version FROM reference_info")
  expect_identical(nrow(info), 1L)
  expect_identical(as.integer(info$id), 1L)
  expect_identical(as.character(info$version),
                   attendu$descripteur$reference_version)
  expect_identical(as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM territory")$n), 16L)
  expect_identical(as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM target_set")$n), 8L)
  expect_identical(as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM target_set_member")$n),
    sum(vapply(attendu$descripteur$sets, function(j) length(j$membres), 0L)))
  # #1399 PR2 : les huit Ensembles vivent en base, exactement ceux de la
  # constante portée (REFERENCE_V2_SETS_REQUIS — jamais une liste recopiée
  # dans ce fichier) ; chaque jeu par type ne contient que son type, et
  # l'union compte le même nombre par type que le fichier.
  slugs_db <- DBI::dbGetQuery(s$con, "SELECT set_id FROM target_set")$set_id
  expect_identical(sort(as.character(slugs_db)),
                   sort(REFERENCE_V2_SETS_REQUIS))
  comptes_db <- DBI::dbGetQuery(s$con, paste0(
    "SELECT ts.set_id AS set_id, t.territory_type AS territory_type, ",
    "count(*)::int AS n FROM target_set_member m ",
    "JOIN target_set ts ON ts.target_set_id = m.target_set_id ",
    "JOIN territory t ON t.reference_position = m.reference_position ",
    "GROUP BY ts.set_id, t.territory_type"))
  nb_type_fichier <- function(tp) {
    as.integer(sum(attendu$territoires$territory_type == tp))
  }
  for (type_jeu in REFERENCE_V2_TYPES) {
    slug <- unname(REFERENCE_V2_SLUG_PAR_TYPE[[type_jeu]])
    lignes <- comptes_db[comptes_db$set_id == slug, , drop = FALSE]
    expect_identical(sort(unique(as.character(lignes$territory_type))),
                     type_jeu, info = slug)
    expect_identical(as.integer(lignes$n[[1]]), nb_type_fichier(type_jeu),
                     info = slug)
    lignes_union <- comptes_db[comptes_db$set_id == "tous_territoires" &
                                 comptes_db$territory_type == type_jeu, ]
    expect_identical(as.integer(lignes_union$n[[1]]),
                     nb_type_fichier(type_jeu),
                     info = paste0("tous_territoires/", type_jeu))
  }
  # Contrat par type en base (#1399) : une ligne zonage porte son code
  # verbatim et NULL partout ailleurs — département et EPCI compris
  # (décision propriétaire 2026-12-11) ; identité = le couple (type, id),
  # le bv 22001 coexiste avec la commune 22001.
  terr_db <- lu$territoires
  lignes_zonage <- terr_db[terr_db$territory_type %in% v2t_types_zonage, ,
                           drop = FALSE]
  expect_gt(nrow(lignes_zonage), 0L)
  for (colonne_nulle in c("department_id", "epci_id", "density_class_code",
                          "littoral_code", COLONNES_APPARTENANCES)) {
    expect_true(all(is.na(lignes_zonage[[colonne_nulle]])),
                info = colonne_nulle)
  }
  expect_true(all(nzchar(lignes_zonage$name)))
  expect_true(any(lignes_zonage$territory_type == "bv" &
                    lignes_zonage$territory_id == "22001"))
  expect_true(any(terr_db$territory_type == "commune" &
                    terr_db$territory_id == "22001"))
  # Décision propriétaire #1399 : publish-reference accepte un niveau
  # qu'aucune ressource ne sert encore — les trois Ensembles zonage
  # existent alors qu'aucune ressource n'est publiée dans ce schéma.
  expect_identical(as.integer(DBI::dbGetQuery(
    s$con, "SELECT count(*)::int n FROM resource")$n), 0L)
  expect_true(all(unname(REFERENCE_V2_SLUG_PAR_TYPE[v2t_types_zonage]) %in%
                    as.character(slugs_db)))

  # Chemin rapide : même fichier, aucun changement dans les tables.
  avant <- v2t_dump_reference(s$con)
  recu2 <- publier_reference_v2(s$con, f1$chemin, f1$descripteur_chemin,
                               hash_attendu = f1$hash)
  expect_true(isTRUE(recu2$deja_publie))
  expect_identical(v2t_dump_reference(s$con), avant)
  expect_identical(lire_reference_publiee_v2(s$con), attendu)

  # Dry-run d'un CHANGEMENT après publication réelle : le dump complet —
  # jeux de cibles et membres compris — reste inchangé.
  f2sec <- v2t_fichier_reference(rep, nom_22001 = "Allineuc-sur-Mer")
  recu_sec2 <- publier_reference_v2(s$con, f2sec$chemin,
                                   f2sec$descripteur_chemin, dry_run = TRUE)
  expect_true(isTRUE(recu_sec2$dry_run))
  expect_false(isTRUE(recu_sec2$deja_publie))
  expect_identical(recu_sec2$ressources_perimees, 0L)
  expect_identical(v2t_dump_reference(s$con), avant)
})

test_that("publish-reference : les refus laissent la référence vivante intacte", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  f1 <- v2t_fichier_reference(rep)
  publier_reference_v2(s$con, f1$chemin, f1$descripteur_chemin,
                      hash_attendu = f1$hash)
  avant <- v2t_dump_reference(s$con)

  expect_error(publier_reference_v2(
    s$con, f1$chemin, f1$descripteur_chemin,
    hash_attendu = paste(rep("0", 64), collapse = "")), "hash")
  expect_identical(v2t_dump_reference(s$con), avant)

  faux_v <- v2t_fichier_reference_falsifie(
    f1, function(d) {
      d$reference_version <- paste(rep("0", 64), collapse = ""); d
    }, file.path(rep, "faux-version"))
  expect_error(publier_reference_v2(s$con, faux_v$chemin,
                                    faux_v$descripteur_chemin),
               "reference_version incohérente")
  expect_identical(v2t_dump_reference(s$con), avant)

  faux_m <- v2t_fichier_reference_falsifie(
    f1, function(d) {
      d$sets[[2]]$members <- c(d$sets[[2]]$members, 99999L); d
    }, file.path(rep, "faux-membre"))
  expect_error(publier_reference_v2(s$con, faux_m$chemin,
                                    faux_m$descripteur_chemin),
               "hors de la référence")
  expect_identical(v2t_dump_reference(s$con), avant)

  # Garde des slugs : un jeu hors fichier référencé par une ligne
  # resource (construit ici : id frais, un membre, une ressource).
  extra_id <- v2_prochain_id(s$con, "target_set", "target_set_id")
  expect_identical(extra_id, 9L)
  DBI::dbExecute(s$con, sprintf(paste0(
    "INSERT INTO target_set (target_set_id, set_id) ",
    "VALUES (%d, 'ancien_jeu')"), extra_id))
  DBI::dbExecute(s$con, sprintf(paste0(
    "INSERT INTO target_set_member (target_set_id, set_position, ",
    "reference_position) VALUES (%d, 0, 0)"), extra_id))
  DBI::dbExecute(s$con, sprintf(paste0(
    "INSERT INTO resource (resource_id, target_set_id, descriptor, ",
    "content_hash, reference_version, row_count, element_count) ",
    "VALUES ('ressource_extra', %d, '{}'::jsonb, '%s', ",
    "'ancienne-version', 1, 1)"),
    extra_id, paste(rep("0", 64), collapse = "")))
  avant_garde <- v2t_dump_reference(s$con)
  f2 <- v2t_fichier_reference(rep, nom_22001 = "Allineuc-sur-Mer")
  expect_error(publier_reference_v2(s$con, f2$chemin, f2$descripteur_chemin),
               "ancien_jeu")
  expect_identical(v2t_dump_reference(s$con), avant_garde)

  # Le même slug, désréférencé : il disparaît avec le remplacement.
  DBI::dbExecute(s$con,
                 "DELETE FROM resource WHERE resource_id = 'ressource_extra'")
  recu2 <- publier_reference_v2(s$con, f2$chemin, f2$descripteur_chemin)
  expect_false(isTRUE(recu2$deja_publie))
  slugs <- DBI::dbGetQuery(s$con,
                           "SELECT set_id FROM target_set")$set_id
  expect_false("ancien_jeu" %in% as.character(slugs))
  expect_identical(lire_reference_publiee_v2(s$con),
                   v2t_reference_attendue(f2$chemin))
})

test_that("publish-reference : un échec en pleine transaction annule tout", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  f1 <- v2t_fichier_reference(rep)
  publier_reference_v2(s$con, f1$chemin, f1$descripteur_chemin)
  avant <- v2t_dump_reference(s$con)
  DBI::dbExecute(s$con, paste(
    "CREATE OR REPLACE FUNCTION v2t_boum_ref() RETURNS trigger AS $$",
    "BEGIN RAISE EXCEPTION 'sabotage test'; END; $$ LANGUAGE plpgsql"))
  DBI::dbExecute(s$con, paste(
    "CREATE TRIGGER v2t_sabotage_ref BEFORE INSERT ON territory",
    "FOR EACH ROW EXECUTE FUNCTION v2t_boum_ref()"))
  f2 <- v2t_fichier_reference(rep, nom_22001 = "Allineuc-sur-Mer")
  expect_error(publier_reference_v2(s$con, f2$chemin, f2$descripteur_chemin),
               "sabotage test")
  DBI::dbExecute(s$con, "DROP TRIGGER IF EXISTS v2t_sabotage_ref ON territory")
  DBI::dbExecute(s$con, "DROP FUNCTION IF EXISTS v2t_boum_ref()")
  expect_identical(v2t_dump_reference(s$con), avant)
  expect_identical(lire_reference_publiee_v2(s$con),
                   v2t_reference_attendue(f1$chemin))
})

test_that("changement de version : la ressource publiée est périmée, intacte", {
  s <- nouveau_schema_v2t(); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  desc_base <- v2t_desc_complet()
  withr::local_envvar(LUSK_CONTENU_V2_DIR = v2t_contenu_fixture(list(desc_base)))
  ids_avant <- DBI::dbGetQuery(s$con, paste0(
    "SELECT set_id, target_set_id FROM target_set ORDER BY target_set_id"))
  map_avant <- stats::setNames(as.integer(ids_avant$target_set_id),
                               as.character(ids_avant$set_id))
  max_avant <- max(map_avant)

  cellules <- v2t_avec_jeu(tibble::tibble(
    cible = v2t_tous, type = v2t_types_tous,
    valeur = c(as.numeric(1:6), rep(NA_real_, 7)),
    statut = c(rep("measured", 6), rep("not_available", 7))))
  r1 <- ecrire_forme_commune(cellules, desc_base, v2t_tous, v2t_types_tous, rep)
  publier_forme_v2(s$con, r1$chemin)
  ligne_resource <- function() DBI::dbGetQuery(s$con, paste0(
    "SELECT resource_id, target_set_id, content_hash, ",
    "reference_version FROM resource WHERE resource_id = 'densite'"))
  avant_res <- ligne_resource()
  expect_identical(as.character(avant_res$reference_version), "test-v1")

  f1 <- v2t_fichier_reference(rep)
  recu <- publier_reference_v2(s$con, f1$chemin, f1$descripteur_chemin)
  expect_identical(recu$ressources_perimees, 1L)
  # La ligne resource survit telle quelle, FK comprise.
  expect_identical(ligne_resource(), avant_res)

  ids_apres <- DBI::dbGetQuery(s$con, paste0(
    "SELECT set_id, target_set_id FROM target_set ORDER BY target_set_id"))
  map_apres <- stats::setNames(as.integer(ids_apres$target_set_id),
                               as.character(ids_apres$set_id))
  expect_identical(unname(map_apres[names(map_avant)]), unname(map_avant))
  nouveaux <- setdiff(names(map_apres), names(map_avant))
  expect_length(nouveaux, 0L)
  expect_true(all(map_apres[nouveaux] > max_avant))
  expect_identical(anyDuplicated(unname(map_apres)), 0L)
  expect_identical(lire_reference_publiee_v2(s$con),
                   v2t_reference_attendue(f1$chemin))

  # Republier le fichier aligné sur l'ancienne référence refuse.
  expect_error(publier_forme_v2(s$con, r1$chemin), "référence")
  expect_identical(ligne_resource(), avant_res)
})

test_that("publish-reference : ids pré-positionnés hors ordre, lecture canonique", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()
  f1 <- v2t_fichier_reference(rep)
  canon <- lire_reference_v2(f1$chemin)
  attendu <- v2t_reference_attendue(f1$chemin)

  # État vivant pré-positionné : mêmes territoires et mêmes membres que
  # le fichier, mais ids alloués dans un ordre NON canonique (communes
  # avant tous_territoires, region avant epci/departements).
  pre <- list(list(set_id = "communes", target_set_id = 1L),
              list(set_id = "tous_territoires", target_set_id = 2L),
              list(set_id = "region", target_set_id = 3L),
              list(set_id = "epci", target_set_id = 4L),
              list(set_id = "departements", target_set_id = 5L))
  v2_executer(s$con, "INSERT INTO reference_info (id, version) VALUES (1, $1)",
              list("pre-seed"))
  DBI::dbWriteTable(s$con, "territory", canon$territoires,
                    append = TRUE, row.names = FALSE)
  for (p in pre) {
    v2_executer(s$con, paste0(
      "INSERT INTO target_set (target_set_id, set_id) VALUES ($1, $2)"),
      list(as.integer(p$target_set_id), p$set_id))
  }
  membres_par_slug <- stats::setNames(
    lapply(canon$descripteur$sets, `[[`, "membres"),
    vapply(canon$descripteur$sets, `[[`, "", "set_id"))
  # Les membres sont des positions (format 2) : portées telles quelles.
  lignes_pre <- do.call(rbind, lapply(pre, function(p) {
    m <- membres_par_slug[[p$set_id]]
    data.frame(target_set_id = as.integer(p$target_set_id),
               set_position = seq.int(0L, length(m) - 1L),
               reference_position = as.integer(m),
               stringsAsFactors = FALSE)
  }))
  rownames(lignes_pre) <- NULL
  DBI::dbWriteTable(s$con, "target_set_member", lignes_pre,
                    append = TRUE, row.names = FALSE)

  recu <- publier_reference_v2(s$con, f1$chemin, f1$descripteur_chemin,
                              hash_attendu = f1$hash)
  expect_false(isTRUE(recu$deja_publie))
  # Les ids pré-positionnés survivent tels quels…
  ids <- DBI::dbGetQuery(s$con, paste0(
    "SELECT set_id, target_set_id FROM target_set ",
    "ORDER BY target_set_id"))
  map_ids <- stats::setNames(as.integer(ids$target_set_id),
                             as.character(ids$set_id))
  expect_identical(unname(map_ids[c("communes", "tous_territoires", "region",
                                    "epci", "departements")]),
                   c(1L, 2L, 3L, 4L, 5L))
  # #1399 PR2 : les Ensembles zonage absents du pré-positionnement sont
  # alloués frais (jamais un id réutilisé), dans l'ordre canonique des
  # slugs du fichier — aav, uu, bv après les cinq administratifs.
  slugs_zonage <- unname(REFERENCE_V2_SLUG_PAR_TYPE[v2t_types_zonage])
  expect_identical(unname(map_ids[slugs_zonage]), c(6L, 7L, 8L))
  # …mais le lecteur rend les ensembles dans l'ordre canonique des slugs
  # et la version recalculée (définie sur cet ordre) passe telle quelle.
  lu <- lire_reference_publiee_v2(s$con)
  expect_identical(lu, attendu)
  expect_identical(vapply(lu$descripteur$sets, `[[`, "", "set_id"),
                   REFERENCE_V2_SETS_REQUIS)
})

test_that("publish-reference refuse un schéma non installé, sans aucun DDL", {
  v2_garde_locale()
  schema <- paste0("v2t_1407_", gsub("[^a-z0-9]", "",
                                tolower(basename(tempfile("")))))
  admin <- v2_connexion_test("public")
  DBI::dbExecute(admin, DBI::SQL(paste0("CREATE SCHEMA ",
                                        DBI::dbQuoteIdentifier(admin, schema))))
  DBI::dbDisconnect(admin)
  con <- v2_connexion_test(schema)
  s <- list(schema = schema, con = con)
  on.exit(supprimer_schema_v2t(s))
  f1 <- v2t_fichier_reference(v2t_repertoire())
  expect_error(publier_reference_v2(con, f1$chemin, f1$descripteur_chemin),
               "schéma v2 non installé")
  tables <- DBI::dbGetQuery(con, paste0(
    "SELECT table_name FROM information_schema.tables ",
    "WHERE table_schema = current_schema()"))
  expect_identical(nrow(tables), 0L)
})

test_that("logement/prix/dpe (#1361 PR2, #1424 S7 P2) : les 7 formes des trois agrégats, aller-retour exact fichier contre base", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()

  # Même composition que la cible forme_<id> du graphe (PR2) : les agregats
  # du fixture commité (les trois sous-agrégats S7 P2), le jeu lu dans le
  # fichier de référence mini (via lire_reference_v2_jeu), la table des
  # vintages de CHAQUE agrégat, le builder de chaque ressource PAR SYMBOLE,
  # puis l'écrivain unique. La référence mini couvre exactement les 11
  # territoires du fixture (6 communes, 2 EPCI, 2 départements, région) et
  # vient du seam partagé `reference_v2_minimale_test`
  # (helper-reference-canonique.R, celui de `fixture_ressources_logement`) :
  # aucun fixture de référence propre à ce fichier.
  fx <- load_fixture_logement()
  squelette <- squelette_canonique_depuis_communes_test(
    fx$communes, fx$communes$logements)
  agregats_stock <- construire_agregats_logement_stock(fx$communes, squelette)
  agregats_dpe <- construire_agregats_dpe(fx$dpe, squelette)
  agregats_prix <- construire_agregats_prix_dvf(fx$transactions, squelette)
  f_ref <- reference_v2_minimale_test(agregats_stock, repertoire = rep)
  publier_reference_v2(s$con, f_ref$chemin, f_ref$descripteur_chemin,
                       hash_attendu = f_ref$hash)
  jeu <- lire_reference_v2_jeu(f_ref$chemin)
  agregats_par_ressource <- list(
    agregats_stock = agregats_stock, agregats_dpe = agregats_dpe,
    agregats_prix = agregats_prix,
    vintages_stock = vintages_depuis_manifest(sources_pour(
      registre_agregats()[["logement_stock"]]$sources)),
    vintages_dpe = vintages_dpe(),
    vintages_prix = vintages_depuis_manifest(sources_pour(
      registre_agregats()[["prix_dvf"]]$sources)))

  builders <- list(
    mix_logements = ressource_mix_logements,
    statut = ressource_statut,
    age_du_bati = ressource_age_du_bati,
    type = ressource_type,
    part_passoires = ressource_part_passoires,
    distribution_dpe = ressource_distribution_dpe,
    prix_m2 = ressource_prix_m2
  )
  # Chaque ressource réelle des trois agrégats : fichier relu contre base
  # relue — forme alignée identique (identical()), descripteur canoniquement
  # égal, hash de contenu égal (v2t_verifier, l'égalité §7 du fichier). Les
  # refus/idempotence/rollback sont prouvés par le palier fondation
  # ci-dessus — pas dupliqués ici.
  ids_7 <- c(ids_ressources_registre("logement_stock"),
             ids_ressources_registre("dpe"),
             ids_ressources_registre("prix_dvf"))
  for (id in ids_7) {
    res <- builders[[id]](agregats_pour_ressource(agregats_par_ressource, id),
                          jeu,
                          vintages_pour_ressource(agregats_par_ressource, id))
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles, repertoire = rep)
    expect_identical(recu$resource_id, id)
    publier_forme_v2(s$con, recu$chemin, hash_attendu = recu$hash)
    v2t_verifier(s$con, recu, jeu$ordre_cibles, jeu$types_cibles)
  }

  # #1399 PR2 : la référence mini porte les zonages (helper PR1) — la
  # forme relue en base porte leurs slots `not_available` sans nombre.
  v2t_non_rempli_zonages(lire_ressource_v2(s$con, "mix_logements"),
                         jeu$types_cibles)

  publiees <- DBI::dbGetQuery(s$con, paste0(
    "SELECT resource_id FROM resource ORDER BY resource_id"))
  expect_identical(as.character(publiees$resource_id),
                   sort(ids_7))
})

test_that("démographie (#1359 PR2) : les 7 formes du producteur, aller-retour exact fichier contre base", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()

  # Même composition que la cible forme_<id> du graphe (PR2) : les agregats
  # du fixture commité (`construire_agregats_population(load_fixture())` — la sortie
  # couche 1 que le target `agregats_population` calcule par symbole sur
  # `brut_population`), le jeu lu dans le fichier de référence mini (via
  # lire_reference_v2_jeu), la table des vintages du thème, le builder de
  # chaque ressource PAR SYMBOLE, puis l'écrivain unique. La référence mini
  # couvre exactement les 9 territoires du fixture (4 communes, 2 EPCI,
  # 2 départements, région) et vient du seam partagé
  # `reference_v2_minimale_test` (helper-reference-canonique.R, celui de
  # `population_v2_fixture`) : aucun fixture de référence propre à ce
  # fichier.
  fx <- load_fixture()
  agregats <- construire_agregats_population(
    fx, squelette_canonique_depuis_communes_test(fx, fx$population))
  f_ref <- reference_v2_minimale_test(agregats, repertoire = rep)
  publier_reference_v2(s$con, f_ref$chemin, f_ref$descripteur_chemin,
                       hash_attendu = f_ref$hash)
  jeu <- lire_reference_v2_jeu(f_ref$chemin)
  vintages <- vintages_depuis_manifest(sources_pour(registre_agregats()[["population"]]$sources))

  builders <- list(
    densite = ressource_densite,
    structure_age = ressource_structure_age,
    evolution_population = ressource_evolution_population,
    taille_menages = ressource_taille_menages,
    taux_solde_naturel = ressource_taux_solde_naturel,
    taux_solde_migratoire = ressource_taux_solde_migratoire,
    population = ressource_population
  )
  # Chaque ressource réelle du producteur : fichier relu contre base relue —
  # forme alignée identique (identical()), descripteur canoniquement égal,
  # hash de contenu égal, reference_version égale (v2t_verifier, l'égalité
  # §7 du fichier). Les refus/idempotence/rollback sont prouvés par le
  # palier fondation ci-dessus — pas dupliqués ici.
  resultats <- list()
  for (id in ids_ressources_registre("population")) {
    res <- builders[[id]](agregats, jeu, vintages)
    resultats[[id]] <- res
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles, repertoire = rep)
    expect_identical(recu$resource_id, id)
    publier_forme_v2(s$con, recu$chemin, hash_attendu = recu$hash)
    v2t_verifier(s$con, recu, jeu$ordre_cibles, jeu$types_cibles)
  }

  # Les faits démographie propres à ce palier, au-delà de l'égalité
  # fichier ↔ base : `population` est la ressource VALEUR à axe `annee`
  # (trois millésimes sur le fixture), et les composables à différence
  # portent des numérateurs NÉGATIFS mesurés (déclin, soldes négatifs —
  # Q1 du #1359), que ni l'écrivain ni la publication ne refusent.
  pop <- resultats$population
  expect_false(pop$descripteur$composable)
  expect_identical(pop$descripteur$axes,
                   list(list(name = "annee",
                             keys = c("1968", "2017", "2023"))))
  expect_named(pop$cellules, c("cible", "type", "annee", "valeur", "statut", "jeu"))
  for (id in c("evolution_population", "taux_solde_naturel",
               "taux_solde_migratoire")) {
    cellules <- resultats[[id]]$cellules
    expect_true(any(cellules$statut == "measured" &
                      !is.na(cellules$numerateur) &
                      cellules$numerateur < 0),
                info = id)
  }

  # #1399 PR2 : slots zonage relus en base — `not_available`, sans nombre.
  v2t_non_rempli_zonages(lire_ressource_v2(s$con, "densite"),
                         jeu$types_cibles)

  publiees <- DBI::dbGetQuery(s$con, paste0(
    "SELECT resource_id FROM resource ORDER BY resource_id"))
  expect_identical(as.character(publiees$resource_id),
                   sort(ids_ressources_registre("population")))
})

test_that("blocs SIRENE/Flores/RP (#1360 PR2, scindés #1424 S7 P3) : les 4 formes, aller-retour exact fichier contre base", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()

  # Même composition que les cibles agregats_<bloc> / forme_<id> du graphe
  # (PR2) : chaque agrégateur couche 1b de bloc sur le fixture layer-1
  # partagé (`donnees_agregats_fixture` + `base_epci_fixture`,
  # helper-fixture-agregats.R — celui des tests PR1), les artefacts
  # épinglés explicites, le jeu lu dans le fichier de référence mini (via
  # lire_reference_v2_jeu), la table des vintages de CHAQUE bloc (sirene
  # partagée éco+structure), le builder de chaque ressource PAR SYMBOLE
  # sur SON agrégat de bloc, puis l'écrivain unique. La référence mini
  # couvre exactement les 9 territoires du fixture (4 communes,
  # 2 EPCI, 2 départements, région) et vient du seam partagé
  # `reference_v2_minimale_test` : les agregats des blocs ne portent pas
  # `nom` (PR1 les a restreints aux comptes), le squelette PARTAGÉ le
  # dérive de la même base EPCI (poids n_etablissements du bloc éco) —
  # aucun fixture de référence propre à ce fichier.
  donnees <- donnees_agregats_fixture()
  squelette <- squelette_canonique_depuis_base_test(base_epci_fixture)
  agregats_par_bloc <- list(
    eco_activites = construire_agregats_eco_activites(
      donnees$sirene_snapshot, base_epci_fixture, artefact_egss(),
      squelette = squelette),
    structure_etablissements = construire_agregats_structure_etablissements(
      donnees$sirene_snapshot, base_epci_fixture, artefact_naf_a17(),
      squelette = squelette),
    effectifs_salaries = construire_agregats_effectifs_salaries(
      donnees, base_epci_fixture, squelette = squelette),
    chomage = construire_agregats_chomage(
      donnees$rp_chomage, base_epci_fixture, squelette = squelette))
  agregats_eco <- agregats_par_bloc$eco_activites
  communes_ref <- dplyr::transmute(
    base_epci_fixture,
    code = CODGEO, nom = LIBGEO, departement = DEP, epci = EPCI,
    nom_epci = LIBEPCI,
    n_etablissements = agregats_eco$n_etablissements[match(
      CODGEO, agregats_eco$code)])
  territoires_ref <- squelette_territoires(communes_ref,
                                           poids = "n_etablissements")
  expect_identical(sort(as.character(territoires_ref$code)),
                   sort(as.character(agregats_eco$code)))
  f_ref <- reference_v2_minimale_test(territoires_ref, repertoire = rep)
  publier_reference_v2(s$con, f_ref$chemin, f_ref$descripteur_chemin,
                       hash_attendu = f_ref$hash)
  jeu <- lire_reference_v2_jeu(f_ref$chemin)

  builders <- list(
    effectifs_salaries = ressource_effectifs_salaries,
    chomage = ressource_chomage,
    eco_activites = ressource_eco_activites,
    structure_etablissements = ressource_structure_etablissements
  )
  # Chaque ressource réelle de son bloc : fichier relu contre base relue —
  # forme alignée identique (identical()), descripteur canoniquement égal,
  # hash de contenu égal, reference_version égale (v2t_verifier, l'égalité
  # §7 du fichier). Les refus/idempotence/rollback sont prouvés par le
  # palier fondation ci-dessus — pas dupliqués ici.
  resultats <- list()
  for (id in names(builders)) {
    # Le slug du bloc EST l'id de sa ressource (un agrégat par ressource).
    vintages <- vintages_depuis_manifest(sources_pour(
      registre_agregats()[[id]]$sources), cache = "data/raw")
    res <- builders[[id]](agregats_par_bloc[[id]], jeu, vintages)
    resultats[[id]] <- res
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles, repertoire = rep)
    expect_identical(recu$resource_id, id)
    publier_forme_v2(s$con, recu$chemin, hash_attendu = recu$hash)
    v2t_verifier(s$con, recu, jeu$ordre_cibles, jeu$types_cibles)
  }

  # Les faits économie propres à ce palier, au-delà de l'égalité
  # fichier ↔ base (les nombres sont ceux épinglés bout-en-bout en PR1
  # sur le même fixture) :
  # - `effectifs_salaries` est la ressource VALEUR sans axe ; le K Flores
  #   (29002, NA + drapeau) est `suppressed` SANS nombre, la commune
  #   absente de Flores (22002, NA sans K) est `not_available` sans
  #   nombre — la distinction Q-E2 survit à l'aller-retour ;
  eff <- resultats$effectifs_salaries
  expect_false(eff$descripteur$composable)
  expect_length(eff$descripteur$axes, 0L)
  expect_named(eff$cellules, c("cible", "type", "valeur", "statut", "jeu"))
  cellule_eff <- function(code) eff$cellules[eff$cellules$cible == code, ]
  expect_identical(cellule_eff("22001")$statut, "measured")
  expect_equal(cellule_eff("22001")$valeur, 2)
  expect_identical(cellule_eff("29002")$statut, "suppressed")
  expect_true(is.na(cellule_eff("29002")$valeur))
  expect_identical(cellule_eff("22002")$statut, "not_available")
  expect_true(is.na(cellule_eff("22002")$valeur))

  # - le plancher communal `eco_activites` (22002 : 1/4 < 5) est
  #   `suppressed` SANS nombres en commune, mais ses comptes vivent dans
  #   l'EPCI mesuré (5/14, Q-E1/D1) ;
  eco <- resultats$eco_activites
  eco_22002 <- eco$cellules[eco$cellules$cible == "22002", ]
  expect_identical(eco_22002$statut, "suppressed")
  expect_true(is.na(eco_22002$numerateur) && is.na(eco_22002$denominateur))
  eco_epci <- eco$cellules[eco$cellules$cible == "200000001", ]
  expect_identical(eco_epci$statut, "measured")
  expect_equal(eco_epci$numerateur, 5)
  expect_equal(eco_epci$denominateur, 14)

  # - `structure_etablissements` porte l'axe `activite` (17 codes A17
  #   verbatim du descripteur) : le total mappé 4 de 22002 y est
  #   `suppressed` sur les 17 clés sans nombres, 22001 y mesure DE = 4/9
  #   et les clés absentes à 0 (C2 mesuré à 0) ;
  structure <- resultats$structure_etablissements
  expect_identical(structure$descripteur$axes,
                   list(list(name = "activite",
                             keys = names(VOCABULAIRE_NA17_OFFICIEL))))
  expect_named(structure$cellules,
               c("cible", "type", "activite", "numerateur", "denominateur",
                 "statut", "jeu"))
  bloc_22002 <- structure$cellules[structure$cellules$cible == "22002", ]
  expect_equal(nrow(bloc_22002), 17L)
  expect_true(all(bloc_22002$statut == "suppressed"))
  expect_true(all(is.na(bloc_22002$numerateur)))
  de_22001 <- structure$cellules[structure$cellules$cible == "22001" &
                                   structure$cellules$activite == "DE", ]
  expect_equal(de_22001$numerateur, 4)
  expect_equal(de_22001$denominateur, 9)
  c2_22001 <- structure$cellules[structure$cellules$cible == "22001" &
                                   structure$cellules$activite == "C2", ]
  expect_identical(c2_22001$statut, "measured")
  expect_equal(c2_22001$numerateur, 0)

  # #1399 PR2 : slots zonage relus en base — `not_available`, sans nombre.
  v2t_non_rempli_zonages(lire_ressource_v2(s$con, "effectifs_salaries"),
                         jeu$types_cibles)

  publiees <- DBI::dbGetQuery(s$con, paste0(
    "SELECT resource_id FROM resource ORDER BY resource_id"))
  expect_identical(as.character(publiees$resource_id),
                   sort(c("effectifs_salaries", "chomage", "eco_activites",
                          "structure_etablissements")))
})

test_that("ex-milieux (#1362 PR2, scindés #1424 S7 P5) : les 3 formes, aller-retour exact fichier contre base", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()

  # Même composition que les cibles des deux agrégats ex-milieux /
  # forme_<id> du graphe : les trois bruts sur le fixture territorial
  # OCS-GE commité des VRAIS builders bout-en-bout
  # (helper-enaf-artificialisation.R — celui des tests PR1, patchs M2
  # déposés comme le cache réel), UN squelette partagé, chaque agrégateur
  # sur SON brut + le bracket, le jeu lu dans le fichier de référence mini
  # (via lire_reference_v2_jeu), le builder de chaque ressource sur
  # l'agrégat et les vintages de SON bloc (routage dérivé du registre,
  # refus bruyant sur agrégat inconnu), puis l'écrivain unique. La
  # référence mini couvre exactement les territoires du fixture et vient
  # du seam partagé `reference_v2_minimale_test`
  # (helper-reference-canonique.R) : aucun fixture de référence propre à ce
  # fichier.
  cache_territoire <- cache_enaf_artificialisation()
  local_mocked_bindings(lire_epci = function(chemin) base_epci_enaf_artificialisation,
                        .package = "lusk")
  brut_conso <- construire_brut_consoenaf(cache = cache_territoire,
                                          sortie = tempfile(fileext = ".rds"))
  brut_etats <- construire_brut_etats_ocsge(
    cache = cache_territoire, sortie = tempfile(fileext = ".rds"),
    fichier_communes_limites =
      file.path(cache_territoire, "communes_limites.geojson"),
    manifest_ocsge = manifest_ocsge_attendu())
  bracket <- construire_brut_population_bracket(
    cache = cache_territoire, sortie = tempfile(fileext = ".rds"))
  squelette <- squelette_canonique_depuis_communes_test(
    brut_conso, dplyr::coalesce(brut_conso$naf11art25, 0))
  agregats_enaf <- construire_agregats_enaf(brut_conso, bracket, squelette)
  agregats_artif <- construire_agregats_artificialisation(
    brut_etats, bracket, squelette)
  f_ref <- reference_v2_minimale_test(agregats_artif, repertoire = rep)
  publier_reference_v2(s$con, f_ref$chemin, f_ref$descripteur_chemin,
                       hash_attendu = f_ref$hash)
  jeu <- lire_reference_v2_jeu(f_ref$chemin)
  blocs_par_agregat <- list(
    agregats_enaf = list(
      agregats = agregats_enaf,
      vintages = vintages_depuis_manifest(
        sources_pour(registre_agregats()[["enaf"]]$sources))),
    agregats_artificialisation = list(
      agregats = agregats_artif,
      vintages = vintages_depuis_manifest(
        sources_pour(registre_agregats()[["artificialisation"]]$sources))))

  builders <- list(
    artif_par_habitant = ressource_artif_par_habitant,
    conso_enaf_annuel = ressource_conso_enaf_annuel,
    part_surface_consoenaf = ressource_part_surface_consoenaf
  )
  # Chaque ressource réelle du producteur : fichier relu contre base relue —
  # forme alignée identique (identical()), descripteur canoniquement égal,
  # hash de contenu égal, reference_version égale (v2t_verifier, l'égalité
  # §7 du fichier). Les refus/idempotence/rollback sont prouvés par le
  # palier fondation ci-dessus — pas dupliqués ici.
  resultats <- list()
  lus <- list()
  registre_t2 <- registre_ressources()
  ids_ex_milieux_t2 <- c(ids_ressources_registre("artificialisation"),
                         ids_ressources_registre("enaf"))
  for (id in ids_ex_milieux_t2) {
    rang <- match(id, vapply(registre_t2, `[[`, character(1), "id"))
    if (is.na(rang) || !registre_t2[[rang]]$agregat %in% names(blocs_par_agregat)) {
      stop("tier-2 ex-milieux : routage inconnu pour la ressource ", id,
           " (agrégat hors des deux blocs ex-milieux).", call. = FALSE)
    }
    bloc <- blocs_par_agregat[[registre_t2[[rang]]$agregat]]
    res <- builders[[id]](bloc$agregats, jeu, bloc$vintages)
    resultats[[id]] <- res
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles, repertoire = rep)
    expect_identical(recu$resource_id, id)
    publier_forme_v2(s$con, recu$chemin, hash_attendu = recu$hash)
    lus[[id]] <- v2t_verifier(s$con, recu, jeu$ordre_cibles, jeu$types_cibles)
  }

  # Les faits milieux propres à ce palier, au-delà de l'égalité
  # fichier ↔ base (les nombres sont ceux épinglés bout-en-bout en PR1
  # sur le même fixture) :
  cellule_milieux_t2 <- function(res, cible, axe = NULL, cle = NULL) {
    sel <- res$cellules$cible == cible
    if (!is.null(axe)) sel <- sel & res$cellules[[axe]] == cle
    bloc <- res$cellules[sel, , drop = FALSE]
    expect_equal(nrow(bloc), 1L)
    bloc
  }
  jeu_resolu_t2 <- function(res, cible, axe, cle) {
    lignes <- res$cellules[res$cellules$cible == cible &
                             res$cellules[[axe]] == cle, ]
    idx <- res$descripteur$source_sets[[lignes$jeu[1L]]]
    res$descripteur$sources$source_id[idx]
  }

  # - `conso_enaf_annuel` est la ressource VALEUR à axe `annee` (les 14
  #   années du fichier Cerema épinglé) ; le NA de 29003 se propage à ses
  #   niveaux — EPCI Y, département 29, région — en `not_available` SANS
  #   valeur (finding M6 : aucune somme partielle), y compris sur la forme
  #   relue en base ;
  annuel <- resultats$conso_enaf_annuel
  expect_false(annuel$descripteur$composable)
  expect_identical(annuel$descripteur$axes,
                   list(list(name = "annee",
                             keys = as.character(2011:2024))))
  expect_named(annuel$cellules, c("cible", "type", "annee", "valeur", "statut", "jeu"))
  a2021 <- cellule_milieux_t2(annuel, "22001", "annee", "2021")
  expect_identical(a2021$statut, "measured")
  expect_equal(a2021$valeur, 6)
  for (code in c("29003", "200000002", "29", "53")) {
    bloc <- annuel$cellules[annuel$cellules$cible == code, ]
    expect_equal(nrow(bloc), 14L, info = code)
    expect_true(all(bloc$statut == "not_available"), info = code)
    expect_true(all(is.na(bloc$valeur)), info = code)
  }
  col_region <- match("53", jeu$ordre_cibles)
  expect_identical(lus$conso_enaf_annuel$forme$statuts[1L, col_region],
                   "not_available")
  expect_true(is.na(lus$conso_enaf_annuel$forme$valeurs[1L, col_region]))

  # - `artif_par_habitant` porte l'axe `etat` (rangs M2/M3) avec ses jeux de
  #   sources PAR ÎLOT : l'archive OCS-GE du département contributeur pour
  #   le rang, le patch correctif M2 là où il est appliqué (22/29/56, jamais
  #   le 35), `serie_historique` partout — les nombres corrigés par le patch
  #   (22002 M2 = 300, pas 400) survivent à l'aller-retour ;
  artif <- resultats$artif_par_habitant
  expect_true(artif$descripteur$composable)
  expect_identical(artif$descripteur$axes,
                   list(list(name = "etat", keys = c("M2", "M3"))))
  expect_named(artif$cellules,
               c("cible", "type", "etat", "numerateur", "denominateur", "statut", "jeu"))
  m2_22002 <- cellule_milieux_t2(artif, "22002", "etat", "M2")
  expect_identical(m2_22002$statut, "measured")
  expect_equal(m2_22002$numerateur, 300)
  expect_equal(m2_22002$denominateur, 1200)
  serie <- "serie_historique"
  expect_setequal(jeu_resolu_t2(artif, "22001", "etat", "M2"),
                  c("ocsge_artificialisation_22_2021",
                    "ocsge_patch_correctif_22", serie))
  expect_setequal(jeu_resolu_t2(artif, "22001", "etat", "M3"),
                  c("ocsge_artificialisation_22_2025", serie))
  expect_setequal(jeu_resolu_t2(artif, "35001", "etat", "M2"),
                  c("ocsge_artificialisation_35_2020", serie))
  expect_setequal(jeu_resolu_t2(artif, "53", "etat", "M2"),
                  c("ocsge_artificialisation_22_2021",
                    "ocsge_artificialisation_29_2021",
                    "ocsge_artificialisation_35_2020",
                    "ocsge_artificialisation_56_2022",
                    "ocsge_patch_correctif_22", "ocsge_patch_correctif_29",
                    "ocsge_patch_correctif_56", serie))

  # - `part_surface_consoenaf` (le scalaire de classement, publié) : le
  #   numérateur naf21art25 verbatim sur la surface convertie m² -> ha,
  #   et le NA de 29003 propagé jusqu'à la région, sans nombres.
  part <- resultats$part_surface_consoenaf
  expect_true(part$descripteur$composable)
  expect_length(part$descripteur$axes, 0L)
  p22001 <- cellule_milieux_t2(part, "22001")
  expect_equal(p22001$numerateur, 23.3202)
  expect_equal(p22001$denominateur, 5031.1729)
  pregion <- cellule_milieux_t2(part, "53")
  expect_identical(pregion$statut, "not_available")
  expect_true(is.na(pregion$numerateur) && is.na(pregion$denominateur))

  # #1399 PR2 : slots zonage relus en base — `not_available`, sans nombre.
  v2t_non_rempli_zonages(lire_ressource_v2(s$con, "conso_enaf_annuel"),
                         jeu$types_cibles)

  publiees <- DBI::dbGetQuery(s$con, paste0(
    "SELECT resource_id FROM resource ORDER BY resource_id"))
  expect_identical(as.character(publiees$resource_id),
                   sort(c(ids_ressources_registre("artificialisation"),
                          ids_ressources_registre("enaf"))))
})

test_that("programmes (#1364 PR2) : les 4 formes du producteur, aller-retour exact fichier contre base", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()

  # Même composition que les cibles des deux agrégats ex-programmes /
  # forme_<id> du graphe (PR2, scindée en #1424 S7 P4) : chaque agrégateur
  # couche 1b sur le fixture partagé PR1 (helper-programmes-v2.R — base
  # EPCI, les cinq tables normalisées, les conventions SCDL normalisées et
  # la table des vintages du fixture, découpée par bloc selon les sources
  # déclarées au registre), le jeu lu dans le fichier de référence mini
  # (via lire_reference_v2_jeu), le builder de chaque ressource PAR
  # SYMBOLE sur l'agrégat et les vintages de SON bloc (routage dérivé du
  # registre, refus bruyant sur agrégat inconnu), puis l'écrivain unique.
  # Les agregats programmes ne portent
  # pas `nom` (couche 1b) : le squelette PARTAGÉ de la référence mini se
  # dérive de la même base EPCI du fixture (poids population constant 1 —
  # chaque EPCI du fixture est mono-département, la pluralité ne dépend
  # pas du poids choisi) — aucun fixture de référence propre à ce fichier.
  base_epci <- base_epci_programmes_v2pgm()
  vintages <- vintages_programmes_v2pgm()
  agregat_membres <- construire_agregats_membres_programmes(
    donnees_programmes_v2pgm(), base_epci, vintages)
  agregat_subventions <- construire_agregats_subventions(
    conventions_programmes_v2pgm(), base_epci, vintages)
  # Le routage par agrégat, dérivé du registre : entrées et vintages de
  # SON bloc pour chaque ressource, jamais une route par défaut.
  blocs_par_agregat <- list(
    agregats_membres_programmes = list(
      agregats = agregat_membres,
      vintages = vintages[vintages$id %in%
                            registre_agregats()$membres_programmes$sources, ,
                          drop = FALSE]),
    agregats_subventions = list(
      agregats = agregat_subventions,
      vintages = vintages[vintages$id %in%
                            registre_agregats()$subventions$sources, ,
                          drop = FALSE]))
  communes_ref <- dplyr::transmute(
    base_epci,
    code = CODGEO, nom = LIBGEO, departement = DEP, epci = EPCI,
    nom_epci = LIBEPCI, population = 1)
  territoires_ref <- squelette_territoires(communes_ref)
  expect_identical(sort(as.character(territoires_ref$code)),
                   sort(as.character(agregat_membres$code)))
  expect_identical(sort(as.character(territoires_ref$code)),
                   sort(as.character(agregat_subventions$code)))
  f_ref <- reference_v2_minimale_test(territoires_ref, repertoire = rep)
  publier_reference_v2(s$con, f_ref$chemin, f_ref$descripteur_chemin,
                       hash_attendu = f_ref$hash)
  jeu <- lire_reference_v2_jeu(f_ref$chemin)

  builders <- list(
    couverture_programmes = ressource_couverture_programmes,
    convention_valant_ort = ressource_convention_valant_ort,
    subventions_annuelles = ressource_subventions_annuelles,
    subventions_par_domaine = ressource_subventions_par_domaine
  )
  # Chaque ressource réelle du producteur : fichier relu contre base relue —
  # forme alignée identique (identical()), descripteur canoniquement égal,
  # hash de contenu égal, reference_version égale (v2t_verifier, l'égalité
  # §7 du fichier). Les refus/idempotence/rollback sont prouvés par le
  # palier fondation ci-dessus — pas dupliqués ici.
  resultats <- list()
  ids_blocs <- c(ids_ressources_registre("membres_programmes"),
                 ids_ressources_registre("subventions"))
  registre_t2 <- registre_ressources()
  for (id in ids_blocs) {
    rang <- match(id, vapply(registre_t2, `[[`, character(1), "id"))
    if (is.na(rang) || !registre_t2[[rang]]$agregat %in% names(blocs_par_agregat)) {
      stop("tier-2 programmes : routage inconnu pour la ressource ", id,
           " (agrégat hors des deux blocs ex-programmes).", call. = FALSE)
    }
    bloc <- blocs_par_agregat[[registre_t2[[rang]]$agregat]]
    resultats[[id]] <- builders[[id]](bloc$agregats, jeu, bloc$vintages)
  }
  # Les domaines SCDL du fixture sont synthétiques (« Agriculture », …) : la
  # table de contenu fixture couvre exactement les identifiants des quatre
  # descripteurs publiés par ce test (couture LUSK_CONTENU_V2_DIR).
  withr::local_envvar(LUSK_CONTENU_V2_DIR =
    v2t_contenu_fixture(lapply(resultats, `[[`, "descripteur")))
  for (id in ids_blocs) {
    res <- resultats[[id]]
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles, repertoire = rep)
    expect_identical(recu$resource_id, id)
    publier_forme_v2(s$con, recu$chemin, hash_attendu = recu$hash)
    v2t_verifier(s$con, recu, jeu$ordre_cibles, jeu$types_cibles)
  }

  # Les faits programmes propres à ce palier, au-delà de l'égalité
  # fichier ↔ base (les nombres sont ceux épinglés bout-en-bout en PR1
  # sur le même fixture) :
  cellule_programmes_t2 <- function(res, cible, type = NULL, axes = list()) {
    sel <- res$cellules$cible == cible
    if (!is.null(type)) sel <- sel & res$cellules$type == type
    for (nm in names(axes)) sel <- sel & res$cellules[[nm]] == axes[[nm]]
    bloc <- res$cellules[sel, , drop = FALSE]
    expect_equal(nrow(bloc), 1L)
    bloc
  }

  # - `couverture_programmes` : 22001 labellisée ACV signée ORT porte
  #   ACV = 1 et ORT = 0 (Q-P1=B, jamais de double badge) ; l'EPCI X
  #   porte CRTE = 1 ; une cellule hors ancrage est not_available sans
  #   nombre, jamais un 0 inventé ;
  couv <- resultats$couverture_programmes
  expect_false(couv$descripteur$composable)
  expect_identical(couv$descripteur$axes,
                   list(list(name = "programme",
                             keys = c("ACV", "PVD", "CRTE",
                                      "Territoires d'industrie", "ORT"))))
  expect_equal(cellule_programmes_t2(
    couv, "22001", "commune", list(programme = "ACV"))$valeur, 1)
  expect_equal(cellule_programmes_t2(
    couv, "22001", "commune", list(programme = "ORT"))$valeur, 0)
  expect_equal(cellule_programmes_t2(
    couv, "200000001", "epci", list(programme = "CRTE"))$valeur, 1)
  crte_commune <- cellule_programmes_t2(
    couv, "22001", "commune", list(programme = "CRTE"))
  expect_identical(crte_commune$statut, "not_available")
  expect_true(is.na(crte_commune$valeur))

  # - le rider `convention_valant_ort` : 22001 ACV signée = 1, PVD = 0,
  #   commune seulement (l'EPCI est not_available, jamais 0) ;
  rider <- resultats$convention_valant_ort
  expect_equal(cellule_programmes_t2(
    rider, "22001", "commune", list(programme = "ACV"))$valeur, 1)
  expect_equal(cellule_programmes_t2(
    rider, "22001", "commune", list(programme = "PVD"))$valeur, 0)
  rider_epci <- cellule_programmes_t2(
    rider, "200000001", "epci", list(programme = "ACV"))
  expect_identical(rider_epci$statut, "not_available")
  expect_true(is.na(rider_epci$valeur))

  # - `subventions_annuelles` : le total 2025 de 22001 (45000) et le 0
  #   MESURÉ d'une commune sans convention attribuable (Q-P3=A) ;
  annuelles <- resultats$subventions_annuelles
  expect_identical(annuelles$descripteur$axes,
                   list(list(name = "annee", keys = "2025")))
  expect_equal(cellule_programmes_t2(
    annuelles, "22001", "commune")$valeur, 45000)
  zero <- cellule_programmes_t2(annuelles, "22003", "commune")
  expect_equal(zero$valeur, 0)
  expect_identical(zero$statut, "measured")

  # - `subventions_par_domaine` : la ventilation communale complète —
  #   Agriculture 15000 pour 22001, un domaine absent mesuré à 0 en
  #   commune, jamais 0 au-dessus de la commune (not_available en EPCI) ;
  domaines <- resultats$subventions_par_domaine
  expect_identical(domaines$descripteur$axes[[1]],
                   list(name = "domaine",
                        keys = c("Agriculture", "Culture",
                                 "Développement économique", "Emploi",
                                 "Tourisme")))
  expect_equal(cellule_programmes_t2(
    domaines, "22001", "commune",
    list(domaine = "Agriculture", annee = "2025"))$valeur, 15000)
  absent <- cellule_programmes_t2(
    domaines, "22001", "commune",
    list(domaine = "Culture", annee = "2025"))
  expect_equal(absent$valeur, 0)
  expect_identical(absent$statut, "measured")
  dom_epci <- cellule_programmes_t2(
    domaines, "200000001", "epci",
    list(domaine = "Agriculture", annee = "2025"))
  expect_identical(dom_epci$statut, "not_available")
  expect_true(is.na(dom_epci$valeur))

  # #1399 PR2 : slots zonage relus en base — `not_available`, sans nombre.
  v2t_non_rempli_zonages(lire_ressource_v2(s$con, "couverture_programmes"),
                         jeu$types_cibles)

  publiees <- DBI::dbGetQuery(s$con, paste0(
    "SELECT resource_id FROM resource ORDER BY resource_id"))
  expect_identical(as.character(publiees$resource_id),
                   sort(ids_blocs))
})

test_that("mobilité non-AEDAR (#1363 PR3) : les 16 formes, aller-retour exact fichier contre base", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()

  # Même composition que les cibles des huit agrégats mobilité / forme_<id>
  # du graphe (PR1 + PR2) : chaque agrégateur couche 1 sur les fixtures brutes
  # partagées de helper-mobilite-pr1.R et le squelette canonique du fixture,
  # la table des vintages du fixture (helper-mobilite-v2.R), le jeu lu dans le
  # fichier de référence mini (via lire_reference_v2_jeu), le builder de
  # chaque ressource PAR SYMBOLE sur SON agrégat, puis l'écrivain unique.
  # La référence mini couvre exactement les 10 territoires admin du fixture
  # (5 communes dont l'île 29083, 2 EPCI, 2 départements, région) plus les
  # trois lignes zonage dérivées des codes posés (dense-fill not_available).
  sq <- pr1_squelette()
  pop <- pr1_population()
  agregats_par_agregat <- list(
    agregats_voitures_menage = construire_agregats_voitures_menage(
      pr1_voitures(), sq),
    agregats_reseaux = construire_agregats_reseaux(
      pr1_lignes(), pr1_amenagements(), pr1_limites(), pop, sq),
    agregats_surface_routiere = construire_agregats_surface_routiere(
      pr1_ocsge(), pr1_limites(), sq),
    agregats_offre_tc = construire_agregats_offre_tc(
      list(korrigo = pr1_stops(), adresses_residentielles = pr1_adresses()), sq),
    agregats_offre_cyclable = construire_agregats_offre_cyclable(
      pr1_amenagements(), pop, sq),
    agregats_stationnement = construire_agregats_stationnement(
      pr1_stationnement_velo(), pr1_parkings(), pr1_lignes(), pr1_limites(),
      pop, sq),
    agregats_ravitaillement = construire_agregats_ravitaillement(
      pr1_bornes(), pr1_stations_service(), pop, sq),
    agregats_raccordement = construire_agregats_raccordement(
      pr1_raccordement(), sq))
  f_ref <- reference_v2_minimale_test(sq, repertoire = rep)
  publier_reference_v2(s$con, f_ref$chemin, f_ref$descripteur_chemin,
                       hash_attendu = f_ref$hash)
  jeu <- lire_reference_v2_jeu(f_ref$chemin)

  slugs_mob <- c("voitures_menage", "reseaux", "surface_routiere",
                 "offre_tc", "offre_cyclable", "stationnement",
                 "ravitaillement", "raccordement")
  ids_mob <- unlist(lapply(slugs_mob, ids_ressources_registre),
                    use.names = FALSE)
  expect_length(ids_mob, 16L)
  builders <- list(
    voitures_menage = ressource_voitures_menage,
    reseaux = ressource_reseaux,
    reseaux_par_habitant = ressource_reseaux_par_habitant,
    surface_reseaux_routiers = ressource_surface_reseaux_routiers,
    offre_tc = ressource_offre_tc,
    offre_cyclable = ressource_offre_cyclable,
    offre_cyclable_par_habitant = ressource_offre_cyclable_par_habitant,
    places_stationnement_velo_1000 =
      ressource_places_stationnement_velo_1000,
    places_stationnement_voiture_1000 =
      ressource_places_stationnement_voiture_1000,
    stationnement_velo_par_voiture =
      ressource_stationnement_velo_par_voiture,
    bornes_recharge = ressource_bornes_recharge,
    bornes_recharge_1000 = ressource_bornes_recharge_1000,
    stations_service = ressource_stations_service,
    stations_service_1000 = ressource_stations_service_1000,
    bornes_ev_par_station_service =
      ressource_bornes_ev_par_station_service,
    raccordement_courbe = ressource_raccordement_courbe
  )
  registre_t2 <- registre_ressources()
  vintages_mob <- vintages_mobilite_v2()
  # Une boucle qui rapporte CHAQUE ressource en échec (id dans `info`, erreurs
  # collectées) au lieu d'abandonner à la première — équivalent d'un test par
  # ressource sans recréer seize schémas.
  echecs <- character(0)
  for (id in ids_mob) {
    erreur <- tryCatch({
      rang <- match(id, vapply(registre_t2, `[[`, character(1), "id"))
      agregat <- registre_t2[[rang]]$agregat
      if (is.na(rang) || !agregat %in% names(agregats_par_agregat)) {
        stop("tier-2 mobilité : routage inconnu pour la ressource ", id,
             " (agrégat hors des huit agrégats mobilité).", call. = FALSE)
      }
      res <- builders[[id]](agregats_par_agregat[[agregat]], jeu,
                            vintages_mob)
      recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                   jeu$ordre_cibles, jeu$types_cibles,
                                   repertoire = rep)
      expect_identical(recu$resource_id, id, info = id)
      publier_forme_v2(s$con, recu$chemin, hash_attendu = recu$hash)
      lu <- v2t_verifier(s$con, recu, jeu$ordre_cibles, jeu$types_cibles,
                         info = id)
      # les slots zonage restent `not_available` sans nombre (loi A)
      v2t_non_rempli_zonages(lu, jeu$types_cibles)
      NULL
    }, error = function(e) paste0(id, " : ", conditionMessage(e)))
    if (!is.null(erreur)) echecs <- c(echecs, erreur)
  }
  expect_identical(echecs, character(0),
                   info = paste(echecs, collapse = " | "))

  publiees <- DBI::dbGetQuery(s$con, paste0(
    "SELECT resource_id FROM resource ORDER BY resource_id"))
  expect_identical(as.character(publiees$resource_id), sort(ids_mob))
})

test_that("AEDAR (#1363 PR4, #1522) : les 5 formes, aller-retour exact fichier contre base", {
  s <- nouveau_schema_v2t(avec_fixture = FALSE); on.exit(supprimer_schema_v2t(s))
  rep <- v2t_repertoire()

  # Même composition que les cibles du graphe : agrégat couche 1 AEDAR sur le
  # squelette canonique du fixture (brut validé 235 TYPEQU × 10 territoires,
  # 312 mesures), référence mini publiée puis lue, table des vintages du
  # sujet, builder de chaque ressource PAR SYMBOLE, écrivain unique.
  sq <- pr1_squelette()
  brut_aedar <- aedar_v2_brut_valide()
  agregats_aedar <- construire_agregats_aedar(brut_aedar, sq)
  f_ref <- reference_v2_minimale_test(sq, repertoire = rep)
  publier_reference_v2(s$con, f_ref$chemin, f_ref$descripteur_chemin,
                       hash_attendu = f_ref$hash)
  jeu <- lire_reference_v2_jeu(f_ref$chemin)
  ids_aedar <- unlist(lapply("aedar", ids_ressources_registre),
                      use.names = FALSE)
  expect_length(ids_aedar, 5L)
  builders_aedar <- list(
    aedar_part = ressource_aedar_part,
    aedar_moyenne = ressource_aedar_moyenne,
    aedar_distribution = ressource_aedar_distribution,
    aedar_volume = ressource_aedar_volume,
    aedar_diversite = ressource_aedar_diversite)
  registre_t2 <- registre_ressources()
  vintages_a <- vintages_aedar_v2()
  echecs <- character(0)
  for (id in ids_aedar) {
    erreur <- tryCatch({
      rang <- match(id, vapply(registre_t2, `[[`, character(1), "id"))
      agregat <- registre_t2[[rang]]$agregat
      if (is.na(rang) || !identical(agregat, "agregats_aedar")) {
        stop("tier-2 AEDAR : routage inconnu pour la ressource ", id,
             call. = FALSE)
      }
      res <- builders_aedar[[id]](agregats_aedar, jeu, vintages_a)
      recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                   jeu$ordre_cibles, jeu$types_cibles,
                                   repertoire = rep)
      expect_identical(recu$resource_id, id, info = id)
      publier_forme_v2(s$con, recu$chemin, hash_attendu = recu$hash)
      lu <- v2t_verifier(s$con, recu, jeu$ordre_cibles, jeu$types_cibles,
                         info = id)
      v2t_non_rempli_zonages(lu, jeu$types_cibles)
      NULL
    }, error = function(e) paste0(id, " : ", conditionMessage(e)))
    if (!is.null(erreur)) echecs <- c(echecs, erreur)
  }
  expect_identical(echecs, character(0),
                   info = paste(echecs, collapse = " | "))
  publiees <- DBI::dbGetQuery(s$con, paste0(
    "SELECT resource_id FROM resource ORDER BY resource_id"))
  expect_identical(as.character(publiees$resource_id), sort(ids_aedar))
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
