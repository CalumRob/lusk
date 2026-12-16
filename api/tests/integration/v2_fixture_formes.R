#!/usr/bin/env Rscript
# v2_fixture_formes.R — helper TEST-ONLY du tier B (#1357 PR3), lance par
# test_v2_roundtrip.py en sous-processus depuis pipeline/ :
#
#   Rscript ../api/tests/integration/v2_fixture_formes.R <repertoire>
#
# Il construit les Formes communes fixture avec le VRAI écrivain
# (`ecrire_forme_commune()`, une seule implémentation), installe le schéma
# v2 dans le schéma cible (installer_schema_v2) et y charge la référence
# fixture via le chargeur test-only existant (`charger_reference_v2()` de
# tests/testthat/helper-reference-v2.R, sourcé tel quel — aucune copie).
# Il écrit enfin `<repertoire>/expected.json` : pour chaque ressource, le
# descripteur du fichier, son hash et ses lignes attendues slot par slot
# (coordonnée, numériques, statut, index de jeu de sources et triplets de
# sources résolus par slot), plus l'ordre attendu de chaque Ensemble de
# cibles. Les numériques du manifeste sont des jetons "%.17g" (null = pas
# de valeur) : seule représentation exacte bit à bit, indépendante des
# chiffres d'un encodeur JSON.
#
# Connexion : LUSK_V2_HOST/PORT/DB/USER/SCHEMA (mot de passe par libpq
# uniquement). La garde locale est revérifiée ici avant toute connexion :
# LUSK_V2_TEST_DB=1 requis (même drapeau que le palier 2 R), puis hôte local
# + base lusk_it_* ; le test Python la contrôle avant de lancer ce processus.

if (!identical(Sys.getenv("LUSK_V2_TEST_DB"), "1")) {
  stop("Refus tier-B : LUSK_V2_TEST_DB=1 requis (base locale lusk_it_v2)",
       call. = FALSE)
}

args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 1L) {
  stop("usage : Rscript v2_fixture_formes.R <repertoire>", call. = FALSE)
}
repertoire <- args[[1]]
dir.create(repertoire, recursive = TRUE, showWarnings = FALSE)
if (!file.exists(file.path("R", "publication_v2.R"))) {
  stop("lancer depuis pipeline/ (pkgload::load_all('.') introuvable)",
       call. = FALSE)
}

pkgload::load_all(".", quiet = TRUE)

hote <- Sys.getenv("LUSK_V2_HOST", "127.0.0.1")
base <- Sys.getenv("LUSK_V2_DB", "lusk_it_v2")
if (!hote %in% c("127.0.0.1", "localhost") || !grepl("^lusk_it_", base)) {
  stop("Refus tier-B : hôte local et base lusk_it_* requis, reçu ",
       hote, "/", base, call. = FALSE)
}
schema <- valider_nom_schema_v2(Sys.getenv("LUSK_V2_SCHEMA", "public"))
source(file.path("tests", "testthat", "helper-reference-v2.R"))

# --- Schéma cible + référence fixture -------------------------------------------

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
# #1399 PR2 : les lignes zonage des codes portés par les communes
# ci-dessous — dont le bv 22001, même code nu que la commune 22001
# (l'identité est le couple (type, id), cle_territoire()) ; NULL partout
# ailleurs (department_id NULL inclus, décision propriétaire 2026-12-11).
zones <- data.frame(
  reference_position = 6:12,
  territory_type = c("aav", "aav", "uu", "uu", "bv", "bv", "bv"),
  territory_id = c("042", "520", "22351", "29301", "22001", "22119",
                   "29019"),
  name = c("Aire de Brest (fixture tier-B)", "Aire de Lamballe (fixture tier-B)",
           "Unité de Lamballe (fixture tier-B)", "Unité de Brest (fixture tier-B)",
           "Bassin d'Allineuc (fixture tier-B)", "Bassin de Lamballe (fixture tier-B)",
           "Bassin de Brest (fixture tier-B)"),
  department_id = NA_character_, epci_id = NA_character_,
  density_class_code = NA_character_, littoral_code = NA_character_,
  stringsAsFactors = FALSE)
