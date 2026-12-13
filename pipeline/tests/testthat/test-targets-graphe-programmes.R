# test-targets-graphe-programmes --------------------------------------------------
# Issue #1364 PR2 : le câblage v2 du producteur Programmes sur la forme
# #1424 S3 — les quatre formes du registre (`forme_<id>`), l'agrégat
# `agregats_programmes` et ses relais tracés par contenu (conventions SCDL,
# base EPCI), `brut_programmes` / `vintages_table_programmes` rebuilds from
# the registry subsets via the shared per-source mechanism, et les deux
# verrous (`verif_programmes`, `verif_subventions`) dans le registre commun
# des verrous. La chaîne bespoke `programmes_publication()` (et sa cible
# `publie_programmes`) est SUPPRIMÉE : plus aucune cible de publication v1
# pour programmes dans le graphe. #1364 PR3 : le seam `publier_programmes`
# lui-même est supprimé avec les faits et les Parquets retenus.
#
# Programmes n'est PAS un slug THEMES_RUN (décision #1364 Q-P5 superseded
# par #1424) : sa grappe est portée par le run COMPLET (LUSK_THEMES vide) —
# une forme ciblée (`tar_make(names = "forme_couverture_programmes")`)
# ne tire alors que ses sources, son agrégat et la référence. Un run
# restreint ne câble RIEN de programmes.
#
# Deux portes, aucune donnée réelle (CI-safe), le même motif que
# test-targets-graphe-cinq-themes :
#   - STRUCTURE : le VRAI graphe (tar_manifest / tar_network sur le
#     _targets.R du pipeline) — présence unique, commandes par symbole,
#     clôture amont exacte, absence sur run restreint ;
#   - les lectures de structure passent par le store isolé du helper
#     partagé (jamais le store réel, jamais de unlink — course parallèle).

test_that("le run complet câble les formes programmes une fois, sans publie_programmes", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # aucun doublon de cible, jamais une seconde copie du brut/des vintages
  expect_identical(anyDuplicated(noms), 0L)
  for (cible in c("brut_programmes", "vintages_table_programmes",
                  "agregats_programmes",
                  "conventions_subventions_programmes",
                  "verif_programmes", "verif_subventions",
                  paste0("forme_", ids_ressources_registre("programmes")))) {
    expect_identical(length(which(noms == cible)), 1L, info = cible)
  }
  # Issue #1424 S4 : la base EPCI est la cible PARTAGÉE unique
  # (`base_epci`) — l'ex-relais programmes (et son jumeau économie)
  # n'existe plus ; le squelette canonique partagé est câblé une fois.
  expect_identical(length(which(noms == "base_epci")), 1L)
  expect_identical(length(which(noms == "squelette_canonique")), 1L)
  expect_false(any(c("base_epci_programmes", "base_epci_economie") %in% noms))
  # plus aucune cible de la chaîne bespoke supprimée
  expect_false("publie_programmes" %in% noms)
  expect_false(any(c("sources_programmes", "fichiers_programmes") %in% noms))
  expect_false(any(grepl("^fichier_programmes_", noms)))
  # les six sources vivent dans la grappe par source (S2), pas en bespoke
  ids_programmes <- MANIFEST_PROGRAMMES_COMPLET$id
  expect_true(all(paste0("source_", suffixe_cible_source(ids_programmes)) %in% noms))
  expect_true(all(paste0("fichier_", suffixe_cible_source(ids_programmes)) %in% noms))
})

