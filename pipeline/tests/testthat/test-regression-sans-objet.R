# test-regression-sans-objet ---------------------------------------------------
# LE GATE DE RÉGRESSION du fix « Sans objet » (issue #131, décision 2026-08-06).
#
# Ce que le gate certifie : les agregats population et les agregats du stock
# de logements (S7 P2 ; #1361 PR3 : plus de payload habitat) ne changent QUE par le retrait des
# lignes « Sans objet » — rien d'autre. Le fix touche la
# machinerie PARTAGÉE (lire_epci normalise le code « ZZZZZZZZZ » de la base
# INSEE en NA — sources_epci.R ; squelette_territoires refuse de fabriquer
# un EPCI fantôme — compute.R ; validate_payload §5bis inverse la règle —
# compute.R) : les trois thèmes partagent la même référence, un changement de
# squelette les affecte tous. Le gate verrouille que l'affectation se limite
# au retrait du fantôme.
#
# ⚠️ BORNE DU GATE — la forme RÉELLE du critère d'acceptation de l'issue #131
# (« payloads population/Habitat octet-pour-octet identiques à l'exception des
# lignes « Sans objet » retirées ») compare les payloads COMMITÉS avant/après
# sur les données réelles. Elle est un pas MANUEL de QA (issue #123 le note) :
# la boucle de test n'a pas data/raw (gitignoré) et les payloads commités sous
# public/ ne sont JAMAIS régénérés en test. Le gate CI-enforced d'ici est son
# SUBSTITUT FIXTURE : le MÊME delta, prouvé sur le jeu synthétique.
#
# Le delta prouvé (population comme Habitat) :
#   1. l'ANCIEN monde (entrée brute : les îles portent epci = « ZZZZZZZZZ »,
#      libellé « Sans objet ») fabriquait un EPCI fantôme dont les mesures
#      agrégées sont les sommes des îles ;
#   2. le NOUVEAU monde (entrée normalisée — ce que lire_epci produit) ne
#      fabrique AUCUN EPCI fantôme, les trois îles portent epci = null, et
#      TOUT le reste — communes, EPCIs réels, départements, région, colonnes
#      de mesure — est octet-pour-octet identique à l'ancien monde débarrassé
#      du fantôme ;
#   3. le post-change (agregats population ; agregats logement_stock) ne laisse
#      traîner nulle part « Sans objet » / « ZZZZZZZZZ » et porte les îles
#      en communes sans EPCI.
# Les lignes non-îles sont comparées au niveau de la TABLE DES TERRITOIRES du
# thème (construire_agregats_population / construire_agregats_logement_stock) : c'est
# l'intermédiaire dont dérivent les ressources v2 (#1359 PR3 : plus de
# payload de la population) — leur identité octet-pour-octet garantit celle des
# formes entières (les builders sont des fonctions pures de cette table).

# --- La matière partagée : les trois îles et la normalisation des communes ---

# Les trois îles bretonnes SANS EPCI (la base INSEE les code « ZZZZZZZZZ »).
ILES_BRETAGNE <- c("22016", "29083", "29155")

