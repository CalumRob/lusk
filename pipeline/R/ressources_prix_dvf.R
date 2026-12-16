# ressources_prix_dvf ------------------------------------------------------------
# La définition de ressource v2 du prix au m² DVF (issue #1424 S7 P2 : le bloc
# prix de l'ancien fichier ressources_habitat.R) : prix_m2, valeur seule non
# composable, sur l'agrégat `agregats_prix_dvf` (agregats_prix_dvf.R). Appelée
# par symbole depuis le graphe ; l'écriture du fichier est l'écrivain unique
# `ecrire_forme_commune()` (forme_commune.R), jamais réimplémentée ici.
#
# Contrat d'entrée (voir ressources_logement_stock.R pour le contrat commun) :
# agregats = sortie de construire_agregats_prix_dvf(), vintages = target
# vintages_table_prix_dvf au graphe.
#
# Les helpers génériques des builders vivent dans ressources_commun.R — une
# seule implémentation partagée, aucun wrapper ici, aucune copie locale.

# --- Statuts ------------------------------------------------------------------
# La règle de valeur est celle de l'écrivain (forme_commune.R) : mesuré
# exige des nombres finis (dénominateur > 0 en composable) ; tout autre
# statut exige des nombres absents. La fonction ci-dessous tranche
# measured/suppressed/not_available depuis les faits de l'intermédiaire —
# le seuil (10 ventes) est la règle statistique du producteur, inchangée depuis v1.

# Prix/m² (valeur seule) : n = 0 (ou cible absente) -> not_available ;
# 1 <= n < 10 -> suppressed ; n >= 10 avec une valeur -> measured.
statut_prix_dvf <- function(valeur, n) {
  valeur <- as.numeric(valeur)
  n <- as.numeric(n)
  mesure <- !is.na(valeur) & !is.na(n) & n >= 10
  supprime <- !is.na(n) & n > 0 & n < 10
  list(
    valeur = ifelse(mesure, valeur, NA_real_),
    statut = ifelse(mesure, "measured",
                    ifelse(supprime, "suppressed", "not_available"))
  )
}

# --- La ressource prix/m² -------------------------------------------------------

# prix_m2 : la médiane publiée comme valeur seule (non composable,
# ADR-0053). Dérivation auditée (#1407, glossaire corrigé en revue) : la
# médiane ne se compose pas depuis les médianes communales, et la source
# publie des transactions, pas des médianes par territoire —
# agreger_dvf_par_territoire recalcule la médiane des transactions DVF
# brutes à chaque territoire : repool ("dvf_transactions") à TOUS les
# niveaux, commune comprise. C'est le contre-exemple permanent d'ADR-0054 : tout défaut
# (« somme des communes ») serait faux ici. Les coordonnées sont les millésimes DVF de la fenêtre
# glissante (ANNEE_DVF) précédés de `pool`, la médiane poolée sur toute
# la fenêtre — la valeur de tête de la fiche, coordonnée à part entière
# (précédent : le `ensemble` d'AEDAR). Valeurs et comptes viennent de
# l'intermédiaire (`prix_m2_median`/`_n`, `prix_m2_<annee>_median`/`_n`) ;
# le compte ne sert qu'au Statut de Cellule, il n'est pas publié.
ressource_prix_m2 <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  annees <- as.character(ANNEE_DVF)
  cles <- c("pool", annees)
  colonnes_pool <- c("prix_m2_median", "prix_m2_n")
  colonnes_annees <- as.vector(outer(paste0("prix_m2_", annees, "_"),
                                     c("median", "n"), paste0))
  colonnes_requises(agregats, c(colonnes_pool, colonnes_annees),
                            "prix_m2")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  sources <- sources_depuis_vintages(MANIFEST_DVF$id, vintages)
  deps <- deps_par_territoire(agregats, jeu_reference)

  # Les ensembles de sources par (coordonnée, cible) : millésime de la
  # coordonnée × départements contributeurs de la cible (pool = union
  # sur toute la fenêtre), dédupliqués une fois sur les 6 × |jeu| cellules.
  ensembles_par_bloc <- function(annees_coord) {
    lapply(deps, function(dd) {
      ids <- paste0("dvf_", rep(annees_coord, each = length(dd)),
                    "_dep", rep(dd, length(annees_coord)))
      index_sources(ids, sources)
    })
  }
  ensembles <- lapply(cles, function(cle) {
    ensembles_par_bloc(if (cle == "pool") annees else cle)
  })
  jeux <- jeux_distincts(unlist(ensembles, recursive = FALSE))

  blocs <- Map(function(cle) {
    if (cle == "pool") {
      valeur <- lignes$prix_m2_median
      n <- lignes$prix_m2_n
    } else {
      valeur <- lignes[[paste0("prix_m2_", cle, "_median")]]
      n <- lignes[[paste0("prix_m2_", cle, "_n")]]
    }
    st <- statut_prix_dvf(valeur, n)
    bloc <- data.frame(cible = ordre,
                       type = jeu_reference$types_cibles,
                       stringsAsFactors = FALSE)
    bloc$annee <- cle
    bloc$valeur <- st$valeur
    bloc$statut <- st$statut
    bloc
  }, cles)
  cellules <- do.call(rbind, blocs)
  cellules$jeu <- jeux$jeu

  list(
    cellules = cellules,
    descripteur = descripteur_ressource(
      "prix_m2", "€/m²", FALSE,
      list(list(name = "annee", keys = cles)),
      jeu_reference, sources, jeux$source_sets,
      derivation_repool(niveaux_calcules_agregats(agregats, jeu_reference), "dvf_transactions"),
      combinaison = "moyenne_des_valeurs")
  )
}
