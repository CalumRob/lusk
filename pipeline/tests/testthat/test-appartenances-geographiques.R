# test-appartenances-geographiques ----------------------------------------------
# Les quatre appartenances géographiques communales (#1397 PR1) : le
# descripteur unique et son manifeste épinglé, le normaliseur pur (batterie
# de refus complète), le crosswalk large, la publication sur le squelette et
# la projection dans la référence. Fixtures synthétiques en tibbles : aucun
# écrivain xlsx n'existe dans renv.lock, la preuve sur les fichiers réels
# épinglés est PR3.

# Univers synthétique : deux communes rattachées, une hors (22002), une île
# hors des deux zonages à état hors (29083).
U1397 <- c("22001", "22002", "29001", "29083")

brut1397 <- function(id, codes, communautes = U1397, categories = NULL,
                     departements = substr(communautes, 1L, 2L)) {
  d <- descripteur_appartenance(id)
  brut <- tibble::tibble(
    CODGEO = communautes,
    code = codes
  )
  names(brut)[[2L]] <- d$colonne_code
  if (!is.na(d$colonne_categorie)) {
    brut[[d$colonne_categorie]] <- categories
  }
  brut[[d$colonne_departement]] <- departements
  brut
}

bruts_valides1397 <- function(communes = U1397) {
  n <- length(communes)
  list(
    aav2020 = brut1397("aav2020", rep(c("042", "000"), length.out = n),
                       communautes = communes,
                       categories = rep(c("20", "30"), length.out = n)),
    uu2020 = brut1397("uu2020", rep(c("22351", "22000"), length.out = n),
                      communautes = communes,
                      categories = rep(c("B", "H"), length.out = n)),
    bv2022 = brut1397("bv2022", communes, communautes = communes,
                      categories = rep(c("00", "20"), length.out = n)),
    ze2020 = brut1397("ze2020", rep(c("5305", "5303"), length.out = n),
                      communautes = communes)
  )
}

territoires1397 <- function() {
  tibble::tibble(
    territoire = c("22001", "22002", "29001", "29083", "200000001", "22", "53"),
    type = c("commune", "commune", "commune", "commune", "epci",
             "departement", "region"),
    nom = c("Allineuc", "Andel", "Brest", "Île-de-Sein", "CC Test",
            "Côtes-d'Armor", "Bretagne"),
    departement = c("22", "22", "29", "29", "22", "22", NA_character_),
    epci = c("200000001", "200000001", "200000001", NA, NA, NA, NA)
  )
}

test_that("le descripteur déclare les quatre zonages épinglés, un par géographie", {
  expect_identical(vapply(ZONAGES_APPARTENANCE, `[[`, "", "id"),
                   c("aav2020", "uu2020", "bv2022", "ze2020"))
  expect_identical(COLONNES_APPARTENANCES,
                   c("aav_id", "aav_category_code", "uu_id",
                     "uu_category_code", "bv_id", "bv_category_code",
                     "ze_id"))
  expect_identical(CROSSWALK_APPARTENANCES_COLONNES,
                   c("code_commune", COLONNES_APPARTENANCES))

  par_id <- stats::setNames(ZONAGES_APPARTENANCE,
                            vapply(ZONAGES_APPARTENANCE, `[[`, "", "id"))
  # Les empreintes SHA-256 des fichiers INSEE réels (constat #1397) : la
  # copie minuscule de `verifier_empreinte_fichier()` se fait à la paire.
  expect_identical(par_id$aav2020$sha256,
                   "738f81b12832fe294bd24ddbfe3a31830c20d850143fc8b4393f18d4b8ee8181")
  expect_identical(par_id$uu2020$sha256,
                   "bc43d62e67c5dc6ae25a20fc3bd440dd37408ef8313b543aa1e9cb366be44840")
  expect_identical(par_id$bv2022$sha256,
                   "b706e01bc15fcf1faa522772a417a38de73cf95af162f3cf5097b113b252d03a")
  expect_identical(par_id$ze2020$sha256,
                   "aec5884669f23669e6234f5a2d5fe4c33d1b5af3d5bf7135dd14f640b63eda2c")
  for (d in ZONAGES_APPARTENANCE) {
    expect_identical(d$date_reference, "2025-01-01")
    expect_identical(d$date_publication, "2025-03-21")
    expect_identical(d$licence, "lov2")
    expect_identical(d$feuille, "Composition_communale")
    expect_true(grepl("^[0-9a-f]{64}$", d$sha256))
  }
  expect_identical(par_id$aav2020$domaine_categorie,
                   c("11", "12", "13", "20", "30"))
  expect_identical(par_id$uu2020$domaine_categorie, c("B", "C", "H", "I"))
  expect_identical(par_id$bv2022$domaine_categorie, c("00", "11", "12", "20"))
  expect_identical(par_id$ze2020$colonne_categorie, NA_character_)
  expect_true(par_id$bv2022$code_requis)
  expect_true(par_id$ze2020$code_requis)
  expect_false(par_id$aav2020$code_requis)
  expect_false(par_id$uu2020$code_requis)
})

