# test-geometrie ----------------------------------------------------------------
# L'étape de géométrie du pipeline (issue #60, ADR-0008) : télécharger les
# trois couches Admin Express CARTO-PE (petite échelle — le produit IGN conçu
# pour l'affichage cartographique, topologiquement cohérent entre niveaux),
# filtrer à la Bretagne, mapper les propriétés au contrat de l'app
# (territoire / nom / type — app/src/geo/types.ts) et publier les trois
# fichiers sous public/data/.
#
# Seams testés (convention pipeline : le réseau n'entre JAMAIS dans la boucle
# de test — comme telecharger_fichier, le fetch WFS réel n'est pas testé ici ;
# il est vérifié une fois à la main et mocké dans les tests) :
#   1. filtrer_geometrie        — la garde Bretagne par niveau ;
#   2. mapper_vers_contrat      — le mapping des propriétés au contrat ;
#   3. publier_geometrie        — l'orchestrateur : valide la collection après
#      filtrage (#1100, jamais une couche vide écrite), puis écrit les trois
#      fichiers, lus en retour comme des FeatureCollections du contrat.

# filtrer_geometrie ------------------------------------------------------

test_that("filtrer_geometrie garde les communes des 4 départements bretons", {
  filtre <- filtrer_geometrie(fixture_communes_wfs(), "communes")
  codes <- vapply(filtre$features, function(f) f$properties$code_insee, character(1))
  expect_identical(codes, "22001")
})

test_that("filtrer_geometrie garde un EPCI dès qu'une commune membre est bretonne", {
  filtre <- filtrer_geometrie(fixture_epcis_wfs(), "epcis")
  sirens <- vapply(filtre$features, function(f) f$properties$code_siren, character(1))
  # le pur breton (56) ET le transfrontalier (44/56) sont gardés ;
  # le ligérien pur (44) tombe.
  expect_setequal(sirens, c("200000001", "200000002"))
})

test_that("filtrer_geometrie garde les départements bretons", {
  filtre <- filtrer_geometrie(fixture_departements_wfs(), "departements")
  codes <- vapply(filtre$features, function(f) f$properties$code_insee, character(1))
  expect_identical(codes, "35")
})

test_that("filtrer_geometrie ignore un niveau inconnu bruyamment", {
  expect_error(filtrer_geometrie(fixture_communes_wfs(), "regions"), "niveau")
})

# mapper_vers_contrat ---------------------------------------------------

test_that("mapper_vers_contrat traduit une commune au contrat de l'app", {
  mappe <- mapper_vers_contrat(fixture_communes_wfs(), "communes")
  expect_equal(length(mappe$features), 2)
  p <- mappe$features[[1]]$properties
  # le contrat ADR-0008 : territoire (code INSEE), nom, type — rien d'autre
  expect_identical(names(p), c("territoire", "nom", "type"))
  expect_identical(p$territoire, "22001")
  expect_identical(p$nom, "Commune bretonne")
  expect_identical(p$type, "commune")
  # la géométrie traverse intacte
  expect_identical(mappe$features[[1]]$geometry, fixture_communes_wfs()$features[[1]]$geometry)
})

test_that("mapper_vers_contrat traduit un EPCI (SIREN) et un département au contrat", {
  epcis <- mapper_vers_contrat(fixture_epcis_wfs(), "epcis")
  expect_equal(length(epcis$features), 3)
  p_epci <- epcis$features[[1]]$properties
  expect_identical(names(p_epci), c("territoire", "nom", "type"))
  expect_identical(p_epci$territoire, "200000001")
  expect_identical(p_epci$type, "epci")

  depts <- mapper_vers_contrat(fixture_departements_wfs(), "departements")
  expect_equal(length(depts$features), 2)
  p_dept <- depts$features[[1]]$properties
  expect_identical(p_dept$territoire, "35")
  expect_identical(p_dept$nom, "Ille-et-Vilaine")
  expect_identical(p_dept$type, "departement")
})

test_that("mapper_vers_contrat garde le type FeatureCollection", {
  mappe <- mapper_vers_contrat(fixture_communes_wfs(), "communes")
  expect_identical(mappe$type, "FeatureCollection")
})

# garde de plausibilité post-filtre (#1100) --------------------------------
# Le bug #1100 renvoyait une FeatureCollection VALIDE mais vide, écrite sans
# erreur. Ces tests injectent une collection vide / incomplète et exigent un
# abort NOMMÉ (niveau + URL + comptes) avant toute écriture de fichier.

