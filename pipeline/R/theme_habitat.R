# theme_habitat ---------------------------------------------------------------
# Le module du thème Habitat (issue #17) : tout ce qui DIFFÈRE d'un thème à
# l'autre vit ici, déclaré dans le descripteur theme_habitat() que la
# machinerie partagée (download/compute/publish) consomme sans jamais nommer le
# thème — même forme de descripteur que theme_demographie() (issue #13).
# Habitat brise le confort du traceur de balle : trois sources (INSEE RP
# Logements, Etalab DVF, ADEME DPE), des données PONCTUELLES (transactions,
# DPE) qui s'agrègent par territoire au lieu de se sommer, et la suppression
# statistique (n < 10 / n < 30) — portée par le Statut de Cellule des
# ressources v2 (ressources_habitat.R), plus par un payload.
#
# #1361 PR3 : le descripteur ne porte plus que les pièces du graphe et de la
# couche intermédiaire — le manifeste des sources (les trois fragments
# #14/#15/#16 + la base des EPCI partagée), le builder de vintages, la
# construction des données, la construction de la table des territoires
# (l'intermédiaire partagé `agregats_habitat` : squelette + colonnes
# d'agrégation du thème, poids bruts et médianes non supprimées) et le trait
# `forme_commune_v2 = TRUE` qui retire le target payload v1 de `grappe_theme`.
# Les définitions de ressources v2 vivent dans ressources_habitat.R ; les
# anciens constructeurs d'indicateurs v1 (parts publiées, scalaires, rangs,
# directions, validations, Histoires) sont supprimés avec le payload.

# MANIFEST_HABITAT ------------------------------------------------------------
# Le manifeste du thème : les trois fragments concaténés (RP Logements #14,
# DVF #15, DPE #16) PLUS la source partagée « epci » — la base des EPCI à
# fiscalité propre (le référentiel commune -> EPCI -> département -> région que
# toute table des territoires consomme ; le manifeste Démographie la déclare
# déjà, on réutilise le MÊME id/URL — le cache idempotent évite le
# re-téléchargement).
MANIFEST_HABITAT <- dplyr::bind_rows(
  tibble::tribble(
    ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference, ~date_publication, ~licence, ~note, ~mode, ~type,
    "epci",
    "INSEE — Base des EPCI à fiscalité propre au 01/01/2025",
    "https://www.insee.fr/fr/statistiques/fichier/2510634/epci_au_01-01-2025.zip",
    "epci_au_01-01-2025.zip", "2025", "2025-01-01", NA_character_, "lov2",
    "Feuille Composition_communale : CODGEO -> EPCI (SIREN), LIBEPCI, DEP, REG",
    "cron", "fichier"
  ),
  MANIFEST_HABITAT_RP,
  MANIFEST_HABITAT_DVF,
  MANIFEST_HABITAT_DPE
)

# La construction des données du thème ----------------------------------------
# L'acte « trouver la donnée » : assemble les trois tables processées (RP
# Logements, DVF, DPE) + la base des EPCI (extrait ici — le manifeste du thème
# la porte, le builder RP la lit dans data/extracted) dans la forme brute
# du thème : UNE LISTE nommée (communes / transactions / dpe) que
# construire_territoires_habitat() consomme. Idempotent par construction,
# comme les builders des sources.
construire_donnees_habitat <- function(cache = "data/raw") {
  extrait <- dossier_extrait_cache(cache)
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)

  # la base des EPCI est partagée entre les thèmes : le manifeste du thème la
  # télécharge, on l'extrait ici (idempotent) pour le builder RP qui la lit
  zip_epci <- MANIFEST_HABITAT$fichier[MANIFEST_HABITAT$id == "epci"]
  suppressWarnings(
    utils::unzip(file.path(cache, zip_epci), exdir = extrait, overwrite = FALSE)
  )

  list(
    communes = construire_donnees_brut_rp(cache = cache),
    transactions = construire_transactions_dvf(cache = cache),
    dpe = construire_dpe_processe(cache = cache)
  )
}

# La construction de la table des territoires du thème ------------------------
# Le squelette partagé (squelette_territoires, compute.R) fournit les codes,
# les vrais noms, la hiérarchie et la règle de pluralité départementale ; le
# thème ajoute SES colonnes d'agrégation :
#   - les colonnes de stock RP, sommées par niveau de territoire (le pattern
#     Démographie — les comptes de logements se somment) ;
#   - les colonnes ISSUES DES POINTS (DVF, DPE) : chaque transaction / DPE est
#     étendue à TOUS ses territoires (commune + EPCI + département + région),
#     puis les médianes prix/m² brutes, les poids A–G bruts et les n sont calculés PAR
#     TERRITOIRE — les indicateurs d'échantillon ne passent jamais par la table
#     agrégée des communes.