# Les sept appartenances sont posées sur les 13 lignes par la boucle
# unique ci-dessous (NA sur les zonages) — pas avant ce rbind (8 colonnes
# des deux côtés).
territoire <- rbind(territoire, zones)
# Les sept appartenances (#1397 PR2), composées depuis l'unique
# déclaration ; 22002 hors AAV/UU (codes NA, catégories 30/H) ; les sept
# lignes zonage portent NA partout (#1399 PR2).
appartenances_fixture <- stats::setNames(lapply(list(
  c("520", NA_character_, "042"),
  c("11", "30", "20"),
  c("22351", NA_character_, "29301"),
  c("B", "H", "C"),
  c("22001", "22119", "29019"),
  c("11", "20", "00"),
  c("5305", "5305", "5303")), function(v) {
    c(v, rep(NA_character_, 3), rep(NA_character_, 7))
  }), COLONNES_APPARTENANCES)
for (colonne_app in COLONNES_APPARTENANCES) {
  territoire[[colonne_app]] <- appartenances_fixture[[colonne_app]]
}

tous <- territoire$territory_id
types_tous <- territoire$territory_type
# Les types zonage viennent du descripteur (#1399) — jamais recopiés :
# les slots zonage des formes ci-dessous sont `not_available` (loi A).
types_zonage <- vapply(
  Filter(function(d) !is.na(d$niveau), ZONAGES_APPARTENANCE),
  `[[`, "", "niveau")
nb_zonage <- sum(types_tous %in% types_zonage)
pad_num <- function(v) c(v, rep(NA_real_, nb_zonage))
pad_statut <- function(s) c(s, rep("not_available", nb_zonage))
na_zonage_num <- rep(NA_real_, nb_zonage)
na_zonage_statut <- rep("not_available", nb_zonage)
# Ordre du jeu communes volontairement ≠ ordre de la référence (prouve
# l'alignement sur la position dans le jeu, pas sur la position de
# référence).
communes <- c("29001", "22001", "22002")
version_ref <- "tierb-v1"
# Format 2 (#1399 PR2) : membres en POSITIONS de référence, huit Ensembles
# dérivés des constantes (types + slugs) — l'union inclut les zonages.
ensembles <- list(list(set_id = "tous_territoires",
                       membres = territoire$reference_position))
for (type_jeu in REFERENCE_V2_TYPES) {
  membres_type <- territoire$reference_position[
    territoire$territory_type == type_jeu]
  if (identical(type_jeu, "commune")) membres_type <- c(2L, 0L, 1L)
  ensembles[[length(ensembles) + 1L]] <- list(
    set_id = unname(REFERENCE_V2_SLUG_PAR_TYPE[[type_jeu]]),
    membres = membres_type)
}

Sys.setenv(LUSK_V2_SCHEMA = "public")
admin <- connexion_v2()
DBI::dbExecute(admin, paste0("CREATE SCHEMA ",
                             DBI::dbQuoteIdentifier(admin, schema)))
DBI::dbDisconnect(admin)

Sys.setenv(LUSK_V2_SCHEMA = schema)
con <- connexion_v2()
installer_schema_v2(con)
charger_reference_v2(con, territoire, version_ref, ensembles)
DBI::dbDisconnect(con)

# --- Fixture formes --------------------------------------------------------------

v_source <- function(source_id, vintage_id, observation_date = NA,
                     publication_date = NA, license = NA_character_,
                     attribution = "Fixture tier-B",
                     url = "https://example.test/fixture") {
  data.frame(source_id = source_id, vintage_id = vintage_id,
             observation_date = as.Date(observation_date),
             publication_date = as.Date(publication_date),
             license = license, attribution = attribution, url = url,
             stringsAsFactors = FALSE)
}
src_dpe <- v_source("dpe_22", "2026-11", publication_date = "2026-11-17")
src_rp <- v_source("rp_insee", "2023", observation_date = "2023-01-01")
src_aedar <- v_source("aedar_src", "2026-01", observation_date = "2026-01-15",
                      license = "LO", attribution = "Fixture tier-B")

