# theme_programmes --------------------------------------------------------------
# Le module du thème Programmes & financements (issue #175, ADR-0013) : le
# graphe le consomme via l'entrée `programmes` du registre des agrégats
# (ressources_registre.R, #1424 S6) sans jamais nommer le thème.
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
#     cinq tables normalisées en UNE liste nommée ;
#   - les vintages : projection directe du registre (depuis S7 P0) ;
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
#   - la couche 1b v2 : construire_agregats_programmes pivote les adhésions
#     et les montants SCDL en UNE table territoriale large, consommée par les
#     builders de ressources_programmes.R (formes communes v2, ADR-0053).
#     Le seam v1 (publier_programmes et son chaînon, les faits
#     theme_programmes_faits.R et les Parquets retenus public/data/
#     programmes_*.parquet) est RETIRÉ (#1364 PR3) — plus aucune écriture
#     .rds ni payload v1 ;
#   - le run couvre les SIX sources (cinq ANCT/DGALN #175 + SCDL des
#     subventions #176) via le registre des sources (issue #178).
# Ce qui N'y vit PAS : aucun calcul de subventions (ticket #176 — le module
# subventions.R garde SES seams), aucune modification de
# agregats_population.R / agregats_logement_stock.R.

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
    file.path(cache, sources_pour(id)$fichier[[1L]])
  }
  list(
    acv = lire_acv(chemin("acv")),
    pvd = lire_pvd(chemin("pvd")),
    crte = lire_crte(chemin("crte")),
    territoires_industrie = lire_ti(chemin("territoires_industrie")),
    ort = lire_ort(chemin("ort"))
  )
}

# (Issue #1424 S7 P0 : les concaténations MANIFEST_PROGRAMMES et
# MANIFEST_PROGRAMMES_COMPLET sont supprimées — les cinq fragments ANCT vivent
# dans sources_programmes_anct.R, le fragment SCDL dans subventions.R, et le
# registre des sources les assemble ; ce module ne déclare plus aucun
# manifeste. verifier_contrat_programmes verrouille toujours les cinq
# fragments ANCT, verifier_contrat_subventions le fragment SCDL.)

# (Issue #1424 S7 P0 : le wrapper vintages_programmes est supprimé — la table
# des vintages Programmes (cinq sources ANCT + SCDL, l'ORT en continu à
# référence/publication NA) est la projection directe du registre par
# grappe_couche1 (`vintages_builder = NULL`), le cache lui parvient comme
# avant pour les sidecars du run, issue #1114.)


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
# (la base EPCI et les conventions sont des cibles tracées par contenu du
# graphe depuis #1364 PR2 ; l'ancien seam qui lisait la base par chemin
# littéral est retiré en PR3).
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


# (Issue #1424 S6 : le descripteur du thème Programmes est mort avec les
# autres — les pièces du graphe (manifeste, vintages, brut, agrégateur) sont
# déclarées par l'entrée `programmes` de registre_agregats()
# (ressources_registre.R) et câblées par grappe_couche1 / grappe_formes.)
