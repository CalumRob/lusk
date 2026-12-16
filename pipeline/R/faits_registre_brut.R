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
# Une ligne qu'un brut déclare (chemin résolu, pin, manifeste OCS-GE) change SA
# commande seule.
#
# UN SEUL résolveur id -> fichier : `sources_pour()` (sources_registre.R), lu
# ICI une fois par entrée — les builders et leurs helpers ne résolvent aucun
# chemin depuis un fragment `MANIFEST_*` (#1473 : subventions, DPE, SIRENE et
# DVF passent aussi par les faits `fichier_<id>` ; les lectures de fragments
# restantes sur un chemin de brut sont des métadonnées de contrat, relevées
# dans test-brut-faits-registre.R).

# faits_registre_brut ---------------------------------------------------------------
# La liste NOMMÉE des faits du registre pour un brut, les noms étant ceux des
# formels que le builder déclare (arguments_faits_brut() ne transmet que
# ceux-là, dispatch sur formals(), et refuse un formel de fait sans valeur) :
#   - `fichier_<suffixe>` : le chemin résolu du fichier de la source dans le
#     cache (file.path(cache, fichier)) — la valeur que la cible `fichier_<id>`
#     rend, figée ici en littéral pour que la commande du brut porte la ligne ;
#   - `pin_<suffixe>` : le pin SHA-256 d'une source épinglée par octets
#     (colonne `sha256` non vide de SA ligne) — format validé ici par la garde
#     unique `verifier_format_sha256()` (download.R) ;
#   - `manifest_ocsge` : les lignes OCS-GE que le brut déclare lire
#     (`sources_brut` ∪ `extractions_brut`, restreints aux ids OCS-GE :
#     11 lignes pour l'artificialisation, les 4 courantes pour Mobilité /
#     surface routière — un seul fait, pas deux), colonnes `id`, `fichier`,
#     `vintage` (les seules que lit `construire_donnees_ocsge`, plus `id`/
#     `fichier` pour `construire_donnees_ocsge_reseaux_routiers`), insérés
#     comme un APPEL `tibble::tibble(...)` : le texte du manifeste dans la
#     commande est fidèle et évaluable (revue #1467).
# Un id sans ligne dans le registre est refusé bruyamment par sources_pour()
# (exact-cover) ; une ligne ajoutée ou modifiée ailleurs ne change rien à ces
# faits, donc rien à la commande.
faits_registre_brut <- function(entree, cache = "data/raw") {
  ids_lus <- sources_brut_effectives(entree)
  ids_ocsge_tous <- c(IDS_OCSGE_ARTIFICIALISATION, IDS_OCSGE_PATCH_CORRECTIF)
  ids_ocsge_lus <- intersect(
    unique(c(ids_lus, names(entree$extractions_brut))), ids_ocsge_tous)
  # UN seul appel à sources_pour() pour tous les faits de l'entrée
  lignes <- sources_pour(unique(c(ids_lus, ids_ocsge_lus)))
  faits <- list()
  for (i in which(as.character(lignes$id) %in% ids_lus)) {
    id <- as.character(lignes$id[[i]])
    suffixe <- suffixe_source_cible(id)
    faits[[paste0("fichier_", suffixe)]] <-
      file.path(cache, as.character(lignes$fichier[[i]]))
    pin <- if ("sha256" %in% names(lignes)) lignes$sha256[[i]] else NA_character_
    if (!is.na(pin) && nzchar(pin)) {
      faits[[paste0("pin_", suffixe)]] <-
        verifier_format_sha256(pin, champ = paste0("pin SHA-256 de la source ",
                                                   id))
    }
  }
  if (length(ids_ocsge_lus)) {
    lignes_ocsge <- lignes[
      as.character(lignes$id) %in% ids_ocsge_lus, , drop = FALSE]
    faits$manifest_ocsge <- bquote(tibble::tibble(
      id = .(as.character(lignes_ocsge$id)),
      fichier = .(as.character(lignes_ocsge$fichier)),
      vintage = .(as.character(lignes_ocsge$vintage))))
  }
  faits
}

# arguments_faits_brut --------------------------------------------------------------
# Les arguments de fait à transmettre au builder d'un brut : ceux qu'il
# DÉCLARE (dispatch sur formals()) parmi `faits_brut`. Refuse bruyamment, à la
# construction, un formel de fait (`fichier_*`, `pin_*`, `manifest_ocsge`)
# sans valeur dans `faits_brut` ni parmi les cibles d'extraction déjà fournies
# (`deja_fournis`) : jamais un argument NULL passé en silence. UNE
# implémentation, partagée par grappe_couche1 et les relais partagés
# d'entrees_agregats_mobilite (_targets.R) — revue #1467.
arguments_faits_brut <- function(nom_builder, formels, faits_brut,
                                 deja_fournis = character(0)) {
  formels <- as.character(formels)
  formels_faits <- grep("^(fichier_|pin_)|^manifest_ocsge$", formels,
                        value = TRUE)
  sans_valeur <- setdiff(formels_faits,
                         c(as.character(deja_fournis), names(faits_brut)))
  if (length(sans_valeur)) {
    stop("arguments_faits_brut — le builder ", nom_builder, " déclare le(s) ",
         "formel(s) ", paste(sans_valeur, collapse = ", "), " sans fait de ",
         "registre ni cible d'extraction correspondante (issue #1462).",
         call. = FALSE)
  }
  transmis <- intersect(formels, names(faits_brut))
  faits_brut[transmis]
}
