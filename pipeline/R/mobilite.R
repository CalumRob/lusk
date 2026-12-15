# mobilite ---------------------------------------------------------------------
# Le module du thème Mobilité (issues #137/#138/#139/#140 + #1048) : le
# graphe le consomme via l'entrée `mobilite` du registre des agrégats
# (ressources_registre.R, #1424 S6) sans jamais nommer le thème. Depuis
# #1048, le snapshot porté et la couche bâtiments BDNB
# ont été retirés : Offre TC est calculée sur le spine d'adresses résidentielles
# AEDAR, le poids du thème est le nombre d'adresses, les 29 clés du snapshot et
# ses deux histoires disparaissent du payload. Les 17 clés retenues (demande,
# réseaux, offre, stationnement, ravitaillement, raccordement) restent publiées.

# Ce qui N'y vit PAS : aucun calcul d'indicateur de la grille (la matière
# analytique est au ticket #138, l'assemblage des clés au #141 — les parts
# d'isolation sont CALCULÉES par le chaînon et ASSEMBLÉES ici), aucune
# modification d'agregats_population.R / agregats_eco_activites.R / agregats_logement_stock.R ni du
# cœur partagé (compute.R).

# construire_donnees_mobilite --------------------------------------------------
# L'acte « trouver la donnée » du thème (issue #1048 ; basculé sur les bruts
# source-family par #1363 PR1) : le seam v1 assemble désormais SON ancien
# `brut_mobilite` depuis les bruts de la scission — un seul lecteur par
# famille de source (voitures_menage, communes_limites, reseaux_osm,
# parkings_osm, surface_routiere, amenagements_cyclables, offre_tc, bornes,
# stationnement, stations_service), aucun RDS dernier-bon (Q-M10). La forme
# de la liste retournée est INCHANGÉE (mêmes clés, même ordre) : les
# analytiques v1 et le payload restent byte-identiques (preuve de fixture
# avant/après bascule, test-bascule-mobilite-pr1.R). `couverture` reste la clé
# historique, désormais NULL — le diagnostic Geovelo est retiré avec le repli.
# Les chemins extraits parviennent toujours par les cibles
# `fichier_<id>_extrait` du graphe (#1450 PR2 ; défauts = chemins extraits du
# cache pour les appels hors graphe) — aucune archive n'est extraite ici.
# Depuis #1462, les faits du registre lus par les bruts source-family (chemins
# résolus des sources directes, pin du spine AEDAR, manifeste OCS-GE courant)
# parviennent aussi en arguments — figés par le graphe à la construction — et
# sont transmis tels quels aux bruts.
construire_donnees_mobilite <- function(
    cache = "data/raw",
                                        sortie = "data/processed/mobilite",
    fichier_logements_extrait = file.path(
      dossier_extrait_cache(cache), "DS_RP_LOGEMENT_PRINC_2023_data.csv"),
    fichier_cog_passage_extrait = file.path(
      dossier_extrait_cache(cache), "table_passage_annuelle_2025.xlsx"),
    fichier_korrigo_extrait = file.path(
      dossier_extrait_cache(cache), "stops.txt"),
    fichier_ocsge_artificialisation_22_2025_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_22_2025", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_29_2024_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_29_2024", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_35_2023_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_35_2023", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_56_2024_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_56_2024", cache,
                        manifest_ocsge),
    fichier_osm_reseaux,
    fichier_amenagements_cyclables,
    fichier_communes_limites,
    fichier_bornes_recharges,
    fichier_stationnement_velo,
    fichier_bpe_b316,
    fichier_aedar_adresses,
    pin_aedar_adresses,
    manifest_ocsge) {
  # Issue #1462 : les faits du registre lus par les bruts source-family (les
  # chemins résolus des sources directes, le pin du spine AEDAR, le manifeste
  # OCS-GE courant) sont figés par le graphe et reçus ici en arguments, puis
  # transmis tels quels à chaque brut — le seam v1 n'en résout aucun.
  voitures <- construire_brut_voitures_menage(
    cache = cache, fichier_logements_extrait = fichier_logements_extrait)
  limites <- construire_brut_communes_limites(
    cache = cache, fichier_communes_limites = fichier_communes_limites)
  ocsge_reseaux_routiers <- construire_brut_surface_routiere(
    cache = cache,
    fichier_ocsge_artificialisation_22_2025_extrait =
      fichier_ocsge_artificialisation_22_2025_extrait,
    fichier_ocsge_artificialisation_29_2024_extrait =
      fichier_ocsge_artificialisation_29_2024_extrait,
    fichier_ocsge_artificialisation_35_2023_extrait =
      fichier_ocsge_artificialisation_35_2023_extrait,
    fichier_ocsge_artificialisation_56_2024_extrait =
      fichier_ocsge_artificialisation_56_2024_extrait,
    manifest_ocsge = manifest_ocsge)
  lignes <- construire_brut_reseaux_osm(
    cache = cache, fichier_osm_reseaux = fichier_osm_reseaux)
  amenagements <- construire_brut_amenagements_cyclables(
    cache = cache, fichier_cog_passage_extrait = fichier_cog_passage_extrait,
    fichier_amenagements_cyclables = fichier_amenagements_cyclables)
  offre <- construire_brut_offre_tc(
    cache = cache, fichier_korrigo_extrait = fichier_korrigo_extrait,
    fichier_aedar_adresses = fichier_aedar_adresses,
    pin_aedar_adresses = pin_aedar_adresses)
  parkings <- construire_brut_parkings_osm(
    cache = cache, fichier_osm_reseaux = fichier_osm_reseaux)
  stations <- construire_brut_stations_service(
    cache = cache, fichier_bpe_b316 = fichier_bpe_b316)
  bornes <- construire_brut_bornes(
    cache = cache, fichier_bornes_recharges = fichier_bornes_recharges)
  velo <- construire_brut_stationnement(
    cache = cache, fichier_stationnement_velo = fichier_stationnement_velo)

  list(
    voitures_communes = voitures,
    communes_limites = limites,
    lignes_osm = lignes,
    ocsge_reseaux_routiers = ocsge_reseaux_routiers,
    parkings_osm = parkings,
    stations_service = stations,
    amenagements_cyclables = amenagements,
    couverture = NULL,
    korrigo = offre$korrigo,
    adresses_residentielles = offre$adresses_residentielles,
    bornes_recharges = bornes,
    stationnement_velo = velo
  )
}

# VINTAGES_RACCORDEMENT -----------------------------------------------------------
# Les DEUX faits de vintage CONSTRUITS du raccordement (issue #486) : la
# matrice temps figée et la population RP 2023 épinglées sous inst/extdata ne
# sont PAS des sources téléchargées — elles n'ont pas de ligne de manifeste —
# mais ce sont des données VERSIONNÉES (la recette figée et les empreintes
# sha256 d'artefact_raccordement.R / calcul_raccordement.R). Leurs lignes
# voyagent dans la table des vintages du thème : l'estampillage des clés du
# raccordement passe par la jointure source_reference standard, la validation
# des métadonnées les retrouve, et la table des vintages de Mobilité
# (`vintages_table_mobilite`, grappe_couche1) les publie à Sources comme toute
# autre fraîcheur.
VINTAGES_RACCORDEMENT <- tibble::tribble(
  ~id, ~source, ~version, ~licence, ~date_reference, ~date_publication,
  "matrice_temps_mairies",
  paste0("Lusk — matrice temps mairie à mairie figée du raccordement ",
         "(routage r5r sur SNCF Voyageurs national 2026-08-24 + ",
         "KorrigoBret v80335, mercredi réel de période scolaire 2026-09-16, ",
         "meilleur départ p01 — recherche raccordement, issue #485)"),
  "2026-09-16", "odbl", "2026-08-25", "2026-08-26",
  "population_raccordement",
  paste0("INSEE — Recensement de la population 2023 : la population totale ",
         "des 1 202 communes bretonnes COG 2025 (le dénominateur W = ",
         "3 449 370), transcription épinglée du run de recherche vérifié ",
         "(calcul_raccordement.R, issue #486)"),
  "2023", "lov2", "2023-01-01", "2026-08-26"
  ,"raccordement_gtfs_national",
  paste0("Lusk — matrice nationale GTFS de raccordement, trajets planifiés ",
    "aller simples par arrêts communaux (Korrigo v80630 + SNCF national ",
    "acquis le 2026-10-10 ; mesure le 2026-10-21)"),
  "2026-10-21", "odbl", "2026-10-10", "2026-10-10"
)

