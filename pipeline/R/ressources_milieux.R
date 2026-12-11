# ressources_milieux -----------------------------------------------------------
# Les définitions de ressources v2 du producteur Milieux (#1362 PR1,
# ADR-0053/ADR-0054) : la couche 2 du modèle en deux couches (#1356 Q8
# révisé), sur le modèle de ressources_habitat.R / ressources_demographie.R
# / ressources_economie.R. La couche 1 (sources -> intermédiaire territorial
# large) reste dans theme_milieux.R (`construire_territoires_milieux(brut)`
# = le futur target `agregats_milieux`, câblé au graphe en PR2) ; cette
# couche compose cet intermédiaire en Cellules de Forme commune — ni
# recalcul, ni seconde copie d'un fait : chaque builder tranche
# l'intermédiaire déjà calculé. Une définition par ressource, nommée par
# son resource_id, appelée par symbole depuis le graphe (PR2) ; l'écriture
# du fichier est l'écrivain unique `ecrire_forme_commune()`
# (forme_commune.R), jamais réimplémentée ici. Le producteur ne calcule
# aucune comparaison : ni rang, ni part publiée, ni classification (les
# quadrants de l'ancienne Histoire meurent avec le payload en PR3 — les
# faits restent, la lecture est côté app) — les Composantes (ou la valeur)
# et le Statut de Cellule seuls. Le descripteur ne porte que des faits
# (unité, axes et clés, jeux de sources fidèles, vintages, dérivation) :
# ni libellé, ni direction, ni thème.
#
# Contrat d'entrée, uniforme pour les trois builders (même forme que
# l'habitat, la démographie et l'économie) :
#   agregats      : sortie de construire_territoires_milieux(brut_milieux)
#                   — une ligne par territoire du squelette milieux
#                   (code, type, departement, epci + les colonnes du
#                   thème : artif_m2/m3, pop_debut/pop_fin, les naf* en ha,
#                   surfcom2025 en m²…) ; réindexée ici sur l'ordre du
#                   jeu, jamais supposée dans cet ordre.
#   jeu_reference : list(ordre_cibles, types_cibles, reference_version) lu
#                   dans le fichier de référence publié par
#                   lire_reference_v2_jeu() (PR2) ; c'est lui, et lui seul,
#                   qui fixe l'alignement — et les niveaux réellement
#                   remplis dont les helpers de dérivation ont besoin.
#   vintages      : la table des vintages du thème (target
#                   vintages_table_milieux au graphe) — la provenance du
#                   descripteur s'y projette via le helper partagé
#                   (ressources_commun.R), jamais depuis le JSON d'app.
# Sortie : list(cellules, descripteur) — `cellules` est la table LONGUE de
# l'écrivain (cible, axes, numerateur+denominateur ou valeur, statut, jeu),
# dense sur tout le jeu : une cible absente des agregats porte des
# Cellules not_available sans nombres, jamais supprimée ni fabriquée à 0.
#
# Décisions (#1362, commentaire owner/orchestrateur 2026-12-11 — elles
# priment sur la note de design là où elles diffèrent) : 3 ressources sur
# `tous_territoires` ; `artif_par_habitant` composable m²/hab, axe `etat`
# M2/M3 (les rangs tels que la donnée les porte), numérateur = stock
# artificialisé m² à l'enquête, dénominateur = population au bracket
# (pop_debut pour M2, pop_fin pour M3 — ADR-0017, jamais interpolée),
# jeux par îlot = archives OCS-GE des départements contributeurs pour le
# rang (+ l'archive du patch correctif M2 là où il est appliqué) ∪
# `serie_historique`, dérivation `repool` grain `ocsge_polygons` à tous
# les niveaux ; `conso_enaf_annuel` valeur ha, axe `annee` = TOUTES les
# années présentes dans l'entrée (générique — finding M9), source commune
# / somme au-dessus ; `part_surface_consoenaf` composable %, numérateur =
# la colonne publiée `naf21art25` verbatim, dénominateur = `surfcom2025`
# converti m² -> ha dans le builder par la constante nommée
# ci-dessous (finding M11), même dérivation source/sum. Aucun seuil de
# suppression n'existe dans le thème : stock géométrique nul = measured,
# dénominateur nul ou manquant = not_available (Q-M6) — et AUCUNE règle de
# positivité/non-négativité dans les builders : elle devient un verrou sur
# données réelles (PR3), jamais un Statut (les valeurs négatives des
# payloads v1 étaient refusées par validations_milieux, qui meurt avec le
# payload). Les colonnes OCS-GE absentes des agregats sont un refus
# bruyant nommant les colonnes (Q-M7), jamais le repli NA silencieux de
# v1. Aucun niveau zonage rempli : les helpers de dérivation ne déclarent
# que les niveaux que le producteur CALCULE (les types des cibles du jeu
# couvertes par les agregats — niveaux_calcules_agregats, loi A #1399) ;
# les zonages du jeu sont publiés not_available sans déclaration, et un
# futur remplissage zonage serait opt-in par ressource.

