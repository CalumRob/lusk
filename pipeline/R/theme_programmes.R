# theme_programmes --------------------------------------------------------------
# Le module du thème Programmes & financements (issue #175, ADR-0013) : le
# descripteur LÉGER theme_programmes() que la machinerie partagée
# (download/compute/publish) consomme sans jamais nommer le thème — la même
# forme de contrat que theme_mobilite() / theme_economie().
#
# Ce qui vit ici, ce qui ne vit pas ici :
#   - le manifeste CONCATÉNÉ : les CINQ fragments par source (ACV, PVD, CRTE,
#     Territoires d'industrie, ORT), dans manifest_programmes.R — chacun garde
#     SON contrat, SON vintage, SA référence et SA publication ;
#   - les LECTEURS de sources (lire_acv, lire_pvd, lire_crte, lire_ti,
#     lire_ort) : la normalisation des fichiers de cache, chacun filtré
#     Bretagne et réduit à l'identité — le seam d'entrée du run, testé sur des
#     fixtures (jamais le réseau) ;
#   - la construction des données : construire_donnees_programmes assemble les
#     cinq tables normalisées en UNE liste nommée ;
#   - le builder de vintages (la projection générique depuis le manifeste,
#     vintages_depuis_manifest, vintage.R) ;
#   - le CALCUL des lignes d'adhésion : construire_membres_programmes — une
#     ligne par (territoire × programme) au niveau d'ancrage du programme, le
#     drapeau « convention valant ORT », les estampilles vintage. Les règles de
#     badge (CONTEXT.md §ORT) y sont verrouillées : ORT Signée seulement, une
#     commune labellisée ACV/PVD ne reçoit JAMAIS une seconde ligne ORT (son
#     label porte le drapeau), un EPCI dont l'ORT est entièrement porté par les
#     labels n'a pas de ligne ORT ;
#   - la validation du payload : verifier_membres_programmes — un sigle inconnu,
#     un territoire inconnu, un double badge ou une ligne cassée échouent FORT
#     (PRD #162, user story 19 : la dérive ne doit jamais atteindre la fiche
#     silencieusement) ;
#   - le SEAM de publication : publier_programmes, câblé — le chaînon
#     (construire_analytiques_programmes) calcule la table des adhésions, la
#     valide et la persiste sous data/processed/programmes/ ; le seam ASSEMBLE
#     le payload complet (les adhésions + les agrégats de subventions du ticket
#     #176, via les signatures documentées de subventions.R) et publie les
#     parquets PAR TABLE (ecrire_parquets_programmes — le contrat
#     « 404 = table absente », le précédent apercu #116 — issue #178 ; la
#     projection navigateur programmes.json est RETIRÉE depuis #893) ;
#   - le manifeste COMPLET du run : MANIFEST_PROGRAMMES_COMPLET — les CINQ
#     sources ANCT/DGALN du manifeste #175 + la source SCDL des subventions
#     (#176), pour que le téléchargement, le rapport de run et la table
#     partagée des vintages couvrent aussi la source des subventions (issue
#     #178 : « the module's source vintages are merged into the shared vintages
#     table »).
# Ce qui N'y vit PAS : aucun calcul de subventions (ticket #176 — le module
# subventions.R garde SES seams), aucune modification de
# theme_demographie/theme_habitat.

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
# fichier dans le cache (par son id de manifeste) — assemblés en UNE liste
# nommée (la forme que le calcul consomme).
construire_donnees_programmes <- function(cache = "data/raw") {
  chemin <- function(id) {
    file.path(cache, MANIFEST_PROGRAMMES$fichier[
      MANIFEST_PROGRAMMES$id == id])
  }
  list(
    acv = lire_acv(chemin("acv")),
    pvd = lire_pvd(chemin("pvd")),
    crte = lire_crte(chemin("crte")),
    territoires_industrie = lire_ti(chemin("territoires_industrie")),
    ort = lire_ort(chemin("ort"))
  )
}

# MANIFEST_PROGRAMMES_COMPLET ---------------------------------------------------
# Le manifeste COMPLET du run du thème (issue #178) : les CINQ sources du
# manifeste #175 (MANIFEST_PROGRAMMES — ACV, PVD, CRTE, Territoires
# d'industrie, ORT) + la source SCDL des subventions (#176 — MANIFEST_SUBVENTIONS,
# subventions_scdl, l'export hebdomadaire de data.bretagne.bzh). C'est LE
# manifeste que la machinerie partagée consomme (download_sources, rapport de
# run) — le run télécharge et trace les SIX sources du payload. Le manifeste
# #175 reste intact (verifier_contrat_programmes continue de verrouiller SES
# cinq fragments) ; le fragment SCDL garde SA validation (verifier_contrat_
# subventions). MANIFEST_PROGRAMMES_COMPLET est construit ICI (après les deux
# modules) : l'ordre de chargement des fichiers garantit que MANIFEST_SUBVENTIONS
# existe déjà.
MANIFEST_PROGRAMMES_COMPLET <- dplyr::bind_rows(
  MANIFEST_PROGRAMMES,
  MANIFEST_SUBVENTIONS
)

