# theme_milieux ---------------------------------------------------------------
# Le module du thème Milieux (issue #171, ADR-0014) : l'axe terre. La couche 1
# (sources -> intermédiaire territorial large) vit ici : l'ingestion
# CONSOENAF (le manifeste, le reshape m² -> ha, le filtre Bretagne), la
# table des communes (construire_donnees_milieux — l'assembleur, avec
# l'ingestion des états OCS-GE quand les archives sont au cache) et la
# table des territoires (le squelette partagé + agreger_territoires_milieux),
# sortie couche 1b `agregats_milieux` que les builders v2
# (ressources_milieux.R) composent en Formes communes. Sur la règle des
# TROIS HORLOGES (ADR-0014/0017 : la population, les états OCS-GE, la série
# annuelle — nommées séparément, jamais confondues) : la lecture du
# territoire contre sa terre se fait en STOCK à chaque millésime (jamais en
# flux), côté app — aucun rang, aucune classification, aucune Histoire
# n'est calculée ici (#1362 PR3 : le payload classique v1 et la fonction
# d'Histoire sont retirés, derniers de la série ; les faits restent dans
# les agregats).
#
# Ce qui vit ici, ce qui ne vit pas ici :
#   - les fragments de sources du thème (sources_consoenaf.R, sources_rp.R,
#     sources_ocsge.R — la source CONSOENAF + la base des EPCI partagée +
#     la série historique du recensement, source partagée de la population
#     du bracket, #174 ; ex-manifest_milieux.R éclaté par famille en S7 P0) ;
#   - la construction des données : le lecteur du CSV (lire_consoenaf), le
#     reshape (normaliser_consoenaf — l'anomalie d'unité m²/ha, le filtre
#     Bretagne), le lecteur de la population (lire_serie_historique_pop — la
#     fenêtre dérivée des deux millésimes RP les plus récents) et l'assembleur
#     (construire_donnees_milieux — la jointure d'identité sur la base des
#     EPCI partagée, la surface communale surfcom2025 portée telle quelle,
#     jamais convertie, la jointure de population sur la série historique, la
#     consommation de la fenêtre re-sommée sur les annuels) ;
#   - la table des territoires du thème : le squelette PARTAGÉ (squelette_
#     territoires, compute.R) avec le poids du thème — la consommation totale
#     d'ENAF (comme Démographie pèse par la population et Habitat par les
#     logements, Milieux pèse par les hectares consommés) ; la surface
#     s'agrège avec les consommations ;
#   - les vintages du thème (projection directe du registre depuis S7 P0).
# Ce qui N'y vit PAS : aucune modification de la machinerie partagée.

# NOM_FICHIER_SERIE_HISTORIQUE -------------------------------------------------
# Le nom du CSV long de la série historique du recensement DANS le dossier
# extrait du cache (le nom que le zip INSEE fixe). Le builder du thème le lit
# après l'extraction idempotente du zip (la même règle que la base des EPCI) ;
# les tests déposent leur fixture sous ce nom.
NOM_FICHIER_SERIE_HISTORIQUE <- "DS_RP_SERIE_HISTORIQUE_2023_data.csv"

# lire_consoenaf ---------------------------------------------------------------
# Le lecteur du CSV CONSOENAF (conso_com.csv) : tout est lu en chaînes — les
# codes (idcom, iddep, epci25) ne sont jamais des nombres (le 0 de tête des
# codes < 10000), les champs texte du fichier (scot, libdens_aav, littoral,
# abc...) portent des valeurs non numériques (« NC », « out »). La conversion
# des champs de consommation en double se fait au reshape, pas à la lecture.
lire_consoenaf <- function(chemin) {
  readr::read_csv(
    chemin,
    col_types = readr::cols(.default = readr::col_character()),
    show_col_types = FALSE, progress = FALSE
  )
}

# conso_en_m2 -----------------------------------------------------------------
# Le motif des colonnes de consommation diffusées en m² (l'anomalie d'unité,
# ADR-0014) : les annuels naf{AA}art{AA+1} / art{AA}{dest}{AA+1} et les totaux
# de période naf{AA}art{BB} / art{AA}{dest}{BB} (AA, BB = les deux chiffres de
# l'année — 11..25). Les DÉCORS du fichier sont exclus, jamais convertis :
#   - artpop{AA}{BB} / mepart{AA}{BB} / menhab{AA}{BB} : des ratios déjà en
#     ha/hab ou en ha-1 — leur nom commence par « art »/« me » mais ce ne sont
#     pas des consommations en m² ;
#   - artcom1125 : la part de surface communale consommée (un %) ;
#   - surfcom2025 : la surface de la commune (en m² — une mesure du référentiel,
#     jamais divisée) ;
#   - pop*/men*/emp* : les populations/ménages/emplois RP embarqués (jamais
#     convertis — la règle de source de population d'ADR-0014).
conso_en_m2 <- function(noms) {
  noms[grepl("^(naf|art)[0-9]{2}(art|hab|act|mix|rou|fer|inc)[0-9]{2}$", noms)]
}

# lire_serie_historique_pop ----------------------------------------------------
# Le lecteur de la population du bracket (#174) : lit le CSV long de la
# SÉRIE HISTORIQUE du recensement (la source partagée — la même que le thème
# Démographie ; la règle de source d'ADR-0014 : la population vient TOUJOURS
# de là, jamais des champs embarqués de CONSOENAF), ne garde que les lignes
# communes (GEO_OBJECT == "COM") de la mesure résidente (RP_MEASURE == "POP")
# au statut valide (OBS_STATUS == "A" — les doublons K/W tombent), puis
# dérive la FENÊTRE du bracket : les DEUX millésimes RP les plus récents
# présents dans la donnée (aujourd'hui 2017 et 2023). La règle des deux
# horloges (ADR-0014) : la fenêtre n'est JAMAIS codée en dur — elle glisse
# automatiquement quand l'INSEE publie un nouveau recensement dans la série.
# Retourne une ligne par commune : code, pop_debut, pop_fin, millesime_debut,
# millesime_fin (la population de la borne de départ et de la borne de fin).
lire_serie_historique_pop <- function(chemin) {
  if (!file.exists(chemin)) {
    stop("La série historique du recensement est absente du cache extrait (",
         chemin, ") — la source partagée de la population de l'Histoire ",
         "Milieux.", call. = FALSE)
  }
  pop <- lire_csv_long(chemin) %>%
    dplyr::filter(GEO_OBJECT == "COM", RP_MEASURE == "POP",
                  OBS_STATUS == "A") %>%
    dplyr::select(GEO, TIME_PERIOD, OBS_VALUE)

  millesimes <- sort(unique(pop$TIME_PERIOD))
  if (length(millesimes) < 2) {
    stop("La série historique du recensement ne porte pas deux millésimes de ",
         "population — l'Histoire Milieux ne peut pas dériver sa fenêtre.",
         call. = FALSE)
  }
  fenetre <- tail(millesimes, 2)  # les DEUX plus récents, jamais codés en dur

  pop %>%
    dplyr::filter(TIME_PERIOD %in% fenetre) %>%
    dplyr::mutate(
      borne = dplyr::if_else(TIME_PERIOD == fenetre[2], "fin", "debut")
    ) %>%
    tidyr::pivot_wider(id_cols = GEO, names_from = borne,
                       values_from = OBS_VALUE) %>%
    dplyr::rename(code = GEO, pop_debut = debut, pop_fin = fin) %>%
    dplyr::mutate(millesime_debut = fenetre[1], millesime_fin = fenetre[2])
}

# conso_annuelles_fenetre ------------------------------------------------------
# La part du thème côté terre (la règle des deux horloges, #174) : les
# colonnes ANNUELES CONSOENAF dont l'année tombe dans la fenêtre
# [millesime_debut, millesime_fin). Chaque annuel naf{AA}art{AA+1} couvre
# l'ANNÉE {AA} — du 1er janvier {AA} au 1er janvier {AA+1} — et les millésimes
# RP étant des dates au 1er janvier, la fenêtre de terre re-somme la MÊME
# période que la fenêtre de population. Seuls les TOTAUX naf{AA}art{AA+1} sont
# sommés — JAMAIS les colonnes de décomposition art{AA}{dest}{AA+1} (hab, act,
# inc, mix, fer, rou) que le fichier Cerema distribue à côté de chaque total :
# elles somment EXACTEMENT au total, les sommer en plus DOUBLERAIT la
# consommation (le bug #221). Les TOTAUX de période (naf11art25, naf11art21,
# naf21art25...) ne sont JAMAIS sommés : seul est annuel un champ dont la
# deuxième paire d'années suit la première (AA+1 == AA + 1). La fenêtre arrive
# du lecteur de la série historique — jamais une liste d'années codée en dur.
conso_annuelles_fenetre <- function(noms, millesime_debut, millesime_fin) {
  m <- regmatches(noms, regexec(
    "^naf([0-9]{2})art([0-9]{2})$", noms
  ))
  annees <- vapply(m, function(mm) if (length(mm) > 0) mm[[2]] else NA_character_,
                   character(1))
  fins <- vapply(m, function(mm) if (length(mm) > 0) mm[[3]] else NA_character_,
                 character(1))
  annee <- as.integer(annees) + 2000
  fin <- as.integer(fins) + 2000
  noms[!is.na(annee) & fin == annee + 1 &
         annee >= millesime_debut & annee < millesime_fin]
}

