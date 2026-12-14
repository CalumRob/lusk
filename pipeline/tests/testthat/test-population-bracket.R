# test-population-bracket ---------------------------------------------------------
# Les sujets couche 1 de l'ancienne Histoire (#174), survivants après
# #1362 PR3, scindés par contenu en #1424 S7 P5 : la fenêtre de population
# dérivée de la série historique (les deux millésimes RP les plus récents,
# jamais codée en dur — population_bracket.R), la sélection des annuels
# CONSOENAF de la fenêtre (conso_annuelles_fenetre — jamais les totaux de
# période ni les décompositions), la colonne conso_fenetre re-sommée par
# l'agrégat enaf sur les seuls totaux (le bug de doublement #221), la garde
# « toute commune a un état > 0 » sur les agregats artificialisation
# (verifier_etats_ocsge_positifs), et les deux verrous par sujet
# (verifier_enaf_reel / verifier_artificialisation_reel).
# #1362 PR3 : l'Histoire « Se densifier, s'étaler, ou s'en aller » est
# retirée avec le payload classique (dernier thème) — compute_histoires,
# le classifieur (quatre lectures), la trajectoire et le taux annuel sont
# supprimés AVEC LEUR SUJET : la lecture par les signes est app-owned
# (précédent Démographie). Les faits sous-jacents restent épinglés : le
# bracket de population (RP 2017 pour M2 / RP 2023 pour M3, jamais
# interpolé) est asserté numérateur/dénominateur dans
# test-ressources-milieux-v2.R ; les populations et stocks des agregats
# sont assertés par test-territoire-ocsge.R.


# La fenêtre et la source de population ----------------------------------------

test_that("lire_serie_historique_pop : la fenêtre dérive des DEUX millésimes les plus récents (jamais codée en dur)", {
  fichier <- testthat::test_path("fixtures", "serie-historique-fixture.csv")
  serie <- lire_serie_historique_pop(fichier)

  # la série du fixture porte 1968, 2017 et 2023 — la fenêtre prend les deux
  # plus récents, 1968 ne compte pas
  expect_equal(unique(serie$millesime_debut), 2017)
  expect_equal(unique(serie$millesime_fin), 2023)
  # les populations aux deux bornes, par commune
  expect_equal(serie$pop_debut[serie$code == "22001"], 2200)
  expect_equal(serie$pop_fin[serie$code == "22001"], 2400)
  expect_equal(serie$pop_debut[serie$code == "29001"], 3100)
  expect_equal(serie$pop_fin[serie$code == "29001"], 2950)
})

test_that("lire_serie_historique_pop : ne garde que les communes (GEO_OBJECT == COM) au statut A", {
  fichier <- testthat::test_path("fixtures", "serie-historique-fixture.csv")
  serie <- lire_serie_historique_pop(fichier)

  # les pièges du fixture sont filtrés : la ligne EPCI (200000001, POP 2023 =
  # 999999) et la ligne à statut W (22001, POP 2025 = 888888 — un millésime qui
  # corromprait la fenêtre s'il passait)
  expect_false("200000001" %in% serie$code)
  expect_equal(unique(serie$millesime_fin), 2023)  # jamais 2025
  expect_setequal(serie$code, c("22001", "22002", "29001", "29002", "29003"))
})

test_that("conso_annuelles_fenetre : seuls les ANNUELS de la fenêtre sont sommés, jamais les totaux de période", {
  noms <- c(
    "naf11art12", "naf12art13",               # annuels hors fenêtre (2011, 2012)
    "naf17art18", "naf18art19", "naf19art20", # annuels dans la fenêtre 2017-2023
    "naf20art21", "naf21art22", "naf22art23",
    "naf21art25", "naf11art25", "naf11art21", # totaux de période — JAMAIS sommés
    "artpop1116", "artcom1125", "surfcom2025" # décors — hors motif
  )
  annuelles <- conso_annuelles_fenetre(noms, millesime_debut = 2017,
                                       millesime_fin = 2023)

  expect_setequal(annuelles,
                  c("naf17art18", "naf18art19", "naf19art20",
                    "naf20art21", "naf21art22", "naf22art23"))
})

