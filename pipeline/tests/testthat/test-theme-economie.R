# test-theme-economie -----------------------------------------------------------
# Le producteur Économie/Emploi (issue #96, gate A ; #1360 PR3 ; pièces du
# graphe déclarées par le registre des agrégats depuis #1424 S6). Le
# manifeste concaténé (SIRENE + Flores A38/A88 + RP Chômage — rp_emploi a
# quitté le thème en PR3, décision Q-E5), les builders de sources assemblés
# par construire_donnees_economie, et les vintages par source (jamais
# alignés). Le seam `publier` (#97) et la chaîne analytique T1-T6 sont
# retirés : les builders v2 vivent dans test-ressources-economie-v2.R.

test_that("Sources Économie du registre : les fragments, une ligne par source", {
  m <- sources_pour(registre_agregats()[["economie"]]$sources)

  # la concaténation des fragments Économie, une ligne par source, jamais de
  # doublon de cache. #1360 PR3 : rp_emploi a quitté le thème (son seul
  # consommateur était la chaîne dortoir, supprimée par décision Q-E5) —
  # il ne reste que SIRENE, Flores A38/A88 et RP Chômage.
  expect_s3_class(m, "tbl_df")
  expect_equal(nrow(m), 4L)
  expect_equal(nrow(m), length(unique(m$id)))
  expect_equal(anyDuplicated(m$fichier), 0L)
  expect_setequal(m$id, c("sirene_snapshot", "flores_a38", "flores_a88",
                          "rp_chomage"))

  # les 11 colonnes standard du manifeste (Démographie / DVF / Habitat)
  expect_true(all(c("id", "source", "url", "fichier", "vintage",
                    "date_reference", "date_publication", "licence",
                    "note", "mode", "type") %in% names(m)))

  # chaque source garde SON vintage : aucune colonne d'alignement de date
  expect_false(any(grepl("align", tolower(names(m)))))

  # les lignes du registre sont exactement les fragments, dans l'ordre du
  # contrat (S7 P0 : plus de concatenation — m est le sous-ensemble du
  # registre, comparaison sur les colonnes des fragments)
  attendu <- dplyr::bind_rows(MANIFEST_SIRENE, MANIFEST_FLORES,
                              MANIFEST_RP_CHOMAGE)
  expect_identical(m$id, attendu$id)
  expect_identical(m$fichier, attendu$fichier)
})

test_that("Vintages Économie (projection du registre) : chaque source porte SA référence et SA publication", {
  v <- vintages_depuis_manifest(sources_pour(registre_agregats()[["economie"]]$sources), cache = "data/raw")

  expect_equal(nrow(v), nrow(sources_pour(registre_agregats()[["economie"]]$sources)))
  expect_named(v, c("id", "source", "version", "licence",
                    "date_reference", "date_publication"))
  expect_true(all(v$licence == "lov2"))

  # SIRENE : millésime 2026-04, référence = dernier jour du mois PRÉCÉDENT
  # (l'image du répertoire à fin mars), publication = la mise en ligne ODS
  expect_equal(v$version[v$id == "sirene_snapshot"], "2026-10")
  expect_equal(v$date_reference[v$id == "sirene_snapshot"], "2026-09-30")
  expect_equal(v$date_publication[v$id == "sirene_snapshot"], "2026-11-18")

  # Flores A38/A88 : millésime 2024 (fin d'année), rechargées le 27/08/2026 — les
  # deux nomenclatures partagent le vintage de la SOURCE Flores, pas celui de
  # SIRENE ni du RP
  for (id in c("flores_a38", "flores_a88")) {
    expect_equal(v$version[v$id == id], "2024", info = id)
    expect_equal(v$date_reference[v$id == id], "2024-12-31", info = id)
    expect_equal(v$date_publication[v$id == id], "2026-08-27", info = id)
  }

  # Le canon de métadonnées du producteur porte la même date de publication.
  flores_record <- lire_metadata_app("economie")$source_records$flores_a88
  expect_identical(flores_record$freshness, "27 août 2026")
  expect_identical(flores_record$vintages[[1L]]$datePublication, "2026-08-27")

  # RP Chômage : millésime 2023, SA publication à lui (2026-07-15 — la
  # ressource DS_RP_EMPLOI_LR_PRINC) : chaque source garde SES dates,
  # jamais un tampon commun. #1360 PR3 : rp_emploi a quitté le thème —
  # aucune ligne rp_emploi ne subsiste dans la table des vintages.
  expect_equal(v$version[v$id == "rp_chomage"], "2023")
  expect_equal(v$date_reference[v$id == "rp_chomage"], "2023-01-01")
  expect_equal(v$date_publication[v$id == "rp_chomage"], "2026-07-15")
})

