# ressources_surface_routiere ----------------------------------------------------
# La définition de ressource v2 `surface_reseaux_routiers` (#1363 PR2,
# ADR-0053/ADR-0054) : la couche 2 tranche l'agrégat de surface routière
# (`agregats_surface_routiere`, construire_agregats_surface_routiere) en
# Cellules de Forme commune — ni recalcul, ni seconde copie d'un fait, ni
# comparaison. Contrat d'entrée uniforme : agregats, jeu_reference, vintages ;
# sortie list(cellules, descripteur) ; écriture par ecrire_forme_commune().
#
# La ressource publie les Composantes surface_routiere_m2 / aire_m2 (unit %)
# sans axe : le part est le ratio des deux sommes, jamais un taux pré-calculé.
# Statut de part partagé statut_part (dénominateur nul ou absent =>
# not_available sans nombres ; surface nulle avec aire > 0 => measured 0).
# Dérivation auditée : l'intersection surfacique des polygones OCS-GE avec
# les limites est un repool depuis les polygones — `repool` grain
# `ocsge_polygons` à tous les niveaux calculés, commune comprise ; les
# zonages restent not_available sans déclaration (loi A). Le jeu de sources
# est l'union {ocsge_reseaux_routiers, communes_limites} sur chaque cellule.

ressource_surface_reseaux_routiers <- function(agregats, jeu_reference,
                                               vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("surface_routiere_m2", "aire_m2"),
                    "surface_reseaux_routiers")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("ocsge_reseaux_routiers", "communes_limites")
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = cellules_part(
      jeu_reference,
      statut_part(lignes$surface_routiere_m2, lignes$aire_m2)),
    descripteur = descripteur_ressource(
      "surface_reseaux_routiers", "%", TRUE, list(), jeu_reference,
      sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        "ocsge_polygons"))
  )
}
