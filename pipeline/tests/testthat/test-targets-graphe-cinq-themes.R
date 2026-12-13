# test-targets-graphe-cinq-themes -------------------------------------------------
# Issue #341 : le graphe targets généralisé aux CINQ thèmes — piloté par les
# descripteurs (THEMES_RUN), jamais une liste de pas par thème. Les seams
# optionnels se découvrent par les TRAITS du descripteur (publier, couverture,
# retire_vintages, metadata), jamais par un nom de thème en dur.
#
# Deux portes complémentaires, aucune donnée réelle (CI-safe — US 15) :
#   - STRUCTURE : le VRAI graphe (tar_manifest / tar_network sur le _targets.R
#     du pipeline) — les cinq familles de targets présentes, les seams
#     dispatchés par trait dans les commandes, et l'ISOLATION par thème des
#     étapes de données (aucune arête entre les cibles de données de deux
#     thèmes — la sémantique de skip par thème au niveau du graphe) ;
#   - FIXTURES : le mini-paquet plurithème (helper-targets-fixtures) — un
#     deuxième thème se câble dans un mini-graphe FABRIQUE par la seule liste
#     des descripteurs (la propriété « futur thème » qui tourne), et un
#     changement de pièce d'un thème n'invalide que SON aval.
# La preuve de bout en bout sur données réelles reste test-targets-byte-identical.R
# (detecter_changement FALSE par thème sur le même cache).

# charger_pieces_graphe ---------------------------------------------------------
# (défini dans test-targets-graphe-metadata.R — partagé par la suite targets)

test_that("le graphe câble les cinq thèmes depuis leurs descripteurs — aucun pas par thème", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  # le graphe complet (LUSK_THEMES vide = les cinq). Issue #341 (course en
  # parallèle) : tar_manifest ne lit JAMAIS le store réel (la structure vient
  # du script _targets.R) — pas de unlink, le store du worker byte-identical
  # reste intact.
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # les cinq grappes : la MÊME famille de targets par thème, nommée depuis le
  # descripteur (paste0) — une liste de pas par thème n'existe nulle part.
  # Issue #1424 S2 : le téléchargement n'est plus par thème — `brut_<thème>` et
  # `vintages_table_<thème>` restent, `sources_<thème>` / `fichiers_<thème>`
  # ont disparu au profit des cibles par source (test dédié ci-dessous).
  for (theme in c("demographie", "habitat", "economie", "mobilite", "milieux")) {
    expect_true(
      all(c(paste0("brut_", theme), paste0("vintages_table_", theme)) %in% noms),
      info = paste("famille de targets du thème", theme)
    )
    expect_false(
      any(c(paste0("sources_", theme), paste0("fichiers_", theme)) %in% noms),
      info = paste("ancienne famille par thème absente :", theme)
    )
  }
  # les thèmes classiques (sans seam publier) ont un target compute ; Mobilité
  # (qui EXPOSE publier) n'en a pas — son seam produit le payload, le même
  # dispatch que run_pipeline. #1361 PR3 : Habitat déclare le trait
  # `forme_commune_v2` — son payload v1 est retiré du graphe (ses faits
  # vivent dans les formes forme_<id>). #1359 PR3 : Démographie déclare le
  # même trait — payload_demographie est retiré à son tour. #1360 PR3 :
  # Économie déclare le même trait (dans le MÊME commit que la suppression
  # du champ `publier` — sans le trait, grappe_theme créerait un target
  # payload_economie) : payload_economie reste absent, MAIS désormais par
  # le trait, plus par le seam — et aucune cible du seam publier économie
  # ne subsiste dans les commandes. #1362 PR3 : Milieux déclare le même
  # trait DÉCLARATIF (dernier thème classique) — payload_milieux est
  # absent car la branche payload classique de grappe_theme est supprimée
  # dans le même commit (plus aucun dispatch ne lit le trait) : aucun des
  # cinq thèmes n'a de target payload_<thème>.
  expect_false(any(c("payload_demographie", "payload_habitat",
                     "payload_economie", "payload_milieux") %in% noms))
  expect_false("payload_mobilite" %in% noms)
  expect_false(any(grepl("publier_economie|construire_payload_economie|construire_analytiques_economie",
                         manifeste$command)))

  # Issue #890 : la génération planifiée des modèles de lecture est retirée du
  # graphe — aucune cible par thème (modeles_lecture_<thème>), aucun manifeste
  # (manifeste_modeles_lecture), aucune cible agrégée (modeles_territoire),
  # même pour les thèmes dont la métadonnée déclarait read_model avant #900.
  expect_false(any(grepl("^modeles_lecture_", noms)))
  expect_false("manifeste_modeles_lecture" %in% noms)
  expect_false("modeles_territoire" %in% noms)
  # aucun chemin planifié n'écrit plus sous modeles-lecture/** : aucune
  # commande du graphe n'appelle un générateur de modèles de lecture
  expect_false(any(grepl("modeles-lecture", manifeste$command, fixed = TRUE)))
  expect_false(any(grepl(
    "publier_modeles_lecture|publier_manifeste_modeles_lecture|publier_modeles_territoire_complet|publier_modeles_territoire_depuis_json",
    manifeste$command
  )))

  # La chaîne Programmes du run complet (#1364 PR2, sur #1424 S3) : le
  # brut, les vintages, l'agrégat, ses relais et ses quatre formes sont
  # câblés ; la chaîne bespoke et sa cible publie_programmes sont
  # supprimées (plus aucune publication v1 programmes au graphe).
  # Issue #1424 S2 : ses six sources vivent dans la grappe par source.
  expect_true(all(c("brut_programmes", "vintages_table_programmes",
                    "agregats_programmes",
                    "conventions_subventions_programmes",
                    "verif_programmes",
                    "verif_subventions",
                    paste0("forme_", ids_ressources_registre("programmes")),
                    "source_acv", "fichier_acv", "source_subventions_scdl",
                    "fichier_subventions_scdl") %in% noms))
  expect_false("publie_programmes" %in% noms)
  expect_false(any(c("sources_programmes", "fichiers_programmes") %in% noms))

  # les entrées partagées de la référence territoriale : densité, littoral
  # ET les quatre appartenances (#1397 PR1)
  # Issue #1424 S2 : classifications et appartenances téléchargées par la
  # grappe par source (plus de `sources_classes_*` / `sources_appartenances`).
  expect_true(all(c("source_classe_densite_communale",
                    "fichier_classe_densite_communale",
                    "classes_densite", "source_classe_littorale_communale",
                    "fichier_classe_littorale_communale", "classes_littoral",
                    "source_aav2020", "source_uu2020", "source_bv2022",
                    "source_ze2020", "fichier_aav2020",
                    "appartenances_geographiques") %in% noms))
  expect_false(any(c("sources_classes_densite", "fichier_classes_densite",
                     "sources_classes_littoral", "fichier_classes_littoral",
                     "sources_appartenances") %in% noms))
  # #1358 PR2 : la Forme commune de la référence v2, produite depuis la
  # référence canonique par symbole (jamais une cible de publication).
  expect_true(all(c("reference_canonique",
                    "forme_reference_territoires") %in% noms))
  # Issue #1424 S4 : les intermédiaires partagés — une seule base EPCI,
  # un seul squelette canonique ; les relais par producteur sont morts.
  expect_true(all(c("base_epci", "squelette_canonique") %in% noms))
  expect_identical(length(which(noms == "base_epci")), 1L)
  expect_identical(length(which(noms == "squelette_canonique")), 1L)
  expect_false(any(c("base_epci_economie", "base_epci_programmes") %in% noms))
  # L'écrivain reçoit la forme ADAPTÉE (list(territoires, descripteur)),
  # jamais la référence canonique brute : l'adaptateur emballe l'écrivain
  # (régression #1358 — la composition exacte est prouvée exécutée dans le
  # test dédié ci-dessous).
  expect_true(any(grepl(
    "ecrire_reference_v2(reference_v2_depuis_canonique(reference_canonique))",
    gsub("\\s+", "",
         manifeste$command[manifeste$name == "forme_reference_territoires"]),
    fixed = TRUE)))
})