# Les îles DANS LA FORME des communes processées (la sortie d'assembler_communes
# / du reshape Habitat), à l'état BRUT de la base INSEE — epci = « ZZZZZZZZZ »,
# libellé « Sans objet » — pour simuler l'ancien monde. Valeurs synthétiques
# plausibles : chaque île porte des mesures valides (le payload doit les
# calculer, jamais les supprimer).
iles_population <- function() {
  # les îles portent désormais les colonnes par sexe (F / M) comme le fixture
  # principal — issue #390 : la structure par âge est 7 tranches × 2 sexes.
  tibble::tribble(
    ~code, ~nom, ~departement, ~epci, ~nom_epci,
    ~population, ~population_1968, ~population_precedente, ~superficie_km2,
    ~naissances, ~deces,
    ~age_lt15, ~age_15_24, ~age_25_39, ~age_40_54, ~age_55_64, ~age_65_79,
    ~age_80_plus, ~population_menages, ~menages,
    ~age_lt15_F, ~age_15_24_F, ~age_25_39_F, ~age_40_54_F, ~age_55_64_F,
    ~age_65_79_F, ~age_80_plus_F, ~age_lt15_M, ~age_15_24_M, ~age_25_39_M,
    ~age_40_54_M, ~age_55_64_M, ~age_65_79_M, ~age_80_plus_M,
    "22016", "Île-de-Bréhat", "22", "ZZZZZZZZZ", "Sans objet",
    350, 300, 340, 3.1, 2, 4, 40, 30, 50, 60, 80, 50, 40, 340, 180,
    20, 15, 25, 30, 40, 25, 20, 20, 15, 25, 30, 40, 25, 20,
    "29083", "Île-de-Sein", "29", "ZZZZZZZZZ", "Sans objet",
    260, 300, 270, 0.6, 1, 4, 25, 20, 35, 40, 60, 45, 35, 255, 140,
    13, 10, 18, 20, 30, 23, 18, 12, 10, 17, 20, 30, 22, 17,
    "29155", "Ouessant", "29", "ZZZZZZZZZ", "Sans objet",
    820, 900, 830, 15.6, 5, 12, 90, 70, 120, 140, 180, 130, 90, 800, 420,
    45, 35, 60, 70, 90, 65, 45, 45, 35, 60, 70, 90, 65, 45
  )
}

iles_logement_stock <- function() {
  tibble::tribble(
    ~code, ~nom, ~departement, ~epci, ~nom_epci,
    ~logements, ~logements_principales, ~logements_secondaires, ~logements_vacants,
    ~statut_proprietaire, ~statut_hlm, ~statut_locataire_prive,
    ~statut_loge_gratuit,
    ~bati_lt1919, ~bati_1919_1945, ~bati_1946_1970, ~bati_1971_1990,
    ~bati_1991_2005, ~bati_2006_plus,
    ~type_maison, ~type_appartement,
    # le contrat des indicateurs Habitat (le split #368) : mix → parts de
    # `logements` ; statut (4 parts) et type (2 parts) → parts des RÉSIDENCES
    # PRINCIPALES (chaque famille de comptes somme à logements_principales),
    # âge du bâti → les 6 tranches (le stock connu)
    "22016", "Île-de-Bréhat", "22", "ZZZZZZZZZ", "Sans objet",
    300, 150, 140, 10, 90, 20, 25, 15, 15, 20, 25, 20, 30, 40, 100, 50,
    "29083", "Île-de-Sein", "29", "ZZZZZZZZZ", "Sans objet",
    200, 120, 70, 10, 70, 15, 20, 15, 12, 18, 24, 18, 24, 24, 80, 40,
    "29155", "Ouessant", "29", "ZZZZZZZZZ", "Sans objet",
    450, 250, 180, 20, 150, 30, 45, 25, 25, 35, 40, 40, 50, 60, 170, 80
  )
}

# normaliser_epci_communes -----------------------------------------------------
# Le miroir COMMUNES de normaliser_epci_manquants : la normalisation RÉELLE vit
# dans lire_epci (sources_epci.R), sur la forme BASE (CODGEO/EPCI/LIBEPCI) ;
# les fixtures communes consomment SA sortie (assembler_communes a déjà
# renommé EPCI → epci, LIBEPCI → nom_epci). Appliquée à une table communes,
# elle produit exactement l'entrée que le pipeline post-change reçoit — les
# îles à epci = null, libellé tombé, le reste intouché.
normaliser_epci_communes <- function(communes) {
  communes %>%
    dplyr::mutate(
      epci = dplyr::if_else(epci == "ZZZZZZZZZ", NA_character_, epci),
      nom_epci = dplyr::if_else(is.na(epci), NA_character_, nom_epci)
    )
}

# --- 1. La machinerie partagée : lire_epci + squelette_territoires ----------

