# test-agregats-artificialisation ------------------------------------------------
# Le câblage territorial des valeurs OCS-GE (issue #237, spec #225, amendé par
# #243 ; scindé par contenu en #1424 S7 P5) : les états d'artificialisation
# par commune (ingestion #234 — désormais le produit millésimé « surfaces
# artificialisées », le DIFF est sorti) entrent dans les agregats
# artificialisation à CHAQUE niveau — commune = ses propres valeurs, EPCI /
# département / région = la somme naïve des membres, NA PROPAGÉ (une commune
# sans donnée rend son niveau NA, jamais un 0 inventé). flux_net a QUITTÉ la
# table (l'amendement #243 : la couche différentielle n'est pas un état).
# #1362 PR3 : la fenêtre `periode_artif` en chaîne (payload v1) n'est plus
# dérivée — la provenance par département × millésime vit dans les jeux de
# sources v2 des builders. Les dénominateurs de population (les millésimes
# RP 2017/2023 de la série historique, le bracket) restent INTACTS — les
# millésimes OCS-GE sont portés par le brut des états SOUS LEUR PROPRE NOM
# (millesime_ocsge_debut/fin, la collision de noms résolue à la construction).
# Le raccord se fait dans construire_brut_etats_ocsge quand les archives
# OCS-GE sont présentes dans le cache ; archives absentes -> la table
# d'identité inchangée, sans colonnes d'état (le chemin rétro-compatible).
#
# Depuis l'amendement #243, CHAQUE commune du fixture porte SES états (le
# produit millésimé couvre tout le département) : les valeurs par commune, en
# m² (vérifiées à la main sur les polygones de
# polygones_etat_ocsge_territoire) —
#   22001 : 400 -> 1200 (22, 2021/2025)   35001 : 400 -> 400 (35, 2020/2023)
#   22002 : 300 -> 800  (22, 2021/2025)   56001 : 600 -> 600 (56, 2022/2024)
#   29001 : 800 -> 1200 (29, 2021/2024)   29003 : 500 -> 700 (29, 2021/2024)
#   29002 : 800 -> 800  (29, 2021/2024)
# (M2 CORRIGÉ par le patch correctif depuis #1362 : le cache du fixture
# dépose les patchs 22/29/56 comme le run réel — 22002 M2 400 -> 300,
# 56001 M2 800 -> 600 ; avant #1362 le fixture sans patchs publiait les
# valeurs non corrigées.)
#
# La table des territoires porte les valeurs en m² — l'unité native de
# l'ingestion, publiée telle quelle par la ressource v2 artif_par_habitant.

# rattacher_ocsge_communes -----------------------------------------------------

test_that("rattacher_ocsge_communes : les millésimes OCS-GE arrivent SOUS LEUR PROPRE NOM — jamais de collision avec les millésimes RP", {
  communes <- tibble::tibble(
    code = c("22001", "22002"),
    millesime_debut = 2017, millesime_fin = 2023
  )
  ocsge <- tibble::tibble(
    code = c("22001", "22002"),
    artif_m2 = c(400, 400), artif_m3 = c(1200, 800),
    millesime_ocsge_debut = c(2021, 2021),
    millesime_ocsge_fin = c(2025, 2025)
  )
  joint <- rattacher_ocsge_communes(communes, ocsge)

  # les millésimes RP (la population) passent intacts — le piège du ticket
  expect_equal(joint$millesime_debut, c(2017, 2017))
  expect_equal(joint$millesime_fin, c(2023, 2023))
  # les millésimes OCS-GE sont portés SOUS LEUR PROPRE NOM (le builder les
  # nomme dès la construction — plus aucun renommage à la jointure, #243)
  expect_equal(joint$millesime_ocsge_debut, c(2021, 2021))
  expect_equal(joint$millesime_ocsge_fin, c(2025, 2025))
  expect_equal(joint$artif_m2, c(400, 400))
  expect_equal(joint$artif_m3, c(1200, 800))
})

test_that("rattacher_ocsge_communes : une commune absente de la table OCS-GE garde NA, jamais un 0", {
  communes <- tibble::tibble(code = c("22001", "29003"), pop_debut = c(2200, 500))
  ocsge <- tibble::tibble(
    code = "22001", artif_m2 = 400, artif_m3 = 1200,
    millesime_ocsge_debut = 2021, millesime_ocsge_fin = 2025
  )
  joint <- rattacher_ocsge_communes(communes, ocsge)

  ligne <- joint[joint$code == "29003", ]
  expect_true(is.na(ligne$artif_m2))
  expect_true(is.na(ligne$artif_m3))
  expect_true(is.na(ligne$millesime_ocsge_debut))
  expect_true(is.na(ligne$millesime_ocsge_fin))
})

