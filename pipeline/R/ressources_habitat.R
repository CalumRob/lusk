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

fail_ressource_habitat <- function(...) {
  stop("Ressources habitat v2 : ", ..., call. = FALSE)
}

# Le jeu de référence attendu des builders : l'ordre des cibles (vecteur
# de chaînes non vides) et la version (une chaîne) lus dans le fichier
# de référence. Tout le reste (memberships) ne transite pas par ici.
valider_jeu_reference_habitat <- function(jeu_reference) {
  ordre <- jeu_reference$ordre_cibles
  version <- jeu_reference$reference_version
  if (!is.character(ordre) || length(ordre) < 1L || anyNA(ordre) ||
      any(!nzchar(ordre)) || anyDuplicated(ordre)) {
    fail_ressource_habitat(
      "jeu_reference$ordre_cibles : vecteur de cibles uniques non vides attendu")
  }
  if (!is.character(version) || length(version) != 1L || is.na(version) ||
      !nzchar(version)) {
    fail_ressource_habitat(
      "jeu_reference$reference_version : une seule chaîne non vide attendue")
  }
  list(ordre_cibles = ordre, reference_version = version)
}

# Les lignes des agregats réindexées sur l'ordre du jeu : une cible du
# jeu absente des agregats reçoit une ligne entièrement NA — c'est le
# remplissage dense (not_available), jamais une ligne inventée. En
# revanche, un code DUPLIQUÉ dans les agregats ou HORS du jeu est un
# refus bruyant nommant le code : match() prendrait la première ligne
# et jetterait les autres en silence — un fait ne se devine pas.
lignes_par_cibles_habitat <- function(agregats, ordre_cibles) {
  codes <- as.character(agregats$code)
  if (anyNA(codes)) {
    fail_ressource_habitat("code(s) NA dans les agregats : ",
                           sum(is.na(codes)), " ligne(s) sans code")
  }
  doublons <- unique(codes[duplicated(codes)])
  if (length(doublons)) {
    fail_ressource_habitat("code(s) en double dans les agregats : ",
                           paste(doublons, collapse = ", "))
  }
  hors_jeu <- setdiff(unique(codes), ordre_cibles)
  if (length(hors_jeu)) {
    fail_ressource_habitat("code(s) hors de l'ordre des cibles dans les agregats : ",
                           paste(hors_jeu, collapse = ", "))
  }
  agregats[match(ordre_cibles, codes), , drop = FALSE]
}

colonnes_requises_habitat <- function(agregats, colonnes, resource_id) {
  manquantes <- setdiff(colonnes, names(agregats))
  if (length(manquantes)) {
    fail_ressource_habitat("« ", resource_id, " » : colonne(s) absente(s) des agregats : ",
                           paste(manquantes, collapse = ", "))
  }
  invisible(TRUE)
}

# --- Provenance ---------------------------------------------------------------
# sources_depuis_vintages(ids, vintages) : la projection unique de la
# table des vintages du thème vers le tableau `sources` du descripteur
# (id -> source_id, version -> vintage_id, date_reference ->
# observation_date, date_publication -> publication_date, licence ->
# license ; attribution jamais déclarée par les manifestes = NA).
# Une source absente de la table ou sans vintage est un refus bruyant :
# la provenance ne se devine pas. Les DPE (base roulante) y portent leur
# vintage attesté du pull (YYYY-MM) et une observation absente — c'est
# la table des vintages qui le dit, pas ce fichier.
sources_depuis_vintages <- function(ids, vintages) {
  ids <- as.character(ids)
  if (anyDuplicated(ids)) {
    fail_ressource_habitat("sources_depuis_vintages : id(s) en double : ",
                           paste(unique(ids[duplicated(ids)]),
                                 collapse = ", "))
  }
  # Exactement une ligne par id dans la table (parité avec
  # entree_source_manifest, reference_v2.R) : un doublon rendrait la
  # projection ambiguë — refus, jamais la première ligne au hasard.
  ids_table <- as.character(vintages$id)
  doublons_table <- unique(ids_table[duplicated(ids_table)])
  if (length(doublons_table)) {
    fail_ressource_habitat("id(s) en double dans la table des vintages : ",
                           paste(doublons_table, collapse = ", "))
  }
  i <- match(ids, ids_table)
  if (anyNA(i)) {
    fail_ressource_habitat("source(s) absente(s) de la table des vintages : ",
                           paste(ids[is.na(i)], collapse = ", "))
  }
  lignes <- vintages[i, , drop = FALSE]
  vintage <- as.character(lignes$version)
  if (anyNA(vintage) || any(!nzchar(vintage))) {
    fail_ressource_habitat("vintage vide pour la(les) source(s) : ",
                           paste(ids[is.na(vintage) | !nzchar(vintage)],
                                 collapse = ", "))
  }
  data.frame(
    source_id = ids,
    vintage_id = vintage,
    observation_date = as.character(lignes$date_reference),
    publication_date = as.character(lignes$date_publication),
    license = as.character(lignes$licence),
    attribution = NA_character_,
    stringsAsFactors = FALSE
  )
}

