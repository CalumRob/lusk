# agregats_eco_activites — bloc éco EGSS, sources et vintages transverses -----
# Issue #1424 S7 P3 : l'ancien bundle économie est scindé en quatre
# agrégats. Ce fichier épingle (a) le transverse hérité de
# test-theme-economie.R (sous-ensembles de sources des quatre entrées —
# union = les 4 ids de l'ancien bundle, SIRENE partagé — et dates de
# vintages par source, jamais alignées), (b) les comptes du bloc éco
# portés des tests du bundle (valeurs à la main sur le fixture partagé
# helper-fixture-agregats.R), et (c) les cas discernants de la scission :
# squelette divergent (refus nommant le code) et commune présente à NA
# (le remplissage ne vaut que pour les absentes).

test_that("les quatre entrées déclarent les fragments, union = ancien bundle, SIRENE partagé", {
  agregats <- registre_agregats()
  expect_identical(agregats[["eco_activites"]]$sources, "sirene_snapshot")
  expect_identical(agregats[["structure_etablissements"]]$sources,
                   "sirene_snapshot")
  expect_identical(agregats[["effectifs_salaries"]]$sources,
                   c("flores_a38", "flores_a88"))
  expect_identical(agregats[["chomage"]]$sources, "rp_chomage")

  # L'union (sans le doublon SIRENE partagé) égale les 4 ids de l'ancien
  # bundle, dans l'ordre des fragments.
  ids_union <- unique(c(agregats[["eco_activites"]]$sources,
                        agregats[["structure_etablissements"]]$sources,
                        agregats[["effectifs_salaries"]]$sources,
                        agregats[["chomage"]]$sources))
  expect_identical(ids_union,
                   c("sirene_snapshot", "flores_a38", "flores_a88",
                     "rp_chomage"))
  m <- sources_pour(ids_union)
  expect_s3_class(m, "tbl_df")
  expect_equal(nrow(m), length(unique(m$id)))
  expect_equal(anyDuplicated(m$fichier), 0L)
  expect_true(all(c("id", "source", "url", "fichier", "vintage",
                    "date_reference", "date_publication", "licence",
                    "note", "mode", "type") %in% names(m)))
  expect_false(any(grepl("align", tolower(names(m)))))
  attendu <- dplyr::bind_rows(MANIFEST_SIRENE, MANIFEST_FLORES,
                              MANIFEST_RP_CHOMAGE)
  expect_identical(m$id, attendu$id)
  expect_identical(m$fichier, attendu$fichier)

  # Le brut et les vintages SIRENE sont UNE cible partagée par les deux
  # entrées SIRENE (jamais deux tables projetant la même ligne).
  expect_identical(agregats[["eco_activites"]]$brut, "brut_sirene")
  expect_identical(agregats[["structure_etablissements"]]$brut, "brut_sirene")
  expect_identical(agregats[["eco_activites"]]$vintages,
                   "vintages_table_sirene")
  expect_identical(agregats[["structure_etablissements"]]$vintages,
                   "vintages_table_sirene")
})

test_that("vintages par bloc : chaque source porte SA référence et SA publication, jamais alignées", {
  agregats <- registre_agregats()
  v_sirene <- vintages_depuis_manifest(sources_pour(
    agregats[["eco_activites"]]$sources), cache = "data/raw")
  v_flores <- vintages_depuis_manifest(sources_pour(
    agregats[["effectifs_salaries"]]$sources), cache = "data/raw")
  v_rp <- vintages_depuis_manifest(sources_pour(
    agregats[["chomage"]]$sources), cache = "data/raw")

  expect_named(v_sirene, c("id", "source", "version", "licence",
                           "date_reference", "date_publication"))
  expect_identical(v_sirene$id, "sirene_snapshot")
  expect_identical(v_flores$id, c("flores_a38", "flores_a88"))
  expect_identical(v_rp$id, "rp_chomage")
  expect_true(all(c(v_sirene$licence, v_flores$licence, v_rp$licence) ==
                  "lov2"))

  # SIRENE : millésime 2026-10, référence = dernier jour du mois PRÉCÉDENT
  # (l'image du répertoire à fin mars), publication = la mise en ligne ODS
  expect_equal(v_sirene$version, "2026-10")
  expect_equal(v_sirene$date_reference, "2026-09-30")
  expect_equal(v_sirene$date_publication, "2026-11-18")

  # Flores A38/A88 : millésime 2024 (fin d'année), rechargées le 27/08/2026
  for (i in seq_len(nrow(v_flores))) {
    expect_equal(v_flores$version[[i]], "2024")
    expect_equal(v_flores$date_reference[[i]], "2024-12-31")
    expect_equal(v_flores$date_publication[[i]], "2026-08-27")
  }
  # Le canon de métadonnées du producteur porte la même date de publication.
  flores_record <- lire_metadata_app("economie")$source_records$flores_a88
  expect_identical(flores_record$freshness, "27 août 2026")
  expect_identical(flores_record$vintages[[1L]]$datePublication, "2026-08-27")

  # RP Chômage : millésime 2023, SA publication à lui (2026-07-15)
  expect_equal(v_rp$version, "2023")
  expect_equal(v_rp$date_reference, "2023-01-01")
  expect_equal(v_rp$date_publication, "2026-07-15")

  # Les dates ne sont JAMAIS alignées entre sources : trois publications
  # distinctes (SIRENE 2026-11-18 ≠ Flores 2026-08-27 ≠ RP 2026-07-15).
  expect_false(identical(v_rp$date_publication, v_flores$date_publication[[1L]]))
  expect_equal(dplyr::n_distinct(c(v_sirene$date_publication,
                                   v_flores$date_publication,
                                   v_rp$date_publication)), 3L)
  expect_equal(dplyr::n_distinct(c(v_sirene$date_reference,
                                   v_flores$date_reference,
                                   v_rp$date_reference)), 3L)
})

