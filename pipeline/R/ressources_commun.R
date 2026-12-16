# ressources_commun ------------------------------------------------------------
# Les helpers génériques des définitions de ressources v2 (ADR-0053), partagés
# entre les producteurs : nés dans ressources_habitat.R (#1361 PR1), déménagés
# ici lors de la migration Démographie (#1359 PR1, Q8), puis unifiés (statut
# de part, assembleur de descripteur — revue #1401 S1/S2) — une seule
# implémentation du jeu de référence, de la réindexation dense, de la
# projection des vintages, du mapping de statut sans seuil et de
# l'assemblage du descripteur, jamais deux copies par thème. Les helpers
# propres à un thème (statuts de suppression habitat…) restent dans le
# fichier du thème. Depuis #1362 PR1, les départements contributeurs
# par territoire (deps_par_territoire, nés habitat), la déduplication
# des jeux de sources (jeux_distincts) et la résolution des index de
# sources (index_sources) sont eux aussi partagés — une seule
# implémentation, habitat et Milieux les consomment tels quels.
#
# Contrat commun des builders (voir ressources_logement_stock.R) :
#   agregats      : intermédiaire territorial du thème — réindexé ici sur
#                   l'ordre du jeu, jamais supposé dans cet ordre.
#   jeu_reference : list(ordre_cibles, reference_version) lu dans le fichier
#                   de référence (lire_reference_v2_jeu) — lui seul fixe
#                   l'alignement.
#   vintages      : la table des vintages du thème — la provenance du
#                   descripteur s'y projette, jamais depuis le JSON d'app.

fail_ressource_v2 <- function(...) {
  stop("Ressources v2 : ", ..., call. = FALSE)
}

# Le jeu de référence attendu des builders : l'ordre des cibles (vecteur
# de chaînes non vides) et la version (une chaîne) lus dans le fichier
# de référence. Tout le reste (memberships) ne transite pas par ici.
valider_jeu_reference <- function(jeu_reference) {
  ordre <- jeu_reference$ordre_cibles
  version <- jeu_reference$reference_version
  if (!is.character(ordre) || length(ordre) < 1L || anyNA(ordre) ||
      any(!nzchar(ordre))) {
    fail_ressource_v2(
      "jeu_reference$ordre_cibles : vecteur de cibles non vides attendu")
  }
  if (!is.character(version) || length(version) != 1L || is.na(version) ||
      !nzchar(version)) {
    fail_ressource_v2(
      "jeu_reference$reference_version : une seule chaîne non vide attendue")
  }
  # Les types des cibles (#1407) : REQUIS — un par cible, alignés sur
  # l'ordre, dans le vocabulaire des types de la référence. Ils servent
  # aux helpers de dérivation (les niveaux réellement remplis) et au
  # contrôle de complétude à l'écriture ; un jeu sans types est un refus
  # bruyant, jamais un niveau deviné.
  types <- jeu_reference$types_cibles
  if (is.null(types) || !is.character(types) || length(types) != length(ordre) ||
      anyNA(types) || any(!(types %in% REFERENCE_V2_TYPES))) {
    fail_ressource_v2(
      "jeu_reference$types_cibles : un type par cible, aligné sur l'ordre, ",
      "requis")
  }
  # Identité = (type, cible) (#1399) : le couple doit être unique — le
  # code nu seul peut se répéter entre types (commune 22001 / bv 22001).
  cles <- cle_territoire(types, ordre)
  if (anyDuplicated(cles)) {
    fail_ressource_v2(
      "jeu_reference : couple(s) (type, cible) en doublon : ",
      paste(gsub("\r", ":", unique(cles[duplicated(cles)]), fixed = TRUE),
            collapse = ", "))
  }
  list(ordre_cibles = ordre, types_cibles = unname(types),
       reference_version = version)
}

