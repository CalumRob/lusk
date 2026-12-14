# structure_a17 --------------------------------------------------------
# Les deux étapes de comptage SIRENE que la couche 1b v2 consomme encore
# (#1360 PR1/PR3) : `agreger_sirene_par_activite` (le regroupement de la
# dimension tranche : somme de `value` par commune × code APE — la table
# longue et creuse du snapshot redevient le comptage du grain fin
# commune × activité) et `mapper_activites_a17` (la jointure EXACTE à
# l'artefact épinglé sous-classe → A17, re-sommée par poste, les codes sans
# correspondance EXCLUS et RAPPORTÉS — jamais silencieux). C'est la matière
# des comptes `etab_<A17>` de `construire_agregats_structure_etablissements`, donc de la
# ressource `structure_etablissements`.
#
# #1360 PR3 (décision owner Q-E4) : la chaîne LQ de Balassa, l'Histoire
# top-5, la présence régionale et la matrice M sont SUPPRIMÉES du
# producteur — ce sont des comparaisons, pas des faits : l'app calcule la
# LQ (part du territoire / part de la région) et le top-5 depuis les parts
# A17 publiées, par la loi unique de lecture. Le seuil
# SEUIL_PLANCHER_COMMUNES_LQ survit comme plancher communal de la ressource
# structure (un Statut `suppressed` en commune sous 5 établissements
# mappés, appliqué dans ressources_structure_etablissements.R) — son seul consommateur.

# SEUIL_PLANCHER_COMMUNES_LQ ---------------------------------------------------
# Le plancher de commune gate D (décision 2026-08-05), survécu en PR3 comme
# plancher de la ressource `structure_etablissements` : en commune, un total
# MAPPÉ (Σ des 17 postes A17) strictement entre 1 et 5 est `suppressed` sans
# nombres (ressources_structure_etablissements.R) — là où l'ancien chaînon LQ excluait la
# commune de tout calcul. Verrouillé sur la preuve réelle : min = 10
# établissements/commune → aucune commune supprimée sur la Bretagne réelle.
SEUIL_PLANCHER_COMMUNES_LQ <- 5

# agreger_sirene_par_activite --------------------------------------------------
# Le regroupement de la dimension tranche (étape 1) : somme de `value` par
# commune × code APE, le libellé d'activité conservé (premier non manquant).
# La table doit porter les colonnes du contrat commune / activity_code /
# value (une valeur par ligne, positive) — la forme de normaliser_sirene_
# snapshot. Déterministe : triée par commune puis code APE.
agreger_sirene_par_activite <- function(snapshot) {
  manquantes <- setdiff(c("commune", "activity_code", "value"), names(snapshot))
  if (length(manquantes) > 0) {
    stop("Comptage SIRENE — le snapshot doit porter les colonnes commune, ",
         "activity_code et value (manquantes : ",
         paste(manquantes, collapse = ", "), ").", call. = FALSE)
  }
  if (any(is.na(snapshot$commune) | is.na(snapshot$activity_code))) {
    stop("Comptage SIRENE — commune ou activity_code manquant dans le snapshot.",
         call. = FALSE)
  }
  if (any(is.na(snapshot$value) | snapshot$value <= 0)) {
    stop("Comptage SIRENE — value doit être positive (le snapshot ne porte que des ",
         "cellules observées).", call. = FALSE)
  }

  snapshot %>%
    dplyr::group_by(commune, activity_code) %>%
    dplyr::summarise(
      activity_label = premier_libelle(activity_label),
      n = sum(value),
      .groups = "drop"
    ) %>%
    dplyr::arrange(commune, activity_code)
}

# mapper_activites_a17 ----------------------------------------------------------
# Le MAPPING A17 (issue #427, parent #154 — la bascule du grain LQ décidée par
# le parent : la sous-classe est trop fine, les cellules n=1 fabriquent des LQ
# bruit) : les sous-classes APET de la table agrégée remontent aux postes A17
# de la nomenclature agrégée par l'ARTEFACT ÉPINGLÉ (#426). La règle de
# jointure est celle de l'artefact : EXACTE, sous_classe = activity_code —
# jamais un préfixe de chaîne, jamais un repli heuristique. Le contrat de la
# correspondance est vérifié AVANT tout calcul (le même ordre que le score vert
# et son artefact EGSS) : une table corrompue s'arrête ici, bruyamment.
#
#   - la re-somme : les sous-classes qui remontent au MÊME poste fusionnent en
#     UNE cellule commune × A17 (la somme des n est conservée à travers la
#     jointure) ;
#   - les libellés : activity_label devient le libellé A17 OFFICIEL porté par
#     la table (verrouillé par VOCABULAIRE_NA17_OFFICIEL) — jamais le libellé
#     APET d'entrée ;
#   - les codes SANS correspondance sont EXCLUS du calcul et RAPPORTÉS — dans
#     le snapshot réel exactement « 00.00Z » (l'inconnue n'est pas une activité
#     NAF officielle, son absence de la table est ATTENDUE), mais LE RAPPORT
#     EST LE MÉCANISME : tout code absent de la table sort du calcul et entre
#     au rapport, quel qu'il soit — jamais silencieux.
#
# Retourne la liste {mappe, exclusions} :
#   - mappe      : la table commune × A17 × libellé officiel × n — LA MÊME
#     FORME que la sortie d'agreger_sirene_par_activite, consommée par
#     construire_agregats_structure_etablissements (les comptes etab_<A17>) ;
#   - exclusions : LE rapport d'exclusion — une ligne par code non mappable,
#     avec son n total, ses communes concernées et le motif qui nomme
#     l'artefact. Déterministe : trié par code.
mapper_activites_a17 <- function(agrege, correspondance = artefact_naf_a17()) {
  manquantes <- setdiff(c("commune", "activity_code", "activity_label", "n"),
                        names(agrege))
  if (length(manquantes) > 0) {
    stop("Mapping A17 — la table agrégée doit porter les colonnes commune, ",
         "activity_code, activity_label et n (manquantes : ",
         paste(manquantes, collapse = ", "), ").", call. = FALSE)
  }

  verifier_contrat_naf_a17(correspondance)

  jointe <- agrege %>%
    dplyr::left_join(
      correspondance$table[c("sous_classe", "na17_code", "na17_libelle")],
      by = c("activity_code" = "sous_classe")
    )

  list(
    mappe = jointe %>%
      dplyr::filter(!is.na(na17_code)) %>%
      dplyr::group_by(commune, na17_code) %>%
      dplyr::summarise(
        activity_label = premier_libelle(na17_libelle),
        n = sum(n),
        .groups = "drop"
      ) %>%
      dplyr::rename(activity_code = na17_code) %>%
      dplyr::select(commune, activity_code, activity_label, n) %>%
      dplyr::arrange(commune, activity_code),
    exclusions = jointe %>%
      dplyr::filter(is.na(na17_code)) %>%
      dplyr::group_by(activity_code) %>%
      dplyr::summarise(
        n = sum(n),
        n_communes = dplyr::n_distinct(commune),
        communes = paste(sort(unique(commune)), collapse = ", "),
        motif = sprintf(
          paste0(
            "code absent de la correspondance officielle NAF rév. 2 → A17 ",
            "(artefact %s) : exclu du calcul, rapporté ici."
          ),
          correspondance$id
        ),
        .groups = "drop"
      ) %>%
      dplyr::select(activity_code, n, n_communes, communes, motif) %>%
      dplyr::arrange(activity_code)
  )
}

