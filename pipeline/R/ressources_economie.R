# ressources_economie -----------------------------------------------------------
# Les définitions de ressources v2 du producteur Économie (#1360 PR1,
# ADR-0053/ADR-0054) : la couche 2 du modèle en deux couches (#1356 Q8
# révisé), sur le modèle de ressources_habitat.R / ressources_demographie.R.
# La couche 1 (sources -> comptes bruts territoriaux) reste dans les modules
# de sources et theme_economie.R (`construire_agregats_economie` = le futur
# target `agregats_economie`, câblé au graphe en PR2) ; cette couche compose
# ces comptes en Cellules de Forme commune — ni recalcul, ni seconde copie
# d'un fait : chaque builder tranche l'intermédiaire déjà calculé. Une
# définition par ressource, nommée par son resource_id, appelée par symbole
# depuis le graphe (PR2) ; l'écriture du fichier est l'écrivain unique
# `ecrire_forme_commune()` (forme_commune.R), jamais réimplémentée ici. Le
# producteur ne calcule aucune comparaison : ni rang, ni LQ publiée, ni
# classification — les Composantes (ou la valeur) et le Statut de Cellule
# seuls. Le descripteur ne porte que des faits (unité, axes et clés,
# ensembles de sources fidèles, vintages, dérivation) : ni libellé, ni
# direction, ni thème.
#
# Contrat d'entrée, uniforme pour les quatre builders (même forme que
# l'habitat et la démographie) :
#   agregats      : sortie de construire_agregats_economie(donnees,
#                   base_epci) — une ligne par territoire, colonnes :
#                   code, effectifs_salaries (+ son drapeau K
#                   effectifs_salaries_k_contamine), chomeurs +
#                   population_active, n_eco + n_etablissements,
#                   etab_<A17> ×17 + etab_total_mappe ; réindexée ici sur
#                   l'ordre du jeu, jamais supposée dans cet ordre.
#   jeu_reference : list(ordre_cibles, types_cibles, reference_version) lu
#                   dans le fichier de référence publié par
#                   lire_reference_v2_jeu() (PR2) ; c'est lui, et lui seul,
#                   qui fixe l'alignement — et les types des cibles, dont le
#                   plancher communal ci-dessous a besoin.
#   vintages      : la table des vintages du thème (target
#                   vintages_table_economie au graphe) — la provenance du
#                   descripteur s'y projette via le helper partagé
#                   (ressources_commun.R), jamais depuis le JSON d'app.
# Sortie : list(cellules, descripteur) — `cellules` est la table LONGUE de
# l'écrivain (cible, axes, numerateur+denominateur ou valeur, statut, jeu),
# dense sur tout le jeu : une cible absente des agregats porte des Cellules
# not_available sans nombres, jamais supprimée ni fabriquée à 0.
#
# Décisions (#1360, commentaire owner/orchestrateur 2026-12-11 — elles
# priment sur la note de design là où elles diffèrent) : 4 ressources sur
# `tous_territoires` ; `effectifs_salaries` en valeur SANS plancher — un K
# Flores = suppressed, une commune absente de Flores = not_available, et
# les agrégats suivent la cause (Q-E2) ; plancher communal éco
# 0 < n < 5 = suppressed en commune, agrégats mesurés dès que le
# dénominateur > 0 avec les comptes des communes supprimées inclus (Q-E1,
# finding D1) ; un membre manquant (NA) rend son agrégat manquant — aucune
# somme partielle (Q-E3, D2) ; `structure_etablissements` publie les parts
# A17 sur le TOTAL MAPPÉ (jamais le dénominateur éco, D6) pour que l'app
# calcule LQ et top-5 (Q-E4) ; le dénominateur du chômage est la ligne
# publiée `1T2`, jamais la somme recalculée (D7). Aucun zonage rempli en
# #1360 (Q-E7) : les helpers de dérivation ne déclarent que les niveaux
# réellement remplis du jeu.

# Les quatre ressources du thème, dans l'ordre des décisions (#1360) — le
# registre que le graphe (PR2) boucle pour générer les cibles finales
# forme_<resource_id>.
RESSOURCES_ECONOMIE <- c("effectifs_salaries", "chomage", "eco_activites",
                         "structure_etablissements")

# Le grain de lignes des deux ressources SIRENE : la source publie des
# LIGNES d'établissements (commune × APET × tranche), pas des figures par
# territoire — `eco_activites` et `structure_etablissements` sont
# recalculées depuis ce grain à TOUS les niveaux, commune comprise
# (ADR-0054, glossaire source/repool : les cellules-coordonnées propres
# d'une ressource ne sont pas une dérivation, les lignes plus fines si).
# Une seule constante pour les deux builders — ils ne peuvent pas diverger.
GRAIN_SIRENE_ETABLISSEMENTS <- "sirene_establishment_rows"

