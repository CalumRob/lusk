# ressources_logement_stock ------------------------------------------------------
# Les définitions de ressources v2 du stock de logements RP (issue #1424 S7 P2 :
# le bloc stock de l'ancien fichier ressources_logement_stock.R) : mix_logements,
# statut, age_du_bati, type — quatre parts composables sur l'agrégat
# `agregats_logement_stock` (agregats_logement_stock.R). Une définition par
# ressource, nommée par son resource_id, appelée par symbole depuis le graphe ;
# l'écriture du fichier est l'écrivain unique `ecrire_forme_commune()`
# (forme_commune.R), jamais réimplémentée ici. Le producteur ne calcule aucune
# comparaison : ni rang, ni part publiée — les Composantes et le Statut de
# Cellule seuls.
#
# Contrat d'entrée, uniforme pour les quatre builders :
#   agregats      : sortie de construire_agregats_logement_stock() (une ligne
#                   par territoire du squelette canonique, colonnes du stock)
#                   — réindexée ici sur l'ordre du jeu, jamais supposée dans
#                   cet ordre.
#   jeu_reference : list(ordre_cibles, reference_version) — lu dans le
#                   fichier de référence publié par lire_reference_v2_jeu() ;
#                   c'est lui, et lui seul, qui fixe l'alignement.
#   vintages      : la table des vintages du stock (target
#                   vintages_table_logement_stock au graphe) — la provenance
#                   du descripteur s'y projette, jamais depuis le JSON d'app.
# Sortie : list(cellules, descripteur) — `cellules` est la table LONGUE de
# l'écrivain, dense sur tout le jeu : une cible absente des agregats porte des
# Cellules not_available sans nombres, jamais supprimée ni fabriquée à 0.
#
# Les définitions DPE vivent dans ressources_dpe.R et le prix/m² dans
# ressources_prix_dvf.R (S7 P2) ; les helpers génériques des builders vivent
# dans ressources_commun.R — une seule implémentation partagée, aucun wrapper
# ici, aucune copie locale.

# Les helpers génériques des builders (jeu de référence, réindexation
# dense, colonnes requises, projection des vintages, départements
# contributeurs, déduplication des jeux, index des sources) vivent dans
# ressources_commun.R (#1359 PR1, Q8 ; généralisés à Milieux #1362 PR1) :
# une seule implémentation, partagée avec les autres producteurs —
# aucun wrapper ici, aucune copie locale.

# --- Statuts ------------------------------------------------------------------
# La règle de valeur est celle de l'écrivain (forme_commune.R) : mesuré
# exige des nombres finis (dénominateur > 0 en composable) ; tout autre
# statut exige des nombres absents. Les parts de stock sans seuil passent
# par le mapping partagé statut_part (ressources_commun.R), qui tranche
# measured/not_available depuis les faits de l'intermédiaire.

# --- Assemblage du long ---------------------------------------------------------

# Le long d'une ressource composable à un axe, une ligne par
# (clé, cible) dans l'ordre déclaré des clés puis l'ordre du jeu.
# `denominateur` est aligné sur les lignes des agregats (calculé par la
# définition de la ressource depuis ses colonnes — connu, univers…),
# réindexé ici sur le jeu comme les numérateurs.
cellules_parts_logement_stock <- function(agregats, jeu_reference, axe, cles,
                                   colonnes_numerateur, denominateur) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  # Le dénominateur arrive aligné sur les lignes des agregats : il se
  # réindexe sur le couple (type, code), jamais sur le code nu (#1399).
  den <- as.numeric(denominateur)[match(
    cle_territoire(jeu_reference$types_cibles, jeu_reference$ordre_cibles),
    cle_territoire(as.character(agregats$type), as.character(agregats$code)))]
  blocs <- Map(function(cle, colonne) {
    st <- statut_part(lignes[[colonne]], den)
    bloc <- data.frame(cible = jeu_reference$ordre_cibles,
                       type = jeu_reference$types_cibles,
                       stringsAsFactors = FALSE)
    bloc[[axe]] <- cle
    bloc$numerateur <- st$numerateur
    bloc$denominateur <- st$denominateur
    bloc$statut <- st$statut
    bloc$jeu <- 1L
    bloc
  }, cles, colonnes_numerateur)
  do.call(rbind, blocs)
}