test_that("S2 : une cible source_<id> et fichier_<id> par source du registre (run complet)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # Les 67 sources du registre : exactement une cible de téléchargement et
  # une cible de fichier par id (les ids à trait d'union y sont sanitizes —
  # `fichier_bornes_recharges`, jamais un symbole `-` illisible).
  ids_registre <- sources_registre()$id
  expect_length(ids_registre, 67L)
  expect_setequal(paste0("source_", suffixe_cible_source(ids_registre)),
                  grep("^source_", noms, value = TRUE))
  # hors les fichiers épinglés non-registre (geo-api EPCI, épingles économie)
  fichiers_registre <- setdiff(grep("^fichier_", noms, value = TRUE),
                               c("fichier_epci_geo_api", "fichier_epci_extrait",
                                 "fichier_egss_economie",
                                 "fichier_naf_a17_economie"))
  expect_setequal(paste0("fichier_", suffixe_cible_source(ids_registre)),
                  fichiers_registre)
  expect_true("fichier_bornes_recharges" %in% noms)
  expect_true("fichier_stationnement_velo" %in% noms)

  # Aucune ancienne famille par thème, aucun nom dupliqué.
  expect_false(any(grepl(
    "^sources_(demographie|habitat|economie|mobilite|milieux|programmes|classes_densite|classes_littoral|appartenances)$",
    noms)))
  expect_false(any(grepl("^fichiers_", noms)))
  expect_identical(anyDuplicated(noms), 0L)

  # La commande par source : téléchargement de la ligne unique du registre ;
  # le fichier suit son téléchargement (format = "file").
  commande <- function(nom) manifeste$command[manifeste$name == nom]
  expect_true(grepl('download_sources(sources_pour("epci")',
                    gsub("\\s+", "", commande("source_epci")), fixed = TRUE))
  expect_true(grepl("source_epci", commande("fichier_epci"), fixed = TRUE))
  # L'extraction EPCI suit le CONTENU du zip : elle dépend de la cible
  # fichier_epci (format = "file", elle-même ordonnée après source_epci),
  # jamais directement du téléchargement (une nouvelle édition du zip
  # doit invalider fichier_epci_extrait et tout son aval).
  # (frontière de mot : `fichier_epci_extrait`/`fichier_epci_geo_api`
  # ne doivent pas passer pour la cible fichier_epci)
  expect_true(grepl("(^|[^A-Za-z0-9_])fichier_epci([^A-Za-z0-9_]|$)",
                    commande("fichier_epci_extrait")),
              info = "fichier_epci_extrait ne dépend pas de fichier_epci")
  expect_false(grepl("(^|[^A-Za-z0-9_])source_epci([^A-Za-z0-9_]|$)",
                     commande("fichier_epci_extrait")),
               info = "fichier_epci_extrait dépend encore directement de source_epci")
  expect_true(grepl("fichier_epci", commande("brut_habitat"), fixed = TRUE))
  expect_true(grepl("fichier_logements", commande("brut_habitat"), fixed = TRUE))
  expect_true(grepl("fichier_logements", commande("brut_mobilite"), fixed = TRUE))
})

test_that("verif_mobilite_e2e : la commande du graphe transmet son cache au verrou (#1430)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- gsub("\\s+", "",
                   manifeste$command[manifeste$name == "verif_mobilite_e2e"])
  # les littéraux de chemins sont déparsés avec des antislashs échappés
  commande <- gsub("\\\\+", "/", commande)
  # le cache de la lecture structurelle est un tempfile AYANT TOUT SAUF le nom
  # « raw » (helper-targets-structure) : s'il passe, le cache transmis est
  # celui du graphe pour N'IMPORTE quel LUSK_CACHE — jamais un nom deviné
  cache_graphe <- gsub("\\", "/", entree_graphe_structure()$chemins$cache,
                       fixed = TRUE)
  expect_true(grepl(paste0('cache="', cache_graphe, '"'), commande, fixed = TRUE))
  expect_false(grepl('cache="data/raw"', commande, fixed = TRUE))
  # la sentinelle « cache » n'est pas un id de source : elle ne doit pas fuiter
  # dans le vecteur d'attribution du verrou
  expect_false(grepl('"cache"', commande, fixed = TRUE))
})

test_that("S2 : une sélection ciblée ne câble que ses sources (+ référentiel partagé)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "habitat")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name
  theta_ids_habitat <- function() as.character(theme_habitat()$manifest$id)

  # Habitat + le référentiel toujours publié (epci déjà dans Habitat ;
  # classifications et appartenances de la référence canonique).
  attendues <- unique(c(
    suffixe_cible_source(theta_ids_habitat()), "classe_densite_communale",
    "classe_littorale_communale", suffixe_cible_source(MANIFEST_APPARTENANCES$id)))
  cablees_source <- sub("^source_", "", grep("^source_", noms, value = TRUE))
  cablees_fichier <- sub("^fichier_", "",
                         grep("^fichier_", noms, value = TRUE))
  cablees_fichier <- setdiff(cablees_fichier,
                             c("epci_geo_api", "egss_economie",
                               "naf_a17_economie", "epci_extrait"))
  expect_setequal(cablees_source, attendues)
  expect_setequal(cablees_fichier, attendues)

  # Aucune download hors sélection : ni Mobilité, ni Milieux, ni Programmes.
  expect_false(any(c("source_cog_passage", "fichier_cog_passage",
                     "source_acv", "fichier_acv", "source_consoenaf",
                     "fichier_consoenaf", "source_osm_reseaux",
                     "fichier_osm_reseaux") %in% noms))
})

test_that("forme_reference_territoires : la commande du graphe s'exécute — adaptateur avant écrivain (#1358)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- manifeste$command[manifeste$name == "forme_reference_territoires"]
  expect_length(commande, 1L)

  # (a) Structure : la commande porte l'adaptateur emballant l'écrivain —
  # ecrire_reference_v2(reference_v2_depuis_canonique(reference_canonique)).
  expect_true(grepl(
    "ecrire_reference_v2(reference_v2_depuis_canonique(reference_canonique))",
    gsub("\\s+", "", commande), fixed = TRUE))

  # (b) Fonctionnel : la commande EXACTE du manifeste est évaluée sur une
  # référence_canonique synthétique (même cadre minimal que
  # reference_mini_1358 de test-reference-v2.R, défini localement : les
  # fichiers de test tournent en processus parallèles, ses builders ne sont
  # pas accessibles ici). L'écrivain écrit dans un répertoire temporaire via
  # LUSK_FORMES_COMMUNES (la résolution repertoire_formes_v2()) — jamais le
  # cache réel. Avant le câblage adaptateur→écrivain, cette évaluation
  # échouait (« forme attendue : list(territoires, descripteur) »).
  reference_canonique <- data.frame(
    territoire = c("29001", "53", "22002", "29", "29083",
                   "200000001", "22001", "22"),
    type = c("commune", "region", "commune", "departement", "commune",
             "epci", "commune", "departement"),
    nom = c("Brest", "Bretagne", "Andel", "Finistère", "Île-de-Sein",
            "CC Test", "Allineuc", "Côtes-d'Armor"),
    departement = c("29", NA, "22", "29", "29", "29", "22", "22"),
    epci = c("200000001", NA, "200000001", NA, NA, NA,
             "200000001", NA),
    classe_densite_code = c("1", NA, "5", NA, "7", NA, "7", NA),
    littoral_code = c("C", NA, "NC", NA, "C", NA, "NC", NA),
    # #1397 PR1 : les sept appartenances (communes seulement).
    aav_id = c("042", NA, NA, NA, NA, NA, "520", NA),
    aav_category_code = c("20", NA, "30", NA, "30", NA, "11", NA),
    uu_id = c("29301", NA, NA, NA, NA, NA, "22351", NA),
    uu_category_code = c("C", NA, "H", NA, "H", NA, "B", NA),
    bv_id = c("29019", NA, "22119", NA, "29083", NA, "22001", NA),
    bv_category_code = c("00", NA, "20", NA, "00", NA, "11", NA),
    ze_id = c("5303", NA, "5305", NA, "5303", NA, "5305", NA),
    stringsAsFactors = FALSE
  )
  # #1399 PR1 : les lignes zonage dont les communes ci-dessus portent les
  # codes (chaque zonage ≥1 membre, contrat du validateur).
  lignes_zones <- tibble::tibble(
    territoire = c("042", "520", "29301", "22351",
                   "29019", "22119", "22001", "29083"),
    type = c("aav", "aav", "uu", "uu", "bv", "bv", "bv", "bv"),
    nom = paste0("Zonage fixture ", territoire),
    departement = NA_character_, epci = NA_character_,
    classe_densite_code = NA_character_,
    littoral_code = NA_character_,
    aav_id = NA_character_, aav_category_code = NA_character_,
    uu_id = NA_character_, uu_category_code = NA_character_,
    bv_id = NA_character_, bv_category_code = NA_character_,
    ze_id = NA_character_)
  reference_canonique <- dplyr::bind_rows(reference_canonique,
                                          lignes_zones)
  repertoire <- tempfile("formes-reference-1358-")
  withr::local_envvar(LUSK_FORMES_COMMUNES = repertoire)

  environnement <- new.env(parent = asNamespace("lusk"))
  environnement$reference_canonique <- reference_canonique
  invisible(capture.output(
    chemin <- eval(parse(text = commande)[[1L]], envir = environnement)
  ))

  expect_length(chemin, 1L)
  expect_true(file.exists(chemin))

  adaptee <- reference_v2_depuis_canonique(reference_canonique)
  relu <- lire_reference_v2(chemin)
  expect_identical(relu, adaptee)
  expect_identical(relu$descripteur$reference_version,
                   adaptee$descripteur$reference_version)
})

