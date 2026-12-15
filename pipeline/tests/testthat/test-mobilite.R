# test-mobilite ----------------------------------------------------------------
# Les lecteurs, normaliseurs et builders communaux de la mobilité (#1363) :
# voitures/ménage, réseaux OSM et Geovelo, offre TC (spine AEDAR), bornes,
# stationnement, ravitaillement et offre cyclable. Les agrégations v1, les
# vintages de thème et le seam de publication ont été retirés avec #1363 PR5 ;
# les agrégats et formes v2 sont couverts par test-agregats-mobilite-pr1.R et
# test-ressources-*-v2.R.

# L'étage demande/réseaux (issue #139) ---------------------------------------
# Les tests unitaires de la demande (voitures par ménage, RP exploitation
# principale — le code de table épinglé LOG T12) et des réseaux (longueur /
# densité par mode t/b/c, OSM — projection EPSG:2154 avant toute mesure). Le
# fixture de la demande est une forme RÉDUITE mais fidèle de l'extraction du
# cube DS_RP_LOGEMENT_PRINC (les comptes DWELLINGS × CARS par commune) ; le
# fixture des réseaux est un EXtrait OSM MINUSCULE (le motif 3 communes du
# contrat — quelques lignes highway=* sur 3 polygones, projetées en EPSG:2154
# comme le vrai extract).

# fixture_voitures_mini -------------------------------------------------------
# Les comptes voitures/ménage de 4 communes (la forme que lire_voitures_communes
# persiste) : menages_total (DWELLINGS, CARS=_T), menages_sans_voiture (CARS=C0),
# menages_une_voiture (CARS=C1) et menages_deux_plus (CARS=C_GE2) — les TROIS
# parties depuis l'issue #368. Des comptes simples pour des parts calculables à
# la main (les trois parts somment à 1 par construction) :
#   22001 : 100 ménages, 10 sans (0.1), 70 avec 1 (0.7), 20 avec 2+ (0.2)
#   22002 : 300 ménages, 60 sans (0.2), 150 avec 1 (0.5), 90 avec 2+ (0.3)
#   29001 : 200 ménages, 80 sans (0.4), 80 avec 1 (0.4), 40 avec 2+ (0.2)
#   29002 : 400 ménages, 100 sans (0.25), 60 avec 1 (0.15), 240 avec 2+ (0.6)
fixture_voitures_mini <- function() {
  tibble::tribble(
    ~commune, ~menages_total, ~menages_sans_voiture, ~menages_une_voiture,
    ~menages_deux_plus,
    "22001", 100, 10, 70, 20,
    "22002", 300, 60, 150, 90,
    "29001", 200, 80, 80, 40,
    "29002", 400, 100, 60, 240
  )
}

test_that("calculer_voitures_communes : les TROIS parts (0 / 1 / 2+) par commune (le miroir de la demande)", {
  v <- calculer_voitures_communes(fixture_voitures_mini())

  # une ligne par commune, la forme : identité + le poids (ménages) + les trois
  # parts (sans voiture / une voiture / 2+) — des fractions dans [0, 1]
  expect_equal(nrow(v), 4)
  expect_named(v, c("commune", "menages", "part_sans_voiture",
                    "part_une_voiture", "part_deux_plus"))
  lire <- function(commune) v[v$commune == commune, ]
  expect_equal(lire("22001")$part_sans_voiture, 0.1)
  expect_equal(lire("22001")$part_une_voiture, 0.7)
  expect_equal(lire("22001")$part_deux_plus, 0.2)
  expect_equal(lire("22002")$part_sans_voiture, 0.2)
  expect_equal(lire("22002")$part_une_voiture, 0.5)
  expect_equal(lire("22002")$part_deux_plus, 0.3)
  expect_equal(lire("29001")$part_sans_voiture, 0.4)
  expect_equal(lire("29001")$part_une_voiture, 0.4)
  expect_equal(lire("29001")$part_deux_plus, 0.2)
  expect_equal(lire("29002")$part_sans_voiture, 0.25)
  expect_equal(lire("29002")$part_une_voiture, 0.15)
  expect_equal(lire("29002")$part_deux_plus, 0.6)
  # les trois parts SOMMENT à 1 (la dimension CARS partitionne les ménages —
  # issue #368 : la catégorie du milieu C1 est publiée, plus jamais un total
  # qui ne ferme pas)
  for (commune in v$commune) {
    expect_equal(sum(v$part_sans_voiture[v$commune == commune] +
                       v$part_une_voiture[v$commune == commune] +
                       v$part_deux_plus[v$commune == commune]), 1,
                 info = commune)
  }
  # le poids de l'agrégation : le nombre de ménages (la moyenne pondérée par
  # les ménages, jamais une moyenne de parts)
  expect_equal(lire("22001")$menages, 100)
  expect_true(all(v$part_sans_voiture >= 0 & v$part_sans_voiture <= 1))
  # déterministe : trié par commune
  expect_true(!is.unsorted(v$commune))
})

# fixture_reseaux_mini --------------------------------------------------------
# L'extrait OSM MINUSCULE du motif 3 communes (le contrat, testing note) : trois
# polygones communaux carrés de 2 km de côté (4 km²) en EPSG:2154 — Lambert-93,
# comme le vrai extract — et sept lignes highway=* dont les longueurs se
# calculent à la main. Le motif exerce le mapping des modes (c/b/t), l'inclusion
# de path, l'exclusion de track, et l'attribution par centroïde :
#   L1 residential  (0,0)-(2000,0)        2 000 m → 22001 (c)
#   L2 cycleway     (500,500)-(1500,500)  1 000 m → 22001 (b)
#   L3 footway      (100,100)-(100,900)     800 m → 22001 (t)
#   L4 residential  (2000,0)-(4000,0)     2 000 m → 22002 (c)
#   L7 service      (2100,1500)-(3900,1500) 1 800 m → 22002 (c)
#   L5 path         (500,2500)-(1500,2500) 1 000 m → 29001 (t)
#   L6 track        (500,3000)-(1500,3000) 1 000 m → 29001 (EXCLU)
fixture_limites_mini <- function() {
  sf::st_sf(
    code_insee = c("22001", "22002", "29001"),
    geometry = sf::st_sfc(
      sf::st_polygon(list(rbind(c(0, 0), c(2000, 0), c(2000, 2000),
                                c(0, 2000), c(0, 0)))),
      sf::st_polygon(list(rbind(c(2000, 0), c(4000, 0), c(4000, 2000),
                                c(2000, 2000), c(2000, 0)))),
      sf::st_polygon(list(rbind(c(0, 2000), c(2000, 2000), c(2000, 4000),
                                c(0, 4000), c(0, 2000))))
    ),
    crs = 2154
  )
}

