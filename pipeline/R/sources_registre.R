# sources_registre ------------------------------------------------------------------
# Le registre des sources téléchargées (issue #1424, tranche S1 ; S2 câble le
# graphe dessus) : UNE ligne par fichier, assemblé à l'APPEL par
# sources_registre() depuis les fragments canoniques MANIFEST_* et trois
# vues qui portent leurs lignes propres sans doublon —
# MANIFEST_DEMOGRAPHIE (menages/age_detail ; ses lignes serie/epci sont les
# fragments canoniques liés), MANIFEST_ECONOMIE et
# MANIFEST_PROGRAMMES_COMPLET (bundles de leurs fragments) : aucune ligne
# déclarée deux fois, le contrat le refuse bruyamment. Depuis S2, le
# graphe télécharge par source depuis ce registre (`source_<id>` /
# `fichier_<id>`, _targets.R) et chaque manifeste de thème est une VUE du
# registre sur son sous-ensemble d'ids (les fragments partagés y sont liés
# une seule fois : MANIFEST_EPCI, MANIFEST_MILIEUX_SERIE_HISTORIQUE,
# MANIFEST_HABITAT_RP et le sous-ensemble courant de MANIFEST_MILIEUX_OCSGE).
#
# AUCUN objet registre au chargement du package — délibéré (revue #1427) :
# un assemblage au niveau supérieur dépendrait de l'ordre alphabétique de
# chargement des fichiers (pas de champ Collate dans ce package), couplage
# fragile que le layout S7 casserait (sources_registre.R trierait alors avant
# sources_rp.R). À l'appel, tous les fichiers sont chargés : l'assemblage est
# correct quel que soit l'ordre alphabétique, présent ou futur. Le coût est
# nul en pratique (un bind_rows de 75 lignes déclarées) : pas de valeur cachée
# au niveau supérieur à maintenir cohérente avec les fragments.
#
# L'assemblage (S2) lie chaque fragment canonique une fois — plus les trois
# vues ci-dessus, sièges des lignes sans fragment propre (menages,
# age_detail, le bundle Économie, le bundle Programmes complet). Les lignes
# partagées (`epci`, `serie_historique`, `logements`, les archives OCS-GE)
# entrent dans le bind une seule fois, par leur fragment ou par la vue qui
# le lie — jamais les deux : 67 lignes déclarées, 67 fichiers distincts,
# 67 ids distincts, et tout doublon réintroduit fait échouer le contrat.
#
# Déduplication (décisions du 2026-12-13, design-1424 §1.2/§2) : les ids
# canoniques gardés sont les ids publiés — epci, serie_historique, logements,
# ocsge_artificialisation_* — et les doublons rp_logement_princ et
# ocsge_reseaux_* (IDS_SOURCES_RETIRES) ne sont plus déclarés nulle part.
# Pour le RP logements, la ligne gardée est celle de l'Habitat :
# sa date_publication 2026-06-30 (Q2) est celle du dossier complet que toutes
# les lignes RP portent ; la date 2026-07-29 de la copie Mobilité a disparu
# avec sa déclaration. Pour `serie_historique`, la ligne gardée est le
# fragment MANIFEST_MILIEUX_SERIE_HISTORIQUE (déclaré dans
# manifest_milieux.R, que theme_demographie.R lie) : seule sa `note` — non
# publiée — diffère de l'ancienne copie Démographie, tous les champs publiés
# (id, source, vintage, dates, licence) sont identiques. Pour `epci`, la
# ligne gardée est MANIFEST_EPCI (manifest_epci.R), à l'identique de ses
# trois anciennes copies.
#
# Schéma = union des colonnes des manifestes d'aujourd'hui (COLONNES_SOURCES) :
# le noyau commun, la colonne liste `pull` des quatre lignes DPE (type api),
# les extras SIRENE (lus par reshape_economie_sirene.R) et Flores, la colonne
# `vintage_basis` des fragments Mobilité osm/korrigo/bornes, et le `sha256`
# épinglé des classes et des appartenances. Le schéma est FERMÉ :
# verifier_contrat_sources() refuse toute colonne manquante ou surnuméraire —
# en ajouter une est un acte délibéré qui étend COLONNES_SOURCES et le test
# qui l'épingle.

# COLONNES_SOURCES ---------------------------------------------------------------
# Le schéma fermé du registre : l'union exacte des colonnes des neuf
# manifestes assemblés (voir l'en-tête). Les lignes sans la valeur d'une
# colonne optionnelle portent NA (ou NULL dans la colonne liste `pull`) —
# le remplissage standard de dplyr::bind_rows lors de l'union.
COLONNES_SOURCES <- c(
  "id", "source", "url", "fichier", "vintage", "date_reference",
  "date_publication", "licence", "note", "mode", "type", "pull",
  "naf_version", "date_extraction", "champ_commune", "champ_actif",
  "champ_naf", "champ_libelle", "champ_traitement", "regle_selection",
  "classification", "mesures", "tranches_effectifs", "geographie",
  "vintage_basis", "sha256"
)