test_that("habitat v2 (#1361 PR2) : agregats_habitat et les 7 forme_<id> câblés sur leurs entrées", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # L'intermédiaire partagé + une cible de fichier par ressource du registre
  # habitat (PR1) : le graphe les génère toutes quand habitat est sélectionné.
  expect_true(all(c("agregats_habitat",
                    paste0("forme_", ids_ressources_registre("habitat"))) %in% noms))
  # #1361 PR3 : le trait `forme_commune_v2` du descripteur habitat retire
  # le target payload_habitat ; les formes v2 restent câblées.
  expect_false("payload_habitat" %in% noms)

  # Dépendances (même lecture que test-targets-vintages-dag.R : from =
  # dépendance, to = cible dépendante).
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])

  expect_true("brut_habitat" %in% dependances("agregats_habitat"),
              info = "agregats_habitat ne dépend pas de brut_habitat")
  # S4 : le squelette canonique partagé est une entrée tracée de l'agrégat
  expect_true("squelette_canonique" %in% dependances("agregats_habitat"),
              info = "agregats_habitat ne dépend pas de squelette_canonique")
  for (id in ids_ressources_registre("habitat")) {
    cible <- paste0("forme_", id)
    for (dep in c("agregats_habitat", "forme_reference_territoires",
                  "vintages_table_habitat")) {
      expect_true(dep %in% dependances(cible),
                  info = paste(cible, "ne dépend pas de", dep))
    }
  }
})

test_that("habitat non sélectionné : aucune cible forme habitat (#1361 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "demographie")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  expect_false("agregats_habitat" %in% noms)
  expect_false(any(paste0("forme_", ids_ressources_registre("habitat")) %in% noms))
  # La référence v2 reste publiée quel que soit le thème sélectionné.
  expect_true("forme_reference_territoires" %in% noms)
})

test_that("une forme ciblée ne tire que son agrégat, la référence et les sources de son producteur (sélection chirurgicale, #1424 S3)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  # clôture amont (from = dépendance, to = cible dépendante) restreinte aux
  # cibles du graphe : les sommets d'imports ne sont pas des cibles.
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
  # les sources du référentiel partagé (la même constante que l'assemblage
  # de _targets.R : base EPCI + les deux classifications + les quatre
  # appartenances), câblées sur tout run via la référence canonique.
  ids_partages <- c("epci", MANIFEST_CLASSES_DENSITE$id,
                    MANIFEST_CLASSES_LITTORAL$id, MANIFEST_APPARTENANCES$id)
  producteurs <- list(
    habitat = list(forme = "forme_prix_m2", manifest = MANIFEST_HABITAT$id,
                   relais = character(0)),
    demographie = list(forme = "forme_population",
                       manifest = MANIFEST_DEMOGRAPHIE$id,
                       relais = character(0)),
    economie = list(forme = "forme_chomage",
                    manifest = MANIFEST_ECONOMIE$id,
                    relais = c("fichier_egss_economie",
                               "fichier_naf_a17_economie")),
    milieux = list(forme = "forme_artif_par_habitant",
                   manifest = MANIFEST_MILIEUX$id, relais = character(0))
  )
  for (slug in names(producteurs)) {
    prod <- producteurs[[slug]]
    amont_forme <- amont(prod$forme)
    # son agrégat, son brut, ses vintages et la chaîne de référence entière.
    expect_true(all(c(paste0("agregats_", slug), paste0("brut_", slug),
                      paste0("vintages_table_", slug),
                      "forme_reference_territoires", "reference_canonique",
                      "base_epci", "squelette_canonique",
                      "fichier_epci_extrait", "fichier_epci_geo_api",
                      "classes_densite", "classes_littoral",
                      "appartenances_geographiques",
                      "zones_appartenances") %in% amont_forme),
                info = slug)
    if (length(prod$relais)) {
      expect_true(all(prod$relais %in% amont_forme), info = slug)
      expect_true(all(c("artefact_egss_economie",
                        "correspondance_naf_a17_economie") %in% amont_forme),
                  info = slug)
    }
    # EXACTEMENT ses sources : les source_<id>/fichier_<id> amont valent le
    # manifeste du producteur + le référentiel partagé (+ les fichiers
    # épinglés des relais économie et les deux cibles fichier_ du
    # référentiel lui-même) — jamais la source exclusive d'un autre
    # producteur, jamais le brut/l'agrégat/les vintages d'un autre
    # producteur, jamais une forme d'un autre producteur.
    ids_attendus <- unique(c(prod$manifest, ids_partages))
    # fichier_epci est amont de TOUS les producteurs : directement pour
    # ceux qui déclarent epci (habitat/démographie/milieux), via
    # base_epci -> fichier_epci_extrait (S4 : la base partagée suit
    # l'extraction, qui suit le zip par contenu) pour l'économie —
    # une nouvelle édition du zip invalide chaque forme.
    sources_attendues <- c(
      paste0("source_", suffixe_cible_source(ids_attendus)),
      paste0("fichier_", suffixe_cible_source(ids_attendus)),
      "fichier_epci_geo_api", "fichier_epci_extrait", prod$relais)
    sources_amont <- grep("^(source_|fichier_)", amont_forme, value = TRUE)
    expect_identical(sort(sources_amont), sort(sources_attendues), info = slug)
    for (autre in setdiff(names(producteurs), slug)) {
      expect_false(any(c(paste0("brut_", autre), paste0("agregats_", autre),
                         paste0("vintages_table_", autre)) %in% amont_forme),
                   info = paste(slug, "ne doit pas tirer", autre))
    }
    formes_amont <- setdiff(grep("^forme_", amont_forme, value = TRUE),
                            c(prod$forme, "forme_reference_territoires"))
    expect_identical(length(formes_amont), 0L, info = slug)
  }
})

test_that("les commandes forme habitat du graphe s'exécutent — builder par symbole, écrivain unique (#1361 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # (a) Structure : l'intermédiaire appelle construire_territoires_habitat
  # PAR SYMBOLE sur brut_habitat ; chaque forme lit le jeu dans le fichier
  # de référence, appelle SON builder par symbole sur les trois entrées
  # nommées, puis l'écrivain unique — la composition exacte de la note §2.2.
  expect_true(grepl(
    "construire_territoires_habitat(brut_habitat,squelette=squelette_canonique)",
    gsub("\\s+", "", commande("agregats_habitat")),
    fixed = TRUE))
  for (id in ids_ressources_registre("habitat")) {
    cmd <- gsub("\\s+", "", commande(paste0("forme_", id)))
    expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(paste0("ressource_", id,
                             "(agregats_habitat,jeu,vintages_table_habitat)"),
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(
      "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
      cmd, fixed = TRUE), info = id)
  }

  # (b) Fonctionnel : les commandes EXACTES du manifeste sont évaluées sur
  # le fixture habitat (même patron que forme_reference_territoires
  # ci-dessus, #1394). Le fixture se charge depuis le répertoire des tests
  # (test_path y est relatif — le graphe ci-dessus a mis le cwd à la racine)
  # et toutes les entrées sont résolues AVANT de changer de répertoire
  # (cache des vintages) ; l'écrivain par défaut du graphe écrit sous
  # data/formes_communes (relatif) : l'évaluation tourne depuis un
  # répertoire temporaire — jamais le cache du dépôt.
  brut_habitat <- withr::with_dir(file.path(racine, "tests", "testthat"),
                                  load_fixture_habitat())

  environnement <- new.env(parent = asNamespace("lusk"))
  environnement$brut_habitat <- brut_habitat
  # S4 : le squelette canonique du fixture (épingle = logements — le
  # squelette historique du thème)
  environnement$squelette_canonique <-
    squelette_canonique_depuis_communes_test(
      brut_habitat$communes, brut_habitat$communes$logements)
  invisible(capture.output(
    agregats <- eval(parse(text = commande("agregats_habitat"))[[1L]],
                     envir = environnement)
  ))
  expect_identical(agregats, construire_territoires_habitat(
    brut_habitat, squelette = environnement$squelette_canonique))

  # La référence mini vient du seam partagé (helper-reference-canonique.R,
  # celui de `habitat_v2_fixture`) : aucun fixture de référence propre à
  # ce fichier.
  recu_ref <- reference_v2_theme_test(
    agregats, repertoire = tempfile("ref-habitat-graphe-"))
  environnement$agregats_habitat <- agregats
  environnement$forme_reference_territoires <- recu_ref$chemin
  environnement$vintages_table_habitat <- vintages_habitat()
  jeu <- lire_reference_v2_jeu(recu_ref$chemin)

  dossier_travail <- tempfile("graphe-habitat-")
  dir.create(dossier_travail, recursive = TRUE)
  withr::local_dir(dossier_travail)

  builders <- list(
    mix_logements = ressource_mix_logements,
    statut = ressource_statut,
    age_du_bati = ressource_age_du_bati,
    type = ressource_type,
    part_passoires = ressource_part_passoires,
    distribution_dpe = ressource_distribution_dpe,
    prix_m2 = ressource_prix_m2
  )
  for (id in ids_ressources_registre("habitat")) {
    invisible(capture.output(
      chemin <- eval(
        parse(text = commande(paste0("forme_", id)))[[1L]],
        envir = environnement)
    ))
    expect_length(chemin, 1L)
    expect_true(file.exists(chemin), info = id)

    # La forme produite par la commande du graphe est IDENTIQUE à celle de
    # la composition directe builder + écrivain unique (mêmes entrées).
    res <- builders[[id]](agregats, jeu,
                          environnement$vintages_table_habitat)
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles,
                                 repertoire = tempfile("formes-directes-"))
    forme_graphe <- lire_forme_commune(chemin, jeu$ordre_cibles,
                                       jeu$types_cibles)
    expect_identical(forme_graphe, recu$forme, info = id)
    expect_identical(forme_graphe$descripteur$resource_id, id, info = id)
  }
})

