# geometrie --------------------------------------------------------------------
# L'étape de géométrie du pipeline (issue #60, ADR-0008 ; géométrie Lambert-93
# des figures, issue #1664, ADR-0061 décision 3) : publier, sous le home
# public du payload (public/data/ à la racine du dépôt), là où l'app les lit
# (/data/, app/src/geo/chargerMasques.ts pour les masques) :
#   - les trois masques WGS84 de la carte autonome — communes.geojson,
#     epcis.geojson, departements.geojson (ADR-0008, inchangés de sens) ;
#   - les fichiers Lambert-93 (EPSG:2154, mètres) des Cartes (figure) :
#     communes-2154.geojson (polygones des communes bretonnes),
#     ancres-2154.geojson (un point d'ancrage par territoire publié),
#     contours-<type>-2154.geojson (UN fichier par type de contour de la
#     Référence territoriale vivante — epci, departement, region, bv… :
#     la liste des types suit la référence, jamais une liste en dur ;
#     contours dissous des polygones communaux),
#     silhouette-voisine-2154.geojson (départements voisins hors Bretagne,
#     contexte non divisé de la Carte (figure), hors référence).
# Contrat de chaque feature : {territoire, nom, type} — le même que les
# masques ADR-0008. Les fichiers *-2154.geojson sont en EPSG:2154 : un
# lecteur ne doit JAMAIS les traiter comme du WGS84. Leurs coordonnées sont
# arrondies au dixième de mètre (GEOMETRIE_LAMBERT93_DIGITS) — précision de
# figure, très en deçà du pixel d'une Figure.
#
# Une seule lecture IGN par couche sert les deux sorties : la requête WFS
# demande EPSG:2154 natif (srsName=EPSG:2154, vérifié par le prototype
# 2026-12-29 — coordonnées métriques, ≤ 5,3 mm d'écart avec une projection
# locale) ; les masques WGS84 sont la reprojection (st_transform) de cette
# même géométrie lue — jamais une seconde lecture, jamais une seconde
# recette. publier_geometrie, retirée avec la publication v1 (#1354), est
# restaurée ici HORS graphe (#1664) : le graphe ne produit que des faits ;
# la publication live des fichiers est une commande du propriétaire
# (`publier_geometrie(reference = reference_territoires_canonique_du_cache(...))`
# depuis pipeline/), qui écrit aussi les digests geometrie_* du run.
#
# Source : Admin Express CARTO-PE (« petite échelle ») sur le WFS de
# data.geopf.fr — le produit IGN conçu pour l'affichage cartographique :
# pré-simplifié, topologiquement cohérent entre niveaux (les frontières
# partagées communales/EPCI/départementales coïncident — le bug des anciens
# fichiers démo, simplifiés à la main par niveau indépendamment, voir issue
# #69). Licence Ouverte (Licence Ouverte 2.0) — pas de friction ODbL, cohérent
# avec l'identité open-data du produit (ADR-0008).
#
# Le seam du fetch : `fetch` est injectable (les tests fournissent un faux —
# le réseau n'entre jamais dans la boucle de test, convention du pipeline) ;
# le vrai fetch (telecharger_geometrie_wfs) n'est pas testé, il est vérifié
# une fois à la main. La publication est un upsert : relancer écrase, ne
# duplique jamais (sémantique d'ADR-0004).

# NIVEAUX_GEOMETRIE ------------------------------------------------------------
# Le contrat des niveaux : le nom de la couche WFS CARTO-PE par fichier cible
# (les noms de fichiers de l'ADR-0008, la clé est le nom du fichier sans
# extension). Testé stable — c'est l'interface avec le WFS d'IGN.
NIVEAUX_GEOMETRIE <- c(
  communes = "ADMINEXPRESS-COG-CARTO-PE.LATEST:commune",
  epcis = "ADMINEXPRESS-COG-CARTO-PE.LATEST:epci",
  departements = "ADMINEXPRESS-COG-CARTO-PE.LATEST:departement"
)

# WFS_GEOMETRIE_BBOX -----------------------------------------------------------
# La boîte englobante de la Bretagne (départements 22·29·35·56) en WGS84 —
# le filtre bbox de la requête GetFeature. Large : elle déborde un peu sur les
# régions voisines (44, 50, 61…), le filtre départemental précis se fait côté
# pipeline (filtrer_geometrie) — la bbox ne sert qu'à éviter de télécharger la
# France entière.
#
# Ordre des axes (#1100) : data.geopf.fr interprète le bbox WFS 2.0.0 dans
# l'ordre des axes du CRS — pour `EPSG:4326`, lon,min / lat,min / lon,max /
# lat,max (minX/minY/maxX/maxY). L'ancienne valeur `47.0,-5.5,49.0,-0.5` était
# en lat,lon : GeoPF la lisait comme une boîte vide au large de l'Irlande et
# renvoyait une FeatureCollection VALIDE mais SANS feature — publier_geometrie
# écrivait alors des GeoJSON de 147 octets (cartes blanches) sans erreur.
#
# Vérifié en direct le 2026-11-21 sur la requête de production (count=3000) :
#   - `47.0,-5.5,49.0,-0.5,EPSG:4326` (lat,lon) : 0 feature ; pour `commune`,
#     une réponse `text/plain` de métriques à la place du GeoJSON ;
#   - `-5.5,47.0,-0.5,49.0,EPSG:4326` (lon,lat) : communes 1969 → 1202 après
#     le filtre Bretagne, epcis 107 → 61, departements 12 → 4.
# 1202 correspond exactement à l'univers canonique de référence.
#
# Le CRS s'écrit `EPSG:4326`, PAS `urn:ogc:def:crs:EPSG::4326` : GeoPF rejette
# la forme URN dans le filtre bbox (HTTP 400, `NoSuchAuthorityCodeException:
# Authority "URN" is unknown`) alors que `EPSG:4326` répond HTTP 200. C'est la
# FORME du CRS qui est en cause ici, pas l'ordre des axes corrigé ci-dessus.
WFS_GEOMETRIE_BBOX <- "-5.5,47.0,-0.5,49.0,EPSG:4326"

