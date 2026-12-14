# appartenance_geographiques ---------------------------------------------------
# Référentiel producteur des quatre appartenances géographiques communales
# (#1397 PR1, ADR-0053) : aire d'attraction des villes 2020 (AAV2020), unité
# urbaine 2020 (UU2020), bassin de vie 2022 (BV2022) et zone d'emploi 2020
# (ZE2020), géographie au 01/01/2025. Chaque zonage est lu dans SA base
# INSEE de composition communale épinglée par SHA-256 : la base propre à un
# zonage est la seule propriétaire de son code ET de sa catégorie (le fichier
# combiné « table d'appartenance » ne porte aucun code de catégorie).
#
# Généralisation délibérée (#1397) : au lieu de quatre quartets
# manifeste → lecteur → crosswalk → publication sur le modèle de
# classes_littoral.R / classes_densite.R, un seul descripteur par zonage
# (ZONAGES_APPARTENANCE) pilote un lecteur mince, un normaliseur pur et une
# publication partagés. Les quatre géographies ne diffèrent que par la
# feuille, la colonne de code, la colonne de catégorie éventuelle et la
# règle hors.
#
# Les quatre feuilles de composition sont NATIONALES (34 875 communes) :
# le normaliseur restreint d'abord les lignes à DEPT_BRETAGNE (colonne DEP
# déclarée — jamais le préfixe du CODGEO — même geste que lire_epci()) et
# compte les lignes écartées : attribut `n_lignes_hors_portee` sur le
# crosswalk unitaire, vecteur nommé par zonage sur le crosswalk large
# assemblé (collecté avant les jointures, qui perdent les attributs).
# Après cette restriction seulement, un
# code breton absent de l'univers épinglé est un vrai désaccord d'univers
# (commune créée ou fusionnée depuis l'épingle) — refus bruyant, codes
# nommés, miroir des `surnumeraires` de la référence canonique.
#
# Contrat de sortie (miroir du crosswalk littoral) : les codes restent des
# codes nus, les libellés restent côté application. Hors attraction /
# hors unité urbaine : code NULL (NA), la catégorie du fichier (`30` / `H`)
# porte l'état hors. BV et ZE n'ont pas d'état hors : le code est obligatoire
# sur chaque commune — un code absent est une épingle cassée, jamais un NULL.

# Les sept colonnes de la référence v2 (#1397 PR1 ; v2-schema.sql les porte
# depuis PR2, dans cet ordre, sans CHECK — le validateur R fait foi).
# Nommage `*_id` et non `*_code` (décision propriétaire) : un zonage est un
# LIEU auquel une commune appartient — comme `department_id`/`epci_id`, pas
# une classe de la commune comme `density_class_code`/`littoral_code`. Le
# rôle de la commune dans ce lieu (centre, couronne, statut) reste un
# `*_category_code`. Ne pas « corriger » en `_code`.
COLONNES_APPARTENANCES <- c("aav_id", "aav_category_code", "uu_id",
                            "uu_category_code", "bv_id",
                            "bv_category_code", "ze_id")
# Le contrat de sortie du crosswalk large assemblé. Les consommateurs se
# lient à CETTE déclaration, jamais à une seconde liste locale (#1150).
CROSSWALK_APPARTENANCES_COLONNES <- c("code_commune", COLONNES_APPARTENANCES)

# Le format d'un code communal COG : cinq chiffres, ou Corse `2A`/`2B` + trois
# chiffres. Le BV2022 code des communes-pôles : ses codes sont donc des codes
# communaux, Corse comprise — un regex chiffres-seuls rejetterait 15 codes
# réels (constat #1397).
FORMAT_CODE_COMMUNE <- "^([0-9]{5}|2[AB][0-9]{3})$"

