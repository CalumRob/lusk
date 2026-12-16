# ressources_offre_cyclable ------------------------------------------------------
# Les définitions de ressources v2 `offre_cyclable` et
# `offre_cyclable_par_habitant` (#1363 PR2, ADR-0053/ADR-0054) : la couche 2
# tranche l'agrégat des longueurs cyclables (`agregats_offre_cyclable`,
# construire_agregats_offre_cyclable) en Cellules de Forme commune — ni
# recalcul, ni seconde copie d'un fait, ni comparaison. Contrat d'entrée
# uniforme aux builders : agregats, jeu_reference, vintages ; sortie
# list(cellules, descripteur) ; écriture par ecrire_forme_commune().
#
# Q-M8 : deux ressources par unité et composabilité. `offre_cyclable` est
# valeur km, axe `mesure` (protege / partage / total) ; les longueurs ne
# sont jamais pré-ratioées. `offre_cyclable_par_habitant` est composable
# km / 1 000 hab. (sans point, unité verbatim v1), axe `mesure` (protege /
# partage seulement — total par habitant est la somme app-side des deux
# cellules). Q-M9 : le dénominateur est la population RP 2023 canonique de
# l'agrégat (`population`, source `serie_historique` déclarée, jamais le hub
# `stationnement-velo`). Statut de part partagé statut_part (dénominateur nul
# ou absent => not_available sans nombres) ; une longueur nulle est mesurée 0
# (statut_valeur). Dérivation auditée : les longueurs viennent des segments
# Géovélo — `repool` grain `reseaux_segments` à tous les niveaux calculés,
# commune comprise ; les zonages restent not_available sans déclaration.

ressource_offre_cyclable <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- c("protege", "partage", "total")
  colonnes <- paste0(cles, "_longueur")
  colonnes_requises(agregats, colonnes, "offre_cyclable")
  ordre <- jeu_reference$ordre_cibles
  n <- length(ordre)
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("amenagements_cyclables", "cog_passage")
  sources <- sources_depuis_vintages(ids, vintages)
  jeu_unique <- rep(1L, n)
  blocs <- Map(function(cle, colonne) {
    bloc_valeur(
      jeu_reference, statut_valeur(lignes[[colonne]]), jeu_unique,
      axes = list(mesure = cle))
  }, cles, colonnes)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "offre_cyclable", "km", FALSE,
      list(list(name = "mesure", keys = cles)), jeu_reference,
      sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        GRAIN_RESEAUX_SEGMENTS),
      combinaison = "somme")
  )
}

ressource_offre_cyclable_par_habitant <- function(agregats, jeu_reference,
                                                  vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- c("protege", "partage")
  colonnes <- paste0(cles, "_longueur")
  colonnes_requises(agregats, c(colonnes, "population"),
                    "offre_cyclable_par_habitant")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids <- c("amenagements_cyclables", "cog_passage", "serie_historique")
  sources <- sources_depuis_vintages(ids, vintages)
  blocs <- Map(function(cle, colonne) {
    cellules_part(
      jeu_reference,
      statut_part(lignes[[colonne]], lignes$population),
      axe = "mesure", cle = cle)
  }, cles, colonnes)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "offre_cyclable_par_habitant", "km / 1 000 hab", TRUE,
      list(list(name = "mesure", keys = cles)), jeu_reference,
      sources, list(index_sources(ids, sources)),
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        GRAIN_RESEAUX_SEGMENTS))
  )
}