# vintages_programmes ----------------------------------------------------------
# Le builder de vintages du thème : la projection générique depuis le manifeste
# COMPLET du run (vintages_depuis_manifest, vintage.R) — les CINQ sources du
# manifeste #175 + la source SCDL des subventions (#176, subventions_scdl).
# Chaque source garde SA référence et SA publication. L'ORT : version « en
# continu », référence et publication NA (la fraîcheur est par ligne, la
# métadonnée de page est périmée). La projection couvre le manifeste COMPLET
# pour que la table PARTAGÉE des vintages porte aussi la source des
# subventions après un run du thème (issue #178, issue #124 — upsert par id,
# jamais l'écrasement last-writer-wins des sources des autres thèmes).
vintages_programmes <- function(cache = "data/raw") {
  # Issue #1114 : le cache atteint la projection pour lire les sidecars écrits
  # par le téléchargement — sans lui, les sources roulantes publieraient le
  # littéral du manifeste. Le graphe appelle ce builder APRÈS les `fichier_<id>` de la grappe par source.
  vintages_depuis_manifest(MANIFEST_PROGRAMMES_COMPLET, cache = cache)
}

# conventions_ort_signees / codes_ort_signees ----------------------------------
# L'UNIQUE prédicat « convention signée » du thème (revue #1425 S5) :
# consommé par le drapeau rider des membres (construire_membres_programmes)
# et par ort_signee des agregats — les deux ne peuvent pas diverger.
# %in% plutôt que == : un statut NA (le fichier réel porte des lignes
# sans statut) ou « En cours » n'est JAMAIS une convention signée.
conventions_ort_signees <- function(ort) {
  ort[ort$statut %in% "Signée", , drop = FALSE]
}

codes_ort_signees <- function(ort) {
  unique(conventions_ort_signees(ort)$code_commune)
}

