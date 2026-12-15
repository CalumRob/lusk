# ocsge ---------------------------------------------------------------------------
# Le module source OCS-GE (issue #1424 S7 P5 — ex-theme_milieux.R scindé par
# contenu) : l'ingestion des états d'artificialisation OCS-GE (le lecteur,
# la normalisation, l'agrégation pondérée par la surface contre les limites
# communales, le patch correctif M2), le SEAM d'extraction des livraisons
# (.7z Géoplateforme — l'étape manuelle documentée, partagée avec la
# mobilité : extraire_gpkg_ocsge / decouper_id_ocsge, une seule
# implémentation ; depuis #1450 PR2, appelée par les cibles d'extraction du
# graphe `fichier_<id>_extrait`, jamais par les bruts), et le brut
# `brut_artificialisation` (la table des communes de
# la base EPCI portant leurs états par commune quand les archives sont au
# cache). Les fragments de sources vivent dans sources_ocsge.R ; l'agrégat
# qui somme ces états avec la population du bracket vit dans
# agregats_artificialisation.R ; la garde « toute commune a un état > 0 »
# aussi. Sur la règle des TROIS HORLOGES (ADR-0014/0017 : la population, les
# états OCS-GE, la série annuelle — nommées séparément, jamais confondues) :
# les états sont des STOCKS à chaque millésime OCS-GE (M2/M3 de la donnée),
# jamais des flux — le DIFF est sorti du produit (#243).
#
# Ce fichier ne lit ni CONSOENAF (consoenaf.R) ni la série historique du
# recensement (population_bracket.R) : les trois horloges entrent dans les
# agrégats par leurs bruts propres, jamais par une lecture cachée.

# L'ingestion OCS-GE (issue #234, amendée par #243) -----------------------------
# Les états d'artificialisation OCS-GE entrent dans le pipeline sur la MÊME
# forme que CONSOENAF — manifeste -> lecteur -> normalisation -> agrégation —
# avec TROIS fonctions pures (lecteur / normalisation / agrégation), testées
# sur un petit GPKG de fixture (jamais de réseau dans la boucle de test). La
# source : les HUIT archives millésimées « surfaces artificialisées » du
# produit OCS GE Artificialisation v2.0 de la Géoplateforme (DEUX millésimes
# par département breton, MANIFEST_OCSGE) — le référentiel ZAN de
# l'État. Depuis l'amendement #243 (ADR-0017), le DIFF est sorti : les couches
# différentielles `zan_evol_*` ne portent QUE les changements — le bug
# flux-et-état documenté dans docs/research/ocs-ge-etat-vs-flux.md — et
# l'ÉTAT est lu dans le produit millésimé, dont chaque polygone porte le
# statut d'artificialisation complet :
#   - Artif             : le statut d'artificialisation du polygone
#     (caractères « artif » / « non artif » — le résultat COMPLET de la
#     méthode officielle en trois étapes : matrice de croisement couverture
#     × usage × seuils du décret 2023-1096 × forçage des surfaces adjacentes
#     au bâti, jamais re-dérivé d'une superposition brute OCCUPATION_SOL) ;
#   - Aire               : la superficie du polygone en m² (EPSG:2154 — le CRS
#     natif du produit) ;
#   - Millesime          : l'année de l'état, DANS la donnée (la fenêtre
#     dérive de la donnée — jamais codée en dur).
# (Descriptif de contenu IGN Doc_artif.pdf + la forme réelle vérifiée à la
# première livraison 2026-08-09 — la source primaire.) La livraison
# Géoplateforme est un .7z (aucun extracteur .7z en R — ni le paquet
# `archive`, ni un binaire 7-Zip) : le seam d'extraction
# (extraire_gpkg_ocsge) est l'étape DOCUMENTÉE avant le lecteur, testée sur le
# format zip que R sait écrire.
#
# PATCH CORRECTIF M2 (22/29/56 — amendement #243) : mesuré le 2026-08-09 sur
# les trois patchs Géoplateforme « PATCHCORRECTIF » du millésime M2 (D022
# 2021, D029 2021, D056 2022 — la couche PATCH_CORR_*, les colonnes cs_corr /
# us_corr « RAS » = pas de correction) : ~20 % des polygones du patch
# inversent le statut artif (22 : 2 001/10 187 = 19,6 %, 29 : 1 674/8 797 =
# 19,0 %, 56 : 2 002/8 029 = 24,9 % ; ~16 % / 29 % / 49 % de la surface du
# patch). C'est MATÉRIEL (l'hypothèse « ~0 » de l'amendement ne tient pas) —
# la bascule « au niveau matrice sur ces polygones » (le correctif cs/us ->
# artif) est APPLIQUÉE par le présent run (appliquer_patch_correctif — la
# matrice officielle transcrite, statut_artif_matrice), en approximation
# DOCUMENTÉE (Méthodes) : l'impact au niveau communal est borné (~0,3-2 % de
# la surface artificialisée M2 des trois départements — la plupart des
# anomalies sont bien intra-classe ; le 35 n'a pas de patch). Les trois
# sources du patch sont PINNÉES dans le manifeste (jamais un téléchargement
# ad-hoc). La MESURE reproduite à l'identique par la transcription : 2001 /
# 10187 (22), 1674 / 8797 (29), 2002 / 8029 (56).

# COUCHE_OCSGE_ARTIFICIALISATION ----------------------------------------------
# Le MOTIF du nom de la couche dans le GPKG Géoplateforme du produit
# millésimé « surfaces artificialisées » — « artif_{YYYY}_{DD} » (l'année de
# l'état et le département). Confirmé à la première livraison réelle
# (2026-08-09) : la couche du GPKG d'état porte le millésime et le département
# dans son nom. Le nom dérive de LA DONNÉE : le lecteur DISCOUVRE la couche
# par ce motif parmi les couches disponibles, et échoue bruyamment en les
# listant si le motif ne correspond à rien (une dérive du produit doit être
# visible, pas silencieuse).
COUCHE_OCSGE_ARTIFICIALISATION <- "^artif_"

# IDS_OCSGE_ARTIFICIALISATION --------------------------------------------------
# Les ids des huit archives d'état OCS-GE dans le manifeste du thème — l'ordre
# de construction (le builder les lit dans cet ordre, l'ordre du manifeste :
# département puis millésime).
IDS_OCSGE_ARTIFICIALISATION <- c(
  "ocsge_artificialisation_22_2021", "ocsge_artificialisation_22_2025",
  "ocsge_artificialisation_29_2021", "ocsge_artificialisation_29_2024",
  "ocsge_artificialisation_35_2020", "ocsge_artificialisation_35_2023",
  "ocsge_artificialisation_56_2022", "ocsge_artificialisation_56_2024"
)

# COUCHE_OCSGE_PATCH_CORRECTIF -------------------------------------------------
# Le MOTIF du nom de la couche dans le GPKG Géoplateforme du patch correctif —
# « PATCH_CORR_{DXX}_{YYYY} » (le département et le millésime corrigé).
# Confirmé à la livraison réelle (2026-08-10) : la couche du GPKG patch porte
# le motif. Le nom dérive de LA DONNÉE : le lecteur DISCOUVRE la couche par ce
# motif parmi les couches disponibles, et échoue bruyamment en les listant si
# le motif ne correspond à rien.
COUCHE_OCSGE_PATCH_CORRECTIF <- "^PATCH_CORR_"