fixture_lignes_mini <- function() {
  sf::st_sf(
    osm_id = c(101L, 102L, 103L, 104L, 105L, 106L, 107L),
    highway = c("residential", "cycleway", "footway", "residential",
                "path", "track", "service"),
    geometry = sf::st_sfc(
      sf::st_linestring(rbind(c(0, 0), c(2000, 0))),
      sf::st_linestring(rbind(c(500, 500), c(1500, 500))),
      sf::st_linestring(rbind(c(100, 100), c(100, 900))),
      sf::st_linestring(rbind(c(2000, 0), c(4000, 0))),
      sf::st_linestring(rbind(c(500, 2500), c(1500, 2500))),
      sf::st_linestring(rbind(c(500, 3000), c(1500, 3000))),
      sf::st_linestring(rbind(c(2100, 1500), c(3900, 1500)))
    ),
    crs = 2154
  )
}

fixture_lignes_reseaux_canon <- function() {
  highways <- c(
    "footway", "residential", "primary", "trunk", "residential", "primary",
    "residential", "service", "service", "residential", "primary", "service",
    "primary", "service", "busway", "residential", "residential", "primary"
  )
  n <- length(highways)
  sf::st_sf(
    osm_id = as.character(seq_len(n)),
    highway = highways,
    foot = c(
      rep(NA_character_, 6), "no", rep(NA_character_, 10), NA_character_
    ),
    access = c(
      rep(NA_character_, 9), "private", "no", "destination", rep(NA_character_, 4),
      "customers", "destination"
    ),
    vehicle = rep(NA_character_, n),
    motor_vehicle = c(
      rep(NA_character_, 15), "permit", NA_character_, NA_character_
    ),
    motorcar = rep(NA_character_, n),
    busway = c(
      rep(NA_character_, 12), "lane", "designated", rep(NA_character_, 4)
    ),
    service = c(
      rep(NA_character_, 7), "parking_aisle", "driveway", rep(NA_character_, 9)
    ),
    maxspeed = c(
      NA_character_, "30", "30", "30", "50", "50", "30", "20", NA_character_,
      rep(NA_character_, 8), "30"
    ),
    sidewalk = c(
      rep(NA_character_, 5), "both", rep(NA_character_, 12)
    ),
    geometry = sf::st_sfc(
      lapply(seq_len(n), function(i) {
        sf::st_linestring(rbind(c(i * 100, 0), c(i * 100, 100)))
      }),
      crs = 2154
    )
  )
}

fixture_limites_reseaux_canon <- function() {
  sf::st_sf(
    code_insee = "22001",
    geometry = sf::st_sfc(sf::st_polygon(list(rbind(
      c(-100, -100), c(2000, -100), c(2000, 200), c(-100, 200), c(-100, -100)
    ))), crs = 2154)
  )
}

# fixture_amenagements_velo_mini -------------------------------------------------
# La table Geovelo NORMALISÉE MINUSCULE du motif 3 communes (le même motif que
# fixture_limites_mini : trois polygones de 2 km × 2 km = 4 km² en EPSG:2154) :
# sept segments dont les longueurs se calculent à la main. Le motif exerce les
# DEUX règles du contrat :
#   S1 (500,500)-(2500,500) 2 000 m   d=g=22001, PISTE, AUCUN,   BIDIRECTIONNEL → 22001 ×1
#   S2 (500,1000)-(1500,1000) 1 000 m d=g=22001, PISTE, AUCUN,   UNIDIRECTIONNEL → 22001 ×1
#   S3 (2000,300)-(2000,1500) 1 200 m d=22001 g=22002, BANDE, AUCUN → le d porte → 22001
#   S4 (2000,600)-(2000,1700) 1 100 m d=22001 g=22002, AUCUN, PISTE → le g porte → 22002
#   S5 (2000,100)-(2000,500)  400 m   d=22001 g=22002, BANDE, PISTE → les deux → d départage → 22001
#   S6 (500,2500)-(1500,2500) 1 000 m d=g=29001, VOIE VERTE, AUCUN, sens NA → 29001 ×1
#   S7 (500,1500)-(1500,1500) 1 000 m d=g=22001, AUTRE, AUCUN, sens NA → 22001 ×1
# Totaux attendus : 22001 = 2 + 1 + 1,2 + 0,4 + 1 = 5,6 km ; 22002 = 1,1 km ;
# 29001 = 1,0 km ; région = 7,7 km = la somme des contributions (zéro
# double-compte).
fixture_amenagements_velo_mini <- function() {
  sf::st_sf(
    id_local = c("S1", "S2", "S3", "S4", "S5", "S6", "S7"),
    code_com_d = c("22001", "22001", "22001", "22001", "22001", "29001", "22001"),
    code_com_g = c("22001", "22001", "22002", "22002", "22002", "29001", "22001"),
    ame_d = c("PISTE CYCLABLE", "PISTE CYCLABLE", "BANDE CYCLABLE", "AUCUN",
              "BANDE CYCLABLE", "VOIE VERTE", "AUTRE"),
    ame_g = c("AUCUN", "AUCUN", "AUCUN", "PISTE CYCLABLE", "PISTE CYCLABLE",
              "AUCUN", "AUCUN"),
    sens_d = c("BIDIRECTIONNEL", "UNIDIRECTIONNEL", "UNIDIRECTIONNEL",
               NA, NA, NA, NA),
    sens_g = c("BIDIRECTIONNEL", "UNIDIRECTIONNEL", NA, NA, NA, NA, NA),
    geometry = sf::st_sfc(
      sf::st_linestring(rbind(c(500, 500), c(2500, 500))),
      sf::st_linestring(rbind(c(500, 1000), c(1500, 1000))),
      sf::st_linestring(rbind(c(2000, 300), c(2000, 1500))),
      sf::st_linestring(rbind(c(2000, 600), c(2000, 1700))),
      sf::st_linestring(rbind(c(2000, 100), c(2000, 500))),
      sf::st_linestring(rbind(c(500, 2500), c(1500, 2500))),
      sf::st_linestring(rbind(c(500, 1500), c(1500, 1500)))
    ),
    crs = 2154
  )
}