# verifier_contrat_sources --------------------------------------------------------
# Le contrat du registre : une ligne par fichier, jamais vide. Schéma exact
# (ensemble de colonnes ET ordre — l'ordre est celui de l'union bind_rows,
# épinglé par le test), id unique et présent, fichier unique et présent —
# toute violation arrête bruyamment en nommant les valeurs fautives.
# sources_registre() le rejoue à chaque appel : un registre cassé échoue à
# l'appel, jamais en silence dans un run.
verifier_contrat_sources <- function(sources) {
  manquer <- function(champ, detail) {
    stop(sprintf("Contrat du registre des sources violé — %s : %s.", champ,
                 detail), call. = FALSE)
  }
  if (!inherits(sources, "tbl_df")) {
    manquer("forme", "le registre doit être un tibble")
  }
  if (!identical(names(sources), COLONNES_SOURCES)) {
    manquantes <- setdiff(COLONNES_SOURCES, names(sources))
    surnumeraires <- setdiff(names(sources), COLONNES_SOURCES)
    details <- character(0)
    if (length(manquantes) > 0L) {
      details <- c(details, paste0("colonne(s) absente(s) : ",
                                   paste(manquantes, collapse = ", ")))
    }
    if (length(surnumeraires) > 0L) {
      details <- c(details, paste0("colonne(s) hors schéma : ",
                                   paste(surnumeraires, collapse = ", ")))
    }
    if (length(details) == 0L) {
      details <- "même ensemble de colonnes, ordre différent de COLONNES_SOURCES"
    }
    manquer("colonnes", paste(details, collapse = "; "))
  }
  if (nrow(sources) == 0L) {
    manquer("forme", "registre vide (aucune source)")
  }
  if (anyNA(sources$id) || any(sources$id == "")) {
    manquer("id", "id manquant ou vide")
  }
  if (anyDuplicated(sources$id) > 0L) {
    manquer("id", paste0("id dupliqué(s) : ", paste(
      unique(sources$id[duplicated(sources$id)]), collapse = ", ")))
  }
  if (anyNA(sources$fichier) || any(sources$fichier == "")) {
    manquer("fichier", "fichier manquant ou vide")
  }
  if (anyDuplicated(sources$fichier) > 0L) {
    manquer("fichier", paste0("fichier dupliqué(s) : ", paste(
      unique(sources$fichier[duplicated(sources$fichier)]), collapse = ", ")))
  }
  invisible(TRUE)
}

# IDS_SOURCES_RETIRES ---------------------------------------------------------------
# Les doublons RETIRÉS (Q1, décision du 2026-12-13 ; retrait effectif en S2) :
# la ligne Mobilité du RP logements (rp_logement_princ, même fichier que
# `logements` mais date_publication 2026-07-29) et les quatre lignes
# `ocsge_reseaux_*` (mêmes archives que les `ocsge_artificialisation_*` de
# Milieux, qui portent les ids publiés). Depuis S2 aucune déclaration ne les
# porte plus : l'ensemble est figé ici comme trace de la décision — il sert
# au filtrage du sidecar de digests (source_digests.R) et aux contrats de
# tests qui épinglent leur absence. L'assemblage du registre ne filtre plus
# rien : un doublon réintroduit ferait échouer verifier_contrat_sources().
IDS_SOURCES_RETIRES <- c(
  "rp_logement_princ", "ocsge_reseaux_22_2025", "ocsge_reseaux_29_2024",
  "ocsge_reseaux_35_2023", "ocsge_reseaux_56_2024"
)