# Les lignes des agregats réindexées sur l'ordre du jeu : une cible du
# jeu absente des agregats reçoit une ligne entièrement NA — c'est le
# remplissage dense (not_available), jamais une ligne inventée. En
# revanche, un COUPLE (type, code) DUPLIQUÉ dans les agregats ou HORS du
# jeu est un refus bruyant nommant le couple (#1399 : l'identité est le
# couple, le code nu peut se répéter entre types) : match() prendrait la
# première ligne et jetterait les autres en silence — un fait ne se
# devine pas. Les agregats DOIVENT porter `type` : sans lui, un code nu
# ne désigne rien (#1399) — refus, jamais un repli.
lignes_par_cibles <- function(agregats, jeu_reference) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  if (!all(c("code", "type") %in% names(agregats))) {
    fail_ressource_v2("agregats sans colonne « type » : l'identité est le ",
                      "couple (type, code), le code nu ne désigne rien ",
                      "(colonnes présentes : ",
                      paste(names(agregats), collapse = ", "), ")")
  }
  codes <- as.character(agregats$code)
  types_agregats <- as.character(agregats$type)
  if (anyNA(codes) || anyNA(types_agregats)) {
    fail_ressource_v2("code(s)/type(s) NA dans les agregats : ",
                      sum(is.na(codes) | is.na(types_agregats)),
                      " ligne(s) sans identité complète")
  }
  cles_agregats <- cle_territoire(types_agregats, codes)
  doublons <- unique(cles_agregats[duplicated(cles_agregats)])
  if (length(doublons)) {
    fail_ressource_v2("couple(s) (type, code) en double dans les agregats : ",
                      paste(gsub("\r", ":", doublons, fixed = TRUE),
                            collapse = ", "))
  }
  cles_jeu <- cle_territoire(jeu_reference$types_cibles,
                             jeu_reference$ordre_cibles)
  hors_jeu <- setdiff(unique(cles_agregats), cles_jeu)
  if (length(hors_jeu)) {
    fail_ressource_v2("couple(s) (type, code) hors du jeu dans les agregats : ",
                      paste(gsub("\r", ":", hors_jeu, fixed = TRUE),
                            collapse = ", "))
  }
  agregats[match(cles_jeu, cles_agregats), , drop = FALSE]
}

colonnes_requises <- function(agregats, colonnes, resource_id) {
  manquantes <- setdiff(colonnes, names(agregats))
  if (length(manquantes)) {
    fail_ressource_v2("« ", resource_id, " » : colonne(s) absente(s) des agregats : ",
                      paste(manquantes, collapse = ", "))
  }
  invisible(TRUE)
}

# --- Provenance ---------------------------------------------------------------
# sources_depuis_vintages(ids, vintages) : la projection unique de la
# table des vintages du thème vers le tableau `sources` du descripteur
# (id -> source_id, version -> vintage_id, date_reference ->
# observation_date, date_publication -> publication_date, licence -> license,
# puis attribution et URL publique approuvées lues dans LA table
# `sources_attributions()` — une seule implémentation). Une source absente de
# la table ou sans vintage est un refus bruyant : la provenance ne se devine
# pas. Les DPE (base roulante) y portent leur
# vintage attesté du pull (YYYY-MM) et une observation absente — c'est
# la table des vintages qui le dit, pas ce fichier.
sources_depuis_vintages <- function(ids, vintages) {
  ids <- as.character(ids)
  if (anyDuplicated(ids)) {
    fail_ressource_v2("sources_depuis_vintages : id(s) en double : ",
                      paste(unique(ids[duplicated(ids)]),
                            collapse = ", "))
  }
  # Exactement une ligne par id dans la table (parité avec
  # entree_source_manifest, reference_v2.R) : un doublon rendrait la
  # projection ambiguë — refus, jamais la première ligne au hasard.
  ids_table <- as.character(vintages$id)
  doublons_table <- unique(ids_table[duplicated(ids_table)])
  if (length(doublons_table)) {
    fail_ressource_v2("id(s) en double dans la table des vintages : ",
                      paste(doublons_table, collapse = ", "))
  }
  i <- match(ids, ids_table)
  if (anyNA(i)) {
    fail_ressource_v2("source(s) absente(s) de la table des vintages : ",
                      paste(ids[is.na(i)], collapse = ", "))
  }
  lignes <- vintages[i, , drop = FALSE]
  vintage <- as.character(lignes$version)
  if (anyNA(vintage) || any(!nzchar(vintage))) {
    fail_ressource_v2("vintage vide pour la(les) source(s) : ",
                      paste(ids[is.na(vintage) | !nzchar(vintage)],
                            collapse = ", "))
  }
  attrs <- sources_attributions(ids)
  data.frame(
    source_id = ids,
    vintage_id = vintage,
    observation_date = as.character(lignes$date_reference),
    publication_date = as.character(lignes$date_publication),
    license = as.character(lignes$licence),
    attribution = attrs$attribution,
    url = attrs$url,
    stringsAsFactors = FALSE
  )
}

