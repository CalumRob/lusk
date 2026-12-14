# ressources_dpe -----------------------------------------------------------------
# Les définitions de ressources v2 DPE (issue #1424 S7 P2 : le bloc DPE de
# l'ancien fichier ressources_habitat.R) : part_passoires et distribution_dpe
# — deux parts composables sur l'agrégat `agregats_dpe` (agregats_dpe.R).
# Une définition par ressource, nommée par son resource_id, appelée par
# symbole depuis le graphe ; l'écriture du fichier est l'écrivain unique
# `ecrire_forme_commune()` (forme_commune.R), jamais réimplémentée ici.
#
# Contrat d'entrée (voir ressources_logement_stock.R pour le contrat commun) :
# agregats = sortie de construire_agregats_dpe(), vintages = target
# vintages_table_dpe au graphe.
#
# Les helpers génériques des builders vivent dans ressources_commun.R — une
# seule implémentation partagée, aucun wrapper ici, aucune copie locale.

# Les étiquettes DPE dans l'ordre de la complétion de
# agreger_dpe_par_territoire (agregats_dpe.R) — l'axe `classe_dpe` de
# distribution_dpe suit exactement ce vecteur.
ETIQUETTES_DPE_V2 <- c("A", "B", "C", "D", "E", "F", "G")

# Les helpers génériques des builders (jeu de référence, réindexation
# dense, colonnes requises, projection des vintages, départements
# contributeurs, déduplication des jeux, index des sources) vivent dans
# ressources_commun.R (#1359 PR1, Q8 ; généralisés à Milieux #1362 PR1) :
# une seule implémentation, partagée avec les autres producteurs —
# aucun wrapper ici, aucune copie locale.

# Les jeux DPE d'un territoire : un index par département contributeur,
# dans le dictionnaire des quatre pulls (MANIFEST_DPE). La
# résolution des index est le helper partagé index_sources
# (ressources_commun.R) — jamais une seconde copie locale.
jeux_dpe_par_cible <- function(deps, sources) {
  lapply(deps, function(dd) {
    index_sources(paste0("dpe_", dd), sources)
  })
}

# --- Statuts ------------------------------------------------------------------
# La règle de valeur est celle de l'écrivain (forme_commune.R) : mesuré
# exige des nombres finis (dénominateur > 0 en composable) ; tout autre
# statut exige des nombres absents. La fonction ci-dessous tranche
# measured/suppressed/not_available depuis les faits de l'intermédiaire —
# le seuil (30 DPE) est la règle statistique du producteur, inchangée depuis v1.

# DPE : n = 0 -> not_available ; 0 < n < 30 -> suppressed (le
# dénominateur n'est pas publié sous suppression — règle stricte
# #1356 Q2) ; n >= 30 avec les deux Composantes -> measured. Un
# dénominateur >= 30 sans numérateur (agregats incohérents) retombe en
# not_available plutôt qu'en mesuré sans nombre.
statut_dpe <- function(numerateur, denominateur) {
  numerateur <- as.numeric(numerateur)
  denominateur <- as.numeric(denominateur)
  mesure <- !is.na(numerateur) & !is.na(denominateur) & denominateur >= 30
  supprime <- !is.na(denominateur) & denominateur > 0 & denominateur < 30
  list(
    numerateur = ifelse(mesure, numerateur, NA_real_),
    denominateur = ifelse(mesure, denominateur, NA_real_),
    statut = ifelse(mesure, "measured",
                    ifelse(supprime, "suppressed", "not_available"))
  )
}

# --- Les ressources DPE ---------------------------------------------------------

