# amenagements_cyclables ---------------------------------------------------------
# La porte de qualité et l'orchestrateur du snapshot Geovelo « Aménagements
# cyclables » (issue #222, ticket #229) — la source du mode `b` de `reseaux`.
# L'incident du 01/08/2026 (un snapshot publié VIDE — FeatureCollection de
# 169 octets, corrigé 5 jours plus tard, signalé par la DDT Haute-Marne)
# impose la garde : un indicateur n'est JAMAIS publié depuis un snapshot frais
# sans contrôle de forme.
#   - verifier_qualite_amenagements : la porte à DEUX niveaux, des modes
#     d'échec distincts (France entière vs Bretagne) ;
#   - construire_amenagements_cyclables : l'orchestrateur — lit le parquet
#     frais (via le lecteur injecté), passe la porte puis normalise. Depuis
#     #1363 PR1 (Q-M10), il n'y a PLUS de repli « dernier bon » : la porte
#     échoue bruyamment et aucun RDS n'est lu ni écrit — la provenance est
#     toujours le snapshot épinglé. `brut_amenagements_cyclables` est la cible
#     v2 du graphe (construire_brut_amenagements_cyclables).

# SEUIL_LIGNES_AMENAGEMENTS ------------------------------------------------------
# Le seuil de la porte France entière : le fichier réel porte 412 681 lignes ;
# un seuil à 10 000 (deux ordres de grandeur sous la norme) attrape les
# snapshots vides ET les troncatures, sans jamais frôler la variance
# légitime.
SEUIL_LIGNES_AMENAGEMENTS <- 10000

# verifier_qualite_amenagements ---------------------------------------------------
# La porte de qualité du snapshot : DEUX niveaux, des échecs distincts.
#   1. France entière : nrow > SEUIL_LIGNES_AMENAGEMENTS et les colonnes
#      requises (ame_d, ame_g, code_com_d, code_com_g) présentes — attrape le
#      snapshot vide (le 169 octets) ET le parquet à schéma géométrie-seule
#      (le 01/08 : 0 ligne, que geometry) ;
#   2. Bretagne : après le filtre code_com_d ∈ 22/29/35/56, nrow > 0 — attrape
#      un filtre cassé ou un snapshot cassé seulement en Bretagne.
# Retourne TRUE ; tout échec s'arrête bruyamment en nommant le niveau fautif.
verifier_qualite_amenagements <- function(brut) {
  requises <- c("ame_d", "ame_g", "code_com_d", "code_com_g")
  manquantes <- setdiff(requises, names(brut))
  if (length(manquantes) > 0) {
    stop("Porte de qualité Aménagements cyclables — colonne(s) requise(s) ",
         "manquante(s) : ", paste(manquantes, collapse = ", "),
         " (le parquet à schéma géométrie-seule du 01/08/2026).",
         call. = FALSE)
  }
  if (nrow(brut) < SEUIL_LIGNES_AMENAGEMENTS) {
    stop("Porte de qualité Aménagements cyclables — snapshot France entière ",
         "sous le seuil (", nrow(brut), " < ", SEUIL_LIGNES_AMENAGEMENTS,
         " lignes — le FeatureCollection vide du 01/08/2026).", call. = FALSE)
  }
  bretagne <- sum(grepl("^(22|29|35|56)", as.character(brut$code_com_d)))
  if (bretagne == 0) {
    stop("Porte de qualité Aménagements cyclables — aucune ligne bretonne ",
         "après le filtre (filtre cassé ou snapshot cassé seulement en ",
         "Bretagne).", call. = FALSE)
  }
  invisible(TRUE)
}

# construire_amenagements_cyclables -------------------------------------------------
# L'orchestrateur du snapshot : lit le parquet frais (lecteur injecté — la
# convention du pipeline, jamais le réseau dans la boucle), passe la porte de
# qualité sur le BRUT (le snapshot entier — un snapshot vide ou tronqué est
# un fait de la SOURCE, pas une corruption du normaliseur), puis normalise
# avec la table de passage COG (#227 — les gardes du normaliseur attrapent
# les corruptions APRÈS le filtre). Depuis #1363 PR1 (Q-M10, décision owner
# 2026-12-14), la porte échoue BRUYAMMENT : aucun repli « dernier bon »,
# aucun RDS lu ni écrit — la provenance publiée est toujours le snapshot
# épinglé. Retourne la table de calcul normalisée (sf, clés COG 2025).
construire_amenagements_cyclables <- function(
    chemin_parquet, mappe, lire = lire_amenagements_cyclables) {
  frais <- lire(chemin_parquet)
  verifier_qualite_amenagements(frais)
  normaliser_amenagements_cyclables(frais, mappe)
}