# --- Statut de part (composable, plancher communal optionnel) -------------------
# statut_part(numerateur, denominateur) : le mapping measured/not_available
# des parts SANS seuil de suppression — l'opération unique des parts de
# stock habitat et des ratios démographie (revue #1401 S1, une seule
# implémentation). Mesuré ssi numérateur et dénominateur sont FINIS et le
# dénominateur > 0 ; sinon not_available sans nombres. Le test is.finite
# (la forme stricte, gardée à l'unification) est celui de la règle de
# l'écrivain (forme-commune.md : mesuré exige des nombres finis) : un Inf
# devient ici not_available au lieu d'un mesuré que l'écrivain refuserait
# ensuite — la forme habitat historique en !is.na laissait passer Inf des
# deux côtés. Sur des données finies les deux formes coïncident, épinglé
# par les hash de contenu habitat (tests ressources logement_stock/dpe/prix_dvf).
# Numérateur nul ou négatif : mesuré (zéro et déclin sont des faits).
#
# Plancher communal OPTIONNEL (revue #1413 N2) : `seuil` + `en_commune`
# (vecteur logique aligné sur les lignes, typiquement types == "commune"
# du jeu validé) — en commune seulement, un dénominateur fini avec
# 0 < n < seuil devient `suppressed` sans nombres (le dénominateur est
# lui-même le petit nombre protégé) ; hors commune, aucun plancher (les
# comptes des communes supprimées vivent dans les sommes d'agrégats).
# Les deux paramètres vont ensemble ou pas du tout : un seul fourni est
# un refus bruyant. Sans seuil (défaut NULL), le mapping est EXACTEMENT
# celui des consommateurs historiques habitat/démographie — mêmes
# sorties, épinglées par leurs hash de contenu inchangés. Un seul
# prédicat « mesuré » partagé : les statuts à seuil propres à un thème
# (DPE habitat) gardent leur forme historique épinglée, inchangée.
statut_part <- function(numerateur, denominateur, seuil = NULL,
                        en_commune = NULL) {
  numerateur <- as.numeric(numerateur)
  denominateur <- as.numeric(denominateur)
  mesure <- is.finite(numerateur) & is.finite(denominateur) & denominateur > 0
  supprime <- rep(FALSE, length(mesure))
  if (!is.null(seuil) || !is.null(en_commune)) {
    if (is.null(seuil) || is.null(en_commune) ||
        length(seuil) != 1L || !is.finite(seuil) || seuil <= 0 ||
        !(length(en_commune) %in% c(1L, length(mesure)))) {
      fail_ressource_v2(
        "statut_part : seuil (un nombre fini > 0) et en_commune (vecteur ",
        "logique aligné sur les lignes) vont ensemble — fournir les deux ",
        "ou aucun")
    }
    en_commune <- rep_len(as.logical(en_commune), length(mesure))
    en_commune <- !is.na(en_commune) & en_commune
    supprime <- en_commune & is.finite(denominateur) &
      denominateur > 0 & denominateur < seuil
    mesure <- mesure & !supprime
  }
  list(
    numerateur = ifelse(mesure, numerateur, NA_real_),
    denominateur = ifelse(mesure, denominateur, NA_real_),
    statut = ifelse(mesure, "measured",
                    ifelse(supprime, "suppressed", "not_available"))
  )
}

# --- Statut de valeur (ressource valeur, sans seuil ni cause) ---------------------
# statut_valeur(valeur) : le mapping measured/not_available d'une valeur
# seule — mesuré ssi la valeur est finie (0 compris : un compte nul est
# un fait, pas une absence) ; sinon not_available sans nombre. L'opération
# unique des ressources valeur SANS règle propre au thème (population
# démographie, conso_enaf_annuel milieux) — née en double copie dans les
# deux fichiers, généralisée ici (#1362, revue S1) : jamais deux copies.
# Les mappings de valeur à cause (effectifs_salaries économie : NA avec
# drapeau K = suppressed — autre entrée, autre opération) et à seuil
# (habitat DPE/prix) gardent leur fonction propre au thème.
statut_valeur <- function(valeur) {
  valeur <- as.numeric(valeur)
  mesure <- is.finite(valeur)
  list(
    valeur = ifelse(mesure, valeur, NA_real_),
    statut = ifelse(mesure, "measured", "not_available")
  )
}