# IDS_OCSGE_PATCH_CORRECTIF ----------------------------------------------------
# Les ids des TROIS patchs correctifs M2 dans le manifeste du thème (issue
# #243, amendement ADR-0017) : les patchs du millésime INITIAL des
# départements 22/29/56 (le 35 n'a pas de patch). L'ordre de construction.
IDS_OCSGE_PATCH_CORRECTIF <- c(
  "ocsge_patch_correctif_22", "ocsge_patch_correctif_29",
  "ocsge_patch_correctif_56"
)

# lire_patch_correctif ----------------------------------------------------------
# Le LECTEUR (pur) du PATCH CORRECTIF (issue #243) : le GPKG Géoplateforme ->
# les polygones du patch, TELS QUELS (les colonnes officielles — on ne
# re-dérive rien). La couche est lue sous COUCHE_OCSGE_PATCH_CORRECTIF ; une
# couche absente échoue bruyamment en nommant les couches disponibles (une
# dérive du produit doit être visible, pas silencieuse).
lire_patch_correctif <- function(chemin,
                                 couche = COUCHE_OCSGE_PATCH_CORRECTIF) {
  if (!file.exists(chemin)) {
    stop("Le GPKG PATCH CORRECTIF est absent : ", chemin, call. = FALSE)
  }
  disponibles <- sf::st_layers(chemin)$name
  candidates <- disponibles[grepl(couche, disponibles)]
  if (length(candidates) != 1L) {
    stop("Le GPKG ", basename(chemin), " doit porter EXACTEMENT une couche du ",
         "motif « ", couche, " » (le patch correctif Géoplateforme — trouvées : ",
         length(candidates), ") — couches disponibles : ",
         paste(disponibles, collapse = ", "), ".", call. = FALSE)
  }
  sf::st_read(chemin, layer = candidates, quiet = TRUE)
}

# statut_artif_matrice -----------------------------------------------------------
# La MATRICE de croisement couverture × usage de la méthode officielle
# d'artificialisation (transcrite du Méthodo_artif.pdf / la fiche du Ministère
# — la source primaire de l'attribut `artif` des couches d'état, jamais
# re-dérivée d'une superposition brute OCCUPATION_SOL). Le statut « brut » d'un
# couple (cs, us) :
#   - une couverture de la classe « surface anthropisée » (CS1.*) est
#     artificialisée, SAUF les « zones à matériaux minéraux » (CS1.1.2.1) à
#     usage « activités d'extraction » (US1.3 — les carrières) ;
#   - une couverture de « végétation non ligneuse » (CS2.2.1 herbacées /
#     CS2.2.2 autres non ligneuses) est artificialisée sous un usage du bâti,
#     des réseaux ou des transitions (US2 résidentiel · US235 mixte · US3
#     production secondaire · US5 tertiaire · US4.* transports · US6.1/US6.2
#     transitions/abandonnées — les verts urbains attachés au bâti comptent) ;
#   - tout le reste est non artificialisé.
# C'est LA règle qui décide du statut CORRIGÉ d'un polygone du patch correctif
# (la bascule « au niveau matrice », issue #243). La transcription est validée
# contre la mesure documentée (2026-08-09) : 22 : 2001/10187 = 19,6 % de
# polygones inversés · 29 : 1674/8797 = 19,0 % · 56 : 2002/8029 = 24,9 % — les
# chiffres de l'amendement, reproduits à l'identique.
statut_artif_matrice <- function(cs, us) {
  cs <- as.character(cs)
  us <- as.character(us)
  ifelse(
    grepl("^CS1", cs) & !(cs == "CS1.1.2.1" & us == "US1.3"), "artif",
    ifelse(
      cs %in% c("CS2.2.1", "CS2.2.2") &
        (grepl("^US4", us) |
           us %in% c("US2", "US235", "US3", "US5", "US6.1", "US6.2")),
      "artif", "non artif"
    )
  )
}

# appliquer_patch_correctif ------------------------------------------------------
# L'APPLICATION du patch correctif M2 (issue #243, amendement ADR-0017 — la
# décision « appliquer où disponible, mesurer d'abord ») : le patch recense les
# anomalies du millésime initial ; la MESURE (2026-08-09) a montré que ~20 %
# des polygones du patch INVERTISSENT le statut artif (22 : 19,6 % · 29 :
# 19,0 % · 56 : 24,9 % ; ~16 % / 29 % / 49 % de la surface du patch) — la
# bascule « au niveau matrice sur ces polygones » est appliquée, en
# approximation DOCUMENTÉE (Méthodes). Pour chaque polygone du patch :
#   - le couple CORRIGÉ : cs_corr/us_corr (« RAS » = la valeur d'origine du
#     polygone parent — une correction partielle laisse l'autre composante
#     intacte) ;
#   - le statut CORRIGÉ : la matrice officielle (statut_artif_matrice) ;
#   - l'INVERSION : le statut corrigé diffère du statut de l'archive (le statut
#     du polygone PARENT de la couche d'état, référencé par id_ocs = id) ;
#   - la correction au niveau matrice : sur la surface du polygone du patch,
#     la valeur artificialisée corrigée (sa surface géométrique si le statut
#     corrigé est « artif », 0 sinon) REMPLACE la part de la mesure officielle
#     du parent (aire × surface_du_patch / surface_du_parent — la répartition
#     au prorata de la géométrie). Sans inversion, la valeur de l'archive fait
#     foi (aucun changement).
# Retourne le DELTA (m²) par polygone de la couche d'état, dans SON ordre (le
# delta total des polygones du patch référençant le même parent) — la valeur
# artificialisée du parent corrigé = sa mesure officielle + le delta. La
# géométrie EST la source de la surface des subdivisions (le patch ne porte
# pas de mesure officielle `aire` — l'approximation documentée). Un polygone
# du patch qui ne référence AUCUN polygone de l'état échoue fort (une dérive
# de couche, jamais silencieuse).
appliquer_patch_correctif <- function(etat, patch) {
  if (!inherits(etat, "sf") || !inherits(patch, "sf")) {
    stop("etat et patch doivent être des objets sf.", call. = FALSE)
  }
  if (!"id" %in% names(etat) || !"id_ocs" %in% names(patch)) {
    stop("La couche d'état doit porter `id` et le patch `id_ocs` (le lien ",
         "polygone du patch -> polygone parent de l'état).", call. = FALSE)
  }
  patch <- sf::st_make_valid(patch)
  etat <- sf::st_make_valid(etat)
  parea <- as.numeric(sf::st_area(patch))
  earea <- as.numeric(sf::st_area(etat))
  parent <- data.frame(
    id = as.character(etat$id),
    artif = as.character(etat$artif),
    aire = as.numeric(etat$aire),
    earea = earea,
    stringsAsFactors = FALSE
  )
  # le couple CORRIGÉ : « RAS » -> la valeur d'origine (une correction
  # partielle laisse l'autre composante intacte)
  cs_res <- ifelse(as.character(patch$cs_corr) == "RAS" |
                     is.na(patch$cs_corr),
                   as.character(patch$code_cs), as.character(patch$cs_corr))
  us_res <- ifelse(as.character(patch$us_corr) == "RAS" |
                     is.na(patch$us_corr),
                   as.character(patch$code_us), as.character(patch$us_corr))
  p <- data.frame(
    id = as.character(patch$id_ocs),
    corr = statut_artif_matrice(cs_res, us_res),
    parea = parea,
    stringsAsFactors = FALSE
  )
  m <- merge(p, parent, by = "id", all.x = TRUE)
  if (any(is.na(m$artif))) {
    stop("Le patch correctif référence ", sum(is.na(m$artif)),
         " polygone(s) de la couche d'état introuvable(s) (id_ocs -> id) — ",
         "la couche a dérivé.", call. = FALSE)
  }
  # la part de l'archive sur la surface du patch : la mesure officielle du
  # parent répartie au prorata de la surface géométrique du patch
  m$archive_share <- ifelse(m$artif == "artif", m$aire * m$parea / m$earea, 0)
  # la bascule au niveau matrice : sur les polygones qui INVERTISSENT le
  # statut, la valeur corrigée remplace la part de l'archive
  m$inversion <- m$artif != m$corr
  m$corr_value <- ifelse(m$inversion,
                         ifelse(m$corr == "artif", m$parea, 0),
                         m$archive_share)
  m$delta <- m$corr_value - m$archive_share
  deltas <- stats::aggregate(delta ~ id, data = m, sum)
  idx <- match(as.character(etat$id), deltas$id)
  # un polygone d'état NON référencé par le patch garde delta 0 (jamais NA —
  # la somme de l'état ne doit pas être empoisonnée)
  ifelse(is.na(idx), 0, deltas$delta[idx])
}