# normaliser_consoenaf ----------------------------------------------------------
# LE reshape CONSOENAF : renomme l'identité (idcom -> code, idcomtxt -> nom,
# iddep -> departement, epci25 -> epci, epci25txt -> nom_epci), convertit les
# champs de consommation de m² en hectares (÷ 10 000 — le fichier distribue des
# m², le dictionnaire dit hectares ; la conversion est testée, jamais
# silencieusement trustée) et filtre la Bretagne (22/29/35/56). Une valeur de
# consommation vide reste NA — jamais un 0 inventé. Les décors (ratios, parts,
# surfaces, populations embarquées) passent intacts.
normaliser_consoenaf <- function(table_conso) {
  m2 <- conso_en_m2(names(table_conso))
  table_conso %>%
    dplyr::rename(
      code = idcom, nom = idcomtxt, departement = iddep,
      epci = epci25, nom_epci = epci25txt
    ) %>%
    dplyr::mutate(dplyr::across(dplyr::all_of(m2), ~ as.double(.x) / 10000)) %>%
    filter_bretagne()
}

# construire_donnees_milieux ---------------------------------------------------
# L'acte « trouver la donnée » du thème : lit le CSV CONSOENAF dans le cache,
# le reshape (m² -> ha + Bretagne), JOINT l'identité sur la base des EPCI
# partagée (lire_epci — le référentiel commun des noms réels LIBGEO/LIBEPCI et
# de l'appartenance EPCI/département ; la même règle que Démographie/Habitat :
# l'identité vient du référentiel partagé, jamais des champs embarqués du
# fichier), puis JOINT la population du bracket (#174) sur la SÉRIE
# HISTORIQUE du recensement (la source partagée — la règle de source
# d'ADR-0014, jamais les populations embarquées de CONSOENAF) et calcule la
# consommation de la FENÊTRE (les annuels re-sommés sur les deux millésimes
# dérivés de la série — la règle des deux horloges, jamais codée en dur).
# La table des communes PART DE LA BASE DES EPCI (les 1 202 communes
# bretonnes — le référentiel) : Cerema et la série sont jointes À GAUCHE
# (#1362, preuve données réelles). Le fichier Cerema ne couvre pas toutes
# les communes de la base (Île-de-Sein 29083, sans EPCI, et Île-Molène
# 29084 sur le run réel) : l'ancien inner_join les faisait disparaître de
# TOUTE la table, OCS-GE compris. Une commune hors couverture Cerema
# garde donc sa ligne — identité, population et états OCS-GE comme les
# autres — avec des colonnes de consommation NA *parce que la source ne
# la couvre pas*, et `consoenaf_couvert` FALSE (la présence au fichier,
# jamais la présence d'une valeur : une commune présente à cellules
# vides est couverte, inconnue — TRUE). Une commune de Cerema hors base
# tombe à la jointure gauche, comme avant à l'interne.
# Depuis l'issue #237 (spec #225), amendé par #243 : quand les HUIT archives
# d'état OCS-GE du manifeste sont présentes dans le cache, la table porte EN
# PLUS les états d'artificialisation par commune (artif_m2 / artif_m3 + les
# millésimes OCS-GE — flux_net a quitté la table avec les différentielles) —
# le raccord construire_ocsge_milieux (le référentiel géométrique partagé
# communes_limites.geojson, la même source que Mobilité).
# Archives absentes -> la table de base inchangée (le chemin rétro-compatible).
# Persiste la table des communes sous data/processed/milieux/ (idempotent,
# comme les builders des sources) et la retourne — la forme que
# construire_territoires_milieux consomme.
construire_donnees_milieux <- function(cache = "data/raw",
                                       sortie = "data/processed/milieux/consoenaf_communes.rds") {
  extrait <- dossier_extrait_cache(cache)
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)

  # la base des EPCI est partagée entre les thèmes : le manifeste du thème la
  # télécharge, on l'extrait ici (idempotent) pour lire l'identité des communes
  zip_epci <- MANIFEST_EPCI$fichier[[1L]]
  suppressWarnings(
    utils::unzip(file.path(cache, zip_epci), exdir = extrait, overwrite = FALSE)
  )

  # la série historique du recensement est partagée entre les thèmes (le même
  # id/URL que Démographie) : le manifeste du thème la télécharge, on l'extrait
  # ici (idempotent) pour lire la population du bracket — la fenêtre dérive
  # des deux millésimes RP les plus récents de la donnée (la règle des deux
  # horloges, ADR-0014)
  zip_serie <- MANIFEST_SERIE_HISTORIQUE$fichier[[1L]]
  suppressWarnings(
    utils::unzip(file.path(cache, zip_serie), exdir = extrait, overwrite = FALSE)
  )
  serie <- lire_serie_historique_pop(file.path(extrait, NOM_FICHIER_SERIE_HISTORIQUE))

  conso <- normaliser_consoenaf(
    lire_consoenaf(file.path(cache, "conso-com.csv"))
  )
  base_epci <- lire_epci(file.path(extrait, "EPCI_au_01-01-2025.xlsx"))

  # la consommation de la fenêtre : les annuels CONSOENAF dont l'année tombe
  # dans [millesime_debut, millesime_fin) — sommés par commune (une valeur NA
  # rend le total NA : un total incomplet n'est jamais publié comme complet ;
  # une fenêtre sans annuel mesure zéro consommation — jamais un 0 inventé)
  annuelles <- conso_annuelles_fenetre(
    conso_en_m2(names(conso)),
    millesime_debut = serie$millesime_debut[1],
    millesime_fin = serie$millesime_fin[1]
  )
  if (length(annuelles) > 0) {
    conso$conso_fenetre <- rowSums(conso[annuelles], na.rm = FALSE)
  } else {
    conso$conso_fenetre <- 0
  }

  colonnes_conso <- conso_en_m2(names(conso))
  # Les seules colonnes Cerema de la table (l'identité vient de la base,
  # jamais des champs embarqués du fichier) : la surface communale
  # (surfcom2025, porté tel quel) + les consommations converties + la
  # consommation de fenêtre. Jointes à gauche sur la base : une commune
  # absente du fichier garde NA partout ici — jamais un 0 inventé.
  conso_cerema <- conso %>%
    dplyr::transmute(
      code = code,
      surfcom2025 = as.double(surfcom2025),
      dplyr::across(dplyr::all_of(colonnes_conso), ~ .x),
      conso_fenetre = conso_fenetre
    )

  communes <- base_epci %>%
    dplyr::transmute(
      code = CODGEO,
      nom = LIBGEO,
      departement = DEP,
      epci = EPCI,
      nom_epci = LIBEPCI,
      # la couverture de la source Cerema (#1362) : TRUE ssi la commune est
      # PRÉSENTE au fichier (après le filtre Bretagne du reshape) — la
      # distinction « hors couverture » / « inconnue dans la source » que
      # l'agrégation consomme (agreger_territoires_milieux).
      consoenaf_couvert = CODGEO %in% conso$code
    ) %>%
    dplyr::left_join(conso_cerema, by = "code") %>%
    dplyr::left_join(serie, by = "code") %>%
    dplyr::transmute(
      code = code,
      nom = nom,
      departement = departement,
      epci = epci,
      nom_epci = nom_epci,
      consoenaf_couvert = consoenaf_couvert,
      # la surface communale : le champ surfcom2025 du fichier, une MESURE du
      # référentiel en m² — portée telle quelle, jamais convertie (le décor,
      # ADR-0014) ; elle s'agrège avec les consommations (le dénominateur
      # de la part de surface v2, #172/#1362).
      surfcom2025 = surfcom2025,
      dplyr::across(dplyr::all_of(colonnes_conso), ~ .x),
      # les colonnes du bracket (#174) : la consommation de la fenêtre
      # (re-sommée sur les annuels) et les populations aux deux bornes de la
      # série historique
      conso_fenetre = conso_fenetre,
      pop_debut = pop_debut,
      pop_fin = pop_fin,
      millesime_debut = millesime_debut,
      millesime_fin = millesime_fin
    )

  # les états OCS-GE (issue #237, spec #225, amendé par #243) : quand les HUIT
  # archives d'état du manifeste sont présentes dans le cache, la table des
  # communes porte les états d'artificialisation par commune (artif_m2 /
  # artif_m3 en m² — l'unité native de l'ingestion — et les millésimes
  # OCS-GE renommés
  # millesime_ocsge_debut/fin, la collision de noms avec la population résolue
  # dans rattacher_ocsge_communes). Archives absentes -> la table de base
  # inchangée (le chemin rétro-compatible).
  if (archives_ocsge_presentes(cache)) {
    communes <- construire_ocsge_milieux(cache, communes, sortie)
  }

  if (!dir.exists(dirname(sortie))) dir.create(dirname(sortie), recursive = TRUE)
  readr::write_rds(communes, sortie)
  communes
}