# Le câblage complet sur le fixture --------------------------------------------

test_that("les communes portent LEURS propres valeurs (mono-département), des STOCKS jamais des flux", {
  cache <- cache_enaf_artificialisation()
  brut_etats <- brut_etats_ocsge_fixture(cache)
  territoires <- agregats_artificialisation_fixture(
    brut_etats, bracket_fixture(cache),
    squelette_enaf_artificialisation_fixture(brut_etats))

  t <- function(code) territoires[territoires$code == code, ]
  # 22001 : l'état initial 400 m² + le polygone entier à l'état final (400 m²)
  # + la moitié du polygone qui traverse la frontière 22001|22002 (800 m²) —
  # la fenêtre du 22, dérivée de la donnée
  expect_equal(t("22001")$artif_m2, 400)
  expect_equal(t("22001")$artif_m3, 1200)
  # 22002 : 300 -> 800 (la moitié du polygone qui traverse, M2 corrigé par
  # le patch — la subdivision inversée retire 100 m², #1362)
  expect_equal(t("22002")$artif_m2, 300)
  expect_equal(t("22002")$artif_m3, 800)
  # 29001 : les valeurs de SON département (29 : 2021/2024), jamais celles du 22
  expect_equal(t("29001")$artif_m2, 800)
  expect_equal(t("29001")$artif_m3, 1200)
  # 29002 : 800 -> 800 (la moitié du polygone qui traverse)
  expect_equal(t("29002")$artif_m2, 800)
  expect_equal(t("29002")$artif_m3, 800)
  # 29003 porte SES états (le produit millésimé couvre tout le département) :
  # 500 -> 700, jamais NA
  expect_equal(t("29003")$artif_m2, 500)
  expect_equal(t("29003")$artif_m3, 700)
  # 35001 : sa fenêtre (35 : 2020/2023)
  expect_equal(t("35001")$artif_m2, 400)
  expect_equal(t("35001")$artif_m3, 400)
  # 56001 : M2 corrigé par le patch (800 -> 600, #1362) -> M3 600 — les
  # deux états strictement positifs (un stock n'est jamais 0)
  expect_equal(t("56001")$artif_m2, 600)
  expect_equal(t("56001")$artif_m3, 600)
  # flux_net a QUITTÉ la table (le DIFF est sorti — amendement #243)
  expect_false("flux_net" %in% names(territoires))
})

test_that("les agrégats : EPCI/département/région = la SOMME naïve des membres, NA propagé au niveau", {
  cache <- cache_enaf_artificialisation()
  brut_etats <- brut_etats_ocsge_fixture(cache)
  territoires <- agregats_artificialisation_fixture(
    brut_etats, bracket_fixture(cache),
    squelette_enaf_artificialisation_fixture(brut_etats))
  t <- function(code) territoires[territoires$code == code, ]

  # EPCI X (mono-département 22) : 22001 + 22002 (M2 corrigé : 400 + 300)
  expect_equal(t("200000001")$artif_m2, 400 + 300)
  expect_equal(t("200000001")$artif_m3, 1200 + 800)
  # le département 22 suit ses communes
  expect_equal(t("22")$artif_m2, 700)
  expect_equal(t("22")$artif_m3, 2000)
  # EPCI Y : 29001 + 29002 + 29003 (toutes portent leurs états)
  expect_equal(t("200000002")$artif_m2, 800 + 800 + 500)
  expect_equal(t("200000002")$artif_m3, 1200 + 800 + 700)
  # le département 29 suit ses communes
  expect_equal(t("29")$artif_m2, 2100)
  expect_equal(t("29")$artif_m3, 2700)
  # EPCI Z (transfrontalier 35+56) : la somme des deux membres (M2 corrigé)
  expect_equal(t("200000003")$artif_m2, 400 + 600)
  expect_equal(t("200000003")$artif_m3, 400 + 600)
  # la région : les sept communes (M2 corrigé aux 22/56)
  expect_equal(t("53")$artif_m2, 400 + 300 + 800 + 800 + 500 + 400 + 600)
  expect_equal(t("53")$artif_m3, 1200 + 800 + 1200 + 800 + 700 + 400 + 600)
})

