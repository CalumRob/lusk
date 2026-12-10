# Le remodelage : des fichiers longs INSEE vers la forme du contrat (le
# fixture). Les mini-fixtures ci-dessous reproduisent le format réel des
# fichiers (colonnes GEO/GEO_OBJECT/.../OBS_VALUE, séparateur ; dans les
# vrais fichiers) ; les pivots ne lisent que les colonnes utiles.

serie_mini <- tibble::tribble(
  ~GEO, ~GEO_OBJECT, ~RP_MEASURE, ~OBS_STATUS, ~TIME_PERIOD, ~OBS_VALUE,
  "22001", "COM", "POP", "A", 1968, 1500,
  "22001", "COM", "POP", "K", 1968, 222833, # doublon d'inclusion : ignoré
  "22001", "BV2022", "POP", "A", 1968, 333333, # même code, bassin de vie : ignoré
  "22001", "COM", "POP", "A", 2017, 1900,
  "22001", "COM", "POP", "A", 2023, 2000,
  "22001", "COM", "SUP", "A", 2023, 10,
  "22001", "COM", "BRTH", "A", 2023, 150,
  "22001", "COM", "DEATH", "A", 2023, 80,
  "29001", "COM", "POP", "A", 1968, 2400,
  "29001", "COM", "POP", "A", 2017, 2600,
  "29001", "COM", "POP", "A", 2023, 3000,
  "29001", "COM", "SUP", "A", 2023, 20,
  "29001", "COM", "BRTH", "A", 2023, 120,
  "29001", "COM", "DEATH", "A", 2023, 100,
  "44001", "COM", "POP", "A", 2023, 500, # non-bretonne : éliminée à la jointure
  "44001", "COM", "SUP", "A", 2023, 5
)

menages_mini <- tibble::tribble(
  ~GEO, ~GEO_OBJECT, ~RP_MEASURE, ~OCS, ~TPH, ~PCS, ~OBS_STATUS, ~TIME_PERIOD, ~OBS_VALUE,
  "22001", "COM", "DWELLINGS", "DW_MAIN", "_T", "_T", "A", 2023, 850,
  "22001", "COM", "DWELLINGS", "DW_MAIN", "11", "1", "A", 2023, 300, # détail : ignoré
  "22001", "COM", "DWELLINGS_POPSIZE", "DW_MAIN", "_T", "_T", "A", 2023, 1950,
  "29001", "COM", "DWELLINGS", "DW_MAIN", "_T", "_T", "A", 2023, 1400,
  "29001", "COM", "DWELLINGS_POPSIZE", "DW_MAIN", "_T", "_T", "A", 2023, 2920
)

age_mini <- tibble::tribble(
  ~GEO, ~GEO_OBJECT, ~SEX, ~AGE, ~OBS_STATUS, ~TIME_PERIOD, ~OBS_VALUE,
  "22001", "COM", "F", "Y_LT15", "A", 2023, 204,
  "22001", "COM", "M", "Y_LT15", "A", 2023, 196,
  "22001", "COM", "F", "Y15T24", "A", 2023, 128,
  "22001", "COM", "M", "Y15T24", "A", 2023, 122,
  "22001", "COM", "F", "Y25T39", "A", 2023, 179,
  "22001", "COM", "M", "Y25T39", "A", 2023, 171,
  "22001", "COM", "F", "Y40T54", "A", 2023, 230,
  "22001", "COM", "M", "Y40T54", "A", 2023, 220,
  "22001", "COM", "F", "Y55T64", "A", 2023, 128,
  "22001", "COM", "M", "Y55T64", "A", 2023, 122,
  "22001", "COM", "F", "Y65T79", "A", 2023, 102,
  "22001", "COM", "M", "Y65T79", "A", 2023, 98,
  "22001", "COM", "F", "Y_GE80", "A", 2023, 51,
  "22001", "COM", "M", "Y_GE80", "A", 2023, 49,
  "22001", "COM", "_T", "Y_LT20", "A", 2023, 500,
  "22001", "COM", "_T", "_T", "A", 2023, 2000, # total : pas une tranche, ignoré
  "29001", "COM", "F", "Y_LT15", "A", 2023, 255,
  "29001", "COM", "M", "Y_LT15", "A", 2023, 245,
  "29001", "COM", "F", "Y15T24", "A", 2023, 204,
  "29001", "COM", "M", "Y15T24", "A", 2023, 196,
  "29001", "COM", "F", "Y25T39", "A", 2023, 281,
  "29001", "COM", "M", "Y25T39", "A", 2023, 269,
  "29001", "COM", "F", "Y40T54", "A", 2023, 306,
  "29001", "COM", "M", "Y40T54", "A", 2023, 294,
  "29001", "COM", "F", "Y55T64", "A", 2023, 204,
  "29001", "COM", "M", "Y55T64", "A", 2023, 196,
  "29001", "COM", "F", "Y65T79", "A", 2023, 179,
  "29001", "COM", "M", "Y65T79", "A", 2023, 171,
  "29001", "COM", "F", "Y_GE80", "A", 2023, 102,
  "29001", "COM", "M", "Y_GE80", "A", 2023, 98,
  "29001", "COM", "_T", "Y_LT20", "A", 2023, 700
)

