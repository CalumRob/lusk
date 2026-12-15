# helper-targets-fixtures --------------------------------------------------------
# La machinerie des tests fixtures du port targets (#340, épique #329) : un
# mini-paquet toy (« toypkg ») et un mini-graphe autonome dans un répertoire
# temporaire — construits avec les MÊMES options que le graphe réel (imports,
# trust_timestamps, error), pour verrouiller la SÉMANTIQUE de skip et de
# rapport SANS les données réelles et SANS entrer dans le graphe du pipeline
# (US 15 — la porte CI reste la suite testthat).
#
# Le mini-paquet est chargé par pkgload::load_all (le workflow de dev, spike
# 07) ; entre deux scénarios on ÉDITE le source sur disque puis on recharge le
# namespace — le hash des imports (deparse(body) + dépendances transitives,
# hash_import_object.function) reflète le nouveau corps. Le mini-graphe est
# évalué EN SESSION (callr_function = NULL) — rapide et déterministe en CI ;
# la forme des commandes (appels directs aux fonctions du thème, jamais un nom
# de thème en dur) est celle du graphe réel.

# toypkg ------------------------------------------------------------------------
# Le mini-paquet : les mêmes pièces qu'un producteur du pipeline — manifeste,
# download, construire (lit un fichier d'entrée), vintages, compute, publish,
# et le registre registre_toy() qui déclare les entrées d'agrégats (données
# plates, builders par symbole — la forme #1424 S6). Tout est exporté
# (exportPattern), comme un producteur réel du paquet.

TOYPKG_DESCRIPTION <- c(
  "Package: toypkg",
  "Title: Toy",
  "Version: 0.0.1",
  'Authors@R: person("Toy", "Author", role = c("aut", "cre"))',
  "Description: Toy package for the targets fixtures (issue #340).",
  "License: MIT + file LICENSE",
  "Encoding: UTF-8"
)