# L'ingestion OCS-GE (issue #234, amendée par #243) -----------------------------
# Les états d'artificialisation OCS-GE entrent dans le pipeline sur la MÊME
# forme que CONSOENAF — manifeste -> lecteur -> normalisation -> agrégation —
# avec TROIS fonctions pures (lecteur / normalisation / agrégation), testées
# sur un petit GPKG de fixture (jamais de réseau dans la boucle de test). La
# source : les HUIT archives millésimées « surfaces artificialisées » du
# produit OCS GE Artificialisation v2.0 de la Géoplateforme (DEUX millésimes
# par département breton, MANIFEST_OCSGE) — le référentiel ZAN de
# l'État. Depuis l'amendement #243 (ADR-0017), le DIFF est sorti : les couches
# différentielles `zan_evol_*` ne portent QUE les changements — le bug
# flux-et-état documenté dans docs/research/ocs-ge-etat-vs-flux.md — et
# l'ÉTAT est lu dans le produit millésimé, dont chaque polygone porte le
# statut d'artificialisation complet :
#   - Artif             : le statut d'artificialisation du polygone
#     (caractères « artif » / « non artif » — le résultat COMPLET de la
#     méthode officielle en trois étapes : matrice de croisement couverture
#     × usage × seuils du décret 2023-1096 × forçage des surfaces adjacentes
#     au bâti, jamais re-dérivé d'une superposition brute OCCUPATION_SOL) ;
#   - Aire               : la superficie du polygone en m² (EPSG:2154 — le CRS
#     natif du produit) ;
#   - Millesime          : l'année de l'état, DANS la donnée (la fenêtre
#     dérive de la donnée — jamais codée en dur).
# (Descriptif de contenu IGN Doc_artif.pdf + la forme réelle vérifiée à la
# première livraison 2026-08-09 — la source primaire.) La livraison
# Géoplateforme est un .7z (aucun extracteur .7z en R — ni le paquet
# `archive`, ni un binaire 7-Zip) : le seam d'extraction
# (extraire_gpkg_ocsge) est l'étape DOCUMENTÉE avant le lecteur, testée sur le
# format zip que R sait écrire.
#
# PATCH CORRECTIF M2 (22/29/56 — amendement #243) : mesuré le 2026-08-09 sur
# les trois patchs Géoplateforme « PATCHCORRECTIF » du millésime M2 (D022
# 2021, D029 2021, D056 2022 — la couche PATCH_CORR_*, les colonnes cs_corr /
# us_corr « RAS » = pas de correction) : ~20 % des polygones du patch
# inversent le statut artif (22 : 2 001/10 187 = 19,6 %, 29 : 1 674/8 797 =
# 19,0 %, 56 : 2 002/8 029 = 24,9 % ; ~16 % / 29 % / 49 % de la surface du
# patch). C'est MATÉRIEL (l'hypothèse « ~0 » de l'amendement ne tient pas) —
# la bascule « au niveau matrice sur ces polygones » (le correctif cs/us ->
# artif) est APPLIQUÉE par le présent run (appliquer_patch_correctif — la
# matrice officielle transcrite, statut_artif_matrice), en approximation
# DOCUMENTÉE (Méthodes) : l'impact au niveau communal est borné (~0,3-2 % de
# la surface artificialisée M2 des trois départements — la plupart des
# anomalies sont bien intra-classe ; le 35 n'a pas de patch). Les trois
# sources du patch sont PINNÉES dans le manifeste (jamais un téléchargement
# ad-hoc). La MESURE reproduite à l'identique par la transcription : 2001 /
# 10187 (22), 1674 / 8797 (29), 2002 / 8029 (56).

# COUCHE_OCSGE_ARTIFICIALISATION ----------------------------------------------
# Le MOTIF du nom de la couche dans le GPKG Géoplateforme du produit
# millésimé « surfaces artificialisées » — « artif_{YYYY}_{DD} » (l'année de
# l'état et le département). Confirmé à la première livraison réelle
# (2026-08-09) : la couche du GPKG d'état porte le millésime et le département
# dans son nom. Le nom dérive de LA DONNÉE : le lecteur DISCOUVRE la couche
# par ce motif parmi les couches disponibles, et échoue bruyamment en les
# listant si le motif ne correspond à rien (une dérive du produit doit être
# visible, pas silencieuse).
COUCHE_OCSGE_ARTIFICIALISATION <- "^artif_"

# IDS_OCSGE_ARTIFICIALISATION --------------------------------------------------
# Les ids des huit archives d'état OCS-GE dans le manifeste du thème — l'ordre
# de construction (le builder les lit dans cet ordre, l'ordre du manifeste :
# département puis millésime).
IDS_OCSGE_ARTIFICIALISATION <- c(
  "ocsge_artificialisation_22_2021", "ocsge_artificialisation_22_2025",
  "ocsge_artificialisation_29_2021", "ocsge_artificialisation_29_2024",
  "ocsge_artificialisation_35_2020", "ocsge_artificialisation_35_2023",
  "ocsge_artificialisation_56_2022", "ocsge_artificialisation_56_2024"
)

# COUCHE_OCSGE_PATCH_CORRECTIF -------------------------------------------------
# Le MOTIF du nom de la couche dans le GPKG Géoplateforme du patch correctif —
# « PATCH_CORR_{DXX}_{YYYY} » (le département et le millésime corrigé).
# Confirmé à la livraison réelle (2026-08-10) : la couche du GPKG patch porte
# le motif. Le nom dérive de LA DONNÉE : le lecteur DISCOUVRE la couche par ce
# motif parmi les couches disponibles, et échoue bruyamment en les listant si
# le motif ne correspond à rien.
COUCHE_OCSGE_PATCH_CORRECTIF <- "^PATCH_CORR_"

# IDS_OCSGE_PATCH_CORRECTIF ----------------------------------------------------
# Les ids des TROIS patchs correctifs M2 dans le manifeste du thème (issue
# #243, amendement ADR-0017) : les patchs du millésime INITIAL des
# départements 22/29/56 (le 35 n'a pas de patch). L'ordre de construction.
IDS_OCSGE_PATCH_CORRECTIF <- c(
  "ocsge_patch_correctif_22", "ocsge_patch_correctif_29",
  "ocsge_patch_correctif_56"
)

# lire_patch_correctif ----------------------------------------------------------
# Le LECTEUR (pur) du PATCH CORRECTIF (issue #243) : le GPKG Géoplateforme ->
# les polygones du patch, TELS QUELS (les colonnes officielles — on ne
# re-dérive rien). La couche est lue sous COUCHE_OCSGE_PATCH_CORRECTIF ; une
# couche absente échoue bruyamment en nommant les couches disponibles (une
# dérive du produit doit être visible, pas silencieuse).
lire_patch_correctif <- function(chemin,
                                 couche = COUCHE_OCSGE_PATCH_CORRECTIF) {
  if (!file.exists(chemin)) {
    stop("Le GPKG PATCH CORRECTIF est absent : ", chemin, call. = FALSE)
  }
  disponibles <- sf::st_layers(chemin)$name
  candidates <- disponibles[grepl(couche, disponibles)]
  if (length(candidates) != 1L) {
    stop("Le GPKG ", basename(chemin), " doit porter EXACTEMENT une couche du ",
         "motif « ", couche, " » (le patch correctif Géoplateforme — trouvées : ",
         length(candidates), ") — couches disponibles : ",
         paste(disponibles, collapse = ", "), ".", call. = FALSE)
  }
  sf::st_read(chemin, layer = candidates, quiet = TRUE)
}

# statut_artif_matrice -----------------------------------------------------------
# La MATRICE de croisement couverture × usage de la méthode officielle
# d'artificialisation (transcrite du Méthodo_artif.pdf / la fiche du Ministère
# — la source primaire de l'attribut `artif` des couches d'état, jamais
# re-dérivée d'une superposition brute OCCUPATION_SOL). Le statut « brut » d'un
# couple (cs, us) :
#   - une couverture de la classe « surface anthropisée » (CS1.*) est
#     artificialisée, SAUF les « zones à matériaux minéraux » (CS1.1.2.1) à
#     usage « activités d'extraction » (US1.3 — les carrières) ;
#   - une couverture de « végétation non ligneuse » (CS2.2.1 herbacées /
#     CS2.2.2 autres non ligneuses) est artificialisée sous un usage du bâti,
#     des réseaux ou des transitions (US2 résidentiel · US235 mixte · US3
#     production secondaire · US5 tertiaire · US4.* transports · US6.1/US6.2
#     transitions/abandonnées — les verts urbains attachés au bâti comptent) ;
#   - tout le reste est non artificialisé.
# C'est LA règle qui décide du statut CORRIGÉ d'un polygone du patch correctif
# (la bascule « au niveau matrice », issue #243). La transcription est validée
# contre la mesure documentée (2026-08-09) : 22 : 2001/10187 = 19,6 % de
# polygones inversés · 29 : 1674/8797 = 19,0 % · 56 : 2002/8029 = 24,9 % — les
# chiffres de l'amendement, reproduits à l'identique.
statut_artif_matrice <- function(cs, us) {
  cs <- as.character(cs)
  us <- as.character(us)
  ifelse(
    grepl("^CS1", cs) & !(cs == "CS1.1.2.1" & us == "US1.3"), "artif",
    ifelse(
      cs %in% c("CS2.2.1", "CS2.2.2") &
        (grepl("^US4", us) |
           us %in% c("US2", "US235", "US3", "US5", "US6.1", "US6.2")),
      "artif", "non artif"
    )
  )
}

