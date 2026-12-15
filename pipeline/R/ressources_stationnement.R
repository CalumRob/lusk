# ressources_stationnement -------------------------------------------------------
# Les définitions de ressources v2 du stationnement (#1363 PR2, ADR-0053/
# ADR-0054) : la couche 2 tranche l'agrégat `agregats_stationnement`
# (construire_agregats_stationnement) en trois ressources composables —
# `places_stationnement_velo_1000`, `places_stationnement_voiture_1000` et
# `stationnement_velo_par_voiture`. Contrat d'entrée uniforme : agregats,
# jeu_reference, vintages ; sortie list(cellules, descripteur) ; écriture par
# ecrire_forme_commune().
#
# Q-M9 : les taux / 1 000 hab. divisent par la population RP 2023 canonique
# portée par l'agrégat (`population`, source `serie_historique`) — jamais par
# la population du hub ; `stationnement-velo` reste dans le jeu de
# `places_stationnement_velo_1000` seulement (le hub y est aussi la source du
# numérateur). `places_voiture` est estimé depuis OSM (repool grain
# `parkings_osm` à tous les niveaux) ; le ratio vélo/voiture est un ratio de
# comptes (M-D10 : déclaré repool, le côté estimé). Statut de part partagé
# statut_part : dénominateur nul ou absent => not_available sans nombres ;
# un numérateur absent (commune hors hub) => not_available.

GRAIN_PARKINGS_OSM <- "parkings_osm"

ressource_places_stationnement_velo_1000 <- function(agregats, jeu_reference,
                                                     vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("places_velo", "population"),
                    "places_stationnement_velo_1000")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("stationnement-velo", "serie_historique")
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = cellules_part(
      jeu_reference,
      statut_part(lignes$places_velo, lignes$population)),
    descripteur = descripteur_ressource(
      "places_stationnement_velo_1000", "places / 1 000 hab", TRUE,
      list(), jeu_reference, sources, list(index_sources(ids, sources)),
      derivation_somme_communes(
        niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

ressource_places_stationnement_voiture_1000 <- function(agregats,
                                                        jeu_reference,
                                                        vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("places_voiture", "population"),
                    "places_stationnement_voiture_1000")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("osm_reseaux", "communes_limites", "serie_historique")
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = cellules_part(
      jeu_reference,
      statut_part(lignes$places_voiture, lignes$population)),
    descripteur = descripteur_ressource(
      "places_stationnement_voiture_1000", "places / 1 000 hab", TRUE,
      list(), jeu_reference, sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        GRAIN_PARKINGS_OSM))
  )
}

ressource_stationnement_velo_par_voiture <- function(agregats, jeu_reference,
                                                     vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("places_velo", "places_voiture"),
                    "stationnement_velo_par_voiture")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("stationnement-velo", "osm_reseaux", "communes_limites")
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = cellules_part(
      jeu_reference,
      statut_part(lignes$places_velo, lignes$places_voiture)),
    descripteur = descripteur_ressource(
      "stationnement_velo_par_voiture", "places vélo / place voiture", TRUE,
      list(), jeu_reference, sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        GRAIN_PARKINGS_OSM))
  )
}
