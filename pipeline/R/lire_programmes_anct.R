# lire_programmes_anct ---------------------------------------------------------
# Les CINQ lecteurs des sources ANCT/DGALN des adhésions aux programmes
# (issue #175, ADR-0013 ; fichier unique des lecteurs en #1424 S7 P4, Q8) et
# l'assemblage de leurs tables en brut : le graphe les consomme via l'entrée
# `membres_programmes` du registre des agrégats (ressources_registre.R) sans
# jamais nommer de thème.
#
# Ce qui vit ici, ce qui ne vit pas ici :
#   - les CINQ fragments par source (ACV, PVD, CRTE, Territoires
#     d'industrie, ORT), dans sources_programmes_anct.R — chacun garde
#     SON contrat, SON vintage, SA référence et SA publication ;
#   - les LECTEURS de sources (lire_acv, lire_pvd, lire_crte, lire_ti,
#     lire_ort) : la normalisation des fichiers de cache, chacun filtré
#     Bretagne et réduit à l'identité — le seam d'entrée du run, testé sur des
#     fixtures (jamais le réseau) ;
#   - la construction des données : construire_donnees_programmes assemble les
#     cinq tables normalisées en UNE liste nommée — le brut de l'agrégat des
#     adhésions (`brut_membres_programmes`) ;
#   - les vintages : projection directe du registre (depuis S7 P0), sur le
#     sous-ensemble ANCT de l'agrégat des adhésions.
# Ce qui N'y vit PAS : le calcul des lignes d'adhésion, leur validation et
# leur pivot (membres_programmes.R, agregats_membres_programmes.R — les
# règles de badge CONTEXT.md §ORT y sont verrouillées), aucun calcul de
# subventions (subventions.R garde SES seams, agregats_subventions.R pivote
# ses montants).

# Les lecteurs de sources ------------------------------------------------------
# Chaque lecteur lit SON fichier de cache (par son id de manifeste), filtre
# Bretagne et réduit à l'identité normalisée du contrat. Un fichier corrompu —
# une colonne requise manquante, une identité invalide, un fichier vide —
# s'arrête bruyamment en nommant la colonne fautive (jamais un échec
# silencieux, la discipline des lecteurs du pipeline).

# lire_acv --------------------------------------------------------------------
# La liste lauréate ACV (ANCT, COG 2025) : insee_com, lib_com, id_acv, lib_acv,
# date_signature. Filtre Bretagne (DEPT_BRETAGNE), identité normalisée :
# code_commune / nom_commune / id_acv.
lire_acv <- function(chemin) {
  table <- readr::read_csv(
    chemin,
    col_types = readr::cols(
      insee_com = readr::col_character(),
      lib_com = readr::col_character(),
      id_acv = readr::col_character(),
      .default = readr::col_character()
    ),
    show_col_types = FALSE
  )
  verifier_lecture(table, c("insee_com", "lib_com", "id_acv"), "ACV")
  table %>%
    dplyr::filter(substr(insee_com, 1, 2) %in% DEPT_BRETAGNE) %>%
    dplyr::transmute(code_commune = insee_com,
                     nom_commune = lib_com,
                     id_acv = id_acv)
}

# lire_pvd --------------------------------------------------------------------
# La liste lauréate PVD (ANCT, COG 2025) : insee_com, lib_com, id_pvd,
# date_signature. Filtre Bretagne, identité normalisée : code_commune /
# nom_commune / id_pvd.
lire_pvd <- function(chemin) {
  table <- readr::read_csv(
    chemin,
    col_types = readr::cols(
      insee_com = readr::col_character(),
      lib_com = readr::col_character(),
      id_pvd = readr::col_character(),
      .default = readr::col_character()
    ),
    show_col_types = FALSE
  )
  verifier_lecture(table, c("insee_com", "lib_com", "id_pvd"), "PVD")
  table %>%
    dplyr::filter(substr(insee_com, 1, 2) %in% DEPT_BRETAGNE) %>%
    dplyr::transmute(code_commune = insee_com,
                     nom_commune = lib_com,
                     id_pvd = id_pvd)
}

