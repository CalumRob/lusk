# agregats_ravitaillement --------------------------------------------------------
# Agrégat couche 1 v2 du ravitaillement (issue #1363 PR1) : le compte des
# bornes de recharge IRVE (zéro porté par l'univers communal), le compte B316
# des stations-service (une observation BPE absente propage NA à son commune et
# à tous ses niveaux — règle poison M-D6) et le dénominateur population RP 2023
# canonique (Q-M9, depuis l'agrégat population partagé). Les taux et le ratio
# EV/fuel sont les ratios de ces comptes, jamais portés par l'agrégat.
construire_agregats_ravitaillement <- function(brut_bornes, stations_service,
                                               population, squelette) {
  communes_squelette <- squelette %>%
    dplyr::filter(type == "commune") %>%
    dplyr::transmute(CODGEO = as.character(code))
  bornes <- calculer_bornes_communes(brut_bornes, communes_squelette) %>%
    dplyr::transmute(code = as.character(commune), nb_bornes)
  par_commune <- communes_squelette %>%
    dplyr::transmute(code = CODGEO) %>%
    dplyr::left_join(bornes, by = "code") %>%
    dplyr::mutate(nb_bornes = dplyr::coalesce(as.integer(nb_bornes), 0L))
  if (!is.data.frame(stations_service) ||
      !all(c("commune", "fuel") %in% names(stations_service))) {
    stop("construire_agregats_ravitaillement — la table stations-service doit ",
         "porter commune et fuel.", call. = FALSE)
  }
  stations <- stations_service %>%
    dplyr::transmute(code = as.character(commune),
                     stations_service = as.numeric(fuel))
  par_commune <- dplyr::left_join(par_commune, stations, by = "code")
  table <- agreger_sur_squelette_mobilite(
    par_commune, squelette, c("nb_bornes", "stations_service"),
    poison = "stations_service")
  joindre_population_mobilite(table, population)
}
