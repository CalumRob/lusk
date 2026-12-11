# ressources_commun ------------------------------------------------------------
# Les helpers génériques des définitions de ressources v2 (ADR-0053), partagés
# entre les producteurs : nés dans ressources_habitat.R (#1361 PR1), déménagés
# ici lors de la migration Démographie (#1359 PR1, Q8), puis unifiés (statut
# de part, assembleur de descripteur — revue #1401 S1/S2) — une seule
# implémentation du jeu de référence, de la réindexation dense, de la
# projection des vintages, du mapping de statut sans seuil et de
# l'assemblage du descripteur, jamais deux copies par thème. Les helpers
# propres à un thème (statuts de suppression habitat, départements
# contributeurs…) restent dans le fichier du thème.
#
# Contrat commun des builders (voir ressources_habitat.R) :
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
      any(!nzchar(ordre)) || anyDuplicated(ordre)) {
    fail_ressource_v2(
      "jeu_reference$ordre_cibles : vecteur de cibles uniques non vides attendu")
  }
  if (!is.character(version) || length(version) != 1L || is.na(version) ||
      !nzchar(version)) {
    fail_ressource_v2(
      "jeu_reference$reference_version : une seule chaîne non vide attendue")
  }
  # Les types des cibles (#1407), quand le jeu les porte : un par cible,
  # alignés sur l'ordre — ils servent au contrôle de complétude de la
  # dérivation à l'écriture, jamais devinés.
  types <- jeu_reference$types_cibles
  if (!is.null(types)) {
    if (!is.character(types) || length(types) != length(ordre) ||
        anyNA(types) || any(!(types %in% REFERENCE_V2_TYPES))) {
      fail_ressource_v2(
        "jeu_reference$types_cibles : un type par cible, aligné sur l'ordre")
    }
  }
  jeu <- list(ordre_cibles = ordre, reference_version = version)
  if (!is.null(types)) jeu$types_cibles <- unname(types)
  jeu
}

# Les lignes des agregats réindexées sur l'ordre du jeu : une cible du
# jeu absente des agregats reçoit une ligne entièrement NA — c'est le
# remplissage dense (not_available), jamais une ligne inventée. En
# revanche, un code DUPLIQUÉ dans les agregats ou HORS du jeu est un
# refus bruyant nommant le code : match() prendrait la première ligne
# et jetterait les autres en silence — un fait ne se devine pas.
lignes_par_cibles <- function(agregats, ordre_cibles) {
  codes <- as.character(agregats$code)
  if (anyNA(codes)) {
    fail_ressource_v2("code(s) NA dans les agregats : ",
                      sum(is.na(codes)), " ligne(s) sans code")
  }
  doublons <- unique(codes[duplicated(codes)])
  if (length(doublons)) {
    fail_ressource_v2("code(s) en double dans les agregats : ",
                      paste(doublons, collapse = ", "))
  }
  hors_jeu <- setdiff(unique(codes), ordre_cibles)
  if (length(hors_jeu)) {
    fail_ressource_v2("code(s) hors de l'ordre des cibles dans les agregats : ",
                      paste(hors_jeu, collapse = ", "))
  }
  agregats[match(ordre_cibles, codes), , drop = FALSE]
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
# observation_date, date_publication -> publication_date, licence ->
# license ; attribution jamais déclarée par les manifestes = NA). Une
# source absente de la table ou sans vintage est un refus bruyant : la
# provenance ne se devine pas. Les DPE (base roulante) y portent leur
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

# --- Statut de part (composable sans seuil) -------------------------------------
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
# par les hash de contenu habitat (test-ressources-habitat-v2.R).
# Numérateur nul ou négatif : mesuré (zéro et déclin sont des faits).
statut_part <- function(numerateur, denominateur) {
  numerateur <- as.numeric(numerateur)
  denominateur <- as.numeric(denominateur)
  mesure <- is.finite(numerateur) & is.finite(denominateur) & denominateur > 0
  list(
    numerateur = ifelse(mesure, numerateur, NA_real_),
    denominateur = ifelse(mesure, denominateur, NA_real_),
    statut = ifelse(mesure, "measured", "not_available")
  )
}

# --- Déclaration de dérivation (#1407, ADR-0054) --------------------------------
# Les deux helpers partagés des builders — une seule implémentation par
# dérivation, jamais deux producteurs écrivant leur propre `sum` : le
# vocabulaire fermé et sa validation vivent dans forme_commune.R
# (MODES_DERIVATION, valider_derivation_forme), ces helpers ne font que
# composer la carte par niveau des types de la référence. Le niveau
# commune est `source` dans les deux (le gloss D3 : la sommation sur les
# cellules-coordonnées propres de la ressource est sa définition, pas une
# dérivation) ; les autres niveaux suivent le helper. Un futur type de
# niveau (zonage, #1399) n'est couvert par aucun helper : la complétude de
# l'écrivain refusera tant que le producteur ne l'aura pas déclaré — c'est
# voulu, aucun défaut ne comble.
derivation_somme_communes <- function() {
  stats::setNames(
    lapply(REFERENCE_V2_TYPES, function(niveau) {
      if (niveau == "commune") list(mode = "source") else list(mode = "sum")
    }),
    REFERENCE_V2_TYPES)
}

derivation_repool <- function(grain) {
  grain <- slug_forme(grain, "derivation_repool$grain")
  stats::setNames(
    lapply(REFERENCE_V2_TYPES, function(niveau) {
      if (niveau == "commune") {
        list(mode = "source")
      } else {
        list(mode = "repool", grain = grain)
      }
    }),
    REFERENCE_V2_TYPES)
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
                                  derivation) {
  list(
    resource_id = resource_id,
    unit = unit,
    composable = composable,
    axes = axes,
    valid_combinations = NULL,
    target_set = "tous_territoires",
    reference_version = jeu_reference$reference_version,
    sources = sources,
    source_sets = source_sets,
    # La dérivation par niveau, requise sans défaut (#1407) : structure
    # validée ici (fail-fast au build), complétude jugée par l'écrivain
    # contre les types du jeu.
    derivation = valider_derivation_forme(derivation)
  )
}