test_that("calculer_reseaux_communes : longueurs par mode, EPSG:2154 projeté avant la mesure", {
  res <- calculer_reseaux_communes(fixture_lignes_mini(), fixture_limites_mini())

  # une ligne par commune, la forme : identité + surface + longueurs (km).
  # Depuis l'issue #230 (ADR-0016), le mode `b` n'est PLUS
  # lu sur le raw OSM (highway=cycleway — la ligne L2 du fixture est ignorée) :
  # il vient du jeu Geovelo (calculer_reseaux_velo_communes, fusionné par le
  # seam) — la table t/c ne porte que t et c.
  expect_equal(nrow(res), 3)
  expect_named(res, c("commune", "aire_m2", "longueur_t", "longueur_c"))
  lire <- function(commune) res[res$commune == commune, ]

  # 22001 : c = L1 (2 000 m), t = L1 + L3 (2 800 m) ; L2 (cycleway) est
  # IGNORÉE — le mode b ne se lit plus sur OSM ; surface 4 km²
  expect_equal(lire("22001")$aire_m2, 4e6)
  expect_equal(lire("22001")$longueur_c, 2.0)
  expect_equal(lire("22001")$longueur_t, 2.8)
  # 22002 : c = L4 + L7 (2 000 + 1 800 m) ; t = L4 (2 000 m)
  expect_equal(lire("22002")$longueur_c, 3.8)
  expect_equal(lire("22002")$longueur_t, 2.0)
  # 29001 : path est inclus dans le réseau piéton ; track reste exclu (un fait,
  # jamais une ligne manquante), surface portée
  expect_equal(lire("29001")$longueur_c, 0)
  expect_equal(lire("29001")$longueur_t, 1.0)
  expect_equal(lire("29001")$aire_m2, 4e6)
  # la longueur totale de la région est conservée : 2 + 3.8 km de c, 2.8 + 2 + 1 km de t
  expect_equal(sum(res$longueur_c), 5.8)
  expect_equal(sum(res$longueur_t), 5.8)
  # déterministe : trié par commune
  expect_true(!is.unsorted(res$commune))
})

test_that("calculer_reseaux_communes : les dénégations explicites retirent un path du réseau piéton", {
  lignes <- fixture_lignes_mini()
  lignes$foot <- NA_character_
  lignes$access <- NA_character_
  lignes$foot[lignes$highway == "path"] <- "no"

  res <- calculer_reseaux_communes(lignes, fixture_limites_mini())

  expect_equal(res$longueur_t[res$commune == "29001"], 0)
})

test_that("calculer_reseaux_communes : canonical walking and car contracts", {
  lignes <- fixture_lignes_reseaux_canon()
  limites <- fixture_limites_reseaux_canon()
  res <- calculer_reseaux_communes(lignes, limites)

  # t: footway, residential ways, low-speed ordinary roads, explicit sidewalk,
  # and a destination-speed road; motorway/trunk classes, denied access,
  # parking/driveway services, and a customer-only road do not add walking.
  expect_equal(res$longueur_t[res$commune == "22001"], 0.7)
  # c: every eligible OSM way contributes once.  The one-way residential way
  # is 100 m, not 200 m; the separately mapped trunk remains infrastructure.
  expect_equal(res$longueur_c[res$commune == "22001"], 0.9)

  one_way <- lignes[2, , drop = FALSE]
  one_way_result <- calculer_reseaux_communes(one_way, limites)
  expect_equal(one_way_result$longueur_c[one_way_result$commune == "22001"], 0.1)
})

# Le mode `b` (vélo) depuis le jeu Geovelo (issue #230, ADR-0032)
# =============================================================================
# Les tests unitaires du builder calculer_reseaux_velo_communes : la table
# communale du mode `b` depuis la table Geovelo NORMALISÉE (la forme que
# normaliser_amenagements_cyclables livre — le sf EPSG:4326 breton aux clés COG
# 2025), avec les DEUX règles du contrat :
#   - le comptage en GÉOMÉTRIE UNIQUE : un segment contribue sa longueur une
#     seule fois, quel que soit le nombre de directions qu'il sert ;
#   - l'attribution par le CÔTÉ PORTEUR : pour un segment de frontière (les
#     deux codes diffèrent), la longueur va à la commune dont le côté porte
#     l'aménagement (ame ≠ AUCUN) ; les deux côtés porteurs → le côté `d`
#     départage. Chaque segment aboutit dans EXACTEMENT une commune — le total
#     de la région est la somme des communes, zéro double-compte.
# La sortie alimente l'agrégat `agregats_reseaux` (fusion avec la table t/c) —
# la forme (commune, longueur_b en km) est celle du contrat.

test_that("calculer_reseaux_velo_communes : longueur géométrique unique, attribution par le côté porteur", {
  res <- calculer_reseaux_velo_communes(fixture_amenagements_velo_mini(),
                                        fixture_limites_mini())

  # une ligne par commune, la forme du contrat : commune, longueur_b en km
  expect_equal(nrow(res), 3)
  expect_named(res, c("commune", "longueur_b"))
  lire <- function(commune) res[res$commune == commune, ]

  # 22001 : S1 bidirectionnel (2 km) + S2 unidirectionnel (1 km) +
  # S3 (frontière, le d porte : 1,2 km) + S5 (frontière, les deux portent → d
  # départage : 0,4 km) + S7 (AUTRE, sens NA : 1 km) = 5,6 km ; surface 4 km²
  expect_equal(lire("22001")$longueur_b, 5.6)
  # 22002 : S4 (frontière, le g porte : 1,1 km)
  expect_equal(lire("22002")$longueur_b, 1.1)
  # 29001 : S6 (voie verte, sens NA : 1 km)
  expect_equal(lire("29001")$longueur_b, 1.0)
  # la longueur totale de la région = la somme des contributions (ZÉRO
  # double-compte — chaque segment aboutit dans exactement une commune)
  expect_equal(sum(res$longueur_b), 5.6 + 1.1 + 1.0)
  # déterministe : trié par commune
  expect_true(!is.unsorted(res$commune))
})

test_that("calculer_reseaux_velo_communes : la géométrie unique ignore la direction", {
  # une piste bidirectionnelle de 2 km → 2 km : la direction ne multiplie plus
  # la longueur physique du segment (ADR-0032)
  bidir <- sf::st_sf(
    id_local = "B1", code_com_d = "22001", code_com_g = "22001",
    ame_d = "PISTE CYCLABLE", ame_g = "AUCUN",
    sens_d = "BIDIRECTIONNEL", sens_g = NA_character_,
    geometry = sf::st_sfc(sf::st_linestring(rbind(c(0, 0), c(2000, 0)))),
    crs = 2154
  )
  res <- calculer_reseaux_velo_communes(bidir, fixture_limites_mini())
  expect_equal(res$longueur_b[res$commune == "22001"], 2.0)

  # une piste UNIdirectionnelle de 2 km → 2 km
  unidir <- bidir
  unidir$sens_d <- "UNIDIRECTIONNEL"
  res2 <- calculer_reseaux_velo_communes(unidir, fixture_limites_mini())
  expect_equal(res2$longueur_b[res2$commune == "22001"], 2.0)

  # un sens non renseigné (NA — la quasi-totalité du fichier réel) compte 1×
  na <- bidir
  na$sens_d <- NA_character_
  res3 <- calculer_reseaux_velo_communes(na, fixture_limites_mini())
  expect_equal(res3$longueur_b[res3$commune == "22001"], 2.0)
})