# deps_par_territoire(agregats, ordre_cibles) : les départements
# contributeurs de chaque cible, dérivés des lignes COMMUNES des
# agregats (leur département et leur EPCI réels) — jamais de la
# pluralité départementale du squelette, qui est une règle de nommage
# (compute.R), pas une provenance. Commune -> son département ; EPCI ->
# les départements distincts de ses communes membres ; département ->
# lui-même ; région (et cible absente des agregats, qui n'a aucun fait
# à provenance près) -> tous les départements présents dans les
# agregats. Résultat : liste nommée (ordre du jeu) de vecteurs triés.
deps_par_territoire <- function(agregats, ordre_cibles) {
  communes <- agregats[!is.na(agregats$type) & agregats$type == "commune", ,
                       drop = FALSE]
  dep_commune <- stats::setNames(as.character(communes$departement),
                                 as.character(communes$code))
  # split() écarte les communes sans EPCI (epci NA) : elles n'appartiennent
  # à aucun EPCI et ne créent aucun jeu fantôme.
  deps_epci <- lapply(
    split(as.character(communes$departement), as.character(communes$epci)),
    function(dd) sort(unique(dd)))
  tous_deps <- sort(unique(as.character(communes$departement)))
  type_par_cible <- stats::setNames(as.character(agregats$type),
                                    as.character(agregats$code))
  res <- lapply(ordre_cibles, function(cible) {
    if (cible %in% names(dep_commune)) return(unname(dep_commune[cible]))
    type_cible <- if (cible %in% names(type_par_cible)) {
      unname(type_par_cible[cible])
    } else {
      NA_character_
    }
    if (identical(type_cible, "departement")) return(cible)
    if (cible %in% names(deps_epci)) return(deps_epci[[cible]])
    tous_deps
  })
  names(res) <- ordre_cibles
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
    fail_ressource_habitat("version(s) de source absente(s) du dictionnaire : ",
                           paste(ids_attendus[is.na(idx)],
                                 collapse = ", "))
  }
  sort(idx)
}

# --- Statuts ------------------------------------------------------------------
# La règle de valeur est celle de l'écrivain (forme_commune.R) : mesuré
# exige des nombres finis (dénominateur > 0 en composable) ; tout autre
# statut exige des nombres absents. Ces trois fonctions ne font que
# trancher measured/suppressed/not_available depuis les faits de
# l'intermédiaire — les seuils (30 DPE, 10 ventes) sont les règles
# statistiques du producteur habitat, inchangées depuis v1.

# Parts de stock (RP) : mesuré ssi numérateur et dénominateur sont là et
# le dénominateur est > 0 ; sinon not_available sans nombres.
statut_part_stock_habitat <- function(numerateur, denominateur) {
  numerateur <- as.numeric(numerateur)
  denominateur <- as.numeric(denominateur)
  mesure <- !is.na(numerateur) & !is.na(denominateur) & denominateur > 0
  list(
    numerateur = ifelse(mesure, numerateur, NA_real_),
    denominateur = ifelse(mesure, denominateur, NA_real_),
    statut = ifelse(mesure, "measured", "not_available")
  )
}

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
cellules_parts_habitat <- function(agregats, ordre_cibles, axe, cles,
                                   colonnes_numerateur, denominateur) {
  lignes <- lignes_par_cibles_habitat(agregats, ordre_cibles)
  den <- as.numeric(denominateur)[match(ordre_cibles, agregats$code)]
  blocs <- Map(function(cle, colonne) {
    st <- statut_part_stock_habitat(lignes[[colonne]], den)
    bloc <- data.frame(cible = ordre_cibles, stringsAsFactors = FALSE)
    bloc[[axe]] <- cle
    bloc$numerateur <- st$numerateur
    bloc$denominateur <- st$denominateur
    bloc$statut <- st$statut
    bloc$jeu <- 1L
    bloc
  }, cles, colonnes_numerateur)
  do.call(rbind, blocs)
}