# construire_membres_programmes ------------------------------------------------
# LE calcul des lignes d'adhésion (ADR-0013) : une ligne par (territoire ×
# programme) au niveau d'ancrage du programme —
#   - ACV/PVD : une ligne par commune LABELLISÉE (les listes lauréates ANCT) ;
#   - CRTE/TI : une ligne par EPCI signataire (les paires contrat × EPCI des
#     sources) ;
#   - ORT     : les conventions « Signée » des communes NON labellisées, aux
#     deux ancrages — la commune ET son EPCI (via le référentiel partagé
#     commune → EPCI, jamais le libellé du fichier). Une commune labellisée
#     ACV/PVD avec une convention signée porte le drapeau « convention valant
#     ORT » sur SA ligne de label — JAMAIS une seconde ligne ORT (le double
#     badge est interdit). Un EPCI dont l'ORT est entièrement porté par les
#     labels de ses communes membres n'a pas de ligne ORT (user story #162-9) ;
#     « Terminée » et « Non signée » ne produisent AUCUNE ligne.
# Chaque ligne est estampillée du vintage de SA source — la mise à jour du jeu
# ANCT pour les labels/contrats, l'actualisation PAR LIGNE pour l'ORT.
construire_membres_programmes <- function(donnees, base_epci, vintages) {
  acv <- donnees$acv
  pvd <- donnees$pvd
  crte <- donnees$crte
  ti <- donnees$territoires_industrie
  ort <- donnees$ort

  labellisees <- c(acv$code_commune, pvd$code_commune)
  # L'unique prédicat « Signée » (codes_ort_signees, ci-dessus) — le badge
  # ORT et le drapeau rider ne s'allument que sur les conventions signées
  signee <- conventions_ort_signees(ort)
  signee_codes <- unique(signee$code_commune)

  # les labels, ancrés à la commune, avec le drapeau « convention valant ORT »
  acv_rows <- tibble::tibble(
    territoire = acv$code_commune,
    type = "commune",
    sigle = "ACV",
    convention_valant_ort = acv$code_commune %in% signee_codes
  )
  pvd_rows <- tibble::tibble(
    territoire = pvd$code_commune,
    type = "commune",
    sigle = "PVD",
    convention_valant_ort = pvd$code_commune %in% signee_codes
  )

  # les contrats, ancrés à l'EPCI signataire — SEULES les lignes EPCI du
  # fichier de suivi (les groupements « CC » / « CA » / « METRO ») portent le
  # badge : une ligne « COM » est une commune signataire individuelle, son
  # SIREN est celui de la commune, jamais l'EPCI — et un EPCI dont une seule
  # commune a signé n'a PAS signé (la source distingue les deux)
  crte_rows <- crte %>%
    dplyr::filter(nature_juridique != "COM") %>%
    dplyr::distinct(id_crte, siren_epci) %>%
    dplyr::transmute(
      territoire = as.character(siren_epci),
      type = "epci",
      sigle = "CRTE",
      convention_valant_ort = FALSE
    )
  ti_rows <- ti %>%
    dplyr::distinct(id_ti, siren_epci) %>%
    dplyr::transmute(
      territoire = as.character(siren_epci),
      type = "epci",
      sigle = "Territoires d'industrie",
      convention_valant_ort = FALSE
    )

  # l'ORT : les conventions SIGNÉES des communes NON labellisées, aux deux
  # ancrages. Le référentiel commune → EPCI (CODGEO → EPCI de la base partagée)
  # donne l'ancrage EPCI — jamais le libellé du fichier, qui n'est pas un SIREN.
  non_labellisees <- signee[!(signee$code_commune %in% labellisees), ]
  referentiel <- base_epci %>%
    dplyr::transmute(code = as.character(CODGEO), epci = as.character(EPCI)) %>%
    dplyr::distinct()
  inconnues <- setdiff(unique(non_labellisees$code_commune), referentiel$code)
  if (length(inconnues) > 0) {
    stop("construire_membres_programmes : commune(s) ORT inconnue(s) du ",
         "référentiel des territoires : ",
         paste(inconnues, collapse = ", "), ".", call. = FALSE)
  }
  avec_epci <- non_labellisees %>%
    dplyr::left_join(referentiel, by = c("code_commune" = "code")) %>%
    # une convention SIGNÉE sans actualisation ne porte pas de fraîcheur par
    # ligne (le contrat estampille chaque ligne ORT de SA date) — elle n'entre
    # dans AUCUN agrégat de fraîcheur
    dplyr::filter(!is.na(.data$actualisation))

  # l'actualisation la plus récente de chaque convention (commune) et de
  # chaque EPCI — la fraîcheur par ligne portée par les lignes ORT. La garde
  # n() > 0 : sur un input SANS lignes (un run à tables vides, issue #178), un
  # max() sur le groupe vide déclencherait « no non-missing arguments ».
  ort_communes <- avec_epci %>%
    dplyr::group_by(code_commune) %>%
    dplyr::summarise(
      actualisation = if (dplyr::n() > 0) max(actualisation) else NA_character_,
      .groups = "drop"
    ) %>%
    dplyr::transmute(
      territoire = code_commune, type = "commune", sigle = "ORT",
      convention_valant_ort = FALSE, actualisation = actualisation
    )
  ort_epcis <- avec_epci %>%
    dplyr::group_by(epci) %>%
    dplyr::summarise(
      actualisation = if (dplyr::n() > 0) max(actualisation) else NA_character_,
      .groups = "drop"
    ) %>%
    dplyr::transmute(
      territoire = epci, type = "epci", sigle = "ORT",
      convention_valant_ort = FALSE, actualisation = actualisation
    )

  dplyr::bind_rows(acv_rows, pvd_rows, crte_rows, ti_rows,
                   ort_communes, ort_epcis) %>%
    estamper_membres_programmes(vintages)
}

# Les sigles des programmes, leurs colonnes mem_* dans les agregats et
# leurs sources — UNE liste, consommée par l'estampillage
# (estamper_membres_programmes), la validation
# (verifier_membres_programmes), le pivot de la couche 1b
# (construire_agregats_programmes, ci-dessous) et la couche 2 qui tranche
# (ressources_programmes.R) : jamais deux copies de la correspondance
# sigle → colonne/source.
SIGLES_PROGRAMMES <- c("ACV", "PVD", "CRTE", "Territoires d'industrie", "ORT")
COLONNES_MEM_PROGRAMMES <- c(
  ACV = "mem_acv", PVD = "mem_pvd", CRTE = "mem_crte",
  "Territoires d'industrie" = "mem_ti", ORT = "mem_ort")
SOURCES_SIGLES_PROGRAMMES <- c(
  ACV = "acv", PVD = "pvd", CRTE = "crte",
  "Territoires d'industrie" = "territoires_industrie", ORT = "ort")

# Les colonnes réservées des agregats (identité + faits) — UNE liste,
# consommée par le pivot de la couche 1b (refus d'un domaine verbatim qui
# collisionnerait) et par la couche 2 (colonnes_domaines_programmes, qui
# lit les domaines hors réserves) : jamais deux copies. « nom » est
# réservé bien que jamais produit ici : un libellé « nom » est refusé
# bruyamment plutôt que silencieusement perdu entre les deux couches.
COLONNES_RESERVEES_AGREGATS_PROGRAMMES <- c(
  "code", "type", "nom", "departement", "epci",
  unname(COLONNES_MEM_PROGRAMMES), "ort_signee", "annee_reference",
  "montant_annuel")

