# sources_epci ------------------------------------------------------------------
# Le fragment PARTAGÉ de la base des EPCI (issue #1424, tranche S2) : la ligne
# `epci` déclarée UNE seule fois ici — Démographie, Habitat et Milieux la
# la référencent dans le registre des sources (issue #1424 S7 P0 : les
# concatenations de thème sont supprimées — ce fragment est le siège unique
# de la ligne, lié une fois par sources_registre()).
MANIFEST_EPCI <- tibble::tribble(
  ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference, ~date_publication, ~licence, ~note, ~mode, ~type,
  "epci",
  "INSEE — Base des EPCI à fiscalité propre au 01/01/2025",
  "https://www.insee.fr/fr/statistiques/fichier/2510634/epci_au_01-01-2025.zip",
  "epci_au_01-01-2025.zip", "2025", "2025-01-01", NA_character_, "lov2",
  "Feuille Composition_communale : CODGEO -> EPCI (SIREN), LIBEPCI, DEP, REG",
  "cron", "fichier"
)
