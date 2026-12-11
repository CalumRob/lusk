# ressources_habitat -----------------------------------------------------------
# Les définitions de ressources v2 du producteur Habitat (#1361 PR1,
# ADR-0053) : la couche 2 du modèle en deux couches (#1356 Q8 révisé).
# La couche 1 (sources -> intermédiaires territoriaux) reste dans les
# modules de sources et theme_habitat.R (`construire_territoires_habitat`
# = le futur target `agregats_habitat`, PR2) ; cette couche compose ces
# intermédiaires en Cellules de Forme commune — ni recalcul, ni seconde
# copie d'un fait : chaque builder tranche l'intermédiaire déjà calculé.
# Une définition par ressource, nommée par son resource_id, appelée par
# symbole depuis le graphe (PR2) ; l'écriture du fichier est l'écrivain
# unique `ecrire_forme_commune()` (forme_commune.R), jamais réimplémentée
# ici. Le producteur ne calcule aucune comparaison : ni rang, ni part
# publiée — les Composantes (ou la valeur) et le Statut de Cellule seuls.
#
# Contrat d'entrée, uniforme pour les sept builders :
#   agregats      : sortie de construire_territoires_habitat() (une ligne
#                   par territoire du squelette habitat, colonnes du
#                   thème) — réindexée ici sur l'ordre du jeu, jamais
#                   supposée dans cet ordre.
#   jeu_reference : list(ordre_cibles, reference_version) — lu dans le
#                   fichier de référence publié par
#                   lire_reference_v2_jeu() (PR1) ; c'est lui, et lui
#                   seul, qui fixe l'alignement.
#   vintages      : la table des vintages du thème (target
#                   vintages_table_habitat au graphe) — la provenance du
#                   descripteur s'y projette, jamais depuis le JSON
#                   d'app (app/src/payload/theme-metadata, présentation).
# Sortie : list(cellules, descripteur) — `cellules` est la table LONGUE
# de l'écrivain (cible, axes, numerateur+denominateur ou valeur, statut,
# jeu), dense sur tout le jeu : une cible absente des agregats porte des
# Cellules not_available sans nombres, jamais supprimée ni fabriquée à 0.

# Les sept ressources du thème, dans l'ordre de l'inventaire (#1361
# note §1) — le registre que le graphe (PR2) boucle pour générer les
# cibles finales forme_<resource_id>.
RESSOURCES_HABITAT <- c("mix_logements", "statut", "age_du_bati", "type",
                        "part_passoires", "distribution_dpe", "prix_m2")

# Les étiquettes DPE dans l'ordre de la complétion de
# agreger_dpe_par_territoire (theme_habitat.R) — l'axe `classe_dpe` de
# distribution_dpe suit exactement ce vecteur.
ETIQUETTES_DPE_V2 <- c("A", "B", "C", "D", "E", "F", "G")

# Les helpers génériques des builders (jeu de référence, réindexation
# dense, colonnes requises, projection des vintages) vivent dans
# ressources_commun.R (#1359 PR1, Q8) : une seule implémentation,
# partagée avec la Démographie — aucun wrapper ici.

# deps_par_territoire(agregats, jeu_reference) : les départements
# contributeurs de chaque cible, dérivés des lignes COMMUNES des
# agregats (leur département et leur EPCI réels) — jamais de la
# pluralité départementale du squelette, qui est une règle de nommage
# (compute.R), pas une provenance. Commune -> son département ; EPCI ->
# les départements distincts de ses communes membres ; département ->
# lui-même ; région et zonages non calculés (cible absente des agregats,
# qui n'a aucun fait à provenance près) -> tous les départements
# présents dans les agregats. L'identité est le couple (type, code)
# (#1399) : les clés d'appariement passent par cle_territoire().
# Résultat : liste nommée par couple (ordre du jeu) de vecteurs triés.
deps_par_territoire <- function(agregats, jeu_reference) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  communes <- agregats[!is.na(agregats$type) & agregats$type == "commune", ,
                       drop = FALSE]
  dep_commune <- stats::setNames(
    as.character(communes$departement),
    cle_territoire(rep("commune", nrow(communes)),
                   as.character(communes$code)))
  # split() écarte les communes sans EPCI (epci NA) : elles n'appartiennent
  # à aucun EPCI et ne créent aucun jeu fantôme.
  deps_epci_bruts <- lapply(
    split(as.character(communes$departement), as.character(communes$epci)),
    function(dd) sort(unique(dd)))
  deps_epci <- stats::setNames(
    deps_epci_bruts,
    cle_territoire(rep("epci", length(deps_epci_bruts)),
                   names(deps_epci_bruts)))
  tous_deps <- sort(unique(as.character(communes$departement)))
  cles_jeu <- cle_territoire(jeu_reference$types_cibles,
                             jeu_reference$ordre_cibles)
  res <- lapply(seq_along(cles_jeu), function(i) {
    cible <- jeu_reference$ordre_cibles[[i]]
    type_cible <- jeu_reference$types_cibles[[i]]
    if (type_cible == "commune" && cles_jeu[[i]] %in% names(dep_commune)) {
      return(unname(dep_commune[cles_jeu[[i]]]))
    }
    if (identical(type_cible, "departement")) return(cible)
    cle_cible <- cles_jeu[[i]]
    if (type_cible == "epci" && cle_cible %in% names(deps_epci)) {
      return(deps_epci[[cle_cible]])
    }
    tous_deps
  })
  names(res) <- cles_jeu
  res
}