# ecrire_source_toypkg ---------------------------------------------------------
# Écrit R/toy.R pour un scénario (base | compute-v2 | builder-v3 |
# compute-echec), puis recharge le namespace. Les scénarios changent UNE pièce
# à la fois — exactement les mutations que le spike 20/30/40 a démontrées.
ecrire_source_toypkg <- function(projet, scenario) {
  construire <- switch(
    scenario,
    base = "  data.frame(code = base$code, base = base$base, stringsAsFactors = FALSE)",
    builder_v3 = "  data.frame(code = base$code, base = base$base + 100L, stringsAsFactors = FALSE)",
    stop("scénario inconnu : ", scenario)
  )
  compute <- switch(
    scenario,
    base = "  brut$double <- brut$base * 2",
    compute_v2 = "  brut$double <- brut$base * 3",
    compute_echec = "  stop('compute exploded (scénario fixtures)')",
    stop("scénario inconnu : ", scenario)
  )
  src <- c(
    "download_fake <- function(manifest, cache = \"data/raw\", mode = c(\"full\", \"cron\")) {",
    "  mode <- match.arg(mode)",
    "  data.frame(id = manifest$id, mode = mode, status = \"frais\", stringsAsFactors = FALSE)",
    "}",
    "construire_fake <- function(cache = \"data/raw\") {",
    "  base <- read.csv(file.path(cache, \"entree.txt\"), stringsAsFactors = FALSE)",
    construire,
    "}",
    "compute_fake <- function(brut) {",
    compute,
    "  brut",
    "}",
    "publish_fake <- function(payload, sortie = \"out.txt\") {",
    "  writeLines(as.character(payload$double), sortie)",
    "  sortie",
    "}",
    "vintages_fake <- function() {",
    "  data.frame(id = \"a\", version = \"2023\", stringsAsFactors = FALSE)",
    "}",

    "# Le SECOND thème du mini-paquet (issue #341) : un thème « futur » avec SES",
    "# propres pièces (construire_fake2, compute_fake2, ...) — câblé dans le",
    "# mini-graphe par la SEULE entrée du registre toy, zéro édit à la fabrique.",
    "# Les corps sont DISTINCTS de ceux de toy (base2, id \"b\") pour que les",
    "# éditions de fixture (sub, fixed = TRUE) ne touchent jamais qu'un thème.",
    "construire_fake2 <- function(cache = \"data/raw\") {",
    "  base <- read.csv(file.path(cache, \"entree2.txt\"), stringsAsFactors = FALSE)",
    "  data.frame(code = base$code, base2 = base$base, stringsAsFactors = FALSE)",
    "}",
    "compute_fake2 <- function(brut) {",
    "  brut$double <- brut$base2 * 7",
    "  brut",
    "}",
    "publish_fake2 <- function(payload, sortie = \"out.txt\") {",
    "  writeLines(c(\"toy2\", as.character(payload$double)), sortie)",
    "  sortie",
    "}",
    "vintages_fake2 <- function() {",
    "  data.frame(id = \"b\", version = \"2023\", stringsAsFactors = FALSE)",
    "}",

    "# Le TROISIÈME thème du mini-paquet (revue #341, finding 5) : le thème",
    "# « jetable » — le SIXIÈME thème jetable du mini-graphe, SES propres pièces",
    "# (construire_fake_jetable, compute_fake_jetable, ...) et SON propre fichier",
    "# d'entrée (entree3.txt). La preuve « futur thème » EXÉCUTÉE : ajouter un",
    "# thème au mini-graphe = ajouter SES pièces au paquet et SON entrée au",
    "# registre toy — la FABRIQUE (grappe_mini) ne change jamais.",
    "construire_fake_jetable <- function(cache = \"data/raw\") {",
    "  base <- read.csv(file.path(cache, \"entree3.txt\"), stringsAsFactors = FALSE)",
    "  data.frame(code = base$code, base3 = base$base, stringsAsFactors = FALSE)",
    "}",
    "compute_fake_jetable <- function(brut) {",
    "  brut$double <- brut$base3 * 11",
    "  brut",
    "}",
    "publish_fake_jetable <- function(payload, sortie = \"out.txt\") {",
    "  writeLines(c(\"jetable\", as.character(payload$double)), sortie)",
    "  sortie",
    "}",
    "vintages_fake_jetable <- function() {",
    "  data.frame(id = \"c\", version = \"2023\", stringsAsFactors = FALSE)",
    "}",
    "# Le registre toy (issue #1424 S6) : les entrées d'agrégats en données",
    "# plates — slug, sources (le mini-manifeste), builders par SYMBOLE (nom).",
    "# La fabrique du mini-graphe insère les symboles par as.name(), comme",
    "# grappe_couche1 du graphe réel ; ajouter un thème = ajouter une entrée.",
    "registre_toy <- function() {",
    "  list(",
    "    toy = list(slug = \"toy\", brut_builder = \"construire_fake\",",
    "             vintages_builder = \"vintages_fake\",",
    "             sources = data.frame(",
    "               id = \"a\", fichier = \"entree.txt\", mode = \"cron\",",
    "               type = \"fichier\",",
    "               url = \"https://example.invalid/a.txt\",",
    "               stringsAsFactors = FALSE)),",
    "    toy2 = list(slug = \"toy2\", brut_builder = \"construire_fake2\",",
    "              vintages_builder = \"vintages_fake2\",",
    "              sources = data.frame(",
    "                id = \"b\", fichier = \"entree2.txt\", mode = \"cron\",",
    "                type = \"fichier\",",
    "                url = \"https://example.invalid/b.txt\",",
    "                stringsAsFactors = FALSE)),",
    "    jetable = list(slug = \"jetable\",",
    "                   brut_builder = \"construire_fake_jetable\",",
    "                   vintages_builder = \"vintages_fake_jetable\",",
    "                   sources = data.frame(",
    "                     id = \"c\", fichier = \"entree3.txt\", mode = \"cron\",",
    "                     type = \"fichier\",",
    "                     url = \"https://example.invalid/c.txt\",",
    "                     stringsAsFactors = FALSE))",
    "  )",
    "}",
    "# Le verrou « données réelles » du mini-graphe (issue #342) : le lecteur",
    "# d'entrée et le vérificateur — la même forme que les verifier_*_reel du",
    "# graphe réel (le lecteur appelé PAR SYMBOLE depuis le vérificateur, le",
    "# CHEMIN passé en argument par la cible de fichiers, un stop() bruyant",
    "# sur un verrou cassé). La somme des bases du fichier d'entrée du",
    "# scénario base (1 + 2 + 3 = 6) est le verrou.",
    "lire_entree_toy <- function(chemin) {",
    "  brute <- read.csv(chemin, stringsAsFactors = FALSE)",
    "  brute",
    "}",
    "verifier_toy <- function(entree) {",
    "  base <- lire_entree_toy(entree)",
    "  if (sum(base$base) != 6) {",
    "    stop(\"Verrou toy cassé : la somme de base vaut \", sum(base$base),",
    "         \" (attendu 6).\")",
    "  }",
    "  invisible(TRUE)",
    "}"
  )
  writeLines(src, file.path(projet, "toypkg", "R", "toy.R"))
  recharger_toypkg(projet)
  invisible(projet)
}

