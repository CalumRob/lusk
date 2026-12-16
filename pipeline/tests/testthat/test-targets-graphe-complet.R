# test-targets-graphe-complet ------------------------------------------------------
# Issue #341 : le graphe targets généralisé aux producteurs — piloté par
# les registres (sources, agrégats, ressources, verrous), jamais une liste de
# pas par producteur ni un nom de thème en dur. Issue #1424 S6 : le graphe
# définit TOUJOURS toutes les cibles ; la sélection se fait par noms
# (`tar_make(names = …)`) — les anciennes sélections de run par thème sont
# devenues des clôtures vérifiées ci-dessous, jamais une variable
# d'environnement.
#
# Deux portes complémentaires, aucune donnée réelle (CI-safe — US 15) :
#   - STRUCTURE : le VRAI graphe (tar_manifest / tar_network sur le _targets.R
#     du pipeline) — les familles de targets des producteurs présentes, et l'ISOLATION
#     par producteur des étapes de données (aucune arête entre les cibles de
#     données de deux producteurs — la sémantique de skip au niveau du graphe) ;
#   - FIXTURES : le mini-paquet multi-producteurs (helper-targets-fixtures) — un
#     deuxième producteur se câble dans un mini-graphe FABRIQUE par la seule entrée
#     du registre toy (la propriété « futur producteur » qui tourne), et un
#     changement de pièce d'un producteur n'invalide que SON aval.
# La preuve de bout en bout sur données réelles reste test-targets-byte-identical.R
# (detecter_changement FALSE sur le même cache).

test_that("le graphe câble les producteurs depuis les registres — aucun pas par producteur", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  # le graphe complet (toujours défini en entier, S6). Issue #341 (course en
  # parallèle) : tar_manifest ne lit JAMAIS le store réel (la structure vient
  # du script _targets.R) — pas de unlink, le store du worker byte-identical
  # reste intact.

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # les grappes couche 1 : la MÊME famille de targets par producteur,
  # nommée depuis le slug de l'entrée du registre — une liste de pas par
  # producteur n'existe nulle part.
  # Issue #1424 S2 : le téléchargement n'est plus par thème — `brut_<thème>` et
  # `vintages_table_<thème>` restent, `sources_<thème>` / `fichiers_<thème>`
  # ont disparu au profit des cibles par source (test dédié ci-dessous).
  # Depuis #1424 S7 P3, eco + structure partagent brut_sirene /
  # vintages_table_sirene (une seule cible chacun) — les familles sont
  # donc nommées explicitement, pas dérivées du slug.
  familles_couche1 <- list(
    population = c("brut_population", "vintages_table_population"),
    logement_stock = c("brut_logement_stock", "vintages_table_logement_stock"),
    prix_dvf = c("brut_prix_dvf", "vintages_table_prix_dvf"),
    dpe = c("brut_dpe", "vintages_table_dpe"),
    eco_activites = c("brut_sirene", "vintages_table_sirene"),
    structure_etablissements = c("brut_sirene", "vintages_table_sirene"),
    effectifs_salaries = c("brut_effectifs_salaries",
                           "vintages_table_effectifs_salaries"),
    chomage = c("brut_chomage", "vintages_table_chomage"),
    artificialisation = c("brut_artificialisation",
                          "vintages_table_artificialisation"),
    enaf = c("brut_enaf", "vintages_table_enaf"),
    # #1363 PR3 : les huit agrégats de la scission mobilité (les bruts
    # nommés par contenu : brut_reseaux_osm, brut_amenagements_cyclables,
    # brut_bornes ; les autres brut_<slug>).
    voitures_menage = c("brut_voitures_menage",
                        "vintages_table_voitures_menage"),
    reseaux = c("brut_reseaux_osm", "vintages_table_reseaux"),
    surface_routiere = c("brut_surface_routiere",
                         "vintages_table_surface_routiere"),
    offre_tc = c("brut_offre_tc", "vintages_table_offre_tc"),
    offre_cyclable = c("brut_amenagements_cyclables",
                       "vintages_table_offre_cyclable"),
    stationnement = c("brut_stationnement", "vintages_table_stationnement"),
    ravitaillement = c("brut_bornes", "vintages_table_ravitaillement"),
    raccordement = c("brut_raccordement", "vintages_table_raccordement"),
    aedar = c("brut_aedar_agregats", "vintages_table_aedar"))
  for (theme in names(familles_couche1)) {
    expect_true(
      all(familles_couche1[[theme]] %in% noms),
      info = paste("famille de targets du producteur", theme)
    )
    expect_false(
      any(c(paste0("sources_", theme), paste0("fichiers_", theme)) %in% noms),
      info = paste("ancienne famille par thème absente :", theme)
    )
  }
  # Garde de RETRAIT sur le nom HISTORIQUE (revue #1440 S1) : la famille
  # par-thème retirée en S2 s'appelait `sources_demographie` /
  # `fichiers_demographie` sous l'ancien slug — épinglés tels quels, jamais
  # renommés au slug courant (la boucle ci-dessus couvre les slugs courants).
  expect_false(any(c("sources_demographie", "fichiers_demographie") %in% noms))
  # aucun des cinq producteurs n'a de target payload_<thème> : la branche
  # payload classique du graphe est supprimée depuis #1362 PR3, et Mobilité
  # produit son payload par son seam propre hors graphe (#1424 S6, Q4-A).
  # Les faits des producteurs expédiés vivent dans les formes forme_<id>.
  # Garde de RETRAIT (revue #1440 B1) : les noms épinglés sont les noms
  # HISTORIQUES des cibles retirées (`payload_demographie`, retiré en #1359 PR3)
  # — jamais renommés au slug courant, sinon la garde devient vacante ;
  # `payload_population` (slug courant) est épinglé EN PLUS, pas à la place.
  expect_false(any(c("payload_demographie", "payload_population",
                     "payload_habitat", "payload_economie",
                     "payload_milieux") %in% noms))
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

  # La chaîne ex-Programmes du run complet (#1364 PR2, sur #1424 S3 ;
  # scindée en #1424 S7 P4) : les deux bruts, les deux tables des vintages,
  # les deux agrégats, les deux verrous par sujet et ses quatre formes sont
  # câblés ; la chaîne bespoke et sa cible publie_programmes sont
  # supprimées (plus aucune publication v1 programmes au graphe).
  # Issue #1424 S2 : ses six sources vivent dans la grappe par source.
  expect_true(all(c("brut_membres_programmes",
                    "vintages_table_membres_programmes",
                    "agregats_membres_programmes",
                    "brut_subventions", "vintages_table_subventions",
                    "agregats_subventions",
                    "verif_membres_programmes",
                    "verif_subventions",
                    paste0("forme_", c(ids_ressources_registre("membres_programmes"),
                                       ids_ressources_registre("subventions"))),
                    "source_acv", "fichier_acv", "source_subventions_scdl",
                    "fichier_subventions_scdl") %in% noms))
  # Noms HISTORIQUES du bundle supprimé (#1424 S7 P4) : gardés absents tels
  # quels, jamais renommés aux noms courants.
  expect_false(any(c("brut_programmes", "vintages_table_programmes",
                     "agregats_programmes",
                     "conventions_subventions_programmes",
                     "verif_programmes") %in% noms))
  expect_false("publie_programmes" %in% noms)
  expect_false(any(c("sources_programmes", "fichiers_programmes") %in% noms))
  # #1363 PR3 : garde de RETRAIT sur les noms HISTORIQUES de la mobilité v1
  # (slug d'agrégat et cibles retirés) — jamais réintroduits sous ces noms.
  expect_false(any(c("brut_mobilite", "agregats_mobilite",
                     "vintages_table_mobilite", "raccordement_mobilite",
                     "pin_raccordement_national_enveloppe_mobilite",
                     "pin_raccordement_national_matrice_mobilite",
                     "pin_population_mobilite",
                     "verif_mobilite_e2e", "verif_mobilite_passage_cog",
                     "verif_mobilite_amenagements",
                     "verif_mobilite_raccordement") %in% noms))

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

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # Les 67 sources du registre : exactement une cible de téléchargement et
  # une cible de fichier par id (les ids à trait d'union y sont sanitizes —
  # `fichier_bornes_recharges`, jamais un symbole `-` illisible).
  ids_registre <- sources_registre()$id
  expect_length(ids_registre, 72L)
  expect_setequal(paste0("source_", suffixe_cible_source(ids_registre)),
                  grep("^source_", noms, value = TRUE))
  # hors les fichiers épinglés non-registre (geo-api EPCI, épingles blocs
  # SIRENE) et les cibles d'extraction (#1450 PR2 : une par source archive
  # déclarée, epci comprise)
  extraits_attendus <- paste0(
    "fichier_", suffixe_cible_source(names(membres_extraction())), "_extrait")
  fichiers_registre <- setdiff(grep("^fichier_", noms, value = TRUE),
                               c("fichier_epci_geo_api",
                                 "fichier_egss", "fichier_naf_a17",
                                 extraits_attendus))
  expect_setequal(paste0("fichier_", suffixe_cible_source(ids_registre)),
                  fichiers_registre)
  expect_true("fichier_bornes_recharges" %in% noms)
  expect_true("fichier_stationnement_velo" %in% noms)

  # Aucune ancienne famille par thème (slug courant OU historique démographie,
  # revue #1440 S1), aucun nom dupliqué.
  expect_false(any(grepl(
    "^sources_(demographie|population|habitat|economie|mobilite|milieux|programmes|classes_densite|classes_littoral|appartenances)$",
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
  # #1450 PR1 : le brut logement_stock ne dézipe plus lui-même — il reçoit
  # le chemin extrait de la cible unique `fichier_epci_extrait` (mot entier,
  # jamais le zip `fichier_epci` en dépendance directe).
  expect_true(grepl("(^|[^A-Za-z0-9_])fichier_epci_extrait([^A-Za-z0-9_]|$)",
                    commande("brut_logement_stock")),
              info = "brut_logement_stock ne dépend pas de fichier_epci_extrait")
  expect_false(grepl("(^|[^A-Za-z0-9_])fichier_epci([^A-Za-z0-9_]|$)",
                     commande("brut_logement_stock")),
               info = "brut_logement_stock dépend encore directement du zip fichier_epci")
  # #1450 PR2 : UNE cible d'extraction par source archive déclarée — chacune
  # dépend de `fichier_<id>` (mot entier), jamais de `source_<id>`, et tous
  # les bruts lisant une archive la reçoivent en argument de même nom.
  commande_nette <- function(nom) gsub("\\s+", "", commande(nom))
  for (id in names(membres_extraction())) {
    cible_extraction <- paste0("fichier_", suffixe_cible_source(id), "_extrait")
    expect_true(cible_extraction %in% noms,
                info = paste(cible_extraction, "absente du graphe"))
    expect_true(grepl(paste0("(^|[^A-Za-z0-9_])fichier_",
                             suffixe_cible_source(id),
                             "([^A-Za-z0-9_]|$)"),
                      commande(cible_extraction)),
                info = paste(cible_extraction, "ne dépend pas de son zip"))
  }
  for (entree in registre_agregats()) {
    if (is.null(entree$extractions_brut)) next
    cmd <- commande_nette(entree$brut)
    for (symbole in vapply(entree$extractions_brut, as.character,
                           character(1))) {
      expect_true(grepl(paste0(symbole, "=", symbole), cmd, fixed = TRUE),
                  info = paste(entree$brut, "ne reçoit pas", symbole,
                               "en argument"))
    }
  }
  # les bruts RP ne dépendent plus d'aucun zip archive en direct
  for (brut in c("brut_population", "brut_logement_stock",
                 "brut_voitures_menage",
                 "brut_effectifs_salaries", "brut_chomage",
                 "brut_artificialisation", "brut_population_bracket")) {
    for (id in names(membres_extraction())) {
      expect_false(grepl(paste0("(^|[^A-Za-z0-9_])fichier_",
                                suffixe_cible_source(id),
                                "([^A-Za-z0-9_]|$)"),
                         commande(brut)),
                   info = paste(brut, "dépend encore directement de",
                                "fichier_", id))
    }
  }
})

test_that("verrous mobilité par sujet : câblés sur leurs agrégats, plus de mobilite_e2e ni de sentinelle cache (#1363 PR3)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  noms <- manifeste$name
  commande <- function(nom) {
    gsub("\\+", "/", gsub("\\s+", "",
                            manifeste$command[manifeste$name == nom]))
  }
  # les dix verrous mobilité par sujet du registre sont câblés
  expect_true(all(c("verif_passage_cog", "verif_amenagements_cyclables",
                    "verif_raccordement", "verif_voitures_menage",
                    "verif_reseaux", "verif_surface_routiere",
                    "verif_offre_tc", "verif_offre_cyclable",
                    "verif_stationnement", "verif_ravitaillement") %in% noms))
  # les noms historiques sont absents du graphe
  expect_false(any(c("verif_mobilite_e2e", "verif_mobilite_passage_cog",
                     "verif_mobilite_amenagements",
                     "verif_mobilite_raccordement",
                     "pin_raccordement_national_enveloppe_mobilite",
                     "pin_raccordement_national_matrice_mobilite",
                     "pin_population_mobilite") %in% noms))
  # plus aucun argument cache= ni sentinelle "cache" (verifier_avec_attribution
  # garde son cache POSITIONNEL de digests d'attribution)
  for (verif in c("verif_passage_cog", "verif_amenagements_cyclables",
                  "verif_raccordement", "verif_voitures_menage",
                  "verif_reseaux", "verif_surface_routiere",
                  "verif_offre_tc", "verif_offre_cyclable",
                  "verif_stationnement", "verif_ravitaillement")) {
    cmd <- commande(verif)
    expect_false(grepl("cache=", cmd, fixed = TRUE), info = verif)
    expect_false(grepl('"cache"', cmd, fixed = TRUE), info = verif)
  }
  # chaque verrou par sujet lit SON agrégat PR1 comme `donnees`
  for (slug in c("voitures_menage", "reseaux", "surface_routiere",
                 "offre_tc", "offre_cyclable", "stationnement",
                 "ravitaillement", "raccordement")) {
    expect_true(grepl(paste0("donnees=agregats_", slug),
                      commande(paste0("verif_", slug)), fixed = TRUE),
                info = slug)
  }
})

test_that("verif_ravitaillement : amonts exacts (égalité d'ensemble) avec les formes publiées (#1480 delta)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])
  # revue #1480 delta item 3 : le verrou relit les deux formes publiées et la
  # référence des cibles, en plus de son agrégat et de ses deux bruts.
  attendus <- c("agregats_ravitaillement", "brut_bornes",
                "brut_stations_service", "forme_reference_territoires",
                "forme_bornes_ev_par_station_service",
                "forme_stations_service_1000")
  expect_setequal(intersect(dependances("verif_ravitaillement"), stems),
                  attendus)
  manifeste <- manifeste_graphe()
  cmd <- gsub("\\s+", "", manifeste$command[
    manifeste$name == "verif_ravitaillement"])
  expect_true(grepl(
    paste0("list(donnees=agregats_ravitaillement,brut_bornes=brut_bornes,",
           "brut_stations_service=brut_stations_service,",
           "reference=forme_reference_territoires,",
           "forme_bornes_ev_par_station_service=",
           "forme_bornes_ev_par_station_service,",
           "forme_stations_service_1000=forme_stations_service_1000)"),
    cmd, fixed = TRUE))
})

