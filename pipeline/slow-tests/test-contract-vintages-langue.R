# Slow tier (#1172): scans every committed producer payload and vintages table to protect
# Subject files: pipeline/R, app/src/payload/theme-metadata, pipeline/tests/testthat/helper-payload.R, public/data
# the public source-label language contract (no pipeline artefact ids in published labels).
# Run from pipeline/: Rscript -e "pkgload::load_all('.', quiet=TRUE); testthat::test_file('slow-tests/test-contract-vintages-langue.R', package='lusk')"

for (helper in list.files(file.path(pkgload::pkg_path(), "tests", "testthat"), pattern = "^helper.*\\.R$", full.names = TRUE)) source(helper)

# test-contract-vintages-langue -------------------------------------------------
# Le contrat de langue publique sur les labels de source des faits producteurs (issue #365) :
# le miroir pipeline du test MOTS_INTERNES de l'app (methodes-indicateurs.spec.ts).
# L'app rend ce que le payload dit (ADR-0003) — la fiche estampille les lignes du
# payload avec vintage_source (formaterVintage) et la table des vintages alimente
# la page Méthodes. Le contrat : AUCUN label de source committé ne porte un id
# d'artefact du pipeline — la même vocabulaire que l'app blackliste dans ses
# définitions, appliquée au payload réel.
# Cela ferme le trou que le test de parité #336 ne voit pas (il compare
# registre-app ↔ registre-app, jamais la table vintages committée ni les
# estampilles du payload) : un id d'artefact réintroduit dans un manifeste et
# publié échoue ici, sur la sortie du producteur qui possède ces faits.

# Le vocabulaire du pipeline à ne jamais publier (miroir de MOTS_INTERNES de
# methodes-indicateurs.spec.ts — les mots des définitions de l'app, appliqués
# ici aux labels de source).
motifs_artefacts <- c(
  "dpe03existant", "sirene-v3", "\\.rds", "parquet",
  "manifeste", "artefact", "gate"
)

# La racine donne accès aux seuls artefacts producteurs partagés conservés.
racine_public <- file.path(testthat::test_path("..", "..", ".."), "public", "data")

# collecter les valeurs des clés « source » et « vintage_source » dans les
# tables producteurs (la table vintages porte `source`, les faits portent
# `vintage_source` ; les champs `note` ne sont PAS
# balayés — ils sont internes par design, ticket #365 §guardrails).
valeurs_sources <- function(objet) {
  if (is.data.frame(objet)) {
    noms <- names(objet)
    cles <- noms[noms %in% c("source", "vintage_source")]
    unlist(lapply(cles, function(cl) as.character(objet[[cl]])), use.names = FALSE)
  } else if (is.list(objet)) {
    unlist(lapply(objet, valeurs_sources), use.names = FALSE)
  } else {
    character(0)
  }
}

test_that("aucun label de source producteur ne porte un id d'artefact du pipeline", {
  withr::local_dir(file.path(pkgload::pkg_path(), "tests", "testthat"))
  expect_true(dir.exists(racine_public),
              info = "public/data absent — la racine du dépôt est introuvable")

  # #1361 PR3 : Habitat n'a plus de payload producteur v1 à scanner (ses
  # faits sont des formes communes v2, descripteur fermé) — exclusion
  # explicite, jamais un trou silencieux dans le scan. #1359 PR3 : même
  # exclusion pour Démographie ; #1360 PR3 : même exclusion pour Économie.
  # #1362 PR3 : même exclusion pour Milieux (dernier payload classique retiré).
  # #1364 PR3 : même exclusion pour Programmes (seam `publier` retiré).
  producteurs <- lapply(setdiff(slugs_themes_app(), c("habitat", "demographie", "economie", "milieux", "programmes", "mobilite")), function(theme) {
    stats::setNames(list(lire_indicateurs_producteur_fixture(theme, racine_public)),
                    paste(theme, "indicateurs", sep = "/"))
  })
  # #1507: the v1 static parquet copies retired; the committed vintages table
  # lives in the same JSON projection public/data/vintages.json.
  tables <- c(list(vintages=jsonlite::fromJSON(
    file.path(racine_public, "vintages.json"), simplifyDataFrame = TRUE)),
    unlist(producteurs, recursive=FALSE))

  for (nom in names(tables)) {
    valeurs <- valeurs_sources(tables[[nom]])
    for (motif in motifs_artefacts) {
      fautifs <- unique(valeurs[grepl(motif, valeurs, ignore.case = TRUE)])
      expect_true(length(fautifs) == 0L, info = paste0(
        nom, " — label de source portant « ", motif, " » : ",
        paste(fautifs, collapse = " | ")))
    }
  }
})