test_that("les dénominateurs de population (RP 2017/2023) restent INTACTS — jamais les millésimes OCS-GE à leur place", {
  cache <- cache_enaf_artificialisation()
  brut_etats <- brut_etats_ocsge_fixture(cache)
  territoires <- agregats_artificialisation_fixture(
    brut_etats, bracket_fixture(cache),
    squelette_enaf_artificialisation_fixture(brut_etats))

  # la fenêtre de population : les deux millésimes RP de la série historique,
  # constants du run (2017-2023), portés tels quels à chaque niveau
  expect_equal(unique(territoires$millesime_debut), 2017)
  expect_equal(unique(territoires$millesime_fin), 2023)
  expect_true(!"millesime_debut_ocsge" %in% names(territoires))
  # les populations par niveau restent les sommes de la série (22001 : 2400)
  t <- function(code) territoires[territoires$code == code, ]
  expect_equal(t("22001")$pop_fin, 2400)
  expect_equal(t("200000001")$pop_fin, 2400 + 1300)
})

# Le raccord dans construire_brut_etats_ocsge ----------------------------------

test_that("construire_brut_etats_ocsge : les archives OCS-GE présentes dans le cache -> la table des communes porte les états", {
  cache <- cache_enaf_artificialisation()
  on.exit(unlink(cache, recursive = TRUE))
  communes <- brut_etats_ocsge_fixture(cache = cache)

  # les colonnes OCS-GE sont portées par la table des communes
  expect_true(all(c("artif_m2", "artif_m3",
                    "millesime_ocsge_debut", "millesime_ocsge_fin") %in%
                    names(communes)))
  expect_false("flux_net" %in% names(communes))
  expect_equal(nrow(communes), 7L)
  # chaque commune porte SES états (le produit millésimé couvre le département)
  expect_equal(communes$artif_m3[communes$code == "29003"], 700)
  # une commune du 35 porte SA fenêtre (2020/2023) sous le nom renommé
  expect_equal(communes$millesime_ocsge_debut[communes$code == "35001"], 2020)
  expect_equal(communes$millesime_ocsge_fin[communes$code == "35001"], 2023)
  # les millésimes RP de la population restent ceux de la série historique —
  # ils vivent désormais dans le bracket (population_bracket.R), pas le brut
  bracket <- bracket_fixture(cache)
  expect_equal(unique(bracket$millesime_debut), 2017)
  expect_equal(unique(bracket$millesime_fin), 2023)
})

test_that("chemin rétro-compatible : les archives OCS-GE ABSENTES du cache -> la table d'identité inchangée, aggregates sans états", {
  cache <- cache_consoenaf()
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  local_mocked_bindings(lire_epci = function(chemin) base_epci_consoenaf,
                        .package = "lusk")
  communes <- construire_brut_etats_ocsge(
    cache = cache, sortie = tempfile(fileext = ".rds"),
    fichier_communes_limites = file.path(cache, "communes_limites.geojson"),
    manifest_ocsge = manifest_ocsge_attendu())

  # la base du fixture sans OCS-GE ne porte AUCUNE colonne d'état
  expect_false(any(c("artif_m2", "artif_m3") %in% names(communes)))
  expect_true(all(c("code", "nom", "departement", "epci", "nom_epci") %in%
                    names(communes)))
  # l'agrégat artificialisation porte les populations du bracket, SANS états
  # (le builder de ressource refuse alors bruyamment, Q-M7) ; le territoire
  # agrégé reste le squelette d'avant (5 communes + 2 EPCIs + 2 départements
  # + la région du fixture consommation)
  territoires <- agregats_artificialisation_fixture(
    communes, bracket_fixture(cache),
    squelette_enaf_artificialisation_fixture(communes))
  expect_false(any(c("artif_m2", "artif_m3", "periode_artif") %in%
                     names(territoires)))
  expect_true(all(c("pop_debut", "pop_fin",
                    "millesime_debut", "millesime_fin") %in% names(territoires)))
  expect_equal(nrow(territoires), 10L)
})

test_that("construire_brut_etats_ocsge : des archives présentes SANS le référentiel communes_limites.geojson échouent bruyamment (jamais un silence)", {
  cache <- cache_enaf_artificialisation()
  on.exit(unlink(cache, recursive = TRUE))
  unlink(file.path(cache, "communes_limites.geojson"))

  local_mocked_bindings(lire_epci = function(chemin) base_epci_enaf_artificialisation,
                        .package = "lusk")
  expect_error(
    construire_brut_etats_ocsge(
      cache = cache, sortie = tempfile(fileext = ".rds"),
      fichier_communes_limites = file.path(cache, "communes_limites.geojson"),
      manifest_ocsge = manifest_ocsge_attendu()),
    "communes_limites"
  )
})