test_that("les commandes programmes appellent leurs builders et relais PAR SYMBOLE", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- function(nom) gsub("\\s+", "", manifeste$command[manifeste$name == nom])

  # le brut : le builder du thème par symbole, fraîcheur par contenu des
  # fichiers du sous-ensemble registre (les six du manifeste complet)
  expect_true(grepl("construire_donnees_programmes(cache=",
                    commande("brut_programmes"), fixed = TRUE))
  for (id in MANIFEST_PROGRAMMES_COMPLET$id) {
    expect_true(grepl(paste0("fichier_", suffixe_cible_source(id)),
                      commande("brut_programmes"), fixed = TRUE), info = id)
  }
  expect_false(grepl("fichiers_programmes", commande("brut_programmes"),
                     fixed = TRUE))

  # les vintages : projection du builder par symbole + garde attestée,
  # ordonnées après les mêmes fichiers par contenu
  expect_true(grepl("vintages_programmes(cache=", commande("vintages_table_programmes"),
                    fixed = TRUE))
  expect_true(grepl("verifier_vintages_attestees(table_vintages,sources_pour(",
                    commande("vintages_table_programmes"), fixed = TRUE))
  # le môle de garde reçoit l'exact sous-ensemble registre du producteur
  for (id in MANIFEST_PROGRAMMES_COMPLET$id) {
    expect_true(grepl(paste0('"', id, '"'),
                      commande("vintages_table_programmes"), fixed = TRUE),
                info = id)
  }

  # les relais tracés (#1364 PR2, précédent économie Q-E6) : les
  # conventions SCDL suivent le FICHIER SCDL par contenu (jamais un chemin
  # de cache lu dans l'agrégateur) ; la base EPCI est la cible PARTAGÉE
  # `base_epci` (issue #1424 S4 — lue par lire_epci dans SA commande
  # depuis l'extraction partagée, qui suit le zip par contenu :
  # aucun symbole `fichier_epci` nu redondant, revue #1433 S-1)
  expect_true(grepl("fichier_subventions_scdl",
                    commande("conventions_subventions_programmes"), fixed = TRUE))
  expect_true(grepl("construire_donnees_subventions(cache=",
                    commande("conventions_subventions_programmes"), fixed = TRUE))
  expect_true(grepl(")$conventions",
                    commande("conventions_subventions_programmes"), fixed = TRUE))
  expect_false("base_epci_programmes" %in% manifeste$name)
  expect_true(grepl("lire_epci(fichier_epci_extrait)",
                    commande("base_epci"), fixed = TRUE))
  expect_false(grepl("(^|[^A-Za-z0-9_])fichier_epci([^A-Za-z0-9_]|$)",
                     commande("base_epci")),
               info = "base_epci nomme encore le zip nu (S-1)")

  # l'agrégat : l'agrégateur par symbole sur le brut et ses trois entrées
  # NOMMÉES (conventions, base_epci, vintages — les paramètres de
  # construire_agregats_programmes au-delà de donnees)
  expect_true(grepl(
    paste0("construire_agregats_programmes(brut_programmes,",
           "conventions=conventions_subventions_programmes,",
           "base_epci=base_epci,",
           "vintages=vintages_table_programmes)"),
    commande("agregats_programmes"), fixed = TRUE))

  # chaque forme : la composition partagée du graphe généralisé (S3)
  for (id in ids_ressources_registre("programmes")) {
    cmd <- commande(paste0("forme_", id))
    expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(paste0("ressource_", id,
                             "(agregats_programmes,jeu,vintages_table_programmes)"),
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(
      "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
      cmd, fixed = TRUE), info = id)
  }

  # les verrous : fonctions réelles par symbole, arguments fichiers par
  # contenu (les sources du thème + la base EPCI extraite partagée)
  expect_true(grepl("verifier_programmes_reel", commande("verif_programmes"),
                    fixed = TRUE))
  for (sym in c("fichier_acv", "fichier_pvd", "fichier_crte",
                "fichier_territoires_industrie", "fichier_ort",
                "fichier_subventions_scdl", "fichier_epci_extrait")) {
    expect_true(grepl(sym, commande("verif_programmes"), fixed = TRUE),
                info = sym)
  }
  expect_true(grepl("verifier_subventions_reel", commande("verif_subventions"),
                    fixed = TRUE))
  expect_true(grepl("fichier_subventions_scdl", commande("verif_subventions"),
                    fixed = TRUE))
  expect_true(grepl("fichier_epci_extrait", commande("verif_subventions"),
                    fixed = TRUE))
  # plus aucune commande du graphe n'appelle le seam v1 programmes
  expect_false(any(grepl("publier_programmes(", manifeste$command,
                         fixed = TRUE)))
  expect_false(any(grepl("publie_programmes", manifeste$command,
                         fixed = TRUE)))
})

test_that("un run restreint ne câble RIEN du thème Programmes", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "demographie")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  expect_false(any(c("publie_programmes", "brut_programmes",
                     "vintages_table_programmes", "agregats_programmes",
                     "conventions_subventions_programmes",
                     "base_epci_programmes",
                     "verif_programmes", "verif_subventions",
                     paste0("forme_", ids_ressources_registre("programmes")),
                     paste0("source_", suffixe_cible_source(MANIFEST_PROGRAMMES_COMPLET$id)),
                     paste0("fichier_", suffixe_cible_source(MANIFEST_PROGRAMMES_COMPLET$id))) %in% noms))
  # la sélection restreinte des cinq thèmes fonctionne toujours
  expect_true(all(c("brut_demographie",
                    paste0("forme_", ids_ressources_registre("demographie"))) %in% noms))
})

test_that("LUSK_THEMES=programmes reste inconnu : programmes n'est pas un slug THEMES_RUN (#1364 Q-P5/#1424)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "programmes")

  expect_error(manifeste_graphe(), "inconnu")
})

