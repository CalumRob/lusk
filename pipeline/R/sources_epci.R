# sources_epci ------------------------------------------------------------------
# Le fragment PARTAGÉ de la base des EPCI (issue #1424, tranche S2) : la ligne
# `epci` déclarée UNE seule fois ici — Population, Habitat et Milieux la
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

# Le lecteur partagé de la base des EPCI -----------------------------------------
# Une seule implémentation pour tous les producteurs (issue #1424 S7 P1) : la
# normalisation du code « Sans objet » et la lecture de la feuille
# Composition_communale (Bretagne). La ligne de la source est déclarée
# ci-dessus (MANIFEST_EPCI).

# normaliser_epci_manquants ----------------------------------------------------
# Le fix « Sans objet » (issue #131, décision 2026-08-06) : la base INSEE code
# les communes sans EPCI par le code « ZZZZZZZZZ » (libellé « Sans objet »).
# À la lecture, ce code est normalisé en NA — une commune sans EPCI (les trois
# îles bretonnes : 22016 Île-de-Bréhat, 29083 Île-de-Sein, 29155 Ouessant)
# n'appartient à AUCUN EPCI, jamais à un EPCI fantôme. Le libellé tombe avec
# le code : une commune sans EPCI n'a pas de nom d'EPCI (la garde de
# squelette_territoires l'exige — un libellé sans SIREN est une donnée
# corrompue). Les communes à EPCI réel restent intouchées.
normaliser_epci_manquants <- function(base) {
  base %>%
    dplyr::mutate(
      EPCI = dplyr::if_else(EPCI == "ZZZZZZZZZ", NA_character_, EPCI),
      LIBEPCI = dplyr::if_else(is.na(EPCI), NA_character_, LIBEPCI)
    )
}

lire_epci <- function(chemin) {
  # skip = 5 : les 4 premières lignes de la feuille sont titre + métadonnées,
  # la 5e est l'en-tête réel (CODGEO;LIBGEO;EPCI;LIBEPCI;DEP;REG).
  readxl::read_excel(chemin, sheet = "Composition_communale",
                     col_types = "text", skip = 5) %>%
    dplyr::filter(DEP %in% DEPT_BRETAGNE) %>%
    normaliser_epci_manquants()
}
