# agregats_population ------------------------------------------------------------
# L'assembleur (D4) et l'agrégateur (D5) de la population (issue #1424 S7 P1) :
# les trois pivots RP (population_serie.R, population_menages.R,
# population_age.R) assemblés sur la base des EPCI (sources_epci.R) en une
# table des communes bretonnes — le brut `brut_population`
# (construire_brut_population) — puis les mesures sommées par niveau de
# territoire sur le squelette canonique partagé : la cible
# `agregats_population` (entrée `population` de registre_agregats(),
# ressources_registre.R) via construire_agregats_population. Les définitions
# de ressources v2 vivent dans ressources_population.R.
#
# Aucun wrapper de projection des vintages : la table des vintages de la
# population est la projection directe du registre des sources par
# grappe_couche1 (`vintages_builder = NULL` au registre, issue #1424 S7 P0).

# assembler_communes ----------------------------------------------------------
# Assemble les trois pivots en une table par commune, dans la forme du contrat.
# La jointure avec la base des EPCI (limitée à la Bretagne) est LE filtre :
# les communes hors 22/29/35/56 tombent.
assembler_communes <- function(serie, menages, age, epci) {
  # Les millésimes POP extra du pivot (population_<année>, #1359) voyagent
  # avec les communes — la colonne du premier millésime épinglé est déjà
  # dans la sélection fixe.
  colonnes_pop_extra <- setdiff(
    grep("^population_[0-9]{4}$", names(serie), value = TRUE),
    COL_POP_DEBUT)
  serie %>%
    dplyr::left_join(menages, by = "GEO") %>%
    dplyr::left_join(age, by = "GEO") %>%
    dplyr::inner_join(epci, by = c("GEO" = "CODGEO")) %>%
    dplyr::rename(
      code = GEO, nom = LIBGEO, departement = DEP, epci = EPCI,
      nom_epci = LIBEPCI
    ) %>%
    dplyr::select(code, nom, departement, epci, nom_epci,
                  population, dplyr::all_of(COL_POP_DEBUT),
                  population_precedente,
                  superficie_km2, naissances, deces,
                  age_lt15, age_15_24, age_25_39, age_40_54,
                  age_55_64, age_65_79, age_80_plus,
                  age_lt15_F, age_15_24_F, age_25_39_F, age_40_54_F,
                  age_55_64_F, age_65_79_F, age_80_plus_F,
                  age_lt15_M, age_15_24_M, age_25_39_M, age_40_54_M,
                  age_55_64_M, age_65_79_M, age_80_plus_M,
                  population_menages, menages,
                  dplyr::all_of(colonnes_pop_extra))
}

# construire_brut_population ---------------------------------------------------
# Le brut de la population : lit les fichiers longs INSEE extraits + la base
# des EPCI —
# reçue par l'argument `fichier_epci_extrait`, la cible d'extraction
# unique du graphe (#1450 PR1 ; défaut = le chemin extrait du cache) —
# et assemble la table des communes bretonnes (assembler_communes).
construire_brut_population <- function(
    cache = "data/raw",
    sortie = "data/processed/communes_brut.rds",
    fichier_epci_extrait = file.path(
      dossier_extrait_cache(cache), "EPCI_au_01-01-2025.xlsx"),
    fichier_serie_historique_extrait = file.path(
      dossier_extrait_cache(cache), "DS_RP_SERIE_HISTORIQUE_2023_data.csv"),
    fichier_menages_extrait = file.path(
      dossier_extrait_cache(cache), "DS_RP_MENAGES_COMP_2023_data.csv"),
    fichier_age_detail_extrait = file.path(
      dossier_extrait_cache(cache), "DS_RP_POPULATION_PRINC_2023_data.csv")) {
  if (!dir.exists(dirname(sortie))) dir.create(dirname(sortie), recursive = TRUE)

  # Les trois CSV longs ET la base EPCI parviennent par leurs cibles
  # d'extraction uniques du graphe (#1450 PR2 ; défauts = les chemins
  # extraits du cache) — aucun zip n'est dézipé ici.
  serie <- lire_csv_long(
    chemin_extrait(fichier_serie_historique_extrait,
                  "DS_RP_SERIE_HISTORIQUE_2023_data.csv")
  )
  menages <- lire_csv_long(
    chemin_extrait(fichier_menages_extrait,
                  "DS_RP_MENAGES_COMP_2023_data.csv")
  )
  age <- lire_csv_long(
    chemin_extrait(fichier_age_detail_extrait,
                  "DS_RP_POPULATION_PRINC_2023_data.csv")
  )
  epci <- lire_epci(fichier_epci_extrait)

  brut <- assembler_communes(
    pivoter_serie(serie), pivoter_menages(menages), pivoter_age(age), epci
  )

  # L'étape « filter » documentée (docs/architecture.md) : la jointure EPCI
  # (limitée à la Bretagne) est LE filtre ; filter_bretagne est la garde
  # explicite du schéma — redondante mais défensive, elle coûte une ligne.
  brut <- filter_bretagne(brut)

  readr::write_rds(brut, sortie)
  brut
}