avec_jeu <- function(df, jeu = 1L) {
  df$jeu <- if (length(jeu) == 1L) rep(jeu, nrow(df)) else jeu
  df
}
desc_base <- function(resource_id, composable = FALSE, axes = list(),
                      valid_combinations = NULL,
                      target_set = "tous_territoires", unit = "%") {
  # Dérivation requise (#1407) : complète pour le jeu nommé — le jeu
  # `communes` ne déclare que le niveau commune. Sur `tous_territoires`,
  # les zonages restent non déclarés et `not_available` (loi A, #1399).
  derivation <- if (identical(target_set, "communes")) {
    list(commune = list(mode = "source"))
  } else {
    list(commune = list(mode = "source"), epci = list(mode = "sum"),
         departement = list(mode = "sum"), region = list(mode = "sum"))
  }
  base <- list(resource_id = resource_id, unit = unit,
               composable = composable,
               axes = axes, valid_combinations = valid_combinations,
               target_set = target_set, reference_version = version_ref,
               derivation = derivation)
  # Combinaison (#1500) : requise en non composable, absente en composable.
  if (!isTRUE(composable)) base$combinaison <- "somme"
  base
}
desc_complet <- function(base, sources = src_dpe, source_sets = list(1L)) {
  c(base, list(sources = sources, source_sets = source_sets))
}

specs <- list()

# 1. Valeur simple, sans axe, sur le jeu `communes` (ordre propre du jeu).
specs[[length(specs) + 1L]] <- list(
  cellules = avec_jeu(tibble::tibble(
    cible = communes, type = rep("commune", length(communes)),
    valeur = c(10.5, 20.25, NA_real_),
    statut = c("measured", "measured", "suppressed"))),
  descripteur = desc_complet(
    desc_base("densite", target_set = "communes", unit = "hab/km2")),
  ordre = communes, types = rep("commune", length(communes)))

# 2. Composable au numérateur honnête (dont un zéro mesuré), sans axe ;
# slots zonage `not_available` sans nombres (#1399 PR2).
specs[[length(specs) + 1L]] <- list(
  cellules = avec_jeu(tibble::tibble(
    cible = tous, type = types_tous,
    numerateur = pad_num(c(12.5, 0, NA_real_, NA_real_, 7, 100)),
    denominateur = pad_num(c(50, 30, NA_real_, NA_real_, 35, 1000)),
    statut = pad_statut(c("measured", "measured", "suppressed",
                          "not_available", "measured", "measured")))),
  descripteur = desc_complet(
    desc_base("part_passoires", composable = TRUE)),
  ordre = tous, types = types_tous)

# 3. Bords float8 en composable, acceptés par l'écrivain : -0, plus petit
#    subnormal, xmax, grand fini, 1/3 en numérateurs (dénominateurs > 0,
#    ratios finis) — l'aller-retour doit être bit-exact.
specs[[length(specs) + 1L]] <- list(
  cellules = avec_jeu(tibble::tibble(
    cible = tous, type = types_tous,
    numerateur = pad_num(c(-0.0, 5e-324, .Machine$double.xmax, 1e308, 1/3,
                           2.5)),
    denominateur = pad_num(c(2, 1, 1, 1e308, 3, 1)),
    statut = pad_statut(rep("measured", 6)))),
  descripteur = desc_complet(
    desc_base("bords_float", composable = TRUE, unit = "index")),
  ordre = tous, types = types_tous)

# 4. Distribution à un axe.
specs[[length(specs) + 1L]] <- list(
  cellules = avec_jeu(tibble::tibble(
    cible = rep(tous, 3), type = rep(types_tous, 3),
    classe_dpe = rep(c("A", "B", "C"), each = length(tous)),
    valeur = c(as.numeric(1:6), na_zonage_num,
               as.numeric(7:12), na_zonage_num,
               as.numeric(13:17), NA_real_, na_zonage_num),
    statut = c(rep("measured", 6), na_zonage_statut,
               rep("measured", 6), na_zonage_statut,
               rep("measured", 5), "unsupported", na_zonage_statut))),
  descripteur = desc_complet(desc_base(
    "distribution_dpe",
    axes = list(list(name = "classe_dpe", keys = c("A", "B", "C"))),
    unit = "logements")),
  ordre = tous, types = types_tous)

# 5. Série annuelle à un axe.
specs[[length(specs) + 1L]] <- list(
  cellules = avec_jeu(tibble::tibble(
    cible = rep(tous, 3), type = rep(types_tous, 3),
    annee = rep(c("2022", "2023", "2024"), each = length(tous)),
    valeur = c(as.numeric(1:6), na_zonage_num,
               as.numeric(7:12), na_zonage_num,
               as.numeric(13:17), NA_real_, na_zonage_num),
    statut = c(rep("measured", 6), na_zonage_statut,
               rep("measured", 6), na_zonage_statut,
               rep("measured", 5), "not_published", na_zonage_statut))),
  descripteur = desc_complet(desc_base(
    "conso_enaf_annuel",
    axes = list(list(name = "annee", keys = c("2022", "2023", "2024"))),
    unit = "ha"),
    sources = v_source("consoenaf", "2025", observation_date = "2025-01-01")),
  ordre = tous, types = types_tous)

