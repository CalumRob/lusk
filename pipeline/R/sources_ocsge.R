# sources_ocsge ---------------------------------------------------------------
# Les fragments de source OCS-GE (issue #1424 S7 : ex-manifest_milieux.R,
# éclaté par famille de source) : les HUIT archives d'état « surfaces
# artificialisées » et les TROIS patchs correctifs M2, déclarés une seule
# fois pour le registre des sources (sources_registre.R). Le fichier ne fait
# que DÉCLARER les sources ; l'ingestion OCS-GE vit pour l'instant dans
# theme_milieux.R (tranche P5 la rapproche de ce module).
#
# MANIFEST_OCSGE --------------------------------------------------------
# Le fragment OCS-GE (issue #234, amendé par #243 — ADR-0017) : les HUIT
# archives d'état « surfaces artificialisées » du produit millésimé OCS GE
# Artificialisation v2.0 (IGN, Nouvelle Génération) de la Géoplateforme —
# DEUX millésimes par département breton (22 : 2021/2025 · 29 : 2021/2024 ·
# 35 : 2020/2023 · 56 : 2022/2024) — le référentiel ZAN de l'État. L'amendement
# #243 a sorti les QUATRE couches DIFFÉRENTIELLES du manifeste : la couche
# différentielle n'est pas un état (elle ne porte que les CHANGEMENTS — le bug
# flux-et-état documenté dans docs/research/ocs-ge-etat-vs-flux.md) ; le
# produit millésimé porte l'ÉTAT complet — l'attribut `Artif` de chaque
# polygone est le résultat de la méthode officielle en trois étapes (matrice
# de croisement couverture×usage × seuils du décret 2023-1096 × forçage des
# surfaces adjacentes au bâti). La règle « jamais de superposition brute
# OCCUPATION_SOL — la mesure de l'État est lue, jamais re-dérivée » tient
# intégralement. Le nom de fichier suit le motif Géoplateforme vérifié à la
# première livraison réelle (2026-08-09) :
#   OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D0{XX}_{YYYY}-01-01.7z
# et l'URL le motif documenté de l'API de téléchargement :
#   https://data.geopf.fr/telechargement/download/OCSGE-ARTIFICIALISATION/{sub}/{sub}.7z
# La couche d'état dans le GPKG est nommée `artif_{YYYY}_{DD}` (découverte par
# le motif COUCHE_OCSGE_ARTIFICIALISATION, « dérive de la donnée ») ; ses
# attributs : artif (artif / non artif), aire (la surface du polygone en m²,
# EPSG:2154 — le CRS natif du produit) et millesime (l'année de l'état).
# Licence Ouverte 2.0 (les deux jeux data.gouv, ocs-ge et
# ocs-ge-artificialisation). La discipline des fragments : une ligne par source
# (par département × millésime), chaque source garde SA référence (le millésime
# de l'état — le produit millésimé porte SON année, jamais la fin d'une fenêtre
# différentielle) et SA publication (les dates `updated` de l'API
# Géoplateforme, vérifiées 2026-08-09). La couche est livrée en .7z :
# l'extraction est le seam documenté du thème (extraire_gpkg_ocsge,
# theme_milieux.R — aucun extracteur .7z en R, l'étape manuelle documentée,
# testée sur le format zip que R sait écrire).
ligne_ocsge_etat <- function(departement, nom_departement, millesime,
                             date_publication) {
  base <- paste0("OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D0", departement,
                 "_", millesime, "-01-01")
  tibble::tibble(
    id = paste0("ocsge_artificialisation_", departement, "_", millesime),
    source = paste0(
      "IGN — OCS GE « surfaces artificialisées » v2.0 (Nouvelle Génération) — ",
      nom_departement, " (", departement, "), millésime ", millesime
    ),
    url = paste0("https://data.geopf.fr/telechargement/download/",
                 "OCSGE-ARTIFICIALISATION/", base, "/", base, ".7z"),
    fichier = paste0(base, ".7z"),
    vintage = as.character(millesime),
    date_reference = paste0(millesime, "-01-01"),
    date_publication = date_publication,
    licence = "lov2",
    note = paste0(
      "L'ÉTAT artificialisé du produit millésimé OCS GE Artificialisation ",
      "v2.0 (IGN, Nouvelle Génération) pour le département ", departement,
      " au millésime ", millesime, " — la couche `artif_", millesime, "_",
      departement, "` du GPKG Géoplateforme (produit « surfaces ",
      "artificialisées », Licence Ouverte 2.0). Chaque polygone porte ",
      "l'attribut `artif` (artif / non artif) — le résultat COMPLET de la ",
      "méthode officielle en trois étapes (matrice de croisement couverture",
      "×usage, seuils du décret 2023-1096, forçage des surfaces adjacentes au ",
      "bâti) — et `aire`, la surface du polygone en m² (EPSG:2154, le CRS ",
      "natif du produit), plus `millesime` (l'année de l'état, dans la ",
      "donnée). On lit la MESURE de l'État, jamais re-dérivée : les couches ",
      "brutes OCCUPATION_SOL ne sont jamais superposées nous-mêmes. Le DIFF ",
      "est sorti du manifeste (amendement #243, ADR-0017) : la couche ",
      "différentielle n'est pas un état. Livraison .7z via l'API Géoplateforme ",
      "(data.geopf.fr) : l'extraction est l'étape documentée du thème ",
      "(extraire_gpkg_ocsge). Référence : le millésime de l'état (", millesime,
      "-01-01) ; publication : la mise en ligne du fichier (", date_publication,
      ")."
    ),
    mode = "cron",
    type = "fichier"
  )
}