test_that("construire_agregats_eco_activites : les comptes bruts éco par territoire, aucun taux", {
  donnees <- donnees_agregats_fixture()
  squelette <- squelette_agregats_fixture()
  agregats <- construire_agregats_eco_activites(
    donnees$sirene_snapshot, base_epci_fixture, squelette = squelette)

  # Le contrat large du bloc : identité + ses deux comptes, rien d'autre.
  expect_named(agregats, c("code", "type", "epci", "departement",
                           "n_eco", "n_etablissements"))
  expect_false(any(c("part_economie_verte", "taux_chomage") %in%
                     names(agregats)))

  # 9 territoires : 4 communes + 2 EPCI + 2 départements + la région, en
  # blocs de type puis code ; identité du squelette canonique.
  expect_identical(agregats$code,
                   c("22001", "22002", "29001", "29002", "200000001",
                     "200000002", "22", "29", "53"))
  expect_equal(valeur_agregats_fixture(agregats, "22001", "epci"),
               "200000001")
  expect_equal(valeur_agregats_fixture(agregats, "22001", "departement"),
               "22")
  expect_true(is.na(valeur_agregats_fixture(agregats, "200000001", "epci")))
  expect_equal(valeur_agregats_fixture(agregats, "200000001", "departement"),
               "22")
  expect_true(is.na(valeur_agregats_fixture(agregats, "53", "epci")))
  expect_true(is.na(valeur_agregats_fixture(agregats, "53", "departement")))

  # Éco : 22001 = 4/10 (le 00.00Z est au dénominateur, jamais au
  # numérateur) ; 22002 = 1/4 ; 29002 absente de SIRENE = 0/0 (zéro
  # observé : le snapshot ne porte que des cellules).
  expect_equal(valeur_agregats_fixture(agregats, "22001", "n_eco"), 4)
  expect_equal(valeur_agregats_fixture(agregats, "22001", "n_etablissements"),
               10)
  expect_equal(valeur_agregats_fixture(agregats, "22002", "n_etablissements"),
               4)
  expect_equal(valeur_agregats_fixture(agregats, "29002", "n_eco"), 0)
  expect_equal(valeur_agregats_fixture(agregats, "29002",
                                       "n_etablissements"), 0)
  expect_equal(valeur_agregats_fixture(agregats, "200000001", "n_eco"), 5)
  expect_equal(valeur_agregats_fixture(agregats, "200000001",
                                       "n_etablissements"), 14)
  expect_equal(valeur_agregats_fixture(agregats, "53", "n_etablissements"),
               24)
})

test_that("le builder éco consomme le bloc bout-en-bout (plancher communal Q-E1/D1)", {
  donnees <- donnees_agregats_fixture()
  agregats <- construire_agregats_eco_activites(
    donnees$sirene_snapshot, base_epci_fixture,
    squelette = squelette_agregats_fixture())
  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")
  eco <- ressource_eco_activites(agregats, jeu,
                                 vintages_agregats_bloc("sirene_snapshot"))
  expect_equal(cellule_agregats_fixture(eco, "22001")$numerateur, 4)
  expect_equal(cellule_agregats_fixture(eco, "22001")$denominateur, 10)
  # 22002 : 4 établissements < plancher -> suppressed en commune…
  expect_equal(cellule_agregats_fixture(eco, "22002")$statut, "suppressed")
  # …mais ses comptes (1/4) vivent dans l'EPCI mesuré (D1 bout-en-bout).
  ex <- cellule_agregats_fixture(eco, "200000001")
  expect_equal(ex$numerateur, 5); expect_equal(ex$denominateur, 14)
  expect_equal(ex$statut, "measured")
  expect_equal(cellule_agregats_fixture(eco, "29002")$statut, "not_available")
  expect_equal(cellule_agregats_fixture(eco, "53")$denominateur, 24)
})

