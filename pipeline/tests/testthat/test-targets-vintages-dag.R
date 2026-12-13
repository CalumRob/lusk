# DAG des vintages publiées (issue #1114 ; forme par source issue #1424 S2) ---
# La table d'un thème doit être construite APRÈS le téléchargement de SES sources
# et rejouer quand leurs octets changent. Les sidecars (`data/.digests-cache/*.json`) sont
# des entrées non suivies : sans dépendance explicite sur les cibles de
# téléchargement, la table part de littérals de manifeste et n'est jamais
# invalidée. Depuis S2, la dépendance est PAR SOURCE : `vintages_table_<thème>`
# dépend directement des `fichier_<id>` de son sous-ensemble du registre
# (plus d'`sources_<thème>` / `fichiers_<thème>`), et le garde fail-closed est
# nourri du sous-ensemble du registre (`sources_pour(ids)`).
# Deux portes, aucune donnée réelle : la structure du VRAI graphe
# (tar_network/tar_manifest sur _targets.R) et l'égalité des VALEURS des
# tables des quatre producteurs v2 avec la projection du registre.

suffixe_cible_test <- function(id) gsub("-", "_", id, fixed = TRUE)
dependances_graphe <- function(aretes) {
  function(cible) unique(aretes$from[aretes$to == cible])
}

test_that("chaque vintages_table_* dépend des fichier_<id> de son thème (S2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  # structure lue dans un store ISOLÉ — jamais le store réel (règle #341)
  reseau <- reseau_graphe()
  aretes <- reseau[["edges"]]
  dependances <- dependances_graphe(aretes)
  noms <- reseau$vertices$name[reseau$vertices$type == "stem"]

  themes <- list(
    demographie = theme_demographie, habitat = theme_habitat,
    economie = theme_economie, mobilite = theme_mobilite,
    milieux = theme_milieux
  )
  for (theme in names(themes)) {
    cible <- paste0("vintages_table_", theme)
    attendus <- paste0("fichier_", suffixe_cible_test(themes[[theme]]()$manifest$id))
    # les `fichier_<id>` ordonnent les téléchargements (sidecars) ET portent
    # la fraîcheur par contenu — les deux rôles de l'ancienne paire
    # sources_/fichiers_<thème>, désormais par source.
    expect_true(all(attendus %in% dependances(cible)),
                info = paste(cible, "ne dépend pas de tous ses fichier_<id>"))
    expect_false(any(c(paste0("sources_", theme),
                       paste0("fichiers_", theme)) %in% noms),
                 info = paste("ancienne famille absente :", theme))
  }
  # Programmes, sur un run COMPLET, suit la même règle sur ses six sources
  attendus_prog <- paste0("fichier_", MANIFEST_PROGRAMMES_COMPLET$id)
  expect_true(all(attendus_prog %in% dependances("vintages_table_programmes")))
  expect_false(any(c("sources_programmes", "fichiers_programmes") %in% noms))
})

test_that("les commandes des vintages portent le garde de fail-closed nourri du registre (S2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  for (theme in c("demographie", "habitat", "economie", "mobilite", "milieux")) {
    cmd <- commande(paste0("vintages_table_", theme))
    expect_true(grepl("verifier_vintages_attestees", cmd, fixed = TRUE), info = theme)
    # le garde lit le sous-ensemble du registre, pas un manifeste de thème
    expect_true(grepl("sources_pour(", cmd, fixed = TRUE), info = theme)
    expect_false(grepl(paste0("manifeste_", theme), cmd, fixed = TRUE), info = theme)
  }
  cmd_p <- commande("vintages_table_programmes")
  expect_true(grepl("verifier_vintages_attestees", cmd_p, fixed = TRUE))
  expect_true(grepl("vintages_programmes(cache =", cmd_p, fixed = TRUE))
  expect_true(grepl("sources_pour(", cmd_p, fixed = TRUE))
  expect_false(grepl("fichiers_programmes", cmd_p, fixed = TRUE))
})

test_that("les tables des quatre producteurs v2 valent la projection du registre (S2)", {
  # Même builders, mêmes valeurs : la table de chaque thème est la projection
  # du sous-ensemble du registre sur ses ids (égalité à l'ordre des lignes
  # près — l'ordre des lignes d'une table de vintages n'est pas publié).
  trie <- function(tab) {
    tab <- as.data.frame(tab)
    tab <- tab[order(tab$id), , drop = FALSE]
    rownames(tab) <- NULL
    tab
  }
  cache_vide <- tempfile("cache-vintages-s2-")
  dir.create(cache_vide, recursive = TRUE)

  compare <- function(nom, table_theme, ids) {
    projection <- vintages_depuis_manifest(sources_pour(ids), cache = cache_vide)
    expect_identical(trie(table_theme), trie(projection))
  }
  compare("demographie", vintages_demographie(), MANIFEST_DEMOGRAPHIE$id)
  compare("economie", vintages_economie(cache_vide), MANIFEST_ECONOMIE$id)
  compare("milieux", vintages_milieux(), MANIFEST_MILIEUX$id)

  # Habitat : les lignes non-API valent la projection ; les lignes DPE
  # (base roulante) suivent le repli historique du builder (lockfile/sidecar,
  # sinon date du run) — jamais une ligne sans horloge.
  hab <- vintages_habitat(cache_vide)
  proj_hab <- trie(vintages_depuis_manifest(
    sources_pour(MANIFEST_HABITAT$id), cache = cache_vide))
  ids_api <- MANIFEST_HABITAT$id[MANIFEST_HABITAT$type == "api"]
  expect_identical(trie(hab[!hab$id %in% ids_api, ]),
                   trie(proj_hab[!proj_hab$id %in% ids_api, ]))
  expect_setequal(hab$id[hab$id %in% ids_api], ids_api)
  expect_true(all(grepl("^[0-9]{4}-[0-9]{2}$",
                        hab$version[hab$id %in% ids_api])))

  # Mobilité (non expédiée) : la table perd son doublon RP — la ligne
  # voitures/ménage est `logements` datée 2026-06-30 (Q2), et les quatre
  # états OCS-GE courants restent des entrées techniques exclues.
  mob <- vintages_mobilite(cache_vide)
  expect_true("logements" %in% mob$id)
  expect_equal(mob$date_publication[mob$id == "logements"], "2026-06-30")
  expect_false(any(IDS_SOURCES_RETIRES %in% mob$id))
  expect_false(any(IDS_OCSGE_ARTIFICIALISATION_COURANTS %in% mob$id))
  expect_true("ocsge_reseaux_routiers" %in% mob$id)
})
