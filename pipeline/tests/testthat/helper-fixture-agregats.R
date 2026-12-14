# helper-fixture-agregats ------------------------------------------------------
# La base EPCI miniature partagée des tests d'agrégats SIRENE/Flores/RP
# chômage, et ci-dessous les données couche 1 miniatures pour les quatre
# construire_agregats_* (couche 1b v2, #1360 ; scindés en #1424 S7 P3).
# #1360 PR3 : l'ancien fixture analytique du payload v1
# (fixture_analytiques_economie : tables classées T1-T6) est supprimé avec
# ses consommateurs (seam publier, scans de parité) — les faits qu'il
# portait vivent dans test-ressources-v2.R.

base_epci_fixture <- tibble::tribble(
  ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
  "22001", "Commune A1", "200000001", "EPCI X", "22", "53",
  "22002", "Commune D", "200000001", "EPCI X", "22", "53",
  "29001", "Commune B", "200000002", "EPCI Y", "29", "53",
  "29002", "Commune C", "200000002", "EPCI Y", "29", "53"
)

# Données layer-1 miniatures DANS LA FORME des tables normalisées, pour
# les quatre `construire_agregats_*` (couche 1b v2, #1360 PR1) : la base EPCI
# (`base_epci_fixture` ci-dessus) est passée en ARGUMENT par les appelants,
# jamais lue par chemin (Q-E6). Les cas couverts : le _T Flores et la mesure
# etablissements exclus (D5 : jamais le builder LQ-Flores qui s'arrête sur un
# K) ; K -> drapeau propagé ; commune absente de Flores/RP -> NA qui
# empoisonne ses agrégats (Q-E3, jamais de somme partielle) ; commune absente
# de SIRENE -> 0 (cellules observées seules) ; 00.00Z dans le dénominateur
# éco mais hors total mappé (D6) ; dénominateur chômage = la ligne publiée
# 1T2 (D7 : 11 ≠ 7 + 3).
# UNE définition, partagée par test-ressources-v2.R (PR1), les tests
# d'agrégats par bloc (test-agregats-*.R), les tests de graphe (PR2,
# évaluation des commandes agregats_*/forme_<id>) et le bloc tier-2 (§7.2)
# — jamais recopiée par fichier.
# Le squelette canonique du fixture (épingle constante — les EPCIs du
# fixture sont monodépartementaux, la pluralité est la même qu'avec le
# poids historique) et un lecteur de cellule d'agrégat pour les tests par
# bloc (test-agregats-*.R) — définitions uniques, jamais recopiées.
squelette_agregats_fixture <- function() {
  squelette_canonique_depuis_base_test(base_epci_fixture)
}

valeur_agregats_fixture <- function(agregats, code, colonne) {
  agregats[[colonne]][agregats$code == code]
}

# Une ligne de cellules d'un builder sur un agregats de fixture + la table
# des vintages à une ligne du bloc (les dates épinglées que
# test-ressources-v2.R porte dans sa grande table à trois lignes).
cellule_agregats_fixture <- function(res, cible, axe = NULL, cle = NULL) {
  cellules <- res$cellules
  sel <- cellules$cible == cible
  if (!is.null(axe)) sel <- sel & cellules[[axe]] == cle
  bloc <- cellules[sel, , drop = FALSE]
  testthat::expect_equal(nrow(bloc), 1L)
  bloc
}

vintages_agregats_bloc <- function(id) {
  lignes <- list(
    sirene_snapshot = c("SIRENE", "2026-10", "2026-09-30", "2026-11-18"),
    flores_a88 = c("Flores A88", "2024", "2024-12-31", "2026-08-27"),
    rp_chomage = c("RP Chômage", "2023", "2023-01-01", "2026-07-15")
  )
  ligne <- lignes[[id]]
  if (is.null(ligne)) stop("vintages_agregats_bloc — id inconnu : ", id)
  tibble::tibble(
    id = id, source = ligne[[1L]], version = ligne[[2L]], licence = "lov2",
    date_reference = ligne[[3L]], date_publication = ligne[[4L]])
}

donnees_agregats_fixture <- function() {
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