test_that("calculer_reseaux_velo_communes : l'attribution par le CÔTÉ PORTEUR (ADR-0016), le d départage", {
  limites <- fixture_limites_mini()
  segment <- function(code_d, code_g, ame_d, ame_g) {
    sf::st_sf(
      id_local = "B", code_com_d = code_d, code_com_g = code_g,
      ame_d = ame_d, ame_g = ame_g,
      sens_d = NA_character_, sens_g = NA_character_,
      geometry = sf::st_sfc(sf::st_linestring(rbind(c(2000, 500), c(2000, 1500)))),
      crs = 2154
    )
  }

  # le côté d porte seul (ame_d ≠ AUCUN, ame_g = AUCUN) → la commune du d
  res <- calculer_reseaux_velo_communes(
    segment("22001", "22002", "PISTE CYCLABLE", "AUCUN"), limites)
  expect_equal(res$commune, "22001")
  expect_equal(res$longueur_b, 1.0)
  # le côté g porte seul → la commune du g
  res <- calculer_reseaux_velo_communes(
    segment("22001", "22002", "AUCUN", "PISTE CYCLABLE"), limites)
  expect_equal(res$commune, "22002")
  expect_equal(res$longueur_b, 1.0)
  # les DEUX côtés portent → le d départage (le tiebreak déterministe)
  res <- calculer_reseaux_velo_communes(
    segment("22001", "22002", "BANDE CYCLABLE", "PISTE CYCLABLE"), limites)
  expect_equal(res$commune, "22001")
  expect_equal(res$longueur_b, 1.0)
  # un segment NON-frontière (les deux codes identiques) va à SA commune, quel
  # que soit le côté qui porte
  res <- calculer_reseaux_velo_communes(
    segment("29001", "29001", "AUCUN", "VOIE VERTE"), limites)
  expect_equal(res$commune, "29001")
})

test_that("calculer_reseaux_velo_communes : la projection EPSG:2154 précède toute mesure (l'entrée WGS84 mesure juste)", {
  # les MÊMES segments en WGS84 (le crs du lecteur — le normaliseur livre le sf
  # en EPSG:4326) : le builder projette AVANT st_length — les longueurs restent
  # en mètres
  lignes <- sf::st_transform(fixture_amenagements_velo_mini(), 4326)
  limites <- sf::st_transform(fixture_limites_mini(), 4326)

  res <- calculer_reseaux_velo_communes(lignes, limites)
  lire <- function(commune) res[res$commune == commune, ]
  expect_equal(lire("22001")$longueur_b, 5.6)
  expect_equal(lire("22002")$longueur_b, 1.1)
  expect_equal(round(lire("29001")$longueur_b, 3), 1.0)
})

test_that("calculer_reseaux_velo_communes : un input corrompu s'arrête bruyamment", {
  # une colonne requise manquante nomme la colonne fautive
  defectueux <- fixture_amenagements_velo_mini()
  defectueux$ame_g <- NULL
  expect_error(calculer_reseaux_velo_communes(defectueux, fixture_limites_mini()),
               "ame_g")
  defectueux <- fixture_amenagements_velo_mini()
  defectueux$code_com_d <- NULL
  expect_error(calculer_reseaux_velo_communes(defectueux, fixture_limites_mini()),
               "code_com_d")
  # un segment sans aménagement des DEUX côtés (AUCUN/AUCUN) est une corruption
  # — le fichier réel n'en porte aucune (vérifié §7.10bis), jamais une ligne
  # silencieusement perdue
  defectueux <- fixture_amenagements_velo_mini()
  defectueux$ame_d[1] <- "AUCUN"
  defectueux$ame_g[1] <- "AUCUN"
  expect_error(calculer_reseaux_velo_communes(defectueux, fixture_limites_mini()),
               "AUCUN")
  # des limites sans code_insee sont refusées
  expect_error(calculer_reseaux_velo_communes(
    fixture_amenagements_velo_mini(),
    sf::st_drop_geometry(fixture_limites_mini())), "sf")
  # un fichier vide est une corruption
  vide <- fixture_amenagements_velo_mini()[0, ]
  expect_error(calculer_reseaux_velo_communes(vide, fixture_limites_mini()),
               "aucune ligne")
})

# fusionner_reseaux_velo_communes -----------------------------------------------
# Le seam du mode `b` : la table t/c (OSM) et la table b (Geovelo) sont
# FUSIONNÉES par commune en la table communale du contrat (les quatre
# colonnes que l'agrégat reseaux consomme — la forme reste, la source du b
# change). Une commune sans aménagement Geovelo porte b = 0 (zéro réseau —
# un fait, jamais une ligne manquante) ; une commune présente dans le b mais
# absente du t/c (impossible en pratique — tout le monde a des routes) porte
# t/c = 0.

test_that("fusionner_reseaux_velo_communes : la table b s'intègre à la table t/c en la table complète", {
  tc <- tibble::tibble(
    commune = c("22001", "22002", "29001"),
    aire_m2 = c(4e6, 4e6, 4e6),
    longueur_t = c(0.8, 0, 0), longueur_c = c(2.0, 3.8, 0)
  )
  velo <- tibble::tibble(
    commune = c("22001", "22002"),
    aire_m2 = c(4e6, 4e6),
    longueur_b = c(5.6, 1.1)
  )

  res <- fusionner_reseaux_velo_communes(tc, velo)

  # la forme du contrat : t/c du OSM, b du Geovelo
  expect_named(res, c("commune", "longueur_t", "longueur_b", "longueur_c"))
  expect_equal(nrow(res), 3)
  lire <- function(commune) res[res$commune == commune, ]
  expect_equal(lire("22001")$longueur_b, 5.6)
  expect_equal(lire("22001")$longueur_t, 0.8)
  # 29001 : SANS aménagement Geovelo → b = 0 (un fait, jamais une ligne
  # manquante — l'invariant du zéro réseau)
  expect_equal(lire("29001")$longueur_b, 0)
  # déterministe : trié par commune
  expect_true(!is.unsorted(res$commune))
})

