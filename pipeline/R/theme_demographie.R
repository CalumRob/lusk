# theme_demographie ------------------------------------------------------------
# Le module du thème Démographie (issue #13) : tout ce qui DIFFÈRE d'un thème à
# l'autre vit ici, déclaré dans le descripteur theme_demographie() que la
# machinerie partagée (download/compute/publish) consomme sans jamais nommer le
# thème. Habitat et les thèmes suivants fournissent leur propre module
# (theme_habitat(), ...) avec la même forme de descripteur — le squelette
# partagé ne change pas quand un thème arrive.
#
# #1359 PR3 : le descripteur ne porte plus que les pièces du graphe et de
# la couche intermédiaire — le manifeste des sources, le builder de
# vintages, la construction des données, la construction de la table des
# territoires (l'intermédiaire partagé `agregats_demographie` : squelette
# partagé + colonnes d'agrégation du thème, comptes bruts) et le trait
# `forme_commune_v2 = TRUE` qui retire le target payload v1 de
# `grappe_theme`. Les définitions de ressources v2 vivent dans
# ressources_demographie.R ; les anciens constructeurs d'indicateurs v1
# (parts publiées, scalaire des moins de 20 ans, rangs, directions,
# validations, Aperçu, Histoires) sont supprimés avec le payload.

# MANIFEST_DEMOGRAPHIE ---------------------------------------------------------
# La table des sources vérifiées (docs/research/rp-dossier-complet.md). Deux
# dates par source (point 5) :
#   - date_reference   : la date de référence de la donnée (« RP 2023 » = au
#     1er janvier 2023) — ce que le tampon de fraîcheur affiche.
#   - date_publication : la date de mise en ligne réelle — ce que le watchdog
#     comparera à data.gouv (ADR-0001). Vérifiée sur l'API data.gouv le
#     2026-08-03 (created_at des ressources 2023 = 2026-06-30). La base des
#     EPCI vit sur insee.fr, qui n'expose pas de date de fichier : NA, à
#     compléter par le watchdog.
# Le mode de récupération (issue #8, ADR-0004) : « cron » = le runner
# télécharge directement (petit fichier HTTP sans clé), « manuel » = trop gros
# / outil de bureau / clé API (OSM, OCS GE, BDNB). Les 4 sources INSEE
# Démographie sont toutes « cron » (vérifié en direct le 2026-08-03).
# Et le type de récupération (issue #13) : « fichier » = URL -> fichier,
# intégrité vérifiée (le comportement historique) ; « api » = une fonction de
# pull, mise en cache — aucun pull Démographie aujourd'hui, le seam arrive
# avec le pull DPE (Habitat).
MANIFEST_DEMOGRAPHIE <- tibble::tribble(
  ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference, ~date_publication, ~licence, ~note, ~mode, ~type,
  "serie_historique",
  "INSEE — Série historique du recensement",
  "https://api.insee.fr/melodi/file/DS_RP_SERIE_HISTORIQUE/DS_RP_SERIE_HISTORIQUE_2023_CSV_FR",
  "DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip", "2023", "2023-01-01", "2026-06-30", "lov2",
  "Population 1968-2023 (POP), superficie (SUP, km2), naissances/décès cumulés entre recensements (BRTH/DEATH)",
  "cron", "fichier",
  "menages",
  "INSEE — Ménages (dossier complet)",
  "https://api.insee.fr/melodi/file/DS_RP_MENAGES_COMP/DS_RP_MENAGES_COMP_2023_CSV_FR",
  "DS_RP_MENAGES_COMP_2023_CSV_FR.zip", "2023", "2023-01-01", "2026-06-30", "lov2",
  "Nombre de ménages (DWELLINGS) et population des ménages (DWELLINGS_POPSIZE)",
  "cron", "fichier",
  "age_detail",
  "INSEE — Population par sexe et âge (PRINC)",
  "https://api.insee.fr/melodi/file/DS_RP_POPULATION_PRINC/DS_RP_POPULATION_PRINC_2023_CSV_FR",
  "DS_RP_POPULATION_PRINC_2023_CSV_FR.zip", "2023", "2023-01-01", "2026-06-30", "lov2",
  "Structure par âge : 7 tranches exhaustives, par sexe (F / M)",
  "cron", "fichier",
  "epci",
  "INSEE — Base des EPCI à fiscalité propre au 01/01/2025",
  "https://www.insee.fr/fr/statistiques/fichier/2510634/epci_au_01-01-2025.zip",
  "epci_au_01-01-2025.zip", "2025", "2025-01-01", NA_character_, "lov2",
  "Feuille Composition_communale : CODGEO -> EPCI (SIREN), LIBEPCI, DEP, REG",
  "cron", "fichier"
)