test_that("démographie v2 (#1359 PR2) : agregats_demographie et les 7 forme_<id> câblés sur leurs entrées", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # L'intermédiaire partagé + une cible de fichier par ressource du registre
  # démographie (PR1) : le graphe les génère toutes quand démographie est
  # sélectionnée. #1359 PR3 : le trait `forme_commune_v2` du descripteur
  # démographie retire le target payload_demographie (même mécanique
  # qu'habitat #1361 PR3) ; les formes v2 restent câblées.
  expect_true(all(c("agregats_demographie",
                    paste0("forme_", ids_ressources_registre("demographie"))) %in% noms))
  expect_false("payload_demographie" %in% noms)

  # Dépendances (même lecture que le bloc habitat ci-dessus).
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])

  expect_true("brut_demographie" %in% dependances("agregats_demographie"),
              info = "agregats_demographie ne dépend pas de brut_demographie")
  # S4 : le squelette canonique partagé est une entrée tracée de l'agrégat
  expect_true("squelette_canonique" %in% dependances("agregats_demographie"),
              info = "agregats_demographie ne dépend pas de squelette_canonique")
  for (id in ids_ressources_registre("demographie")) {
    cible <- paste0("forme_", id)
    for (dep in c("agregats_demographie", "forme_reference_territoires",
                  "vintages_table_demographie")) {
      expect_true(dep %in% dependances(cible),
                  info = paste(cible, "ne dépend pas de", dep))
    }
  }

  # Aucune collision de nom forme_<id> entre thèmes : les 7 ids démographie,
  # les 7 ids habitat, les 4 ids économie (#1360 PR2), les 3 ids milieux
  # (#1362 PR2), les 4 ids programmes (#1364 PR2) et `reference_territoires`
  # sont disjoints (25 ressources au total), et ce sont EXACTEMENT les
  # cibles forme_ du graphe complet.
  expect_length(intersect(ids_ressources_registre("demographie"), ids_ressources_registre("habitat")), 0L)
  expect_length(intersect(ids_ressources_registre("demographie"), ids_ressources_registre("economie")), 0L)
  expect_length(intersect(ids_ressources_registre("habitat"), ids_ressources_registre("economie")), 0L)
  expect_length(intersect(ids_ressources_registre("milieux"), ids_ressources_registre("demographie")), 0L)
  expect_length(intersect(ids_ressources_registre("milieux"), ids_ressources_registre("habitat")), 0L)
  expect_length(intersect(ids_ressources_registre("milieux"), ids_ressources_registre("economie")), 0L)
  expect_length(intersect(ids_ressources_registre("programmes"), ids_ressources_registre("demographie")), 0L)
  expect_length(intersect(ids_ressources_registre("programmes"), ids_ressources_registre("habitat")), 0L)
  expect_length(intersect(ids_ressources_registre("programmes"), ids_ressources_registre("economie")), 0L)
  expect_length(intersect(ids_ressources_registre("programmes"), ids_ressources_registre("milieux")), 0L)
  expect_false("reference_territoires" %in%
                 c(ids_ressources_registre("demographie"), ids_ressources_registre("habitat"),
                   ids_ressources_registre("economie"), ids_ressources_registre("milieux"),
                   ids_ressources_registre("programmes")))
  expect_length(c(ids_ressources_registre("demographie"), ids_ressources_registre("habitat"),
                  ids_ressources_registre("economie"), ids_ressources_registre("milieux"),
                  ids_ressources_registre("programmes")), 25L)
  id_formes <- paste0("forme_", c(ids_ressources_registre("demographie"), ids_ressources_registre("habitat"),
                                 ids_ressources_registre("economie"), ids_ressources_registre("milieux"),
                                 ids_ressources_registre("programmes"),
                                 "reference_territoires"))
  expect_identical(anyDuplicated(id_formes), 0L)
  expect_identical(anyDuplicated(noms), 0L)
  expect_setequal(grep("^forme_", noms, value = TRUE), id_formes)
})

test_that("démographie non sélectionnée : aucune cible forme démographie (#1359 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "habitat")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  expect_false("agregats_demographie" %in% noms)
  expect_false(any(paste0("forme_", ids_ressources_registre("demographie")) %in% noms))
  # La sélection habitat seule câble toujours ses formes, et la référence
  # v2 reste publiée quel que soit le thème sélectionné.
  expect_true(all(c("agregats_habitat",
                    paste0("forme_", ids_ressources_registre("habitat"))) %in% noms))
  expect_true("forme_reference_territoires" %in% noms)
})

test_that("les commandes forme démographie du graphe s'exécutent — builder par symbole, écrivain unique (#1359 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # (a) Structure : l'intermédiaire appelle build_territoires PAR SYMBOLE
  # sur brut_demographie (sortie couche 1, aucun nouveau calcul) ; chaque
  # forme lit le jeu dans le fichier de référence, appelle SON builder par
  # symbole sur les trois entrées nommées, puis l'écrivain unique — la même
  # composition que la grappe habitat.
  expect_true(grepl(
    "build_territoires(brut_demographie,squelette=squelette_canonique)",
    gsub("\\s+", "", commande("agregats_demographie")),
    fixed = TRUE))
  for (id in ids_ressources_registre("demographie")) {
    cmd <- gsub("\\s+", "", commande(paste0("forme_", id)))
    expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(paste0("ressource_", id,
                             "(agregats_demographie,jeu,vintages_table_demographie)"),
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(
      "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
      cmd, fixed = TRUE), info = id)
  }

  # (b) Fonctionnel : les commandes EXACTES du manifeste sont évaluées sur
  # le fixture démographie commité (même patron que le bloc habitat
  # ci-dessus) : l'évaluation tourne depuis un répertoire temporaire —
  # jamais le cache du dépôt.
  brut_demographie <- withr::with_dir(file.path(racine, "tests", "testthat"),
                                      load_fixture())

  environnement <- new.env(parent = asNamespace("lusk"))
  environnement$brut_demographie <- brut_demographie
  # S4 : le squelette canonique du fixture (épingle = population — le
  # squelette historique du thème)
  environnement$squelette_canonique <-
    squelette_canonique_depuis_communes_test(
      brut_demographie, brut_demographie$population)
  invisible(capture.output(
    agregats <- eval(parse(text = commande("agregats_demographie"))[[1L]],
                     envir = environnement)
  ))
  expect_identical(agregats, build_territoires(
    brut_demographie, squelette = environnement$squelette_canonique))

  # La référence mini vient du seam partagé (helper-reference-canonique.R,
  # celui de `demographie_v2_fixture`) : aucun fixture de référence propre
  # à ce fichier.
  recu_ref <- reference_v2_theme_test(
    agregats, repertoire = tempfile("ref-demographie-graphe-"))
  environnement$agregats_demographie <- agregats
  environnement$forme_reference_territoires <- recu_ref$chemin
  environnement$vintages_table_demographie <- vintages_demographie()
  jeu <- lire_reference_v2_jeu(recu_ref$chemin)

  dossier_travail <- tempfile("graphe-demographie-")
  dir.create(dossier_travail, recursive = TRUE)
  withr::local_dir(dossier_travail)

  builders <- list(
    densite = ressource_densite,
    structure_age = ressource_structure_age,
    evolution_population = ressource_evolution_population,
    taille_menages = ressource_taille_menages,
    taux_solde_naturel = ressource_taux_solde_naturel,
    taux_solde_migratoire = ressource_taux_solde_migratoire,
    population = ressource_population
  )
  for (id in ids_ressources_registre("demographie")) {
    invisible(capture.output(
      chemin <- eval(
        parse(text = commande(paste0("forme_", id)))[[1L]],
        envir = environnement)
    ))
    expect_length(chemin, 1L)
    expect_true(file.exists(chemin), info = id)

    # La forme produite par la commande du graphe est IDENTIQUE à celle de
    # la composition directe builder + écrivain unique (mêmes entrées).
    res <- builders[[id]](agregats, jeu,
                          environnement$vintages_table_demographie)
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles,
                                 repertoire = tempfile("formes-directes-"))
    forme_graphe <- lire_forme_commune(chemin, jeu$ordre_cibles,
                                       jeu$types_cibles)
    expect_identical(forme_graphe, recu$forme, info = id)
    expect_identical(forme_graphe$descripteur$resource_id, id, info = id)
  }
})