# lire_ocsge_artificialisation --------------------------------------------------
# Le LECTEUR (pur) : le GPKG Géoplateforme -> les polygones longs de la couche
# d'état, TELS QUELS (les colonnes officielles — on ne re-dérive rien).
# La couche est lue sous COUCHE_OCSGE_ARTIFICIALISATION ; une couche absente
# échoue bruyamment en nommant les couches disponibles (une dérive du produit
# doit être visible, pas silencieuse).
lire_ocsge_artificialisation <- function(chemin,
                                         couche = COUCHE_OCSGE_ARTIFICIALISATION) {
  if (!file.exists(chemin)) {
    stop("Le GPKG OCS-GE est absent : ", chemin, call. = FALSE)
  }
  disponibles <- sf::st_layers(chemin)$name
  # La couche est DISCOUVERTE par le motif (« artif_{YYYY}_{DD} » — le nom
  # dérive de la donnée, jamais codé en dur) : exactement une couche doit
  # correspondre, sinon échec bruyant listant les couches disponibles.
  candidates <- disponibles[grepl(couche, disponibles)]
  if (length(candidates) != 1L) {
    stop("Le GPKG ", basename(chemin), " doit porter EXACTEMENT une couche du ",
         "motif « ", couche, " » (l'état artificialisé Géoplateforme — ",
         "trouvées : ", length(candidates), ") — couches disponibles : ",
         paste(disponibles, collapse = ", "), ".", call. = FALSE)
  }
  sf::st_read(chemin, layer = candidates, quiet = TRUE)
}

# normaliser_ocsge_artificialisation -------------------------------------------
# La NORMALISATION (pure) : la couche d'état officielle -> les mesures en m²
# (EPSG:2154). Le millésime dérive de LA DONNÉE : la colonne `millesime` de la
# couche (jamais codé en dur — la même fonction lit n'importe quel millésime).
# Par polygone :
#   - artif    : la surface (m²) artificialisée du polygone — l'attribut
#     officiel `aire` si le statut `artif` vaut « artif », 0 sinon (la MESURE
#     de l'État est lue, jamais re-dérivée de la géométrie — un polygone
#     « non artif » ne compte pas, c'est le résultat officiel) ;
#   - aire_m2  : la surface du polygone en m², calculée par sf::st_area APRÈS
#     projection EPSG:2154 (le produit est livré en LAMB93 ; la projection est
#     une garantie, pas une hypothèse) — le dénominateur de la pondération ;
#   - millesime : l'année de l'état, lue dans la colonne `millesime`.
# Le produit réel (vérifié à la première livraison, 2026-08-09) porte les
# colonnes en MINUSCULES — artif, aire, millesime — et les statuts « artif » /
# « non artif » : c'est LA forme lue, jamais l'hypothèse capitalisée du
# Doc_artif.pdf. L'intégrité de la couche est vérifiée (un fichier qui dérive
# échoue fort) : les statuts ne valent que « artif » / « non artif », la
# surface `aire` est positive, le millésime est unique. La géométrie est
# rendue valide (le motif des autres lecteurs géométriques du pipeline).
normaliser_ocsge_artificialisation <- function(etat) {
  if (!inherits(etat, "sf")) {
    stop("La couche OCS-GE doit être un objet sf (lire_ocsge_artificialisation).",
         call. = FALSE)
  }
  if (!"artif" %in% names(etat)) {
    stop("La couche d'état OCS-GE doit porter la colonne `artif` (artif / ",
         "non artif).", call. = FALSE)
  }
  if (!"aire" %in% names(etat)) {
    stop("La couche d'état OCS-GE doit porter la colonne `aire` (la surface ",
         "du polygone en m², EPSG:2154).", call. = FALSE)
  }
  if (!"millesime" %in% names(etat)) {
    stop("La couche d'état OCS-GE doit porter la colonne `millesime` (l'année ",
         "de l'état, dans la donnée).", call. = FALSE)
  }
  statuts <- unique(as.character(etat$artif))
  if (!all(statuts %in% c("artif", "non artif"))) {
    stop("artif doit valoir « artif » ou « non artif » — la couche a dérivé.",
         call. = FALSE)
  }
  surf <- as.numeric(etat$aire)
  if (any(surf < 0, na.rm = TRUE) || any(is.na(surf))) {
    stop("aire doit être positive et présente (la superficie du polygone en ",
         "m²) — la couche a dérivé.", call. = FALSE)
  }
  millesimes <- unique(etat$millesime)
  if (length(millesimes) != 1L) {
    stop("La couche d'état OCS-GE doit porter UN SEUL millésime (la colonne ",
         "`millesime` — trouvés : ", paste(millesimes, collapse = ", "),
         ") — la couche a dérivé.", call. = FALSE)
  }
  geometrie <- sf::st_transform(sf::st_geometry(etat), 2154)
  geometrie <- sf::st_make_valid(geometrie)
  sf::st_sf(
    artif = ifelse(as.character(etat$artif) == "artif", surf, 0),
    aire_m2 = as.numeric(sf::st_area(geometrie)),
    millesime = as.integer(millesimes[1]),
    geometry = geometrie
  )
}

# agreger_artificialisation_communes -------------------------------------------
# L'AGRÉGATION (pure) : l'intersection PONDÉRÉE PAR LA SURFACE des polygones
# d'état avec les limites communales -> une ligne par (commune × millésime) :
#   code · artif · millesime
# Un polygone entièrement DANS une commune lui donne sa pleine mesure ; un
# polygone qui TRAVERSE la frontière donne à A et B leurs tranches pondérées
# par la surface — la mesure OFFICIELLE du polygone (artif, en m² — la surface
# artificialisée du polygone, 0 pour un « non artif ») est répartie au prorata
# de la partie de SA géométrie (aire_m2) tombant dans chaque commune. Un
# polygone hors de toutes les communes tombe (aucune commune ne le porte). Le
# millésime est porté par commune (les polygones d'une commune viennent de
# l'archive de SON département × SON millésime — la table reste honnête si
# jamais deux millésimes se croisaient : deux lignes). La géométrie n'est pas
# publiée : la sortie est une table plate (le contrat de la table des
# territoires).
agreger_artificialisation_communes <- function(etat, communes) {
  if (!inherits(etat, "sf") || !inherits(communes, "sf")) {
    stop("etat et communes doivent être des objets sf.", call. = FALSE)
  }
  if (!"code" %in% names(communes)) {
    stop("La couche des communes doit porter la colonne `code` (INSEE).",
         call. = FALSE)
  }
  etat <- etat[etat$aire_m2 > 0, ]  # un polygone de surface nulle ne porte rien
  etat <- sf::st_make_valid(etat)
  communes <- sf::st_make_valid(communes)
  if (sf::st_crs(etat) != sf::st_crs(communes)) {
    communes <- sf::st_transform(communes, sf::st_crs(etat))
  }
  # l'avertissement « attribute variables are assumed to be spatially constant »
  # est le comportement ATTENDU ici : les mesures du polygone sont constantes
  # sur toutes ses tranches (c'est ce que la pondération répartit)
  pieces <- suppressWarnings(
    sf::st_intersection(etat, communes["code"])
  )
  pieces$part <- as.numeric(sf::st_area(pieces)) / pieces$aire_m2
  pieces$artif <- pieces$artif * pieces$part
  pieces <- sf::st_drop_geometry(pieces)
  pieces %>%
    dplyr::group_by(code, millesime) %>%
    dplyr::summarise(
      artif = sum(artif),
      .groups = "drop"
    )
}

