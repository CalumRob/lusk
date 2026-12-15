# reseaux --------------------------------------------------------------------------
# L'étage réseaux de la mobilité (issue #139/#222/#230 ; extrait de
# demande_reseaux_mobilite.R par #1363 PR1) : classification des modes t/b/c,
# longueurs OSM (t/c) et Geovelo (b), fusion communale, agrégations v1
# transitoires jusqu'à #1363 PR6 et agrégat v2 `agregats_reseaux`.

# Les réseaux t/b/c -----------------------------------------------------------
# Les trois modes du système de design et leur source :
#   - c (voiture — le réseau routier) et t (à pied — le réseau piéton) : lus sur
#     highway=* de l'extrait OSM (le pbf Geofabrik, voir normaliser_mobilite.R) ;
#   - b (vélo — le réseau cyclable) : alimenté par le jeu Geovelo « Aménagements
#     cyclables » (ADR-0032, issues #222/#230) — le pbf ne porte plus l'extraction
#     maison du mode b (highway=cycleway), remplacée par le comptage de géométrie
#     unique de calculer_reseaux_velo_communes.
# MODES_RESEAUX_MOBILITE reste le CONTRAT des trois modes (les 3 détails de
# longueur du payload — agreger_reseaux_territoires l'itère) ;
# MODES_RESEAUX_OSM déclare les modes que le raw OSM alimente (t/c), le b venant
# du jeu Geovelo.
# `path` (sentiers partagés) est inclus dans le réseau piéton ; `track` (chemins
# agricoles/forestiers) reste exclu, car il ne constitue pas par défaut une
# infrastructure piétonne urbaine. Le réseau piéton est une approximation du
# réseau vraisemblablement marchable : les rues résidentielles et les voies
# ordinaires à vitesse maximale faible peuvent compléter les tags de trottoir.
# Les autoroutes et voies rapides restent exclues dans tous les cas. Le mode est
# un fait de TAG, la mesure est une longueur : EPSG:2154 projeté AVANT
# st_length/st_area (la consigne du contrat — ne jamais mesurer en WGS84).
RESEAU_PIETON_DEDIES <- c("footway", "pedestrian", "steps", "path",
                          "living_street", "residential")
RESEAU_PIETON_VOIRIES <- c("primary", "primary_link", "secondary",
                           "secondary_link", "tertiary", "tertiary_link",
                           "unclassified", "residential", "service")
RESEAU_PIETON_MAXSPEED_KMH <- 30L
MODES_RESEAUX_MOBILITE <- list(
  c = c("motorway", "motorway_link", "trunk", "trunk_link", "primary",
        "primary_link", "secondary", "secondary_link", "tertiary",
        "tertiary_link", "unclassified", "residential", "service",
        "living_street"),
  b = c("cycleway"),
  t = c(RESEAU_PIETON_DEDIES, RESEAU_PIETON_VOIRIES)
)

# MODES_RESEAUX_OSM -----------------------------------------------------------
# Les modes LUS par le raw OSM : t/c — le mode `b` (vélo) est alimenté par le
# jeu Geovelo depuis l'issue #230 (ADR-0016, convention de mesure ADR-0032), plus d'extraction maison du b sur
# le pbf (le fragment osm_reseaux ne sert plus qu'aux modes t/c et au
# dénominateur routier de la figure « L'offre cyclable »).
MODES_RESEAUX_OSM <- c("t", "c")

RESTRICTIONS_RESEAU_PIETON <- list(
  foot = c("no", "private"),
  access = c("no", "private", "customers", "restricted")
)

RESTRICTIONS_RESEAU_VOITURE <- list(
  access = c("no", "private", "customers", "restricted", "permit",
             "emergency", "psv"),
  vehicle = c("no", "private", "customers", "restricted", "permit",
              "emergency", "service"),
  motor_vehicle = c("no", "private", "customers", "restricted", "permit",
                    "emergency", "agricultural", "delivery", "forestry"),
  motorcar = c("no", "private", "customers", "restricted", "permit",
               "emergency")
)
EXCLUSIONS_SERVICE_RESEAU_VOITURE <- c(
  "parking_aisle", "driveway", "drive-through", "emergency_access",
  "bus", "voie_de_bus"
)
EXCLUSIONS_BUS_RESEAU_VOITURE <- c("designated", "track")

