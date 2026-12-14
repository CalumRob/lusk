# population_serie ----------------------------------------------------------------
# Le pivot de la série historique du RP (D1, issue #1424 S7 P1) : population à
# TOUS les millésimes présents dans le fichier épinglé, superficie,
# naissances/décès du millésime courant — une ligne par commune. L'assembleur
# et l'agrégateur vivent dans agregats_population.R ; le lecteur partagé de
# la base des EPCI vit dans sources_epci.R.

# pivoter_serie ----------------------------------------------------------------
# Série historique du recensement : population à TOUS les millésimes présents
# dans le fichier (les trois épinglés du contrat — 1968/2017/2023 — sous
# leurs noms historiques, les autres en population_<année>, #1359),
# superficie, naissances/décès cumulés entre recensements — une ligne par
# commune. OBS_STATUS = "A" écarte les lignes K/W (doublons d'inclusion) ;
# on ne garde que les mesures et périodes du contrat.

# Les millésimes RP épinglés du pivot de la série historique : LA source
# unique des bornes temporelles de la population — le pivot, la fenêtre inter-
# recensement (PERIODE_TRAJECTOIRE) et les clés `periode`/`annee` des ressources v2
# (ressources_population.R, #1359) dérivent tous d'ici, jamais de littéraux
# recopiés. Le pivot conserve en outre TOUT millésime POP présent dans le
# fichier épinglé (colonnes population_<année>) : la liste réelle s'atteste
# sur le fichier réel, elle ne se devine pas dans le code.
ANNEE_POP_DEBUT <- 1968L
ANNEE_POP_PRECEDENTE <- 2017L
ANNEE_POP_COURANTE <- 2023L

# Le nom de la colonne du premier millésime épinglé, dérivé de l'épingle
# (revue #1401 S3) — le pivot, l'assembleur, colonnes_population() et les
# builders v2 le lisent ici, jamais recopié en littéral.
COL_POP_DEBUT <- paste0("population_", ANNEE_POP_DEBUT)

# PERIODE_TRAJECTOIRE : la fenêtre inter-recensement (POP 2017 -> POP 2023,
# 6 ans) — les DEUX mêmes millésimes que le taux / 6 et la population
# moyenne d'ADR-0011. La clé `periode` v2 des taux en dérive ci-dessous ;
# les builders la lisent, jamais un littéral recopié (#1359 PR3 :
# l'ancienne publication de la fenêtre dans le payload d'Histoire est
# supprimée avec lui).
PERIODE_TRAJECTOIRE <- paste0(ANNEE_POP_PRECEDENTE, "-", ANNEE_POP_COURANTE)

# La clé `periode` v2 de la même fenêtre (trait d'union -> underscore) et sa
# durée en années — dérivées des millésimes épinglés, partagées avec les
# builders des taux (#1359 Q2).
CLE_PERIODE_TRAJECTOIRE <- gsub("-", "_", PERIODE_TRAJECTOIRE, fixed = TRUE)
DUREE_TRAJECTOIRE <- ANNEE_POP_COURANTE - ANNEE_POP_PRECEDENTE

# La clé `periode` v2 de l'évolution longue (POP du premier millésime
# épinglé -> POP courant, #1359 Q2).
CLE_PERIODE_EVOLUTION_LONGUE <- paste0(ANNEE_POP_DEBUT, "_", ANNEE_POP_COURANTE)

pivoter_serie <- function(long) {
  pivote <- long %>%
    dplyr::filter(
      GEO_OBJECT == "COM", # une commune réapparaît comme BV2022/AAV2020, etc.
      OBS_STATUS == "A",
      RP_MEASURE == "POP" |
        (RP_MEASURE %in% c("SUP", "BRTH", "DEATH") &
           TIME_PERIOD == ANNEE_POP_COURANTE)
    ) %>%
    dplyr::select(GEO, RP_MEASURE, TIME_PERIOD, OBS_VALUE) %>%
    tidyr::pivot_wider(
      id_cols = GEO,
      names_from = c(RP_MEASURE, TIME_PERIOD),
      values_from = OBS_VALUE
    )

  # Les colonnes épinglées du contrat (les trois millésimes POP du thème et
  # les mesures du millésime courant) — absentes de la source = refus
  # bruyant nommant la colonne, jamais un renommage muet.
  epinglees <- stats::setNames(
    c(paste0("POP_", ANNEE_POP_COURANTE),
      paste0("POP_", ANNEE_POP_DEBUT),
      paste0("POP_", ANNEE_POP_PRECEDENTE),
      paste0("SUP_", ANNEE_POP_COURANTE),
      paste0("BRTH_", ANNEE_POP_COURANTE),
      paste0("DEATH_", ANNEE_POP_COURANTE)),
    c("population", COL_POP_DEBUT, "population_precedente",
      "superficie_km2", "naissances", "deces"))
  manquantes <- setdiff(epinglees, names(pivote))
  if (length(manquantes)) {
    stop("Série historique incomplète : colonne(s) épinglée(s) absente(s) de ",
         "la source : ", paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  names(pivote)[match(epinglees, names(pivote))] <- names(epinglees)

  # Tout autre millésime POP présent dans le fichier est conservé sous
  # population_<année> (#1359 : la ressource v2 `population` les publie) —
  # colonnes en plus seulement, rien n'est retiré des colonnes épinglées,
  # donc les sorties existantes de la population sont inchangées.
  extras <- grep("^POP_[0-9]+$", names(pivote), value = TRUE)
  if (length(extras)) {
    names(pivote)[match(extras, names(pivote))] <-
      paste0("population_", sub("^POP_", "", extras))
  }
  pivote
}