# ZONAGES_APPARTENANCE ----------------------------------------------------------
# Le descripteur UNIQUE des quatre zonages : identité de la source épinglée
# (manifeste, membre du zip, feuille, colonnes), domaine observé des codes et
# des catégories, et règle hors. Les SHA-256 sont ceux des octets du zip
# inspectés sur les fichiers INSEE réels (#1397, diffusion du 21/03/2025),
# normalisés en minuscules (le format que `verifier_empreinte_fichier()`
# compare). La feuille « Composition_communale » porte cinq lignes de titre :
# l'en-tête est à la ligne 6 (`skip = 5`).
ZONAGES_APPARTENANCE <- list(
  list(
    id = "aav2020",
    libelle = "Aire d'attraction des villes 2020",
    source = "INSEE — Aires d'attraction des villes 2020, composition communale",
    url = paste0("https://www.insee.fr/fr/statistiques/fichier/4803954/",
                 "AAV2020_au_01-01-2025.zip"),
    fichier = "AAV2020_au_01-01-2025.zip",
    membre = "AAV2020_au_01-01-2025.xlsx",
    vintage = "AAV2020 — géographie au 01/01/2025 · diffusion du 21/03/2025",
    date_reference = "2025-01-01",
    date_publication = "2025-03-21",
    licence = "lov2",
    sha256 = "738f81b12832fe294bd24ddbfe3a31830c20d850143fc8b4393f18d4b8ee8181",
    feuille = "Composition_communale",
    skip = 5L,
    colonne_commune = "CODGEO",
    colonne_departement = "DEP",
    colonne_code = "AAV2020",
    colonne_categorie = "CATEAAV2020",
    colonne_sortie_id = "aav_id",
    colonne_sortie_categorie = "aav_category_code",
    # #1399 : ce zonage est aussi un NIVEAU de la référence (type de
    # territoire) — une seule déclaration, pilote lignes zonage du
    # producteur, contrat du validateur et intégrité typée.
    niveau = "aav",
    # Feuille zonage (#1399) : la même base épinglée porte la liste des
    # zones (code → libellé), l'en-tête à la ligne 6 comme la composition.
    feuille_zones = "AAV2020",
    colonne_libelle_zone = "LIBAAV2020",
    skip_zones = 5L,
    # Format national vérifié sur la feuille réelle (#1399 revue) : 676
    # codes numériques + 24 alphanumériques (9A1…, BAL, CHA…) — 3 caractères.
    format_code = "^[0-9A-Z]{3}$",
    domaine_categorie = c("11", "12", "13", "20", "30"),
    code_requis = FALSE,
    etiquette_code = "AAV",
    etiquette_categorie = "catégorie AAV",
    article_categorie = "la catégorie",
    precision_format = "(3 caractères)",
    nom_requis = NA_character_,
    note = paste0("Feuille Composition_communale : CODGEO, AAV2020, ",
                  "CATEAAV2020 ; hors attraction = code 000, catégorie 30"),
    regle_hors = list(type = "valeur", valeur = "000", categorie = "30")
  ),
  list(
    id = "uu2020",
    libelle = "Unité urbaine 2020",
    source = "INSEE — Unités urbaines 2020, composition communale",
    url = paste0("https://www.insee.fr/fr/statistiques/fichier/4802589/",
                 "UU2020_au_01-01-2025.zip"),
    fichier = "UU2020_au_01-01-2025.zip",
    membre = "UU2020_au_01-01-2025.xlsx",
    vintage = "UU2020 — géographie au 01/01/2025 · diffusion du 21/03/2025",
    date_reference = "2025-01-01",
    date_publication = "2025-03-21",
    licence = "lov2",
    sha256 = "bc43d62e67c5dc6ae25a20fc3bd440dd37408ef8313b543aa1e9cb366be44840",
    feuille = "Composition_communale",
    skip = 5L,
    colonne_commune = "CODGEO",
    colonne_departement = "DEP",
    colonne_code = "UU2020",
    colonne_categorie = "STATUT_COM_UU",
    colonne_sortie_id = "uu_id",
    colonne_sortie_categorie = "uu_category_code",
    niveau = "uu",
    feuille_zones = "UU2020",
    colonne_libelle_zone = "LIBUU2020",
    skip_zones = 5L,
    # Format national vérifié sur la feuille réelle (#1399 revue) :
    # préfixe départemental de 2 caractères (22, 2A, 9C…) + 3 chiffres —
    # les lignes hors `<DEP>000` (2A000 comprise) portent le même format.
    format_code = "^[0-9A-Z]{2}[0-9]{3}$",
    domaine_categorie = c("B", "C", "H", "I"),
    code_requis = FALSE,
    etiquette_code = "UU",
    etiquette_categorie = "statut UU",
    article_categorie = "le statut",
    precision_format = "(département + 3 chiffres)",
    nom_requis = NA_character_,
    note = paste0("Feuille Composition_communale : CODGEO, UU2020, ",
                  "STATUT_COM_UU ; hors unité urbaine = code <DEP>000, statut H"),
    regle_hors = list(type = "suffixe", suffixe = "000", categorie = "H")
  ),
  list(
    id = "bv2022",
    libelle = "Bassin de vie 2022",
    source = "INSEE — Bassins de vie 2022, composition communale",
    url = paste0("https://www.insee.fr/fr/statistiques/fichier/6676988/",
                 "BV2022_au_01-01-2025.zip"),
    fichier = "BV2022_au_01-01-2025.zip",
    membre = "BV2022_au_01-01-2025.xlsx",
    vintage = "BV2022 — géographie au 01/01/2025 · diffusion du 21/03/2025",
    date_reference = "2025-01-01",
    date_publication = "2025-03-21",
    licence = "lov2",
    sha256 = "b706e01bc15fcf1faa522772a417a38de73cf95af162f3cf5097b113b252d03a",
    feuille = "Composition_communale",
    skip = 5L,
    colonne_commune = "CODGEO",
    colonne_departement = "DEP",
    colonne_code = "BV2022",
    colonne_categorie = "TYPE_COMMUNE_BV2022",
    colonne_sortie_id = "bv_id",
    colonne_sortie_categorie = "bv_category_code",
    niveau = "bv",
    feuille_zones = "BV2022",
    colonne_libelle_zone = "LIBBV2022",
    skip_zones = 5L,
    format_code = FORMAT_CODE_COMMUNE,
    domaine_categorie = c("00", "11", "12", "20"),
    code_requis = TRUE,
    etiquette_code = "BV",
    etiquette_categorie = "catégorie BV",
    article_categorie = NA_character_,
    precision_format = "(code de commune-pôle, Corse comprise)",
    nom_requis = "bassin de vie",
    note = paste0("Feuille Composition_communale : CODGEO, BV2022 (code de la ",
                  "commune-pôle, Corse 2A/2B comprise), TYPE_COMMUNE_BV2022 ; ",
                  "partition sans état hors"),
    regle_hors = list(type = "aucune")
  ),
  list(
    id = "ze2020",
    libelle = "Zone d'emploi 2020",
    source = "INSEE — Zones d'emploi 2020, composition communale",
    url = paste0("https://www.insee.fr/fr/statistiques/fichier/4652957/",
                 "ZE2020_au_01-01-2025.zip"),
    fichier = "ZE2020_au_01-01-2025.zip",
    membre = "ZE2020_au_01-01-2025.xlsx",
    vintage = "ZE2020 — géographie au 01/01/2025 · diffusion du 21/03/2025",
    date_reference = "2025-01-01",
    date_publication = "2025-03-21",
    licence = "lov2",
    sha256 = "aec5884669f23669e6234f5a2d5fe4c33d1b5af3d5bf7135dd14f640b63eda2c",
    feuille = "Composition_communale",
    skip = 5L,
    colonne_commune = "CODGEO",
    colonne_departement = "DEP",
    colonne_code = "ZE2020",
    colonne_categorie = NA_character_,
    colonne_sortie_id = "ze_id",
    colonne_sortie_categorie = NA_character_,
    # ZE : appartenance communale seulement, aucun niveau (#1399).
    niveau = NA_character_,
    feuille_zones = NA_character_,
    colonne_libelle_zone = NA_character_,
    skip_zones = NA_integer_,
    format_code = "^[0-9]{4}$",
    domaine_categorie = character(0),
    code_requis = TRUE,
    etiquette_code = "ZE",
    etiquette_categorie = NA_character_,
    article_categorie = NA_character_,
    precision_format = "(4 chiffres)",
    nom_requis = "zone d'emploi",
    note = paste0("Feuille Composition_communale : CODGEO, ZE2020 ; partition ",
                  "sans état hors, aucune catégorie communale définie par l'INSEE"),
    regle_hors = list(type = "aucune")
  )
)

