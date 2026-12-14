# test-brut-consoenaf ------------------------------------------------------------
# Le brut consommation et les vintages ENAF (#1362 PR3, scindés par contenu
# en #1424 S7 P5) : la construction des données CONSOENAF (consoenaf.R), les
# sommes de l'agrégat enaf (agregats_enaf.R) et la projection des vintages
# des deux blocs ex-milieux (l'union des quatorze sources historiques).
# Les fixtures partagées (base_epci_consoenaf, brut_consoenaf_fixture)
# vivent dans helper-enaf-artificialisation.R.

test_that("construire_brut_consoenaf : le builder assemble les communes bretonnes du fixture", {
  communes <- brut_consoenaf_fixture()

  # la commune hors Bretagne (01001) est tombée au reshape
  expect_setequal(communes$code, c("22001", "22002", "29001", "29002", "29003"))
  expect_true(all(communes$departement %in% DEPT_BRETAGNE))
  # l'identité vient de la base des EPCI partagée (jamais des champs embarqués)
  expect_equal(communes$nom[communes$code == "22001"], "Commune A1")
  expect_equal(communes$epci[communes$code == "29001"], "200000002")
  expect_equal(communes$nom_epci[communes$code == "29002"], "EPCI Y")
  # la conversion m² -> ha est réelle dans la table assemblée
  expect_equal(communes$naf11art25[communes$code == "22001"], 1233202 / 10000)
  expect_equal(communes$naf11art25[communes$code == "29002"], 7.5)
  # la commune sans donnée garde sa consommation NA (jamais un 0 inventé)
  expect_true(is.na(communes$naf11art25[communes$code == "29003"]))
  # le fixture Cerema couvre les 5 communes de sa base : toutes couvertes,
  # 29003 comprise (présente au fichier, à cellules vides — couverte mais
  # inconnue, jamais « hors couverture », #1362)
  expect_true(all(communes$consoenaf_couvert))
  expect_true(communes$consoenaf_couvert[communes$code == "29003"])
})

test_that("construire_agregats_enaf : le squelette partagé — communes + EPCIs + départements + région", {
  cache <- cache_consoenaf()
  communes <- brut_consoenaf_fixture(cache)
  territoires <- agregats_enaf_fixture(communes, bracket_fixture(cache))

  # 5 communes + 2 EPCIs + 2 départements + la région = 9 territoires
  expect_equal(nrow(territoires), 5L + 2L + 2L + 1L)
  expect_setequal(unique(territoires$type),
                  c("commune", "epci", "departement", "region"))
  expect_equal(
    territoires$code[territoires$type == "region"],
    "53"
  )
  # les agrégats portent les sommes des consommations (hectares) :
  #   - EPCI X = 22001 (123,3202 ha) + 22002 (25 ha) = 148,3202 ha
  expect_equal(
    territoires$naf11art25[territoires$code == "200000001"],
    1233202 / 10000 + 25
  )
  #   - le département 22 = la même somme
  expect_equal(
    territoires$naf11art25[territoires$code == "22"],
    1233202 / 10000 + 25
  )
  #   - la commune sans donnée (29003) rend le total de SON EPCI NA — un total
  #     incomplet n'est jamais publié comme s'il était complet
  expect_true(is.na(territoires$naf11art25[territoires$code == "200000002"]))
  expect_true(is.na(territoires$naf11art25[territoires$code == "29"]))
  #   - un annuel s'agrège aussi
  expect_equal(
    territoires$naf11art12[territoires$code == "200000001"],
    120000 / 10000 + 30000 / 10000
  )
  # le poids de la pluralité départementale : la consommation coalescée (la
  # commune NA pèse 0) — EPCI Y reste au département 29
  expect_equal(
    territoires$departement[territoires$code == "200000002"],
    "29"
  )
})

test_that("Vintages ENAF + artificialisation (projection directe du registre) : les quatorze sources au total, OCS-GE compris, #234 amendé #243", {
  v_enaf <- vintages_depuis_manifest(sources_pour(registre_agregats()[["enaf"]]$sources))
  v_artif <- vintages_depuis_manifest(sources_pour(registre_agregats()[["artificialisation"]]$sources))
  v <- dplyr::bind_rows(v_enaf, v_artif)

  # chaque table projette EXACTEMENT le sous-ensemble de son agrégat
  expect_equal(nrow(v_enaf), 2L)
  expect_setequal(v_enaf$id, c("epci", "consoenaf"))
  expect_equal(nrow(v_artif), 13L)
  expect_setequal(v_artif$id, c("epci", "serie_historique",
    "ocsge_artificialisation_22_2021", "ocsge_artificialisation_22_2025",
    "ocsge_artificialisation_29_2021", "ocsge_artificialisation_29_2024",
    "ocsge_artificialisation_35_2020", "ocsge_artificialisation_35_2023",
    "ocsge_artificialisation_56_2022", "ocsge_artificialisation_56_2024",
    "ocsge_patch_correctif_22", "ocsge_patch_correctif_29",
    "ocsge_patch_correctif_56"))
  # l'union des deux tables = les quatorze ids de l'ancien bundle milieux
  expect_setequal(unique(v$id), c("epci", "consoenaf", "serie_historique",
                          "ocsge_artificialisation_22_2021",
                          "ocsge_artificialisation_22_2025",
                          "ocsge_artificialisation_29_2021",
                          "ocsge_artificialisation_29_2024",
                          "ocsge_artificialisation_35_2020",
                          "ocsge_artificialisation_35_2023",
                          "ocsge_artificialisation_56_2022",
                          "ocsge_artificialisation_56_2024",
                          "ocsge_patch_correctif_22",
                          "ocsge_patch_correctif_29",
                          "ocsge_patch_correctif_56"))
  conso <- v[v$id == "consoenaf", ]
  expect_equal(conso$version, "2025")
  expect_equal(conso$date_reference, "2025-01-01")
  expect_equal(conso$date_publication, "2026-07-24")
  expect_equal(conso$licence, "lov2")

  # les huit OCS-GE portent leur vintage (le millésime de l'état) et leurs
  # dates — le builder générique les projette SANS changement (#234, #243)
  v22 <- v[v$id == "ocsge_artificialisation_22_2021", ]
  expect_equal(v22$version, "2021")
  expect_equal(v22$date_reference, "2021-01-01")
  expect_equal(v22$date_publication, "2025-09-12")
  expect_equal(v22$licence, "lov2")
  v22b <- v[v$id == "ocsge_artificialisation_22_2025", ]
  expect_equal(v22b$version, "2025")
  expect_equal(v22b$date_reference, "2025-01-01")
  expect_equal(v22b$date_publication, "2026-07-03")
  v35 <- v[v$id == "ocsge_artificialisation_35_2023", ]
  expect_equal(v35$version, "2023")
  expect_equal(v35$date_reference, "2023-01-01")
  expect_equal(v35$date_publication, "2026-03-04")
})