# appliquer_patch_correctif ------------------------------------------------------
# L'APPLICATION du patch correctif M2 (issue #243, amendement ADR-0017 — la
# décision « appliquer où disponible, mesurer d'abord ») : le patch recense les
# anomalies du millésime initial ; la MESURE (2026-08-09) a montré que ~20 %
# des polygones du patch INVERTISSENT le statut artif (22 : 19,6 % · 29 :
# 19,0 % · 56 : 24,9 % ; ~16 % / 29 % / 49 % de la surface du patch) — la
# bascule « au niveau matrice sur ces polygones » est appliquée, en
# approximation DOCUMENTÉE (Méthodes). Pour chaque polygone du patch :
#   - le couple CORRIGÉ : cs_corr/us_corr (« RAS » = la valeur d'origine du
#     polygone parent — une correction partielle laisse l'autre composante
#     intacte) ;
#   - le statut CORRIGÉ : la matrice officielle (statut_artif_matrice) ;
#   - l'INVERSION : le statut corrigé diffère du statut de l'archive (le statut
#     du polygone PARENT de la couche d'état, référencé par id_ocs = id) ;
#   - la correction au niveau matrice : sur la surface du polygone du patch,
#     la valeur artificialisée corrigée (sa surface géométrique si le statut
#     corrigé est « artif », 0 sinon) REMPLACE la part de la mesure officielle
#     du parent (aire × surface_du_patch / surface_du_parent — la répartition
#     au prorata de la géométrie). Sans inversion, la valeur de l'archive fait
#     foi (aucun changement).
# Retourne le DELTA (m²) par polygone de la couche d'état, dans SON ordre (le
# delta total des polygones du patch référençant le même parent) — la valeur
# artificialisée du parent corrigé = sa mesure officielle + le delta. La
# géométrie EST la source de la surface des subdivisions (le patch ne porte
# pas de mesure officielle `aire` — l'approximation documentée). Un polygone
# du patch qui ne référence AUCUN polygone de l'état échoue fort (une dérive
# de couche, jamais silencieuse).
appliquer_patch_correctif <- function(etat, patch) {
  if (!inherits(etat, "sf") || !inherits(patch, "sf")) {
    stop("etat et patch doivent être des objets sf.", call. = FALSE)
  }
  if (!"id" %in% names(etat) || !"id_ocs" %in% names(patch)) {
    stop("La couche d'état doit porter `id` et le patch `id_ocs` (le lien ",
         "polygone du patch -> polygone parent de l'état).", call. = FALSE)
  }
  patch <- sf::st_make_valid(patch)
  etat <- sf::st_make_valid(etat)
  parea <- as.numeric(sf::st_area(patch))
  earea <- as.numeric(sf::st_area(etat))
  parent <- data.frame(
    id = as.character(etat$id),
    artif = as.character(etat$artif),
    aire = as.numeric(etat$aire),
    earea = earea,
    stringsAsFactors = FALSE
  )
  # le couple CORRIGÉ : « RAS » -> la valeur d'origine (une correction
  # partielle laisse l'autre composante intacte)
  cs_res <- ifelse(as.character(patch$cs_corr) == "RAS" |
                     is.na(patch$cs_corr),
                   as.character(patch$code_cs), as.character(patch$cs_corr))
  us_res <- ifelse(as.character(patch$us_corr) == "RAS" |
                     is.na(patch$us_corr),
                   as.character(patch$code_us), as.character(patch$us_corr))
  p <- data.frame(
    id = as.character(patch$id_ocs),
    corr = statut_artif_matrice(cs_res, us_res),
    parea = parea,
    stringsAsFactors = FALSE
  )
  m <- merge(p, parent, by = "id", all.x = TRUE)
  if (any(is.na(m$artif))) {
    stop("Le patch correctif référence ", sum(is.na(m$artif)),
         " polygone(s) de la couche d'état introuvable(s) (id_ocs -> id) — ",
         "la couche a dérivé.", call. = FALSE)
  }
  # la part de l'archive sur la surface du patch : la mesure officielle du
  # parent répartie au prorata de la surface géométrique du patch
  m$archive_share <- ifelse(m$artif == "artif", m$aire * m$parea / m$earea, 0)
  # la bascule au niveau matrice : sur les polygones qui INVERTISSENT le
  # statut, la valeur corrigée remplace la part de l'archive
  m$inversion <- m$artif != m$corr
  m$corr_value <- ifelse(m$inversion,
                         ifelse(m$corr == "artif", m$parea, 0),
                         m$archive_share)
  m$delta <- m$corr_value - m$archive_share
  deltas <- stats::aggregate(delta ~ id, data = m, sum)
  idx <- match(as.character(etat$id), deltas$id)
  # un polygone d'état NON référencé par le patch garde delta 0 (jamais NA —
  # la somme de l'état ne doit pas être empoisonnée)
  ifelse(is.na(idx), 0, deltas$delta[idx])
}

# lire_ocsge_artificialisation --------------------------------------------------
# Le LECTEUR (pur) : le GPKG Géoplateforme -> les polygones longs de la couche
# d'état, TELS QUELS (les colonnes officielles — on ne re-dérive rien).
# La couche est lue sous COUCHE_OCSGE_ARTIFICIALISATION ; une couche absente
# échoue bruyamment en nommant les couches disponibles (une dérive du produit
# doit être visible, pas silencieuse).
lire_ocsge_artificialisation <- function(chemin,
                                         couche = COUCHE_OCSGE_ARTIFICIALISATION) {
  if (!file.exists(chemin)) {
    stop("Le GPKG OCS-GE est absent : ", chemin, call. = FALSE)
  }
  disponibles <- sf::st_layers(chemin)$name
  # La couche est DISCOUVERTE par le motif (« artif_{YYYY}_{DD} » — le nom
  # dérive de la donnée, jamais codé en dur) : exactement une couche doit
  # correspondre, sinon échec bruyant listant les couches disponibles.
  candidates <- disponibles[grepl(couche, disponibles)]
  if (length(candidates) != 1L) {
    stop("Le GPKG ", basename(chemin), " doit porter EXACTEMENT une couche du ",
         "motif « ", couche, " » (l'état artificialisé Géoplateforme — ",
         "trouvées : ", length(candidates), ") — couches disponibles : ",
         paste(disponibles, collapse = ", "), ".", call. = FALSE)
  }
  sf::st_read(chemin, layer = candidates, quiet = TRUE)
}

# normaliser_ocsge_artificialisation -------------------------------------------
# La NORMALISATION (pure) : la couche d'état officielle -> les mesures en m²
# (EPSG:2154). Le millésime dérive de LA DONNÉE : la colonne `millesime` de la
# couche (jamais codé en dur — la même fonction lit n'importe quel millésime).
# Par polygone :
#   - artif    : la surface (m²) artificialisée du polygone — l'attribut
#     officiel `aire` si le statut `artif` vaut « artif », 0 sinon (la MESURE
#     de l'État est lue, jamais re-dérivée de la géométrie — un polygone
#     « non artif » ne compte pas, c'est le résultat officiel) ;
#   - aire_m2  : la surface du polygone en m², calculée par sf::st_area APRÈS
#     projection EPSG:2154 (le produit est livré en LAMB93 ; la projection est
#     une garantie, pas une hypothèse) — le dénominateur de la pondération ;
#   - millesime : l'année de l'état, lue dans la colonne `millesime`.
# Le produit réel (vérifié à la première livraison, 2026-08-09) porte les
# colonnes en MINUSCULES — artif, aire, millesime — et les statuts « artif » /
# « non artif » : c'est LA forme lue, jamais l'hypothèse capitalisée du
# Doc_artif.pdf. L'intégrité de la couche est vérifiée (un fichier qui dérive
# échoue fort) : les statuts ne valent que « artif » / « non artif », la
# surface `aire` est positive, le millésime est unique. La géométrie est
# rendue valide (le motif des autres lecteurs géométriques du pipeline).
normaliser_ocsge_artificialisation <- function(etat) {
  if (!inherits(etat, "sf")) {
    stop("La couche OCS-GE doit être un objet sf (lire_ocsge_artificialisation).",
         call. = FALSE)
  }
  if (!"artif" %in% names(etat)) {
    stop("La couche d'état OCS-GE doit porter la colonne `artif` (artif / ",
         "non artif).", call. = FALSE)
  }
  if (!"aire" %in% names(etat)) {
    stop("La couche d'état OCS-GE doit porter la colonne `aire` (la surface ",
         "du polygone en m², EPSG:2154).", call. = FALSE)
  }
  if (!"millesime" %in% names(etat)) {
    stop("La couche d'état OCS-GE doit porter la colonne `millesime` (l'année ",
         "de l'état, dans la donnée).", call. = FALSE)
  }
  statuts <- unique(as.character(etat$artif))
  if (!all(statuts %in% c("artif", "non artif"))) {
    stop("artif doit valoir « artif » ou « non artif » — la couche a dérivé.",
         call. = FALSE)
  }
  surf <- as.numeric(etat$aire)
  if (any(surf < 0, na.rm = TRUE) || any(is.na(surf))) {
    stop("aire doit être positive et présente (la superficie du polygone en ",
         "m²) — la couche a dérivé.", call. = FALSE)
  }
  millesimes <- unique(etat$millesime)
  if (length(millesimes) != 1L) {
    stop("La couche d'état OCS-GE doit porter UN SEUL millésime (la colonne ",
         "`millesime` — trouvés : ", paste(millesimes, collapse = ", "),
         ") — la couche a dérivé.", call. = FALSE)
  }
  geometrie <- sf::st_transform(sf::st_geometry(etat), 2154)
  geometrie <- sf::st_make_valid(geometrie)
  sf::st_sf(
    artif = ifelse(as.character(etat$artif) == "artif", surf, 0),
    aire_m2 = as.numeric(sf::st_area(geometrie)),
    millesime = as.integer(millesimes[1]),
    geometry = geometrie
  )
}