descripteur_appartenance <- function(id) {
  ids <- vapply(ZONAGES_APPARTENANCE, `[[`, "", "id")
  i <- match(id, ids)
  if (is.na(i)) {
    stop("Appartenance inconnue : ", id, " (attendu : ",
         paste(ids, collapse = ", "), ").", call. = FALSE)
  }
  ZONAGES_APPARTENANCE[[i]]
}

# appartenance_hors ----------------------------------------------------------------
# LA règle hors, une seule implémentation, pilotée par l'entrée du
# descripteur : `valeur` (AAV, code sentinelle exact), `suffixe` (UU, code
# <DEP>000) ou `aucune` (BV/ZE). Appelée par le normaliseur, la publication
# du crosswalk et le validateur de la référence v2 — jamais réimplémentée.
# NA en entrée donne NA (les appelants gardent leurs contextes respectifs).
appartenance_hors <- function(descripteur, codes) {
  regle <- descripteur$regle_hors
  switch(regle$type,
         valeur = codes == regle$valeur,
         suffixe = substr(codes, 3L, 5L) == regle$suffixe,
         aucune = rep(FALSE, length(codes)))
}

# MANIFEST_APPARTENANCES ---------------------------------------------------------
# Dérivé du descripteur dans la forme standard à onze colonnes (miroir de
# MANIFEST_CLASSES_DENSITE) : `download_sources()` l'accepte inchangé.
MANIFEST_APPARTENANCES <- tibble::tibble(
  id = vapply(ZONAGES_APPARTENANCE, `[[`, "", "id"),
  source = vapply(ZONAGES_APPARTENANCE, `[[`, "", "source"),
  url = vapply(ZONAGES_APPARTENANCE, `[[`, "", "url"),
  fichier = vapply(ZONAGES_APPARTENANCE, `[[`, "", "fichier"),
  vintage = vapply(ZONAGES_APPARTENANCE, `[[`, "", "vintage"),
  date_reference = vapply(ZONAGES_APPARTENANCE, `[[`, "", "date_reference"),
  date_publication = vapply(ZONAGES_APPARTENANCE, `[[`, "",
                             "date_publication"),
  licence = vapply(ZONAGES_APPARTENANCE, `[[`, "", "licence"),
  sha256 = vapply(ZONAGES_APPARTENANCE, `[[`, "", "sha256"),
  note = vapply(ZONAGES_APPARTENANCE, `[[`, "", "note"),
  mode = rep("cron", length(ZONAGES_APPARTENANCE)),
  type = rep("fichier", length(ZONAGES_APPARTENANCE))
)

