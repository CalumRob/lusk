# helper-reference-canonique ---------------------------------------------------
# TEST ONLY. Ces helpers ne sont JAMAIS appelés par le pipeline de production :
# les producteurs réels exigent la dimension canonique (#1057). Ils fournissent
# aux fixtures bornées l'ancienne référence « dérivée des lignes du thème »,
# désormais interdite hors de ce répertoire de tests. Le nom _test explicite
# rend tout appel accidentel depuis R/ visible en revue.

reference_territoires_theme_test <- function(territoires) {
  reference_territoires(territoires)
}

# La référence mini d'un thème publiée en forme v2 (fichier) : les neuf
# colonnes de classification posées à valeur constante (densité, littoral,
# sept appartenances #1397) — l'adaptateur v2 les exige (R4, #1358), ce
# sont des faits de la référence mini, pas du thème. UN seul endroit les
# pose pour toutes les fixtures de thème (démographie et habitat) :
# jamais recopiées par fichier de test.
reference_v2_theme_test <- function(agregats, repertoire) {
  ref <- reference_territoires_theme_test(agregats)
  ref$classe_densite_code <- ifelse(ref$type == "commune", "5",
                                    NA_character_)
  ref$littoral_code <- ifelse(ref$type == "commune", "NC",
                              NA_character_)
  # #1397 PR1 : constantes sur les communes, NA ailleurs (ZE sans catégorie).
  ref$aav_id <- ifelse(ref$type == "commune", "042", NA_character_)
  ref$aav_category_code <- ifelse(ref$type == "commune", "20",
                                  NA_character_)
  ref$uu_id <- ifelse(ref$type == "commune", "29301", NA_character_)
  ref$uu_category_code <- ifelse(ref$type == "commune", "C",
                                 NA_character_)
  ref$bv_id <- ifelse(ref$type == "commune", "29019", NA_character_)
  ref$bv_category_code <- ifelse(ref$type == "commune", "00",
                                  NA_character_)
  ref$ze_id <- ifelse(ref$type == "commune", "5303", NA_character_)
  # #1399 PR1 : les communes mini portent les codes zonage ci-dessus —
  # la référence mini pose donc leurs lignes zonage (≥1 membre chacune),
  # dérivées des codes posés, jamais d'une seconde liste.
  lignes_zones <- do.call(dplyr::bind_rows, lapply(
    Filter(function(d) !is.na(d$niveau), ZONAGES_APPARTENANCE),
    function(d) {
      codes <- unique(ref[[d$colonne_sortie_id]][ref$type == "commune"])
      codes <- codes[!is.na(codes)]
      ligne <- ref[0, , drop = FALSE]
      ligne[rep(1L, length(codes)), ] <- NA_character_
      ligne$territoire <- codes
      ligne$type <- d$niveau
      ligne$nom <- paste0("Zonage fixture ", codes)
      ligne
    }))
  ref <- dplyr::bind_rows(ref, lignes_zones)
  ecrire_reference_v2(reference_v2_depuis_canonique(ref),
                      repertoire = repertoire)
}

# Une base EPCI synthétique couvrant EXACTEMENT l'univers communal épinglé.
# Les deux îles n'ont pas d'EPCI ; les communes des fixtures gardent leurs
# SIREN (les faits les citent). Sert aux seams de run_pipeline qui ne déposent
# pas les épingles réelles dans leur cache temporaire.
pop_canonique_test <- function() {
  readr::read_csv(
    testthat::test_path("..", "..", "inst", "extdata",
                        "population_communes_2023.csv"),
    col_types = readr::cols(.default = readr::col_character()),
    show_col_types = FALSE
  )
}

base_epci_canonique_test <- function() {
  pop <- pop_canonique_test()
  codes <- pop$code_commune
  dep <- substr(codes, 1L, 2L)
  sans_epci <- codes %in% c("29083", "29084")
  epci_fixture <- c(
    "22001" = "200000001", "22002" = "200000001",
    "29001" = "200000002", "29002" = "200000002", "29003" = "200000002",
    "35001" = "200000003", "56001" = "200000003"
  )
  nom_epci_fixture <- c(
    "200000001" = "EPCI X", "200000002" = "EPCI Y", "200000003" = "EPCI Z"
  )
  epci <- ifelse(sans_epci, NA_character_,
                 ifelse(codes %in% names(epci_fixture),
                        unname(epci_fixture[codes]), paste0("2", dep, "000001")))
  nom_epci <- ifelse(sans_epci, NA_character_,
                     ifelse(epci %in% names(nom_epci_fixture),
                            unname(nom_epci_fixture[epci]), paste0("EPCI ", dep)))
  tibble::tibble(
    CODGEO = codes, LIBGEO = paste0("Commune ", codes),
    EPCI = epci, LIBEPCI = nom_epci, DEP = dep, REG = "53"
  )
}

# La référence canonique SYNTHÉTIQUE (sans classifications — la forme de
# transition est valide) utilisée par les seams de run_pipeline bornés.
reference_canonique_minimale_test <- function() {
  reference_territoires_canonique(base_epci_canonique_test())
}

# Issue #1424 S4 : le squelette canonique d'un fixture — bâti depuis les
# communes du fixture (la forme `code/nom/departement/epci/nom_epci`
# des tables couche 1) avec l'épingle injectée `poids`. Les tests
# d'agrégateurs passent le POIDS HISTORIQUE du thème comme épingle
# (population RP, logements, conso) : le squelette obtenu est alors
# octet-pour-octet celui que le thème dérivait avant S4, et leurs
# assertions restent inchangées — seul le passage par le canonique
# change.
squelette_canonique_depuis_communes_test <- function(communes, poids = NULL,
                                                     noms_epci_geo_api = NULL) {
  base <- tibble::tibble(
    CODGEO = as.character(communes$code), LIBGEO = communes$nom,
    EPCI = as.character(communes$epci), LIBEPCI = communes$nom_epci,
    DEP = as.character(communes$departement), REG = "53")
  squelette_canonique_depuis_base_test(base, poids = poids,
                                       noms_epci_geo_api = noms_epci_geo_api)
}

# Même squelette depuis une base déjà dans la forme de `lire_epci`
# (CODGEO/LIBGEO/EPCI/LIBEPCI/DEP — les fixtures économie).
squelette_canonique_depuis_base_test <- function(base_epci, poids = NULL,
                                                 noms_epci_geo_api = NULL) {
  if (is.null(poids)) poids <- rep(1, nrow(base_epci))
  squelette_territoires_canonique(
    base_epci,
    population = tibble::tibble(
      code_commune = as.character(base_epci$CODGEO),
      population = as.numeric(poids)),
    noms_epci_geo_api = noms_epci_geo_api)
}

construire_payload_mobilite_test <- function(analytiques, base_epci, vintages,
                                             noms_epci_geo_api = NULL,
                                             classes_densite = NULL,
                                             classes_littoral = NULL) {
  territoires <- construire_territoires_mobilite(
    base_epci, analytiques,
    noms_epci_geo_api = noms_epci_geo_api,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral
  )
  construire_payload_mobilite(
    analytiques, base_epci, vintages,
    noms_epci_geo_api = noms_epci_geo_api,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral,
    reference = reference_territoires_theme_test(territoires)
  )
}
