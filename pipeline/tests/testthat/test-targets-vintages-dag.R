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
  # #1424 S7 P3 : la cible se lit sur l'entrée (`vintages`) — eco et
  # structure partagent vintages_table_sirene (vérifiée une fois).
  themes <- registre_agregats()
  vus <- character(0)
  for (theme in names(themes)) {
    cible <- themes[[theme]]$vintages
    if (cible %in% vus) next
    vus <- c(vus, cible)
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
  # Les deux blocs ex-programmes suivent la même règle sur leurs
  # sous-ensembles propres (#1424 S7 P4 : cinq ANCT d'un côté, la SCDL de
  # l'autre — déjà dans la boucle ci-dessus via le registre, épingle
  # explicite conservée par bloc, jamais l'ancien slug bundle)
  for (slug_p4 in c("membres_programmes", "subventions")) {
    attendus_prog <- paste0("fichier_",
      suffixe_cible_source(sources_pour(registre_agregats()[[slug_p4]]$sources)$id))
    expect_true(all(attendus_prog %in% dependances(
      registre_agregats()[[slug_p4]]$vintages)), info = slug_p4)
  }
  expect_false("vintages_table_programmes" %in% noms)
  expect_false(any(c("sources_programmes", "fichiers_programmes") %in% noms))
})

test_that("les commandes des vintages portent le garde de fail-closed nourri du registre (S2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # #1424 S7 P3 : les tables des blocs sont nommées par leur contenu
  # (sirene partagée éco+structure, effectifs, chomage).
  for (cible in c("vintages_table_population", "vintages_table_logement_stock",
                  "vintages_table_prix_dvf", "vintages_table_dpe",
                  "vintages_table_sirene",
                  "vintages_table_effectifs_salaries",
                  "vintages_table_chomage",
                  "vintages_table_artificialisation",
                  "vintages_table_enaf",
                  "vintages_table_voitures_menage",
                  "vintages_table_reseaux",
                  "vintages_table_offre_cyclable",
                  "vintages_table_stationnement",
                  "vintages_table_ravitaillement")) {
    theme <- sub("^vintages_table_", "", cible)
    cmd <- commande(cible)
    expect_true(grepl("verifier_vintages_attestees", cmd, fixed = TRUE), info = theme)
    # le garde lit le sous-ensemble du registre, pas un manifeste de thème
    expect_true(grepl("sources_pour(", cmd, fixed = TRUE), info = theme)
    expect_false(grepl(paste0("manifeste_", theme), cmd, fixed = TRUE), info = theme)
  }
  # #1424 S7 P4 : les deux tables ex-programmes portent le même garde,
  # chacune nourrie de SON sous-ensemble (cinq ids pour les adhésions,
  # un id sans c(...) pour les subventions)
  for (cible_p4 in c("vintages_table_membres_programmes",
                     "vintages_table_subventions")) {
    cmd_p <- commande(cible_p4)
    expect_true(grepl("verifier_vintages_attestees", cmd_p, fixed = TRUE),
                info = cible_p4)
    expect_true(grepl("sources_pour(", cmd_p, fixed = TRUE), info = cible_p4)
    expect_false(grepl("fichiers_programmes", cmd_p, fixed = TRUE),
                 info = cible_p4)
  }
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(",
                    commande("vintages_table_membres_programmes"), fixed = TRUE))
  expect_true(grepl('vintages_depuis_manifest(sources_pour("subventions_scdl")',
                    commande("vintages_table_subventions"), fixed = TRUE))
})

test_that("les commandes vintages des producteurs sans builder portent les ids déclarés au registre (S7 P0, revue #1439 S-2)", {
  # S7 P0 : les wrappers `vintages_<thème>()` sont supprimés — grappe_couche1
  # projette directement le sous-ensemble du registre pour démographie,
  # les blocs SIRENE/Flores/RP, les deux blocs ex-milieux et les deux
  # blocs ex-programmes
  # (`vintages_builder = NULL`). La preuve porte sur le GRAPHE, pas sur une
  # re-projection : les ids LITTÉRAUX dans chaque commande du vrai manifeste
  # (projection directe ET garde attestée, deux occurrences `sources_pour(…)`
  # — en `c(…)` dès deux ids, en chaîne simple pour sirene/rp_chomage)
  # égalent exactement les sources déclarées de l'agrégat, dans l'ordre du
  # registre. Un mutant émettant un mauvais sous-ensemble dans la commande —
  # deps correctes par ailleurs — casse cette assertion.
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

  for (slug in c("population", "logement_stock", "prix_dvf", "eco_activites",
                 "structure_etablissements", "effectifs_salaries", "chomage",
                 "artificialisation", "enaf", "membres_programmes",
                 "subventions", "voitures_menage", "reseaux",
                 "offre_cyclable", "stationnement", "ravitaillement")) {
    entree <- registre_agregats()[[slug]]
    expect_null(entree$vintages_builder, info = slug)
    # La cible se lit sur l'entrée (sirene est partagée éco+structure).
    cmd <- commande(entree$vintages)
    if (length(entree$sources) == 1L) {
      # Source unique : sources_pour("<id>") sans c(…), deux occurrences.
      motif <- paste0('sources_pour("', entree$sources[[1L]], '")')
      expect_true(grepl("vintages_depuis_manifest(", cmd, fixed = TRUE),
                  info = slug)
      expect_identical(
        length(regmatches(cmd, gregexpr(motif, cmd, fixed = TRUE))[[1L]]),
        2L, info = slug)
    } else {
      expect_true(grepl("vintages_depuis_manifest(sources_pour(c(", cmd,
                        fixed = TRUE), info = slug)
      ensembles <- ids_des_sources_pour(cmd)
      expect_true(length(ensembles) == 2L, info = slug)
      for (ids in ensembles) {
        expect_identical(ids, entree$sources, info = slug)
      }
    }
  }

  # DPE (S7 P2) : la table ne porte que les 4 sources de la base roulante ;
  # ses lignes suivent le repli du builder réel (lockfile/sidecar, sinon date
  # du run) — jamais une ligne sans horloge. Identité/source/licence égales à
  # la projection directe des mêmes sources.
  hab <- vintages_dpe(cache_vide)
  proj_hab <- trie(vintages_depuis_manifest(
    sources_pour(registre_agregats()[["dpe"]]$sources), cache = cache_vide))
  expect_identical(trie(hab[, c("id", "source", "licence")]),
                   trie(proj_hab[, c("id", "source", "licence")]))
  expect_setequal(hab$id, MANIFEST_DPE$id)
  expect_true(all(grepl("^[0-9]{4}-[0-9]{2}$", hab$version)))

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