# lire_appartenance --------------------------------------------------------------
# LE seam xlsx, volontairement mince : vérifie l'empreinte SHA-256 du zip
# épinglé (`verifier_empreinte_fichier()`, précédent littoral), extrait le
# membre dans le dossier d'extraction du cache sans jamais écraser
# (`overwrite = FALSE`, patron EPCI de reshape_rp_logement.R), et lit la
# feuille en texte intégral. Aucune validation métier ici — elle vit dans
# `normaliser_appartenance()`.
#
# Non testé unitairement contre un fichier réel : `renv.lock` ne contient
# aucun écrivain xlsx (ni writexl ni openxlsx) et il est interdit d'en
# ajouter un pour fabriquer un fixture. La preuve sur les épingles réelles
# est celle de PR3 ; les erreurs d'identité du seam (fichier absent,
# empreinte fausse) sont couvertes ici même.
# L'extraction du membre xlsx du zip épinglé : LE seam d'accès aux octets,
# partagé composition (#1397) et feuilles zonage (#1399) — une seule
# vérification d'empreinte, une seule extraction jamais-écraser.
extraire_membre_appartenance <- function(descripteur, cache,
                                         sha256 = descripteur$sha256) {
  chemin_zip <- file.path(cache, descripteur$fichier)
  if (!file.exists(chemin_zip)) {
    stop("Appartenance ", descripteur$id, " introuvable : fichier épinglé ",
         "absent du cache (", chemin_zip, ") — la référence ne peut pas ",
         "être construite sans ses quatre appartenances (#1397).",
         call. = FALSE)
  }
  if (!is.null(sha256)) {
    if (!grepl("^[0-9a-f]{64}$", sha256) ||
        !verifier_empreinte_fichier(chemin_zip, sha256)) {
      stop("Appartenance ", descripteur$id, " invalide : l'empreinte SHA-256 ",
           "du zip ne correspond pas au pin de production (", sha256, ").",
           call. = FALSE)
    }
  }
  extrait <- dossier_extrait_cache(cache)
  dir.create(extrait, recursive = TRUE, showWarnings = FALSE)
  suppressWarnings(utils::unzip(chemin_zip, files = descripteur$membre,
                                 exdir = extrait, overwrite = FALSE))
  chemin_xlsx <- file.path(extrait, descripteur$membre)
  if (!file.exists(chemin_xlsx)) {
    stop("Appartenance ", descripteur$id, " invalide : membre ",
         descripteur$membre, " absent du zip épinglé.", call. = FALSE)
  }
  chemin_xlsx
}

lire_appartenance <- function(descripteur, cache,
                              sha256 = descripteur$sha256) {
  chemin_xlsx <- extraire_membre_appartenance(descripteur, cache, sha256)
  readxl::read_excel(chemin_xlsx, sheet = descripteur$feuille,
                     skip = descripteur$skip, col_types = "text")
}

# Les quatre bases brutes, nommées par id de descripteur. Un zip absent est
# une erreur nommée dans `lire_appartenance()` — jamais un NULL silencieux.
lire_appartenances <- function(cache) {
  stats::setNames(
    lapply(ZONAGES_APPARTENANCE, function(d) lire_appartenance(d, cache)),
    vapply(ZONAGES_APPARTENANCE, `[[`, "", "id"))
}

# lire_zones_appartenance --------------------------------------------------------
# Le seam xlsx des feuilles ZONAGE (#1399) : même zip épinglé, même
# vérification d'empreinte (via `extraire_membre_appartenance()`), autre
# feuille du même classeur — la liste des zones du zonage (code, libellé).
# Un zonage sans niveau (ZE) n'a pas de feuille zonage à lire : refus nommé.
lire_zones_appartenance <- function(descripteur, cache,
                                    sha256 = descripteur$sha256) {
  if (is.na(descripteur$niveau)) {
    stop("Appartenance ", descripteur$id, " : zonage sans niveau, aucune ",
         "feuille zonage (#1399) — seul un niveau se lit ainsi.",
         call. = FALSE)
  }
  chemin_xlsx <- extraire_membre_appartenance(descripteur, cache, sha256)
  readxl::read_excel(chemin_xlsx, sheet = descripteur$feuille_zones,
                     skip = descripteur$skip_zones, col_types = "text")
}

# Les feuilles zonage brutes des seuls zonages-niveaux, nommées par id.
lire_zones_appartenances <- function(cache) {
  zonages_niveau <- Filter(function(d) !is.na(d$niveau), ZONAGES_APPARTENANCE)
  stats::setNames(
    lapply(zonages_niveau, function(d) lire_zones_appartenance(d, cache)),
    vapply(zonages_niveau, `[[`, "", "id"))
}