test_that("forme_reference_territoires : la commande du graphe s'exécute — adaptateur avant écrivain (#1358)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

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

test_that("logement/prix/dpe v2 (#1361 PR2, #1424 S7 P2) : les trois agrégats et les 7 forme_<id> câblés sur leurs entrées", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # Les trois intermédiaires (S7 P2 : l'ancien agregats_habitat scindé) + une
  # cible de fichier par ressource du registre de chaque agrégat.
  agregats_attendus <- list(
    logement_stock = list(brut = "brut_logement_stock",
                          vintages = "vintages_table_logement_stock"),
    prix_dvf = list(brut = "brut_prix_dvf",
                    vintages = "vintages_table_prix_dvf"),
    dpe = list(brut = "brut_dpe", vintages = "vintages_table_dpe"))
  expect_true(all(c(paste0("agregats_", names(agregats_attendus)),
                    unlist(lapply(agregats_attendus, `[[`, "brut"), use.names = FALSE),
                    unlist(lapply(agregats_attendus, `[[`, "vintages"), use.names = FALSE),
                    paste0("forme_", c(ids_ressources_registre("logement_stock"),
                                       ids_ressources_registre("dpe"),
                                       ids_ressources_registre("prix_dvf")))) %in% noms))
  # Garde de RETRAIT sur les noms HISTORIQUES du bundle habitat (S7 P2) :
  # épinglés tels quels, jamais renommés aux slugs courants.
  expect_false(any(c("agregats_habitat", "brut_habitat",
                     "vintages_table_habitat") %in% noms))
  expect_false("payload_habitat" %in% noms)

  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])

  for (slug in names(agregats_attendus)) {
    agregat <- paste0("agregats_", slug)
    brut <- agregats_attendus[[slug]]$brut
    vintages <- agregats_attendus[[slug]]$vintages
    expect_true(brut %in% dependances(agregat),
                info = paste(agregat, "ne dépend pas de", brut))
    expect_true("squelette_canonique" %in% dependances(agregat),
                info = paste(agregat, "ne dépend pas de squelette_canonique"))
    for (id in ids_ressources_registre(slug)) {
      cible <- paste0("forme_", id)
      for (dep in c(agregat, "forme_reference_territoires", vintages)) {
        expect_true(dep %in% dependances(cible),
                    info = paste(cible, "ne dépend pas de", dep))
      }
    }
  }
})
test_that("une forme ciblée ne tire que son agrégat, la référence et les sources de son producteur (sélection chirurgicale, #1424 S3)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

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
  # Entrées explicites (agregat/brut/vintages nommés, pas dérivés du slug) :
  # depuis #1424 S7 P3 les blocs SIRENE partagent brut_sirene et
  # vintages_table_sirene — la forme chomage ne tire que rp_chomage, la
  # forme éco que sirene + egss_epingle, la forme structure que sirene +
  # naf_a17_epingle, la forme effectifs que flores a38+a88 (a38 parsée dans
  # son brut, décision owner #1360).
  producteurs <- list(
    logement_stock = list(forme = "forme_mix_logements", agregat = "agregats_logement_stock", brut = "brut_logement_stock", vintages = "vintages_table_logement_stock", manifest = sources_pour(registre_agregats()[["logement_stock"]]$sources)$id,
                   relais = character(0), relais_construits = character(0)),
    prix_dvf = list(forme = "forme_prix_m2", agregat = "agregats_prix_dvf", brut = "brut_prix_dvf", vintages = "vintages_table_prix_dvf", manifest = sources_pour(registre_agregats()[["prix_dvf"]]$sources)$id,
                   relais = character(0), relais_construits = character(0)),
    dpe = list(forme = "forme_distribution_dpe", agregat = "agregats_dpe", brut = "brut_dpe", vintages = "vintages_table_dpe", manifest = sources_pour(registre_agregats()[["dpe"]]$sources)$id,
                   relais = character(0), relais_construits = character(0)),
    population = list(forme = "forme_population", agregat = "agregats_population", brut = "brut_population", vintages = "vintages_table_population",
                       manifest = sources_pour(registre_agregats()[["population"]]$sources)$id,
                       relais = character(0), relais_construits = character(0)),
    chomage = list(forme = "forme_chomage", agregat = "agregats_chomage",
                   brut = "brut_chomage", vintages = "vintages_table_chomage",
                   manifest = sources_pour(registre_agregats()[["chomage"]]$sources)$id,
                   relais = character(0), relais_construits = character(0)),
    eco_activites = list(forme = "forme_eco_activites",
                         agregat = "agregats_eco_activites",
                         brut = "brut_sirene",
                         vintages = "vintages_table_sirene",
                         manifest = sources_pour(registre_agregats()[["eco_activites"]]$sources)$id,
                         relais = c("fichier_egss"),
                         relais_construits = c("egss_epingle")),
    structure_etablissements = list(
      forme = "forme_structure_etablissements",
      agregat = "agregats_structure_etablissements",
      brut = "brut_sirene", vintages = "vintages_table_sirene",
      manifest = sources_pour(registre_agregats()[["structure_etablissements"]]$sources)$id,
      relais = c("fichier_naf_a17"),
      relais_construits = c("naf_a17_epingle")),
    effectifs_salaries = list(
      forme = "forme_effectifs_salaries",
      agregat = "agregats_effectifs_salaries",
      brut = "brut_effectifs_salaries",
      vintages = "vintages_table_effectifs_salaries",
      manifest = sources_pour(registre_agregats()[["effectifs_salaries"]]$sources)$id,
      relais = character(0), relais_construits = character(0)),
    # #1424 S7 P5 : les deux blocs ex-milieux. Le brut du bracket est un
    # relais TRACÉ des deux agrégats (pas un fichier_) : il tire
    # fichier_serie_historique, déjà dans le manifeste artificialisation —
    # pour enaf, la série entre par ce relais, d'où le manifest élargi.
    artificialisation = list(forme = "forme_artif_par_habitant", agregat = "agregats_artificialisation", brut = "brut_artificialisation", vintages = "vintages_table_artificialisation",
                   manifest = sources_pour(registre_agregats()[["artificialisation"]]$sources)$id, relais = character(0), relais_construits = character(0)),
    enaf = list(forme = "forme_conso_enaf_annuel", agregat = "agregats_enaf", brut = "brut_enaf", vintages = "vintages_table_enaf",
                   manifest = unique(c(sources_pour(registre_agregats()[["enaf"]]$sources)$id, "serie_historique")), relais = character(0), relais_construits = character(0))
  )
  # #1424 S7 P6 D4/D5 + #1450 PR1 : l'amont d'une forme vaut l'union des
  # sources PROJETÉES (vintages) et des sources LUES par le brut —
  # `sources_brut` effectif PLUS les sources atteintes via ses cibles
  # d'extraction (`extractions_brut` : epci via fichier_epci_extrait pour
  # les six lecteurs de la base) — lu jamais projeté inclus
  # (communes_limites/cog de l'artificialisation).
  for (slug_p6 in names(producteurs)) {
    e <- registre_agregats()[[slug_p6]]
    sb <- if (is.null(e$sources_brut)) e$sources else e$sources_brut
    if (!is.null(e$extractions_brut)) {
      sb <- union(sb, names(e$extractions_brut))
    }
    producteurs[[slug_p6]]$manifest <-
      unique(c(producteurs[[slug_p6]]$manifest, sb))
  }
  for (slug in names(producteurs)) {
    prod <- producteurs[[slug]]
    amont_forme <- amont(prod$forme)
    # son agrégat, son brut, ses vintages et la chaîne de référence entière.
    expect_true(all(c(prod$agregat, prod$brut, prod$vintages,
                      "forme_reference_territoires", "reference_canonique",
                      "base_epci", "squelette_canonique",
                      "fichier_epci_extrait", "fichier_epci_geo_api",
                      "classes_densite", "classes_littoral",
                      "appartenances_geographiques",
                      "zones_appartenances") %in% amont_forme),
                info = slug)
    if (length(prod$relais)) {
      expect_true(all(prod$relais %in% amont_forme), info = slug)
      expect_true(all(prod$relais_construits %in% amont_forme),
                  info = slug)
    }
    # EXACTEMENT ses sources : les source_<id>/fichier_<id> amont valent le
    # manifeste du producteur + le référentiel partagé (+ les fichiers
    # épinglés des relais SIRENE et les deux cibles fichier_ du
    # référentiel lui-même) — jamais la source exclusive d'un autre
    # producteur, jamais le brut/l'agrégat/les vintages d'un autre
    # producteur, jamais une forme d'un autre producteur.
    ids_attendus <- unique(c(prod$manifest, ids_partages))
    # fichier_epci est amont de TOUS les producteurs : via
    # fichier_epci_extrait (l'écrivain unique, S4) — directement pour les six
    # bruts qui lisent la base extraite (#1450 PR1), via base_epci ->
    # fichier_epci_extrait pour les autres blocs — l'extraction suit le zip
    # par contenu, une nouvelle édition invalide chaque forme.
    # #1450 PR2 : les cibles d'extraction des sources archives du manifeste
    # (et du référentiel partagé, via ids_attendus) sont dans la clôture —
    # les zips restent amont via ces cibles, jamais lus directement.
    extraits_attendus <- paste0(
      "fichier_",
      suffixe_cible_source(intersect(ids_attendus,
                                     names(membres_extraction()))),
      "_extrait")
    sources_attendues <- unique(c(
      paste0("source_", suffixe_cible_source(ids_attendus)),
      paste0("fichier_", suffixe_cible_source(ids_attendus)),
      "fichier_epci_geo_api", "fichier_epci_extrait", prod$relais,
      extraits_attendus))
    sources_amont <- grep("^(source_|fichier_)", amont_forme, value = TRUE)
    expect_identical(sort(sources_amont), sort(sources_attendues), info = slug)
    for (autre in setdiff(names(producteurs), slug)) {
      # Les noms partagés SIRENE (brut_sirene / vintages_table_sirene) sont
      # ceux des deux blocs SIRENE eux-mêmes : on ne les compte pas comme
      # une intrusion de l'autre bloc.
      noms_autre <- setdiff(c(producteurs[[autre]]$agregat,
                              producteurs[[autre]]$brut,
                              producteurs[[autre]]$vintages),
                            c(prod$agregat, prod$brut, prod$vintages))
      expect_false(any(noms_autre %in% amont_forme),
                   info = paste(slug, "ne doit pas tirer", autre))
    }
    formes_amont <- setdiff(grep("^forme_", amont_forme, value = TRUE),
                            c(prod$forme, "forme_reference_territoires"))
    expect_identical(length(formes_amont), 0L, info = slug)
  }
})

test_that("la clôture du run léger égale l'ancien run restreint (148 cibles, #1424 S6 + S7 P2 : +6 habitat, S7 P3 : +8 blocs économie, S7 P5 : inchangée, #1450 PR2 : +11 cibles d'extraction légères)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  # la clôture amont de la liste cron (cibles_cron(), graphe_cron.R) dans le
  # graphe COMPLET : c'est exactement l'ensemble que construisait l'ancien
  # run restreint aux trois producteurs légers — formes, verrous, sources,
  # bruts, agrégats, relais économie et chaîne du référentiel partagé, rien
  # de Mobilité, ex-Milieux (hors verif_serie_historique) ni Programmes.
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  amont <- function(cibles) {
    vus <- cibles
    file <- cibles
    while (length(file)) {
      suivants <- setdiff(unique(aretes$from[aretes$to %in% file]), vus)
      vus <- c(vus, suivants)
      file <- suivants
    }
    intersect(vus, stems)
  }
  cloture <- amont(cibles_cron())
  # 137 = 129 (S7 P2) + 8 net de la scission économie S7 P3 : +18 cibles
  # (4 agrégats, 3 bruts, 3 vintages, 4 verrous de bloc, 4 relais renommés)
  # − 10 retirées (bundle + verrous economie_* + relais renommés), toutes
  # dans la clôture légère puisque le cron build les quatre formes.
  # 148 = 137 + 11 cibles d'extraction du run léger (#1450 PR2 : série/
  # menages/age_detail/logements/flores_a38/flores_a88/rp_chomage + les
  # quatre appartenances du référentiel — epci_extrait était déjà comptée).
  expect_length(cloture, 148L)
  expect_true(all(cibles_cron() %in% cloture))
  # La scission programmes (#1424 S7 P4) ne touche pas le run léger :
  # clôture toujours 148, aucun des deux blocs ex-programmes n'y entre.
  # Idem ex-milieux (#1424 S7 P5) : seul verif_serie_historique (renommé)
  # y entre — aucun brut/agrégat/vintages des deux blocs, ni le bracket.
  expect_false(any(c("brut_milieux", "agregats_milieux",
                     "vintages_table_milieux",
                     "brut_enaf", "agregats_enaf", "vintages_table_enaf",
                     "brut_artificialisation", "agregats_artificialisation",
                     "vintages_table_artificialisation",
                     "brut_population_bracket", "brut_mobilite",
                     "vintages_table_mobilite", "raccordement_mobilite",
                     "brut_membres_programmes", "agregats_membres_programmes",
                     "vintages_table_membres_programmes",
                     "brut_subventions", "agregats_subventions",
                     "vintages_table_subventions",
                     "source_cog_passage", "fichier_cog_passage",
                     "source_consoenaf", "fichier_consoenaf",
                     "source_acv", "fichier_acv") %in% cloture))
  expect_false(any(grepl("^pin_", cloture)))
  expect_setequal(grep("^verif_", cloture, value = TRUE),
                  c("verif_serie_historique",
                    "verif_chomage", "verif_eco_activites",
                    "verif_effectifs_salaries",
                    "verif_structure_etablissements"))
  # les sources tirées sont exactement celles des trois agrégats légers et du
  # référentiel partagé (plus les fichiers épinglés des relais économie et du
  # référentiel lui-même).
  agregats <- registre_agregats()
  ids_legers <- unique(c(
    agregats$population$sources, agregats$logement_stock$sources,
    agregats$prix_dvf$sources, agregats$dpe$sources,
    agregats$eco_activites$sources,
    agregats$structure_etablissements$sources,
    agregats$effectifs_salaries$sources, agregats$chomage$sources,
    "epci", MANIFEST_CLASSES_DENSITE$id,
    MANIFEST_CLASSES_LITTORAL$id, MANIFEST_APPARTENANCES$id))
  sources_attendues <- unique(c(
    paste0("source_", suffixe_cible_source(ids_legers)),
    paste0("fichier_", suffixe_cible_source(ids_legers)),
    "fichier_epci_geo_api", "fichier_epci_extrait",
    "fichier_egss", "fichier_naf_a17",
    paste0("fichier_",
           suffixe_cible_source(intersect(ids_legers,
                                          names(membres_extraction()))),
           "_extrait")))
  expect_setequal(grep("^(source_|fichier_)", cloture, value = TRUE),
                  sources_attendues)
})