# L'alignement COG 2025 (amendement #243) --------------------------------------
# La géométrie d'intersection (communes_limites.geojson, Admin Express) doit
# être à l'édition 01/01/2025 de la base. Une édition différente (des codes du
# référentiel absents de la base — une commune fusionnée portée sous son
# ancien code) est TRADUITE via passage_cog (#227) et RE-SOMMÉE avant la
# jointure ; sans table de passage, jamais une NA silencieuse : l'échec est
# bruyant.

test_that("l'alignement COG 2025 : une édition plus ancienne du référentiel est traduite via passage_cog et re-sommée", {
  cache <- cache_enaf_artificialisation()
  on.exit(unlink(cache, recursive = TRUE))

  # le référentiel du cache porte 22002 sous son ANCIEN code (22999 — une
  # fusion 22999 -> 22002 entre les millésimes OCS-GE et la base) : l'édition
  # diffère de la base (22002), les codes doivent être traduits.
  unlink(file.path(cache, "communes_limites.geojson"))
  geom_22001 <- sf::st_polygon(list(polygone_rectangle(0, 0, 100, 100)))
  geom_22999 <- sf::st_polygon(list(polygone_rectangle(100, 0, 200, 100)))
  sf::st_write(
    sf::st_sf(
      code_insee = c("22001", "22999"),
      code_insee_du_departement = c("22", "22"),
      geometry = sf::st_sfc(list(geom_22001, geom_22999), crs = 2154)
    ),
    file.path(cache, "communes_limites.geojson"), quiet = TRUE
  )
  # la table de passage EXTRAITE du cache (le lecteur du xlsx est mocké, la
  # convention du pipeline — #1450 PR2 : le membre extrait fait foi, pas le
  # zip) : 22999 -> 22002 (la fusion), 22001 -> 22001 (l'identité)
  extrait_cog <- dossier_extrait_cache(cache)
  if (!dir.exists(extrait_cog)) dir.create(extrait_cog, recursive = TRUE)
  writeLines("xlsx mocké",
             file.path(extrait_cog, "table_passage_annuelle_2025.xlsx"))
  local_mocked_bindings(
    lire_epci = function(chemin) base_epci_enaf_artificialisation,
    lire_table_passage = function(chemin) tibble::tribble(
      ~CODGEO_2022, ~CODGEO_2025, ~LIBGEO_2025,
      "22999", "22002", "Commune D",
      "22001", "22001", "Commune A1"
    ),
    .package = "lusk"
  )

  communes <- construire_brut_etats_ocsge(
    cache = cache, sortie = tempfile(fileext = ".rds"),
    fichier_communes_limites = file.path(cache, "communes_limites.geojson"),
    manifest_ocsge = manifest_ocsge_attendu())

  # la fusion est ABSORBÉE : 22002 porte les états des polygones de 22999
  # (l'archive 22 les agrège sous le code traduit — la re-somme avant la
  # jointure), jamais NA
  expect_equal(communes$artif_m2[communes$code == "22002"], 300)
  expect_equal(communes$artif_m3[communes$code == "22002"], 800)
  expect_equal(communes$artif_m2[communes$code == "22001"], 400)
  expect_equal(communes$artif_m3[communes$code == "22001"], 1200)
})

test_that("l'alignement COG 2025 : une édition différente SANS table de passage échoue bruyamment (jamais une NA silencieuse)", {
  cache <- cache_enaf_artificialisation()
  on.exit(unlink(cache, recursive = TRUE))

  # le référentiel du cache porte un code hors base (22999) et AUCUNE table de
  # passage : la traduction est impossible — l'échec est bruyant, jamais une
  # commune NA publiée
  unlink(file.path(cache, "communes_limites.geojson"))
  # le dossier extrait est PARTAGÉ entre caches du même temporaire (le test
  # précédent y a déposé un classeur mocké) : le retirer pour ce scénario.
  cog_extrait <- file.path(dossier_extrait_cache(cache),
                           "table_passage_annuelle_2025.xlsx")
  if (file.exists(cog_extrait)) unlink(cog_extrait)
  geom_22001 <- sf::st_polygon(list(polygone_rectangle(0, 0, 100, 100)))
  geom_22999 <- sf::st_polygon(list(polygone_rectangle(100, 0, 200, 100)))
  sf::st_write(
    sf::st_sf(
      code_insee = c("22001", "22999"),
      code_insee_du_departement = c("22", "22"),
      geometry = sf::st_sfc(list(geom_22001, geom_22999), crs = 2154)
    ),
    file.path(cache, "communes_limites.geojson"), quiet = TRUE
  )

  local_mocked_bindings(lire_epci = function(chemin) base_epci_enaf_artificialisation,
                        .package = "lusk")
  expect_error(
    construire_brut_etats_ocsge(
      cache = cache, sortie = tempfile(fileext = ".rds"),
      fichier_communes_limites = file.path(cache, "communes_limites.geojson"),
      manifest_ocsge = manifest_ocsge_attendu()),
    "table de passage"
  )
})