# normaliser_zones_appartenance --------------------------------------------------
# LE normaliseur pur d'une feuille zonage : aucune lecture de fichier. La
# feuille est NATIONALE (AAV 700 lignes dont le hors `000`, UU 2 568, BV
# 1 707 — constat sur les fichiers réels) : seules les zones RETENUES (≥1
# commune membre de la référence, calculées par l'appelant) sortent, dans
# l'ordre du code. Le code sentinelle hors de l'AAV (`000`) est écarté par
# la règle du descripteur, jamais publié comme zone. Un code retenu absent
# de la feuille est une épingle cassée — refus nommé. Les lignes
# entièrement vides (fin de feuille) sont écartées ; tout le reste se
# valide (format du descripteur, doublon, libellé non vide).
normaliser_zones_appartenance <- function(brut, descripteur, codes_retenus) {
  prefixe <- paste0("Zones ", descripteur$id, " invalides : ")
  echouer <- function(...) stop(prefixe, ..., call. = FALSE)
  if (!is.data.frame(brut)) {
    echouer("feuille zonage brute attendue (tableau de la feuille).")
  }
  requis <- c(descripteur$colonne_code, descripteur$colonne_libelle_zone)
  manquantes <- setdiff(requis, names(brut))
  if (length(manquantes) > 0L) {
    echouer("colonne(s) absente(s) : ", paste(manquantes, collapse = ", "), ".")
  }
  codes_retenus <- unique(trimws(as.character(codes_retenus)))
  codes_retenus <- codes_retenus[!is.na(codes_retenus) & nzchar(codes_retenus)]
  if (length(codes_retenus) == 0L) {
    echouer("aucun code zonage retenu (aucune commune membre).")
  }
  codes <- trimws(as.character(brut[[descripteur$colonne_code]]))
  libelles <- trimws(as.character(brut[[descripteur$colonne_libelle_zone]]))
  vide <- (is.na(codes) | !nzchar(codes)) & (is.na(libelles) | !nzchar(libelles))
  codes <- codes[!vide]
  libelles <- libelles[!vide]
  if (anyDuplicated(codes)) {
    echouer("code zonage en doublon : ",
            paste(unique(codes[duplicated(codes)]), collapse = ", "), ".")
  }
  mal_formes <- codes[!grepl(descripteur$format_code, codes)]
  if (length(mal_formes) > 0L) {
    echouer("code zonage mal formé : ",
            paste(unique(mal_formes), collapse = ", "), ".")
  }
  sans_libelle <- is.na(libelles) | !nzchar(libelles)
  if (any(sans_libelle)) {
    echouer("libellé zonage absent pour : ",
            paste(codes[sans_libelle], collapse = ", "), ".")
  }
  # État hors : le sentinelle du fichier n'est jamais une zone publiée.
  est_hors <- appartenance_hors(descripteur, codes)
  codes <- codes[!est_hors]
  libelles <- libelles[!est_hors]
  absents <- setdiff(codes_retenus, codes)
  if (length(absents) > 0L) {
    echouer("code(s) retenu(s) absent(s) de la feuille zonage : ",
            paste(sort(absents), collapse = ", "),
            " — une épingle sans sa zone est cassée.")
  }
  retenus <- codes %in% codes_retenus
  ordre <- order(codes[retenus], method = "radix")
  tibble::tibble(code = codes[retenus][ordre],
                 libelle = libelles[retenus][ordre])
}

# ajouter_zones_reference ----------------------------------------------------------
# Les lignes zonage du squelette (#1399), UNE boucle sur le descripteur :
# pour chaque zonage-niveau, les codes retenus sont ceux portés par les
# communes du squelette APRÈS classifications (colonne de sortie du
# descripteur) — le périmètre breton est dérivé des membres, jamais d'un
# filtre départemental sur la feuille (la feuille ne porte pas de DEP).
# Chaque ligne zonage porte code/nom/type ; tout le reste (département,
# EPCI, classifications, appartenances) est NA — contrat du validateur.
# Une entrée brute absente pour un zonage-niveau est un refus nommé.
ajouter_zones_reference <- function(squelette, bruts_zones) {
  if (!is.list(bruts_zones) || is.data.frame(bruts_zones)) {
    stop("Zones de référence invalides : liste des feuilles zonage attendue.",
         call. = FALSE)
  }
  for (d in ZONAGES_APPARTENANCE) {
    if (is.na(d$niveau)) next
    if (!(d$id %in% names(bruts_zones))) {
      stop("Zones de référence invalides : feuille zonage absente pour ",
           d$id, " — un niveau sans sa feuille ne se construit pas.",
           call. = FALSE)
    }
    if (!(d$colonne_sortie_id %in% names(squelette) &&
          "type" %in% names(squelette))) {
      stop("Zones de référence invalides (", d$id, ") : colonne « ",
           d$colonne_sortie_id, " » absente du squelette — appliquer les ",
           "appartenances avant les zones.", call. = FALSE)
    }
    retenus <- unique(as.character(
      squelette[[d$colonne_sortie_id]][squelette$type == "commune"]))
    zones <- normaliser_zones_appartenance(bruts_zones[[d$id]], d, retenus)
    lignes <- stats::setNames(
      lapply(squelette, function(colonne) {
        rep(NA_character_, nrow(zones))
      }), names(squelette))
    lignes$code <- zones$code
    lignes$nom <- zones$libelle
    lignes$type <- d$niveau
    squelette <- dplyr::bind_rows(
      squelette,
      tibble::as_tibble(lignes, .name_repair = "minimal"))
  }
  squelette
}

