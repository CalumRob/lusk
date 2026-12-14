# ressources_membres_programmes -------------------------------------------------
# Les définitions de ressources v2 des adhésions aux programmes (#1364 PR1,
# ADR-0053/ADR-0054 ; fichier scindé par agrégat en #1424 S7 P4) : la couche 2
# du modèle en deux couches. La couche 1 (sources ANCT -> intermédiaire
# territorial des adhésions) est `construire_agregats_membres_programmes`
# (agregats_membres_programmes.R) ; cette couche tranche cet intermédiaire en
# Cellules de Forme commune — ni recalcul, ni seconde copie d'un fait, ni
# comparaison (aucun rang n'existe ici, jamais). Une définition par ressource,
# nommée par son resource_id, appelée par symbole depuis le graphe ; l'écriture
# est l'écrivain unique `ecrire_forme_commune()` (forme_commune.R), jamais
# réimplémentée ici. Le descripteur ne porte que des faits (unité, axes et
# clés, jeux de sources fidèles, vintages, dérivation) : ni libellé, ni
# direction, ni thème.
#
# Contrat d'entrée, uniforme pour les deux builders :
#   agregats      : sortie de construire_agregats_membres_programmes(donnees,
#                   base_epci, vintages) — une ligne par territoire non-zonage
#                   (code, type, departement, epci, mem_acv/mem_pvd/mem_crte/
#                   mem_ti/mem_ort ∈ {0,1,NA} avec NA = type non ancré,
#                   ort_signee) ; réindexée ici sur l'ordre du jeu via
#                   lignes_par_cibles, jamais supposée dans cet ordre.
#   jeu_reference : list(ordre_cibles, types_cibles, reference_version) lu dans
#                   le fichier de référence publié par lire_reference_v2_jeu()
#                   ; c'est lui, et lui seul, qui fixe l'alignement — et les
#                   niveaux réellement remplis dont la déclaration de
#                   dérivation a besoin.
#   vintages      : la table des vintages des adhésions (target
#                   vintages_table_membres_programmes au graphe) — la
#                   provenance du descripteur s'y projette via le helper
#                   partagé (ressources_commun.R), jamais depuis le JSON d'app.
# Sortie : list(cellules, descripteur) — `cellules` est la table LONGUE de
# l'écrivain (cible, axes, valeur, statut, jeu), dense sur tout le jeu : une
# cible absente des agregats porte des Cellules not_available sans nombres,
# jamais supprimée ni fabriquée à 0.
#
# Décisions (#1364, commentaire owner/orchestrateur 2026-12-13) : 2 ressources
# valeur sur `tous_territoires` : `couverture_programmes[ORT]` garde le sens v1
# (convention signée en commune non labellisée) et le rider « convention
# valant ORT » est sa propre ressource `convention_valant_ort` (clés ACV/PVD,
# commune seulement, Q-P1=B) ; matrice d'ancrage v1 (commune ← ACV/PVD/ORT,
# EPCI ← CRTE/Territoires d'industrie/ORT, ailleurs not_available) lue dans les
# colonnes mem_* des agregats, JAMAIS re-dérivée d'une table type × programme
# ici. Aucun seuil n'existe ici : les deux builders passent par le mapping
# PARTAGÉ statut_valeur (ressources_commun.R) — aucun helper de statut local.
#
# Dérivation auditée (ADR-0054, décisions #1364) : `couverture_programmes` et
# `convention_valant_ort` sont `source` aux niveaux REMPLIS (la liste / le
# suivi publie l'adhésion ou la convention pour ce territoire ; le rider est
# la jointure des deux sources qui publient chacune leur moitié — caveat P-D1 :
# l'ORT en EPCI est une jointure producteur des conventions signées non
# labellisées via la base EPCI, déclarée `source` au niveau epci avec les clés
# CRTE/TI publiées par la source à ce niveau). La déclaration ne couvre que
# les niveaux réellement remplis par CE builder (loi A) : le rider que la
# commune, couverture que commune/epci — les zonages restent not_available
# sans déclaration.
#
# Ressources expédiées depuis PR2 (#1364) : les entrées du registre des
# ressources (ressources_registre.R, agregats_membres_programmes) les câblent
# au graphe — voir _targets.R, grappe_formes.
#
# Les helpers génériques des builders (jeu de référence, réindexation dense,
# colonnes requises, projection des vintages, statut de valeur sans seuil,
# assembleur de descripteur, niveaux remplis, dérivations source/repool, jeux
# distincts, index des sources) vivent dans ressources_commun.R : une seule
# implémentation, partagée avec les autres producteurs — aucun wrapper ici.
# Les sigles, leurs colonnes mem_* et leurs sources vivent dans
# membres_programmes.R (la couche 1 qui les pivote) : une seule liste.
# `bloc_valeur_programmes` (l'assemblage du long d'un bloc valeur) vit
# ci-dessous et sert aussi les deux builders de ressources_subventions.R :
# une seule implémentation pour les quatre ressources ex-programmes.
#
# --- Étage commun des builders ------------------------------------------------

