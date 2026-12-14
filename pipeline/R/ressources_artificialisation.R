# ressources_artificialisation ---------------------------------------------------
# La définition de ressource v2 de l'artificialisation par habitant
# (issue #1424 S7 P5 — ex-ressources_milieux.R scindé par contenu, #1362
# PR1, ADR-0053/ADR-0054) : `artif_par_habitant`, composable m²/hab, axe
# `etat` M2/M3. Le builder lit UN agrégat — `agregats_artificialisation`
# (agregats_artificialisation.R : états OCS-GE + populations du bracket
# déjà joints et sommés, d'où le ratio se tranche sans second agrégat) —
# et SA table des vintages (`vintages_table_artificialisation` : les huit
# archives d'état, les trois patchs M2 et la série historique). L'écriture
# est l'écrivain unique `ecrire_forme_commune()` (forme_commune.R), jamais
# réimplémentée ici. Le producteur ne calcule aucune comparaison : ni
# rang, ni part publiée, ni classification — les Composantes et le Statut
# de Cellule seuls. Le descripteur ne porte que des faits (unité, axes et
# clés, jeux de sources fidèles, vintages, dérivation).
#
# Contrat d'entrée (même forme que les autres producteurs) :
#   agregats      : sortie de construire_agregats_artificialisation —
#                   une ligne par territoire du squelette (code, type,
#                   departement, epci + artif_m2/m3 en m², pop_debut/
#                   pop_fin) ; réindexée ici sur l'ordre du jeu, jamais
#                   supposée dans cet ordre.
#   jeu_reference : list(ordre_cibles, types_cibles, reference_version) lu
#                   dans le fichier de référence publié ; c'est lui seul
#                   qui fixe l'alignement.
#   vintages      : la table des vintages du bloc — la provenance du
#                   descripteur s'y projette via le helper partagé
#                   (ressources_commun.R).
# Sortie : list(cellules, descripteur) — `cellules` est la table LONGUE de
# l'écrivain, dense sur tout le jeu : une cible absente des agregats porte
# des Cellules not_available sans nombres, jamais supprimée ni fabriquée.
#
# Décisions (#1362, commentaire owner/orchestrateur 2026-12-11) :
# `artif_par_habitant` composable m²/hab, axe `etat` M2/M3 (les rangs tels
# que la donnée les porte), numérateur = stock artificialisé m² à
# l'enquête, dénominateur = population au bracket (pop_debut pour M2,
# pop_fin pour M3 — ADR-0017, jamais interpolée), jeux par îlot = archives
# OCS-GE des départements contributeurs pour le rang (+ l'archive du patch
# correctif M2 là où il est appliqué) ∪ `serie_historique`, dérivation
# `repool` grain `ocsge_polygons` à tous les niveaux. Aucun seuil de
# suppression : stock géométrique nul = measured, dénominateur nul ou
# manquant = not_available (Q-M6) — et AUCUNE règle de positivité dans le
# builder : elle devient un verrou sur données réelles
# (verifier_artificialisation_reel), jamais un Statut. Les colonnes OCS-GE
# absentes des agregats sont un refus bruyant nommant les colonnes (Q-M7),
# jamais le repli NA silencieux de v1. Aucun niveau zonage rempli : les
# helpers de dérivation ne déclarent que les niveaux que le producteur
# CALCULE (loi A #1399).
#
# Les ressources ENAF vivent dans ressources_enaf.R ; l'assembleur de long
# `cellules_part_artificialisation` vit ICI (une seule implémentation —
# la ressource part_surface_consoenaf l'appelle aussi, précédent
# bloc_valeur_programmes de ressources_membres_programmes.R).
# Les helpers génériques des builders (jeu de référence, réindexation
# dense, colonnes requises, projection des vintages, statuts sans seuil,
# assembleur de descripteur, helpers de dérivation, départements
# contributeurs, jeux distincts, index des sources) vivent dans
# ressources_commun.R : une seule implémentation, partagée avec les autres
# producteurs — aucun wrapper ici.

# --- Statuts ------------------------------------------------------------------
# L'artificialisation n'a AUCUN seuil de suppression : la part passe par le
# mapping partagé statut_part (ressources_commun.R) — mesuré ssi
# numérateur et dénominateur sont finis et dénominateur > 0, numérateur nul
# compris (un stock géométrique nul est un fait mesuré, Q-M6) ; sinon
# not_available sans nombres.

# --- Bornes OCS-GE et jeux de l'état --------------------------------------------
# bornes_ocsge_etats() : pour chaque département, l'archive d'état du
# rang M2 (son millésime le plus ancien) et du rang M3 (le plus récent),
# dérivées des ids épinglés du manifeste par le parse UNIQUE
# decouper_id_ocsge (ocsge.R) — jamais recopiées en dur : si le
# manifeste épingle un nouveau millésime, les rangs suivent.
bornes_ocsge_etats <- function() {
  bornes <- decouper_id_ocsge(IDS_OCSGE_ARTIFICIALISATION)
  bornes <- bornes[order(bornes$departement, bornes$millesime), ]
  m2 <- stats::setNames(character(), character())
  m3 <- stats::setNames(character(), character())
  for (dep in unique(bornes$departement)) {
    ids_dep <- bornes$id[bornes$departement == dep]
    m2[dep] <- ids_dep[1L]
    m3[dep] <- ids_dep[length(ids_dep)]
  }
  list(M2 = m2, M3 = m3)
}