# agreger_artificialisation_communes -------------------------------------------
# L'AGRÉGATION (pure) : l'intersection PONDÉRÉE PAR LA SURFACE des polygones
# d'état avec les limites communales -> une ligne par (commune × millésime) :
#   code · artif · millesime
# Un polygone entièrement DANS une commune lui donne sa pleine mesure ; un
# polygone qui TRAVERSE la frontière donne à A et B leurs tranches pondérées
# par la surface — la mesure OFFICIELLE du polygone (artif, en m² — la surface
# artificialisée du polygone, 0 pour un « non artif ») est répartie au prorata
# de la partie de SA géométrie (aire_m2) tombant dans chaque commune. Un
# polygone hors de toutes les communes tombe (aucune commune ne le porte). Le
# millésime est porté par commune (les polygones d'une commune viennent de
# l'archive de SON département × SON millésime — la table reste honnête si
# jamais deux millésimes se croisaient : deux lignes). La géométrie n'est pas
# publiée : la sortie est une table plate (le contrat de la table des
# territoires).
agreger_artificialisation_communes <- function(etat, communes) {
  if (!inherits(etat, "sf") || !inherits(communes, "sf")) {
    stop("etat et communes doivent être des objets sf.", call. = FALSE)
  }
  if (!"code" %in% names(communes)) {
    stop("La couche des communes doit porter la colonne `code` (INSEE).",
         call. = FALSE)
  }
  etat <- etat[etat$aire_m2 > 0, ]  # un polygone de surface nulle ne porte rien
  etat <- sf::st_make_valid(etat)
  communes <- sf::st_make_valid(communes)
  if (sf::st_crs(etat) != sf::st_crs(communes)) {
    communes <- sf::st_transform(communes, sf::st_crs(etat))
  }
  # l'avertissement « attribute variables are assumed to be spatially constant »
  # est le comportement ATTENDU ici : les mesures du polygone sont constantes
  # sur toutes ses tranches (c'est ce que la pondération répartit)
  pieces <- suppressWarnings(
    sf::st_intersection(etat, communes["code"])
  )
  pieces$part <- as.numeric(sf::st_area(pieces)) / pieces$aire_m2
  pieces$artif <- pieces$artif * pieces$part
  pieces <- sf::st_drop_geometry(pieces)
  pieces %>%
    dplyr::group_by(code, millesime) %>%
    dplyr::summarise(
      artif = sum(artif),
      .groups = "drop"
    )
}

# chemin_gpkg_extrait -----------------------------------------------------------
# Le GPKG extrait attendu d'une archive dans le dossier d'extraction : le
# même « stem » que l'archive (le nom de la sous-ressource Géoplateforme),
# cherché en récursif sur le CHEMIN COMPLET — la livraison réelle dépose le
# GPKG dans un DOSSIER nommé d'après le stem (le dossier porte le contrat, pas
# le nom du fichier : « OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D0{XX}_{YYYY}
# -01-01/artif_{YYYY}_{XX}.gpkg », vérifié à la première livraison 2026-08-08).
# Retourne le chemin, ou NA si aucun GPKG ne correspond.
chemin_gpkg_extrait <- function(extrait, archive) {
  stem <- tools::file_path_sans_ext(basename(archive))
  candidats <- list.files(extrait, pattern = "[.]gpkg$",
                          recursive = TRUE, full.names = TRUE)
  correspond <- candidats[grepl(stem, candidats, fixed = TRUE)]
  if (length(correspond) > 0) correspond[1] else NA_character_
}

# extraire_gpkg_ocsge -----------------------------------------------------------
# Le SEAM d'extraction des livraisons OCS-GE (le format Géoplateforme est le
# .7z ; le paquet `archive` n'est pas dans renv.lock et aucun binaire 7-Zip
# n'est sur le chemin — l'extraction .7z ne peut pas être faite en R sans
# nouvelle dépendance). DÉCISION issue #234 : le seam le plus petit, documenté
# et testé.
#   - le GPKG déjà extrait dans le dossier (peu importe le format d'archive) :
#     réutilisé tel quel — idempotent, y compris pour le .7z dont l'extraction
#     manuelle documentée a déjà été faite (un .7z ré-extrait à chaque run ne
#     le serait pas de toute façon) ;
#   - un .zip : extrait avec utils::unzip (ce que R sait faire sans dépendance
#     — le format du FIXTURE de test) ;
#   - un .7z SANS GPKG déjà extrait : échoue bruyamment avec l'étape manuelle
#     documentée (7-Zip vers le dossier d'extraction), jamais silencieusement.
# Le GPKG extrait est cherché par stem (chemin_gpkg_extrait) : le nom de la
# sous-ressource Géoplateforme est le contrat, pas la disposition dans
# l'archive (qui peut contenir un dossier).
extraire_gpkg_ocsge <- function(archive, extrait) {
  if (!file.exists(archive)) {
    stop("L'archive OCS-GE est absente du cache : ", archive, call. = FALSE)
  }
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)
  deja <- chemin_gpkg_extrait(extrait, archive)
  if (!is.na(deja)) return(deja)  # déjà extraite (zip OU .7z manuel) — idempotent
  ext <- tools::file_ext(archive)
  if (ext == "zip") {
    suppressWarnings(utils::unzip(archive, exdir = extrait, overwrite = FALSE))
    deja <- chemin_gpkg_extrait(extrait, archive)
    if (is.na(deja)) {
      stop("L'archive ", basename(archive), " ne contient aucun GPKG après ",
           "extraction.", call. = FALSE)
    }
    return(deja)
  }
  if (ext == "7z") {
    stop(paste0(
      "L'extraction du .7z ", basename(archive), " nécessite l'étape MANUELLE ",
      "documentée : aucun extracteur .7z n'est disponible en R (le paquet ",
      "`archive` n'est pas dans renv.lock, aucun binaire 7-Zip sur le ",
      "chemin). Extraire le GPKG (7-Zip ou équivalent) vers : ", extrait,
      " — le GPKG doit porter le même nom de base que l'archive. Le seam est ",
      "testé sur le format zip que R sait écrire (issue #234)."
    ), call. = FALSE)
  }
  stop("Format d'archive OCS-GE inconnu : .", ext, call. = FALSE)
}

# decouper_id_ocsge -------------------------------------------------------------
# Le (département, millésime) d'un id du manifeste OCS-GE (le format des
# archives d'état `ocsge_artificialisation_{dep}_{millesime}`) — le parse
# UNIQUE des ids, le même pour la boucle de construction et le bloc des bornes
# (issue #243, point 3 de la revue) : jamais deux regex divergentes qui
# dériveraient l'une de l'autre. Un id hors format échoue fort (la regex ne
# matche pas -> NA -> le contrat du builder l'attrape).
decouper_id_ocsge <- function(ids) {
  tibble::tibble(
    id = ids,
    departement = sub("^ocsge_artificialisation_([0-9]{2})_.*$", "\\1", ids),
    millesime = as.integer(sub("^ocsge_artificialisation_[0-9]{2}_([0-9]{4})$",
                               "\\1", ids))
  )
}