epci_mini <- tibble::tribble(
  ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
  "22001", "Commune A1", "200000001", "EPCI X", "22", "53",
  "29001", "Commune B", "200000002", "EPCI Y", "29", "53"
)

test_that("pivoter_serie : une ligne par commune, colonnes du contrat", {
  p <- pivoter_serie(serie_mini)

  expect_setequal(names(p), c("GEO", "population", "population_1968",
                              "population_precedente", "superficie_km2",
                              "naissances", "deces"))
  expect_equal(p$population[p$GEO == "22001"], 2000)
  expect_equal(p$population_1968[p$GEO == "22001"], 1500)
  expect_equal(p$population_precedente[p$GEO == "22001"], 1900)
  expect_equal(p$superficie_km2[p$GEO == "22001"], 10)
  expect_equal(p$naissances[p$GEO == "22001"], 150)
  expect_equal(p$deces[p$GEO == "22001"], 80)
  expect_equal(nrow(p), 3) # y compris la non-bretonne (filtrée plus tard)
})

test_that("pivoter_menages : ménages et population des ménages", {
  m <- pivoter_menages(menages_mini)

  expect_setequal(names(m), c("GEO", "menages", "population_menages"))
  expect_equal(m$menages[m$GEO == "22001"], 850)
  expect_equal(m$population_menages[m$GEO == "22001"], 1950)
})

test_that("pivoter_age : les 7 tranches × 2 sexes + l'agrégat moins de 20 ans", {
  a <- pivoter_age(age_mini)

  expect_setequal(names(a), c("GEO", "age_lt15", "age_15_24", "age_25_39",
                              "age_40_54", "age_55_64", "age_65_79",
                              "age_80_plus", "age_lt20",
                              "age_lt15_F", "age_15_24_F", "age_25_39_F",
                              "age_40_54_F", "age_55_64_F", "age_65_79_F",
                              "age_80_plus_F", "age_lt15_M", "age_15_24_M",
                              "age_25_39_M", "age_40_54_M", "age_55_64_M",
                              "age_65_79_M", "age_80_plus_M"))
  # totaux dérivés (F + M)
  expect_equal(a$age_lt15[a$GEO == "22001"], 400)
  expect_equal(a$age_lt20[a$GEO == "22001"], 500)
  # par sexe
  expect_equal(a$age_lt15_F[a$GEO == "22001"], 204)
  expect_equal(a$age_lt15_M[a$GEO == "22001"], 196)
  expect_equal(a$age_80_plus_F[a$GEO == "29001"], 102)
  expect_equal(a$age_80_plus_M[a$GEO == "29001"], 98)
})

