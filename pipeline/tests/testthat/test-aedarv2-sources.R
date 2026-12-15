# Sources AEDAR v2 de #1363 PR4 ------------------------------------------------
# Les QUATRE agrégats territoriaux AEDAR (commune, epci, departement, region)
# sont des sources dérivées épinglées par octets, enregistrées dans le
# fragment MANIFEST_AEDAR (sources_aedar.R) : ids, fichiers, URLs de
# AEDAR_SOURCE_RESOURCES, pins SHA-256 hexadécimales complètes, mode manuel,
# vintage 2026-v1, licence odbl, publication 2026-09-30.

test_that("MANIFEST_AEDAR : les quatre agrégats territoriaux, pins, mode et contrat", {
  frag <- sources_pour(MANIFEST_AEDAR$id)
  expect_equal(nrow(frag), 4L)
  expect_identical(
    as.character(frag$id),
    paste0("aedar_aggregate_", c("commune", "epci", "departement", "region")))
  expect_identical(
    as.character(frag$fichier),
    paste0("aggregates-", c("commune", "epci", "departement", "region"),
           "-53-2026v1.parquet"))
  expect_true(verifier_contrat_mobilite_aedar_agregats(frag))
  expect_true(all(frag$mode == "manuel"))
  expect_true(all(frag$type == "fichier"))
  expect_true(all(frag$vintage == "2026-v1"))
  expect_true(all(frag$licence == "odbl"))
  expect_true(all(is.na(frag$date_reference)))
  expect_true(all(frag$date_publication == "2026-09-30"))
  # Pins SHA-256 calculés sur les fichiers réels du PC (receipt PR4).
  expect_identical(as.character(frag$sha256), c(
    "66333a73f126861bd5ba58c25b133b39ae6db35c8d901c5c5de7574d4368ef57",
    "c06b9ff3087bfb07f92abad52453a976ccbc7315adeec23cc7599b5c372ecb33",
    "cafbbcf7295d5909230b4ddc12c3bf16ded8a952d42f116475bb0c13183ce557",
    "86a8c67d01ca0a6eba4969f1a1f515e9deb200f4f7cfbef2e9026f18de3dc090"))
  # URLs et fichiers sont ceux de l'inventaire producteur AEDAR.
  agr <- AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind == "aggregate", ]
  expect_identical(as.character(frag$url),
                   agr$url[match(as.character(frag$fichier), agr$filename)])
  # Base de vintage déclarée pour chacun.
  expect_true(all(vapply(as.character(frag$id), function(id)
    identical(base_vintage(id), "declaree"), logical(1))))
  # vintages_aedar projette exactement ces quatre sources.
  vt <- vintages_aedar(cache = tempfile("cache-vide-"))
  expect_setequal(as.character(vt$id), as.character(frag$id))
  expect_true(all(vt$version == "2026-v1"))
  expect_true(all(vt$licence == "odbl"))
  expect_true(all(vt$date_publication == "2026-09-30"))
})

test_that("verifier_contrat_mobilite_aedar_agregats refuse chaque champ altéré", {
  frag <- sources_pour(MANIFEST_AEDAR$id)
  faux <- frag; faux$id[1] <- "aedar_aggregate_autre"
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "id")
  faux <- frag; faux$fichier[1] <- "autre.parquet"
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "fichier")
  faux <- frag; faux$url[1] <- "https://example.invalid/autre.parquet"
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "url")
  faux <- frag; faux$vintage[1] <- "2025-v1"
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "vintage")
  faux <- frag; faux$licence[1] <- "lov2"
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "licence")
  faux <- frag; faux$mode[1] <- "cron"
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "mode")
  faux <- frag; faux$date_publication[1] <- "2026-01-01"
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "dates")
  faux <- frag; faux$sha256[1] <- NA_character_
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "sha256")
  faux <- frag; faux$sha256[1] <- "abc"
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "sha256")
  faux <- frag; faux$sha256[1] <- paste(rep("A", 64), collapse = "")
  expect_error(verifier_contrat_mobilite_aedar_agregats(faux), "sha256")
  expect_error(verifier_contrat_mobilite_aedar_agregats(frag[-1, ]), "forme")
})