# --- Assemblage du long d'une part --------------------------------------------
# cellules_part(jeu_reference, st, axe, cle, jeu) : le long d'une ressource
# composable sans axe ou à un axe à clé unique — une ligne par cible dans
# l'ordre du jeu. Numérateur, dénominateur et statut arrivent déjà calculés
# (statut_part partagé, avec ou sans son plancher optionnel) et alignés sur
# les lignes réindexées du jeu. `jeu` (défaut 1L) porte l'index de jeu de
# sources par cellule, scalaire ou vecteur aligné sur les lignes du jeu
# (les jeux par clé/territoire passent leur vecteur résolu, sans mutation
# après coup). Né dans l'ancien ressources_economie.R
# (cellules_part_economie), déplacé et renommé ici #1424 S7 P3 pour ses
# trois consommateurs chômage/éco/structure, puis généralisé `jeu`
# (artificialisation, réseaux par mode) : une seule implémentation.
cellules_part <- function(jeu_reference, st, axe = NULL, cle = NULL,
                          jeu = 1L) {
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

# --- Assemblage du long d'une valeur --------------------------------------------
# bloc_valeur(jeu_reference, st, jeu, axes) : le long d'un bloc valeur —
# cible/type du jeu, les axes du bloc (scalaires nommés), valeur/statut du
# mapping partagé statut_valeur et jeu de sources par cellule, déjà alignés
# sur les lignes réindexées du jeu. Né dans ressources_membres_programmes.R,
# généralisé et déplacé ici #1363 PR2 : un seul assembleur de long valeur
# pour tous les producteurs.
bloc_valeur <- function(jeu_reference, st, jeu, axes = list()) {
  bloc <- data.frame(cible = jeu_reference$ordre_cibles,
                     type = jeu_reference$types_cibles,
                     stringsAsFactors = FALSE)
  for (nom in names(axes)) bloc[[nom]] <- axes[[nom]]
  bloc$valeur <- st$valeur
  bloc$statut <- st$statut
  bloc$jeu <- jeu
  bloc
}

# --- Départements contributeurs et jeux de sources ------------------------------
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
# Né habitat (#1361) et généralisé ici #1362 PR1 (Milieux consomme la
# même opération pour ses jeux par îlot OCS-GE — une implémentation).
deps_par_territoire <- function(agregats, jeu_reference) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  communes <- agregats[!is.na(agregats$type) & agregats$type == "commune", ,
                       drop = FALSE]
  dep_commune <- stats::setNames(
    as.character(communes$departement),
    cle_territoire(rep("commune", nrow(communes)),
                   as.character(communes$code)))
  # split() écarte les communes sans EPCI (epci NA) : elles n'appartiennent
  # à aucun EPCI et ne créent aucun jeu fantôme — elles comptent aux
  # niveaux département/région (M13 Milieux, même mécanique habitat).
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
    if (type_cible == "epci" && cles_jeu[[i]] %in% names(deps_epci)) {
      return(deps_epci[[cles_jeu[[i]]]])
    }
    tous_deps
  })
  names(res) <- cles_jeu
  res
}

# jeux_distincts(ensembles) : déduplique une liste d'ensembles d'index
# de sources (vecteurs triés) dans l'ordre de première apparition et
# rend l'index de jeu de chaque élément — le `source_sets` du descripteur
# et la colonne `jeu` du long, sans tableau par cellule. (Né habitat
# sous le nom jeux_distincts_habitat, généralisé ici #1362 PR1.)
jeux_distincts <- function(ensembles) {
  clefs <- vapply(ensembles, function(s) paste(as.integer(s), collapse = ","),
                  "")
  clefs_uniques <- unique(clefs)
  list(
    source_sets = ensembles[match(clefs_uniques, clefs)],
    jeu = match(clefs, clefs_uniques)
  )
}

# index_sources(ids_attendus, sources) : les index des versions
# demandées dans le dictionnaire des sources, triés — refus bruyant
# nommant les versions absentes : un match() NA ne doit jamais
# disparaître dans un tri (provenance perdue en silence). (Né habitat
# sous le nom index_sources_habitat, généralisé ici #1362 PR1.)
index_sources <- function(ids_attendus, sources) {
  idx <- match(ids_attendus, sources$source_id)
  if (anyNA(idx)) {
    fail_ressource_v2("version(s) de source absente(s) du dictionnaire : ",
                      paste(ids_attendus[is.na(idx)], collapse = ", "))
  }
  sort(idx)
}

