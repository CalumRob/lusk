# test-theme-metadata-app-content ------------------------------------------------
# #1374 : les contrats de contenu du canon app-owned qui restent vérifiables
# côté producteur (ils croisent le JSON avec des manifests R). Le JSON est lu
# dans l'UNIQUE copie de l'app via helper-theme-metadata-app.R.

test_that("la provenance B316 et IRVE publiée suit les manifests canoniques", {
  metadata <- lire_metadata_app("mobilite")

  bpe <- metadata$source_records$bpe_b316$vintages[[1]]
  irve <- metadata$source_records[["bornes-recharges"]]$vintages[[1]]
  bpe_manifest <- MANIFEST_MOBILITE_BPE_B316[1, ]
  irve_manifest <- MANIFEST_MOBILITE_BORNES[1, ]

  expect_identical(bpe$version, as.character(bpe_manifest$vintage))
  expect_identical(bpe$dateReference, as.character(bpe_manifest$date_reference))
  expect_identical(bpe$datePublication, as.character(bpe_manifest$date_publication))
  expect_identical(irve$version, as.character(irve_manifest$vintage))
  expect_identical(irve$dateReference, as.character(irve_manifest$date_reference))
  expect_identical(irve$datePublication, as.character(irve_manifest$date_publication))
})