test_that("conso_annuelles_fenetre : la fenêtre glisse — d'autres millésimes, d'autres annuels", {
  noms <- c("naf17art18", "naf18art19", "naf19art20", "naf20art21",
            "naf21art22", "naf22art23", "naf21art25")
  # une fenêtre 2019-2023 re-somme les années 2019..2022 — jamais codée en dur
  annuelles <- conso_annuelles_fenetre(noms, millesime_debut = 2019,
                                       millesime_fin = 2023)
  expect_setequal(annuelles, c("naf19art20", "naf20art21", "naf21art22",
                               "naf22art23"))
})

test_that("conso_annuelles_fenetre : les colonnes de DÉCOMPOSITION art{AA}{dest}{AA+1} ne sont JAMAIS sommées — le total naf{AA}art{AA+1} suffit (#221)", {
  # le fichier réel Cerema porte, pour CHAQUE année, le total naf{AA}art{AA+1}
  # ET ses six colonnes de décomposition (art{AA}hab{AA+1}, act, inc, mix,
  # fer, rou) qui somment EXACTEMENT au total. Le motif des ANNUELS ne doit
  # donc retenir QUE le total : les décompositions, sommées en plus,
  # DOUBLERAIENT la consommation de la fenêtre (le bug #221).
  noms <- c(
    "naf17art18", "art17hab18", "art17act18", "art17inc18", "art17mix18",
    "art17fer18", "art17rou18",                 # 2017 : le total + ses 6 décompositions
    "naf18art19", "art18hab19",                 # 2018 : idem (extrait)
    "naf22art23", "art22hab23", "art22rou23"    # 2022 : idem (extrait)
  )
  annuelles <- conso_annuelles_fenetre(noms, millesime_debut = 2017,
                                       millesime_fin = 2023)
  expect_setequal(annuelles, c("naf17art18", "naf18art19", "naf22art23"))
})

test_that("conso_fenetre : les décompositions présentes dans le fixture ne DOUBLENT jamais la consommation (#221)", {
  # le fixture consoenaf porte désormais, pour CHAQUE année de la fenêtre
  # 2017-2023, le total naf{AA}art{AA+1} ET ses six colonnes de décomposition
  # (art{AA}hab{AA+1}, act, inc, mix, fer, rou) qui somment exactement au
  # total — la structure du fichier réel Cerema. La colonne conso_fenetre de
  # la table des territoires (la fenêtre re-sommée sur les annuels, la source
  # de l'ancienne clé tête de l'indicateur, #172) doit rester la somme des
  # SEULS totaux : 51 ha pour 22001, jamais 102 (le doublement du bug #221).
  brut <- lire_consoenaf(
    testthat::test_path("fixtures", "consoenaf-fixture.csv")
  )
  a1 <- brut[brut$idcom == "22001", ]
  dest <- c("hab", "act", "inc", "mix", "fer", "rou")
  for (aa in 17:22) {
    total <- as.double(a1[[sprintf("naf%02dart%02d", aa, aa + 1)]])
    decomp <- sum(as.double(unlist(a1[sprintf("art%02d%s%02d", aa, dest, aa + 1)])))
    expect_equal(decomp, total, info = sprintf("année 20%02d", aa))
  }

  cache <- cache_consoenaf()
  territoires <- agregats_enaf_fixture(brut_consoenaf_fixture(cache),
                                       bracket_fixture(cache))
  t <- function(code) territoires[territoires$code == code, ]

  # les quatre communes portent leur fenêtre de totaux, JAMAIS doublée
  expect_equal(t("22001")$conso_fenetre, 51)
  expect_equal(t("22002")$conso_fenetre, 9)
  expect_equal(t("29001")$conso_fenetre, 15.5)
  expect_equal(t("29002")$conso_fenetre, 1.75)
  # la commune sans donnée reste NA (les décompositions ne créent rien)
  expect_true(is.na(t("29003")$conso_fenetre))
  # l'agrégat EPCI X = 22001 + 22002 = 60 ha, jamais 120
  expect_equal(t("200000001")$conso_fenetre, 60)
})

# La garde « toute commune a un état > 0 » -------------------------------------
# Relue sur les agregats (#1362 PR3 — plus de table d'Histoire à passer) :
# un état nul ou NA est une corruption dès qu'au moins une commune porte
# un état (le stock millésimé couvre tout le département) ; sans aucun
# état, rien à vérifier (chemin sans archives OCS-GE).