# sources_registre ------------------------------------------------------------------
# L'assemblage, à l'appel (voir l'en-tête : aucun objet au chargement, aucune
# dépendance à l'ordre des fichiers). Issue #1424 S2 : le registre est
# assemblé depuis les fragments canoniques — chaque ligne déclarée une seule
# fois, dans l'ordre historique du registre S1 — plus les trois vues sans
# ligne partagée en double (MANIFEST_DEMOGRAPHIE : menages/age_detail, ses
# lignes serie/epci étant les fragments canoniques liés ; MANIFEST_ECONOMIE
# et MANIFEST_PROGRAMMES_COMPLET : bundles de leurs fragments). Aucun
# filtre : verifier_contrat_sources() rejoue le
# contrat (id et fichier uniques) avant de rendre la table — un doublon
# réintroduit dans un fragment fait échouer l'appel, jamais un run.
sources_registre <- function() {
  registre <- dplyr::bind_rows(
    MANIFEST_DEMOGRAPHIE,
    MANIFEST_HABITAT_RP,
    MANIFEST_HABITAT_DVF,
    MANIFEST_HABITAT_DPE,
    MANIFEST_ECONOMIE,
    MANIFEST_MILIEUX_CONSOENAF,
    MANIFEST_MILIEUX_OCSGE,
    MANIFEST_MILIEUX_PATCH,
    MANIFEST_MOBILITE_OSM_RESEAUX,
    MANIFEST_MOBILITE_AMENAGEMENTS_CYCLABLES,
    MANIFEST_MOBILITE_COMMUNES_LIMITES,
    MANIFEST_MOBILITE_KORRIGO,
    MANIFEST_MOBILITE_BORNES,
    MANIFEST_MOBILITE_STATIONNEMENT_VELO,
    MANIFEST_MOBILITE_BPE_B316,
    MANIFEST_MOBILITE_COG_PASSAGE,
    MANIFEST_MOBILITE_SNCF_VOYAGEURS,
    MANIFEST_MOBILITE_DILA_BDL,
    MANIFEST_PROGRAMMES_COMPLET,
    MANIFEST_CLASSES_DENSITE,
    MANIFEST_CLASSES_LITTORAL,
    MANIFEST_APPARTENANCES
  )
  verifier_contrat_sources(registre)
  registre
}

# sources_pour ----------------------------------------------------------------------
# Le sous-ensemble exact du registre pour un ensemble d'ids (les cibles par
# source et les gardes de vintages du graphe le consomment ; le défaut
# sources_registre() s'assemble à l'appel). La table fournie — ou assemblée —
# est d'abord vérifiée par verifier_contrat_sources() : une entrée hors
# contrat arrête ici plutôt que de rendre des lignes dupliquées en silence.
# Le contrat est ensuite un exact-cover : tout id demandé absent du registre
# arrête bruyamment en le nommant — un id mal orthographié ou retiré
# (cf. IDS_SOURCES_RETIRES) ne peut pas passer en silence. Les lignes
# reviennent dans l'ordre du registre.
sources_pour <- function(ids, sources = sources_registre()) {
  verifier_contrat_sources(sources)
  ids <- unique(as.character(ids))
  inconnus <- setdiff(ids, sources$id)
  if (length(inconnus) > 0L) {
    stop(sprintf(
      "sources_pour : source(s) inconnue(s) du registre des sources — %s.",
      paste(inconnus, collapse = ", ")), call. = FALSE)
  }
  sources[sources$id %in% ids, , drop = FALSE]
}

# suffixe_source_cible ------------------------------------------------------------
# La SEULE conversion id de source -> suffixe de nom de cible du graphe
# (issue #1424 S2 ; déplacée ici en S5, revue #1436 N-3, pour être partagée) :
# les deux ids à trait d'union du registre (`bornes-recharges`,
# `stationnement-velo`) deviennent `bornes_recharges` / `stationnement_velo`
# dans les noms `source_<id>` / `fichier_<id>` — un trait d'union ne peut pas
# vivre dans un symbole R nu (il se lirait comme une soustraction dans les
# commandes). Les ids sources eux-mêmes restent inchangés partout où ils sont
# des DONNÉES (registre, commandes `sources_pour(...)`, digests).
# Consommateurs : `symbole_fichier()` / `symbole_source_telechargee()`
# (_targets.R) et le contrat du registre des verrous (verrous_registre.R).
suffixe_source_cible <- function(id) {
  gsub("-", "_", as.character(id), fixed = TRUE)
}

# noms_referentiel_partage -------------------------------------------------------
# La source UNIQUE des noms partagés du graphe (revue #1437 S-1) : les ids de
# sources du référentiel partagé (base EPCI + les deux classifications + les
# quatre appartenances — les ids des fragments MANIFEST_* correspondants) et
# les noms des cibles partagées toujours câblées (la chaîne de référence
# territoriale). Consommateurs : _targets.R (grappe par source : ces ids ;
# garde de construction : les noms des cibles partagées assemblées doivent
# égaler `cibles`, sinon la construction refuse bruyamment) et cibles_cron()
# (graphe_cron.R : l'ensemble « défini par le run léger »). Jamais recopié à
# la main ailleurs — une dérive de nommage doit casser aux DEUX sites par la
# même constante, jamais laisser un verrou tomber en silence.
noms_referentiel_partage <- function() {
  list(
    ids_sources = c(
      "epci", MANIFEST_CLASSES_DENSITE$id, MANIFEST_CLASSES_LITTORAL$id,
      MANIFEST_APPARTENANCES$id),
    cibles = c(
      "fichier_epci_geo_api", "fichier_epci_extrait", "base_epci",
      "squelette_canonique", "classes_densite", "classes_littoral",
      "appartenances_geographiques", "zones_appartenances",
      "reference_canonique", "forme_reference_territoires")
  )
}