test_that("les commandes forme logement/prix/dpe du graphe s'exécutent — builder par symbole, écrivain unique (#1361 PR2, #1424 S7 P2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # (a) Structure : chaque agrégat appelle SON constructeur par symbole sur
  # SON brut ; chaque forme lit le jeu dans le fichier de référence, appelle
  # SON builder par symbole sur SON agrégat et SES vintages, puis l'écrivain
  # unique.
  agregats_attendus <- list(
    logement_stock = list(brut = "brut_logement_stock",
                          constructeur = "construire_agregats_logement_stock",
                          vintages = "vintages_table_logement_stock"),
    prix_dvf = list(brut = "brut_prix_dvf",
                    constructeur = "construire_agregats_prix_dvf",
                    vintages = "vintages_table_prix_dvf"),
    dpe = list(brut = "brut_dpe", constructeur = "construire_agregats_dpe",
               vintages = "vintages_table_dpe"))
  for (slug in names(agregats_attendus)) {
    entree <- agregats_attendus[[slug]]
    expect_true(grepl(
      paste0(entree$constructeur, "(", entree$brut,
             ",squelette=squelette_canonique)"),
      gsub("\\s+", "", commande(paste0("agregats_", slug))),
      fixed = TRUE), info = slug)
    for (id in ids_ressources_registre(slug)) {
      cmd <- gsub("\\s+", "", commande(paste0("forme_", id)))
      expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                        cmd, fixed = TRUE), info = id)
      expect_true(grepl(paste0("ressource_", id, "(agregats_", slug,
                               ",jeu,", entree$vintages, ")"),
                        cmd, fixed = TRUE), info = id)
      expect_true(grepl(
        "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
        cmd, fixed = TRUE), info = id)
    }
  }

  # (b) Fonctionnel : les commandes EXACTES du manifeste sont évaluées sur
  # le fixture logement (même patron que forme_reference_territoires
  # ci-dessus, #1394). Le fixture se charge depuis le répertoire des tests
  # et toutes les entrées sont résolues AVANT de changer de répertoire ;
  # l'évaluation tourne depuis un répertoire temporaire — jamais le cache.
  fx <- withr::with_dir(file.path(racine, "tests", "testthat"),
                        load_fixture_logement())
  squelette <- squelette_canonique_depuis_communes_test(
    fx$communes, fx$communes$logements)

  environnement <- new.env(parent = asNamespace("lusk"))
  environnement$brut_logement_stock <- fx$communes
  environnement$brut_prix_dvf <- fx$transactions
  environnement$brut_dpe <- fx$dpe
  environnement$squelette_canonique <- squelette
  agregats_stock <- eval(parse(text = commande("agregats_logement_stock"))[[1L]],
                         envir = environnement)
  expect_identical(agregats_stock, construire_agregats_logement_stock(
    fx$communes, squelette = squelette))
  agregats_prix <- eval(parse(text = commande("agregats_prix_dvf"))[[1L]],
                        envir = environnement)
  expect_identical(agregats_prix, construire_agregats_prix_dvf(
    fx$transactions, squelette = squelette))
  agregats_dpe <- eval(parse(text = commande("agregats_dpe"))[[1L]],
                       envir = environnement)
  expect_identical(agregats_dpe, construire_agregats_dpe(
    fx$dpe, squelette = squelette))

  # La référence mini vient du seam partagé (helper-reference-canonique.R).
  recu_ref <- reference_v2_minimale_test(
    agregats_stock, repertoire = tempfile("ref-logement-graphe-"))
  environnement$agregats_logement_stock <- agregats_stock
  environnement$agregats_prix_dvf <- agregats_prix
  environnement$agregats_dpe <- agregats_dpe
  environnement$forme_reference_territoires <- recu_ref$chemin
  environnement$vintages_table_logement_stock <- vintages_depuis_manifest(
    sources_pour(registre_agregats()[["logement_stock"]]$sources))
  environnement$vintages_table_prix_dvf <- vintages_depuis_manifest(
    sources_pour(registre_agregats()[["prix_dvf"]]$sources))
  environnement$vintages_table_dpe <- vintages_dpe()
  jeu <- lire_reference_v2_jeu(recu_ref$chemin)

  dossier_travail <- tempfile("graphe-logement-")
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
  fixture <- list(
    agregats_stock = agregats_stock, agregats_dpe = agregats_dpe,
    agregats_prix = agregats_prix,
    vintages_stock = environnement$vintages_table_logement_stock,
    vintages_dpe = environnement$vintages_table_dpe,
    vintages_prix = environnement$vintages_table_prix_dvf)
  for (id in c(ids_ressources_registre("logement_stock"),
               ids_ressources_registre("dpe"),
               ids_ressources_registre("prix_dvf"))) {
    invisible(capture.output(
      chemin <- eval(
        parse(text = commande(paste0("forme_", id)))[[1L]],
        envir = environnement)
    ))
    expect_length(chemin, 1L)
    expect_true(file.exists(chemin), info = id)

    res <- builders[[id]](agregats_pour_ressource(fixture, id), jeu,
                          vintages_pour_ressource(fixture, id))
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles,
                                 repertoire = tempfile("formes-directes-"))
    forme_graphe <- lire_forme_commune(chemin, jeu$ordre_cibles,
                                       jeu$types_cibles)
    expect_identical(forme_graphe, recu$forme, info = id)
    expect_identical(forme_graphe$descripteur$resource_id, id, info = id)
  }
})
test_that("population v2 (#1359 PR2) : agregats_population et les 7 forme_<id> câblés sur leurs entrées", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # L'intermédiaire partagé + une cible de fichier par ressource du registre
  # population (PR1) : le graphe complet les génère toutes. #1359 PR3 :
  # aucun target payload — garde de retrait sur le nom HISTORIQUE
  # `payload_demographie` (revue #1440 B1), plus le slug courant en prime ;
  # les formes v2 sont câblées.
  expect_true(all(c("agregats_population",
                    paste0("forme_", ids_ressources_registre("population"))) %in% noms))
  expect_false("payload_demographie" %in% noms)
  expect_false("payload_population" %in% noms)

  # Dépendances (même lecture que le bloc logement/prix/dpe ci-dessus).
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])

  expect_true("brut_population" %in% dependances("agregats_population"),
              info = "agregats_population ne dépend pas de brut_population")
  # S4 : le squelette canonique partagé est une entrée tracée de l'agrégat
  expect_true("squelette_canonique" %in% dependances("agregats_population"),
              info = "agregats_population ne dépend pas de squelette_canonique")
  for (id in ids_ressources_registre("population")) {
    cible <- paste0("forme_", id)
    for (dep in c("agregats_population", "forme_reference_territoires",
                  "vintages_table_population")) {
      expect_true(dep %in% dependances(cible),
                  info = paste(cible, "ne dépend pas de", dep))
    }
  }

  # Aucune collision de nom forme_<id> entre thèmes : les 7 ids population,
  # les 7 ids logement_stock/dpe/prix_dvf, les 4 ids des blocs (#1360 PR2,
  # scindés en #1424 S7 P3), les 3 ids ex-milieux (#1362 PR2, scindés en
  # #1424 S7 P5), les 4 ids
  # programmes (#1364 PR2), les 16 mobilité non-AEDAR (#1363 PR3) et
  # `reference_territoires` sont disjoints (41 ressources au total), et ce
  # sont EXACTEMENT les cibles forme_ du graphe complet.
  # Les deux blocs ex-milieux (#1424 S7 P5) : les 3 ids, sous deux slugs.
  ids_ex_milieux <- c(ids_ressources_registre("artificialisation"),
                      ids_ressources_registre("enaf"))
  ids_blocs <- c(ids_ressources_registre("effectifs_salaries"),
                 ids_ressources_registre("chomage"),
                 ids_ressources_registre("eco_activites"),
                 ids_ressources_registre("structure_etablissements"))
  expect_length(intersect(ids_ressources_registre("population"), c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf"))), 0L)
  expect_length(intersect(ids_ressources_registre("population"), ids_blocs), 0L)
  expect_length(intersect(c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf")), ids_blocs), 0L)
  expect_length(intersect(ids_ex_milieux, ids_ressources_registre("population")), 0L)
  expect_length(intersect(ids_ex_milieux, c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf"))), 0L)
  expect_length(intersect(ids_ex_milieux, ids_blocs), 0L)
  # Les deux blocs ex-programmes (#1424 S7 P4) : les 4 ids, sous deux slugs.
  ids_ex_programmes <- c(ids_ressources_registre("membres_programmes"),
                         ids_ressources_registre("subventions"))
  expect_length(intersect(ids_ex_programmes, ids_ressources_registre("population")), 0L)
  expect_length(intersect(ids_ex_programmes, c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf"))), 0L)
  expect_length(intersect(ids_ex_programmes, ids_blocs), 0L)
  expect_length(intersect(ids_ex_programmes, ids_ex_milieux), 0L)
  expect_false("reference_territoires" %in%
                 c(ids_ressources_registre("population"), c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf")),
                   ids_blocs, ids_ex_milieux,
                   ids_ex_programmes))
  ids_mobilite <- unlist(lapply(
    c("voitures_menage", "reseaux", "surface_routiere", "offre_tc",
      "offre_cyclable", "stationnement", "ravitaillement", "raccordement"),
    ids_ressources_registre), use.names = FALSE)
  expect_length(ids_mobilite, 16L)
  expect_length(intersect(ids_mobilite, c(ids_ressources_registre("population"), c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf")),
                                             ids_blocs, ids_ex_milieux,
                                             ids_ex_programmes)), 0L)
  ids_aedar <- ids_ressources_registre("aedar")
  expect_length(ids_aedar, 5L)
  expect_length(intersect(ids_aedar, c(ids_ressources_registre("population"), c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf")),
                                        ids_blocs, ids_ex_milieux, ids_ex_programmes,
                                        ids_mobilite)), 0L)
  expect_length(c(ids_ressources_registre("population"), c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf")),
                  ids_blocs, ids_ex_milieux,
                  ids_ex_programmes, ids_mobilite), 41L)
  expect_length(c(ids_ressources_registre("population"), c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf")),
                  ids_blocs, ids_ex_milieux,
                  ids_ex_programmes, ids_mobilite, ids_aedar), 46L)
  id_formes <- paste0("forme_", c(ids_ressources_registre("population"), c(ids_ressources_registre("logement_stock"), ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf")),
                                 ids_blocs, ids_ex_milieux,
                                 ids_ex_programmes, ids_mobilite, ids_aedar,
                                 "reference_territoires"))
  expect_identical(anyDuplicated(id_formes), 0L)
  expect_identical(anyDuplicated(noms), 0L)
  expect_setequal(grep("^forme_", noms, value = TRUE), id_formes)
})

test_that("les commandes forme population du graphe s'exécutent — builder par symbole, écrivain unique (#1359 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # (a) Structure : l'intermédiaire appelle construire_agregats_population PAR SYMBOLE
  # sur brut_population (sortie couche 1, aucun nouveau calcul) ; chaque
  # forme lit le jeu dans le fichier de référence, appelle SON builder par
  # symbole sur les trois entrées nommées, puis l'écrivain unique — la même
  # composition que la grappe logement/prix/dpe.
  expect_true(grepl(
    "construire_agregats_population(brut_population,squelette=squelette_canonique)",
    gsub("\\s+", "", commande("agregats_population")),
    fixed = TRUE))
  for (id in ids_ressources_registre("population")) {
    cmd <- gsub("\\s+", "", commande(paste0("forme_", id)))
    expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(paste0("ressource_", id,
                             "(agregats_population,jeu,vintages_table_population)"),
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(
      "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
      cmd, fixed = TRUE), info = id)
  }

  # (b) Fonctionnel : les commandes EXACTES du manifeste sont évaluées sur
  # le fixture population commité (même patron que le bloc logement/prix/dpe
  # ci-dessus) : l'évaluation tourne depuis un répertoire temporaire —
  # jamais le cache du dépôt.
  brut_population <- withr::with_dir(file.path(racine, "tests", "testthat"),
                                      load_fixture())

  environnement <- new.env(parent = asNamespace("lusk"))
  environnement$brut_population <- brut_population
  # S4 : le squelette canonique du fixture (épingle = population — le
  # squelette historique du thème)
  environnement$squelette_canonique <-
    squelette_canonique_depuis_communes_test(
      brut_population, brut_population$population)
  invisible(capture.output(
    agregats <- eval(parse(text = commande("agregats_population"))[[1L]],
                     envir = environnement)
  ))
  expect_identical(agregats, construire_agregats_population(
    brut_population, squelette = environnement$squelette_canonique))

  # La référence mini vient du seam partagé (helper-reference-canonique.R,
  # celui de `population_v2_fixture`) : aucun fixture de référence propre
  # à ce fichier.
  recu_ref <- reference_v2_minimale_test(
    agregats, repertoire = tempfile("ref-population-graphe-"))
  environnement$agregats_population <- agregats
  environnement$forme_reference_territoires <- recu_ref$chemin
  environnement$vintages_table_population <- vintages_depuis_manifest(sources_pour(registre_agregats()[["population"]]$sources))
  jeu <- lire_reference_v2_jeu(recu_ref$chemin)

  dossier_travail <- tempfile("graphe-population-")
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
  for (id in ids_ressources_registre("population")) {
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
                          environnement$vintages_table_population)
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles,
                                 repertoire = tempfile("formes-directes-"))
    forme_graphe <- lire_forme_commune(chemin, jeu$ordre_cibles,
                                       jeu$types_cibles)
    expect_identical(forme_graphe, recu$forme, info = id)
    expect_identical(forme_graphe$descripteur$resource_id, id, info = id)
  }
})

test_that("blocs SIRENE/Flores/RP v2 (#1360 PR2, scindés #1424 S7 P3) : les 4 agrégats et forme_<id> câblés sur leurs entrées tracées", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # Les intermédiaires couche 1b par bloc + une cible de fichier par
  # ressource (les ids ne changent pas). Aucun target payload_economie
  # (historique, #1360 PR3).
  expect_true(all(c("agregats_eco_activites",
                    "agregats_structure_etablissements",
                    "agregats_effectifs_salaries", "agregats_chomage",
                    "base_epci", "squelette_canonique",
                    "brut_sirene", "brut_effectifs_salaries", "brut_chomage",
                    "vintages_table_sirene",
                    "vintages_table_effectifs_salaries",
                    "vintages_table_chomage",
                    "fichier_egss", "egss_epingle",
                    "fichier_naf_a17", "naf_a17_epingle",
                    paste0("forme_", c("effectifs_salaries", "chomage",
                                       "eco_activites",
                                       "structure_etablissements"))) %in% noms))
  # Garde de RETRAIT sur les noms HISTORIQUES du bundle (S7 P3) : épinglés
  # tels quels, jamais renommés aux noms courants.
  expect_false(any(c("agregats_economie", "brut_economie",
                     "vintages_table_economie", "payload_economie",
                     "verif_economie_chomage", "verif_economie_eco_activites",
                     "verif_economie_e2e", "fichier_egss_economie",
                     "artefact_egss_economie", "fichier_naf_a17_economie",
                     "correspondance_naf_a17_economie") %in% noms))
  # Les verrous par sujet sont câblés ; ceux de la chaîne LQ/rangs/dortoir
  # (supprimée, Q-E4/Q-E5) restent retirés avec elle (noms historiques).
  expect_true(all(c("verif_chomage", "verif_eco_activites",
                    "verif_effectifs_salaries",
                    "verif_structure_etablissements") %in% noms))
  expect_false(any(c("verif_economie_dortoir", "verif_economie_lq",
                     "verif_economie_lq_flores",
                     "verif_economie_rangs") %in% noms))
  # Le brut et les vintages SIRENE partagés n'existent qu'en un exemplaire.
  expect_identical(length(which(noms == "brut_sirene")), 1L)
  expect_identical(length(which(noms == "vintages_table_sirene")), 1L)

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
  expect_true("fichier_egss" %in% dependances("egss_epingle"))
  expect_true("fichier_naf_a17" %in% dependances("naf_a17_epingle"))
  # L'entrée supplémentaire générique (Q-E6) : chaque symbole nommé est une
  # dépendance de SON agrégat, à côté de SON brut — et d'aucun autre bloc.
  deps_par_agregat <- list(
    agregats_eco_activites = c("brut_sirene", "base_epci",
                               "squelette_canonique", "egss_epingle"),
    agregats_structure_etablissements = c("brut_sirene", "base_epci",
                                          "squelette_canonique",
                                          "naf_a17_epingle"),
    agregats_effectifs_salaries = c("brut_effectifs_salaries", "base_epci",
                                    "squelette_canonique"),
    agregats_chomage = c("brut_chomage", "base_epci",
                         "squelette_canonique"))
  for (agregat in names(deps_par_agregat)) {
    for (dep in deps_par_agregat[[agregat]]) {
      expect_true(dep %in% dependances(agregat),
                  info = paste(agregat, "ne dépend pas de", dep))
    }
  }
  # Chaque forme ne dépend que de SON agrégat et de SES vintages.
  forme_par_ressource <- list(
    effectifs_salaries = c("agregats_effectifs_salaries",
                           "vintages_table_effectifs_salaries"),
    chomage = c("agregats_chomage", "vintages_table_chomage"),
    eco_activites = c("agregats_eco_activites", "vintages_table_sirene"),
    structure_etablissements = c("agregats_structure_etablissements",
                                 "vintages_table_sirene"))
  for (id in names(forme_par_ressource)) {
    cible <- paste0("forme_", id)
    for (dep in c(forme_par_ressource[[id]],
                  "forme_reference_territoires")) {
      expect_true(dep %in% dependances(cible),
                  info = paste(cible, "ne dépend pas de", dep))
    }
  }
})

test_that("grappe_formes : les commandes logement_stock/prix_dvf/dpe/population/blocs portent leurs entrées tracées nommées, octet pour octet (#1360 PR2 Q-E6, #1424 S4, S7 P2/P3)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # Les commandes EXACTES du manifeste (cette indentation) : le brut,
  # puis chaque entrée tracée comme symbole nu (la dépendance), puis
  # l'agrégateur par symbole avec ses entrées en arguments NOMMÉS.
  # Issue #1424 S4 : le squelette canonique partagé est l'entrée de
  # logement_stock/prix_dvf/dpe/population (et d'économie/milieux) — plus aucune commande
  # d'agrégat à squelette sans lui.
  expect_identical(commande("agregats_logement_stock"),
                   paste0("{\n     brut_logement_stock\n",
                          "     squelette_canonique\n",
                          "     construire_agregats_logement_stock(brut_logement_stock, ",
                          "squelette = squelette_canonique)\n }"))
  expect_identical(commande("agregats_prix_dvf"),
                   paste0("{\n     brut_prix_dvf\n",
                          "     squelette_canonique\n",
                          "     construire_agregats_prix_dvf(brut_prix_dvf, ",
                          "squelette = squelette_canonique)\n }"))
  expect_identical(commande("agregats_dpe"),
                   paste0("{\n     brut_dpe\n",
                          "     squelette_canonique\n",
                          "     construire_agregats_dpe(brut_dpe, ",
                          "squelette = squelette_canonique)\n }"))
  expect_identical(commande("agregats_population"),
                   paste0("{\n     brut_population\n",
                          "     squelette_canonique\n",
                          "     construire_agregats_population(brut_population, ",
                          "squelette = squelette_canonique)\n }"))
  # Blocs SIRENE/Flores/RP (#1424 S7 P3) : base partagée + squelette
  # canonique + l'entrée tracée propre au bloc (Q-E6 pour éco/structure),
  # épinglées octet pour octet (retour de ligne du déparse compris).
  expect_identical(commande("agregats_eco_activites"),
                   paste0("{\n     brut_sirene\n     base_epci\n",
                          "     squelette_canonique\n",
                          "     egss_epingle\n",
                          "     construire_agregats_eco_activites(brut_sirene, ",
                          "base_epci = base_epci, \n",
                          "         squelette = squelette_canonique, ",
                          "artefact = egss_epingle)\n }"))
  expect_identical(commande("agregats_structure_etablissements"),
                   paste0("{\n     brut_sirene\n     base_epci\n",
                          "     squelette_canonique\n",
                          "     naf_a17_epingle\n",
                          "     construire_agregats_structure_etablissements(brut_sirene, \n",
                          "         base_epci = base_epci, squelette = squelette_canonique, \n",
                          "         correspondance = naf_a17_epingle)\n }"))
  expect_identical(commande("agregats_effectifs_salaries"),
                   paste0("{\n     brut_effectifs_salaries\n     base_epci\n",
                          "     squelette_canonique\n",
                          "     construire_agregats_effectifs_salaries(brut_effectifs_salaries, \n",
                          "         base_epci = base_epci, squelette = squelette_canonique)\n }"))
  expect_identical(commande("agregats_chomage"),
                   paste0("{\n     brut_chomage\n     base_epci\n",
                          "     squelette_canonique\n",
                          "     construire_agregats_chomage(brut_chomage, ",
                          "base_epci = base_epci, \n",
                          "         squelette = squelette_canonique)\n }"))
  # Les formes logement_stock/prix_dvf/dpe/population/blocs gardent leur composition exacte
  # (espaces retirés : aucune dépendance ni appel ne bouge).
  for (slug in c("logement_stock", "dpe", "prix_dvf")) {
    for (id in ids_ressources_registre(slug)) {
      expect_true(grepl(
        paste0("ressource_", id,
               "(agregats_", slug, ",jeu,vintages_table_", slug, ")"),
        gsub("\\s+", "", commande(paste0("forme_", id))), fixed = TRUE),
        info = id)
    }
  }
  for (id in ids_ressources_registre("population")) {
    expect_true(grepl(
      paste0("ressource_", id,
             "(agregats_population,jeu,vintages_table_population)"),
      gsub("\\s+", "", commande(paste0("forme_", id))), fixed = TRUE),
      info = id)
  }
  forme_par_ressource <- list(
    effectifs_salaries = c("agregats_effectifs_salaries",
                           "vintages_table_effectifs_salaries"),
    chomage = c("agregats_chomage", "vintages_table_chomage"),
    eco_activites = c("agregats_eco_activites", "vintages_table_sirene"),
    structure_etablissements = c("agregats_structure_etablissements",
                                 "vintages_table_sirene"))
  for (id in names(forme_par_ressource)) {
    expect_true(grepl(
      paste0("ressource_", id, "(", forme_par_ressource[[id]][[1L]],
             ",jeu,", forme_par_ressource[[id]][[2L]], ")"),
      gsub("\\s+", "", commande(paste0("forme_", id))), fixed = TRUE),
      info = id)
  }
})

test_that("grappe_formes : les entrées supplémentaires sont des symboles nommés, refusés sinon (#1360 PR2, Q-E6 ; registre #1424 S3)", {
  env <- charger_pieces_graphe("grappe_formes")
  env$tar_target_raw <- targets::tar_target_raw

  entree_eco <- registre_agregats()[["eco_activites"]]
  ressources_eco <- Filter(
    function(r) identical(r$agregat, entree_eco$nom),
    registre_ressources())

  # Symboles nommés valides : aucun refus (la commande générée est prouvée
  # sur le graphe réel dans le bloc fonctionnel ci-dessous).
  expect_silent(env$grappe_formes(entree_eco, ressources_eco))

  # Sans nom, en double, ou non-symbole (une expression ou une chaîne
  # échapperaient au suivi de dépendances de targets) : refus bruyant
  # nommant le paramètre — jamais une entrée silencieusement ignorée.
  fautive <- entree_eco
  fautive$entrees <- list(as.name("base_epci"))
  expect_error(env$grappe_formes(fautive, ressources_eco),
               "entrees_agregateur")
  fautive$entrees <- list(base_epci = as.name("a"),
                          base_epci = as.name("b"))
  expect_error(env$grappe_formes(fautive, ressources_eco),
               "entrees_agregateur")
  fautive$entrees <- list(base_epci = quote(lire_epci(fichier_epci_extrait)))
  expect_error(env$grappe_formes(fautive, ressources_eco),
               "entrees_agregateur")
  fautive$entrees <- list(base_epci = "base_epci")
  expect_error(env$grappe_formes(fautive, ressources_eco),
               "entrees_agregateur")

  # Une ressource déclarée sur un autre agrégat (ou les vintages d'un
  # autre producteur) est refusée : jamais une forme câblée sur le
  # mauvais intermédiaire.
  ressources_dpe <- Filter(
    function(r) identical(r$agregat, "agregats_dpe"),
    registre_ressources())
  expect_error(env$grappe_formes(entree_eco, ressources_dpe),
               "grappe_formes")
})

test_that("les commandes forme des blocs du graphe s'exécutent — entrées tracées par symbole, écrivain unique (#1360 PR2, #1424 S7 P3)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]
  propre <- function(nom) gsub("\\s+", "", commande(nom))

  # (a) Structure : chaque agrégateur est appelé PAR SYMBOLE sur SON brut
  # et sur ses entrées SUPPLÉMENTAIRES NOMMÉES (Q-E6) — la base EPCI est
  # lue par lire_epci dans SA cible valeur, les artefacts épinglés sont
  # construits depuis LEUR fichier inst/extdata tracé par contenu ;
  # chaque forme garde la composition logement_stock/prix_dvf/dpe/population.
  # S4 : la base est la cible partagée unique, lue dans SA commande.
  expect_true(grepl("lire_epci(fichier_epci_extrait)",
                    propre("base_epci"), fixed = TRUE))
  # Garde historique : l'ex-relais par producteur ne réapparaît pas.
  expect_false("base_epci_economie" %in% manifeste$name)
  expect_true(grepl('system.file("extdata",EGSS_ARTEFACT_FICHIER,package="lusk")',
                    propre("fichier_egss"), fixed = TRUE))
  expect_true(grepl("artefact_egss(fichier_egss)",
                    propre("egss_epingle"), fixed = TRUE))
  expect_true(grepl('system.file("extdata",NAF_A17_ARTEFACT_FICHIER,package="lusk")',
                    propre("fichier_naf_a17"), fixed = TRUE))
  expect_true(grepl("artefact_naf_a17(fichier_naf_a17)",
                    propre("naf_a17_epingle"), fixed = TRUE))
  expect_true(grepl(
    "construire_agregats_eco_activites(brut_sirene,base_epci=base_epci,squelette=squelette_canonique,artefact=egss_epingle)",
    propre("agregats_eco_activites"), fixed = TRUE))
  expect_true(grepl(
    "construire_agregats_structure_etablissements(brut_sirene,base_epci=base_epci,squelette=squelette_canonique,correspondance=naf_a17_epingle)",
    propre("agregats_structure_etablissements"), fixed = TRUE))
  expect_true(grepl(
    "construire_agregats_effectifs_salaries(brut_effectifs_salaries,base_epci=base_epci,squelette=squelette_canonique)",
    propre("agregats_effectifs_salaries"), fixed = TRUE))
  expect_true(grepl(
    "construire_agregats_chomage(brut_chomage,base_epci=base_epci,squelette=squelette_canonique)",
    propre("agregats_chomage"), fixed = TRUE))
  # Les bruts sont appelés par symbole SUR LEUR builder de source.
  expect_true(grepl("construire_sirene_normalise(cache=",
                    propre("brut_sirene"), fixed = TRUE))
  # #1450 PR2 : les bruts reçoivent AUSSI leurs archives extraites en
  # arguments nommés de même nom (flores a38/a88, chômage rp) après l'EPCI.
  expect_true(grepl(paste0(
    "construire_brut_flores\\(cache=[^,]+,fichier_epci_extrait=fichier_epci_extrait,",
    "fichier_flores_a38_extrait=fichier_flores_a38_extrait,",
    "fichier_flores_a88_extrait=fichier_flores_a88_extrait\\)"),
    propre("brut_effectifs_salaries")))
  expect_true(grepl(paste0(
    "construire_brut_rp_chomage\\(cache=[^,]+,fichier_epci_extrait=fichier_epci_extrait,",
    "fichier_rp_chomage_extrait=fichier_rp_chomage_extrait\\)"),
    propre("brut_chomage")))
  forme_par_ressource <- list(
    effectifs_salaries = c("agregats_effectifs_salaries",
                           "vintages_table_effectifs_salaries"),
    chomage = c("agregats_chomage", "vintages_table_chomage"),
    eco_activites = c("agregats_eco_activites", "vintages_table_sirene"),
    structure_etablissements = c("agregats_structure_etablissements",
                                 "vintages_table_sirene"))
  for (id in names(forme_par_ressource)) {
    cmd <- propre(paste0("forme_", id))
    expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(paste0("ressource_", id, "(",
                             forme_par_ressource[[id]][[1L]], ",jeu,",
                             forme_par_ressource[[id]][[2L]], ")"),
                      cmd, fixed = TRUE), info = id)
    expect_true(grepl(
      "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
      cmd, fixed = TRUE), info = id)
  }

  # (b) Fonctionnel : les commandes EXACTES du manifeste sont évaluées
  # sur le fixture couche 1 partagé (helper-fixture-agregats.R — celui
  # des tests PR1 et du tier-2) : l'évaluation tourne depuis un
  # répertoire temporaire — jamais le cache du dépôt.
  donnees <- donnees_agregats_fixture()
  environnement <- new.env(parent = asNamespace("lusk"))
  environnement$brut_sirene <- donnees$sirene_snapshot
  environnement$brut_effectifs_salaries <- list(
    flores_a88 = donnees$flores_a88)
  environnement$brut_chomage <- donnees$rp_chomage
  environnement$base_epci <- base_epci_fixture
  # S4 : le squelette canonique du fixture (base miniature du test)
  environnement$squelette_canonique <- squelette_agregats_fixture()
  environnement$egss_epingle <- artefact_egss()
  environnement$naf_a17_epingle <- artefact_naf_a17()
  evalue <- function(nom) {
    invisible(capture.output(
      valeur <- eval(parse(text = commande(nom))[[1L]],
                     envir = environnement)))
    valeur
  }
  # Chaque commande agregats_* évaluée égale l'appel direct de SON builder
  # sur SON brut du fixture (le slug du bloc EST l'id de sa ressource).
  agregats_par_bloc <- list(
    eco_activites = evalue("agregats_eco_activites"),
    structure_etablissements = evalue("agregats_structure_etablissements"),
    effectifs_salaries = evalue("agregats_effectifs_salaries"),
    chomage = evalue("agregats_chomage"))
  expect_identical(
    agregats_par_bloc$eco_activites,
    construire_agregats_eco_activites(
      donnees$sirene_snapshot, base_epci_fixture, artefact_egss(),
      squelette = environnement$squelette_canonique))
  expect_identical(
    agregats_par_bloc$structure_etablissements,
    construire_agregats_structure_etablissements(
      donnees$sirene_snapshot, base_epci_fixture, artefact_naf_a17(),
      squelette = environnement$squelette_canonique))
  expect_identical(
    agregats_par_bloc$effectifs_salaries,
    construire_agregats_effectifs_salaries(
      environnement$brut_effectifs_salaries, base_epci_fixture,
      squelette = environnement$squelette_canonique))
  expect_identical(
    agregats_par_bloc$chomage,
    construire_agregats_chomage(
      donnees$rp_chomage, base_epci_fixture,
      squelette = environnement$squelette_canonique))

  # Les commandes des épingles sont évaluées telles quelles : le fichier
  # tracé résout vers le CSV inst/extdata réel, et l'artefact construit
  # depuis CE chemin est identique à l'artefact par défaut.
  environnement$fichier_egss <- evalue("fichier_egss")
  expect_true(file.exists(environnement$fichier_egss))
  expect_identical(evalue("egss_epingle"), artefact_egss())
  environnement$fichier_naf_a17 <- evalue("fichier_naf_a17")
  expect_true(file.exists(environnement$fichier_naf_a17))
  expect_identical(evalue("naf_a17_epingle"), artefact_naf_a17())

  # La référence mini vient du seam partagé : les agregats des blocs ne
  # portent pas `nom` (PR1 les a restreints aux comptes), le squelette
  # CANONIQUE du fixture (celui passé aux agrégateurs, S4) porte l'identité
  # — aucun fixture de référence propre à ce fichier.
  territoires_ref <- environnement$squelette_canonique
  for (id in names(agregats_par_bloc)) {
    expect_identical(sort(as.character(territoires_ref$code)),
                     sort(as.character(agregats_par_bloc[[id]]$code)),
                     info = id)
  }
  recu_ref <- reference_v2_minimale_test(
    territoires_ref, repertoire = tempfile("ref-blocs-graphe-"))
  environnement$forme_reference_territoires <- recu_ref$chemin
  jeu <- lire_reference_v2_jeu(recu_ref$chemin)

  dossier_travail <- tempfile("graphe-blocs-")
  dir.create(dossier_travail, recursive = TRUE)
  withr::local_dir(dossier_travail)

  builders <- list(
    effectifs_salaries = ressource_effectifs_salaries,
    chomage = ressource_chomage,
    eco_activites = ressource_eco_activites,
    structure_etablissements = ressource_structure_etablissements
  )
  for (id in names(builders)) {
    # Le slug du bloc EST l'id de sa ressource (un agrégat par ressource).
    environnement[[forme_par_ressource[[id]][[1L]]]] <-
      agregats_par_bloc[[id]]
    environnement[[forme_par_ressource[[id]][[2L]]]] <-
      vintages_depuis_manifest(sources_pour(
        registre_agregats()[[id]]$sources), cache = "data/raw")
    invisible(capture.output(
      chemin <- eval(
        parse(text = commande(paste0("forme_", id)))[[1L]],
        envir = environnement)
    ))
    expect_length(chemin, 1L)
    expect_true(file.exists(chemin), info = id)

    res <- builders[[id]](agregats_par_bloc[[id]], jeu,
                          environnement[[forme_par_ressource[[id]][[2L]]]])
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles,
                                 repertoire = tempfile("formes-directes-"))
    forme_graphe <- lire_forme_commune(chemin, jeu$ordre_cibles,
                                       jeu$types_cibles)
    expect_identical(forme_graphe, recu$forme, info = id)
    expect_identical(forme_graphe$descripteur$resource_id, id, info = id)
  }
})