# La construction de la table des territoires de la population -----------------
# Le squelette partagé (squelette_territoires, compute.R) fournit les codes,
# les vrais noms, la hiérarchie et la règle de pluralité départementale ;
# l'agrégateur ajoute SES colonnes d'agrégation (les mesures de population,
# sommées par niveau) — un producteur suivant fournit ses propres colonnes
# sans toucher au squelette.

# colonnes_population : les colonnes de mesure du contrat. Fonction calculée
# à l'appel (règle d'ordre de chargement, issue #1424 S7) : elle dérive de
# COL_POP_DEBUT (population_serie.R, autre fichier), donc aucun objet de
# premier niveau ne la lit au chargement.
colonnes_population <- function() {
  c(
    "population", COL_POP_DEBUT, "population_precedente",
    "superficie_km2", "naissances", "deces",
    "age_lt15", "age_15_24", "age_25_39", "age_40_54",
    "age_55_64", "age_65_79", "age_80_plus",
    "age_lt15_F", "age_15_24_F", "age_25_39_F", "age_40_54_F",
    "age_55_64_F", "age_65_79_F", "age_80_plus_F",
    "age_lt15_M", "age_15_24_M", "age_25_39_M", "age_40_54_M",
    "age_55_64_M", "age_65_79_M", "age_80_plus_M",
    "population_menages", "menages"
  )
}

# agreger_territoires_population : les colonnes de mesure, agrégées par
# niveau de territoire (une ligne par commune = ses propres valeurs ;
# EPCI / département / région = la somme des lignes de leurs communes),
# rejointes sur le squelette partagé par code.
agreger_territoires_population <- function(communes, squelette) {
  # Les colonnes de mesure du contrat + tout millésime POP extra présent
  # dans les communes (population_<année>, #1359) — sommés comme les
  # autres, rien de plus, rien de moins.
  colonnes <- union(
    colonnes_population(),
    grep("^population_[0-9]{4}$", names(communes), value = TRUE))
  base <- communes %>%
    dplyr::mutate(dplyr::across(c(departement, epci), as.character))

  mesures <- dplyr::bind_rows(
    dplyr::select(base, "code", dplyr::all_of(colonnes)),
    base %>%
      dplyr::group_by(epci) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(colonnes), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = epci),
    base %>%
      dplyr::group_by(departement) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(colonnes), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = departement),
    base %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(colonnes), sum),
        .groups = "drop"
      ) %>%
      dplyr::mutate(code = "53")
  )

  dplyr::left_join(squelette, mesures, by = "code")
}

# construire_agregats_population ----------------------------------------------
# Une ligne par territoire (communes + agrégats EPCI / département / région),
# mêmes colonnes partout : le squelette CANONIQUE fourni + les colonnes
# d'agrégation de la population, jointes dessus par code. Issue #1424 S4 (Q5
# option A) : l'univers et la pluralité départementale viennent du
# squelette canonique partagé (cible `squelette_canonique` du graphe,
# population épinglée de la référence) — l'agrégateur ne dérive plus son
# squelette de ses communes avec son propre poids. L'astuce du module
# profond : une fois que chaque territoire est une ligne d'une seule
# table, les builders de ressources v2 s'appliquent uniformément — ils
# n'ont pas à savoir quel type de territoire ils calculent.
construire_agregats_population <- function(communes, squelette) {
  agreger_territoires_population(communes, squelette)
}