# Le descripteur des quatre ressources de stock RP : un jeu unique
# {logements} pour toutes les cellules (une seule version de source).
descripteur_stock_habitat <- function(resource_id, axe, cles, jeu_reference,
                                      vintages) {
  list(
    resource_id = resource_id,
    unit = "%",
    composable = TRUE,
    axes = list(list(name = axe, keys = cles)),
    valid_combinations = NULL,
    target_set = "tous_territoires",
    reference_version = jeu_reference$reference_version,
    sources = sources_depuis_vintages("logements", vintages),
    source_sets = list(1L)
  )
}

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
  jeu_reference <- valider_jeu_reference_habitat(jeu_reference)
  cles <- cles_stock_habitat("logements_")
  colonnes <- paste0("logements_", cles)
  colonnes_requises_habitat(agregats, c(colonnes, "logements"),
                            "mix_logements")
  list(
    cellules = cellules_parts_habitat(
      agregats, jeu_reference$ordre_cibles, "categorie", cles, colonnes,
      denominateur = as.numeric(agregats$logements)),
    descripteur = descripteur_stock_habitat(
      "mix_logements", "categorie", cles, jeu_reference, vintages)
  )
}

# statut : parts des quatre statuts sur les résidences principales
# (numérateur = le statut, dénominateur = `logements_principales`).
ressource_statut <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference_habitat(jeu_reference)
  cles <- cles_stock_habitat("statut_")
  colonnes <- paste0("statut_", cles)
  colonnes_requises_habitat(agregats, c(colonnes, "logements_principales"),
                            "statut")
  list(
    cellules = cellules_parts_habitat(
      agregats, jeu_reference$ordre_cibles, "categorie", cles, colonnes,
      denominateur = as.numeric(agregats$logements_principales)),
    descripteur = descripteur_stock_habitat(
      "statut", "categorie", cles, jeu_reference, vintages)
  )
}

# age_du_bati : parts des six tranches sur le stock dont la période est
# CONNUE (la somme des six tranches — le résidu « période inconnue » du
# RP, ~2,3 %, est un fait de la donnée, jamais une part sur un total qui
# ne ferme pas ; theme_habitat.R, indicator_age_du_bati).
ressource_age_du_bati <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference_habitat(jeu_reference)
  cles <- cles_stock_habitat("bati_")
  colonnes <- paste0("bati_", cles)
  colonnes_requises_habitat(agregats, colonnes, "age_du_bati")
  connu <- rowSums(agregats[, colonnes, drop = FALSE])
  list(
    cellules = cellules_parts_habitat(
      agregats, jeu_reference$ordre_cibles, "tranche", cles, colonnes,
      denominateur = as.numeric(connu)),
    descripteur = descripteur_stock_habitat(
      "age_du_bati", "tranche", cles, jeu_reference, vintages)
  )
}

# type : parts maison/appartement sur leur univers (la famille
# « autres logements » 3T6 est écartée du dénominateur, comme les
# dépendances côté DVF ; theme_habitat.R, indicator_type).
ressource_type <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference_habitat(jeu_reference)
  cles <- cles_stock_habitat("type_")
  colonnes <- paste0("type_", cles)
  colonnes_requises_habitat(agregats, colonnes, "type")
  univers <- rowSums(agregats[, colonnes, drop = FALSE])
  list(
    cellules = cellules_parts_habitat(
      agregats, jeu_reference$ordre_cibles, "categorie", cles, colonnes,
      denominateur = as.numeric(univers)),
    descripteur = descripteur_stock_habitat(
      "type", "categorie", cles, jeu_reference, vintages)
  )
}

# --- Les ressources DPE ---------------------------------------------------------

# Le descripteur commun des deux ressources DPE hors axes/ids : les
# quatre versions de pulls départementaux et les jeux par cible
# (`sources` déjà projetées par le builder pour calculer ses jeux).
descripteur_dpe_habitat <- function(resource_id, axes, jeu_reference,
                                    sources, jeux) {
  list(
    resource_id = resource_id,
    unit = "%",
    composable = TRUE,
    axes = axes,
    valid_combinations = NULL,
    target_set = "tous_territoires",
    reference_version = jeu_reference$reference_version,
    sources = sources,
    source_sets = jeux$source_sets
  )
}

