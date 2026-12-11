# test-theme-milieux-payload -----------------------------------------------------
# Le payload Milieux par les FONCTIONS DU THÈME (#1354 : run_pipeline est
# supprimé ; les assertions producteur de l'ancien test de run sont gardées, les
# assertions sur les fichiers publiés et le rapport de run retirées avec la
# publication v1) : la source CONSOENAF téléchargée une seule fois (cache
# idempotent), le reshape RÉEL (m² -> ha + filtre Bretagne), le squelette
# partagé, le payload DE L'INDICATEUR livré (les deux clés — l'état M2/M3
# artif_par_habitant et la série annuelle 2011-2024 conso_enaf_annuel), et la
# validation générique. Le réseau et les vrais fichiers n'entrent jamais dans la
# boucle de test (lire_epci mocké, la fixture CSV fournie dans le cache).

# Un zip minimal valide (une entrée stockée, vide) — pour que la source EPCI
# (un .zip) passe verifier_fichier dans le test du téléchargement idempotent.
mini_zip_milieux <- function(nom = "a.txt") {
  nm <- charToRaw(nom)
  n <- length(nm)
  lh <- c(
    as.raw(c(0x50, 0x4b, 0x03, 0x04, 20, 0, 0, 0, 0, 0, 0, 0, 0x21, 0)),
    as.raw(c(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)),
    as.raw(c(n, 0, 0, 0)),
    nm
  )
  cd <- c(
    as.raw(c(0x50, 0x4b, 0x01, 0x02, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0x21, 0)),
    as.raw(c(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)),
    as.raw(c(n, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)),
    nm
  )
  eocd <- as.raw(c(0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 1, 0, 1, 0))
  cd_size <- length(cd)
  cd_off <- length(lh)
  eocd <- c(
    eocd,
    as.raw(c(
      cd_size %% 256, (cd_size %/% 256) %% 256,
      (cd_size %/% 65536) %% 256, cd_size %/% 16777216,
      cd_off %% 256, (cd_off %/% 256) %% 256,
      (cd_off %/% 65536) %% 256, cd_off %/% 16777216,
      0, 0
    ))
  )
  c(lh, cd, eocd)
}

# Le cache de test : la fixture CSV (le CONSOENAF), la base des EPCI mockée, la
# série historique du recensement déposée extraite (la source partagée de la
# population de l'Histoire, #174).
cache_milieux <- function() {
  cache <- tempfile("cache-milieux-")
  dir.create(cache)
  file.copy(
    testthat::test_path("fixtures", "consoenaf-fixture.csv"),
    file.path(cache, "conso-com.csv"),
    overwrite = TRUE
  )
  copier_fixture_serie_historique(cache)
  cache
}

payload_milieux_test <- function(cache) {
  # la table persistée va dans un fichier temporaire, jamais dans l'arbre
  # du dépôt (un test ne réécrit pas un fichier suivi par git, #1362 revue)
  sortie <- tempfile(fileext = ".rds")
  on.exit(unlink(sortie), add = TRUE)
  compute_payload(
    construire_donnees_milieux(cache, sortie = sortie), theme = theme_milieux(),
    vintages = vintages_milieux(), reference = reference_cache_seam_test(cache))
}

test_that("le payload Milieux complet est produit par les fonctions du thème", {
  cache <- cache_milieux()
  on.exit(unlink(cache, recursive = TRUE))
  local_mocked_bindings(
    lire_epci = function(chemin) base_epci_milieux,
    .package = "lusk"
  )

  payload <- payload_milieux_test(cache)

  # le payload de l'indicateur livré : les deux clés du thème (issue #239) —
  # l'état M2/M3 (artif_par_habitant) et la série annuelle (conso_enaf_annuel)
  expect_named(payload, c("indicateurs", "territoires", "apercu"))
  expect_true(all(payload$indicateurs$theme == "milieux"))
  expect_setequal(unique(payload$indicateurs$key),
                  c("artif_par_habitant", "conso_enaf_annuel"))
  # 10 territoires x 2 (l'état M2/M3) + 10 x 14 (annuels) = 160 lignes
  expect_equal(nrow(payload$indicateurs), 160)
  expect_equal(nrow(payload$territoires), 10)
  expect_setequal(unique(payload$territoires$type),
                  c("commune", "epci", "departement", "region"))
  # le cache de ce run n'a PAS les archives OCS-GE (chemin rétro-compatible,
  # #237) : l'état par habitant reste publié, ses lignes toutes NA
  etat <- payload$indicateurs[payload$indicateurs$key == "artif_par_habitant", ]
  expect_equal(nrow(etat), 10 * 2)
  expect_true(all(is.na(etat$value)))
  expect_true(all(etat$unit == "m²/hab"))
})

test_that("un re-run Milieux est idempotent : même payload, aucune ligne dupliquée", {
  cache <- cache_milieux()
  on.exit(unlink(cache, recursive = TRUE))
  local_mocked_bindings(
    lire_epci = function(chemin) base_epci_milieux,
    .package = "lusk"
  )

  premier <- payload_milieux_test(cache)
  second <- payload_milieux_test(cache)

  ind <- second$indicateurs
  expect_equal(nrow(ind), 160)  # 10 territoires x (2 lignes d'état + 14 annuels)
  expect_equal(anyDuplicated(ind[c("territoire", "key", "detail")]), 0L)
  expect_identical(second$indicateurs, premier$indicateurs)
  expect_equal(nrow(second$territoires), 10)
})

test_that("le téléchargement Milieux est idempotent : une seule fois, le cache fait foi (les quatorze sources, OCS-GE et patchs compris)", {
  cache <- tempfile("cache-dl-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))

  telecharge <- character(0)
  local_mocked_bindings(
    telecharger_fichier = function(url, cible, ...) {
      telecharge <<- c(telecharge, basename(cible))
      if (grepl("\\.zip$", cible)) {
        writeBin(mini_zip_milieux(), cible)
      } else if (grepl("\\.7z$", cible)) {
        writeBin(mini_7z(), cible)  # les OCS-GE : la signature 7-Zip suffit
      } else {
        writeLines("idcom,idcomtxt,iddep", cible)
      }
    },
    .package = "lusk"
  )

  # premier appel : les sources du manifeste sont téléchargées (les quatorze)
  premier <- download_sources(MANIFEST_MILIEUX, cache)
  attendus <- c("epci_au_01-01-2025.zip", "conso-com.csv",
                "DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip",
                MANIFEST_MILIEUX_OCSGE$fichier, MANIFEST_MILIEUX_PATCH$fichier)
  expect_setequal(telecharge, attendus)
  expect_equal(premier$status, rep("frais", nrow(MANIFEST_MILIEUX)))

  # deuxième appel : le cache fait foi, RIEN n'est re-téléchargé
  second <- download_sources(MANIFEST_MILIEUX, cache)
  expect_setequal(telecharge, attendus)
  expect_equal(second$status, rep("frais", nrow(MANIFEST_MILIEUX)))
  expect_equal(sum(telecharge == "conso-com.csv"), 1L)
  expect_equal(sum(grepl("[.]7z$", telecharge)), 11L)
})