# =============================================================================
# Le sous-bloc « L'offre de mobilité alternative » (issue #140)
# =============================================================================
# Les tests unitaires du sous-bloc : les contrats des fragments du manifeste
# (korrigo GTFS, bornes-recharges, stationnement-velo), les normaliseurs (les
# arrêts GTFS stops.txt, le spine d'adresses AEDAR, les bornes IRVE, le hub
# vélo), les builders COMMUNAUX
# (la part des bâtiments à 500 m d'un arrêt — la vraie part, jamais une part
# de superficie, la correction de la première passe ; les stations IRVE ; le
# millésime le plus récent du hub) et l'agrégation aux quatre niveaux (la
# règle du thème : la moyenne pondérée par les bâtiments pour une part, la
# SOMME pour un compte, Σ places ÷ Σ population pour un taux — jamais une
# moyenne de valeurs communales).
#
# La correction (première passe rejetée) :
#   - Bug 1 — la SOURCE des arrêts : les arrêts viennent du stops.txt de la
#     base GTFS Korrigo (27 297 arrêts, dont 2 919 STAR), PAS de
#     mobibreizh-stops (24 380 arrêts SANS le réseau STAR — un constat de
#     qualité de la donnée, documenté dans le fragment korrigo). Le
#     normaliseur lit donc le format GTFS (stop_id, stop_lat, stop_lon), plus
#     jamais la paire « lat, lon » de mobibreizh.
#   - Bug 2 — la MÉTHODE : la part est la fraction des BÂTIMENTS de la commune
#     (le spine d'adresses AEDAR, reprojeté EPSG:2154) à moins
#     de 500 m à vol d'oiseau d'un arrêt GTFS — jamais la part de la
#     SUPERFICIE communale (qui diverge massivement dans les communes denses :
#     Rennes superficie 0,40 vs bâtiments 0,996). La couche bâtiments porte
#     code_commune_insee : plus de jointure spatiale aux polygones communaux —
#     communes-france disparaît du manifeste.
# Le vocabulaire (CONTEXT.md) : « L'offre de mobilité alternative », « Offre
# TC », « Bornes de recharge », « Stationnement vélo ».

# MANIFEST_KORRIGO -----------------------------------------------------

test_that("MANIFEST_KORRIGO : la base GTFS Korrigo — les arrêts (stops.txt), ODbL", {
  frag <- MANIFEST_KORRIGO

  # le fragment porte UNE source — la base GTFS Korrigo, dont le stops.txt
  # (27 297 arrêts, la fédération complète incluant le réseau STAR de Rennes)
  # est LA source des arrêts. mobibreizh-stops est ABSENT : il ne porte aucun
  # arrêt STAR (constat de qualité de la donnée, documenté dans la note).
  expect_equal(nrow(frag), 1L)
  expect_equal(frag$id, "korrigo")
  expect_equal(frag$fichier, "korrigo-gtfs.zip")
  expect_equal(frag$licence, "odbl")
  expect_equal(frag$mode, "cron")
  expect_equal(frag$type, "fichier")
  # la note documente la décision de source : le stops.txt GTFS est autoritaire
  # sur mobibreizh-stops (l'absence STAR)
  expect_match(frag$note, "stops\\.txt")
  expect_match(frag$note, "mobibreizh")
  expect_match(frag$note, "STAR")
  expect_true(verifier_contrat_mobilite_korrigo(frag))
})

# MANIFEST_BORNES ------------------------------------------------------

test_that("MANIFEST_BORNES : le fichier consolidé IRVE, Licence Ouverte, vintage verrouillé", {
  frag <- MANIFEST_BORNES

  expect_equal(nrow(frag), 1L)
  expect_equal(frag$id, "bornes-recharges")
  expect_equal(frag$fichier, "bornes-recharges.csv")
  expect_equal(frag$licence, "lov2")
  # la référence est le rafraîchissement verrouillé du contrat thème (2026-07-28),
  # la publication le traitement ODS de l'export (2026-08-04)
  expect_equal(frag$date_reference, "2026-07-28")
  expect_equal(frag$date_publication, "2026-08-04")
  expect_true(verifier_contrat_mobilite_bornes(frag))
})

# MANIFEST_STATIONNEMENT_VELO ------------------------------------------

test_that("MANIFEST_STATIONNEMENT_VELO : le hub Ecolab pris tel quel, ODbL", {
  frag <- MANIFEST_STATIONNEMENT_VELO

  expect_equal(nrow(frag), 1L)
  expect_equal(frag$id, "stationnement-velo")
  expect_equal(frag$fichier, "stationnement-velo-commune.csv")
  expect_equal(frag$licence, "odbl")  # producteur OSM (ADR-0001)
  # l'annuel du hub (2022-2025) ; la référence est la mesure la plus récente
  # (2025-01-01), la publication la mise en ligne du fichier (2026-02-03)
  expect_equal(frag$vintage, "2022-2025")
  expect_equal(frag$date_reference, "2025-01-01")
  expect_equal(frag$date_publication, "2026-02-03")
  expect_true(verifier_contrat_mobilite_stationnement_velo(frag))
})

test_that("normaliser_stops_gtfs : la base GTFS stops.txt, les coordonnées numérisées", {
  # une forme RÉDUITE mais fidèle du stops.txt GTFS (la fédération Korrigo) :
  # stop_id (le préfixe réseau — STAR pour Rennes), stop_lat, stop_lon
  brut <- tibble::tibble(
    stop_id = c("STAR:ST:AUTO$1", "QUB:ST:AUTO$2", "ARBUS:ST:AUTO$3"),
    stop_code = c("1", "2", "3"),
    stop_name = c("Villejean-Université", "Centre", "Kergoat"),
    stop_lat = c(48.1221, 47.997, 48.4658),
    stop_lon = c(-1.7063, -4.1, -4.2426),
    location_type = c("0", "0", "0")
  )

  table <- normaliser_stops_gtfs(brut)

  # la forme du calcul : stop_id + coordonnées numériques, trié par stop_id
  # (ARBUS < QUB < STAR — le tri par id, jamais l'ordre du fichier)
  expect_named(table, c("stop_id", "stop_lat", "stop_lon"))
  expect_equal(nrow(table), 3)
  expect_type(table$stop_lat, "double")
  expect_equal(table$stop_id, c("ARBUS:ST:AUTO$3", "QUB:ST:AUTO$2",
                                "STAR:ST:AUTO$1"))
  expect_equal(table$stop_lat[1], 48.4658)   # ARBUS — Kergoat
  expect_equal(table$stop_lon[3], -1.7063)   # STAR — Villejean-Université
  expect_true(!is.unsorted(table$stop_id))
})

test_that("normaliser_stops_gtfs : un input corrompu s'arrête bruyamment", {
  # une colonne requise manquante nomme la colonne fautive
  expect_error(normaliser_stops_gtfs(tibble::tibble(stop_id = "x")), "stop_lat")

  # des coordonnées non numériques sont une corruption (jamais une NA
  # silencieuse)
  expect_error(
    normaliser_stops_gtfs(tibble::tibble(
      stop_id = "x", stop_lat = "abc", stop_lon = "1")),
    "numé"
  )

  # un fichier vide est une corruption
  expect_error(
    normaliser_stops_gtfs(tibble::tibble(
      stop_id = character(), stop_lat = numeric(), stop_lon = numeric())),
    "aucune ligne"
  )
})