# normaliser_appartenance ---------------------------------------------------------
# LE normaliseur pur d'un zonage : aucune lecture de fichier, aucun réseau.
# La base brute est NATIONALE : elle est d'abord restreinte aux départements
# bretons (colonne département déclarée du descripteur,
# `DEP %in% DEPT_BRETAGNE`, même geste que `lire_epci()`) et le nombre de
# lignes écartées est porté par l'attribut `n_lignes_hors_portee` du
# crosswalk — repris en vecteur nommé par l'assembleur sur le crosswalk
# large, jamais un écart silencieux, pas même hors champ mal formé (la
# restriction précède délibérément tout refus de ligne). Les refus qui
# suivent ne voient que le champ ainsi restreint :
# un code en département breton absent de l'univers épinglé reste un
# fantôme refusé (vrai désaccord d'univers), une ligne hors Bretagne ne
# l'est jamais. Valide ensuite la base ainsi restreinte contre l'univers
# communal épinglé et produit le crosswalk DU zonage (code_commune + code
# de sortie [+ catégorie]), la normalisation hors appliquée : le code
# sentinelle du fichier (`000` AAV, `<DEP>000` UU) devient NA, la catégorie
# hors (`30` / `H`) est préservée. Une couverture exacte est exigée :
# chaque commune canonique présente une fois, aucun fantôme. Pour BV/ZE
# (sans hors), un code absent est une épingle cassée — refus bruyant ; pour
# AAV/UU, la ligne doit exister aussi (le code sentinelle y est un fait du
# fichier, pas un blanc).
normaliser_appartenance <- function(brut, descripteur, communes) {
  prefixe <- paste0("Appartenance ", descripteur$id, " invalide : ")
  echouer <- function(...) stop(prefixe, ..., call. = FALSE)
  if (!is.data.frame(brut)) {
    echouer("base brute attendue (tableau de la feuille de composition).")
  }
  requis <- c(descripteur$colonne_commune, descripteur$colonne_departement,
              descripteur$colonne_code)
  if (!is.na(descripteur$colonne_categorie)) {
    requis <- c(requis, descripteur$colonne_categorie)
  }
  manquantes <- setdiff(requis, names(brut))
  if (length(manquantes) > 0L) {
    echouer("colonne(s) absente(s) : ", paste(manquantes, collapse = ", "), ".")
  }
  communes <- unique(trimws(as.character(communes)))
  if (length(communes) == 0L || anyNA(communes)) {
    echouer("univers communal vide ou invalide.")
  }
  if (nrow(brut) == 0L) {
    echouer("base brute vide : aucune commune.")
  }
  # Restriction au champ AVANT tout refus d'univers (miroir de
  # `dplyr::filter(DEP %in% DEPT_BRETAGNE)` dans `lire_epci()`) : les lignes
  # nationales hors Bretagne sont le cas normal du fichier, pas des
  # fantômes. Le compte écarté voyage en attribut du crosswalk produit,
  # puis en vecteur nommé sur le crosswalk large assemblé.
  departements <- trimws(as.character(
    brut[[descripteur$colonne_departement]]))
  dans_le_champ <- departements %in% DEPT_BRETAGNE
  n_lignes_hors_portee <- sum(!dans_le_champ)
  brut <- brut[dans_le_champ, , drop = FALSE]
  codes_commune <- trimws(as.character(brut[[descripteur$colonne_commune]]))
  if (anyDuplicated(codes_commune)) {
    doublons <- unique(codes_commune[duplicated(codes_commune)])
    echouer("doublon communal pour ", paste(doublons, collapse = ", "), ".")
  }
  mal_formes <- codes_commune[
    is.na(codes_commune) | !nzchar(codes_commune) |
      !grepl(FORMAT_CODE_COMMUNE, codes_commune)
  ]
  if (length(mal_formes) > 0L) {
    echouer("code communal source mal formé : ",
            paste(unique(mal_formes), collapse = ", "), ".")
  }
  # Après restriction au champ, un fantôme est en département breton mais
  # hors de l'univers épinglé : un vrai désaccord d'univers, refusé bruyant.
  fantomes <- setdiff(codes_commune, communes)
  if (length(fantomes) > 0L) {
    echouer("code(s) communal(aux) hors de l'univers épinglé : ",
            paste(sort(fantomes), collapse = ", "), ".")
  }
  absentes <- setdiff(communes, codes_commune)
  if (length(absentes) > 0L) {
    echouer("commune(s) canonique(s) absente(s) de la base : ",
            paste(sort(absentes), collapse = ", "),
            " — couverture exacte requise, aucun complément ne se devine.")
  }

  codes <- trimws(as.character(brut[[descripteur$colonne_code]]))
  sans_code <- is.na(codes) | !nzchar(codes)
  if (any(sans_code)) {
    echouer("code absent pour ", descripteur$libelle, " : ",
            paste(codes_commune[sans_code], collapse = ", "),
            " — une épingle sans code sur une commune est cassée ",
            "(l'état hors se code dans le fichier, jamais en blanc).")
  }
  mal_formes_code <- codes[!grepl(descripteur$format_code, codes)]
  if (length(mal_formes_code) > 0L) {
    echouer("code ", descripteur$id, " mal formé : ",
            paste(unique(mal_formes_code), collapse = ", "), ".")
  }

  categorie <- NULL
  if (!is.na(descripteur$colonne_categorie)) {
    categorie <- trimws(as.character(brut[[descripteur$colonne_categorie]]))
    sans_categorie <- is.na(categorie) | !nzchar(categorie)
    if (any(sans_categorie)) {
      echouer("catégorie ", descripteur$colonne_categorie, " absente pour : ",
              paste(codes_commune[sans_categorie], collapse = ", "), ".")
    }
    hors_domaine <- setdiff(unique(categorie),
                             descripteur$domaine_categorie)
    if (length(hors_domaine) > 0L) {
      echouer("catégorie de commune inventée : ",
              paste(hors_domaine, collapse = ", "), " (attendu : ",
              paste(descripteur$domaine_categorie, collapse = ", "), ").")
    }
  }

  # État hors : le code sentinelle et la catégorie hors doivent se dire la
  # même chose. Le fichier est l'autorité de la catégorie ; le code est le
  # recoupement — un désaccord est une base incohérente, pas une heuristique.
  regle <- descripteur$regle_hors
  est_hors <- appartenance_hors(descripteur, codes)
  if (!is.null(categorie) && regle$type != "aucune") {
    cat_hors <- categorie == regle$categorie
    if (any(est_hors != cat_hors)) {
      fautives <- codes_commune[est_hors != cat_hors]
      echouer("code et catégorie hors en désaccord pour : ",
              paste(fautives, collapse = ", "),
              " — le code sentinelle et la catégorie « ", regle$categorie,
              " » doivent coïncider (vérifié sur les 34 875 lignes).")
    }
  }
  codes_sortie <- codes
  codes_sortie[est_hors] <- NA_character_

  ordre <- match(communes, codes_commune)
  crosswalk <- tibble::tibble(
    code_commune = communes,
    code = codes_sortie[ordre]
  )
  names(crosswalk)[[2L]] <- descripteur$colonne_sortie_id
  if (!is.null(categorie)) {
    crosswalk[[descripteur$colonne_sortie_categorie]] <- categorie[ordre]
  }
  attr(crosswalk, "n_lignes_hors_portee") <- as.integer(n_lignes_hors_portee)
  crosswalk
}