test_that("économie v2 (#1360 PR2) : agregats_economie et les 4 forme_<id> câblés sur leurs entrées tracées", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # L'intermédiaire couche 1b + une cible de fichier par ressource du
  # registre économie (PR1), seulement quand économie est sélectionné.
  # #1360 PR3 : le descripteur économie déclare le trait `forme_commune_v2`
  # et n'expose plus `publier` — payload_economie est absent PAR LE TRAIT
  # (même mécanique qu'habitat/démographie), ses formes v2 restent câblées.
  expect_true(all(c("agregats_economie", "base_epci", "squelette_canonique",
                    "fichier_egss_economie", "artefact_egss_economie",
                    "fichier_naf_a17_economie",
                    "correspondance_naf_a17_economie",
                    paste0("forme_", ids_ressources_registre("economie"))) %in% noms))
  expect_false("payload_economie" %in% noms)
  expect_true(isTRUE(theme_economie()$forme_commune_v2))
  expect_null(theme_economie()$publier)
  # Les verrous dont le sujet survit restent câblés ; ceux de la chaîne
  # LQ/rangs/dortoir (supprimée, Q-E4/Q-E5) sont retirés avec elle.
  expect_true(all(c("verif_economie_chomage", "verif_economie_eco_activites",
                    "verif_economie_e2e") %in% noms))
  expect_false(any(c("verif_economie_dortoir", "verif_economie_lq",
                     "verif_economie_lq_flores",
                     "verif_economie_rangs") %in% noms))

  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])

  # La base EPCI entre comme SYMBOLE tracé : la cible valeur lit le fichier
  # extrait partagé par lire_epci — jamais un chemin lu dans l'agrégateur.
  expect_true("fichier_epci_extrait" %in% dependances("base_epci"),
              info = "base_epci ne dépend pas de fichier_epci_extrait")
  expect_true(all(c("base_epci", "fichier_epci_geo_api") %in%
                    dependances("squelette_canonique")),
              info = "squelette_canonique ne dépend pas de la base partagée")
  # Les artefacts épinglés EGSS / NAF→A17 entrent comme cibles de fichiers
  # inst/extdata suivies par contenu (le précédent fichier_epci_geo_api /
  # épingles raccordement) : l'artefact construit dépend de SON fichier.
  expect_true("fichier_egss_economie" %in%
                dependances("artefact_egss_economie"))
  expect_true("fichier_naf_a17_economie" %in%
                dependances("correspondance_naf_a17_economie"))
  # L'entrée supplémentaire générique (Q-E6) : chaque symbole nommé est une
  # dépendance de agregats_economie, à côté du brut du thème.
  for (dep in c("brut_economie", "base_epci", "squelette_canonique",
                "artefact_egss_economie",
                "correspondance_naf_a17_economie")) {
    expect_true(dep %in% dependances("agregats_economie"),
                info = paste("agregats_economie ne dépend pas de", dep))
  }
  for (id in ids_ressources_registre("economie")) {
    cible <- paste0("forme_", id)
    for (dep in c("agregats_economie", "forme_reference_territoires",
                  "vintages_table_economie")) {
      expect_true(dep %in% dependances(cible),
                  info = paste(cible, "ne dépend pas de", dep))
    }
  }
})

test_that("économie non sélectionnée : aucune cible forme économie (#1360 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "habitat")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  expect_false("agregats_economie" %in% noms)
  expect_false(any(paste0("forme_", ids_ressources_registre("economie")) %in% noms))
  expect_false(any(c("base_epci_economie", "fichier_egss_economie",
                     "artefact_egss_economie", "fichier_naf_a17_economie",
                     "correspondance_naf_a17_economie") %in% noms))
  # S4 : la base et le squelette PARTAGÉS restent câblés (référentiel
  # toujours publié, comme la référence) — seule la chaîne économie
  # proprement dite disparaît de la sélection.
  expect_true(all(c("base_epci", "squelette_canonique") %in% noms))
  # La sélection habitat seule câble toujours ses formes, et la référence
  # v2 reste publiée quel que soit le thème sélectionné.
  expect_true(all(c("agregats_habitat",
                    paste0("forme_", ids_ressources_registre("habitat"))) %in% noms))
  expect_true("forme_reference_territoires" %in% noms)
})

test_that("grappe_formes : les commandes habitat/démographie/économie portent leurs entrées tracées nommées, octet pour octet (#1360 PR2 Q-E6, #1424 S4)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # Les commandes EXACTES du manifeste (cette indentation) : le brut,
  # puis chaque entrée tracée comme symbole nu (la dépendance), puis
  # l'agrégateur par symbole avec ses entrées en arguments NOMMÉS.
  # Issue #1424 S4 : le squelette canonique partagé est l'entrée de
  # habitat/démographie (et d'économie/milieux) — plus aucune commande
  # d'agrégat à squelette sans lui.
  expect_identical(commande("agregats_habitat"),
                   paste0("{\n     brut_habitat\n",
                          "     squelette_canonique\n",
                          "     construire_territoires_habitat(brut_habitat, ",
                          "squelette = squelette_canonique)\n }"))
  expect_identical(commande("agregats_demographie"),
                   paste0("{\n     brut_demographie\n",
                          "     squelette_canonique\n",
                          "     build_territoires(brut_demographie, ",
                          "squelette = squelette_canonique)\n }"))
  # Économie : base partagée + squelette canonique + ses trois entrées
  # tracées nommées de #1360 PR2, épinglées octet pour octet (retour de
  # ligne du déparse compris).
  expect_identical(commande("agregats_economie"),
                   paste0("{\n     brut_economie\n     base_epci\n",
                          "     squelette_canonique\n",
                          "     artefact_egss_economie\n",
                          "     correspondance_naf_a17_economie\n",
                          "     construire_agregats_economie(brut_economie, ",
                          "base_epci = base_epci, \n",
                          "         squelette = squelette_canonique, ",
                          "artefact = artefact_egss_economie, \n",
                          "         correspondance = correspondance_naf_a17_economie)\n }"))
  # Les formes habitat/démographie/économie gardent leur composition exacte
  # (espaces retirés : aucune dépendance ni appel ne bouge).
  for (id in ids_ressources_registre("habitat")) {
    expect_true(grepl(
      paste0("ressource_", id,
             "(agregats_habitat,jeu,vintages_table_habitat)"),
      gsub("\\s+", "", commande(paste0("forme_", id))), fixed = TRUE),
      info = id)
  }
  for (id in ids_ressources_registre("demographie")) {
    expect_true(grepl(
      paste0("ressource_", id,
             "(agregats_demographie,jeu,vintages_table_demographie)"),
      gsub("\\s+", "", commande(paste0("forme_", id))), fixed = TRUE),
      info = id)
  }
  for (id in ids_ressources_registre("economie")) {
    expect_true(grepl(
      paste0("ressource_", id,
             "(agregats_economie,jeu,vintages_table_economie)"),
      gsub("\\s+", "", commande(paste0("forme_", id))), fixed = TRUE),
      info = id)
  }
})

test_that("grappe_formes : les entrées supplémentaires sont des symboles nommés, refusés sinon (#1360 PR2, Q-E6 ; registre #1424 S3)", {
  env <- charger_pieces_graphe("grappe_formes")
  env$tar_target_raw <- targets::tar_target_raw

  entree_economie <- registre_agregats()[["economie"]]
  ressources_economie <- Filter(
    function(r) identical(r$agregat, entree_economie$nom),
    registre_ressources())

  # Symboles nommés valides : aucun refus (la commande générée est prouvée
  # sur le graphe réel dans le bloc fonctionnel ci-dessous).
  expect_silent(env$grappe_formes(entree_economie, ressources_economie))

  # Sans nom, en double, ou non-symbole (une expression ou une chaîne
  # échapperaient au suivi de dépendances de targets) : refus bruyant
  # nommant le paramètre — jamais une entrée silencieusement ignorée.
  fautive <- entree_economie
  fautive$entrees <- list(as.name("base_epci"))
  expect_error(env$grappe_formes(fautive, ressources_economie),
               "entrees_agregateur")
  fautive$entrees <- list(base_epci = as.name("a"),
                          base_epci = as.name("b"))
  expect_error(env$grappe_formes(fautive, ressources_economie),
               "entrees_agregateur")
  fautive$entrees <- list(base_epci = quote(lire_epci(fichier_epci_extrait)))
  expect_error(env$grappe_formes(fautive, ressources_economie),
               "entrees_agregateur")
  fautive$entrees <- list(base_epci = "base_epci")
  expect_error(env$grappe_formes(fautive, ressources_economie),
               "entrees_agregateur")

  # Une ressource déclarée sur un autre agrégat (ou les vintages d'un
  # autre producteur) est refusée : jamais une forme câblée sur le
  # mauvais intermédiaire.
  ressources_habitat <- Filter(
    function(r) identical(r$agregat, "agregats_habitat"),
    registre_ressources())
  expect_error(env$grappe_formes(entree_economie, ressources_habitat),
               "grappe_formes")
})