# Les trois ressources du thème, dans l'ordre des décisions (#1362) — le
# registre que le graphe (PR2) boucle pour générer les cibles finales
# forme_<resource_id>.
RESSOURCES_MILIEUX <- c("artif_par_habitant", "conso_enaf_annuel",
                        "part_surface_consoenaf")

# La conversion m² -> ha de CETTE couche (finding M11) : `surfcom2025`
# voyage en m² depuis le fichier Cerema (jamais convertie au reshape —
# un décor du référentiel), les consommations en ha. Le dénominateur de
# `part_surface_consoenaf` convertit donc ICI, par cette seule constante
# nommée, épinglée par les tests — jamais un 10000 recopié en dur dans
# deux builders. (L'autre conversion, m² -> ha des consommations au
# reshape CONSOENAF, vit dans normaliser_consoenaf et n'a pas à converger
# ici : deux opérations distinctes, deux constantes nommées chacune.)
M2_PAR_HA_MILIEUX <- 10000

# Les helpers génériques des builders (jeu de référence, réindexation
# dense, colonnes requises, projection des vintages, statuts de part et
# de valeur sans seuil, assembleur de descripteur, helpers de dérivation,
# départements contributeurs, jeux distincts, index des sources) vivent
# dans ressources_commun.R : une seule implémentation, partagée avec
# l'habitat, la démographie et l'économie — aucun wrapper ici.

# --- Statuts ------------------------------------------------------------------
# Milieux n'a AUCUN seuil de suppression : les parts et le scalaire de
# surface passent par le mapping partagé statut_part (ressources_commun.R)
# — mesuré ssi numérateur et dénominateur sont finis et dénominateur > 0,
# numérateur nul compris (un stock géométrique nul est un fait mesuré,
# Q-M6) ; sinon not_available sans nombres.

# Ressource valeur (`conso_enaf_annuel`) : mesuré ssi la valeur est finie —
# le mapping partagé statut_valeur (ressources_commun.R) : une
# consommation nulle est un fait mesuré (Cerema remplit 0,0 où rien n'a
# été consommé), jamais une absence ; une valeur négative serait mesurée
# telle quelle (aucune règle de négativité dans le builder — verrou PR3,
# Q-M6). Aucune copie locale : une seule implémentation partagée
# (#1362 revue S1).

