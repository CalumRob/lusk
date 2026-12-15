# aedar_agregats -----------------------------------------------------------------
# #1363 PR4 : la chaîne couche 1 de l'AEDAR v2 (admin seulement ; les zonages
# sont des cohortes, décision owner round 2) — le brut des quatre agrégats
# territoriaux épinglés par SHA-256, l'agrégat `agregats_aedar` sur le
# squelette canonique et la table des vintages du sujet. Les fonctions
# historiques du producteur AEDAR (validation, projections, presets) restent
# dans aedar_aggregates.R jusqu'à la retraite PR5.

# vintages_aedar -----------------------------------------------------------------
# La table des vintages du sujet AEDAR : les quatre agrégats territoriaux
# enregistrés dans MANIFEST_AEDAR, projetés depuis le registre des sources.
vintages_aedar <- function(cache = "data/raw") {
  vintages_depuis_manifest(
    sources_pour(as.character(MANIFEST_AEDAR$id)), cache = cache)
}