test_that("construire_agregats_artificialisation : colonnes manquantes refusées nommément (bracket tronqué ou brut sans identité)", {
  brut_etats <- tibble::tibble(
    code = "22001", nom = "A", departement = "22", epci = "200000001",
    nom_epci = "X", artif_m2 = 400, artif_m3 = 500)
  bracket <- tibble::tibble(
    code = "22001", pop_debut = 100, pop_fin = 120,
    millesime_debut = 2017L, millesime_fin = 2023L)
  squelette <- squelette_enaf_artificialisation_fixture(brut_etats)

  sans_pop <- bracket
  sans_pop$pop_fin <- NULL
  expect_error(construire_agregats_artificialisation(brut_etats, sans_pop,
                                                     squelette),
               "pop_fin")

  sans_epci <- brut_etats[, names(brut_etats) != "epci"]
  expect_error(construire_agregats_artificialisation(sans_epci, bracket,
                                                     squelette),
               "epci")
})

test_that("construire_agregats_artificialisation : bracket sans code commun — refus nommé des millésimes introuvables (revue #1444 D2, miroir S1 enaf)", {
  brut_etats <- tibble::tibble(
    code = c("22001", "22002"), nom = c("A", "B"), departement = c("22", "22"),
    epci = c("200000001", "200000001"), nom_epci = c("X", "X"),
    artif_m2 = c(400, 300), artif_m3 = c(1200, 800))
  squelette <- squelette_enaf_artificialisation_fixture(brut_etats)

  # Aucun code commun avec le brut : les constantes du run seraient NA
  # — refus nommé du contrat, jamais des millésimes NA publiés en silence
  # (l'asymétrie relevée en revue #1444 D2 — même garde que l'enaf, S1).
  bracket_disjoint <- tibble::tibble(
    code = "99001", pop_debut = 10, pop_fin = 20,
    millesime_debut = 2017L, millesime_fin = 2023L)
  expect_error(construire_agregats_artificialisation(brut_etats,
                                                     bracket_disjoint,
                                                     squelette),
               "bracket", fixed = TRUE)

  # Recouvrement partiel : les constantes viennent des lignes appariées
  # (22001 seul apparié) et les populations se dérivent sans refus.
  bracket_partiel <- tibble::tibble(
    code = "22001", pop_debut = 1000, pop_fin = 1100,
    millesime_debut = 2017L, millesime_fin = 2023L)
  agregats <- construire_agregats_artificialisation(brut_etats,
                                                    bracket_partiel, squelette)
  expect_equal(unique(agregats$millesime_debut), 2017L)
  expect_equal(unique(agregats$millesime_fin), 2023L)
  expect_equal(agregats$pop_debut[agregats$code == "22001"], 1000)
})

test_that("construire_brut_etats_ocsge : une commune absente du référentiel géométrique garde NA sur les états, jamais un 0", {
  cache <- cache_enaf_artificialisation()
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  # le référentiel géométrique du cache perd 29003 : aucun polygone d'état ne
  # peut lui être agrégé — sa ligne d'identité survit, ses états restent NA
  # (la jointure à gauche du raccord, comme l'ancien rattacher).
  unlink(file.path(cache, "communes_limites.geojson"))
  codes_sans <- setdiff(names(grille_communes_ocsge), "29003")
  sf::st_write(fixture_limites_ocsge(codes_sans),
               file.path(cache, "communes_limites.geojson"), quiet = TRUE)

  brut_etats <- brut_etats_ocsge_fixture(cache = cache)
  ligne <- brut_etats[brut_etats$code == "29003", ]
  expect_equal(nrow(ligne), 1L)
  expect_true(is.na(ligne$artif_m2))
  expect_true(is.na(ligne$artif_m3))
  expect_true(is.na(ligne$millesime_ocsge_debut))
  # les autres communes sont mesurées normalement
  expect_equal(brut_etats$artif_m2[brut_etats$code == "22001"], 400)
})