RACCORDEMENT_NATIONAL_PIN_IDS <- c(
  "raccordement_national_envelope", "raccordement_national_matrix",
  "population_raccordement")
# Fonction à l'appel (revue #1439, règle d'ordre de chargement) : les trois
# empreintes épinglées vivent dans leurs fichiers de raccordement.
raccordement_national_pin_sha256 <- function() {
  c(
    raccordement_national_envelope = RACCORDEMENT_NATIONAL_ENVELOPPE_SHA256,
    raccordement_national_matrix = MATRICE_RACCORDEMENT_NATIONAL_SHA256,
    population_raccordement = POPULATION_RACCORDEMENT_SHA256)
}

# The national curve is derived from these three byte-pinned package inputs.
# Going forward their observed hashes travel in source-digests.json; a pre-existing
# kept sortie requires the explicit operator attestation accepted by the owner.
declaration_source_derivee_raccordement <- function() list(
  source_id = "raccordement_gtfs_national", kind = "package",
  inputs = RACCORDEMENT_NATIONAL_PIN_IDS,
  expected_sha256 = raccordement_national_pin_sha256())

# VINTAGES_MOBILITE_OCSGE_RESEAUX -----------------------------------------------
# Les quatre états départementaux sont des entrées techniques du manifeste
# (pour le téléchargement) mais forment une seule source éditoriale pour la
# clé `surface_reseaux_routiers`. La version porte explicitement la fenêtre
# couverte : les millésimes les plus récents disponibles pour les quatre
# départements bretons.
VINTAGES_MOBILITE_OCSGE_RESEAUX <- tibble::tribble(
  ~id, ~source, ~version, ~licence, ~date_reference, ~date_publication,
  "ocsge_reseaux_routiers",
  "IGN — OCS GE v2.0 (Nouvelle Génération) — occupation du sol et usage des réseaux routiers en Bretagne",
  "2023–2025", "lov2", "2023-01-01", "2026-07-03"
)

# Producer-owned derived-source declaration (#1189). The editorial id stays in
# provenance; the freeze resolves it to the exact locked inputs used to build it.
declaration_source_derivee_ocsge <- function() list(
  source_id = "ocsge_reseaux_routiers", kind = "locked",
  inputs = c(IDS_OCSGE_ARTIFICIALISATION_COURANTS, "communes_limites", "epci"))

# vintages_mobilite ------------------------------------------------------------
# Le builder de vintages Mobilité (calcul réel conservé en S7 P0) : la
# projection du sous-ensemble Mobilité du registre — une source, SA
# référence et SA publication, jamais alignées — moins les entrées techniques
# OCS-GE, plus les épingles du raccordement et la source composite réseaux.
# Les fragments snapshot et bâtiments ont été retirés en #1048 — aucune ligne
# de vintage ne référence plus le snapshot retiré (le catalogue ne le cite
# plus depuis le slice 2). Depuis l'issue #486, les DEUX faits construits du
# raccordement voyagent à leurs côtés.
vintages_mobilite <- function(cache = "data/raw") {
  # Les quatre états OCS-GE courants sont des entrées TECHNIQUES (téléchargées,
  # jamais publiées telles quelles) : la clé publie la source éditoriale
  # composite `ocsge_reseaux_routiers` ci-dessous. Issue #1424 S2 : sous leurs
  # ids canoniques `ocsge_artificialisation_*` (les ex-`ocsge_reseaux_*`).
  ids_techniques <- IDS_OCSGE_ARTIFICIALISATION_COURANTS
  # #1363 PR3 : l'entrée de registre `mobilite` est supprimée (les 16
  # ressources v2 vivent sur les huit agrégats) ; le seam v1 hors graphe
  # jusqu'à PR5 garde sa projection explicite des mêmes sources, dans le même
  # ordre historique.
  ids <- c(
    "logements", MANIFEST_OSM_RESEAUX$id,
    MANIFEST_AMENAGEMENTS_CYCLABLES$id, MANIFEST_COMMUNES_LIMITES$id,
    MANIFEST_KORRIGO$id, MANIFEST_BORNES$id,
    MANIFEST_STATIONNEMENT_VELO$id, MANIFEST_BPE_B316$id,
    MANIFEST_COG_PASSAGE$id, MANIFEST_SNCF_VOYAGEURS$id,
    MANIFEST_DILA_BDL$id)
  manifest <- sources_pour(ids)
  dplyr::bind_rows(
    vintages_depuis_manifest(
      manifest[!manifest$id %in% ids_techniques, , drop = FALSE],
      cache = cache
    ),
    VINTAGES_RACCORDEMENT,
    VINTAGES_MOBILITE_OCSGE_RESEAUX
  )
}