# construire_agregats_programmes ------------------------------------------------
# La couche 1b v2 du producteur (#1364 PR1, ADR-0053) : la table territoriale
# LARGE dont les builders de ressources_programmes.R tranchent les Cellules —
# une ligne par territoire non-zonage de la base EPCI fournie (communes,
# leurs EPCI, leurs départements, « 53 »), colonnes code/type/departement/
# epci + les faits BRUTS des deux calculs v1, pivotés sans aucun calcul
# nouveau : les adhésions de construire_membres_programmes (estampilles
# abandonnées à cette couture — la couche 1b porte des faits, pas des
# tampons) et les montants de construire_analytiques_subventions (même
# abandon). Fonction PURE : donnees (les cinq tables normalisées),
# conventions (la table normalisée SCDL), base_epci (la forme de lire_epci)
# et vintages entrent en ARGUMENTS — jamais un chemin de cache lu ici
# (le seam publier_programmes, qui lit la base par chemin, meurt en PR3).
#
# La matrice d'ancrage vit ICI, en données : mem_acv/mem_pvd/mem_crte/
# mem_ti/mem_ort valent 0/1 aux types ancrés du programme (commune ← ACV,
# PVD, ORT ; epci ← CRTE, Territoires d'industrie, ORT), NA aux types non
# ancrés — département/région NA partout (les voix en échelle restent une
# jointure app-side, décision verrouillée du thème). Les builders v2
# lisent ce patron NA, jamais une table type × programme recopiée.
# `ort_signee` (communes seulement) est l'ensemble signé AVANT le filtre
# des labellisées — le numérateur de la ressource rider
# `convention_valant_ort` — construit par l'unique prédicat
# codes_ort_signees (statut « Signée », sans filtre d'actualisation).
# Finding P-D4 épinglé par fixture : une
# commune non labellisée signée SANS actualisation porte ort_signee = 1
# mais mem_ort = 0 (les membres l'écartent faute de fraîcheur par ligne),
# une labellisée signée sans date porte le rider (le drapeau des membres
# la suit) — la divergence est visible, jamais héritée en silence.
# La ligne CRTE « COM » ne produit aucun fait (P-D7) : CRTE reste NA en
# commune, jamais un 0.
#
# L'année de référence est l'UNIQUE loi de la couche 1b (max des années
# de décision − 1, annee_reference_subventions — la loi par territoire des
# anciens faits meurt avec eux, P-D3) ; absente des conventions (§ une
# seule année = partielle par construction), elle est refusée bruyamment
# plutôt que publiée en zéros. Q-P3=A (décision 2026-12-13) : un
# territoire présent sans convention attribuable cette année porte
# montant_annuel = 0 FINI (mesuré côté ressource) — « 0 » signifie « aucune
# convention attribuable dans l'export SCDL », jamais « la Région n'a rien
# accordé » : les exclusions P-D2 (« Non disponible », ancres invalides,
# montants/dates illisibles, communes hors de la base bretonne) sont
# invisibles dans tout total. Les colonnes domaine (les libellés
# programme_libl verbatim émis l'année de référence, triés) portent le
# montant communal ou 0 à l'absence (ventilation complète) et NA au-dessus
# de la commune — jamais 0 (P-D6 : la ventilation supra-communale n'est
# pas publiée). Pour une commune, montant_annuel égale la somme de ses
# domaines par construction (les lignes communales des analytiques SONT
# la ventilation).
construire_agregats_programmes <- function(donnees, conventions, base_epci,
                                           vintages) {
  manquer <- function(champ, detail) {
    stop("construire_agregats_programmes : ", champ, " — ", detail, ".",
         call. = FALSE)
  }
  absentes_donnees <- setdiff(
    c("acv", "pvd", "crte", "territoires_industrie", "ort"), names(donnees))
  if (length(absentes_donnees)) {
    manquer("donnees", paste0("élément(s) absent(s) : ",
                              paste(absentes_donnees, collapse = ", ")))
  }
  absentes_ort <- setdiff(c("code_commune", "statut"), names(donnees$ort))
  if (length(absentes_ort)) {
    manquer("ort", paste0("colonne(s) absente(s) : ",
                          paste(absentes_ort, collapse = ", ")))
  }
  absentes_conventions <- setdiff(
    c("commune", "annee", "programme_libl", "montant"), names(conventions))
  if (length(absentes_conventions)) {
    manquer("conventions", paste0("colonne(s) absente(s) : ",
                                  paste(absentes_conventions, collapse = ", ")))
  }
  absentes_base <- setdiff(c("CODGEO", "EPCI", "DEP"), names(base_epci))
  if (length(absentes_base)) {
    manquer("base_epci", paste0("colonne(s) absente(s) : ",
                                paste(absentes_base, collapse = ", ")))
  }
  if (anyNA(base_epci$CODGEO) || anyNA(base_epci$DEP) ||
      anyDuplicated(base_epci$CODGEO)) {
    manquer("base_epci", "CODGEO unique non manquant et DEP non manquant requis")
  }

  # Les deux calculs existants, réutilisés tels quels (estampilles
  # abandonnées : seules les colonnes de fait traversent la couture).
  membres <- construire_membres_programmes(donnees, base_epci, vintages)
  # Couture B1 (revue #1425) : une commune sans EPCI (EPCI NA —
  # l'île « Sans objet ») signée et datée fait émettre à v1 un groupe
  # epci NA fantôme dans les lignes ORT ; la ligne commune ORT est un
  # fait, le fantôme n'en est pas un (aucun slot EPCI pour une commune
  # sans EPCI, comme les totaux de subventions). On abandonne la ligne
  # fantôme ICI, au pivot — jamais dans le builder v1, dont le sujet
  # reste les membres.
  membres <- membres[!(membres$type == "epci" & membres$sigle == "ORT" &
                         is.na(membres$territoire)), , drop = FALSE]
  subventions <- construire_analytiques_subventions(conventions, base_epci,
                                                    vintages)
  annee_ref <- annee_reference_subventions(conventions$annee)
  # Une année de référence absente des conventions (une seule année
  # présente = partielle par construction, ou table vide) est un refus :
  # jamais un exercice complet de zéros mesurés sur une année sans
  # donnée (miroir du verrou données réelles, revue S1).
  if (is.na(annee_ref) ||
      !any(conventions$annee == annee_ref, na.rm = TRUE)) {
    manquer("annee_reference", paste0(
      "l'année de référence dérivée (",
      if (is.na(annee_ref)) "<aucune>" else annee_ref,
      ") n'a aucune convention dans les conventions fournies"))
  }

  # L'univers : les territoires non-zonage de la base fournie. Les lignes
  # zonages du jeu de référence resteront absentes d'ici et seront
  # remplies not_available par lignes_par_cibles côté ressources.
  univers <- tibble::tibble(
    code = as.character(base_epci$CODGEO),
    type = "commune",
    departement = as.character(base_epci$DEP),
    epci = as.character(base_epci$EPCI)
  )
  epcis <- sort(unique(base_epci$EPCI[!is.na(base_epci$EPCI)]))
  univers <- dplyr::bind_rows(
    univers,
    tibble::tibble(code = as.character(epcis), type = "epci",
                   departement = NA_character_, epci = NA_character_),
    tibble::tibble(code = sort(unique(as.character(base_epci$DEP))),
                   type = "departement",
                   departement = sort(unique(as.character(base_epci$DEP))),
                   epci = NA_character_),
    tibble::tibble(code = "53", type = "region",
                   departement = NA_character_, epci = NA_character_)
  )

  # Les adhésions pivotées : 0 aux types ancrés, 1 aux territoires membres,
  # NA aux types non ancrés (la matrice d'ancrage, une seule maison).
  colonnes_mem <- COLONNES_MEM_PROGRAMMES
  for (colonne in colonnes_mem) univers[[colonne]] <- NA_real_
  ancrages <- list(
    commune = unname(COLONNES_MEM_PROGRAMMES[c("ACV", "PVD", "ORT")]),
    epci = unname(COLONNES_MEM_PROGRAMMES[
      c("CRTE", "Territoires d'industrie", "ORT")]))
  for (type in names(ancrages)) {
    univers[univers$type == type, ancrages[[type]]] <- 0
  }
  sigles_inconnus <- setdiff(unique(membres$sigle), names(colonnes_mem))
  if (length(sigles_inconnus)) {
    manquer("sigle", paste0("sigle(s) inconnu(s) : ",
                            paste(sigles_inconnus, collapse = ", ")))
  }
  rang_membres <- match(
    cle_territoire(as.character(membres$type), as.character(membres$territoire)),
    cle_territoire(univers$type, univers$code))
  if (anyNA(rang_membres)) {
    i <- which(is.na(rang_membres))[1L]
    manquer("territoire", paste0(
      "adhésion (", membres$sigle[i], ", ", membres$type[i], ", ",
      membres$territoire[i], ") hors de l'univers de la base EPCI"))
  }
  for (sigle in names(colonnes_mem)) {
    univers[[colonnes_mem[[sigle]]]][rang_membres[membres$sigle == sigle]] <- 1
  }

  # ort_signee : l'ensemble signé avant le filtre des labellisées, par
  # l'unique prédicat codes_ort_signees (sans filtre d'actualisation —
  # P-D4 épinglé par fixture, voir l'en-tête).
  signees <- codes_ort_signees(donnees$ort)
  univers$ort_signee <- NA_real_
  univers$ort_signee[univers$type == "commune"] <-
    as.numeric(univers$code[univers$type == "commune"] %in% signees)

  univers$annee_reference <- rep(annee_ref, nrow(univers))

  # Les montants : le total de référence d'abord (0 fini partout où
  # l'univers porte une ligne — Q-P3, voir l'en-tête), les totaux
  # EPCI/département/région des analytiques ensuite, la ventilation
  # communale par domaine enfin (0 à l'absence en commune, NA au-dessus).
  univers$montant_annuel <- 0
  totaux <- subventions[subventions$type != "commune", , drop = FALSE]
  if (nrow(totaux)) {
    rang_totaux <- match(
      cle_territoire(as.character(totaux$type),
                     as.character(totaux$territoire)),
      cle_territoire(univers$type, univers$code))
    if (anyNA(rang_totaux)) {
      i <- which(is.na(rang_totaux))[1L]
      manquer("territoire", paste0(
        "total de subventions (", totaux$type[i], ", ", totaux$territoire[i],
        ") hors de l'univers de la base EPCI"))
    }
    if (anyDuplicated(rang_totaux)) {
      manquer("totaux", "un territoire supra-communal porte deux totaux")
    }
    univers$montant_annuel[rang_totaux] <- as.numeric(totaux$montant)
  }

  communales <- subventions[subventions$type == "commune", , drop = FALSE]
  # Un libellé NA en année de référence perdrait son montant du total
  # communal (la ventilation l'écarte, les totaux EPCI+ le gardent) :
  # refus, jamais une somme silencieusement amputée (revue S2 — le
  # normaliseur garantit des libellés, la couche 1b refuse la rupture
  # de ce contrat comme les autres).
  if (anyNA(communales$programme_libl)) {
    manquer("domaines", paste0(
      "programme_libl NA dans les lignes communales de l'année de ",
      "référence (", sum(is.na(communales$programme_libl)),
      " ligne(s)) — le total communal doit égaler la somme des domaines"))
  }
  domaines <- sort(unique(communales$programme_libl))
  reserves <- COLONNES_RESERVEES_AGREGATS_PROGRAMMES
  if (any(domaines %in% reserves) || any(grepl(":", domaines, fixed = TRUE)) ||
      any(grepl("\r", domaines, fixed = TRUE)) || any(!nzchar(domaines))) {
    manquer("domaines", paste0(
      "libellé(s) de domaine inutilisable(s) comme colonne/clé : ",
      paste(domaines[domaines %in% reserves |
                       grepl(":", domaines, fixed = TRUE) |
                       grepl("\r", domaines, fixed = TRUE) |
                       !nzchar(domaines)], collapse = ", ")))
  }
  if (length(domaines) && nrow(communales)) {
    large <- tidyr::pivot_wider(
      communales[, c("territoire", "programme_libl", "montant"),
                 drop = FALSE],
      id_cols = "territoire", names_from = "programme_libl",
      values_from = "montant", values_fill = 0)
    # Appariement par le COUPLE (type, code) partout (#1399), jamais le
    # code nu : les lignes du large sont des communes par construction.
    rang_communes <- match(
      cle_territoire(rep("commune", nrow(large)),
                     as.character(large$territoire)),
      cle_territoire(univers$type, univers$code))
    if (anyNA(rang_communes)) {
      i <- which(is.na(rang_communes))[1L]
      manquer("territoire", paste0(
        "ventilation communale (", large$territoire[i],
        ") hors de l'univers de la base EPCI"))
    }
    en_commune <- univers$type == "commune"
    montants_large <- as.matrix(large[, domaines, drop = FALSE])
    univers$montant_annuel[rang_communes] <- rowSums(montants_large)
    correspondance <- match(
      cle_territoire(rep("commune", sum(en_commune)),
                     univers$code[en_commune]),
      cle_territoire(rep("commune", nrow(large)),
                     as.character(large$territoire)))
    for (domaine in domaines) {
      univers[[domaine]] <- NA_real_
      valeurs <- montants_large[, domaine]
      univers[[domaine]][en_commune] <-
        ifelse(is.na(correspondance), 0, valeurs[correspondance])
    }
  }

  # L'intersection ne retire que « nom » : réservé bien que jamais
  # produit, tout domaine « nom » a déjà été refusé ci-dessus.
  colonnes <- c(intersect(reserves, names(univers)), domaines)
  univers <- univers[, colonnes, drop = FALSE]
  univers <- univers[order(match(univers$type, REFERENCE_V2_TYPES),
                           univers$code), , drop = FALSE]
  rownames(univers) <- NULL
  univers
}

