# agregats_chomage -------------------------------------------------------------
# Le bloc chômage RP de l'ancien bundle économie (issue #1424 S7 P3, bloc E3
# du design-1424-s7-split §2.3) : la table RP chômage pivotée commune ×
# mesure (chomage.R) ne garde que les comptes PUBLIÉS chomeurs et
# population_active (ligne 1T2 — la colonne actifs_occupes ne traverse
# jamais, D7), complétés aux communes de la base EPCI (absente du RP =
# comptes NA, jamais une somme partielle, Q-E3), déclinés aux niveaux puis
# joints sur le squelette canonique. La cible `agregats_chomage` (entrée
# `chomage` de registre_agregats(), ressources_registre.R) via
# construire_agregats_chomage ; brut `brut_chomage` via
# construire_brut_rp_chomage ci-dessous. Les définitions de ressources v2
# vivent dans ressources_chomage.R.

# construire_brut_rp_chomage ---------------------------------------------------
# Le brut RP chômage : la table du contrat du builder de source
# (construire_donnees_brut_chomage, reshape_rp_chomage.R — décompression du
# zip, lecture du long, normalisation, persistance .rds), réduite à sa
# table (la forme que l'ancien assembleur du bundle assemblait).
construire_brut_rp_chomage <- function(
    cache = "data/raw",
    fichier_epci_extrait = file.path(
      dossier_extrait_cache(cache), "EPCI_au_01-01-2025.xlsx"),
    fichier_rp_chomage_extrait = file.path(
      dossier_extrait_cache(cache), "DS_RP_EMPLOI_LR_PRINC_2023_data.csv")) {
  construire_donnees_brut_chomage(
    cache = cache, fichier_epci_extrait = fichier_epci_extrait,
    fichier_rp_chomage_extrait = fichier_rp_chomage_extrait)$table
}

# construire_agregats_chomage --------------------------------------------------
# Une ligne par territoire du squelette canonique fourni + les comptes
# chomeurs et population_active déclinés. Fonction PURE : rp_chomage est
# la table normalisée du brut, base_epci et squelette sont des arguments.
construire_agregats_chomage <- function(rp_chomage, base_epci, squelette) {
  verifier_base_epci_agregats(base_epci)
  colonnes_manquantes <- setdiff(
    c("commune", "departement", "measure", "value"), names(rp_chomage))
  if (length(colonnes_manquantes)) {
    stop("Agrégats chômage — colonne(s) absente(s) de la table RP ",
         "chômage fournie : ", paste(colonnes_manquantes, collapse = ", "),
         ".", call. = FALSE)
  }

  chomage_communes <- construire_chomage(rp_chomage)$table
  chomage <- completer_communes_agregats(
    chomage_communes[c("commune", "chomeurs", "population_active")],
    base_epci)

  finaliser_agregats_territoires(
    decliner_aux_niveaux(chomage, base_epci,
                         c("chomeurs", "population_active")),
    squelette, c("chomeurs", "population_active"))
}