# construire_analytiques_mobilite ----------------------------------------------
# LE seam de calcul : le poids du thème (le nombre d'adresses résidentielles du
# spine AEDAR, par commune) et le SEUL chaînage retenu après #1048 :
#   - l'étage demande/réseaux (voitures/ménage, réseaux t/b/c, densités, OCS-GE) ;
#   - le sous-bloc « L'offre de mobilité alternative » : offre_tc (la vraie part
#     des adresses à 500 m d'un arrêt GTFS), bornes IRVE, stationnement vélo,
#     densités de ravitaillement ; la figure « L'offre cyclable » ;
#   - le raccordement (computé à part, injecté à la publication).
# La chaîne du snapshot porté (accès/isolation, div/tot loss, saillance,
# densité, nuage, moyennes, rangs) a été retirée : aucun artefact correspondant
# n'est calculé ni persisté. Tous les artefacts retenus sont persistés sous
# `sortie` — la matière que le payload assemble.
construire_analytiques_mobilite <- function(donnees, base_epci,
                                            sortie = "data/processed/mobilite",
                                            classes_densite = NULL,
                                            noms_epci_geo_api = NULL) {
  # le poids du thème : le nombre d'adresses du spine par commune (le
  # dénominateur de l'offre TC et la pluralité départementale des EPCI)
  adresses <- donnees$adresses_residentielles
  mobilite_communes <- sf::st_drop_geometry(adresses) %>%
    dplyr::group_by(commune = code_commune_insee) %>%
    dplyr::summarise(n_adresses = dplyr::n(), .groups = "drop") %>%
    dplyr::arrange(commune)

  territoires <- construire_territoires_mobilite(
    base_epci, list(mobilite_communes = mobilite_communes),
    noms_epci_geo_api = noms_epci_geo_api,
    classes_densite = classes_densite
  )

  # l'étage demande/réseaux : la demande (voitures/ménage — la moyenne pondérée
  # par les ménages) et les réseaux t/c (OSM) + b (le jeu Geovelo).
  voitures_communes <- calculer_voitures_communes(donnees$voitures_communes)
  voitures_territoires <- agreger_voitures_territoires(voitures_communes,
                                                       base_epci)
  reseaux_communes <- fusionner_reseaux_velo_communes(
    calculer_reseaux_communes(donnees$lignes_osm, donnees$communes_limites),
    calculer_reseaux_velo_communes(donnees$amenagements_cyclables,
                                   donnees$communes_limites)
  )
  reseaux_territoires <- agreger_reseaux_territoires(reseaux_communes,
                                                     base_epci)
  stationnement_velo_communes <- calculer_stationnement_velo_communes(
    donnees$stationnement_velo
  )
  reseaux_par_habitant_territoires <-
    agreger_reseaux_par_habitant_territoires(
      reseaux_communes,
      stationnement_velo_communes[c("commune", "population")],
      base_epci
    )
  surface_reseaux_routiers_communes <-
    calculer_surface_reseaux_routiers_communes(
      donnees$ocsge_reseaux_routiers,
      donnees$communes_limites
    )
  surface_reseaux_routiers_territoires <-
    agreger_surface_reseaux_routiers_territoires(
      surface_reseaux_routiers_communes,
      base_epci
    )

  # le sous-bloc et la figure cyclable : l'offre TC (la VRAIE part des adresses
  # à 500 m d'un arrêt), les bornes, le stationnement vélo, l'offre cyclable.
  offre_tc_communes <- calculer_part_proches_arret_communes(
    donnees$korrigo, adresses
  )
  bornes_communes <- calculer_bornes_communes(donnees$bornes_recharges,
                                              base_epci)
  offre_cyclable_communes <- calculer_offre_cyclable_communes(
    donnees$amenagements_cyclables,
    stationnement_velo_communes[c("commune", "population")]
  )
  stationnement_voiture_communes <- NULL
  if (all(c("parkings_osm", "lignes_osm", "communes_limites") %in% names(donnees))) {
    stationnement_voiture_communes <- calculer_stationnement_voiture_communes(
      donnees$parkings_osm, donnees$lignes_osm, donnees$communes_limites)
  }
  fuel_communes <- if ("stations_service" %in% names(donnees))
    calculer_fuel_communes(donnees$stations_service) else NULL
  if (is.null(stationnement_voiture_communes) && is.null(fuel_communes)) {
    offre_territoires <- agreger_offre_territoires(
      offre_tc_communes, bornes_communes, stationnement_velo_communes,
      base_epci, offre_cyclable_communes)
  } else {
    offre_territoires <- agreger_offre_territoires(
      offre_tc_communes, bornes_communes, stationnement_velo_communes,
      base_epci, offre_cyclable_communes, stationnement_voiture_communes,
      fuel_communes)
  }

  if (!dir.exists(sortie)) dir.create(sortie, recursive = TRUE)
  readr::write_rds(mobilite_communes, file.path(sortie, "mobilite_communes.rds"))
  readr::write_rds(voitures_communes,
                   file.path(sortie, "voitures_communes.rds"))
  readr::write_rds(voitures_territoires,
                   file.path(sortie, "voitures_territoires.rds"))
  readr::write_rds(reseaux_communes,
                   file.path(sortie, "reseaux_communes.rds"))
  readr::write_rds(reseaux_territoires,
                   file.path(sortie, "reseaux_territoires.rds"))
  readr::write_rds(reseaux_par_habitant_territoires,
                   file.path(sortie, "reseaux_par_habitant_territoires.rds"))
  readr::write_rds(surface_reseaux_routiers_communes,
                   file.path(sortie, "surface_reseaux_routiers_communes.rds"))
  readr::write_rds(surface_reseaux_routiers_territoires,
                   file.path(sortie, "surface_reseaux_routiers_territoires.rds"))
  readr::write_rds(offre_tc_communes,
                   file.path(sortie, "offre_tc_communes.rds"))
  readr::write_rds(bornes_communes,
                   file.path(sortie, "bornes_communes.rds"))
  readr::write_rds(stationnement_velo_communes,
                   file.path(sortie, "stationnement_velo_communes.rds"))
  readr::write_rds(offre_cyclable_communes,
                   file.path(sortie, "offre_cyclable_communes.rds"))
  readr::write_rds(offre_territoires,
                   file.path(sortie, "offre_territoires.rds"))

  list(
    mobilite_communes = mobilite_communes,
    voitures_communes = voitures_communes,
    voitures_territoires = voitures_territoires,
    reseaux_communes = reseaux_communes,
    reseaux_territoires = reseaux_territoires,
    reseaux_par_habitant_territoires = reseaux_par_habitant_territoires,
    surface_reseaux_routiers_communes = surface_reseaux_routiers_communes,
    surface_reseaux_routiers_territoires = surface_reseaux_routiers_territoires,
    offre_tc_communes = offre_tc_communes,
    bornes_communes = bornes_communes,
    stationnement_velo_communes = stationnement_velo_communes,
    offre_cyclable_communes = offre_cyclable_communes,
    offre_territoires = offre_territoires
  )
}

# indicateurs_mobilite ---------------------------------------------------------
# La table déclarative des DIX-SEPT indicateurs retenus du thème (issue #1048) :
# les 29 clés du snapshot porté (tot_loss, avg_*, iso_*, share_*, nb_buildings)
# ont été retirées, ainsi que leurs rangs et leurs estampilles. Chaque clé garde
# sa source de référence pour l'estampillage T7 ; `offre_tc` est désormais porté
# par la base GTFS Korrigo, son dénominateur étant le spine d'adresses AEDAR.
# FONCTION à l'appel (revue #1439, règle d'ordre de chargement) : la
# multiplicité de raccordement_courbe lit grille_raccordement_national()
# (artefact_raccordement_national.R) — aucun objet dérivé d'un autre fichier
# n'est construit au chargement.
indicateurs_mobilite <- function() {
  tibble::tibble(
  key = c("voitures_menage", "reseaux", "reseaux_par_habitant",
          "surface_reseaux_routiers", "offre_tc", "bornes_recharge",
          "places_stationnement_velo_1000",
          "places_stationnement_voiture_1000", "bornes_ev_par_station_service",
          "stationnement_velo_par_voiture",
          "stations_service", "stations_service_1000", "bornes_recharge_1000",
          "offre_cyclable",
          "raccordement_tc", "raccordement_courbe", "raccordement_reference"),
  libelle = c(
     "Voitures par ménage",
     "Réseaux à pied / vélo / voiture",
     "Longueur du réseau par habitant",
     "Part du territoire consacré aux réseaux routiers",
    "Part des adresses près d’un arrêt (à 500 m)",
    "Bornes de recharge pour véhicules électriques",
    "Places de stationnement vélo pour 1 000 hab.",
     "Places de stationnement voiture pour 1 000 hab.",
     "Bornes de recharge par station-service",
     "Places de stationnement vélo pour 1 place voiture",
     "Stations-service",
     "Stations-service pour 1 000 hab.",
     "Bornes de recharge pour 1 000 hab.",
     "L’offre cyclable",
     "Population bretonne jointe en 90 minutes en transports en commun",
     "Courbe de population bretonne jointe selon le temps de trajet",
     "Moyenne de Bretagne — communes évaluées"
  ),
  sources = list(
     "logements",
     c("amenagements_cyclables", "osm_reseaux", "communes_limites"),
     c("amenagements_cyclables", "osm_reseaux", "stationnement-velo"),
     "ocsge_reseaux_routiers",
    "korrigo",
    "bornes-recharges",
    "stationnement-velo",
     "osm_reseaux", c("bornes-recharges", "bpe_b316"),
      c("stationnement-velo", "osm_reseaux"),
      "bpe_b316", "bpe_b316", "bornes-recharges",
     c("amenagements_cyclables", "osm_reseaux", "stationnement-velo"),
       "raccordement_gtfs_national", "raccordement_gtfs_national",
       "raccordement_gtfs_national"
  ),
  source_reference = c("logements", "amenagements_cyclables",
                       "osm_reseaux", "ocsge_reseaux_routiers", "korrigo",
                       "bornes-recharges", "stationnement-velo", "osm_reseaux",
                       "bpe_b316", "osm_reseaux", "bpe_b316", "bpe_b316",
                       "bornes-recharges", "osm_reseaux",
                       "raccordement_gtfs_national", "raccordement_gtfs_national",
                       "raccordement_gtfs_national"),
  multiplicite = c(3L, 3L, 3L, 1L, 1L, 1L, 1L, 1L, 1L, 1L, 1L, 1L, 1L, 5L,
                   1L, length(grille_raccordement_national()), NA_integer_)
  )
}

