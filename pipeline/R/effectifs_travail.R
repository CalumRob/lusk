# effectifs_travail ---------------------------------------------------
# #1360 PR3 : de l'ancien module dortoir (ratio lieu de travail / lieu de
# résidence + classification, todo 4 du plan economie-analytical-phase) ne
# survivent que les deux fonctions que la ressource v2
# `effectifs_salaries` consomme, via la couche 1b
# (`construire_agregats_effectifs_salaries`) :
#   - `lignes_effectifs_salaries_flores` — le PÉRIMÈTRE « effectifs salariés
#     au lieu de travail » de la table Flores A88 (mesure
#     `effectifs_salaries`, secteurs ≠ _T) : UNE définition partagée par la
#     somme du total et par le drapeau K de secret (revue #1413 N3) ;
#   - `agreger_effectifs_travail` — ce périmètre sommé par commune, les
#     cellules non diffusées (statut K, valeur NA) RESTANT des NA dans la
#     somme (jamais un zéro observé) : le total NA devient un Statut
#     `suppressed` (K) ou `not_available` (absent) côté builder, sans
#     plancher sur le total lui-même (décision Q-E2).
#
# Le ratio dortoir, sa classification en queues et son rapport de
# suppression sont SUPPRIMÉS (décision owner Q-E5, #1360) : l'Histoire
# dortoir est parkée depuis #131, aucune ressource v2 ne publie ce ratio,
# et la perspective résidente (RP Emploi) quitte le thème avec lui. Les
# lectures dortoir et les flux domicile-travail seront explorés dans leur
# propre ticket (#1412).

# lignes_effectifs_salaries_flores ---------------------------------------------
# Le PÉRIMÈTRE « effectifs salariés au lieu de travail » de la table Flores
# A88 : mesure « effectifs_salaries », secteurs ≠ _T (le total _T
# double-compterait la somme des divisions). UNE définition partagée par la
# somme ci-dessous et par le drapeau K de la couche 1b v2
# (construire_agregats_effectifs_salaries, agregats_effectifs_salaries.R) — revue #1413 N3 : le
# périmètre du total et celui de son secret ne peuvent pas diverger.
lignes_effectifs_salaries_flores <- function(flores_a88) {
  flores_a88 %>%
    dplyr::filter(measure == "effectifs_salaries", activity_code != "_T")
}

# agreger_effectifs_travail -----------------------------------------------------
# L'emploi salarié au LIEU DE TRAVAIL par commune : la table Flores A88 (gate B),
# mesure « effectifs_salaries », secteurs ≠ _T (le total _T double-compterait la
# somme des divisions), sommé par commune. Les cellules non diffusées (statut K,
# valeur NA) RESTENT des NA dans la somme — jamais converties en zéro observé
# (le contrat du reshape) : une commune avec une cellule K reçoit une somme
# NA — le builder la lit comme un secret (`suppressed`), jamais comme un 0.
agreger_effectifs_travail <- function(flores_a88) {
  lignes_effectifs_salaries_flores(flores_a88) %>%
    dplyr::group_by(commune) %>%
    dplyr::summarise(workplace = sum(value), .groups = "drop")
}

