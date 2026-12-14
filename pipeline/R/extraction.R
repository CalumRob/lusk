# extraction ---------------------------------------------------------------------
# L'extracteur UNIQUE des archives du cache (#1450 PR2) : un seul writer par
# archive — la cible d'extraction `fichier_<id>_extrait` du graphe
# (_targets.R, format = "file", overwrite = TRUE) — et les bruts ne dézipent
# plus jamais eux-mêmes : ils reçoivent les chemins extraits en arguments
# (`extractions_brut` du registre des agrégats). Le bug fermé (revue #1447
# KEY 3) : `unzip(overwrite = FALSE)` laissait un membre périmé lu comme frais
# quand le zip changeait sous le même nom de fichier ; ici chaque membre
# déclaré est TOUJOURS ré-extrait (overwrite = TRUE) quand la cible rejoue,
# et la cible rejoue quand les octets du zip changent (fraîcheur par contenu
# de `fichier_<id>`).
#
# Les membres extraits sont EXACTEMENT ceux que les consommateurs lisent,
# déclarés une fois dans `membres_extraction()` ci-dessous ; une archive sans
# un membre déclaré refuse bruyamment avant toute lecture. Exception nommée :
# les archives OCS-GE (.7z) — aucun extracteur .7z n'existe en R dans ce
# dépôt (le paquet `archive` n'est pas dans renv.lock, aucun binaire 7-Zip) et
# la disposition du GPKG dans l'archive (un dossier nommé par le stem) n'est
# pas un nom de membre déclarable : elles passent par le second extracteur
# documenté `extraire_gpkg_ocsge()` (ocsge.R), dont la branche zip délègue à
# `extraire_archive()` ci-dessous et dont la branche .7z est le seam manuel
# historique (#234), gardé par un side-car d'empreintes archive↔GPKG
# (ocsge.R, #1450 PR2 revue).
#
# Audit structurel (test-targets-graphe-complet.R) : AUCUN appel unzip/7z
# dans pipeline/R hors les deux fonctions de ce fichier —
# `lister_membres_zip()` et `extraire_archive()` (affirmation sur l'arbre
# vérifiée par grep + le marcheur de l'audit, qui voit alias, `do.call`,
# `eval`/`system` littéraux et défauts de formals ; seule l'indirection
# opaque — chaînes calculées — lui échappe, qu'aucun code du dépôt ne
# pratique).

# membres_extraction -------------------------------------------------------------
# La déclaration UNIQUE, par id de source archive, des membres que les
# consommateurs lisent dans l'archive. Assemblée À L'APPEL (même discipline
# que les registres — aucun couplage à l'ordre de chargement) : les membres
# des appartenances viennent de leur descripteur unique
# (`descripteur_appartenance()`), jamais recopiés. Les ids OCS-GE portent
# `character(0)` : leur membre est le GPKG cherché par stem (voir l'en-tête).
# `sncf_voyageurs` (zip projeté par les vintages, lu par aucun lecteur —
# revue #1447 D4) n'a volontairement aucune entrée : pas de lecteur, pas de
# membre déclaré, pas de cible d'extraction.
membres_extraction <- function() {
  list(
    serie_historique = "DS_RP_SERIE_HISTORIQUE_2023_data.csv",
    menages = "DS_RP_MENAGES_COMP_2023_data.csv",
    age_detail = "DS_RP_POPULATION_PRINC_2023_data.csv",
    epci = "EPCI_au_01-01-2025.xlsx",
    logements = "DS_RP_LOGEMENT_PRINC_2023_data.csv",
    flores_a38 = c("DS_FLORES_A38_2024_data.csv",
                   "DS_FLORES_A38_2024_metadata.csv"),
    flores_a88 = c("DS_FLORES_A88_2024_data.csv",
                   "DS_FLORES_A88_2024_metadata.csv"),
    rp_chomage = "DS_RP_EMPLOI_LR_PRINC_2023_data.csv",
    cog_passage = "table_passage_annuelle_2025.xlsx",
    korrigo = "stops.txt",
    aav2020 = descripteur_appartenance("aav2020")$membre,
    uu2020 = descripteur_appartenance("uu2020")$membre,
    bv2022 = descripteur_appartenance("bv2022")$membre,
    ze2020 = descripteur_appartenance("ze2020")$membre,
    ocsge_artificialisation_22_2021 = character(0),
    ocsge_artificialisation_22_2025 = character(0),
    ocsge_artificialisation_29_2021 = character(0),
    ocsge_artificialisation_29_2024 = character(0),
    ocsge_artificialisation_35_2020 = character(0),
    ocsge_artificialisation_35_2023 = character(0),
    ocsge_artificialisation_56_2022 = character(0),
    ocsge_artificialisation_56_2024 = character(0),
    ocsge_patch_correctif_22 = character(0),
    ocsge_patch_correctif_29 = character(0),
    ocsge_patch_correctif_56 = character(0)
  )
}