test_that("le manifeste dérivé porte la forme standard à onze colonnes", {
  expect_identical(names(MANIFEST_APPARTENANCES),
                   c("id", "source", "url", "fichier", "vintage",
                     "date_reference", "date_publication", "licence",
                     "sha256", "note", "mode", "type"))
  expect_equal(nrow(MANIFEST_APPARTENANCES), 4L)
  expect_identical(MANIFEST_APPARTENANCES$id,
                   ids_sources_reference_v2()[6:9])
  for (d in ZONAGES_APPARTENANCE) {
    ligne <- MANIFEST_APPARTENANCES[MANIFEST_APPARTENANCES$id == d$id, ]
    expect_equal(nrow(ligne), 1L)
    expect_identical(ligne$fichier[[1]], d$fichier)
    expect_identical(ligne$sha256[[1]], d$sha256)
    expect_identical(ligne$mode[[1]], "cron")
    expect_identical(ligne$type[[1]], "fichier")
  }
})

test_that("le normaliseur produit le crosswalk de chaque zonage, hors normalisé au seam", {
  aav <- normaliser_appartenance(
    brut1397("aav2020", c("042", "000", "042", "000"),
             categories = c("20", "30", "12", "30")),
    descripteur_appartenance("aav2020"), U1397)
  expect_identical(aav$code_commune, U1397)
  expect_identical(aav$aav_id, c("042", NA, "042", NA))
  expect_identical(aav$aav_category_code, c("20", "30", "12", "30"))

  uu <- normaliser_appartenance(
    brut1397("uu2020", c("22351", "22000", "29301", "29000"),
             categories = c("B", "H", "C", "H")),
    descripteur_appartenance("uu2020"), U1397)
  expect_identical(uu$uu_id, c("22351", NA, "29301", NA))
  expect_identical(uu$uu_category_code, c("B", "H", "C", "H"))

  bv <- normaliser_appartenance(
    brut1397("bv2022", c("22001", "22119", "29019", "22001"),
             categories = c("11", "20", "00", "00")),
    descripteur_appartenance("bv2022"), U1397)
  expect_identical(bv$bv_id, c("22001", "22119", "29019", "22001"))
  expect_identical(bv$bv_category_code, c("11", "20", "00", "00"))

  ze <- normaliser_appartenance(
    brut1397("ze2020", c("5305", "5305", "5303", "5303")),
    descripteur_appartenance("ze2020"), U1397)
  expect_identical(names(ze), c("code_commune", "ze_id"))
  expect_identical(ze$ze_id, c("5305", "5305", "5303", "5303"))

  # L'ordre du fichier brut ne commande pas : la sortie suit l'univers.
  melange <- brut1397("ze2020", c("5303", "5305", "5303", "5305"),
                      communautes = rev(U1397))
  expect_identical(
    normaliser_appartenance(melange, descripteur_appartenance("ze2020"),
                            U1397)$ze_id,
    c("5305", "5303", "5305", "5303"))
})

test_that("le BV accepte les codes communaux corses (2A/2B), pas seulement les chiffres", {
  # Un regex chiffres-seuls rejeterait 15 codes BV réels (constat #1397) :
  # ce sont des codes de communes-pôles (colonne BV2022), pas des communes
  # sources — les communes sources restent bretonnes, dans le champ.
  communes_bretonnes <- c("22001", "22002")
  bv <- normaliser_appartenance(
    brut1397("bv2022", c("2A004", "22001"), communautes = communes_bretonnes,
             categories = c("00", "11")),
    descripteur_appartenance("bv2022"), communes_bretonnes)
  expect_identical(bv$bv_id, c("2A004", "22001"))

  expect_error(normaliser_appartenance(
    brut1397("bv2022", c("2C004", "22001"), communautes = communes_bretonnes,
             categories = c("00", "11")),
    descripteur_appartenance("bv2022"), communes_bretonnes),
    "mal formé")
})

