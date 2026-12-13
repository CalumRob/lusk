# manifest_epci -------------------------------------------------------------------
# Le fragment PARTAGÉ de la base des EPCI (issue #1424, tranche S2) : la ligne
# `epci` déclarée UNE seule fois ici — Démographie, Habitat et Milieux la
# référencent dans leurs manifestes (MANIFEST_DEMOGRAPHIE, MANIFEST_HABITAT,
# MANIFEST_MILIEUX sont des vues du registre des sources sur ce fragment et
# les leurs, jamais des copies retapées). Le fichier trie avant
# manifest_habitat_*.R, manifest_milieux.R et les theme_*.R (ordre alphabétique
# de chargement du paquet, sans Collate) : les trois manifestes peuvent le
# référencer à la construction.
MANIFEST_EPCI <- tibble::tribble(
  ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference, ~date_publication, ~licence, ~note, ~mode, ~type,
  "epci",
  "INSEE — Base des EPCI à fiscalité propre au 01/01/2025",
  "https://www.insee.fr/fr/statistiques/fichier/2510634/epci_au_01-01-2025.zip",
  "epci_au_01-01-2025.zip", "2025", "2025-01-01", NA_character_, "lov2",
  "Feuille Composition_communale : CODGEO -> EPCI (SIREN), LIBEPCI, DEP, REG",
  "cron", "fichier"
)