# recharger_toypkg --------------------------------------------------------------
# Décharge puis recharge le namespace du mini-paquet : les imports de targets
# (hash_imports) sont recalculés au prochain tar_outdated()/tar_make() — le
# corps modifié est pris en compte.
recharger_toypkg <- function(projet) {
  if ("toypkg" %in% loadedNamespaces()) pkgload::unload("toypkg")
  pkgload::load_all(file.path(projet, "toypkg"), quiet = TRUE)
  invisible(projet)
}

# editer_fonction_toypkg --------------------------------------------------------
# Édite le source du mini-paquet (remplacement fixe, pas de regex — le motif
# contient des $) puis recharge. Retourne invisible.
editer_fonction_toypkg <- function(projet, motif, remplacement) {
  chemin <- file.path(projet, "toypkg", "R", "toy.R")
  src <- readLines(chemin, warn = FALSE)
  src <- sub(motif, remplacement, src, fixed = TRUE)
  writeLines(src, chemin)
  recharger_toypkg(projet)
  invisible(projet)
}

# ecrire_mini_graphe ------------------------------------------------------------
# Le mini-graphe : la même forme que le graphe réel — download (statuts) ->
# fichiers du cache (format = "file", fraîcheur par contenu) -> construire ->
# vintages -> compute -> publish, plus le rapport de run en target indépendant
# réestampillé à chaque run (tar_cue mode = "always") et, depuis l'issue
# #342, le VERROU « données réelles » (verif_toy) : un target LEAF piloté par
# SES entrées — le vérificateur appelé PAR SYMBOLE reçoit le CHEMIN de la
# cible de fichiers (fichiers_toy, hash de contenu) en ARGUMENT (le suivi
# d'imports hashe son corps et, transitivement, celui de SON lecteur
# lire_entree_toy) — la même mécanique que les verif_*_reel du graphe réel.
# Les commandes appellent les fonctions du thème PAR SYMBOLE (le suivi
# d'imports les hashe) ; le manifeste et les chemins sont des variables du
# script (hashées par valeur).
ecrire_mini_graphe <- function(projet) {
  lignes <- c(
    sprintf('if (!requireNamespace("toypkg", quietly = TRUE)) pkgload::load_all("%s", quiet = TRUE)',
            gsub("\\\\", "/", file.path(projet, "toypkg"))),
    "library(targets)",
    'tar_option_set(imports = "toypkg", trust_timestamps = FALSE, error = "continue")',
    'CACHE_RUN <- "data/raw"',
    'MODE_RUN <- "full"',
    'SORTIE_RUN <- "out"',
    "manifeste <- registre_toy()$toy$sources",
    "list(",
    "  tar_target(sources_toy, download_fake(manifeste, cache = CACHE_RUN, mode = MODE_RUN)),",
    '  tar_target(fichiers_toy, { sources_toy; file.path(CACHE_RUN, manifeste$fichier) }, format = "file"),',
    "  tar_target(brut_toy, { fichiers_toy; construire_fake(cache = CACHE_RUN) }),",
    "  tar_target(vintages_toy, vintages_fake()),",
    "  tar_target(payload_toy, compute_fake(brut_toy)),",
    '  tar_target(verif_toy, verifier_toy(entree = fichiers_toy))',
    ")")
  writeLines(lignes, file.path(projet, "_targets.R"))
  invisible(projet)
}