# WFS_GEOMETRIE_BASE -----------------------------------------------------------
# L'endpoint WFS de data.geopf.fr (IGN) — l'accès aux données Admin Express
# sans clé (vérifié en direct le 2026-08-04).
WFS_GEOMETRIE_BASE <- "https://data.geopf.fr/wfs/ows"

# WFS_GEOMETRIE_SRS_LAMBERT93 --------------------------------------------------
# Le CRS demandé au WFS pour la lecture unique de publier_geometrie (#1664) :
# EPSG:2154 natif (srsName=EPSG:2154). Le WFS répond en coordonnées métriques
# Lambert-93 (prototype 2026-12-29 : ≤ 5,3 mm d'écart avec une projection
# locale de la même géométrie) — les fichiers de figure sont écrits tels
# quels (arrondis au dixième de mètre) et les masques WGS84 de la carte
# autonome sont reprojetés depuis cette lecture (st_transform), une seule
# lecture IGN pour les deux sorties.
WFS_GEOMETRIE_SRS_LAMBERT93 <- "EPSG:2154"

# GEOMETRIE_LAMBERT93_CRS / GEOMETRIE_LAMBERT93_DIGITS -------------------------
# Le code EPSG:2154 des fichiers de figure et leur précision d'écriture :
# coordonnées arrondies au dixième de mètre (1 décimale) — une Figure fait
# quelques centaines de pixels pour ~300 km de Bretagne (~1 km/px) : le
# dixième de mètre est quatre ordres de grandeur plus fin que le rendu, et
# il borne la taille des fichiers (mesurée au run réel, #1664).
GEOMETRIE_LAMBERT93_CRS <- 2154L
GEOMETRIE_LAMBERT93_DIGITS <- 1L

# url_geopf_wfs ---------------------------------------------------------------
# Le constructeur partagé d'une GetFeature sur le WFS GeoPF (le fond de carte) :
# un seul bbox (`WFS_GEOMETRIE_BBOX`), un seul commentaire d'ordre d'axes.
# Le référentiel des limites communales (sources_mobilite.R) porte le LITTÉRAL
# de son URL plutôt qu'un appel de ce constructeur au chargement (règle d'ordre
# de chargement, revue #1439) — l'égalité avec la dérivation d'ici est épinglée
# par test-communes-limites.R (#1100), jamais une dérive silencieuse.
# `type_names` est la couche demandée, propre à chaque site.
url_geopf_wfs <- function(type_names, base = WFS_GEOMETRIE_BASE,
                          bbox = WFS_GEOMETRIE_BBOX, srs_name = NULL) {
  # `srs_name = NULL` (défaut) : URL inchangée — le littéral communes_limites
  # (sources_mobilite.R) reste égal à url_geopf_wfs(commune COG) sans srsName
  # (épinglé par test-communes-limites.R). La lecture géométrie passe
  # explicitement "EPSG:2154" (#1664).
  suffixe_srs <- if (is.null(srs_name)) {
    ""
  } else {
    paste0("&srsName=", utils::URLencode(srs_name, reserved = TRUE))
  }
  paste0(
    base,
    "?service=WFS&version=2.0.0&request=GetFeature",
    "&typeNames=", utils::URLencode(type_names, reserved = TRUE),
    "&count=3000&outputFormat=application/json",
    "&bbox=", bbox,
    suffixe_srs
  )
}

# url_geometrie_wfs ------------------------------------------------------------
# La construction de la requête GetFeature, isolée du réseau : le contrat de
# l'URL (service/version/typeNames/count/outputFormat/bbox) est testable sans
# parler à GeoPF. Le filtre bbox porte le CRS accepté (voir WFS_GEOMETRIE_BBOX).
url_geometrie_wfs <- function(niveau, base = WFS_GEOMETRIE_BASE,
                              bbox = WFS_GEOMETRIE_BBOX, srs_name = NULL) {
  url_geopf_wfs(NIVEAUX_GEOMETRIE[[niveau]], base = base, bbox = bbox,
                srs_name = srs_name)
}

# telecharger_geometrie_wfs ----------------------------------------------------
# Le VRAI fetch : une requête GetFeature par niveau (bbox Bretagne, GeoJSON).
# Non testé dans la boucle (convention pipeline — comme telecharger_fichier) :
# les tests vérifient l'URL via url_geometrie_wfs et injectent un faux fetch.
# Issue #1119 (revue) : on conserve le CORPS BRUT (`resp_body_raw()`) — c'est lui
# qu'on hache, sans parse ni re-sérialisation. Le parse pour le filtrage se fait
# à part dans publier_geometrie. L'échec réseau remonte bruyamment — la
# publication ne part jamais à moitié.
telecharger_geometrie_wfs <- function(niveau, base = WFS_GEOMETRIE_BASE,
                                      bbox = WFS_GEOMETRIE_BBOX,
                                      srs_name = WFS_GEOMETRIE_SRS_LAMBERT93) {
  url <- url_geometrie_wfs(niveau, base = base, bbox = bbox,
                           srs_name = srs_name)
  reponse <- httr2::request(url) |>
    httr2::req_user_agent("lusk-pipeline (https://github.com/CalumRob/lusk)") |>
    httr2::req_perform()
  httr2::resp_body_raw(reponse)
}

# filtrer_geometrie ------------------------------------------------------------
# La garde Bretagne par niveau. La règle par niveau (le champ qui porte le
# rattachement départemental diffère) :
#   - communes      : code_insee_du_departement ∈ {22,29,35,56}
#   - epcis         : codes_insee_des_departements_membres contient AU MOINS un
#                     département breton (un EPCI transfrontalier 44/56 est
#                     breton — il a des communes bretonnes ; un EPCI 44 pur
#                     tombe)
#   - departements  : code_insee ∈ {22,29,35,56}
# Un niveau inconnu est une erreur forte — un niveau mal déclaré doit être
# visible, pas silencieux.
filtrer_geometrie <- function(collection, niveau) {
  if (!niveau %in% names(NIVEAUX_GEOMETRIE)) {
    stop("niveau de géométrie inconnu : ", niveau, call. = FALSE)
  }
  garde <- switch(
    niveau,
    communes = function(p) as.character(p$code_insee_du_departement) %in% DEPT_BRETAGNE,
    epcis = function(p) {
      deps <- strsplit(p$codes_insee_des_departements_membres, "/")[[1]]
      any(deps %in% DEPT_BRETAGNE)
    },
    departements = function(p) as.character(p$code_insee) %in% DEPT_BRETAGNE
  )
  collection$features <- collection$features[
    vapply(collection$features, function(f) garde(f$properties), logical(1))
  ]
  collection
}