MANIFEST_OCSGE <- dplyr::bind_rows(
  ligne_ocsge_etat("22", "Côtes-d'Armor", 2021, "2025-09-12"),
  ligne_ocsge_etat("22", "Côtes-d'Armor", 2025, "2026-07-03"),
  ligne_ocsge_etat("29", "Finistère", 2021, "2025-03-07"),
  ligne_ocsge_etat("29", "Finistère", 2024, "2026-06-12"),
  ligne_ocsge_etat("35", "Ille-et-Vilaine", 2020, "2026-03-03"),
  ligne_ocsge_etat("35", "Ille-et-Vilaine", 2023, "2026-03-04"),
  ligne_ocsge_etat("56", "Morbihan", 2022, "2025-03-07"),
  ligne_ocsge_etat("56", "Morbihan", 2024, "2026-06-10")
)

# IDS_OCSGE_ARTIFICIALISATION_COURANTS -------------------------------------------
# Les ids des quatre millésimes COURANTS (le plus récent par département) des
# archives ci-dessus — le sous-ensemble que Mobilité consomme pour la clé
# `surface_reseaux_routiers`, sous les ids canoniques `ocsge_artificialisation_*`
# (issue #1424 S2 : les ex-`ocsge_reseaux_*` de Mobilité étaient les mêmes
# archives sous un second jeu d'ids). Une nouvelle édition d'un département
# met à jour cette liste — et le contrat Milieux ci-dessous, qui épingle les
# huit archives, bouge avec elle.
IDS_OCSGE_ARTIFICIALISATION_COURANTS <- c(
  "ocsge_artificialisation_22_2025", "ocsge_artificialisation_29_2024",
  "ocsge_artificialisation_35_2023", "ocsge_artificialisation_56_2024"
)

