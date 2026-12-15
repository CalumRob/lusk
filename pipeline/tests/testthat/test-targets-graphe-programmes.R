# test-targets-graphe-programmes --------------------------------------------------
# Issue #1364 PR2 : le câblage v2 du producteur Programmes sur la forme
# #1424 S3 — les quatre formes du registre (`forme_<id>`), les deux agrégats
# scindés par contenu en #1424 S7 P4 (`agregats_membres_programmes`,
# `agregats_subventions`) avec leurs bruts et tables des vintages propres
# (le brut des subventions EST l'ancien relais de conventions tracé par
# contenu), et les deux verrous par sujet (`verif_membres_programmes`,
# `verif_subventions`) dans le registre commun des verrous. La chaîne bespoke
# `programmes_publication()` (et sa cible `publie_programmes`) est SUPPRIMÉE :
# plus aucune cible de publication v1 pour programmes dans le graphe.
# #1364 PR3 : le seam `publier_programmes` lui-même est supprimé avec les
# faits et les Parquets retenus. Les noms HISTORIQUES du bundle supprimé
# (`agregats_programmes`, `brut_programmes`, `vintages_table_programmes`,
# `conventions_subventions_programmes`, `verif_programmes`) restent épinglés
# absents tels quels, jamais renommés aux noms courants (règle P1).
#
# Les deux blocs ex-programmes sont des agrégats comme les autres
# (issue #1424 S6) : leur grappe est toujours définie et une forme ciblée
# (`tar_make(names = "forme_couverture_programmes")`) ne tire que ses sources,
# son agrégat et la référence — épinglé par les tests de clôture ci-dessous,
# dont l'exactitude PAR BLOC fait la preuve de la scission chirurgicale :
# une forme membres ne tire AUCUNE source SCDL, une forme subventions ne
# tire AUCUNE source ANCT.
#
# Deux portes, aucune donnée réelle (CI-safe), le même motif que
# test-targets-graphe-complet :
#   - STRUCTURE : le VRAI graphe (tar_manifest / tar_network sur le
#     _targets.R du pipeline) — présence unique, commandes par symbole,
#     clôture amont exacte ;
#   - les lectures de structure passent par le store isolé du helper
#     partagé (jamais le store réel, jamais de unlink — course parallèle).

# Le routage ressource -> bloc se DÉRIVE du registre des ressources (jamais
# une table recopiée) et refuse bruyamment un agrégat inconnu : un futur
# bloc ne peut pas être testé contre le mauvais agrégat en silence
# (leçon revue #1441 S3).
bloc_programmes_de <- function(id) {
  registre <- registre_ressources()
  rang <- match(id, vapply(registre, `[[`, character(1), "id"))
  if (is.na(rang)) {
    stop("bloc_programmes_de — ressource inconnue du registre : ", id,
         call. = FALSE)
  }
  agregat <- registre[[rang]]$agregat
  blocs_connus <- c("agregats_membres_programmes", "agregats_subventions")
  if (!agregat %in% blocs_connus) {
    stop("bloc_programmes_de — agrégat inconnu pour la ressource ", id,
         " : ", agregat, " (routage de test à étendre, jamais un défaut).",
         call. = FALSE)
  }
  list(agregat = agregat,
       vintages = registre[[rang]]$vintages,
       slug = sub("^agregats_", "", agregat))
}