# Les ensembles de sources d'`artif_par_habitant` pour un rang : pour
# chaque cible, les archives d'état des départements contributeurs
# (helper partagé deps_par_territoire — la provenance réelle des lignes
# communes, jamais la pluralité du squelette) pour CE rang, plus — au
# seul rang M2 — l'archive du patch correctif de chaque département qui
# en a un (22/29/56 ; le 35 n'a pas de patch, par conception), plus
# `serie_historique` partout (le dénominateur des deux rangs vient de la
# même série — la coordonnée `etat` porte le sens du bracket, Q-M8).
# Une cible absente des agregats reçoit le jeu région-large (l'union sur
# tous les départements présents, le comportement de deps_par_territoire
# pour la région et les absents) — le jeu fidèle de CHAQUE cellule,
# mesurée ou vide. Un département contributeur sans archive au manifeste
# est un refus bruyant nommant le département : la provenance ne se
# devine pas.
jeux_etat_ocsge <- function(deps, rang, sources) {
  archives <- bornes_ocsge_etats()[[rang]]
  lapply(deps, function(dd) {
    ids <- unname(archives[dd])
    if (anyNA(ids)) {
      fail_ressource_v2(
        "artif_par_habitant : département(s) contributeur(s) sans ",
        "archive OCS-GE au manifeste : ",
        paste(dd[is.na(ids)], collapse = ", "))
    }
    if (identical(rang, "M2")) {
      patch_ids <- paste0("ocsge_patch_correctif_", dd)
      ids <- c(ids, patch_ids[patch_ids %in% IDS_OCSGE_PATCH_CORRECTIF])
    }
    index_sources(unique(c(ids, "serie_historique")), sources)
  })
}

# --- Assemblage du long -----------------------------------------------------------

# Le long d'une ressource composable à un axe (ou sans axe), jeu de
# sources déjà résolu par cellule : une ligne par (clé, cible) dans
# l'ordre déclaré des clés puis l'ordre du jeu. Numérateur, dénominateur
# et jeu arrivent alignés sur les lignes réindexées du jeu.
cellules_part_artificialisation <- function(jeu_reference, st, jeu, axe = NULL,
                                  cle = NULL) {
  bloc <- data.frame(cible = jeu_reference$ordre_cibles,
                     type = jeu_reference$types_cibles,
                     stringsAsFactors = FALSE)
  if (!is.null(axe)) bloc[[axe]] <- cle
  bloc$numerateur <- st$numerateur
  bloc$denominateur <- st$denominateur
  bloc$statut <- st$statut
  bloc$jeu <- jeu
  bloc
}

# Le descripteur s'assemble par l'assembleur partagé
# descripteur_ressource (ressources_commun.R).
# Dérivation auditée (ADR-0054, décision #1362) : `artif_par_habitant`
# est CALCULÉ depuis les polygones OCS-GE intersectés avec les limites
# communales (pondération surfacique, patch M2 inclus) — la source ne
# publie AUCUN chiffre par territoire, donc `repool` (grain
# `ocsge_polygons`) aux niveaux CALCULÉS, commune comprise, comme le
# SIRENE d'économie — rien aux zonages non calculés (loi A, #1399).

# --- Les ressources -------------------------------------------------------------

# artif_par_habitant : le stock artificialisé par habitant à chaque état
# OCS-GE (m²/hab). Numérateur = artif_m2 / artif_m3 (m², l'unité native
# de l'ingestion — la conversion en ha est une présentation d'app) ;
# dénominateur = la population du millésime qui BORNE l'état
# (pop_debut RP 2017 pour M2, pop_fin RP 2023 pour M3 — jamais une
# population interpolée entre les deux recensements). La coordonnée est le
# RANG de l'enquête (M2/M3), jamais l'année : les millésimes diffèrent par
# département et un territoire multi-fenêtres (EPCI transfrontalier,
# région) n'a pas d'année unique — la date d'observation par département
# voyage dans les jeux de sources (les archives elles-mêmes).
ressource_artif_par_habitant <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats,
                    c("artif_m2", "artif_m3", "pop_debut", "pop_fin"),
                    "artif_par_habitant")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  sources <- sources_depuis_vintages(
    c(IDS_OCSGE_ARTIFICIALISATION, IDS_OCSGE_PATCH_CORRECTIF,
      "serie_historique"),
    vintages)
  deps <- deps_par_territoire(agregats, jeu_reference)
  ensembles_m2 <- jeux_etat_ocsge(deps, "M2", sources)
  ensembles_m3 <- jeux_etat_ocsge(deps, "M3", sources)
  jeux <- jeux_distincts(c(ensembles_m2, ensembles_m3))
  n <- length(ordre)
  blocs <- list(
    cellules_part_artificialisation(
      jeu_reference, statut_part(lignes$artif_m2, lignes$pop_debut),
      jeux$jeu[seq_len(n)], axe = "etat", cle = "M2"),
    cellules_part_artificialisation(
      jeu_reference, statut_part(lignes$artif_m3, lignes$pop_fin),
      jeux$jeu[n + seq_len(n)], axe = "etat", cle = "M3")
  )
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "artif_par_habitant", "m²/hab", TRUE,
      list(list(name = "etat", keys = c("M2", "M3"))),
      jeu_reference, sources, jeux$source_sets,
      derivation_repool(niveaux_calcules_agregats(agregats, jeu_reference), "ocsge_polygons"))
  )
}

