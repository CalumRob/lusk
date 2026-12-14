# sources_enaf_artificialisation ---------------------------------------------------
# Le contrat des quatorze sources ENAF + artificialisation (issue #1424 S7 :
# ex-manifest_milieux.R, éclaté par famille de source — le vérificateur vit
# ici, fichier de contrat temporaire ; la tranche P5 le rapproche de
# l'agrégat artificialisation). L'entrée est la table des quatorze ids
# projetée du registre (`sources_pour(…)` côté tests) — plus aucun manifeste
# concaténé à valider.
#
verifier_contrat_enaf_artificialisation <- function(manifest) {
  manquer <- function(champ, detail) {
    stop(sprintf("Contrat Enaf/artificialisation manifeste violé — %s : %s.", champ,
                 detail), call. = FALSE)
  }
  if (!inherits(manifest, "tbl_df")) {
    manquer("forme", "le manifeste doit être un tibble")
  }
  if (anyDuplicated(manifest$id)) manquer("id", "id dupliqué")
  if (nrow(manifest) != 14L) {
    manquer("forme", paste0("le manifeste porte QUATORZE sources (la base EPCI ",
                            "partagée + CONSOENAF + la série historique du ",
                            "recensement + les huit archives d'état OCS-GE ",
                            "« surfaces artificialisées » + les trois patchs ",
                            "correctifs M2 22/29/56), pas ", nrow(manifest)))
  }
  attendus <- c("epci", "consoenaf", "serie_historique",
                paste0("ocsge_artificialisation_22_", c(2021, 2025)),
                paste0("ocsge_artificialisation_29_", c(2021, 2024)),
                paste0("ocsge_artificialisation_35_", c(2020, 2023)),
                paste0("ocsge_artificialisation_56_", c(2022, 2024)),
                paste0("ocsge_patch_correctif_", c("22", "29", "56")))
  if (!setequal(manifest$id, attendus)) {
    manquer("id", paste0("ids attendus : ", paste(attendus, collapse = " / ")))
  }

  # le contrat commun : fichier téléchargeable en cron (les jeux officiels
  # ouverts — jamais un portage à la main), Licence Ouverte 2.0
  if (any(manifest$mode != "cron")) {
    manquer("mode", "mode attendu : 'cron' pour les quatorze sources")
  }
  if (any(manifest$type != "fichier")) {
    manquer("type", "type attendu : 'fichier'")
  }
  if (any(manifest$licence != "lov2")) {
    manquer("licence", "licence attendue : 'lov2' (Licence Ouverte 2.0)")
  }

  # les fragments épinglés : le fichier de cache exact de chaque source
  fichiers <- stats::setNames(manifest$fichier, manifest$id)
  if (fichiers[["epci"]] != "epci_au_01-01-2025.zip") {
    manquer("fichier", "le contrat épingle la base EPCI epci_au_01-01-2025.zip")
  }
  if (fichiers[["consoenaf"]] != "conso-com.csv") {
    manquer("fichier", paste0(
      "le contrat épingle la ressource CSV conso-com.csv du jeu CONSOENAF — ",
      "le CSV est LA base, jamais le classeur ni les gpkg géométriques"))
  }
  if (fichiers[["serie_historique"]] != "DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip") {
    manquer("fichier", paste0(
      "le contrat épingle le zip DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip de la ",
      "série historique du recensement (le même fichier que la population)"))
  }
  # les huit archives d'état OCS-GE : le fichier Géoplateforme ÉPINGLÉ, motif
  # OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D0{XX}_{YYYY}-01-01.7z — le
  # millésime de la spec et la date de publication vérifiée dans l'API
  # Géoplateforme (2026-08-09) sont PINNÉS : une dérive du nom (millésime ou
  # date) est un signal de fichier déplacé, pas un simple détail. Le DIFF est
  # hors contrat : un fichier _DIFF- ressorti du chapeau est un signal
  # (l'amendement #243 a sorti le différentiel du manifeste).
  fichiers_ocsge <- c(
    "22_2021" = "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D022_2021-01-01.7z",
    "22_2025" = "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D022_2025-01-01.7z",
    "29_2021" = "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D029_2021-01-01.7z",
    "29_2024" = "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D029_2024-01-01.7z",
    "35_2020" = "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D035_2020-01-01.7z",
    "35_2023" = "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D035_2023-01-01.7z",
    "56_2022" = "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D056_2022-01-01.7z",
    "56_2024" = "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D056_2024-01-01.7z"
  )
  for (cle in names(fichiers_ocsge)) {
    id <- paste0("ocsge_artificialisation_", cle)
    if (fichiers[[id]] != fichiers_ocsge[[cle]]) {
      manquer("fichier", paste0(
        "le contrat épingle le fichier OCS-GE ", cle, " : ",
        fichiers_ocsge[[cle]], " (le produit millésimé « surfaces ",
        "artificialisées » — le millésime de la spec et la date de ",
        "publication de l'API Géoplateforme ; une dérive du nom est un ",
        "signal, pas un détail)"))
    }
  }
  # les trois patchs correctifs M2 (issue #243) : le fichier Géoplateforme
  # ÉPINGLÉ, motif OCS-GE_2-0_PATCHCORRECTIF_GPKG_LAMB93_D0{XX}_{YYYY}-01-01.7z
  # — le millésime corrigé et la date de publication (la livraison avec le
  # millésime suivant) sont PINNÉS : jamais un téléchargement ad-hoc, jamais un
  # fichier déplacé silencieusement.
  fichiers_patch <- c(
    "22" = "OCS-GE_2-0_PATCHCORRECTIF_GPKG_LAMB93_D022_2021-01-01.7z",
    "29" = "OCS-GE_2-0_PATCHCORRECTIF_GPKG_LAMB93_D029_2021-01-01.7z",
    "56" = "OCS-GE_2-0_PATCHCORRECTIF_GPKG_LAMB93_D056_2022-01-01.7z"
  )
  for (dep in names(fichiers_patch)) {
    id <- paste0("ocsge_patch_correctif_", dep)
    if (fichiers[[id]] != fichiers_patch[[dep]]) {
      manquer("fichier", paste0(
        "le contrat épingle le fichier PATCH CORRECTIF ", dep, " : ",
        fichiers_patch[[dep]], " (le patch du millésime initial — une dérive ",
        "du nom est un signal, pas un détail)"))
    }
  }

  # les dates : ISO et bien formées pour toute source datée ; la publication
  # jamais antérieure à la référence pour TOUTE source qui porte les deux
  # dates (CONSOENAF et les huit OCS-GE) ; la base EPCI porte SA publication
  # NA (la convention partagée — insee.fr n'expose pas de date de fichier)
  iso <- grepl("^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$", manifest$date_reference) |
    is.na(manifest$date_reference)
  if (!all(iso)) manquer("date_reference", "dates ISO bien formées (ou NA)")
  iso_pub <- grepl("^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$",
                   manifest$date_publication) | is.na(manifest$date_publication)
  if (!all(iso_pub)) {
    manquer("date_publication", "dates ISO bien formées (ou NA)")
  }
  datees <- manifest[!is.na(manifest$date_reference) &
                       !is.na(manifest$date_publication), ]
  if (any(as.Date(datees$date_publication) < as.Date(datees$date_reference))) {
    manquer("date_publication", paste0(
      "la publication doit être postérieure ou égale à la référence (les ",
      "huit OCS-GE comme CONSOENAF)"))
  }

  invisible(TRUE)
}