valeur_tag_reseau <- function(lignes, cle) {
  if (!cle %in% names(lignes)) return(rep(NA_character_, nrow(lignes)))
  valeurs <- tolower(trimws(as.character(lignes[[cle]])))
  valeurs[is.na(lignes[[cle]])] <- NA_character_
  valeurs
}

est_restriction_reseau_pieton <- function(lignes) {
  foot <- valeur_tag_reseau(lignes, "foot")
  access <- valeur_tag_reseau(lignes, "access")
  foot %in% RESTRICTIONS_RESEAU_PIETON$foot |
    access %in% RESTRICTIONS_RESEAU_PIETON$access
}

est_restriction_reseau_voiture <- function(lignes) {
  restriction <- rep(FALSE, nrow(lignes))
  for (cle in names(RESTRICTIONS_RESEAU_VOITURE)) {
    restriction <- restriction |
      valeur_tag_reseau(lignes, cle) %in% RESTRICTIONS_RESEAU_VOITURE[[cle]]
  }
  restriction
}

est_reseau_routier_voiture <- function(lignes) {
  highway <- valeur_tag_reseau(lignes, "highway")
  service <- valeur_tag_reseau(lignes, "service")
  busway <- valeur_tag_reseau(lignes, "busway")
  highway %in% MODES_RESEAUX_MOBILITE$c &
    !est_restriction_reseau_voiture(lignes) &
    !(service %in% EXCLUSIONS_SERVICE_RESEAU_VOITURE) &
    !(busway %in% EXCLUSIONS_BUS_RESEAU_VOITURE)
}

est_reseau_pieton <- function(lignes) {
  highway <- valeur_tag_reseau(lignes, "highway")
  sidewalk <- valeur_tag_reseau(lignes, "sidewalk")
  sidewalk_left <- valeur_tag_reseau(lignes, "sidewalk:left")
  sidewalk_right <- valeur_tag_reseau(lignes, "sidewalk:right")
  foot <- valeur_tag_reseau(lignes, "foot")
  maxspeed <- suppressWarnings(as.numeric(valeur_tag_reseau(lignes, "maxspeed")))

  evidence <- sidewalk %in% c("both", "left", "right", "separate", "yes", "sep") |
    sidewalk_left %in% c("both", "left", "right", "separate", "yes", "sep") |
    sidewalk_right %in% c("both", "left", "right", "separate", "yes", "sep") |
    foot %in% c("yes", "designated", "permissive")
  speed_fallback <- highway %in% RESEAU_PIETON_VOIRIES &
    !is.na(maxspeed) & maxspeed <= RESEAU_PIETON_MAXSPEED_KMH &
    est_reseau_routier_voiture(lignes)

  !est_restriction_reseau_pieton(lignes) &
    (highway %in% RESEAU_PIETON_DEDIES |
       (highway %in% RESEAU_PIETON_VOIRIES & evidence) |
       speed_fallback)
}