# construire_donnees_ocsge ------------------------------------------------------
# L'acte « trouver la donnée » OCS-GE du thème (le pendant de
# construire_donnees_milieux pour les états d'artificialisation, #234, amendé
# par #243) : pour CHAQUE archive d'état du manifeste (les huit — deux
# millésimes × quatre départements), extrait l'archive du cache (data/raw — la
# convention du pipeline, jamais un nouveau dossier), lit le GPKG extrait,
# normalise (le millésime dérive de LA DONNÉE — la colonne `millesime` de la
# couche — et doit concorder avec le millésime épinglé à l'id du manifeste :
# un fichier qui dérive échoue fort), puis agrège contre les LIMITES COMMUNALES
# fournies (la couche des communes — le code INSEE dans la colonne `code`).
# L'agrégation par archive produit une ligne par (commune × millésime) ; le
# builder PIVOTE les deux millésimes de chaque département en artif_m2 /
# artif_m3 (la borne M2 = le millésime le plus ancien du département, M3 = le
# plus récent — dérivé des ids du manifeste, jamais codé en dur) et porte les
# millésimes sous LEUR PROPRE NOM (millesime_ocsge_debut/fin — la collision de
# noms avec les millésimes RP de la population est résolue ici, avant la
# jointure). flux_net a QUITTÉ la table (le DIFF est sorti — amendement #243).
# Persiste la table par commune sous data/processed/milieux/ (idempotent) et
# la retourne. Le RACCORD des états OCS-GE dans la table des communes du thème
# (les deux horloges de population) est la suite de la spec (#225).
#
# L'AGRÉGATION est découpée PAR DÉPARTEMENT (vérifié à la première livraison
# réelle, 2026-08-08) : chaque archive est découpée par département — mais les
# communes LIMITROPHES reçoivent des polygones résiduels de l'archive du
# département VOISIN (des slivers de livraison, ~0,1–0,3 m² — la frontière
# communale n'est pas la frontière de découpe du fichier). La règle de la spec
# est la fenêtre PAR DÉPARTEMENT : les états d'une commune viennent des
# archives de SON département (le couple M2→M3 épinglé au manifeste). Agrégée
# sans filtre, une commune limitorphe porterait les états du département voisin
# (des polygones d'état tombés dans son quartier) — deux fenêtres qui cassent
# le contrat une-ligne-par-commune (le bug réel découvert par #243). Le filtre
# est l'alignement archive → communes de SON département
# (code_insee_du_departement, la colonne du référentiel Admin Express).
construire_donnees_ocsge <- function(cache = "data/raw",
                                     communes,
                                     sortie = "data/processed/milieux/ocsge_communes.rds") {
  extrait <- file.path(dossier_extrait_cache(cache), "ocsge")
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)
  if (!"code_insee_du_departement" %in% names(communes)) {
    stop("La couche des communes doit porter code_insee_du_departement (le ",
         "référentiel Admin Express) — le découpage par département de ",
         "l'agrégation OCS-GE en a besoin.", call. = FALSE)
  }

  par_archive <- lapply(IDS_OCSGE_ARTIFICIALISATION, function(id) {
    ligne <- MANIFEST_OCSGE[MANIFEST_OCSGE$id == id, ]
    archive <- file.path(cache, ligne$fichier)
    gpkg <- extraire_gpkg_ocsge(archive, extrait)
    parts <- decouper_id_ocsge(id)
    etat_brut <- lire_ocsge_artificialisation(gpkg)
    etat <- normaliser_ocsge_artificialisation(etat_brut)
    # le millésime dérive de LA DONNÉE (la colonne millesime de la couche) et
    # doit CONCORDER avec le millésime épinglé à l'id du manifeste : un fichier
    # déplacé (une archive d'un autre millésime au mauvais nom) est une dérive
    # visible, jamais une NA silencieuse
    if (!all(unique(etat$millesime) == parts$millesime)) {
      stop("L'archive ", basename(archive), " porte le millésime ",
           paste(unique(etat$millesime), collapse = ", "),
           " mais le manifeste épingle ", parts$millesime,
           " — la couche a dérivé.", call. = FALSE)
    }
    # le PATCH CORRECTIF du millésime initial (issue #243, amendement ADR-0017)
    # : appliqué à l'archive d'état du millésime qu'il corrige (le vintage du
    # patch épinglé au manifeste). Le 35 n'a pas de patch ; le M3 (le
    # millésime suivant) non plus. La bascule « au niveau matrice sur les
    # polygones qui inversent le statut » est l'approximation DOCUMENTÉE
    # (Méthodes + le commentaire d'ingestion). Depuis #1362 (finding M2
    # corrigé, décision owner) : un département ATTENDU avec un patch
    # (22/29/56 au millésime corrigé) dont l'archive du patch est ABSENTE du
    # cache arrête le build bruyamment, en nommant le département et le
    # patch — jamais un M2 non corrigé publié en silence (l'ancien
    # comportement « si le patch est là » sous-corrigeait M2 jusqu'à ~2 %
    # du stock départemental sans aucun refus). Le 35, sans patch par
    # conception, passe inchangé.
    patch_id <- paste0("ocsge_patch_correctif_", parts$departement)
    patch_ligne <- MANIFEST_OCSGE_PATCH[MANIFEST_OCSGE_PATCH$id == patch_id, ]
    if (nrow(patch_ligne) == 1L &&
        parts$millesime == as.integer(patch_ligne$vintage)) {
      patch_fichier <- file.path(cache, patch_ligne$fichier)
      if (!file.exists(patch_fichier)) {
        stop("Le patch correctif M2 ", patch_id, " est attendu pour le ",
             "département ", parts$departement, " (millésime ",
             parts$millesime, ") mais son archive est absente du cache (",
             patch_fichier, ") — un M2 non corrigé ne se publie jamais en ",
             "silence (#1362, finding M2) : fournir l'archive du patch ",
             "(le manifeste l'épingle) ou retirer l'archive d'état du ",
             "cache.", call. = FALSE)
      }
      patch_gpkg <- extraire_gpkg_ocsge(patch_fichier, extrait)
      correction <- appliquer_patch_correctif(
        etat_brut, lire_patch_correctif(patch_gpkg))
      etat$artif <- etat$artif + correction
    }
    communes_dep <- communes[
      as.character(communes$code_insee_du_departement) == parts$departement, ]
    agreger_artificialisation_communes(etat, communes_dep)
  })
  long <- dplyr::bind_rows(par_archive)

  # les bornes M2/M3 par département, dérivées des ids du manifeste (jamais
  # codées en dur) : M2 = le millésime le plus ancien du département, M3 = le
  # plus récent. La même table sert au pivot (artif_m2/artif_m3) et aux
  # millésimes portés par commune (millesime_ocsge_debut/fin). Le parse des
  # ids est le MÊME que la boucle (decouper_id_ocsge — jamais deux regex).
  bornes <- decouper_id_ocsge(
    MANIFEST_OCSGE$id[MANIFEST_OCSGE$id %in% IDS_OCSGE_ARTIFICIALISATION]
  ) %>%
    dplyr::group_by(departement) %>%
    dplyr::mutate(borne = dplyr::if_else(
      millesime == min(millesime), "m2", "m3")) %>%
    dplyr::ungroup()

  communes_artif <- long %>%
    dplyr::mutate(departement = substr(code, 1, 2)) %>%
    dplyr::left_join(
      dplyr::select(bornes, departement, millesime, borne),
      by = c("departement", "millesime")
    ) %>%
    tidyr::pivot_wider(id_cols = c(code, departement),
                       names_from = borne, values_from = artif) %>%
    dplyr::rename(artif_m2 = m2, artif_m3 = m3) %>%
    dplyr::left_join(
      bornes %>%
        tidyr::pivot_wider(id_cols = departement,
                           names_from = borne, values_from = millesime) %>%
        dplyr::rename(millesime_ocsge_debut = m2, millesime_ocsge_fin = m3),
      by = "departement"
    ) %>%
    dplyr::select(-departement)

  if (!dir.exists(dirname(sortie))) dir.create(dirname(sortie), recursive = TRUE)
  readr::write_rds(communes_artif, sortie)
  communes_artif
}

# archives_ocsge_presentes ------------------------------------------------------
# La GARDE du raccord OCS-GE dans le builder du thème (issue #237, spec #225,
# amendé par #243) : les HUIT archives d'état du manifeste (les .7z
# Géoplateforme du produit millésimé « surfaces artificialisées ») sont
# présentes dans le cache. C'est le test qui décide si la table des communes
# porte les états d'artificialisation : un cache sans les archives (le chemin
# rétro-compatible) laisse la table de base inchangée — jamais un échec,
# jamais des colonnes vides inventées.
archives_ocsge_presentes <- function(cache) {
  all(file.exists(file.path(cache, MANIFEST_OCSGE$fichier)))
}

# rattacher_ocsge_communes ------------------------------------------------------
# Le RACCORD des états OCS-GE dans la table des communes du thème (issue #237,
# spec #225) : joint les valeurs par commune de
# l'ingestion (#234, construire_donnees_ocsge) sur la table des communes, par
# code INSEE. Depuis l'amendement #243, le builder porte les millésimes OCS-GE
# sous LEUR PROPRE NOM (millesime_ocsge_debut / millesime_ocsge_fin — la
# collision de noms avec les millésimes RP de la population est résolue à la
# construction, plus ici) : la jointure est une simple left_join. Une commune
# absente de la table OCS-GE (aucun polygone d'état sur son territoire — un
# désalignement COG, jamais un 0 inventé) garde NA.
rattacher_ocsge_communes <- function(communes, ocsge) {
  dplyr::left_join(communes, ocsge, by = "code")
}

