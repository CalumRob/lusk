# agregats_offre_cyclable -------------------------------------------------------
# Agrégat couche 1 v2 de l'offre cyclable (issue #1363 PR1) : les longueurs
# protégé / partagé / total en géométrie unique par commune (calculées par le
# calcul communal unique avec l'univers des communes du squelette) sommées par
# territoire, plus le dénominateur population RP 2023 canonique (Q-M9, depuis
# l'agrégat population partagé — jamais la population du hub vélo). Une commune
# sans aménagement porte 0 (zéro porté par l'univers) ; une commune absente de
# la table de population est refusée par le calcul communal (population non
# positive, M-D27).
construire_agregats_offre_cyclable <- function(brut_amenagements_cyclables,
                                               population, squelette) {
  pop_communes <- squelette %>%
    dplyr::filter(type == "commune") %>%
    dplyr::transmute(commune = as.character(code)) %>%
    dplyr::left_join(
      population %>%
        dplyr::transmute(commune = as.character(code),
                         population = population),
      by = "commune")
  communes <- calculer_offre_cyclable_communes(
    brut_amenagements_cyclables, pop_communes) %>%
    dplyr::transmute(code = as.character(commune), protege_longueur,
                     partage_longueur, total_longueur)
  colonnes <- c("protege_longueur", "partage_longueur", "total_longueur")
  table <- agreger_sur_squelette_mobilite(communes, squelette, colonnes)
  joindre_population_mobilite(table, population)
}
