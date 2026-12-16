# test-brut-faits-registre -------------------------------------------------------
# Issue #1462 : les builders de brut ne lisent plus le registre des sources à
# l'exécution. `targets` hashe toute fonction qu'une commande atteint
# (transitivement, corps ET défauts des formals) : un builder qui atteint
# `sources_registre()` — via `sources_pour()` — rejoue dès qu'UNE ligne du
# registre change, même une source qu'il ne lit pas. Les faits du registre
# dont un brut a besoin (chemins résolus, pin AEDAR, manifeste OCS-GE) sont
# figés À LA CONSTRUCTION du graphe et passés en arguments littéraux, comme
# les cibles d'extraction passent leurs symboles.

# reach_fonctions / reach_manifestes ---------------------------------------------
# La clôture des fonctions du namespace lusk atteintes depuis `depart` :
# codetools::findGlobals, la même marche que le hash d'imports de targets
# (l'audit de E:\Temp\opencode\volume-probe\1363\registry_reach.R, recopié ici
# pour que le test ne dépende d'aucun fichier hors du dépôt). `reach_manifestes`
# collecte AUSSI les lectures directes de fragments `MANIFEST_*` (variables de
# findGlobals) : c'est l'angle mort de la marche fonctions-seules — un second
# résolveur id->fichier lisant un fragment au lieu de `sources_pour()` y
# échappait (gpkg_ocsge_trouve avant la revue de #1467).
reach_fonctions <- function(depart, ns = asNamespace("lusk")) {
  fonctions <- Filter(function(n) is.function(get(n, ns)),
                      ls(ns, all.names = TRUE))
  vus <- character(0)
  a_voir <- depart
  while (length(a_voir)) {
    f <- a_voir[[1L]]
    a_voir <- a_voir[-1L]
    if (f %in% vus) next
    vus <- c(vus, f)
    appels <- codetools::findGlobals(get(f, ns), merge = FALSE)$functions
    a_voir <- c(a_voir, setdiff(intersect(appels, fonctions), vus))
  }
  vus
}

reach_manifestes <- function(depart, ns = asNamespace("lusk")) {
  objets <- ls(ns, all.names = TRUE)
  fonctions <- Filter(function(n) is.function(get(n, ns)), objets)
  fragments <- grep("^MANIFEST_", objets, value = TRUE)
  fragments <- fragments[
    !vapply(fragments, function(n) is.function(get(n, ns)), logical(1))]
  vus <- character(0)
  a_voir <- depart
  lus <- character(0)
  while (length(a_voir)) {
    f <- a_voir[[1L]]
    a_voir <- a_voir[-1L]
    if (f %in% vus) next
    vus <- c(vus, f)
    glob <- codetools::findGlobals(get(f, ns), merge = FALSE)
    a_voir <- c(a_voir, setdiff(intersect(glob$functions, fonctions), vus))
    lus <- c(lus, intersect(glob$variables, fragments))
  }
  sort(unique(lus))
}

# Les trois relais partagés sont aussi des cibles brut du graphe, câblées hors
# registre_agregats() (entrees_agregats_mobilite, _targets.R).
relais_bruts <- c("construire_brut_communes_limites",
                  "construire_brut_parkings_osm",
                  "construire_brut_stations_service")

builders_bruts <- function() {
  unique(c(unlist(lapply(registre_agregats(), function(e) e$brut_builder)),
           relais_bruts))
}

test_that("aucun builder de brut n'atteint sources_registre() (#1462)", {
  for (b in builders_bruts()) {
    expect_false("sources_registre" %in% reach_fonctions(b), info = b)
  }
})