# APERCU_MOBILITE ---------------------------------------------------------------
# La table déclarative des clés de l'Aperçu du thème (issue #32, ADR-0007) :
# VIDE — le gating par thème. Mobilité ne déclare aucune clé aujourd'hui : la
# table `apercu` du payload d'un run Mobilité est présente mais vide (jamais
# un « under construction »).
APERCU_MOBILITE <- tibble::tibble(
  key = character(),
  libelle = character(),
  multiplicite = integer()
)

# construire_territoires_mobilite ----------------------------------------------
# La table des territoires du thème : le squelette PARTAGÉ (squelette_territoires,
# compute.R) — communes/EPCIs/départements/région avec les noms réels de la
# base des EPCI (lire_epci), la règle de pluralité départementale — avec le
# POIDS du thème : le nombre d'adresses résidentielles du spine AEDAR par commune
# (`n_adresses`) — le dénominateur de l'offre TC et la mesure de rattachement des
# territoires, jamais un décompte de bâtiments du snapshot retiré (#1048).
construire_territoires_mobilite <- function(base_epci, analytiques,
                                            noms_epci_geo_api = NULL,
                                            classes_densite = NULL,
                                            classes_littoral = NULL) {
  poids <- analytiques$mobilite_communes %>%
    dplyr::select(commune, n_adresses)
  communes <- base_epci %>%
    dplyr::transmute(
      code = CODGEO, nom = LIBGEO, departement = DEP,
      epci = EPCI, nom_epci = LIBEPCI
    ) %>%
    dplyr::left_join(poids, by = c("code" = "commune")) %>%
    dplyr::mutate(n_adresses = dplyr::coalesce(n_adresses, 0))
  territoires <- squelette_territoires(
    communes,
    poids = "n_adresses",
    noms_epci_geo_api = noms_epci_geo_api
  )
  appliquer_classifications_communales(
    territoires,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral
  )
}

# aligner_indicateur_mobilite ---------------------------------------------------
# L'alignement d'une agrégation scalaire sur le squelette des territoires : une
# ligne par territoire (NA si la donnée manque — jamais une ligne absente),
# avec la clé, l'unité et le rider éventuel. Extrait de
# construire_indicateurs_mobilite pour être PARTAGÉ avec la matérialisation
# scalaire ciblée (#989) : une seule règle de forme.
aligner_indicateur_mobilite <- function(territoires, table_agregee, key, unit) {
  if (!"rider" %in% names(table_agregee)) table_agregee$rider <- NA_character_
  dplyr::left_join(territoires["code"], table_agregee, by = "code") %>%
    dplyr::transmute(
      code = code, key = key, detail = NA_character_,
      value = value, unit = unit, rider = rider
    )
}

# assembler_indicateurs_mobilite ------------------------------------------------
# L'assemblage final des indicateurs du thème : les lignes alignées + leurs
# rangs + le type de territoire + les estampilles de vintage. Extrait de
# construire_indicateurs_mobilite pour être PARTAGÉ avec la matérialisation
# scalaire ciblée (#989) — le même code produit la ligne complète et la ligne
# ciblée, jamais deux assemblages.
assembler_indicateurs_mobilite <- function(lignes, rangs_combines, territoires,
                                           vintages) {
  tampons <- indicateurs_mobilite() %>%
    dplyr::select(key, source_reference) %>%
    dplyr::left_join(vintages, by = c("source_reference" = "id")) %>%
    dplyr::select(key,
                  vintage_source = source,
                  vintage_version = version,
                  vintage_date_reference = date_reference,
                  vintage_date_publication = date_publication)

  lignes %>%
    dplyr::left_join(rangs_combines, by = c("code", "key", "detail")) %>%
    dplyr::left_join(territoires[c("code", "type")], by = "code") %>%
    dplyr::rename(territoire = code) %>%
    dplyr::mutate(theme = "mobilite") %>%
    dplyr::left_join(tampons, by = "key") %>%
    dplyr::select(dplyr::any_of(c(
      "territoire", "type", "theme", "key", "detail", "value", "unit",
      "rang_epci", "rang_dep", "rang_reg",
      "rang_epci_n", "rang_dep_n", "rang_reg_n",
      "vintage_source", "vintage_version",
       "vintage_date_reference", "vintage_date_publication", "rider",
       "observation_period"
    )))
}

