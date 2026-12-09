# test-theme-economie-payload -----------------------------------------------------
# Le payload Économie/Emploi par le SEAM DU THÈME (#1354 : run_pipeline est
# supprimé ; les assertions producteur de l'ancien test de run sont gardées, les
# assertions sur les fichiers publiés et le rapport de run retirées avec la
# publication v1).
#
# La couture analytique (construire_analytiques_economie — T1→T6) est MOCKÉE :
# les fixtures des tests analytiques (test-analytics-economie-*.R) sont le
# seam d'entrée de la chaîne ; ici on lui substitue des tables classées déjà
# calculées (la forme exacte des artefacts *_rangs.rds) pour verrouiller le
# payload. lire_epci (la base des EPCI partagée) est mockée.

payload_economie_test <- function(cache) {
  publier_economie(
    donnees = theme_economie()$construire_donnees(cache),
    cache = cache,
    vintages = vintages_economie(),
    sortie = tempfile("pub-economie-"),
    noms_epci_geo_api = NULL,
    reference = reference_cache_seam_test(cache)
  )
}

mocker_economie <- function(env = parent.frame()) {
  local_mocked_bindings(
    construire_donnees_economie = function(cache) list(
      sirene_snapshot = tibble::tibble(x = 1),
      flores_a38 = tibble::tibble(x = 2),
      flores_a88 = tibble::tibble(x = 3),
      rp_emploi = tibble::tibble(x = 4),
      rp_chomage = tibble::tibble(x = 5)
    ),
    construire_analytiques_economie = function(donnees, base_epci, artefact, sortie) {
      fixture_analytiques_economie()
    },
    lire_epci = function(chemin) base_epci_economie,
    .package = "lusk",
    .env = env
  )
}