# Socle PRÉEXISTANT (relevé avant #1467, resserré par #1473) des lectures
# directes de fragments MANIFEST_* sur un chemin de brut — aucune n'est une
# résolution id->fichier : le résolveur unique est `sources_pour()`, appelé à
# la construction par `faits_registre_brut()` (#1462). #1473 a fait passer
# par ses faits `fichier_<id>` les quatre derniers bruts qui lisaient
# `MANIFEST_X$fichier` : subventions, DPE et DVF sortent du socle ; SIRENE
# n'y reste que pour son contrat de normalisation (champs ODS, source,
# vintage, dates), jamais pour un chemin. Toute lecture NOUVELLE (ou de
# chemin) échoue : l'égalité exacte est épinglée.
manifestes_preexistants <- list(
  # message d'erreur de lire_communes_limites : URL du WFS
  construire_brut_communes_limites = "MANIFEST_COMMUNES_LIMITES",
  construire_brut_etats_ocsge = "MANIFEST_COMMUNES_LIMITES",
  # métadonnées source_id/vintage des assembleurs (défauts des formals)
  construire_brut_flores = "MANIFEST_FLORES",
  construire_brut_rp_chomage = "MANIFEST_RP_CHOMAGE",
  # contrat de normalisation SIRENE (champs ODS, source, vintage, dates) :
  # le chemin du fichier vient désormais du fait `fichier_sirene_snapshot`
  # (#1473) — le fragment n'est plus lu pour résoudre un fichier
  construire_sirene_normalise = "MANIFEST_SIRENE"
)

test_that("aucun builder de brut ne lit un fragment MANIFEST_* hors socle préexistant (#1462/#1473)", {
  for (b in builders_bruts()) {
    attendus <- manifestes_preexistants[[b]]
    if (is.null(attendus)) attendus <- character(0)
    expect_identical(reach_manifestes(b), sort(attendus), info = b)
  }
})

# env_graphe_brut ----------------------------------------------------------------
# La fabrique du graphe (grappe_couche1, entrees_agregats_mobilite) chargée
# pièce par pièce depuis _targets.R, avec les définitions de production des
# fonctions du paquet qu'elle appelle et les constantes MANIFEST qu'elle lit.
env_graphe_brut <- function() {
  env <- charger_pieces_graphe(c("symbole_fichier", "grappe_couche1",
                                 "entrees_agregats_mobilite"))
  env$tar_target_raw <- targets::tar_target_raw
  env$tar_cue <- targets::tar_cue
  env$getFromNamespace <- getFromNamespace
  for (nom in c("MANIFEST_COMMUNES_LIMITES", "MANIFEST_OSM_RESEAUX",
                "MANIFEST_BPE_B316")) {
    assign(nom, getFromNamespace(nom, "lusk"), envir = env)
  }
  env
}

# grappes_brut_commandes ---------------------------------------------------------
# Les commandes construites par le graphe pour CHAQUE cible brut (les bruts du
# registre_agregats() et les trois relais partagés).
grappes_brut_commandes <- function(cache = "data/raw", env = env_graphe_brut()) {
  commandes <- character(0)
  for (entree in registre_agregats()) {
    grappe <- env$grappe_couche1(entree, mode = "full", cache = cache)
    brut <- grappe[[1L]]
    commandes[[brut$settings$name]] <-
      paste(deparse(brut$command$expr), collapse = "\n")
  }
  for (cible in env$entrees_agregats_mobilite(cache = cache)) {
    commandes[[cible$settings$name]] <-
      paste(deparse(cible$command$expr), collapse = "\n")
  }
  commandes[order(names(commandes))]
}

avec_registre_sources <- function(lignes, code) {
  testthat::local_mocked_bindings(
    sources_registre = function() lignes,
    .package = "lusk")
  force(code)
}

# commandes_changees : les noms des commandes dont le texte diffère entre deux
# jeux de commandes (même ensemble de noms).
commandes_changees <- function(reference, apres) {
  stopifnot(identical(names(reference), names(apres)))
  names(reference)[
    !vapply(names(reference),
            function(n) identical(reference[[n]], apres[[n]]), logical(1))]
}