# estamper_membres_programmes ---------------------------------------------------
# Les estampilles vintage de chaque ligne : le vintage de SA source de
# référence (la jointure sigle → id du manifeste → vintages). Exception ORT :
# la ligne porte l'actualisation PAR LIGNE de sa convention (la colonne
# actualisation) comme date de référence — jamais la référence du manifeste
# (NA par contrat : la fraîcheur du fichier est par ligne).
estamper_membres_programmes <- function(rows, vintages) {
  # La correspondance sigle → source : l'unique liste en tête de la
  # couche 1b (SIGLES_PROGRAMMES / SOURCES_SIGLES_PROGRAMMES).
  sources <- tibble::tibble(
    sigle = SIGLES_PROGRAMMES,
    source_reference = unname(SOURCES_SIGLES_PROGRAMMES)
  )
  tampons <- sources %>%
    dplyr::left_join(vintages, by = c("source_reference" = "id")) %>%
    dplyr::select(sigle,
                  vintage_source = source,
                  vintage_version = version,
                  vintage_date_reference_source = date_reference,
                  vintage_date_publication = date_publication)

  rows %>%
    dplyr::left_join(tampons, by = "sigle") %>%
    dplyr::mutate(
      vintage_date_reference = dplyr::if_else(
        sigle == "ORT", actualisation, vintage_date_reference_source
      )
    ) %>%
    dplyr::select(territoire, type, sigle, convention_valant_ort,
                  vintage_source, vintage_version, vintage_date_reference,
                  vintage_date_publication) %>%
    dplyr::arrange(sigle, type, territoire)
}