test_that("ex-milieux v2 (#1362 PR2, scindé #1424 S7 P5) : agregats_enaf/artificialisation et les 3 forme_<id> câblés sur leurs entrées", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  noms <- manifeste$name

  # Les deux intermédiaires couche 1b + leurs bruts/vintages + le brut du
  # bracket partagé (UNE cible) + une cible de fichier par ressource des
  # deux registres ex-milieux (PR1). #1362 PR3 : aucun target payload.
  expect_true(all(c("agregats_enaf", "agregats_artificialisation",
                    "brut_enaf", "brut_artificialisation",
                    "brut_population_bracket",
                    "vintages_table_enaf", "vintages_table_artificialisation",
                    paste0("forme_", c(ids_ressources_registre("artificialisation"),
                                       ids_ressources_registre("enaf")))) %in% noms))
  expect_identical(sum(noms == "brut_population_bracket"), 1L)
  # Garde de RETRAIT sur les noms HISTORIQUES du bundle milieux (S7 P5) :
  # épinglés tels quels, jamais renommés aux slugs courants.
  expect_false(any(c("agregats_milieux", "brut_milieux",
                     "vintages_table_milieux") %in% noms))
  expect_false("payload_milieux" %in% noms)

  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])

  # Chaque agrégateur couche 1b reçoit SON brut, le bracket partagé tracé
  # et le squelette canonique (S4) : TOUTES les lectures de cache
  # (archives OCS-GE et patchs M2, géométrie, base EPCI, série historique)
  # vivent en amont, dans les bruts ; la commande exacte ci-dessous (bloc
  # fonctionnel) épingle ses entrées tracées nommées — aucune lecture de
  # chemin cachée dans les agrégateurs ne peut échapper au graphe.
  for (paire in list(
    list(agregat = "agregats_enaf", brut = "brut_enaf",
         vintages = "vintages_table_enaf", slug = "enaf"),
    list(agregat = "agregats_artificialisation",
         brut = "brut_artificialisation",
         vintages = "vintages_table_artificialisation",
         slug = "artificialisation"))) {
    expect_true(paire$brut %in% dependances(paire$agregat),
                info = paste(paire$agregat, "ne dépend pas de", paire$brut))
    expect_true("brut_population_bracket" %in% dependances(paire$agregat),
                info = paste(paire$agregat, "ne dépend pas du bracket"))
    expect_true("squelette_canonique" %in% dependances(paire$agregat),
                info = paste(paire$agregat,
                             "ne dépend pas de squelette_canonique"))
    for (id in ids_ressources_registre(paire$slug)) {
      cible <- paste0("forme_", id)
      for (dep in c(paire$agregat, "forme_reference_territoires",
                    paire$vintages)) {
        expect_true(dep %in% dependances(cible),
                    info = paste(cible, "ne dépend pas de", dep))
      }
    }
  }
  # Le brut du bracket ne suit que la série historique EXTRAITE (#1450 PR2 :
  # la cible d'extraction, jamais le zip en direct).
  deps_bracket <- dependances("brut_population_bracket")
  expect_identical(sort(grep("^fichier_", deps_bracket, value = TRUE)),
                   "fichier_serie_historique_extrait")
})