# La garde de complétude de la SOURCE (issue #390) ------------------------------
# Le pivot ne fabrique une colonne que pour les couples (AGE, SEX) réellement
# OBSERVÉS : si la source réelle perd une tranche ou un sexe, la colonne manque
# tout simplement. Sans garde, la pyramide se publierait amputée (ou pire,
# échouerait plus tard sur un message d'outil illisible). Ces cas se testent
# entièrement sur la mini-fixture synthétique — aucune donnée réelle requise.

test_that("pivoter_age : un SEXE manquant sur une tranche -> erreur nommée", {
  # la source perd les hommes de 80 ans et plus
  tronquee <- age_mini[!(age_mini$SEX == "M" & age_mini$AGE == "Y_GE80"), ]

  expect_error(pivoter_age(tronquee), "Source PRINC incompl")
  expect_error(pivoter_age(tronquee), "Y_GE80_M")
})

test_that("pivoter_age : une TRANCHE entièrement absente (ses deux sexes) -> erreur nommée", {
  tronquee <- age_mini[age_mini$AGE != "Y55T64", ]

  expect_error(pivoter_age(tronquee), "Y55T64_F")
  expect_error(pivoter_age(tronquee), "Y55T64_M")
})

test_that("pivoter_age : une commune sans UNE paire (les autres communes la portent) -> erreur nommée", {
  # piège de revue (révision issue #390) : 29001 perd Y_GE80_F, MAIS 22001 le
  # porte toujours. La colonne Y_GE80_F existe donc GLOBALEMENT — la garde
  # historique (colonnes manquantes) la laissait passer, et la pyramide de
  # 29001 se publiait à un étage troué, pour elle seule. La garde PAR COMMUNE
  # doit nommer 29001 (la cellule NA), jamais inventer une part.
  estropiee <- age_mini[!(age_mini$GEO == "29001" & age_mini$SEX == "F" &
                           age_mini$AGE == "Y_GE80"), ]

  expect_error(pivoter_age(estropiee), "incompl")
  expect_error(pivoter_age(estropiee), "29001")
})

test_that("pivoter_age : deux communes dont une sans UNE paire différente -> les deux nommées", {
  # 22001 perd Y_LT15_M, 29001 perd Y_GE80_F : deux trous, deux communes, la
  # garde PAR COMMUNE les liste toutes les deux (pas seulement la première).
  estropiee <- age_mini[
    !(age_mini$GEO == "22001" & age_mini$SEX == "M" & age_mini$AGE == "Y_LT15") &
      !(age_mini$GEO == "29001" & age_mini$SEX == "F" & age_mini$AGE == "Y_GE80"),
  ]

  expect_error(pivoter_age(estropiee), "22001")
  expect_error(pivoter_age(estropiee), "29001")
})

test_that("pivoter_age : une tranche écartée par son statut (OBS_STATUS != « A ») -> erreur, jamais un trou muet", {
  # le piège réaliste : la donnée EXISTE dans le fichier mais son statut la
  # rend inutilisable — le filtre la retire, la colonne disparaît. La garde
  # doit parler, pas laisser publier une pyramide à six étages.
  provisoire <- age_mini
  provisoire$OBS_STATUS[provisoire$AGE == "Y25T39"] <- "P"

  expect_error(pivoter_age(provisoire), "Y25T39_F")
})

test_that("pivoter_age : l'agrégat des moins de 20 ans absent -> erreur (le rang scalaire en dépend)", {
  sans_lt20 <- age_mini[age_mini$AGE != "Y_LT20", ]

  expect_error(pivoter_age(sans_lt20), "moins de 20 ans")
})

# La garde de complétude PAR COMMUNE de l'agrégat Y_LT20 (révision revue,
# issue #390) : la garde historique ne regardait que la présence GLOBALE de la
# colonne. Or, comme pour les 14 couples, le pivot produit une colonne dès
# qu'UNE commune porte la ligne — une commune qui perd SA ligne (ou en porte
# DEUX, ou une ligne à valeur NA) voit sa cellule devenir NA / liste, tandis
# que la colonne persiste. Le rang « moins de 20 ans » de CETTE commune
# n'existerait pas. Ces cas se testent entièrement sur la mini-fixture
# synthétique — aucune donnée réelle requise.

