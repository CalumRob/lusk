# helper-fixture-economie -------------------------------------------------------
# La base EPCI miniature partagée des tests Économie, et ci-dessous les
# données couche 1 miniatures pour construire_agregats_economie (couche 1b
# v2, #1360). #1360 PR3 : l'ancien fixture analytique du payload v1
# (fixture_analytiques_economie : tables classées T1-T6) est supprimé avec
# ses consommateurs (seam publier, scans de parité) — les faits qu'il
# portait vivent dans test-ressources-economie-v2.R.

base_epci_economie <- tibble::tribble(
  ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
  "22001", "Commune A1", "200000001", "EPCI X", "22", "53",
  "22002", "Commune D", "200000001", "EPCI X", "22", "53",
  "29001", "Commune B", "200000002", "EPCI Y", "29", "53",
  "29002", "Commune C", "200000002", "EPCI Y", "29", "53"
)

# Données layer-1 miniatures DANS LA FORME des tables normalisées, pour
# `construire_agregats_economie` (couche 1b v2, #1360 PR1) : la base EPCI
# (`base_epci_economie` ci-dessus) est passée en ARGUMENT par les appelants,
# jamais lue par chemin (Q-E6). Les cas couverts : le _T Flores et la mesure
# etablissements exclus (D5 : jamais le builder LQ-Flores qui s'arrête sur un
# K) ; K -> drapeau propagé ; commune absente de Flores/RP -> NA qui
# empoisonne ses agrégats (Q-E3, jamais de somme partielle) ; commune absente
# de SIRENE -> 0 (cellules observées seules) ; 00.00Z dans le dénominateur
# éco mais hors total mappé (D6) ; dénominateur chômage = la ligne publiée
# 1T2 (D7 : 11 ≠ 7 + 3).
# UNE définition, partagée par test-ressources-economie-v2.R (PR1), les
# tests de graphe (PR2, évaluation des commandes agregats_economie/forme_<id>)
# et le bloc tier-2 (§7.2) — jamais recopiée par fichier.
donnees_economie_v2_agregats <- function() {
  list(
    sirene_snapshot = tibble::tibble(
      commune = c(rep("22001", 3), rep("22002", 2), "29001"),
      activity_code = c("37.00Z", "47.11A", "00.00Z",
                        "37.00Z", "47.11A", "37.00Z"),
      activity_label = c("Assainissement", "Commerce de détail",
                         "Activité inconnue", "Assainissement",
                         "Commerce de détail", "Assainissement"),
      value = c(4L, 5L, 1L, 1L, 3L, 10L)
    ),
    flores_a88 = tibble::tibble(
      commune = c("22001", "22001", "22001", "22001", "29001", "29001",
                  "29002", "29002"),
      activity_code = c("01", "02", "_T", "01", "01", "35", "01", "35"),
      measure = c("effectifs_salaries", "effectifs_salaries",
                  "effectifs_salaries", "etablissements",
                  "effectifs_salaries", "effectifs_salaries",
                  "effectifs_salaries", "effectifs_salaries"),
      value = c(1, 1, 999, 50, 10, 5, 5, NA_real_),
      statut_observation = c("A", "A", "A", "A", "A", "A", "A", "K")
    ),
    rp_chomage = tibble::tibble(
      commune = rep(c("22001", "22002", "29001"), each = 3),
      departement = rep(c("22", "29"), c(6, 3)),
      measure = rep(c("chomeurs", "actifs_occupes", "population_active"), 3),
      # 29001 : population_active publiée (1T2) = 11 ≠ actifs_occupés (7)
      # + chômeurs (3) = 10 — l'écart d'arrondi INSEE est le fait (D7).
      value = c(2, 8, 10, 1, 9, 10, 3, 7, 11)
    )
  )
}