# passage COG — la table de passage millésime-à-millésime -----------------------
# Le composant partagé « passage COG » (issue #222, ticket #227) : projeter des
# codes communaux d'un millésime COG vers un autre — la discipline que l'issue
# supposait existante mais qui n'existait pas (le pipeline n'avait que des
# gardes de FORMAT COG, jamais de table millésime-à-millésime). Usage : le jeu
# Geovelo « Aménagements cyclables » joint ses segments sur des codes COG 2022,
# le squelette de l'app est au COG 2025 — la table de passage projette l'un
# vers l'autre.
# Source (fragment `cog_passage` du manifeste) : INSEE « Table de passage
# annuelle 2025 » — la feuille COM : UNE ligne par commune de la géographie
# 2025, avec CODGEO_<année> = le code que la commune portait dans chaque
# millésime depuis 2003. Une commune issue d'une fusion y figure en PLUSIEURS
# lignes (une par ancienne commune) ; une commune inchangée en une seule ligne
# (l'identité). Vérifié sur le fichier réel (2026-08-08) : 36 760 lignes × 47
# colonnes ; les fusions bretonnes 2022→2025 sont Le Cambout (22027) +
# Coëtlogon (22043) → Plumieux (22241), Pléven (22200) → Val-d'Arguenon
# (22237), Saint-Launeuc (22309) → Merdrignac (22147), Fleurigné (35112) → La
# Chapelle-Fleurigné (35062) ; 1 270 communes bretonnes 2025, aucune créée
# après 2022 ; aucun code 2022 breton ne mappe vers PLUSIEURS codes 2025 (0
# scission postérieure — les scissions du fichier sont toutes antérieures à
# 2022, ex. Hédé 35130 en 2008).

# lire_table_passage ------------------------------------------------------------
# Le lecteur de la table de passage annuelle INSEE : la feuille COM du zip
# (les 4 premières lignes sont titre + métadonnées, la 5e l'en-tête réel —
# NIVGEO, CODGEO_2003, LIBGEO_2003, …, CODGEO_2025, LIBGEO_2025). Non testé
# dans la boucle (la convention du pipeline — comme lire_epci) ; la forme
# réelle est vérifiée par construire_passage_cog sur les fixtures.
lire_table_passage <- function(chemin) {
  readxl::read_excel(chemin, sheet = "COM", col_types = "text", skip = 5)
}