# jeux_sources_par_cle(ids_par_cle, n, vintages, ids) : les jeux de sources
# par clé (mode, programme…) — la table `sources` est l'union des ids (ou
# `ids` explicite pour garder un ordre de dictionnaire existant), les
# ensembles par clé sont dédupliqués (jeux_distincts) et `jeu` porte les
# index alignés sur le produit clé-major × cible de l'ordre du jeu. Une
# seule implémentation pour tous les producteurs à jeux par clé (mobilité,
# programmes — #1363 PR2).
jeux_sources_par_cle <- function(ids_par_cle, n, vintages, ids = NULL) {
  if (is.null(ids)) ids <- unique(unlist(ids_par_cle, use.names = FALSE))
  sources <- sources_depuis_vintages(ids, vintages)
  ensembles <- lapply(ids_par_cle, function(ids_cle) {
    rep(list(index_sources(ids_cle, sources)), n)
  })
  jeux <- jeux_distincts(unlist(ensembles, recursive = FALSE))
  list(sources = sources, jeux = jeux)
}

# --- Déclaration de dérivation (#1407, ADR-0054) --------------------------------
# Les helpers partagés des builders — une seule implémentation par
# dérivation, jamais deux producteurs écrivant leur propre `sum` : le
# vocabulaire fermé (la table DERIVATIONS_MODES et sa validation) vit dans
# forme_commune.R, ces helpers ne font que composer la carte par niveau.
# Leurs modes et noms de champs requis viennent de cette table, jamais
# d'une énumération recopiée.
#
# `niveaux` = les niveaux que la ressource CALCULE réellement : les types
# des cibles du jeu que les lignes des agregats couvrent (loi A, #1399) —
# jamais les types du jeu entier, jamais l'univers des types de la
# référence. Un niveau du jeu sans ligne d'agregats est publié
# not_available sans déclaration : aucune déclaration héritée, aucun
# défaut, et la complétude de l'écrivain (loi A) refuse tout niveau
# rempli non déclaré tout en admettant la déclaration d'un niveau vide.
#
# Glossaire (corrigé par la revue #1407) : `source` = la source publie ce
# chiffre pour ce territoire ; la sommation sur les cellules-coordonnées
# propres de la ressource (divisions NAF, APET × tranche, tranches
# d'âge — un axe du MÊME territoire) est sa définition, pas une
# dérivation. En revanche un chiffre que le producteur calcule depuis un
# grain de LIGNES plus fin que le territoire (médiane des transactions
# DVF, poids des lignes DPE) est `repool` à TOUS les niveaux, commune
# comprise — `derivation_repool()` ne fait donc aucune exception communale.
# Les niveaux CALCULÉS par le producteur : les types des cibles du jeu
# couvertes par une ligne des agregats (appariement sur le couple
# (type, code) via cle_territoire), rendus dans l'ordre canonique des
# types de la référence. Les agregats sans colonne `type` sont refusés
# (même discipline que lignes_par_cibles : le code nu ne désigne rien).
niveaux_calcules_agregats <- function(agregats, jeu_reference) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  if (!all(c("code", "type") %in% names(agregats))) {
    fail_ressource_v2("agregats sans colonne « type » : les niveaux ",
                      "calculés se lisent sur le couple (type, code)")
  }
  cles_jeu <- cle_territoire(jeu_reference$types_cibles,
                             jeu_reference$ordre_cibles)
  cles_agregats <- cle_territoire(as.character(agregats$type),
                                  as.character(agregats$code))
  couverts <- cles_jeu %in% cles_agregats
  if (!any(couverts)) {
    fail_ressource_v2("derivation : aucun niveau calculé — les agregats ",
                      "ne couvrent aucune cible du jeu")
  }
  niveaux <- unique(jeu_reference$types_cibles[couverts])
  REFERENCE_V2_TYPES[REFERENCE_V2_TYPES %in% niveaux]
}

