# VINTAGES_MOBILITE_OCSGE_RESEAUX -----------------------------------------------
# Les quatre états départementaux sont des entrées techniques du manifeste
# (pour le téléchargement) mais forment une seule source éditoriale pour la
# clé `surface_reseaux_routiers`. La version porte explicitement la fenêtre
# couverte : les millésimes les plus récents disponibles pour les quatre
# départements bretons.
VINTAGES_MOBILITE_OCSGE_RESEAUX <- tibble::tribble(
  ~id, ~source, ~version, ~licence, ~date_reference, ~date_publication,
  "ocsge_reseaux_routiers",
  "IGN — OCS GE v2.0 (Nouvelle Génération) — occupation du sol et usage des réseaux routiers en Bretagne",
  "2023–2025", "lov2", "2023-01-01", "2026-07-03"
)

# Producer-owned derived-source declaration (#1189). The editorial id stays in
# provenance; the freeze resolves it to the exact locked inputs used to build it.
declaration_source_derivee_ocsge <- function() list(
  source_id = "ocsge_reseaux_routiers", kind = "locked",
  inputs = c(IDS_OCSGE_ARTIFICIALISATION_COURANTS, "communes_limites", "epci"))

# agregats_surface_routiere -----------------------------------------------------
# Agrégat couche 1 v2 de la surface routière OCS-GE US4.1.1 (issue #1363 PR1) :
# les deux mesures additives communales (surface routière m² et aire communale
# m²) sommées par territoire du squelette canonique — le part est le ratio des
# deux, jamais un taux porté par l'agrégat. Une commune absente des limites
# reste NA et ne contribue à aucun niveau.
construire_agregats_surface_routiere <- function(brut_surface_routiere, limites,
                                                 squelette) {
  communes <- calculer_surface_reseaux_routiers_communes(
    brut_surface_routiere, limites) %>%
    dplyr::transmute(code = as.character(commune),
                     surface_routiere_m2, aire_m2)
  agreger_sur_squelette_mobilite(
    communes, squelette, c("surface_routiere_m2", "aire_m2"))
}

# vintages_surface_routiere -----------------------------------------------------
# La table des vintages de l'agrégat surface routière (issue #1363 PR1) : la
# projection directe de `communes_limites` plus la ligne composite éditoriale
# `ocsge_reseaux_routiers` (les quatre états OCS-GE techniques sont filtrés —
# la déclaration dérivée declaration_source_derivee_ocsge reste la leur).
vintages_surface_routiere <- function(cache = "data/raw") {
  ids <- as.character(c(MANIFEST_COMMUNES_LIMITES$id,
                        IDS_OCSGE_ARTIFICIALISATION_COURANTS))
  manifest <- sources_pour(ids)
  techniques <- IDS_OCSGE_ARTIFICIALISATION_COURANTS
  dplyr::bind_rows(
    vintages_depuis_manifest(
      manifest[!manifest$id %in% techniques, , drop = FALSE], cache = cache),
    VINTAGES_MOBILITE_OCSGE_RESEAUX
  )
}
