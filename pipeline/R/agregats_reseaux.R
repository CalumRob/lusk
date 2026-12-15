# agregats_reseaux --------------------------------------------------------------
# Agrégat couche 1 v2 des réseaux t/b/c (issue #1363 PR1) : les longueurs
# communales fusionnées t/c (OSM) + b (Geovelo) sommées par territoire du
# squelette canonique, plus le dénominateur population RP 2023 canonique
# (Q-M9, depuis l'agrégat population partagé). Une commune absente des deux
# tables de réseau reste NA et ne contribue à aucun niveau.
construire_agregats_reseaux <- function(brut_reseaux_osm, amenagements,
                                        limites, population, squelette) {
  tc <- calculer_reseaux_communes(brut_reseaux_osm, limites)
  velo <- calculer_reseaux_velo_communes(amenagements, limites)
  communes <- fusionner_reseaux_velo_communes(tc, velo) %>%
    dplyr::transmute(code = as.character(commune),
                     longueur_t, longueur_b, longueur_c)
  colonnes <- c("longueur_t", "longueur_b", "longueur_c")
  table <- agreger_sur_squelette_mobilite(communes, squelette, colonnes)
  joindre_population_mobilite(table, population)
}