test_that("les commandes forme économie du graphe s'exécutent — entrées tracées par symbole, écrivain unique (#1360 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]
  propre <- function(nom) gsub("\\s+", "", commande(nom))

  # (a) Structure : l'agrégateur est appelé PAR SYMBOLE sur brut_economie
  # et sur ses entrées SUPPLÉMENTAIRES NOMMÉES (Q-E6) — la base EPCI est
  # lue par lire_epci dans SA cible valeur, les artefacts épinglés sont
  # construits depuis LEUR fichier inst/extdata tracé par contenu ;
  # chaque forme garde la composition habitat/démographie.
  # S4 : la base est la cible partagée unique, lue dans SA commande
  expect_true(grepl("lire_epci(fichier_epci_extrait)",
                    propre("base_epci"), fixed = TRUE))
  expect_false("base_epci_economie" %in% manifeste$name)
  expect_true(grepl('system.file("extdata",EGSS_ARTEFACT_FICHIER,package="lusk")',
                    propre("fichier_egss_economie"), fixed = TRUE))
  expect_true(grepl("artefact_egss(fichier_egss_economie)",
                    propre("artefact_egss_economie"), fixed = TRUE))
  expect_true(grepl('system.file("extdata",NAF_A17_ARTEFACT_FICHIER,package="lusk")',
                    propre("fichier_naf_a17_economie"), fixed = TRUE))
  expect_true(grepl("artefact_naf_a17(fichier_naf_a17_economie)",
                    propre("correspondance_naf_a17_economie"), fixed = TRUE))
  expect_true(grepl(
    "construire_agregats_economie(brut_economie,base_epci=base_epci,squelette=squelette_canonique,artefact=artefact_egss_economie,correspondance=correspondance_naf_a17_economie)",
    propre("agregats_economie"), fixed = TRUE))
  for (id in ids_ressources_registre("economie")) {
    cmd <- propre(paste0("forme_", id))
    expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(paste0("ressource_", id,
                             "(agregats_economie,jeu,vintages_table_economie)"),
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(
      "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
      cmd, fixed = TRUE), info = id)
  }

  # (b) Fonctionnel : les commandes EXACTES du manifeste sont évaluées
  # sur le fixture couche 1 partagé (helper-fixture-economie.R — celui
  # des tests PR1 et du tier-2) : l'évaluation tourne depuis un
  # répertoire temporaire — jamais le cache du dépôt.
  donnees <- donnees_economie_v2_agregats()
  environnement <- new.env(parent = asNamespace("lusk"))
  environnement$brut_economie <- donnees
  environnement$base_epci <- base_epci_economie
  # S4 : le squelette canonique du fixture (base miniature du test)
  environnement$squelette_canonique <-
    squelette_canonique_depuis_base_test(base_epci_economie)
  environnement$artefact_egss_economie <- artefact_egss()
  environnement$correspondance_naf_a17_economie <- artefact_naf_a17()
  invisible(capture.output(
    agregats <- eval(parse(text = commande("agregats_economie"))[[1L]],
                     envir = environnement)
  ))
  expect_identical(agregats, construire_agregats_economie(
    donnees, base_epci_economie, artefact_egss(), artefact_naf_a17(),
    squelette = environnement$squelette_canonique))

  # Les commandes des épingles sont évaluées telles quelles : le fichier
  # tracé résout vers le CSV inst/extdata réel, et l'artefact construit
  # depuis CE chemin est identique à l'artefact par défaut.
  environnement$fichier_egss_economie <- eval(
    parse(text = commande("fichier_egss_economie"))[[1L]],
    envir = environnement)
  expect_true(file.exists(environnement$fichier_egss_economie))
  expect_identical(
    eval(parse(text = commande("artefact_egss_economie"))[[1L]],
         envir = environnement),
    artefact_egss())
  environnement$fichier_naf_a17_economie <- eval(
    parse(text = commande("fichier_naf_a17_economie"))[[1L]],
    envir = environnement)
  expect_true(file.exists(environnement$fichier_naf_a17_economie))
  expect_identical(
    eval(parse(text = commande("correspondance_naf_a17_economie"))[[1L]],
         envir = environnement),
    artefact_naf_a17())

  # La référence mini vient du seam partagé : les agregats économie ne
  # portent pas `nom` (PR1 les a restreints aux comptes), le squelette
  # CANONIQUE du fixture (celui passé à l'agrégateur, S4) porte l'identité
  # — aucun fixture de référence propre à ce fichier.
  territoires_ref <- environnement$squelette_canonique
  expect_identical(sort(as.character(territoires_ref$code)),
                   sort(as.character(agregats$code)))
  recu_ref <- reference_v2_theme_test(
    territoires_ref, repertoire = tempfile("ref-economie-graphe-"))
  environnement$agregats_economie <- agregats
  environnement$forme_reference_territoires <- recu_ref$chemin
  environnement$vintages_table_economie <- vintages_economie()
  jeu <- lire_reference_v2_jeu(recu_ref$chemin)

  dossier_travail <- tempfile("graphe-economie-")
  dir.create(dossier_travail, recursive = TRUE)
  withr::local_dir(dossier_travail)

  builders <- list(
    effectifs_salaries = ressource_effectifs_salaries,
    chomage = ressource_chomage,
    eco_activites = ressource_eco_activites,
    structure_etablissements = ressource_structure_etablissements
  )
  for (id in ids_ressources_registre("economie")) {
    invisible(capture.output(
      chemin <- eval(
        parse(text = commande(paste0("forme_", id)))[[1L]],
        envir = environnement)
    ))
    expect_length(chemin, 1L)
    expect_true(file.exists(chemin), info = id)

    res <- builders[[id]](agregats, jeu,
                          environnement$vintages_table_economie)
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles,
                                 repertoire = tempfile("formes-directes-"))
    forme_graphe <- lire_forme_commune(chemin, jeu$ordre_cibles,
                                       jeu$types_cibles)
    expect_identical(forme_graphe, recu$forme, info = id)
    expect_identical(forme_graphe$descripteur$resource_id, id, info = id)
  }
})

test_that("milieux v2 (#1362 PR2) : agregats_milieux et les 3 forme_<id> câblés sur leurs entrées", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # L'intermédiaire couche 1b + une cible de fichier par ressource du
  # registre milieux (PR1), seulement quand milieux est sélectionné.
  # #1362 PR3 : le descripteur déclare le trait `forme_commune_v2`
  # (DÉCLARATIF — la branche payload classique est supprimée, plus aucun
  # dispatch ne le lit) — payload_milieux est absent (dernier thème
  # classique retiré) ; les formes v2 sont le seul chemin de faits.
  expect_true(all(c("agregats_milieux",
                    paste0("forme_", ids_ressources_registre("milieux"))) %in% noms))
  expect_false("payload_milieux" %in% noms)

  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])

  # L'agrégateur couche 1b est `construire_territoires_milieux(brut,
  # squelette = squelette_canonique)` (S4) : TOUTES les lectures de
  # cache (archives OCS-GE et patchs M2, géométrie, base EPCI, série
  # historique) vivent en amont, dans la construction de `brut_milieux`
  # (construire_donnees_milieux, suivie par fichiers_milieux) ; la
  # commande exacte ci-dessous (bloc fonctionnel) épingle ses deux
  # entrées tracées nommées — aucune lecture de chemin cachée dans
  # l'agrégateur ne peut donc échapper au graphe.
  expect_true("brut_milieux" %in% dependances("agregats_milieux"),
              info = "agregats_milieux ne dépend pas de brut_milieux")
  expect_true("squelette_canonique" %in% dependances("agregats_milieux"),
              info = "agregats_milieux ne dépend pas de squelette_canonique")
  for (id in ids_ressources_registre("milieux")) {
    cible <- paste0("forme_", id)
    for (dep in c("agregats_milieux", "forme_reference_territoires",
                  "vintages_table_milieux")) {
      expect_true(dep %in% dependances(cible),
                  info = paste(cible, "ne dépend pas de", dep))
    }
  }
})