test_that("verifier_collection_geometrie lie la couverture au contrat Bretagne", {
  url <- url_geometrie_wfs("communes")

  expect_true(verifier_collection_geometrie(
    filtrer_geometrie(fixture_communes_wfs_departements(), "communes"),
    "communes", url, brut_n = 5L
  ))
  err <- tryCatch(
    verifier_collection_geometrie(
      filtrer_geometrie(fixture_communes_wfs(), "communes"),
      "communes", url, brut_n = 2L
    ),
    error = identity
  )
  expect_s3_class(err, "error")
  expect_true(grepl("29, 35, 56", conditionMessage(err), fixed = TRUE))
})

# le contrat d'entrée : les niveaux attendus par publier_geometrie
test_that("les noms de couches CARTO-PE sont stables (le contrat du WFS)", {
  expect_identical(
    names(NIVEAUX_GEOMETRIE),
    c("communes", "epcis", "departements")
  )
  expect_match(NIVEAUX_GEOMETRIE[["communes"]], "CARTO-PE")
  expect_match(NIVEAUX_GEOMETRIE[["epcis"]], "CARTO-PE")
  expect_match(NIVEAUX_GEOMETRIE[["departements"]], "CARTO-PE")
})

# géométrie Lambert-93 des figures (#1664, ADR-0061 décision 3) -------------
# Deux comportements réellement nouveaux, sur un fixture de carrés en mètres
# EPSG:2154 abstrait (aucun réseau, aucun fichier réel) :
#   1. la DISSOLUTION des communes par Appartenance — les types de contours
#      suivent les types de la référence (jamais une liste en dur) et le
#      contour dissous coïncide avec les bords communaux ;
#   2. le CONTRÔLE DE COUVERTURE contre la référence — tout territoire
#      publié sans géométrie est nommé, jamais un trou silencieux.

# Trois carrés adjacents : 22001 [0,10]×[0,10], 22002 [10,20]×[0,10] (bord
# commun x=10 avec 22001), 35001 [0,10]×[10,20] (bord commun y=10 avec 22001).
fixture_carres_2154 <- function() {
  carre <- function(xmin, ymin, xmax, ymax) {
    sf::st_polygon(list(matrix(
      c(xmin, ymin, xmax, ymin, xmax, ymax, xmin, ymax, xmin, ymin),
      ncol = 2, byrow = TRUE)))
  }
  sf::st_sf(
    territoire = c("22001", "22002", "35001"),
    geometry = sf::st_sfc(
      carre(0, 0, 10, 10), carre(10, 0, 20, 10), carre(0, 10, 10, 20),
      crs = 2154)
  )
}

# La référence vivante réduite au fixture : communes + epci + départements +
# région + un zonage (bv) — le type bv n'existe que parce que la référence
# le publie (colonnes bv_id sur les communes, lignes type "bv").
fixture_reference_geometrie <- function() {
  tibble::tibble(
    territoire = c("22001", "22002", "35001",
                   "200000001", "200000002", "22", "35", "53", "BV1", "BV2"),
    type = c(rep("commune", 3), rep("epci", 2), rep("departement", 2),
             "region", rep("bv", 2)),
    nom = c("Commune A", "Commune B", "Commune C", "EPCI X", "EPCI Y",
            "Côtes-d'Armor", "Ille-et-Vilaine", "Bretagne", "BV un", "BV deux"),
    departement = c("22", "22", "35", NA, NA, "22", "35", NA, NA, NA),
    epci = c("200000001", "200000001", "200000002", NA, NA, NA, NA, NA, NA, NA),
    bv_id = c("BV1", "BV1", "BV2", NA, NA, NA, NA, NA, NA, NA),
    bv_category_code = c("11", "11", "20", NA, NA, NA, NA, NA, NA, NA)
  )
}

test_that("les types de contours suivent les types de la référence, jamais une liste en dur (#1664)", {
  types <- types_contours_reference(fixture_reference_geometrie())
  expect_setequal(vapply(types, `[[`, "", "type"),
                  c("epci", "departement", "region", "bv"))
  colonne <- function(type) types[[which(vapply(types, `[[`, "", "type") == type)]]$colonne
  expect_identical(colonne("epci"), "epci")
  expect_identical(colonne("departement"), "departement")
  expect_identical(colonne("bv"), "bv_id")
  expect_true(is.na(colonne("region")))
})

test_that("un type de la référence sans règle d'appartenance est refusé bruyamment (#1664)", {
  ref <- fixture_reference_geometrie()
  ref$type[ref$territoire == "53"] <- "foo"
  expect_error(types_contours_reference(ref), "foo")
})

