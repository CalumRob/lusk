# test-squelette-canonique-agregats --------------------------------------------
# Issue #1424 S4 (shared intermediates, Q5 option A) : les agrégateurs
# couche 1b des quatre producteurs expédiés consomment le squelette
# CANONIQUE partagé (cible `squelette_canonique`, règle de pluralité
# départementale = population épinglée de la référence) au lieu de
# dériver le leur de leurs communes avec leur propre poids. La COUVERTURE
# reste celle du producteur : une commune que la source ne couvre pas
# (l'île du fixture, absente des tables producteur) reste une ligne
# canonique à mesures NA — exactement le `not_available` d'aujourd'hui.
#
# Le fixture discrimine la règle : l'EPCI X chevauche les départements
# 22 (grosse population épinglée, petit poids producteur) et 56 (petite
# population épinglée, énorme poids producteur). Chaque producteur
# pencherait pour 56 avec SON poids historique (série RP pour la population,
# logements, n_etablissements, conso) ; avec le squelette
# canonique fourni, la pluralité est celle de la référence : 22. La
# sonde réelle S0 (0 différence sur les 61 EPCI réels) rend ce
# changement byte-neutre sur données réelles.

# Le squelette canonique du fixture : la base épinglée miniature et sa
# population épinglée (l'épingle injectée de
# `squelette_territoires_canonique`). L'île 29083 (sans EPCI) est dans
# l'univers canonique et absente de toutes les tables producteur.
base_s4 <- tibble::tribble(
  ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
  "22001", "A22", "200000001", "EPCI X", "22", "53",
  "56001", "B56", "200000001", "EPCI X", "56", "53",
  "29001", "C29", "200000002", "EPCI Y", "29", "53",
  "29083", "Ile", NA_character_, NA_character_, "29", "53"
)
population_s4 <- c("22001" = 1000, "56001" = 10, "29001" = 5, "29083" = 3)
squelette_s4 <- squelette_territoires_canonique(
  base_s4,
  population = tibble::tibble(
    code_commune = names(population_s4),
    population = unname(population_s4)))

departement_epci <- function(agregats, epci) {
  agregats$departement[agregats$code == epci]
}

test_that("le squelette du fixture penche pour le 22 par la population épinglée (contrôle)", {
  expect_identical(departement_epci(squelette_s4, "200000001"), "22")
  expect_true("29083" %in% squelette_s4$code)
})

test_that("population : construire_agregats_population consomme le squelette canonique fourni", {
  communes <- tibble::tibble(
    code = c("22001", "56001", "29001"),
    nom = c("A22", "B56", "C29"),
    departement = c("22", "56", "29"),
    epci = c("200000001", "200000001", "200000002"),
    nom_epci = c("EPCI X", "EPCI X", "EPCI Y"),
    population = c(1, 9999, 7))
  for (colonne in setdiff(colonnes_population(), names(communes))) {
    communes[[colonne]] <- 0
  }

  agregats <- construire_agregats_population(communes, squelette = squelette_s4)
  # l'univers est celui du squelette canonique, dans son ordre
  expect_identical(agregats$code, squelette_s4$code)
  # la pluralité est celle de la référence (population épinglée), pas
  # celle du poids population (population RP : 9999 en 56)
  expect_identical(departement_epci(agregats, "200000001"), "22")
  # la couverture reste celle de la source : l'île canonique est une
  # ligne à mesure NA, les communes couvertes gardent leurs comptes
  expect_true(is.na(agregats$population[agregats$code == "29083"]))
  expect_identical(agregats$population[agregats$code == "56001"], 9999)
})

test_that("logement_stock : construire_agregats_logement_stock consomme le squelette canonique fourni (S7 P2)", {
  communes <- tibble::tibble(
    code = c("22001", "56001", "29001"),
    nom = c("A22", "B56", "C29"),
    departement = c("22", "56", "29"),
    epci = c("200000001", "200000001", "200000002"),
    nom_epci = c("EPCI X", "EPCI X", "EPCI Y"))
  for (colonne in COLONNES_LOGEMENT_STOCK) communes[[colonne]] <- 0
  communes$logements <- c(1, 9999, 7)

  agregats <- construire_agregats_logement_stock(communes,
                                                 squelette = squelette_s4)
  expect_identical(agregats$code, squelette_s4$code)
  # pluralité canonique (22), pas le poids logements (9999 en 56)
  expect_identical(departement_epci(agregats, "200000001"), "22")
  expect_true(is.na(agregats$logements[agregats$code == "29083"]))
  expect_identical(agregats$logements[agregats$code == "56001"], 9999)
})