test_that("normaliser_epci_manquants : les îles passent à epci=null, les autres lignes restent octet-pour-octet", {
  base <- tibble::tribble(
    ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
    "22001", "Commune A1", "200000001", "EPCI X", "22", "53",
    "22002", "Commune D", "200000001", "EPCI X", "22", "53",
    "22016", "Île-de-Bréhat", "ZZZZZZZZZ", "Sans objet", "22", "53",
    "29083", "Île-de-Sein", "ZZZZZZZZZ", "Sans objet", "29", "53"
  )
  norm <- normaliser_epci_manquants(base)

  # les îles : le code ET le libellé tombent (une commune sans EPCI n'a pas de
  # nom d'EPCI — la garde de squelette_territoires l'exige)
  expect_true(all(is.na(norm$EPCI[norm$CODGEO %in% ILES_BRETAGNE])))
  expect_true(all(is.na(norm$LIBEPCI[norm$CODGEO %in% ILES_BRETAGNE])))
  # les autres lignes : IDENTIQUES à l'entrée brute, colonne pour colonne
  for (code in c("22001", "22002")) {
    expect_identical(
      norm[norm$CODGEO == code, ],
      base[base$CODGEO == code, ],
      info = code
    )
  }
})

test_that("squelette_territoires : le retrait du fantôme est le SEUL delta (toutes les autres lignes octet-pour-octet)", {
  brutes <- dplyr::bind_rows(
    # le fixture lit `departement` en double (« 22 ») ; la base réelle et les
    # îles le portent en caractère — on aligne le fixture (le squelette cast
    # en caractère de toute façon)
    dplyr::mutate(load_fixture(), departement = as.character(departement)),
    iles_population()
  )
  normalisees <- normaliser_epci_communes(brutes)

  ancien <- squelette_territoires(brutes)
  nouveau <- squelette_territoires(normalisees)

  # l'ancien monde fabrique le fantôme « Sans objet » ; le nouveau non
  expect_true("ZZZZZZZZZ" %in% ancien$code)
  expect_false("ZZZZZZZZZ" %in% nouveau$code)
  expect_true(any(grepl("Sans objet", ancien$nom)))
  expect_false(any(grepl("Sans objet", nouveau$nom)))

  # le delta : retirer le fantôme + passer l'epci des îles à null →
  # octet-pour-octet identique au nouveau monde
  delta <- ancien %>%
    dplyr::filter(code != "ZZZZZZZZZ") %>%
    dplyr::mutate(epci = dplyr::if_else(code %in% ILES_BRETAGNE,
                                        NA_character_, epci)) %>%
    dplyr::arrange(code)
  expect_identical(delta, nouveau %>% dplyr::arrange(code))
})

# --- 2. Le gate population ----------------------------------------------------

test_that("Population : les agregats ne changent que par le retrait du fantôme « Sans objet » (issue #131, #1359 PR3)", {
  brutes <- dplyr::bind_rows(
    dplyr::mutate(load_fixture(), departement = as.character(departement)),
    iles_population()
  )
  normalisees <- normaliser_epci_communes(brutes)

  # le delta au niveau de la TABLE DES TERRITOIRES (d'où dérivent les
  # ressources v2 — des fonctions pures de cette table) : l'ancien monde
  # moins le fantôme, epci des îles à null = le nouveau monde, octet-pour-octet
  # S4 : chaque monde reçoit SON squelette canonique (épingle = poids
  # historique du thème — le fantôme n'existe que dans l'ancien)
  ancien <- construire_agregats_population(
    brutes, squelette_canonique_depuis_communes_test(brutes,
                                                     brutes$population))
  nouveau <- construire_agregats_population(
    normalisees, squelette_canonique_depuis_communes_test(normalisees,
                                                          normalisees$population))
  delta <- ancien %>%
    dplyr::filter(code != "ZZZZZZZZZ") %>%
    dplyr::mutate(epci = dplyr::if_else(code %in% ILES_BRETAGNE,
                                        NA_character_, epci)) %>%
    dplyr::arrange(code)
  expect_identical(delta, nouveau %>% dplyr::arrange(code))

  # #1359 PR3 : la population n'a plus de payload v1 — le gate se lit sur
  # l'intermédiaire `agregats_population` (construire_agregats_population normalisées,
  # source des ressources v2), sans trace du fantôme et avec les îles en
  # communes sans EPCI (même lecture que le gate Habitat ci-dessous).
  tab <- nouveau
  expect_false(any(grepl("Sans objet|ZZZZZZZZZ", unlist(tab))))
  for (ile in ILES_BRETAGNE) {
    ligne <- tab[tab$code == ile, ]
    expect_equal(nrow(ligne), 1L, info = ile)
    expect_equal(ligne$type, "commune", info = ile)
    expect_true(is.na(ligne$epci), info = ile)
  }
  # seuls les EPCIs RÉELS existent (jamais le fantôme)
  expect_setequal(tab$code[tab$type == "epci"], c("200000001", "200000002"))
  # aucune commune n'est perdue : le fixture + les trois îles
  expect_equal(sum(tab$type == "commune"),
               nrow(load_fixture()) + length(ILES_BRETAGNE))
  # les îles portent leurs comptes (une densité calculable et un
  # millésime 1968 présent, jamais un trou de ligne)
  ile16 <- tab[tab$code == "22016", ]
  expect_true(is.finite(ile16$population / ile16$superficie_km2))
  ile55 <- tab[tab$code == "29155", ]
  expect_true(is.finite(ile55$population) && is.finite(ile55[[COL_POP_DEBUT]]))
})