test_that("les commandes forme ex-milieux du graphe s'exécutent — builder par symbole, écrivain unique (#1362 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  commande <- function(nom) manifeste$command[manifeste$name == nom]

  # (a) Structure : chaque intermédiaire appelle SON agrégateur PAR SYMBOLE
  # sur son brut, le bracket partagé tracé et le squelette canonique (S4) —
  # les commandes EXACTES : les lectures OCS-GE/EPCI/géométrie/série
  # restent tracées en amont par les bruts. Chaque forme lit le jeu dans
  # le fichier de référence, appelle SON builder par symbole sur les
  # trois entrées nommées, puis l'écrivain unique.
  expect_identical(commande("agregats_enaf"),
                   paste0("{\n     brut_enaf\n",
                          "     brut_population_bracket\n",
                          "     squelette_canonique\n",
                          "     construire_agregats_enaf(brut_enaf, ",
                          "bracket = brut_population_bracket, \n",
                          "         squelette = squelette_canonique)\n }"))
  expect_identical(commande("agregats_artificialisation"),
                   paste0("{\n     brut_artificialisation\n",
                          "     brut_population_bracket\n",
                          "     squelette_canonique\n",
                          "     construire_agregats_artificialisation(brut_artificialisation, \n",
                          "         bracket = brut_population_bracket, ",
                          "squelette = squelette_canonique)\n }"))
  paires <- list(
    list(agregat = "agregats_enaf", vintages = "vintages_table_enaf",
         slug = "enaf"),
    list(agregat = "agregats_artificialisation",
         vintages = "vintages_table_artificialisation",
         slug = "artificialisation"))
  for (paire in paires) {
    for (id in ids_ressources_registre(paire$slug)) {
      cmd <- gsub("\\s+", "", commande(paste0("forme_", id)))
      expect_true(grepl("lire_reference_v2_jeu(forme_reference_territoires)",
                        cmd, fixed = TRUE), info = id)
      expect_true(grepl(paste0("ressource_", id, "(", paire$agregat,
                               ",jeu,", paire$vintages, ")"),
                        cmd, fixed = TRUE), info = id)
      expect_true(grepl(
        "ecrire_forme_commune(r$cellules,r$descripteur,jeu$ordre_cibles,jeu$types_cibles)$chemin",
        cmd, fixed = TRUE), info = id)
    }
  }

  # (b) Fonctionnel : les commandes EXACTES du manifeste sont évaluées sur
  # le fixture territorial OCS-GE commité (helper-enaf-artificialisation.R
  # — les VRAIS builders bout-en-bout, ceux des tests PR1) : toutes les
  # entrées sont résolues AVANT de changer de répertoire (les chemins du
  # fixture sont relatifs au répertoire des tests) ; l'écrivain par défaut
  # du graphe écrit sous data/formes_communes (relatif) : l'évaluation
  # tourne depuis un répertoire temporaire — jamais le cache du dépôt.
  bruts_fixture <- withr::with_dir(
    file.path(racine, "tests", "testthat"), {
      cache <- cache_enaf_artificialisation()
      local_mocked_bindings(
        lire_epci = function(chemin) base_epci_enaf_artificialisation,
        .package = "lusk")
      list(
        brut_enaf = construire_brut_consoenaf(
          cache = cache, sortie = tempfile(fileext = ".rds")),
        brut_artificialisation = construire_brut_etats_ocsge(
          cache = cache, sortie = tempfile(fileext = ".rds"),
          fichier_communes_limites =
            file.path(cache, "communes_limites.geojson"),
          manifest_ocsge = manifest_ocsge_attendu()),
        bracket = construire_brut_population_bracket(
          cache = cache, sortie = tempfile(fileext = ".rds")))
    })

  environnement <- new.env(parent = asNamespace("lusk"))
  environnement$brut_enaf <- bruts_fixture$brut_enaf
  environnement$brut_artificialisation <- bruts_fixture$brut_artificialisation
  environnement$brut_population_bracket <- bruts_fixture$bracket
  # S4 : le squelette canonique du fixture (épingle = conso coalescée —
  # le squelette historique du thème)
  environnement$squelette_canonique <-
    squelette_canonique_depuis_communes_test(
      bruts_fixture$brut_enaf,
      dplyr::coalesce(bruts_fixture$brut_enaf$naf11art25, 0))
  invisible(capture.output(
    agregats_enaf <- eval(parse(text = commande("agregats_enaf"))[[1L]],
                          envir = environnement)
  ))
  expect_identical(agregats_enaf, construire_agregats_enaf(
    bruts_fixture$brut_enaf, bruts_fixture$bracket,
    squelette = environnement$squelette_canonique))
  invisible(capture.output(
    agregats_artif <- eval(
      parse(text = commande("agregats_artificialisation"))[[1L]],
      envir = environnement)
  ))
  expect_identical(agregats_artif, construire_agregats_artificialisation(
    bruts_fixture$brut_artificialisation, bruts_fixture$bracket,
    squelette = environnement$squelette_canonique))

  # La référence mini vient du seam partagé (helper-reference-canonique.R,
  # celui de `enaf_artif_v2_fixture` en PR1) : aucun fixture de référence
  # propre à ce fichier.
  recu_ref <- reference_v2_minimale_test(
    agregats_artif, repertoire = tempfile("ref-ex-milieux-graphe-"))
  environnement$agregats_enaf <- agregats_enaf
  environnement$agregats_artificialisation <- agregats_artif
  environnement$forme_reference_territoires <- recu_ref$chemin
  environnement$vintages_table_enaf <- vintages_depuis_manifest(
    sources_pour(registre_agregats()[["enaf"]]$sources))
  environnement$vintages_table_artificialisation <- vintages_depuis_manifest(
    sources_pour(registre_agregats()[["artificialisation"]]$sources))
  jeu <- lire_reference_v2_jeu(recu_ref$chemin)

  dossier_travail <- tempfile("graphe-ex-milieux-")
  dir.create(dossier_travail, recursive = TRUE)
  withr::local_dir(dossier_travail)

  builders <- list(
    artif_par_habitant = ressource_artif_par_habitant,
    conso_enaf_annuel = ressource_conso_enaf_annuel,
    part_surface_consoenaf = ressource_part_surface_consoenaf
  )
  agregats_par_ressource <- list(
    artif_par_habitant = agregats_artif,
    conso_enaf_annuel = agregats_enaf,
    part_surface_consoenaf = agregats_enaf)
  vintages_par_ressource <- list(
    artif_par_habitant = environnement$vintages_table_artificialisation,
    conso_enaf_annuel = environnement$vintages_table_enaf,
    part_surface_consoenaf = environnement$vintages_table_enaf)
  for (id in c(ids_ressources_registre("artificialisation"),
               ids_ressources_registre("enaf"))) {
    invisible(capture.output(
      chemin <- eval(
        parse(text = commande(paste0("forme_", id)))[[1L]],
        envir = environnement)
    ))
    expect_length(chemin, 1L)
    expect_true(file.exists(chemin), info = id)

    # La forme produite par la commande du graphe est IDENTIQUE à celle de
    # la composition directe builder + écrivain unique (mêmes entrées).
    res <- builders[[id]](agregats_par_ressource[[id]], jeu,
                          vintages_par_ressource[[id]])
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles, jeu$types_cibles,
                                 repertoire = tempfile("formes-directes-"))
    forme_graphe <- lire_forme_commune(chemin, jeu$ordre_cibles,
                                       jeu$types_cibles)
    expect_identical(forme_graphe, recu$forme, info = id)
    expect_identical(forme_graphe$descripteur$resource_id, id, info = id)
  }
})

test_that("les seams se dispatchent sur les signatures et les registres, jamais sur les noms de thèmes", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  # Issue #341 (course en parallèle) : pas de unlink du store réel (tar_manifest
  # ne le lit jamais).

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

  # vintages : le cache atteint le builder qui le DÉCLARE (le DPE lit la date
  # de pull des DPE sur le mtime du cache — issue #19) — dispatch sur la
  # signature du builder, jamais sur les noms
  expect_true(grepl("vintages_dpe(cache =", commande("vintages_table_dpe"),
                    fixed = TRUE))
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(", commande("vintages_table_logement_stock"),
                    fixed = TRUE))
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(", commande("vintages_table_prix_dvf"),
                    fixed = TRUE))
  # S7 P0 : les quatre agrégats sans calcul propre de vintages projettent
  # directement le registre ; le DPE et Mobilité gardent leur builder réel.
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(",
                    commande("vintages_table_population"), fixed = TRUE))
  # Trois tables pour les quatre blocs SIRENE/Flores/RP (#1424 S7 P3) :
  # sirene (partagée éco+structure, source unique sans c(...)) et rp_chomage
  # en projection directe à un id, effectifs en projection à deux ids.
  expect_true(grepl('vintages_depuis_manifest(sources_pour("sirene_snapshot")',
                    commande("vintages_table_sirene"), fixed = TRUE))
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(",
                    commande("vintages_table_effectifs_salaries"),
                    fixed = TRUE))
  expect_true(grepl('vintages_depuis_manifest(sources_pour("rp_chomage")',
                    commande("vintages_table_chomage"), fixed = TRUE))
  # #1424 S7 P5 : les deux tables ex-milieux en projection directe.
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(", commande("vintages_table_artificialisation"),
                    fixed = TRUE))
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(", commande("vintages_table_enaf"),
                    fixed = TRUE))
  # #1424 S7 P4 : deux tables ex-programmes en projection directe (cinq ids
  # ANCT pour les adhésions, un id SCDL sans c(...) pour les subventions).
  expect_true(grepl("vintages_depuis_manifest(sources_pour(c(", commande("vintages_table_membres_programmes"),
                    fixed = TRUE))
  expect_true(grepl('vintages_depuis_manifest(sources_pour("subventions_scdl")',
                    commande("vintages_table_subventions"),
                    fixed = TRUE))
})