test_that("le normaliseur refuse source vide, doublon, colonne absente, fantôme et trou", {
  d_ze <- descripteur_appartenance("ze2020")
  d_aav <- descripteur_appartenance("aav2020")

  vide <- brut1397("ze2020", character(0), communautes = character(0))
  expect_error(normaliser_appartenance(vide, d_ze, U1397), "vide")

  doublon <- brut1397("ze2020", c("5305", "5305", "5303", "5303"),
                      communautes = c("22001", "22001", "29001", "29083"))
  expect_error(normaliser_appartenance(doublon, d_ze, U1397), "doublon")

  sans_code <- brut1397("ze2020", c("5305", "5305", "5303", "5303"))
  sans_code$ZE2020 <- NULL
  expect_error(normaliser_appartenance(sans_code, d_ze, U1397),
               "absente")

  sans_categorie <- brut1397("aav2020", rep("042", 4),
                             categories = rep("20", 4))
  sans_categorie$CATEAAV2020 <- NULL
  expect_error(normaliser_appartenance(sans_categorie, d_aav, U1397),
               "absente")

  # Fantôme breton : département dans le champ, code absent de l'univers
  # épinglé — un vrai désaccord d'univers, pas une ligne nationale écartée.
  fantome <- brut1397("ze2020", c("5305", "5305", "5303", "5303"),
                      communautes = c("22001", "22002", "29001", "29999"))
  expect_error(normaliser_appartenance(fantome, d_ze, U1397),
               "hors de l'univers")

  trou <- brut1397("ze2020", c("5305", "5303", "5303"),
                   communautes = c("22001", "29001", "29083"))
  expect_error(normaliser_appartenance(trou, d_ze, U1397),
               "couverture exacte")
})

test_that("le normaliseur refuse codes mal formés, catégories inventées et hors contradictoires", {
  expect_error(normaliser_appartenance(
    brut1397("aav2020", c("42", "000", "042", "000"),
             categories = c("20", "30", "12", "30")),
    descripteur_appartenance("aav2020"), U1397), "mal formé")
  expect_error(normaliser_appartenance(
    brut1397("uu2020", c("2235", "22000", "29301", "29000"),
             categories = c("B", "H", "C", "H")),
    descripteur_appartenance("uu2020"), U1397), "mal formé")
  expect_error(normaliser_appartenance(
    brut1397("ze2020", c("530", "5305", "5303", "5303")),
    descripteur_appartenance("ze2020"), U1397), "mal formé")

  expect_error(normaliser_appartenance(
    brut1397("aav2020", c("042", "000", "042", "000"),
             categories = c("99", "30", "12", "30")),
    descripteur_appartenance("aav2020"), U1397), "inventée")
  expect_error(normaliser_appartenance(
    brut1397("uu2020", c("22351", "22000", "29301", "29000"),
             categories = c("X", "H", "C", "H")),
    descripteur_appartenance("uu2020"), U1397), "inventée")
  expect_error(normaliser_appartenance(
    brut1397("bv2022", c("22001", "22119", "29019", "22001"),
             categories = c("99", "20", "00", "00")),
    descripteur_appartenance("bv2022"), U1397), "inventée")

  # Code sentinelle sans catégorie hors, et catégorie hors sans sentinelle :
  # les deux directions du désaccord échouent.
  expect_error(normaliser_appartenance(
    brut1397("aav2020", c("000", "000", "042", "000"),
             categories = c("20", "30", "12", "30")),
    descripteur_appartenance("aav2020"), U1397), "désaccord")
  expect_error(normaliser_appartenance(
    brut1397("aav2020", c("042", "000", "042", "000"),
             categories = c("30", "30", "12", "30")),
    descripteur_appartenance("aav2020"), U1397), "désaccord")
  expect_error(normaliser_appartenance(
    brut1397("uu2020", c("22000", "22000", "29301", "29000"),
             categories = c("B", "H", "C", "H")),
    descripteur_appartenance("uu2020"), U1397), "désaccord")
  expect_error(normaliser_appartenance(
    brut1397("uu2020", c("22351", "22000", "29301", "29000"),
             categories = c("H", "H", "C", "H")),
    descripteur_appartenance("uu2020"), U1397), "désaccord")
})

test_that("les fichiers nationaux sont restreints à la Bretagne avant les refus d'univers", {
  # Les quatre bases INSEE sont nationales (34 875 communes) ; le lecteur
  # historique (lire_epci) filtre DEP %in% DEPT_BRETAGNE en tête. Hors champ
  # = écarté et compté, jamais un fantôme.
  expect_true(all(vapply(
    ZONAGES_APPARTENANCE, function(d) identical(d$colonne_departement, "DEP"),
    TRUE)))

  codes_nationaux <- c(aav2020 = "042", uu2020 = "22351", bv2022 = "01004",
                       ze2020 = "5305")
  categories_nationales <- c(aav2020 = "20", uu2020 = "B", bv2022 = "00")
  for (d in ZONAGES_APPARTENANCE) {
    brut <- bruts_valides1397()[[d$id]]
    extra <- tibble::tibble(
      CODGEO = c("01001", "2A004"),
      code = codes_nationaux[[d$id]]
    )
    names(extra)[[2L]] <- d$colonne_code
    if (!is.na(d$colonne_categorie)) {
      extra[[d$colonne_categorie]] <- categories_nationales[[d$id]]
    }
    extra[[d$colonne_departement]] <- c("01", "2A")
    brut_national <- rbind(brut, extra[, names(brut), drop = FALSE])

    normalise <- normaliser_appartenance(brut_national, d, U1397)
    expect_identical(normalise$code_commune, U1397)
    expect_identical(attr(normalise, "n_lignes_hors_portee"), 2L)

    # Même couverture exacte qu'en breton pur : aucune ligne inventée.
    expect_identical(
      normalise$code_commune,
      normaliser_appartenance(brut, d, U1397)$code_commune)
  }

  # Fixture bretonne pure : rien n'est écarté, le compte le dit.
  expect_identical(
    attr(normaliser_appartenance(bruts_valides1397()$ze2020,
                                 descripteur_appartenance("ze2020"), U1397),
         "n_lignes_hors_portee"),
    0L)
})