test_that("clôture amont exacte d'une forme programmes : ses sources, son agrégat, ses relais, la référence", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  # clôture amont restreinte aux cibles du graphe (même lecture que le
  # test de sélection chirurgicale de test-targets-graphe-cinq-themes)
  amont <- function(cible) {
    vus <- cible
    file <- cible
    while (length(file)) {
      suivants <- setdiff(unique(aretes$from[aretes$to %in% file]), vus)
      vus <- c(vus, suivants)
      file <- suivants
    }
    intersect(vus, stems)
  }
  dependances_directes <- function(cible) unique(aretes$from[aretes$to == cible])

  # dépendances directes de l'agrégat : exactement le brut, ses deux
  # relais et la table des vintages — jamais un chemin de cache
  expect_setequal(
    intersect(dependances_directes("agregats_programmes"), stems),
    c("brut_programmes", "conventions_subventions_programmes",
      "base_epci", "vintages_table_programmes"))
  # les relais suivent leurs fichiers par contenu : SCDL pour les
  # conventions, extraction partagée pour la base partagée (qui suit
  # le zip transitivement — S4/S-1 : pas d'arête directe redondante)
  expect_true("fichier_subventions_scdl" %in%
                dependances_directes("conventions_subventions_programmes"))
  expect_identical(
    intersect(dependances_directes("base_epci"), stems),
    "fichier_epci_extrait")

  for (id in ids_ressources_registre("programmes")) {
    cible <- paste0("forme_", id)
    expect_setequal(
      intersect(dependances_directes(cible), stems),
      c("agregats_programmes", "forme_reference_territoires",
        "vintages_table_programmes"))
  }

  amont_forme <- amont("forme_couverture_programmes")
  # la chaîne programmes entière est amont
  expect_true(all(c("agregats_programmes", "brut_programmes",
                    "vintages_table_programmes",
                    "conventions_subventions_programmes",
                    "base_epci", "squelette_canonique",
                    "forme_reference_territoires", "reference_canonique",
                    "fichier_epci_extrait", "fichier_epci_geo_api",
                    "classes_densite", "classes_littoral",
                    "appartenances_geographiques",
                    "zones_appartenances") %in% amont_forme))
  # EXACTEMENT ses sources : les six du manifeste complet (dont le fichier
  # SCDL, via le brut, les vintages et le relais de conventions), le zip
  # EPCI (via la base partagée) et le référentiel partagé de la référence
  # canonique — jamais la source exclusive d'un autre producteur
  ids_attendus <- unique(c(MANIFEST_PROGRAMMES_COMPLET$id, "epci",
                           MANIFEST_CLASSES_DENSITE$id,
                           MANIFEST_CLASSES_LITTORAL$id,
                           MANIFEST_APPARTENANCES$id))
  sources_attendues <- c(
    paste0("source_", suffixe_cible_source(ids_attendus)),
    paste0("fichier_", suffixe_cible_source(ids_attendus)),
    "fichier_epci_geo_api", "fichier_epci_extrait")
  sources_amont <- grep("^(source_|fichier_)", amont_forme, value = TRUE)
  expect_identical(sort(sources_amont), sort(sources_attendues))
  # jamais le brut/l'agrégat/les vintages ni les formes d'un autre
  # producteur, jamais un verrou, jamais publie_programmes
  for (autre in c("habitat", "demographie", "economie", "milieux",
                  "mobilite")) {
    expect_false(any(c(paste0("brut_", autre), paste0("agregats_", autre),
                       paste0("vintages_table_", autre)) %in% amont_forme),
                 info = paste("programmes ne doit pas tirer", autre))
  }
  formes_amont <- setdiff(grep("^forme_", amont_forme, value = TRUE),
                          c("forme_couverture_programmes",
                            "forme_reference_territoires"))
  expect_identical(length(formes_amont), 0L)
  expect_false(any(grepl("^verif_", amont_forme)))
  expect_false("publie_programmes" %in% amont_forme)
})

test_that("la chaîne programmes ne nourrit que ses formes : rien des CINQ thèmes n'en dépend", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")
  reseau <- reseau_graphe()
  aretes <- reseau$edges

  cibles_programmes <- c(
    paste0("source_", suffixe_cible_source(MANIFEST_PROGRAMMES_COMPLET$id)),
    paste0("fichier_", suffixe_cible_source(MANIFEST_PROGRAMMES_COMPLET$id)),
    "brut_programmes", "vintages_table_programmes", "agregats_programmes",
    "conventions_subventions_programmes",
    paste0("forme_", ids_ressources_registre("programmes")),
    "verif_programmes", "verif_subventions")
  aval <- unique(aretes$to[aretes$from %in% cibles_programmes])
  cinq_themes <- c("demographie", "habitat", "economie", "mobilite", "milieux")
  cibles_autres <- c(
    paste0("brut_", cinq_themes), paste0("agregats_", cinq_themes),
    paste0("vintages_table_", cinq_themes),
    paste0("publie_", cinq_themes), paste0("payload_", cinq_themes),
    paste0("forme_", unlist(lapply(cinq_themes, function(s) {
      tryCatch(ids_ressources_registre(s), error = function(e) character(0))
    }), use.names = FALSE)))
  expect_false(any(aval %in% cibles_autres))
})
