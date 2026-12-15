# faits_registre_brut ---------------------------------------------------------------
# Issue #1462 : les faits du registre des sources dont la commande d'un brut a
# besoin, résolus À LA CONSTRUCTION du graphe et insérés en LITTÉRAUX dans la
# commande (`_targets.R`, grappe_couche1). `targets` hashe toute fonction
# qu'une commande atteint, transitivement (corps ET défauts des formals) :
# tant qu'un builder appelait `sources_pour()` dans son corps, il atteignait
# `sources_registre()` et rejouait à CHAQUE édition du registre — une ligne
# ajoutée ailleurs invalidait le brut, et son aval. Les faits sont désormais
# figés à la construction, comme les cibles d'extraction passent leurs
# symboles en arguments nommés de même nom ; la fraîcheur des octets reste
# portée par les `fichier_<id>` / cibles d'extraction que la commande nomme.
# Une ligne qu'un brut déclare (chemin résolu, pin) change SA commande seule.

# ids_lus_brut ----------------------------------------------------------------------
# Les ids des sources qu'un brut lit DIRECTEMENT : `sources_brut` effectif de
# l'entrée du registre des agrégats (explicite, ou NULL = `sources`, le défaut
# des entrées sans divergence — même règle que le contrat du registre).
ids_lus_brut <- function(entree) {
  if (is.null(entree$sources_brut)) entree$sources else entree$sources_brut
}

# faits_registre_brut ---------------------------------------------------------------
# La liste NOMMÉE des faits du registre pour un brut, les noms étant ceux des
# formels que le builder déclare (le grappe_couche1 ne transmet que ceux-là,
# dispatch sur formals(), et refuse un formel de fait sans valeur) :
#   - `fichier_<suffixe>` : le chemin résolu du fichier de la source dans le
#     cache (file.path(cache, fichier)) — la valeur que la cible `fichier_<id>`
#     rend, figée ici en littéral pour que la commande du brut porte la ligne ;
#   - `pin_<suffixe>` : le pin SHA-256 d'une source épinglée par octets
#     (colonne `sha256` non vide de SA ligne) — refusé s'il n'est pas 64
#     hexadécimaux, à la construction ;
#   - `manifest_ocsge_courant` : les lignes (id, fichier — les deux colonnes
#     que le builder lit) des états OCS-GE courants, pour un brut qui les
#     déclare en `extractions_brut` (le lecteur vérifie le millésime contre
#     l'id et nomme l'archive) — la table résolue remplace le manifeste que
#     `construire_brut_surface_routiere` résolvait lui-même.
# Un id sans ligne dans le registre est refusé bruyamment par sources_pour()
# (exact-cover) ; une ligne ajoutée ou modifiée ailleurs ne change rien à ces
# faits, donc rien à la commande.
faits_registre_brut <- function(entree, cache = "data/raw") {
  lignes <- sources_pour(ids_lus_brut(entree))
  faits <- list()
  for (i in seq_len(nrow(lignes))) {
    id <- as.character(lignes$id[[i]])
    suffixe <- suffixe_source_cible(id)
    faits[[paste0("fichier_", suffixe)]] <-
      file.path(cache, as.character(lignes$fichier[[i]]))
    pin <- if ("sha256" %in% names(lignes)) lignes$sha256[[i]] else NA_character_
    if (!is.na(pin) && nzchar(pin)) {
      if (!grepl("^[0-9a-f]{64}$", pin)) {
        stop("faits_registre_brut — pin SHA-256 invalide pour la source ",
             id, " : ", pin, ".", call. = FALSE)
      }
      faits[[paste0("pin_", suffixe)]] <- as.character(pin)
    }
  }
  if (length(intersect(IDS_OCSGE_ARTIFICIALISATION_COURANTS,
                       names(entree$extractions_brut))) > 0L) {
    faits$manifest_ocsge_courant <-
      sources_pour(IDS_OCSGE_ARTIFICIALISATION_COURANTS)[, c("id", "fichier")]
  }
  faits
}