# Le long d'un bloc valeur : cible/type du jeu, les axes du bloc (scalaires
# nommés), valeur/statut du mapping partagé et jeu de sources par cellule —
# déjà alignés sur les lignes réindexées du jeu.
bloc_valeur_programmes <- function(jeu_reference, st, jeu, axes = list()) {
  bloc <- data.frame(cible = jeu_reference$ordre_cibles,
                     type = jeu_reference$types_cibles,
                     stringsAsFactors = FALSE)
  for (nom in names(axes)) bloc[[nom]] <- axes[[nom]]
  bloc$valeur <- st$valeur
  bloc$statut <- st$statut
  bloc$jeu <- jeu
  bloc
}

# Les niveaux remplis et les cartes de dérivation sont les helpers
# PARTAGÉS niveaux_remplis / derivation_source / derivation_repool
# (ressources_commun.R) : ce producteur déclare les niveaux REMPLIS
# (≥1 cellule != not_available, loi A), jamais les seuls couverts par
# les agregats — les sessions département/région de la couverture
# sont couverts mais vides (#1364 Q-P8).

# --- Les ressources -------------------------------------------------------------

# couverture_programmes : l'adhésion 0/1 par (territoire × sigle) aux
# types ancrés — le NA des colonnes mem_* fait le not_available, le 0/1
# fini fait le mesuré (statut_valeur partagé). Jeux par CLÉ : chaque
# programme porte SA source, y compris sur les cellules vides (le jeu
# fidèle de l'axe, précédent habitat DPE/DVF par cible).
ressource_couverture_programmes <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, unname(COLONNES_MEM_PROGRAMMES),
                    "couverture_programmes")
  ordre <- jeu_reference$ordre_cibles
  n <- length(ordre)
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  sources <- sources_depuis_vintages(unname(SOURCES_SIGLES_PROGRAMMES),
                                     vintages)
  ensembles <- lapply(SIGLES_PROGRAMMES, function(sigle) {
    rep(list(index_sources(SOURCES_SIGLES_PROGRAMMES[[sigle]], sources)), n)
  })
  jeux <- jeux_distincts(unlist(ensembles, recursive = FALSE))
  blocs <- Map(
    function(i, sigle, colonne) {
      bloc_valeur_programmes(
        jeu_reference, statut_valeur(lignes[[colonne]]),
        jeux$jeu[((i - 1L) * n) + seq_len(n)],
        axes = list(programme = sigle))
    },
    seq_along(SIGLES_PROGRAMMES), SIGLES_PROGRAMMES,
    unname(COLONNES_MEM_PROGRAMMES))
  cellules <- do.call(rbind, blocs)
  list(
    cellules = cellules,
    descripteur = descripteur_ressource(
      "couverture_programmes", "adhésion", FALSE,
      list(list(name = "programme", keys = SIGLES_PROGRAMMES)),
      jeu_reference, sources, jeux$source_sets,
      derivation_source(niveaux_remplis(
        rep(jeu_reference$types_cibles, times = length(blocs)),
        cellules$statut)))
  )
}

# convention_valant_ort : le rider par clé de label (Q-P1=B) — la valeur
# est le produit des deux faits de l'intermédiaire : mem_<label> (la
# commune porte CE label) × ort_signee (une convention signée existe pour
# la commune, ensemble d'avant le filtre des labellisées) — égal au
# drapeau convention_valant_ort des membres sur la ligne du label. Le NA
# se propage : hors commune, mem_<label> et ort_signee sont NA, le produit
# est NA et statut_valeur publie not_available. Jeux {label, ort} par clé,
# fidèles aussi sur les cellules vides.
ressource_convention_valant_ort <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- c("ACV", "PVD")
  colonnes_requises(agregats,
                    c(unname(COLONNES_MEM_PROGRAMMES[cles]), "ort_signee"),
                    "convention_valant_ort")
  ordre <- jeu_reference$ordre_cibles
  n <- length(ordre)
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  sources <- sources_depuis_vintages(
    c(unname(SOURCES_SIGLES_PROGRAMMES[cles]), "ort"), vintages)
  ensembles <- lapply(cles, function(cle) {
    rep(list(index_sources(
      c(SOURCES_SIGLES_PROGRAMMES[[cle]], "ort"), sources)), n)
  })
  jeux <- jeux_distincts(unlist(ensembles, recursive = FALSE))
  blocs <- Map(
    function(i, cle, colonne) {
      valeur <- as.numeric(lignes[[colonne]]) * as.numeric(lignes$ort_signee)
      bloc_valeur_programmes(
        jeu_reference, statut_valeur(valeur),
        jeux$jeu[((i - 1L) * n) + seq_len(n)],
        axes = list(programme = cle))
    },
    seq_along(cles), cles, unname(COLONNES_MEM_PROGRAMMES[cles]))
  cellules <- do.call(rbind, blocs)
  list(
    cellules = cellules,
    descripteur = descripteur_ressource(
      "convention_valant_ort", "adhésion", FALSE,
      list(list(name = "programme", keys = cles)),
      jeu_reference, sources, jeux$source_sets,
      derivation_source(niveaux_remplis(
        rep(jeu_reference$types_cibles, times = length(blocs)),
        cellules$statut)))
  )
}