test_that("les commandes de brut ne changent que sur une ligne qu'elles déclarent (#1462)", {
  lignes_reelles <- sources_registre()
  reference <- grappes_brut_commandes()
  # les bruts du registre ET les trois relais partagés sont bien comparés
  expect_true(all(c("brut_reseaux_osm", "brut_surface_routiere",
                    "brut_offre_tc", "brut_amenagements_cyclables",
                    "brut_stationnement", "brut_bornes",
                    "brut_membres_programmes", "brut_artificialisation",
                    "brut_communes_limites",
                    "brut_parkings_osm", "brut_stations_service") %in%
                    names(reference)))
  expect_false("brut_mobilite" %in% names(reference))
  # #1467 : le manifeste OCS-GE est un appel `tibble::tibble(...)` dans la
  # commande — le texte du manifeste est une commande fidèle, évaluable
  expect_true(grepl("tibble::tibble(", reference[["brut_surface_routiere"]],
                    fixed = TRUE))
  expect_true(grepl("tibble::tibble(", reference[["brut_artificialisation"]],
                    fixed = TRUE))
  expect_false(grepl("manifest_ocsge = list(", reference[["brut_surface_routiere"]],
                     fixed = TRUE))

  # (1) une ligne factice que personne ne déclare : AUCUNE commande de brut
  # ne bouge (avant #1462, tous les bruts qui atteignaient sources_registre
  # rejouaient)
  factice <- lignes_reelles[1L, , drop = FALSE]
  factice$id <- "source_factice_1462"
  factice$fichier <- "source-factice-1462.bin"
  augmentee <- dplyr::bind_rows(lignes_reelles, factice)
  avec_registre_sources(augmentee, {
    apres <- grappes_brut_commandes()
  })
  expect_identical(apres, reference)

  # (2) une ligne déclarée par UN seul brut (acv -> membres_programmes) :
  # seule SA commande change (le chemin résolu est un littéral du graphe)
  modifiee <- lignes_reelles
  modifiee$fichier[modifiee$id == "acv"] <- "liste-acv-com2025-1462.csv"
  avec_registre_sources(modifiee, {
    apres_ligne <- grappes_brut_commandes()
  })
  changees <- commandes_changees(reference, apres_ligne)
  expect_identical(changees, "brut_membres_programmes")
  expect_true(grepl("liste-acv-com2025-1462.csv",
                    apres_ligne[["brut_membres_programmes"]], fixed = TRUE))

  # (2bis) un pin change (sha256 de aedar_adresses) : seuls les bruts qui le
  # déclarent changent — brut_offre_tc et le seam v1 brut_mobilite
  modifiee_pin <- lignes_reelles
  modifiee_pin$sha256[modifiee_pin$id == "aedar_adresses"] <-
    paste(rep("a", 64L), collapse = "")
  avec_registre_sources(modifiee_pin, {
    apres_pin <- grappes_brut_commandes()
  })
  expect_identical(commandes_changees(reference, apres_pin),
                   "brut_offre_tc")

  # #1363 PR4 : un pin d'agrégat AEDAR change (sha256 de aedar_aggregate_epci) :
  # seul le brut qui le déclare change — brut_aedar_agregats.
  modifiee_pin_aedar <- lignes_reelles
  modifiee_pin_aedar$sha256[
    modifiee_pin_aedar$id == "aedar_aggregate_epci"] <-
    paste(rep("b", 64L), collapse = "")
  avec_registre_sources(modifiee_pin_aedar, {
    apres_pin_aedar <- grappes_brut_commandes()
  })
  expect_identical(commandes_changees(reference, apres_pin_aedar),
                   "brut_aedar_agregats")

  # (2ter) une ligne OCS-GE change (fichier de ocsge_artificialisation_22_2025) :
  # seuls les bruts qui la déclarent changent — brut_artificialisation (les onze
  # lignes OCS-GE) et brut_surface_routiere / brut_mobilite (les quatre
  # courantes, sous-ensemble du même fait `manifest_ocsge`)
  modifiee_ocsge <- lignes_reelles
  modifiee_ocsge$fichier[modifiee_ocsge$id == "ocsge_artificialisation_22_2025"] <-
    "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D022_2025-01-01-1462.7z"
  avec_registre_sources(modifiee_ocsge, {
    apres_ocsge <- grappes_brut_commandes()
  })
  expect_identical(commandes_changees(reference, apres_ocsge),
                   c("brut_artificialisation", "brut_surface_routiere"))
})