# --- Bornes OCS-GE et jeux de l'état --------------------------------------------
# bornes_ocsge_milieux() : pour chaque département, l'archive d'état du
# rang M2 (son millésime le plus ancien) et du rang M3 (le plus récent),
# dérivées des ids épinglés du manifeste par le parse UNIQUE
# decouper_id_ocsge (theme_milieux.R) — jamais recopiées en dur : si le
# manifeste épingle un nouveau millésime, les rangs suivent.
bornes_ocsge_milieux <- function() {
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
jeux_etat_milieux <- function(deps, rang, sources) {
  archives <- bornes_ocsge_milieux()[[rang]]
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
cellules_part_milieux <- function(jeu_reference, st, jeu, axe = NULL,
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

# Les descripteurs milieux s'assemblent par l'assembleur partagé
# descripteur_ressource (ressources_commun.R).
# Dérivation auditée (ADR-0054, décisions #1362) : `artif_par_habitant`
# est CALCULÉ depuis les polygones OCS-GE intersectés avec les limites
# communales (pondération surfacique, patch M2 inclus) — la source ne
# publie AUCUN chiffre par territoire, donc `repool` (grain
# `ocsge_polygons`) aux niveaux CALCULÉS, commune comprise, comme le
# SIRENE d'économie — rien aux zonages non calculés (loi A, #1399).
# `conso_enaf_annuel` et `part_surface_consoenaf` sont
# des faits de SOURCE publiés au grain commune par Cerema (la conversion
# m² -> ha est une conversion d'unité, pas une dérivation) — `source` en
# commune, `sum` de communes au-dessus (derivation_somme_communes, le
# helper partagé) : aucune part n'est sommée en ratios, les parts
# publiées sont des ratios de Composantes dont numérateur et
# dénominateur sont eux-mêmes des sommes de communes. Le `sum` se lit
# « somme des communes couvertes par la source » (décision owner A,
# #1362 — forme-commune.md § dérivation) : une commune absente du
# fichier Cerema (Île-de-Sein, Île-Molène) est exclue des totaux et
# `not_available` chez elle ; les totaux mesurés le sont pour ce
# qu'ils couvrent.

# --- Les ressources -------------------------------------------------------------

# artif_par_habitant : le stock artificialisé par habitant à chaque état
# OCS-GE (m²/hab). Numérateur = artif_m2 / artif_m3 (m², l'unité native
# de l'ingestion — la conversion en ha est une présentation d'app) ;
# dénominateur = la population du millésime qui BORNE l'état
# (pop_debut RP 2017 pour M2, pop_fin RP 2023 pour M3 — intensite_
# artif_par_habitant, la source de vérité unique partagée avec l'ancienne
# Histoire, jamais une seconde formule). La coordonnée est le RANG de
# l'enquête (M2/M3), jamais l'année : les millésimes diffèrent par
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
  ensembles_m2 <- jeux_etat_milieux(deps, "M2", sources)
  ensembles_m3 <- jeux_etat_milieux(deps, "M3", sources)
  jeux <- jeux_distincts(c(ensembles_m2, ensembles_m3))
  n <- length(ordre)
  blocs <- list(
    cellules_part_milieux(
      jeu_reference, statut_part(lignes$artif_m2, lignes$pop_debut),
      jeux$jeu[seq_len(n)], axe = "etat", cle = "M2"),
    cellules_part_milieux(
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

# Les colonnes annuelles de consommation présentes dans les agregats :
# les totaux annuels naf{AA}art{AA+1} (la détection UNIQUE de
# conso_annuelles_fenetre — seuls les totaux dont la fin suit l'année,
# jamais les décompositions art{AA}{dest}{AA+1} ni les totaux de période
# naf{AA}art{BB}), mappés sur leur année, triés. Le mapping se lit dans
# les COLONNES de l'entrée — la liste des années est un fait du
# descripteur, jamais une liste codée en dur (finding M9 : un fichier
# Cerema étendu ajoute une clé, jamais un builder à retoucher ; précédent
# `population` démographie).
colonnes_conso_annuelles_milieux <- function(agregats) {
  annuelles <- conso_annuelles_fenetre(names(agregats), 0L, Inf)
  annees <- 2000L + as.integer(substr(annuelles, 4L, 5L))
  ord <- order(annees)
  stats::setNames(annuelles[ord], as.character(annees[ord]))
}

# conso_enaf_annuel : la consommation annuelle d'ENAF en hectares (les
# champs natifs naf{AA}art{AA+1}, déjà convertis m² -> ha au reshape),
# publiée comme valeur seule — un total de surface n'a pas de
# dénominateur à pooler (précédent `population` démographie). Une cellule
# vide au fichier reste NA (not_available) — jamais un 0 inventé. Les
# niveaux sont les sommes de l'intermédiaire : somme des communes
# COUVERTES par la source (décision owner A, #1362 — une commune hors
# couverture est exclue et `not_available` chez elle, un membre COUVERT
# à NA empoisonne toujours son niveau, précédent Q-E3 économie). Les
# builders ne tranchent que l'intermédiaire — la règle vit une seule
# fois, dans agreger_territoires_milieux.
ressource_conso_enaf_annuel <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  mapping <- colonnes_conso_annuelles_milieux(agregats)
  if (!length(mapping)) {
    fail_ressource_v2(
      "« conso_enaf_annuel » : aucune colonne annuelle ",
      "naf{AA}art{AA+1} dans les agregats — l'axe annee se lit dans ",
      "les colonnes présentes (finding M9), jamais codé en dur")
  }
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  blocs <- Map(function(cle, colonne) {
    st <- statut_valeur(lignes[[colonne]])
    bloc <- data.frame(cible = ordre,
                       type = jeu_reference$types_cibles,
                       stringsAsFactors = FALSE)
    bloc$annee <- cle
    bloc$valeur <- st$valeur
    bloc$statut <- st$statut
    bloc$jeu <- 1L
    bloc
  }, names(mapping), unname(mapping))
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "conso_enaf_annuel", "ha", FALSE,
      list(list(name = "annee", keys = names(mapping))),
      jeu_reference,
      sources_depuis_vintages("consoenaf", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# part_surface_consoenaf : la part de la surface du territoire consommée
# sur 2021-2025 (%), le scalaire de classement de la série annuelle
# (ADR-0014 : jamais les hectares bruts). Numérateur = la colonne
# PUBLIÉE naf21art25 verbatim (ha, déjà convertie au reshape — un fait
# de source, jamais re-sommé des annuels : si l'identité Σ annuels
# 2021-2024 = naf21art25 échoue sur données réelles, l'écart est
# rapporté dans la preuve PR2, pas réparé ici) ; dénominateur =
# surfcom2025 ÷ M2_PAR_HA_MILIEUX (la seule conversion de cette couche,
# finding M11). Le ratio publié est le même nombre que l'ancien
# scalaire naf21art25 × 10000 / surfcom2025 — lu en Composantes des deux
# côtés, jamais en part pré-calculée.
ressource_part_surface_consoenaf <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("naf21art25", "surfcom2025"),
                    "part_surface_consoenaf")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  list(
    cellules = cellules_part_milieux(
      jeu_reference,
      statut_part(lignes$naf21art25,
                  as.numeric(lignes$surfcom2025) / M2_PAR_HA_MILIEUX),
      jeu = rep(1L, length(ordre))),
    descripteur = descripteur_ressource(
      "part_surface_consoenaf", "%", TRUE, list(), jeu_reference,
      sources_depuis_vintages("consoenaf", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}