# calculer_reseaux_communes ----------------------------------------------------
# Les longueurs réseau t/c COMMUNALES, depuis les lignes OSM et les
# limites communales :
#   1. les deux entrées sont PROJETÉES en EPSG:2154 (Lambert-93) AVANT toute
#      mesure — la consigne du contrat (st_length/st_area ne mesurent jamais
#      en degrés) ;
#   2. chaque ligne est attribuée à LA commune qui contient son CENTROÏDE (le
#      point représentatif — une ligne de frontière tombe dans l'une des deux
#      communes, jamais comptée deux fois ; la longueur totale de la région est
#      conservée, seule la répartition communale est approximée — documenté
#      Méthodes) ;
#   3. par commune × mode : la SOMME des longueurs (km).
# Le mode `b` (vélo) ne s'y trouve PLUS depuis l'issue #230 (ADR-0016) : il est
# alimenté par le jeu Geovelo « Aménagements cyclables » (calculer_reseaux_
# velo_communes) — le pbf reste la source des modes t/c seulement. MODES_
# RESEAUX_OSM déclare les modes lus sur highway (t/c) ; MODES_RESEAUX_MOBILITE
# garde les trois modes (le contrat des 3 détails du payload, agreger_).
# Retour : une table par commune (commune, longueur_t/c en km), triée par
# commune — déterministe. Une commune sans
# ligne attribuée porte 0 (zéro réseau — un fait), jamais une ligne manquante.
# Le seam fusionne ensuite la table b (Geovelo) via fusionner_reseaux_velo_
# communes — la forme complète du contrat est reconstituée AVANT
# agreger_reseaux_territoires.
calculer_reseaux_communes <- function(lignes, limites) {
  if (!inherits(lignes, "sf") || !inherits(limites, "sf")) {
    stop("Réseaux corrompu — les lignes OSM et les limites communales doivent ",
         "être des objets sf.", call. = FALSE)
  }
  if (!"highway" %in% names(lignes)) {
    stop("Réseaux corrompu — la couche des lignes OSM ne porte pas highway.",
         call. = FALSE)
  }
  if (!"code_insee" %in% names(limites)) {
    stop("Réseaux corrompu — les limites communales ne portent pas code_insee.",
         call. = FALSE)
  }

  limites <- limites %>%
    sf::st_transform(2154) %>%
    sf::st_make_valid()
  if (anyDuplicated(limites$code_insee)) {
    stop("Réseaux corrompu — des limites communales en double (code_insee).",
         call. = FALSE)
  }
  limites$aire_m2 <- as.numeric(sf::st_area(sf::st_geometry(limites)))

  lignes <- sf::st_transform(lignes, 2154)
  points <- sf::st_sf(
    osm_id = lignes$osm_id,
    highway = lignes$highway,
    geometry = sf::st_centroid(sf::st_geometry(lignes)),
    crs = 2154
  )
  attribue <- sf::st_join(points, limites[c("code_insee", "aire_m2")],
                          join = sf::st_intersects, left = TRUE)

  longueurs <- lapply(MODES_RESEAUX_OSM, function(mode) {
    lignes_mode <- lignes[lignes$highway %in% MODES_RESEAUX_MOBILITE[[mode]], ]
    if (mode == "t")
      lignes_mode <- lignes_mode[est_reseau_pieton(lignes_mode), , drop = FALSE]
    if (mode == "c")
      lignes_mode <- lignes_mode[est_reseau_routier_voiture(lignes_mode), , drop = FALSE]
    if (nrow(lignes_mode) == 0) {
      tibble::tibble(osm_id = character(),
                     !!paste0("longueur_m_", mode) := numeric())
    } else {
      tibble::tibble(
        osm_id = lignes_mode$osm_id,
        !!paste0("longueur_m_", mode) :=
          as.numeric(sf::st_length(sf::st_geometry(lignes_mode)))
      )
    }
  })
  names(longueurs) <- MODES_RESEAUX_OSM

  d <- sf::st_drop_geometry(attribue)
  for (mode in MODES_RESEAUX_OSM) {
    d <- dplyr::left_join(d, longueurs[[mode]], by = "osm_id")
  }

  d %>%
    dplyr::filter(!is.na(code_insee)) %>%
    dplyr::group_by(commune = code_insee, aire_m2) %>%
    dplyr::summarise(
      longueur_t = sum(longueur_m_t, na.rm = TRUE) / 1000,
      longueur_c = sum(longueur_m_c, na.rm = TRUE) / 1000,
      .groups = "drop"
    ) %>%
    dplyr::arrange(commune)
}