# normaliser_bornes_recharges ----------------------------------------------------

test_that("normaliser_bornes_recharges : une ligne par point de charge, le code commune conservé", {
  brut <- tibble::tibble(
    code_insee_commune = c("29011", "29011", "22001", NA, "22100"),
    id_station_itinerance = c("FR1", "FR1", "FR2", "FR3", "FR4")
  )

  table <- normaliser_bornes_recharges(brut)

  # la forme du calcul : le code commune (NA pour les lignes mal
  # géolocalisées — un caveat SOURCE documenté, jamais une corruption) et la
  # station. Le comptage des stations distinctes est l'affaire du builder.
  expect_named(table, c("code_insee_commune", "id_station_itinerance"))
  expect_equal(nrow(table), 5)
  expect_true(all(is.na(table$code_insee_commune[4])))
  # un code hors format COG est une corruption
  expect_error(normaliser_bornes_recharges(tibble::tibble(
    code_insee_commune = "ABC", id_station_itinerance = "FR1")), "COG")
})

# normaliser_stationnement_velo ---------------------------------------------------

test_that("normaliser_stationnement_velo : une ligne par (commune × millésime), le taux recomposé", {
  brut <- tibble::tibble(
    date_mesure = c("2024-01-01", "2024-01-01", "2024-01-01", "2024-01-01",
                    "2025-01-01", "2025-01-01", "2025-01-01", "2025-01-01"),
    geocode_commune = rep(c("29011", "22001"), each = 4),
    type_accroche = rep(c("roue", "cadre", "cadre et roue", "sans accroche"), 2),
    numerateur = c(10, 5, 2, 1, 30, 10, 5, 4),
    denominateur = c(1000, 1000, 1000, 1000, 2000, 2000, 2000, 2000)
  )

  table <- normaliser_stationnement_velo(brut)

  # une ligne par (commune × millésime), les places sommées sur les quatre
  # types d'accroche, le taux recomposé (Σ places ÷ population × 1 000)
  expect_named(table, c("geocode_commune", "annee", "places", "population",
                        "places_1000"))
  expect_equal(nrow(table), 2)
  expect_equal(table$places[table$geocode_commune == "29011" &
                            table$annee == "2024"], 18)
  expect_equal(table$places[table$geocode_commune == "22001" &
                            table$annee == "2025"], 49)
  expect_equal(table$places_1000[table$geocode_commune == "22001" &
                                 table$annee == "2025"], 49 / 2000 * 1000)
})

# fixture_batiments_spatiale ------------------------------------------------------
# Le FIXTURE SPATIAL SYNTHÉTIQUE du calcul d'offre TC CORRIGÉ (la vraie part
# des bâtiments — la décision de distance testée à l'unité, sans les 27 297
# arrêts réels) : la couche bâtiments (POINT EPSG:2154, code_commune_insee) et
# les arrêts GTFS (WGS84) qui les servent. L'arrêt unique est posé sur le
# point 2154 (400000, 6780000) — sa paire WGS84 exacte (lon -1.0282079342,
# lat 48.0514967135) est celle que le normaliseur GTFS lit. Les distances
# bâtiments → arrêt (calculées à la main en 2154) : 0 / 300 / 800 / 1 500 m
# pour 22001, 71 / 100 m pour 22002, ~100 km pour 22003.

fixture_adresses_spatiale <- function() {
  adresses <- tibble::tibble(
    address_id = paste0("a-", 1:7),
    code_insee = c(rep("22001", 4), rep("22002", 2), "22003"),
    lon = c(-1.0282079342, -1.0241867009, -1.0174845992, -1.0081015594,
            -1.0275719443, -1.0268675254, 0.3132333716),
    lat = c(48.0514967135, 48.0516343052, 48.0518633197, 48.0521832992,
            48.0519690103, 48.0515425926, 48.0897490693)
  )
  stops <- tibble::tibble(stop_id = "AR1", stop_lat = 48.0514967135,
                          stop_lon = -1.0282079342)
  list(adresses = adresses, stops = stops)
}

test_that("calculer_part_proches_arret_communes : la vraie part des adresses à 500 m", {
  skip_if_not(requireNamespace("sf", quietly = TRUE),
              "sf est requis pour le calcul spatial de l'offre TC.")
  fx <- fixture_adresses_spatiale()
  adresses <- normaliser_adresses_residentielles(fx$adresses)
  tc <- calculer_part_proches_arret_communes(fx$stops, adresses)
  expect_named(tc, c("commune", "n_adresses", "n_proches", "part_proche"))
  expect_setequal(tc$commune, c("22001", "22002", "22003"))
  expect_equal(tc$part_proche[tc$commune == "22001"], 0.5)
  expect_equal(tc$n_proches[tc$commune == "22001"], 2L)
  expect_equal(tc$n_adresses[tc$commune == "22001"], 4L)
  expect_equal(tc$part_proche[tc$commune == "22002"], 1)
  expect_equal(tc$part_proche[tc$commune == "22003"], 0)
  avant <- sf::sf_use_s2()
  tc2 <- calculer_part_proches_arret_communes(fx$stops, adresses)
  expect_identical(tc, tc2)
  expect_identical(sf::sf_use_s2(), avant)
})

test_that("calculer_part_proches_arret_communes : un input corrompu s'arrête bruyamment", {
  skip_if_not(requireNamespace("sf", quietly = TRUE),
              "sf est requis pour le calcul spatial de l'offre TC.")
  fx <- fixture_adresses_spatiale()
  expect_error(
    calculer_part_proches_arret_communes(
      tibble::tibble(stop_id = "x"),
      normaliser_adresses_residentielles(fx$adresses)),
    "stop_lat")
  expect_error(
    calculer_part_proches_arret_communes(
      fx$stops,
      sf::st_sf(geometry = sf::st_sfc(sf::st_point(c(400000, 6780000)), crs = 2154))),
    "code_commune_insee")
})

# calculer_bornes_communes -------------------------------------------------------