# COLONNES_HABITAT_RP ---------------------------------------------------------
# Les colonnes de mesure du stock RP, sommées par niveau de territoire.
COLONNES_HABITAT_RP <- c(
  "logements", "logements_principales", "logements_secondaires",
  "logements_vacants",
  "statut_proprietaire", "statut_hlm", "statut_locataire_prive",
  "statut_loge_gratuit",
  "bati_lt1919", "bati_1919_1945", "bati_1946_1970",
  "bati_1971_1990", "bati_1991_2005", "bati_2006_plus",
  "type_maison", "type_appartement"
)

# agreger_territoires_habitat : la part du thème côté stock — les comptes RP,
# agrégés par niveau de territoire (même structure que Démographie), rejoints
# sur le squelette partagé par code.
agreger_territoires_habitat <- function(communes, squelette) {
  base <- communes %>%
    dplyr::mutate(dplyr::across(c(departement, epci), as.character))

  mesures <- dplyr::bind_rows(
    base[c("code", COLONNES_HABITAT_RP)],
    base %>%
      dplyr::group_by(epci) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(COLONNES_HABITAT_RP), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = epci),
    base %>%
      dplyr::group_by(departement) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(COLONNES_HABITAT_RP), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = departement),
    base %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(COLONNES_HABITAT_RP), sum),
        .groups = "drop"
      ) %>%
      dplyr::mutate(code = "53")
  )

  dplyr::left_join(squelette, mesures, by = "code")
}

# etendre_points --------------------------------------------------------------
# L'astuce du point-par-territoire (spec #12) : chaque ligne point (transaction
# DVF, DPE) est étendue en UNE ligne par territoire auquel elle appartient —
# sa commune, son EPCI, son département et la région — via le référentiel des
# communes (celui du squelette). Une ligne dont la commune est inconnue du
# référentiel (hors Bretagne, ou commune non couverte) tombe — la garde du
# schéma, comme la jointure EPCI côté Démographie.
#
# Issue #1410 : le filtre « sans EPCI » ne vaut que pour la BRANCHE EPCI.
# Une commune connue sans EPCI (les trois îles bretonnes — la base INSEE les
# code « ZZZZZZZZZ », normalisé en NA par lire_epci) garde ses lignes
# commune / département / région et ne produit AUCUNE ligne EPCI — jamais
# d'EPCI fantôme, jamais de groupe NA. Filtrer sur `epci` avant le pivot
# (l'ancien geste) jetait ces points à TOUS les niveaux, commune comprise.
# La commune inconnue se reconnaît, elle, à son `departement` NA après la
# jointure (toute commune du référentiel breton porte un département) : ce
# filtre-là — et lui seul — fait tomber la ligne, garde du schéma conservée.
etendre_points <- function(points, communes, colonne_commune) {
  liens <- communes %>%
    dplyr::transmute(
      !!colonne_commune := as.character(code),
      epci = as.character(epci),
      departement = as.character(departement),
      region = "53"
    )
  joints <- points %>%
    dplyr::left_join(liens, by = colonne_commune) %>%
    dplyr::filter(!is.na(departement))

  # Les niveaux qui existent pour TOUTE commune connue : commune,
  # département, région — inconditionnels.
  sans_epci <- joints %>%
    dplyr::select(-epci) %>%
    tidyr::pivot_longer(
      cols = dplyr::all_of(c(colonne_commune, "departement", "region")),
      names_to = "niveau",
      values_to = "territoire"
    )

  # La branche EPCI, seulement sur les lignes qui portent un EPCI : une
  # commune sans EPCI y contribue simplement par zéro ligne.
  epci <- joints %>%
    dplyr::filter(!is.na(epci)) %>%
    dplyr::select(-dplyr::all_of(c(colonne_commune, "departement", "region"))) %>%
    tidyr::pivot_longer(
      cols = "epci",
      names_to = "niveau",
      values_to = "territoire"
    )

  dplyr::bind_rows(sans_epci, epci) %>%
    dplyr::select(-niveau)
}

