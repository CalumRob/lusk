# ressources_chomage -----------------------------------------------------------
# La définition de ressource v2 `chomage` (ADR-0053/ADR-0054, #1360 —
# ex-ressources_economie.R, scindé par agrégat en #1424 S7 P3) : la couche 2
# tranche l'intermédiaire `agregats_chomage` (construire_agregats_chomage,
# agregats_chomage.R) en Cellules de Forme commune. Contrat d'entrée
# uniforme aux quatre builders (voir ressources_eco_activites.R) ; la table
# des vintages est celle du bloc (vintages_table_chomage au graphe).
#
# Décisions (#1360) : le dénominateur du chômage est la ligne publiée `1T2`,
# jamais la somme recalculée (D7) ; aucun seuil (gate G) ; dérivation somme
# de communes (helper partagé) — la mesure RP est un fait de source publié
# au grain commune, sommé aux niveaux supérieurs.

# chomage : chômeurs au sens du recensement / population active publiée
# (ligne `1T2` du RP, jamais la somme recalculée actifs_occupes +
# chômeurs — D7 : l'identité ne tient qu'à l'arrondi INSEE près, le fait
# publié est la ligne source). Aucun seuil (gate G) : statut_part partagé.
ressource_chomage <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("chomeurs", "population_active"), "chomage")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  list(
    cellules = cellules_part(
      jeu_reference, statut_part(lignes$chomeurs, lignes$population_active)),
    descripteur = descripteur_ressource(
      "chomage", "%", TRUE, list(), jeu_reference,
      sources_depuis_vintages("rp_chomage", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}