# lire_crte -------------------------------------------------------------------
# Le suivi du périmètre CRTE (ANCT, COG 2025) : la table des groupements
# couverts par chaque contrat — UNE ligne par groupement, qui peut être une
# COMMUNE (nature_juridique « COM » — une commune signataire individuelle) ou
# un EPCI (« CC » / « CA » / « METRO » — l'intercommunalité signataire). Le
# SIREN de la ligne (siren_epci) est celui du groupement lui-même : pour une
# ligne COM, c'est le SIREN de la commune — jamais l'EPCI de la commune. Le
# badge CRTE est ancré à l'EPCI : seules les lignes EPCI du fichier portent le
# badge (le filtre nature_juridique vit au calcul). Filtre Bretagne (insee_reg
# 53). Identité normalisée : id_crte / lib_crte / type_grp_crte /
# nature_juridique / siren_epci.
lire_crte <- function(chemin) {
  table <- readr::read_csv(
    chemin,
    col_types = readr::cols(
      insee_reg = readr::col_double(),
      id_crte = readr::col_character(),
      lib_crte = readr::col_character(),
      type_grp_crte = readr::col_character(),
      nature_juridique = readr::col_character(),
      siren_epci = readr::col_character(),
      .default = readr::col_character()
    ),
    show_col_types = FALSE
  )
  verifier_lecture(table, c("insee_reg", "id_crte", "nature_juridique",
                            "siren_epci"), "CRTE")
  table %>%
    dplyr::filter(insee_reg == 53) %>%
    dplyr::transmute(id_crte = id_crte,
                     lib_crte = lib_crte,
                     type_grp_crte = type_grp_crte,
                     nature_juridique = nature_juridique,
                     siren_epci = siren_epci)
}

# lire_ti ---------------------------------------------------------------------
# La liste des Territoires d'industrie (Banque des Territoires/ANCT) : un CSV
# délimité ';' (le fichier réel porte une colonne géométrie énorme, jamais
# lue), une ligne par commune du territoire avec le code officiel de l'EPCI.
# Filtre Bretagne (Code Officiel Région 53) et écarte les lignes vides du
# fichier (sans id). Identité normalisée : id_ti / lib_ti / siren_epci /
# nom_epci.
lire_ti <- function(chemin) {
  table <- readr::read_delim(
    chemin,
    delim = ";",
    col_types = readr::cols(.default = readr::col_character()),
    show_col_types = FALSE,
    locale = readr::locale(encoding = "UTF-8")
  )
  verifier_lecture(table, c("id_ti", "Code Officiel Région", "Code Officiel EPCI"),
                   "Territoires d'industrie")
  table %>%
    dplyr::filter(`Code Officiel Région` == "53",
                  !is.na(id_ti), id_ti != "") %>%
    dplyr::transmute(id_ti = id_ti,
                     lib_ti = lib_ti,
                     siren_epci = `Code Officiel EPCI`,
                     nom_epci = `Nom Officiel EPCI`)
}

# lire_ort --------------------------------------------------------------------
# Le classeur ORT (DGALN/ANCT, ressource XLSX uniquement), feuille « Suivi
# conventions » : une ligne par commune-convention. Filtre Bretagne (Région),
# écarte les doublons signalés, et normalise : code_commune (en caractères —
# les zéros de tête du COG sont préservés), statut (la colonne « Signée ? » :
# Signée / Terminée / Non signée / En cours) et actualisation — la date PAR
# LIGNE « Dernière actualisation », la fraîcheur de la source (jamais la
# métadonnée de page, périmée d'environ 15 mois).
lire_ort <- function(chemin) {
  table <- readxl::read_excel(chemin, sheet = "Suivi conventions",
                              col_types = "text")
  verifier_lecture(table, c("Région", "Code commune", "Signée ?",
                            "Dernière actualisation"), "ORT")
  table %>%
    dplyr::filter(grepl("Bretagne", `Région`)) %>%
    dplyr::filter(is.na(doublon) | doublon != "TRUE") %>%
    dplyr::transmute(
      code_commune = `Code commune`,
      statut = `Signée ?`,
      actualisation = date_iso(`Dernière actualisation`)
    )
}

# deriver_actualisation_ort ----------------------------------------------------
# Extracteur de date de contenu enregistré pour `ort` (issue #1113) : la date
# d'actualisation MAXIMALE des lignes que lire_ort() lit réellement — le lecteur
# est réutilisé, jamais une réimplémentation du parsing du classeur. Retourne
# NULL quand aucune date n'est lisible (le résolveur retombe alors sur
# `telechargement`, en enregistrant la base réellement utilisée).
deriver_actualisation_ort <- function(chemin) {
  lignes <- tryCatch(lire_ort(chemin), error = function(e) NULL)
  if (is.null(lignes) || !"actualisation" %in% names(lignes)) return(NULL)
  dates <- suppressWarnings(as.Date(lignes$actualisation, tryFormats = "%Y-%m-%d"))
  dates <- dates[!is.na(dates)]
  if (!length(dates)) NULL else max(dates)
}