# agreger_dvf_par_territoire --------------------------------------------------
# Le prix/m² par mutation (une ligne = une mutation après dédupe, #15), étendu
# à tous ses territoires, puis :
#   - la médiane POOLÉE (toutes années de la fenêtre confondues — le headline
#     classé) et son n (le nombre de mutations) ;
#   - une médiane par année de la fenêtre (la série d'évolution) et son n ;
#   - aucune suppression ici (#1361 PR3) : les médianes sont BRUTES, avec
#     leurs comptes — le masquage sous le seuil (n < 10) vit dans le Statut
#     de Cellule du builder prix (ressources_habitat.R), jamais dans
#     l'agrégat ;
#   - un territoire sans transaction reçoit n = 0 (une absence est une
#     observation de zéro — jamais NA inventé), donc des valeurs NA.
agreger_dvf_par_territoire <- function(transactions, communes) {
  tx <- transactions %>%
    dplyr::mutate(prix_m2 = valeur_fonciere / surface_reelle_bati) %>%
    # le département vient du référentiel EPCI (évite la collision de noms dans
    # la jointure) — la colonne du reshape est dérivée du code commune
    dplyr::select(-departement)

  longs <- etendre_points(tx, communes, "code_commune")

  ns_annees <- longs %>%
    dplyr::count(territoire, annee)
  ns_pool <- longs %>%
    dplyr::count(territoire)
  med_annees <- longs %>%
    dplyr::group_by(territoire, annee) %>%
    dplyr::summarise(median = stats::median(prix_m2), .groups = "drop")
  med_pool <- longs %>%
    dplyr::group_by(territoire) %>%
    dplyr::summarise(median = stats::median(prix_m2), .groups = "drop")

  codes <- sort(unique(c(ns_pool$territoire, communes$code,
                         communes$epci, communes$departement, "53")))

  # le bloc poolé : la ligne « detail = NA »
  pool <- tibble::tibble(territoire = codes) %>%
    dplyr::left_join(ns_pool, by = "territoire") %>%
    dplyr::left_join(med_pool, by = "territoire") %>%
    dplyr::transmute(
      code = territoire,
      # un territoire sans transaction reçoit n = 0 (une absence est une
      # observation de zéro, jamais NA) — la médiane est alors absente
      prix_m2_n = dplyr::coalesce(n, 0L),
      prix_m2_median = median
    )

  # le bloc par année : une paire de colonnes par année de la fenêtre
  annees <- lapply(ANNEE_DVF, function(a) {
    tibble::tibble(territoire = codes) %>%
      dplyr::left_join(ns_annees[ns_annees$annee == a, ], by = "territoire") %>%
      dplyr::left_join(med_annees[med_annees$annee == a, ], by = "territoire") %>%
      dplyr::transmute(
        code = territoire,
        !!paste0("prix_m2_", a, "_n") := dplyr::coalesce(n, 0L),
        !!paste0("prix_m2_", a, "_median") := median
      )
  })

  # la jointure en chaîne des blocs par année sur le bloc poolé (pas de purrr)
  bloc <- pool
  for (a in annees) bloc <- dplyr::left_join(bloc, a, by = "code")
  bloc
}

# agreger_dpe_par_territoire --------------------------------------------------
# Les DPE (une ligne par logement-équivalent, `poids`, #16) étendus à tous
# leurs territoires, puis les POIDS BRUTS par étiquette A–G (`dpe_poids_*`),
# leur somme F+G (`dpe_fg_n`, #1356 PR2) et le total (`dpe_n` — la somme des
# poids, le nombre d'équivalents-logements). #1361 PR3 : l'intermédiaire ne
# porte plus les parts v1 (`part`, `part_fg`, `dpe_share_*`) ni leur
# suppression (n < 30) — seuls les poids bruts voyagent, jamais supprimés ;
# la suppression vit dans le Statut de Cellule des builders de ressources
# (ressources_habitat.R), et la part elle-même se dérive côté app des
# Composantes (F + G sur le total, A + B + C de même). Un territoire sans
# DPE reçoit n = 0 et des poids 0 (une absence est une observation de zéro).
agreger_dpe_par_territoire <- function(dpe, communes) {
  longs <- etendre_points(dpe, communes, "code_insee_ban")

  totaux <- longs %>%
    dplyr::group_by(territoire) %>%
    dplyr::summarise(n = sum(poids), .groups = "drop")
  parts <- longs %>%
    dplyr::group_by(territoire, etiquette_dpe) %>%
    dplyr::summarise(p = sum(poids), .groups = "drop")

  codes <- sort(unique(c(totaux$territoire, communes$code,
                         communes$epci, communes$departement, "53")))

  # les poids bruts par niveau : les étiquettes manquantes d'un territoire
  # (aucun DPE F, etc.) comptent 0 — l'ordre des colonnes suit la
  # complétion A–G, jamais un tri deviné. Ce sont les numérateurs
  # composables de distribution_dpe.
  poids <- parts %>%
    tidyr::complete(
      territoire = codes, etiquette_dpe = c("A", "B", "C", "D", "E", "F", "G"),
      fill = list(p = 0)
    ) %>%
    tidyr::pivot_wider(
      id_cols = "territoire",
      names_from = etiquette_dpe,
      values_from = p,
      names_prefix = "dpe_poids_"
    )

  # F+G : la somme des deux queues, depuis les poids bruts (le numérateur
  # composable de part_passoires).
  fg <- poids %>%
    dplyr::transmute(
      territoire,
      dpe_fg_n = dpe_poids_F + dpe_poids_G
    )

  # un territoire sans DPE reçoit n = 0 (une absence est une observation
  # de zéro)
  tibble::tibble(territoire = codes) %>%
    dplyr::left_join(totaux, by = "territoire") %>%
    dplyr::left_join(poids, by = "territoire") %>%
    dplyr::left_join(fg, by = "territoire") %>%
    dplyr::mutate(n = dplyr::coalesce(n, 0L)) %>%
    dplyr::rename(code = territoire, dpe_n = n)
}