test_that("les étapes de données d'un producteur ne dépendent jamais de celles d'un autre (skip par producteur, S2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])
  cibles_stem <- reseau$vertices$name[reseau$vertices$type == "stem"]

  # Issue #1424 S2 : la frontière de skip est PAR SOURCE, plus par thème —
  # chaque `brut_*` / `vintages_table_*` dépend DIRECTEMENT des
  # `fichier_<id>` de LEUR sous-ensemble du registre, et de rien d'autre
  # (aucun brut/vintages d'un autre producteur en amont). Les sources
  # partagées (`epci`, `serie_historique`, le snapshot SIRENE des blocs
  # éco+structure) sont les seules cibles communes assumées.
  # Revue #1444 KEY 3 + #1424 S7 P6 + #1450 PR1 : le sous-ensemble du BRUT
  # est `sources_brut` effectif (explicite ou NULL = `sources`) PLUS les
  # cibles d'extraction déclarées (`extractions_brut` — l'exception nommée
  # au « fichier_ direct » : la source y est atteinte via son écrivain
  # unique, jamais dézipée par le brut), celui des vintages reste
  # `sources` — les divergences courent dans les deux sens (projeté jamais
  # lu ; lu jamais projeté).
  # Issue #1424 S6 : les sous-ensembles viennent des entrées du registre des
  # agrégats (les producteurs, programmes inclus — jamais un descripteur).
  # #1424 S7 P3 : les cibles sont lues sur les entrées (brut_sirene est
  # partagé par deux entrées jumelles — vérifié une fois).
  entrees <- registre_agregats()
  cibles_brutes_ou_vintages <- unique(unlist(
    lapply(entrees, function(e) c(e$brut, e$vintages)), use.names = FALSE))
  vus <- character(0)
  for (entree in entrees) {
    attendus_vintages <- paste0("fichier_",
                                suffixe_cible_source(entree$sources))
    sources_brut <- if (!is.null(entree$sources_brut)) {
      entree$sources_brut
    } else {
      entree$sources
    }
    # #1450 PR2 : `sources_brut` peut être vide (brut ne lisant que des
    # extraits) — paste0 sur character(0) fabriquerait un "fichier_" fantôme.
    attendus_brut <- if (length(sources_brut)) {
      paste0("fichier_", suffixe_cible_source(sources_brut))
    } else {
      character(0)
    }
    if (!is.null(entree$extractions_brut)) {
      attendus_brut <- c(attendus_brut,
                         vapply(entree$extractions_brut, as.character,
                                character(1)))
    }
    # #1363 PR1 (§2.5) : le brut du raccordement reçoit la cible du trait
    # `raccordement_<slug>` en argument tracé — dépendance licite, déclarée
    # ici (le builder l'accepte par formals()).
    if (isTRUE(entree$raccordement) &&
        "raccordement_raccordement" %in%
          names(formals(getFromNamespace(entree$brut_builder, "lusk")))) {
      attendus_brut <- c(attendus_brut,
                         paste0("raccordement_", entree$slug))
    }
    for (paire_cible in list(list(cible = entree$brut,
                                  attendus = attendus_brut),
                             list(cible = entree$vintages,
                                  attendus = attendus_vintages))) {
      cible <- paire_cible$cible
      if (cible %in% vus) next
      vus <- c(vus, cible)
      deps <- intersect(dependances(cible), cibles_stem)
      expect_setequal(deps, paire_cible$attendus)
      expect_false(any(deps %in% cibles_brutes_ou_vintages),
                   info = paste(cible, "dépend d'un autre brut/vintages"))
    }
  }
  # KEY 3 épinglé nommément : le brut des états ne suit PAS la série
  # (projetée par ses vintages, lue par le bracket tracé de l'agrégat).
  expect_false("fichier_serie_historique" %in%
                 dependances("brut_artificialisation"),
               info = "brut_artificialisation ne lit pas la série")
  expect_true("fichier_serie_historique" %in%
                dependances("vintages_table_artificialisation"),
              info = "les vintages artificialisation projettent la série")
  # #1363 PR3 : le brut du raccordement ne lit aucun fichier direct
  # (`sources_brut` vide + trait) ; ses vintages projettent les deux feeds
  # de provenance sncf/dila (toujours téléchargés et attestés).
  for (fichier in c("fichier_sncf_voyageurs", "fichier_dila_bdl")) {
    expect_false(fichier %in% dependances("brut_raccordement"),
                 info = paste("brut_raccordement ne lit pas", fichier))
    expect_true(fichier %in% dependances("vintages_table_raccordement"),
                info = paste("vintages_table_raccordement projette", fichier))
  }
  # #1424 S7 P6 D5 : le brut des états LIT le référentiel communes_limites
  # (toujours, archives présentes) et la table COG — deux dépendances
  # déclarées, jamais projetées par ses vintages. #1450 PR2 : la COG passe
  # par sa cible d'extraction (`fichier_cog_passage_extrait`), jamais le zip
  # en direct ; communes_limites reste une lecture directe (geojson).
  expect_true("fichier_communes_limites" %in%
                dependances("brut_artificialisation"),
              info = "brut_artificialisation lit fichier_communes_limites")
  expect_true("fichier_cog_passage_extrait" %in%
                dependances("brut_artificialisation"),
              info = "brut_artificialisation lit la COG extraite")
  expect_false("fichier_cog_passage" %in%
                 dependances("brut_artificialisation"),
               info = "brut_artificialisation ne dézipe plus le zip COG")
  for (fichier in c("fichier_communes_limites",
                    "fichier_cog_passage_extrait")) {
    expect_false(fichier %in% dependances("vintages_table_artificialisation"),
                 info = paste("vintages artificialisation ne projette pas",
                              fichier))
  }
  # #1450 PR1 : les six lecteurs de la base EPCI dépendent de l'écrivain
  # unique `fichier_epci_extrait` — jamais du zip `fichier_epci` en direct
  # (la fraîcheur du zip traverse l'extraction) — et la commande leur passe
  # le chemin extrait en argument nommé de même nom.
  manifeste <- manifeste_graphe()
  commande_de <- function(nom) {
    gsub("\\s+", "", manifeste$command[manifeste$name == nom])
  }
  for (slug in c("population", "logement_stock", "enaf",
                 "effectifs_salaries", "chomage", "artificialisation")) {
    brut_slug <- paste0("brut_", slug)
    expect_true("fichier_epci_extrait" %in% dependances(brut_slug),
                info = paste(brut_slug, "ne suit pas fichier_epci_extrait"))
    expect_false("fichier_epci" %in% dependances(brut_slug),
                 info = paste(brut_slug,
                              "dépend encore directement du zip fichier_epci"))
    expect_true(grepl("fichier_epci_extrait=fichier_epci_extrait",
                      commande_de(brut_slug), fixed = TRUE),
                info = paste(brut_slug,
                             "ne reçoit pas fichier_epci_extrait en argument"))
  }
})