# 6. AEDAR-like miniature : deux axes, blocs de combinaisons valides dont
#    un bloc `ensemble` disjoint du bloc par TYPEQU. Valeurs admin 1..36
#    (6 par combinaison), slots zonage NA/`not_available` (#1399 PR2) ;
#    les trois remplacements historiques gardent leur cible admin :
#    combo 1 / cible 3 `suppressed`, combo 4 / région `not_available`,
#    combo 6 / cible 2 `unsupported`.
mat_aedar <- matrix(NA_real_, nrow = 6, ncol = length(tous))
mat_aedar[, 1:6] <- matrix(as.numeric(1:36), nrow = 6, byrow = TRUE)
mat_aedar[1, 3] <- NA_real_; mat_aedar[4, 6] <- NA_real_
mat_aedar[6, 2] <- NA_real_
st_aedar <- matrix("not_available", nrow = 6, ncol = length(tous))
st_aedar[, 1:6] <- "measured"
st_aedar[1, 3] <- "suppressed"
st_aedar[4, 6] <- "not_available"
st_aedar[6, 2] <- "unsupported"
specs[[length(specs) + 1L]] <- list(
  cellules = avec_jeu(tibble::tibble(
    cible = rep(tous, 6), type = rep(types_tous, 6),
    typequ = rep(c("A104", "A104", "B201", "B201", "ensemble", "ensemble"),
                 each = length(tous)),
    measure = rep(c("m1", "m2", "m1", "m2", "s1", "s2"),
                  each = length(tous)),
    valeur = as.vector(t(mat_aedar)),
    statut = as.vector(t(st_aedar)))),
  descripteur = desc_complet(desc_base(
    "aedar_mini",
    axes = list(list(name = "typequ", keys = c("A104", "B201", "ensemble")),
                list(name = "measure", keys = c("m1", "m2", "s1", "s2"))),
    valid_combinations = list(
      list(typequ = c("A104", "B201"), measure = c("m1", "m2")),
      list(typequ = "ensemble", measure = c("s1", "s2"))),
    unit = "count"),
    sources = src_aedar),
  ordre = tous, types = types_tous)

# 7. Composable à deux sources : numérateur source A (dpe_22), dénominateur
#    source B (rp_insee) ; exactement UN slot porte le jeu à 2 membres.
specs[[length(specs) + 1L]] <- list(
  cellules = avec_jeu(tibble::tibble(
    cible = tous, type = types_tous,
    numerateur = pad_num(c(120, 45, NA_real_, 7, NA_real_, 100)),
    denominateur = pad_num(c(300, 90, NA_real_, 35, NA_real_, 1000)),
    statut = pad_statut(c("measured", "measured", "suppressed", "measured",
                          "not_published", "measured"))),
    jeu = c(1L, 2L, 1L, 1L, 1L, 1L, rep(1L, nb_zonage))),
  descripteur = desc_complet(
    desc_base("logements_par_habitant", composable = TRUE,
              unit = "logement/habitant"),
    sources = rbind(src_dpe, src_rp),
    source_sets = list(1L, c(1L, 2L))),
  ordre = tous, types = types_tous)

# --- Manifeste attendu -------------------------------------------------------------

jetons <- function(vec) {
  v <- as.numeric(vec)
  out <- sprintf("%.17g", v)
  out[is.na(v)] <- NA_character_
  unname(out)
}
date_texte <- function(d) {
  if (length(d) != 1L || is.na(d)) NA_character_
  else format(as.Date(d), "%Y-%m-%d")
}

lignes_attendues <- function(res) {
  canon <- res$forme
  noms_axes <- vapply(canon$descripteur$axes, `[[`, "", "name")
  sources <- canon$descripteur$sources
  lapply(seq_len(nrow(canon$combos)), function(i) {
    coord <- if (length(noms_axes)) {
      stats::setNames(
        lapply(noms_axes, function(nm) as.character(canon$combos[[nm]][i])),
        noms_axes)
    } else {
      structure(list(), names = character(0))
    }
    idx <- as.integer(canon$source_set_indexes[i, ])
    triples <- lapply(idx, function(jeu) {
      lapply(canon$descripteur$source_sets[[jeu]], function(pos) {
        list(sources$source_id[pos], sources$vintage_id[pos],
             date_texte(sources$observation_date[pos]))
      })
    })
    ligne <- list(coordinate = coord,
                  statuses = unname(as.character(canon$statuts[i, ])),
                  source_set_indexes = idx,
                  source_triples = triples)
    if (!is.null(canon$valeurs)) {
      ligne$values <- jetons(canon$valeurs[i, ])
    } else {
      ligne$numerators <- jetons(canon$numerateurs[i, ])
      ligne$denominators <- jetons(canon$denominators[i, ])
    }
    ligne
  })
}

