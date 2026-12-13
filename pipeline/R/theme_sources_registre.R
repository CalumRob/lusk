# theme_sources_registre --------------------------------------------------------
# Le registre SOURCES (issue #1424, tranche S1) : UNE ligne par fichier
# téléchargé, assemblé depuis les objets MANIFEST_* existants — aucune ligne
# retapée à la main. S1 ne change rien au graphe : aucun consommateur ne lit
# encore SOURCES (les manifestes de thème restent ce que le graphe télécharge) ;
# la tranche S2 fera du registre la source des cibles par source et des
# manifestes des vues dessus, puis les écrans intermédiaires mourront (S6/S7).
#
# Assemble par dplyr::bind_rows des NEUF manifestes que le graphe télécharge
# aujourd'hui — les cinq manifestes de thème, MANIFEST_PROGRAMMES_COMPLET et
# les trois manifestes référentiels partagés (classes de densité/littoral,
# appartenances) — eux-mêmes concaténations des fragments MANIFEST_* :
# 75 lignes déclarées, 67 fichiers distincts, 72 ids distincts.
#
# Déduplication (décisions du 2026-12-13, design-1424 §1.2/§2) : quatre
# ensembles déclarent deux fois le même fichier. Les ids canoniques gardés
# sont les ids publiés — epci, serie_historique, logements,
# ocsge_artificialisation_* — et les doublons rp_logement_princ et
# ocsge_reseaux_* (IDS_SOURCES_RETIRES) sont retirés du registre. Pour le RP
# logements, la ligne gardée est celle de l'Habitat : sa date_publication
# 2026-06-30 (Q2) est celle du dossier complet que toutes les lignes RP
# portent ; la date 2026-07-29 de la copie Mobilité est le doublon qui
# disparaît. Les occurrences gardées « première vue » (epci, serie_historique,
# déclarés dans plusieurs manifestes) sont celles de MANIFEST_DEMOGRAPHIE :
# c'est l'ordre du bind_rows ci-dessous qui l'encode, et le contrat de tests
# (test-sources-registre.R) épingle les écarts exacts de chaque copie
# écartée — pour epci aucun écart (hormis l'artefact `pull` présent-mais-NULL
# de la copie Habitat, un artefact de bind_rows), pour serie_historique la
# seule note, non publiée.
#
# Schéma = union des colonnes des manifestes d'aujourd'hui (COLONNES_SOURCES) :
# le noyau commun, la colonne liste `pull` des quatre lignes DPE (type api),
# les extras SIRENE (lus par reshape_economie_sirene.R) et Flores, la colonne
# `vintage_basis` des fragments Mobilité osm/korrigo/bornes, et le `sha256`
# épinglé des classes et des appartenances. Le schéma est FERMÉ : le contrat
# refuse toute colonne manquante ou surnuméraire — en ajouter une est un acte
# délibéré qui étend COLONNES_SOURCES et le test qui l'épingle.
#
# ORDRE DE CHARGEMENT : le package n'a pas de champ Collate ; l'ordre est
# alphabétique et déjà porteur (cf. MANIFEST_PROGRAMMES_COMPLET construit dans
# theme_programmes.R, chargé après manifest_programmes.R et subventions.R).
# Ce fichier est donc nommé pour charger APRÈS chaque fichier qui déclare un
# MANIFEST_* : `theme_sources_registre.R` trie après `theme_programmes_faits.R`
# (dernier fichier de fragments) et après `subventions.R`. Un fichier nommé
# `sources_registre.R` chargerait trop tôt — avant theme_*.R et avant
# subventions.R, alors que MANIFEST_DEMOGRAPHIE, MANIFEST_HABITAT,
# MANIFEST_ECONOMIE, MANIFEST_PROGRAMMES_COMPLET et MANIFEST_SUBVENTIONS
# n'existent pas encore (vérifié ; l'ordre est épinglé par un test).
# Si un assemblage cassé référençait un manifeste pas encore chargé, load_all
# échouerait bruyamment au chargement — le contrat ci-dessous est rejoué à
# chaque chargement pour la même raison.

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
# Le contrat du registre : une ligne par fichier. Schéma exact, id unique et
# présent, fichier unique et présent — toute violation arrête bruyamment en
# nommant les valeurs fautives. Appelé au chargement du package sur SOURCES
# assemblé (ci-dessous) et réutilisable sur tout sous-ensemble du registre
# (même schéma, lignes en moins).
verifier_contrat_sources <- function(sources) {
  manquer <- function(champ, detail) {
    stop(sprintf("Contrat du registre SOURCES violé — %s : %s.", champ,
                 detail), call. = FALSE)
  }
  if (!inherits(sources, "tbl_df")) {
    manquer("forme", "le registre doit être un tibble")
  }
  manquantes <- setdiff(COLONNES_SOURCES, names(sources))
  if (length(manquantes) > 0L) {
    manquer("colonnes", paste0("colonne(s) requise(s) absente(s) : ",
                               paste(manquantes, collapse = ", ")))
  }
  surnumeraires <- setdiff(names(sources), COLONNES_SOURCES)
  if (length(surnumeraires) > 0L) {
    manquer("colonnes", paste0("colonne(s) hors schéma : ",
                               paste(surnumeraires, collapse = ", ")))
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

# sources_pour ----------------------------------------------------------------------
# Le sous-ensemble exact du registre pour un ensemble d'ids (S2 câblera les
# cibles par source et les manifestes-vues dessus). Le contrat est un
# exact-cover : tout id demandé absent du registre arrête bruyamment en le
# nommant — un id mal orthographié ou retiré (cf. IDS_SOURCES_RETIRES) ne
# peut pas passer en silence. Les lignes reviennent dans l'ordre du registre.
sources_pour <- function(ids, sources = SOURCES) {
  ids <- unique(as.character(ids))
  inconnus <- setdiff(ids, sources$id)
  if (length(inconnus) > 0L) {
    stop(sprintf(
      "sources_pour : source(s) inconnue(s) du registre SOURCES — %s.",
      paste(inconnus, collapse = ", ")), call. = FALSE)
  }
  sources[sources$id %in% ids, , drop = FALSE]
}

# IDS_SOURCES_RETIRES ---------------------------------------------------------------
# Les doublons retirés du registre (Q1, décision du 2026-12-13) : la ligne
# Mobilité du RP logements (rp_logement_princ, même fichier que `logements`
# mais date_publication 2026-07-29) et les quatre lignes `ocsge_reseaux_*`
# (mêmes archives que les `ocsge_artificialisation_*` de Milieux, qui portent
# les ids publiés). Les manifestes de thème les déclarent toujours en S1 —
# ils ne sont retirés que du REGISTRE ; S2 réécrira les déclarations.
IDS_SOURCES_RETIRES <- c(
  "rp_logement_princ",
  paste0("ocsge_reseaux_", c("22_2025", "29_2024", "35_2023", "56_2024"))
)

# SOURCES -----------------------------------------------------------------------------
# L'assemblage : les neuf manifestes téléchargés bind_rows dans l'ordre
# Démographie, Habitat, Économie, Milieux, Mobilité, Programmes complet,
# classes, appartenances — l'ordre qui rend la copie de Démographie la gardée
# pour epci et serie_historique (occurrences dupliquées à id égal, écartées
# par duplicated()) — puis le retrait des doublons à id distinct
# (IDS_SOURCES_RETIRES), puis le contrat rejoué immédiatement : un registre
# cassé fait échouer le chargement du package, jamais un run.
SOURCES <- dplyr::bind_rows(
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
SOURCES <- SOURCES[!(SOURCES$id %in% IDS_SOURCES_RETIRES), , drop = FALSE]
SOURCES <- SOURCES[!duplicated(SOURCES$id), , drop = FALSE]
verifier_contrat_sources(SOURCES)