test_that("milieux non sélectionné : aucune cible forme milieux (#1362 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "habitat")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  expect_false("agregats_milieux" %in% noms)
  expect_false(any(paste0("forme_", ids_ressources_registre("milieux")) %in% noms))
  # La sélection habitat seule câble toujours ses formes, et la référence
  # v2 reste publiée quel que soit le thème sélectionné.
  expect_true(all(c("agregats_habitat",
                    paste0("forme_", ids_ressources_registre("habitat"))) %in% noms))
  expect_true("forme_reference_territoires" %in% noms)
})

test_that("les commandes forme milieux du graphe s'exécutent — builder par symbole, écrivain unique (#1362 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # (a) Structure : l'intermédiaire appelle construire_territoires_milieux
  # PAR SYMBOLE sur le brut et le squelette canonique (S4) — la commande
  # EXACTE : les lectures OCS-GE/EPCI/géométrie restent tracées en amont
  # par fichiers_milieux -> brut_milieux. Chaque forme lit le jeu dans
  # le fichier de référence, appelle SON builder par symbole sur les
  # trois entrées nommées, puis l'écrivain unique.
  expect_identical(commande("agregats_milieux"),
                   paste0("{\n     brut_milieux\n",
                          "     squelette_canonique\n",
                          "     construire_territoires_milieux(brut_milieux, ",
                          "squelette = squelette_canonique)\n }"))
  for (id in ids_ressources_registre("milieux")) {
    cmd <- gsub("\\s+", "", commande(paste0("forme_", id)))
    expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(paste0("ressource_", id,
                             "(agregats_milieux,jeu,vintages_table_milieux)"),
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(
      "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
      cmd, fixed = TRUE), info = id)
  }

  # (b) Fonctionnel : les commandes EXACTES du manifeste sont évaluées sur
  # le fixture territorial OCS-GE commité (helper-milieux.R — le VRAI
  # builder bout-en-bout, celui des tests PR1) : toutes les entrées sont
  # résolues AVANT de changer de répertoire (les chemins du fixture sont
  # relatifs au répertoire des tests) ; l'écrivain par défaut du graphe
  # écrit sous data/formes_communes (relatif) : l'évaluation tourne depuis
  # un répertoire temporaire — jamais le cache du dépôt.
  brut_milieux <- withr::with_dir(file.path(racine, "tests", "testthat"),
                                  communes_fixture_milieux_ocsge())

  environnement <- new.env(parent = asNamespace("lusk"))
  environnement$brut_milieux <- brut_milieux
  # S4 : le squelette canonique du fixture (épingle = conso coalescée —
  # le squelette historique du thème)
  environnement$squelette_canonique <-
    squelette_canonique_depuis_communes_test(
      brut_milieux, dplyr::coalesce(brut_milieux$naf11art25, 0))
  invisible(capture.output(
    agregats <- eval(parse(text = commande("agregats_milieux"))[[1L]],
                     envir = environnement)
  ))
  expect_identical(agregats, construire_territoires_milieux(
    brut_milieux, squelette = environnement$squelette_canonique))

  # La référence mini vient du seam partagé (helper-reference-canonique.R,
  # celui de `milieux_v2_fixture` en PR1) : aucun fixture de référence
  # propre à ce fichier.
  recu_ref <- reference_v2_theme_test(
    agregats, repertoire = tempfile("ref-milieux-graphe-"))
  environnement$agregats_milieux <- agregats
  environnement$forme_reference_territoires <- recu_ref$chemin
  environnement$vintages_table_milieux <- vintages_milieux()
  jeu <- lire_reference_v2_jeu(recu_ref$chemin)

  dossier_travail <- tempfile("graphe-milieux-")
  dir.create(dossier_travail, recursive = TRUE)
  withr::local_dir(dossier_travail)

  builders <- list(
    artif_par_habitant = ressource_artif_par_habitant,
    conso_enaf_annuel = ressource_conso_enaf_annuel,
    part_surface_consoenaf = ressource_part_surface_consoenaf
  )
  for (id in ids_ressources_registre("milieux")) {
    invisible(capture.output(
      chemin <- eval(
        parse(text = commande(paste0("forme_", id)))[[1L]],
        envir = environnement)
    ))
    expect_length(chemin, 1L)
    expect_true(file.exists(chemin), info = id)

    # La forme produite par la commande du graphe est IDENTIQUE à celle de
    # la composition directe builder + écrivain unique (mêmes entrées).
    res <- builders[[id]](agregats, jeu,
                          environnement$vintages_table_milieux)
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles,
                                 repertoire = tempfile("formes-directes-"))
    forme_graphe <- lire_forme_commune(chemin, jeu$ordre_cibles,
                                       jeu$types_cibles)
    expect_identical(forme_graphe, recu$forme, info = id)
    expect_identical(forme_graphe$descripteur$resource_id, id, info = id)
  }
})

test_that("les seams se dispatchent sur les traits du descripteur, jamais sur les noms de thèmes", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  # Issue #341 (course en parallèle) : pas de unlink du store réel (tar_manifest
  # ne le lit jamais).
  withr::local_envvar(LUSK_THEMES = "")

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # #1041 : la classification littorale est réellement CÂBLÉE dans les
  # commandes, pas seulement nommée dans le manifeste. Tous les producteurs de
  # référence la reçoivent. #1362 PR3 : plus aucun payload de thème n'existe
  # dans le graphe — la classification vit dans la référence canonique
  # partagée, câblée dans sa commande.
  for (cible in c("reference_canonique")) {
    expect_true(grepl("classes_littoral", commande(cible), fixed = TRUE),
                info = cible)
  }

  # Issue #890/#900 : plus aucune commande du graphe n'appelle un générateur
  # de modèles de lecture — le registre read_model ne pilote plus de cible
  # planifiée et le champ lui-même est retiré des métadonnées en #900.
  expect_false(any(grepl("modeles_lecture|modeles_territoire", manifeste$command)))

  # vintages : le cache atteint le builder qui le DÉCLARE (Habitat lit la date
  # de pull des DPE sur le mtime du cache — issue #19) — dispatch sur la
  # signature du thème, à l'identique de run_pipeline
  expect_true(grepl("vintages_habitat(cache =", commande("vintages_table_habitat"),
                    fixed = TRUE))
  expect_true(grepl("vintages_demographie()", commande("vintages_table_demographie"),
                    fixed = TRUE))
})

test_that("la sélection partielle du cron ne câble aucune cible de modèle de lecture (#890)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  # la sélection du cron (pipeline-cron.yml) : les trois thèmes légers —
  # dont Démographie, qui déclarait read_model avant #900
  withr::local_envvar(LUSK_THEMES = "demographie,habitat,economie")

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # aucune des trois familles retirées n'est atteignable en sélection partielle
  expect_false(any(grepl("^modeles_lecture_", noms)))
  expect_false("manifeste_modeles_lecture" %in% noms)
  expect_false("modeles_territoire" %in% noms)
  expect_false(any(grepl("modeles-lecture", manifeste$command, fixed = TRUE)))
  expect_false(any(grepl("modeles_lecture|modeles_territoire", manifeste$command)))

  # les cibles non liées conservent leur reachability : les familles des trois
  # thèmes sélectionnés (S2 : brut/vintages par thème, sources PAR SOURCE)
  for (theme in c("demographie", "habitat", "economie")) {
    expect_true(
      all(c(paste0("brut_", theme), paste0("vintages_table_", theme)) %in% noms),
      info = paste("famille de targets du thème", theme)
    )
    expect_false(
      any(c(paste0("sources_", theme), paste0("fichiers_", theme)) %in% noms),
      info = paste("ancienne famille par thème absente :", theme)
    )
  }
  # la sélection cron ne câble ni les sources Mobilité/Milieux ni Programmes
  expect_false(any(c("source_cog_passage", "fichier_cog_passage",
                     "source_consoenaf", "fichier_consoenaf",
                     "source_acv", "fichier_acv") %in% noms))
  # programmes n'existe que sur le run complet (sélection vide, #1364 PR2) :
  # ni projection ni publie_programmes n'existent plus du tout
  expect_false("projection_programmes" %in% noms)
  expect_false("publie_programmes" %in% noms)
})