test_that("aucun code de R/ n'extrait hors l'extracteur unique — audit du namespace et de _targets.R (#1450 PR2)", {
  # Audit structurel généralisé (revue #1451 KEY 4, étendu revue #1456) : on
  # marche corps ET défauts de formals (`formals()`) de TOUTES les fonctions
  # du namespace (donc tous les builders/lecteurs de pipeline/R/) et on
  # recueille tout appel d'extraction (unzip, utils::unzip, unarchive,
  # archive_read, archive_extract, sevenzip, untar — tête directe, ou
  # do.call/eval/system/system2 nommant une extraction, ou affectation
  # d'alias). Le marcheur
  # descend dans les pairlists (défauts des fonctions internes comprises)
  # et saute les arguments manquants sans arrêter la traversée : une forme
  # variable-de-boucle ou un défaut de formal ne peut plus passer entre
  # les mailles (les deux angles morts prouvés en revue #1451).
  appels_extraction <- function(x) {
    trouves <- character(0)
    rec <- function(y) {
      if (is.call(y) || is.pairlist(y)) {
        if (is.call(y)) {
          tete <- tryCatch(y[[1L]], error = function(e) NULL)
          nom_tete <- if (is.symbol(tete)) {
            as.character(tete)
          } else if (!is.null(tete)) {
            paste(deparse(tete), collapse = "")
          } else {
            ""
          }
          texte <- paste(deparse(y), collapse = " ")
          # Motif d'extraction (#1450 PR2 revue, angles morts résiduels) :
          # têtes directes (dont archive_extract), do.call/eval/system*
          # dont le texte nomme une extraction, et affectation d'un alias
          # (`f <- utils::unzip`) — les formes contrivées restantes
          # (`eval(parse(...))` opaque) restent le grep indépendant.
          motif_extraction <- paste0(
            "unzip|unarchive|archive_read|archive_extract|sevenzip|untar")
          if (grepl(motif_extraction, nom_tete, ignore.case = TRUE) ||
              ((nom_tete %in% c("do.call", "eval", "system", "system2")) &&
               grepl(paste0(motif_extraction, "|7z|7-Zip"), texte,
                     ignore.case = TRUE)) ||
              (nom_tete %in% c("<-", "=", "assign") &&
               grepl(motif_extraction, texte, ignore.case = TRUE))) {
            trouves <<- c(trouves, texte)
          }
        }
        # Les arguments manquants (formals sans défaut…) lèvent à la
        # traversée — ils ne portent aucun appel : on les saute un à un,
        # le reste continue d'être audité.
        for (i in seq_len(length(y))) {
          # Un formal sans défaut est un argument MANQUANT : le forcer
          # lève — tout le traitement de l'enfant est donc dans le tryCatch.
          tryCatch({
            elt <- y[[i]]
            if (!is.null(elt)) rec(elt)
          }, error = function(e) NULL)
        }
      } else if (is.function(y)) {
        tryCatch(rec(body(y)), error = function(e) NULL)
        tryCatch(rec(formals(y)), error = function(e) NULL)
      }
      invisible(NULL)
    }
    rec(x)
    trouves
  }
  auditer_fonction <- function(fn) {
    c(appels_extraction(body(fn)), appels_extraction(formals(fn)))
  }

  # Sondes de mutation (chaque forme aveugle de la revue #1451 est couverte) :
  # les fonctions fabriquées ne sont jamais appelées — seule leur structure
  # est auditée.
  sonde <- function(code) {
    eval(parse(text = code))
  }
  expect_true(length(auditer_fonction(
    sonde("function(z) utils::unzip(z)"))) >= 1L,
    info = "sonde directe non détectée")
  expect_true(length(auditer_fonction(sonde(paste0(
    "function(cache) { for (f in sources_pour(\"epci\")$fichier) ",
    "utils::unzip(file.path(cache, f)) }")))) >= 1L,
    info = "sonde variable-de-boucle non détectée")
  expect_true(length(auditer_fonction(sonde(
    "function(z = utils::unzip(\"archive.zip\")) z"))) >= 1L,
    info = "sonde défaut de formal non détectée")
  expect_true(length(auditer_fonction(sonde(paste0(
    "function() { f <- function(y = utils::unzip(\"a.zip\")) y; f() }")))) >= 1L,
    info = "sonde défaut imbriqué non détectée")
  expect_true(length(auditer_fonction(sonde(
    "function(z) do.call(\"unzip\", list(z))"))) >= 1L,
    info = "sonde do.call non détectée")
  expect_true(length(auditer_fonction(sonde(
    "function(f) { f(, 1); utils::unzip(\"a.zip\") }"))) >= 1L,
    info = "sonde argument manquant masquant un unzip")
  # #1450 PR2 revue : formes résiduelles prouvées aveugles — motif étendu.
  expect_true(length(auditer_fonction(sonde(
    "function(z) archive::archive_extract(z)"))) >= 1L,
    info = "sonde archive_extract non détectée")
  expect_true(length(auditer_fonction(sonde(
    "function(z) system(paste(\"7z x\", z))"))) >= 1L,
    info = "sonde system 7z non détectée")
  expect_true(length(auditer_fonction(sonde(
    "function(z) { f <- utils::unzip; f(z) }"))) >= 1L,
    info = "sonde alias non détectée")
  expect_true(length(auditer_fonction(sonde(
    "function(z) eval(parse(text = \"utils::unzip(z)\"))"))) >= 1L,
    info = "sonde eval non détectée")
  expect_true(length(auditer_fonction(sonde(
    "function(z) system2(\"7z\", c(\"x\", z))"))) >= 1L,
    info = "sonde system2 non détectée")
  expect_identical(auditer_fonction(sonde("function(x) x + 1")),
                   character(0))

  # Le namespace réel : les DEUX seuls sites d'extraction sont les fonctions
  # génériques d'extraction.R (lister + extraire) — aucun zip n'est dézipé
  # par un builder, un lecteur ou un vérifieur (#1450 PR2).
  fonctions_autorisees <- c("extraire_archive", "lister_membres_zip")
  noms_fonctions <- character(0)
  offenders <- character(0)
  for (nom_fn in ls(asNamespace("lusk"))) {
    fn <- getFromNamespace(nom_fn, "lusk")
    if (!is.function(fn)) next
    trouves <- auditer_fonction(fn)
    if (length(trouves)) {
      noms_fonctions <- c(noms_fonctions, nom_fn)
      if (!nom_fn %in% fonctions_autorisees) {
        offenders <- c(offenders, paste0(nom_fn, " : ", trouves))
      }
    }
  }
  expect_identical(offenders, character(0))
  expect_setequal(noms_fonctions, fonctions_autorisees)

  # _targets.R lui-même ne dézipe plus rien : les cibles d'extraction
  # appellent l'extracteur générique PAR SYMBOLE (le suivi d'imports hashe
  # son corps) — zéro appel d'extraction dans le script du graphe.
  expressions <- parse(file.path(pkgload::pkg_path(), "_targets.R"))
  trouves_cible <- unlist(lapply(expressions, appels_extraction),
                          use.names = FALSE)
  expect_identical(trouves_cible, character(0))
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

test_that("la fabrique réelle construit la famille de cibles d'une entrée arbitraire (la structure « futur thème »)", {
  env <- charger_pieces_graphe(c("symbole_fichier", "grappe_couche1"))
  # les pièces targets (hors baseenv — l'environnement de charger_pieces_graphe)
  env$tar_target_raw <- targets::tar_target_raw
  env$tar_cue <- targets::tar_cue
  # grappe_couche1 résout le builder de vintages par son nom à la construction
  env$getFromNamespace <- getFromNamespace

  # une entrée JETABLE construite ici (jamais dans le paquet), dans la forme
  # du registre des agrégats (#1424 S6 ; S7 P0 : vintages_builder = NULL,
  # projection directe) pointant le builder de brut RÉEL du namespace (celui
  # de la population) — la preuve porte sur la MÉCANIQUE du
  # graphe : la fabrique construit la famille de cibles d'une entrée
  # arbitraire. L'EXÉCUTION d'un sixième thème (avec SES pièces et SA ligne
  # de registre) est prouvée par le test mini-graphe « futur thème »
  # ci-dessous. Issue #1462 : l'entrée porte les extractions de la population
  # (le builder réel déclare ses formels `fichier_*_extrait`) et `sources_brut`
  # du registre.
  population <- registre_agregats()$population
  jetable <- list(
    slug = "jetable",
    brut = "brut_jetable",
    vintages = "vintages_table_jetable",
    sources = population$sources,
    sources_brut = population$sources_brut,
    brut_builder = "construire_brut_population",
    vintages_builder = NULL,
    extractions_brut = population$extractions_brut,
    raccordement = FALSE
  )

  grappe <- env$grappe_couche1(jetable, mode = "full", cache = "data/raw")
  noms <- vapply(grappe, function(t) t$settings$name, character(1))
  # Issue #1424 S2 : la fabrique ne crée plus de téléchargement par thème —
  # seuls le brut et les vintages restent ; leurs commandes nomment les
  # `fichier_<id>` du sous-ensemble du registre (ici la population).
  expect_true(all(c("brut_jetable", "vintages_table_jetable") %in% noms))
  expect_false(any(c("sources_jetable", "fichiers_jetable") %in% noms))
  commandes <- vapply(grappe, function(t) {
    paste(deparse(t$command$expr), collapse = " ")
  }, character(1))
  expect_true(any(grepl("fichier_serie_historique", commandes, fixed = TRUE)))
  expect_true(any(grepl("sources_pour", commandes, fixed = TRUE)))
  # #1450 PR1 : sur l'entrée RÉELLE population, la même fabrique déclare la
  # cible d'extraction en dépendance du brut et la passe au builder en
  # argument nommé de même nom — jamais le zip en direct.
  grappe_pop <- env$grappe_couche1(registre_agregats()$population,
                                   mode = "full", cache = "data/raw")
  noms_pop <- vapply(grappe_pop, function(t) t$settings$name, character(1))
  cmd_pop <- paste(
    deparse(grappe_pop[[which(noms_pop == "brut_population")]]$command$expr),
    collapse = " ")
  expect_true(grepl("fichier_epci_extrait", cmd_pop, fixed = TRUE))
  expect_true(grepl("fichier_epci_extrait=fichier_epci_extrait",
                    gsub("\\s+", "", cmd_pop), fixed = TRUE))
  expect_false(grepl("(^|[^A-Za-z0-9_])fichier_epci([^A-Za-z0-9_]|$)", cmd_pop))
  # #1362 PR3/S6 : la branche payload est retirée — même une entrée jouet ne
  # reçoit plus de target payload.
  expect_false("payload_jetable" %in% noms)
})

# Les deux portes FIXTURES ------------------------------------------------------
# Le mini-paquet plurithème (helper-targets-fixtures) : la fabrique de grappe
# est écrite DANS le _targets.R du mini-projet — la même mécanique que la vraie
# grappe_couche1 (noms par agrégat, builders par symbole depuis le registre
# toy) appliquée à la liste des entrées du registre.

test_that("un deuxième thème se câble dans le mini-graphe par la seule entrée du registre toy", {
  projet <- installer_mini_projet_multi()
  withr::local_dir(projet)

  targets::tar_make(callr_function = NULL)

  # les DEUX grappes ont tourné — le thème « futur » (toy2) n'a demandé aucun
  # édit à la fabrique (seulement sa pièce dans le paquet et son entrée dans
  # le registre toy). Le CONTENU EXACT des deux bruts prouve que
  # CHAQUE thème a tourné avec SES propres pièces (son fichier d'entrée, sa
  # colonne — jamais les pièces de l'autre : c'est le seam de dispatch que
  # le graphe réel exploite). #1362 PR3 : la fabrique ne crée plus de
  # target payload (comme la vraie grappe_couche1) — on lit les bruts.
  expect_identical(targets::tar_read(brut_toy)$base, c(1L, 2L, 3L))
  expect_identical(targets::tar_read(brut_toy2)$base2, c(1L, 2L, 3L))
})

test_that("un sixième thème jetable se câble dans le mini-graphe avec zéro édit de la fabrique — EXÉCUTÉ", {
  # la preuve « futur thème » de bout en bout : un thème de plus se câble par
  # son entrée du registre toy (jetable) et SES pièces — la fabrique
  # (grappe_mini) ne change pas. Le mini-graphe EXÉCUTE le thème :
  # son brut porte SON fichier d'entrée (entree3.txt = 10/20/30).
  projet <- installer_mini_projet_multi(themes = c("toy", "toy2", "jetable"))
  withr::local_dir(projet)

  targets::tar_make(callr_function = NULL)

  expect_identical(targets::tar_read(brut_jetable)$base3, c(10L, 20L, 30L))
  # les thèmes historiques tournent toujours
  expect_identical(targets::tar_read(brut_toy)$base, c(1L, 2L, 3L))
  expect_identical(targets::tar_read(brut_toy2)$base2, c(1L, 2L, 3L))
})

test_that("sémantique de skip par producteur : un changement de pièce de toy ne touche pas toy2", {
  projet <- installer_mini_projet_multi()
  withr::local_dir(projet)

  targets::tar_make(callr_function = NULL)

  # construire_fake (toy) change de corps — construire_fake2 (toy2) reste
  # intact : le piège de la fraîcheur (#325) est géré PAR THÈME — la frontière
  # du skip suit la frontière des pièces de l'entrée, jamais un autre thème
  editer_fonction_toypkg(projet, "base = base$base,", "base = base$base + 100L,")

  perimes <- targets::tar_outdated(callr_function = NULL)
  expect_true("brut_toy" %in% perimes)
  expect_false("brut_toy2" %in% perimes)
})

# ---- #1363 PR1 : scission mobilité (bruts source-family + agrégats) ----
test_that("registre_agregats : les huit entrées de la scission portent leurs faits exacts", {
  a <- registre_agregats()
  attendus <- list(
    voitures_menage = list(
      brut = "brut_voitures_menage",
      agregateur = "construire_agregats_voitures_menage",
      sources = "logements",
      sources_brut = character(0),
      extractions = list(logements = symbole_extraction("logements")),
      entrees = "squelette",
      brut_builder = "construire_brut_voitures_menage",
      vintages_builder = NULL, raccordement = FALSE),
    reseaux = list(
      brut = "brut_reseaux_osm",
      agregateur = "construire_agregats_reseaux",
      sources = c("osm_reseaux", "amenagements_cyclables", "communes_limites",
                  "cog_passage", "serie_historique"),
      sources_brut = "osm_reseaux",
      extractions = NULL,
      entrees = c("amenagements", "limites", "population", "squelette"),
      brut_builder = "construire_brut_reseaux_osm",
      vintages_builder = NULL, raccordement = FALSE),
    surface_routiere = list(
      brut = "brut_surface_routiere",
      agregateur = "construire_agregats_surface_routiere",
      sources = c("communes_limites", IDS_OCSGE_ARTIFICIALISATION_COURANTS),
      sources_brut = character(0),
      extractions = stats::setNames(
        lapply(IDS_OCSGE_ARTIFICIALISATION_COURANTS, symbole_extraction),
        IDS_OCSGE_ARTIFICIALISATION_COURANTS),
      entrees = c("limites", "squelette"),
      brut_builder = "construire_brut_surface_routiere",
      vintages_builder = "vintages_surface_routiere", raccordement = FALSE),
    offre_tc = list(
      brut = "brut_offre_tc",
      agregateur = "construire_agregats_offre_tc",
      sources = c("korrigo", "aedar_adresses"),
      sources_brut = "aedar_adresses",
      extractions = list(korrigo = symbole_extraction("korrigo")),
      entrees = "squelette",
      brut_builder = "construire_brut_offre_tc",
      vintages_builder = "vintages_offre_tc", raccordement = FALSE),
    offre_cyclable = list(
      brut = "brut_amenagements_cyclables",
      agregateur = "construire_agregats_offre_cyclable",
      sources = c("amenagements_cyclables", "cog_passage", "serie_historique"),
      sources_brut = "amenagements_cyclables",
      extractions = list(cog_passage = symbole_extraction("cog_passage")),
      entrees = c("population", "squelette"),
      brut_builder = "construire_brut_amenagements_cyclables",
      vintages_builder = NULL, raccordement = FALSE),
    stationnement = list(
      brut = "brut_stationnement",
      agregateur = "construire_agregats_stationnement",
      sources = c("stationnement-velo", "osm_reseaux", "communes_limites",
                  "serie_historique"),
      sources_brut = "stationnement-velo",
      extractions = NULL,
      entrees = c("parkings", "osm", "limites", "population", "squelette"),
      brut_builder = "construire_brut_stationnement",
      vintages_builder = NULL, raccordement = FALSE),
    ravitaillement = list(
      brut = "brut_bornes",
      agregateur = "construire_agregats_ravitaillement",
      sources = c("bornes-recharges", "bpe_b316", "serie_historique"),
      sources_brut = "bornes-recharges",
      extractions = NULL,
      entrees = c("stations_service", "population", "squelette"),
      brut_builder = "construire_brut_bornes",
      vintages_builder = NULL, raccordement = FALSE),
    raccordement = list(
      brut = "brut_raccordement",
      agregateur = "construire_agregats_raccordement",
      sources = c("sncf_voyageurs", "dila_bdl"),
      sources_brut = character(0),
      extractions = NULL,
      entrees = "squelette",
      brut_builder = "construire_brut_raccordement",
      vintages_builder = "vintages_raccordement", raccordement = TRUE)
  )
  for (slug in names(attendus)) {
    e <- a[[slug]]
    att <- attendus[[slug]]
    expect_identical(e$slug, slug, info = slug)
    expect_identical(e$nom, paste0("agregats_", slug), info = slug)
    expect_identical(e$brut, att$brut, info = slug)
    expect_identical(e$agregateur, att$agregateur, info = slug)
    expect_identical(e$vintages, paste0("vintages_table_", slug), info = slug)
    expect_identical(e$sources, as.character(att$sources), info = slug)
    expect_identical(e$sources_brut, as.character(att$sources_brut), info = slug)
    expect_identical(e$extractions_brut, att$extractions, info = slug)
    expect_identical(names(e$entrees), att$entrees, info = slug)
    expect_identical(e$brut_builder, att$brut_builder, info = slug)
    expect_identical(e$vintages_builder, att$vintages_builder, info = slug)
    expect_identical(e$raccordement, att$raccordement, info = slug)
  }
  expect_true(isTRUE(verifier_contrat_registre_agregats(a)))
})

test_that("graphe complet : cibles des bruts, vintages et agrégats présentes une fois, les 16 formes mobilité câblées", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  manifeste <- manifeste_graphe()
  noms <- manifeste$name
  a <- registre_agregats()
  slugs <- c("voitures_menage", "reseaux", "surface_routiere", "offre_tc",
             "offre_cyclable", "stationnement", "ravitaillement", "raccordement")
  for (slug in slugs) {
    for (cible in c(a[[slug]]$brut, a[[slug]]$vintages, a[[slug]]$nom)) {
      expect_identical(sum(noms == cible), 1L, info = cible)
    }
  }
  # relais partagés, chacun une fois
  for (cible in c("brut_communes_limites", "brut_parkings_osm",
                  "brut_stations_service")) {
    expect_identical(sum(noms == cible), 1L, info = cible)
  }
  # trait raccordement porté par l'entrée `raccordement` (§2.5), l'ancien
  # trait `raccordement_mobilite` et l'ancienne entrée sont morts
  expect_true("raccordement_raccordement" %in% noms)
  expect_false(any(c("raccordement_mobilite", "brut_mobilite",
                     "agregats_mobilite", "vintages_table_mobilite") %in% noms))
  # les 16 formes du registre mobilité sont câblées (PR3), plus aucune
  # absence de forme
  ids_mobilite <- unlist(lapply(slugs, ids_ressources_registre),
                         use.names = FALSE)
  expect_true(all(paste0("forme_", ids_mobilite) %in% noms))
  expect_identical(anyDuplicated(noms), 0L)
})

test_that("graphe complet : dépendances exactes des nouveaux agrégats et bruts", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])
  manifeste <- manifeste_graphe()
  commande <- function(nom) gsub("\\s+", "", manifeste$command[manifeste$name == nom])

  # Pins EXACTS (égalité d'ensemble, jamais une simple inclusion) : les
  # agrégats reçoivent leurs bruts, leurs entrées nommées et leur builder.
  agregats_attendus <- list(
    agregats_voitures_menage = c("brut_voitures_menage",
      "construire_agregats_voitures_menage", "squelette_canonique"),
    agregats_reseaux = c("agregats_population", "brut_amenagements_cyclables",
      "brut_communes_limites", "brut_reseaux_osm",
      "construire_agregats_reseaux", "squelette_canonique"),
    agregats_surface_routiere = c("brut_communes_limites",
      "brut_surface_routiere", "construire_agregats_surface_routiere",
      "squelette_canonique"),
    agregats_offre_tc = c("brut_offre_tc", "construire_agregats_offre_tc",
      "squelette_canonique"),
    agregats_offre_cyclable = c("agregats_population",
      "brut_amenagements_cyclables", "construire_agregats_offre_cyclable",
      "squelette_canonique"),
    agregats_stationnement = c("agregats_population", "brut_communes_limites",
      "brut_parkings_osm", "brut_reseaux_osm", "brut_stationnement",
      "construire_agregats_stationnement", "squelette_canonique"),
    agregats_ravitaillement = c("agregats_population", "brut_bornes",
      "brut_stations_service", "construire_agregats_ravitaillement",
      "squelette_canonique"),
    agregats_raccordement = c("brut_raccordement",
      "construire_agregats_raccordement", "squelette_canonique")
  )
  for (cible in names(agregats_attendus)) {
    expect_identical(sort(dependances(cible)),
                     sort(agregats_attendus[[cible]]),
                     info = paste(cible, "deps"))
  }

  bruts_attendus <- list(
    brut_voitures_menage = c("construire_brut_voitures_menage",
      "fichier_logements_extrait"),
    brut_communes_limites = c("construire_brut_communes_limites",
      "fichier_communes_limites"),
    brut_reseaux_osm = c("construire_brut_reseaux_osm",
      "fichier_osm_reseaux"),
    brut_parkings_osm = c("construire_brut_parkings_osm",
      "fichier_osm_reseaux"),
    brut_amenagements_cyclables = c("construire_brut_amenagements_cyclables",
      "fichier_amenagements_cyclables", "fichier_cog_passage_extrait"),
    brut_surface_routiere = c("construire_brut_surface_routiere",
      paste0("fichier_",
        c("ocsge_artificialisation_22_2025",
          "ocsge_artificialisation_29_2024",
          "ocsge_artificialisation_35_2023",
          "ocsge_artificialisation_56_2024"), "_extrait")),
    brut_offre_tc = c("construire_brut_offre_tc", "fichier_korrigo_extrait",
      "fichier_aedar_adresses"),
    brut_stationnement = c("construire_brut_stationnement",
      "fichier_stationnement_velo"),
    brut_bornes = c("construire_brut_bornes", "fichier_bornes_recharges"),
    brut_stations_service = c("construire_brut_stations_service",
      "fichier_bpe_b316"),
    brut_raccordement = c("construire_brut_raccordement",
      "raccordement_raccordement")
  )
  for (brut in names(bruts_attendus)) {
    expect_identical(sort(dependances(brut)), sort(bruts_attendus[[brut]]),
                     info = paste(brut, "deps"))
  }

  # vintages : chaque table a son amont EXACT (fichiers, helpers, builder)
  vintages_attendus <- list(
    vintages_table_voitures_menage = c("fichier_logements", "sources_pour",
      "verifier_vintages_attestees", "vintages_depuis_manifest"),
    vintages_table_reseaux = c("fichier_amenagements_cyclables",
      "fichier_cog_passage", "fichier_communes_limites",
      "fichier_osm_reseaux", "fichier_serie_historique", "sources_pour",
      "verifier_vintages_attestees", "vintages_depuis_manifest"),
    vintages_table_surface_routiere = c("fichier_communes_limites",
      "fichier_ocsge_artificialisation_22_2025",
      "fichier_ocsge_artificialisation_29_2024",
      "fichier_ocsge_artificialisation_35_2023",
      "fichier_ocsge_artificialisation_56_2024", "sources_pour",
      "verifier_vintages_attestees", "vintages_surface_routiere"),
    vintages_table_offre_tc = c("fichier_aedar_adresses", "fichier_korrigo",
      "sources_pour", "verifier_vintages_attestees", "vintages_offre_tc"),
    vintages_table_offre_cyclable = c("fichier_amenagements_cyclables",
      "fichier_cog_passage", "fichier_serie_historique", "sources_pour",
      "verifier_vintages_attestees", "vintages_depuis_manifest"),
    vintages_table_stationnement = c("fichier_communes_limites",
      "fichier_osm_reseaux", "fichier_serie_historique",
      "fichier_stationnement_velo", "sources_pour",
      "verifier_vintages_attestees", "vintages_depuis_manifest"),
    vintages_table_ravitaillement = c("fichier_bornes_recharges",
      "fichier_bpe_b316", "fichier_serie_historique", "sources_pour",
      "verifier_vintages_attestees", "vintages_depuis_manifest"),
    vintages_table_raccordement = c("fichier_dila_bdl",
      "fichier_sncf_voyageurs", "sources_pour",
      "verifier_vintages_attestees", "vintages_raccordement")
  )
  for (v in names(vintages_attendus)) {
    expect_identical(sort(dependances(v)), sort(vintages_attendus[[v]]),
                     info = paste(v, "deps"))
  }

  # le trait raccordement nouveau et la source spine : amont exact lui aussi
  expect_identical(sort(dependances("raccordement_raccordement")), sort(c(
    "lire_artefact_raccordement_national",
    "pin_population_raccordement",
    "pin_raccordement_national_enveloppe_raccordement",
    "pin_raccordement_national_matrice_raccordement",
    "RECETTE_RACCORDEMENT_NATIONAL")))
  expect_identical(sort(dependances("fichier_aedar_adresses")),
                   sort(c("source_aedar_adresses", "sources_pour")))
  expect_identical(sort(dependances("source_aedar_adresses")),
                   sort(c("download_sources", "sources_pour")))
  # le brut raccordement reçoit le trait en argument nommé (traçabilité)
  expect_true(grepl("raccordement_raccordement=raccordement_raccordement",
                    commande("brut_raccordement"), fixed = TRUE))
  expect_true(grepl("construire_brut_raccordement(",
                    commande("brut_raccordement"), fixed = TRUE))
  # appel par symbole des agrégateurs sur leur brut + entrées nommées
  expect_true(grepl("construire_agregats_voitures_menage(brut_voitures_menage,squelette=squelette_canonique)",
                    commande("agregats_voitures_menage"), fixed = TRUE))
  expect_true(grepl("construire_agregats_raccordement(brut_raccordement,squelette=squelette_canonique)",
                    commande("agregats_raccordement"), fixed = TRUE))
  # tables des vintages : les trois builders réels reçoivent le cache ; les
  # autres projettent directement le registre
  for (v in c("vintages_table_surface_routiere", "vintages_table_offre_tc",
              "vintages_table_raccordement")) {
    expect_true(grepl("vintages_", commande(v), fixed = TRUE), info = v)
    expect_true(grepl("cache=", commande(v), fixed = TRUE), info = v)
    expect_true(grepl("verifier_vintages_attestees(", commande(v), fixed = TRUE),
                info = v)
  }
  for (v in c("vintages_table_voitures_menage", "vintages_table_reseaux",
              "vintages_table_offre_cyclable", "vintages_table_stationnement",
              "vintages_table_ravitaillement")) {
    expect_true(grepl("vintages_depuis_manifest(sources_pour(", commande(v),
                      fixed = TRUE), info = v)
  }
})

