# agregats_voitures_menage ------------------------------------------------------
# Agrégat couche 1 v2 de la demande (issue #1363 PR1) : les COMPTES voitures
# par ménage par territoire du squelette canonique, sans taux — la ressource
# publiera les Composantes (les trois parts sont les ratios de ces comptes sur
# menages_total). Une commune absente du cube RP reste NA et ne contribue à
# aucun niveau (même loi que l'ancien agreger_voitures_territoires).
construire_agregats_voitures_menage <- function(brut_voitures_menage, squelette) {
  colonnes <- c("menages_total", "menages_sans_voiture",
                "menages_une_voiture", "menages_deux_plus")
  if (!is.data.frame(brut_voitures_menage) ||
      !all(c("commune", colonnes) %in% names(brut_voitures_menage))) {
    stop("construire_agregats_voitures_menage — le brut doit porter commune, ",
         paste(colonnes, collapse = ", "), ".", call. = FALSE)
  }
  donnees <- brut_voitures_menage %>%
    dplyr::transmute(code = as.character(commune), menages_total,
                     menages_sans_voiture, menages_une_voiture,
                     menages_deux_plus)
  agreger_sur_squelette_mobilite(donnees, squelette, colonnes)
}
