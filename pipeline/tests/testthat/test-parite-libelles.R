# test-parite-libelles ---------------------------------------------------------
# Les libellés payload-owned (issue #318) — les gardes de parité bidirectionnelle
# qui verrouillent le contrat de vocabulaire :
#   1. le registre du pipeline (la colonne `libelle` de indicateurs_mobilite()) et
#      la carte indicator_labels du fichier épinglé theme_<theme>.json sont
#      EXACTEMENT la même vocabulaire — le pipeline déclare ce que la fiche
#      rend, jamais deux mots pour la même clé ;
#   2. les faits issus des producteurs de fixture (le Parquet Mobilité conservé
#      inclus) et les métadonnées épinglées sont en parité bidirectionnelle : chaque ligne
#      (key, detail) publiée a son libellé (indicator_labels pour la clé,
#      detail_labels pour le détail), et aucun libellé de détail déclaré n'est
#      mort (chaque détail déclaré est publié quelque part dans le payload).
# La carte (miroir de la fiche) et la fiche lisent ces libellés ; une clé
# brute ne peut jamais revenir à l'écran — ces gardes prouvent que la
# vocabulaire vit dans les métadonnées, pas dans l'app.

test_that("indicator_labels du fichier épinglé == la colonne libelle du registre (le pipeline déclare la vocabulaire)", {
  # #1361 PR3 : Habitat n'a plus de registre pipeline INDICATEURS_HABITAT —
  # ses libellés sont app-owned (le descripteur v2 est facts-only, testé dans
  # tests ressources logement_stock/dpe/prix_dvf). #1359 PR3 : même retrait pour Démographie
  # (INDICATEURS_DEMOGRAPHIE supprimé, descripteur v2 facts-only testé dans
  # test-ressources-population-v2.R). #1360 PR3 : même retrait pour
  # Économie (INDICATEURS_ECONOMIE supprimé avec le seam `publier`,
  # descripteur v2 facts-only testé dans test-ressources-economie-v2.R).
  # Exclusions explicites, jamais un skip muet : la parité registre↔JSON
  # ne porte que sur les thèmes encore en payload v1.
  # #1362 PR3 : même retrait pour Milieux (INDICATEURS_MILIEUX supprimé
  # avec le dernier payload classique — descripteur v2 facts-only).
  # #1364 PR3 : même retrait pour Programmes (INDICATEURS_PROGRAMMES
  # supprimé avec le seam `publier` — descripteur v2 facts-only).
  # #1363 PR5 : Mobilité quitte le payload v1 (seam retiré, Parquet supprimé) ;
  # aucun thème ne porte plus de registre pipeline. La liste est vérifiée
  # explicitement : un thème futur doit être traité, jamais ignoré en silence.
  themes_v1 <- setdiff(slugs_themes_app(),
    c("habitat", "demographie", "economie", "milieux", "programmes", "mobilite"))
  expect_length(themes_v1, 0L)
})