# Les niveaux REMPLIS par une ressource (loi A, forme_commune.R) : les
# types portant ≥1 cellule dont le statut n'est PAS not_available, lus
# sur les cellules elles-mêmes (types_cibles + statuts alignés, les types
# répétés par bloc quand la ressource a plusieurs blocs). Distinct de
# niveaux_calcules_agregats (les niveaux COUVERTS par une ligne
# d'agregats) : un producteur peut couvrir un niveau sans le remplir —
# lignes présentes, cellules NA partout (couverture programmes en
# département/région, ventilation par domaine au-dessus de la commune,
# #1364) — et la déclaration de dérivation ne couvre alors QUE les
# niveaux remplis (décisions #1364 Q-P8), jamais les couverts-vides. Les
# producteurs livrés remplissent chaque niveau couvert, donc les deux
# sélecteurs y coïncident et ils gardent le sélecteur couvert, inchangé.
niveaux_remplis <- function(types_cibles, statuts) {
  remplis <- unique(types_cibles[statuts != "not_available"])
  REFERENCE_V2_TYPES[REFERENCE_V2_TYPES %in% remplis]
}

derivation_somme_communes <- function(niveaux) {
  niveaux <- unique(as.character(niveaux))
  if (!length(niveaux)) {
    fail_ressource_v2("derivation_somme_communes : niveaux requis et non vides")
  }
  stats::setNames(
    lapply(niveaux, function(niveau) {
      if (niveau == "commune") list(mode = "source") else list(mode = "sum")
    }),
    niveaux)
}

# La carte `source` des niveaux remplis : la source publie le chiffre
# pour ce territoire, à chaque niveau passé. Aucun niveau rempli = carte
# vide (loi A : rien de rempli ne se déclare — cas jeu zonage-seul des
# producteurs à niveaux partiellement remplis, #1364 ; les producteurs
# livrés passent par derivation_somme_communes, dont le refus d'un vide
# reste le garde-fou d'erreur de programmation là où
# niveaux_calcules_agregats refuse déjà en amont).
derivation_source <- function(niveaux) {
  niveaux <- unique(as.character(niveaux))
  if (!length(niveaux)) {
    return(stats::setNames(list(), character(0)))
  }
  stats::setNames(
    lapply(niveaux, function(niveau) list(mode = "source")),
    niveaux)
}

derivation_repool <- function(niveaux, grain) {
  niveaux <- unique(as.character(niveaux))
  # Vide = carte vide (loi A, comme derivation_source) : aucun niveau
  # rempli ne se déclare. Inatteignable chez les producteurs livrés
  # (niveaux_calcules_agregats refuse en amont quand rien n'est couvert) ;
  # atteint chez les producteurs à remplissage partiel par niveau.
  if (!length(niveaux)) {
    return(stats::setNames(list(), character(0)))
  }
  champ <- DERIVATIONS_MODES$repool$requis[[1]]
  grain <- slug_forme(grain, paste0("derivation_repool$", champ))
  stats::setNames(
    lapply(niveaux, function(niveau) {
      entree <- list(mode = "repool")
      entree[[champ]] <- grain
      entree
    }),
    niveaux)
}

# --- Assembleur de descripteur --------------------------------------------------
# descripteur_ressource(...) : l'unique assemblage de la liste du
# descripteur (revue #1401 S2) — les champs exacts de la Forme commune,
# faits seuls (ni libellé, ni direction, ni thème). Paramétré par
# l'identifiant, l'unité, le caractère composable, les axes, les sources
# déjà projetées par le builder et les jeux de sources : constante
# list(1L) pour les sources nationales d'un seul jeu, jeux par cible
# (DPE/DVF habitat) via le paramètre.
descripteur_ressource <- function(resource_id, unit, composable, axes,
                                  jeu_reference, sources, source_sets,
                                  derivation, valid_combinations = NULL,
                                  combinaison = NULL) {
  # La Combinaison (#1500) : requise et validée ici (fail-fast au build) pour
  # une ressource non composable, interdite pour une composable (le champ
  # n'est alors pas émis). La table des termes et la validation vivent dans
  # forme_commune.R (une seule implémentation).
  combinaison_norm <- valider_combinaison_forme(combinaison, composable, axes)
  desc <- list(
    resource_id = resource_id,
    unit = unit,
    composable = composable,
    axes = axes,
    valid_combinations = valid_combinations,
    target_set = "tous_territoires",
    reference_version = jeu_reference$reference_version,
    sources = sources,
    source_sets = source_sets,
    # La dérivation par niveau, requise sans défaut (#1407) : structure
    # validée ici (fail-fast au build), complétude jugée par l'écrivain
    # contre les types du jeu.
    derivation = valider_derivation_forme(derivation)
  )
  if (!is.null(combinaison_norm)) desc$combinaison <- combinaison_norm
  desc
}