test_that("construire_agregats_eco_activites : count-all EGSS (une classe partielle compte entière)", {
  # Port du fixture green 22005 : 5 établissements dans la classe partielle
  # 28.30 (drapeau v) -> n_eco = 5, jamais une fraction.
  sirene <- tibble::tibble(
    commune = "22001", activity_code = "28.30Z",
    activity_label = "Machines agricoles", value = 5L)
  agregats <- construire_agregats_eco_activites(
    sirene, base_epci_fixture, squelette = squelette_agregats_fixture())
  expect_equal(valeur_agregats_fixture(agregats, "22001", "n_eco"), 5)
  expect_equal(valeur_agregats_fixture(agregats, "22001", "n_etablissements"),
               5)
})

test_that("commune aux seuls établissements non mappés : éco mesurée 0/6 (D6, côté éco)", {
  # 6 établissements 00.00Z seuls : l'éco les compte au dénominateur (0 au
  # numérateur, mesuré au-delà du plancher) ; le côté structure (total
  # mappé nul) est épinglé dans test-agregats-structure-etablissements.R.
  sirene <- tibble::tibble(
    commune = "22001", activity_code = "00.00Z",
    activity_label = "Activité inconnue", value = 6L)
  agregats <- construire_agregats_eco_activites(
    sirene, base_epci_fixture, squelette = squelette_agregats_fixture())
  expect_equal(valeur_agregats_fixture(agregats, "22001", "n_eco"), 0)
  expect_equal(valeur_agregats_fixture(agregats, "22001", "n_etablissements"),
               6)
  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")
  eco <- ressource_eco_activites(agregats, jeu,
                                 vintages_agregats_bloc("sirene_snapshot"))
  expect_equal(cellule_agregats_fixture(eco, "22001")$numerateur, 0)
  expect_equal(cellule_agregats_fixture(eco, "22001")$denominateur, 6)
  expect_equal(cellule_agregats_fixture(eco, "22001")$statut, "measured")
})

test_that("discernant : présente à NA (jamais remplie) et squelette divergent (refus nommant le code)", {
  donnees <- donnees_agregats_fixture()
  squelette <- squelette_agregats_fixture()

  # 22001 PRÉSENTE dans le snapshot avec une valeur NA : le remplissage
  # nommé (0) ne vaut que pour les absentes — ses comptes restent NA et
  # empoisonnent l'EPCI X (un remplissage par is.na() les convertirait en
  # 0 : le test discrimine entre les deux sémantiques).
  sirene_na <- donnees$sirene_snapshot
  sirene_na$value[1L] <- NA_integer_
  eco_na <- construire_agregats_eco_activites(
    sirene_na, base_epci_fixture, squelette = squelette)
  expect_true(is.na(valeur_agregats_fixture(eco_na, "22001", "n_eco")))
  expect_true(is.na(valeur_agregats_fixture(eco_na, "22001",
                                            "n_etablissements")))
  expect_true(is.na(valeur_agregats_fixture(eco_na, "200000001",
                                            "n_etablissements")))
  # La commune absente de SIRENE (29002) reste un 0 observé, pas un NA.
  expect_equal(valeur_agregats_fixture(eco_na, "29002", "n_etablissements"),
               0)

  # Squelette divergent : un territoire canonique de plus que la base
  # (99999) — le bloc ne peut pas le produire : refus nommant le code,
  # jamais une ligne NA de jointure silencieuse.
  squelette_divergent <- rbind(squelette, squelette[squelette$code == "22001", ])
  squelette_divergent$code[nrow(squelette_divergent)] <- "99999"
  expect_error(construire_agregats_eco_activites(
    donnees$sirene_snapshot, base_epci_fixture,
    squelette = squelette_divergent), "99999")

  # Commune de source hors de la base fournie : refus nommant le code.
  sirene_hors <- dplyr::bind_rows(
    donnees$sirene_snapshot,
    tibble::tibble(commune = "99999", activity_code = "37.00Z",
                   activity_label = "Fantôme", value = 1L))
  expect_error(construire_agregats_eco_activites(
    sirene_hors, base_epci_fixture, squelette = squelette), "99999")

  # La base et le squelette viennent des ARGUMENTS (Q-E6/S4) : la signature
  # les nomme — aucun chemin de fichier n'est lu dans le builder.
  expect_true("base_epci" %in% names(formals(construire_agregats_eco_activites)))
  expect_true("squelette" %in% names(formals(construire_agregats_eco_activites)))
})