# construire_territoires_habitat ---------------------------------------------
# Une ligne par territoire (communes + agrégats EPCI / département / région),
# mêmes colonnes partout : le squelette partagé + les colonnes d'agrégation du
# thème (stock RP sommé + points DVF/DPE agrégés par territoire). Une fois que
# chaque territoire est une ligne d'une seule table, les définitions de
# ressources v2 (ressources_habitat.R) en tranchent les Cellules uniformément.
construire_territoires_habitat <- function(donnees) {
  communes <- donnees$communes
  # la table RP Logements ne porte pas la population : la pluralité
  # départementale d'un EPCI est pesée par SON stock de logements
  # (le « poids » du thème — même règle, autre mesure)
  squelette <- squelette_territoires(communes, poids = "logements")

  agreger_territoires_habitat(communes, squelette) %>%
    dplyr::left_join(
      agreger_dvf_par_territoire(donnees$transactions, communes),
      by = "code"
    ) %>%
    dplyr::left_join(
      agreger_dpe_par_territoire(donnees$dpe, communes),
      by = "code"
    )
}

# Le builder de vintages du thème ---------------------------------------------
# Les vintages se projettent depuis le manifeste (vintages_depuis_manifest,
# vintage.R). Les sources DPE sont une base ROULANTE : leur vintage est la date
# du pull — lue sur le cache (.rds écrit au pull). Sans pull (premier run,
# fixtures), l'horloge de publication devient celle du RUN (#408 : la règle des
# deux horloges interdit de publier une ligne sans AUCUNE date — l'app
# refuserait au chargement ce que le pipeline aurait écrit ; la fraîcheur
# déclarée reste celle du jour où CE run est construit, jamais une date de
# source inventée ; la référence reste NA, la sémantique roulante d'ADR-0009).
vintages_habitat <- function(cache = "data/raw") {
  # Issue #1114 : le cache atteint la projection — les sidecars écrits par le
  # pull DPE portent la vintage DÉRIVÉE (base `telechargement`). On ne recolle
  # plus le mtime du .rds dans `version` : la date complète reste dans
  # `date_publication`, la version suit le format dérivé YYYY-MM.
  v <- vintages_depuis_manifest(MANIFEST_HABITAT, cache = cache)
  dpe_ids <- MANIFEST_HABITAT$id[MANIFEST_HABITAT$type == "api"]
  for (id in dpe_ids) {
    version <- v$version[v$id == id]
    # Sans attestation (aucun run — premier build, fixtures), le manifeste DPE
    # ne déclare pas de vintage (NA) : l'horloge du pull reste le mtime du .rds,
    # à défaut celle du run (#408 — jamais une ligne sans aucune date).
    if (!is.na(version) && nzchar(version)) next
    chemin <- file.path(cache, MANIFEST_HABITAT$fichier[MANIFEST_HABITAT$id == id])
    date_pull <- if (file.exists(chemin)) {
      as.Date(file.info(chemin)$mtime)
    } else {
      Sys.Date()
    }
    v$version[v$id == id] <- format(date_pull, "%Y-%m")
    v$date_publication[v$id == id] <- as.character(date_pull)
  }
  v
}

# theme_habitat ---------------------------------------------------------------
# Le descripteur du thème Habitat : les pièces du graphe (manifeste,
# vintages, constructions) + le trait v2. Les ressources sont déclarées dans
# RESSOURCES_HABITAT (ressources_habitat.R) et câblées par
# grappe_formes_communes (_targets.R).
theme_habitat <- function() {
  list(
    theme = "habitat",
    manifest = MANIFEST_HABITAT,
    vintages = vintages_habitat,
    construire_donnees = construire_donnees_habitat,
    construire_territoires = construire_territoires_habitat,
    # #1361 PR3 : les faits du thème sont publiés comme formes communes v2
    # (ADR-0053) — `grappe_theme` saute le target payload_<thème> quand ce
    # trait est TRUE (défaut FALSE pour les thèmes historiques : champ
    # absent, isTRUE le lit FALSE).
    forme_commune_v2 = TRUE
  )
}