test_that("pivoter_age : une commune sans SA ligne Y_LT20 (les autres l'ont) -> erreur nommée", {
  # 29001 perd sa ligne Y_LT20, MAIS 22001 la porte. La colonne Y_LT20 existe
  # donc GLOBALEMENT — la garde historique la laissait passer, et le rang de
  # 29001 se publiait estropié. La garde PAR COMMUNE doit nommer 29001.
  sans_une_lt20 <- age_mini[!(age_mini$GEO == "29001" & age_mini$AGE == "Y_LT20"), ]

  expect_error(pivoter_age(sans_une_lt20), "incompl")
  expect_error(pivoter_age(sans_une_lt20), "moins de 20 ans")
  expect_error(pivoter_age(sans_une_lt20), "29001")
})

test_that("pivoter_age : une commune avec une ligne Y_LT20 en double -> erreur nommée", {
  # 29001 porte DEUX lignes Y_LT20 (doublon d'inclusion K/W mal nettoyé) — le
  # pivot en ferait une colonne-liste ; la garde PAR COMMUNE doit nommer 29001.
  doubline_lt20 <- dplyr::bind_rows(
    age_mini,
    tibble::tribble(
      ~GEO, ~GEO_OBJECT, ~SEX, ~AGE, ~OBS_STATUS, ~TIME_PERIOD, ~OBS_VALUE,
      "29001", "COM", "_T", "Y_LT20", "A", 2023, 999
    )
  )

  expect_error(pivoter_age(doubline_lt20), "lignes en double")
  expect_error(pivoter_age(doubline_lt20), "29001")
})

test_that("pivoter_age : une commune avec une ligne Y_LT20 à valeur manquante (NA) -> erreur nommée", {
  # 29001 porte sa ligne, mais sa valeur est NA (statut « A » mais mesure
  # indisponible) — la cellule NA échapperait à tout test de valeur finie.
  na_lt20 <- age_mini
  na_lt20$OBS_VALUE[na_lt20$GEO == "29001" & na_lt20$AGE == "Y_LT20"] <- NA

  expect_error(pivoter_age(na_lt20), "valeur manquante")
  expect_error(pivoter_age(na_lt20), "29001")
})

test_that("pivoter_age : deux communes fautives (l'une sans ligne, l'autre en double) -> les deux nommées", {
  # 22001 perd sa ligne Y_LT20 (sans ligne), 29001 en porte deux (doublon) :
  # la garde PAR COMMUNE les liste toutes les deux, jamais seulement la première.
  deux_fautives <- age_mini %>%
    dplyr::filter(!(GEO == "22001" & AGE == "Y_LT20")) %>%
    dplyr::bind_rows(
      tibble::tribble(
        ~GEO, ~GEO_OBJECT, ~SEX, ~AGE, ~OBS_STATUS, ~TIME_PERIOD, ~OBS_VALUE,
        "29001", "COM", "_T", "Y_LT20", "A", 2023, 999
      )
    )

  expect_error(pivoter_age(deux_fautives), "22001")
  expect_error(pivoter_age(deux_fautives), "29001")
})

test_that("pivoter_age : chaque GEO retenu a EXACTEMENT une ligne Y_LT20 valide -> aucune erreur", {
  # témoin : la mini-fixture porte une et une seule ligne Y_LT20 (valeur non
  # NA) par commune — la garde PAR COMMUNE ne doit rien dire, et age_lt20
  # doit être récupéré commune par commune.
  a <- pivoter_age(age_mini)

  expect_equal(a$age_lt20[a$GEO == "22001"], 500)
  expect_equal(a$age_lt20[a$GEO == "29001"], 700)
})