# construire_indicateurs_mobilite ----------------------------------------------
# Les DIX-SEPT indicateurs publiés du thème, alignés sur le squelette des
# territoires (une ligne par territoire, NA si la donnée manque), avec leurs
# rangs et leurs estampilles T7 (la machinerie partagée compute_ranks). Les clés
# multi-mesures (voitures_menage, reseaux, reseaux_par_habitant, offre_cyclable)
# portent un rang PAR DÉTAIL. Le raccordement garde ses trois clés. Aucune clé
# du snapshot retiré n'est assemblée.
construire_indicateurs_mobilite <- function(analytiques, territoires, vintages,
                                            directions = DIRECTIONS_MOBILITE) {
  # LE RACCORDEMENT : les artefacts calculés doivent être là — un absent nomme
  # la chaîne à lancer, jamais un payload amputé en silence.
  if (is.null(analytiques$raccordement)) {
    stop("construire_indicateurs_mobilite : les artefacts du raccordement ",
         "(issue #486) sont absents des analytiques — lancez le calcul ",
         "(preparer_raccordement / la cible raccordement_mobilite du graphe).",
         call. = FALSE)
  }
  racc <- analytiques$raccordement
  grille <- grille_raccordement_national()
  calcul_racc <- racc$calculation
  if (is.null(calcul_racc)) {
    stop("Le calcul national versionné du raccordement est absent.", call. = FALSE)
  }
  scalar_to_legacy_shape <- function(level) {
    rows <- calcul_racc$aggregate_scalars[calcul_racc$aggregate_scalars$level == level, , drop = FALSE]
    tibble::tibble(code = rows$group_code, part_90 = rows$share_mean_90,
      couverture = 1, complete = rows$assessment_complete,
      communes_attendues = rows$members_expected,
      communes_disponibles = rows$members_assessed)
  }

  aligner <- function(table_agregee, key, unit) {
    aligner_indicateur_mobilite(territoires, table_agregee, key, unit)
  }
  sous_bloc <- function(key) {
    dplyr::left_join(
      territoires["code"],
      analytiques$offre_territoires %>%
        dplyr::filter(key == !!key) %>%
        dplyr::select(code, value),
      by = "code"
    )
  }

  tables <- list(
    offre_tc = aligner(sous_bloc("offre_tc"), "offre_tc", "%"),
    bornes_recharge = aligner(sous_bloc("bornes_recharge"),
                              "bornes_recharge", "bornes"),
    places_stationnement_velo_1000 = aligner(
      sous_bloc("places_stationnement_velo_1000"),
      "places_stationnement_velo_1000", "places / 1 000 hab")
    ,places_stationnement_voiture_1000 = aligner(
      sous_bloc("places_stationnement_voiture_1000"),
      "places_stationnement_voiture_1000", "places / 1 000 hab")
     ,bornes_ev_par_station_service = aligner(
       analytiques$offre_territoires %>% dplyr::filter(key == "bornes_ev_par_station_service") %>%
         dplyr::select(dplyr::any_of(c("code", "value", "rider"))),
       "bornes_ev_par_station_service", "bornes / station")
    ,stations_service = aligner(
      sous_bloc("stations_service"), "stations_service", "stations")
    ,stations_service_1000 = aligner(
      sous_bloc("stations_service_1000"), "stations_service_1000",
      "stations / 1 000 hab")
    ,bornes_recharge_1000 = aligner(
      sous_bloc("bornes_recharge_1000"), "bornes_recharge_1000",
      "bornes / 1 000 hab")
    ,stationnement_velo_par_voiture = aligner(
        sous_bloc("stationnement_velo_par_voiture"),
        "stationnement_velo_par_voiture", "places vélo / place voiture")
    ,surface_reseaux_routiers = aligner(
      analytiques$surface_reseaux_routiers_territoires,
      "surface_reseaux_routiers", "%")
  )

  # Scalar@90 is the same point as the complete outbound curve. Proven model
  # zeros remain measured zero facts and carry their assessment reason.
  racc_scalaire <- dplyr::bind_rows(
    calcul_racc$commune_scalars %>%
      dplyr::transmute(code = code, value = share_90,
        rider = structural_zero_reason),
    scalar_to_legacy_shape("epci") %>%
      dplyr::transmute(code = code, value = part_90, rider = NA_character_),
    scalar_to_legacy_shape("department") %>%
      dplyr::transmute(code = code, value = part_90, rider = NA_character_),
    scalar_to_legacy_shape("region") %>%
      dplyr::transmute(code = code, value = part_90, rider = NA_character_)
  )
  tables$raccordement_tc <- aligner(racc_scalaire, "raccordement_tc", "%")
  rangs <- compute_ranks(territoires, tables, scalaires = list(),
                         directions = directions)

  # les clés multi-mesures : le squelette (territoire × détail) étend la table
  # agrégée — chaque territoire porte TOUTES les mesures, NA si la donnée
  # manque (la multiplicité de la table déclarative).
  aligner_detail <- function(table_long, key, unites) {
    details <- names(unites)
    squelette_detail <- tidyr::crossing(code = territoires$code, detail = details)
    dplyr::left_join(squelette_detail, table_long, by = c("code", "detail")) %>%
      dplyr::mutate(key = key, unit = unites[detail]) %>%
      dplyr::select(code, key, detail, value, unit)
  }
  voitures <- aligner_detail(
    analytiques$voitures_territoires, "voitures_menage",
    c(sans_voiture = "%", une_voiture = "%", deux_plus = "%")
  )
  reseaux <- aligner_detail(
    analytiques$reseaux_territoires, "reseaux",
    c(t_longueur = "km", b_longueur = "km", c_longueur = "km")
  )
  reseaux_par_habitant <- aligner_detail(
    analytiques$reseaux_par_habitant_territoires, "reseaux_par_habitant",
    c(t_km_1000 = "km / 1 000 hab.", b_km_1000 = "km / 1 000 hab.",
      c_km_1000 = "km / 1 000 hab.")
  )
  offre_cyclable <- aligner_detail(
    analytiques$offre_territoires %>%
      dplyr::filter(key == "offre_cyclable"),
    "offre_cyclable",
    c(protege_longueur = "km", protege_km_1000 = "km / 1 000 hab",
      partage_longueur = "km", partage_km_1000 = "km / 1 000 hab",
      total_longueur = "km")
  )

  # le rang PAR DÉTAIL : chaque mesure est classée dans SON groupe de
  # comparaison (la machinerie partagée, jamais re-forkée).
  rangs_voitures <- construire_rangs_detail(
    analytiques$voitures_territoires, territoires
  )
  rangs_reseaux <- construire_rangs_detail(
    analytiques$reseaux_territoires, territoires
  )
  rangs_reseaux_par_habitant <- construire_rangs_detail(
    analytiques$reseaux_par_habitant_territoires, territoires
  )
  rangs_offre_cyclable <- construire_rangs_detail(
    analytiques$offre_territoires %>%
      dplyr::filter(key == "offre_cyclable"),
    territoires
  )

  # la grille nationale complète aux quatre niveaux : 73 points par territoire.
  raccordement_lignes <- lignes_indicateurs_raccordement_national(
    calcul_racc, vintages)
  raccordement_courbe <- raccordement_lignes %>%
    dplyr::filter(key == "raccordement_courbe") %>%
    dplyr::select(code, key, detail, value, unit, rider, observation_period)
  raccordement_reference <- raccordement_lignes %>%
    dplyr::filter(key == "raccordement_reference") %>%
    dplyr::select(code, key, detail, value, unit, rider, observation_period)

  rangs_combines <- dplyr::bind_rows(
    dplyr::bind_rows(lapply(rangs, function(rang) {
      rang %>% dplyr::mutate(detail = NA_character_)
    })),
    rangs_voitures,
    rangs_reseaux,
    rangs_reseaux_par_habitant,
    rangs_offre_cyclable
  )

  assembler_indicateurs_mobilite(
    dplyr::bind_rows(
       tables$offre_tc,
       tables$bornes_recharge,
       tables$places_stationnement_velo_1000,
       tables$places_stationnement_voiture_1000,
       tables$bornes_ev_par_station_service,
       tables$stationnement_velo_par_voiture,
       tables$surface_reseaux_routiers,
       tables$stations_service,
       tables$stations_service_1000,
       tables$bornes_recharge_1000,
       voitures,
       reseaux,
       reseaux_par_habitant,
       offre_cyclable,
       tables$raccordement_tc,
       raccordement_courbe,
       raccordement_reference
    ),
    rangs_combines,
    territoires,
    vintages
  )
}

# construire_rangs_detail --------------------------------------------------------
# Les rangs-en-contexte PAR DÉTAIL d'une table longue multi-mesures (les clés
# voitures_menage / reseaux / offre_cyclable de l'étage demande/réseaux,
# issue #139/#231) : chaque mesure est classée dans SON groupe de comparaison
# (commune → les communes de son EPCI, ou les communes de la région sans EPCI ;
# EPCI → tous les EPCIs bretons ; département → les départements — ADR-0021)
# avec la MACHINERIE PARTAGÉE rang_ordinal_par_groupe (compute.R) — l'ordinal
# directionnel « Xᵉ / Y » (ADR-0015), les NA exclus du dénominateur. Depuis
# l'audit ordinal de l'issue #368, AUCUN détail ne se repose sur le défaut
# high-is-good : la direction de SA clé (la déclaration DIRECTIONS_MOBILITE —
# high-is-good par design pour les trois clés multi-mesures : plus de mesure,
# mieux) est passée à chaque rang_ordinal_par_groupe. `territoires` est le
# squelette partagé du thème (la forme de construire_territoires_mobilite).
# Sortie longue (code × key × detail × les trois rangs et leurs tailles),
# triée par code puis détail — déterministe.
construire_rangs_detail <- function(table_long, territoires,
                                    directions = DIRECTIONS_MOBILITE) {
  groupes <- groupes_comparaison(territoires)
  tab <- dplyr::left_join(
    territoires[c("code", "type", "epci", "departement")],
    table_long,
    by = "code"
  )

  groupes_detail <- unique(tab[c("key", "detail")])
  groupes_detail <- groupes_detail[order(groupes_detail$key,
                                         groupes_detail$detail,
                                         na.last = TRUE), , drop = FALSE]
  dplyr::bind_rows(lapply(seq_len(nrow(groupes_detail)), function(i) {
    cle <- groupes_detail$key[[i]]
    detail <- groupes_detail$detail[[i]]
    lignes <- tab[tab$key == cle & (is.na(tab$detail) == is.na(detail)) &
                    (is.na(detail) | tab$detail == detail), , drop = FALSE]
    # la direction DÉCLARÉE de la clé (issue #368 — aucune clé ne se repose sur
    # le défaut high-is-good de rang_ordinal_par_groupe) ; une clé sans
    # déclaration est une erreur de descripteur, jamais un défaut silencieux
    if (!cle %in% names(directions)) {
      stop("construire_rangs_detail : la clé « ", cle,
           " » n'a pas de direction déclarée (DIRECTIONS_MOBILITE).",
           call. = FALSE)
    }
    tibble::tibble(
      code = lignes$code,
      key = cle,
      detail = detail,
      rang_epci = rang_ordinal_par_groupe(lignes$value, groupes$epci,
                                          direction = directions[[cle]]),
      rang_epci_n = taille_groupe(lignes$value, groupes$epci),
      rang_dep = rang_ordinal_par_groupe(lignes$value, groupes$dep,
                                         direction = directions[[cle]]),
      rang_dep_n = taille_groupe(lignes$value, groupes$dep),
      rang_reg = rang_ordinal_par_groupe(lignes$value, groupes$reg,
                                         direction = directions[[cle]]),
      rang_reg_n = taille_groupe(lignes$value, groupes$reg)
    )
  })) %>%
    dplyr::arrange(code, detail)
}