test_that("Vintages Économie (projection du registre) : les dates ne sont JAMAIS alignées entre sources", {
  v <- vintages_depuis_manifest(sources_pour(registre_agregats()[["economie"]]$sources), cache = "data/raw")

  # aucune source n'est écrasée par un tampon de thème : la publication du
  # chômage (2026-07-15) diffère de celle de Flores (2026-08-27)
  expect_false(identical(v$date_publication[v$id == "rp_chomage"],
                         v$date_publication[v$id == "flores_a88"]))

  # les 4 dates de publication ne sont pas uniformes (SIRENE, Flores,
  # chômage) — l'absence d'alignement est la règle
  expect_true(dplyr::n_distinct(v$date_publication) > 1)
  # les références non plus : SIRENE 2026-09-30 ≠ RP 2023-01-01 ≠ Flores
  # 2024-12-31 — chaque source garde la sienne
  expect_true(dplyr::n_distinct(v$date_reference) >= 3)

  # chaque version est celle de SA source (millésimes 2023 / 2024 / 2026-10)
  expect_true(all(v$version %in% c("2023", "2024", "2026-10")))
})

test_that("construire_donnees_economie : assemble les tables des quatre sources", {
  # la couture : les quatre builders de sources MOCKÉS — le seam d'entrée du
  # run réel (jamais de réseau, jamais de fichiers réels dans la boucle de
  # test, docs/architecture.md §Testing)
  table_sirene <- tibble::tibble(commune = "22001", value = 1)
  table_a38 <- tibble::tibble(commune = "22001", value = 2)
  table_a88 <- tibble::tibble(commune = "22001", value = 3)
  table_chomage <- tibble::tibble(commune = "22001", value = 5)
  appels <- new.env()

  local_mocked_bindings(
    construire_sirene_normalise = function(cache) {
      appels$sirene <- cache
      table_sirene
    },
    construire_donnees_brut_flores = function(cache) {
      appels$flores <- (if (is.null(appels$flores)) 0L else appels$flores) + 1L
      list(flores_a38 = list(table = table_a38),
           flores_a88 = list(table = table_a88))
    },
    construire_donnees_brut_chomage = function(cache) {
      appels$chomage <- cache
      list(table = table_chomage)
    },
    .package = "lusk"
  )

  donnees <- construire_donnees_economie(cache = "cache-test")

  # la liste nommée des tables normalisées, dans l'ordre du contrat
  # (#1360 PR3 : rp_emploi a quitté le thème, décision Q-E5)
  expect_named(donnees, c("sirene_snapshot", "flores_a38", "flores_a88",
                          "rp_chomage"))
  expect_identical(donnees$sirene_snapshot, table_sirene)
  expect_identical(donnees$flores_a38, table_a38)
  expect_identical(donnees$flores_a88, table_a88)
  expect_identical(donnees$rp_chomage, table_chomage)

  # chaque builder reçoit le cache ; le builder Flores (deux tables) n'est
  # appelé QU'UNE fois — l'assembleur ne duplique aucune lecture
  expect_equal(appels$sirene, "cache-test")
  expect_equal(appels$chomage, "cache-test")
  expect_equal(appels$flores, 1L)
})