# date_iso --------------------------------------------------------------------
# La date « Dernière actualisation » en ISO (AAAA-MM-JJ), quelle que soit la
# forme lue : un POSIXct (le classeur réel documenté), un numéro de série
# Excel — numérique ou lu en texte (le classeur RÉEL est lu par lire_ort avec
# col_types = "text", le zéro de tête du code commune préservé : la cellule de
# date arrive comme sa valeur brute « 46076.5860 », jamais une date ISO) — ou
# une chaîne « AAAA-MM-JJ HH:MM:SS » (les fixtures). Jamais l'heure — la
# fraîcheur est la journée de la convention.
date_iso <- function(x) {
  if (inherits(x, "POSIXt")) {
    format(as.Date(x), "%Y-%m-%d")
  } else {
    chaine <- as.character(x)
    # le numéro de série Excel (une valeur purement numérique, entière ou
    # décimale) est converti depuis l'origine Excel 1899-12-30 ; toute autre
    # chaîne (les fixtures « AAAA-MM-JJ HH:MM:SS ») garde sa date. La
    # conversion ne touche QUE les éléments numériques — jamais de NA par
    # coercition sur les chaînes ISO.
    serie <- grepl("^[0-9]+(\\.[0-9]+)?$", chaine)
    resultat <- substr(chaine, 1, 10)
    if (any(serie)) {
      resultat[serie] <- format(as.Date(as.numeric(chaine[serie]),
                                        origin = "1899-12-30"), "%Y-%m-%d")
    }
    resultat
  }
}

# verifier_lecture -------------------------------------------------------------
# La garde de forme commune aux lecteurs : les colonnes requises présentes, au
# moins une ligne. Un fichier qui change de structure échoue ICI, en nommant
# la colonne fautive — jamais plus tard dans la machinerie.
verifier_lecture <- function(table, colonnes, source) {
  manquantes <- setdiff(colonnes, names(table))
  if (length(manquantes) > 0) {
    stop("Lecture ", source, " : colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  if (nrow(table) == 0L) {
    stop("Lecture ", source, " : fichier sans aucune ligne.", call. = FALSE)
  }
  invisible(TRUE)
}

# construire_donnees_programmes ------------------------------------------------
# L'acte « trouver la donnée » du thème : les cinq lecteurs — chacun lit SON
# fichier dans le cache — assemblés en UNE liste nommée (la forme que le calcul
# consomme). Les cinq chemins résolus sont des faits du registre figés par le
# graphe (`faits_registre_brut()`, issue #1462) : le builder ne résout plus les
# ids lui-même.
construire_donnees_programmes <- function(cache = "data/raw",
                                          fichier_acv,
                                          fichier_pvd,
                                          fichier_crte,
                                          fichier_territoires_industrie,
                                          fichier_ort) {
  list(
    acv = lire_acv(fichier_acv),
    pvd = lire_pvd(fichier_pvd),
    crte = lire_crte(fichier_crte),
    territoires_industrie = lire_ti(fichier_territoires_industrie),
    ort = lire_ort(fichier_ort)
  )
}

# (Issue #1424 S7 P0 : les concaténations MANIFEST_PROGRAMMES et
# MANIFEST_PROGRAMMES_COMPLET sont supprimées — les cinq fragments ANCT vivent
# dans sources_programmes_anct.R, le fragment SCDL dans subventions.R, et le
# registre des sources les assemble ; ce module ne déclare plus aucun
# manifeste. verifier_contrat_programmes verrouille toujours les cinq
# fragments ANCT, verifier_contrat_subventions le fragment SCDL.)

# (Issue #1424 S7 P0 : le wrapper vintages_programmes est supprimé — la table
# des vintages des adhésions (cinq sources ANCT, l'ORT en continu à
# référence/publication NA — la SCDL a sa table propre depuis #1424 S7 P4)
# est la projection directe du registre par
# grappe_couche1 (`vintages_builder = NULL`), le cache lui parvient comme
# avant pour les sidecars du run, issue #1114.)


# (Issue #1424 S7 P4 : l'ancien agrégateur bundle
# `construire_agregats_programmes` est supprimé avec le thème — ses deux
# blocs vivent dans agregats_membres_programmes.R et
# agregats_subventions.R, déclarés par les entrées `membres_programmes` /
# `subventions` de registre_agregats() et câblés par grappe_couche1 /
# grappe_formes.)