# jeux_distincts(ensembles) : déduplique une liste d'ensembles d'index
# de sources (vecteurs triés) dans l'ordre de première apparition et
# rend l'index de jeu de chaque élément — le `source_sets` du descripteur
# et la colonne `jeu` du long, sans tableau par cellule.
jeux_distincts_habitat <- function(ensembles) {
  clefs <- vapply(ensembles, function(s) paste(as.integer(s), collapse = ","),
                  "")
  clefs_uniques <- unique(clefs)
  list(
    source_sets = ensembles[match(clefs_uniques, clefs)],
    jeu = match(clefs, clefs_uniques)
  )
}

# Les jeux DPE d'un territoire : un index par département contributeur,
# dans le dictionnaire des quatre pulls (MANIFEST_HABITAT_DPE).
jeux_dpe_par_cible <- function(deps, sources) {
  lapply(deps, function(dd) {
    index_sources_habitat(paste0("dpe_", dd), sources)
  })
}

# Les index des versions demandées dans le dictionnaire des sources,
# triés — refus bruyant nommant les versions absentes : un match() NA
# ne doit jamais disparaître dans un tri (provenance perdue en silence).
index_sources_habitat <- function(ids_attendus, sources) {
  idx <- match(ids_attendus, sources$source_id)
  if (anyNA(idx)) {
    fail_ressource_v2("version(s) de source absente(s) du dictionnaire : ",
                           paste(ids_attendus[is.na(idx)],
                                 collapse = ", "))
  }
  sort(idx)
}

# --- Statuts ------------------------------------------------------------------
# La règle de valeur est celle de l'écrivain (forme_commune.R) : mesuré
# exige des nombres finis (dénominateur > 0 en composable) ; tout autre
# statut exige des nombres absents. Les parts de stock sans seuil passent
# par le mapping partagé statut_part (ressources_commun.R) ; les deux
# fonctions ci-dessous ne font que trancher
# measured/suppressed/not_available depuis les faits de l'intermédiaire —
# les seuils (30 DPE, 10 ventes) sont les règles statistiques du
# producteur habitat, inchangées depuis v1.