test_that("calculer_bornes_communes : les stations distinctes par commune du référentiel partagé", {
  base_epci <- tibble::tribble(
    ~CODGEO, ~EPCI, ~DEP,
    "29011", "242900314", "29",
    "22001", "200000001", "22",
    "35238", "243500139", "35"
  )
  bornes <- tibble::tibble(
    code_insee_commune = c("29011", "29011", "29011", "22001", "35238",
                           NA, "22100", "99999"),
    id_station_itinerance = c("FR1", "FR1", "FR2", "FR3", "FR4", "FR5",
                              "FR6", "FR7")
  )

  b <- calculer_bornes_communes(bornes, base_epci)

  # « bornes » = stations distinctes (FR1 portée par DEUX points de charge ne
  # compte qu'une fois) ; les lignes sans code commune (NA) et les codes hors
  # référentiel (22100 — un code postal, 99999) tombent
  expect_named(b, c("commune", "nb_bornes"))
  expect_setequal(b$commune, c("29011", "22001", "35238"))
  expect_equal(b$nb_bornes[b$commune == "29011"], 2)
  expect_equal(b$nb_bornes[b$commune == "22001"], 1)
  expect_equal(b$nb_bornes[b$commune == "35238"], 1)
  expect_true(!is.unsorted(b$commune))
})

# calculer_stationnement_velo_communes -------------------------------------------

test_that("calculer_stationnement_velo_communes : le millésime le plus récent par commune", {
  velo <- tibble::tibble(
    geocode_commune = c("29011", "29011", "22001"),
    annee = c("2024", "2025", "2025"),
    places = c(35, 49, 12),
    population = c(3660, 3671, 599),
    places_1000 = c(35 / 3660 * 1000, 49 / 3671 * 1000, 12 / 599 * 1000)
  )

  v <- calculer_stationnement_velo_communes(velo)

  # une ligne par commune, le millésime le plus récent (2025 pour 29011), trié
  expect_named(v, c("commune", "annee", "places", "population", "places_1000"))
  expect_equal(nrow(v), 2)
  expect_equal(v$places[v$commune == "29011"], 49)
  expect_equal(v$annee[v$commune == "29011"], "2025")
  expect_equal(v$commune[1], "22001")   # trié par code
  expect_equal(v$places_1000[v$commune == "22001"], 12 / 599 * 1000)
})

# =============================================================================
# La figure « L'offre cyclable » (issue #231, la binaison provisoire d'ADR-0016)
# =============================================================================
# Les tests unitaires du builder calculer_offre_cyclable_communes : la table
# communale de la figure (protégé/partagé en km et km/1 000 hab + le total
# cyclable — le numérateur du ratio « X % de l'infrastructure routière »). Le
# même jeu Geovelo que le mode `b` de `reseaux`, la même attribution par le
# côté porteur (ADR-0016), mais la longueur en GÉOMÉTRIE UNIQUE (chaque segment
# compté UNE fois — le contre-pied assumé du comptage par direction du mode
# `b` : le ratio compare au réseau `c`, lui-même en géométrie unique, les deux
# conventions doivent coïncider pour que le « X % » soit honnête, ADR-0016).
#
# La binaison provisoire est VERROUILLÉE sur la forme RÉELLE du jeu : une
# ligne par valeur de l'enum ame_d/ame_g (le schéma national v0.3.5, vérifié
# sur le fichier réel — 27 797 lignes bretonnes, 2026-08-08), chaque valeur
# dans SA famille (protégé = pistes, voies vertes, CVCB, mixte piéton-vélo ;
# partagé = bandes, doubles sens, vélos rues, couloirs bus+vélo, AUTRE,
# accotements + les auxiliaires GOULOTTE/RAMPE — la décision provisoire).

# fixture_offre_cyclable_binning ------------------------------------------------
# Un segment de 1 000 m par valeur RÉELLE de l'enum, attribué à la commune
# 22001 (le motif 3 communes du contrat), sens NA (la géométrie unique ne
# multiplie jamais). 5 protégés + 9 partagés = 14 km attendus sur 22001.
fixture_offre_cyclable_binning <- function() {
  valeurs <- c(
    # protégé
    "PISTE CYCLABLE", "DOUBLE SENS CYCLABLE PISTE", "VOIE VERTE",
    "CHAUSSEE A VOIE CENTRALE BANALISEE",
    "AMENAGEMENT MIXTE PIETON VELO HORS VOIE VERTE",
    # partagé
    "BANDE CYCLABLE", "DOUBLE SENS CYCLABLE BANDE",
    "DOUBLE SENS CYCLABLE NON MATERIALISE", "VELO RUE",
    "COULOIR BUS+VELO", "AUTRE", "ACCOTEMENT REVETU HORS CVCB",
    "GOULOTTE", "RAMPE"
  )
  n <- length(valeurs)
  geoms <- lapply(seq_len(n), function(i) {
    x0 <- (i - 1) %% 2 * 1000
    y0 <- floor((i - 1) / 2) * 100 + 100
    sf::st_linestring(rbind(c(x0, y0), c(x0 + 1000, y0)))
  })
  sf::st_sf(
    id_local = paste0("B", seq_len(n)),
    code_com_d = rep("22001", n), code_com_g = rep("22001", n),
    ame_d = valeurs, ame_g = rep("AUCUN", n),
    sens_d = rep(NA_character_, n), sens_g = rep(NA_character_, n),
    geometry = sf::st_sfc(geoms),
    crs = 2154
  )
}

# fixture_population_mini -------------------------------------------------------
# La population communale de l'univers : 22001 (1 000 hab) + DEUX communes SANS
# aménagement (22002, 29001 — le zéro porté, jamais une ligne manquante).
fixture_population_mini <- function() {
  tibble::tibble(
    commune = c("22001", "22002", "29001"),
    population = c(1000, 2000, 500)
  )
}

test_that("calculer_offre_cyclable_communes : la binaison provisoire verrouillée sur la forme réelle du jeu", {
  res <- calculer_offre_cyclable_communes(fixture_offre_cyclable_binning(),
                                          fixture_population_mini())

  # une ligne par commune de l'univers (les 3), la forme du contrat
  expect_equal(nrow(res), 3)
  expect_named(res, c("commune", "population", "protege_longueur",
                      "partage_longueur", "total_longueur",
                      "protege_km_1000", "partage_km_1000"))
  lire <- function(commune) res[res$commune == commune, ]

  # la binaison verrouillée : 5 valeurs protégées × 1 km = 5 km, 9 valeurs
  # partagées × 1 km = 9 km — le total cyclable = protégé + partagé (le
  # numérateur du ratio, exactement une somme)
  expect_equal(lire("22001")$protege_longueur, 5.0)
  expect_equal(lire("22001")$partage_longueur, 9.0)
  expect_equal(lire("22001")$total_longueur, 14.0)
  # km / 1 000 hab : 22001 population 1 000 → 5 et 9
  expect_equal(lire("22001")$protege_km_1000, 5.0)
  expect_equal(lire("22001")$partage_km_1000, 9.0)
  # la commune SANS aménagement porte 0 (un fait, jamais une ligne manquante,
  # jamais supprimée)
  expect_equal(lire("22002")$protege_longueur, 0)
  expect_equal(lire("22002")$partage_longueur, 0)
  expect_equal(lire("22002")$total_longueur, 0)
  expect_equal(lire("22002")$protege_km_1000, 0)
  expect_equal(lire("22002")$partage_km_1000, 0)
  expect_equal(lire("29001")$total_longueur, 0)
  # déterministe : trié par commune
  expect_true(!is.unsorted(res$commune))
})