test_that("les quatre bruts #1473 reçoivent leurs chemins en faits littéraux du registre", {
  commandes <- grappes_brut_commandes()
  propre <- function(nom) gsub("\\s+", "", commandes[[nom]])
  attendu <- function(ids) {
    vapply(ids, function(id) {
      paste0("fichier_", suffixe_source_cible(id), "=\"",
             file.path("data/raw", sources_pour(id)$fichier[[1L]]), "\"")
    }, character(1))
  }
  cas <- list(
    brut_subventions = registre_agregats()[["subventions"]]$sources,
    brut_dpe = registre_agregats()[["dpe"]]$sources,
    brut_sirene = registre_agregats()[["eco_activites"]]$sources,
    brut_prix_dvf = registre_agregats()[["prix_dvf"]]$sources
  )
  for (nom in names(cas)) {
    for (fait in attendu(cas[[nom]])) {
      expect_true(grepl(fait, propre(nom), fixed = TRUE),
                  info = paste(nom, fait))
    }
  }
  # chaque ligne du registre que CES bruts déclarent ne déplace que SA
  # commande — son chemin est un littéral figé à la construction
  lignes_reelles <- sources_registre()
  reference <- commandes
  for (cas_ligne in list(
    list(id = "dpe_35", brut = "brut_dpe"),
    list(id = "subventions_scdl", brut = "brut_subventions"),
    list(id = "sirene_snapshot", brut = "brut_sirene"),
    list(id = "dvf_2025_dep56", brut = "brut_prix_dvf"))) {
    modifiee <- lignes_reelles
    modifiee$fichier[modifiee$id == cas_ligne$id] <-
      paste0("autre-", cas_ligne$id, ".bin")
    avec_registre_sources(modifiee, {
      apres <- grappes_brut_commandes()
    })
    expect_identical(commandes_changees(reference, apres), cas_ligne$brut,
                     info = cas_ligne$id)
  }
})

test_that("un pin SHA-256 mal formé refuse à la construction des faits (#1462/#1467)", {
  lignes <- sources_registre()
  lignes$sha256[lignes$id == "aedar_adresses"] <- "abc"
  avec_registre_sources(lignes, {
    expect_error(
      faits_registre_brut(registre_agregats()$offre_tc, cache = "data/raw"),
      "pin SHA-256 de la source aedar_adresses invalide")
  })
})

test_that("un fait manquant refuse à la construction, grappe comme relais partagé (#1462)", {
  env <- env_graphe_brut()
  faits_reels <- faits_registre_brut
  # 1) un résolveur qui ne rend AUCUN fait : le refus nommé tombe sur le
  # premier relais (jamais un argument NULL passé en silence)
  env$faits_registre_brut <- function(entree, cache = "data/raw") list()
  expect_error(
    env$entrees_agregats_mobilite(cache = "data/raw"),
    "construire_brut_communes_limites.*fichier_communes_limites")
  # 2) un seul relais privé de SON fait : le refus le nomme, lui
  for (cas in list(
    list(id = "osm_reseaux", builder = "construire_brut_parkings_osm",
         formel = "fichier_osm_reseaux"),
    list(id = "bpe_b316", builder = "construire_brut_stations_service",
         formel = "fichier_bpe_b316"))) {
    env$faits_registre_brut <- function(entree, cache = "data/raw") {
      if (identical(entree$sources_brut, cas$id)) return(list())
      faits_reels(entree, cache)
    }
    expect_error(
      env$entrees_agregats_mobilite(cache = "data/raw"),
      paste0(cas$builder, ".*", cas$formel))
  }
  # 3) grappe_couche1 : le même refus nommé
  env$faits_registre_brut <- function(entree, cache = "data/raw") list()
  expect_error(
    env$grappe_couche1(registre_agregats()$reseaux, mode = "full",
                       cache = "data/raw"),
    "construire_brut_reseaux_osm.*fichier_osm_reseaux")
})