# verifier_membres_programmes ---------------------------------------------------
# La validation FORTE du payload des adhésions (PRD #162, user story 19) : un
# sigle inconnu, un territoire inconnu du référentiel, un double badge (une
# commune labellisée AVEC une ligne ORT), un drapeau hors label, un vintage
# manquant ou une ligne en double échouent bruyamment — la dérive ne doit
# jamais atteindre la fiche silencieusement.
verifier_membres_programmes <- function(membres, base_epci, vintages) {
  manquer <- function(champ, detail) {
    stop(sprintf("Payload programmes invalide — %s : %s.", champ, detail),
         call. = FALSE)
  }
  attendus <- SIGLES_PROGRAMMES

  if (!identical(names(membres),
                 c("territoire", "type", "sigle", "convention_valant_ort",
                   "vintage_source", "vintage_version",
                   "vintage_date_reference", "vintage_date_publication"))) {
    manquer("forme", "la table des adhésions n'a pas la forme du contrat")
  }
  if (anyDuplicated(membres[c("territoire", "sigle")])) {
    manquer("doublons", "lignes en double (territoire × sigle)")
  }
  inconnus <- setdiff(unique(membres$sigle), attendus)
  if (length(inconnus) > 0) {
    manquer("sigle", paste0("sigle(s) inconnu(s) : ", paste(inconnus, collapse = ", ")))
  }

  # les territoires cités existent dans le référentiel (communes → CODGEO,
  # EPCIs → EPCI) — jamais un territoire fantôme
  connus <- c(unique(base_epci$CODGEO), unique(base_epci$EPCI))
  fantomes <- setdiff(membres$territoire, connus)
  if (length(fantomes) > 0) {
    manquer("territoire", paste0("territoire(s) inconnu(s) : ",
                                 paste(fantomes, collapse = ", ")))
  }

  # JAMAIS de double badge : une commune avec une ligne ORT ne porte aucun
  # label, et le drapeau « convention valant ORT » n'existe que sur les labels
  labellisees <- unique(membres$territoire[membres$sigle %in% c("ACV", "PVD")])
  ort_communes <- membres$territoire[
    membres$sigle == "ORT" & membres$type == "commune"]
  if (length(intersect(labellisees, ort_communes)) > 0) {
    manquer("double badge", paste0(
      "une commune labellisée porte une ligne ORT : ",
      paste(intersect(labellisees, ort_communes), collapse = ", ")))
  }
  drapeau_hors_label <- membres$convention_valant_ort[
    !(membres$sigle %in% c("ACV", "PVD"))]
  if (any(drapeau_hors_label)) {
    manquer("drapeau", "le drapeau « convention valant ORT » n'existe que sur les labels")
  }

  # les estampilles : chaque source de référence présente dans les vintages,
  # et les lignes ORT portent leur actualisation par ligne (la date de
  # référence n'est jamais NA pour elles)
  refs <- unname(SOURCES_SIGLES_PROGRAMMES)
  sans_vintage <- setdiff(refs, vintages$id)
  if (length(sans_vintage) > 0) {
    manquer("vintages", paste0("source(s) absente(s) des vintages : ",
                               paste(sans_vintage, collapse = ", ")))
  }
  if (any(is.na(membres$vintage_source)) || any(is.na(membres$vintage_version))) {
    manquer("vintage", "une ligne sans estampille de source")
  }
  ort <- membres[membres$sigle == "ORT", ]
  if (any(is.na(ort$vintage_date_reference))) {
    manquer("vintage", "une ligne ORT sans actualisation par ligne")
  }

  invisible(membres)
}

