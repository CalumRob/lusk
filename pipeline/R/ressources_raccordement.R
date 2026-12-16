# ressources_raccordement --------------------------------------------------------
# La définition de ressource v2 `raccordement_courbe` (#1363 PR2, ADR-0053/
# ADR-0054) : la couche 2 tranche l'agrégat des courbes nationales
# (`agregats_raccordement`, construire_agregats_raccordement) en Cellules de
# Forme commune — ni recalcul, ni seconde copie d'un fait, ni comparaison.
# Contrat d'entrée uniforme : agregats, jeu_reference, vintages ; sortie
# list(cellules, descripteur) ; écriture par ecrire_forme_commune().
#
# Q-M6 : une seule ressource courbe, valeur % sur l'axe `duree` (les 73 clés
# t0000…t0360 de la grille épinglée du modèle national) — le t0090 est la clé
# de la courbe, la ligne région son slot ; aucun doublon scalaire. Statut de
# valeur partagé statut_valeur : toute part finie est mesurée, zéro
# structurel compris (courbe mesurée 0) ; une commune absente des courbes ou
# un zonage reste not_available sans nombres. Q-M7 : la courbe entière vient
# des lignes OD épinglées — `repool` grain `raccordement_journeys` à tous les
# niveaux calculés (commune comprise), les zonages restent undeclared (loi A).
# Le jeu de sources porte l'épingle GTFS et la population RP 2023 épinglée
# (M-D7b : le dénominateur W est un fait de provenance).

ressource_raccordement_courbe <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  grille <- grille_raccordement_national()
  colonnes <- paste0("share_", grille)
  colonnes_requises(agregats, colonnes, "raccordement_courbe")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("raccordement_gtfs_national", "population_raccordement")
  sources <- sources_depuis_vintages(ids, vintages)
  jeu_unique <- rep(1L, length(ordre))
  blocs <- Map(function(cle, colonne) {
    bloc_valeur(
      jeu_reference, statut_valeur(lignes[[colonne]]), jeu_unique,
      axes = list(duree = cle))
  }, grille, colonnes)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "raccordement_courbe", "%", FALSE,
      list(list(name = "duree", keys = grille)), jeu_reference,
      sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        "raccordement_journeys"),
      combinaison = "moyenne_des_valeurs")
  )
}
