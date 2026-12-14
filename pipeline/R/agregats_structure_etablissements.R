# agregats_structure_etablissements --------------------------------------------
# Le bloc structure A17 de l'ancien bundle économie (issue #1424 S7 P3,
# bloc E5 du design-1424-s7-split §2.3) : le snapshot SIRENE agrégé par
# activité puis mappé aux 17 postes A17 (structure_a17.R), pivoté commune ×
# poste (un poste absent = 0 — le snapshot ne porte que des cellules
# observées), complété aux communes de la base EPCI, décliné aux niveaux
# puis joint sur le squelette canonique. Le total mappé est une colonne
# propre (D6 : distinct de n_etablissements, qui inclut les non-mappés).
# La cible `agregats_structure_etablissements` (entrée
# `structure_etablissements` de registre_agregats(), ressources_registre.R)
# via construire_agregats_structure_etablissements ; brut partagé SIRENE
# (`brut_sirene` — le même que le bloc éco). Les définitions de ressources
# v2 vivent dans ressources_structure_etablissements.R.

# construire_agregats_structure_etablissements ---------------------------------
# Une ligne par territoire du squelette canonique fourni + les comptes
# etab_<A17> ×17 et etab_total_mappe déclinés. Fonction PURE : base_epci et
# squelette sont des arguments ; la correspondance NAF→A17 épinglée est
# injectable (défaut : l'artefact réel — le graphe le passe toujours
# explicitement depuis sa cible tracée).
construire_agregats_structure_etablissements <- function(
    sirene_snapshot, base_epci, correspondance = artefact_naf_a17(),
    squelette) {
  verifier_base_epci_agregats(base_epci)

  cles_a17 <- names(VOCABULAIRE_NA17_OFFICIEL)
  colonnes_etab <- paste0("etab_", cles_a17)
  mappe <- mapper_activites_a17(
    agreger_sirene_par_activite(sirene_snapshot),
    correspondance)$mappe
  if (nrow(mappe)) {
    large <- tidyr::pivot_wider(
      mappe, id_cols = "commune", names_from = "activity_code",
      values_from = "n", values_fill = 0)
  } else {
    large <- tibble::tibble(commune = character())
  }
  for (cle in cles_a17) {
    if (!cle %in% names(large)) {
      large[[cle]] <- if (nrow(large)) 0 else numeric(0)
    }
  }
  names(large)[match(cles_a17, names(large))] <- colonnes_etab
  large$etab_total_mappe <- rowSums(large[, colonnes_etab, drop = FALSE])
  remplissage_structure <- stats::setNames(
    as.list(rep(0, length(colonnes_etab) + 1L)),
    c(colonnes_etab, "etab_total_mappe"))
  structure <- completer_communes_agregats(
    large[c("commune", colonnes_etab, "etab_total_mappe")], base_epci,
    remplissage = remplissage_structure)

  finaliser_agregats_territoires(
    decliner_aux_niveaux(structure, base_epci,
                         c(colonnes_etab, "etab_total_mappe")),
    squelette, c(colonnes_etab, "etab_total_mappe"))
}
