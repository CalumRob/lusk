# ressources_registre -----------------------------------------------------------
# Le registre des ressources des producteurs v2 (issue #1424 S3) : UNE entrée
# par ressource expédiée (25 = logement_stock 4 + dpe 2 + prix_dvf 1, puis
# population 7, les quatre blocs ex-économie d'une ressource chacun depuis
# #1424 S7 P3, les deux blocs ex-milieux (artificialisation 1 + enaf 2) depuis
# #1424 S7 P5, les deux blocs ex-programmes 2 + 2 depuis #1424 S7 P4),
# assemblé À L'APPEL par
# registre_ressources() — même discipline que sources_registre() (S1) :
# aucun objet registre au chargement du paquet, l'ordre alphabétique de
# chargement ne compte jamais. Remplace les ex-vecteurs RESSOURCES_HABITAT /
# _DEMOGRAPHIE / _ECONOMIE / _MILIEUX / _PROGRAMMES : le graphe boucle ce
# registre pour générer les cibles forme_<id> (grappe_formes, _targets.R) et
# les tests bouclent ids_ressources_registre(slug).
#
# Une entrée = faits de câblage seulement (données plates, aucune fonction) :
#   id       : le resource_id publié (exact-cover épinglé par les tests) ;
#   builder  : le SYMBOLE du builder couche 2, `ressource_<id>` — le graphe
#              l'insère par as.name() (discipline by-symbol, _targets.R) ;
#   agregat  : la cible agrégat couche 1 que le builder tranche
#              (agregats_<slug>, déclarée par registre_agregats()) ;
#   vintages : la cible table des vintages du même producteur
#              (vintages_table_<slug>), projetée dans le descripteur.
#
# registre_agregats() déclare les agrégats couche 1 (les cinq expédiés +
# Mobilité, couche 1 seule — voir l'en-tête de la fonction) : slug, cible
# (nom), brut d'entrée, agrégateur appelé par symbole, table des vintages et
# entrées supplémentaires tracées — symboles nommés passés en arguments
# nommés de l'agrégateur. Issue #1424 S4 : les agrégats à squelette
# (logement_stock, prix_dvf, dpe, population, les quatre blocs SIRENE/
# Flores/RP chômage, les deux blocs ex-milieux) reçoivent le squelette
# CANONIQUE partagé (`squelette_canonique`, Q5 option A) ; ces blocs et
# les deux blocs ex-programmes reçoivent en plus la base EPCI partagée
# (`base_epci`, cible unique lue par `lire_epci` — les ex-relais par
# producteur sont supprimés). Les autres relais (artefacts EGSS/NAF-A17 des
# blocs SIRENE) restent déclarés une fois par
# entrees_agregats_eco_activites() / entrees_agregats_structure_etablissements()
# dans _targets.R ; les conventions SCDL sont le brut même de l'agrégat des
# subventions depuis #1424 S7 P4.
#
# registre_agregats ---------------------------------------------------------------
# Les agrégats couche 1 du graphe, assemblés à l'appel : un par producteur
# (les expédiés — logement_stock/prix_dvf/dpe depuis S7 P2, population,
# eco_activites/structure_etablissements/effectifs_salaries/chomage depuis
# S7 P3, artificialisation/enaf depuis S7 P5,
# membres_programmes/subventions depuis S7 P4
# — + Mobilité, couche 1 seule en attendant #1363).
# Chaque entrée porte les faits de câblage couche 1 (issue #1424 S6 — les
# descripteurs `theme_*()` sont morts, leurs pièces vivent ici) : le brut
# qu'elle consomme et son builder PAR SYMBOLE, la table des vintages et son
# builder PAR SYMBOLE — ou NULL quand le graphe projette directement le
# registre des sources (S7 P0, plus de wrapper de projection), les ids de
# sources projetés par sa table des vintages (`sources` — dans l'ordre des
# fragments ; les commandes du graphe les nomment en `fichier_<id>` et le
# garde des vintages les reçoit du registre) et ceux que son brut LIT
# réellement (`sources_brut` — NULL = `sources`, le défaut ; revue #1444
# KEY 3 + #1424 S7 P6 D4/D5 : les deux listes divergent dans les DEUX sens
# — projeté jamais lu (artificialisation projette `serie_historique`
# sans la lire, le bracket étant tracé en entrée de l'agrégat ; mobilité
# projetait sncf/dila jamais lus) et lu jamais projeté par ses propres
# vintages (artificialisation lit communes_limites + cog_passage) — plus,
# depuis #1450 PR1, les sources atteintes via une CIBLE D'EXTRACTION
# (`extractions_brut` : liste nommée par l'id source, le symbole de la
# cible d'extraction — l'écrivain unique `fichier_epci_extrait` pour les
# six lecteurs de la base EPCI ; le brut reçoit son chemin en argument et
# ne dézipe jamais lui-même, la fraîcheur du zip traverse la cible). Le
# contrat exige que toute source LUE (sources_brut effectif ∪ extractions)
# soit attestée par les `sources` d'au moins un agrégat (revue #1447
# KEY 1 ; la correction des lectures est épinglée au graphe). Chaque entrée
# porte aussi le symbole de son
# agrégateur (appelé par symbole au graphe — le suivi d'imports hashe son
# corps), ses entrées supplémentaires tracées (liste nommée de symboles de
# cibles : le squelette canonique partagé des agrégats à squelette —
# S4 —, la base EPCI partagée des blocs SIRENE/Flores/RP et des deux blocs
# ex-programmes, les relais propres aux blocs SIRENE (Q-E6))
# et le trait raccordement
# (la chaîne épinglée de Mobilité jusqu'à #1363). Mobilité n'a ni agrégat ni
# formes : `nom` et `agregateur` y sont NULL — le graphe ne câble que son
# brut, ses vintages et la chaîne de raccordement.
# bruts_mobilite_nommes_par_contenu ------------------------------------------------
# Les bruts source-family de Mobilité (#1363 PR1) portent le nom de leur
# famille de source, pas celui de leur slug d'agrégat : `brut_reseaux_osm`,
# `brut_amenagements_cyclables`, `brut_bornes` sont les primaires de `reseaux`,
# `offre_cyclable` et `ravitaillement` (design-1363 §2.1–2.2) ; `brut_aedar_agregats`
# (PR4) suit la même exception nommée par sa famille de sources
# (`aedar_aggregate_*`) plutôt que par son slug d'agrégat `aedar`. Le contrat
# du registre accepte ces noms déclarés et refuse tout autre nom hors
# `brut_<slug>` (test-ressources-registre).
bruts_mobilite_nommes_par_contenu <- function() {
  c("brut_reseaux_osm", "brut_amenagements_cyclables", "brut_bornes",
    "brut_aedar_agregats")
}