# Le contrat FIXE de la structure par âge (issue #390) -------------------------
# LA source de vérité des tranches et des sexes : le pivot des sources
# (pivoter_age) et le builder v2 `ressource_structure_age` lisent ces mêmes
# vecteurs. Les tranches attendues sont DÉCLARÉES, jamais dérivées de ce
# que la donnée porte — c'est exactement ce qui permet d'attraper une
# tranche entièrement absente (ses deux sexes manquants), qu'une attente
# dérivée laisserait passer sans un mot, publiant une pyramide avec un
# étage en moins.

# Les codes AGE de la source PRINC, dans l'ordre du contrat.
AGE_CODES_STRUCTURE <- c("Y_LT15", "Y15T24", "Y25T39", "Y40T54", "Y55T64",
                         "Y65T79", "Y_GE80")

# Les racines de colonnes de la table des territoires, tranche par tranche.
COLS_STRUCTURE_AGE <- c("age_lt15", "age_15_24", "age_25_39", "age_40_54",
                        "age_55_64", "age_65_79", "age_80_plus")

# Les deux sexes du contrat — jamais « _T » (le total se lit en sommant F + M).
SEXES_STRUCTURE_AGE <- c("F", "M")

# Les 14 colonnes par sexe (age_<tranche>_<sexe>), F d'abord puis M.
COLS_STRUCTURE_AGE_SEXE <- paste0(
  rep(COLS_STRUCTURE_AGE, times = length(SEXES_STRUCTURE_AGE)),
  "_",
  rep(SEXES_STRUCTURE_AGE, each = length(COLS_STRUCTURE_AGE))
)

# La construction des données du thème -----------------------------------------
# L'acte « trouver la donnée » : décompresse le cache brut, lit les fichiers
# longs INSEE + la base des EPCI, et produit la table des communes bretonnes
# dans la forme du contrat (data/processed). Les pivots et l'assembleur sont
# spécifiques au thème — ils restent dans le module, le lecteur CSV partagé
# (lire_csv_long, filter.R) est réutilisé.

# pivoter_serie ----------------------------------------------------------------
# Série historique du recensement : population à TOUS les millésimes présents
# dans le fichier (les trois épinglés du contrat — 1968/2017/2023 — sous
# leurs noms historiques, les autres en population_<année>, #1359),
# superficie, naissances/décès cumulés entre recensements — une ligne par
# commune. OBS_STATUS = "A" écarte les lignes K/W (doublons d'inclusion) ;
# on ne garde que les mesures et périodes du contrat.

# Les millésimes RP épinglés du pivot de la série historique : LA source
# unique des bornes temporelles du thème — le pivot, la fenêtre inter-
# recensement (PERIODE_TRAJECTOIRE) et les clés `periode`/`annee` des ressources v2
# (ressources_demographie.R, #1359) dérivent tous d'ici, jamais de littéraux
# recopiés. Le pivot conserve en outre TOUT millésime POP présent dans le
# fichier épinglé (colonnes population_<année>) : la liste réelle s'atteste
# sur le fichier réel, elle ne se devine pas dans le code.
ANNEE_POP_DEBUT <- 1968L
ANNEE_POP_PRECEDENTE <- 2017L
ANNEE_POP_COURANTE <- 2023L

