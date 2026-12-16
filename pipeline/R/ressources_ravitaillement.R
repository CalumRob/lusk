# ressources_ravitaillement ------------------------------------------------------
# Les définitions de ressources v2 du ravitaillement (#1363 PR2, ADR-0053/
# ADR-0054) : la couche 2 tranche l'agrégat `agregats_ravitaillement`
# (construire_agregats_ravitaillement) en cinq ressources — deux valeurs
# (bornes_recharge, stations_service), deux taux composables sur la
# population RP 2023 canonique (bornes_recharge_1000, stations_service_1000)
# et un ratio de comptes composable (bornes_ev_par_station_service). Contrat
# d'entrée uniforme : agregats, jeu_reference, vintages ; sortie
# list(cellules, descripteur) ; écriture par ecrire_forme_commune().
#
# Q-M9 : les taux / 1 000 hab. divisent par la population RP 2023 canonique
# (`population`, source `serie_historique`) — jamais par le hub. Les deux
# comptes de bornes sont des repools des lignes de stations IRVE (`repool`
# grain `irve_stations` à tous les niveaux, commune comprise) ; le ratio
# bornes/stations est déclaré repool du même grain (M-D10, le côté compté par
# repool) ; les stations-service B316 sont un compte publié par commune dans
# le brut puis sommé (`source`/`sum`, règle poison M-D6 portée par l'agrégat :
# une valeur NA reste not_available sans nombres). Aucun seuil : statut_valeur
# / statut_part partagés (zéro mesuré, dénominateur nul ou absent =>
# not_available). Les zonages restent not_available sans déclaration (loi A).

GRAIN_IRVE_STATIONS <- "irve_stations"

ressource_bornes_recharge <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, "nb_bornes", "bornes_recharge")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- "bornes-recharges"
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = bloc_valeur(
      jeu_reference, statut_valeur(lignes$nb_bornes),
      rep(1L, length(ordre))),
    descripteur = descripteur_ressource(
      "bornes_recharge", "bornes", FALSE, list(), jeu_reference,
      sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        GRAIN_IRVE_STATIONS),
      combinaison = "somme")
  )
}

ressource_bornes_recharge_1000 <- function(agregats, jeu_reference,
                                           vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("nb_bornes", "population"),
                    "bornes_recharge_1000")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("bornes-recharges", "serie_historique")
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = cellules_part(
      jeu_reference,
      statut_part(lignes$nb_bornes, lignes$population)),
    descripteur = descripteur_ressource(
      "bornes_recharge_1000", "bornes / 1 000 hab", TRUE,
      list(), jeu_reference, sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        GRAIN_IRVE_STATIONS))
  )
}

ressource_stations_service <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, "stations_service", "stations_service")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- "bpe_b316"
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = bloc_valeur(
      jeu_reference, statut_valeur(lignes$stations_service),
      rep(1L, length(ordre))),
    descripteur = descripteur_ressource(
      "stations_service", "stations", FALSE, list(), jeu_reference,
      sources, list(index_sources(ids, sources)),
      derivation_somme_communes(
        niveaux_calcules_agregats(agregats, jeu_reference)),
      combinaison = "somme")
  )
}

ressource_stations_service_1000 <- function(agregats, jeu_reference,
                                            vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("stations_service", "population"),
                    "stations_service_1000")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("bpe_b316", "serie_historique")
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = cellules_part(
      jeu_reference,
      statut_part(lignes$stations_service, lignes$population)),
    descripteur = descripteur_ressource(
      "stations_service_1000", "stations / 1 000 hab", TRUE,
      list(), jeu_reference, sources, list(index_sources(ids, sources)),
      derivation_somme_communes(
        niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

ressource_bornes_ev_par_station_service <- function(agregats, jeu_reference,
                                                    vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("nb_bornes", "stations_service"),
                    "bornes_ev_par_station_service")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("bornes-recharges", "bpe_b316")
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = cellules_part(
      jeu_reference,
      statut_part(lignes$nb_bornes, lignes$stations_service)),
    descripteur = descripteur_ressource(
      "bornes_ev_par_station_service", "bornes / station", TRUE,
      list(), jeu_reference, sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        GRAIN_IRVE_STATIONS))
  )
}