# symbole_extraction ---------------------------------------------------------------
# Le nom de la cible d'extraction d'une source archive : `fichier_<id>_extrait`
# (le motif historique `fichier_epci_extrait`, généralisé #1450 PR2 — la cible
# epci devient une instance du même générateur). La conversion id -> suffixe
# est `suffixe_source_cible()` (sources_registre.R), jamais recopiée.
symbole_extraction <- function(id) {
  as.name(paste0("fichier_", suffixe_source_cible(id), "_extrait"))
}

# lister_membres_zip ---------------------------------------------------------------
# Le listing d'un zip (le seul appel `unzip(list = TRUE)` de pipeline/R,
# déplacé ici depuis download.R — le script hors graphe
# scripts/benchmark-raccordement-gtfs.R liste aussi, hors pipeline/R) :
# une archive illisible refuse bruyamment, nommée.
lister_membres_zip <- function(archive) {
  membres <- tryCatch(
    utils::unzip(archive, list = TRUE),
    error = function(e) NULL
  )
  if (is.null(membres)) {
    stop("Archive zip illisible : ", basename(archive), " (", archive, ").",
         call. = FALSE)
  }
  membres
}

# extraire_archive -------------------------------------------------------------------
# L'extracteur générique UNIQUE (zip) : extrait les membres déclarés —
# EXACTEMENT eux — dans `extrait`, TOUJOURS en écrasant (`overwrite = TRUE` :
# la fraîcheur vient de la cible `fichier_<id>_extrait`, jamais d'un fichier
# extrait laissé par un run précédent). `membres` est REQUIS (aucun défaut :
# omettre les membres ne doit jamais extraire silencieusement autre chose
# que ce qui est déclaré) ; la valeur explicite `membres = NULL` est
# l'opt-in « tous les membres fichiers de l'archive », réservé au seam OCS-GE
# zip dont le membre utile est cherché par stem après coup — tout autre
# appelant déclare ses membres. `sha256` non NULL vérifie l'empreinte de
# l'archive avant extraction (les zips épinglés des appartenances).
# Retour : vecteur nommé (nom = membre, valeur = chemin extrait) des membres
# extraits. Un .7z refuse ici : voir `extraire_gpkg_ocsge()` (ocsge.R).
extraire_archive <- function(archive, extrait, membres, sha256 = NULL) {
  if (!file.exists(archive)) {
    stop("Archive absente du cache : ", archive,
         " — la cible d'extraction ne peut pas l'extraire.", call. = FALSE)
  }
  if (!is.null(sha256)) {
    if (!grepl("^[0-9a-f]{64}$", sha256) ||
        !verifier_empreinte_fichier(archive, sha256)) {
      stop("Archive invalide : l'empreinte SHA-256 de ", basename(archive),
           " (", archive, ") ne correspond pas à l'épingle (", sha256, ").",
           call. = FALSE)
    }
  }
  ext <- tools::file_ext(archive)
  if (ext == "7z") {
    stop(paste0(
      "L'extraction du .7z ", basename(archive), " ne passe pas par ",
      "extraire_archive() : aucun extracteur .7z n'est disponible en R ",
      "(le paquet `archive` n'est pas dans renv.lock, aucun binaire 7-Zip ",
      "sur le chemin) — le seam manuel documenté est ",
      "extraire_gpkg_ocsge() (ocsge.R, #1450 PR2)."
    ), call. = FALSE)
  }
  if (ext != "zip") {
    stop("Format d'archive inconnu pour l'extraction : .", ext,
         " (", basename(archive), ") — seuls .zip passent par ",
         "extraire_archive().", call. = FALSE)
  }
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)

  listing <- lister_membres_zip(archive)
  presents <- listing$Name[!grepl("/$", listing$Name)]
  if (!is.null(membres)) {
    absents <- setdiff(membres, presents)
    if (length(absents)) {
      stop("Membre(s) déclaré(s) absent(s) de l'archive ", basename(archive),
           " : ", paste(absents, collapse = ", "), " — l'archive ne porte ",
           "pas les fichiers déclarés par membres_extraction().",
           call. = FALSE)
    }
    fichiers <- membres
  } else {
    fichiers <- presents
  }
  suppressWarnings(utils::unzip(archive, files = fichiers, exdir = extrait,
                                 overwrite = TRUE))
  chemins <- stats::setNames(file.path(extrait, fichiers), fichiers)
  absents_extraction <- fichiers[!file.exists(chemins)]
  if (length(absents_extraction)) {
    stop("Extraction incomplète de ", basename(archive), " : membre(s) ",
         "absent(s) après extraction : ",
         paste(absents_extraction, collapse = ", "), ".", call. = FALSE)
  }
  chemins
}