test_that("calculer_offre_cyclable_communes : la longueur en GÉOMÉTRIE UNIQUE (une piste bidirectionnelle compte 1×)", {
  # une piste bidirectionnelle de 2 000 m — le mode `b` de `reseaux` la compte
  # 2× (4 km, ADR-0016, verrouillé par le test de calculer_reseaux_velo_
  # communes) ; la figure « L'offre cyclable » la compte 1× (2 km) : le
  # numérateur du ratio compare au réseau `c` (le pbf mesure chaque way une
  # fois — géométrie unique), les conventions doivent coïncider
  bidir <- sf::st_sf(
    id_local = "B1", code_com_d = "22001", code_com_g = "22001",
    ame_d = "PISTE CYCLABLE", ame_g = "AUCUN",
    sens_d = "BIDIRECTIONNEL", sens_g = "BIDIRECTIONNEL",
    geometry = sf::st_sfc(sf::st_linestring(rbind(c(0, 0), c(2000, 0)))),
    crs = 2154
  )
  res <- calculer_offre_cyclable_communes(bidir, fixture_population_mini())
  expect_equal(res$protege_longueur[res$commune == "22001"], 2.0)
  expect_equal(res$total_longueur[res$commune == "22001"], 2.0)
  expect_equal(res$protege_km_1000[res$commune == "22001"], 2.0)
})

test_that("calculer_offre_cyclable_communes : l'attribution par le CÔTÉ PORTEUR (ADR-0016), le d départage, la famille du côté gagnant", {
  pop <- tibble::tibble(commune = c("22001", "22002"),
                        population = c(1000, 2000))
  segment <- function(code_d, code_g, ame_d, ame_g) {
    sf::st_sf(
      id_local = "B", code_com_d = code_d, code_com_g = code_g,
      ame_d = ame_d, ame_g = ame_g,
      sens_d = NA_character_, sens_g = NA_character_,
      geometry = sf::st_sfc(sf::st_linestring(rbind(c(2000, 500), c(2000, 1500)))),
      crs = 2154
    )
  }
  lire <- function(res, commune) res[res$commune == commune, ]

  # le côté d porte seul → la commune du d, la famille du d (protégé)
  res <- calculer_offre_cyclable_communes(
    segment("22001", "22002", "PISTE CYCLABLE", "AUCUN"), pop)
  expect_equal(lire(res, "22001")$protege_longueur, 1.0)
  expect_equal(lire(res, "22001")$total_longueur, 1.0)
  # le côté g porte seul → la commune du g, la famille du g (partagé)
  res <- calculer_offre_cyclable_communes(
    segment("22001", "22002", "AUCUN", "BANDE CYCLABLE"), pop)
  expect_equal(lire(res, "22002")$partage_longueur, 1.0)
  expect_equal(lire(res, "22002")$total_longueur, 1.0)
  # les DEUX portent → le d départage, la famille du côté GAGNANT (le d, bande)
  res <- calculer_offre_cyclable_communes(
    segment("22001", "22002", "BANDE CYCLABLE", "PISTE CYCLABLE"), pop)
  expect_equal(lire(res, "22001")$partage_longueur, 1.0)
  expect_equal(lire(res, "22001")$protege_longueur, 0)
  expect_equal(lire(res, "22002")$total_longueur, 0)
  # la longueur totale de la région = la somme des parties (zéro double-compte)
  expect_equal(sum(res$total_longueur), 1.0)
})

test_that("calculer_offre_cyclable_communes : la projection EPSG:2154 précède toute mesure (l'entrée WGS84 mesure juste)", {
  # les MÊMES segments en WGS84 (le crs du lecteur — le normaliseur livre le sf
  # en EPSG:4326) : le builder projette AVANT st_length — les longueurs restent
  # en mètres
  amen <- sf::st_transform(fixture_offre_cyclable_binning(), 4326)
  res <- calculer_offre_cyclable_communes(amen, fixture_population_mini())
  lire <- function(commune) res[res$commune == commune, ]
  expect_equal(round(lire("22001")$protege_longueur, 3), 5.0)
  expect_equal(round(lire("22001")$partage_longueur, 3), 9.0)
  expect_equal(round(lire("22001")$total_longueur, 3), 14.0)
})

test_that("calculer_offre_cyclable_communes : un input corrompu s'arrête bruyamment", {
  # une colonne requise manquante nomme la colonne fautive
  defectueux <- fixture_offre_cyclable_binning()
  defectueux$ame_g <- NULL
  expect_error(calculer_offre_cyclable_communes(defectueux,
                                                fixture_population_mini()),
               "ame_g")
  # une valeur d'enum HORS binaison est une corruption (le contrat du jeu a
  # changé — jamais une ligne silencieusement perdue)
  defectueux <- fixture_offre_cyclable_binning()
  defectueux$ame_d[1] <- "NOUVEAU TYPE DU JEU"
  expect_error(calculer_offre_cyclable_communes(defectueux,
                                                fixture_population_mini()),
               "binaison")
  # un segment sans aménagement des DEUX côtés (AUCUN/AUCUN) est une corruption
  defectueux <- fixture_offre_cyclable_binning()
  defectueux$ame_d[1] <- "AUCUN"
  defectueux$ame_g[1] <- "AUCUN"
  expect_error(calculer_offre_cyclable_communes(defectueux,
                                                fixture_population_mini()),
               "AUCUN")
  # un segment attribué à une commune HORS référentiel (population absente)
  defectueux <- fixture_offre_cyclable_binning()
  defectueux$code_com_d[1] <- "99999"
  expect_error(calculer_offre_cyclable_communes(defectueux,
                                                fixture_population_mini()),
               "référentiel")
  # un fichier vide est une corruption
  vide <- fixture_offre_cyclable_binning()[0, ]
  expect_error(calculer_offre_cyclable_communes(vide, fixture_population_mini()),
               "aucune ligne")
  # une table de population sans la colonne population est refusée
  expect_error(calculer_offre_cyclable_communes(
    fixture_offre_cyclable_binning(),
    tibble::tibble(commune = "22001")), "population")
})

# #1041 : le builder territorial de la Mobilité conserve la classification
# littorale publiée par le seam partagé, sans dépendre d'un autre thème.