# construire_brut_amenagements_cyclables ------------------------------------------
# Le brut v2 `brut_amenagements_cyclables` (#1363 PR1) : lit le snapshot
# Géovélo épinglé (`fichier_amenagements_cyclables`, chemin résolu figé par le
# graphe depuis le registre, issue #1462) et la table de passage COG extraite
# (`fichier_cog_passage_extrait`, cible d'extraction du graphe), passe la porte
# de qualité sans repli (Q-M10) et normalise en la table de calcul. Une racine
# hors graphe reçoit le chemin extrait par défaut du cache — aucun dézippage
# ici.
construire_brut_amenagements_cyclables <- function(
    cache = "data/raw",
    fichier_cog_passage_extrait = file.path(
      dossier_extrait_cache(cache), "table_passage_annuelle_2025.xlsx"),
    fichier_amenagements_cyclables) {
  construire_amenagements_cyclables(
    fichier_amenagements_cyclables,
    mappe = construire_mappe_cog_bretagne(
      chemin_extrait(fichier_cog_passage_extrait,
                     "table_passage_annuelle_2025.xlsx")))
}

# lire_amenagements_cyclables ----------------------------------------------------
# Le lecteur du jeu Geovelo « Aménagements cyclables » (issue #222, ticket
# #229) : le snapshot parquet mensuel du cache, via nanoparquet — les 28
# colonnes du fichier (la forme vérifiée : id_local, id_osm, code_com_d/g,
# ame_d/g, sens_d/g, …, geometry). La colonne geometry est un blob WKB (la
# lecture nanoparquet — vérifiée sur le fichier réel : 412 681 lignes, blob de
# 361 octets pour la première ligne) : elle est décodée en sfc et le CRS
# EPSG:4326 est estampillé depuis les MÉTADONNÉES du fichier (le WKB ne porte
# pas le CRS — vérifié sur le fichier réel, research note §2b). Non testé dans
# la boucle (la convention du pipeline — comme lire_lignes_osm).
lire_amenagements_cyclables <- function(chemin) {
  brut <- nanoparquet::read_parquet(chemin)
  geoms <- sf::st_as_sfc(brut$geometry)
  sf::st_crs(geoms) <- 4326
  brut$geometry <- NULL
  sf::st_sf(brut, geometry = geoms)
}

# normaliser_amenagements_cyclables -----------------------------------------------
# La normalisation PURE du snapshot Geovelo : le sf brut vers la table de
# calcul du mode `b` de `reseaux` (issue #222, ticket #229) :
#   1. les colonnes REQUISES (ame_d, ame_g, code_com_d, code_com_g, geometry)
#      — une colonne manquante nomme le champ fautif ; un fichier vide est une
#      corruption (le snapshot cassé du 01/08/2026 était un FeatureCollection
#      vide) ;
#   2. le filtre Bretagne : code_com_d ∈ 22/29/35/56, UN côté (ADR-0016) — les
#      segments dont un côté est breton appartiennent au réseau breton ;
#   3. le mapping COG 2022 → 2025 via passage_cog (le jeu joint sur des codes
#      COG 2022, le squelette de l'app est au COG 2025) — un code non mappé
#      (absent des deux côtés de la table de passage) est une erreur dure,
#      jamais une NA silencieuse. `mappe` est la table de passage (la sortie
#      de construire_passage_cog, #227) — fournie par l'orchestrateur qui la
#      lit depuis le fichier INSEE du cache.
# Sortie : la table de calcul sf, bretonne, aux clés COG 2025, triée par
# id_local — déterministe.
normaliser_amenagements_cyclables <- function(brut, mappe) {
  requises <- c("ame_d", "ame_g", "code_com_d", "code_com_g", "geometry")
  manquantes <- setdiff(requises, names(brut))
  if (length(manquantes) > 0) {
    stop("Aménagements cyclables corrompus — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  if (nrow(brut) == 0) {
    stop("Aménagements cyclables corrompus — le snapshot ne porte aucune ligne.",
         call. = FALSE)
  }

  bretagne <- brut[grepl("^(22|29|35|56)", as.character(brut$code_com_d)), ]

  # le mapping COG 2022 → 2025 (passage_cog, #227) — STRICT pour les codes
  # bretons (un code breton non mappé = une corruption de la donnée, jamais une
  # NA silencieuse), LENIENT pour l'autre côté : le côté non-breton (ex. 44006 —
  # un segment de frontière 22/44, vérifié : 1 ligne sur le fichier réel) n'est
  # jamais une clé de territoire, il ne sert qu'à la règle d'attribution par le
  # côté porteur (ADR-0016) — il traverse tel quel. Le côté breton est toujours
  # présent (le filtre), c'est lui qui porte la clé.
  bretagne$code_com_d <- passage_cog(bretagne$code_com_d, mappe)
  bretagne$code_com_g <- passage_cog_lenient(bretagne$code_com_g, mappe)

  # dplyr::arrange sur un sf dégrade la classe (retourne un tbl_df) — le sf
  # est restauré après le tri, CRS conservé (le WKB est estampillé 4326 par le
  # lecteur)
  trie <- bretagne %>%
    dplyr::arrange(id_local)
  sf::st_sf(trie)
}