test_that("la dissolution par EPCI recolle les communes sur leurs bords partagés (#1664)", {
  communes <- fixture_carres_2154()
  dissous <- dissoudre_par_appartenance(
    communes, fixture_reference_geometrie(), type_cible = "epci", colonne = "epci")
  expect_identical(sort(dissous$territoire), c("200000001", "200000002"))
  superficie <- stats::setNames(
    as.numeric(sf::st_area(dissous)), dissous$territoire)
  expect_identical(unname(superficie["200000001"]), 200)
  expect_identical(unname(superficie["200000002"]), 100)
  # Le contour dissous coïncide EXACTEMENT avec l'union des carrés membres :
  # aucun écart, aucun bord inventé entre les deux communes du même EPCI.
  membres <- communes$geometry[communes$territoire %in% c("22001", "22002")]
  ecart <- sf::st_sym_difference(
    dissous$geometry[dissous$territoire == "200000001"], sf::st_union(membres))
  expect_identical(sum(as.numeric(sf::st_area(ecart))), 0)
  # les noms viennent de la référence
  expect_identical(dissous$nom[dissous$territoire == "200000001"], "EPCI X")
})

test_that("la dissolution suit le zonage publié par la référence (bv) et la région (#1664)", {
  ref <- fixture_reference_geometrie()
  communes <- fixture_carres_2154()

  bv <- dissoudre_par_appartenance(communes, ref, type_cible = "bv", colonne = "bv_id")
  expect_identical(sort(bv$territoire), c("BV1", "BV2"))
  expect_identical(as.numeric(sf::st_area(bv$geometry[bv$territoire == "BV2"])), 100)

  region <- dissoudre_par_appartenance(
    communes, ref, type_cible = "region", colonne = NA_character_)
  expect_identical(region$territoire, "53")
  expect_identical(as.numeric(sf::st_area(region$geometry)), 300)
})

test_that("une commune hors zonage (bv_id NA) n'entre dans aucun contour bv (#1664)", {
  ref <- fixture_reference_geometrie()
  ref$bv_id[ref$territoire == "35001"] <- NA_character_
  dissous <- dissoudre_par_appartenance(
    fixture_carres_2154(), ref, type_cible = "bv", colonne = "bv_id")
  expect_identical(dissous$territoire, "BV1")
})

test_that("la couverture geometry/référence est complète sur le fixture sain (#1664)", {
  communes <- fixture_carres_2154()
  ref <- fixture_reference_geometrie()
  contours <- lapply(types_contours_reference(ref), function(tc) {
    dissoudre_par_appartenance(communes, ref, tc$type, tc$colonne)
  })
  names(contours) <- vapply(types_contours_reference(ref), `[[`, "", "type")
  expect_true(verifier_couverture_geometrie(ref, communes$territoire, contours))
})

test_that("un territoire publié sans géométrie est nommé, jamais silencieux (#1664)", {
  communes <- fixture_carres_2154()
  ref <- fixture_reference_geometrie()
  # 22003 est dans la référence mais aucun carré ne le porte.
  ref <- dplyr::bind_rows(ref, tibble::tibble(
    territoire = "22003", type = "commune", nom = "Commune fantôme",
    departement = "22", epci = "200000001", bv_id = "BV1",
    bv_category_code = "11"))
  err <- tryCatch(
    verifier_couverture_geometrie(ref, communes$territoire, list()),
    error = identity)
  expect_s3_class(err, "error")
  expect_true(grepl("22003", conditionMessage(err), fixed = TRUE))

  # Un EPCI de la référence dont aucune commune membre n'a de géométrie.
  ref2 <- fixture_reference_geometrie()
  ref2$epci[ref2$type == "commune"] <- "200000999"
  ref2$territoire[ref2$territoire == "200000001"] <- "200000999"
  contours <- list(epci = dissoudre_par_appartenance(
    communes, ref2, "epci", "epci"))
  # les communes 22001/22002 pointent vers 200000999, dissous OK — mais
  # 200000002 (EPCI Y) n'a plus aucun membre géométrique :
  expect_error(
    verifier_couverture_geometrie(ref2, communes$territoire, contours),
    "200000002")
})