# assembler_crosswalk_appartenances ----------------------------------------------
# Les quatre crosswalks de zonage en UN crosswalk large (code_commune + les
# sept colonnes), sur le même univers communal. Un désaccord d'univers entre
# zonages est un refus, pas une jointure approximative. Les comptes de
# lignes hors champ des crosswalks unitaires sont collectés AVANT les
# jointures (left_join ne conserve pas les attributs) et rattachés au
# crosswalk large en vecteur nommé par zonage, attribut
# `n_lignes_hors_portee` — l'écart national reste visible sur le chemin de
# production, jamais silencieux. Un crosswalk sans attribut (assemblage
# manuel) compte NA : inconnu, pas zéro inventé.
assembler_crosswalk_appartenances <- function(crosswalks) {
  if (!is.list(crosswalks) || length(crosswalks) == 0L) {
    stop("Crosswalk appartenances invalide : aucun crosswalk de zonage.",
         call. = FALSE)
  }
  noms <- names(crosswalks)
  if (is.null(noms) || any(!nzchar(noms))) {
    noms <- as.character(seq_along(crosswalks))
  }
  comptes_hors_portee <- stats::setNames(
    vapply(crosswalks, function(cw) {
      compte <- attr(cw, "n_lignes_hors_portee")
      if (is.null(compte)) NA_integer_ else as.integer(compte)
    }, integer(1)),
    noms)
  large <- crosswalks[[1L]]
  for (cw in crosswalks[-1L]) {
    if (!setequal(cw$code_commune, large$code_commune)) {
      stop("Crosswalk appartenances invalide : univers communaux ",
           "désaccordés entre zonages.", call. = FALSE)
    }
    large <- dplyr::left_join(large, cw, by = "code_commune")
  }
  attr(large, "n_lignes_hors_portee") <- comptes_hors_portee
  large
}

# construire_crosswalk_appartenances ----------------------------------------------
# Le crosswalk large complet : normalise chaque base brute (liste nommée par
# id de descripteur) sur l'univers épinglé et assemble. Une source absente
# de la liste est un refus nommé — jamais un zonage silencieusement sauté.
# La liste assemblée est nommée par id de zonage : c'est ce nommage qui
# étiquette les comptes hors champ portés par le crosswalk large.
construire_crosswalk_appartenances <- function(bruts, communes) {
  manquantes <- setdiff(
    vapply(ZONAGES_APPARTENANCE, `[[`, "", "id"), names(bruts))
  if (length(manquantes) > 0L) {
    stop("Crosswalk appartenances invalide : base(s) brute(s) absente(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  assembler_crosswalk_appartenances(stats::setNames(
    lapply(ZONAGES_APPARTENANCE, function(d) {
      normaliser_appartenance(bruts[[d$id]], d, communes)
    }),
    vapply(ZONAGES_APPARTENANCE, `[[`, "", "id")))
}

