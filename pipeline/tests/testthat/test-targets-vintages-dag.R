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

dependances_graphe <- function(aretes) {
  function(cible) unique(aretes$from[aretes$to == cible])
}

test_that("chaque vintages_table_* dépend des fichier_<id> de son agrégat (S2/S6)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  # structure lue dans un store ISOLÉ — jamais le store réel (règle #341)
  reseau <- reseau_graphe()
  aretes <- reseau[["edges"]]
  dependances <- dependances_graphe(aretes)
  noms <- reseau$vertices$name[reseau$vertices$type == "stem"]

  # Issue #1424 S6 : les sous-ensembles viennent des entrées du registre des
  # agrégats (sources déclarées par agrégat), jamais d'un descripteur.
  themes <- registre_agregats()
  for (theme in names(themes)) {
    cible <- paste0("vintages_table_", theme)
    attendus <- paste0("fichier_", suffixe_cible_source(themes[[theme]]$sources))
    # les `fichier_<id>` ordonnent les téléchargements (sidecars) ET portent
    # la fraîcheur par contenu — les deux rôles de l'ancienne paire
    # sources_/fichiers_<thème>, désormais par source.
    expect_true(all(attendus %in% dependances(cible)),
                info = paste(cible, "ne dépend pas de tous ses fichier_<id>"))
    expect_false(any(c(paste0("sources_", theme),
                       paste0("fichiers_", theme)) %in% noms),
                 info = paste("ancienne famille absente :", theme))
  }
  # Programmes suit la même règle sur ses six sources (déjà dans la boucle
  # ci-dessus via le registre — épingle explicite conservée)
  attendus_prog <- paste0("fichier_",
                          suffixe_cible_source(sources_pour(registre_agregats()[["programmes"]]$sources)$id))
  expect_true(all(attendus_prog %in% dependances("vintages_table_programmes")))
  expect_false(any(c("sources_programmes", "fichiers_programmes") %in% noms))
})

test_that("les commandes des vintages portent le garde de fail-closed nourri du registre (S2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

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
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(", cmd_p, fixed = TRUE))
  expect_true(grepl("sources_pour(", cmd_p, fixed = TRUE))
  expect_false(grepl("fichiers_programmes", cmd_p, fixed = TRUE))
})

test_that("les commandes vintages des producteurs sans builder portent les ids déclarés au registre (S7 P0, revue #1439 S-2)", {
  # S7 P0 : les wrappers `vintages_<thème>()` sont supprimés — grappe_couche1
  # projette directement le sous-ensemble du registre pour démographie,
  # économie, milieux et programmes (`vintages_builder = NULL`). La preuve
  # porte sur le GRAPHE, pas sur une re-projection : les ids LITTÉRAUX dans
  # chaque commande `vintages_table_<slug>` du vrai manifeste (projection
  # directe ET garde attestée, deux occurrences `sources_pour(c(…))`) égalent
  # exactement les sources déclarées de l'agrégat, dans l'ordre du registre.
  # Un mutant émettant un mauvais sous-ensemble dans la commande — deps
  # correctes par ailleurs — casse cette assertion.
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  manifeste <- manifeste_graphe()
  commande <- function(nom) {
    gsub("\\s+", " ", manifeste$command[manifeste$name == nom])
  }
  ids_des_sources_pour <- function(cmd) {
    groupes <- regmatches(
      cmd, gregexpr('sources_pour\\(c\\(([^)]*)\\)\\)', cmd))[[1]]
    lapply(groupes, function(g) {
      contenu <- sub('^sources_pour\\(c\\((.*)\\)\\)$', '\\1', g)
      ids <- regmatches(contenu, gregexpr('"[^"]+"', contenu))[[1]]
      gsub('"', "", ids, fixed = TRUE)
    })
  }
  trie <- function(tab) {
    tab <- as.data.frame(tab)
    tab <- tab[order(tab$id), , drop = FALSE]
    rownames(tab) <- NULL
    tab
  }
  cache_vide <- tempfile("cache-vintages-s2-")
  dir.create(cache_vide, recursive = TRUE)

  for (slug in c("demographie", "economie", "milieux", "programmes")) {
    entree <- registre_agregats()[[slug]]
    expect_null(entree$vintages_builder, info = slug)
    cmd <- commande(paste0("vintages_table_", slug))
    expect_true(grepl("vintages_depuis_manifest(sources_pour(c(", cmd,
                      fixed = TRUE), info = slug)
    ensembles <- ids_des_sources_pour(cmd)
    expect_true(length(ensembles) == 2L, info = slug)
    for (ids in ensembles) {
      expect_identical(ids, entree$sources, info = slug)
    }
  }

  # Habitat : les lignes non-API valent la projection ; les lignes DPE
  # (base roulante) suivent le repli historique du builder (lockfile/sidecar,
  # sinon date du run) — jamais une ligne sans horloge.
  hab <- vintages_habitat(cache_vide)
  proj_hab <- trie(vintages_depuis_manifest(
    sources_pour(sources_pour(registre_agregats()[["habitat"]]$sources)$id), cache = cache_vide))
  ids_api <- sources_pour(registre_agregats()[["habitat"]]$sources)$id[sources_pour(registre_agregats()[["habitat"]]$sources)$type == "api"]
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