# construire_analytiques_programmes ---------------------------------------------
# Le chaînon du thème : le calcul des lignes d'adhésion (construire_membres_
# programmes) — les tables en mémoire et la base partagée des EPCI en entrée —
# validé (verifier_membres_programmes) et persisté sous le dossier analytique
# du run (data/processed/programmes/). Retourne la liste des tables
# analytiques, la forme que le seam de publication consomme.
construire_analytiques_programmes <- function(donnees, base_epci,
                                              vintages = NULL,
                                              sortie = "data/processed/programmes") {
  if (is.null(vintages)) vintages <- vintages_programmes()
  membres <- construire_membres_programmes(donnees, base_epci, vintages)
  verifier_membres_programmes(membres, base_epci, vintages)

  if (!dir.exists(sortie)) dir.create(sortie, recursive = TRUE)
  readr::write_rds(membres, file.path(sortie, "membres_programmes.rds"))

  list(membres = membres)
}

# publier_programmes -----------------------------------------------------------
# Le seam du thème (issue #178) : lit le référentiel partagé (base_epci du
# cache), enchaîne les DEUX calculs du payload `programmes` (ADR-0013) —
#   - les LIGNES D'ADHÉSION (ticket #175) : construire_analytiques_programmes
#     (le chaînon, validé, persisté sous data/processed/programmes/) ;
#   - les AGRÉGATS DE SUBVENTIONS (ticket #176) : les signatures documentées de
#     subventions.R — construire_donnees_subventions (l'ingestion SCDL depuis
#     le cache, par l'id du manifeste) puis construire_analytiques_subventions
#     (le calcul, estampillé hebdomadaire) ;
# — assemble le payload `list(membres, subventions)` et calcule les faits du
# sixième thème (#408) en mémoire. Depuis #1354 il ne publie plus les parquets
# (l'écriture v1 est retirée) : il retourne le payload.
publier_programmes <- function(donnees, cache = "data/raw", vintages = NULL,
                               sortie = "public/data",
                               sortie_analytiques = file.path(dirname(cache),
                                                              "processed",
                                                              "programmes")) {
  if (is.null(vintages)) vintages <- vintages_programmes()

  base_epci <- lire_epci(file.path(dossier_extrait_cache(cache), "EPCI_au_01-01-2025.xlsx"))

  # les adhésions (ticket #175) : le chaînon analytique, validé et persisté
  analytiques <- construire_analytiques_programmes(donnees, base_epci, vintages,
                                                   sortie = sortie_analytiques)
  membres <- analytiques$membres

  # les agrégats de subventions (ticket #176) : l'ingestion SCDL puis le calcul
  conventions <- construire_donnees_subventions(cache = cache)$conventions
  subventions <- construire_analytiques_subventions(conventions, base_epci,
                                                    vintages)
  readr::write_rds(subventions,
                   file.path(sortie_analytiques, "subventions_programmes.rds"))

  payload <- list(membres = membres, subventions = subventions)

  # L'écriture de publication v1 est retirée (#1354) : ce seam ne produit plus
  # que le payload.

  # les faits du sixième thème (#408) restent disponibles dans le payload en
  # mémoire ; aucune projection navigateur.
  indicateurs_theme <- construire_indicateurs_programmes(membres, subventions)
  payload$indicateurs <- indicateurs_theme

  payload
}