test_that("le run complet câble les formes programmes une fois, sans publie_programmes", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # aucun doublon de cible, jamais une seconde copie d'un brut/des vintages
  expect_identical(anyDuplicated(noms), 0L)
  cibles_blocs <- c(
    "brut_membres_programmes", "vintages_table_membres_programmes",
    "agregats_membres_programmes",
    "brut_subventions", "vintages_table_subventions", "agregats_subventions",
    "verif_membres_programmes", "verif_subventions",
    paste0("forme_", c(ids_ressources_registre("membres_programmes"),
                       ids_ressources_registre("subventions"))))
  for (cible in cibles_blocs) {
    expect_identical(length(which(noms == cible)), 1L, info = cible)
  }
  # les noms HISTORIQUES du bundle programmes supprimé ne réapparaissent pas
  expect_false(any(c("brut_programmes", "vintages_table_programmes",
                     "agregats_programmes",
                     "conventions_subventions_programmes",
                     "verif_programmes") %in% noms))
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
  # les six sources vivent dans la grappe par source (S2), pas en bespoke :
  # cinq ANCT pour les adhésions, la SCDL pour les subventions
  ids_blocs <- c(registre_agregats()[["membres_programmes"]]$sources,
                 registre_agregats()[["subventions"]]$sources)
  expect_identical(ids_blocs,
                   c("acv", "pvd", "crte", "territoires_industrie", "ort",
                     "subventions_scdl"))
  ids_programmes <- sources_pour(ids_blocs)$id
  expect_true(all(paste0("source_", suffixe_cible_source(ids_programmes)) %in% noms))
  expect_true(all(paste0("fichier_", suffixe_cible_source(ids_programmes)) %in% noms))
})