# part_passoires : numérateur `dpe_fg_n` (poids F+G), dénominateur
# `dpe_n` (tous les poids) — les paires brutes de l'intermédiaire, la
# part elle-même n'est jamais publiée (ratio des Composantes, côté app).
ressource_part_passoires <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference_habitat(jeu_reference)
  colonnes_requises_habitat(agregats, c("dpe_fg_n", "dpe_n"),
                            "part_passoires")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles_habitat(agregats, ordre)
  st <- statut_dpe_habitat(lignes$dpe_fg_n, lignes$dpe_n)
  sources <- sources_depuis_vintages(MANIFEST_HABITAT_DPE$id, vintages)
  deps <- deps_par_territoire(agregats, ordre)
  jeux <- jeux_distincts_habitat(jeux_dpe_par_cible(deps, sources))
  cellules <- data.frame(
    cible = ordre,
    numerateur = st$numerateur,
    denominateur = st$denominateur,
    statut = st$statut,
    jeu = jeux$jeu,
    stringsAsFactors = FALSE
  )
  list(
    cellules = cellules,
    descripteur = descripteur_dpe_habitat("part_passoires", list(),
                                          jeu_reference, sources, jeux)
  )
}

# distribution_dpe : un numérateur par niveau A–G (`dpe_poids_<niveau>`,
# les poids bruts de l'intermédiaire — aucun emprunt, aucune part
# reconvertie en compte), le dénominateur total `dpe_n` répété sur les
# sept niveaux. La part A+B+C de l'ancienne Histoire se dérive de ces
# Composantes côté app ; elle n'est pas une ressource.
ressource_distribution_dpe <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference_habitat(jeu_reference)
  colonnes <- paste0("dpe_poids_", ETIQUETTES_DPE_V2)
  colonnes_requises_habitat(agregats, c(colonnes, "dpe_n"),
                            "distribution_dpe")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles_habitat(agregats, ordre)
  sources <- sources_depuis_vintages(MANIFEST_HABITAT_DPE$id, vintages)
  deps <- deps_par_territoire(agregats, ordre)
  jeux <- jeux_distincts_habitat(jeux_dpe_par_cible(deps, sources))
  blocs <- Map(function(cle, colonne) {
    st <- statut_dpe_habitat(lignes[[colonne]], lignes$dpe_n)
    bloc <- data.frame(cible = ordre, stringsAsFactors = FALSE)
    bloc$classe_dpe <- cle
    bloc$numerateur <- st$numerateur
    bloc$denominateur <- st$denominateur
    bloc$statut <- st$statut
    bloc$jeu <- jeux$jeu
    bloc
  }, ETIQUETTES_DPE_V2, colonnes)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_dpe_habitat(
      "distribution_dpe",
      list(list(name = "classe_dpe", keys = ETIQUETTES_DPE_V2)),
      jeu_reference, sources, jeux)
  )
}

# --- La ressource prix/m² -------------------------------------------------------

# prix_m2 : la médiane publiée comme valeur seule (non composable,
# ADR-0053). Les coordonnées sont les millésimes DVF de la fenêtre
# glissante (ANNEE_DVF) précédés de `pool`, la médiane poolée sur toute
# la fenêtre — la valeur de tête de la fiche, coordonnée à part entière
# (précédent : le `ensemble` d'AEDAR). Valeurs et comptes viennent de
# l'intermédiaire (`prix_m2_median`/`_n`, `prix_m2_<annee>_median`/`_n`) ;
# le compte ne sert qu'au Statut de Cellule, il n'est pas publié.
ressource_prix_m2 <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference_habitat(jeu_reference)
  annees <- as.character(ANNEE_DVF)
  cles <- c("pool", annees)
  colonnes_pool <- c("prix_m2_median", "prix_m2_n")
  colonnes_annees <- as.vector(outer(paste0("prix_m2_", annees, "_"),
                                     c("median", "n"), paste0))
  colonnes_requises_habitat(agregats, c(colonnes_pool, colonnes_annees),
                            "prix_m2")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles_habitat(agregats, ordre)
  sources <- sources_depuis_vintages(MANIFEST_HABITAT_DVF$id, vintages)
  deps <- deps_par_territoire(agregats, ordre)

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
    bloc <- data.frame(cible = ordre, stringsAsFactors = FALSE)
    bloc$annee <- cle
    bloc$valeur <- st$valeur
    bloc$statut <- st$statut
    bloc
  }, cles)
  cellules <- do.call(rbind, blocs)
  cellules$jeu <- jeux$jeu

  list(
    cellules = cellules,
    descripteur = list(
      resource_id = "prix_m2",
      unit = "€/m²",
      composable = FALSE,
      axes = list(list(name = "annee", keys = cles)),
      valid_combinations = NULL,
      target_set = "tous_territoires",
      reference_version = jeu_reference$reference_version,
      sources = sources,
      source_sets = jeux$source_sets
    )
  )
}
