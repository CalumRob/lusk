# reference_territoires_canonique ---------------------------------------------
# La référence des territoires est une DIMENSION (#1056, option B), pas le
# reflet de la table de faits du dernier thème publié. Elle est construite UNE
# fois depuis la base INSEE épinglée (lire_epci — 1 202 communes bretonnes)
# et le registre de population épinglé qui porte l'univers communal canonique,
# puis les classifications communales y sont appliquées. Chaque thème publie
# exactement cette projection, indépendamment de ses propres lignes de faits :
# un thème plus étroit (Milieux, 1 200 communes — les deux îles absentes de
# conso-com.csv) ne réduit jamais la référence et n'invente pas de faits
# insulaires. Le même nom public et la même règle de pluralité départementale
# que dans le squelette partagé sont réutilisés : aucune seconde autorité,
# aucun libellé maison, aucune exception insulaire.

POPULATION_COMMUNES_FICHIER <- "population_communes_2023.csv"

# lire_population_communes_canonique -------------------------------------------
# Le registre épinglé (code_commune, population) : l'univers des 1 202 communes
# canoniques ET le poids de la pluralité départementale des EPCI. C'est la même
# épingle que celle déjà consommée par le producteur AEDAR — jamais une seconde
# source de vérité. `population` est explicitement require en entrée pour que
# les tests puissent injecter une épingle synthétique sans toucher au paquet.
lire_population_communes_canonique <- function(chemin = NULL) {
  if (is.null(chemin)) {
    chemin <- system.file("extdata", POPULATION_COMMUNES_FICHIER,
                          package = "lusk")
    if (!nzchar(chemin) || !file.exists(chemin)) {
      chemin <- file.path("inst", "extdata", POPULATION_COMMUNES_FICHIER)
    }
  }
  if (!file.exists(chemin)) {
    stop("Univers communal canonique introuvable : ", chemin, ".",
         call. = FALSE)
  }
  population <- readr::read_csv(
    chemin,
    col_types = readr::cols(.default = readr::col_character()),
    show_col_types = FALSE,
    progress = FALSE
  )
  requis <- c("code_commune", "population")
  manquants <- setdiff(requis, names(population))
  if (length(manquants) > 0L) {
    stop("Univers communal canonique invalide : colonne(s) absente(s) : ",
         paste(manquants, collapse = ", "), ".", call. = FALSE)
  }
  codes <- trimws(as.character(population$code_commune))
  if (length(codes) == 0L || anyNA(codes) || any(!grepl("^[0-9]{5}$", codes))) {
    stop("Univers communal canonique invalide : code(s) communal(aux) mal formé(s).",
         call. = FALSE)
  }
  if (anyDuplicated(codes)) {
    stop("Univers communal canonique invalide : doublon communal.",
         call. = FALSE)
  }
  poids <- suppressWarnings(as.numeric(population$population))
  if (anyNA(poids)) {
    stop("Univers communal canonique invalide : population non numérique.",
         call. = FALSE)
  }
  tibble::tibble(code_commune = codes, population = poids)
}

# codes_communes_canoniques ----------------------------------------------------
# Les codes de l'univers canonique — l'univers que les crosswalks de
# classification doivent couvrir EXACTEMENT, indépendamment de la table de
# faits à laquelle on les applique.
codes_communes_canoniques <- function(population = NULL) {
  if (is.null(population)) population <- lire_population_communes_canonique()
  as.character(population$code_commune)
}

