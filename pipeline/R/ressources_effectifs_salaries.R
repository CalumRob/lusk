# ressources_effectifs_salaries ------------------------------------------------
# La définition de ressource v2 `effectifs_salaries` (ADR-0053/ADR-0054,
# #1360 — ex-ressources_economie.R, scindé par agrégat en #1424 S7 P3) : la
# couche 2 tranche l'intermédiaire `agregats_effectifs_salaries`
# (construire_agregats_effectifs_salaries, agregats_effectifs_salaries.R) en
# Cellules de Forme commune. Contrat d'entrée uniforme aux quatre builders
# (voir ressources_eco_activites.R) ; la table des vintages est celle du
# bloc (vintages_table_effectifs_salaries au graphe).
#
# Décisions (#1360) : `effectifs_salaries` en valeur SANS plancher — un K
# Flores = suppressed, une commune absente de Flores = not_available, et les
# agrégats suivent la cause (Q-E2) ; dérivation somme de communes (helper
# partagé) — la somme sur les divisions Flores est la définition de la
# ressource, présente à tous les niveaux.

# --- Statut -------------------------------------------------------------------
# La règle de valeur est celle de l'écrivain (forme_commune.R) : mesuré
# exige des nombres finis ; tout autre statut exige des nombres absents.
# effectifs_salaries (valeur, Q-E2) : le total Flores est mesuré dès qu'il
# est fini — 0 et 2 salariés compris, AUCUN plancher (le plancher gate D
# du dortoir supprimait une classification, jamais ce total : v1 publiait
# les petits totaux). Un total NA causé par une cellule K (drapeau
# `effectifs_salaries_k_contamine` de l'intermédiaire, sommé par niveau
# dans le decliner) = suppressed ; un total NA sans K (commune absente de
# Flores, ou membre absent/dupe en agrégat) = not_available. Les agrégats
# suivent la cause parce que le drapeau est sommé comme les comptes : un
# niveau contenant un membre K porte le drapeau > 0 et hérite de
# `suppressed` (priorité au secret sur l'absence quand les deux causes se
# mélangent dans une même somme NA — épinglé bout-en-bout dans les tests).
statut_effectifs_salaries <- function(valeur, k_contamine) {
  valeur <- as.numeric(valeur)
  k_contamine <- as.numeric(k_contamine)
  mesure <- is.finite(valeur)
  supprime <- !mesure & is.finite(k_contamine) & k_contamine > 0
  list(
    valeur = ifelse(mesure, valeur, NA_real_),
    statut = ifelse(mesure, "measured",
                    ifelse(supprime, "suppressed", "not_available"))
  )
}

# effectifs_salaries : l'emploi salarié au lieu de travail (Flores A88,
# Σ divisions ≠ _T), publié comme valeur seule — un compte n'a pas de
# dénominateur à pooler (précédent `population` démographie) ; les niveaux
# officiels publiés sont les sommes de communes de l'intermédiaire.
ressource_effectifs_salaries <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats,
                    c("effectifs_salaries", "effectifs_salaries_k_contamine"),
                    "effectifs_salaries")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  st <- statut_effectifs_salaries(lignes$effectifs_salaries,
                                  lignes$effectifs_salaries_k_contamine)
  list(
    cellules = data.frame(
      cible = ordre,
      type = jeu_reference$types_cibles,
      valeur = st$valeur,
      statut = st$statut,
      jeu = 1L,
      stringsAsFactors = FALSE
    ),
    descripteur = descripteur_ressource(
      "effectifs_salaries", "salariés", FALSE, list(), jeu_reference,
      sources_depuis_vintages("flores_a88", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)),
      combinaison = "somme")
  )
}
