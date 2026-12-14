# agregats_logement_stock ------------------------------------------------------
# Le bloc stock RP de l'ancien bundle habitat (issue #1424 S7 P2) : les quatre
# pivots RP Logements (reshape_rp_logement.R) assemblés en table des communes
# bretonnes — le brut `brut_logement_stock` (construire_brut_logement_stock
# ci-dessous) — puis les colonnes de stock sommées par niveau de territoire
# sur le squelette canonique partagé : la cible `agregats_logement_stock`
# (entrée `logement_stock` de registre_agregats(), ressources_registre.R) via
# construire_agregats_logement_stock. Les blocs DVF (agregats_prix_dvf.R) et
# DPE (agregats_dpe.R) sont des agrégats séparés depuis S7 P2 ; l'extension
# point-par-territoire partagée vit dans etendre_points.R. Les définitions de
# ressources v2 du stock vivent dans ressources_logement_stock.R.
#
# Aucun wrapper de projection des vintages : la table des vintages du stock
# est la projection directe du registre des sources par grappe_couche1
# (`vintages_builder = NULL` au registre, issue #1424 S7 P0).

# construire_brut_logement_stock -------------------------------------------------
# Le brut du stock de logements : délègue au builder RP
# (reshape_rp_logement.R : décompression du cache RP, lecture du long + de
# la base EPCI extraite, pivots, table des communes bretonnes). La base
# EPCI lui parvient par l'argument `fichier_epci_extrait` — le chemin de
# la cible d'extraction unique du graphe (#1450 PR1 : aucun dézipage ici ;
# le défaut rejoue le chemin extrait du cache pour les appels hors graphe).
# Idempotent par construction, comme les builders des sources.
construire_brut_logement_stock <- function(
    cache = "data/raw",
    fichier_epci_extrait = file.path(
      dossier_extrait_cache(cache), "EPCI_au_01-01-2025.xlsx"),
    fichier_logements_extrait = file.path(
      dossier_extrait_cache(cache), "DS_RP_LOGEMENT_PRINC_2023_data.csv")) {
  construire_donnees_brut_rp(
    cache = cache,
    fichier_epci_extrait = fichier_epci_extrait,
    fichier_logements_extrait = fichier_logements_extrait)
}

# La construction de la table des territoires du stock -----------------------
# Le squelette partagé (squelette_territoires, compute.R) fournit les codes,
# les vrais noms, la hiérarchie et la règle de pluralité départementale ;
# l'agrégateur ajoute SES colonnes d'agrégation :
#   - les colonnes de stock RP, sommées par niveau de territoire (le pattern
#     Démographie — les comptes de logements se somment) ;
# Les colonnes issues des points (DVF, DPE) vivent dans leurs agrégats
# séparés (agregats_prix_dvf.R, agregats_dpe.R) depuis S7 P2.

# COLONNES_LOGEMENT_STOCK ---------------------------------------------------------
# Les colonnes de mesure du stock RP, sommées par niveau de territoire.
COLONNES_LOGEMENT_STOCK <- c(
  "logements", "logements_principales", "logements_secondaires",
  "logements_vacants",
  "statut_proprietaire", "statut_hlm", "statut_locataire_prive",
  "statut_loge_gratuit",
  "bati_lt1919", "bati_1919_1945", "bati_1946_1970",
  "bati_1971_1990", "bati_1991_2005", "bati_2006_plus",
  "type_maison", "type_appartement"
)

# agreger_territoires_logement_stock : les comptes RP,
# agrégés par niveau de territoire (même structure que Démographie), rejoints
# sur le squelette partagé par code.
agreger_territoires_logement_stock <- function(communes, squelette) {
  base <- communes %>%
    dplyr::mutate(dplyr::across(c(departement, epci), as.character))

  mesures <- dplyr::bind_rows(
    base[c("code", COLONNES_LOGEMENT_STOCK)],
    base %>%
      dplyr::group_by(epci) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(COLONNES_LOGEMENT_STOCK), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = epci),
    base %>%
      dplyr::group_by(departement) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(COLONNES_LOGEMENT_STOCK), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = departement),
    base %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(COLONNES_LOGEMENT_STOCK), sum),
        .groups = "drop"
      ) %>%
      dplyr::mutate(code = "53")
  )

  dplyr::left_join(squelette, mesures, by = "code")
}

# construire_agregats_logement_stock -------------------------------------------
# Une ligne par territoire (communes + agrégats EPCI / département / région),
# mêmes colonnes partout : le squelette CANONIQUE fourni + les colonnes de
# stock RP sommées par niveau, jointes dessus par code. Issue #1424 S4 (Q5
# option A) : l'univers et la pluralité départementale viennent du squelette
# canonique partagé (cible `squelette_canonique` du graphe) — l'agrégateur ne
# dérive plus son squelette de ses communes avec son propre poids. Une fois
# que chaque territoire est une ligne d'une seule table, les définitions de
# ressources v2 (ressources_logement_stock.R) en tranchent les Cellules
# uniformément.
construire_agregats_logement_stock <- function(communes, squelette) {
  agreger_territoires_logement_stock(communes, squelette)
}