# construire_apercu_mobilite ---------------------------------------------------
# Les stats de base de l'onglet Aperçu (ADR-0007) : AUCUNE aujourd'hui — le
# gating par thème (APERCU_MOBILITE vide). Retourne la liste vide ; la table
# `apercu` du payload reste présente et vide (la forme du contrat).
construire_apercu_mobilite <- function(territoires) {
  list()
}

# validations_mobilite ---------------------------------------------------------
# Les vérifications de valeur propres au thème (point 7) : déclarées ici,
# exécutées par validate_payload() après ses vérifications génériques.
validations_mobilite <- list(
  # les parts voitures/ménage sont des parts dans [0, 1] (une part hors de la
  # borne est une corruption — un ratio RP qui déraille, jamais un NA)
  function(payload) {
    voitures <- payload$indicateurs$value[
      payload$indicateurs$key == "voitures_menage"]
    if (any(!is.na(voitures) & (voitures < 0 | voitures > 1))) {
      stop("Payload invalide : une part voitures/ménage sort de [0, 1].",
           call. = FALSE)
    }
    invisible(payload)
  },
  # les TROIS parts voitures/ménage (0 / 1 / 2+) SOMMENT à 1 par territoire
  # (issue #368 — la dimension CARS partitionne les ménages : C0 + C1 + C_GE2
  # = _T ; un total qui déraille est une corruption)
  function(payload) {
    parts <- stats::aggregate(
      value ~ territoire,
      payload$indicateurs[payload$indicateurs$key == "voitures_menage", ],
      sum
    )
    if (any(abs(parts$value - 1) > 1e-6)) {
      stop("Payload invalide : les parts voitures/ménage ne somment pas à 1.",
           call. = FALSE)
    }
    invisible(payload)
  },
  # les réseaux sont des longueurs non négatives (une mesure négative est une
  # corruption — jamais une longueur publiée négative)
  function(payload) {
    reseaux <- payload$indicateurs$value[payload$indicateurs$key == "reseaux"]
    if (any(!is.na(reseaux) & reseaux < 0)) {
      stop("Payload invalide : une longueur de réseau négative.",
           call. = FALSE)
    }
    invisible(payload)
  },
  # la part de territoire occupée par les réseaux routiers est une fraction
  # bornée — l'aire OCS-GE ne peut ni être négative ni dépasser le territoire
  function(payload) {
    surface <- payload$indicateurs$value[
      payload$indicateurs$key == "surface_reseaux_routiers"]
    if (any(!is.na(surface) & (surface < 0 | surface > 1))) {
      stop("Payload invalide : une part de surface routière sort de [0, 1].",
           call. = FALSE)
    }
    invisible(payload)
  },
  # l'offre TC est une part dans [0, 1] (une valeur NA — commune sans adresse
  # dans la couche — est un cas légitime, jamais une corruption)
  function(payload) {
    tc <- payload$indicateurs$value[payload$indicateurs$key == "offre_tc"]
    if (any(!is.na(tc) & (tc < 0 | tc > 1))) {
      stop("Payload invalide : une part d'adresses près d'un arrêt hors [0, 1].",
           call. = FALSE)
    }
    invisible(payload)
  },
  # les bornes de recharge sont un compte entier non négatif
  function(payload) {
    b <- payload$indicateurs$value[payload$indicateurs$key == "bornes_recharge"]
    if (any(!is.na(b) & (b < 0 | b != floor(b)))) {
      stop("Payload invalide : un compte de bornes de recharge négatif ou non entier.",
           call. = FALSE)
    }
    invisible(payload)
  },
  # le stationnement vélo est un taux non négatif (les places / 1 000 hab)
  function(payload) {
    v <- payload$indicateurs$value[
      payload$indicateurs$key == "places_stationnement_velo_1000"]
    if (any(!is.na(v) & v < 0)) {
      stop("Payload invalide : un taux de stationnement vélo négatif.",
           call. = FALSE)
    }
    invisible(payload)
  },
  function(payload) {
    keys <- payload$indicateurs$key
    p <- payload$indicateurs$value[keys == "places_stationnement_voiture_1000"]
    r <- payload$indicateurs$value[keys == "bornes_ev_par_station_service"]
    if (any(!is.na(c(p, r)) & c(p, r) < 0))
      stop("Payload invalide : stationnement voiture ou ratio EV/fuel négatif.", call. = FALSE)
    invisible(payload)
  },
  # les densités de ravitaillement (issue #953) : des dénombrements et des taux
  # non négatifs — une valeur négative est une corruption, jamais une offre
  function(payload) {
    keys <- payload$indicateurs$key
    v <- payload$indicateurs$value[keys %in% c(
      "stations_service", "stations_service_1000", "bornes_recharge_1000")]
    if (any(!is.na(v) & v < 0))
      stop("Payload invalide : une densité de ravitaillement négative.", call. = FALSE)
    invisible(payload)
  },
  # la figure « L'offre cyclable » (issue #231) : des longueurs et taux non
  # négatifs (une longueur protégé/partagé/total négative — le numérateur du
  # ratio — ou un km/1 000 hab négatif est une corruption, jamais une offre
  # publiée négative)
  function(payload) {
    cyclable <- payload$indicateurs$value[
      payload$indicateurs$key == "offre_cyclable"]
    if (any(!is.na(cyclable) & cyclable < 0)) {
      stop("Payload invalide : une longueur ou un km/1 000 hab de l'offre ",
           "cyclable négatif.", call. = FALSE)
    }
    invisible(payload)
  },
  # LE RACCORDEMENT (issue #486) : les parts joignables — scalaire, courbe et
  # référence — sont des parts dans [0, 1] (une valeur NA — la commune non
  # routée au géocode DILA aberrant, son motif nommé voyage dans `rider` — est
  # légitime ; une part hors de la borne est une corruption du calcul)
  function(payload) {
    racc <- payload$indicateurs$value[
      payload$indicateurs$key %in% c("raccordement_tc", "raccordement_courbe",
                                     "raccordement_reference")]
    if (any(!is.na(racc) & (racc < 0 | racc > 1))) {
      stop("Payload invalide : une part de population joignable (raccordement)",
           " sort de [0, 1].", call. = FALSE)
    }
    invisible(payload)
  },
  # la GRILLE de la courbe du raccordement : les 73 détails déclarés « t0000 »
  # → « t0360 » par pas de cinq minutes — un détail hors grille ou mal formé est une
  # corruption, jamais une courbe qui ment sur son axe
  function(payload) {
    grille_attendue <- grille_raccordement_national()
    for (cle in c("raccordement_courbe", "raccordement_reference")) {
      lignes <- payload$indicateurs[
        payload$indicateurs$key == cle &
          !is.na(payload$indicateurs$detail), , drop = FALSE]
      par_territoire <- split(lignes$detail, lignes$territoire)
      if (length(par_territoire) > 0 && any(!vapply(
        par_territoire,
        function(details) identical(as.character(details), grille_attendue),
        logical(1L)))) {
        stop("Payload invalide : la grille de la courbe du raccordement ",
             "(", cle, ") n'est pas la grille publiée déclarée.",
             call. = FALSE)
      }
    }
    invisible(payload)
  }
)