# --- 3. Le gate du stock de logements -----------------------------------------
# Depuis S7 P2, le gate se lit sur `agregats_logement_stock` (les communes RP :
# le fantôme naît de la jointure EPCI des communes) ; le comportement des
# points DVF/DPE des communes sans EPCI est épinglé dans test-etendre-points.R.

test_that("Logement stock : les agregats ne changent que par le retrait du fantôme « Sans objet » (issue #131, #1361 PR3, #1424 S7 P2)", {
  fx <- load_fixture_logement()
  brutes <- dplyr::bind_rows(fx$communes, iles_logement_stock())
  normalisees <- normaliser_epci_communes(brutes)

  # le delta au niveau de la table intermédiaire du stock (squelette partagé
  # + comptes RP sommés) : identique, à l'exception du fantôme retiré
  # S4 : chaque monde reçoit SON squelette canonique (épingle =
  # logements — le fantôme n'existe que dans l'ancien)
  ancien <- construire_agregats_logement_stock(
    brutes, squelette_canonique_depuis_communes_test(
      brutes, brutes$logements))
  nouveau <- construire_agregats_logement_stock(
    normalisees, squelette_canonique_depuis_communes_test(
      normalisees, normalisees$logements))
  delta <- ancien %>%
    dplyr::filter(code != "ZZZZZZZZZ") %>%
    dplyr::mutate(epci = dplyr::if_else(code %in% ILES_BRETAGNE,
                                        NA_character_, epci)) %>%
    dplyr::arrange(code)
  expect_identical(delta, nouveau %>% dplyr::arrange(code))

  # #1361 PR3 : plus de payload v1 — le gate se lit sur l'intermédiaire
  # `agregats_logement_stock` (source des ressources v2 du stock), sans
  # trace du fantôme et avec les îles en communes sans EPCI.
  tab <- nouveau
  expect_false(any(grepl("Sans objet|ZZZZZZZZZ", unlist(tab))))
  for (ile in ILES_BRETAGNE) {
    ligne <- tab[tab$code == ile, ]
    expect_equal(nrow(ligne), 1L, info = ile)
    expect_equal(ligne$type, "commune", info = ile)
    expect_true(is.na(ligne$epci), info = ile)
  }
  # les EPCIs réels du fixture logement (200000001, 200000002), jamais le fantôme
  expect_setequal(tab$code[tab$type == "epci"],
                  c("200000001", "200000002"))
  expect_equal(sum(tab$type == "commune"),
               nrow(fx$communes) + length(ILES_BRETAGNE))
  # une île porte son stock RP (jamais un trou de ligne) : les comptes qui
  # nourrissent mix_logements sont présents et positifs.
  ile <- tab[tab$code == "22016", ]
  expect_true(ile$logements > 0 && ile$logements_principales > 0 &&
                ile$logements_secondaires >= 0 && ile$logements_vacants >= 0)
})
