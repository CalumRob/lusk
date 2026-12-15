# helper-mobilite-v2 -------------------------------------------------------------
# Fixtures partagées des tests des builders de ressources mobilité v2
# (#1363 PR2, non-AEDAR) : un jeu de référence dense à cinq communes (dont
# l'île 29083 sans EPCI), une commune absente des agrégats (99999) et les
# trois zonages (dont le bv 22001, même code nu que la commune 22001 — #1399),
# la table des vintages du thème (les quinze sources déclarées du registre,
# y compris les épingles du raccordement et la source composite OCS-GE), et
# les helpers de lecture/aller-retour communs à tous les fichiers de test.
# Préfixe v2mob : aucun nom partagé avec les autres fichiers de test.

jeu_mobilite_v2 <- function() {
  list(
    ordre_cibles = c(
      "22001", "22002", "29001", "29002", "29083", "99999",
      "200000001", "200000002", "22", "29", "53",
      "042", "29301", "22001"
    ),
    types_cibles = c(
      rep("commune", 6L), rep("epci", 2L), rep("departement", 2L), "region",
      "aav", "uu", "bv"
    ),
    reference_version = "test-mobilite-v2"
  )
}

vintages_mobilite_v2 <- function() {
  tibble::tribble(
    ~id, ~source, ~version, ~licence, ~date_reference, ~date_publication,
    "logements", "INSEE — RP logements", "2023", "lov2",
      "2023-01-01", "2026-06-30",
    "osm_reseaux", "OpenStreetMap — réseaux", "2026-08", "odbl",
      "2026-08-05", "2026-08-06",
    "amenagements_cyclables", "Geovelo — aménagements cyclables", "2026-08",
      "odbl", "2026-08-07", "2026-08-07",
    "communes_limites", "IGN — Admin Express COG", "2025", "lov2",
      "2025-01-01", NA_character_,
    "korrigo", "Bretagne Mobilité — Korrigo", "2026-08", "odbl",
      "2026-08-25", "2026-08-25",
    "aedar_adresses", "INSEE / AEDAR — spine", "2026-v1", "odbl",
      NA_character_, "2026-09-30",
    "stationnement-velo", "Ecolab — stationnement vélo", "2022-2025",
      "odbl", "2025-01-01", "2026-02-03",
    "bpe_b316", "INSEE — BPE 2025 B316", "2025", "lov2",
      "2025-01-01", "2026-08-04",
    "cog_passage", "INSEE — table de passage COG", "2025", "lov2",
      "2025-01-01", "2026-05-06",
    "serie_historique", "INSEE — série historique du recensement", "2023",
      "lov2", "2023-01-01", "2026-06-30",
    "ocsge_reseaux_routiers", "IGN — OCS GE réseaux routiers",
      "2023-2025", "lov2", "2023-01-01", "2026-07-03",
    "bornes-recharges", "Etalab — IRVE", "2026-07", "lov2",
      "2026-07-28", "2026-08-04",
    "raccordement_gtfs_national", "Lusk — matrice GTFS nationale",
      "2026-10-21", "odbl", "2026-10-10", "2026-10-10",
    "population_raccordement", "INSEE — RP 2023 épinglée", "2023", "lov2",
      "2023-01-01", "2026-08-26"
  )
}

# Les lignes admin du squelette : cinq communes (dont l'île 29083), deux
# EPCI, deux départements et la région — les agrégats n'ont pas de ligne
# zonage (les slots zonage se remplissent not_available par la réindexation
# dense de lignes_par_cibles).
codes_admin_mobilite_v2 <- function() {
  c("22001", "22002", "29001", "29002", "29083",
    "200000001", "200000002", "22", "29", "53")
}

types_admin_mobilite_v2 <- function() {
  c(rep("commune", 5L), rep("epci", 2L), rep("departement", 2L), "region")
}

# La cellule d'une cible (et d'axes éventuels) dans le long d'un builder.
cellule_mobilite_v2 <- function(res, cible, type, axes = list()) {
  cellules <- res$cellules
  sel <- cellules$cible == cible & cellules$type == type
  for (nm in names(axes)) sel <- sel & cellules[[nm]] == axes[[nm]]
  bloc <- cellules[sel, , drop = FALSE]
  stopifnot(nrow(bloc) == 1L)
  bloc
}

# Le jeu de sources résolu d'une cellule, depuis le descripteur du builder.
sources_cellule_mobilite_v2 <- function(res, cible, type, axes = list()) {
  cell <- cellule_mobilite_v2(res, cible, type, axes)
  idx <- res$descripteur$source_sets[[cell$jeu[1L]]]
  sort(res$descripteur$sources$source_id[idx])
}

# L'aller-retour écrivain/lecteur dans un répertoire temporaire (jamais data/).
ronde_mobilite_v2 <- function(res, jeu) {
  recu <- ecrire_forme_commune(
    res$cellules, res$descripteur, jeu$ordre_cibles,
    repertoire = tempfile("formes-mobilite-"),
    types_cibles = jeu$types_cibles)
  testthat::expect_identical(
    lire_forme_commune(recu$chemin, jeu$ordre_cibles, jeu$types_cibles),
    recu$forme)
  recu
}
