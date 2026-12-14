# agregats_artificialisation ----------------------------------------------------
# La couche 1b de l'artificialisation (issue #1424 S7 P5 — ex-agreger_
# territoires_milieux scindé par contenu, design §2.4 M6 famille autres) :
# la table territoriale des états OCS-GE et des populations du bracket dont
# le builder `ressource_artif_par_habitant` tranche les Cellules — une
# ligne par territoire du squelette canonique fourni + artif_m2 / artif_m3
# (m², l'unité native de l'ingestion, quand le brut les porte) et
# pop_debut / pop_fin sommés sur TOUTES les communes membres. Fonction
# PURE : donnees (le brut `brut_artificialisation`, ocsge.R — identité + états),
# bracket (le brut `brut_population_bracket`, population_bracket.R) et
# squelette entrent en ARGUMENTS — jamais un chemin de cache lu ici.
#
# POURQUOI LA POPULATION ENTRE ICI : `artif_par_habitant` est un ratio par
# habitant (stock OCS-GE / population du bracket) et le contrat du registre
# des ressources câble chaque ressource sur UN seul agrégat — la ressource
# lit donc UN agrégat portant numérateur (artif_m2/m3) ET dénominateur
# (pop_debut/pop_fin), jamais deux agrégats à joindre côté builder. Le
# bracket est joint sur les communes du brut des états À GAUCHE (une
# commune absente de la série garde NA — jamais un 0 inventé), puis
# populations et états somment TOUS les membres (couverts partout, comme
# l'ancien agreger : les îles hors couverture CEREMA gardent leur part —
# OCS-GE et recensement les mesurent, Q6-A).
# Les millésimes OCS-GE (millesime_ocsge_debut/fin du brut) ne traversent
# PAS l'agrégat — comme avant, seuls les millésimes RP de la population
# (millesime_debut/fin, constantes du run) sont portés : la provenance par
# département × millésime voyage dans les jeux de sources v2 des builders,
# jamais dans les agregats.
# Cache sans archives OCS-GE : le brut ne porte aucun état, l'agrégat non
# plus (colonnes absentes, jamais vides inventées) — le builder de
# ressource refuse alors bruyamment (Q-M7), comme l'ancien chemin.

# verifier_contrat_enaf_artificialisation ---------------------------------------
# Le contrat des quatorze sources ENAF + artificialisation (issue #1424 S7 :
# ex-manifest_milieux.R, éclaté par famille de source en P0 ; le vérificateur
# vit ici depuis la tranche P5 — il atterrit avec ses propriétaires, design
# §7). L'entrée est la table des quatorze ids projetée du registre
# (`sources_pour(…)` côté tests) — plus aucun manifeste concaténé à valider.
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

# construire_agregats_artificialisation -------------------------------------------
# Une ligne par territoire du squelette canonique fourni + les populations
# du bracket et les états OCS-GE (quand le brut les porte) sommés sur tous
# les membres. Fonction PURE : donnees (brut_etats_ocsge), bracket
# (brut_population_bracket) et squelette sont des arguments.
construire_agregats_artificialisation <- function(donnees, bracket, squelette) {
  manquer <- function(champ, detail) {
    stop("construire_agregats_artificialisation : ", champ, " — ", detail, ".",
         call. = FALSE)
  }
  absentes <- setdiff(c("code", "departement", "epci"), names(donnees))
  if (length(absentes)) {
    manquer("donnees", paste0("colonne(s) absente(s) : ",
                              paste(absentes, collapse = ", ")))
  }
  absentes_bracket <- setdiff(
    c("code", "pop_debut", "pop_fin", "millesime_debut", "millesime_fin"),
    names(bracket))
  if (length(absentes_bracket)) {
    manquer("bracket", paste0("colonne(s) absente(s) : ",
                              paste(absentes_bracket, collapse = ", ")))
  }
  if (!"code" %in% names(squelette)) {
    manquer("squelette", "colonne(s) absente(s) : code")
  }

  base <- donnees %>%
    dplyr::mutate(dplyr::across(c(departement, epci), as.character)) %>%
    dplyr::left_join(bracket, by = "code")
  colonnes_artif <- intersect(c("artif_m2", "artif_m3"), names(base))
  colonnes <- c("pop_debut", "pop_fin", colonnes_artif)

  mesures <- sommer_niveaux_territoires(base, colonnes)
  territoires <- dplyr::left_join(
    squelette, mesures[c("code", colonnes)], by = "code")
  # les millésimes de la fenêtre : des constantes du run — la première valeur
  # non manquante des communes jointes au bracket (la fenêtre de POPULATION —
  # jamais les millésimes OCS-GE, les deux horloges ne sont jamais confondues)
  millesime_debut <- constante_millesime_fenetre(base$millesime_debut)
  millesime_fin <- constante_millesime_fenetre(base$millesime_fin)
  # Refus nommé (revue #1444 D2, miroir du S1 de l'enaf) : un bracket sans
  # aucun code commun avec les communes du brut ne porte aucun millésime
  # apparié — les constantes du run seraient NA et publiées en silence.
  # Sur un bracket réel (France entière) le recouvrement est total par
  # construction ; ce refus ne vise que les entrées disjointes.
  if (is.na(millesime_debut) || is.na(millesime_fin)) {
    manquer("bracket", paste0(
      "aucun millésime du bracket sur les communes du brut ",
      "(aucun code commun avec la série historique) — les millésimes de ",
      "la fenêtre du bracket ne peuvent pas être dérivés"))
  }
  territoires$millesime_debut <- millesime_debut
  territoires$millesime_fin <- millesime_fin

  territoires
}

# verifier_etats_ocsge_positifs --------------------------------------------------
# La garde « toute commune a un état > 0 » (amendement #243, ADR-0017),
# portée sur les AGREGATS artificialisation (sortie de
# construire_agregats_artificialisation — #1362 PR3 : elle ne lit plus la
# table d'Histoire, retirée avec le payload ; #1424 S7 P5 : renommée au
# contenu, ex-verifier_etats_milieux_positifs) : l'état est un STOCK — une
# commune bâtie n'a jamais 0, et le produit millésimé couvre tout le
# département (une commune sans état est une corruption). Chemin
# rétro-compatible (cache sans archives OCS-GE) : AUCUN état publié -> rien
# à vérifier. Dès qu'au moins une commune porte un état, TOUTES les
# communes doivent porter les DEUX états, strictement positifs. Appelée par
# le verrou données réelles (verifier_artificialisation_reel) et par ses
# tests. Le stock géométrique NUL reste un fait `measured` côté builders v2
# (Q-M6) — cette garde est un verrou sur données réelles, jamais un Statut.
verifier_etats_ocsge_positifs <- function(agregats) {
  communes <- agregats[agregats$type == "commune", , drop = FALSE]
  if (nrow(communes) == 0L || all(is.na(communes$artif_m2))) {
    return(invisible(TRUE))
  }
  defectueuses <- is.na(communes$artif_m2) | is.na(communes$artif_m3) |
    communes$artif_m2 <= 0 | communes$artif_m3 <= 0
  if (any(defectueuses)) {
    stop("Artificialisation invalide : des communes sans état artificialisé ",
         "strictement positif (le stock n'est jamais 0, une commune bâtie ",
         "a toujours de la terre artificialisée) — le bug flux-et-état ou ",
         "un désalignement COG : ",
         paste(utils::head(communes$code[defectueuses], 5),
               collapse = ", "), ".", call. = FALSE)
  }
  invisible(TRUE)
}