# Les helpers génériques des builders (jeu de référence, réindexation
# dense, colonnes requises, projection des vintages, statut de part sans
# seuil, assembleur de descripteur, helpers de dérivation) vivent dans
# ressources_commun.R : une seule implémentation, partagée avec l'habitat
# et la démographie — aucun wrapper ici. Les helpers propres à l'économie
# (le mot du K, le plancher communal) restent dans ce fichier, comme les
# statuts DPE de l'habitat.

# --- Statuts ------------------------------------------------------------------
# La règle de valeur est celle de l'écrivain (forme_commune.R) : mesuré
# exige des nombres finis (dénominateur > 0 en composable) ; tout autre
# statut exige des nombres absents. Le chômage, sans aucun seuil (gate G),
# passe par le mapping partagé statut_part (ressources_commun.R) inchangé.

# effectifs_salaries (valeur, Q-E2) : le total Flores est mesuré dès qu'il
# est fini — 0 et 2 salariés compris, AUCUN plancher (le plancher gate D
# du dortoir supprimait une classification, jamais ce total : v1 publiait
# les petits totaux). Un total NA causé par une cellule K (drapeau
# `effectifs_salaries_k_contamine` de l'intermédiaire, sommé par niveau
# dans le decliner) = suppressed ; un total NA sans K (commune absente de
# Flores, ou membre absent/dupe en agrégat) = not_available. Les agrégats
# suivent la cause parce que le drapeau est sommé comme les comptes : un
# niveau contenant un membre K porte le drapeau > 0 et hérite de
# `suppressed` (priorité au secret sur l'absence quand les deux causes se
# mélangent dans une même somme NA — épinglé bout-en-bout dans les tests).
statut_effectifs_economie <- function(valeur, k_contamine) {
  valeur <- as.numeric(valeur)
  k_contamine <- as.numeric(k_contamine)
  mesure <- is.finite(valeur)
  supprime <- !mesure & is.finite(k_contamine) & k_contamine > 0
  list(
    valeur = ifelse(mesure, valeur, NA_real_),
    statut = ifelse(mesure, "measured",
                    ifelse(supprime, "suppressed", "not_available"))
  )
}

# Parts SIRENE sous plancher communal (eco_activites, structure) : en
# COMMUNE seulement, un dénominateur fini avec 0 < n < seuil est
# `suppressed` sans nombres — le dénominateur est lui-même le petit nombre
# protégé (règle stricte #1356 Q2). Aux autres niveaux, aucun plancher :
# mesuré dès que numérateur et dénominateur sont finis et le dénominateur
# > 0, les comptes des communes supprimées ÉTANT INCLUS dans les sommes
# (Q-E1/D1 — la somme publiée d'un EPCI peut donc différer de la loi de
# pooling de l'app sur les seules communes mesurées ; divergence vide sur
# les données réelles épinglées, portée par les fixtures). Un dénominateur
# nul ou manquant = not_available ; un numérateur nul = mesuré. UNE
# implémentation pour les deux ressources SIRENE, paramétrée par le seuil
# de chacune (le plancher éco sur n_etablissements, le plancher LQ sur le
# total mappé) — jamais deux copies.
statut_part_plancher_economie <- function(numerateur, denominateur, type,
                                          seuil) {
  numerateur <- as.numeric(numerateur)
  denominateur <- as.numeric(denominateur)
  en_commune <- !is.na(type) & type == "commune"
  sous_plancher <- en_commune & is.finite(denominateur) &
    denominateur > 0 & denominateur < seuil
  mesure <- is.finite(numerateur) & is.finite(denominateur) &
    denominateur > 0 & !sous_plancher
  list(
    numerateur = ifelse(mesure, numerateur, NA_real_),
    denominateur = ifelse(mesure, denominateur, NA_real_),
    statut = ifelse(mesure, "measured",
                    ifelse(sous_plancher, "suppressed", "not_available"))
  )
}

# --- Assemblage du long ---------------------------------------------------------
# Le long d'une ressource composable sans axe ou à un axe à clé unique :
# une ligne par cible dans l'ordre du jeu. Numérateur, dénominateur et
# statut arrivent déjà calculés (statut_part ou statut_part_plancher)
# et alignés sur les lignes réindexées du jeu.
cellules_part_economie <- function(ordre_cibles, st, axe = NULL, cle = NULL) {
  bloc <- data.frame(cible = ordre_cibles, stringsAsFactors = FALSE)
  if (!is.null(axe)) bloc[[axe]] <- cle
  bloc$numerateur <- st$numerateur
  bloc$denominateur <- st$denominateur
  bloc$statut <- st$statut
  bloc$jeu <- 1L
  bloc
}