# construire_ocsge_milieux ------------------------------------------------------
# Le raccord OCS-GE du thème (issue #237, spec #225, amendé par #243) : quand
# les archives sont dans le cache, le référentiel géométrique PARTAGÉ
# communes_limites.geojson (le même WFS Admin Express que le thème Mobilité
# lit — lire_communes_limites, la source partagée) est lu, aligné sur les codes
# INSEE de la table des communes (code_insee -> code), puis
# construire_donnees_ocsge agrège les états par commune sur cette géométrie et
# rattacher_ocsge_communes les porte dans la table.
#
# L'ALIGNEMENT COG 2025 (amendement #243) : la géométrie d'intersection doit
# être à l'édition 01/01/2025 du squelette (la base EPCI — COG 2025). Si
# l'édition du cache diffère (des codes du référentiel absents de la base —
# une commune fusionnée portée sous son ancien code, ou une édition plus
# récente), les codes sont TRADUITS via passage_cog (#227 — la table de
# passage INSEE table_passage_annuelle_2025.zip du cache) et RE-SOMMÉS avant
# la jointure : deux anciennes communes traduites vers le même code 2025
# s'agrègent dans la frontière courante (le groupement par code de
# l'agrégation les fusionne). Jamais une NA silencieuse : une édition différente
# SANS la table de passage échoue bruyamment (le strict pour les codes bretons
# est celui de passage_cog — un code non mappé s'arrête en nommant le code).
# Le semi_join final garde les communes de la base — une commune du référentiel
# hors base tombe, une commune de la base hors référentiel reste sans donnée
# -> NA (attrapé par la garde « toute commune a un état > 0 »).
# Une archive présente SANS le référentiel échoue bruyamment (jamais un
# silence) : l'intersection pondérée a besoin de LA géométrie.
construire_ocsge_milieux <- function(cache, communes, sortie) {
  chemin_limites <- file.path(cache, "communes_limites.geojson")
  if (!file.exists(chemin_limites)) {
    stop("Le référentiel géométrique communes_limites.geojson est absent du ",
         "cache (", chemin_limites, ") — nécessaire au raccord OCS-GE (le ",
         "même WFS Admin Express que le thème Mobilité, la source partagée).",
         call. = FALSE)
  }
  limites <- lire_communes_limites(chemin_limites) %>%
    dplyr::rename(code = code_insee)

  # l'édition du cache : tout code du référentiel doit appartenir à la base
  # (COG 2025). Hors base -> l'édition diffère -> traduire via passage_cog.
  base_codes <- unique(as.character(communes$code))
  hors_base <- setdiff(as.character(limites$code), base_codes)
  if (length(hors_base) > 0) {
    zip_cog <- file.path(cache, "table_passage_annuelle_2025.zip")
    if (!file.exists(zip_cog)) {
      stop("L'édition du référentiel communes_limites.geojson du cache diffère ",
           "du COG 2025 de la base (", length(hors_base), " code(s) hors base, ",
           "ex. ", paste(utils::head(hors_base, 3), collapse = ", "), ") et la ",
           "table de passage table_passage_annuelle_2025.zip (le fragment ",
           "partagé cog_passage, #227) est absente du cache — jamais une NA ",
           "silencieuse : fournir la table de passage ou une géométrie COG ",
           "2025.", call. = FALSE)
    }
    mappe <- construire_mappe_cog_bretagne(zip_cog)
    limites$code <- passage_cog(limites$code, mappe)
  }

  limites <- limites %>%
    dplyr::semi_join(communes, by = "code")
  ocsge <- construire_donnees_ocsge(
    cache = cache, communes = limites,
    sortie = file.path(dirname(sortie), "ocsge_communes.rds")
  )
  rattacher_ocsge_communes(communes, ocsge)
}

# construire_etats_ocsge_communes ------------------------------------------------
# Le raccord des états sur une table de communes identité (issue #1424 S7 P5 —
# le corps de l'ancien construire_ocsge_milieux, extrait verbatim sous son nom
# de contenu) : le référentiel géométrique PARTAGÉ communes_limites.geojson
# (le même WFS Admin Express que le thème Mobilité lit — lire_communes_limites,
# la source partagée) est lu, aligné sur les codes INSEE de la table
# (code_insee -> code), puis construire_donnees_ocsge agrège les états par
# commune sur cette géométrie et rattacher_ocsge_communes les porte dans la
# table. L'alignement COG 2025 et ses refus bruyants (table de passage) sont
# ceux de l'ancien raccord, inchangés.
construire_etats_ocsge_communes <- function(cache, communes, sortie) {
  chemin_limites <- file.path(cache, "communes_limites.geojson")
  if (!file.exists(chemin_limites)) {
    stop("Le référentiel géométrique communes_limites.geojson est absent du ",
         "cache (", chemin_limites, ") — nécessaire au raccord OCS-GE (le ",
         "même WFS Admin Express que le thème Mobilité, la source partagée).",
         call. = FALSE)
  }
  limites <- lire_communes_limites(chemin_limites) %>%
    dplyr::rename(code = code_insee)

  # l'édition du cache : tout code du référentiel doit appartenir à la base
  # (COG 2025). Hors base -> l'édition diffère -> traduire via passage_cog.
  base_codes <- unique(as.character(communes$code))
  hors_base <- setdiff(as.character(limites$code), base_codes)
  if (length(hors_base) > 0) {
    zip_cog <- file.path(cache, "table_passage_annuelle_2025.zip")
    if (!file.exists(zip_cog)) {
      stop("L'édition du référentiel communes_limites.geojson du cache diffère ",
           "du COG 2025 de la base (", length(hors_base), " code(s) hors base, ",
           "ex. ", paste(utils::head(hors_base, 3), collapse = ", "), ") et la ",
           "table de passage table_passage_annuelle_2025.zip (le fragment ",
           "partagé cog_passage, #227) est absente du cache — jamais une NA ",
           "silencieuse : fournir la table de passage ou une géométrie COG ",
           "2025.", call. = FALSE)
    }
    mappe <- construire_mappe_cog_bretagne(zip_cog)
    limites$code <- passage_cog(limites$code, mappe)
  }

  limites <- limites %>%
    dplyr::semi_join(communes, by = "code")
  ocsge <- construire_donnees_ocsge(
    cache = cache, communes = limites,
    sortie = file.path(dirname(sortie), "ocsge_communes.rds")
  )
  rattacher_ocsge_communes(communes, ocsge)
}

# construire_brut_etats_ocsge ----------------------------------------------------
# Le brut des états OCS-GE (issue #1424 S7 P5) : la table des communes de la
# base EPCI (l'identité partagée, lue par lire_epci) portant, QUAND les huit
# archives d'état sont présentes dans le cache, les états d'artificialisation
# par commune (artif_m2 / artif_m3 + millesime_ocsge_debut/fin) via
# construire_etats_ocsge_communes ci-dessus — le même raccord que l'ancien
# assembleur du bundle, restreint à ses entrées propres. Archives ABSENTES ->
# la table d'identité inchangée, SANS colonne d'état (le chemin
# rétro-compatible de l'ancien builder : l'agrégat artificialisation porte
# alors ses populations sans états, et le builder de ressource refuse
# bruyamment les colonnes OCS-GE absentes, Q-M7). Une commune de la base
# absente de la table OCS-GE agrégée garde NA sur les états (la jointure à
# gauche de rattacher_ocsge_communes — jamais un 0 inventé).
# Persiste la table sous data/processed/milieux/ocsge_communes.rds
# (idempotent) et la retourne. Le brut ne porte AUCUNE population : le
# bracket entre dans l'agrégat (agregats_artificialisation.R), jamais ici.
construire_brut_etats_ocsge <- function(cache = "data/raw",
                                        sortie = "data/processed/milieux/ocsge_communes.rds") {
  extrait <- dossier_extrait_cache(cache)
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)

  # la base des EPCI est partagée entre les thèmes : le manifeste du thème la
  # télécharge, on l'extrait ici (idempotent) pour lire l'identité des communes
  zip_epci <- MANIFEST_EPCI$fichier[[1L]]
  suppressWarnings(
    utils::unzip(file.path(cache, zip_epci), exdir = extrait, overwrite = FALSE)
  )
  base_epci <- lire_epci(file.path(extrait, "EPCI_au_01-01-2025.xlsx"))

  communes <- base_epci %>%
    dplyr::transmute(
      code = CODGEO,
      nom = LIBGEO,
      departement = DEP,
      epci = EPCI,
      nom_epci = LIBEPCI
    )

  # les états OCS-GE (issue #237, spec #225, amendé par #243) : quand les HUIT
  # archives d'état du manifeste sont présentes dans le cache, la table porte
  # les états par commune. Archives absentes -> la table d'identité inchangée
  # (le chemin rétro-compatible, jamais des colonnes vides inventées).
  if (archives_ocsge_presentes(cache)) {
    communes <- construire_etats_ocsge_communes(cache, communes, sortie)
  }

  if (!dir.exists(dirname(sortie))) dir.create(dirname(sortie), recursive = TRUE)
  readr::write_rds(communes, sortie)
  communes
}

# La construction de la table des territoires du thème -------------------------
# Le squelette partagé (squelette_territoires, compute.R) fournit les codes,
# les vrais noms, la hiérarchie et la règle de pluralité départementale ; le
# thème ajoute SES colonnes d'agrégation : les consommations d'ENAF (toutes les
# colonnes du reshape, déjà en hectares), sommées par niveau de territoire.

