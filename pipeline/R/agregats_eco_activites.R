# agregats_eco_activites -------------------------------------------------------
# Le bloc éco-activités EGSS de l'ancien bundle économie (issue #1424 S7 P3,
# bloc E2 du design-1424-s7-split §2.3) : le snapshot SIRENE joint à
# l'artefact EGSS (construire_eco_activites_economie, eco_activites.R) donne
# les comptes communaux n_eco / n_etablissements, complétés aux communes de
# la base EPCI (absente du snapshot = 0 : le snapshot ne porte que des
# cellules observées), déclinés aux niveaux puis joints sur le squelette
# canonique. La cible `agregats_eco_activites` (entrée `eco_activites` de
# registre_agregats(), ressources_registre.R) via
# construire_agregats_eco_activites ; brut partagé SIRENE (`brut_sirene`,
# builder construire_sirene_normalise — le même que le bloc structure).
# Les définitions de ressources v2 vivent dans ressources_eco_activites.R.

# construire_agregats_eco_activites --------------------------------------------
# Une ligne par territoire du squelette canonique fourni + les comptes éco
# (n_eco, n_etablissements) déclinés. Fonction PURE : base_epci et squelette
# sont des arguments (jamais lus par chemin, Q-E6 / S4) ; l'artefact EGSS
# épinglé est injectable (défaut : l'artefact réel — le graphe le passe
# toujours explicitement depuis sa cible tracée).
construire_agregats_eco_activites <- function(sirene_snapshot, base_epci,
                                              artefact = artefact_egss(),
                                              squelette) {
  verifier_base_epci_agregats(base_epci)

  # Seuls les comptes survivent — la part communale et la partition
  # 100 %/partiel restent dans la table analytique (eco_activites.R).
  eco_communes <- construire_eco_activites_economie(
    sirene_snapshot, artefact)$table
  eco <- completer_communes_agregats(
    eco_communes[c("commune", "n_eco", "n_etablissements")], base_epci,
    remplissage = list(n_eco = 0, n_etablissements = 0))

  finaliser_agregats_territoires(
    decliner_aux_niveaux(eco, base_epci, c("n_eco", "n_etablissements")),
    squelette, c("n_eco", "n_etablissements"))
}