test_that("la garde « toute commune a un état > 0 » : un état nul ou NA sur les agregats est une corruption (amendement #243)", {
  agregats <- tibble::tibble(
    code = c("a", "b"), type = "commune",
    artif_m2 = c(10000, 20000), artif_m3 = c(12000, 22000)
  )
  expect_no_error(verifier_etats_ocsge_positifs(agregats))
  zero <- agregats
  zero$artif_m2[zero$code == "a"] <- 0
  expect_error(verifier_etats_ocsge_positifs(zero), "état artificialisé")
  sans_etat <- agregats
  sans_etat$artif_m3[sans_etat$code == "b"] <- NA_real_
  expect_error(verifier_etats_ocsge_positifs(sans_etat), "état artificialisé")
  aucun <- agregats
  aucun$artif_m2 <- NA_real_
  aucun$artif_m3 <- NA_real_
  expect_no_error(verifier_etats_ocsge_positifs(aucun))
})

# Les verrous agregats sur fixture (#1362 PR3 + revue S2 ; scindés par
# sujet en #1424 S7 P5) -----------------------------------------------------
# verifier_enaf_reel reçoit le BRUT consommation + le bracket : un brut à
# la main (même forme que test-agregats-enaf.R) suffit à exercer la garde
# de présence — sans colonnes annuelles naf*, le verrou échoue bruyamment,
# jamais par vacuité (all(logical(0))). Le bracket à la main porte les
# millésimes réels d'attente du verrou (2017-2023, comme la série réelle).

tables_verrous_enaf_artif <- function() {
  commun <- tibble::tibble(
    code = c("22001", "29083", "29084"),
    nom = c("Commune A", "Île de Sein", "Île Molène"),
    departement = c("22", "29", "29"),
    epci = c("200000001", NA_character_, "200000099"),
    nom_epci = c("EPCI X", NA_character_, "EPCI Y")
  )
  list(
    brut_conso = dplyr::bind_cols(commun, tibble::tibble(
      naf11art12 = c(10, 5, 7),
      naf11art25 = c(1000, 500, 700),
      naf21art25 = c(100, 50, 70),
      surfcom2025 = c(1000000, 800000, 900000)
    )),
    bracket = tibble::tibble(
      code = c("22001", "29083", "29084"),
      pop_debut = c(1000, 100, 200),
      pop_fin = c(1100, 110, 210),
      millesime_debut = 2017L,
      millesime_fin = 2023L
    ),
    brut_etats = dplyr::bind_cols(commun, tibble::tibble(
      artif_m2 = c(200, 50, 60),
      artif_m3 = c(300, 55, 65)
    ))
  )
}

test_that("verifier_enaf_reel : sans colonnes annuelles, échec bruyant (jamais par vacuité)", {
  tables <- tables_verrous_enaf_artif()
  expect_no_error(verifier_enaf_reel(tables$brut_conso, tables$bracket))

  sans_annuelles <- tables$brut_conso
  sans_annuelles$naf11art12 <- NULL
  expect_error(verifier_enaf_reel(sans_annuelles, tables$bracket),
               "aucune colonne annuelle")

  sans_total <- tables$brut_conso
  sans_total$naf21art25 <- NULL
  expect_error(verifier_enaf_reel(sans_total, tables$bracket),
               "naf21art25 est absente")
})

test_that("verifier_artificialisation_reel : un état nul ou NA sur le fixture est une corruption (états positifs)", {
  tables <- tables_verrous_enaf_artif()
  expect_no_error(verifier_artificialisation_reel(tables$brut_etats,
                                                  tables$bracket))

  etat_nul <- tables$brut_etats
  etat_nul$artif_m2[etat_nul$code == "29083"] <- 0
  expect_error(verifier_artificialisation_reel(etat_nul, tables$bracket),
               "état artificialisé")

  etat_na <- tables$brut_etats
  etat_na$artif_m3[etat_na$code == "22001"] <- NA_real_
  expect_error(verifier_artificialisation_reel(etat_na, tables$bracket),
               "état artificialisé")
})
