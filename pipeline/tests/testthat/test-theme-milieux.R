# test-theme-milieux ------------------------------------------------------------
# Le descripteur du thème Milieux (issue #171, étendu par #172, pivoté par
# #239) : la forme du contrat que la machinerie partagée consomme (les mêmes
# membres que theme_demographie() / theme_habitat()) — manifeste, table
# déclarative des indicateurs, aperçu, vintages, construction des données,
# table des territoires (le squelette partagé, pesé par la consommation),
# indicateurs, scalaires, Histoire et validations. L'indicateur livré (#239)
# déclare SES DEUX clés (artif_par_habitant — l'état M2/M3 m²/hab — et
# conso_enaf_annuel) ; la fenêtre et la trajectoire ZAN sont mortes avec les
# flux CONSOENAF (#63). Les fixtures partagées (base_epci_milieux,
# communes_fixture_milieux) vivent dans helper-milieux.R.

test_that("theme_milieux() : le descripteur porte les treize membres du contrat", {
  d <- theme_milieux()

  expect_equal(d$theme, "milieux")
  expect_identical(d$manifest, MANIFEST_MILIEUX)
  expect_identical(d$indicateurs, INDICATEURS_MILIEUX)
  expect_identical(d$apercu, APERCU_MILIEUX)
  expect_true(is.function(d$vintages))
  expect_true(is.function(d$construire_donnees))
  expect_true(is.function(d$construire_territoires))
  expect_true(is.function(d$construire_indicateurs))
  expect_true(is.function(d$construire_apercu))
  expect_type(d$scalaires, "list")
  expect_true(is.function(d$compute_histoires))
  expect_type(d$validations, "list")
  # les ids retirés du manifeste (amendement #243) : les quatre différentielles
  # OCS-GE sorties au profit des huit archives d'état millésimées
  expect_setequal(d$retire_vintages,
                  c("ocsge_artificialisation_22", "ocsge_artificialisation_29",
                    "ocsge_artificialisation_35", "ocsge_artificialisation_56"))
})

test_that("verifier_descripteur_milieux : un descripteur incomplet échoue bruyamment", {
  d <- theme_milieux()
  manquant <- d[setdiff(names(d), "compute_histoires")]
  expect_error(verifier_descripteur_milieux(manquant), "compute_histoires")

  # une table déclarative absente (l'aperçu) — le gating par thème ne doit
  # jamais passer à travers un descripteur incomplet
  manquant <- d[setdiff(names(d), "apercu")]
  expect_error(verifier_descripteur_milieux(manquant), "apercu")
})

test_that("construire_donnees_milieux : le builder assemble les communes bretonnes du fixture", {
  communes <- communes_fixture_milieux()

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

test_that("construire_territoires_milieux : le squelette partagé — communes + EPCIs + départements + région", {
  communes <- communes_fixture_milieux()
  territoires <- construire_territoires_milieux(communes)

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

test_that("vintages_milieux : la projection générique depuis le manifeste (les quatorze sources, OCS-GE compris, #234 amendé #243)", {
  v <- vintages_milieux()

  expect_equal(nrow(v), nrow(MANIFEST_MILIEUX))
  expect_setequal(v$id, c("epci", "consoenaf", "serie_historique",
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