test_that("un code breton absent de l'univers épinglé reste un refus nommé", {
  # Après restriction au champ, un code en département breton mais hors de
  # l'épingle est un désaccord d'univers (commune créée/fusionnée depuis le
  # pin) : refus bruyant, codes nommés — jamais écarté silencieusement.
  fantome_breton <- brut1397(
    "ze2020", c("5305", "5305", "5303", "5303", "5305"),
    communautes = c(U1397, "29999"))
  expect_error(
    normaliser_appartenance(fantome_breton,
                            descripteur_appartenance("ze2020"), U1397),
    "hors de l'univers épinglé : 29999")

  # La colonne département est requise comme les autres : sans elle, pas de
  # restriction possible — refus, jamais un repli sur le préfixe du code.
  sans_dep <- brut1397("ze2020", c("5305", "5305", "5303", "5303"))
  sans_dep$DEP <- NULL
  expect_error(
    normaliser_appartenance(sans_dep, descripteur_appartenance("ze2020"),
                            U1397),
    "absente")
})

test_that("la colonne DEP déclarée décide du champ, pas le préfixe du CODGEO", {
  # Discordance 1 : code d'apparence bretonne, DEP hors Bretagne → écarté
  # et compté. Un lecteur qui préfixait le CODGEO le garderait et refuserait
  # un fantôme ; la colonne déclarée tranche.
  faux_breton <- brut1397(
    "ze2020", c("5305", "5305", "5303", "5303", "5305"),
    communautes = c(U1397, "22099"),
    departements = c("22", "22", "29", "29", "01"))
  normalise <- normaliser_appartenance(
    faux_breton, descripteur_appartenance("ze2020"), U1397)
  expect_identical(normalise$code_commune, U1397)
  expect_identical(attr(normalise, "n_lignes_hors_portee"), 1L)

  # Discordance 2 (sens aigu) : DEP breton, CODGEO hors univers → gardé par
  # le filtre de champ, puis refusé comme fantôme. Un lecteur préfixe
  # l'écarterait silencieusement ; la colonne le tire DANS le champ.
  breton_dep <- brut1397(
    "ze2020", c("5305", "5305", "5303", "5303", "5305"),
    communautes = c(U1397, "01001"),
    departements = c("22", "22", "29", "29", "22"))
  expect_error(
    normaliser_appartenance(breton_dep,
                            descripteur_appartenance("ze2020"), U1397),
    "hors de l'univers épinglé : 01001")
})

test_that("une ligne hors champ mal formée est écartée comptée, jamais refusée", {
  # « Filtrer d'abord » est délibéré (miroir de lire_epci) : le lecteur ne
  # doit pas être otage de la qualité des lignes nationales hors Bretagne.
  # Un réordonnancement qui validerait avant de restreindre casserait ce
  # test — c'est le but : l'intention est enregistrée, pas accidentelle.
  pourri_hors_champ <- brut1397(
    "aav2020", c("042", "000", "042", "000", "42"),
    communautes = c(U1397, "ABCDE"),
    categories = c("20", "30", "12", "30", "99"),
    departements = c("22", "22", "29", "29", "01"))
  normalise <- normaliser_appartenance(
    pourri_hors_champ, descripteur_appartenance("aav2020"), U1397)
  expect_identical(normalise$code_commune, U1397)
  expect_identical(attr(normalise, "n_lignes_hors_portee"), 1L)
})

