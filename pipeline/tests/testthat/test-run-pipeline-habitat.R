# test-theme-habitat-payload -----------------------------------------------------
# Le payload Habitat complet, par les FONCTIONS DU THÈME (#1354 : run_pipeline
# est supprimé ; les assertions producteur de l'ancien test de run sont gardées,
# les assertions sur les fichiers publiés et le rapport de run retirées avec la
# publication v1).
# Issue #19 : le cache du run atteint le builder de vintages du thème (les DPE
# sont estampillés depuis la date de pull lue sur le cache).

payload_habitat_test <- function(cache, vintages = NULL) {
  if (is.null(vintages)) vintages <- vintages_habitat(cache = cache)
  compute_payload(
    load_fixture_habitat(), theme = theme_habitat(), vintages = vintages,
    reference = reference_cache_seam_test(cache))
}

test_that("le payload Habitat complet est produit par les fonctions du thème", {
  cache <- tempfile("cache-habitat-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  local_mocked_bindings(
    lire_epci = function(chemin) base_epci_habitat_test(),
    .package = "lusk"
  )

  payload <- payload_habitat_test(cache)

  # le payload complet du thème
  expect_named(payload, c("indicateurs", "histoires", "territoires", "apercu"))
  expect_true(all(payload$indicateurs$theme == "habitat"))
  expect_setequal(unique(payload$indicateurs$key),
                  c("mix_logements", "statut", "age_du_bati", "type",
                    "prix_m2", "part_passoires", "distribution_dpe"))
  expect_true(all(payload$histoires$theme == "habitat"))
  # l'Aperçu d'un run Habitat : la table du contrat, vide (gating par thème)
  expect_named(payload$apercu, c("territoire", "type", "key", "value", "unit"))
  expect_equal(nrow(payload$apercu), 0)
})

test_that("le cache du run atteint les vintages du thème (date de pull DPE)", {
  cache <- tempfile("cache-habitat-dpe-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  for (id in MANIFEST_HABITAT_DPE$id) {
    chemin <- file.path(cache, MANIFEST_HABITAT_DPE$fichier[
      MANIFEST_HABITAT_DPE$id == id])
    readr::write_rds(tibble::tibble(x = 1), chemin)
    Sys.setFileTime(chemin, as.POSIXct("2026-07-01 12:00:00", tz = "UTC"))
  }
  local_mocked_bindings(
    lire_epci = function(chemin) base_epci_habitat_test(),
    .package = "lusk"
  )

  vintages <- vintages_habitat(cache = cache)
  payload <- payload_habitat_test(cache, vintages = vintages)

  # les estampilles DPE portent la date du pull — pas NA, jamais une date inventée
  for (cle in c("part_passoires", "distribution_dpe")) {
    expect_equal(
      unique(payload$indicateurs$vintage_date_publication[
        payload$indicateurs$key == cle]),
      lire_lock()[["dpe_22"]]$acquired_at,  # horloge DPE attestée (#1118/#1128)
      info = cle
    )
    expect_equal(
      unique(payload$indicateurs$vintage_version[
        payload$indicateurs$key == cle]),
      lire_lock()[["dpe_22"]]$vintage,  # version dérivée YYYY-MM
      info = cle
    )
  }
  # les autres sources restent sur leurs dates du manifeste
  expect_equal(
    unique(payload$indicateurs$vintage_date_publication[
      payload$indicateurs$key == "prix_m2"]),
    "2026-05-18"
  )
  expect_equal(
    unique(payload$indicateurs$vintage_date_publication[
      payload$indicateurs$key == "mix_logements"]),
    "2026-06-30"
  )
})

test_that("un re-run Habitat est idempotent : même payload, aucune ligne dupliquée", {
  cache <- tempfile("cache-habitat-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  local_mocked_bindings(
    lire_epci = function(chemin) base_epci_habitat_test(),
    .package = "lusk"
  )

  premier <- payload_habitat_test(cache)
  second <- payload_habitat_test(cache)

  ind <- second$indicateurs
  expect_equal(nrow(ind), nrow(payload_habitat()$indicateurs))
  expect_identical(second$indicateurs, premier$indicateurs)
  expect_equal(nrow(second$territoires), nrow(payload_habitat()$territoires))
})
