# test-brut-faits-registre -------------------------------------------------------
# Issue #1462 : les builders de brut ne lisent plus le registre des sources à
# l'exécution. `targets` hashe toute fonction qu'une commande atteint
# (transitivement, corps ET défauts des formals) : un builder qui atteint
# `sources_registre()` — via `sources_pour()` — rejoue dès qu'UNE ligne du
# registre change, même une source qu'il ne lit pas. Les faits du registre
# dont un brut a besoin (chemins résolus, pin AEDAR, manifeste OCS-GE courant)
# sont désormais figés À LA CONSTRUCTION du graphe et passés en arguments
# littéraux, comme les cibles d'extraction passent leurs symboles.

# reach_fonctions ----------------------------------------------------------------
# La clôture des fonctions du namespace lusk atteintes depuis `depart` :
# codetools::findGlobals, la même marche que le hash d'imports de targets
# (l'audit de E:\Temp\opencode\volume-probe\1363\registry_reach.R, recopié ici
# pour que le test ne dépende d'aucun fichier hors du dépôt).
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

test_that("aucun builder de brut n'atteint sources_registre() (#1462)", {
  builders <- unique(unlist(lapply(registre_agregats(),
                                   function(e) e$brut_builder)))
  # les trois relais partagés sont aussi des cibles brut du graphe, câblées
  # hors registre_agregats() (entrees_agregats_mobilite, _targets.R)
  relais <- c("construire_brut_communes_limites",
              "construire_brut_parkings_osm",
              "construire_brut_stations_service")
  for (b in c(builders, relais)) {
    expect_false("sources_registre" %in% reach_fonctions(b), info = b)
  }
})

# grappes_brut_commandes ---------------------------------------------------------
# Les commandes construites par le graphe pour CHAQUE cible brut (les bruts du
# registre_agregats() et les trois relais partagés) — la même fabrique que
# _targets.R, chargée pièce par pièce.
grappes_brut_commandes <- function(cache = "data/raw") {
  env <- charger_pieces_graphe(c("symbole_fichier", "grappe_couche1",
                                 "entrees_agregats_mobilite"))
  env$tar_target_raw <- targets::tar_target_raw
  env$tar_cue <- targets::tar_cue
  env$getFromNamespace <- getFromNamespace
  for (nom in c("suffixe_source_cible", "faits_registre_brut",
                "MANIFEST_COMMUNES_LIMITES", "MANIFEST_OSM_RESEAUX",
                "MANIFEST_BPE_B316")) {
    assign(nom, getFromNamespace(nom, "lusk"), envir = env)
  }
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

test_that("les commandes de brut ne changent que sur une ligne qu'elles déclarent (#1462)", {
  lignes_reelles <- sources_registre()
  reference <- grappes_brut_commandes()
  # les bruts du registre ET les trois relais partagés sont bien comparés
  expect_true(all(c("brut_reseaux_osm", "brut_surface_routiere",
                    "brut_offre_tc", "brut_amenagements_cyclables",
                    "brut_stationnement", "brut_bornes",
                    "brut_membres_programmes", "brut_artificialisation",
                    "brut_mobilite", "brut_communes_limites",
                    "brut_parkings_osm", "brut_stations_service") %in%
                    names(reference)))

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
  expect_identical(names(apres_ligne), names(reference))
  changees <- names(reference)[
    !vapply(names(reference),
            function(n) identical(reference[[n]], apres_ligne[[n]]), logical(1))]
  expect_identical(changees, "brut_membres_programmes")
  expect_true(grepl("liste-acv-com2025-1462.csv",
                    apres_ligne[["brut_membres_programmes"]], fixed = TRUE))
})