# chemin_gpkg_extrait -----------------------------------------------------------
# Le GPKG extrait attendu d'une archive dans le dossier d'extraction : le
# même « stem » que l'archive (le nom de la sous-ressource Géoplateforme),
# cherché en récursif sur le CHEMIN COMPLET — la livraison réelle dépose le
# GPKG dans un DOSSIER nommé d'après le stem (le dossier porte le contrat, pas
# le nom du fichier : « OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D0{XX}_{YYYY}
# -01-01/artif_{YYYY}_{XX}.gpkg », vérifié à la première livraison 2026-08-08).
# Retourne le chemin, ou NA si aucun GPKG ne correspond.
chemin_gpkg_extrait <- function(extrait, archive) {
  stem <- tools::file_path_sans_ext(basename(archive))
  candidats <- list.files(extrait, pattern = "[.]gpkg$",
                          recursive = TRUE, full.names = TRUE)
  correspond <- candidats[grepl(stem, candidats, fixed = TRUE)]
  if (length(correspond) > 0) correspond[1] else NA_character_
}

# Side-car d'appariement GPKG ↔ archive .7z -------------------------------------
# Le seul fait de fraîcheur du seam manuel .7z (revue #1456 KEY 1, remplaçant
# le garde-temps refusé sur le cache réel) : un petit JSON par archive dans
# le dossier d'extraction (`<stem>.sha256.json`, À CÔTÉ du cache — jamais
# sous data/raw) enregistrant le couple d'empreintes (archive, GPKG) au
# moment de l'extraction manuelle constatée. À chaque passage de la cible
# d'extraction :
#   - empreinte d'archive INCHANGÉE → accepté, quelles que soient les dates
#     de modification (re-téléchargement à octets identiques, migration de
#     cache, outil qui restaure les horodatages stockés : rien ne refuse) ;
#   - archive CHANGÉE et GPKG inchangé → REFUS bruyant (archive réémise,
#     GPKG non ré-extrait = périmé par construction, quel que soit l'horloge) ;
#   - archive changée ET GPKG changé → l'opérateur a ré-extrait : accepté,
#     le couple est ré-enregistré ;
#   - side-car ABSENT → le couple courant est enregistré une fois et
#     accepté (adoption du cache manuel existant — une seule fois) ;
#   - side-car PRÉSENT mais illisible/invalide (JSON cassé, champ manquant,
#     empreinte non sha256-hex, `gpkg` ≠ le GPKG cherché) → REFUS bruyant
#     nommant le side-car et le remède (vérifier le GPKG, puis SUPPRIMER le
#     side-car pour ré-adopter délibérément) : un enregistrement perdu ou
#     endommagé ne ré-adopte JAMAIS en silence (revue #1456-delta S1) —
#     la ré-adoption est un acte explicite de l'opérateur, jamais un reset
#     automatique. Résiduel nommé de la branche 1 : archive inchangée, le
#     `gpkg_sha256` enregistré n'est pas comparé (un GPKG modifié sous une
#     archive inchangée est accepté ; le hachage `format = "file"` aval et
#     la validation du builder le surface).
# Le side-car est un REGISTRE de garde, pas une entrée de la cible : la
# cible `fichier_<id>_extrait` rend toujours le chemin du GPKG,
# `format = "file"` hache ce seul fichier, et son écriture atomique ne
# change ni sa valeur de retour ni le hachage targets — l'invalidation
# aval reste exactement celle du contenu du GPKG. Les empreintes viennent
# de l'UNIQUE `empreinte_fichier()` (source_lock.R) ; l'écriture passe par
# l'UNIQUE `ecrire_atomique()` (download.R).
chemin_sidecar_gpkg_ocsge <- function(extrait, archive) {
  file.path(extrait, paste0(
    tools::file_path_sans_ext(basename(archive)), ".sha256.json"))
}

# Lit un side-car PRÉSENT (l'absence est décidée par l'appelant) : toute
# forme invalide refuse bruyamment — jamais un NULL ré-adoptable (S1).
lire_sidecar_gpkg_ocsge <- function(chemin, gpkg) {
  refuser <- function(detail) {
    stop("Side-car d'appariement invalide : ", chemin, " (", detail,
         ") — vérifier l'appariement archive/GPKG, ré-extraire au besoin, ",
         "puis SUPPRIMER ce side-car pour ré-adopter délibérément le ",
         "couple courant (", basename(gpkg), ").", call. = FALSE)
  }
  erreur_lecture <- FALSE
  enregistre <- tryCatch(
    jsonlite::fromJSON(chemin, simplifyVector = FALSE),
    error = function(e) {
      erreur_lecture <<- TRUE
      NULL
    })
  if (erreur_lecture) refuser("JSON illisible")
  # Garde de forme AVANT tout accès `$` (#1456-delta2 N6) : un JSON de
  # niveau supérieur scalaire (`"bonjour"`, `42`, `null`) n'est pas un
  # objet — il refuse par le même message nommé, jamais par l'erreur R
  # brute de l'opérateur `$` sur vecteur atomique.
  if (!is.list(enregistre)) refuser("forme JSON inattendue (objet attendu)")
  sha_valide <- function(x) {
    is.character(x) && length(x) == 1L && grepl("^[0-9a-f]{64}$", x)
  }
  if (!sha_valide(enregistre$archive_sha256) ||
      !sha_valide(enregistre$gpkg_sha256)) {
    refuser("empreinte archive/GPKG absente ou non sha256 (64 hex)")
  }
  if (!is.character(enregistre$gpkg) ||
      length(enregistre$gpkg) != 1L ||
      !identical(enregistre$gpkg, basename(gpkg))) {
    refuser("champ gpkg absent ou ≠ du GPKG cherché")
  }
  enregistre
}

ecrire_sidecar_gpkg_ocsge <- function(chemin, archive_sha256, gpkg_sha256,
                                      gpkg) {
  ecrire_atomique(
    function(temporaire) {
      writeLines(jsonlite::toJSON(
        list(archive_sha256 = archive_sha256,
             gpkg_sha256 = gpkg_sha256,
             gpkg = basename(gpkg)),
        pretty = TRUE, auto_unbox = TRUE), temporaire)
    },
    chemin)
  invisible(chemin)
}

