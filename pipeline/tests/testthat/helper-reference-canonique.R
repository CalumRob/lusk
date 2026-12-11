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

# Seam de CACHE pour les tests de run_pipeline : ils mockent `lire_epci` avec
# leur propre base de fixture (4 communes) et vérifient des noms/ comptes
# attachés à CETTE base. Le mock du cache doit donc dériver la référence de la
# même base mockée — jamais du référentiel réel 1 202 communes. C'est un test-
# only helper : aucun producteur de production ne l'appelle.
reference_cache_seam_test <- function(cache, noms_epci_geo_api = NULL) {
  # Le mapping Geo API réel ne connaît pas les SIREN synthétiques des fixtures :
  # on garde les LIBEPCI de la base mockée (le contrat public est hors boucle).
  chemin <- file.path(dossier_extrait_cache(cache), "EPCI_au_01-01-2025.xlsx")
  # Les seams mockent souvent `lire_epci` SANS déposer le fichier : on tente
  # d'abord le lecteur (mocké ou réel), puis la base synthétique du helper
  # (jamais les lignes de faits du thème).
  base <- tryCatch(
    lire_epci(chemin),
    error = function(e) base_epci_canonique_test()
  )
  communes <- tibble::tibble(
    code = as.character(base$CODGEO),
    nom = as.character(base$LIBGEO),
    departement = as.character(base$DEP),
    epci = as.character(base$EPCI),
    nom_epci = as.character(base$LIBEPCI),
    population = rep(1, nrow(base))
  )
  reference_territoires(squelette_territoires(
    communes, poids = "population", noms_epci_geo_api = NULL
  ))
}

# #1359 PR3 : plus de défaut démographie — le thème est une entrée
# obligatoire (Démographie n'a plus de payload v1) ; les appelants passent
# explicitement theme_milieux() (thème classique restant).
compute_payload_test <- function(data, theme,
                                 vintages = NULL, noms_epci_geo_api = NULL,
                                 classes_densite = NULL,
                                 classes_littoral = NULL) {
  territoires <- theme$construire_territoires(data)
  if (!is.null(noms_epci_geo_api)) {
    territoires <- appliquer_noms_epci_geo_api(territoires, noms_epci_geo_api)
  }
  territoires <- appliquer_classifications_communales(
    territoires,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral
  )
  compute_payload(
    data, theme = theme, vintages = vintages,
    noms_epci_geo_api = noms_epci_geo_api,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral,
    reference = reference_territoires_theme_test(territoires)
  )
}

construire_payload_economie_test <- function(analytiques, base_epci, vintages,
                                             noms_epci_geo_api = NULL,
                                             classes_densite = NULL,
                                             classes_littoral = NULL) {
  territoires <- construire_territoires_economie(base_epci, analytiques)
  if (!is.null(noms_epci_geo_api)) {
    territoires <- appliquer_noms_epci_geo_api(territoires, noms_epci_geo_api)
  }
  territoires <- appliquer_classifications_communales(
    territoires,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral
  )
  construire_payload_economie(
    analytiques, base_epci, vintages,
    noms_epci_geo_api = noms_epci_geo_api,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral,
    reference = reference_territoires_theme_test(territoires)
  )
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