test_that("le compte hors champ survit à l'assemblage du crosswalk large", {
  # Chemin de production : construire → assembler → jointures. Sans collecte
  # explicite, left_join perdrait l'attribut unitaire et l'écart redeviendrait
  # silencieux sur le vrai chemin.
  codes_nationaux <- c(aav2020 = "042", uu2020 = "22351", bv2022 = "01004",
                       ze2020 = "5305")
  categories_nationales <- c(aav2020 = "20", uu2020 = "B", bv2022 = "00")
  bruts_nationaux <- bruts_valides1397()
  for (d in ZONAGES_APPARTENANCE) {
    extra <- tibble::tibble(
      CODGEO = c("01001", "2A004"),
      code = codes_nationaux[[d$id]]
    )
    names(extra)[[2L]] <- d$colonne_code
    if (!is.na(d$colonne_categorie)) {
      extra[[d$colonne_categorie]] <- categories_nationales[[d$id]]
    }
    extra[[d$colonne_departement]] <- c("01", "2A")
    bruts_nationaux[[d$id]] <- rbind(bruts_nationaux[[d$id]],
                                     extra[, names(bruts_nationaux[[d$id]]),
                                           drop = FALSE])
  }

  large <- construire_crosswalk_appartenances(bruts_nationaux, U1397)
  expect_identical(large$code_commune, U1397)
  expect_identical(
    attr(large, "n_lignes_hors_portee"),
    c(aav2020 = 2L, uu2020 = 2L, bv2022 = 2L, ze2020 = 2L))

  # Breton pur : compteurs nommés à zéro, jamais un attribut absent.
  expect_identical(
    attr(construire_crosswalk_appartenances(bruts_valides1397(), U1397),
         "n_lignes_hors_portee"),
    c(aav2020 = 0L, uu2020 = 0L, bv2022 = 0L, ze2020 = 0L))
})

test_that("le normaliseur refuse un code blanc (épingle cassée) et une catégorie absente", {
  # BV/ZE : un code absent n'est jamais un NULL légitime.
  expect_error(normaliser_appartenance(
    brut1397("bv2022", c("22001", NA, "29019", "22001"),
             categories = c("11", "20", "00", "00")),
    descripteur_appartenance("bv2022"), U1397), "code absent")
  expect_error(normaliser_appartenance(
    brut1397("ze2020", c("5305", "", "5303", "5303")),
    descripteur_appartenance("ze2020"), U1397), "code absent")
  # AAV/UU : le fichier porte le code sentinelle, jamais un blanc.
  expect_error(normaliser_appartenance(
    brut1397("aav2020", c("042", NA, "042", "000"),
             categories = c("20", "30", "12", "30")),
    descripteur_appartenance("aav2020"), U1397), "code absent")
  expect_error(normaliser_appartenance(
    brut1397("uu2020", c("22351", NA, "29301", "29000"),
             categories = c("B", "H", "C", "H")),
    descripteur_appartenance("uu2020"), U1397), "code absent")

  expect_error(normaliser_appartenance(
    brut1397("aav2020", c("042", "000", "042", "000"),
             categories = c("20", NA, "12", "30")),
    descripteur_appartenance("aav2020"), U1397), "catégorie.*absente")
  expect_error(normaliser_appartenance(
    brut1397("bv2022", c("22001", "22119", "29019", "22001"),
             categories = c("11", "", "00", "00")),
    descripteur_appartenance("bv2022"), U1397), "catégorie.*absente")
})

test_that("le crosswalk large assemble les quatre zonages et refuse une base manquante", {
  large <- construire_crosswalk_appartenances(bruts_valides1397(), U1397)
  expect_identical(names(large), CROSSWALK_APPARTENANCES_COLONNES)
  expect_identical(large$code_commune, U1397)
  expect_identical(large$aav_id, c("042", NA, "042", NA))
  expect_identical(large$uu_id, c("22351", NA, "22351", NA))
  expect_identical(large$bv_id, U1397)
  expect_identical(large$ze_id, c("5305", "5303", "5305", "5303"))

  sans_ze <- bruts_valides1397()
  sans_ze$ze2020 <- NULL
  expect_error(construire_crosswalk_appartenances(sans_ze, U1397),
               "absente")
})

test_that("la publication joint les sept colonnes aux communes et NA aux non-communes", {
  territoires <- territoires1397()
  large <- construire_crosswalk_appartenances(bruts_valides1397(), U1397)

  publies <- publier_appartenances(territoires, large)
  communes <- publies$type == "commune"
  expect_identical(publies$aav_id[communes], c("042", NA, "042", NA))
  expect_identical(publies$aav_category_code[communes],
                   c("20", "30", "20", "30"))
  expect_identical(publies$uu_id[communes], c("22351", NA, "22351", NA))
  expect_identical(publies$uu_category_code[communes], c("B", "H", "B", "H"))
  expect_identical(publies$bv_id[communes], U1397)
  expect_identical(publies$bv_category_code[communes],
                   c("00", "20", "00", "20"))
  expect_identical(publies$ze_id[communes],
                   c("5305", "5303", "5305", "5303"))
  expect_true(all(is.na(publies[!communes, COLONNES_APPARTENANCES])))

  # Thème étroit (miroir #1056) : un crosswalk canonique plus large que le
  # frame est légitime ; les communes absentes ne sont pas inventées.
  etroit <- territoires[c(1L, 5L), ]
  publies_etroit <- publier_appartenances(etroit, large)
  expect_identical(publies_etroit$aav_id, c("042", NA))
  expect_equal(nrow(publies_etroit), 2L)
})