test_that("prix_dvf/dpe : les agrégats de points consomment le squelette canonique fourni (S7 P2)", {
  transactions <- tibble::tibble(
    code_commune = character(), departement = character(),
    annee = character(), valeur_fonciere = numeric(),
    surface_reelle_bati = numeric())
  agregats_prix <- construire_agregats_prix_dvf(transactions,
                                                squelette = squelette_s4)
  expect_identical(agregats_prix$code, squelette_s4$code)
  expect_identical(departement_epci(agregats_prix, "200000001"), "22")
  expect_true(all(agregats_prix$prix_m2_n == 0L))

  dpe_vide <- tibble::tibble(
    code_insee_ban = character(), etiquette_dpe = character(),
    poids = numeric())
  agregats_dpe <- construire_agregats_dpe(dpe_vide, squelette = squelette_s4)
  expect_identical(agregats_dpe$code, squelette_s4$code)
  expect_identical(departement_epci(agregats_dpe, "200000001"), "22")
  expect_true(all(agregats_dpe$dpe_n == 0))
})

test_that("ex-milieux : construire_agregats_enaf et construire_agregats_artificialisation consomment le squelette canonique, couverture Cerema inchangée", {
  identite <- tibble::tibble(
    code = c("22001", "56001", "29001"),
    nom = c("A22", "B56", "C29"),
    departement = c("22", "56", "29"),
    epci = c("200000001", "200000001", "200000002"),
    nom_epci = c("EPCI X", "EPCI X", "EPCI Y"))
  brut_conso <- dplyr::bind_cols(identite, tibble::tibble(
    consoenaf_couvert = TRUE,
    surfcom2025 = 100,
    naf11art25 = c(1, 9999, 7)))
  bracket <- tibble::tibble(
    code = identite$code,
    pop_debut = 10, pop_fin = 20,
    millesime_debut = 2017L, millesime_fin = 2023L)
  brut_etats <- dplyr::bind_cols(identite, tibble::tibble(
    artif_m2 = 10, artif_m3 = 20))

  agregats_enaf <- construire_agregats_enaf(brut_conso, bracket,
                                            squelette = squelette_s4)
  agregats_artif <- construire_agregats_artificialisation(
    brut_etats, bracket, squelette = squelette_s4)
  expect_identical(agregats_enaf$code, squelette_s4$code)
  expect_identical(agregats_artif$code, squelette_s4$code)
  # pluralité canonique (22), pas le poids ex-milieux (conso : 56)
  expect_identical(departement_epci(agregats_enaf, "200000001"), "22")
  expect_identical(departement_epci(agregats_artif, "200000001"), "22")
  # l'île hors couverture Cerema reste une ligne canonique à mesures
  # NA (conso ET états) — jamais rattachee, jamais mesurée (Q6-A)
  ile_enaf <- agregats_enaf[agregats_enaf$code == "29083", ]
  ile_artif <- agregats_artif[agregats_artif$code == "29083", ]
  expect_true(is.na(ile_enaf$naf11art25) && is.na(ile_enaf$conso_fenetre))
  expect_true(is.na(ile_artif$artif_m2))
})

