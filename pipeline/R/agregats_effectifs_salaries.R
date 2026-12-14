# agregats_effectifs_salaries --------------------------------------------------
# Le bloc effectifs salariés au lieu de travail de l'ancien bundle économie
# (issue #1424 S7 P3, bloc E4 du design-1424-s7-split §2.3) : la table Flores
# A88 sommé par commune (effectifs_travail.R — mesure effectifs_salaries,
# divisions ≠ _T, NA préservé sur cellule K) plus le drapeau K par commune,
# complétés aux communes de la base EPCI (absente de Flores = comptes NA,
# drapeau 0), déclinés aux niveaux puis joints sur le squelette canonique.
# La cible `agregats_effectifs_salaries` (entrée `effectifs_salaries` de
# registre_agregats(), ressources_registre.R) via
# construire_agregats_effectifs_salaries ; brut `brut_effectifs_salaries` via
# construire_brut_flores ci-dessous. Les définitions de ressources v2
# vivent dans ressources_effectifs_salaries.R.

# construire_brut_flores -------------------------------------------------------
# Le brut Flores : les DEUX tables normalisées du builder de source
# (construire_donnees_brut_flores, reshape_flores.R — décompression des deux
# zips du manifeste, lecture + normalisation A38/A88, persistance des deux
# .rds), réduites à leurs tables (la forme que l'ancien assembleur du bundle
# assemblait). flores_a38 n'a aucun consommateur v2 (#1360 : la LQ-Flores est
# supprimée) mais reste parsée ici, comme dans l'ancien brut — décision
# owner #1360, épinglée par test-agregats-effectifs-salaries.R. Seule
# flores_a88 est lue par l'agrégat ci-dessous.
construire_brut_flores <- function(
    cache = "data/raw",
    fichier_epci_extrait = file.path(
      dossier_extrait_cache(cache), "EPCI_au_01-01-2025.xlsx"),
    fichier_flores_a38_extrait = stats::setNames(
      file.path(dossier_extrait_cache(cache),
                c("DS_FLORES_A38_2024_data.csv",
                  "DS_FLORES_A38_2024_metadata.csv")),
      c("DS_FLORES_A38_2024_data.csv",
        "DS_FLORES_A38_2024_metadata.csv")),
    fichier_flores_a88_extrait = stats::setNames(
      file.path(dossier_extrait_cache(cache),
                c("DS_FLORES_A88_2024_data.csv",
                  "DS_FLORES_A88_2024_metadata.csv")),
      c("DS_FLORES_A88_2024_data.csv",
        "DS_FLORES_A88_2024_metadata.csv"))) {
  flores <- construire_donnees_brut_flores(
    cache = cache, fichier_epci_extrait = fichier_epci_extrait,
    fichier_flores_a38_extrait = fichier_flores_a38_extrait,
    fichier_flores_a88_extrait = fichier_flores_a88_extrait)
  list(
    flores_a38 = flores$flores_a38$table,
    flores_a88 = flores$flores_a88$table
  )
}

# construire_agregats_effectifs_salaries ---------------------------------------
# Une ligne par territoire du squelette canonique fourni + les comptes
# effectifs_salaries et son drapeau K (sommé comme une mesure, donc un
# niveau contenant un membre K le porte — c'est lui qui donne le Statut
# `suppressed` là où une absence donne `not_available`,
# ressources_effectifs_salaries.R). Fonction PURE : `flores` est la liste
# du brut Flores (flores_a38 inerte, flores_a88 requise), base_epci et
# squelette sont des arguments.
construire_agregats_effectifs_salaries <- function(flores, base_epci,
                                                   squelette) {
  verifier_base_epci_agregats(base_epci)
  if (!"flores_a88" %in% names(flores)) {
    stop("Agrégats effectifs salariés — élément flores_a88 absent du ",
         "brut Flores fourni : sans la table A88, aucun effectif au lieu ",
         "de travail ne peut être décliné.", call. = FALSE)
  }
  flores_a88 <- flores$flores_a88
  if (!"statut_observation" %in% names(flores_a88)) {
    stop("Agrégats effectifs salariés — colonne statut_observation ",
         "absente de flores_a88 : sans elle, une cellule K (non ",
         "diffusée) serait indistinguable d'une absence de commune.",
         call. = FALSE)
  }

  travail <- agreger_effectifs_travail(flores_a88)
  contamines <- lignes_effectifs_salaries_flores(flores_a88) %>%
    dplyr::group_by(.data$commune) %>%
    dplyr::summarise(
      effectifs_salaries_k_contamine = as.numeric(
        any(.data$statut_observation %in% "K")),
      .groups = "drop")
  effectifs_communes <- dplyr::left_join(
    dplyr::transmute(travail, commune,
                     effectifs_salaries = .data$workplace),
    contamines, by = "commune")
  effectifs <- completer_communes_agregats(
    effectifs_communes, base_epci,
    remplissage = list(effectifs_salaries_k_contamine = 0))

  finaliser_agregats_territoires(
    decliner_aux_niveaux(
      effectifs, base_epci,
      c("effectifs_salaries", "effectifs_salaries_k_contamine")),
    squelette,
    c("effectifs_salaries", "effectifs_salaries_k_contamine"))
}