test_that("les étapes de données d'un thème ne dépendent jamais de celles d'un autre (skip par thème, S2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])
  cibles_stem <- reseau$vertices$name[reseau$vertices$type == "stem"]

  # Issue #1424 S2 : la frontière de skip est PAR SOURCE, plus par thème —
  # `brut_<thème>` et `vintages_table_<thème>` dépendent DIRECTEMENT des
  # `fichier_<id>` de LEUR sous-ensemble du registre, et de rien d'autre
  # (aucun brut/vintages d'un autre thème en amont). Les sources partagées
  # (`epci`, `serie_historique`) sont les seules cibles communes assumées.
  themes <- list(
    demographie = theme_demographie, habitat = theme_habitat,
    economie = theme_economie, mobilite = theme_mobilite,
    milieux = theme_milieux
  )
  for (theme in names(themes)) {
    attendus <- paste0("fichier_", suffixe_cible_source(themes[[theme]]()$manifest$id))
    for (cible in c(paste0("brut_", theme), paste0("vintages_table_", theme))) {
      deps <- intersect(dependances(cible), cibles_stem)
      expect_setequal(deps, attendus)
      autres <- paste0(c("brut_", "vintages_table_"),
                       rep(setdiff(names(themes), theme), each = 2))
      expect_false(any(autres %in% deps),
                   info = paste(cible, "dépend d'un autre thème"))
    }
  }
  # Les sources partagées sont bien consommées des deux côtés (le partage
  # est réel, pas une absence de câblage) : `fichier_epci` est une dépendance
  # directe des bruts démographie, habitat et milieux.
  for (theme in c("demographie", "habitat", "milieux")) {
    expect_true("fichier_epci" %in% dependances(paste0("brut_", theme)),
                info = paste("brut_", theme, "ne suit pas fichier_epci"))
  }
})

test_that("la vérification de structure lit un store isolé — jamais la meta réelle en cours d'écriture (course parallèle #341)", {
  # Régression #341 : en parallèle, le worker de test-targets-byte-identical
  # écrit le store RÉEL (tar_make sur le même cache) pendant que ce fichier
  # vérifie la structure du graphe (tar_manifest/tar_network). Le mode
  # d'origine lisait la meta réelle (échec « replacement has 0 rows, data has
  # 489 ») et faisait un unlink("_targets") qui pouvait DÉTRUIRE le store du
  # worker concurrent mid-run. La vérification de structure est PURE : un
  # store jetable ISOLÉ, jamais le chemin réel — prouvé en deux portes qui ne
  # touchent JAMAIS au store réel (aucune course possible en parallèle) :
  #   - le VRAI graphe se lit avec un store isolé (edges) ;
  #   - un mini-graphe portant une meta PARTIELLEMENT ÉCRITE (l'état mid-run)
  #     se lit pareil, et la meta factice reste INTACTE après la vérification
  #     (ni lue, ni supprimée, ni réécrite).
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  # 1) le VRAI graphe : la structure se lit avec un store isolé
  reseau <- reseau_graphe()
  expect_true(nrow(reseau$edges) > 0)

  # 2) le mini-graphe : une meta partiellement écrite ne gêne pas la lecture
  # isolée — et reste INTACTE (jamais lue par la vérification, qui n'en a pas
  # besoin : la structure vient du script _targets.R, jamais de la meta)
  projet <- installer_mini_projet()
  dir.create(file.path(projet, "_targets", "meta"), recursive = TRUE)
  meta_midrun <- as.raw(c(0x50, 0x41, 0x52, 0x31, 0x00, 0xde, 0xad, 0xef))
  writeBin(meta_midrun, file.path(projet, "_targets", "meta", "meta"))
  withr::local_dir(projet)
  on.exit(unlink(projet, recursive = TRUE), add = TRUE)

  reseau2 <- reseau_graphe()
  expect_true(nrow(reseau2$edges) > 0)
  expect_identical(readBin(file.path(projet, "_targets", "meta", "meta"),
                           "raw", n = 8L), meta_midrun)
})

test_that("la fabrique réelle construit la famille de cibles d'un descripteur arbitraire (la structure « futur thème »)", {
  env <- charger_pieces_graphe(c("attributs_nuls", "meme_fonction_paquet",
                                 "symbole_ns", "suffixe_source_cible",
                                 "symbole_fichier", "grappe_theme"))
  # les pièces targets (hors baseenv — l'environnement de charger_pieces_graphe)
  env$tar_target_raw <- targets::tar_target_raw

  # un descripteur JETABLE construit ici (jamais dans le paquet) à partir de
  # pièces RÉELLES du namespace — la preuve porte sur la MÉCANIQUE du graphe :
  # la fabrique construit la famille de cibles d'un descripteur arbitraire.
  # L'EXÉCUTION d'un sixième thème (avec SON constructeur, SES pièces, SA ligne
  # de liste) est prouvée par le test mini-graphe « futur thème » ci-dessous —
  # le généré réel référence theme_<slug>() par construction (la convention des
  # modules de thème), un constructeur inexistant ne peut pas s'exécuter.
  jetable <- list(
    theme = "jetable",
    manifest = theme_demographie()$manifest,
    construire_donnees = theme_demographie()$construire_donnees,
    vintages = theme_demographie()$vintages
  )

  grappe <- env$grappe_theme(jetable, mode = "full", cache = "data/raw")
  noms <- vapply(grappe, function(t) t$settings$name, character(1))
  # Issue #1424 S2 : la fabrique ne crée plus de téléchargement par thème —
  # seuls le brut et les vintages restent ; leurs commandes nomment les
  # `fichier_<id>` du sous-ensemble du descripteur (ici Démographie).
  expect_true(all(c("brut_jetable", "vintages_table_jetable") %in% noms))
  expect_false(any(c("sources_jetable", "fichiers_jetable") %in% noms))
  commandes <- vapply(grappe, function(t) {
    paste(deparse(t$command$expr), collapse = " ")
  }, character(1))
  expect_true(any(grepl("fichier_serie_historique", commandes, fixed = TRUE)))
  expect_true(any(grepl("sources_pour", commandes, fixed = TRUE)))
  # #1362 PR3 : la branche payload de grappe_theme est retirée — même un
  # descripteur jouet sans trait ni seam ne reçoit plus de target payload.
  expect_false("payload_jetable" %in% noms)
})

# Les deux portes FIXTURES ------------------------------------------------------
# Le mini-paquet plurithème (helper-targets-fixtures) : la fabrique de grappe
# est écrite DANS le _targets.R du mini-projet — la même mécanique que la vraie
# grappe_theme (noms par thème, pièces par symbole) appliquée à la liste des
# descripteurs.

test_that("un deuxième thème se câble dans le mini-graphe par la seule liste des descripteurs", {
  projet <- installer_mini_projet_multi()
  withr::local_dir(projet)

  targets::tar_make(callr_function = NULL)

  # les DEUX grappes ont tourné — le thème « futur » (toy2) n'a demandé aucun
  # édit à la fabrique (seulement sa pièce dans le paquet et sa ligne dans la
  # liste des descripteurs). Le CONTENU EXACT des deux bruts prouve que
  # CHAQUE thème a tourné avec SES propres pièces (son fichier d'entrée, sa
  # colonne — jamais les pièces de l'autre : c'est le seam de dispatch que
  # le graphe réel exploite). #1362 PR3 : la fabrique ne crée plus de
  # target payload (comme la vraie grappe_theme) — on lit les bruts.
  expect_identical(targets::tar_read(brut_toy)$base, c(1L, 2L, 3L))
  expect_identical(targets::tar_read(brut_toy2)$base2, c(1L, 2L, 3L))
})

test_that("un sixième thème jetable se câble dans le mini-graphe avec zéro édit de la fabrique — EXÉCUTÉ", {
  # la preuve « futur thème » de bout en bout : un thème de plus se câble par
  # SON constructeur (theme_jetable, sa ligne dans la liste) et SES pièces -
  # la fabrique (grappe_mini) ne change pas. Le mini-graphe EXÉCUTE le thème :
  # son brut porte SON fichier d'entrée (entree3.txt = 10/20/30).
  projet <- installer_mini_projet_multi(themes = c("toy", "toy2", "jetable"))
  withr::local_dir(projet)

  targets::tar_make(callr_function = NULL)

  expect_identical(targets::tar_read(brut_jetable)$base3, c(10L, 20L, 30L))
  # les thèmes historiques tournent toujours
  expect_identical(targets::tar_read(brut_toy)$base, c(1L, 2L, 3L))
  expect_identical(targets::tar_read(brut_toy2)$base2, c(1L, 2L, 3L))
})

test_that("sémantique de skip par thème : un changement de pièce de toy ne touche pas toy2", {
  projet <- installer_mini_projet_multi()
  withr::local_dir(projet)

  targets::tar_make(callr_function = NULL)

  # construire_fake (toy) change de corps — construire_fake2 (toy2) reste
  # intact : le piège de la fraîcheur (#325) est géré PAR THÈME — la frontière
  # du skip suit la frontière des pièces du descripteur, jamais un autre thème
  editer_fonction_toypkg(projet, "base = base$base,", "base = base$base + 100L,")

  perimes <- targets::tar_outdated(callr_function = NULL)
  expect_true("brut_toy" %in% perimes)
  expect_false("brut_toy2" %in% perimes)
})