# construire_payload_mobilite --------------------------------------------------
# L'assembleur du payload du thème : les quatre tables du contrat (la forme
# du payload partagé, compute.R) — indicateurs (les 17 clés retenues + le
# raccordement #486 — avec rangs + estampilles T7), histoires (une table VIDE
# depuis #1048 : les deux story keys du snapshot ont disparu), territoires
# (référence partagée), la apercu (vide — gating). Validé par la validation
# GÉNÉRIQUE avec les tables
# déclaratives du thème — un payload invalide s'arrête là.
construire_payload_mobilite <- function(analytiques, base_epci, vintages,
                                         noms_epci_geo_api = NULL,
                                         classes_densite = NULL,
                                         classes_littoral = NULL,
                                         reference = NULL) {
  reference <- exiger_reference_territoires(reference, "construire_payload_mobilite")
  territoires <- construire_territoires_mobilite(
    base_epci,
    analytiques,
    noms_epci_geo_api = noms_epci_geo_api,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral
  )

  payload <- list(
    indicateurs = construire_indicateurs_mobilite(analytiques, territoires, vintages),
    # #1374 : la table des histoires est retirée avec la résolution des
    # stories ; la présentation des lectures est app-owned.
    # #1056 : la dimension canonique exigée à l'entrée, sans repli.
    territoires = reference,
    apercu = assemble_apercu(territoires, construire_apercu_mobilite(territoires))
  )

  validate_payload(payload,
                   indicateurs = indicateurs_mobilite(),
                   vintages = vintages,
                   validations = validations_mobilite,
                   apercu = APERCU_MOBILITE)
  payload
}

# publier_mobilite -------------------------------------------------------------
# Le seam du thème : lit le référentiel partagé (base_epci du cache), enchaîne le
# calcul (construire_analytiques_mobilite), LIT l'artefact du RACCORDEMENT
# calculé, assemble le payload et le valide. Depuis #1354 il ne publie plus
# (l'écriture v1 est retirée) : il retourne le payload.
publier_mobilite <- function(donnees, cache = "data/raw", vintages = NULL,
                             sortie = "public/data",
                             sortie_analytiques = file.path(dirname(cache),
                                                             "processed", "mobilite"),
                             raccordement = NULL,
                             noms_epci_geo_api = NULL,
                             classes_densite = NULL,
                             classes_littoral = NULL,
                              reference = NULL) {
  # #1057 : valider AVANT toute lecture du cache.
  reference <- exiger_reference_territoires(reference, "publier_mobilite")
  if (is.null(vintages)) vintages <- vintages_mobilite()

  base_epci <- lire_epci(file.path(dossier_extrait_cache(cache), "EPCI_au_01-01-2025.xlsx"))
  analytiques <- construire_analytiques_mobilite(donnees, base_epci,
                                                  sortie = sortie_analytiques,
                                                  classes_densite = classes_densite,
                                                  noms_epci_geo_api = noms_epci_geo_api)
  # The existing argument remains accepted for run/targets compatibility, but
  # the canonical v1 reader is bound to its own package pins. It never opens
  # the historical mairie artifact or external research-cache paths.
  analytiques$raccordement <- lire_artefact_raccordement_national()
  payload <- construire_payload_mobilite(
    analytiques,
    base_epci,
    vintages,
    noms_epci_geo_api = noms_epci_geo_api,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral,
    reference = reference
  )
  # L'écriture de publication v1 est retirée (#1354) : ce seam ne produit plus
  # que le payload.
  payload
}

# DIRECTIONS_MOBILITE ----------------------------------------------------------
# La désirabilité par clé (ADR-0015, l'audit ordinal de l'issue #368) : chaque
# clé CLASSÉE par le producteur déclare SA direction — aucune ne se repose sur
# le défaut high-is-good. Les clés retenues sont celles des 17 indicateurs
# publiés ; la constante est la SOURCE UNIQUE de la machinerie de rangs
# (construire_indicateurs_mobilite) — les builders la lisent directement,
# jamais via un descripteur (le graphe targets ne peut pas suivre un cycle
# descripteur → builder → descripteur).
#
# Depuis #1048 (slice 2), le registre ne porte QUE les 17 indicateurs encore
# calculés : les 29 directions du snapshot porté (`nb_buildings`, `tot_loss_*`,
# `avg_*`, `iso_*`, `share_*`) sont parties avec leurs pages du catalogue. Ces
# clés restent déclarées comme RETRAIT dans les `scalar_contracts` du canon —
# jamais comme des directions classées ici.
DIRECTIONS_MOBILITE <- list(
  voitures_menage = "high",
  reseaux = "high",
  reseaux_par_habitant = "high",
  surface_reseaux_routiers = "low",
  offre_tc = "high",
  bornes_recharge = "high",
  places_stationnement_velo_1000 = "high",
  places_stationnement_voiture_1000 = "low",
  bornes_ev_par_station_service = "high",
  stationnement_velo_par_voiture = "high",
  # les densités de ravitaillement (issue #953) : des dénombrements d'offre —
  # plus il y a de stations-service ou de bornes, mieux c'est. La lecture de
  # transition (EV contre fuel) reste portée par le ratio, inchangé.
  stations_service = "high",
  stations_service_1000 = "high",
  bornes_recharge_1000 = "high",
  offre_cyclable = "high",
  raccordement_tc = "high",
  # les deux clés de MATIÈRE DE FIGURE du raccordement (#486) : déclarées
  # pour l'audit directions↔registre (la bijection du contrat), jamais
  # consommées — des courbes ne sont classées nulle part
  raccordement_courbe = "high",
  raccordement_reference = "high"
)

# (Issue #1424 S6, décision Q4-A : le descripteur Mobilité est mort — ses
# membres `publier`, `directions` et `retire_vintages` ont disparu avec lui.
# `publier_mobilite` reste une fonction NON enregistrée (aucune cible ne
# l'appelle depuis #1362 PR3) jusqu'à ce que #1363 retire la chaîne v1 ;
# `DIRECTIONS_MOBILITE` ci-dessus reste la source unique des directions
# consommées par les builders. Les pièces du graphe Mobilité (manifeste,
# vintages, brut, trait raccordement) sont déclarées par l'entrée `mobilite`
# de registre_agregats() (ressources_registre.R) et câblées par
# grappe_couche1.)