registre_agregats <- function() {
  agregats <- list(
    # Issue #1424 S7 P2 : l'ancien bundle habitat est scindé en trois
    # agrégats par famille de sources — stock RP (epci + logements), prix DVF
    # et DPE (base roulante, builder de vintages réel conservé). L'union de
    # leurs sources égale les 26 ids de l'ancien bundle, dans le même ordre.
    logement_stock = list(
      slug = "logement_stock", nom = "agregats_logement_stock",
      brut = "brut_logement_stock",
      agregateur = "construire_agregats_logement_stock",
      vintages = "vintages_table_logement_stock",
      entrees = list(squelette = as.name("squelette_canonique")),
      sources = as.character(c(MANIFEST_EPCI$id, MANIFEST_RP_LOGEMENT$id)),
      sources_brut = character(0),
      extractions_brut = list(epci = symbole_extraction("epci"),
                              logements = symbole_extraction("logements")),
      brut_builder = "construire_brut_logement_stock",
      vintages_builder = NULL,
      raccordement = FALSE),
    prix_dvf = list(
      slug = "prix_dvf", nom = "agregats_prix_dvf", brut = "brut_prix_dvf",
      agregateur = "construire_agregats_prix_dvf",
      vintages = "vintages_table_prix_dvf",
      entrees = list(squelette = as.name("squelette_canonique")),
      sources = as.character(MANIFEST_DVF$id),
      sources_brut = NULL,
      extractions_brut = NULL,
      brut_builder = "construire_transactions_dvf",
      vintages_builder = NULL,
      raccordement = FALSE),
    dpe = list(
      slug = "dpe", nom = "agregats_dpe", brut = "brut_dpe",
      agregateur = "construire_agregats_dpe",
      vintages = "vintages_table_dpe",
      entrees = list(squelette = as.name("squelette_canonique")),
      sources = as.character(MANIFEST_DPE$id),
      sources_brut = NULL,
      extractions_brut = NULL,
      brut_builder = "construire_dpe_processe",
      vintages_builder = "vintages_dpe",
      raccordement = FALSE),
    population = list(
      slug = "population", nom = "agregats_population",
      brut = "brut_population", agregateur = "construire_agregats_population",
      vintages = "vintages_table_population",
      entrees = list(squelette = as.name("squelette_canonique")),
      sources = as.character(c(MANIFEST_SERIE_HISTORIQUE$id,
                               MANIFEST_MENAGES$id, MANIFEST_AGE_DETAIL$id,
                               MANIFEST_EPCI$id)),
      sources_brut = character(0),
      extractions_brut = list(
        epci = symbole_extraction("epci"),
        serie_historique = symbole_extraction("serie_historique"),
        menages = symbole_extraction("menages"),
        age_detail = symbole_extraction("age_detail")),
      brut_builder = "construire_brut_population",
      vintages_builder = NULL,
      raccordement = FALSE),
    # Issue #1424 S7 P3 : l'ancien bundle économie est scindé en quatre
    # agrégats par bloc de comptes (éco EGSS, structure A17, effectifs
    # Flores, chômage RP). Le snapshot SIRENE alimente les blocs éco et
    # structure : UN brut partagé (brut_sirene) et UNE table des vintages
    # partagée (vintages_table_sirene) — jamais deux tables projetant la
    # même ligne (design §1.3). brut_effectifs_salaries parse a38+a88 comme l'ancien
    # brut les assemblait (a38 sans consommateur v2, décision owner #1360).
    # L'union de leurs sources égale les 4 ids de l'ancien bundle. Depuis
    # #1424 S7 P6 (D5) : les bruts Flores et chômage lisent la base EPCI en
    # plus de leurs sources — depuis #1450 PR1 via la cible d'extraction
    # `fichier_epci_extrait` (extractions_brut), jamais projetée par leurs
    # propres vintages mais attestée par ceux des autres agrégats.
    eco_activites = list(
      slug = "eco_activites", nom = "agregats_eco_activites",
      brut = "brut_sirene",
      agregateur = "construire_agregats_eco_activites",
      vintages = "vintages_table_sirene",
      entrees = list(base_epci = as.name("base_epci"),
                     squelette = as.name("squelette_canonique"),
                     artefact = as.name("egss_epingle")),
      sources = as.character(MANIFEST_SIRENE$id),
      sources_brut = NULL,
      extractions_brut = NULL,
      brut_builder = "construire_sirene_normalise",
      vintages_builder = NULL,
      raccordement = FALSE),
    structure_etablissements = list(
      slug = "structure_etablissements",
      nom = "agregats_structure_etablissements",
      brut = "brut_sirene",
      agregateur = "construire_agregats_structure_etablissements",
      vintages = "vintages_table_sirene",
      entrees = list(base_epci = as.name("base_epci"),
                     squelette = as.name("squelette_canonique"),
                     correspondance = as.name("naf_a17_epingle")),
      sources = as.character(MANIFEST_SIRENE$id),
      sources_brut = NULL,
      extractions_brut = NULL,
      brut_builder = "construire_sirene_normalise",
      vintages_builder = NULL,
      raccordement = FALSE),
    effectifs_salaries = list(
      slug = "effectifs_salaries", nom = "agregats_effectifs_salaries",
      brut = "brut_effectifs_salaries",
      agregateur = "construire_agregats_effectifs_salaries",
      vintages = "vintages_table_effectifs_salaries",
      entrees = list(base_epci = as.name("base_epci"),
                     squelette = as.name("squelette_canonique")),
      sources = as.character(MANIFEST_FLORES$id),
      sources_brut = character(0),
      extractions_brut = list(
        epci = symbole_extraction("epci"),
        flores_a38 = symbole_extraction("flores_a38"),
        flores_a88 = symbole_extraction("flores_a88")),
      brut_builder = "construire_brut_flores",
      vintages_builder = NULL,
      raccordement = FALSE),
    chomage = list(
      slug = "chomage", nom = "agregats_chomage", brut = "brut_chomage",
      agregateur = "construire_agregats_chomage",
      vintages = "vintages_table_chomage",
      entrees = list(base_epci = as.name("base_epci"),
                     squelette = as.name("squelette_canonique")),
      sources = as.character(MANIFEST_RP_CHOMAGE$id),
      sources_brut = character(0),
      extractions_brut = list(
        epci = symbole_extraction("epci"),
        rp_chomage = symbole_extraction("rp_chomage")),
      brut_builder = "construire_brut_rp_chomage",
      vintages_builder = NULL,
      raccordement = FALSE),
    # Issue #1424 S7 P5 : l'ancien bundle milieux est scindé en deux
    # agrégats par famille de mesures — la consommation ENAF Cerema
    # (sommes sur les communes COUVERTES, fenêtre du bracket dérivée à
    # l'agrégat) et l'artificialisation OCS-GE (états + populations du
    # bracket, sommés sur tous les membres). Le brut du bracket
    # (`brut_population_bracket`, cible relais entrees_agregats_enaf_
    # artificialisation dans _targets.R) est l'entrée PARTAGÉE des deux
    # agrégats : il donne les dénominateurs de l'artificialisation et les
    # millésimes de la fenêtre ENAF — la dépendance est tracée au graphe
    # (entrée `bracket`), jamais une relecture. L'union de leurs sources
    # égale les 14 ids de l'ancien bundle (epci projeté par les deux
    # tables des vintages, comme population/logement_stock).
    # artificialisation projette `serie_historique` (provenance publiée)
    # sans la lire : son `sources_brut` explicite l'exclut (revue #1444
    # KEY 3) — le brut ne rebuild pas sur un octet de série. Depuis
    # #1424 S7 P6 (D5) : il inclut aussi `communes_limites` (le référentiel
    # géométrique lu quand les archives sont présentes) et `cog_passage`
    # (le zip COG lu conditionnellement) — lus jamais projetés par ses
    # propres vintages. Depuis #1450 PR1, `epci` sort de `sources_brut` :
    # lu via `fichier_epci_extrait` (extractions_brut). Depuis PR2, les
    # archives OCS-GE/patchs et le zip COG sortent aussi (extractions) :
    # seul `communes_limites` (geojson direct) reste en `sources_brut`.
    artificialisation = list(
      slug = "artificialisation", nom = "agregats_artificialisation",
      brut = "brut_artificialisation",
      agregateur = "construire_agregats_artificialisation",
      vintages = "vintages_table_artificialisation",
      entrees = list(bracket = as.name("brut_population_bracket"),
                     squelette = as.name("squelette_canonique")),
      sources = as.character(c(MANIFEST_EPCI$id,
                               MANIFEST_SERIE_HISTORIQUE$id,
                               MANIFEST_OCSGE$id, MANIFEST_OCSGE_PATCH$id)),
      sources_brut = as.character(MANIFEST_COMMUNES_LIMITES$id),
      extractions_brut = c(
        list(epci = symbole_extraction("epci"),
             cog_passage = symbole_extraction("cog_passage")),
        stats::setNames(
          lapply(MANIFEST_OCSGE$id, symbole_extraction),
          MANIFEST_OCSGE$id),
        stats::setNames(
          lapply(MANIFEST_OCSGE_PATCH$id, symbole_extraction),
          MANIFEST_OCSGE_PATCH$id)),
      brut_builder = "construire_brut_etats_ocsge",
      vintages_builder = NULL,
      raccordement = FALSE),
    enaf = list(
      slug = "enaf", nom = "agregats_enaf", brut = "brut_enaf",
      agregateur = "construire_agregats_enaf",
      vintages = "vintages_table_enaf",
      entrees = list(bracket = as.name("brut_population_bracket"),
                     squelette = as.name("squelette_canonique")),
      sources = as.character(c(MANIFEST_EPCI$id, MANIFEST_CONSOENAF$id)),
      sources_brut = as.character(MANIFEST_CONSOENAF$id),
      extractions_brut = list(epci = symbole_extraction("epci")),
      brut_builder = "construire_brut_consoenaf",
      vintages_builder = NULL,
      raccordement = FALSE),
    # Issue #1424 S7 P4 : l'ancien bundle programmes est scindé en deux
    # agrégats par bloc de colonnes — les adhésions ANCT (matrice d'ancrage +
    # ort_signee) et les subventions SCDL (année de référence + montant annuel
    # + ventilation par domaine). Les deux blocs du bundle étaient déjà deux
    # calculs indépendants joints sur l'univers de la base EPCI. Le brut des
    # subventions EST l'ancien relais de conventions tracé par contenu
    # (`conventions_subventions_programmes` devient `brut_subventions`, lu par
    # construire_brut_subventions) ; le brut des adhésions garde son builder
    # des cinq lecteurs ANCT. L'union de leurs sources égale les 6 ids de
    # l'ancien bundle, dans le même ordre.
    membres_programmes = list(
      slug = "membres_programmes", nom = "agregats_membres_programmes",
      brut = "brut_membres_programmes",
      agregateur = "construire_agregats_membres_programmes",
      vintages = "vintages_table_membres_programmes",
      entrees = list(
        base_epci = as.name("base_epci"),
        vintages = as.name("vintages_table_membres_programmes")),
      sources = as.character(c(MANIFEST_ACV$id, MANIFEST_PVD$id,
                               MANIFEST_CRTE$id, MANIFEST_TI$id,
                               MANIFEST_ORT$id)),
      sources_brut = NULL,
      extractions_brut = NULL,
      brut_builder = "construire_donnees_programmes",
      vintages_builder = NULL,
      raccordement = FALSE),
    subventions = list(
      slug = "subventions", nom = "agregats_subventions",
      brut = "brut_subventions",
      agregateur = "construire_agregats_subventions",
      vintages = "vintages_table_subventions",
      entrees = list(
        base_epci = as.name("base_epci"),
        vintages = as.name("vintages_table_subventions")),
      sources = as.character(MANIFEST_SUBVENTIONS$id),
      sources_brut = NULL,
      extractions_brut = NULL,
      brut_builder = "construire_brut_subventions",
      vintages_builder = NULL,
      raccordement = FALSE),
    # #1363 PR3 : l'ancienne entrée couche 1 seule `mobilite` (brut_mobilite,
    # vintages_table_mobilite, chaîne raccordement_mobilite) est SUPPRIMÉE —
    # ses 16 ressources v2 sont déclarées ci-dessous sur les HUIT agrégats
    # de la scission PR1, et la chaîne épinglée du raccordement est portée par
    # l'entrée `raccordement`. Le code du seam v1 reste hors graphe jusqu'à
    # PR5 (aucune cible ne le construit).
    # #1363 PR1 : la scission par calcul de Mobilité — HUIT agrégats couche 1
    # (non-AEDAR) sur les bruts d'une famille de source chacun, le squelette
    # canonique partagé, et la population RP 2023 canonique de l'agrégat
    # population (Q-M9 : un seul dénominateur /1 000, la source RP estampillée
    # `serie_historique`).
    voitures_menage = list(
      slug = "voitures_menage", nom = "agregats_voitures_menage",
      brut = "brut_voitures_menage",
      agregateur = "construire_agregats_voitures_menage",
      vintages = "vintages_table_voitures_menage",
      entrees = list(squelette = as.name("squelette_canonique")),
      sources = as.character(MANIFEST_RP_LOGEMENT$id),
      sources_brut = character(0),
      extractions_brut = list(
        logements = symbole_extraction("logements")),
      brut_builder = "construire_brut_voitures_menage",
      vintages_builder = NULL,
      raccordement = FALSE),
    reseaux = list(
      slug = "reseaux", nom = "agregats_reseaux",
      brut = "brut_reseaux_osm",
      agregateur = "construire_agregats_reseaux",
      vintages = "vintages_table_reseaux",
      entrees = list(
        amenagements = as.name("brut_amenagements_cyclables"),
        limites = as.name("brut_communes_limites"),
        population = as.name("agregats_population"),
        squelette = as.name("squelette_canonique")),
      sources = as.character(c(
        MANIFEST_OSM_RESEAUX$id, MANIFEST_AMENAGEMENTS_CYCLABLES$id,
        MANIFEST_COMMUNES_LIMITES$id, MANIFEST_COG_PASSAGE$id,
        MANIFEST_SERIE_HISTORIQUE$id)),
      sources_brut = as.character(MANIFEST_OSM_RESEAUX$id),
      extractions_brut = NULL,
      brut_builder = "construire_brut_reseaux_osm",
      vintages_builder = NULL,
      raccordement = FALSE),
    surface_routiere = list(
      slug = "surface_routiere", nom = "agregats_surface_routiere",
      brut = "brut_surface_routiere",
      agregateur = "construire_agregats_surface_routiere",
      vintages = "vintages_table_surface_routiere",
      entrees = list(
        limites = as.name("brut_communes_limites"),
        squelette = as.name("squelette_canonique")),
      sources = as.character(c(
        MANIFEST_COMMUNES_LIMITES$id,
        IDS_OCSGE_ARTIFICIALISATION_COURANTS)),
      sources_brut = character(0),
      extractions_brut = stats::setNames(
        lapply(IDS_OCSGE_ARTIFICIALISATION_COURANTS, symbole_extraction),
        IDS_OCSGE_ARTIFICIALISATION_COURANTS),
      brut_builder = "construire_brut_surface_routiere",
      vintages_builder = "vintages_surface_routiere",
      raccordement = FALSE),
    offre_tc = list(
      slug = "offre_tc", nom = "agregats_offre_tc",
      brut = "brut_offre_tc",
      agregateur = "construire_agregats_offre_tc",
      vintages = "vintages_table_offre_tc",
      entrees = list(squelette = as.name("squelette_canonique")),
      sources = as.character(c(
        MANIFEST_KORRIGO$id, MANIFEST_AEDAR_ADRESSES$id)),
      sources_brut = as.character(MANIFEST_AEDAR_ADRESSES$id),
      extractions_brut = list(
        korrigo = symbole_extraction("korrigo")),
      brut_builder = "construire_brut_offre_tc",
      vintages_builder = "vintages_offre_tc",
      raccordement = FALSE),
    offre_cyclable = list(
      slug = "offre_cyclable", nom = "agregats_offre_cyclable",
      brut = "brut_amenagements_cyclables",
      agregateur = "construire_agregats_offre_cyclable",
      vintages = "vintages_table_offre_cyclable",
      entrees = list(
        population = as.name("agregats_population"),
        squelette = as.name("squelette_canonique")),
      sources = as.character(c(
        MANIFEST_AMENAGEMENTS_CYCLABLES$id, MANIFEST_COG_PASSAGE$id,
        MANIFEST_SERIE_HISTORIQUE$id)),
      sources_brut = as.character(MANIFEST_AMENAGEMENTS_CYCLABLES$id),
      extractions_brut = list(
        cog_passage = symbole_extraction("cog_passage")),
      brut_builder = "construire_brut_amenagements_cyclables",
      vintages_builder = NULL,
      raccordement = FALSE),
    stationnement = list(
      slug = "stationnement", nom = "agregats_stationnement",
      brut = "brut_stationnement",
      agregateur = "construire_agregats_stationnement",
      vintages = "vintages_table_stationnement",
      entrees = list(
        parkings = as.name("brut_parkings_osm"),
        osm = as.name("brut_reseaux_osm"),
        limites = as.name("brut_communes_limites"),
        population = as.name("agregats_population"),
        squelette = as.name("squelette_canonique")),
      sources = as.character(c(
        MANIFEST_STATIONNEMENT_VELO$id, MANIFEST_OSM_RESEAUX$id,
        MANIFEST_COMMUNES_LIMITES$id, MANIFEST_SERIE_HISTORIQUE$id)),
      sources_brut = as.character(MANIFEST_STATIONNEMENT_VELO$id),
      extractions_brut = NULL,
      brut_builder = "construire_brut_stationnement",
      vintages_builder = NULL,
      raccordement = FALSE),
    ravitaillement = list(
      slug = "ravitaillement", nom = "agregats_ravitaillement",
      brut = "brut_bornes",
      agregateur = "construire_agregats_ravitaillement",
      vintages = "vintages_table_ravitaillement",
      entrees = list(
        stations_service = as.name("brut_stations_service"),
        population = as.name("agregats_population"),
        squelette = as.name("squelette_canonique")),
      sources = as.character(c(
        MANIFEST_BORNES$id, MANIFEST_BPE_B316$id,
        MANIFEST_SERIE_HISTORIQUE$id)),
      sources_brut = as.character(MANIFEST_BORNES$id),
      extractions_brut = NULL,
      brut_builder = "construire_brut_bornes",
      vintages_builder = NULL,
      raccordement = FALSE),
    raccordement = list(
      slug = "raccordement", nom = "agregats_raccordement",
      brut = "brut_raccordement",
      agregateur = "construire_agregats_raccordement",
      vintages = "vintages_table_raccordement",
      entrees = list(squelette = as.name("squelette_canonique")),
      sources = as.character(c(
        MANIFEST_SNCF_VOYAGEURS$id, MANIFEST_DILA_BDL$id)),
      sources_brut = character(0),
      extractions_brut = NULL,
      brut_builder = "construire_brut_raccordement",
      vintages_builder = "vintages_raccordement",
      raccordement = TRUE),
    # #1363 PR4 : l'agrégat AEDAR (admin seulement — les zonages sont des
    # cohortes, décision owner round 2) sur les quatre agrégats territoriaux
    # épinglés par SHA-256 (brut_aedar_agregats) et le squelette canonique.
    aedar = list(
      slug = "aedar", nom = "agregats_aedar",
      brut = "brut_aedar_agregats",
      agregateur = "construire_agregats_aedar",
      vintages = "vintages_table_aedar",
      entrees = list(squelette = as.name("squelette_canonique")),
      sources = as.character(MANIFEST_AEDAR$id),
      sources_brut = NULL,
      extractions_brut = NULL,
      brut_builder = "construire_brut_aedar_agregats",
      vintages_builder = "vintages_aedar",
      raccordement = FALSE)
  )
  # Le contrat rejoue à chaque appel (même discipline que sources_registre) :
  # un agrégat fautif arrête bruyamment, jamais un run.
  verifier_contrat_registre_agregats(agregats)
  agregats
}