# calculer_reseaux_velo_communes ------------------------------------------------
# Les longueurs réseau `b` (vélo) COMMUNALES depuis la table Geovelo
# NORMALISÉE (la forme de normaliser_amenagements_cyclables — issue #230,
# ADR-0032) et les limites communales. DEUX règles :
#   1. le comptage en GÉOMÉTRIE UNIQUE : un segment contribue sa longueur une
#      seule fois, quel que soit le nombre de directions qu'il sert ;
#   2. l'attribution par le CÔTÉ PORTEUR : pour un segment de frontière (les
#      deux codes communaux diffèrent), la longueur va à la commune dont le
#      côté porte l'aménagement (ame ≠ AUCUN) ; les DEUX côtés porteurs → le
#      côté `d` départage (le tiebreak déterministe). Chaque segment aboutit
#      dans EXACTEMENT une commune — les totaux région/EPCI/département restent
#      la somme des parties communales, zéro double-compte.
# La projection EPSG:2154 précède toute mesure (la consigne du contrat). Retour :
# une table par commune (commune, longueur_b en km), triée par commune —
# déterministe. Une commune sans aménagement
# attribué ne figure pas ici (le zéro est porté par la fusion t/c dans le seam).
calculer_reseaux_velo_communes <- function(amenagements, limites) {
  if (!inherits(amenagements, "sf") || !inherits(limites, "sf")) {
    stop("Réseaux vélo corrompu — les aménagements Geovelo et les limites ",
         "communales doivent être des objets sf.", call. = FALSE)
  }
  requises <- c("ame_d", "ame_g", "code_com_d", "code_com_g")
  manquantes <- setdiff(requises, names(amenagements))
  if (length(manquantes) > 0) {
    stop("Réseaux vélo corrompu — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  if (nrow(amenagements) == 0) {
    stop("Réseaux vélo corrompu — aucune ligne d'aménagement.", call. = FALSE)
  }
  if (!"code_insee" %in% names(limites)) {
    stop("Réseaux vélo corrompu — les limites communales ne portent pas ",
         "code_insee.", call. = FALSE)
  }
  if (anyDuplicated(limites$code_insee)) {
    stop("Réseaux vélo corrompu — des limites communales en double (code_insee).",
         call. = FALSE)
  }
  # un segment sans aménagement des DEUX côtés (AUCUN/AUCUN) est une corruption
  # — vérifié sur le fichier réel : le jeu ne porte aucune ligne « route nue »
  # (research note §7.10bis), jamais une ligne silencieusement perdue
  if (any(amenagements$ame_d == "AUCUN" & amenagements$ame_g == "AUCUN")) {
    stop("Réseaux vélo corrompu — un segment sans aménagement des deux côtés ",
         "(ame AUCUN/AUCUN) — hors contrat du jeu Geovelo.", call. = FALSE)
  }

  limites <- limites %>%
    sf::st_transform(2154) %>%
    sf::st_make_valid()
  limites$aire_m2 <- as.numeric(sf::st_area(sf::st_geometry(limites)))

  seg <- sf::st_transform(amenagements, 2154)
  seg$longueur_m <- as.numeric(sf::st_length(sf::st_geometry(seg)))

  # l'attribution par le côté porteur (ADR-0016) : le côté qui porte
  # l'aménagement gagne ; les deux côtés porteurs → le `d` départage
  seg$commune <- ifelse(
    seg$ame_g != "AUCUN" & seg$ame_d == "AUCUN",
    seg$code_com_g,
    seg$code_com_d
  )

  par_commune <- sf::st_drop_geometry(seg) %>%
    dplyr::group_by(commune) %>%
    dplyr::summarise(longueur_m = sum(longueur_m),
                     .groups = "drop") %>%
    dplyr::left_join(limites[c("code_insee", "aire_m2")],
                     by = c("commune" = "code_insee"))

  if (any(is.na(par_commune$aire_m2))) {
    stop("Réseaux vélo corrompu — un segment attribué à une commune hors ",
         "référentiel.", call. = FALSE)
  }

  par_commune %>%
    dplyr::transmute(
      commune = commune,
      longueur_b = longueur_m / 1000
    ) %>%
    dplyr::arrange(commune)
}

# fusionner_reseaux_velo_communes ------------------------------------------------
# Le seam du mode `b` (issue #230) : la table t/c (OSM) et la table b (Geovelo)
# sont FUSIONNÉES par commune en LA table communale du contrat — les quatre
# colonnes que agreger_reseaux_territoires consomme (la forme reste, la source
# du b change, ADR-0032). Une commune présente dans
# une seule des deux tables porte 0 sur l'autre famille (zéro réseau — un fait,
# jamais une ligne manquante). Retour : commune × les trois mesures, triée par
# commune — déterministe.
fusionner_reseaux_velo_communes <- function(reseaux_communes, velo_communes) {
  requises <- c("commune", "longueur_t", "longueur_c")
  manquantes <- setdiff(requises, names(reseaux_communes))
  if (length(manquantes) > 0) {
    stop("Réseaux corrompu — la table t/c ne porte pas les colonnes requises : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  manquantes_b <- setdiff(c("commune", "longueur_b"),
                          names(velo_communes))
  if (length(manquantes_b) > 0) {
    stop("Réseaux vélo corrompu — la table b ne porte pas les colonnes ",
         "requises : ", paste(manquantes_b, collapse = ", "), ".", call. = FALSE)
  }

  dplyr::full_join(reseaux_communes, velo_communes, by = "commune") %>%
    dplyr::mutate(
      longueur_b = dplyr::coalesce(.data$longueur_b, 0),
      longueur_t = dplyr::coalesce(.data$longueur_t, 0),
      longueur_c = dplyr::coalesce(.data$longueur_c, 0)
    ) %>%
    dplyr::select(commune, longueur_t, longueur_b, longueur_c) %>%
    dplyr::arrange(commune)
}