# construire_passage_cog ---------------------------------------------------------
# La table WIDE (CODGEO_2022 → CODGEO_2025) vers la table LONG de passage :
# {code_2022, code_2025}, une ligne par code 2022, les lignes identité
# (Plumieux → Plumieux) dédupliquées, triée par code_2022 — déterministe.
# Gardes : les deux colonnes requises (une colonne manquante nomme le champ
# fautif), et un code 2022 qui mappe vers PLUSIEURS codes 2025 (une scission —
# le code se diviserait en deux communes) est une corruption : jamais un choix
# silencieux.
construire_passage_cog <- function(table_wide) {
  requises <- c("CODGEO_2022", "CODGEO_2025")
  manquantes <- setdiff(requises, names(table_wide))
  if (length(manquantes) > 0) {
    stop("Table de passage COG corrompue — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  table_wide %>%
    dplyr::transmute(code_2022 = CODGEO_2022, code_2025 = CODGEO_2025) %>%
    dplyr::distinct() %>%
    dplyr::group_by(code_2022) %>%
    dplyr::filter(dplyr::n() > 1) %>%
    dplyr::ungroup() %>%
    {
      multi <- .
      if (nrow(multi) > 0) {
        stop("Table de passage COG corrompue — le code 2022 '",
             multi$code_2022[1], "' mappe vers plusieurs codes 2025 (une ",
             "scission) — jamais un choix silencieux.", call. = FALSE)
      }
      NULL
    }
  table_wide %>%
    dplyr::transmute(code_2022 = CODGEO_2022, code_2025 = CODGEO_2025) %>%
    dplyr::distinct() %>%
    dplyr::arrange(code_2022)
}

# passage_cog -------------------------------------------------------------------
# Applique la table de passage à un vecteur de codes : chaque code 2022 est
# remplacé par son code 2025 ; un code présent dans la table des 2025 (l'identité
# — la commune inchangée) passe tel quel ; un code NON mappé (absent des deux
# côtés de la table) s'arrête bruyamment en nommant le code fautif — jamais une
# NA silencieuse (un segment Geovelo dont la commune a disparu des deux
# millésimes est une corruption de la donnée, pas un drop). Déterministe : le
# vecteur d'entrée est conservé dans l'ordre.
passage_cog <- function(codes, mappe) {
  codes <- as.character(codes)
  if (length(codes) == 0) return(character(0))
  ref <- stats::setNames(mappe$code_2025, mappe$code_2022)
  manquants <- setdiff(codes, names(ref))
  if (length(manquants) > 0) {
    stop("Passage COG — code(s) non mappé(s) vers le COG 2025 : ",
         paste(manquants, collapse = ", "), ".", call. = FALSE)
  }
  unname(ref[codes])
}

# passage_cog_lenient ----------------------------------------------------------
# La variante LÉNIENTE de passage_cog : les codes présents dans la table de
# passage sont mappés vers le COG 2025 ; les codes ABSENTS traversent tels
# quels (jamais une erreur). Réservée au côté NON-breton d'un segment de
# frontière (ex. 44006 — un segment 22/44, vérifié : 1 ligne sur le fichier
# réel) : ce côté n'est jamais une clé de territoire, il ne sert qu'à la règle
# d'attribution par le côté porteur (ADR-0016). Le côté breton, lui, reste
# STRICT (passage_cog) — un code breton non mappé est une corruption, jamais
# une NA silencieuse. Déterministe : l'ordre du vecteur d'entrée est conservé.
passage_cog_lenient <- function(codes, mappe) {
  codes <- as.character(codes)
  if (length(codes) == 0) return(character(0))
  ref <- stats::setNames(mappe$code_2025, mappe$code_2022)
  a_mapper <- codes %in% names(ref)
  codes[a_mapper] <- unname(ref[codes[a_mapper]])
  codes
}

# construire_mappe_cog_bretagne ------------------------------------------------
# La table de passage COG 2022 → 2025 BRETONNE depuis le classeur EXTRAIT de la
# cible `fichier_cog_passage_extrait` (le fragment cog_passage du manifeste —
# issue #222, ticket #227 ; #1450 PR2 : aucun dézipage ici, le chemin extrait
# parvient en argument — défaut aucun : l'appelant du graphe la câble, les
# appelants hors graphe passent le chemin extrait du cache) : la feuille COM
# est lue, filtrée à la Bretagne (1 270 communes 2025 — vérifié sur le fichier
# réel), et la table de passage est construite. C'est l'ORCHESTRATION de la
# source COG pour le mode `b` de `reseaux` : normaliser_amenagements_cyclables
# la consomme (strict côté breton, lénient côté non-breton — ADR-0016).
# Retour : la table {code_2022, code_2025}, triée.
construire_mappe_cog_bretagne <- function(chemin_extrait) {
  brut <- lire_table_passage(chemin_extrait)
  bretagne <- brut[grepl("^(22|29|35|56)", brut$CODGEO_2025), ]
  construire_passage_cog(bretagne)
}

# TYPE_PAR_NIVEAU --------------------------------------------------------------
# L'étiquette de type du contrat de l'app par niveau — le singulier : la table
# `territoires` du payload porte `type` = "commune" / "epci" / "departement"
# (le nom du fichier est au pluriel : communes.geojson, epcis.geojson,
# departements.geojson — ADR-0008). La carte joint les deux sur `territoire`.
TYPE_PAR_NIVEAU <- c(
  communes = "commune",
  epcis = "epci",
  departements = "departement"
)

# mapper_vers_contrat ----------------------------------------------------------
# La traduction au contrat de l'app (ADR-0008, app/src/geo/types.ts) : chaque
# feature ne porte QUE les trois propriétés du contrat — `territoire` (le code
# jointable au payload : INSEE pour commune/département, SIREN pour l'EPCI),
# `nom` (le vrai nom Admin Express) et `type` (commune/epci/departement). La
# géométrie traverse intacte. Tout le reste des propriétés WFS (population,
# superficie, statut…) tombe — le payload de la carte ne transporte que le
# contrat, rien de plus.
mapper_vers_contrat <- function(collection, niveau) {
  if (!niveau %in% names(NIVEAUX_GEOMETRIE)) {
    stop("niveau de géométrie inconnu : ", niveau, call. = FALSE)
  }
  code_territoire <- switch(
    niveau,
    communes = function(p) p$code_insee,
    epcis = function(p) p$code_siren,
    departements = function(p) p$code_insee
  )
  collection$features <- lapply(collection$features, function(f) {
    p <- f$properties
    f$properties <- list(
      territoire = code_territoire(p),
      nom = p$nom_officiel,
      type = TYPE_PAR_NIVEAU[[niveau]]
    )
    f
  })
  collection
}

# verifier_couverture_bretagne ------------------------------------------------
# Le contrat de plausibilité PARTAGÉ des collections de communes bretonnes
# (#1100) : non vides, et — quand la source porte un contrat de couverture —
# couvrant les 4 départements de DEPT_BRETAGNE. Le fond de carte
# (verifier_collection_geometrie) et le référentiel des limites communales
# (lire_communes_limites) appellent la MÊME règle — pas deux copies.
# `departements_attendus = NULL` désactive la couverture pour la source dont
# le seam de lecture sert aussi des fixtures ciblés sur un seul département
# (test-territoire-ocsge.R) : la NON-VACUITÉ reste exigée dans tous les cas.
# Les erreurs nomment la source, l'URL du WFS et les comptes (reçus / retenus).
verifier_couverture_bretagne <- function(departements, source, url, brut_n,
                                         departements_attendus = DEPT_BRETAGNE) {
  deps <- unique(as.character(departements))
  n_filtre <- length(departements)
  if (n_filtre == 0L) {
    stop(
      "Collection de géométrie VIDE pour '", source,
      "' : 0 commune retenue après filtrage sur ", brut_n,
      " reçue(s) du WFS — URL : ", url, ". Collection rejetée.",
      call. = FALSE
    )
  }
  manquants <- if (is.null(departements_attendus)) {
    character(0)
  } else {
    setdiff(departements_attendus, deps)
  }
  if (length(manquants) > 0L) {
    stop(
      "Collection de géométrie IMPLAUSIBLE pour '", source,
      "' : département(s) breton(s) absent(s) ", paste(manquants, collapse = ", "),
      " (présents : ", paste(sort(intersect(departements_attendus, deps)), collapse = ", "),
      ") — ", n_filtre, " commune(s) retenue(s) sur ", brut_n,
      " reçue(s) du WFS — URL : ", url, ". Collection rejetée.",
      call. = FALSE
    )
  }
  invisible(TRUE)
}

# verifier_collection_geometrie ---------------------------------------------
# Garde de plausibilité post-filtre (#1100). Le bbox lat,lon renvoyait une
# FeatureCollection PARFAITEMENT VALIDE mais SANS feature : publier_geometrie
# écrivait alors des GeoJSON de 147 octets — des cartes blanches — sans lever
# la moindre erreur. Une validation purement structurelle ne suffit pas.
#
# La règle vient du CONTRAT DE SOURCE, pas d'un seuil inventé :
#   - chaque niveau du référentiel canonique est NON VIDE (l'univers breton
#     porte 1202 communes, 61 EPCI et 4 départements — jamais zéro) ;
#   - les communes couvrent les 4 départements de DEPT_BRETAGNE (22·29·35·56),
#     la définition même de la Bretagne (CONTEXT.md, filter.R) — règle portée
#     par verifier_couverture_bretagne, partagée avec communes_limites.
# On écarte donc un nombre magique du type « ≥ 1000 communes » : les comptes
# dérivent avec les millésimes COG, alors que la couverture départementale et
# la non-vacuité sont des faits stables du référentiel. Les départements
# attendus sont injectables (`departements_attendus`) pour éprouver la garde.
# L'erreur nomme TOUJOURS le niveau, l'URL et les comptes (reçus / retenus).
verifier_collection_geometrie <- function(collection, niveau, url,
                                          brut_n,
                                          departements_attendus = DEPT_BRETAGNE) {
  if (!is.list(collection) || !is.list(collection$features)) {
    stop(
      "Collection de géométrie invalide pour le niveau '", niveau,
      "' (FeatureCollection/features attendues) — URL : ", url,
      ". Aucun masque écrit.", call. = FALSE
    )
  }
  n_filtre <- length(collection$features)
  if (n_filtre == 0L) {
    stop(
      "Collection de géométrie VIDE pour le niveau '", niveau,
      "' : 0 feature retenue après filtrage sur ", brut_n,
      " reçue(s) du WFS — URL : ", url, ". Aucun masque écrit.",
      call. = FALSE
    )
  }
  if (identical(niveau, "communes")) {
    verifier_couverture_bretagne(
      vapply(
        collection$features,
        function(f) f$properties$code_insee_du_departement,
        character(1)
      ),
      source = niveau, url = url, brut_n = brut_n,
      departements_attendus = departements_attendus
    )
  }
  invisible(TRUE)
}

# --- Géométrie Lambert-93 des figures (#1664, ADR-0061 décision 3) ------------
# Les fonctions ci-dessous opèrent sur des objets `sf` en EPSG:2154 (la
# lecture WFS unique demande srsName=EPSG:2154). La dissolution et la
# couverture sont les deux comportements nouveaux testés sur fixture
# (test-geometrie.R) ; le reste est de la plomberie d'écriture du contrat.

# arrondir_coords_sfg ----------------------------------------------------------
# L'arrondi récursif des coordonnées d'un sfg : matrice (anneau), vecteur
# (point) ou liste (multi-) — la classe du contenant est restaurée à chaque
# niveau (lapply la perdrait). Aucune simplification : seuls les chiffres
# après la décimale tombent (GEOMETRIE_LAMBERT93_DIGITS = dixième de mètre).
arrondir_coords_sfg <- function(x, digits) {
  if (is.matrix(x) || is.numeric(x)) {
    return(round(x, digits))
  }
  if (is.list(x)) {
    return(structure(lapply(x, arrondir_coords_sfg, digits), class = class(x)))
  }
  x
}

# arrondir_geometrie_figure ----------------------------------------------------
# Arrondit les coordonnées d'un sf à `digits` décimales (défaut : la précision
# de figure des fichiers *-2154.geojson). Propriétés et CRS inchangés.
arrondir_geometrie_figure <- function(x, digits = GEOMETRIE_LAMBERT93_DIGITS) {
  geometrie_arrondie <- sf::st_sfc(
    lapply(sf::st_geometry(x), arrondir_coords_sfg, digits),
    crs = sf::st_crs(x))
  y <- x
  sf::st_geometry(y) <- geometrie_arrondie
  y
}

# geometrie_vers_sfg -----------------------------------------------------------
# Une géométrie GeoJSON (liste jsonlite du WFS) vers un sfg : Polygon et
# MultiPolygon seulement — les couches CARTO-PE de publier_geometrie ne
# portent rien d'autre ; tout autre type est refusé bruyamment, jamais
# converti approximativement.
geometrie_vers_sfg <- function(geometrie) {
  anneau <- function(ring) matrix(unlist(ring), ncol = 2, byrow = TRUE)
  switch(
    geometrie$type,
    Polygon = sf::st_polygon(lapply(geometrie$coordinates, anneau)),
    MultiPolygon = sf::st_multipolygon(lapply(
      geometrie$coordinates,
      function(polygone) lapply(polygone, anneau))),
    stop("Géométrie WFS non prise en charge : ", geometrie$type,
         " (Polygon/MultiPolygon attendus).", call. = FALSE)
  )
}

# collection_vers_sf -----------------------------------------------------------
# Une FeatureCollection WFS (liste jsonlite du fetch) vers un sf : les
# propriétés deviennent des colonnes caractères (absentes → NA), les
# géométries des sfg du CRS demandé (EPSG:2154 par construction de la
# lecture — l'appelant a demandé srsName=EPSG:2154, les coordonnées lues
# sont donc des mètres Lambert-93, le CRS est posé, jamais deviné).
collection_vers_sf <- function(collection, crs = GEOMETRIE_LAMBERT93_CRS) {
  features <- collection$features
  if (is.null(features) || length(features) == 0L) {
    stop("FeatureCollection WFS vide : aucun sf à construire.", call. = FALSE)
  }
  noms <- unique(unlist(lapply(features, function(f) names(f$properties))))
  colonnes <- lapply(noms, function(nom) {
    vapply(features, function(f) {
      valeur <- f$properties[[nom]]
      if (is.null(valeur) || length(valeur) == 0L) {
        NA_character_
      } else {
        as.character(valeur)[[1L]]
      }
    }, character(1))
  })
  names(colonnes) <- noms
  proprietes <- as.data.frame(colonnes, stringsAsFactors = FALSE)
  geometries <- lapply(features, function(f) geometrie_vers_sfg(f$geometry))
  sf::st_sf(proprietes, geometry = sf::st_sfc(geometries, crs = crs))
}

# types_contours_reference -----------------------------------------------------
# LA liste des types de contours d'une Carte (figure). Les TYPES viennent de
# la Référence territoriale vivante — un type de contour par TYPE publié
# autre que "commune" (les communes sont les polygones de base, pas un
# contour dissous) : ajouter un type à la référence ajoute son contour.
# La correspondance type → colonne d'appartenance est l'exception énoncée,
# pas une liste de types en dur : les types de niveau (epci, departement)
# se nomment par leurs colonnes hiérarchiques de la référence et region par
# l'absence de colonne (toute commune bretonne membre de l'unique région) —
# mêmes littéraux que REFERENCE_V2_TYPES et le validateur de
# reference_v2.R, aucun registre nouveau. Pour chaque type :
#   - un zonage-niveau (aav, uu, bv…) : la colonne du descripteur unique
#     ZONAGES_APPARTENANCE (appartenances_geographiques.R) — un zonage
#     ajouté là gagne son contour sans toucher ce fichier ;
#   - epci / departement : les colonnes hiérarchiques de la référence ;
#   - region : aucune colonne — toute commune bretonne est membre de
#     l'unique région de la référence (colonne NA, voir la dissolution).
# Un type sans règle (type nouveau publié sans colonne ni descripteur) est
# refusé bruyamment en le nommant — jamais un contour deviné. La zone
# d'emploi (ze, appartenance sans niveau dans la référence, #1399) n'a
# donc pas de fichier de contours : elle n'est pas un type publié.
types_contours_reference <- function(reference) {
  exiger_reference_territoires(reference, "types_contours_reference")
  types_reference <- unique(as.character(reference$type))
  if (anyNA(types_reference)) {
    stop("Référence territoriale invalide : type de territoire absent (NA).",
         call. = FALSE)
  }
  zonages_niveau <- Filter(function(d) !is.na(d$niveau), ZONAGES_APPARTENANCE)
  lapply(setdiff(types_reference, "commune"), function(type) {
    descripteur <- Filter(function(d) identical(d$niveau, type), zonages_niveau)
    colonne <- if (length(descripteur) > 0L) {
      descripteur[[1L]]$colonne_sortie_id
    } else {
      switch(type,
             epci = "epci",
             departement = "departement",
             region = NA_character_,
             stop("Type de contour sans règle d'appartenance : « ", type,
                  " » est publié par la référence mais aucune colonne ",
                  "d'appartenance ne dit quelles communes le dessinent — ",
                  "refusé, jamais deviné.", call. = FALSE))
    }
    if (!is.na(colonne) && !colonne %in% names(reference)) {
      stop("Type de contour « ", type, " » sans colonne d'appartenance « ",
           colonne, " » dans la référence — référence incohérente.",
           call. = FALSE)
    }
    list(type = type, colonne = colonne)
  })
}

# dissoudre_par_appartenance ---------------------------------------------------
# Dissout les polygones communaux (sf, colonne `territoire`) par leur
# appartenance à `type_cible`, lue dans la référence (colonne `colonne` des
# lignes commune ; NA = toutes les communes membres de l'unique territoire
# de ce type — la région). CE contour est fait des bords communaux eux-mêmes
# (st_union des polygones membres) : il coïncide exactement avec eux, par
# construction — aucune géométrie d'un autre niveau n'entre ici, aucune
# simplification. Une commune hors appartenance (code NA — hors AAV/UU)
# n'entre dans aucun contour de ce type. Garde-fous nommés : une géométrie
# communale absente de la référence (appartenance inconnue) et un membre
# hors des territoires publiés du type sont des refus bruyants. Retour : sf
# {territoire, nom, type} trié par code, noms lus dans la référence.
dissoudre_par_appartenance <- function(communes, reference, type_cible, colonne) {
  if (!"territoire" %in% names(communes)) {
    stop("Dissolution impossible : les géométries communales ne portent pas ",
         "la colonne « territoire ».", call. = FALSE)
  }
  if (is.na(sf::st_crs(communes))) {
    stop("Dissolution impossible : CRS absent des géométries communales ",
         "(EPSG:2154 attendu — la lecture WFS le demande).", call. = FALSE)
  }
  exiger_reference_territoires(reference, "dissoudre_par_appartenance")
  lignes_communes <- reference[as.character(reference$type) == "commune", ]
  codes_communes_ref <- as.character(lignes_communes$territoire)
  membres_ref <- if (is.na(colonne)) {
    codes_cibles <- as.character(
      reference$territoire[as.character(reference$type) == type_cible])
    if (length(codes_cibles) != 1L) {
      stop("Contour « ", type_cible, " » : ", length(codes_cibles),
           " territoire(s) publié(s) dans la référence au lieu d'un seul — ",
           "l'appartenance « toutes les communes » est ambiguë.",
           call. = FALSE)
    }
    rep(codes_cibles, nrow(lignes_communes))
  } else {
    if (!colonne %in% names(reference)) {
      stop("Contour « ", type_cible, " » : colonne d'appartenance « ",
           colonne, " » absente de la référence.", call. = FALSE)
    }
    as.character(lignes_communes[[colonne]])
  }

  codes_geometrie <- as.character(communes$territoire)
  inconnues <- setdiff(codes_geometrie, codes_communes_ref)
  if (length(inconnues) > 0L) {
    stop("Dissolution « ", type_cible, " » refusée : commune(s) géométrique(s) ",
         "absente(s) de la référence : ", paste(sort(inconnues), collapse = ", "),
         " — appartenance inconnue, jamais devinée.", call. = FALSE)
  }
  membre <- membres_ref[match(codes_geometrie, codes_communes_ref)]

  lignes_cibles <- reference[as.character(reference$type) == type_cible, ]
  codes_cibles <- as.character(lignes_cibles$territoire)
  membres_inconnus <- setdiff(unique(membre[!is.na(membre)]), codes_cibles)
  if (length(membres_inconnus) > 0L) {
    stop("Dissolution « ", type_cible, " » refusée : membre(s) hors des ",
         "territoires publiés du type : ",
         paste(sort(membres_inconnus), collapse = ", "), ".", call. = FALSE)
  }

  geometrie <- sf::st_geometry(communes)
  groupes <- sort(unique(membre[!is.na(membre)]))
  dissous <- lapply(groupes, function(groupe) {
    # st_union(sfc) rend un sfc à un élément : on en garde le sfg.
    sf::st_union(geometrie[!is.na(membre) & membre == groupe])[[1L]]
  })
  sf::st_sf(
    territoire = groupes,
    nom = as.character(lignes_cibles$nom[match(groupes, codes_cibles)]),
    type = rep(type_cible, length(groupes)),
    geometry = sf::st_sfc(dissous, crs = sf::st_crs(communes))
  )
}

# verifier_couverture_geometrie -------------------------------------------------
# Le contrôle de couverture contre la Référence territoriale vivante : tout
# territoire publié a sa géométrie — chaque commune de la référence a son
# polygone, chaque territoire d'un type de contour a son contour dissous —
# et toute géométrie publiée est dans la référence. Tout écart est NOMMÉ
# (type + codes, dans les deux sens) et refusé bruyamment : jamais un trou
# silencieux, jamais une géométrie orpheline. `contours` : liste nommée par
# type de contour, éléments sf (colonne `territoire`) ou vecteurs de codes.
verifier_couverture_geometrie <- function(reference, codes_communes, contours) {
  exiger_reference_territoires(reference, "verifier_couverture_geometrie")
  codes_de <- function(contour) {
    if (is.null(contour)) {
      character(0)
    } else if (inherits(contour, "sf")) {
      as.character(contour$territoire)
    } else {
      as.character(contour)
    }
  }
  ecarts <- character(0)
  nommer <- function(quoi, codes) {
    paste0(quoi, " : ", paste(sort(codes), collapse = ", "))
  }
  types_ref <- unique(as.character(reference$type))

  attendues_communes <- as.character(
    reference$territoire[as.character(reference$type) == "commune"])
  manquantes <- setdiff(attendues_communes, codes_communes)
  if (length(manquantes) > 0L) {
    ecarts <- c(ecarts, nommer(
      "commune(s) publiée(s) sans géométrie", manquantes))
  }
  surplus <- setdiff(codes_communes, attendues_communes)
  if (length(surplus) > 0L) {
    ecarts <- c(ecarts, nommer(
      "géométrie(s) communale(s) hors référence", surplus))
  }

  for (type in setdiff(types_ref, "commune")) {
    attendus <- as.character(
      reference$territoire[as.character(reference$type) == type])
    presents <- codes_de(contours[[type]])
    manquants <- setdiff(attendus, presents)
    if (length(manquants) > 0L) {
      ecarts <- c(ecarts, nommer(paste0("territoire(s) ", type,
                                        " publié(s) sans contour"), manquants))
    }
    hors <- setdiff(presents, attendus)
    if (length(hors) > 0L) {
      ecarts <- c(ecarts, nommer(paste0("contour(s) ", type,
                                        " hors référence"), hors))
    }
  }
  for (type in setdiff(names(contours), types_ref)) {
    ecarts <- c(ecarts, nommer(paste0("contour(s) ", type,
                                      " sans type dans la référence"),
                               codes_de(contours[[type]])))
  }
  if (length(ecarts) > 0L) {
    stop("Couverture de la géométrie Lambert-93 incomplète — ",
         paste(ecarts, collapse = " ; "), ". Aucun fichier écrit.",
         call. = FALSE)
  }
  invisible(TRUE)
}

# ancres_depuis_geometries -----------------------------------------------------
# Un point d'ancrage par territoire : st_point_on_surface de sa géométrie
# (toujours intérieur, jamais le centroïde qui peut tomber hors d'un beau
# polygone multi-part). Entrée : sf {territoire, nom, type} ; sortie : même
# contrat, géométrie ponctuelle, ordre conservé.
ancres_depuis_geometries <- function(geometries) {
  requis <- c("territoire", "nom", "type")
  manquantes <- setdiff(requis, names(geometries))
  if (length(manquantes) > 0L) {
    stop("Ancres impossibles : colonne(s) absente(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  sf::st_sf(
    territoire = as.character(geometries$territoire),
    nom = as.character(geometries$nom),
    type = as.character(geometries$type),
    geometry = sf::st_point_on_surface(sf::st_geometry(geometries))
  )
}

# silhouette_voisine -----------------------------------------------------------
# La silhouette des départements voisins : les départements de la couche WFS
# brute hors Bretagne (DEPT_BRETAGNE — la bbox de la lecture déborde sur les
# régions voisines, 44/50/53/61…). Contexte de la Carte (figure) (« Land
# beyond Bretagne shows as an undivided silhouette ») : mêmes propriétés
# que les masques ({territoire, nom, type=departement}), hors référence —
# la couverture ne les exige pas et ne les refuse pas. Une couche sans
# aucun voisin est implausible pour cette bbox : refus nommé.
silhouette_voisine <- function(departements_bruts) {
  requis <- c("code_insee", "nom_officiel")
  manquantes <- setdiff(requis, names(departements_bruts))
  if (length(manquantes) > 0L) {
    stop("Silhouette voisine impossible : colonne(s) absente(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  voisins <- departements_bruts[
    !(as.character(departements_bruts$code_insee) %in% DEPT_BRETAGNE), ]
  if (nrow(voisins) == 0L) {
    stop("Silhouette voisine vide : aucun département hors Bretagne dans ",
         "la couche départements lue (bbox Bretagne attendue).",
         call. = FALSE)
  }
  voisins <- voisins[order(as.character(voisins$code_insee)), ]
  sf::st_sf(
    territoire = as.character(voisins$code_insee),
    nom = as.character(voisins$nom_officiel),
    type = rep("departement", nrow(voisins)),
    geometry = sf::st_geometry(voisins)
  )
}

# ecrire_geojson_contrat -------------------------------------------------------
# L'écriture d'un fichier du contrat : st_write GeoJSON, propriétés limitées
# au contrat {territoire, nom, type} par construction des appelants.
ecrire_geojson_contrat <- function(x, chemin) {
  sf::st_write(x, chemin, delete_dsn = TRUE, quiet = TRUE)
  invisible(chemin)
}

# publier_geometrie ------------------------------------------------------------
# L'orchestrateur : UNE lecture IGN par couche (srsName=EPSG:2154 natif,
# fixture injectable comme avant), filtrage Bretagne + garde de plausibilité
# existants (#1100), puis DEUX sorties de la même géométrie lue :
#   - les masques WGS84 de la carte autonome (communes/epcis/departements.
#     geojson) — reprojection st_transform de la lecture 2154, contrat
#     ADR-0008 inchangé ({territoire, nom, type}, mapper_vers_contrat) ;
#   - les fichiers Lambert-93 des figures (communes-2154, ancres-2154,
#     contours-<type>-2154 par type dérivé de la référence, silhouette-
#     voisine-2154), coordonnées arrondies au dixième de mètre.
# Tout est validé AVANT la première écriture : filtres, garde #1100,
# dissolution, puis le contrôle de couverture contre la référence (chaque
# territoire publié sans géométrie est nommé — jamais un trou silencieux).
# Les digests des trois lectures WFS (geometrie_*) sont upsertés dans
# <cible>/source-digests.json comme avant #1354 (relock-sources.R les
# adopte) — l'URL enregistrée est celle réellement lue (srsName inclus).
# Publication live = commande du propriétaire (voir l'en-tête du fichier) ;
# aucun appel depuis le graphe.
publier_geometrie <- function(cible = "public/data", reference,
                              horloge = NULL,
                              fetch = telecharger_geometrie_wfs) {
  exiger_reference_territoires(reference, "publier_geometrie")
  niveaux <- names(NIVEAUX_GEOMETRIE)
  jour <- if (is.null(horloge)) Sys.Date() else as.Date(horloge)

  couches <- lapply(niveaux, function(niveau) {
    brut <- fetch(niveau)
    if (!is.raw(brut)) {
      stop("Le fetch WFS doit renvoyer le corps BRUT (raw) de la réponse — ",
           niveau, ".", call. = FALSE)
    }
    empreinte <- empreinte_wfs_features(brut)
    collection <- jsonlite::fromJSON(rawToChar(brut), simplifyVector = FALSE)
    filtre <- filtrer_geometrie(collection, niveau)
    verifier_collection_geometrie(
      filtre, niveau,
      url = url_geometrie_wfs(niveau, srs_name = WFS_GEOMETRIE_SRS_LAMBERT93),
      brut_n = length(collection$features)
    )
    list(
      empreinte = empreinte,
      collection = collection,
      mappe = mapper_vers_contrat(filtre, niveau)
    )
  })
  names(couches) <- niveaux

  # La même lecture, en sf Lambert-93 (les collections mappées portent le
  # contrat {territoire, nom, type} ; la collection départements BRUTE
  # sert la silhouette — ses voisins sont écartés du masque breton).
  sf_2154 <- lapply(couches, function(couche) {
    collection_vers_sf(couche$mappe, crs = GEOMETRIE_LAMBERT93_CRS)
  })
  communes_2154 <- sf_2154[["communes"]]

  types <- types_contours_reference(reference)
  contours <- lapply(types, function(tc) {
    dissoudre_par_appartenance(communes_2154, reference, tc$type, tc$colonne)
  })
  names(contours) <- vapply(types, `[[`, "", "type")
  verifier_couverture_geometrie(reference, communes_2154$territoire, contours)
  silhouette <- silhouette_voisine(
    collection_vers_sf(couches[["departements"]]$collection,
                       crs = GEOMETRIE_LAMBERT93_CRS))

  # Précision de figure : tout ce qui part en Lambert-93 est arrondi au
  # dixième de mètre, les ancres sont posées sur les géométries arrondies
  # puis arrondies à leur tour ; les masques WGS84 sont reprojetés puis
  # arrondis au millionième de degré (~0,1 m) — même ordre de précision.
  communes_2154 <- arrondir_geometrie_figure(communes_2154)
  contours <- lapply(contours, arrondir_geometrie_figure)
  silhouette <- arrondir_geometrie_figure(silhouette)
  ancres <- do.call(rbind, lapply(
    c(list(communes_2154), contours), ancres_depuis_geometries))
  ancres <- arrondir_geometrie_figure(ancres)
  masques_wgs84 <- lapply(sf_2154, function(x) {
    arrondir_geometrie_figure(sf::st_transform(x, 4326), digits = 6)
  })

  if (!dir.exists(cible)) dir.create(cible, recursive = TRUE)
  for (niveau in niveaux) {
    ecrire_geojson_contrat(
      masques_wgs84[[niveau]], file.path(cible, paste0(niveau, ".geojson")))
  }
  ecrire_geojson_contrat(
    communes_2154, file.path(cible, "communes-2154.geojson"))
  ecrire_geojson_contrat(
    ancres, file.path(cible, "ancres-2154.geojson"))
  for (type in names(contours)) {
    ecrire_geojson_contrat(
      contours[[type]],
      file.path(cible, paste0("contours-", type, "-2154.geojson")))
  }
  ecrire_geojson_contrat(
    silhouette, file.path(cible, "silhouette-voisine-2154.geojson"))

  digests_lectures <- lapply(niveaux, function(niveau) {
    empreinte <- couches[[niveau]]$empreinte
    id <- paste0("geometrie_", niveau)
    # Même dérivation que resoudre_source (source_lock.R) : la base vient du
    # registre — base_vintage(id) la résout depuis LECTURES_RESEAU pour les
    # geometrie_* — jamais d'un littéral local ; deriver_vintage applique la
    # règle telechargement (vintage au format du jour, date_reference = jour
    # quand la référence déclarée est le jour d'acquisition, comme les
    # entrées geometrie_* historiques du lock).
    vintage <- deriver_vintage(
      NULL, jour, vintage_basis = base_vintage(id),
      reference_declaree = as.character(jour), id = id)
    list(
      source_id = id,
      url = url_geometrie_wfs(niveau, srs_name = WFS_GEOMETRIE_SRS_LAMBERT93),
      sha256 = empreinte$sha256,
      bytes = empreinte$bytes,
      hachage = empreinte$hachage,
      acquired_at = as.character(jour),
      vintage_basis = vintage$vintage_basis,
      vintage = vintage$vintage,
      date_reference = vintage$date_reference
    )
  })
  names(digests_lectures) <- paste0("geometrie_", niveaux)
  chemin_digests <- file.path(cible, NOM_DIGESTS)
  digests <- ecrire_digests_source(
    c(lire_digests_source(chemin_digests), digests_lectures), chemin_digests)
  verifier_digests_couvrent_ids(paste0("geometrie_", niveaux), digests)

  invisible(list.files(cible))
}