# agreger_offre_territoires -----------------------------------------------------
# Le sous-bloc aux QUATRE niveaux de territoire (commune / EPCI / département /
# région), chaque indicateur agrégé par SA règle (CONTEXT.md « Taille » — un
# agrégat est RECALCULÉ depuis les parties, jamais une moyenne de valeurs) :
#   - offre_tc (une part) : la moyenne pondérée par les ADRESSES du spine
#     — Σ (part × n_adresses) ÷ Σ n_adresses, le dénominateur même de la
#     part (le poids EST le nombre d'adresses qui fonde la part, jamais un
#     poids étranger). Les communes sans adresse n'ont pas de part — elles
#     n'entrent dans aucun agrégat ;
#   - bornes_recharge (un compte) : la SOMME des stations communales, avec le
#     ZÉRO porté par toute commune du référentiel sans station (une commune
#     sans borne a 0 borne — un fait, jamais un NA) ;
#   - places_stationnement_velo_1000 (un taux) : Σ places ÷ Σ population
#     × 1 000 — recomposé depuis les parties, jamais la moyenne des taux ;
#   - les densités de ravitaillement (#953) : stations_service (un compte)
#     SOMMÉ, stations_service_1000 et bornes_recharge_1000 (des taux)
#     RECOMPOSÉS depuis les comptes et la population du hub — le zéro observé
#     reste un fait, une observation BPE absente propage NA ;
#   - offre_cyclable (issue #231, la figure « L'offre cyclable ») : une clé
#     MULTI-MESURE (5 détails) — les longueurs protégé/partagé/total SOMMÉES,
#     les km/1 000 hab RECOMPOSÉS depuis les parties (Σ km ÷ Σ population
#     × 1 000, jamais la moyenne des taux communaux), le ZÉRO porté par toute
#     commune sans aménagement (un fait, jamais un NA — la même règle que les
#     bornes).
# Sortie longue (code × key × detail × value), une ligne par (territoire ×
# clé × détail), triée par code puis clé puis détail — déterministe. Depuis
# l'issue #231, la sortie porte une colonne `detail` : NA pour les clés
# scalaires du sous-bloc (offre_tc / bornes_recharge /
# places_stationnement_velo_1000), le nom de la mesure pour offre_cyclable —
# la forme longue du contrat, la même que les autres clés multi-mesures du
# payload. Les communes sans EPCI (les îles) n'agrègent à AUCUN niveau EPCI
# (la règle du fix « Sans objet » #131).
agreger_offre_territoires <- function(offre_tc_communes, bornes_communes,
                                       velo_communes, base_epci,
                                       offre_cyclable_communes = NULL,
                                       stationnement_voiture_communes = NULL,
                                       fuel_communes = NULL) {
  ref <- base_epci[c("CODGEO", "EPCI", "DEP")]

  # offre_tc : la moyenne pondérée par les adresses du spine (le
  # dénominateur de la part) — jamais la moyenne des parts communales
  ctx_tc <- offre_tc_communes %>%
    dplyr::left_join(ref, by = c("commune" = "CODGEO"))
  offre_tc <- dplyr::bind_rows(
    ctx_tc %>% dplyr::transmute(code = commune, value = part_proche),
    ctx_tc %>% dplyr::filter(!is.na(EPCI)) %>%
      dplyr::group_by(code = EPCI) %>%
      dplyr::summarise(value = sum(part_proche * n_adresses) / sum(n_adresses),
                       .groups = "drop"),
    ctx_tc %>% dplyr::group_by(code = DEP) %>%
      dplyr::summarise(value = sum(part_proche * n_adresses) / sum(n_adresses),
                       .groups = "drop"),
    ctx_tc %>% dplyr::summarise(
      code = "53",
      value = sum(part_proche * n_adresses) / sum(n_adresses),
      .groups = "drop")
  ) %>%
    dplyr::mutate(key = "offre_tc", detail = NA_character_)

  # le bloc ravitaillement (issue #953) : le compte de bornes IRVE et son taux,
  # le compte B316 des stations-service et son taux. Il vit dans SA fonction
  # partagée avec la matérialisation scalaire ciblée (#989) — les deux chemins
  # exécutent le MÊME code, jamais deux arithmétiques qui pourraient diverger.
  ravitaillement <- agreger_ravitaillement_territoires(
    bornes_communes, velo_communes, fuel_communes, ref)
  bornes <- ravitaillement$bornes
  bornes_1000 <- ravitaillement$bornes_1000

  # velo : Σ places ÷ Σ population × 1 000 — recomposé depuis les parties
  # (jamais la moyenne des taux) ; les communes sans EPCI n'agrègent à aucun
  # niveau EPCI
  ctx_v <- velo_communes %>%
    dplyr::left_join(ref, by = c("commune" = "CODGEO"))
  velo <- dplyr::bind_rows(
    ctx_v %>% dplyr::transmute(code = commune, value = places_1000),
    ctx_v %>% dplyr::filter(!is.na(EPCI)) %>%
      dplyr::group_by(code = EPCI) %>%
      dplyr::summarise(value = sum(places) / sum(population) * 1000,
                       .groups = "drop"),
    ctx_v %>% dplyr::group_by(code = DEP) %>%
      dplyr::summarise(value = sum(places) / sum(population) * 1000,
                       .groups = "drop"),
    ctx_v %>% dplyr::summarise(
      code = "53",
      value = sum(places) / sum(population) * 1000,
      .groups = "drop")
  ) %>%
    dplyr::mutate(key = "places_stationnement_velo_1000",
                  detail = NA_character_)

  # offre_cyclable (issue #231) : les cinq mesures de la figure, chacune
  # agrégée par SA règle — les longueurs (protégé/partagé/total) SOMMÉES, les
  # km/1 000 hab RECOMPOSÉS depuis les parties (Σ km ÷ Σ population × 1 000).
  # La commune sans aménagement porte 0 (la forme de calculer_offre_cyclable_
  # communes : TOUTES les communes de l'univers y figurent) ; les communes
  # sans EPCI n'agrègent à aucun niveau EPCI.
  cyclable <- NULL
  if (!is.null(offre_cyclable_communes)) {
    # les km/1 000 hab sont RECOMPOSÉS depuis les LONGUEURS (la colonne sœur)
    # — Σ km ÷ Σ population × 1 000, jamais une somme de taux
    longueur_des_taux <- c(protege_km_1000 = "protege_longueur",
                           partage_km_1000 = "partage_longueur")
    mesures_longueur <- c("protege_longueur", "partage_longueur",
                          "total_longueur")
    mesures_taux <- c("protege_km_1000", "partage_km_1000")
    ctx_c <- offre_cyclable_communes %>%
      dplyr::left_join(ref, by = c("commune" = "CODGEO"))
    agreger_longueur_c <- function(colonne) {
      dplyr::bind_rows(
        ctx_c %>% dplyr::transmute(code = commune, valeur = .data[[colonne]]),
        ctx_c %>% dplyr::filter(!is.na(EPCI)) %>%
          dplyr::group_by(code = EPCI) %>%
          dplyr::summarise(valeur = sum(.data[[colonne]]), .groups = "drop"),
        ctx_c %>% dplyr::group_by(code = DEP) %>%
          dplyr::summarise(valeur = sum(.data[[colonne]]), .groups = "drop"),
        ctx_c %>% dplyr::summarise(code = "53",
                                   valeur = sum(.data[[colonne]]),
                                   .groups = "drop")
      ) %>%
        dplyr::transmute(code, key = "offre_cyclable",
                         detail = colonne, value = valeur)
    }
    agreger_taux_c <- function(colonne) {
      colonne_longueur <- longueur_des_taux[[colonne]]
      dplyr::bind_rows(
        ctx_c %>% dplyr::transmute(code = commune, valeur = .data[[colonne]]),
        ctx_c %>% dplyr::filter(!is.na(EPCI)) %>%
          dplyr::group_by(code = EPCI) %>%
          dplyr::summarise(
            valeur = sum(.data[[colonne_longueur]]) / sum(population) * 1000,
            .groups = "drop"),
        ctx_c %>% dplyr::group_by(code = DEP) %>%
          dplyr::summarise(
            valeur = sum(.data[[colonne_longueur]]) / sum(population) * 1000,
            .groups = "drop"),
        ctx_c %>% dplyr::summarise(
          code = "53",
          valeur = sum(.data[[colonne_longueur]]) / sum(population) * 1000,
          .groups = "drop")
      ) %>%
        dplyr::transmute(code, key = "offre_cyclable",
                         detail = colonne, value = valeur)
    }
    cyclable <- dplyr::bind_rows(
      lapply(c(mesures_longueur, mesures_taux), function(colonne) {
        if (colonne %in% mesures_longueur) {
          agreger_longueur_c(colonne)
        } else {
          agreger_taux_c(colonne)
        }
      })
    )
  }

  voiture <- NULL
  if (!is.null(stationnement_voiture_communes)) {
    voiture <- agreger_stationnement_voiture_territoires(
      stationnement_voiture_communes, velo_communes, base_epci)
  }
  ratios <- NULL
  if (!is.null(fuel_communes)) {
    # Le compte de stations-service B316 et son taux / 1 000 hab sont produits
    # par le bloc ravitaillement partagé (#953/#989) — jamais recomposés ici.
    ratios <- dplyr::bind_rows(ravitaillement$ratio, ravitaillement$stations)
  }
  dplyr::bind_rows(offre_tc, bornes, bornes_1000, velo, cyclable, voiture, ratios) %>%
    dplyr::select(code, key, detail, value, dplyr::any_of("rider")) %>%
    dplyr::arrange(code, key, detail)
}