# sources_brut_effectives ---------------------------------------------------------
# LA règle du `sources_brut` effectif d'une entrée du registre des agrégats :
# `sources_brut` explicite, ou NULL = `sources` (le défaut des entrées sans
# divergence — artificialisation, flores, chômage et mobilité déclarent
# explicitement leurs lectures). UNE implémentation, appelée par le contrat du
# registre (ci-dessous), le graphe (_targets.R, grappe_couche1 : cibles de
# fichiers du brut) et les faits du registre (faits_registre_brut.R) — revue
# #1467 (Duplicated Code).
sources_brut_effectives <- function(entree) {
  if (is.null(entree$sources_brut)) entree$sources else entree$sources_brut
}

# verifier_contrat_registre_agregats ---------------------------------------------
# Le contrat du registre des agrégats (issue #1424 S6) : champs exacts, slugs
# uniques, `nom`/`agregateur` présents ensemble ou absents ensemble (Mobilité,
# couche 1 seule), cibles `brut_<slug>` / `vintages_table_<slug>` (ou
# partagées entre entrées jumelles — brut_sirene, #1424 S7 P3), entrées
# supplémentaires = symboles nommés uniques, sources non vides et toutes du
# registre des sources, `sources_brut` (les fichiers lus par le brut —
# NULL = `sources` ; règle exacte : non vide, sans doublon ni NA, tous du
# registre — revue #1444 KEY 3, relâchée #1424 S7 P6 D5 : il DIVERGE de
# `sources` dans les deux sens, projeté jamais lu exclu, lu jamais
# projeté inclus), `extractions_brut` (#1450 PR1 : NULL ou liste nommée
# par l'id source de symboles de cibles d'extraction, noms uniques au
# registre, disjoints des `sources_brut`, chaque cible argument du
# builder du brut ; et TOUTE source lue — effective ou extraite — doit
# être attestée par les `sources` d'au moins un agrégat, revue #1447
# KEY 1), builders (agrégateur,
# brut, vintages) existants du
# namespace — le graphe les appelle PAR SYMBOLE, un nom fautif doit refuser
# ICI, à l'assemblage, jamais au run.
verifier_contrat_registre_agregats <- function(agregats,
                                               sources = sources_registre()) {
  manquer <- function(detail) {
    stop("Contrat du registre des agrégats violé — ", detail, call. = FALSE)
  }
  if (!is.list(agregats) || !length(agregats)) {
    manquer("le registre doit être une liste non vide d'entrées")
  }
  ids_sources <- sources$id
  champs <- c("slug", "nom", "brut", "agregateur", "vintages", "entrees",
              "sources", "sources_brut", "extractions_brut", "brut_builder",
              "vintages_builder",
              "raccordement")
  builder_existe <- function(nom, slug) {
    fn <- tryCatch(getFromNamespace(nom, "lusk"), error = function(e) NULL)
    if (!is.function(fn)) {
      manquer(paste0("agrégat ", slug, " : builder inexistant dans le ",
                     "namespace lusk : ", nom))
    }
  }
  # La forme de CHAQUE entrée est vérifiée d'abord : les gardes des
  # jumelles ci-dessous lisent `brut`/`vintages` (et leurs builders) de
  # TOUTES les entrées — une entrée malformée située après la position
  # courante doit refuser par le message nommé du contrat, jamais par
  # l'erreur brute de l'opérateur `$` sur un vecteur atomique
  # (revue #1442 N3). Cette pré-boucle est l'UNIQUE vérification de forme
  # (revue #1443 N2 : la répétition dans la boucle principale était
  # inaccessible — la pré-boucle refuse d'abord).
  for (entree in agregats) {
    if (!is.list(entree) || !identical(names(entree), champs)) {
      manquer(paste0("entrée malformée (slug, nom, brut, agregateur, ",
                     "vintages, entrees, sources, sources_brut, ",
                     "extractions_brut, brut_builder, ",
                     "vintages_builder, raccordement attendus)"))
    }
  }
  slugs <- character(0)
  for (entree in agregats) {
    slug <- entree$slug
    if (!is.character(slug) || length(slug) != 1L || is.na(slug) ||
        !nzchar(slug)) {
      manquer("slug doit être une seule chaîne non vide")
    }
    slugs <- c(slugs, slug)
    if (xor(is.null(entree$nom), is.null(entree$agregateur))) {
      manquer(paste0("agrégat ", slug, " : nom et agregateur doivent être ",
                     "présents ensemble ou absents ensemble"))
    }
    # Nommage brut/vintages (issue #1424 S7 P3) : `brut_<slug>` /
    # `vintages_table_<slug>` SAUF partage déclaré entre entrées jumelles
    # (le snapshot SIRENE alimente éco + structure : brut_sirene /
    # vintages_table_sirene, UNE cible chacune au graphe). Un partage
    # n'est licite qu'entre entrées identiques en builder et en sources
    # effectives (brut : sources_brut effectives ; vintages : sources) —
    # sinon la déduplication du graphe masquerait une divergence ; un nom
    # propre au slug reste la règle pour tout le reste.
    if (!is.character(entree$brut) || length(entree$brut) != 1L ||
        is.na(entree$brut) || !grepl("^brut_.+$", entree$brut) ||
        !is.character(entree$vintages) || length(entree$vintages) != 1L ||
        is.na(entree$vintages) || !grepl("^vintages_table_.+$", entree$vintages)) {
      manquer(paste0("agrégat ", slug, " : brut/vintages doivent être des ",
                     "noms brut_<…> / vintages_table_<…>"))
    }
    jumelles_brut <- Filter(
      function(a) identical(a$brut, entree$brut), agregats)
    if (length(jumelles_brut) == 1L) {
      if (!identical(entree$brut, paste0("brut_", slug)) &&
          !entree$brut %in% bruts_mobilite_nommes_par_contenu()) {
        manquer(paste0("agrégat ", slug, " : brut non partagé doit être ",
                       "nommé brut_", slug))
      }
    } else if (!all(vapply(jumelles_brut, function(a) {
      identical(a$brut_builder, entree$brut_builder) &&
        identical(sources_brut_effectives(a), sources_brut_effectives(entree)) &&
        identical(a$extractions_brut, entree$extractions_brut)
    }, logical(1)))) {
      manquer(paste0("agrégat ", slug, " : brut partagé ", entree$brut,
                     " entre entrées divergentes (builder ou sources_brut)"))
    }
    jumelles_vintages <- Filter(
      function(a) identical(a$vintages, entree$vintages), agregats)
    if (length(jumelles_vintages) == 1L) {
      if (!identical(entree$vintages, paste0("vintages_table_", slug))) {
        manquer(paste0("agrégat ", slug,
                       " : vintages non partagées doivent être nommées ",
                       "vintages_table_", slug))
      }
    } else if (!all(vapply(jumelles_vintages, function(a) {
      identical(a$vintages_builder, entree$vintages_builder) &&
        identical(a$sources, entree$sources)
    }, logical(1)))) {
      manquer(paste0("agrégat ", slug, " : vintages partagées ",
                     entree$vintages,
                     " entre entrées divergentes (builder ou sources)"))
    }
    if (!is.list(entree$entrees) ||
        (length(entree$entrees) > 0L &&
         (is.null(names(entree$entrees)) ||
          any(!nzchar(names(entree$entrees))) ||
          anyDuplicated(names(entree$entrees)) ||
          !all(vapply(entree$entrees, is.symbol, logical(1)))))) {
      manquer(paste0("agrégat ", slug, " : entrees doit être une liste de ",
                     "symboles nommés uniques"))
    }
    if (!is.character(entree$sources) || !length(entree$sources) ||
        anyNA(entree$sources) || anyDuplicated(entree$sources)) {
      manquer(paste0("agrégat ", slug, " : sources doit être un vecteur ",
                     "d'ids non vide et sans doublon"))
    }
    inconnues <- setdiff(entree$sources, ids_sources)
    if (length(inconnues)) {
      manquer(paste0("agrégat ", slug, " : source(s) hors registre : ",
                     paste(inconnues, collapse = ", ")))
    }
    # `sources_brut` explicite (revue #1444 KEY 3, relâchée #1424 S7 P6
    # D5) : la règle exacte — vecteur d'ids sans doublon ni NA, tous au
    # REGISTRE des sources. Plus d'exigence de sous-ensemble des
    # `sources` projetées : un fichier lu sans être projeté par SES
    # vintages (communes_limites/cog de l'artificialisation) est licite
    # s'il est attesté ailleurs (garde d'attestation après la boucle) — la
    # correction des lectures vit dans les entrées réelles, épinglée par
    # les tests de graphe. Depuis #1450 PR2, le vecteur peut être VIDE
    # (`character(0)` = le brut ne lit aucune source directement) :
    # licite seulement avec des `extractions_brut` non NULL (toutes ses
    # lectures passent par les cibles d'extraction) ou quand le trait
    # raccordement est câblé sur le builder (formal `raccordement_raccordement`,
    # ci-dessous) — un brut qui ne lit rien du tout est refusé.
    if (!is.null(entree$sources_brut)) {
      if (!is.character(entree$sources_brut) ||
          anyNA(entree$sources_brut) || anyDuplicated(entree$sources_brut)) {
        manquer(paste0("agrégat ", slug, " : sources_brut doit être un ",
                       "vecteur d'ids non vide et sans doublon"))
      }
      # L'exemption « sources_brut vide » n'est licite que si le trait
      # raccordement fournit réellement l'entrée au brut : le builder du brut
      # doit déclarer le formal `raccordement_raccordement` (le MÊME test que
      # `_targets.R` + `grappe_couche1`, qui ne câble le trait que sur ce
      # formal). Un drapeau `raccordement = TRUE` sur un builder sans le trait
      # ne suffit pas — le brut ne lirait rien du tout.
      if (!length(entree$sources_brut) && is.null(entree$extractions_brut)) {
        fn_brut <- tryCatch(
          getFromNamespace(entree$brut_builder, "lusk"),
          error = function(e) NULL)
        trait_cable <- is.function(fn_brut) &&
          "raccordement_raccordement" %in% names(formals(fn_brut))
        if (!trait_cable) {
          manquer(paste0("agrégat ", slug, " : sources_brut vide sans ",
                         "extractions_brut — le brut ne lirait aucune source"))
        }
      }
      inconnues_brut <- setdiff(entree$sources_brut, ids_sources)
      if (length(inconnues_brut)) {
        manquer(paste0("agrégat ", slug, " : sources_brut hors registre : ",
                       paste(inconnues_brut, collapse = ", ")))
      }
    }
    # `extractions_brut` (#1450 PR1) : NULL, ou liste NON VIDE nommée par
    # des ids de sources uniques du registre, valeurs = symboles des
    # cibles d'extraction. Une source y est lue via l'écrivain unique —
    # jamais aussi en `sources_brut` (le brut ne lit pas son zip : la
    # fraîcheur traverse l'extraction) — et chaque cible est passée au
    # builder du brut comme argument de son nom (le graphe la lui transmet
    # par symbole ; un nom sans formal échouerait au run, il refuse ici).
    if (!is.null(entree$extractions_brut)) {
      extractions <- entree$extractions_brut
      if (!is.list(extractions) || !length(extractions) ||
          is.null(names(extractions)) ||
          any(!nzchar(names(extractions))) ||
          anyDuplicated(names(extractions)) ||
          !all(vapply(extractions, is.symbol, logical(1)))) {
        manquer(paste0("agrégat ", slug, " : extractions_brut doit être ",
                       "une liste nommée de symboles, noms uniques"))
      }
      # Les VALEURS aussi sont uniques (revue #1451, nit du contrat PR1) :
      # deux ids pointant sur la même cible passeraient le graphe en
      # silence (déduplication par nom d'argument) — refusé ici.
      symboles_extraction <- vapply(extractions, as.character, character(1))
      if (anyDuplicated(symboles_extraction)) {
        manquer(paste0("agrégat ", slug, " : extractions_brut : cible(s) ",
                       "d'extraction dupliquée(s) : ",
                       paste(unique(symboles_extraction[
                         duplicated(symboles_extraction)]),
                         collapse = ", ")))
      }
      inconnues_extraction <- setdiff(names(extractions), ids_sources)
      if (length(inconnues_extraction)) {
        manquer(paste0("agrégat ", slug,
                       " : extractions_brut hors registre : ",
                       paste(inconnues_extraction, collapse = ", ")))
      }
      # La cible d'extraction doit être DÉCLARÉE (membres_extraction(),
      # extraction.R — la déclaration unique des membres par source) : une
      # extraction sans membres déclarés ne peut pas être câblée au graphe.
      non_declarees <- setdiff(names(extractions), names(membres_extraction()))
      if (length(non_declarees)) {
        manquer(paste0("agrégat ", slug,
                       " : extractions_brut sans membres déclarés : ",
                       paste(non_declarees, collapse = ", ")))
      }
      recoupement <- intersect(names(extractions),
                               sources_brut_effectives(entree))
      if (length(recoupement)) {
        manquer(paste0("agrégat ", slug,
                       " : extractions_brut et sources_brut se recoupent : ",
                       paste(recoupement, collapse = ", ")))
      }
      fn_brut <- tryCatch(getFromNamespace(entree$brut_builder, "lusk"),
                          error = function(e) NULL)
      if (is.function(fn_brut)) {
        cibles_sans_argument <- setdiff(
          vapply(extractions, as.character, character(1)),
          names(formals(fn_brut)))
        if (length(cibles_sans_argument)) {
          manquer(paste0("agrégat ", slug,
                         " : extractions_brut : cible(s) sans argument ",
                         "chez le builder ", entree$brut_builder, " : ",
                         paste(cibles_sans_argument, collapse = ", ")))
        }
      }
    }
    if (!is.logical(entree$raccordement) ||
        length(entree$raccordement) != 1L || is.na(entree$raccordement)) {
      manquer(paste0("agrégat ", slug, " : raccordement doit être TRUE ou FALSE"))
    }
    if (!is.null(entree$agregateur)) builder_existe(entree$agregateur, slug)
    builder_existe(entree$brut_builder, slug)
    # `vintages_builder = NULL` = projection directe du registre par le graphe
    # (issue #1424 S7 P0 : les ex-wrappers `vintages_<thème>()` qui ne faisaient
    # que projeter leur manifeste sont supprimés) ; non-NULL = calcul réel
    # conservé sous son nom de contenu (vintages_dpe : le repli DPE sur le
    # cache ; vintages_surface_routiere / vintages_raccordement : leurs sources
    # composites et épingles).
    if (!is.null(entree$vintages_builder)) {
      builder_existe(entree$vintages_builder, slug)
    }
  }
  if (anyDuplicated(slugs)) {
    manquer(paste0("slug dupliqué : ",
                   paste(unique(slugs[duplicated(slugs)]), collapse = ", ")))
  }
  # Attestation des lectures (#1450 PR1, revue #1447 KEY 1) : toute source
  # LUE par un brut — `sources_brut` effectif, plus les sources atteintes
  # via ses cibles d'extraction — doit être attestée par les `sources`
  # (projetées par les vintages) d'AU MOINS UN agrégat du registre : ses
  # propres vintages le plus souvent, un autre agrégat aussi (epci,
  # communes_limites, cog_passage…), jamais aucun (les ids du référentiel
  # seul — aav2020 & consorts — sont l'exposition concrète). Sans cette
  # garde, un brut piloterait ses faits par une source dont aucune table
  # des vintages n'atteste jamais la date ni la référence.
  sources_attestees <- unique(unlist(
    lapply(agregats, function(a) a$sources), use.names = FALSE))
  for (entree in agregats) {
    lues <- sources_brut_effectives(entree)
    if (!is.null(entree$extractions_brut)) {
      lues <- union(lues, names(entree$extractions_brut))
    }
    non_attestees <- setdiff(lues, sources_attestees)
    if (length(non_attestees)) {
      manquer(paste0("agrégat ", entree$slug,
                     " : source(s) lue(s) non attestée(s) par les ",
                     "vintages : ",
                     paste(non_attestees, collapse = ", ")))
    }
  }
  TRUE
}