# Les descripteurs des deux ressources DPE s'assemblent par l'assembleur
# partagé descripteur_ressource (ressources_commun.R) : les quatre versions
# de pulls départementaux (`sources` déjà projetées par le builder pour
# calculer ses jeux) et les jeux par cible.
# Dérivation auditée (#1407, glossaire corrigé en revue) :
# agreger_dpe_par_territoire somme les POIDS des lignes DPE étendues à
# chaque territoire — la source publie des lignes DPE, pas des totaux par
# territoire : le chiffre se calcule depuis un grain de lignes plus fin
# que le territoire, donc repool ("dpe_rows") à TOUS les niveaux, commune
# comprise (même mécanisme que prix_m2, bien que les poids se composent).
# Constat d'audit (#1407), corrigé par #1410 : etendre_points écartait les
# communes sans EPCI avant l'extension, donc les DPE (et DVF) des
# communes-îles ne contribuaient à AUCUN niveau, commune comprise, alors
# que les sommes RP/démographie les incluent aux niveaux
# département/région. Le filtre ne vaut plus que pour la branche EPCI :
# l'île garde commune/département/région, sans ligne EPCI inventée. La
# dérivation ci-dessus (repool à tous les niveaux) ne change pas.

# part_passoires : numérateur `dpe_fg_n` (poids F+G), dénominateur
# `dpe_n` (tous les poids) — les paires brutes de l'intermédiaire, la
# part elle-même n'est jamais publiée (ratio des Composantes, côté app).
ressource_part_passoires <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("dpe_fg_n", "dpe_n"),
                            "part_passoires")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  st <- statut_dpe(lignes$dpe_fg_n, lignes$dpe_n)
  sources <- sources_depuis_vintages(MANIFEST_DPE$id, vintages)
  deps <- deps_par_territoire(agregats, jeu_reference)
  jeux <- jeux_distincts(jeux_dpe_par_cible(deps, sources))
  cellules <- data.frame(
    cible = ordre,
    type = jeu_reference$types_cibles,
    numerateur = st$numerateur,
    denominateur = st$denominateur,
    statut = st$statut,
    jeu = jeux$jeu,
    stringsAsFactors = FALSE
  )
  list(
    cellules = cellules,
    descripteur = descripteur_ressource("part_passoires", "%", TRUE, list(),
                                        jeu_reference, sources,
                                        jeux$source_sets,
                                        derivation_repool(niveaux_calcules_agregats(agregats, jeu_reference), "dpe_rows"))
  )
}

# distribution_dpe : un numérateur par niveau A–G (`dpe_poids_<niveau>`,
# les poids bruts de l'intermédiaire — aucun emprunt, aucune part
# reconvertie en compte), le dénominateur total `dpe_n` répété sur les
# sept niveaux. La part A+B+C de l'ancienne Histoire se dérive de ces
# Composantes côté app ; elle n'est pas une ressource.
ressource_distribution_dpe <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes <- paste0("dpe_poids_", ETIQUETTES_DPE_V2)
  colonnes_requises(agregats, c(colonnes, "dpe_n"),
                            "distribution_dpe")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  sources <- sources_depuis_vintages(MANIFEST_DPE$id, vintages)
  deps <- deps_par_territoire(agregats, jeu_reference)
  jeux <- jeux_distincts(jeux_dpe_par_cible(deps, sources))
  blocs <- Map(function(cle, colonne) {
    st <- statut_dpe(lignes[[colonne]], lignes$dpe_n)
    bloc <- data.frame(cible = ordre,
                       type = jeu_reference$types_cibles,
                       stringsAsFactors = FALSE)
    bloc$classe_dpe <- cle
    bloc$numerateur <- st$numerateur
    bloc$denominateur <- st$denominateur
    bloc$statut <- st$statut
    bloc$jeu <- jeux$jeu
    bloc
  }, ETIQUETTES_DPE_V2, colonnes)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "distribution_dpe", "%", TRUE,
      list(list(name = "classe_dpe", keys = ETIQUETTES_DPE_V2)),
      jeu_reference, sources, jeux$source_sets,
      derivation_repool(niveaux_calcules_agregats(agregats, jeu_reference), "dpe_rows"))
  )
}