# installer_mini_projet ---------------------------------------------------------
# Crée un mini-projet targets autonome dans tempdir() : le mini-paquet
# (scénario base), le fichier d'entrée, le répertoire de sortie et le
# mini-graphe. Retourne le chemin du projet — le test se place dedans
# (withr::local_dir) : tar_make()/tar_outdated() y trouvent _targets.R et le
# store, sans jamais toucher au graphe ni au store du pipeline.
installer_mini_projet <- function() {
  projet <- tempfile("mini-graphe-")
  dir.create(file.path(projet, "toypkg", "R"), recursive = TRUE)
  dir.create(file.path(projet, "data", "raw"), recursive = TRUE)
  dir.create(file.path(projet, "out"), recursive = TRUE)

  writeLines(TOYPKG_DESCRIPTION, file.path(projet, "toypkg", "DESCRIPTION"))
  writeLines('exportPattern("^[^\\\\.]")', file.path(projet, "toypkg", "NAMESPACE"))
  writeLines(c("code,base", "a,1", "b,2", "c,3"),
             file.path(projet, "data", "raw", "entree.txt"))

  ecrire_source_toypkg(projet, "base")
  ecrire_mini_graphe(projet)
  projet
}

# lire_rapport ------------------------------------------------------------------
# Le rapport de run est retiré avec la publication statique (#1354).

# charger_pieces_graphe ---------------------------------------------------------
# Charge les fonctions de MÉCANIQUE de _targets.R (jamais le graphe entier)
# dans un environnement vierge : parse du fichier, sélection des définitions
# par nom (les affectations `nom <- function(...)`), évaluation dans un
# environnement dont le parent est baseenv. Ce sont les MÊMES fonctions que
# tar_make exécute à la construction, sans les effets de bord du script
# (pkgload::load_all, tar_option_set, le graphe évalué en tête de fichier).
# Défini dans le HELPER (et non dans un fichier de test) : les tests targets
# tournent dans des processus parallèles, un helper est sourcé par chacun.
charger_pieces_graphe <- function(noms) {
  arbres <- parse(file.path(pkgload::pkg_path(), "_targets.R"))
  defs <- arbres[vapply(arbres, function(a) {
    is.call(a) && identical(a[[1]], as.name("<-")) &&
      is.name(a[[2]]) && as.character(a[[2]]) %in% noms
  }, logical(1))]
  stopifnot("définitions introuvables dans _targets.R" = length(defs) == length(noms))
  env <- new.env(parent = baseenv())
  eval(defs, env)
  # revue #1436 N-3 : le sanitiseur id -> suffixe de cible vit dans le paquet
  # (suffixe_source_cible, sources_registre.R) — les pièces chargées ici
  # (symbole_fichier, grappe_couche1, grappe_verrous) l'appellent depuis un
  # environnement parent baseenv : on y injecte la définition de production
  # du namespace, jamais une copie (une seule définition, comme avant).
  assign("suffixe_source_cible",
         getFromNamespace("suffixe_source_cible", "lusk"), envir = env)
  # issue #1462 : grappe_couche1 et les relais partagés résolvent les faits du
  # registre des sources à la construction par ces fonctions du paquet —
  # définitions de production, jamais des copies locales.
  for (nom in c("sources_brut_effectives", "faits_registre_brut",
                "arguments_faits_brut")) {
    assign(nom, getFromNamespace(nom, "lusk"), envir = env)
  }
  env
}