# agreger_territoires_milieux : la part du thème — les colonnes de consommation
# (le motif conso_en_m2 — la même source de vérité que le reshape) et la
# surface communale (surfcom2025, en m² — une mesure du référentiel, jamais
# convertie), agrégées par niveau de territoire (une ligne par commune = ses
# propres valeurs ; EPCI / département / région = la somme des lignes de leurs
# communes), PLUS les colonnes du bracket (#174) : la consommation de la
# fenêtre et les populations aux deux bornes (pop_debut / pop_fin), agrégées
# de la même façon, rejointes sur le squelette partagé par code.
#
# LA COUVERTURE DE LA SOURCE (décision owner A, #1362 — une seule
# implémentation, ici, jamais par builder) : le `sum` d'ADR-0054 se lit
# « somme des communes membres COUVERTES par la source » pour les mesures
# de consommation Cerema (annuels, totaux de période, naf21art25,
# surfcom2025, conso_fenetre — toutes les colonnes du motif conso_en_m2
# plus la surface et la fenêtre) :
#   - une commune HORS couverture (`consoenaf_couvert` FALSE — absente du
#     fichier) est EXCLUE de la somme : ni comptée 0, ni un poison. Le
#     total publié est la somme des communes couvertes, `measured` pour
#     ce qu'il couvre (aucun statut « partiel » — forme-commune.md) ;
#   - une commune COUVERTE à valeur NA (inconnue DANS la source) rend
#     toujours le total de son niveau NA (économie Q-E3 : aucune somme
#     partielle sur des valeurs manquantes de la source couverte).
# Un niveau sans AUCUNE commune couverte porte NA sur ces colonnes
# (la somme d'un ensemble vide couvert n'est pas 0). Les populations et
# les états OCS-GE (couverts partout) somment TOUTES les communes
# membres, inchangés. Colonne `consoenaf_couvert` absente (tables
# anciennes ou fabriquées à la main) : toutes les communes sont tenues
# pour couvertes — le comportement historique.
#
# Depuis l'issue #237 (spec #225), quand la table des communes porte les états
# OCS-GE, les DEUX mesures d'état (artif_m2 / artif_m3, en m² — l'unité
# native de l'ingestion) s'agrègent de la même façon : la somme naïve des
# membres, NA propagé (une commune sans donnée rend son niveau NA, jamais
# un 0 inventé). flux_net a QUITTÉ la table (le DIFF est sorti —
# amendement #243). #1362 PR3 : la fenêtre OCS-GE en chaîne (periode_artif,
# construite pour le payload v1) n'est plus dérivée — la provenance par
# département × millésime voyage dans les JEUX DE SOURCES v2 des builders,
# jamais dans les agregats ; seuls les stocks et les populations restent.
# Les millésimes de population (millesime_debut/fin, RP 2017/2023) restent
# INTACTS — ce sont les deux horloges de la spec, jamais confondues.
# Les deux MILLÉSIMES de la fenêtre sont des constantes du run : la table des
# territoires les porte (pour le verrou données réelles et les tests),
# sans les sommer.
agreger_territoires_milieux <- function(communes, squelette) {
  base <- communes %>%
    dplyr::mutate(dplyr::across(c(departement, epci), as.character))
  colonnes_conso <- conso_en_m2(names(base))
  # les mesures agrégées du thème : les consommations + la surface (#172) +
  # la consommation de fenêtre et les populations du bracket (#174) + les
  # états OCS-GE quand la table les porte (#237)
  colonnes_mesure <- c(colonnes_conso, "surfcom2025",
                       "conso_fenetre", "pop_debut", "pop_fin")
  colonnes_artif <- intersect(c("artif_m2", "artif_m3"), names(base))
  toutes <- c(colonnes_mesure, colonnes_artif)

  # les deux familles de sommes (voir le commentaire de tête) : les
  # mesures Cerema par-dessus les communes couvertes, les autres
  # (populations, états) par-dessus tous les membres
  colonnes_couvertes <- intersect(
    c(colonnes_conso, "surfcom2025", "conso_fenetre"), toutes)
  colonnes_autres <- setdiff(toutes, colonnes_couvertes)
  couvert <- if ("consoenaf_couvert" %in% names(base)) {
    base$consoenaf_couvert %in% TRUE
  } else {
    rep(TRUE, nrow(base))
  }
  base_couverte <- base[couvert, , drop = FALSE]

  sommer <- function(df, colonnes, par = NULL) {
    if (!is.null(par)) df <- dplyr::group_by(df, .data[[par]])
    df %>%
      dplyr::summarise(dplyr::across(dplyr::all_of(colonnes), sum),
                       .groups = "drop")
  }
  sommer_niveaux <- function(df, colonnes) {
    dplyr::bind_rows(
      df[c("code", colonnes)],
      sommer(df, colonnes, "epci") %>% dplyr::rename(code = epci),
      sommer(df, colonnes, "departement") %>%
        dplyr::rename(code = departement),
      sommer(df, colonnes) %>% dplyr::mutate(code = "53")
    )
  }

  mesures <- sommer_niveaux(base, colonnes_autres)
  if (nrow(base_couverte) > 0L) {
    # un niveau sans commune couverte n'a pas de ligne ici -> NA joint —
    # jamais le 0 d'une somme vide
    mesures <- dplyr::left_join(
      mesures, sommer_niveaux(base_couverte, colonnes_couvertes), by = "code")
  } else {
    for (colonne in colonnes_couvertes) {
      mesures[[colonne]] <- NA_real_
    }
  }
  mesures <- mesures[c("code", toutes)]

  territoires <- dplyr::left_join(squelette, mesures, by = "code")
  # les millésimes de la fenêtre : des constantes du run — la première valeur
  # non manquante des communes (la même paire partout), portées telles quelles
  # (la fenêtre de POPULATION — jamais les millésimes OCS-GE, les deux horloges
  # de la spec #225 ne sont jamais confondues)
  territoires$millesime_debut <-
    stats::na.omit(unique(communes$millesime_debut))[1]
  territoires$millesime_fin <-
    stats::na.omit(unique(communes$millesime_fin))[1]

  territoires
}

# construire_territoires_milieux -----------------------------------------------
# Une ligne par territoire (communes + agrégats EPCI / département / région),
# mêmes colonnes partout : le squelette CANONIQUE fourni + les colonnes
# d'agrégation du thème. Issue #1424 S4 (Q5 option A) : la pluralité
# départementale est celle de la référence (population épinglée), plus
# celle du poids historique du thème (consommation totale d'ENAF
# 2011-2025 coalescée à 0) — la sonde S0 a prouvé l'identité des
# résultats sur les 61 EPCI réels.
construire_territoires_milieux <- function(donnees, squelette) {
  # Issue #1424 S4 (Q5 option A) : le squelette est le squelette
  # CANONIQUE partagé (cible `squelette_canonique`, pluralité par la
  # population épinglée de la référence) — plus de dérivation depuis
  # les communes Cerema au poids « conso_poids ». Les mesures sont
  # jointes dessus par code ; la couverture Cerema reste celle de la
  # source (`consoenaf_couvert`, voir agreger_territoires_milieux) :
  # les îles hors couverture gardent leur ligne canonique à mesures
  # NA, jamais rattachées (Q6-A).
  agreger_territoires_milieux(donnees, squelette)
}

# verifier_etats_milieux_positifs -----------------------------------------------
# La garde « toute commune a un état > 0 » (amendement #243, ADR-0017),
# portée sur les AGREGATS (sortie de construire_territoires_milieux —
# #1362 PR3 : elle ne lit plus la table d'Histoire, retirée avec le
# payload) : l'état est un STOCK — une commune bâtie n'a jamais 0, et le
# produit millésimé couvre tout le département (une commune sans état est
# une corruption). Chemin rétro-compatible (cache sans archives OCS-GE) :
# AUCUN état publié -> rien à vérifier. Dès qu'au moins une commune porte
# un état, TOUTES les communes doivent porter les DEUX états, strictement
# positifs. Appelée par le verrou données réelles (verifier_milieux_agregats_reel)
# et par ses tests. Le stock géométrique NUL reste un fait `measured` côté
# builders v2 (Q-M6) — cette garde est un verrou sur données réelles,
# jamais un Statut.
verifier_etats_milieux_positifs <- function(agregats) {
  communes <- agregats[agregats$type == "commune", , drop = FALSE]
  if (nrow(communes) == 0L || all(is.na(communes$artif_m2))) {
    return(invisible(TRUE))
  }
  defectueuses <- is.na(communes$artif_m2) | is.na(communes$artif_m3) |
    communes$artif_m2 <= 0 | communes$artif_m3 <= 0
  if (any(defectueuses)) {
    stop("Milieux invalide : des communes sans état artificialisé ",
         "strictement positif (le stock n'est jamais 0, une commune bâtie ",
         "a toujours de la terre artificialisée) — le bug flux-et-état ou ",
         "un désalignement COG : ",
         paste(utils::head(communes$code[defectueuses], 5),
               collapse = ", "), ".", call. = FALSE)
  }
  invisible(TRUE)
}

# (Issue #1424 S7 P0 : le wrapper vintages_milieux est supprimé — la table
# des vintages Milieux est la projection directe du registre par
# grappe_couche1 (`vintages_builder = NULL`).)

# (Issue #1424 S6 : le descripteur du thème Milieux est mort avec les
# autres — les pièces du graphe (manifeste, vintages, brut, agrégateur) sont
# déclarées par l'entrée `milieux` de registre_agregats()
# (ressources_registre.R) et câblées par grappe_couche1 / grappe_formes.)