# verifier_contrat_registre_ressources -------------------------------------------
# Le contrat du registre : au moins une entrée, champs exacts, ids uniques,
# builder = `ressource_<id>`, agrégat déclaré et vintages = ceux de cet
# agrégat. Toute violation arrête bruyamment en nommant la valeur fautive.
verifier_contrat_registre_ressources <- function(registre, agregats) {
  manquer <- function(detail) {
    stop("Contrat du registre des ressources violé — ", detail, call. = FALSE)
  }
  if (!is.list(registre) || !length(registre)) {
    manquer("le registre doit être une liste non vide d'entrées")
  }
  # Seuls les agrégats à formes portent une cible `nom` (Mobilité, couche 1
  # seule jusqu'à #1363, a `nom = NULL` — aucune ressource ne le référence).
  agregats_a_formes <- Filter(function(a) !is.null(a$nom), agregats)
  noms_agregats <- vapply(agregats_a_formes, function(a) a$nom, character(1))
  vintages_agregats <- vapply(agregats_a_formes, function(a) a$vintages,
                              character(1))
  for (entree in registre) {
    if (!identical(names(entree), c("id", "builder", "agregat", "vintages")) ||
        !all(vapply(entree, function(x) is.character(x) && length(x) == 1L &&
                      nzchar(x), logical(1)))) {
      manquer("entrée malformée (id, builder, agregat, vintages attendus)")
    }
    if (!identical(entree$builder, paste0("ressource_", entree$id))) {
      manquer(paste0("builder ", entree$builder, " ≠ ressource_", entree$id))
    }
    rang <- match(entree$agregat, noms_agregats)
    if (is.na(rang)) {
      manquer(paste0("agrégat ", entree$agregat, " non déclaré"))
    }
    if (!identical(entree$vintages, vintages_agregats[[rang]])) {
      manquer(paste0("vintages ", entree$vintages,
                     " ≠ ceux de l'agrégat ", entree$agregat))
    }
  }
  ids <- vapply(registre, function(e) e$id, character(1))
  if (anyDuplicated(ids)) {
    manquer(paste0("id dupliqué : ",
                   paste(unique(ids[duplicated(ids)]), collapse = ", ")))
  }
  TRUE
}