test_that("assembler_communes : la forme du contrat, Bretagne seulement", {
  brut <- assembler_communes(
    pivoter_serie(serie_mini),
    pivoter_menages(menages_mini),
    pivoter_age(age_mini),
    epci_mini
  )

  expect_setequal(brut$code, c("22001", "29001")) # 44001 éliminée
  expect_setequal(brut$nom, c("Commune A1", "Commune B"))
  expect_setequal(brut$departement, c("22", "29"))
  expect_setequal(brut$epci, c("200000001", "200000002"))
  expect_equal(brut$population[brut$code == "22001"], 2000)
  expect_equal(brut$menages[brut$code == "22001"], 850)
  expect_equal(brut$population_menages[brut$code == "22001"], 1950)
  expect_equal(brut$age_lt20[brut$code == "22001"], 500)
  expect_true(all(c("age_lt15", "age_65_79", "naissances", "deces") %in% names(brut)))
})

# Millésimes POP supplémentaires (#1359 PR1) : le pivot doit conserver TOUT
# millésime POP présent dans le fichier (colonnes population_<année>), les
# trois colonnes épinglées (1968/2017/2023) inchangées — c'est la matière de
# la ressource v2 `population` (axe `annee`). Les années ci-dessous sont
# SYNTHÉTIQUES (le pivot est générique sur les millésimes présents) : la
# liste réelle du fichier épinglé s'atteste à la preuve données réelles de
# l'orchestrateur, jamais supposée ici.
serie_mini_pop_extra <- tibble::tribble(
  ~GEO, ~GEO_OBJECT, ~RP_MEASURE, ~OBS_STATUS, ~TIME_PERIOD, ~OBS_VALUE,
  "22001", "COM", "POP", "A", 1975, 1600,
  "22001", "COM", "POP", "A", 1982, 1700,
  "29001", "COM", "POP", "A", 1975, 2500
)

test_that("pivoter_serie : tout millésime POP présent est conservé, épingles inchangées (#1359)", {
  p <- pivoter_serie(dplyr::bind_rows(serie_mini, serie_mini_pop_extra))

  expect_equal(p$population_1975[p$GEO == "22001"], 1600)
  expect_equal(p$population_1982[p$GEO == "22001"], 1700)
  expect_equal(p$population_1975[p$GEO == "29001"], 2500)
  # Une commune sans le millésime porte NA — jamais une valeur inventée.
  expect_true(is.na(p$population_1975[p$GEO == "44001"]))
  # Les colonnes du contrat historique ne bougent pas.
  expect_equal(p$population[p$GEO == "22001"], 2000)
  expect_equal(p$population_1968[p$GEO == "22001"], 1500)
  expect_equal(p$population_precedente[p$GEO == "22001"], 1900)
  expect_setequal(names(p), c("GEO", "population", "population_1968",
                             "population_precedente", "superficie_km2",
                             "naissances", "deces",
                             "population_1975", "population_1982"))
})

test_that("pivoter_serie : un millésime épinglé absent de la source -> erreur nommée (#1359)", {
  sans_1968 <- serie_mini[serie_mini$TIME_PERIOD != 1968, ]
  expect_error(pivoter_serie(sans_1968), "POP_1968")
})

test_that("assembler_communes + build_territoires : les millésimes POP extra voyagent jusqu'aux agrégats (#1359)", {
  brut <- assembler_communes(
    pivoter_serie(dplyr::bind_rows(serie_mini, serie_mini_pop_extra)),
    pivoter_menages(menages_mini),
    pivoter_age(age_mini),
    epci_mini
  )
  expect_equal(brut$population_1975[brut$code == "22001"], 1600)

  agg <- build_territoires(brut)
  # Région = somme des communes bretonnes du millésime extra.
  expect_equal(agg$population_1975[agg$code == "53"], 1600 + 2500)
  # 29001 n'a pas le millésime 1982 : la somme propage NA, jamais un partiel.
  expect_true(is.na(agg$population_1982[agg$code == "53"]))
  # Les colonnes historiques sont inchangées.
  expect_equal(agg$population[agg$code == "22001"], 2000)
})
