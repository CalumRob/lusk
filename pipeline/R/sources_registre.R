# sources_registre ------------------------------------------------------------------
# Le registre des sources téléchargées (issue #1424, tranche S1) : UNE ligne
# par fichier, assemblé à l'APPEL par sources_registre() depuis les objets
# MANIFEST_* existants — aucune ligne retapée à la main. S1 ne change rien au
# graphe : aucun consommateur ne lit encore le registre (les manifestes de
# thème restent ce que le graphe télécharge) ; la tranche S2 en fera la source
# des cibles par source et des manifestes des vues dessus.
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
# L'assemblage part des NEUF manifestes que le graphe télécharge aujourd'hui —
# les cinq manifestes de thème, MANIFEST_PROGRAMMES_COMPLET et les trois
# manifestes référentiels partagés (classes de densité/littoral,
# appartenances) — eux-mêmes concaténations des fragments MANIFEST_* :
# 75 lignes déclarées, 67 fichiers distincts, 72 ids distincts.
#
# Déduplication (décisions du 2026-12-13, design-1424 §1.2/§2) : quatre
# ensembles de doublons déclarent le même fichier plus d'une fois (epci : trois
# fois). Les ids canoniques gardés
# sont les ids publiés — epci, serie_historique, logements,
# ocsge_artificialisation_* — et les doublons rp_logement_princ et
# ocsge_reseaux_* (IDS_SOURCES_RETIRES) sont retirés du registre. Pour le RP
# logements, la ligne gardée est celle de l'Habitat : sa date_publication
# 2026-06-30 (Q2) est celle du dossier complet que toutes les lignes RP
# portent ; la date 2026-07-29 de la copie Mobilité est le doublon qui
# disparaît. Les occurrences gardées « première vue » (epci, serie_historique,
# déclarés dans plusieurs manifestes) sont celles de MANIFEST_DEMOGRAPHIE :
# c'est l'ordre du bind_rows dans sources_registre() qui l'encode, et le
# contrat de tests (test-sources-registre.R) épingle les écarts exacts de
# chaque copie écartée — pour epci aucun écart (hormis l'artefact `pull`
# présent-mais-NULL de la copie Habitat, un artefact de bind_rows), pour
# serie_historique la seule note, non publiée.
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
# Les doublons retirés du registre (Q1, décision du 2026-12-13) : la ligne
# Mobilité du RP logements (rp_logement_princ, même fichier que `logements`
# mais date_publication 2026-07-29) et les quatre lignes `ocsge_reseaux_*`
# (mêmes archives que les `ocsge_artificialisation_*` de Milieux, qui portent
# les ids publiés). La DÉCISION de retrait vit ici ; le CONTENU de l'ensemble
# réseaux est référencé, pas retapé : IDS_OCSGE_RESEAUX (manifest_mobilite.R)
# en est la seule définition — une ligne réseaux nouvelle y entre dans le
# retrait sans que ce fichier ait à la connaître. rp_logement_princ n'a pas
# d constante existante : le littéral est sa seule définition. Les manifestes
# de thème déclarent toujours ces lignes en S1 — elles ne sont retirées que
# du REGISTRE ; S2 réécrira les déclarations.
IDS_SOURCES_RETIRES <- c("rp_logement_princ", IDS_OCSGE_RESEAUX)

# sources_registre ------------------------------------------------------------------
# L'assemblage, à l'appel (voir l'en-tête : aucun objet au chargement, aucune
# dépendance à l'ordre des fichiers). Les neuf manifestes téléchargés sont
# bind_rows dans l'ordre Démographie, Habitat, Économie, Milieux, Mobilité,
# Programmes complet, classes, appartenances — l'ordre qui rend la copie de
# Démographie la gardée pour epci et serie_historique (occurrences dupliquées
# à id égal, écartées par duplicated()) — puis les doublons à id distinct sont
# retirés (IDS_SOURCES_RETIRES), puis le contrat est rejoué avant de rendre
# la table : un registre cassé fait échouer l'appel, jamais un run.
sources_registre <- function() {
  registre <- dplyr::bind_rows(
    MANIFEST_DEMOGRAPHIE,
    MANIFEST_HABITAT,
    MANIFEST_ECONOMIE,
    MANIFEST_MILIEUX,
    MANIFEST_MOBILITE,
    MANIFEST_PROGRAMMES_COMPLET,
    MANIFEST_CLASSES_DENSITE,
    MANIFEST_CLASSES_LITTORAL,
    MANIFEST_APPARTENANCES
  )
  registre <- registre[!(registre$id %in% IDS_SOURCES_RETIRES), , drop = FALSE]
  registre <- registre[!duplicated(registre$id), , drop = FALSE]
  verifier_contrat_sources(registre)
  registre
}

# sources_pour ----------------------------------------------------------------------
# Le sous-ensemble exact du registre pour un ensemble d'ids (S2 câblera les
# cibles par source et les manifestes-vues dessus ; le défaut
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