# registre_ressources -------------------------------------------------------------
# Les 25 entrées expédiées, assemblées à l'appel dans l'ordre des inventaires
# des producteurs (#1361 habitat désormais scindé logement_stock/dpe/prix_dvf
# en S7 P2, #1359 population, #1360 économie,
# #1362 milieux scindé artificialisation/enaf en S7 P5, #1364 programmes
# scindé membres/subventions en S7 P4 — l'ordre des ex-vecteurs RESSOURCES_*).
# Le contrat rejoue à chaque appel contre registre_agregats().
registre_ressources <- function() {
  declare <- function(id, agregat, vintages) {
    list(id = id, builder = paste0("ressource_", id), agregat = agregat,
         vintages = vintages)
  }
  par_producteur <- function(ids, agregat, vintages) {
    lapply(ids, function(id) declare(id, agregat, vintages))
  }
  registre <- c(
    par_producteur(
      c("mix_logements", "statut", "age_du_bati", "type"),
      "agregats_logement_stock", "vintages_table_logement_stock"),
    par_producteur(
      c("part_passoires", "distribution_dpe"),
      "agregats_dpe", "vintages_table_dpe"),
    par_producteur(
      c("prix_m2"),
      "agregats_prix_dvf", "vintages_table_prix_dvf"),
    par_producteur(
      c("densite", "structure_age", "evolution_population", "taille_menages",
        "taux_solde_naturel", "taux_solde_migratoire", "population"),
      "agregats_population", "vintages_table_population"),
    par_producteur(
      c("effectifs_salaries"), "agregats_effectifs_salaries",
      "vintages_table_effectifs_salaries"),
    par_producteur(
      c("chomage"), "agregats_chomage", "vintages_table_chomage"),
    par_producteur(
      c("eco_activites"), "agregats_eco_activites", "vintages_table_sirene"),
    par_producteur(
      c("structure_etablissements"), "agregats_structure_etablissements",
      "vintages_table_sirene"),
    par_producteur(
      c("artif_par_habitant"),
      "agregats_artificialisation", "vintages_table_artificialisation"),
    par_producteur(
      c("conso_enaf_annuel", "part_surface_consoenaf"),
      "agregats_enaf", "vintages_table_enaf"),
    par_producteur(
      c("couverture_programmes", "convention_valant_ort"),
      "agregats_membres_programmes", "vintages_table_membres_programmes"),
    par_producteur(
      c("subventions_annuelles", "subventions_par_domaine"),
      "agregats_subventions", "vintages_table_subventions"),
    # #1363 PR3 : les 16 ressources non-AEDAR de Mobilité, sur les huit
    # agrégats de la scission PR1 (design §1, ordre des inventaires).
    par_producteur(
      c("voitures_menage"),
      "agregats_voitures_menage", "vintages_table_voitures_menage"),
    par_producteur(
      c("reseaux", "reseaux_par_habitant"),
      "agregats_reseaux", "vintages_table_reseaux"),
    par_producteur(
      c("surface_reseaux_routiers"),
      "agregats_surface_routiere", "vintages_table_surface_routiere"),
    par_producteur(
      c("offre_tc"),
      "agregats_offre_tc", "vintages_table_offre_tc"),
    par_producteur(
      c("offre_cyclable", "offre_cyclable_par_habitant"),
      "agregats_offre_cyclable", "vintages_table_offre_cyclable"),
    par_producteur(
      c("places_stationnement_velo_1000",
        "places_stationnement_voiture_1000",
        "stationnement_velo_par_voiture"),
      "agregats_stationnement", "vintages_table_stationnement"),
    par_producteur(
      c("bornes_recharge", "bornes_recharge_1000", "stations_service",
        "stations_service_1000", "bornes_ev_par_station_service"),
      "agregats_ravitaillement", "vintages_table_ravitaillement"),
    par_producteur(
      c("raccordement_courbe"),
      "agregats_raccordement", "vintages_table_raccordement"),
    # #1363 PR4 : les ressources AEDAR (Q-A1), admin seulement ; #1522 sépare
    # les synthèses `aedar_volume` / `aedar_diversite`.
    par_producteur(
      c("aedar_part", "aedar_moyenne", "aedar_distribution",
        "aedar_volume", "aedar_diversite"),
      "agregats_aedar", "vintages_table_aedar")
  )
  verifier_contrat_registre_ressources(registre, registre_agregats())
  registre
}

# ids_ressources_registre ---------------------------------------------------------
# Les ids du registre, dans l'ordre de déclaration : tous (slug = NULL) ou
# ceux d'un producteur (slug = son agrégat — résolu dans registre_agregats(),
# issue #1424 S6 : plus de map slug->agrégat séparé, le slug vit sur l'entrée).
ids_ressources_registre <- function(slug = NULL) {
  registre <- registre_ressources()
  ids <- vapply(registre, function(e) e$id, character(1))
  if (is.null(slug)) return(ids)
  if (length(slug) != 1L) {
    stop("ids_ressources_registre — slug doit être un seul agrégat, pas ",
         length(slug), " valeurs.", call. = FALSE)
  }
  agregats <- registre_agregats()
  rang <- match(slug, vapply(agregats, function(a) a$slug, character(1)))
  if (is.na(rang)) {
    stop("ids_ressources_registre — slug inconnu : ", slug, call. = FALSE)
  }
  agregat <- agregats[[rang]]$nom
  if (is.null(agregat)) return(character(0))
  ids[vapply(registre, function(e) identical(e$agregat, agregat), logical(1))]
}