verifier_sidecar_gpkg_ocsge <- function(archive, extrait, gpkg) {
  chemin <- chemin_sidecar_gpkg_ocsge(extrait, archive)
  archive_sha256 <- empreinte_fichier(archive)
  gpkg_sha256 <- empreinte_fichier(gpkg)
  enregistre <- if (file.exists(chemin)) {
    lire_sidecar_gpkg_ocsge(chemin, gpkg)
  } else {
    NULL
  }
  if (is.null(enregistre)) {
    # Adoption unique : side-car ABSENT seulement (cache manuel
    # préexistant). Un side-car présent mais invalide a refusé dans
    # `lire_sidecar_gpkg_ocsge` ci-dessus — jamais d'adoption ici.
    ecrire_sidecar_gpkg_ocsge(chemin, archive_sha256, gpkg_sha256, gpkg)
    return(invisible(TRUE))
  }
  if (identical(enregistre$archive_sha256, archive_sha256)) {
    return(invisible(TRUE))
  }
  if (identical(enregistre$gpkg_sha256, gpkg_sha256)) {
    stop(paste0(
      "L'archive .7z ", basename(archive), " (", archive, ") a changé ",
      "depuis l'extraction enregistrée, mais le GPKG ", gpkg,
      " est inchangé — il est périmé par construction (archive réémise, ",
      "GPKG non ré-extrait). Ré-extraire le .7z (7-Zip ou équivalent) ",
      "vers : ", extrait, " avant le run."
    ), call. = FALSE)
  }
  # Archive et GPKG ont tous deux changé : ré-extraction manuelle constatée.
  ecrire_sidecar_gpkg_ocsge(chemin, archive_sha256, gpkg_sha256, gpkg)
  invisible(TRUE)
}

# extraire_gpkg_ocsge -----------------------------------------------------------
# Le SECOND extracteur, documenté (#1450 PR2) — uniquement pour les livraisons
# OCS-GE, pour deux raisons que l'extracteur générique (`extraire_archive()`,
# extraction.R) ne peut pas porter :
#   1. le format réel est le .7z Géoplateforme et aucun extracteur .7z
#      n'existe en R dans ce dépôt (le paquet `archive` n'est pas dans
#      renv.lock, aucun binaire 7-Zip sur le chemin — décision #234) : la
#      branche .7z est le seam MANUEL historique (l'opérateur extrait le GPKG
#      vers le dossier d'extraction avant le run) ;
#   2. le membre utile n'est pas un nom déclarable : c'est le GPKG cherché
#      par stem (chemin_gpkg_extrait ci-dessus — la disposition dans
#      l'archive est un dossier nommé par le stem de la sous-ressource).
# Branche zip (le format des fixtures) : délègue à `extraire_archive()` —
# extraction TOUJOURS complète et écrasante (overwrite = TRUE). L'ancien
# retour anticipé « déjà extrait » (qui laissait un GPKG périmé lu comme
# frais quand le zip changeait sous le même nom, revue #1447 KEY 3) est
# SUPPRIMÉ : la fraîcheur vient de la cible d'extraction du graphe
# (`fichier_<id>_extrait`, par contenu), jamais d'une présence sur disque.
# Branche .7z : le GPKG manuel est gardé par le SIDE-CAR d'appariement
# (`verifier_sidecar_gpkg_ocsge` ci-dessous) — jamais par les dates de
# modification, qui ne sont pas un fait de provenance dans ce dépôt (un
# re-téléchargement à octets identiques ou une migration de cache les
# déplace toutes ; le garde-temps initial a refusé les 11 cibles sur le
# cache réel, revue #1456 KEY 1). Aucun GPKG : refus étape manuelle.
extraire_gpkg_ocsge <- function(archive, extrait) {
  if (!file.exists(archive)) {
    stop("L'archive OCS-GE est absente du cache : ", archive, call. = FALSE)
  }
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)
  ext <- tools::file_ext(archive)
  if (ext == "zip") {
    extraire_archive(archive, extrait, membres = NULL)
    deja <- chemin_gpkg_extrait(extrait, archive)
    if (is.na(deja)) {
      stop("L'archive ", basename(archive), " ne contient aucun GPKG après ",
           "extraction.", call. = FALSE)
    }
    return(deja)
  }
  if (ext == "7z") {
    deja <- chemin_gpkg_extrait(extrait, archive)
    if (!is.na(deja)) {
      verifier_sidecar_gpkg_ocsge(archive, extrait, deja)
      return(deja)
    }
    stop(paste0(
      "L'extraction du .7z ", basename(archive), " nécessite l'étape MANUELLE ",
      "documentée : aucun extracteur .7z n'est disponible en R (le paquet ",
      "`archive` n'est pas dans renv.lock, aucun binaire 7-Zip sur le ",
      "chemin). Extraire le GPKG (7-Zip ou équivalent) vers : ", extrait,
      " — le GPKG doit porter le même nom de base que l'archive. Le seam est ",
      "testé sur le format zip que R sait écrire (issue #234)."
    ), call. = FALSE)
  }
  stop("Format d'archive OCS-GE inconnu : .", ext, call. = FALSE)
}

# lignes_manifest_ocsge / fichier_manifest_ocsge -----------------------------------
# L'UNIQUE lecture id -> ligne/fichier du manifeste OCS-GE — sur le manifeste
# `manifest_ocsge` que le graphe fige en fait du registre (`faits_registre_brut`,
# `sources_pour()` une fois), jamais sur un fragment `MANIFEST_*` relu ici :
# `gpkg_ocsge_trouve` relisait `MANIFEST_OCSGE`/`MANIFEST_OCSGE_PATCH`, un
# second résolveur id -> fichier à côté de `sources_pour()`, sans son contrat
# et invisible à la marche fonctions-seules (revue #1467). Le manifeste passé
# porte les lignes OCS-GE déclarées par le brut (`id`, `fichier`, `vintage`).
lignes_manifest_ocsge <- function(manifest_ocsge, id) {
  if (!is.data.frame(manifest_ocsge) ||
      !all(c("id", "fichier") %in% names(manifest_ocsge))) {
    stop("Manifeste OCS-GE corrompu — le manifeste doit porter id et fichier.",
         call. = FALSE)
  }
  lignes <- manifest_ocsge[as.character(manifest_ocsge$id) == as.character(id),
                           , drop = FALSE]
  if (nrow(lignes) > 1L) {
    stop("Manifeste OCS-GE corrompu — id dupliqué : ", id, ".", call. = FALSE)
  }
  lignes
}

fichier_manifest_ocsge <- function(manifest_ocsge, id) {
  lignes <- lignes_manifest_ocsge(manifest_ocsge, id)
  if (nrow(lignes) != 1L) {
    stop("Archive OCS-GE inconnue du manifeste : ", id, " (absente).",
         call. = FALSE)
  }
  as.character(lignes$fichier[[1L]])
}

# gpkg_ocsge_trouve ------------------------------------------------------------------
# Le défaut des arguments « chemin extrait » des builders OCS-GE (appels hors
# graphe : la cible d'extraction n'a pas tourné, le chemin rejoue la recherche
# par stem dans le dossier d'extraction du cache — jamais une extraction).
# Un GPKG introuvable refuse bruyamment en nommant la source ; au graphe, les
# cibles `fichier_<id>_extrait` passent leurs chemins explicitement. Le nom
# d'archive vient du manifeste `manifest_ocsge` reçu en ARGUMENT (fait du
# registre figé par le graphe) — aucun fragment `MANIFEST_*` n'est relu ici.
gpkg_ocsge_trouve <- function(id, cache, manifest_ocsge) {
  archive <- file.path(cache, fichier_manifest_ocsge(manifest_ocsge, id))
  extrait <- file.path(dossier_extrait_cache(cache), "ocsge")
  chemin <- chemin_gpkg_extrait(extrait, archive)
  if (is.na(chemin)) {
    stop("GPKG extrait absent pour ", id, " : aucun .gpkg sous ", extrait,
         " ne porte le stem de ", basename(archive), " — la cible ",
         "fichier_", suffixe_source_cible(id), "_extrait doit l'y déposer.",
         call. = FALSE)
  }
  chemin
}