test_that("le payload Économie complet est produit par le seam du thème", {
  cache <- tempfile("cache-economie-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  mocker_economie(environment())

  payload <- payload_economie_test(cache)

  # le payload complet du thème : les quatre tables du contrat
  expect_named(payload, c("indicateurs", "histoires", "territoires", "apercu"))
  expect_true(all(payload$indicateurs$theme == "economie"))
  # les trois indicateurs (issue #131) — `lq` et `lq_emploi` QUITTENT le bloc
  expect_setequal(unique(payload$indicateurs$key),
                  c("effectifs_salaries", "chomage", "eco_activites"))
  # une ligne par territoire (commune / EPCI / département / région)
  expect_equal(nrow(payload$indicateurs), nrow(payload$territoires) * 3)
  # le chômage d'un EPCI à deux communes est le recalcul pondéré :
  # EPCI X = (2 + 1) / (10 + 10) = 0,15
  expect_equal(
    payload$indicateurs$value[payload$indicateurs$territoire == "200000001" &
                                payload$indicateurs$key == "chomage"],
    3 / 20
  )
  # les rangs-en-contexte sont portés par les lignes
  expect_true(all(c("rang_epci", "rang_dep", "rang_reg") %in%
                    names(payload$indicateurs)))
  expect_true(all(c("rang_epci_n", "rang_dep_n", "rang_reg_n") %in%
                    names(payload$indicateurs)))
  rangs <- unlist(payload$indicateurs[c("rang_epci", "rang_dep", "rang_reg")])
  expect_true(all(is.na(rangs) | (rangs >= 1 & rangs == floor(rangs))))
  # les estampilles : chaque indicateur porte le vintage de SA source de référence
  src_par_cle <- stats::setNames(
    c("flores_a88", "rp_chomage", "sirene_snapshot"),
    c("effectifs_salaries", "chomage", "eco_activites")
  )
  vintages <- vintages_economie()
  for (cle in names(src_par_cle)) {
    attendu <- vintages$source[vintages$id == src_par_cle[[cle]]]
    expect_true(all(payload$indicateurs$vintage_source[
      payload$indicateurs$key == cle] == attendu),
      info = cle)
  }

  # les histoires : une lecture RÉSOLUE par (territoire, groupe) (issue #312)
  expect_true(all(payload$histoires$theme == "economie"))
  expect_true(all(c("groupe", "story_key", "salience_reason",
                    "top1_activity_code", "top1_activity_label", "top1_lq",
                    "top1_n", "top5_part_parc") %in% names(payload$histoires)))
  expect_true(all(payload$histoires$salience_reason == "defaut"))
  expect_true(all(payload$histoires$story_key[
    payload$histoires$territoire == "22001"] ==
    "ce-que-la-commune-abrite"))
  expect_false(any(payload$histoires$story_key == "ce-que-la-bretagne-abrite"))
  expect_false("53" %in% payload$histoires$territoire)
  expect_true(all(payload$histoires$groupe[
    payload$histoires$story_key == "ce-que-la-commune-abrite"] ==
    "sante-et-taille"))
  expect_false(any(duplicated(payload$histoires[c("territoire", "groupe")])))
  expect_false(any(c("classification", "ratio", "workplace", "resident", "rang",
                     "activity_code", "activity_label") %in%
                     names(payload$histoires)))
  expect_true(all(payload$histoires$vintage_source ==
                    vintages$source[vintages$id == "sirene_snapshot"]))

  # la référence des territoires : le squelette partagé, les noms réels, l'EPCI
  expect_setequal(unique(payload$territoires$type),
                  c("commune", "epci", "departement", "region"))
  expect_equal(
    payload$territoires$nom[payload$territoires$territoire == "22001"],
    "Commune A1"
  )
  expect_equal(
    payload$territoires$epci[payload$territoires$territoire == "22001"],
    "200000001"
  )
})

test_that("un re-run Économie est idempotent : même payload, aucune ligne dupliquée", {
  cache <- tempfile("cache-economie-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  mocker_economie(environment())

  premier <- payload_economie_test(cache)
  second <- payload_economie_test(cache)

  ind <- second$indicateurs
  expect_equal(nrow(ind), 9 * 3)  # 9 territoires x 3 clés
  expect_equal(anyDuplicated(ind[c("territoire", "key", "detail")]), 0L)
  expect_identical(second$indicateurs, premier$indicateurs)
  expect_equal(nrow(second$territoires), 4 + 2 + 2 + 1)
})

test_that("une dérive de valeur du payload Économie échoue bruyamment", {
  cache <- tempfile("cache-economie-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)

  # la couture analytique renvoie une table corrompue : un taux de chômage
  # hors de [0, 1] pour un territoire — la validation de VALEUR du thème
  # détecte la dérive et le run s'arrête FORT, jamais un chiffre faux publié
  # silencieusement
  local_mocked_bindings(
    construire_donnees_economie = function(cache) list(
      sirene_snapshot = tibble::tibble(x = 1),
      flores_a38 = tibble::tibble(x = 2),
      flores_a88 = tibble::tibble(x = 3),
      rp_emploi = tibble::tibble(x = 4),
      rp_chomage = tibble::tibble(x = 5)
    ),
    construire_analytiques_economie = function(donnees, base_epci, artefact, sortie) {
      fx <- fixture_analytiques_economie()
      fx$chomage_territoires$value[1] <- 1.5  # hors [0, 1] : une dérive de schéma
      fx
    },
    lire_epci = function(chemin) base_epci_economie,
    .package = "lusk"
  )

  expect_error(payload_economie_test(cache), "chômage")
})

test_that("un payload avec `lq` encore dans les indicateurs échoue la validation (QA issue #131)", {
  # la matrice LQ ne doit JAMAIS repartir dans le bloc : une clé `lq` n'est
  # pas déclarée dans INDICATEURS_ECONOMIE — la validation générique la
  # rejette bruyamment (le reshape interdit la régression du payload 80 Mo)
  cache <- tempfile("cache-economie-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  mocker_economie(environment())

  # un payload sain, puis le payload corrompu : une ligne `lq` réintroduite
  payload <- payload_economie_test(cache)
  payload$indicateurs <- dplyr::bind_rows(
    payload$indicateurs,
    tibble::tibble(
      territoire = "22001", type = "commune", theme = "economie",
      key = "lq", detail = "A", value = 1.5, unit = "",
      rang_epci = 0.5, rang_dep = 0.5, rang_reg = 0.5,
      vintage_source = "x", vintage_version = "y",
      vintage_date_reference = "2026-01-01",
      vintage_date_publication = "2026-01-01"
    )
  )

  # la clé fantôme n'est pas déclarée dans INDICATEURS_ECONOMIE → erreur forte
  expect_error(
    validate_payload(payload, indicateurs = INDICATEURS_ECONOMIE,
                     vintages = vintages_economie(),
                     validations = validations_economie,
                     apercu = APERCU_ECONOMIE),
    "non déclarée"
  )
})
