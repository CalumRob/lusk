# helper-programmes-v2 --------------------------------------------------------
# TEST ONLY. Fixture partagée du producteur Programmes (#1364 PR1, réutilisée
# par le palier 2 base locale en PR2 — test-publication-v2-db.R) : la base
# EPCI synthétique, les cinq tables normalisées, la table des vintages et
# l'export SCDL brut du fixture, avec les noms épinglés par
# test-ressources-programmes-v2.R (22001 ACV signée ORT, rider, 45000 en
# 2025 ventilés Agriculture/Développement économique, île 29155 sans EPCI).
# Préfixe v2pgm : aucun nom partagé avec les autres fichiers de test.

# La base EPCI du fixture : 8 communes (dont l'île 29155 sans EPCI), 2 EPCI,
# 2 départements — la forme de lire_epci (CODGEO/LIBGEO/EPCI/LIBEPCI/DEP/REG).
base_epci_programmes_v2pgm <- function() {
  tibble::tribble(
    ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
    "22001", "Commune A1", "200000001", "EPCI X", "22", "53",
    "22002", "Commune D", "200000001", "EPCI X", "22", "53",
    "22003", "Commune E", "200000001", "EPCI X", "22", "53",
    "22004", "Commune G", "200000001", "EPCI X", "22", "53",
    "29001", "Commune B", "200000002", "EPCI Y", "29", "53",
    "29002", "Commune C", "200000002", "EPCI Y", "29", "53",
    "29003", "Commune F", "200000002", "EPCI Y", "29", "53",
    "29155", "Île sans EPCI", NA_character_, NA_character_, "29", "53"
  )
}

# Les tables normalisées du fixture (la forme de
# construire_donnees_programmes) : les cas à la main de
# test-programmes-adhesions.R — 22001/29002 ACV signées ORT (rider), 22002
# « Terminée » et 29001 « Non signée » (aucun rider), 22003/22004 signées
# non labellisées (ORT commune + EPCI X), la ligne CRTE « COM » (22001,
# jamais un badge).
donnees_programmes_v2pgm <- function() {
  list(
    acv = tibble::tribble(
      ~code_commune, ~nom_commune, ~id_acv,
      "22001", "Commune A1", "ACV001",
      "29002", "Commune C", "ACV002"
    ),
    pvd = tibble::tribble(
      ~code_commune, ~nom_commune, ~id_pvd,
      "22002", "Commune D", "pvd-53-22-1",
      "29001", "Commune B", "pvd-53-29-1"
    ),
    crte = tibble::tribble(
      ~id_crte, ~lib_crte, ~type_grp_crte, ~nature_juridique, ~siren_epci,
      "crte-53-22-1", "CRTE EPCI X", "mono", "CC", "200000001",
      "crte-53-29-1", "CRTE EPCI Y", "mono", "CA", "200000002",
      "crte-53-29-2", "CRTE pluri des deux", "pluri", "CC", "200000001",
      "crte-53-29-2", "CRTE pluri des deux", "pluri", "CA", "200000002",
      "crte-53-29-3", "CRTE à communes seules", "pluri", "COM", "22001"
    ),
    territoires_industrie = tibble::tribble(
      ~id_ti, ~lib_ti, ~siren_epci, ~nom_epci,
      "ti-5301", "Territoire Industriel A", "200000001", "EPCI X",
      "ti-5302", "Territoire Industriel B", "200000002", "EPCI Y"
    ),
    ort = tibble::tribble(
      ~code_commune, ~statut, ~actualisation,
      "22001", "Signée", "2026-02-01",
      "22002", "Terminée", "2026-01-15",
      "29001", "Non signée", "2026-03-01",
      "29002", "Signée", "2026-02-10",
      "22003", "Signée", "2026-02-20",
      "29003", "Terminée", "2025-12-01",
      "22004", "Signée", "2026-04-01"
    )
  )
}

# Les vintages du fixture : les six sources du thème, chacune avec SON
# vintage (l'ORT : mois maximal d'actualisation du fixture, 2026-04, dates
# NA par contrat ; la SCDL : millésime hebdomadaire déclaré).
vintages_programmes_v2pgm <- function() {
  tibble::tribble(
    ~id, ~source, ~version, ~licence, ~date_reference, ~date_publication,
    "acv", "ANCT — ACV", "2025", "lov2", "2025-01-01", "2025-09-24",
    "pvd", "ANCT — PVD", "2025", "lov2", "2025-01-01", "2026-04-27",
    "crte", "ANCT — CRTE", "2025", "lov2", "2025-07-17", "2025-09-24",
    "territoires_industrie", "CDC/ANCT — TI", "2022", "lov2",
    "2022-12-31", "2025-09-30",
    "ort", "DGALN/ANCT — ORT", "2026-04", "lov2", NA, NA,
    "subventions_scdl", "Région Bretagne — SCDL", "2026-08-05", "lov2",
    "2026-08-05", "2026-08-05"
  )
}

# L'export SCDL BRUT du fixture (la forme du lecteur) : l'année de référence
# dérivée est 2025 (2024 complète mais pas la plus récente, 2026 partielle),
# 22001 totalise 45000 (Agriculture 15000 + Développement économique
# 30000 — les nombres des faits v1), l'île 29155 porte 20000 (Emploi),
# et les exclusions du normaliseur sont présentes (« Non disponible »,
# code invalide, montant vide).
conventions_brutes_v2pgm <- function() {
  tibble::tribble(
    ~dateconvention, ~montant, ~dossier_commune_insee, ~programme_libl,
    "2025-03-10", "30000", "22001", "Développement économique",
    "2025-04-10", "15000", "22001", "Agriculture",
    "2025-01-15", "5000", "22002", "Tourisme",
    "2025-04-02", "30000", "29002", "Agriculture",
    "2025-04-03", "7000", "29002", "Culture",
    "2025-05-12", "20000", "29155", "Emploi",
    "2024-03-10", "8000", "22001", "Développement économique",
    "2026-02-10", "6000", "22001", "Développement économique",
    "2025-02-10", "999999", "Non disponible", "Développement économique",
    "2025-02-11", "111", "abc", "Emploi",
    "2025-02-12", "", "22001", "Culture"
  )
}

conventions_programmes_v2pgm <- function() {
  normaliser_subventions_scdl(conventions_brutes_v2pgm())
}
