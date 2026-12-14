# population_menages --------------------------------------------------------------
# Le pivot ménages du RP (D2, issue #1424 S7 P1) : nombre de ménages et
# population des ménages (2023, lignes totales des résidences principales).
# L'assembleur vit dans agregats_population.R.

# pivoter_menages --------------------------------------------------------------
# Ménages (dossier complet) : nombre de ménages et population des ménages —
# les lignes totales (TPH = _T, PCS = _T) des résidences principales.
pivoter_menages <- function(long) {
  long %>%
    dplyr::filter(
      GEO_OBJECT == "COM",
      RP_MEASURE %in% c("DWELLINGS", "DWELLINGS_POPSIZE"),
      OCS == "DW_MAIN", TPH == "_T", PCS == "_T",
      TIME_PERIOD == 2023, OBS_STATUS == "A"
    ) %>%
    dplyr::select(GEO, RP_MEASURE, OBS_VALUE) %>%
    tidyr::pivot_wider(id_cols = GEO, names_from = RP_MEASURE, values_from = OBS_VALUE) %>%
    dplyr::rename(menages = DWELLINGS, population_menages = DWELLINGS_POPSIZE)
}