# MEMBRES_DESCRIPTEUR_PROGRAMMES ------------------------------------------------
# Les membres requis du descripteur — le contrat de FORME du thème (ce que la
# machinerie partagée consomme : theme, manifest, vintages, construire_donnees
# — et ce que le seam de publication branche : construire_analytiques,
# publier). La même idée que MEMBRES_DESCRIPTEUR_MOBILITE : un descripteur
# incomplet échoue FORT, en nommant le membre fautif.
MEMBRES_DESCRIPTEUR_PROGRAMMES <- c(
  "theme", "manifest", "vintages", "construire_donnees",
  "construire_analytiques", "publier"
)

# verifier_descripteur_programmes ------------------------------------------------
# La validation de FORME du descripteur : tout membre requis manquant fait
# échouer la validation bruyamment, en nommant le membre fautif. Exécutée par
# theme_programmes() sur son propre résultat et par les tests sur des fixtures
# négatives.
verifier_descripteur_programmes <- function(descripteur) {
  manquants <- setdiff(MEMBRES_DESCRIPTEUR_PROGRAMMES, names(descripteur))
  if (length(manquants) > 0) {
    stop("Descripteur Programmes invalide — membre(s) requis manquant(s) : ",
         paste(manquants, collapse = ", "), ".", call. = FALSE)
  }
  invisible(TRUE)
}

# theme_programmes ---------------------------------------------------------------
# Le descripteur du thème Programmes et subventions : la même forme de contrat
# que theme_mobilite() / theme_economie(), avec les pièces du thème. Depuis
# #408, le thème est le SIXIÈME du contrat : il expose `metadata` comme les
# cinq autres — run_pipeline publie SON theme_programmes.json (le canon
# épinglé, le registre d'histoires vide) après la publication des faits. Le
# descripteur est validé à la construction (verifier_descripteur_programmes) :
# un membre manquant échoue là où il est construit, jamais plus tard dans la
# machinerie.
theme_programmes <- function() {
  descripteur <- list(
    theme = "programmes",
    manifest = MANIFEST_PROGRAMMES_COMPLET,
    vintages = vintages_programmes,
    construire_donnees = construire_donnees_programmes,
    construire_analytiques = construire_analytiques_programmes,
    publier = publier_programmes
  )
  verifier_descripteur_programmes(descripteur)
  descripteur
}