# Par POSITION de référence (format 2) — jamais par code nu : le bv 22001
# et la commune 22001 partagent le même code (#1399 PR2).
membre_attendu <- function(position) {
  r <- territoire[territoire$reference_position == position, , drop = FALSE]
  champ <- function(nom) {
    v <- as.character(r[[nom]][1])
    if (is.na(v)) NA_character_ else v
  }
  membre <- list(territory_type = champ("territory_type"),
                 territory_id = champ("territory_id"),
                 name = champ("name"),
                 department_id = champ("department_id"),
                 epci_id = champ("epci_id"),
                 density_class_code = champ("density_class_code"),
                 littoral_code = champ("littoral_code"))
  # Les sept appartenances (#1397 PR2), par l'unique déclaration.
  for (colonne_app in COLONNES_APPARTENANCES) {
    membre[[colonne_app]] <- champ(colonne_app)
  }
  membre
}

ressources <- list()
for (spec in specs) {
  # Les types viennent de la spec (jamais devinés depuis les codes nus —
  # ambigus entre types depuis #1399) ; l'écrivain les exige (#1407 fix).
  types_spec <- spec$types
  res <- ecrire_forme_commune(spec$cellules, spec$descripteur,
                              spec$ordre, types_spec, repertoire)
  ressources[[length(ressources) + 1L]] <- list(
    resource_id = res$resource_id,
    content_hash = res$hash,
    row_count = as.integer(res$lignes),
    element_count = as.integer(res$elements),
    descriptor = descripteur_json_forme(res$forme),
    rows = lignes_attendues(res))
  cat("forme ", res$resource_id, " ", substr(res$hash, 1, 12),
      " lignes=", res$lignes, " éléments=", res$elements, "\n", sep = "")
}

# Tables de contenu fixture (#1366 Q4/Q8) : les identifiants et unités des
# formes synthétiques ci-dessus (bords_float, aedar_mini, unité hab/km2…)
# n'appartiennent pas à la table réelle d'app. Ce dossier porte les deux
# tables fixture, couvrant exactement les descripteurs publiés ; le setup
# Python les passe aux sous-processus R de publication via LUSK_CONTENU_V2_DIR.
fixture_ressources <- list()
fixture_unites <- list()
for (spec in specs) {
  d <- spec$descripteur
  axes_fixture <- list()
  for (axe in d$axes) {
    cles <- as.character(axe$keys)
    axes_fixture[[axe$name]] <- list(
      libelle = paste0("Libelle ", axe$name),
      cles = stats::setNames(
        as.list(rep(paste0("Cle ", axe$name), length(cles))), cles))
  }
  fixture_ressources[[d$resource_id]] <- list(
    libelle = paste0("Ressource ", d$resource_id), axes = axes_fixture)
  fixture_unites[[d$unit]] <- 1
}
writeLines(enc2utf8(jsonlite::toJSON(
  list(ressources = fixture_ressources), auto_unbox = TRUE)),
  file.path(repertoire, "libelles-v2.json"), useBytes = TRUE)
writeLines(enc2utf8(jsonlite::toJSON(fixture_unites, auto_unbox = TRUE)),
  file.path(repertoire, "unites-v2.json"), useBytes = TRUE)

manifeste <- list(
  reference_version = version_ref,
  targets = stats::setNames(
    lapply(ensembles, function(jeu) lapply(jeu$membres, membre_attendu)),
    vapply(ensembles, `[[`, "", "set_id")),
  resources = ressources)

json <- jsonlite::toJSON(manifeste, auto_unbox = TRUE, na = "null",
                         pretty = TRUE, digits = NA)
chemin_manifeste <- file.path(repertoire, "expected.json")
writeLines(enc2utf8(json), chemin_manifeste, useBytes = TRUE)
cat("manifeste : ", chemin_manifeste, " (", length(ressources),
    " ressources, schéma ", schema, ", base ", base, ")\n", sep = "")