test_that("cron : la clôture du run léger n'inclut aucun target de la scission mobilité", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  amont <- function(cibles) {
    vus <- cibles; file <- cibles
    while (length(file)) {
      suivants <- setdiff(unique(aretes$from[aretes$to %in% file]), vus)
      vus <- c(vus, suivants); file <- suivants
    }
    intersect(vus, stems)
  }
  cloture <- amont(cibles_cron())
  expect_length(cloture, 148L)
  exclus <- c("brut_voitures_menage", "brut_reseaux_osm",
              "brut_amenagements_cyclables", "brut_surface_routiere",
              "brut_offre_tc", "brut_stationnement", "brut_bornes",
              "brut_raccordement", "brut_communes_limites",
              "brut_parkings_osm", "brut_stations_service",
              paste0("agregats_", c("voitures_menage", "reseaux",
                "surface_routiere", "offre_tc", "offre_cyclable",
                "stationnement", "ravitaillement", "raccordement")),
              paste0("vintages_table_", c("voitures_menage", "reseaux",
                "surface_routiere", "offre_tc", "offre_cyclable",
                "stationnement", "ravitaillement", "raccordement")),
              "raccordement_raccordement", "fichier_aedar_adresses",
              "source_aedar_adresses")
  expect_false(any(exclus %in% cloture))
})


test_that("les 16 formes mobilité PR3 ont leurs amonts exacts (égalité d'ensemble, design §1/§2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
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
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])
  ids_partages <- c("epci", MANIFEST_CLASSES_DENSITE$id,
                    MANIFEST_CLASSES_LITTORAL$id, MANIFEST_APPARTENANCES$id)
  # les quatre agrégats qui reçoivent l'entrée tracée `population`
  # (agregats_population) tirent aussi l'amont de cet agrégat partagé
  # (série historique, ménages, âge détaillé, epci).
  slugs_population <- c("reseaux", "offre_cyclable", "stationnement",
                        "ravitaillement")
  slugs <- c("voitures_menage", "reseaux", "surface_routiere", "offre_tc",
             "offre_cyclable", "stationnement", "ravitaillement", "raccordement")
  for (slug in slugs) {
    e <- registre_agregats()[[slug]]
    sb <- if (is.null(e$sources_brut)) e$sources else e$sources_brut
    if (!is.null(e$extractions_brut)) {
      sb <- union(sb, names(e$extractions_brut))
    }
    manifest <- unique(c(e$sources, sb))
    ids_attendus <- unique(c(
      manifest, ids_partages,
      if (slug %in% slugs_population) {
        registre_agregats()[["population"]]$sources
      } else character(0)))
    sources_attendues <- unique(c(
      paste0("source_", suffixe_cible_source(ids_attendus)),
      paste0("fichier_", suffixe_cible_source(ids_attendus)),
      "fichier_epci_geo_api", "fichier_epci_extrait",
      paste0("fichier_",
             suffixe_cible_source(intersect(ids_attendus,
                                            names(membres_extraction()))),
             "_extrait")))
    for (id in ids_ressources_registre(slug)) {
      cible <- paste0("forme_", id)
      # dépendances directes : exactement agrégat, référence, vintages
      expect_true(
        setequal(intersect(dependances(cible), stems),
                 c(e$nom, "forme_reference_territoires", e$vintages)),
        info = id)
      amont_forme <- amont(cible)
      expect_true(all(c(e$nom, e$brut, e$vintages,
                        "forme_reference_territoires") %in% amont_forme),
                  info = id)
      sources_amont <- grep("^(source_|fichier_)", amont_forme, value = TRUE)
      expect_setequal(sources_amont, sources_attendues)
    }
  }
})

test_that("graphe complet : chaîne AEDAR PR4 (brut épinglé, agrégat, vintages, 3 formes) et amonts exacts", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  manifeste <- manifeste_graphe()
  noms <- manifeste$name
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  dependances <- function(cible) unique(aretes$from[aretes$to == cible])
  commande <- function(nom) gsub("\\s+", "", manifeste$command[manifeste$name == nom])
  ids <- as.character(MANIFEST_AEDAR$id)
  ids_formes <- paste0("forme_", ids_ressources_registre("aedar"))
  for (cible in c("brut_aedar_agregats", "vintages_table_aedar",
                  "agregats_aedar", ids_formes)) {
    expect_identical(sum(noms == cible), 1L, info = cible)
  }
  expect_false("brut_aedar_adresses" %in% noms)
  for (id in ids) {
    expect_identical(sum(noms == paste0("source_", id)), 1L, info = id)
    expect_identical(sum(noms == paste0("fichier_", id)), 1L, info = id)
  }
  # Amonts exacts : brut -> 4 fichiers + builder ; agrégat -> brut + squelette
  # + builder ; vintages -> 4 fichiers + sources_pour + garde + builder.
  expect_identical(sort(dependances("brut_aedar_agregats")),
                   sort(c("construire_brut_aedar_agregats",
                          paste0("fichier_", ids))))
  expect_identical(sort(dependances("agregats_aedar")),
                   sort(c("brut_aedar_agregats", "construire_agregats_aedar",
                          "squelette_canonique")))
  expect_identical(sort(dependances("vintages_table_aedar")),
                   sort(c(paste0("fichier_", ids), "sources_pour",
                          "verifier_vintages_attestees", "vintages_aedar")))
  for (cible in ids_formes) {
    expect_setequal(intersect(dependances(cible), stems),
                    c("agregats_aedar", "forme_reference_territoires",
                      "vintages_table_aedar"))
  }
  # Commandes : agrégateur par symbole sur le brut + squelette, pin SHA-256
  # figé en littéral dans la commande du brut (faits du registre, #1462).
  expect_true(grepl(
    "construire_agregats_aedar(brut_aedar_agregats,squelette=squelette_canonique)",
    commande("agregats_aedar"), fixed = TRUE))
  cmd_brut <- commande("brut_aedar_agregats")
  expect_true(grepl("construire_brut_aedar_agregats", cmd_brut, fixed = TRUE))
  for (i in seq_along(ids)) {
    expect_true(grepl(paste0("fichier_", ids[[i]], "="), cmd_brut,
                      fixed = TRUE), info = ids[[i]])
    expect_true(grepl(paste0("pin_", ids[[i]], "="), cmd_brut,
                      fixed = TRUE), info = ids[[i]])
    expect_true(grepl(as.character(MANIFEST_AEDAR$sha256[[i]]), cmd_brut,
                      fixed = TRUE), info = ids[[i]])
  }
  for (id in c("aedar_part", "aedar_moyenne", "aedar_distribution",
               "aedar_volume", "aedar_diversite")) {
    expect_true(grepl(
      paste0("ressource_", id, "(agregats_aedar,jeu,vintages_table_aedar)"),
      commande(paste0("forme_", id)), fixed = TRUE), info = id)
  }
  # Le run léger ne tire aucun target AEDAR (sources manuelles hors cron light).
  amont <- function(cibles) {
    vus <- cibles; file <- cibles
    while (length(file)) {
      suivants <- setdiff(unique(aretes$from[aretes$to %in% file]), vus)
      vus <- c(vus, suivants); file <- suivants
    }
    intersect(vus, stems)
  }
  cloture <- amont(cibles_cron())
  expect_length(cloture, 148L)
  exclus_aedar <- c("brut_aedar_agregats", "agregats_aedar",
                    "vintages_table_aedar", ids_formes,
                    paste0("source_", ids), paste0("fichier_", ids))
  expect_false(any(exclus_aedar %in% cloture))
})

test_that("les noms historiques retirés restent absents du paquet et du dépôt (#1363 PR5)", {
  retires <- c(
    "publier_mobilite", "construire_payload_mobilite",
    "construire_indicateurs_mobilite", "assembler_indicateurs_mobilite",
    "aligner_indicateur_mobilite", "construire_rangs_detail",
    "construire_apercu_mobilite", "indicateurs_mobilite",
    "construire_territoires_mobilite", "construire_analytiques_mobilite",
    "construire_donnees_mobilite", "vintages_mobilite",
    "agreger_offre_territoires", "agreger_voitures_territoires",
    "agreger_reseaux_territoires", "agreger_reseaux_par_habitant_territoires",
    "agreger_surface_reseaux_routiers_territoires",
    "agreger_ravitaillement_territoires",
    "agreger_stationnement_voiture_territoires",
    "calculer_ratios_mobilite", "calculer_fuel_communes",
    "verifier_contrat_manifest_mobilite",
    "NOM_MANIFESTE_COMPARAISON_AEDAR", "manifeste_aedar_evidence",
    "compute_ranks", "assemble_apercu", "validate_payload",
    "rang_ordinal_par_groupe", "taille_groupe", "groupes_comparaison",
    "direction_de", "verifier_horloges_vintage",
    "lignes_indicateurs_raccordement_national",
    "preparer_raccordement", "lire_raccordement", "calculer_raccordement",
    "resoudre_codes_cog", "part_cumulee", "grille_raccordement",
    "SEUIL_RACCORDEMENT_MIN", "MINUTES_COURBE_RACCORDEMENT",
    "PAS_COURBE_RACCORDEMENT", "MOTIF_NON_ROUTE_RACCORDEMENT",
    "RACCORDEMENT_ARTEFACT",
    "artefact_mairies_bretagne", "lire_mairies_bretagne",
    "artefact_matrice_temps", "lire_matrice_temps_mairies",
    "MAIRIES_BRETAGNE_FICHIER", "MAIRIES_BRETAGNE_SHA256",
    "MATRICE_TEMPS_MAIRIES_FICHIER", "MATRICE_TEMPS_MAIRIES_SHA256",
    "RECETTE_MATRICE_TEMPS_MAIRIES", "NOTE_ARTEFACT_MAIRIES_BRETAGNE",
    "NOTE_ARTEFACT_MATRICE_TEMPS", "verifier_contrat_mairies_bretagne",
    "verifier_contrat_matrice_temps",
    "AEDAR_FIXED_COMPARISON_SCOPES", "AEDAR_DENSITY_CLASS_SUMMARY_COLUMNS",
    "AEDAR_LITTORAL_SUMMARY_COLUMNS", "AEDAR_COMPARISON_GROUP_COLUMNS",
    "AEDAR_COMPARISON_TERRITORY_COLUMNS",
    "project_aedar_density_class_summary", "project_aedar_littoral_summary",
    "project_aedar_density_comparisons", "project_aedar_fixed_comparisons",
    "project_aedar_comparison_publication_fixture",
    "project_aedar_comparison_publication",
    "read_aedar_density_aggregate", "read_aedar_littoral_aggregate",
    "read_aedar_publication_presets", "read_aedar_comparison_inputs",
    "read_aedar_comparison_canonical", "read_aedar_comparison_fixture",
    "validate_aedar_density_aggregate", "validate_aedar_density_membership",
    "validate_aedar_littoral_aggregate", "validate_aedar_littoral_membership",
    "validate_aedar_density_class_summary", "validate_aedar_littoral_summary",
    "validate_aedar_comparison_projection", "validate_aedar_comparison_membership",
    "validate_aedar_comparison_part", "validate_aedar_comparison_input_identity",
    "validate_aedar_comparison_manifest", "validate_aedar_comparison_manifest_file",
    "write_aedar_comparison_canonical", "write_aedar_comparison_fixture",
    "install_aedar_comparison_manifest",
    "aedar_address_identity", "aedar_observed_address_type_keys",
    "combine_aedar_address_mode_facts", "aedar_comparison_content_version",
    "aedar_littoral_classification_content_version",
    "aedar_comparison_membership_rows", "aedar_comparison_part_content_hash",
    "aedar_density_class_summary_content_hash",
    "aedar_littoral_summary_content_hash", "aedar_comparison_manifest_version"
  )
  for (nom in retires) {
    expect_false(exists(nom, envir = asNamespace("lusk"), inherits = FALSE),
                 info = nom)
  }
  racine <- pkgload::pkg_path()
  for (fichier in c("R/mobilite.R", "R/ravitaillement.R",
                    "R/artefact_raccordement.R",
                    "inst/extdata/mairies_bretagne.csv",
                    "inst/extdata/matrice_temps_mairies.csv.gz")) {
    expect_false(file.exists(file.path(racine, fichier)), info = fichier)
  }
  expect_false(file.exists(file.path(racine, "..", "public", "data",
                                     "indicateurs_mobilite.parquet")))
})
