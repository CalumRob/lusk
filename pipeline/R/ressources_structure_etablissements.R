# ressources_structure_etablissements ------------------------------------------
# La définition de ressource v2 `structure_etablissements` (ADR-0053/
# ADR-0054, #1360 — ex-ressources_economie.R, scindé par agrégat en
# #1424 S7 P3) : la couche 2 tranche l'intermédiaire
# `agregats_structure_etablissements`
# (construire_agregats_structure_etablissements,
# agregats_structure_etablissements.R) en Cellules de Forme commune.
# Contrat d'entrée uniforme aux quatre builders (voir
# ressources_eco_activites.R) ; la table des vintages est celle du bloc
# SIRENE partagé (vintages_table_sirene au graphe) — la même que
# `eco_activites`.
#
# Décisions (#1360) : la ressource publie les parts A17 sur le TOTAL MAPPÉ
# (jamais le dénominateur éco, D6) pour que l'app calcule LQ et top-5
# (Q-E4) ; plancher communal SEUIL_PLANCHER_COMMUNES_LQ sur le total mappé,
# en commune seulement ; dérivation repool (grain lignes d'établissements
# SIRENE, GRAIN_SIRENE_ETABLISSEMENTS dans ressources_eco_activites.R) à
# tous les niveaux.

# structure_etablissements : la part de chaque poste A17 dans le total
# MAPPÉ du territoire (Σ des 17 postes — D6 : jamais le dénominateur éco,
# qui inclut les établissements non mappés), le total répété sur les 17
# clés (précédent `dpe_n` habitat). Les clés sont les codes A17 verbatim,
# lus dans le vocabulaire officiel épinglé — jamais recopiés ; les
# libellés restent côté application. Un poste absent d'un territoire est
# un 0 mesuré (le snapshot SIRENE ne porte que des cellules observées :
# l'absence est un zéro), y compris C2 si aucun établissement breton ne le
# porte encore. Plancher communal SEUIL_PLANCHER_COMMUNES_LQ sur le total
# mappé, en commune seulement (le plancher historique du chaînon LQ,
# appliqué comme Statut au lieu d'une exclusion). L'app calcule la LQ
# (part du territoire / part de la région, même ressource) et le top-5 —
# le producteur ne publie ni l'une ni l'autre (Q-E4).
ressource_structure_etablissements <- function(agregats, jeu_reference,
                                               vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- names(VOCABULAIRE_NA17_OFFICIEL)
  colonnes <- paste0("etab_", cles)
  colonnes_requises(agregats, c(colonnes, "etab_total_mappe"),
                    "structure_etablissements")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  blocs <- Map(function(cle, colonne) {
    cellules_part(
      jeu_reference,
      statut_part(lignes[[colonne]], lignes$etab_total_mappe,
                  seuil = SEUIL_PLANCHER_COMMUNES_LQ,
                  en_commune = jeu_reference$types_cibles == "commune"),
      axe = "activite", cle = cle)
  }, cles, colonnes)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "structure_etablissements", "%", TRUE,
      list(list(name = "activite", keys = cles)),
      jeu_reference,
      sources_depuis_vintages("sirene_snapshot", vintages), list(1L),
      derivation_repool(niveaux_calcules_agregats(agregats, jeu_reference),
                        GRAIN_SIRENE_ETABLISSEMENTS))
  )
}