test_that("publier_geometrie lit l'IGN une fois et écrit les deux sorties (#1664)", {
  appels <- character(0)
  fetch_compte <- function(niveau) {
    appels <<- c(appels, niveau)
    fixture_geometrie_octets()[[niveau]]
  }
  reference <- tibble::tibble(
    territoire = c("22001", "29001", "35001", "56001", "200000001",
                   "22", "29", "35", "56", "53"),
    type = c(rep("commune", 4), "epci", rep("departement", 4), "region"),
    nom = c("A", "B", "C", "D", "EPCI X", "22", "29", "35", "56", "Bretagne"),
    departement = c("22", "29", "35", "56", NA, "22", "29", "35", "56", NA),
    epci = c(rep("200000001", 4), rep(NA_character_, 6))
  )
  cible <- tempfile("geometrie-1664-")
  on.exit(unlink(cible, recursive = TRUE), add = TRUE)
  publier_geometrie(cible = cible, reference = reference, fetch = fetch_compte)

  # une lecture IGN par couche — pas une seconde pour la sortie Lambert-93
  expect_identical(sort(appels), sort(names(NIVEAUX_GEOMETRIE)))
  expect_length(appels, 3L)

  fichiers <- list.files(cible)
  expect_true(all(c(
    "communes.geojson", "epcis.geojson", "departements.geojson",
    "communes-2154.geojson", "ancres-2154.geojson",
    "contours-epci-2154.geojson", "contours-departement-2154.geojson",
    "contours-region-2154.geojson", "silhouette-voisine-2154.geojson",
    "source-digests.json"
  ) %in% fichiers))

  communes_2154 <- sf::st_read(
    file.path(cible, "communes-2154.geojson"), quiet = TRUE)
  expect_identical(sort(communes_2154$territoire),
                   c("22001", "29001", "35001", "56001"))
  expect_identical(sf::st_crs(communes_2154)$epsg, 2154L)

  ancres <- sf::st_read(file.path(cible, "ancres-2154.geojson"), quiet = TRUE)
  expect_true(all(sf::st_geometry_type(ancres) == "POINT"))
  # 4 communes + 1 EPCI + 4 départements + 1 région
  expect_length(ancres$territoire, 10L)

  silhouette <- sf::st_read(
    file.path(cible, "silhouette-voisine-2154.geojson"), quiet = TRUE)
  expect_identical(silhouette$territoire, "50")

  masque <- sf::st_read(file.path(cible, "communes.geojson"), quiet = TRUE)
  expect_identical(sf::st_crs(masque)$epsg, 4326L)
})

# WFS bbox / CRS (#1100) ----------------------------------------------------
# data.geopf.fr interprète le bbox WFS 2.0.0 dans l'ordre des axes du CRS :
# pour EPSG:4326, lon,min / lat,min / lon,max / lat,max. L'ancien bbox lat,lon
# renvoyait une FeatureCollection valide mais VIDE (cartes blanches écrites
# sans erreur). Mesuré en direct le 2026-11-21 (count=3000) avec le bon ordre :
# communes 1969 → 1202 après le filtre Bretagne, epcis 107 → 61,
# départements 12 → 4. Le contrat de l'URL est testé sans réseau.

test_that("la bbox WFS porte l'ordre d'axes lon,lat vérifié (#1100)", {
  expect_identical(WFS_GEOMETRIE_BBOX, "-5.5,47.0,-0.5,49.0,EPSG:4326")

  url <- url_geometrie_wfs("communes")
  # pin exact : minLon, minLat, maxLon, maxLat — tout futur retour en lat,lon
  # casse ce test au lieu d'écrire une couche vide.
  expect_true(endsWith(url, "&bbox=-5.5,47.0,-0.5,49.0,EPSG:4326"))
  expect_false(grepl("urn:ogc:def:crs", url, fixed = TRUE))
  expect_match(url, "&bbox=-5\\.5,47\\.0,-0\\.5,49\\.0,EPSG:4326$")
})

test_that("le bbox WFS est un contrat unique partagé avec communes_limites (#1100)", {
  url_fond <- url_geometrie_wfs("communes")
  url_limites <- MANIFEST_COMMUNES_LIMITES$url[[1]]

  expect_identical(WFS_GEOMETRIE_BBOX, "-5.5,47.0,-0.5,49.0,EPSG:4326")
  # les deux sites dérivent le même suffixe de la MÊME constante : si un
  # littéral de bbox réapparaît d'un côté, ce test casse immédiatement.
  expect_identical(sub("^.*&bbox=", "", url_fond), WFS_GEOMETRIE_BBOX)
  expect_identical(sub("^.*&bbox=", "", url_limites), WFS_GEOMETRIE_BBOX)
  expect_identical(
    sub("^.*&bbox=", "", url_fond),
    sub("^.*&bbox=", "", url_limites)
  )
})

test_that("url_geometrie_wfs construit une GetFeature complète (contrat WFS)", {
  url <- url_geometrie_wfs("epcis")
  expect_true(grepl("^https://data.geopf.fr/wfs/ows\\?", url))
  expect_true(grepl("service=WFS&version=2.0.0&request=GetFeature", url,
                    fixed = TRUE))
  expect_true(grepl("outputFormat=application/json", url, fixed = TRUE))
  expect_true(grepl("&count=3000", url, fixed = TRUE))
})