# DPE : n = 0 -> not_available ; 0 < n < 30 -> suppressed (le
# dénominateur n'est pas publié sous suppression — règle stricte
# #1356 Q2) ; n >= 30 avec les deux Composantes -> measured. Un
# dénominateur >= 30 sans numérateur (agregats incohérents) retombe en
# not_available plutôt qu'en mesuré sans nombre.
statut_dpe_habitat <- function(numerateur, denominateur) {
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

# Prix/m² (valeur seule) : n = 0 (ou cible absente) -> not_available ;
# 1 <= n < 10 -> suppressed ; n >= 10 avec une valeur -> measured.
statut_prix_habitat <- function(valeur, n) {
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

# --- Assemblage du long ---------------------------------------------------------

# Le long d'une ressource composable à un axe, une ligne par
# (clé, cible) dans l'ordre déclaré des clés puis l'ordre du jeu.
# `denominateur` est aligné sur les lignes des agregats (calculé par la
# définition de la ressource depuis ses colonnes — connu, univers…),
# réindexé ici sur le jeu comme les numérateurs.
cellules_parts_habitat <- function(agregats, jeu_reference, axe, cles,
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
# niveau dans agreger_territoires_habitat (theme_habitat.R) — commune =
# ligne source du RP, EPCI/département/région = somme des communes
# membres : derivation_somme_communes(), le helper partagé.

# Les clés d'une famille de colonnes de COLONNES_HABITAT_RP, dans
# l'ordre déclaré là-bas (le préfixe retiré) — la source unique des
# clés et des colonnes numérateurs des parts de stock.
cles_stock_habitat <- function(prefixe) {
  colonnes <- COLONNES_HABITAT_RP[startsWith(COLONNES_HABITAT_RP, prefixe) &
                                    nchar(COLONNES_HABITAT_RP) > nchar(prefixe)]
  substring(colonnes, nchar(prefixe) + 1L)
}

# --- Les ressources de stock RP -------------------------------------------------

# mix_logements : parts des trois catégories sur le total des logements
# (numérateur = la catégorie, dénominateur = `logements`).
ressource_mix_logements <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- cles_stock_habitat("logements_")
  colonnes <- paste0("logements_", cles)
  colonnes_requises(agregats, c(colonnes, "logements"),
                            "mix_logements")
  list(
    cellules = cellules_parts_habitat(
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
  cles <- cles_stock_habitat("statut_")
  colonnes <- paste0("statut_", cles)
  colonnes_requises(agregats, c(colonnes, "logements_principales"),
                            "statut")
  list(
    cellules = cellules_parts_habitat(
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
  cles <- cles_stock_habitat("bati_")
  colonnes <- paste0("bati_", cles)
  colonnes_requises(agregats, colonnes, "age_du_bati")
  connu <- rowSums(agregats[, colonnes, drop = FALSE])
  list(
    cellules = cellules_parts_habitat(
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
  cles <- cles_stock_habitat("type_")
  colonnes <- paste0("type_", cles)
  colonnes_requises(agregats, colonnes, "type")
  univers <- rowSums(agregats[, colonnes, drop = FALSE])
  list(
    cellules = cellules_parts_habitat(
      agregats, jeu_reference, "categorie", cles, colonnes,
      denominateur = as.numeric(univers)),
    descripteur = descripteur_ressource(
      "type", "%", TRUE,
      list(list(name = "categorie", keys = cles)), jeu_reference,
      sources_depuis_vintages("logements", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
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
  st <- statut_dpe_habitat(lignes$dpe_fg_n, lignes$dpe_n)
  sources <- sources_depuis_vintages(MANIFEST_HABITAT_DPE$id, vintages)
  deps <- deps_par_territoire(agregats, jeu_reference)
  jeux <- jeux_distincts_habitat(jeux_dpe_par_cible(deps, sources))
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
  sources <- sources_depuis_vintages(MANIFEST_HABITAT_DPE$id, vintages)
  deps <- deps_par_territoire(agregats, jeu_reference)
  jeux <- jeux_distincts_habitat(jeux_dpe_par_cible(deps, sources))
  blocs <- Map(function(cle, colonne) {
    st <- statut_dpe_habitat(lignes[[colonne]], lignes$dpe_n)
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
  sources <- sources_depuis_vintages(MANIFEST_HABITAT_DVF$id, vintages)
  deps <- deps_par_territoire(agregats, jeu_reference)

  # Les ensembles de sources par (coordonnée, cible) : millésime de la
  # coordonnée × départements contributeurs de la cible (pool = union
  # sur toute la fenêtre), dédupliqués une fois sur les 6 × |jeu| cellules.
  ensembles_par_bloc <- function(annees_coord) {
    lapply(deps, function(dd) {
      ids <- paste0("dvf_", rep(annees_coord, each = length(dd)),
                    "_dep", rep(dd, length(annees_coord)))
      index_sources_habitat(ids, sources)
    })
  }
  ensembles <- lapply(cles, function(cle) {
    ensembles_par_bloc(if (cle == "pool") annees else cle)
  })
  jeux <- jeux_distincts_habitat(unlist(ensembles, recursive = FALSE))

  blocs <- Map(function(cle) {
    if (cle == "pool") {
      valeur <- lignes$prix_m2_median
      n <- lignes$prix_m2_n
    } else {
      valeur <- lignes[[paste0("prix_m2_", cle, "_median")]]
      n <- lignes[[paste0("prix_m2_", cle, "_n")]]
    }
    st <- statut_prix_habitat(valeur, n)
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
      derivation_repool(niveaux_calcules_agregats(agregats, jeu_reference), "dvf_transactions"))
  )
}
