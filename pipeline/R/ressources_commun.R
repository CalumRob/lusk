# ressources_commun ------------------------------------------------------------
# Les helpers génériques des définitions de ressources v2 (ADR-0053), partagés
# entre les producteurs : nés dans ressources_habitat.R (#1361 PR1), déménagés
# ici à l'identique lors de la migration Démographie (#1359 PR1, Q8) — une
# seule implémentation du jeu de référence, de la réindexation dense et de la
# projection des vintages, jamais deux copies par thème. Les helpers propres
# à un thème (statuts de suppression habitat, départements contributeurs…)
# restent dans le fichier du thème.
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
  list(ordre_cibles = ordre, reference_version = version)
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
# license ; attribution jamais déclarée par les manifeste = NA). Une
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