# ecrire_mini_graphe_multi ------------------------------------------------------
# Le mini-graphe PLURITHÈME (issue #341) : une FABRIQUE de grappe
# (grappe_mini) écrite DANS le _targets.R — la même mécanique que la vraie
# grappe_couche1 (#1424 S6 : noms par agrégat via paste0, builders appelés par
# SYMBOLE depuis le registre toy, jamais un nom de thème en dur) — appliquée à
# la LISTE des entrées du registre. La propriété « futur thème » : ajouter un
# thème au mini-graphe = l'ajouter au registre (et ses pièces au paquet) — la
# fabrique ne change pas. Les fichiers de sortie sont par thème
# (out_<theme>.txt) : le mini-graphe n'a pas les fichiers partagés du graphe
# réel (territoires.*, vintages.*, run-report.json) et donc pas leurs chaînes
# de sérialisation — la preuve porte sur la mécanique (registre -> grappe) et
# l'isolation du skip, jamais sur les artefacts partagés (prouvés par le
# graphe réel).
ecrire_mini_graphe_multi <- function(projet, themes = c("toy", "toy2")) {
  slugs_themes <- paste0('"', themes, '"', collapse = ", ")
  lignes <- c(
    sprintf('if (!requireNamespace("toypkg", quietly = TRUE)) pkgload::load_all("%s", quiet = TRUE)',
            gsub("\\\\", "/", file.path(projet, "toypkg"))),
    "library(targets)",
    'tar_option_set(imports = "toypkg", trust_timestamps = FALSE, error = "continue")',
    'CACHE_RUN <- "data/raw"',
    'MODE_RUN <- "full"',
    'SORTIE_RUN <- "out"',
    "# la fabrique de grappe — la même forme que grappe_couche1 du graphe réel",
    "# (#1424 S6) : une grappe par ENTRÉE du registre, les builders appelés PAR",
    "# SYMBOLE (le nom du registre inséré par as.name() — le suivi d'imports",
    "# hashe leur corps), aucun nom de thème en dur, aucune résolution inverse.",
    "grappe_mini <- function(entree, cache = CACHE_RUN, sortie = SORTIE_RUN) {",
    "  nom <- entree$slug",
    "  construire <- as.name(entree$brut_builder)",
    "  vintages_fn <- as.name(entree$vintages_builder)",
    "  sources <- as.name(paste0(\"sources_\", nom))",
    "  fichiers <- as.name(paste0(\"fichiers_\", nom))",
    "  brut <- as.name(paste0(\"brut_\", nom))",
    "  vintages <- as.name(paste0(\"vintages_table_\", nom))",
    "  grappe <- list(",
    "    tar_target_raw(as.character(sources),",
    "               bquote(download_fake(.(entree$sources), cache = .(cache),",
    "                                    mode = MODE_RUN))),",
    '    tar_target_raw(as.character(fichiers),',
    '               bquote({ .(sources); file.path(.(cache), .(entree$sources)$fichier) }),',
    '               format = "file"),',
    "    tar_target_raw(as.character(brut),",
    "               bquote({ .(fichiers); .(construire)(cache = .(cache)) })),",
    "    tar_target_raw(as.character(vintages), bquote(.(vintages_fn)()))",
    "  )",
    "  grappe",
    "}",
    paste0("AGREGATS <- registre_toy()[c(", slugs_themes, ")]"),
    "list(unlist(lapply(AGREGATS, grappe_mini), recursive = FALSE))"
  )
  writeLines(lignes, file.path(projet, "_targets.R"))
  invisible(projet)
}

# installer_mini_projet_multi ---------------------------------------------------
# La variante PLURITHÈME d'installer_mini_projet : le mini-paquet porte toy ET
# toy2 (ecrire_source_toypkg les écrit tous les deux), le fichier d'entrée du
# second thème est créé, et le mini-graphe est construit par la fabrique sur
# les entrées du registre toy nommées par `themes`.
installer_mini_projet_multi <- function(themes = c("toy", "toy2")) {
  projet <- tempfile("mini-multi-")
  dir.create(file.path(projet, "toypkg", "R"), recursive = TRUE)
  dir.create(file.path(projet, "data", "raw"), recursive = TRUE)
  dir.create(file.path(projet, "out"), recursive = TRUE)

  writeLines(TOYPKG_DESCRIPTION, file.path(projet, "toypkg", "DESCRIPTION"))
  writeLines('exportPattern("^[^\\\\.]")', file.path(projet, "toypkg", "NAMESPACE"))
  writeLines(c("code,base", "a,1", "b,2", "c,3"),
             file.path(projet, "data", "raw", "entree.txt"))
  writeLines(c("code,base", "a,1", "b,2", "c,3"),
             file.path(projet, "data", "raw", "entree2.txt"))
  writeLines(c("code,base", "a,10", "b,20", "c,30"),
             file.path(projet, "data", "raw", "entree3.txt"))

  ecrire_source_toypkg(projet, "base")
  ecrire_mini_graphe_multi(projet, themes = themes)
  projet
}