test_that("completer_communes_agregats : absente remplie, présente garde son NA (Q-E3)", {
  base <- tibble::tibble(CODGEO = c("22001", "22002", "29001"))
  # 22001 PRÉSENTE avec des comptes NA (snapshot corrompu) : son NA doit
  # survivre — il empoisonnera ses agrégats au decliner, jamais transformé
  # en 0 (une somme partielle déguisée). 22002 présente normale gardée.
  # 29001 ABSENTE de la table : le remplissage 0 s'applique (zéro SIRENE).
  table <- tibble::tibble(commune = c("22001", "22002"),
                          n_eco = c(NA_real_, 4),
                          n_etablissements = c(NA_real_, 4))
  complete <- completer_communes_agregats(
    table, base, remplissage = list(n_eco = 0, n_etablissements = 0))
  expect_identical(complete$commune, c("22001", "22002", "29001"))
  expect_true(is.na(complete$n_eco[complete$commune == "22001"]))
  expect_true(is.na(complete$n_etablissements[complete$commune == "22001"]))
  expect_equal(complete$n_eco[complete$commune == "22002"], 4)
  expect_equal(complete$n_eco[complete$commune == "29001"], 0)
  expect_equal(complete$n_etablissements[complete$commune == "29001"], 0)
  # Sans remplissage nommé (chômage, effectifs) : NA des deux côtés —
  # présente NA et absente restent toutes deux inconnues.
  complete_na <- completer_communes_agregats(table, base)
  expect_true(is.na(complete_na$n_eco[complete_na$commune == "22001"]))
  expect_true(is.na(complete_na$n_eco[complete_na$commune == "29001"]))
  # Hors base : refus nommant le code.
  hors <- rbind(table, tibble::tibble(commune = "99999", n_eco = 1,
                                      n_etablissements = 1))
  expect_error(completer_communes_agregats(hors, base), "99999")
})

test_that("identité : l'EPCI transdépartemental prend le département de pluralité du squelette fourni (S4)", {
  # Deux communes de départements différents dans le même EPCI : 3
  # établissements en 22, 10 en 29 — mais l'épingle canonique du
  # squelette fourni penche pour le 22 (100 contre 10) : l'identité de
  # l'EPCI suit le squelette canonique (issue #1424 S4, Q5 option A),
  # jamais le poids `n_etablissements` du bloc.
  base_cross <- tibble::tibble(
    CODGEO = c("22001", "29001"), LIBGEO = c("Commune A1", "Commune B"),
    EPCI = "200000099", LIBEPCI = "EPCI transdépartemental",
    DEP = c("22", "29"), REG = "53")
  sirene <- tibble::tibble(
    commune = c("22001", "29001"), activity_code = "37.00Z",
    activity_label = "Assainissement", value = c(3L, 10L))
  squelette_cross <- squelette_canonique_depuis_base_test(
    base_cross, poids = c(100, 10))
  agregats <- construire_agregats_eco_activites(
    sirene, base_cross, squelette = squelette_cross)
  expect_equal(valeur_agregats_fixture(agregats, "200000099", "departement"),
               "22")
  expect_true(is.na(valeur_agregats_fixture(agregats, "200000099", "epci")))
  expect_equal(valeur_agregats_fixture(agregats, "200000099", "type"), "epci")
  expect_equal(valeur_agregats_fixture(agregats, "200000099",
                                       "n_etablissements"), 13)
})

test_that("decliner_aux_niveaux : une commune sans EPCI (île) n'entre dans aucun EPCI, mais reste en département/région (#1360 PR3)", {
  # La mécanique partagée des quatre blocs : les versions valeur
  # (`agreger_*_territoires`) et histoire v1 sont supprimées avec la chaîne
  # v1 ; le decliner reste la seule agrégation par niveau des comptes v2.
  base_ile <- tibble::tibble(
    CODGEO = c("22016", "22001"), LIBGEO = c("Île-de-Bréhat", "Commune A1"),
    EPCI = c(NA_character_, "200000001"), LIBEPCI = c(NA_character_, "EPCI X"),
    DEP = c("22", "22"), REG = "53")
  table <- tibble::tibble(commune = c("22016", "22001"), n = c(10, 5))
  decline <- decliner_aux_niveaux(table, base_ile, "n")
  valeur <- function(code) decline$n[decline$code == code]
  # commune île telle quelle ; l'EPCI X ne somme que 22001 (jamais l'île)
  expect_equal(valeur("22016"), 10)
  expect_equal(valeur("200000001"), 5)
  # département et région incluent l'île
  expect_equal(valeur("22"), 15)
  expect_equal(valeur("53"), 15)
})
