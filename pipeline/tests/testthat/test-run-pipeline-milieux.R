# test-run-pipeline-milieux -----------------------------------------------------
# Le téléchargement des sources Milieux par les fonctions du thème (#1354 :
# run_pipeline est supprimé) : les sources du manifeste téléchargées une
# seule fois (cache idempotent). Le payload Milieux par les fonctions du
# thème (anciennement couvert ici) est retiré avec le payload classique
# (#1362 PR3, dernier thème) : les faits vivent dans les formes communes
# v2 (test-ressources-milieux-v2.R) et l'idempotence est prouvée par
# l'aller-retour écrivain/lecteur v2 (identical()). Le réseau et les vrais
# fichiers n'entrent jamais dans la boucle de test.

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
  premier <- download_sources(sources_pour(registre_agregats()[["milieux"]]$sources), cache)
  attendus <- c("epci_au_01-01-2025.zip", "conso-com.csv",
                "DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip",
                MANIFEST_OCSGE$fichier, MANIFEST_OCSGE_PATCH$fichier)
  expect_setequal(telecharge, attendus)
  expect_equal(premier$status, rep("frais", nrow(sources_pour(registre_agregats()[["milieux"]]$sources))))

  # deuxième appel : le cache fait foi, RIEN n'est re-téléchargé
  second <- download_sources(sources_pour(registre_agregats()[["milieux"]]$sources), cache)
  expect_setequal(telecharge, attendus)
  expect_equal(second$status, rep("frais", nrow(sources_pour(registre_agregats()[["milieux"]]$sources))))
  expect_equal(sum(telecharge == "conso-com.csv"), 1L)
  expect_equal(sum(grepl("[.]7z$", telecharge)), 11L)
})