# Le nom de la colonne du premier millésime épinglé, dérivé de l'épingle
# (revue #1401 S3) — le pivot, l'assembleur, COLONNES_DEMOGRAPHIE et les
# builders v2 le lisent ici, jamais recopié en littéral.
COL_POP_DEBUT <- paste0("population_", ANNEE_POP_DEBUT)

# PERIODE_TRAJECTOIRE : la fenêtre inter-recensement (POP 2017 -> POP 2023,
# 6 ans) — les DEUX mêmes millésimes que le taux / 6 et la population
# moyenne d'ADR-0011. La clé `periode` v2 des taux en dérive ci-dessous ;
# les builders la lisent, jamais un littéral recopié (#1359 PR3 :
# l'ancienne publication de la fenêtre dans le payload d'Histoire est
# supprimée avec lui).
PERIODE_TRAJECTOIRE <- paste0(ANNEE_POP_PRECEDENTE, "-", ANNEE_POP_COURANTE)

# La clé `periode` v2 de la même fenêtre (trait d'union -> underscore) et sa
# durée en années — dérivées des millésimes épinglés, partagées avec les
# builders des taux (#1359 Q2).
CLE_PERIODE_TRAJECTOIRE <- gsub("-", "_", PERIODE_TRAJECTOIRE, fixed = TRUE)
DUREE_TRAJECTOIRE <- ANNEE_POP_COURANTE - ANNEE_POP_PRECEDENTE

# La clé `periode` v2 de l'évolution longue (POP du premier millésime
# épinglé -> POP courant, #1359 Q2).
CLE_PERIODE_EVOLUTION_LONGUE <- paste0(ANNEE_POP_DEBUT, "_", ANNEE_POP_COURANTE)

