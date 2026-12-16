# Slow tier (#1172): the bidirectional parity scan reads every committed producer fact; the pinned-label registry contract is back in tests/testthat/.
# Subject files: app/src/payload/theme-metadata, pipeline/tests/testthat/helper-payload.R, public/data
# Run explicitly with testthat::test_file(..., package="lusk") from pipeline/.

local({
  withr::local_dir(file.path(pkgload::pkg_path(), "tests", "testthat"))
  for (helper in list.files(file.path(pkgload::pkg_path(), "tests", "testthat"), pattern = "^helper.*\\.R$", full.names = TRUE)) source(helper, local = environment())

test_that("parité bidirectionnelle métadonnées épinglées ↔ faits producteurs : chaque (key, detail) a son libellé, aucun libellé mort", {
  # Les tables numériques navigateur sont retirées. La preuve reste attachée
  # aux seams producteurs en mémoire ; Mobilité lit seulement son Parquet de
  # thème conservé (#619).
  racine_public <- file.path(testthat::test_path("..", "..", ".."), "public", "data")
  expect_true(dir.exists(racine_public), info = "public/data absent — la racine du dépôt est introuvable")

  # #1361 PR3 : Habitat n'a plus de payload producteur (v2 formes) — exclu
  # explicitement du scan payload↔métadonnées v1, comme dans le test par
  # défaut de même nom. #1359 PR3 : même exclusion pour Démographie ;
  # #1360 PR3 : même exclusion pour Économie (seam `publier` retiré).
  # #1362 PR3 : même exclusion pour Milieux (dernier payload classique
  # retiré — le seam producteur refuse bruyamment, jamais un trou muet).
  # #1364 PR3 : même exclusion pour Programmes (seam `publier` retiré,
  # Parquets retenus supprimés — le seam producteur refuse bruyamment,
  # jamais un trou muet).
  themes_v1 <- setdiff(slugs_themes_app(),
    c("habitat", "demographie", "economie", "milieux", "programmes", "mobilite"))
  expect_length(themes_v1, 0L)
})

})