# decouper_id_ocsge -------------------------------------------------------------
# Le (département, millésime) d'un id du manifeste OCS-GE (le format des
# archives d'état `ocsge_artificialisation_{dep}_{millesime}`) — le parse
# UNIQUE des ids, le même pour la boucle de construction et le bloc des bornes
# (issue #243, point 3 de la revue) : jamais deux regex divergentes qui
# dériveraient l'une de l'autre. Un id hors format échoue fort (la regex ne
# matche pas -> NA -> le contrat du builder l'attrape).
decouper_id_ocsge <- function(ids) {
  tibble::tibble(
    id = ids,
    departement = sub("^ocsge_artificialisation_([0-9]{2})_.*$", "\\1", ids),
    millesime = as.integer(sub("^ocsge_artificialisation_[0-9]{2}_([0-9]{4})$",
                               "\\1", ids))
  )
}

# construire_donnees_ocsge ------------------------------------------------------
# L'acte « trouver la donnée » OCS-GE (le pendant, pour les états
# d'artificialisation, du brut consommation de consoenaf.R — #234, amendé
# par #243) : pour CHAQUE archive d'état du manifeste (les huit — deux
# millésimes × quatre départements), extrait l'archive du cache (data/raw — la
# convention du pipeline, jamais un nouveau dossier), lit le GPKG extrait,
# normalise (le millésime dérive de LA DONNÉE — la colonne `millesime` de la
# couche — et doit concorder avec le millésime épinglé à l'id du manifeste :
# un fichier qui dérive échoue fort), puis agrège contre les LIMITES COMMUNALES
# fournies (la couche des communes — le code INSEE dans la colonne `code`).
# L'agrégation par archive produit une ligne par (commune × millésime) ; le
# builder PIVOTE les deux millésimes de chaque département en artif_m2 /
# artif_m3 (la borne M2 = le millésime le plus ancien du département, M3 = le
# plus récent — dérivé des ids du manifeste, jamais codé en dur) et porte les
# millésimes sous LEUR PROPRE NOM (millesime_ocsge_debut/fin — la collision de
# noms avec les millésimes RP de la population est résolue ici, avant la
# jointure). flux_net a QUITTÉ la table (le DIFF est sorti — amendement #243).
# Persiste la table par commune sous data/processed/milieux/ (idempotent) et
# la retourne. Le RACCORD de ces états dans la table des communes de la base
# est construire_etats_ocsge_communes (ci-dessous) ; la population du bracket
# ne les rejoint qu'à l'agrégat (agregats_artificialisation.R).
#
# L'AGRÉGATION est découpée PAR DÉPARTEMENT (vérifié à la première livraison
# réelle, 2026-08-08) : chaque archive est découpée par département — mais les
# communes LIMITROPHES reçoivent des polygones résiduels de l'archive du
# département VOISIN (des slivers de livraison, ~0,1–0,3 m² — la frontière
# communale n'est pas la frontière de découpe du fichier). La règle de la spec
# est la fenêtre PAR DÉPARTEMENT : les états d'une commune viennent des
# archives de SON département (le couple M2→M3 épinglé au manifeste). Agrégée
# sans filtre, une commune limitorphe porterait les états du département voisin
# (des polygones d'état tombés dans son quartier) — deux fenêtres qui cassent
# le contrat une-ligne-par-commune (le bug réel découvert par #243). Le filtre
# est l'alignement archive → communes de SON département
# (code_insee_du_departement, la colonne du référentiel Admin Express).
construire_donnees_ocsge <- function(cache = "data/raw",
                                     communes,
                                     sortie = "data/processed/milieux/ocsge_communes.rds",
                                     gpkgs_ocsge = NULL,
                                     gpkgs_patch = NULL,
                                     manifest_ocsge) {
  # Les GPKG extraits viennent des cibles d'extraction du graphe (#1450 PR2 :
  # vecteurs nommés par id de source — jamais d'extraction ici). Hors graphe
  # (défauts NULL), chaque GPKG se cherche par stem dans le dossier extrait
  # du cache (`gpkg_ocsge_trouve`) au moment où son archive est traitée —
  # jamais tous d'avance (un refus doit nommer la PREMIÈRE archive fautive,
  # dans l'ordre du manifeste), sans jamais extraire. Le manifeste OCS-GE
  # (`manifest_ocsge` : lignes id/fichier/vintage des sources OCS-GE déclarées
  # par le brut) est un fait du registre figé par le graphe (issue #1462) —
  # ce builder ne relit aucun fragment `MANIFEST_*` (revue #1467).
  verifier_gpkg_ocsge <- function(id, chemin) {
    if (is.null(chemin) || length(chemin) != 1L || is.na(chemin) ||
        !nzchar(chemin) || !file.exists(chemin)) {
      stop("Le GPKG extrait de ", id, " est absent ou invalide : ",
           if (is.null(chemin) || !length(chemin)) "<rien>" else chemin,
           " — la cible d'extraction doit le déposer avant ce builder.",
           call. = FALSE)
    }
    unname(chemin)
  }
  if (!"code_insee_du_departement" %in% names(communes)) {
    stop("La couche des communes doit porter code_insee_du_departement (le ",
         "référentiel Admin Express) — le découpage par département de ",
         "l'agrégation OCS-GE en a besoin.", call. = FALSE)
  }

  par_archive <- lapply(IDS_OCSGE_ARTIFICIALISATION, function(id) {
    archive <- file.path(cache, fichier_manifest_ocsge(manifest_ocsge, id))
    gpkg <- if (!is.null(gpkgs_ocsge)) {
      verifier_gpkg_ocsge(id, gpkgs_ocsge[[id]])
    } else {
      if (!file.exists(archive)) {
        stop("L'archive OCS-GE est absente du cache : ", archive, call. = FALSE)
      }
      gpkg_ocsge_trouve(id, cache, manifest_ocsge)
    }
    parts <- decouper_id_ocsge(id)
    etat_brut <- lire_ocsge_artificialisation(gpkg)
    etat <- normaliser_ocsge_artificialisation(etat_brut)
    # le millésime dérive de LA DONNÉE (la colonne millesime de la couche) et
    # doit CONCORDER avec le millésime épinglé à l'id du manifeste : un fichier
    # déplacé (une archive d'un autre millésime au mauvais nom) est une dérive
    # visible, jamais une NA silencieuse
    if (!all(unique(etat$millesime) == parts$millesime)) {
      stop("L'archive ", basename(archive), " porte le millésime ",
           paste(unique(etat$millesime), collapse = ", "),
           " mais le manifeste épingle ", parts$millesime,
           " — la couche a dérivé.", call. = FALSE)
    }
    # le PATCH CORRECTIF du millésime initial (issue #243, amendement ADR-0017)
    # : appliqué à l'archive d'état du millésime qu'il corrige (le vintage du
    # patch épinglé au manifeste). Le 35 n'a pas de patch ; le M3 (le
    # millésime suivant) non plus. La bascule « au niveau matrice sur les
    # polygones qui inversent le statut » est l'approximation DOCUMENTÉE
    # (Méthodes + le commentaire d'ingestion). Depuis #1362 (finding M2
    # corrigé, décision owner) : un département ATTENDU avec un patch
    # (22/29/56 au millésime corrigé) dont l'archive du patch est ABSENTE du
    # cache arrête le build bruyamment, en nommant le département et le
    # patch — jamais un M2 non corrigé publié en silence (l'ancien
    # comportement « si le patch est là » sous-corrigeait M2 jusqu'à ~2 %
    # du stock départemental sans aucun refus). Le 35, sans patch par
    # conception, passe inchangé.
    patch_id <- paste0("ocsge_patch_correctif_", parts$departement)
    patch_ligne <- lignes_manifest_ocsge(manifest_ocsge, patch_id)
    if (nrow(patch_ligne) == 1L &&
        parts$millesime == as.integer(patch_ligne$vintage[[1L]])) {
      patch_fichier <- file.path(cache,
                                 as.character(patch_ligne$fichier[[1L]]))
      if (!file.exists(patch_fichier)) {
        stop("Le patch correctif M2 ", patch_id, " est attendu pour le ",
             "département ", parts$departement, " (millésime ",
             parts$millesime, ") mais son archive est absente du cache (",
             patch_fichier, ") — un M2 non corrigé ne se publie jamais en ",
             "silence (#1362, finding M2) : fournir l'archive du patch ",
             "(le manifeste l'épingle) ou retirer l'archive d'état du ",
             "cache.", call. = FALSE)
      }
      patch_gpkg <- if (!is.null(gpkgs_patch)) {
        verifier_gpkg_ocsge(patch_id, gpkgs_patch[[patch_id]])
      } else {
        gpkg_ocsge_trouve(patch_id, cache, manifest_ocsge)
      }
      correction <- appliquer_patch_correctif(
        etat_brut, lire_patch_correctif(patch_gpkg))
      etat$artif <- etat$artif + correction
    }
    communes_dep <- communes[
      as.character(communes$code_insee_du_departement) == parts$departement, ]
    agreger_artificialisation_communes(etat, communes_dep)
  })
  long <- dplyr::bind_rows(par_archive)

  # les bornes M2/M3 par département, dérivées des ids du manifeste (jamais
  # codées en dur) : M2 = le millésime le plus ancien du département, M3 = le
  # plus récent. La même table sert au pivot (artif_m2/artif_m3) et aux
  # millésimes portés par commune (millesime_ocsge_debut/fin). Le parse des
  # ids est le MÊME que la boucle (decouper_id_ocsge — jamais deux regex).
  bornes <- decouper_id_ocsge(
    as.character(manifest_ocsge$id)[
      as.character(manifest_ocsge$id) %in% IDS_OCSGE_ARTIFICIALISATION]
  ) %>%
    dplyr::group_by(departement) %>%
    dplyr::mutate(borne = dplyr::if_else(
      millesime == min(millesime), "m2", "m3")) %>%
    dplyr::ungroup()

  communes_artif <- long %>%
    dplyr::mutate(departement = substr(code, 1, 2)) %>%
    dplyr::left_join(
      dplyr::select(bornes, departement, millesime, borne),
      by = c("departement", "millesime")
    ) %>%
    tidyr::pivot_wider(id_cols = c(code, departement),
                       names_from = borne, values_from = artif) %>%
    dplyr::rename(artif_m2 = m2, artif_m3 = m3) %>%
    dplyr::left_join(
      bornes %>%
        tidyr::pivot_wider(id_cols = departement,
                           names_from = borne, values_from = millesime) %>%
        dplyr::rename(millesime_ocsge_debut = m2, millesime_ocsge_fin = m3),
      by = "departement"
    ) %>%
    dplyr::select(-departement)

  if (!dir.exists(dirname(sortie))) dir.create(dirname(sortie), recursive = TRUE)
  readr::write_rds(communes_artif, sortie)
  communes_artif
}