# chemin_extrait ---------------------------------------------------------------------
# LA règle unique de lecture d'un membre dans le résultat d'une cible
# d'extraction — elle ne dépend JAMAIS des noms survivant au store targets
# (une valeur `format = "file"` relue du store perd ses noms ; prouvé sur le
# cache réel, revue #1456 round 2 : le vecteur nommé flores lu en aval
# arrivait sans noms et le lookup par nom refusait).
#   1. noms PORTÉS (appel direct, défauts des builders) : correspondance par
#      nom ; un nom porté qui ne correspond pas refuse, même en longueur 1
#      (un nom est un fait déclaré, jamais ignoré) ;
#   2. scalaire NON nommé de longueur 1 (cible à un membre, déballeée par le
#      générateur) : le seul élément ;
#   3. vecteur multi-membres NON nommé (relecture du store) : la POSITION —
#      le rang du membre dans la déclaration de sa source
#      (`membres_extraction()`, l'ordre d'extraction du générateur de
#      _targets.R), confirmé par le basename du chemin à cette position
#      (une confusion de source refuse au lieu de rendre le mauvais fichier).
# Un membre inconnu ou ambigu refuse bruyamment en le nommant.
chemin_extrait <- function(chemins, membre) {
  if (!is.null(names(chemins)) && any(nzchar(names(chemins)))) {
    if (membre %in% names(chemins)) {
      return(unname(chemins[[membre]]))
    }
    stop("Membre extrait inconnu : ", membre, " (disponibles : ",
         paste(names(chemins), collapse = ", "), ").", call. = FALSE)
  }
  if (length(chemins) == 1L) return(unname(chemins[[1L]]))
  declares <- membres_extraction()
  correspondantes <- which(vapply(
    declares, function(m) membre %in% m, logical(1)))
  if (length(correspondantes) == 1L) {
    rang <- match(membre, declares[[correspondantes]])
    if (!is.na(rang) && rang <= length(chemins) &&
        identical(basename(chemins[[rang]]), basename(membre))) {
      return(unname(chemins[[rang]]))
    }
    # Cas déclaré-mais-mal-apparié (#1456-delta2 N7) : le membre est bien
    # déclaré par cette source, mais le chemin à son rang ne correspond pas
    # — la source déclarée ne correspond pas aux chemins reçus.
    stop("Membre extrait ", membre, " : déclaré par ",
         names(declares)[correspondantes], " au rang ", rang,
         ", mais le chemin reçu à ce rang (",
         if (!is.na(rang) && rang <= length(chemins)) {
           basename(chemins[[rang]])
         } else {
           "<aucun>"
         },
         ") ne correspond pas — la source déclarée ne correspond pas ",
         "aux chemins reçus.", call. = FALSE)
  }
  stop("Membre extrait inconnu : ", membre,
       " — aucune source déclarée (membres_extraction()) ne porte ",
       "ce membre.", call. = FALSE)
}