test_that("les commandes programmes appellent leurs builders et relais PAR SYMBOLE", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  commande <- function(nom) gsub("\\s+", "", manifeste$command[manifeste$name == nom])

  # le brut des adhésions : le builder des cinq lecteurs ANCT par symbole,
  # fraîcheur par contenu des fichiers de SON sous-ensemble (les cinq ANCT,
  # jamais la SCDL)
  expect_true(grepl("construire_donnees_programmes(cache=",
                    commande("brut_membres_programmes"), fixed = TRUE))
  for (id in registre_agregats()[["membres_programmes"]]$sources) {
    expect_true(grepl(paste0("fichier_", suffixe_cible_source(id)),
                      commande("brut_membres_programmes"), fixed = TRUE), info = id)
  }
  expect_false(grepl("fichier_subventions_scdl",
                     commande("brut_membres_programmes"), fixed = TRUE))
  expect_false(grepl("fichiers_programmes", commande("brut_membres_programmes"),
                     fixed = TRUE))

  # le brut des subventions : l'ancien relais de conventions devenu brut
  # nommé — même seam d'ingestion, seule la couture liste -> table change ;
  # jamais une source ANCT
  expect_true(grepl("construire_brut_subventions(cache=",
                    commande("brut_subventions"), fixed = TRUE))
  expect_true(grepl("fichier_subventions_scdl",
                    commande("brut_subventions"), fixed = TRUE))
  for (id in c("acv", "pvd", "crte", "territoires_industrie", "ort")) {
    expect_false(grepl(paste0("fichier_", suffixe_cible_source(id)),
                       commande("brut_subventions"), fixed = TRUE), info = id)
  }

  # les vintages : projection directe du registre (S7 P0) + garde attestée,
  # ordonnées après les fichiers de LEUR sous-ensemble par contenu
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(", commande("vintages_table_membres_programmes"),
                    fixed = TRUE))
  expect_true(grepl("verifier_vintages_attestees(table_vintages,sources_pour(",
                    commande("vintages_table_membres_programmes"), fixed = TRUE))
  for (id in registre_agregats()[["membres_programmes"]]$sources) {
    expect_true(grepl(paste0('"', id, '"'),
                      commande("vintages_table_membres_programmes"), fixed = TRUE),
                info = id)
  }
  expect_false(grepl('"subventions_scdl"',
                     commande("vintages_table_membres_programmes"), fixed = TRUE))
  # source unique SCDL : projection sans c(...), jamais les ids ANCT
  expect_true(grepl('vintages_depuis_manifest(sources_pour("subventions_scdl")',
                    commande("vintages_table_subventions"), fixed = TRUE))
  expect_true(grepl("verifier_vintages_attestees(table_vintages,sources_pour(",
                    commande("vintages_table_subventions"), fixed = TRUE))
  expect_false(grepl('"acv"', commande("vintages_table_subventions"),
                     fixed = TRUE))

  # la base EPCI est la cible PARTAGÉE `base_epci` (issue #1424 S4 — lue par
  # lire_epci dans SA commande depuis l'extraction partagée, qui suit le zip
  # par contenu : aucun symbole `fichier_epci` nu redondant, revue #1433 S-1)
  expect_false("base_epci_programmes" %in% manifeste$name)
  expect_false("conventions_subventions_programmes" %in% manifeste$name)
  expect_true(grepl("lire_epci(fichier_epci_extrait)",
                    commande("base_epci"), fixed = TRUE))
  expect_false(grepl("(^|[^A-Za-z0-9_])fichier_epci([^A-Za-z0-9_]|$)",
                     commande("base_epci")),
               info = "base_epci nomme encore le zip nu (S-1)")

  # les agrégats : l'agrégateur par symbole sur SON brut et ses deux entrées
  # NOMMÉES (base_epci, vintages — les paramètres au-delà du brut). Plus
  # d'entrée conventions : les conventions SCDL sont le brut même des
  # subventions (#1424 S7 P4).
  expect_true(grepl(
    paste0("construire_agregats_membres_programmes(brut_membres_programmes,",
           "base_epci=base_epci,",
           "vintages=vintages_table_membres_programmes)"),
    commande("agregats_membres_programmes"), fixed = TRUE))
  expect_true(grepl(
    paste0("construire_agregats_subventions(brut_subventions,",
           "base_epci=base_epci,",
           "vintages=vintages_table_subventions)"),
    commande("agregats_subventions"), fixed = TRUE))

  # chaque forme : la composition partagée du graphe généralisé (S3), sur
  # SON agrégat et SES vintages (routage dérivé du registre, refus bruyant
  # sur agrégat inconnu)
  for (id in c(ids_ressources_registre("membres_programmes"),
               ids_ressources_registre("subventions"))) {
    bloc <- bloc_programmes_de(id)
    cmd <- commande(paste0("forme_", id))
    expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(paste0("ressource_", id,
                             "(", bloc$agregat, ",jeu,", bloc$vintages, ")"),
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(
      "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
      cmd, fixed = TRUE), info = id)
  }
  expect_error(bloc_programmes_de("ressource_inconnue"), "inconnue")

  # les verrous : fonctions réelles par symbole, leur BRUT en donnees=
  # (jamais les fichier_<id> directs de l'ancien verrou programmes — la
  # lecture du réel vit dans les bruts, dont ils dépendent) + la base EPCI
  # extraite partagée
  expect_true(grepl("verifier_membres_programmes_reel", commande("verif_membres_programmes"),
                    fixed = TRUE))
  expect_true(grepl("brut_membres_programmes", commande("verif_membres_programmes"),
                    fixed = TRUE))
  expect_true(grepl("fichier_epci_extrait", commande("verif_membres_programmes"),
                    fixed = TRUE))
  expect_false(grepl("fichier_acv", commande("verif_membres_programmes"),
                     fixed = TRUE))
  expect_false(grepl("fichier_subventions_scdl", commande("verif_membres_programmes"),
                     fixed = TRUE))
  expect_true(grepl("verifier_subventions_reel", commande("verif_subventions"),
                    fixed = TRUE))
  expect_true(grepl("brut_subventions", commande("verif_subventions"),
                    fixed = TRUE))
  expect_true(grepl("fichier_epci_extrait", commande("verif_subventions"),
                    fixed = TRUE))
  expect_false(grepl("fichier_subventions_scdl", commande("verif_subventions"),
                     fixed = TRUE))
  # plus aucune commande du graphe n'appelle le seam v1 programmes ni
  # l'ancien agrégat bundle
  expect_false(any(grepl("publier_programmes(", manifeste$command,
                         fixed = TRUE)))
  expect_false(any(grepl("publie_programmes", manifeste$command,
                         fixed = TRUE)))
  expect_false(any(grepl("construire_agregats_programmes(", manifeste$command,
                         fixed = TRUE)))
})

test_that("la variable de sélection par thème est retirée : le graphe ignore LUSK_THEMES (#1424 S6)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  # L'ancienne variable de run par thème ne lit plus rien : posée à une
  # valeur qui la ferait échouer (« inconnu ») ou restreindre le graphe,
  # le manifeste reste le graphe complet — la sélection se fait par noms.
  withr::local_envvar(LUSK_THEMES = "population")

  noms <- manifeste_graphe()$name
  expect_true(all(c("brut_membres_programmes", "agregats_membres_programmes",
                    "vintages_table_membres_programmes",
                    "brut_subventions", "agregats_subventions",
                    "vintages_table_subventions",
                    paste0("forme_", c(ids_ressources_registre("membres_programmes"),
                                       ids_ressources_registre("subventions"))),
                    "brut_population", "brut_logement_stock", "brut_prix_dvf", "brut_dpe", "brut_voitures_menage") %in% noms))
})