# archives_ocsge_presentes ------------------------------------------------------
# La GARDE du raccord OCS-GE dans le builder du thème (issue #237, spec #225,
# amendé par #243) : les HUIT archives d'état du manifeste (les .7z
# Géoplateforme du produit millésimé « surfaces artificialisées ») sont
# présentes dans le cache. C'est le test qui décide si la table des communes
# porte les états d'artificialisation : un cache sans les archives (le chemin
# rétro-compatible) laisse la table de base inchangée — jamais un échec,
# jamais des colonnes vides inventées. Les noms de fichier viennent du
# manifeste `manifest_ocsge` reçu en argument (fait du registre figé par le
# graphe, revue #1467) — jamais d'un fragment `MANIFEST_*` relu ici.
archives_ocsge_presentes <- function(cache, manifest_ocsge) {
  fichiers <- vapply(IDS_OCSGE_ARTIFICIALISATION,
                     function(id) fichier_manifest_ocsge(manifest_ocsge, id),
                     character(1))
  all(file.exists(file.path(cache, fichiers)))
}

# rattacher_ocsge_communes ------------------------------------------------------
# Le RACCORD des états OCS-GE dans la table des communes du thème (issue #237,
# spec #225) : joint les valeurs par commune de
# l'ingestion (#234, construire_donnees_ocsge) sur la table des communes, par
# code INSEE. Depuis l'amendement #243, le builder porte les millésimes OCS-GE
# sous LEUR PROPRE NOM (millesime_ocsge_debut / millesime_ocsge_fin — la
# collision de noms avec les millésimes RP de la population est résolue à la
# construction, plus ici) : la jointure est une simple left_join. Une commune
# absente de la table OCS-GE (aucun polygone d'état sur son territoire — un
# désalignement COG, jamais un 0 inventé) garde NA.
rattacher_ocsge_communes <- function(communes, ocsge) {
  dplyr::left_join(communes, ocsge, by = "code")
}

# construire_etats_ocsge_communes ------------------------------------------------
# Le raccord des états sur une table de communes identité (issue #1424 S7 P5 —
# le corps de l'ancien construire_ocsge_milieux, extrait verbatim sous son nom
# de contenu) : le référentiel géométrique PARTAGÉ communes_limites.geojson
# (le même WFS Admin Express que le thème Mobilité lit — lire_communes_limites,
# la source partagée) est lu, aligné sur les codes INSEE de la table
# (code_insee -> code), puis construire_donnees_ocsge agrège les états par
# commune sur cette géométrie et rattacher_ocsge_communes les porte dans la
# table. L'alignement COG 2025 et ses refus bruyants (table de passage) sont
# ceux de l'ancien raccord, inchangés.
construire_etats_ocsge_communes <- function(
    cache, communes, sortie,
    gpkgs_ocsge = NULL, gpkgs_patch = NULL,
    fichier_cog_passage_extrait = file.path(
      dossier_extrait_cache(cache), "table_passage_annuelle_2025.xlsx"),
    fichier_communes_limites,
    manifest_ocsge) {
  chemin_limites <- fichier_communes_limites
  if (!file.exists(chemin_limites)) {
    stop("Le référentiel géométrique communes_limites.geojson est absent du ",
         "cache (", chemin_limites, ") — nécessaire au raccord OCS-GE (le ",
         "même WFS Admin Express que le thème Mobilité, la source partagée).",
         call. = FALSE)
  }
  limites <- lire_communes_limites(chemin_limites) %>%
    dplyr::rename(code = code_insee)

  # l'édition du cache : tout code du référentiel doit appartenir à la base
  # (COG 2025). Hors base -> l'édition diffère -> traduire via passage_cog.
  base_codes <- unique(as.character(communes$code))
  hors_base <- setdiff(as.character(limites$code), base_codes)
  if (length(hors_base) > 0) {
    # La table de passage extraite vient de la cible `fichier_cog_passage_extrait`
    # (#1450 PR2 : le zip COG n'est jamais dézipé ici ; défaut = le chemin
    # extrait du cache pour les appels hors graphe).
    if (!file.exists(fichier_cog_passage_extrait)) {
      stop("L'édition du référentiel communes_limites.geojson du cache diffère ",
           "du COG 2025 de la base (", length(hors_base), " code(s) hors base, ",
           "ex. ", paste(utils::head(hors_base, 3), collapse = ", "), ") et la ",
           "table de passage extraite est absente (", fichier_cog_passage_extrait,
           ", le fragment partagé cog_passage, #227) — jamais une NA ",
           "silencieuse : fournir la table de passage ou une géométrie COG ",
           "2025.", call. = FALSE)
    }
    mappe <- construire_mappe_cog_bretagne(fichier_cog_passage_extrait)
    limites$code <- passage_cog(limites$code, mappe)
  }

  limites <- limites %>%
    dplyr::semi_join(communes, by = "code")
  ocsge <- construire_donnees_ocsge(
    cache = cache, communes = limites,
    sortie = file.path(dirname(sortie), "ocsge_communes.rds"),
    gpkgs_ocsge = gpkgs_ocsge, gpkgs_patch = gpkgs_patch,
    manifest_ocsge = manifest_ocsge
  )
  rattacher_ocsge_communes(communes, ocsge)
}