# publier_appartenances ------------------------------------------------------------
# Joint le crosswalk large validé sur le squelette territorial (miroir de
# `publier_classes_littoral()`) : le crosswalk doit porter chaque commune du
# frame sans catégorie orpheline ni code incohérent ; un code canonique
# absent du frame (thème étroit) est légitime et ignoré, une appartenance
# portée par un non-commune du frame échoue fort. Les non-communes portent
# NA partout.
publier_appartenances <- function(territoires, crosswalk) {
  manquantes <- setdiff(CROSSWALK_APPARTENANCES_COLONNES, names(crosswalk))
  if (length(manquantes) > 0L) {
    stop("Crosswalk appartenances invalide : colonne(s) absente(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  for (d in ZONAGES_APPARTENANCE) {
    prefixe <- paste0("Crosswalk appartenances invalide (", d$id, ") : ")
    code <- trimws(as.character(crosswalk[[d$colonne_sortie_id]]))
    if (any(!is.na(code) & !nzchar(code))) {
      stop(prefixe, "code vide (NA = absent).", call. = FALSE)
    }
    if (any(!is.na(code) & !grepl(d$format_code, code))) {
      mauvais <- unique(code[!is.na(code) & !grepl(d$format_code, code)])
      stop(prefixe, "code mal formé : ", paste(mauvais, collapse = ", "), ".",
           call. = FALSE)
    }
    categorie <- NULL
    if (!is.na(d$colonne_sortie_categorie)) {
      categorie <- trimws(as.character(
        crosswalk[[d$colonne_sortie_categorie]]))
      if (anyNA(categorie) | any(!nzchar(categorie))) {
        stop(prefixe, "catégorie absente pour ",
             paste(crosswalk$code_commune[
               is.na(categorie) | !nzchar(categorie)], collapse = ", "), ".",
             call. = FALSE)
      }
      hors_domaine <- setdiff(unique(categorie), d$domaine_categorie)
      if (length(hors_domaine) > 0L) {
        stop(prefixe, "catégorie inventée : ",
             paste(hors_domaine, collapse = ", "), ".", call. = FALSE)
      }
    }
    if (isTRUE(d$code_requis) && anyNA(code)) {
      stop(prefixe, "code obligatoire absent pour : ",
           paste(crosswalk$code_commune[is.na(code)], collapse = ", "),
           " — zonage sans état hors, une épingle cassée ne publie pas.",
           call. = FALSE)
    }
    regle <- d$regle_hors
    if (regle$type != "aucune") {
      cat_hors <- categorie == regle$categorie
      if (any(is.na(code) != cat_hors)) {
        stop(prefixe, "code et catégorie hors en désaccord pour : ",
             paste(crosswalk$code_commune[is.na(code) != cat_hors],
                   collapse = ", "), ".", call. = FALSE)
      }
      sentinelle_presente <- !is.na(code) & appartenance_hors(d, code)
      if (any(sentinelle_presente)) {
        stop(prefixe, "code sentinelle hors publié comme code réel pour : ",
             paste(crosswalk$code_commune[sentinelle_presente],
                   collapse = ", "), ".", call. = FALSE)
      }
    }
  }

  rattachements <- crosswalk[CROSSWALK_APPARTENANCES_COLONNES]
  names(rattachements)[[1L]] <- "cle"
  # Plomberie partagée (miroir densité/littoral) : un code canonique absent
  # d'un thème étroit est ignoré par la jointure ; `bv_id`, obligatoire par
  # zonage, signe post-jointure une commune restée sans appartenance.
  joindre_classification_communale(
    territoires, rattachements, COLONNES_APPARTENANCES,
    erreur_doublon = function(doublons) {
      stop("Crosswalk appartenances invalide : doublon communal pour ",
           paste(doublons, collapse = ", "), ".", call. = FALSE)
    },
    colonne_sans_classification = "bv_id",
    erreur_sans_classification = function(sans) {
      stop("Crosswalk appartenances invalide : commune(s) ",
           paste(sans, collapse = ", "),
           " sans appartenance géographique.", call. = FALSE)
    },
    erreur_non_commune = function(non_communes) {
      stop("Crosswalk appartenances invalide : appartenance pour un ",
           "territoire non-commune : ",
           paste(non_communes, collapse = ", "), ".", call. = FALSE)
    }
  )
}

# metadata_appartenances -----------------------------------------------------------
# La provenance des quatre zonages pour le sidecar partagé : identité et
# empreinte de chaque fichier épinglé, millésime daté, règle hors. Les
# libellés de catégorie restent côté application (présentation) ; la
# sémantique des catégories BV n'est pas documentée dans le fichier source —
# elle n'est donc pas affirmée ici.
metadata_appartenances <- function() {
  zonages <- lapply(ZONAGES_APPARTENANCE, function(d) {
    list(id = d$id, libelle = d$libelle,
         url = d$url, sha256 = d$sha256, vintage = d$vintage,
         dateReference = d$date_reference,
         datePublication = d$date_publication, licence = "Licence Ouverte 2.0 (lov2)")
  })
  list(
    dataset = "Appartenances géographiques communales INSEE au 01/01/2025",
    publisher = "INSEE",
    licence = "Licence Ouverte 2.0 (lov2)",
    definition = paste(
      "Composition communale des rezonages INSEE au 01/01/2025 :",
      "aire d'attraction des villes 2020, unité urbaine 2020,",
      "bassin de vie 2022, zone d'emploi 2020."),
    coverage = paste(
      "Chaque zonage est lu dans sa base INSEE de composition communale ;",
      "la publication est restreinte à l'univers communal canonique",
      "par le crosswalk du seam producteur, jamais par un filtre local."),
    caveat = paste(
      "Hors attraction des villes : catégorie 30, code NULL ;",
      "hors unité urbaine : statut H, code NULL (le fichier code",
      "<DEP>000). Bassin de vie et zone d'emploi n'ont pas d'état hors :",
      "leur code est obligatoire sur chaque commune. Les codes BV sont",
      "des codes de communes-pôles, Corse comprise. Les libellés des",
      "catégories sont de la présentation côté application."),
    zonages = zonages,
    vintages = lapply(zonages, function(z) {
      list(id = z$id, label = z$libelle, version = z$vintage,
           licence = z$licence, dateReference = z$dateReference,
           datePublication = z$datePublication)
    })
  )
}
