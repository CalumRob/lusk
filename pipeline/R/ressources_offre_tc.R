# ressources_offre_tc ------------------------------------------------------------
# La définition de ressource v2 `offre_tc` (#1363 PR2, ADR-0053/ADR-0054) :
# la couche 2 tranche l'agrégat des comptes du calcul à 500 m
# (`agregats_offre_tc`, construire_agregats_offre_tc) en Cellules de Forme
# commune — ni recalcul, ni seconde copie d'un fait, ni comparaison. Contrat
# d'entrée uniforme : agregats, jeu_reference, vintages ; sortie
# list(cellules, descripteur) ; écriture par ecrire_forme_commune().
#
# La ressource publie les Composantes n_proches / n_adresses (unit %) sans
# axe : la part est un ratio de sommes. Statut de part partagé statut_part
# (dénominateur nul ou absent => not_available sans nombres) ; une commune
# sans adresse dans le spine (les deux îles) a n_adresses NA et reste
# not_available, exclue des sommes couvertes par l'agrégat (décision owner
# #1362). Dérivation auditée : la part est calculée depuis les lignes
# d'adresses — `repool` grain `address_rows` à tous les niveaux calculés,
# commune comprise ; les zonages restent not_available sans déclaration (loi
# A). Le jeu de sources porte {korrigo, aedar_adresses} (M-D1 : le spine est
# le dénominateur, il entre dans la provenance).

ressource_offre_tc <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("n_adresses", "n_proches"), "offre_tc")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("korrigo", "aedar_adresses")
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = cellules_part(
      jeu_reference, statut_part(lignes$n_proches, lignes$n_adresses)),
    descripteur = descripteur_ressource(
      "offre_tc", "%", TRUE, list(), jeu_reference,
      sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        "address_rows"))
  )
}