# MANIFEST_OCSGE_PATCH ---------------------------------------------------------
# Le fragment PATCH CORRECTIF M2 (issue #243, amendement ADR-0017 — la décision
# « appliquer où disponible, mesurer d'abord ») : les TROIS patchs Géoplateforme
# « PATCHCORRECTIF » du millésime INITIAL des départements 22/29/56 (D022 2021,
# D029 2021, D056 2022 — le 35 n'a pas de patch). Le patch recense les anomalies
# détectées dans le millésime M2 (la couche `PATCH_CORR_{DXX}_{YYYY}` du GPKG,
# les colonnes cs_corr / us_corr : la COUVERTURE/USAGE corrigée du polygone,
# « RAS » = aucune correction) — l'outil de traçabilité officiel, jamais
# re-dérivé. La MESURE (2026-08-09, documentée dans theme_milieux.R) : ~20 %
# des polygones du patch INVERTISSENT le statut artif (22 : 19,6 %, 29 : 19,0 %,
# 56 : 24,9 % ; ~16 % / 29 % / 49 % de la surface du patch) — matériel, la
# bascule « au niveau matrice sur ces polygones » est appliquée (le correctif
# cs/us -> artif, approximation documentée). Le patch est livré avec le
# millésime SUIVANT (la publication est celle du M3 — la même date que
# l'archive d'état la plus récente) ; sa référence est le 1er janvier du
# millésime qu'il corrige. La ressource Géoplateforme est le produit OCS GE
# brut (`OCSGE` — le motif `OCS-GE_2-0_PATCHCORRECTIF_GPKG_LAMB93_D0{XX}_{YYYY}
# -01-01.7z`, vérifié 2026-08-10), jamais un téléchargement ad-hoc : les trois
# sources sont PINNÉES dans le manifeste (Licence Ouverte 2.0, mode cron).
ligne_ocsge_patch <- function(departement, nom_departement, millesime,
                              date_publication) {
  base <- paste0("OCS-GE_2-0_PATCHCORRECTIF_GPKG_LAMB93_D0", departement,
                 "_", millesime, "-01-01")
  tibble::tibble(
    id = paste0("ocsge_patch_correctif_", departement),
    source = paste0(
      "IGN — OCS GE « patch correctif » (Nouvelle Génération) — ",
      nom_departement, " (", departement, "), millésime corrigé ", millesime
    ),
    url = paste0("https://data.geopf.fr/telechargement/download/",
                 "OCSGE/", base, "/", base, ".7z"),
    fichier = paste0(base, ".7z"),
    vintage = as.character(millesime),
    date_reference = paste0(millesime, "-01-01"),
    date_publication = date_publication,
    licence = "lov2",
    note = paste0(
      "Le PATCH CORRECTIF OCS GE NG (IGN, Nouvelle Génération) du millésime ",
      millesime, " du département ", departement, " — la couche `PATCH_CORR_D0",
      departement, "_", millesime, "` du GPKG Géoplateforme (produit OCS GE, ",
      "Licence Ouverte 2.0). Le patch recense les anomalies géométriques et ",
      "sémantiques identifiées dans le millésime ", millesime,
      " : chaque polygone porte la couverture/usage CORRIGÉE (cs_corr / ",
      "us_corr, « RAS » = aucune correction). Mesuré 2026-08-09 (voir ",
      "theme_milieux.R) : ~20 % des polygones du patch inversent le statut ",
      "artif (22 : 19,6 % · 29 : 19,0 % · 56 : 24,9 % de la surface du patch) ",
      "— la bascule « au niveau matrice sur ces polygones » (le correctif ",
      "cs/us -> artif) est appliquée au millésime initial du département, en ",
      "approximation DOCUMENTÉE (Méthodes). Le 35 n'a pas de patch. Référence : ",
      "le 1er janvier du millésime corrigé (", millesime, "-01-01) ; ",
      "publication : la livraison avec le millésime suivant (",
      date_publication, ")."
    ),
    mode = "cron",
    type = "fichier"
  )
}

MANIFEST_OCSGE_PATCH <- dplyr::bind_rows(
  ligne_ocsge_patch("22", "Côtes-d'Armor", 2021, "2026-07-03"),
  ligne_ocsge_patch("29", "Finistère", 2021, "2026-06-12"),
  ligne_ocsge_patch("56", "Morbihan", 2022, "2026-06-10")
)