# Les descripteurs économie s'assemblent par l'assembleur partagé
# descripteur_ressource (ressources_commun.R) : un jeu de sources unique
# (list(1L)) — le jeu fidèle de CHAQUE cellule, mesurée ou vide.
# Dérivation auditée (ADR-0054, décisions #1360) : `effectifs_salaries` et
# `chomage` sont des faits de SOURCE publiés au grain commune (la somme
# sur les divisions Flores / les mesures RP est la définition de la
# ressource, présente à tous les niveaux) et des SOMMES de communes aux
# niveaux supérieurs — derivation_somme_communes(), le helper partagé.
# `eco_activites` et `structure_etablissements` sont CALCULÉES depuis les
# lignes d'établissements SIRENE à tous les niveaux, commune comprise :
# derivation_repool(grain SIRENE), le helper partagé. Aucune part n'est
# sommée en ratios : les taux publiés sont des ratios de Composantes dont
# numérateur et dénominateur sont, selon la ressource, des sommes de
# communes ou des re-poolings du même grain de lignes.

# --- Les ressources -------------------------------------------------------------

# effectifs_salaries : l'emploi salarié au lieu de travail (Flores A88,
# Σ divisions ≠ _T), publié comme valeur seule — un compte n'a pas de
# dénominateur à pooler (précédent `population` démographie) ; les niveaux
# officiels publiés sont les sommes de communes de l'intermédiaire.
ressource_effectifs_salaries <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats,
                    c("effectifs_salaries", "effectifs_salaries_k_contamine"),
                    "effectifs_salaries")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, ordre)
  st <- statut_effectifs_economie(lignes$effectifs_salaries,
                                  lignes$effectifs_salaries_k_contamine)
  list(
    cellules = data.frame(
      cible = ordre,
      valeur = st$valeur,
      statut = st$statut,
      jeu = 1L,
      stringsAsFactors = FALSE
    ),
    descripteur = descripteur_ressource(
      "effectifs_salaries", "salariés", FALSE, list(), jeu_reference,
      sources_depuis_vintages("flores_a88", vintages), list(1L),
      derivation_somme_communes(niveaux_remplis_jeu(jeu_reference)))
  )
}

# chomage : chômeurs au sens du recensement / population active publiée
# (ligne `1T2` du RP, jamais la somme recalculée actifs_occupes +
# chômeurs — D7 : l'identité ne tient qu'à l'arrondi INSEE près, le fait
# publié est la ligne source). Aucun seuil (gate G) : statut_part partagé.
ressource_chomage <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("chomeurs", "population_active"), "chomage")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, ordre)
  list(
    cellules = cellules_part_economie(
      ordre, statut_part(lignes$chomeurs, lignes$population_active)),
    descripteur = descripteur_ressource(
      "chomage", "%", TRUE, list(), jeu_reference,
      sources_depuis_vintages("rp_chomage", vintages), list(1L),
      derivation_somme_communes(niveaux_remplis_jeu(jeu_reference)))
  )
}

# eco_activites : établissements actifs dans les classes éco-activités
# (EGSS, count-all — l'intermédiaire porte le compte, gate H) sur tous les
# établissements actifs du snapshot, `00.00Z` inclus au dénominateur et
# jamais au numérateur. Plancher communal SEUIL_ETABLISSEMENTS_GREEN sur
# le dénominateur, en commune seulement (statut_part_plancher_economie).
ressource_eco_activites <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("n_eco", "n_etablissements"), "eco_activites")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, ordre)
  list(
    cellules = cellules_part_economie(
      ordre,
      statut_part_plancher_economie(lignes$n_eco, lignes$n_etablissements,
                                    jeu_reference$types_cibles,
                                    SEUIL_ETABLISSEMENTS_GREEN)),
    descripteur = descripteur_ressource(
      "eco_activites", "%", TRUE, list(), jeu_reference,
      sources_depuis_vintages("sirene_snapshot", vintages), list(1L),
      derivation_repool(niveaux_remplis_jeu(jeu_reference),
                        GRAIN_SIRENE_ETABLISSEMENTS))
  )
}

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
  lignes <- lignes_par_cibles(agregats, ordre)
  blocs <- Map(function(cle, colonne) {
    cellules_part_economie(
      ordre,
      statut_part_plancher_economie(lignes[[colonne]],
                                    lignes$etab_total_mappe,
                                    jeu_reference$types_cibles,
                                    SEUIL_PLANCHER_COMMUNES_LQ),
      axe = "activite", cle = cle)
  }, cles, colonnes)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "structure_etablissements", "%", TRUE,
      list(list(name = "activite", keys = cles)),
      jeu_reference,
      sources_depuis_vintages("sirene_snapshot", vintages), list(1L),
      derivation_repool(niveaux_remplis_jeu(jeu_reference),
                        GRAIN_SIRENE_ETABLISSEMENTS))
  )
}