test_that("blocs SIRENE/Flores/RP : les construire_agregats_* consomment le squelette canonique fourni (#1424 S7 P3)", {
  # Le bloc éco porte le cas discriminant historique (le poids
  # n_etablissements SIRENE penche pour 56, l'épingle canonique pour 22) ;
  # les trois autres blocs consomment le même squelette en argument.
  sirene <- tibble::tibble(
    commune = c("22001", "56001"),
    activity_code = c("37.00Z", "37.00Z"),
    activity_label = c("Assainissement", "Assainissement"),
    value = c(1L, 9999L))
  flores_a88 <- tibble::tibble(
    commune = c("22001", "56001"),
    activity_code = c("01", "01"),
    measure = c("effectifs_salaries", "effectifs_salaries"),
    value = c(3, 4),
    statut_observation = c("A", "A"))
  rp_chomage <- tibble::tibble(
    commune = rep(c("22001", "56001"), each = 3),
    departement = rep(c("22", "56"), each = 3),
    measure = rep(c("chomeurs", "actifs_occupes", "population_active"), 2),
    value = c(1, 9, 10, 2, 18, 20))

  agregats <- construire_agregats_eco_activites(
    sirene, base_s4, squelette = squelette_s4)
  expect_identical(sort(agregats$code), sort(squelette_s4$code))
  # pluralité canonique (22), pas le poids SIRENE (n_etablissements : 56)
  expect_identical(departement_epci(agregats, "200000001"), "22")
  # l'île canonique est une ligne de l'agrégat (complétée depuis la base)
  expect_true("29083" %in% agregats$code)

  for (bloc in list(
    construire_agregats_structure_etablissements(sirene, base_s4,
                                                 squelette = squelette_s4),
    construire_agregats_effectifs_salaries(
      list(flores_a88 = flores_a88), base_s4, squelette = squelette_s4),
    construire_agregats_chomage(rp_chomage, base_s4,
                                squelette = squelette_s4))) {
    expect_identical(sort(bloc$code), sort(squelette_s4$code))
    expect_identical(departement_epci(bloc, "200000001"), "22")
  }
})

test_that("la référence canonique consomme un squelette préconstruit (cible squelette_canonique du graphe)", {
  reference <- reference_territoires_canonique(base_s4, squelette = squelette_s4)
  attendu <- squelette_s4$departement[match(reference$territoire,
                                            squelette_s4$code)]
  expect_identical(reference$departement, attendu)
  expect_identical(departement_epci(
    dplyr::transmute(reference, code = territoire, departement = departement),
    "200000001"), "22")
})

test_that("aucun agrégateur producteur ne rappelle squelette_territoires( — le canonique est l'unique source de pluralité (#1424 S4)", {
  racine <- pkgload::pkg_path()
  # Hors périmètre, délibérément : Mobilité (theme_mobilite.R,
  # construire_territoires_mobilite) migre sous #1363, et
  # reference_territoires_canonique.R est LE site unique autorisé
  # (avec la définition dans compute.R).
  for (fichier in c("agregats_logement_stock.R", "agregats_prix_dvf.R",
                    "agregats_dpe.R", "agregats_population.R",
                    "agregats_eco_activites.R",
                    "agregats_structure_etablissements.R",
                    "agregats_effectifs_salaries.R", "agregats_chomage.R",
                    "agregats_enaf.R", "agregats_artificialisation.R")) {
    lignes <- readLines(file.path(racine, "R", fichier), encoding = "UTF-8")
    code <- lignes[!grepl("^\\s*#", lignes)]
    expect_false(any(grepl("squelette_territoires\\s*\\(", code)),
                 info = fichier)
  }
  # chaque agrégateur prend le squelette canonique en argument requis
  # (le graphe le passe toujours — cible `squelette_canonique`)
  for (agregateur in c("construire_agregats_logement_stock",
                       "construire_agregats_prix_dvf", "construire_agregats_dpe",
                       "construire_agregats_population",
                       "construire_agregats_eco_activites",
                       "construire_agregats_structure_etablissements",
                       "construire_agregats_effectifs_salaries",
                       "construire_agregats_chomage",
                       "construire_agregats_enaf",
                       "construire_agregats_artificialisation")) {
    expect_true(
      "squelette" %in% names(formals(getFromNamespace(agregateur, "lusk"))),
      info = agregateur)
  }
  # contrôle positif : la définition et l'unique appel vivent dans les
  # deux fichiers du squelette partagé/canonique
  compute <- readLines(file.path(racine, "R", "compute.R"), encoding = "UTF-8")
  expect_true(any(grepl("squelette_territoires <- function", compute,
                        fixed = TRUE)))
  reference <- readLines(
    file.path(racine, "R", "reference_territoires_canonique.R"),
    encoding = "UTF-8")
  code_reference <- reference[!grepl("^\\s*#", reference)]
  expect_true(any(grepl("squelette_territoires\\s*\\(", code_reference)))
})