test_that("la publication refuse crosswalk incomplet, incohérent ou porté par un non-commune", {
  territoires <- territoires1397()
  large <- construire_crosswalk_appartenances(bruts_valides1397(), U1397)
  mute <- function(colonne, valeur, lignes = 1L) {
    m <- large
    m[[colonne]][lignes] <- valeur
    m
  }

  expect_error(publier_appartenances(territoires, large[-1L, ]),
               "sans appartenance")
  expect_error(publier_appartenances(territoires, rbind(large, large[1L, ])),
               "doublon")
  expect_error(publier_appartenances(territoires,
                                     large[, setdiff(names(large), "ze_id")]),
               "absente")
  expect_error(publier_appartenances(territoires,
                                     mute("aav_category_code", "99")),
               "inventée")
  expect_error(publier_appartenances(territoires, mute("aav_id", NA)),
               "désaccord")
  expect_error(publier_appartenances(territoires,
                                     mute("aav_category_code", "30")),
               "désaccord")
  expect_error(publier_appartenances(territoires, mute("uu_id", NA)),
               "désaccord")
  expect_error(publier_appartenances(territoires, mute("bv_id", NA)),
               "code obligatoire absent")
  expect_error(publier_appartenances(territoires, mute("ze_id", NA)),
               "code obligatoire absent")
  expect_error(publier_appartenances(
    territoires,
    rbind(large, transform(large[1L, ], code_commune = "200000001"))),
    "non-commune")

  # Le squelette accepte les deux clés (code des builders, territoire de la
  # référence) — même contrat que les publications densité/littoral.
  par_code <- territoires
  names(par_code)[[1L]] <- "code"
  expect_identical(publier_appartenances(par_code, large)$ze_id[1:4],
                   c("5305", "5303", "5305", "5303"))
})

test_that("appliquer_classifications_communales applique les appartenances sur l'univers canonique, NULL toléré", {
  communes_canoniques <- codes_communes_canoniques()
  expect_length(communes_canoniques, 1202L)
  bruts <- bruts_valides1397(communes_canoniques)

  territoires <- territoires1397()
  appliques <- appliquer_classifications_communales(
    territoires, appartenances_geographiques = bruts)
  expect_true(all(COLONNES_APPARTENANCES %in% names(appliques)))
  expect_true(all(!is.na(appliques$bv_id[appliques$type == "commune"])))
  expect_true(all(!is.na(appliques$ze_id[appliques$type == "commune"])))
  expect_true(all(is.na(appliques$ze_id[appliques$type != "commune"])))
  expect_identical(appliques$aav_id[appliques$territoire == "22001"],
                   "042")

  # Forme de transition : sans l'entrée, le frame est inchangé à l'identique.
  expect_identical(appliquer_classifications_communales(territoires),
                   territoires)
})

test_that("reference_territoires projette les sept colonnes seulement quand elles existent", {
  # Le squelette des builders porte la clé `code` (celui de la référence,
  # `territoire`, est produit par reference_territoires()).
  squelette <- territoires1397()
  names(squelette)[[1L]] <- "code"
  publies <- publier_appartenances(
    squelette,
    construire_crosswalk_appartenances(bruts_valides1397(), U1397))
  reference <- reference_territoires(publies)
  expect_identical(tail(names(reference), 7L), COLONNES_APPARTENANCES)

  transition <- reference_territoires(squelette)
  expect_false(any(COLONNES_APPARTENANCES %in% names(transition)))
})

test_that("la metadata déclare les quatre zonages seulement quand la référence les porte", {
  publies <- publier_appartenances(
    territoires1397(),
    construire_crosswalk_appartenances(bruts_valides1397(), U1397))
  sidecar <- metadata_reference_territoriale(publies)
  expect_true("appartenances_geographiques" %in%
                names(sidecar$source_records))
  meta <- sidecar$source_records$appartenances_geographiques
  expect_length(meta$zonages, 4L)
  expect_identical(vapply(meta$zonages, `[[`, "", "id"),
                   c("aav2020", "uu2020", "bv2022", "ze2020"))
  for (z in meta$zonages) {
    expect_match(z$sha256, "^[0-9a-f]{64}$")
    expect_identical(z$dateReference, "2025-01-01")
    expect_identical(z$datePublication, "2025-03-21")
  }

  # Référence de transition : exactement le sidecar historique, rien de plus.
  sans <- metadata_reference_territoriale(territoires1397())
  expect_false("appartenances_geographiques" %in% names(sans$source_records))
  expect_identical(metadata_appartenances()$publisher, "INSEE")
})