test_that("clôture amont exacte d'une forme de chaque bloc : ses sources, son agrégat, la référence — jamais celles de l'autre bloc", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  # clôture amont restreinte aux cibles du graphe (même lecture que le
  # test de sélection chirurgicale de test-targets-graphe-complet)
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

  # dépendances directes des agrégats : exactement leur brut, la base
  # partagée et leur table des vintages — jamais un chemin de cache, jamais
  # le brut de l'autre bloc
  expect_setequal(
    intersect(dependances_directes("agregats_membres_programmes"), stems),
    c("brut_membres_programmes", "base_epci", "vintages_table_membres_programmes"))
  expect_setequal(
    intersect(dependances_directes("agregats_subventions"), stems),
    c("brut_subventions", "base_epci", "vintages_table_subventions"))
  # les bruts suivent leurs fichiers par contenu, par bloc : SCDL seul pour
  # les subventions, les cinq ANCT seuls pour les adhésions
  expect_setequal(
    intersect(dependances_directes("brut_subventions"), stems),
    "fichier_subventions_scdl")
  expect_setequal(
    intersect(dependances_directes("brut_membres_programmes"), stems),
    paste0("fichier_", suffixe_cible_source(
      registre_agregats()[["membres_programmes"]]$sources)))
  # la base partagée suit l'extraction partagée (qui suit le zip
  # transitivement — S4/S-1 : pas d'arête directe redondante)
  expect_identical(
    intersect(dependances_directes("base_epci"), stems),
    "fichier_epci_extrait")

  for (id in c(ids_ressources_registre("membres_programmes"),
               ids_ressources_registre("subventions"))) {
    bloc <- bloc_programmes_de(id)
    cible <- paste0("forme_", id)
    expect_true(setequal(
      intersect(dependances_directes(cible), stems),
      c(bloc$agregat, "forme_reference_territoires", bloc$vintages)),
      info = id)
  }

  # les sources partagées amont de toute forme : le zip EPCI (via la base
  # partagée) et le référentiel partagé de la référence canonique
  ids_referentiel <- c("epci", MANIFEST_CLASSES_DENSITE$id,
                       MANIFEST_CLASSES_LITTORAL$id, MANIFEST_APPARTENANCES$id)
  sources_referentiel <- c(
    paste0("source_", suffixe_cible_source(ids_referentiel)),
    paste0("fichier_", suffixe_cible_source(ids_referentiel)),
    "fichier_epci_geo_api",
    # #1450 PR2 : les cibles d'extraction du référentiel (epci + appartenances)
    paste0("fichier_",
           suffixe_cible_source(intersect(ids_referentiel,
                                          names(membres_extraction()))),
           "_extrait"))
  chaine_reference <- c("forme_reference_territoires", "reference_canonique",
                        "classes_densite", "classes_littoral",
                        "appartenances_geographiques", "zones_appartenances",
                        "fichier_epci_geo_api", "fichier_epci_extrait")

  # adhésions : EXACTEMENT les cinq sources ANCT (+ référentiel partagé) —
  # jamais la SCDL, jamais le brut/l'agrégat/les vintages des subventions
  amont_membres <- amont("forme_couverture_programmes")
  expect_true(all(c("agregats_membres_programmes", "brut_membres_programmes",
                    "vintages_table_membres_programmes", "base_epci",
                    "squelette_canonique", chaine_reference) %in% amont_membres))
  sources_membres_attendues <- c(
    paste0("source_", suffixe_cible_source(
      registre_agregats()[["membres_programmes"]]$sources)),
    paste0("fichier_", suffixe_cible_source(
      registre_agregats()[["membres_programmes"]]$sources)),
    sources_referentiel)
  sources_amont_membres <- grep("^(source_|fichier_)", amont_membres, value = TRUE)
  expect_identical(sort(sources_amont_membres), sort(sources_membres_attendues))
  expect_false(any(c("brut_subventions", "agregats_subventions",
                     "vintages_table_subventions",
                     "fichier_subventions_scdl",
                     "source_subventions_scdl") %in% amont_membres))

  # subventions : EXACTEMENT la source SCDL (+ référentiel partagé) —
  # jamais une source ANCT, jamais le brut/l'agrégat/les vintages des
  # adhésions
  amont_subventions <- amont("forme_subventions_annuelles")
  expect_true(all(c("agregats_subventions", "brut_subventions",
                    "vintages_table_subventions", "base_epci",
                    "squelette_canonique", chaine_reference) %in% amont_subventions))
  sources_subventions_attendues <- c(
    paste0("source_", suffixe_cible_source(
      registre_agregats()[["subventions"]]$sources)),
    paste0("fichier_", suffixe_cible_source(
      registre_agregats()[["subventions"]]$sources)),
    sources_referentiel)
  sources_amont_subventions <- grep("^(source_|fichier_)",
                                    amont_subventions, value = TRUE)
  expect_identical(sort(sources_amont_subventions),
                   sort(sources_subventions_attendues))
  expect_false(any(c("brut_membres_programmes", "agregats_membres_programmes",
                     "vintages_table_membres_programmes",
                     "fichier_acv", "fichier_pvd", "fichier_crte",
                     "fichier_territoires_industrie", "fichier_ort") %in%
                       amont_subventions))

  # jamais le brut/l'agrégat/les vintages d'un autre producteur, jamais un
  # verrou, jamais publie_programmes — des deux côtés
  for (amont_bloc in list(amont_membres, amont_subventions)) {
    for (autre in c("logement_stock", "prix_dvf", "dpe", "population", "economie", "milieux",
                    "mobilite")) {
      expect_false(any(c(paste0("brut_", autre), paste0("agregats_", autre),
                         paste0("vintages_table_", autre)) %in% amont_bloc),
                   info = paste("programmes ne doit pas tirer", autre))
    }
    expect_false(any(grepl("^verif_", amont_bloc)))
    expect_false("publie_programmes" %in% amont_bloc)
  }
  formes_amont_membres <- setdiff(grep("^forme_", amont_membres, value = TRUE),
                                  c("forme_couverture_programmes",
                                    "forme_reference_territoires"))
  expect_identical(length(formes_amont_membres), 0L)
  formes_amont_subventions <- setdiff(grep("^forme_", amont_subventions, value = TRUE),
                                      c("forme_subventions_annuelles",
                                        "forme_reference_territoires"))
  expect_identical(length(formes_amont_subventions), 0L)
})