pivoter_serie <- function(long) {
  pivote <- long %>%
    dplyr::filter(
      GEO_OBJECT == "COM", # une commune réapparaît comme BV2022/AAV2020, etc.
      OBS_STATUS == "A",
      RP_MEASURE == "POP" |
        (RP_MEASURE %in% c("SUP", "BRTH", "DEATH") &
           TIME_PERIOD == ANNEE_POP_COURANTE)
    ) %>%
    dplyr::select(GEO, RP_MEASURE, TIME_PERIOD, OBS_VALUE) %>%
    tidyr::pivot_wider(
      id_cols = GEO,
      names_from = c(RP_MEASURE, TIME_PERIOD),
      values_from = OBS_VALUE
    )

  # Les colonnes épinglées du contrat (les trois millésimes POP du thème et
  # les mesures du millésime courant) — absentes de la source = refus
  # bruyant nommant la colonne, jamais un renommage muet.
  epinglees <- stats::setNames(
    c(paste0("POP_", ANNEE_POP_COURANTE),
      paste0("POP_", ANNEE_POP_DEBUT),
      paste0("POP_", ANNEE_POP_PRECEDENTE),
      paste0("SUP_", ANNEE_POP_COURANTE),
      paste0("BRTH_", ANNEE_POP_COURANTE),
      paste0("DEATH_", ANNEE_POP_COURANTE)),
    c("population", COL_POP_DEBUT, "population_precedente",
      "superficie_km2", "naissances", "deces"))
  manquantes <- setdiff(epinglees, names(pivote))
  if (length(manquantes)) {
    stop("Série historique incomplète : colonne(s) épinglée(s) absente(s) de ",
         "la source : ", paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  names(pivote)[match(epinglees, names(pivote))] <- names(epinglees)

  # Tout autre millésime POP présent dans le fichier est conservé sous
  # population_<année> (#1359 : la ressource v2 `population` les publie) —
  # colonnes en plus seulement, rien n'est retiré des colonnes épinglées,
  # donc les sorties démographie existantes sont inchangées.
  extras <- grep("^POP_[0-9]+$", names(pivote), value = TRUE)
  if (length(extras)) {
    names(pivote)[match(extras, names(pivote))] <-
      paste0("population_", sub("^POP_", "", extras))
  }
  pivote
}

# pivoter_menages --------------------------------------------------------------
# Ménages (dossier complet) : nombre de ménages et population des ménages —
# les lignes totales (TPH = _T, PCS = _T) des résidences principales.
pivoter_menages <- function(long) {
  long %>%
    dplyr::filter(
      GEO_OBJECT == "COM",
      RP_MEASURE %in% c("DWELLINGS", "DWELLINGS_POPSIZE"),
      OCS == "DW_MAIN", TPH == "_T", PCS == "_T",
      TIME_PERIOD == 2023, OBS_STATUS == "A"
    ) %>%
    dplyr::select(GEO, RP_MEASURE, OBS_VALUE) %>%
    tidyr::pivot_wider(id_cols = GEO, names_from = RP_MEASURE, values_from = OBS_VALUE) %>%
    dplyr::rename(menages = DWELLINGS, population_menages = DWELLINGS_POPSIZE)
}

# pivoter_age -----------------------------------------------------------------
# Population par sexe et âge (PRINC) : les 7 tranches exhaustives, déclinées
# par sexe (F / M). Issue #390 : la pyramide réelle a besoin des parts par
# sexe, donc on RETIENT F et M et on dérive les totaux (F + M) en couche 1.
# #1359 PR3 : l'agrégat Y_LT20 (sexe total _T) n'est plus extrait — il ne
# servait qu'au scalaire de rang v1 de structure_age (age_lt20 /
# population), supprimé avec le payload ; la pyramide v2 lit les 14
# couples âge×sexe et le rang devient une lecture d'app (décision
# owner #1359 Q3 : pas de ressource part_moins_20_ans).
pivoter_age <- function(long) {
  bandes_sexe <- long %>%
    dplyr::filter(
      GEO_OBJECT == "COM",
      SEX %in% SEXES_STRUCTURE_AGE, TIME_PERIOD == 2023, OBS_STATUS == "A",
      AGE %in% AGE_CODES_STRUCTURE
    ) %>%
    dplyr::select(GEO, SEX, AGE, OBS_VALUE) %>%
    tidyr::pivot_wider(id_cols = GEO, names_from = c(AGE, SEX),
                       values_from = OBS_VALUE)

  # La garde de complétude de la SOURCE (issue #390) : le pivot ne fabrique une
  # colonne que pour les couples (AGE, SEX) réellement OBSERVÉS *quelque part*.
  # Si la source réelle perd une tranche ou un sexe (fichier tronqué, code AGE
  # renommé d'un millésime à l'autre, statut OBS_STATUS != "A" sur une tranche
  # entière), la colonne manque tout simplement — et sans cette garde,
  # `dplyr::rename` plus bas échouerait avec un message d'outil illisible, ou
  # pire, un `any_of` complaisant laisserait passer une pyramide amputée. On
  # exige donc les 14 couples ATTENDUS (le contrat, pas l'observé) et on nomme
  # précisément ce qui manque.
  attendues <- paste0(
    rep(AGE_CODES_STRUCTURE, times = length(SEXES_STRUCTURE_AGE)),
    "_",
    rep(SEXES_STRUCTURE_AGE, each = length(AGE_CODES_STRUCTURE))
  )
  manquantes <- setdiff(attendues, names(bandes_sexe))
  if (length(manquantes) > 0) {
    stop("Source PRINC incomplète : la structure par âge attend ",
         length(attendues), " couples âge×sexe (",
         length(AGE_CODES_STRUCTURE), " tranches × ",
         length(SEXES_STRUCTURE_AGE), " sexes) ; manquent : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }

  # Garde de complétude PAR COMMUNE (révision revue, issue #390) : la garde
  # ci-dessus ne voit que les colonnes manquantes GLOBALEMENT. Or le pivot
  # produit une colonne dès qu'UNE commune porte le couple — une commune qui
  # perd UNE paire (fichier localement troué, code AGE mal décodé pour ELLE
  # seule, statut non « A » sur sa seule ligne) voit sa cellule devenir NA,
  # tandis que la colonne persiste grâce aux autres communes. La pyramide de
  # CETTE commune se publierait alors à un étage troué, sans un mot. On exige
  # donc que CHAQUE GEO porte les 14 couples, sans aucune cellule NA, et on
  # nomme la (les) commune(s) estropiée(s).
  incompletes <- bandes_sexe %>%
    dplyr::filter(dplyr::if_any(dplyr::all_of(attendues), is.na)) %>%
    dplyr::pull(GEO)
  if (length(incompletes) > 0) {
    stop("Source PRINC incomplète : la structure par âge a des couples âge×sexe ",
         "manquants (cellule NA) pour ", length(incompletes), " commune(s) : ",
         paste(incompletes, collapse = ", "), ".", call. = FALSE)
  }

  # Y_LT15_F -> age_lt15_F, ... : le renommage dérive des MÊMES vecteurs du
  # contrat que la garde ci-dessus (une seule source de vérité, jamais deux
  # listes de 14 noms à garder synchrones à la main).
  renommage <- stats::setNames(
    paste0(
      rep(AGE_CODES_STRUCTURE, times = length(SEXES_STRUCTURE_AGE)), "_",
      rep(SEXES_STRUCTURE_AGE, each = length(AGE_CODES_STRUCTURE))
    ),
    COLS_STRUCTURE_AGE_SEXE
  )

  age <- bandes_sexe %>%
    dplyr::rename(dplyr::all_of(renommage))

  # totaux par tranche (F + M) : la somme F+M de chaque tranche, portée
  # par la couche 1 comme les autres comptes (la ressource v2
  # structure_age lit les colonnes par sexe et somme elle-même).
  for (i in seq_along(COLS_STRUCTURE_AGE)) {
    age[[COLS_STRUCTURE_AGE[i]]] <-
      age[[paste0(COLS_STRUCTURE_AGE[i], "_F")]] +
      age[[paste0(COLS_STRUCTURE_AGE[i], "_M")]]
  }

  age
}

# assembler_communes ----------------------------------------------------------
# Assemble les trois pivots en une table par commune, dans la forme du contrat.
# La jointure avec la base des EPCI (limitée à la Bretagne) est LE filtre :
# les communes hors 22/29/35/56 tombent.
assembler_communes <- function(serie, menages, age, epci) {
  # Les millésimes POP extra du pivot (population_<année>, #1359) voyagent
  # avec les communes — la colonne du premier millésime épinglé est déjà
  # dans la sélection fixe.
  colonnes_pop_extra <- setdiff(
    grep("^population_[0-9]{4}$", names(serie), value = TRUE),
    COL_POP_DEBUT)
  serie %>%
    dplyr::left_join(menages, by = "GEO") %>%
    dplyr::left_join(age, by = "GEO") %>%
    dplyr::inner_join(epci, by = c("GEO" = "CODGEO")) %>%
    dplyr::rename(
      code = GEO, nom = LIBGEO, departement = DEP, epci = EPCI,
      nom_epci = LIBEPCI
    ) %>%
    dplyr::select(code, nom, departement, epci, nom_epci,
                  population, dplyr::all_of(COL_POP_DEBUT),
                  population_precedente,
                  superficie_km2, naissances, deces,
                  age_lt15, age_15_24, age_25_39, age_40_54,
                  age_55_64, age_65_79, age_80_plus,
                  age_lt15_F, age_15_24_F, age_25_39_F, age_40_54_F,
                  age_55_64_F, age_65_79_F, age_80_plus_F,
                  age_lt15_M, age_15_24_M, age_25_39_M, age_40_54_M,
                  age_55_64_M, age_65_79_M, age_80_plus_M,
                  population_menages, menages,
                  dplyr::all_of(colonnes_pop_extra))
}

# normaliser_epci_manquants ----------------------------------------------------
# Le fix « Sans objet » (issue #131, décision 2026-08-06) : la base INSEE code
# les communes sans EPCI par le code « ZZZZZZZZZ » (libellé « Sans objet »).
# À la lecture, ce code est normalisé en NA — une commune sans EPCI (les trois
# îles bretonnes : 22016 Île-de-Bréhat, 29083 Île-de-Sein, 29155 Ouessant)
# n'appartient à AUCUN EPCI, jamais à un EPCI fantôme. Le libellé tombe avec
# le code : une commune sans EPCI n'a pas de nom d'EPCI (la garde de
# squelette_territoires l'exige — un libellé sans SIREN est une donnée
# corrompue). Les communes à EPCI réel restent intouchées.
normaliser_epci_manquants <- function(base) {
  base %>%
    dplyr::mutate(
      EPCI = dplyr::if_else(EPCI == "ZZZZZZZZZ", NA_character_, EPCI),
      LIBEPCI = dplyr::if_else(is.na(EPCI), NA_character_, LIBEPCI)
    )
}

lire_epci <- function(chemin) {
  # skip = 5 : les 4 premières lignes de la feuille sont titre + métadonnées,
  # la 5e est l'en-tête réel (CODGEO;LIBGEO;EPCI;LIBEPCI;DEP;REG).
  readxl::read_excel(chemin, sheet = "Composition_communale",
                     col_types = "text", skip = 5) %>%
    dplyr::filter(DEP %in% DEPT_BRETAGNE) %>%
    normaliser_epci_manquants()
}

construire_donnees_brut <- function(cache = "data/raw",
                                    sortie = "data/processed/communes_brut.rds") {
  extrait <- dossier_extrait_cache(cache)
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)
  if (!dir.exists(dirname(sortie))) dir.create(dirname(sortie), recursive = TRUE)

  # décompresse (idempotent : overwrite = FALSE — les fichiers déjà extraits
  # sont laissés intacts, sans spammer de warning à chaque relance)
  for (f in MANIFEST_DEMOGRAPHIE$fichier) {
    suppressWarnings(
      utils::unzip(file.path(cache, f), exdir = extrait, overwrite = FALSE)
    )
  }

  serie <- lire_csv_long(
    file.path(extrait, "DS_RP_SERIE_HISTORIQUE_2023_data.csv")
  )
  menages <- lire_csv_long(
    file.path(extrait, "DS_RP_MENAGES_COMP_2023_data.csv")
  )
  age <- lire_csv_long(
    file.path(extrait, "DS_RP_POPULATION_PRINC_2023_data.csv")
  )
  epci <- lire_epci(file.path(extrait, "EPCI_au_01-01-2025.xlsx"))

  brut <- assembler_communes(
    pivoter_serie(serie), pivoter_menages(menages), pivoter_age(age), epci
  )

  # L'étape « filter » documentée (docs/architecture.md) : la jointure EPCI
  # (limitée à la Bretagne) est LE filtre ; filter_bretagne est la garde
  # explicite du schéma — redondante mais défensive, elle coûte une ligne.
  brut <- filter_bretagne(brut)

  readr::write_rds(brut, sortie)
  brut
}

# La construction de la table des territoires du thème ------------------------
# Le squelette partagé (squelette_territoires, compute.R) fournit les codes,
# les vrais noms, la hiérarchie et la règle de pluralité départementale ;
# le thème ajoute SES colonnes d'agrégation (les mesures démographiques,
# sommées par niveau) — un thème suivant fournit ses propres colonnes sans
# toucher au squelette.

COLONNES_DEMOGRAPHIE <- c(
  "population", COL_POP_DEBUT, "population_precedente",
  "superficie_km2", "naissances", "deces",
  "age_lt15", "age_15_24", "age_25_39", "age_40_54",
  "age_55_64", "age_65_79", "age_80_plus",
  "age_lt15_F", "age_15_24_F", "age_25_39_F", "age_40_54_F",
  "age_55_64_F", "age_65_79_F", "age_80_plus_F",
  "age_lt15_M", "age_15_24_M", "age_25_39_M", "age_40_54_M",
  "age_55_64_M", "age_65_79_M", "age_80_plus_M",
  "population_menages", "menages"
)

# agreger_territoires_demographie : la part du thème — les colonnes de mesure,
# agrégées par niveau de territoire (une ligne par commune = ses propres
# valeurs ; EPCI / département / région = la somme des lignes de leurs
# communes), rejointes sur le squelette partagé par code.
agreger_territoires_demographie <- function(communes, squelette) {
  # Les colonnes de mesure du contrat + tout millésime POP extra présent
  # dans les communes (population_<année>, #1359) — sommés comme les
  # autres, rien de plus, rien de moins.
  colonnes <- union(
    COLONNES_DEMOGRAPHIE,
    grep("^population_[0-9]{4}$", names(communes), value = TRUE))
  base <- communes %>%
    dplyr::mutate(dplyr::across(c(departement, epci), as.character))

  mesures <- dplyr::bind_rows(
    dplyr::select(base, "code", dplyr::all_of(colonnes)),
    base %>%
      dplyr::group_by(epci) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(colonnes), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = epci),
    base %>%
      dplyr::group_by(departement) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(colonnes), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = departement),
    base %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(colonnes), sum),
        .groups = "drop"
      ) %>%
      dplyr::mutate(code = "53")
  )

  dplyr::left_join(squelette, mesures, by = "code")
}

