# ressources_eco_activites -----------------------------------------------------
# La définition de ressource v2 `eco_activites` (ADR-0053/ADR-0054, #1360 —
# ex-ressources_economie.R, scindé par agrégat en #1424 S7 P3) : la couche 2
# tranche l'intermédiaire `agregats_eco_activites`
# (construire_agregats_eco_activites, agregats_eco_activites.R) en Cellules
# de Forme commune — ni recalcul, ni seconde copie d'un fait. L'écriture du
# fichier est l'écrivain unique `ecrire_forme_commune()` (forme_commune.R).
# Le producteur ne calcule aucune comparaison : ni rang, ni part publiée au-
# delà des Composantes (numérateur/dénominateur), ni classification.
#
# Contrat d'entrée (uniforme aux quatre builders, voir aussi
# ressources_chomage.R) : agregats = la sortie de l'agrégat du bloc (une
# ligne par territoire, réindexée ici sur l'ordre du jeu, jamais supposée
# dans cet ordre) ; jeu_reference = list(ordre_cibles, types_cibles,
# reference_version) lu dans le fichier de référence publié ; vintages = la
# table des vintages du bloc (vintages_table_sirene au graphe), projetée dans
# le descripteur via le helper partagé (ressources_commun.R). Sortie :
# list(cellules, descripteur) dense sur tout le jeu — une cible absente des
# agregats porte des Cellules not_available sans nombres.
#
# Décisions (#1360) : plancher communal éco 0 < n < 5 = suppressed en
# commune, agrégats mesurés dès que le dénominateur > 0 avec les comptes des
# communes supprimées inclus (Q-E1, finding D1) ; un membre manquant (NA)
# rend son agrégat manquant — aucune somme partielle (Q-E3, D2). Dérivation
# auditée (ADR-0054) : `eco_activites` est CALCULÉE depuis les lignes
# d'établissements SIRENE à tous les niveaux, commune comprise —
# derivation_repool(grain SIRENE), le helper partagé.

# Le grain de lignes des deux ressources SIRENE : la source publie des
# LIGNES d'établissements (commune × APET × tranche), pas des figures par
# territoire — `eco_activites` et `structure_etablissements` sont
# recalculées depuis ce grain à TOUS les niveaux, commune comprise
# (ADR-0054, glossaire source/repool : les cellules-coordonnées propres
# d'une ressource ne sont pas une dérivation, les lignes plus fines si).
# Une seule constante pour les deux builders — ils ne peuvent pas diverger.
GRAIN_SIRENE_ETABLISSEMENTS <- "sirene_establishment_rows"

# eco_activites : établissements actifs dans les classes éco-activités
# (EGSS, count-all — l'intermédiaire porte le compte, gate H) sur tous les
# établissements actifs du snapshot, `00.00Z` inclus au dénominateur et
# jamais au numérateur. Plancher communal SEUIL_ETABLISSEMENTS_GREEN sur
# le dénominateur, en commune seulement (statut_part partagé, seuil).
ressource_eco_activites <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("n_eco", "n_etablissements"), "eco_activites")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  list(
    cellules = cellules_part(
      jeu_reference,
      statut_part(lignes$n_eco, lignes$n_etablissements,
                  seuil = SEUIL_ETABLISSEMENTS_GREEN,
                  en_commune = jeu_reference$types_cibles == "commune")),
    descripteur = descripteur_ressource(
      "eco_activites", "%", TRUE, list(), jeu_reference,
      sources_depuis_vintages("sirene_snapshot", vintages), list(1L),
      derivation_repool(niveaux_calcules_agregats(agregats, jeu_reference),
                        GRAIN_SIRENE_ETABLISSEMENTS))
  )
}