# squelette_territoires_canonique ----------------------------------------------
# Le squelette canonique : communes + EPCI + départements + région, dans
# l'ordre de l'univers épinglé, avec les vrais noms de la base INSEE et la
# règle de pluralité départementale pesée par la population épinglée. La base
# doit couvrir EXACTEMENT l'univers canonique : une commune manquante (les
# deux îles) ou un code fantôme échoue fort — c'est la garde qui rend la
# publication fail-closed.
squelette_territoires_canonique <- function(base_epci, population = NULL,
                                            noms_epci_geo_api = NULL) {
  requis <- c("CODGEO", "LIBGEO", "EPCI", "LIBEPCI", "DEP")
  if (!is.data.frame(base_epci) || !all(requis %in% names(base_epci))) {
    stop("Base EPCI invalide : colonne(s) absente(s) : ",
         paste(setdiff(requis, names(base_epci)), collapse = ", "), ".",
         call. = FALSE)
  }
  if (is.null(population)) population <- lire_population_communes_canonique()
  codes <- codes_communes_canoniques(population)
  presents <- as.character(base_epci$CODGEO)
  # Un CODGEO dupliqué dans la base INSEE rendrait la jointure ambiguë (le
  # premier doublon gagnerait silencieusement) : échec bruyant, pas de latence.
  if (anyDuplicated(presents)) {
    doublons <- unique(presents[duplicated(presents)])
    stop(
      "Univers canonique invalide : CODGEO dupliqué(s) dans la base EPCI : ",
      paste(sort(doublons), collapse = ", "), ".",
      call. = FALSE
    )
  }
  manquants <- setdiff(codes, presents)
  if (length(manquants) > 0L) {
    stop(
      "Univers canonique incomplet : la base EPCI ne couvre pas les commune(s) ",
      paste(sort(manquants), collapse = ", "), " — aucune commune canonique ",
      "ne peut être absente du squelette de référence.",
      call. = FALSE
    )
  }
  surnumeraires <- setdiff(presents, codes)
  if (length(surnumeraires) > 0L) {
    stop(
      "Univers canonique en désaccord : code(s) communal(aux) de la base EPCI ",
      "hors de l'épingle : ", paste(sort(surnumeraires), collapse = ", "), ".",
      call. = FALSE
    )
  }

  lignes <- base_epci[match(codes, presents), , drop = FALSE]
  communes <- tibble::tibble(
    code = codes,
    nom = as.character(lignes$LIBGEO),
    departement = as.character(lignes$DEP),
    epci = as.character(lignes$EPCI),
    nom_epci = as.character(lignes$LIBEPCI),
    population = population$population[match(codes, population$code_commune)]
  )
  squelette_territoires(communes, poids = "population",
                        noms_epci_geo_api = noms_epci_geo_api)
}

# reference_territoires_canonique ----------------------------------------------
# LE seam de publication de la dimension : squelette canonique -> classifications
# appliquées là (et non sur les faits d'un thème) -> projection de référence.
# `reference_territoires` reste l'unique projecteur (une seule règle de forme),
# ce qui garantit une projection identique pour tous les thèmes.
reference_territoires_canonique <- function(base_epci,
                                            classes_densite = NULL,
                                            classes_littoral = NULL,
                                            appartenances_geographiques = NULL,
                                            zones_appartenances = NULL,
                                            population = NULL,
                                            noms_epci_geo_api = NULL,
                                            squelette = NULL) {
  # Issue #1424 S4 : le graphe construit le squelette UNE fois (cible
  # `squelette_canonique`, partagée avec les agrégats) et le passe ici —
  # `population`/`noms_epci_geo_api` ne servent alors qu'à l'appelant
  # hors graphe, qui garde le comportement historique (squelette
  # reconstruit depuis `base_epci`).
  if (is.null(squelette)) {
    squelette <- squelette_territoires_canonique(
      base_epci, population = population, noms_epci_geo_api = noms_epci_geo_api
    )
  }
  squelette <- appliquer_classifications_communales(
    squelette,
    classes_densite = classes_densite,
    classes_littoral = classes_littoral,
    appartenances_geographiques = appartenances_geographiques
  )
  # #1399 PR1 : les lignes zonage (aav/uu/bv) s'ajoutent APRÈS les
  # classifications — leurs codes retenus se lisent sur les communes du
  # squelette classifié. Sans feuilles zonage, la forme de transition
  # historique (sans niveaux zonage) est conservée telle quelle.
  if (!is.null(zones_appartenances)) {
    squelette <- ajouter_zones_reference(squelette, zones_appartenances)
  }
  reference_territoires(squelette)
}