# build_territoires -----------------------------------------------------------
# Une ligne par territoire (communes + agrégats EPCI / département / région),
# mêmes colonnes partout : le squelette partagé + les colonnes d'agrégation du
# thème. L'astuce du module profond : une fois que chaque territoire est une
# ligne d'une seule table, les builders de ressources v2 s'appliquent
# uniformément — ils n'ont pas à savoir quel type de territoire ils calculent.
build_territoires <- function(communes, noms_epci_geo_api = NULL) {
  squelette <- squelette_territoires(
    communes,
    noms_epci_geo_api = noms_epci_geo_api
  )
  agreger_territoires_demographie(communes, squelette)
}

# Le builder de vintages du thème ---------------------------------------------
# Les vintages se projettent depuis le manifeste (vintages_depuis_manifest,
# vintage.R) — le thème déclare simplement SON manifeste.
vintages_demographie <- function() {
  vintages_depuis_manifest(MANIFEST_DEMOGRAPHIE)
}

# theme_demographie -----------------------------------------------------------
# Le descripteur du thème Démographie : les pièces du graphe (manifeste,
# vintages, constructions) + le trait v2. Les ressources sont déclarées
# dans RESSOURCES_DEMOGRAPHIE (ressources_demographie.R) et câblées par
# grappe_formes_communes (_targets.R).
theme_demographie <- function() {
  list(
    theme = "demographie",
    manifest = MANIFEST_DEMOGRAPHIE,
    vintages = vintages_demographie,
    construire_donnees = construire_donnees_brut,
    construire_territoires = build_territoires,
    # #1359 PR3 : les faits du thème sont publiés comme formes communes v2
    # (ADR-0053) — `grappe_theme` saute le target payload_<thème> quand ce
    # trait est TRUE (défaut FALSE pour les thèmes historiques : champ
    # absent, isTRUE le lit FALSE).
    forme_commune_v2 = TRUE
  )
}