test_that("la chaîne programmes ne nourrit que ses formes : rien des CINQ thèmes n'en dépend", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  reseau <- reseau_graphe()
  aretes <- reseau$edges

  ids_blocs <- c(registre_agregats()[["membres_programmes"]]$sources,
                 registre_agregats()[["subventions"]]$sources)
  cibles_programmes <- c(
    paste0("source_", suffixe_cible_source(ids_blocs)),
    paste0("fichier_", suffixe_cible_source(ids_blocs)),
    "brut_membres_programmes", "vintages_table_membres_programmes",
    "agregats_membres_programmes",
    "brut_subventions", "vintages_table_subventions", "agregats_subventions",
    paste0("forme_", c(ids_ressources_registre("membres_programmes"),
                       ids_ressources_registre("subventions"))),
    "verif_membres_programmes", "verif_subventions")
  aval <- unique(aretes$to[aretes$from %in% cibles_programmes])
  cinq_themes <- c("population", "logement_stock", "prix_dvf", "dpe", "economie", "mobilite", "milieux")
  cibles_autres <- c(
    paste0("brut_", cinq_themes), paste0("agregats_", cinq_themes),
    paste0("vintages_table_", cinq_themes),
    paste0("publie_", cinq_themes), paste0("payload_", cinq_themes),
    paste0("forme_", unlist(lapply(cinq_themes, function(s) {
      tryCatch(ids_ressources_registre(s), error = function(e) character(0))
    }), use.names = FALSE)))
  expect_false(any(aval %in% cibles_autres))
})
