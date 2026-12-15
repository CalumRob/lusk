# agregats_stationnement ---------------------------------------------------------
# Agrégat couche 1 v2 du stationnement (issue #1363 PR1) : les places vélo du
# hub Ecolab (dernier millésime par commune, M-D21) et les places voiture
# estimées depuis OSM (zéro porté par l'univers communal), sommées par
# territoire du squelette canonique, plus le dénominateur population RP 2023
# canonique (Q-M9, depuis l'agrégat population partagé — jamais la population
# du hub vélo). `annee` porte le millésime du hub par commune (NA au-dessus :
# ce n'est pas une statistique territoriale, la lock M-D21 lit les communes).
construire_agregats_stationnement <- function(brut_stationnement, parkings, osm,
                                              limites, population, squelette) {
  velo <- calculer_stationnement_velo_communes(brut_stationnement) %>%
    dplyr::transmute(code = as.character(commune), places_velo = places,
                     annee = as.character(annee))
  voiture <- calculer_stationnement_voiture_communes(parkings, osm, limites) %>%
    dplyr::transmute(code = as.character(commune), places_voiture)
  communes_squelette <- squelette %>%
    dplyr::filter(type == "commune") %>%
    dplyr::transmute(code = as.character(code))
  par_commune <- communes_squelette %>%
    dplyr::left_join(velo, by = "code") %>%
    dplyr::left_join(voiture, by = "code") %>%
    dplyr::mutate(places_voiture = dplyr::coalesce(places_voiture, 0))
  colonnes <- c("places_velo", "places_voiture")
  table <- agreger_sur_squelette_mobilite(
    par_commune, squelette, colonnes)
  table <- joindre_population_mobilite(table, population)
  dplyr::left_join(table, velo[c("code", "annee")], by = "code")
}