test_that("le seam xlsx refuse un membre extrait absent ; l'extraction refuse un zip absent ou une empreinte fausse", {
  # #1450 PR2 : la vérification d'empreinte et l'extraction vivent dans
  # `extraire_archive()` (extraction.R) ; le lecteur lit le membre extrait.
  cache <- tempfile("cache-appartenances-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  d <- descripteur_appartenance("aav2020")
  extrait <- dossier_extrait_cache(cache)

  # le membre extrait n'existe pas : refus nommé du lecteur
  expect_error(lire_appartenance(d, file.path(extrait, d$membre)),
               "absent")

  # l'extraction d'un zip absent du cache : refus nommé
  expect_error(extraire_archive(file.path(cache, d$fichier), extrait,
                                membres = d$membre, sha256 = d$sha256),
               "absente")

  # Des octets quelconques sous le nom épinglé : l'empreinte refuse avant
  # toute extraction (le lecteur xlsx n'est jamais atteint).
  writeLines("pas un zip", file.path(cache, d$fichier))
  expect_error(extraire_archive(file.path(cache, d$fichier), extrait,
                                membres = d$membre, sha256 = d$sha256),
               "empreinte")
  # Sans pin explicite (seam borné des tests), le zip illisible refuse aussi.
  expect_error(extraire_archive(file.path(cache, d$fichier), extrait,
                                membres = d$membre),
               "illisible|zip")
})

# --- Feuilles zonage (#1399 PR1) -------------------------------------------------
# Fixtures en forme RÉELLE des feuilles zonage INSEE (skip=5 lu) : colonnes
# code + LIBxxx + tranches + NB_COM, la ligne hors AAV 000 (« Commune hors
# attraction des villes »), une zone non bretonne présente dans la feuille
# nationale mais hors périmètre retenu, et un code BV corse 2A004.

brut_zones1399 <- function(id) {
  d <- descripteur_appartenance(id)
  brut <- switch(id,
    aav2020 = tibble::tibble(
      AAV2020 = c("000", "042", "520", "999", "9A1"),
      LIBAAV2020 = c("Commune hors attraction des villes", "Brest",
                     "Lamballe", "Zone lointaine (fixture)",
                     "Zone outre-mer alphanumérique (fixture)"),
      TAAV2017 = c("0", "5", "4", "1", "1"),
      TDAAV2017 = c("00", "50", "42", "10", "10"),
      NB_COM = c("8897", "100", "20", "3", "2")),
    uu2020 = tibble::tibble(
      UU2020 = c("22351", "29301", "75001", "22000", "2A000", "2A101"),
      LIBUU2020 = c("Lamballe", "Brest", "Paris (fixture)",
                    "Communes hors unité urbaine du département des Côtes-d'Armor (fixture)",
                    "Communes hors unité urbaine de Corse-du-Sud (fixture)",
                    "Ajaccio (fixture)"),
      TUU2017 = c("2", "1", "1", "0", "0", "1"),
      TDUU2017 = c("21", "11", "11", "00", "00", "11"),
      TYPE_UU2020 = c("3", "4", "4", "0", "0", "4"),
      NB_COM = c("6", "30", "300", "12", "9", "15")),
    bv2022 = tibble::tibble(
      BV2022 = c("22001", "22119", "29019", "2A004", "75001"),
      LIBBV2022 = c("Allineuc", "Lamballe", "Brest", "Ajaccio (fixture)",
                    "Paris (fixture)"),
      TYPE_BV2022 = c("11", "2", "3", "2", "3"),
      NB_COM = c("4", "8", "12", "9", "40")))
  brut
}

test_that("le descripteur déclare le niveau et la feuille zonage de chaque géographie", {
  par_id <- stats::setNames(ZONAGES_APPARTENANCE,
                            vapply(ZONAGES_APPARTENANCE, `[[`, "", "id"))
  expect_identical(par_id$aav2020$niveau, "aav")
  expect_identical(par_id$uu2020$niveau, "uu")
  expect_identical(par_id$bv2022$niveau, "bv")
  expect_identical(par_id$ze2020$niveau, NA_character_)
  expect_identical(par_id$aav2020$feuille_zones, "AAV2020")
  expect_identical(par_id$uu2020$feuille_zones, "UU2020")
  expect_identical(par_id$bv2022$feuille_zones, "BV2022")
  expect_identical(par_id$aav2020$colonne_libelle_zone, "LIBAAV2020")
  expect_identical(par_id$uu2020$colonne_libelle_zone, "LIBUU2020")
  expect_identical(par_id$bv2022$colonne_libelle_zone, "LIBBV2022")
  # Un seul niveau par type de la référence, porté par le descripteur.
  niveaux <- vapply(ZONAGES_APPARTENANCE, function(d) d$niveau, NA_character_)
  expect_identical(niveaux[!is.na(niveaux)], c("aav", "uu", "bv"))
})

test_that("normaliser_zones_appartenance retient les codes membres, écarte le hors", {
  aav <- normaliser_zones_appartenance(
    brut_zones1399("aav2020"), descripteur_appartenance("aav2020"),
    c("520", "042"))
  # Tri par code, hors 000 écarté, zone non retenue (999) absente.
  expect_identical(aav$code, c("042", "520"))
  expect_identical(aav$libelle, c("Brest", "Lamballe"))

  bv <- normaliser_zones_appartenance(
    brut_zones1399("bv2022"), descripteur_appartenance("bv2022"),
    c("2A004", "22001"))
  expect_identical(bv$code, c("22001", "2A004"))
  expect_identical(bv$libelle, c("Allineuc", "Ajaccio (fixture)"))

  # Un code retenu absent de la feuille : épingle cassée, refus nommé.
  expect_error(normaliser_zones_appartenance(
    brut_zones1399("uu2020"), descripteur_appartenance("uu2020"), "35401"),
    "absent\\(s\\) de la feuille zonage")
  # Doublon, libellé vide, code mal formé : refus.
  brut_doublon <- brut_zones1399("aav2020")
  brut_doublon$AAV2020[[4]] <- "042"
  expect_error(normaliser_zones_appartenance(
    brut_doublon, descripteur_appartenance("aav2020"), "042"),
    "en doublon")
  brut_vide <- brut_zones1399("bv2022")
  brut_vide$LIBBV2022[[1]] <- ""
  expect_error(normaliser_zones_appartenance(
    brut_vide, descripteur_appartenance("bv2022"), "22001"),
    "libellé zonage absent")
  brut_malforme <- brut_zones1399("uu2020")
  brut_malforme$UU2020[[1]] <- "2235"
  expect_error(normaliser_zones_appartenance(
    brut_malforme, descripteur_appartenance("uu2020"), "22351"),
    "mal formé")
  # Colonne de libellé absente : refus.
  expect_error(normaliser_zones_appartenance(
    brut_zones1399("bv2022")[, "BV2022", drop = FALSE],
    descripteur_appartenance("bv2022"), "22001"),
    "colonne")
})

test_that("ajouter_zones_reference pose les lignes zonage du squelette classifié", {
  squelette <- tibble::tibble(
    code = c("22001", "22002", "29001", "29083", "53"),
    nom = c("Allineuc", "Andel", "Brest", "Île-de-Sein", "Bretagne"),
    type = c("commune", "commune", "commune", "commune", "region"),
    departement = c("22", "22", "29", "29", NA),
    epci = c("200000001", "200000001", NA, NA, NA),
    aav_id = c("520", NA, "042", NA, NA),
    uu_id = c("22351", NA, "29301", NA, NA),
    bv_id = c("22001", "22119", "29019", "22001", NA),
    ze_id = c("5305", "5305", "5303", "5303", NA)
  )
  bruts <- list(aav2020 = brut_zones1399("aav2020"),
                uu2020 = brut_zones1399("uu2020"),
                bv2022 = brut_zones1399("bv2022"))
  avec_zones <- ajouter_zones_reference(squelette, bruts)
  zonages <- avec_zones[avec_zones$type %in% c("aav", "uu", "bv"), ]
  expect_identical(paste(zonages$type, zonages$code),
                   c("aav 042", "aav 520", "uu 22351", "uu 29301",
                     "bv 22001", "bv 22119", "bv 29019"))
  expect_identical(zonages$nom,
                   c("Brest", "Lamballe", "Lamballe", "Brest",
                     "Allineuc", "Lamballe", "Brest"))
  # Contrat : département/EPCI NULL, appartenances NULL sur les zonages.
  expect_true(all(is.na(zonages$departement)))
  expect_true(all(is.na(zonages$epci)))
  expect_true(all(is.na(zonages$aav_id)))
  expect_true(all(is.na(zonages$bv_id)))
  # Aucune ligne ZE : la ZE n'est pas un niveau.
  expect_false(any(avec_zones$type == "ze"))
  # Feuille absente pour un niveau : refus nommé.
  expect_error(ajouter_zones_reference(squelette, bruts["aav2020"]),
               "feuille zonage absente")
})

test_that("le lecteur zonage refuse un zonage sans niveau et un membre extrait absent", {
  cache <- tempfile("cache-zones-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  d_ze <- descripteur_appartenance("ze2020")
  expect_error(lire_zones_appartenance(d_ze, file.path(cache, d_ze$membre)),
               "sans niveau")
  d_bv <- descripteur_appartenance("bv2022")
  expect_error(lire_zones_appartenance(d_bv, file.path(cache, d_bv$membre)),
               "absent")
})