# exiger_reference_territoires --------------------------------------------------
# La référence est une entrée OBLIGATOIRE des producteurs de payload (#1057,
# revue de #1056). Sans elle, un producteur retomberait sur les lignes de son
# thème — le vieux référentiel 1 200 communes sans îles, avec une version qui
# paraît valide. Échoue avec un motif NOMMÉ, avant toute lecture du cache.
exiger_reference_territoires <- function(reference, origine) {
  champs <- c("territoire", "type", "nom", "departement", "epci")
  if (!is.data.frame(reference) ||
      !all(champs %in% names(reference)) ||
      nrow(reference) == 0L ||
      anyNA(reference$territoire)) {
    stop(
      "Référence territoriale canonique absente ou invalide pour ", origine,
      " — un producteur de payload doit recevoir la dimension canonique (#1056).",
      call. = FALSE
    )
  }
  reference
}

# reference_territoires_canonique_du_cache -------------------------------------
# Le seam de production : construit la dimension depuis les épingles du cache.
# Une base INSEE absente est une ERREUR NOMMÉE, jamais un `NULL` qui laisserait
# un producer publier une référence de repli. Les classifications absentes
# gardent la forme de transition historique (le lecteur les exige en production
# via les statuts de téléchargement, voir run_pipeline).
reference_territoires_canonique_du_cache <- function(cache,
                                                     noms_epci_geo_api = NULL) {
  chemin_base <- file.path(dossier_extrait_cache(cache), "EPCI_au_01-01-2025.xlsx")
  if (!file.exists(chemin_base)) {
    stop(
      "Référence territoriale canonique absente : base INSEE épinglée introuvable (",
      chemin_base, ") — la référence ne peut pas être construite (#1056).",
      call. = FALSE
    )
  }
  chemin_densite <- file.path(cache, CLASSES_DENSITE_FICHIER)
  chemin_littoral <- file.path(cache, CLASSES_LITTORAL_FICHIER)
  classes_densite <- if (file.exists(chemin_densite)) {
    lire_classes_densite(chemin_densite)
  } else {
    NULL
  }
  classes_littoral <- if (file.exists(chemin_littoral)) {
    lire_classes_littoral(chemin_littoral)
  } else {
    NULL
  }
  # #1397 : les quatre appartenances sont OBLIGATOIRES sur la référence du
  # cache — un zip épinglé absent est une erreur nommée, jamais la forme de
  # transition historique gardée par densité/littoral. Ce seam hors graphe
  # extrait par l'extracteur unique (#1450 PR2 : empreinte vérifiée, membre
  # toujours écrasé) avant de lire ; au graphe, les cibles
  # `fichier_<id>_extrait` portent les chemins.
  chemins_appartenances <- stats::setNames(
    lapply(ZONAGES_APPARTENANCE, function(d) {
      extraire_archive(file.path(cache, d$fichier),
                       dossier_extrait_cache(cache),
                       membres = d$membre, sha256 = d$sha256)
    }),
    vapply(ZONAGES_APPARTENANCE, `[[`, "", "id"))
  appartenances_geographiques <- lire_appartenances(chemins_appartenances)
  # #1399 PR1 : les feuilles zonage des mêmes zips épinglés — un zip
  # absent est l'erreur nommée du seam, jamais des niveaux amputés.
  zones_appartenances <- lire_zones_appartenances(chemins_appartenances)
  reference_territoires_canonique(
    lire_epci(chemin_base),
    classes_densite = classes_densite,
    classes_littoral = classes_littoral,
    appartenances_geographiques = appartenances_geographiques,
    zones_appartenances = zones_appartenances,
    noms_epci_geo_api = noms_epci_geo_api
  )
}