# Les descripteurs des quatre ressources de stock RP s'assemblent par
# l'assembleur partagé descripteur_ressource (ressources_commun.R) : unité
# %, composable, un jeu unique {logements} pour toutes les cellules.
# Dérivation auditée (#1407) : les colonnes de stock sont sommées par
# niveau dans agreger_territoires_logement_stock (agregats_logement_stock.R) — commune =
# ligne source du RP, EPCI/département/région = somme des communes
# membres : derivation_somme_communes(), le helper partagé.

# Les clés d'une famille de colonnes de COLONNES_LOGEMENT_STOCK, dans
# l'ordre déclaré là-bas (le préfixe retiré) — la source unique des
# clés et des colonnes numérateurs des parts de stock.
cles_stock_logement_stock <- function(prefixe) {
  colonnes <- COLONNES_LOGEMENT_STOCK[startsWith(COLONNES_LOGEMENT_STOCK, prefixe) &
                                    nchar(COLONNES_LOGEMENT_STOCK) > nchar(prefixe)]
  substring(colonnes, nchar(prefixe) + 1L)
}

# --- Les ressources de stock RP -------------------------------------------------

# mix_logements : parts des trois catégories sur le total des logements
# (numérateur = la catégorie, dénominateur = `logements`).
ressource_mix_logements <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- cles_stock_logement_stock("logements_")
  colonnes <- paste0("logements_", cles)
  colonnes_requises(agregats, c(colonnes, "logements"),
                            "mix_logements")
  list(
    cellules = cellules_parts_logement_stock(
      agregats, jeu_reference, "categorie", cles, colonnes,
      denominateur = as.numeric(agregats$logements)),
    descripteur = descripteur_ressource(
      "mix_logements", "%", TRUE,
      list(list(name = "categorie", keys = cles)), jeu_reference,
      sources_depuis_vintages("logements", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# statut : parts des quatre statuts sur les résidences principales
# (numérateur = le statut, dénominateur = `logements_principales`).
ressource_statut <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- cles_stock_logement_stock("statut_")
  colonnes <- paste0("statut_", cles)
  colonnes_requises(agregats, c(colonnes, "logements_principales"),
                            "statut")
  list(
    cellules = cellules_parts_logement_stock(
      agregats, jeu_reference, "categorie", cles, colonnes,
      denominateur = as.numeric(agregats$logements_principales)),
    descripteur = descripteur_ressource(
      "statut", "%", TRUE,
      list(list(name = "categorie", keys = cles)), jeu_reference,
      sources_depuis_vintages("logements", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# age_du_bati : parts des six tranches sur le stock dont la période est
# CONNUE (la somme des six tranches — le résidu « période inconnue » du
# RP, ~2,3 %, est un fait de la donnée, jamais une part sur un total qui
# ne ferme pas).
ressource_age_du_bati <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- cles_stock_logement_stock("bati_")
  colonnes <- paste0("bati_", cles)
  colonnes_requises(agregats, colonnes, "age_du_bati")
  connu <- rowSums(agregats[, colonnes, drop = FALSE])
  list(
    cellules = cellules_parts_logement_stock(
      agregats, jeu_reference, "tranche", cles, colonnes,
      denominateur = as.numeric(connu)),
    descripteur = descripteur_ressource(
      "age_du_bati", "%", TRUE,
      list(list(name = "tranche", keys = cles)), jeu_reference,
      sources_depuis_vintages("logements", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# type : parts maison/appartement sur leur univers (la famille
# « autres logements » 3T6 est écartée du dénominateur, comme les
# dépendances côté DVF).
ressource_type <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- cles_stock_logement_stock("type_")
  colonnes <- paste0("type_", cles)
  colonnes_requises(agregats, colonnes, "type")
  univers <- rowSums(agregats[, colonnes, drop = FALSE])
  list(
    cellules = cellules_parts_logement_stock(
      agregats, jeu_reference, "categorie", cles, colonnes,
      denominateur = as.numeric(univers)),
    descripteur = descripteur_ressource(
      "type", "%", TRUE,
      list(list(name = "categorie", keys = cles)), jeu_reference,
      sources_depuis_vintages("logements", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}