# construire_brut_etats_ocsge ----------------------------------------------------
# Le brut des états OCS-GE (issue #1424 S7 P5) : la table des communes de la
# base EPCI (l'identité partagée, lue par lire_epci) portant, QUAND les huit
# archives d'état sont présentes dans le cache, les états d'artificialisation
# par commune (artif_m2 / artif_m3 + millesime_ocsge_debut/fin) via
# construire_etats_ocsge_communes ci-dessus — le même raccord que l'ancien
# assembleur du bundle, restreint à ses entrées propres. Archives ABSENTES ->
# la table d'identité inchangée, SANS colonne d'état (le chemin
# rétro-compatible de l'ancien builder : l'agrégat artificialisation porte
# alors ses populations sans états, et le builder de ressource refuse
# bruyamment les colonnes OCS-GE absentes, Q-M7). Une commune de la base
# absente de la table OCS-GE agrégée garde NA sur les états (la jointure à
# gauche de rattacher_ocsge_communes — jamais un 0 inventé).
# Persiste la table sous data/processed/milieux/ocsge_communes.rds
# (idempotent) et la retourne. Le brut ne porte AUCUNE population : le
# bracket entre dans l'agrégat (agregats_artificialisation.R), jamais ici.
construire_brut_etats_ocsge <- function(
    cache = "data/raw",
    sortie = "data/processed/milieux/ocsge_communes.rds",
    fichier_epci_extrait = file.path(
      dossier_extrait_cache(cache), "EPCI_au_01-01-2025.xlsx"),
    fichier_cog_passage_extrait = file.path(
      dossier_extrait_cache(cache), "table_passage_annuelle_2025.xlsx"),
    fichier_ocsge_artificialisation_22_2021_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_22_2021", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_22_2025_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_22_2025", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_29_2021_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_29_2021", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_29_2024_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_29_2024", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_35_2020_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_35_2020", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_35_2023_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_35_2023", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_56_2022_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_56_2022", cache,
                        manifest_ocsge),
    fichier_ocsge_artificialisation_56_2024_extrait =
      gpkg_ocsge_trouve("ocsge_artificialisation_56_2024", cache,
                        manifest_ocsge),
    fichier_ocsge_patch_correctif_22_extrait =
      gpkg_ocsge_trouve("ocsge_patch_correctif_22", cache, manifest_ocsge),
    fichier_ocsge_patch_correctif_29_extrait =
      gpkg_ocsge_trouve("ocsge_patch_correctif_29", cache, manifest_ocsge),
    fichier_ocsge_patch_correctif_56_extrait =
      gpkg_ocsge_trouve("ocsge_patch_correctif_56", cache, manifest_ocsge),
    fichier_communes_limites,
    manifest_ocsge) {
  # la base des EPCI est partagée : elle parvient par l'argument
  # `fichier_epci_extrait`, la cible d'extraction unique du graphe
  # (#1450 PR1 ; défaut = le chemin extrait du cache) — jamais dézipée ici.
  # Les GPKG des états/patchs et la table de passage COG parviennent de même
  # par leurs cibles d'extraction (#1450 PR2, `extractions_brut` de l'entrée
  # `artificialisation` ; défauts = recherche par stem / chemin extrait du
  # cache pour les appels hors graphe) — aucune archive n'est extraite ici.
  # Le référentiel géométrique `communes_limites` (sources_brut de l'entrée)
  # et le manifeste OCS-GE (`manifest_ocsge` : id/fichier/vintage des onze
  # sources OCS-GE déclarées) arrivent en arguments (issue #1462 : faits du
  # registre figés par le graphe ; revue #1467 : plus aucun fragment
  # `MANIFEST_*` relu ici, plus de nom de fichier codé en dur dans le raccord).
  base_epci <- lire_epci(fichier_epci_extrait)

  communes <- base_epci %>%
    dplyr::transmute(
      code = CODGEO,
      nom = LIBGEO,
      departement = DEP,
      epci = EPCI,
      nom_epci = LIBEPCI
    )

  # les états OCS-GE (issue #237, spec #225, amendé par #243) : quand les HUIT
  # archives d'état du manifeste sont présentes dans le cache, la table porte
  # les états par commune. Archives absentes -> la table d'identité inchangée
  # (le chemin rétro-compatible, jamais des colonnes vides inventées).
  if (archives_ocsge_presentes(cache, manifest_ocsge)) {
    communes <- construire_etats_ocsge_communes(
      cache, communes, sortie,
      gpkgs_ocsge = c(
        ocsge_artificialisation_22_2021 =
          fichier_ocsge_artificialisation_22_2021_extrait,
        ocsge_artificialisation_22_2025 =
          fichier_ocsge_artificialisation_22_2025_extrait,
        ocsge_artificialisation_29_2021 =
          fichier_ocsge_artificialisation_29_2021_extrait,
        ocsge_artificialisation_29_2024 =
          fichier_ocsge_artificialisation_29_2024_extrait,
        ocsge_artificialisation_35_2020 =
          fichier_ocsge_artificialisation_35_2020_extrait,
        ocsge_artificialisation_35_2023 =
          fichier_ocsge_artificialisation_35_2023_extrait,
        ocsge_artificialisation_56_2022 =
          fichier_ocsge_artificialisation_56_2022_extrait,
        ocsge_artificialisation_56_2024 =
          fichier_ocsge_artificialisation_56_2024_extrait),
      gpkgs_patch = c(
        ocsge_patch_correctif_22 = fichier_ocsge_patch_correctif_22_extrait,
        ocsge_patch_correctif_29 = fichier_ocsge_patch_correctif_29_extrait,
        ocsge_patch_correctif_56 = fichier_ocsge_patch_correctif_56_extrait),
      fichier_cog_passage_extrait = fichier_cog_passage_extrait,
      fichier_communes_limites = fichier_communes_limites,
      manifest_ocsge = manifest_ocsge)
  }

  if (!dir.exists(dirname(sortie))) dir.create(dirname(sortie), recursive = TRUE)
  readr::write_rds(communes, sortie)
  communes
}

